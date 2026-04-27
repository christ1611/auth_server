// apps/auth-service/models/user.js
module.exports = (sequelize, DataTypes) => {
    const User = sequelize.define('User', {
        id:               { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
        email:            { type: DataTypes.STRING, unique: true },
        username:         { type: DataTypes.STRING(10), unique: true, allowNull: true },
        di_hash:          { type: DataTypes.STRING(64), unique: true, allowNull: true },
        password_hash:    { type: DataTypes.STRING },
        name:             { type: DataTypes.STRING, allowNull: false },
        nickname:         { type: DataTypes.STRING, unique: true },
        avatar_url:       { type: DataTypes.TEXT },
        status:           { type: DataTypes.ENUM('ACTIVE', 'SUSPENDED', 'DELETED'), defaultValue: 'ACTIVE' },
        phone_e164:       { type: DataTypes.STRING, unique: true },
        phone_verified_at:{ type: DataTypes.DATE },
        sms_opt_in:       { type: DataTypes.BOOLEAN, defaultValue: false },
        sms_opt_in_at:    { type: DataTypes.DATE },
        streak_count:     { type: DataTypes.INTEGER, defaultValue: 0 },
        last_attended_at: { type: DataTypes.DATEONLY },
    }, { tableName: 'users', schema: 'public', underscored: true, timestamps: true });

    User.associate = (models) => {
        User.hasMany(models.Session,            { foreignKey: 'user_id' });
        User.hasMany(models.UserConsent,        { foreignKey: 'user_id' });
        User.hasMany(models.IdentityVerification, { foreignKey: 'user_id' });
    };
    return User;
};
