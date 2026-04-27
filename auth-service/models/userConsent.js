// apps/auth-service/models/userConsent.js
module.exports = (sequelize, DataTypes) => {
    const UserConsent = sequelize.define('UserConsent', {
        id:        { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
        user_id:   { type: DataTypes.BIGINT },
        code:      { type: DataTypes.STRING },
        version:   { type: DataTypes.STRING },
        agreed_at: { type: DataTypes.DATE },
        revoked_at:{ type: DataTypes.DATE },
        meta:      { type: DataTypes.JSONB },
    }, { tableName: 'user_consents', schema: 'public', underscored: true, timestamps: true });

    UserConsent.associate = (models) => {
        UserConsent.belongsTo(models.User, { foreignKey: 'user_id' });
    };
    return UserConsent;
};
