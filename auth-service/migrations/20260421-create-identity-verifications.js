'use strict';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface) {
        await queryInterface.sequelize.query(`
            CREATE TABLE IF NOT EXISTS identity_verifications (
                id                      BIGSERIAL   PRIMARY KEY,
                session_id              UUID        NOT NULL REFERENCES verification_sessions(session_id) ON UPDATE CASCADE ON DELETE CASCADE,
                user_id                 BIGINT,
                app_id                  VARCHAR(64) NOT NULL DEFAULT 'booktalk',
                status                  VARCHAR(16) NOT NULL,
                cert_num                VARCHAR(64),
                verified_at             TIMESTAMPTZ,
                phone_no                VARCHAR(64),
                phone_e164              VARCHAR(64),
                gender                  VARCHAR(1),
                birth_day               VARCHAR(64),
                nation                  VARCHAR(64),
                real_name               VARCHAR(64),
                age_at_verification     INTEGER,
                phone_corp              VARCHAR(8),
                ci_hash                 VARCHAR(64),
                di_hash                 VARCHAR(64),
                raw_rec_cert_encrypted  TEXT,
                fail_code               VARCHAR(16),
                created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
        `);
        await queryInterface.sequelize.query(
            `CREATE UNIQUE INDEX IF NOT EXISTS auth_iv_session_id ON identity_verifications (session_id)`
        );
        await queryInterface.sequelize.query(
            `CREATE INDEX IF NOT EXISTS auth_iv_phone_e164 ON identity_verifications (phone_e164)`
        );
        await queryInterface.sequelize.query(
            `CREATE INDEX IF NOT EXISTS auth_iv_ci_hash ON identity_verifications (ci_hash)`
        );
    },

    async down(queryInterface) {
        await queryInterface.sequelize.query(`DROP TABLE IF EXISTS identity_verifications CASCADE`);
    },
};
