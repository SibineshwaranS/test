const bcrypt = require('bcryptjs');
const { z } = require('zod');
const db = require('../database/db');
const { signToken } = require('../middleware/auth');

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(150),
  email: z.string().trim().email('Valid email is required').max(255),
  candidateId: z.string().trim().min(3, 'Candidate ID must be at least 3 characters').max(60),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  phone: z.string().trim().max(40).optional().or(z.literal('')),
  institution: z.string().trim().max(180).optional().or(z.literal('')),
});

const candidateLoginSchema = z.object({
  identifier: z.string().trim().min(1, 'Email or Candidate ID is required'),
  password: z.string().min(1, 'Password is required'),
});

const adminLoginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

async function registerCandidate(_req, res) {
  return res.status(403).json({
    error: 'Self-registration is disabled for the Velai Illa Pattadhari Assessment. Please sign in with your assigned username and password.',
  });
}

async function loginCandidate(req, res, next) {
  try {
    const parsed = candidateLoginSchema.parse(req.body);
    const idClean = parsed.identifier.trim().toLowerCase();

    const found = (
      await db.query(
        `SELECT u.id AS user_id, u.email, u.password_hash, u.full_name, u.role, u.is_active,
                c.id AS candidate_id, c.candidate_code, c.phone, c.institution, c.target_role
         FROM users u
         JOIN candidates c ON c.user_id = u.id
         WHERE LOWER(u.email) = $1 OR LOWER(c.candidate_code) = $1
         LIMIT 1`,
        [idClean]
      )
    ).rows[0];

    if (!found || !found.is_active) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const ok = await bcrypt.compare(parsed.password, found.password_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const token = signToken({
      userId: found.user_id,
      candidateId: found.candidate_id,
      candidateCode: found.candidate_code,
      email: found.email,
      fullName: found.full_name,
      role: 'candidate',
    });

    return res.json({
      token,
      user: {
        id: found.user_id,
        email: found.email,
        fullName: found.full_name,
        role: 'candidate',
        candidate: {
          id: found.candidate_id,
          candidate_code: found.candidate_code,
          full_name: found.full_name,
          email: found.email,
          phone: found.phone,
          institution: found.institution,
          target_role: found.target_role,
        },
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function loginAdmin(_req, res) {
  return res.status(403).json({
    error: 'Admin login is disabled for this assessment.',
  });
}

async function getMe(req, res, next) {
  try {
    const userRow = (
      await db.query('SELECT id, email, full_name, role FROM users WHERE id = $1', [req.user.userId])
    ).rows[0];
    if (!userRow) {
      return res.status(404).json({ error: 'User not found.' });
    }

    let candidate = null;
    if (userRow.role === 'candidate') {
      candidate = (
        await db.query(
          'SELECT id, candidate_code, full_name, email, phone, institution, target_role FROM candidates WHERE user_id = $1',
          [userRow.id]
        )
      ).rows[0] || null;
    }

    return res.json({
      user: {
        id: userRow.id,
        email: userRow.email,
        fullName: userRow.full_name,
        role: userRow.role,
        candidate,
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  registerCandidate,
  loginCandidate,
  loginAdmin,
  getMe,
};
