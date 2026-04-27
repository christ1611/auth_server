// apps/auth-service/models/identityVerification.js
module.exports = (sequelize, DataTypes) => {
    const IdentityVerification = sequelize.define('IdentityVerification', {
        id:                    { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
        session_id:            { type: DataTypes.UUID, allowNull: false },
        user_id:               { type: DataTypes.BIGINT, allowNull: true },
        app_id:                { type: DataTypes.STRING(64), allowNull: false, defaultValue: 'booktalk' },
        status:                { type: DataTypes.STRING(16), allowNull: false },
        cert_num:              { type: DataTypes.STRING(64) },
        verified_at:           { type: DataTypes.DATE },
        phone_no:              { type: DataTypes.STRING(64) },
        phone_e164:            { type: DataTypes.STRING(64) },
        gender:                { type: DataTypes.STRING(1) },
        birth_day:             { type: DataTypes.STRING(64) },
        nation:                { type: DataTypes.STRING(64) },
        real_name:             { type: DataTypes.STRING(64) },
        age_at_verification:   { type: DataTypes.INTEGER },
        phone_corp:            { type: DataTypes.STRING(8) },
        ci_hash:               { type: DataTypes.STRING(64) },
        di_hash:               { type: DataTypes.STRING(64) },
        raw_rec_cert_encrypted:{ type: DataTypes.TEXT },
        fail_code:             { type: DataTypes.STRING(16) },
    }, { tableName: 'identity_verifications', schema: 'public', underscored: true, timestamps: true });

    IdentityVerification.associate = (models) => {
        IdentityVerification.belongsTo(models.VerificationSession, { foreignKey: 'session_id' });
        IdentityVerification.belongsTo(models.User, { foreignKey: 'user_id' });
    };
    return IdentityVerification;
};
