// apps/auth-service/src/middlewares/requireAuth.js
const jwt = require('jsonwebtoken');

module.exports = function requireAuth(req, res, next) {
    const h = req.header('authorization') || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'NO_TOKEN' });
    try {
        const payload = jwt.verify(token, process.env.JWT_SECRET);
        req.user = payload; // { id, username, email, name }
        next();
    } catch (e) {
        return res.status(401).json({ error: 'INVALID_TOKEN' });
    }
};
