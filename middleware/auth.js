const jwt = require('jsonwebtoken');

function requireAuth(req, res, next) {
  try {
    if (!process.env.JWT_SECRET) {
      return res.status(401).json({ error: 'Unauthorized', details: 'JWT_SECRET is not set on server' });
    }

    const header = req.headers.authorization;
    if (!header) {
      console.log('[auth] Missing Authorization header');
      return res.status(401).json({ error: 'Unauthorized', details: 'Missing Authorization header' });
    }

    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      console.log('[auth] Invalid auth header format', { scheme: scheme, hasToken: !!token });
      return res.status(401).json({ error: 'Invalid Authorization header format' });
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = payload; // { userId, role, studentId }
    return next();
  } catch (err) {
    console.log('[auth] JWT verify failed', {
      name: err?.name,
      message: err?.message,
    });
    // Helps frontend dev when JWT_SECRET/header issues happen.
    return res.status(401).json({ error: 'Unauthorized', details: err?.message });
  }
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
    if (req.user.role !== role) return res.status(403).json({ error: 'Forbidden' });
    return next();
  };
}

const requireAdmin = requireRole('admin');
const requireStudent = requireRole('student');

module.exports = {
  requireAuth,
  requireRole,
  requireAdmin,
  requireStudent,
};

