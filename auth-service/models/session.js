// apps/auth-service/models/session.js
module.exports = (sequelize, DataTypes) => {
    const Session = sequelize.define('Session', {
        id:                 { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
        user_id:            { type: DataTypes.BIGINT, allowNull: false },
        app_id:             { type: DataTypes.STRING(100), allowNull: true },
        device_id:          { type: DataTypes.STRING },
        refresh_token_hash: { type: DataTypes.STRING, allowNull: false, unique: true },
        expires_at:         { type: DataTypes.DATE, allowNull: false },
        created_at:         { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
        revoked_at:         { type: DataTypes.DATE },
    }, { tableName: 'sessions', schema: 'public', underscored: true, timestamps: false });

    Session.associate = (models) => {
        Session.belongsTo(models.User, { foreignKey: 'user_id' });
    };
    return Session;
};
