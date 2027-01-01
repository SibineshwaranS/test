const express = require('express');
const rateLimit = require('express-rate-limit');
const authController = require('../controllers/authController');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: { error: 'Too many authentication attempts. Please try again later.' },
});

router.post('/candidate/register', authLimiter, authController.registerCandidate);
router.post('/candidate/login', authLimiter, authController.loginCandidate);
router.post('/admin/login', authLimiter, authController.loginAdmin);
router.get('/me', requireAuth, authController.getMe);

module.exports = router;
