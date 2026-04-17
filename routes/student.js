const express = require('express');
const fs = require('fs');
const path = require('path');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const upload = require('../middleware/upload');

const router = express.Router();

function deleteUploadedFile(filePath) {
  if (!filePath) return;
  const normalized = filePath.replace(/^\/+/, '');
  const absolute = path.join(__dirname, '..', normalized);
  if (fs.existsSync(absolute)) {
    fs.unlinkSync(absolute);
  }
}

// Student endpoints are mounted at /api/student

// GET /api/student/teams
router.get('/teams', requireAuth, requireRole('student'), async (req, res) => {
  try {
    const studentId = req.user.studentId;
    const [rows] = await db.query(
      `
      SELECT t.id, t.name, t.code, tm.joined_at
      FROM team_members tm
      JOIN teams t ON tm.team_id = t.id
      WHERE tm.student_id = ?
      ORDER BY tm.joined_at DESC, t.id DESC
      `,
      [studentId],
    );
    return res.json(rows);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/student/assignments
router.get('/assignments', requireAuth, requireRole('student'), async (req, res) => {
  try {
    const studentId = req.user.studentId;
    const { state, team_id } = req.query || {};

    // state: 'pending' => active, 'completed' => closed
    const requestedState = String(state || 'pending').toLowerCase();
    const assignmentStatus = requestedState === 'completed' ? 'closed' : 'active';

    const hasTeamFilter = typeof team_id !== 'undefined' && team_id !== '';
    const query = `
      SELECT a.id, a.title, a.description, a.due_date, a.status, a.team_id, t.name AS team_name
      FROM assignments a
      JOIN teams t ON a.team_id = t.id
      JOIN team_members tm ON tm.team_id = t.id
      WHERE tm.student_id = ?
        AND a.status = ?
        ${hasTeamFilter ? 'AND a.team_id = ?' : ''}
      ORDER BY a.due_date ASC, a.id DESC
    `;

    const params = hasTeamFilter ? [studentId, assignmentStatus, team_id] : [studentId, assignmentStatus];
    const [rows] = await db.query(query, params);
    return res.json(rows);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/student/submissions
router.get('/submissions', requireAuth, requireRole('student'), async (req, res) => {
  try {
    const studentId = req.user.studentId;
    const [rows] = await db.query(
      `
      SELECT s.*, a.title AS assignment_title
      FROM submissions s
      JOIN assignments a ON s.assignment_id = a.id
      WHERE s.student_id = ?
      ORDER BY s.submitted_at DESC
      `,
      [studentId]
    );
    return res.json(rows);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/student/submissions
// Accepts multipart/form-data with fields:
// - assignment_id (required)
// - file (required)
router.post(
  '/submissions',
  requireAuth,
  requireRole('student'),
  upload.single('file'),
  async (req, res) => {
    const { assignment_id } = req.body || {};
    if (!assignment_id) return res.status(400).json({ error: 'assignment_id is required' });
    if (!req.file) return res.status(400).json({ error: 'Please upload a file before submitting' });

    try {
      const studentId = req.user.studentId;
      const filePath = `/uploads/${req.file.filename}`;
      const [visibleAssignments] = await db.query(
        `
        SELECT a.id
        FROM assignments a
        JOIN team_members tm ON tm.team_id = a.team_id
        WHERE a.id = ? AND tm.student_id = ? AND a.status = "active"
        LIMIT 1
        `,
        [assignment_id, studentId],
      );
      if (visibleAssignments.length === 0) {
        return res.status(403).json({ error: 'You can only submit pending assignments for teams you joined' });
      }

      const [result] = await db.query(
        'INSERT INTO submissions (assignment_id, student_id, status, file_path) VALUES (?, ?, "submitted", ?)',
        [assignment_id, studentId, filePath],
      );

      return res.status(201).json({ id: result.insertId, message: 'Submission recorded', file_path: filePath });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  },
);

// PUT /api/student/submissions/:id
// Replace the uploaded file for an existing submission owned by the student.
router.put(
  '/submissions/:id',
  requireAuth,
  requireRole('student'),
  upload.single('file'),
  async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Please upload a file before updating' });

    try {
      const studentId = req.user.studentId;
      const [rows] = await db.query(
        `
        SELECT s.id, s.status, s.file_path, a.status AS assignment_status
        FROM submissions s
        JOIN assignments a ON s.assignment_id = a.id
        WHERE s.id = ? AND s.student_id = ?
        LIMIT 1
        `,
        [req.params.id, studentId],
      );
      if (rows.length === 0) {
        deleteUploadedFile(`/uploads/${req.file.filename}`);
        return res.status(404).json({ error: 'Submission not found' });
      }

      const submission = rows[0];
      if (submission.assignment_status !== 'active') {
        deleteUploadedFile(`/uploads/${req.file.filename}`);
        return res.status(403).json({ error: 'This assignment is completed, so it cannot be edited' });
      }
      if (submission.status === 'graded') {
        deleteUploadedFile(`/uploads/${req.file.filename}`);
        return res.status(400).json({ error: 'Graded submissions cannot be edited' });
      }

      const newFilePath = `/uploads/${req.file.filename}`;
      await db.query(
        'UPDATE submissions SET file_path = ?, submitted_at = CURRENT_TIMESTAMP WHERE id = ? AND student_id = ?',
        [newFilePath, req.params.id, studentId],
      );

      deleteUploadedFile(submission.file_path);
      return res.json({ message: 'Submission updated', file_path: newFilePath });
    } catch (err) {
      if (req.file) deleteUploadedFile(`/uploads/${req.file.filename}`);
      return res.status(500).json({ error: err.message });
    }
  },
);

// DELETE /api/student/submissions/:id
// Undo a submission owned by the student.
router.delete('/submissions/:id', requireAuth, requireRole('student'), async (req, res) => {
  try {
    const studentId = req.user.studentId;
    const [rows] = await db.query(
      `
      SELECT s.id, s.status, s.file_path, a.status AS assignment_status
      FROM submissions s
      JOIN assignments a ON s.assignment_id = a.id
      WHERE s.id = ? AND s.student_id = ?
      LIMIT 1
      `,
      [req.params.id, studentId],
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Submission not found' });
    }

    const submission = rows[0];
    if (submission.assignment_status !== 'active') {
      return res.status(403).json({ error: 'This assignment is completed, so it cannot be undone' });
    }
    if (submission.status === 'graded') {
      return res.status(400).json({ error: 'Graded submissions cannot be undone' });
    }

    await db.query('DELETE FROM submissions WHERE id = ? AND student_id = ?', [req.params.id, studentId]);
    deleteUploadedFile(submission.file_path);
    return res.json({ message: 'Submission undone successfully' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/student/teams/join
router.post('/teams/join', requireAuth, requireRole('student'), async (req, res) => {
  const { code } = req.body || {};
  if (!code || !code.trim()) {
    return res.status(400).json({ error: 'Team code is required' });
  }

  try {
    const [teams] = await db.query('SELECT id FROM teams WHERE code = ? LIMIT 1', [code.trim()]);
    if (teams.length === 0) {
      return res.status(404).json({ error: 'Invalid team code' });
    }
    const teamId = teams[0].id;
    const studentId = req.user.studentId;

    await db.query(
      'INSERT IGNORE INTO team_members (team_id, student_id) VALUES (?, ?)',
      [teamId, studentId],
    );

    return res.json({ message: 'Joined team successfully', team_id: teamId });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;

