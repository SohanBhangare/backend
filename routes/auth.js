const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });

  try {
    const [rows] = await db.query(
      'SELECT id, email, password_hash, role, student_id FROM users WHERE email = ? LIMIT 1',
      [email]
    );

    if (rows.length === 0) return res.status(401).json({ error: 'Invalid credentials' });
    const user = rows[0];

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

    const token = jwt.sign(
      { userId: user.id, role: user.role, studentId: user.student_id },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        student_id: user.student_id,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/signup
// Teacher signup => role="admin" (stored in users table only)
// Student signup => role="student" (creates students row + linked users row)
router.post('/signup', async (req, res) => {
  const { role, name, email, password } = req.body || {};

  if (!email || !password || !role) {
    return res.status(400).json({ error: 'role, email, and password are required' });
  }
  if (!['admin', 'student'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }
  if (role === 'student' && (!name || !name.trim())) {
    return res.status(400).json({ error: 'Student name is required' });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 10);

    // Use a transaction so student row and user row are consistent.
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();

      let studentId = null;
      if (role === 'student') {
        const [studentResult] = await conn.query(
          'INSERT INTO students (name, email) VALUES (?, ?)',
          [name, email]
        );
        studentId = studentResult.insertId;
      }

      const [userResult] = await conn.query(
        'INSERT INTO users (email, password_hash, role, student_id) VALUES (?, ?, ?, ?)',
        [email, passwordHash, role, studentId]
      );

      await conn.commit();

      const token = jwt.sign(
        { userId: userResult.insertId, role, studentId },
        process.env.JWT_SECRET,
        { expiresIn: '7d' }
      );

      return res.status(201).json({
        token,
        user: {
          id: userResult.insertId,
          email,
          role,
          student_id: studentId,
        },
      });
    } catch (err) {
      await conn.rollback();
      // Common case: unique constraint violation on email.
      if (String(err?.message || '').toLowerCase().includes('duplicate')) {
        return res.status(409).json({ error: 'Email already exists' });
      }
      return res.status(500).json({ error: err.message });
    } finally {
      conn.release();
    }
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

// Optional: helper endpoints (kept small; mainly for debugging)
router.get('/admin', requireAuth, requireRole('admin'), (req, res) => {
  return res.json({ ok: true, user: req.user });
});

module.exports = router;

