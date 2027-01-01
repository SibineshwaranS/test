const express = require('express');
const rateLimit = require('express-rate-limit');
const assessmentController = require('../controllers/assessmentController');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const execLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 45,
  message: { error: 'Execution rate limit reached. Please wait a moment before running again.' },
});

// Public leaderboard (no login required — safe summary scores only)
router.get('/leaderboard', assessmentController.getPublicLeaderboard);

// Assessment discovery & start
router.get('/assessments/active', requireAuth, assessmentController.getActiveAssessment);
router.post('/assessments/:id/start', requireAuth, requireRole('candidate'), assessmentController.startAssessment);

// Active session lifecycle & recovery
router.get('/sessions/current', requireAuth, requireRole('candidate'), assessmentController.getCurrentSession);
router.post('/sessions/:sessionId/save-answer', requireAuth, requireRole('candidate'), assessmentController.saveAnswer);
router.post('/sessions/:sessionId/run', requireAuth, requireRole('candidate'), execLimiter, assessmentController.runCodeOrSql);
router.post('/sessions/:sessionId/submit', requireAuth, requireRole('candidate'), execLimiter, assessmentController.submitQuestionSolution);
router.post('/sessions/:sessionId/violations', requireAuth, requireRole('candidate'), assessmentController.logViolation);
router.post('/sessions/:sessionId/heartbeat', requireAuth, requireRole('candidate'), assessmentController.heartbeat);
router.post('/sessions/:sessionId/finish', requireAuth, requireRole('candidate'), assessmentController.finishAssessment);
router.get('/sessions/:sessionId/result', requireAuth, assessmentController.getSessionResult);

module.exports = router;
