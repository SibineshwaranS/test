const { z } = require('zod');
const db = require('../database/db');
const { executeCode } = require('../code_executor/sandbox');
const {
  buildTimerPayload,
  computeRemainingSeconds,
  evaluateProgrammingSubmission,
  evaluateSqlSubmission,
  evaluateAndFinalizeSession,
} = require('../services/evaluationService');

function sanitizeQuestionForCandidate(q, sampleTestCases = []) {
  return {
    id: q.id,
    question_code: q.question_code,
    section: q.section,
    question_order: q.question_order,
    type: q.type,
    title: q.title,
    difficulty: q.difficulty,
    marks: Number(q.max_marks ?? q.marks),
    topics: q.topics || [],
    problem_statement: q.problem_statement,
    input_format: q.input_format,
    output_format: q.output_format,
    constraints_text: q.constraints_text,
    sample_input: q.sample_input,
    sample_output: q.sample_output,
    explanation: q.explanation,
    starter_code_python: q.starter_code_python,
    starter_code_java: q.starter_code_java,
    starter_sql: q.starter_sql,
    sql_schema_description: q.sql_schema_description,
    sql_sample_tables: q.sql_sample_tables_json || [],
    sql_schema_label: q.sql_schema_name ? 'isolated_assessment_sandbox' : null,
    time_limit_ms: q.time_limit_ms,
    sample_test_cases: sampleTestCases,
    hidden_test_case_count: Number(q.hidden_count || 0),
    // Explicitly strip sql_expected_query and sql_setup_script!
  };
}

async function getActiveAssessment(req, res, next) {
  try {
    const assessment = (
      await db.query(
        `SELECT id, code, title, description, duration_minutes, total_marks, pass_percentage,
                negative_marking_enabled, negative_marking_value, supported_languages, instructions_json
         FROM assessments
         WHERE is_active = TRUE
         ORDER BY id ASC
         LIMIT 1`
      )
    ).rows[0];

    if (!assessment) {
      return res.status(404).json({ error: 'No active assessment found.' });
    }

    const questions = (
      await db.query(
        `SELECT aq.section, aq.question_order, COALESCE(aq.marks_override, q.marks) AS marks,
                q.id, q.title, q.type, q.difficulty, q.topics
         FROM assessment_questions aq
         JOIN questions q ON aq.question_id = q.id
         WHERE aq.assessment_id = $1
         ORDER BY aq.question_order ASC`,
        [assessment.id]
      )
    ).rows;

    let session = null;
    if (req.user?.candidateId) {
      const s = (
        await db.query(
          'SELECT * FROM assessment_sessions WHERE candidate_id = $1 AND assessment_id = $2',
          [req.user.candidateId, assessment.id]
        )
      ).rows[0];
      if (s) {
        if (s.status === 'in_progress' && computeRemainingSeconds(s.expires_at) <= 0) {
          const finalized = await evaluateAndFinalizeSession(s.id, { autoSubmitted: true });
          session = { ...finalized.session, timer: buildTimerPayload(finalized.session) };
        } else {
          session = { ...s, timer: buildTimerPayload(s) };
        }
      }
    }

    return res.json({
      assessment: {
        ...assessment,
        total_marks: Number(assessment.total_marks),
        pass_percentage: Number(assessment.pass_percentage),
        negative_marking_value: Number(assessment.negative_marking_value),
        question_count: questions.length,
        questions: questions.map((q) => ({ ...q, marks: Number(q.marks) })),
      },
      session,
    });
  } catch (err) {
    return next(err);
  }
}

