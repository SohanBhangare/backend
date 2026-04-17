const express = require('express');
const db = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// All routes here are admin-only and mounted under /api/teams

function generateCode(length = 8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

// GET /api/teams
router.get('/', requireAuth, requireAdmin, async (req, res) => {
  try {
    const ownerUserId = req.user.userId;
    const [rows] = await db.query(
      'SELECT id, name, code, owner_user_id, created_at FROM teams WHERE owner_user_id = ? ORDER BY created_at DESC',
      [ownerUserId],
    );
    return res.json(rows);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/teams
router.post('/', requireAuth, requireAdmin, async (req, res) => {
  const { name } = req.body || {};
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Team name is required' });
  }

  try {
    const ownerUserId = req.user.userId;
    let code;
    // Try a few times to avoid rare collisions.
    for (let i = 0; i < 5; i += 1) {
      code = generateCode();
      // Ensure code is unique.
      // eslint-disable-next-line no-await-in-loop
      const [rows] = await db.query('SELECT id FROM teams WHERE code = ? LIMIT 1', [code]);
      if (rows.length === 0) break;
      code = null;
    }
    if (!code) {
      return res.status(500).json({ error: 'Could not generate unique team code' });
    }

    const [result] = await db.query(
      'INSERT INTO teams (name, code, owner_user_id) VALUES (?, ?, ?)',
      [name.trim(), code, ownerUserId],
    );

    return res.status(201).json({
      id: result.insertId,
      name: name.trim(),
      code,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/teams/:id/members (optional helper)
router.get('/:id/members', requireAuth, requireAdmin, async (req, res) => {
  try {
    const [rows] = await db.query(
      `
      SELECT tm.id, tm.joined_at, st.id AS student_id, st.name, st.email
      FROM team_members tm
      JOIN students st ON tm.student_id = st.id
      WHERE tm.team_id = ?
      ORDER BY tm.joined_at DESC
      `,
      [req.params.id],
    );
    return res.json(rows);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;

