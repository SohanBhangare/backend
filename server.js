const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const app = express();
app.use(cors());
app.use(express.json());
console.log('[server] JWT_SECRET loaded:', !!process.env.JWT_SECRET);

const { requireAuth, requireAdmin } = require('./middleware/auth');

app.use('/api/auth', require('./routes/auth'));
app.use('/api/student', require('./routes/student'));
app.use('/api/teams', require('./routes/teams'));

// Serve uploaded files (student submissions) statically
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Admin-only endpoints (must authenticate first, then check role)
app.use('/api/assignments', requireAuth, requireAdmin, require('./routes/assignments'));
app.use('/api/students', requireAuth, requireAdmin, require('./routes/students'));
app.use('/api/submissions', requireAuth, requireAdmin, require('./routes/submissions'));

app.get('/', (req, res) => res.json({ message: 'API running ✅' }));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));