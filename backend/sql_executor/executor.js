const db = require('../database/db');
const { validateCandidateSql } = require('./validator');

const SQL_TIMEOUT_MS = Number(process.env.SQL_TIMEOUT_MS) || 3000;
const SQL_MAX_ROWS = Number(process.env.SQL_MAX_ROWS) || 500;

function normalizeCellValue(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number(value.toFixed(4));
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed);
      if (Number.isFinite(n)) return Number(n.toFixed(4));
    }
    return trimmed;
  }
  return JSON.stringify(value);
}

function serializeCellForDisplay(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'boolean') return value;
  if (typeof value === 'object') return JSON.stringify(value);
  return value;
}

function rowsEqual(rowA, rowB) {
  if (rowA.length !== rowB.length) return false;
  for (let i = 0; i < rowA.length; i++) {
    const a = normalizeCellValue(rowA[i]);
    const b = normalizeCellValue(rowB[i]);
    if (a === null && b === null) continue;
    if (a === null || b === null) return false;
    if (typeof a === 'number' && typeof b === 'number') {
      if (Math.abs(a - b) > 0.01) return false;
    } else if (String(a) !== String(b)) {
      return false;
    }
  }
  return true;
}

function compareResultSets(actualCols, actualRows, expectedCols, expectedRows, orderSensitive = true) {
  if (actualCols.length !== expectedCols.length) {
    return {
      matched: false,
      reason: `Column count mismatch: expected ${expectedCols.length} columns (${expectedCols.join(', ')}), got ${actualCols.length}.`,
    };
  }
  if (actualRows.length !== expectedRows.length) {
    return {
      matched: false,
      reason: `Row count mismatch: expected ${expectedRows.length} rows, got ${actualRows.length}.`,
    };
  }

  // Convert object rows to positional arrays matching column order
  const normActual = actualRows.map((row) => actualCols.map((c) => row[c]));
  const normExpected = expectedRows.map((row) => expectedCols.map((c) => row[c]));

  if (orderSensitive) {
    for (let i = 0; i < normExpected.length; i++) {
      if (!rowsEqual(normActual[i], normExpected[i])) {
        return {
          matched: false,
          reason: `Row ${i + 1} does not match expected output (check values, rounding, or ORDER BY clause).`,
        };
      }
    }
    return { matched: true, reason: 'Output matches expected result set exactly!' };
  }

  const keyFor = (row) => JSON.stringify(row.map((v) => normalizeCellValue(v)));
  const sortedA = normActual.map(keyFor).sort();
  const sortedE = normExpected.map(keyFor).sort();
  for (let i = 0; i < sortedE.length; i++) {
    if (sortedA[i] !== sortedE[i]) {
      return { matched: false, reason: 'Returned rows do not match the expected dataset.' };
    }
  }
  return { matched: true, reason: 'Output matches expected result set!' };
}

async function runSingleQueryInSandbox(schemaName, sql, timeoutMs = SQL_TIMEOUT_MS) {
  const start = Date.now();
  const res = await db.withSqlSandbox(schemaName, timeoutMs, async (tx) => {
    return tx.query(sql);
  });
  const executionTimeMs = Date.now() - start;
  const columns = (res.fields || []).map((f) => f.name);
  const allRows = (res.rows || []).map((row) => {
    const clean = {};
    for (const col of columns) {
      clean[col] = serializeCellForDisplay(row[col]);
    }
    return clean;
  });

  return {
    columns,
    rows: allRows.slice(0, SQL_MAX_ROWS),
    totalRowCount: allRows.length,
    truncated: allRows.length > SQL_MAX_ROWS,
    executionTimeMs,
  };
}

/**
 * Validates and executes a candidate ANSI SQL query inside an isolated read-only
 * PostgreSQL schema transaction, optionally grading it against an expected query.
 */
async function executeCandidateSql({ schemaName, queryText, expectedQuery = null, orderSensitive = true, evaluate = false }) {
  const validation = validateCandidateSql(queryText);
  if (!validation.ok) {
    return {
      status: 'sql_error',
      executionStatus: 'blocked',
      columns: [],
      rows: [],
      rowCount: 0,
      truncated: false,
      expectedMatch: false,
      matchMessage: validation.error,
      executionTimeMs: 0,
      errorMessage: validation.error,
    };
  }

  let candidateResult;
  try {
    candidateResult = await runSingleQueryInSandbox(schemaName, validation.executableSql, SQL_TIMEOUT_MS);
  } catch (err) {
    return {
      status: 'sql_error',
      executionStatus: 'error',
      columns: [],
      rows: [],
      rowCount: 0,
      truncated: false,
      expectedMatch: false,
      matchMessage: err.message,
      executionTimeMs: 0,
      errorMessage: err.message,
    };
  }

  if (!evaluate || !expectedQuery) {
    return {
      status: 'passed',
      executionStatus: 'success',
      columns: candidateResult.columns,
      rows: candidateResult.rows,
      rowCount: candidateResult.totalRowCount,
      truncated: candidateResult.truncated,
      expectedMatch: false,
      matchMessage: `Query executed successfully (${candidateResult.totalRowCount} row${candidateResult.totalRowCount === 1 ? '' : 's'} returned in ${candidateResult.executionTimeMs} ms).`,
      executionTimeMs: candidateResult.executionTimeMs,
      errorMessage: null,
    };
  }

  try {
    const expectedValidation = validateCandidateSql(expectedQuery);
    const expectedSql = expectedValidation.ok ? expectedValidation.executableSql : expectedQuery.trim().replace(/;+\s*$/, '');
    const expectedResult = await runSingleQueryInSandbox(schemaName, expectedSql, SQL_TIMEOUT_MS);

    const comparison = compareResultSets(
      candidateResult.columns,
      candidateResult.rows,
      expectedResult.columns,
      expectedResult.rows,
      orderSensitive
    );

    return {
      status: comparison.matched ? 'passed' : 'failed',
      executionStatus: comparison.matched ? 'matched' : 'mismatch',
      columns: candidateResult.columns,
      rows: candidateResult.rows,
      rowCount: candidateResult.totalRowCount,
      truncated: candidateResult.truncated,
      expectedMatch: comparison.matched,
      matchMessage: comparison.reason,
      expectedRowCount: expectedResult.totalRowCount,
      expectedColumns: expectedResult.columns,
      executionTimeMs: candidateResult.executionTimeMs,
      errorMessage: comparison.matched ? null : comparison.reason,
    };
  } catch (err) {
    return {
      status: 'error',
      executionStatus: 'eval_error',
      columns: candidateResult.columns,
      rows: candidateResult.rows,
      rowCount: candidateResult.totalRowCount,
      truncated: candidateResult.truncated,
      expectedMatch: false,
      matchMessage: `Evaluation error: ${err.message}`,
      executionTimeMs: candidateResult.executionTimeMs,
      errorMessage: `Evaluation error: ${err.message}`,
    };
  }
}

module.exports = {
  executeCandidateSql,
  runSingleQueryInSandbox,
  compareResultSets,
};
