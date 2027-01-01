const ExcelJS = require('exceljs');
const { z } = require('zod');
const db = require('../database/db');
const { runSingleQueryInSandbox } = require('../sql_executor/executor');
const { validateCandidateSql } = require('../sql_executor/validator');
const { sweepExpiredSessions } = require('../services/evaluationService');

async function getOverview(req, res, next) {
  try {
    await sweepExpiredSessions();

    const [candRes, assessRes, sessRes, resultRes, violationRes, recentSubsRes, recentViolRes] = await Promise.all([
      db.query('SELECT COUNT(*)::int AS total FROM candidates'),
      db.query('SELECT COUNT(*)::int AS total FROM assessments WHERE is_active = TRUE'),
      db.query(`
        SELECT
          COUNT(*) FILTER (WHERE status IN ('submitted', 'expired'))::int AS completed,
          COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress,
          COUNT(*)::int AS total_sessions
        FROM assessment_sessions
      `),
      db.query(`
        SELECT
          COUNT(*)::int AS count,
          COALESCE(ROUND(AVG(total_marks_obtained), 2), 0)::float AS avg_score,
          COALESCE(ROUND(AVG(percentage), 2), 0)::float AS avg_percentage,
          COALESCE(ROUND(AVG(section_a_marks), 2), 0)::float AS avg_section_a,
          COALESCE(ROUND(AVG(section_b_marks), 2), 0)::float AS avg_section_b,
          COUNT(*) FILTER (WHERE passed = TRUE)::int AS passed_count
        FROM assessment_results
      `),
      db.query(`
        SELECT
          COUNT(*) FILTER (WHERE violation_type = 'fullscreen_exit')::int AS fullscreen_exits,
          COUNT(*) FILTER (WHERE violation_type = 'tab_switch')::int AS tab_switches,
          COUNT(*)::int AS total_violations
        FROM violation_logs
      `),
      db.query(`
        SELECT s.id, s.language, s.status, s.marks_awarded, s.max_marks, s.submitted_at,
               s.submission_type, c.full_name AS candidate_name, c.candidate_code,
               q.title AS question_title, q.question_code
        FROM submissions s
        JOIN candidates c ON s.candidate_id = c.id
        JOIN questions q ON s.question_id = q.id
        WHERE s.submission_type IN ('submit', 'final')
        ORDER BY s.submitted_at DESC
        LIMIT 8
      `),
      db.query(`
        SELECT v.id, v.violation_type, v.details, v.occurred_at,
               c.full_name AS candidate_name, c.candidate_code
        FROM violation_logs v
        JOIN candidates c ON v.candidate_id = c.id
        ORDER BY v.occurred_at DESC
        LIMIT 8
      `),
    ]);

    const distRes = await db.query(`
      SELECT
        COUNT(*) FILTER (WHERE percentage < 40)::int AS b0_39,
        COUNT(*) FILTER (WHERE percentage >= 40 AND percentage < 60)::int AS b40_59,
        COUNT(*) FILTER (WHERE percentage >= 60 AND percentage < 80)::int AS b60_79,
        COUNT(*) FILTER (WHERE percentage >= 80)::int AS b80_100
      FROM assessment_results
    `);

    const r = resultRes.rows[0];
    const passPct = r.count > 0 ? Number(((r.passed_count / r.count) * 100).toFixed(2)) : 0;
    const d = distRes.rows[0];

    return res.json({
      kpis: {
        total_candidates: candRes.rows[0].total,
        total_assessments: assessRes.rows[0].total,
        completed_assessments: sessRes.rows[0].completed,
        in_progress_assessments: sessRes.rows[0].in_progress,
        average_score: r.avg_score,
        average_percentage: r.avg_percentage,
        pass_percentage: passPct,
        avg_section_a: r.avg_section_a,
        avg_section_b: r.avg_section_b,
        total_violations: violationRes.rows[0].total_violations,
        fullscreen_exits: violationRes.rows[0].fullscreen_exits,
        tab_switches: violationRes.rows[0].tab_switches,
      },
      score_distribution: [
        { label: '0–39%', count: d.b0_39 },
        { label: '40–59%', count: d.b40_59 },
        { label: '60–79%', count: d.b60_79 },
        { label: '80–100%', count: d.b80_100 },
      ],
      recent_submissions: recentSubsRes.rows.map((row) => ({
        ...row,
        marks_awarded: Number(row.marks_awarded),
        max_marks: Number(row.max_marks),
      })),
      recent_violations: recentViolRes.rows,
      db_mode: db.getDatabaseMode(),
    });
  } catch (err) {
    return next(err);
  }
}

