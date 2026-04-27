// apps/auth-service/src/lib/roles.js
async function ensureDefaultUserRole(sequelize, userId) {
    const [[has]] = await sequelize.query(
        `SELECT 1 FROM user_roles WHERE user_id = $1 LIMIT 1;`,
        { bind: [userId] }
    );
    if (has) return;

    const [[role]] = await sequelize.query(
        `SELECT id FROM roles WHERE code='USER' LIMIT 1;`
    );
    if (!role?.id) {
        throw new Error('USER role not found. Run roles seeder first.');
    }

    await sequelize.query(
        `INSERT INTO user_roles (user_id, role_id)
         VALUES ($1, $2)
         ON CONFLICT (user_id, role_id) DO NOTHING;`,
        { bind: [userId, role.id] }
    );
}

module.exports = { ensureDefaultUserRole };
