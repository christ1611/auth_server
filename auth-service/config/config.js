// apps/auth-service/config/config.js
const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

const env = process.env.NODE_ENV || 'development';

// config/ -> auth-service -> apps -> repo root
const root = path.resolve(__dirname, '../../..');
const authServiceRoot = path.resolve(__dirname, '..');
const candidates = [
    path.join(root, '.env'),
    path.join(root, `.env.${env}`),
    path.join(root, `.env.${env}.local`),
    path.join(authServiceRoot, `.env.${env}`), // auth-service/.env.production (overrides root)
    path.join(authServiceRoot, '.env.local'),  // local dev override (highest priority)
];

const loaded = [];
for (const p of candidates) {
    if (fs.existsSync(p)) { dotenv.config({ path: p, override: true }); loaded.push(p); }
}
console.log('[auth-service sequelize-config] env=', env, 'loaded=', loaded);

const base = {
    dialect: 'postgres',
    timezone: 'Etc/UTC',
    migrationStorageTableName: 'sequelize_meta',
    dialectOptions: {},
};

module.exports = {
    development: {
        ...base,
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT),
        database: process.env.DB_NAME,
        username: process.env.DB_USER,
        password: String(process.env.DB_PASS ?? ''),
    },
    staging: {
        ...base,
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT),
        database: process.env.DB_NAME,
        username: process.env.DB_USER,
        password: String(process.env.DB_PASS ?? ''),
    },
    production: {
        ...base,
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT),
        database: process.env.DB_NAME,
        username: process.env.DB_USER,
        password: String(process.env.DB_PASS ?? ''),
    },
};