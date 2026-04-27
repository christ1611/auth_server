// apps/auth-service/models/verificationSession.js
module.exports = (sequelize, DataTypes) => {
    const VerificationSession = sequelize.define('VerificationSession', {
        session_id:          { type: DataTypes.UUID, primaryKey: true, allowNull: false, defaultValue: DataTypes.UUIDV4 },
        app_id:              { type: DataTypes.STRING(64), allowNull: false, defaultValue: 'booktalk' },
        state:               { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'STARTED' },
        cert_num:            { type: DataTypes.STRING(64) },
        request_date14:      { type: DataTypes.STRING(14) },
        api_token:           { type: DataTypes.STRING(128) },
        return_url:          { type: DataTypes.TEXT },
        fail_code:           { type: DataTypes.STRING(16) },
        fail_message:        { type: DataTypes.TEXT },
        expires_at:          { type: DataTypes.DATE, allowNull: false },
        callback_received_at:{ type: DataTypes.DATE },
        verified_at:         { type: DataTypes.DATE },
        consumed_at:         { type: DataTypes.DATE },
    }, { tableName: 'verification_sessions', schema: 'public', underscored: true, timestamps: true });

    VerificationSession.associate = (models) => {
        VerificationSession.hasOne(models.IdentityVerification, { foreignKey: 'session_id' });
    };
    return VerificationSession;
};
