// apps/auth-service/src/middlewares/requireRole.js
const { sequelize } = require('../db');

function requireRole(...allowed) {
    return async (req, res, next) => {
        if (!req.user?.id) return res.status(401).json({ error: 'NO_AUTH' });
        try {
            const [rows] = await sequelize.query(
                `SELECT r.code FROM roles r
                 JOIN user_roles ur ON ur.role_id = r.id
                 WHERE ur.user_id = $1`,
                { bind: [req.user.id] }
            );
            const codes = rows.map(r => r.code);
            req.user.roles = codes;
            if (codes.some(c => allowed.includes(c))) return next();
            return res.status(403).json({ error: 'FORBIDDEN' });
        } catch (e) {
            console.error('[requireRole]', e);
            return res.status(500).json({ error: 'SERVER_ERROR' });
        }
    };
}

module.exports = { requireRole };
