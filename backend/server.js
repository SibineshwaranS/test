const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
// Load .env.local (populated by `neon deploy`) first, then fallback to .env
dotenv.config({ path: path.resolve(__dirname, '../.env.local') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const db = require('./database/db');
const { seedDatabase } = require('./database/seed');
const { errorHandler } = require('./middleware/auth');
const { sweepExpiredSessions } = require('./services/evaluationService');
const { EXEC_MODE } = require('./code_executor/sandbox');

const authRoutes = require('./routes/authRoutes');
const assessmentRoutes = require('./routes/assessmentRoutes');
const adminRoutes = require('./routes/adminRoutes');

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(helmet({ crossOriginResourcePolicy: false, contentSecurityPolicy: false }));
app.use(
  cors({
    origin: process.env.FRONTEND_URL
      ? process.env.FRONTEND_URL.split(',').map((s) => s.trim())
      : [
          'http://localhost:5173',
          'http://127.0.0.1:5173',
          'https://frontend-delta-nine-24.vercel.app',
          'https://test-ttl0.onrender.com',
        ],
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(morgan('dev'));

// Health endpoint
app.get('/api/health', async (_req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({
      status: 'ok',
      databaseMode: db.getDatabaseMode(),
      databaseProvider: db.isNeonDatabase() ? 'neon' : db.getDatabaseMode(),
      branch: process.env.NEON_BRANCH || null,
      codeExecutionMode: EXEC_MODE,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({ status: 'error', error: err.message });
  }
});

// Mount API routes
app.use('/api/auth', authRoutes);
app.use('/api', assessmentRoutes);
app.use('/api/admin', adminRoutes);

// 404 handler for unknown API routes
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Serve built React frontend in production (single-service deployment)
const frontendDist = path.resolve(__dirname, '../frontend/dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

app.use(errorHandler);

let sweeperInterval = null;

async function startServer() {
  try {
    await db.initDatabase();
    await seedDatabase();

    // Auto-submit expired sessions every 30 seconds on backend
    sweeperInterval = setInterval(sweepExpiredSessions, 30000);

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`========================================================`);
      console.log(`  Velai Illa Pattadhari Assessment Backend`);
      console.log(`  API URL      : http://localhost:${PORT}/api`);
      console.log(`  DB Engine    : ${db.isNeonDatabase() ? `Neon PostgreSQL (${process.env.NEON_BRANCH || 'production'})` : db.getDatabaseMode() === 'postgres' ? 'PostgreSQL (external)' : 'Embedded PostgreSQL (PGlite)'}`);
      console.log(`  Code Sandbox : ${EXEC_MODE} mode (Python 3 + Java)`);
      console.log(`  Users (5)    : thiru2027, vimal2027, vijay2027, Sri2027, sibi2027`);
      console.log(`========================================================`);
    });
  } catch (err) {
    console.error('[FATAL] Failed to start backend server:', err);
    process.exit(1);
  }
}

process.on('SIGINT', async () => {
  if (sweeperInterval) clearInterval(sweeperInterval);
  await db.closeDatabase();
  process.exit(0);
});

startServer();
