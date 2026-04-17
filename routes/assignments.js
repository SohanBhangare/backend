const express = require('express');
const router = express.Router();
const db = require('../config/db');

// GET all assignments
router.get('/', async (req, res) => {
  try {
    const ownerUserId = req.user.userId;
    const [rows] = await db.query(
      `
      SELECT a.*, t.name AS team_name, t.code AS team_code
      FROM assignments a
      JOIN teams t ON a.team_id = t.id
      WHERE t.owner_user_id = ?
      ORDER BY a.created_at DESC
      `,
      [ownerUserId],
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET single assignment
router.get('/:id', async (req, res) => {
  try {
    const ownerUserId = req.user.userId;
    const [rows] = await db.query(
      `
      SELECT a.*, t.name AS team_name
      FROM assignments a
      JOIN teams t ON a.team_id = t.id
      WHERE a.id = ? AND t.owner_user_id = ?
      `,
      [req.params.id, ownerUserId],
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST create assignment
router.post('/', async (req, res) => {
  const { title, description, due_date, status, team_id } = req.body;
  try {
    const ownerUserId = req.user.userId;
    const [teams] = await db.query('SELECT id FROM teams WHERE id = ? AND owner_user_id = ? LIMIT 1', [
      team_id,
      ownerUserId,
    ]);
    if (teams.length === 0) {
      return res.status(400).json({ error: 'Please select a valid team that belongs to you' });
    }
    const [result] = await db.query(
      'INSERT INTO assignments (title, description, due_date, status, team_id) VALUES (?, ?, ?, ?, ?)',
      [title, description, due_date, status || 'active', team_id]
    );
    res.status(201).json({ id: result.insertId, message: 'Assignment created' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT update assignment
router.put('/:id', async (req, res) => {
  const { title, description, due_date, status, team_id } = req.body;
  try {
    const ownerUserId = req.user.userId;
    const [teams] = await db.query('SELECT id FROM teams WHERE id = ? AND owner_user_id = ? LIMIT 1', [
      team_id,
      ownerUserId,
    ]);
    if (teams.length === 0) {
      return res.status(400).json({ error: 'Please select a valid team that belongs to you' });
    }
    await db.query(
      `
      UPDATE assignments a
      JOIN teams t ON a.team_id = t.id
      SET a.title=?, a.description=?, a.due_date=?, a.status=?, a.team_id=?
      WHERE a.id=? AND t.owner_user_id=?
      `,
      [title, description, due_date, status, team_id, req.params.id, ownerUserId]
    );
    res.json({ message: 'Assignment updated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE assignment
router.delete('/:id', async (req, res) => {
  try {
    const ownerUserId = req.user.userId;
    await db.query(
      `
      DELETE a FROM assignments a
      JOIN teams t ON a.team_id = t.id
      WHERE a.id = ? AND t.owner_user_id = ?
      `,
      [req.params.id, ownerUserId],
    );
    res.json({ message: 'Assignment deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;