async function listCandidates(req, res, next) {
  try {
    await sweepExpiredSessions();
    const search = (req.query.search || '').trim();
    const params = [];
    let where = '';
    if (search) {
      params.push(`%${search.toLowerCase()}%`);
      where = `WHERE LOWER(c.full_name) LIKE $1 OR LOWER(c.email) LIKE $1 OR LOWER(c.candidate_code) LIKE $1 OR LOWER(COALESCE(c.institution, '')) LIKE $1`;
    }

    const rows = (
      await db.query(
        `SELECT c.id, c.candidate_code, c.full_name, c.email, c.phone, c.institution, c.target_role, c.created_at,
                s.id AS session_id, s.status AS session_status, s.started_at, s.submitted_at,
                s.fullscreen_exits, s.tab_switches, s.auto_submitted,
                r.total_marks_obtained, r.total_max_marks, r.percentage, r.passed
         FROM candidates c
         LEFT JOIN assessment_sessions s ON s.candidate_id = c.id
         LEFT JOIN assessment_results r ON r.session_id = s.id
         ${where}
         ORDER BY c.created_at DESC`,
        params
      )
    ).rows;

    return res.json({
      candidates: rows.map((row) => ({
        ...row,
        session_status: row.session_status || 'not_started',
        total_marks_obtained: row.total_marks_obtained !== null ? Number(row.total_marks_obtained) : null,
        total_max_marks: row.total_max_marks !== null ? Number(row.total_max_marks) : null,
        percentage: row.percentage !== null ? Number(row.percentage) : null,
      })),
    });
  } catch (err) {
    return next(err);
  }
}

async function getCandidateDetail(req, res, next) {
  try {
    const candidateId = Number(req.params.id);
    const candidate = (
      await db.query(
        `SELECT id, candidate_code, full_name, email, phone, institution, target_role, created_at
         FROM candidates WHERE id = $1`,
        [candidateId]
      )
    ).rows[0];
    if (!candidate) return res.status(404).json({ error: 'Candidate not found.' });

    const session = (
      await db.query(
        `SELECT s.*, a.title AS assessment_title, a.code AS assessment_code
         FROM assessment_sessions s
         JOIN assessments a ON s.assessment_id = a.id
         WHERE s.candidate_id = $1
         ORDER BY s.created_at DESC LIMIT 1`,
        [candidateId]
      )
    ).rows[0] || null;

    let result = null;
    let violations = [];
    let submissions = [];
    if (session) {
      result = (await db.query('SELECT * FROM assessment_results WHERE session_id = $1', [session.id])).rows[0] || null;
      violations = (
        await db.query('SELECT * FROM violation_logs WHERE session_id = $1 ORDER BY occurred_at DESC', [session.id])
      ).rows;
      submissions = (
        await db.query(
          `SELECT s.*, q.title AS question_title, q.question_code, q.type AS question_type
           FROM submissions s
           JOIN questions q ON s.question_id = q.id
           WHERE s.session_id = $1
           ORDER BY s.submitted_at DESC`,
          [session.id]
        )
      ).rows;
    }

    return res.json({
      candidate,
      session,
      result: result
        ? {
            ...result,
            total_marks_obtained: Number(result.total_marks_obtained),
            total_max_marks: Number(result.total_max_marks),
            percentage: Number(result.percentage),
            section_a_marks: Number(result.section_a_marks),
            section_b_marks: Number(result.section_b_marks),
          }
        : null,
      violations,
      submissions: submissions.map((s) => ({
        ...s,
        marks_awarded: Number(s.marks_awarded),
        max_marks: Number(s.max_marks),
      })),
    });
  } catch (err) {
    return next(err);
  }
}

