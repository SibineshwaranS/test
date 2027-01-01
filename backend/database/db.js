const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { PGlite } = require('@electric-sql/pglite');

let mode = null; // 'postgres' | 'pglite'
let pool = null;
let directPool = null; // Unpooled pool for DDL / migrations / isolated SQL sandbox on Neon
let pglite = null;
let pgliteMutex = Promise.resolve();

function enqueuePglite(task) {
  const run = pgliteMutex.then(task, task);
  pgliteMutex = run.catch(() => {});
  return run;
}

function normalizeResult(res) {
  return {
    rows: res?.rows || [],
    rowCount: typeof res?.rowCount === 'number' ? res.rowCount : (res?.affectedRows ?? (res?.rows?.length || 0)),
    fields: (res?.fields || []).map((f) => ({ name: f.name, dataTypeID: f.dataTypeID })),
  };
}

function buildSslConfig(connectionString) {
  if (process.env.DATABASE_SSL === 'true') return { rejectUnauthorized: true };
  if (/neon\.tech/i.test(connectionString) || /sslmode=require/i.test(connectionString)) {
    return { rejectUnauthorized: true };
  }
  return undefined;
}

async function initDatabase() {
  if (mode) return { mode };

  const dbUrl = (process.env.DATABASE_URL || '').trim();
  const unpooledUrl = (process.env.DATABASE_URL_UNPOOLED || dbUrl).trim();

  if (dbUrl) {
    try {
      const candidatePool = new Pool({
        connectionString: dbUrl,
        ssl: buildSslConfig(dbUrl),
        max: 15,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
      });
      candidatePool.on('error', (err) => {
        console.warn('[DB] Idle PostgreSQL client error:', err.message);
      });
      await candidatePool.query('SELECT 1');

      pool = candidatePool;

      // Dedicated unpooled pool for DDL/migrations and strict transaction sandbox (best practice on Neon)
      if (unpooledUrl && unpooledUrl !== dbUrl) {
        directPool = new Pool({
          connectionString: unpooledUrl,
          ssl: buildSslConfig(unpooledUrl),
          max: 5,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 10000,
        });
        directPool.on('error', (err) => {
          console.warn('[DB] Idle unpooled PostgreSQL client error:', err.message);
        });
        await directPool.query('SELECT 1');
      } else {
        directPool = pool;
      }

      mode = 'postgres';
      const isNeon = /neon\.tech/i.test(dbUrl);
      console.log(
        `[DB] Connected to ${isNeon ? 'Neon PostgreSQL' : 'external PostgreSQL'} (${
          directPool !== pool ? 'pooled + unpooled' : 'single pool'
        }).`
      );
      return { mode, provider: isNeon ? 'neon' : 'postgres' };
    } catch (err) {
      console.warn(`[DB] External PostgreSQL unreachable (${err.message}). Falling back to embedded PostgreSQL (PGlite).`);
    }
  }

  const dataDir = path.resolve(__dirname, '../data/pglite');
  fs.mkdirSync(dataDir, { recursive: true });
  pglite = new PGlite(dataDir);
  await pglite.waitReady;
  mode = 'pglite';
  console.log(`[DB] Embedded real PostgreSQL (PGlite) ready at ${dataDir}`);
  return { mode, provider: 'pglite' };
}

function getDatabaseMode() {
  return mode;
}

function isNeonDatabase() {
  return mode === 'postgres' && /neon\.tech/i.test(process.env.DATABASE_URL || '');
}

async function query(text, params = []) {
  if (!mode) await initDatabase();
  if (mode === 'postgres') {
    const res = await pool.query(text, params);
    return normalizeResult(res);
  }
  return enqueuePglite(async () => {
    const res = await pglite.query(text, params);
    return normalizeResult(res);
  });
}

async function exec(sqlScript) {
  if (!mode) await initDatabase();
  if (mode === 'postgres') {
    const target = directPool || pool;
    const res = await target.query(sqlScript);
    return res;
  }
  return enqueuePglite(async () => {
    return pglite.exec(sqlScript);
  });
}

async function withTransaction(fn) {
  if (!mode) await initDatabase();
  if (mode === 'postgres') {
    const target = directPool || pool;
    const client = await target.connect();
    try {
      await client.query('BEGIN');
      const tx = {
        query: async (t, p = []) => normalizeResult(await client.query(t, p)),
        exec: async (s) => client.query(s),
      };
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch (_) {}
      throw err;
    } finally {
      client.release();
    }
  }

  return enqueuePglite(async () => {
    await pglite.exec('BEGIN');
    try {
      const tx = {
        query: async (t, p = []) => normalizeResult(await pglite.query(t, p)),
        exec: async (s) => pglite.exec(s),
      };
      const result = await fn(tx);
      await pglite.exec('COMMIT');
      return result;
    } catch (err) {
      try { await pglite.exec('ROLLBACK'); } catch (_) {}
      throw err;
    }
  });
}

/**
 * Executes a candidate SQL query inside a strictly isolated, read-only PostgreSQL
 * transaction scoped to the question's dedicated schema and ALWAYS rolls back.
 */
async function withSqlSandbox(schemaName, timeoutMs, fn) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schemaName)) {
    throw new Error('Invalid sandbox schema identifier');
  }
  const safeTimeout = Math.max(500, Math.min(Number(timeoutMs) || 3000, 10000));

  if (!mode) await initDatabase();

  const runSandbox = async (runner) => {
    await runner.exec('BEGIN');
    try {
      await runner.exec(`SET LOCAL search_path TO "${schemaName}";`);
      await runner.exec(`SET LOCAL statement_timeout = '${safeTimeout}ms';`);
      await runner.exec('SET LOCAL transaction_read_only = on;');
      const tx = {
        query: async (t, p = []) => normalizeResult(await runner.query(t, p)),
      };
      return await fn(tx);
    } finally {
      try { await runner.exec('ROLLBACK'); } catch (_) {}
    }
  };

  if (mode === 'postgres') {
    const sandboxUrl = (process.env.SQL_SANDBOX_DATABASE_URL || '').trim();
    if (sandboxUrl) {
      const clientPool = new Pool({
        connectionString: sandboxUrl,
        ssl: buildSslConfig(sandboxUrl),
        max: 5,
        connectionTimeoutMillis: 6000,
      });
      const client = await clientPool.connect();
      try {
        return await runSandbox({
          exec: (s) => client.query(s),
          query: (t, p) => client.query(t, p),
        });
      } finally {
        client.release();
        await clientPool.end().catch(() => {});
      }
    }
    const target = directPool || pool;
    const client = await target.connect();
    try {
      return await runSandbox({
        exec: (s) => client.query(s),
        query: (t, p) => client.query(t, p),
      });
    } finally {
      client.release();
    }
  }

  return enqueuePglite(() =>
    runSandbox({
      exec: (s) => pglite.exec(s),
      query: (t, p) => pglite.query(t, p),
    })
  );
}

async function closeDatabase() {
  if (directPool && directPool !== pool) {
    await directPool.end();
  }
  directPool = null;
  if (pool) {
    await pool.end();
    pool = null;
  }
  if (pglite) {
    await pglite.close();
    pglite = null;
  }
  mode = null;
}

module.exports = {
  initDatabase,
  getDatabaseMode,
  isNeonDatabase,
  query,
  exec,
  withTransaction,
  withSqlSandbox,
  closeDatabase,
};
