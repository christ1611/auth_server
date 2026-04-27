// apps/auth-service/src/lib/tokens.js
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

function signAccessToken(user) {
    const payload = { id: user.id, username: user.username, email: user.email, name: user.name };
    return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: process.env.TOKEN_ACCESS_TTL || '15m' });
}

function generateRefreshToken() {
    return crypto.randomBytes(48).toString('base64url');
}

function hashToken(token) {
    return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function addDaysUTC(date, days) {
    const d = new Date(date);
    d.setUTCDate(d.getUTCDate() + days);
    return d;
}

module.exports = { signAccessToken, generateRefreshToken, hashToken, addDaysUTC };