async function listQuestions(req, res, next) {
  try {
    const qRows = (
      await db.query(
        `SELECT q.*, aq.section, aq.question_order, aq.assessment_id
         FROM questions q
         LEFT JOIN assessment_questions aq ON aq.question_id = q.id
         ORDER BY COALESCE(aq.question_order, 999) ASC, q.id ASC`
      )
    ).rows;

    const tcRows = (
      await db.query('SELECT * FROM question_test_cases ORDER BY question_id ASC, order_index ASC, id ASC')
    ).rows;
    const tcMap = new Map();
    for (const tc of tcRows) {
      if (!tcMap.has(tc.question_id)) tcMap.set(tc.question_id, []);
      tcMap.get(tc.question_id).push({ ...tc, weight: Number(tc.weight) });
    }

    return res.json({
      questions: qRows.map((q) => ({
        ...q,
        marks: Number(q.marks),
        test_cases: tcMap.get(q.id) || [],
      })),
    });
  } catch (err) {
    return next(err);
  }
}

const testCaseInputSchema = z.object({
  input_data: z.string(),
  expected_output: z.string(),
  is_hidden: z.boolean().default(false),
  weight: z.number().positive().default(1),
  explanation: z.string().optional().nullable(),
});

const questionPayloadSchema = z.object({
  question_code: z.string().trim().min(2).max(60),
  type: z.enum(['programming', 'sql']),
  title: z.string().trim().min(3).max(220),
  difficulty: z.enum(['Easy', 'Moderate', 'Hard', 'Advanced']),
  marks: z.number().positive().max(500),
  topics: z.array(z.string()).default([]),
  problem_statement: z.string().min(10),
  input_format: z.string().optional().nullable(),
  output_format: z.string().optional().nullable(),
  constraints_text: z.string().optional().nullable(),
  sample_input: z.string().optional().nullable(),
  sample_output: z.string().optional().nullable(),
  explanation: z.string().optional().nullable(),
  starter_code_python: z.string().optional().nullable(),
  starter_code_java: z.string().optional().nullable(),
  starter_sql: z.string().optional().nullable(),
  sql_schema_name: z.string().trim().regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/).optional().nullable().or(z.literal('')),
  sql_setup_script: z.string().optional().nullable(),
  sql_schema_description: z.string().optional().nullable(),
  sql_expected_query: z.string().optional().nullable(),
  sql_order_sensitive: z.boolean().optional(),
  time_limit_ms: z.number().int().min(1000).max(15000).default(5000),
  test_cases: z.array(testCaseInputSchema).default([]),
  map_to_active_assessment: z.boolean().optional(),
});

