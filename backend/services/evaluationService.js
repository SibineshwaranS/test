const db = require('../database/db');
const { executeCode } = require('../code_executor/sandbox');
const { executeCandidateSql } = require('../sql_executor/executor');

function computeRemainingSeconds(expiresAt) {
  const diff = new Date(expiresAt).getTime() - Date.now();
  return Math.max(0, Math.floor(diff / 1000));
}

function buildTimerPayload(session) {
  const remainingSeconds = computeRemainingSeconds(session.expires_at);
  const isExpired = remainingSeconds <= 0 && session.status === 'in_progress';
  return {
    server_time: new Date().toISOString(),
    started_at: session.started_at,
    expires_at: session.expires_at,
    remaining_seconds: remainingSeconds,
    is_expired: isExpired,
    warning_15_active: remainingSeconds <= 15 * 60 && remainingSeconds > 5 * 60,
    warning_5_active: remainingSeconds <= 5 * 60 && remainingSeconds > 0,
    warning_15_sent: Boolean(session.warning_15_sent),
    warning_5_sent: Boolean(session.warning_5_sent),
  };
}

function computeSpeedFactor(startedAt, submittedAt = new Date(), durationMinutes = 90) {
  const elapsedMin = Math.max(0, (new Date(submittedAt).getTime() - new Date(startedAt).getTime()) / 60000);
  const fullWindow = Math.min(25, durationMinutes * 0.3);
  if (elapsedMin <= fullWindow) return 1.0;
  if (elapsedMin >= durationMinutes) return 0.2;
  const ratio = (elapsedMin - fullWindow) / Math.max(1, durationMinutes - fullWindow);
  return Math.max(0.2, 1.0 - ratio * 0.8);
}

function computeCodeEfficiencyFactor(language, totalRunMs, testCount) {
  const avgMs = testCount > 0 ? totalRunMs / testCount : totalRunMs;
  const fastThreshold = language === 'java' ? 140 : 100;
  const slowThreshold = language === 'java' ? 450 : 380;
  if (avgMs <= fastThreshold) return 1.0;
  if (avgMs >= slowThreshold) return 0.3;
  return 1.0 - ((avgMs - fastThreshold) / (slowThreshold - fastThreshold)) * 0.7;
}

function computeSqlEfficiencyFactor(execMs) {
  if (execMs <= 40) return 1.0;
  if (execMs >= 500) return 0.3;
  return 1.0 - ((execMs - 40) / 460) * 0.7;
}

/**
 * Evaluates a candidate's programming question submission against ALL test cases
 * (visible + hidden) using: 75% Correctness + 15% Code Efficiency + 10% Submission Speed.
 */
