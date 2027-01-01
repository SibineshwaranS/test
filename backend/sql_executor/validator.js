const BLOCKED_KEYWORDS = [
  'INSERT', 'UPDATE', 'DELETE', 'DROP', 'ALTER', 'TRUNCATE', 'CREATE',
  'GRANT', 'REVOKE', 'COPY', 'VACUUM', 'ANALYZE', 'CLUSTER', 'REINDEX',
  'LOCK', 'CALL', 'EXECUTE', 'PREPARE', 'DEALLOCATE', 'LISTEN', 'NOTIFY',
  'LOAD', 'DISCARD', 'SECURITY', 'OWNER', 'RENAME', 'COMMENT', 'MERGE',
  'RESET', 'CHECKPOINT', 'REFRESH', 'DO',
];

const BLOCKED_PATTERNS = [
  { regex: /\bPG_SLEEP\s*\(/i, reason: 'pg_sleep() is not permitted.' },
  { regex: /\bPG_READ_FILE\b|\bPG_READ_BINARY_FILE\b|\bPG_LS_DIR\b|\bLO_IMPORT\b|\bLO_EXPORT\b/i, reason: 'Server filesystem functions are blocked.' },
  { regex: /\bDBLINK\b|\bPG_TERMINATE_BACKEND\b|\bPG_CANCEL_BACKEND\b/i, reason: 'Administrative PostgreSQL functions are blocked.' },
  { regex: /\bSET\s+(LOCAL\s+|SESSION\s+)?(SEARCH_PATH|ROLE|SESSION|TRANSACTION)/i, reason: 'Modifying session configuration is not permitted.' },
  { regex: /\b(PUBLIC|PG_CATALOG|INFORMATION_SCHEMA|PG_TOAST)\s*\./i, reason: 'Cross-schema and system catalog access is blocked.' },
  {
    regex: /\b(users|candidates|assessments|questions|question_test_cases|assessment_questions|assessment_sessions|candidate_answers|submissions|code_execution_results|sql_execution_results|violation_logs|assessment_results|pg_shadow|pg_authid|pg_roles|pg_user)\b/i,
    reason: 'Access to application or system security tables is forbidden.',
  },
];

/**
 * Strips SQL comments (-- ... and /* ... *\/) and single-quoted string literals
 * so keyword inspection avoids false positives inside string constants or comments.
 */
function stripLiteralsAndComments(sql) {
  let out = '';
  let i = 0;
  const len = sql.length;

  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];

    // Line comment --
    if (ch === '-' && next === '-') {
      i += 2;
      while (i < len && sql[i] !== '\n') i++;
      out += ' ';
      continue;
    }

    // Block comment /* ... */
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
      i += 2;
      out += ' ';
      continue;
    }

    // Single-quoted string literal '...'
    if (ch === "'") {
      i++;
      while (i < len) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          i++;
          break;
        }
        i++;
      }
      out += " '' ";
      continue;
    }

    // Dollar-quoted literal $$...$$ (block in candidate ANSI SQL)
    if (ch === '$' && next === '$') {
      return { error: 'Dollar-quoted strings ($$) are not permitted in ANSI SQL queries.' };
    }

    out += ch;
    i++;
  }

  return { sanitized: out };
}

function validateCandidateSql(rawSql) {
  if (!rawSql || typeof rawSql !== 'string' || !rawSql.trim()) {
    return { ok: false, error: 'SQL query cannot be empty.' };
  }
  if (rawSql.length > 30000) {
    return { ok: false, error: 'SQL query exceeds maximum allowed size (30 KB).' };
  }

  const stripped = stripLiteralsAndComments(rawSql);
  if (stripped.error) {
    return { ok: false, error: stripped.error };
  }

  const clean = stripped.sanitized.trim();
  if (!clean) {
    return { ok: false, error: 'SQL query contains only comments or whitespace.' };
  }

  // Strip a single trailing semicolon, disallow any stacked semicolons
  const withoutTrailingSemi = clean.replace(/;+\s*$/, '').trim();
  if (withoutTrailingSemi.includes(';')) {
    return { ok: false, error: 'Multiple SQL statements are not allowed. Submit a single SELECT or WITH query.' };
  }

  // Must start with SELECT or WITH (ANSI SQL DQL)
  if (!/^(SELECT|WITH)\b/i.test(withoutTrailingSemi)) {
    return { ok: false, error: 'Only read-only ANSI SQL SELECT or WITH ... SELECT queries are permitted.' };
  }

  // Block SELECT ... INTO (creates tables)
  if (/\bINTO\b/i.test(withoutTrailingSemi)) {
    return { ok: false, error: 'SELECT ... INTO is not permitted.' };
  }

  // Block DML/DDL keywords
  for (const kw of BLOCKED_KEYWORDS) {
    const regex = new RegExp(`\\b${kw}\\b`, 'i');
    if (regex.test(withoutTrailingSemi)) {
      return { ok: false, error: `Forbidden SQL keyword detected: ${kw}. Only read-only queries are allowed.` };
    }
  }

  // Block dangerous functions & application table references
  for (const rule of BLOCKED_PATTERNS) {
    if (rule.regex.test(withoutTrailingSemi)) {
      return { ok: false, error: rule.reason };
    }
  }

  // Clean trailing semicolon on original query so Postgres receives a single statement cleanly
  const executableSql = rawSql.trim().replace(/;+\s*$/, '');
  return { ok: true, executableSql };
}

module.exports = {
  validateCandidateSql,
  stripLiteralsAndComments,
};
