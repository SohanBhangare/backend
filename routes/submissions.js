const express = require('express');
const router = express.Router();
const db = require('../config/db');

router.get('/', async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT s.*, a.title AS assignment_title, st.name AS student_name
      FROM submissions s
      JOIN assignments a ON s.assignment_id = a.id
      JOIN students st ON s.student_id = st.id
      ORDER BY s.submitted_at DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  const { assignment_id, student_id } = req.body;
  try {
    const [result] = await db.query(
      'INSERT INTO submissions (assignment_id, student_id, status) VALUES (?, ?, ?)',
      [assignment_id, student_id, 'submitted']
    );
    res.status(201).json({ id: result.insertId, message: 'Submission recorded' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id/grade', async (req, res) => {
  const { grade, feedback } = req.body;
  try {
    await db.query(
      'UPDATE submissions SET grade=?, feedback=?, status="graded" WHERE id=?',
      [grade, feedback, req.params.id]
    );
    res.json({ message: 'Graded successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;