async function createQuestion(req, res, next) {
  try {
    const parsed = questionPayloadSchema.parse(req.body);
    const created = await db.withTransaction(async (tx) => {
      const q = (
        await tx.query(
          `INSERT INTO questions (
              question_code, type, title, difficulty, marks, topics,
              problem_statement, input_format, output_format, constraints_text,
              sample_input, sample_output, explanation,
              starter_code_python, starter_code_java, starter_sql,
              sql_schema_name, sql_setup_script, sql_schema_description,
              sql_expected_query, sql_order_sensitive, time_limit_ms, created_by
           ) VALUES (
              $1,$2,$3,$4,$5,$6::jsonb,
              $7,$8,$9,$10,
              $11,$12,$13,
              $14,$15,$16,
              $17,$18,$19,
              $20,$21,$22,$23
           ) RETURNING *`,
          [
            parsed.question_code.toUpperCase(),
            parsed.type,
            parsed.title,
            parsed.difficulty,
            parsed.marks,
            JSON.stringify(parsed.topics),
            parsed.problem_statement,
            parsed.input_format || null,
            parsed.output_format || null,
            parsed.constraints_text || null,
            parsed.sample_input || null,
            parsed.sample_output || null,
            parsed.explanation || null,
            parsed.starter_code_python || null,
            parsed.starter_code_java || null,
            parsed.starter_sql || null,
            parsed.sql_schema_name || null,
            parsed.sql_setup_script || null,
            parsed.sql_schema_description || null,
            parsed.sql_expected_query || null,
            parsed.sql_order_sensitive !== false,
            parsed.time_limit_ms,
            req.user.userId,
          ]
        )
      ).rows[0];

      if (parsed.type === 'programming' && parsed.test_cases.length > 0) {
        for (let i = 0; i < parsed.test_cases.length; i++) {
          const tc = parsed.test_cases[i];
          await tx.query(
            `INSERT INTO question_test_cases (question_id, input_data, expected_output, is_hidden, weight, order_index, explanation)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [q.id, tc.input_data, tc.expected_output, tc.is_hidden, tc.weight, i + 1, tc.explanation || null]
          );
        }
      }

      if (parsed.type === 'sql' && parsed.sql_setup_script && parsed.sql_setup_script.trim()) {
        await tx.exec(parsed.sql_setup_script);
      }

      return q;
    });

    return res.status(201).json({ question: { ...created, marks: Number(created.marks) } });
  } catch (err) {
    return next(err);
  }
}

async function updateQuestion(req, res, next) {
  try {
    const questionId = Number(req.params.id);
    const parsed = questionPayloadSchema.partial().parse(req.body);

    const existing = (await db.query('SELECT * FROM questions WHERE id = $1', [questionId])).rows[0];
    if (!existing) return res.status(404).json({ error: 'Question not found.' });

    const updated = await db.withTransaction(async (tx) => {
      const q = (
        await tx.query(
          `UPDATE questions SET
              question_code = COALESCE($2, question_code),
              type = COALESCE($3, type),
              title = COALESCE($4, title),
              difficulty = COALESCE($5, difficulty),
              marks = COALESCE($6, marks),
              topics = COALESCE($7::jsonb, topics),
              problem_statement = COALESCE($8, problem_statement),
              input_format = $9,
              output_format = $10,
              constraints_text = $11,
              sample_input = $12,
              sample_output = $13,
              explanation = $14,
              starter_code_python = $15,
              starter_code_java = $16,
              starter_sql = $17,
              sql_schema_name = $18,
              sql_setup_script = $19,
              sql_schema_description = $20,
              sql_expected_query = $21,
              sql_order_sensitive = COALESCE($22, sql_order_sensitive),
              time_limit_ms = COALESCE($23, time_limit_ms),
              updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [
            questionId,
            parsed.question_code ? parsed.question_code.toUpperCase() : null,
            parsed.type || null,
            parsed.title || null,
            parsed.difficulty || null,
            parsed.marks ?? null,
            parsed.topics ? JSON.stringify(parsed.topics) : null,
            parsed.problem_statement || null,
            parsed.input_format !== undefined ? parsed.input_format : existing.input_format,
            parsed.output_format !== undefined ? parsed.output_format : existing.output_format,
            parsed.constraints_text !== undefined ? parsed.constraints_text : existing.constraints_text,
            parsed.sample_input !== undefined ? parsed.sample_input : existing.sample_input,
            parsed.sample_output !== undefined ? parsed.sample_output : existing.sample_output,
            parsed.explanation !== undefined ? parsed.explanation : existing.explanation,
            parsed.starter_code_python !== undefined ? parsed.starter_code_python : existing.starter_code_python,
            parsed.starter_code_java !== undefined ? parsed.starter_code_java : existing.starter_code_java,
            parsed.starter_sql !== undefined ? parsed.starter_sql : existing.starter_sql,
            parsed.sql_schema_name !== undefined ? (parsed.sql_schema_name || null) : existing.sql_schema_name,
            parsed.sql_setup_script !== undefined ? parsed.sql_setup_script : existing.sql_setup_script,
            parsed.sql_schema_description !== undefined ? parsed.sql_schema_description : existing.sql_schema_description,
            parsed.sql_expected_query !== undefined ? parsed.sql_expected_query : existing.sql_expected_query,
            parsed.sql_order_sensitive ?? null,
            parsed.time_limit_ms ?? null,
          ]
        )
      ).rows[0];

      if (parsed.marks !== undefined) {
        await tx.query(
          'UPDATE assessment_questions SET marks_override = $2 WHERE question_id = $1',
          [questionId, parsed.marks]
        );
      }

      if (Array.isArray(parsed.test_cases)) {
        await tx.query('DELETE FROM question_test_cases WHERE question_id = $1', [questionId]);
        for (let i = 0; i < parsed.test_cases.length; i++) {
          const tc = parsed.test_cases[i];
          await tx.query(
            `INSERT INTO question_test_cases (question_id, input_data, expected_output, is_hidden, weight, order_index, explanation)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [questionId, tc.input_data, tc.expected_output, tc.is_hidden, tc.weight, i + 1, tc.explanation || null]
          );
        }
      }

      if (q.type === 'sql' && parsed.sql_setup_script && parsed.sql_setup_script.trim()) {
        await tx.exec(parsed.sql_setup_script);
      }

      return q;
    });

    return res.json({ question: { ...updated, marks: Number(updated.marks) } });
  } catch (err) {
    return next(err);
  }
}

async function deleteQuestion(req, res, next) {
  try {
    const questionId = Number(req.params.id);
    const del = await db.query('DELETE FROM questions WHERE id = $1 RETURNING id, question_code', [questionId]);
    if (del.rows.length === 0) return res.status(404).json({ error: 'Question not found.' });
    return res.json({ deleted: del.rows[0] });
  } catch (err) {
    return next(err);
  }
}

async function verifyQuestionSql(req, res, next) {
  try {
    const questionId = Number(req.params.id);
    const q = (await db.query('SELECT * FROM questions WHERE id = $1', [questionId])).rows[0];
    if (!q || q.type !== 'sql') return res.status(404).json({ error: 'SQL question not found.' });

    const sqlToRun = (req.body?.sql || q.sql_expected_query || '').trim();
    const valid = validateCandidateSql(sqlToRun);
    if (!valid.ok) return res.status(400).json({ error: valid.error });

    const result = await runSingleQueryInSandbox(q.sql_schema_name, valid.executableSql, 5000);
    return res.json({ result });
  } catch (err) {
    return next(err);
  }
}

async function listResults(req, res, next) {
  try {
    await sweepExpiredSessions();
    const rows = (
      await db.query(
        `SELECT r.*, c.candidate_code, c.full_name AS candidate_name, c.email AS candidate_email, c.institution,
                a.title AS assessment_title, a.code AS assessment_code,
                s.started_at, s.submitted_at, s.auto_submitted, s.fullscreen_exits, s.tab_switches, s.window_blurs
         FROM assessment_results r
         JOIN candidates c ON r.candidate_id = c.id
         JOIN assessments a ON r.assessment_id = a.id
         JOIN assessment_sessions s ON r.session_id = s.id
         ORDER BY r.evaluated_at DESC`
      )
    ).rows;

    return res.json({
      results: rows.map((r) => ({
        ...r,
        total_marks_obtained: Number(r.total_marks_obtained),
        total_max_marks: Number(r.total_max_marks),
        percentage: Number(r.percentage),
        section_a_marks: Number(r.section_a_marks),
        section_a_max: Number(r.section_a_max),
        section_b_marks: Number(r.section_b_marks),
        section_b_max: Number(r.section_b_max),
        question_breakdown: r.question_breakdown_json || [],
      })),
    });
  } catch (err) {
    return next(err);
  }
}

async function getResultDetails(req, res, next) {
  try {
    const sessionId = Number(req.params.sessionId);
    const resultRow = (
      await db.query(
        `SELECT r.*, c.candidate_code, c.full_name AS candidate_name, c.email AS candidate_email, c.institution,
                a.title AS assessment_title, s.started_at, s.submitted_at, s.status AS session_status,
                s.auto_submitted, s.fullscreen_exits, s.tab_switches, s.window_blurs
         FROM assessment_results r
         JOIN candidates c ON r.candidate_id = c.id
         JOIN assessments a ON r.assessment_id = a.id
         JOIN assessment_sessions s ON r.session_id = s.id
         WHERE r.session_id = $1`,
        [sessionId]
      )
    ).rows[0];
    if (!resultRow) return res.status(404).json({ error: 'Result not found.' });

    const submissions = (
      await db.query(
        `SELECT s.*, q.question_code, q.title AS question_title, q.type AS question_type, q.difficulty
         FROM submissions s
         JOIN questions q ON s.question_id = q.id
         WHERE s.session_id = $1
         ORDER BY s.submitted_at DESC`,
        [sessionId]
      )
    ).rows;

    const subIds = submissions.map((s) => s.id);
    let codeResults = [];
    let sqlResults = [];
    if (subIds.length > 0) {
      codeResults = (
        await db.query('SELECT * FROM code_execution_results WHERE submission_id = ANY($1::int[]) ORDER BY id ASC', [subIds])
      ).rows;
      sqlResults = (
        await db.query('SELECT * FROM sql_execution_results WHERE submission_id = ANY($1::int[]) ORDER BY id ASC', [subIds])
      ).rows;
    }

    const codeMap = new Map();
    for (const cr of codeResults) {
      if (!codeMap.has(cr.submission_id)) codeMap.set(cr.submission_id, []);
      codeMap.get(cr.submission_id).push(cr);
    }
    const sqlMap = new Map();
    for (const sr of sqlResults) {
      sqlMap.set(sr.submission_id, sr);
    }

    const violations = (
      await db.query('SELECT * FROM violation_logs WHERE session_id = $1 ORDER BY occurred_at DESC', [sessionId])
    ).rows;

    return res.json({
      result: {
        ...resultRow,
        total_marks_obtained: Number(resultRow.total_marks_obtained),
        total_max_marks: Number(resultRow.total_max_marks),
        percentage: Number(resultRow.percentage),
        section_a_marks: Number(resultRow.section_a_marks),
        section_b_marks: Number(resultRow.section_b_marks),
        question_breakdown: resultRow.question_breakdown_json || [],
      },
      submissions: submissions.map((s) => ({
        ...s,
        marks_awarded: Number(s.marks_awarded),
        max_marks: Number(s.max_marks),
        code_execution_results: codeMap.get(s.id) || [],
        sql_execution_result: sqlMap.get(s.id) || null,
      })),
      violations,
    });
  } catch (err) {
    return next(err);
  }
}

function csvEscape(value) {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

async function exportResults(req, res, next) {
  try {
    const format = (req.query.format || 'csv').toLowerCase();
    const rows = (
      await db.query(
        `SELECT c.candidate_code, c.full_name, c.email, c.institution,
                a.title AS assessment_title,
                r.section_a_marks, r.section_b_marks,
                r.total_marks_obtained, r.total_max_marks, r.percentage, r.passed,
                r.completion_status, s.fullscreen_exits, s.tab_switches, s.submitted_at
         FROM assessment_results r
         JOIN candidates c ON r.candidate_id = c.id
         JOIN assessments a ON r.assessment_id = a.id
         JOIN assessment_sessions s ON r.session_id = s.id
         ORDER BY r.evaluated_at DESC`
      )
    ).rows;

    const headers = [
      'Candidate ID', 'Full Name', 'Email', 'Institution', 'Assessment',
      'Section A (Code)', 'Section B (SQL)', 'Total Marks', 'Max Marks',
      'Percentage (%)', 'Result', 'Completion Status', 'Fullscreen Exits',
      'Tab Switches', 'Submitted At',
    ];

    if (format === 'xlsx') {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'Velai Illa Pattadhari Assessment';
      const sheet = workbook.addWorksheet('Assessment Results');
      sheet.addRow(headers);
      sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };

      for (const r of rows) {
        sheet.addRow([
          r.candidate_code,
          r.full_name,
          r.email,
          r.institution || '',
          r.assessment_title,
          Number(r.section_a_marks),
          Number(r.section_b_marks),
          Number(r.total_marks_obtained),
          Number(r.total_max_marks),
          Number(r.percentage),
          r.passed ? 'PASS' : 'FAIL',
          r.completion_status,
          r.fullscreen_exits,
          r.tab_switches,
          r.submitted_at ? new Date(r.submitted_at).toISOString() : '',
        ]);
      }
      sheet.columns.forEach((col) => { col.width = 18; });

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="assessment_results.xlsx"');
      await workbook.xlsx.write(res);
      return res.end();
    }

    const lines = [headers.map(csvEscape).join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.candidate_code,
          r.full_name,
          r.email,
          r.institution || '',
          r.assessment_title,
          Number(r.section_a_marks),
          Number(r.section_b_marks),
          Number(r.total_marks_obtained),
          Number(r.total_max_marks),
          Number(r.percentage),
          r.passed ? 'PASS' : 'FAIL',
          r.completion_status,
          r.fullscreen_exits,
          r.tab_switches,
          r.submitted_at ? new Date(r.submitted_at).toISOString() : '',
        ]
          .map(csvEscape)
          .join(',')
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="assessment_results.csv"');
    return res.send(lines.join('\r\n'));
  } catch (err) {
    return next(err);
  }
}

async function listViolations(req, res, next) {
  try {
    const typeFilter = (req.query.type || '').trim();
    const search = (req.query.search || '').trim();
    const params = [];
    const conditions = [];

    if (typeFilter && typeFilter !== 'all') {
      params.push(typeFilter);
      conditions.push(`v.violation_type = $${params.length}`);
    }
    if (search) {
      params.push(`%${search.toLowerCase()}%`);
      conditions.push(`(LOWER(c.full_name) LIKE $${params.length} OR LOWER(c.candidate_code) LIKE $${params.length})`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = (
      await db.query(
        `SELECT v.*, c.full_name AS candidate_name, c.candidate_code, c.email AS candidate_email,
                s.status AS session_status, s.fullscreen_exits, s.tab_switches
         FROM violation_logs v
         JOIN candidates c ON v.candidate_id = c.id
         JOIN assessment_sessions s ON v.session_id = s.id
         ${where}
         ORDER BY v.occurred_at DESC
         LIMIT 250`,
        params
      )
    ).rows;

    return res.json({ violations: rows });
  } catch (err) {
    return next(err);
  }
}

async function listAssessments(req, res, next) {
  try {
    const rows = (await db.query('SELECT * FROM assessments ORDER BY id ASC')).rows;
    return res.json({
      assessments: rows.map((a) => ({
        ...a,
        total_marks: Number(a.total_marks),
        pass_percentage: Number(a.pass_percentage),
        negative_marking_value: Number(a.negative_marking_value),
      })),
    });
  } catch (err) {
    return next(err);
  }
}

async function updateAssessment(req, res, next) {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      title: z.string().trim().min(3).max(200).optional(),
      duration_minutes: z.number().int().min(15).max(300).optional(),
      pass_percentage: z.number().min(0).max(100).optional(),
      negative_marking_enabled: z.boolean().optional(),
      negative_marking_value: z.number().min(0).max(100).optional(),
    });
    const parsed = schema.parse(req.body);

    const updated = (
      await db.query(
        `UPDATE assessments SET
            title = COALESCE($2, title),
            duration_minutes = COALESCE($3, duration_minutes),
            pass_percentage = COALESCE($4, pass_percentage),
            negative_marking_enabled = COALESCE($5, negative_marking_enabled),
            negative_marking_value = COALESCE($6, negative_marking_value),
            updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
          id,
          parsed.title ?? null,
          parsed.duration_minutes ?? null,
          parsed.pass_percentage ?? null,
          parsed.negative_marking_enabled ?? null,
          parsed.negative_marking_value ?? null,
        ]
      )
    ).rows[0];

    if (!updated) return res.status(404).json({ error: 'Assessment not found.' });
    return res.json({
      assessment: {
        ...updated,
        total_marks: Number(updated.total_marks),
        pass_percentage: Number(updated.pass_percentage),
        negative_marking_value: Number(updated.negative_marking_value),
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getOverview,
  listCandidates,
  getCandidateDetail,
  listQuestions,
  createQuestion,
  updateQuestion,
  deleteQuestion,
  verifyQuestionSql,
  listResults,
  getResultDetails,
  exportResults,
  listViolations,
  listAssessments,
  updateAssessment,
};