async function evaluateProgrammingSubmission({ session, question, language, sourceCode, maxMarks, submissionType = 'submit' }) {
  const tcRows = (
    await db.query(
      `SELECT id, input_data, expected_output, is_hidden, weight, order_index, explanation
       FROM question_test_cases
       WHERE question_id = $1
       ORDER BY order_index ASC, id ASC`,
      [question.id]
    )
  ).rows;

  const exec = await executeCode({
    language,
    sourceCode,
    testCases: tcRows,
    timeLimitMs: question.time_limit_ms || 5000,
  });

  const totalWeight = tcRows.reduce((acc, tc) => acc + Number(tc.weight || 1), 0) || tcRows.length || 1;
  let passedWeight = 0;
  tcRows.forEach((tc, idx) => {
    if (exec.results[idx]?.passed) {
      passedWeight += Number(tc.weight || 1);
    }
  });

  const correctnessRatio = tcRows.length > 0 ? passedWeight / totalWeight : 0;
  const maxM = Number(maxMarks);
  const runOnlyMs = Math.max(1, (exec.totalTimeMs || 0) - (exec.compileTimeMs || 0));

  let correctnessMarks = 0;
  let efficiencyMarks = 0;
  let speedMarks = 0;
  let marksAwarded = 0;

  if (submissionType !== 'run' && tcRows.length > 0) {
    correctnessMarks = Number((correctnessRatio * maxM * 0.75).toFixed(2));
    const effFactor = computeCodeEfficiencyFactor(language, runOnlyMs, tcRows.length);
    const spdFactor = computeSpeedFactor(session.started_at, new Date(), session.duration_minutes || 90);
    // Efficiency and speed scale strictly with correctness so wrong code gets 0
    efficiencyMarks = Number((correctnessRatio * effFactor * maxM * 0.15).toFixed(2));
    speedMarks = Number((correctnessRatio * spdFactor * maxM * 0.10).toFixed(2));
    marksAwarded = Number(Math.min(maxM, correctnessMarks + efficiencyMarks + speedMarks).toFixed(2));
  }

  const subRow = (
    await db.query(
      `INSERT INTO submissions (
          session_id, question_id, candidate_id, submission_type, language, source_code,
          status, marks_awarded, correctness_marks, efficiency_marks, speed_marks,
          max_marks, passed_test_cases, total_test_cases,
          execution_time_ms, error_message
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       RETURNING *`,
      [
        session.id,
        question.id,
        session.candidate_id,
        submissionType,
        language,
        sourceCode,
        exec.status,
        marksAwarded,
        correctnessMarks,
        efficiencyMarks,
        speedMarks,
        maxM,
        exec.passedCount,
        exec.totalCount,
        Math.round(exec.totalTimeMs || 0),
        exec.errorMessage || null,
      ]
    )
  ).rows[0];

  for (const r of exec.results) {
    await db.query(
      `INSERT INTO code_execution_results (
          submission_id, test_case_id, is_hidden, input_data, expected_output,
          actual_output, passed, execution_time_ms, error_message
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        subRow.id,
        r.testCaseId,
        r.isHidden,
        r.inputData,
        r.expectedOutput,
        r.actualOutput,
        r.passed,
        Math.round(r.executionTimeMs || 0),
        r.errorMessage || null,
      ]
    );
  }

  // Return candidate-safe results (never expose hidden test case inputs/outputs!)
  const safeResults = exec.results.map((r, idx) =>
    r.isHidden
      ? {
          index: idx + 1,
          isHidden: true,
          passed: r.passed,
          executionTimeMs: r.executionTimeMs,
          status: r.passed ? 'passed' : (r.errorMessage ? 'error' : 'failed'),
          // Intentionally omit inputData, expectedOutput, actualOutput for hidden tests
        }
      : {
          index: idx + 1,
          isHidden: false,
          inputData: r.inputData,
          expectedOutput: r.expectedOutput,
          actualOutput: r.actualOutput,
          passed: r.passed,
          executionTimeMs: r.executionTimeMs,
          errorMessage: r.errorMessage,
          status: r.passed ? 'passed' : (r.errorMessage ? 'error' : 'failed'),
        }
  );

  return {
    submission: subRow,
    marksAwarded,
    correctnessMarks,
    efficiencyMarks,
    speedMarks,
    maxMarks: maxM,
    status: exec.status,
    passedCount: exec.passedCount,
    totalCount: exec.totalCount,
    totalTimeMs: Math.round(exec.totalTimeMs || 0),
    errorMessage: exec.errorMessage || null,
    results: safeResults,
  };
}

/**
 * Evaluates a candidate's ANSI SQL query inside an isolated read-only PostgreSQL schema
 * using: 80% Correctness + 10% Query Efficiency + 10% Submission Speed.
 */
async function evaluateSqlSubmission({ session, question, queryText, maxMarks, evaluate = true, submissionType = 'submit' }) {
  const exec = await executeCandidateSql({
    schemaName: question.sql_schema_name,
    queryText,
    expectedQuery: evaluate ? question.sql_expected_query : null,
    orderSensitive: question.sql_order_sensitive !== false,
    evaluate,
  });

  const maxM = Number(maxMarks);
  let correctnessMarks = 0;
  let efficiencyMarks = 0;
  let speedMarks = 0;
  let marksAwarded = 0;

  if (evaluate && exec.expectedMatch) {
    correctnessMarks = Number((maxM * 0.80).toFixed(2));
    efficiencyMarks = Number((computeSqlEfficiencyFactor(exec.executionTimeMs || 0) * maxM * 0.10).toFixed(2));
    speedMarks = Number((computeSpeedFactor(session.started_at, new Date(), session.duration_minutes || 90) * maxM * 0.10).toFixed(2));
    marksAwarded = Number(Math.min(maxM, correctnessMarks + efficiencyMarks + speedMarks).toFixed(2));
  }

  const subRow = (
    await db.query(
      `INSERT INTO submissions (
          session_id, question_id, candidate_id, submission_type, language, source_code,
          status, marks_awarded, correctness_marks, efficiency_marks, speed_marks,
          max_marks, passed_test_cases, total_test_cases,
          execution_time_ms, error_message
       ) VALUES ($1,$2,$3,$4,'sql',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       RETURNING *`,
      [
        session.id,
        question.id,
        session.candidate_id,
        submissionType,
        queryText,
        exec.status,
        marksAwarded,
        correctnessMarks,
        efficiencyMarks,
        speedMarks,
        maxM,
        evaluate ? (exec.expectedMatch ? 1 : 0) : (exec.executionStatus === 'success' ? 1 : 0),
        1,
        Math.round(exec.executionTimeMs || 0),
        exec.errorMessage || null,
      ]
    )
  ).rows[0];

  await db.query(
    `INSERT INTO sql_execution_results (
        submission_id, executed_query, column_names_json, rows_json, row_count,
        expected_match, execution_status, execution_time_ms, error_message
     ) VALUES ($1,$2,$3::jsonb,$4::jsonb,$5,$6,$7,$8,$9)`,
    [
      subRow.id,
      queryText,
      JSON.stringify(exec.columns || []),
      JSON.stringify((exec.rows || []).slice(0, 100)),
      exec.rowCount || 0,
      Boolean(exec.expectedMatch),
      exec.executionStatus || 'error',
      Math.round(exec.executionTimeMs || 0),
      exec.errorMessage || null,
    ]
  );

  return {
    submission: subRow,
    marksAwarded,
    correctnessMarks,
    efficiencyMarks,
    speedMarks,
    maxMarks: maxM,
    status: exec.status,
    executionStatus: exec.executionStatus,
    columns: exec.columns || [],
    rows: exec.rows || [],
    rowCount: exec.rowCount || 0,
    truncated: Boolean(exec.truncated),
    expectedMatch: Boolean(exec.expectedMatch),
    matchMessage: exec.matchMessage,
    executionTimeMs: Math.round(exec.executionTimeMs || 0),
    errorMessage: exec.errorMessage || null,
  };
}

/**
 * Finalizes an assessment session, evaluates any unsaved/unsubmitted drafts safely,
 * computes total scorecard with negative marking policy, and prevents duplicate finalization.
 */
async function evaluateAndFinalizeSession(sessionId, { autoSubmitted = false, reason = null } = {}) {
  const sessRes = await db.query(
    `SELECT s.*, a.duration_minutes, a.pass_percentage, a.negative_marking_enabled, a.negative_marking_value, a.total_marks AS assessment_total_marks
     FROM assessment_sessions s
     JOIN assessments a ON s.assessment_id = a.id
     WHERE s.id = $1`,
    [sessionId]
  );
  if (sessRes.rows.length === 0) {
    const err = new Error('Assessment session not found.');
    err.statusCode = 404;
    throw err;
  }
  const session = sessRes.rows[0];

  // Return existing result if already finalized (prevents duplicate submissions)
  const existingResult = await db.query('SELECT * FROM assessment_results WHERE session_id = $1', [sessionId]);
  if (existingResult.rows.length > 0) {
    return { alreadyFinalized: true, result: existingResult.rows[0], session };
  }

  // Fetch all assessment questions
  const aqRows = (
    await db.query(
      `SELECT aq.section, aq.question_order, COALESCE(aq.marks_override, q.marks) AS max_marks, q.*
       FROM assessment_questions aq
       JOIN questions q ON aq.question_id = q.id
       WHERE aq.assessment_id = $1
       ORDER BY aq.question_order ASC`,
      [session.assessment_id]
    )
  ).rows;

  const ansRows = (
    await db.query('SELECT * FROM candidate_answers WHERE session_id = $1', [sessionId])
  ).rows;
  const ansMap = new Map(ansRows.map((a) => [a.question_id, a]));

  const breakdown = [];
  let sectionAMarks = 0;
  let sectionAMax = 0;
  let sectionBMarks = 0;
  let sectionBMax = 0;
  let totalNegativeDeduction = 0;

  for (const q of aqRows) {
    const maxMarks = Number(q.max_marks);
    if (q.section === 'A') sectionAMax += maxMarks;
    else sectionBMax += maxMarks;

    // Pick best official submit/final submission for this question
    let bestSub = (
      await db.query(
        `SELECT * FROM submissions
         WHERE session_id = $1 AND question_id = $2 AND submission_type IN ('submit', 'final')
         ORDER BY marks_awarded DESC, submitted_at DESC
         LIMIT 1`,
        [sessionId, q.id]
      )
    ).rows[0];

    const draft = ansMap.get(q.id);

    // If no formal submission exists, evaluate the saved draft if it differs from starter code / is non-empty
    if (!bestSub && draft && draft.source_code && draft.source_code.trim()) {
      const starter =
        draft.selected_language === 'python'
          ? (q.starter_code_python || '')
          : draft.selected_language === 'java'
          ? (q.starter_code_java || '')
          : (q.starter_sql || '');
      const hasEdits = draft.source_code.trim() !== starter.trim();
      if (hasEdits) {
        try {
          if (q.type === 'programming' && ['python', 'java'].includes(draft.selected_language)) {
            const evalRes = await evaluateProgrammingSubmission({
              session,
              question: q,
              language: draft.selected_language,
              sourceCode: draft.source_code,
              maxMarks,
              submissionType: 'final',
            });
            bestSub = evalRes.submission;
          } else if (q.type === 'sql') {
            const evalRes = await evaluateSqlSubmission({
              session,
              question: q,
              queryText: draft.source_code,
              maxMarks,
              evaluate: true,
              submissionType: 'final',
            });
            bestSub = evalRes.submission;
          }
        } catch (err) {
          console.error('[FINALIZE EVAL ERROR]', q.question_code, err.message);
        }
      }
    }

    let marksAwarded = bestSub ? Number(bestSub.marks_awarded) : 0;
    const status = bestSub ? bestSub.status : (draft && draft.status === 'answered' ? 'failed' : 'unattempted');

    // Apply negative marking if enabled and candidate submitted a wrong (0-mark) attempt
    if (
      session.negative_marking_enabled &&
      bestSub &&
      marksAwarded === 0 &&
      Number(session.negative_marking_value) > 0
    ) {
      totalNegativeDeduction += Number(session.negative_marking_value);
    }

    if (q.section === 'A') sectionAMarks += marksAwarded;
    else sectionBMarks += marksAwarded;

    breakdown.push({
      question_id: q.id,
      question_code: q.question_code,
      question_order: q.question_order,
      section: q.section,
      title: q.title,
      type: q.type,
      difficulty: q.difficulty,
      language: bestSub ? bestSub.language : (draft ? draft.selected_language : (q.type === 'sql' ? 'sql' : 'python')),
      marks_awarded: Number(marksAwarded.toFixed(2)),
      correctness_marks: bestSub ? Number(bestSub.correctness_marks || 0) : 0,
      efficiency_marks: bestSub ? Number(bestSub.efficiency_marks || 0) : 0,
      speed_marks: bestSub ? Number(bestSub.speed_marks || 0) : 0,
      max_marks: maxMarks,
      status,
      execution_time_ms: bestSub ? Number(bestSub.execution_time_ms || 0) : 0,
      passed_test_cases: bestSub ? bestSub.passed_test_cases : 0,
      total_test_cases: bestSub ? bestSub.total_test_cases : (q.type === 'sql' ? 1 : 0),
    });
  }

  const elapsedSeconds = Math.max(
    1,
    Math.round((Date.now() - new Date(session.started_at).getTime()) / 1000)
  );

  const totalMax = Number((sectionAMax + sectionBMax).toFixed(2)) || Number(session.assessment_total_marks) || 200;
  const rawTotal = sectionAMarks + sectionBMarks - totalNegativeDeduction;
  const totalObtained = Number(Math.max(0, rawTotal).toFixed(2));
  const percentage = totalMax > 0 ? Number(((totalObtained / totalMax) * 100).toFixed(2)) : 0;
  const passed = percentage >= Number(session.pass_percentage || 60);
  const finalSessionStatus = autoSubmitted ? 'expired' : 'submitted';
  const completionStatus = autoSubmitted ? 'auto_submitted' : 'completed';

  const result = await db.withTransaction(async (tx) => {
    const updSess = await tx.query(
      `UPDATE assessment_sessions
       SET status = $2,
           submitted_at = COALESCE(submitted_at, NOW()),
           auto_submitted = $3,
           last_activity_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [sessionId, finalSessionStatus, Boolean(autoSubmitted)]
    );

    const insRes = await tx.query(
      `INSERT INTO assessment_results (
          session_id, candidate_id, assessment_id, total_marks_obtained, total_max_marks,
          percentage, passed, section_a_marks, section_a_max, section_b_marks, section_b_max,
          question_breakdown_json, elapsed_seconds, completion_status, evaluated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,NOW())
       ON CONFLICT (session_id) DO NOTHING
       RETURNING *`,
      [
        sessionId,
        session.candidate_id,
        session.assessment_id,
        totalObtained,
        totalMax,
        percentage,
        passed,
        Number(sectionAMarks.toFixed(2)),
        Number(sectionAMax.toFixed(2)),
        Number(sectionBMarks.toFixed(2)),
        Number(sectionBMax.toFixed(2)),
        JSON.stringify(breakdown),
        elapsedSeconds,
        completionStatus,
      ]
    );

    if (autoSubmitted) {
      await tx.query(
        `INSERT INTO violation_logs (session_id, candidate_id, violation_type, details)
         VALUES ($1,$2,'auto_submit',$3)`,
        [sessionId, session.candidate_id, reason || 'Assessment automatically submitted when backend timer expired.']
      );
    }

    let finalResult = insRes.rows[0];
    if (!finalResult) {
      finalResult = (await tx.query('SELECT * FROM assessment_results WHERE session_id = $1', [sessionId])).rows[0];
    }

    return { alreadyFinalized: false, result: finalResult, session: updSess.rows[0] };
  });

  return result;
}

/**
 * Periodically auto-submits any in-progress sessions whose backend timer expired.
 */
async function sweepExpiredSessions() {
  try {
    const expired = await db.query(
      `SELECT id FROM assessment_sessions
       WHERE status = 'in_progress' AND expires_at <= NOW()`
    );
    for (const row of expired.rows) {
      await evaluateAndFinalizeSession(row.id, {
        autoSubmitted: true,
        reason: 'Timer expired on backend server — assessment auto-submitted.',
      });
    }
  } catch (err) {
    console.error('[SWEEPER ERROR]', err.message);
  }
}

module.exports = {
  computeRemainingSeconds,
  buildTimerPayload,
  evaluateProgrammingSubmission,
  evaluateSqlSubmission,
  evaluateAndFinalizeSession,
  sweepExpiredSessions,
};
