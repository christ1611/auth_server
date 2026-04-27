// auth-service/src/loadEnv.js
const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

const env = process.env.NODE_ENV || 'development';

// src/ -> auth-service/ -> inno-auth/ (repo root)
const root = path.resolve(__dirname, '../..');
const authServiceRoot = path.resolve(__dirname, '..');

// Root env files: no override — Docker environment: block vars always win
const rootCandidates = [
    path.join(root, `.env.${env}`),
    path.join(root, `.env.${env}.local`),
    path.join(root, '.env'),
];

// Auth-service specific files: override root — these take precedence
const authCandidates = [
    path.join(authServiceRoot, `.env.${env}`),
    path.join(authServiceRoot, '.env.local'),
];

const loaded = [];
for (const p of rootCandidates) {
    if (fs.existsSync(p)) { dotenv.config({ path: p }); loaded.push(p); }
}
for (const p of authCandidates) {
    if (fs.existsSync(p)) { dotenv.config({ path: p, override: true }); loaded.push(p); }
}
console.log('[auth-service env-loader]', { env, loaded });