async function startAssessment(req, res, next) {
  try {
    const assessmentId = Number(req.params.id);
    const candidateId = req.user.candidateId;
    if (!candidateId) {
      return res.status(403).json({ error: 'Only candidates can start an assessment.' });
    }

    const assessment = (
      await db.query('SELECT * FROM assessments WHERE id = $1 AND is_active = TRUE', [assessmentId])
    ).rows[0];
    if (!assessment) {
      return res.status(404).json({ error: 'Assessment not found or inactive.' });
    }

    let session = (
      await db.query(
        'SELECT * FROM assessment_sessions WHERE candidate_id = $1 AND assessment_id = $2',
        [candidateId, assessmentId]
      )
    ).rows[0];

    if (!session) {
      const startedAt = new Date();
      const expiresAt = new Date(startedAt.getTime() + Number(assessment.duration_minutes) * 60 * 1000);
      session = (
        await db.query(
          `INSERT INTO assessment_sessions (candidate_id, assessment_id, status, started_at, expires_at, last_activity_at)
           VALUES ($1,$2,'in_progress',$3,$4,NOW())
           RETURNING *`,
          [candidateId, assessmentId, startedAt.toISOString(), expiresAt.toISOString()]
        )
      ).rows[0];

      // Seed initial answer rows with starter code
      const qRows = (
        await db.query(
          `SELECT q.id, q.type, q.starter_code_python, q.starter_code_java, q.starter_sql
           FROM assessment_questions aq
           JOIN questions q ON aq.question_id = q.id
           WHERE aq.assessment_id = $1
           ORDER BY aq.question_order ASC`,
          [assessmentId]
        )
      ).rows;

      for (let i = 0; i < qRows.length; i++) {
        const q = qRows[i];
        const defaultLang = q.type === 'sql' ? 'sql' : 'python';
        const starter = q.type === 'sql' ? (q.starter_sql || '') : (q.starter_code_python || '');
        const codeByLang =
          q.type === 'sql'
            ? { sql: q.starter_sql || '' }
            : { python: q.starter_code_python || '', java: q.starter_code_java || '' };

        await db.query(
          `INSERT INTO candidate_answers (
              session_id, question_id, selected_language, source_code, code_by_language, status, visited_at
           ) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)
           ON CONFLICT (session_id, question_id) DO NOTHING`,
          [
            session.id,
            q.id,
            defaultLang,
            starter,
            JSON.stringify(codeByLang),
            i === 0 ? 'visited' : 'not_visited',
            i === 0 ? new Date().toISOString() : null,
          ]
        );
      }
    } else if (session.status === 'in_progress' && computeRemainingSeconds(session.expires_at) <= 0) {
      await evaluateAndFinalizeSession(session.id, { autoSubmitted: true });
      return res.status(409).json({
        error: 'Your assessment time has already expired and was automatically submitted.',
        sessionId: session.id,
        status: 'expired',
      });
    } else if (session.status !== 'in_progress') {
      return res.status(409).json({
        error: 'You have already completed and submitted this assessment.',
        sessionId: session.id,
        status: session.status,
      });
    }

    return res.json({
      session: {
        ...session,
        timer: buildTimerPayload(session),
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getCurrentSession(req, res, next) {
  try {
    const candidateId = req.user.candidateId;
    const session = (
      await db.query(
        `SELECT s.*, a.title AS assessment_title, a.code AS assessment_code,
                a.duration_minutes, a.total_marks, a.pass_percentage,
                a.negative_marking_enabled, a.negative_marking_value
         FROM assessment_sessions s
         JOIN assessments a ON s.assessment_id = a.id
         WHERE s.candidate_id = $1
         ORDER BY s.created_at DESC
         LIMIT 1`,
        [candidateId]
      )
    ).rows[0];

    if (!session) {
      return res.json({ session: null, questions: [], answers: {}, submissionsByQuestion: {} });
    }

    // Check expiration on backend
    if (session.status === 'in_progress' && computeRemainingSeconds(session.expires_at) <= 0) {
      const finalized = await evaluateAndFinalizeSession(session.id, { autoSubmitted: true });
      session.status = finalized.session.status;
      session.submitted_at = finalized.session.submitted_at;
      session.auto_submitted = finalized.session.auto_submitted;
    }

    const qRows = (
      await db.query(
        `SELECT aq.section, aq.question_order, COALESCE(aq.marks_override, q.marks) AS max_marks,
                q.*,
                (SELECT COUNT(*)::int FROM question_test_cases tc WHERE tc.question_id = q.id AND tc.is_hidden = TRUE) AS hidden_count
         FROM assessment_questions aq
         JOIN questions q ON aq.question_id = q.id
         WHERE aq.assessment_id = $1
         ORDER BY aq.question_order ASC`,
        [session.assessment_id]
      )
    ).rows;

    const sampleTcRows = (
      await db.query(
        `SELECT id, question_id, input_data, expected_output, order_index, explanation
         FROM question_test_cases
         WHERE question_id = ANY($1::int[]) AND is_hidden = FALSE
         ORDER BY order_index ASC, id ASC`,
        [qRows.map((q) => q.id)]
      )
    ).rows;

    const sampleMap = new Map();
    for (const tc of sampleTcRows) {
      if (!sampleMap.has(tc.question_id)) sampleMap.set(tc.question_id, []);
      sampleMap.get(tc.question_id).push(tc);
    }

    const questions = qRows.map((q) => sanitizeQuestionForCandidate(q, sampleMap.get(q.id) || []));

    const ansRows = (
      await db.query('SELECT * FROM candidate_answers WHERE session_id = $1', [session.id])
    ).rows;
    const answers = {};
    for (const a of ansRows) {
      answers[a.question_id] = {
        question_id: a.question_id,
        selected_language: a.selected_language,
        source_code: a.source_code,
        code_by_language: a.code_by_language || {},
        status: a.status,
        is_marked_for_review: a.is_marked_for_review,
        updated_at: a.updated_at,
      };
    }

    const subRows = (
      await db.query(
        `SELECT id, question_id, submission_type, language, status, marks_awarded, max_marks,
                passed_test_cases, total_test_cases, execution_time_ms, error_message, submitted_at
         FROM submissions
         WHERE session_id = $1
         ORDER BY submitted_at DESC`,
        [session.id]
      )
    ).rows;

    const submissionsByQuestion = {};
    for (const sub of subRows) {
      if (!submissionsByQuestion[sub.question_id]) submissionsByQuestion[sub.question_id] = [];
      if (submissionsByQuestion[sub.question_id].length < 8) {
        submissionsByQuestion[sub.question_id].push({
          ...sub,
          marks_awarded: Number(sub.marks_awarded),
          max_marks: Number(sub.max_marks),
        });
      }
    }

    return res.json({
      session: {
        id: session.id,
        assessment_id: session.assessment_id,
        assessment_title: session.assessment_title,
        assessment_code: session.assessment_code,
        duration_minutes: session.duration_minutes,
        total_marks: Number(session.total_marks),
        pass_percentage: Number(session.pass_percentage),
        negative_marking_enabled: session.negative_marking_enabled,
        negative_marking_value: Number(session.negative_marking_value),
        status: session.status,
        started_at: session.started_at,
        expires_at: session.expires_at,
        submitted_at: session.submitted_at,
        auto_submitted: session.auto_submitted,
        fullscreen_exits: session.fullscreen_exits,
        tab_switches: session.tab_switches,
        window_blurs: session.window_blurs,
        timer: buildTimerPayload(session),
      },
      questions,
      answers,
      submissionsByQuestion,
    });
  } catch (err) {
    return next(err);
  }
}

async function verifyActiveCandidateSession(sessionId, candidateId) {
  const session = (
    await db.query('SELECT * FROM assessment_sessions WHERE id = $1 AND candidate_id = $2', [sessionId, candidateId])
  ).rows[0];
  if (!session) {
    const err = new Error('Assessment session not found.');
    err.statusCode = 404;
    throw err;
  }
  if (session.status !== 'in_progress') {
    const err = new Error('Assessment has already been submitted or expired.');
    err.statusCode = 409;
    err.sessionStatus = session.status;
    throw err;
  }
  if (computeRemainingSeconds(session.expires_at) <= 0) {
    await evaluateAndFinalizeSession(session.id, { autoSubmitted: true });
    const err = new Error('Time expired. Assessment was automatically submitted.');
    err.statusCode = 409;
    err.sessionStatus = 'expired';
    throw err;
  }
  return session;
}

const saveAnswerSchema = z.object({
  questionId: z.number().int().positive(),
  selectedLanguage: z.enum(['python', 'java', 'sql']),
  sourceCode: z.string().max(100000),
  codeByLanguage: z.record(z.string()).optional(),
  status: z.enum(['not_visited', 'visited', 'answered', 'marked_for_review']).optional(),
  isMarkedForReview: z.boolean().optional(),
});

async function saveAnswer(req, res, next) {
  try {
    const sessionId = Number(req.params.sessionId);
    const session = await verifyActiveCandidateSession(sessionId, req.user.candidateId);
    const parsed = saveAnswerSchema.parse(req.body);

    const existing = (
      await db.query(
        'SELECT * FROM candidate_answers WHERE session_id = $1 AND question_id = $2',
        [session.id, parsed.questionId]
      )
    ).rows[0];

    const mergedCodeByLang = {
      ...(existing?.code_by_language || {}),
      ...(parsed.codeByLanguage || {}),
      [parsed.selectedLanguage]: parsed.sourceCode,
    };

    const nextReview =
      typeof parsed.isMarkedForReview === 'boolean'
        ? parsed.isMarkedForReview
        : Boolean(existing?.is_marked_for_review);

    let nextStatus = parsed.status || existing?.status || 'visited';
    if (nextReview) nextStatus = 'marked_for_review';
    else if (existing?.status === 'answered' && nextStatus === 'visited') nextStatus = 'answered';

    const saved = (
      await db.query(
        `INSERT INTO candidate_answers (
            session_id, question_id, selected_language, source_code, code_by_language,
            status, is_marked_for_review, visited_at, updated_at
         ) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,NOW(),NOW())
         ON CONFLICT (session_id, question_id) DO UPDATE SET
            selected_language = EXCLUDED.selected_language,
            source_code = EXCLUDED.source_code,
            code_by_language = EXCLUDED.code_by_language,
            status = EXCLUDED.status,
            is_marked_for_review = EXCLUDED.is_marked_for_review,
            visited_at = COALESCE(candidate_answers.visited_at, NOW()),
            updated_at = NOW()
         RETURNING question_id, selected_language, source_code, code_by_language, status, is_marked_for_review, updated_at`,
        [
          session.id,
          parsed.questionId,
          parsed.selectedLanguage,
          parsed.sourceCode,
          JSON.stringify(mergedCodeByLang),
          nextStatus,
          nextReview,
        ]
      )
    ).rows[0];

    await db.query('UPDATE assessment_sessions SET last_activity_at = NOW() WHERE id = $1', [session.id]);

    return res.json({ saved, timer: buildTimerPayload(session) });
  } catch (err) {
    return next(err);
  }
}

const runOrSubmitSchema = z.object({
  questionId: z.number().int().positive(),
  language: z.enum(['python', 'java', 'sql']),
  sourceCode: z.string().min(1, 'Code/query cannot be empty').max(100000),
  customInput: z.string().max(20000).optional(),
});

async function runCodeOrSql(req, res, next) {
  try {
    const sessionId = Number(req.params.sessionId);
    const session = await verifyActiveCandidateSession(sessionId, req.user.candidateId);
    const parsed = runOrSubmitSchema.parse(req.body);

    const q = (
      await db.query(
        `SELECT aq.section, COALESCE(aq.marks_override, q.marks) AS max_marks, q.*
         FROM assessment_questions aq
         JOIN questions q ON aq.question_id = q.id
         WHERE aq.assessment_id = $1 AND q.id = $2`,
        [session.assessment_id, parsed.questionId]
      )
    ).rows[0];

    if (!q) {
      return res.status(404).json({ error: 'Question not found in this assessment.' });
    }

    // Persist draft before running
    await db.query(
      `INSERT INTO candidate_answers (session_id, question_id, selected_language, source_code, status, visited_at, updated_at)
       VALUES ($1,$2,$3,$4,'visited',NOW(),NOW())
       ON CONFLICT (session_id, question_id) DO UPDATE SET
         selected_language = EXCLUDED.selected_language,
         source_code = EXCLUDED.source_code,
         updated_at = NOW()`,
      [session.id, q.id, parsed.language, parsed.sourceCode]
    );

    if (q.type === 'sql') {
      const outcome = await evaluateSqlSubmission({
        session,
        question: q,
        queryText: parsed.sourceCode,
        maxMarks: Number(q.max_marks),
        evaluate: false,
        submissionType: 'run',
      });
      return res.json({ mode: 'sql', type: 'run', ...outcome, timer: buildTimerPayload(session) });
    }

    // Programming question
    if (!['python', 'java'].includes(parsed.language)) {
      return res.status(400).json({ error: 'Please select Python or Java for programming questions.' });
    }

    if (parsed.customInput !== undefined && parsed.customInput !== null && parsed.customInput.length > 0) {
      const exec = await executeCode({
        language: parsed.language,
        sourceCode: parsed.sourceCode,
        testCases: [{ input_data: parsed.customInput, expected_output: null, is_hidden: false }],
        timeLimitMs: q.time_limit_ms || 5000,
      });
      return res.json({
        mode: 'custom',
        type: 'run',
        status: exec.status,
        totalTimeMs: Math.round(exec.totalTimeMs || 0),
        errorMessage: exec.errorMessage,
        output: exec.results[0]?.actualOutput ?? '',
        results: exec.results.map((r, i) => ({ index: i + 1, isHidden: false, ...r })),
        timer: buildTimerPayload(session),
      });
    }

    // Run against visible sample test cases only
    const sampleTcs = (
      await db.query(
        `SELECT id, input_data, expected_output, is_hidden, weight, order_index
         FROM question_test_cases
         WHERE question_id = $1 AND is_hidden = FALSE
         ORDER BY order_index ASC, id ASC`,
        [q.id]
      )
    ).rows;

    const exec = await executeCode({
      language: parsed.language,
      sourceCode: parsed.sourceCode,
      testCases: sampleTcs,
      timeLimitMs: q.time_limit_ms || 5000,
    });

    const sub = (
      await db.query(
        `INSERT INTO submissions (
            session_id, question_id, candidate_id, submission_type, language, source_code,
            status, marks_awarded, max_marks, passed_test_cases, total_test_cases,
            execution_time_ms, error_message
         ) VALUES ($1,$2,$3,'run',$4,$5,$6,0,$7,$8,$9,$10,$11)
         RETURNING id, status, passed_test_cases, total_test_cases, execution_time_ms, submitted_at`,
        [
          session.id, q.id, session.candidate_id, parsed.language, parsed.sourceCode,
          exec.status, Number(q.max_marks), exec.passedCount, exec.totalCount,
          Math.round(exec.totalTimeMs || 0), exec.errorMessage || null,
        ]
      )
    ).rows[0];

    return res.json({
      mode: 'sample',
      type: 'run',
      submission: sub,
      status: exec.status,
      passedCount: exec.passedCount,
      totalCount: exec.totalCount,
      totalTimeMs: Math.round(exec.totalTimeMs || 0),
      errorMessage: exec.errorMessage || null,
      results: exec.results.map((r, idx) => ({ index: idx + 1, ...r })),
      timer: buildTimerPayload(session),
    });
  } catch (err) {
    return next(err);
  }
}

async function submitQuestionSolution(req, res, next) {
  try {
    const sessionId = Number(req.params.sessionId);
    const session = await verifyActiveCandidateSession(sessionId, req.user.candidateId);
    const parsed = runOrSubmitSchema.parse(req.body);

    const q = (
      await db.query(
        `SELECT aq.section, COALESCE(aq.marks_override, q.marks) AS max_marks, q.*
         FROM assessment_questions aq
         JOIN questions q ON aq.question_id = q.id
         WHERE aq.assessment_id = $1 AND q.id = $2`,
        [session.assessment_id, parsed.questionId]
      )
    ).rows[0];

    if (!q) {
      return res.status(404).json({ error: 'Question not found in this assessment.' });
    }

    let outcome;
    if (q.type === 'sql') {
      outcome = await evaluateSqlSubmission({
        session,
        question: q,
        queryText: parsed.sourceCode,
        maxMarks: Number(q.max_marks),
        evaluate: true,
        submissionType: 'submit',
      });
    } else {
      if (!['python', 'java'].includes(parsed.language)) {
        return res.status(400).json({ error: 'Please select Python or Java for programming questions.' });
      }
      outcome = await evaluateProgrammingSubmission({
        session,
        question: q,
        language: parsed.language,
        sourceCode: parsed.sourceCode,
        maxMarks: Number(q.max_marks),
        submissionType: 'submit',
      });
    }

    // Mark question answered
    await db.query(
      `INSERT INTO candidate_answers (session_id, question_id, selected_language, source_code, status, is_marked_for_review, visited_at, updated_at)
       VALUES ($1,$2,$3,$4,'answered',FALSE,NOW(),NOW())
       ON CONFLICT (session_id, question_id) DO UPDATE SET
         selected_language = EXCLUDED.selected_language,
         source_code = EXCLUDED.source_code,
         status = CASE WHEN candidate_answers.is_marked_for_review THEN 'marked_for_review' ELSE 'answered' END,
         updated_at = NOW()`,
      [session.id, q.id, parsed.language, parsed.sourceCode]
    );

    return res.json({
      mode: q.type === 'sql' ? 'sql' : 'programming',
      type: 'submit',
      ...outcome,
      timer: buildTimerPayload(session),
    });
  } catch (err) {
    return next(err);
  }
}

const violationSchema = z.object({
  violationType: z.enum(['fullscreen_exit', 'tab_switch', 'window_blur', 'copy_attempt', 'timer_warning']),
  details: z.string().max(500).optional(),
});

async function logViolation(req, res, next) {
  try {
    const sessionId = Number(req.params.sessionId);
    const parsed = violationSchema.parse(req.body);
    const session = (
      await db.query('SELECT * FROM assessment_sessions WHERE id = $1 AND candidate_id = $2', [
        sessionId,
        req.user.candidateId,
      ])
    ).rows[0];
    if (!session) return res.status(404).json({ error: 'Session not found.' });
    if (session.status !== 'in_progress') {
      return res.json({ logged: false, status: session.status });
    }

    await db.query(
      `INSERT INTO violation_logs (session_id, candidate_id, violation_type, details)
       VALUES ($1,$2,$3,$4)`,
      [session.id, session.candidate_id, parsed.violationType, parsed.details || null]
    );

    let updateCol = null;
    if (parsed.violationType === 'fullscreen_exit') updateCol = 'fullscreen_exits = fullscreen_exits + 1';
    else if (parsed.violationType === 'tab_switch') updateCol = 'tab_switches = tab_switches + 1';
    else if (parsed.violationType === 'window_blur') updateCol = 'window_blurs = window_blurs + 1';

    let updated = session;
    if (updateCol) {
      updated = (
        await db.query(
          `UPDATE assessment_sessions SET ${updateCol}, last_activity_at = NOW() WHERE id = $1 RETURNING *`,
          [session.id]
        )
      ).rows[0];
    }

    let autoSubmittedNow = false;
    if (parsed.violationType === 'fullscreen_exit' && updated.fullscreen_exits >= 2) {
      await evaluateAndFinalizeSession(session.id, {
        autoSubmitted: true,
        reason: 'Assessment automatically submitted after exiting full-screen mode a second time.',
      });
      autoSubmittedNow = true;
    }

    return res.json({
      logged: true,
      fullscreen_exits: updated.fullscreen_exits,
      tab_switches: updated.tab_switches,
      window_blurs: updated.window_blurs,
      max_fullscreen_exits: 2,
      auto_submitted: autoSubmittedNow,
      session_status: autoSubmittedNow ? 'expired' : updated.status,
    });
  } catch (err) {
    return next(err);
  }
}

async function heartbeat(req, res, next) {
  try {
    const sessionId = Number(req.params.sessionId);
    const session = (
      await db.query('SELECT * FROM assessment_sessions WHERE id = $1 AND candidate_id = $2', [
        sessionId,
        req.user.candidateId,
      ])
    ).rows[0];
    if (!session) return res.status(404).json({ error: 'Session not found.' });

    if (session.status !== 'in_progress') {
      return res.json({ status: session.status, expired: true, timer: buildTimerPayload(session) });
    }

    const remaining = computeRemainingSeconds(session.expires_at);
    if (remaining <= 0) {
      const finalized = await evaluateAndFinalizeSession(session.id, {
        autoSubmitted: true,
        reason: 'Assessment auto-submitted upon backend timer expiration.',
      });
      return res.json({
        status: finalized.session.status,
        expired: true,
        auto_submitted: true,
        timer: buildTimerPayload(finalized.session),
      });
    }

    let warn15Trigger = false;
    let warn5Trigger = false;

    if (remaining <= 15 * 60 && !session.warning_15_sent) {
      warn15Trigger = true;
      await db.query('UPDATE assessment_sessions SET warning_15_sent = TRUE, last_activity_at = NOW() WHERE id = $1', [session.id]);
      await db.query(
        `INSERT INTO violation_logs (session_id, candidate_id, violation_type, details)
         VALUES ($1,$2,'timer_warning','15-minute warning displayed to candidate.')`,
        [session.id, session.candidate_id]
      );
      session.warning_15_sent = true;
    } else if (remaining <= 5 * 60 && !session.warning_5_sent) {
      warn5Trigger = true;
      await db.query('UPDATE assessment_sessions SET warning_5_sent = TRUE, last_activity_at = NOW() WHERE id = $1', [session.id]);
      await db.query(
        `INSERT INTO violation_logs (session_id, candidate_id, violation_type, details)
         VALUES ($1,$2,'timer_warning','5-minute final warning displayed to candidate.')`,
        [session.id, session.candidate_id]
      );
      session.warning_5_sent = true;
    } else {
      await db.query('UPDATE assessment_sessions SET last_activity_at = NOW() WHERE id = $1', [session.id]);
    }

    return res.json({
      status: 'in_progress',
      expired: false,
      trigger_warning_15: warn15Trigger,
      trigger_warning_5: warn5Trigger,
      timer: buildTimerPayload(session),
    });
  } catch (err) {
    return next(err);
  }
}

async function finishAssessment(req, res, next) {
  try {
    const sessionId = Number(req.params.sessionId);
    const session = (
      await db.query('SELECT * FROM assessment_sessions WHERE id = $1 AND candidate_id = $2', [
        sessionId,
        req.user.candidateId,
      ])
    ).rows[0];
    if (!session) return res.status(404).json({ error: 'Session not found.' });

    const isAuto = Boolean(req.body?.autoSubmitted) || computeRemainingSeconds(session.expires_at) <= 0;
    const outcome = await evaluateAndFinalizeSession(sessionId, { autoSubmitted: isAuto });

    return res.json({
      alreadyFinalized: outcome.alreadyFinalized,
      sessionStatus: outcome.session.status,
      resultId: outcome.result.id,
      sessionId,
    });
  } catch (err) {
    return next(err);
  }
}

async function getSessionResult(req, res, next) {
  try {
    const sessionId = Number(req.params.sessionId);
    const candidateId = req.user.candidateId;

    const row = (
      await db.query(
        `SELECT r.*, s.started_at, s.submitted_at, s.expires_at, s.status AS session_status,
                s.auto_submitted, s.fullscreen_exits, s.tab_switches,
                c.candidate_code, c.full_name, c.email,
                a.title AS assessment_title, a.code AS assessment_code, a.pass_percentage,
                a.negative_marking_enabled, a.negative_marking_value
         FROM assessment_results r
         JOIN assessment_sessions s ON r.session_id = s.id
         JOIN candidates c ON r.candidate_id = c.id
         JOIN assessments a ON r.assessment_id = a.id
         WHERE r.session_id = $1 AND ($2::int IS NULL OR r.candidate_id = $2)`,
        [sessionId, req.user.role === 'admin' ? null : candidateId]
      )
    ).rows[0];

    if (!row) {
      return res.status(404).json({ error: 'Assessment result not yet available.' });
    }

    return res.json({
      result: {
        id: row.id,
        session_id: row.session_id,
        candidate_name: row.full_name,
        candidate_code: row.candidate_code,
        candidate_email: row.email,
        assessment_title: row.assessment_title,
        assessment_code: row.assessment_code,
        completion_status: row.completion_status,
        session_status: row.session_status,
        auto_submitted: row.auto_submitted,
        total_marks_obtained: Number(row.total_marks_obtained),
        total_max_marks: Number(row.total_max_marks),
        percentage: Number(row.percentage),
        pass_percentage: Number(row.pass_percentage),
        passed: row.passed,
        section_a_marks: Number(row.section_a_marks),
        section_a_max: Number(row.section_a_max),
        section_b_marks: Number(row.section_b_marks),
        section_b_max: Number(row.section_b_max),
        question_breakdown: row.question_breakdown_json || [],
        fullscreen_exits: row.fullscreen_exits,
        tab_switches: row.tab_switches,
        started_at: row.started_at,
        submitted_at: row.submitted_at,
        evaluated_at: row.evaluated_at,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getPublicLeaderboard(_req, res, next) {
  try {
    const rows = (
      await db.query(
        `SELECT
            c.candidate_code AS username,
            c.full_name,
            COALESCE(s.status, 'not_started') AS status,
            r.total_marks_obtained,
            r.total_max_marks,
            r.percentage,
            r.section_a_marks,
            r.section_b_marks,
            r.elapsed_seconds,
            r.question_breakdown_json,
            r.evaluated_at
         FROM candidates c
         LEFT JOIN assessment_sessions s ON s.candidate_id = c.id
         LEFT JOIN assessment_results r ON r.session_id = s.id
         ORDER BY
            CASE WHEN r.total_marks_obtained IS NOT NULL THEN 0
                 WHEN s.status = 'in_progress' THEN 1
                 ELSE 2 END ASC,
            COALESCE(r.total_marks_obtained, -1) DESC,
            COALESCE(r.elapsed_seconds, 999999) ASC,
            c.full_name ASC`
      )
    ).rows;

    const rankings = rows.map((row, idx) => {
      const breakdown = Array.isArray(row.question_breakdown_json) ? row.question_breakdown_json : [];
      const correctness = breakdown.reduce((s, q) => s + Number(q.correctness_marks || 0), 0);
      const efficiency = breakdown.reduce((s, q) => s + Number(q.efficiency_marks || 0), 0);
      const speed = breakdown.reduce((s, q) => s + Number(q.speed_marks || 0), 0);
      const hasScore = row.total_marks_obtained !== null;

      return {
        rank: hasScore ? idx + 1 : null,
        username: row.username,
        full_name: row.full_name,
        status: row.status,
        total_marks: hasScore ? Number(row.total_marks_obtained) : null,
        max_marks: hasScore ? Number(row.total_max_marks) : 200,
        percentage: hasScore ? Number(row.percentage) : null,
        section_a_marks: hasScore ? Number(row.section_a_marks) : null,
        section_b_marks: hasScore ? Number(row.section_b_marks) : null,
        correctness_marks: hasScore ? Number(correctness.toFixed(2)) : null,
        efficiency_marks: hasScore ? Number(efficiency.toFixed(2)) : null,
        speed_marks: hasScore ? Number(speed.toFixed(2)) : null,
        elapsed_seconds: row.elapsed_seconds !== null ? Number(row.elapsed_seconds) : null,
        evaluated_at: row.evaluated_at || null,
      };
    });

    return res.json({ rankings });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getActiveAssessment,
  startAssessment,
  getCurrentSession,
  saveAnswer,
  runCodeOrSql,
  submitQuestionSolution,
  logViolation,
  heartbeat,
  finishAssessment,
  getSessionResult,
  getPublicLeaderboard,
};
