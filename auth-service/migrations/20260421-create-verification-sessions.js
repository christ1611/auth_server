'use strict';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface) {
        await queryInterface.sequelize.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
        await queryInterface.sequelize.query(`
            CREATE TABLE IF NOT EXISTS verification_sessions (
                session_id        UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
                app_id            VARCHAR(64) NOT NULL DEFAULT 'booktalk',
                state             VARCHAR(32) NOT NULL DEFAULT 'STARTED',
                cert_num          VARCHAR(64),
                request_date14    VARCHAR(14),
                api_token         VARCHAR(128),
                return_url        TEXT,
                fail_code         VARCHAR(16),
                fail_message      TEXT,
                expires_at        TIMESTAMPTZ NOT NULL,
                callback_received_at TIMESTAMPTZ,
                verified_at       TIMESTAMPTZ,
                consumed_at       TIMESTAMPTZ,
                created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
        `);
        await queryInterface.sequelize.query(
            `CREATE INDEX IF NOT EXISTS auth_vs_app_id_state ON verification_sessions (app_id, state)`
        );
        await queryInterface.sequelize.query(
            `CREATE INDEX IF NOT EXISTS auth_vs_expires_at ON verification_sessions (expires_at)`
        );
    },

    async down(queryInterface) {
        await queryInterface.sequelize.query(`DROP TABLE IF EXISTS verification_sessions CASCADE`);
    },
};
