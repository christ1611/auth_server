'use strict';
// apps/auth-service/models/index.js
// Only loads auth-domain models: User, Session,
// VerificationSession, IdentityVerification, UserConsent.
// No app-specific models (Review, Library, UserDetail, etc.) here.

const fs = require('fs');
const path = require('path');
const Sequelize = require('sequelize');
const process = require('process');
const basename = path.basename(__filename);
const db = {};

// Read DB connection directly from process.env so Docker environment vars
// always take precedence over any baked-in .env files.
const config = {
    dialect: 'postgres',
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME,
    username: process.env.DB_USER,
    password: String(process.env.DB_PASS ?? ''),
    timezone: 'Etc/UTC',
    migrationStorageTableName: 'sequelize_meta',
    dialectOptions: {},
    logging: false,
};

const sequelize = new Sequelize(config.database, config.username, config.password, config);

fs
    .readdirSync(__dirname)
    .filter(file =>
        file.indexOf('.') !== 0 &&
        file !== basename &&
        file.slice(-3) === '.js' &&
        file.indexOf('.test.js') === -1
    )
    .forEach(file => {
        const model = require(path.join(__dirname, file))(sequelize, Sequelize.DataTypes);
        db[model.name] = model;
    });

Object.keys(db).forEach(modelName => {
    if (db[modelName].associate) {
        db[modelName].associate(db);
    }
});

db.sequelize = sequelize;
db.Sequelize = Sequelize;

module.exports = db;
