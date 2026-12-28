import sequelize from '../config/db.js';
import logger from '../utils/logger.js';

const getRcpDbName = () => process.env.RCP_DB_NAME || 'eta_rcp_pro';

/**
 * Synchronizuje dane użytkownika z bazy Dashboard do bazy RCP (eta_rcp_pro)
 */
export const syncUserToRcp = async ({ username, password_hash, full_name, email, preferences, role, permissions, is_active, token_version, two_factor_enabled, two_factor_secret }) => {
  if (!username) return;
  const rcpDb = getRcpDbName();

  try {
    const [existing] = await sequelize.query(
      `SELECT id, preferences FROM \`${rcpDb}\`.\`users\` WHERE username = ? LIMIT 1`,
      { replacements: [username] }
    );

    let mergedPreferences = null;
    if (preferences !== undefined) {
      const incoming = typeof preferences === 'string' ? JSON.parse(preferences || '{}') : (preferences || {});
      let current = {};
      if (existing.length > 0 && existing[0].preferences) {
        try {
          current = typeof existing[0].preferences === 'string' ? JSON.parse(existing[0].preferences) : existing[0].preferences;
        } catch (e) {}
      }
      mergedPreferences = JSON.stringify({
        ...current,
        avatar_url: incoming.avatar_url !== undefined ? incoming.avatar_url : current.avatar_url,
        avatar_color: incoming.avatar_color !== undefined ? incoming.avatar_color : current.avatar_color,
        ui_scale: incoming.ui_scale || current.ui_scale,
        layout_width: incoming.layout_width || current.layout_width,
        theme: incoming.theme || current.theme,
      });
    }

    if (existing.length > 0) {
      const updates = [];
      const replacements = [];

      if (full_name !== undefined) {
        updates.push('full_name = ?');
        replacements.push(full_name);
      }
      if (email !== undefined) {
        updates.push('email = ?');
        replacements.push(email === '' ? null : email);
      }
      if (password_hash) {
        updates.push('password_hash = ?');
        replacements.push(password_hash);
      }
      if (role !== undefined) {
        updates.push('role = ?');
        replacements.push(role);
      }
      if (permissions !== undefined) {
        updates.push('permissions = ?');
        replacements.push(typeof permissions === 'string' ? permissions : JSON.stringify(permissions || {}));
      }
      if (is_active !== undefined) {
        updates.push('is_active = ?');
        replacements.push(is_active ? 1 : 0);
      }
      if (mergedPreferences !== null) {
        updates.push('preferences = ?');
        replacements.push(mergedPreferences);
      }
      if (token_version !== undefined) {
        updates.push('token_version = ?');
        replacements.push(token_version);
      }
      if (two_factor_enabled !== undefined) {
        updates.push('two_factor_enabled = ?');
        replacements.push(two_factor_enabled ? 1 : 0);
      }
      if (two_factor_secret !== undefined) {
        updates.push('two_factor_secret = ?');
        replacements.push(two_factor_secret);
      }

      if (updates.length > 0) {
        replacements.push(username);
        await sequelize.query(
          `UPDATE \`${rcpDb}\`.\`users\` SET ${updates.join(', ')} WHERE username = ?`,
          { replacements }
        );
        logger.info(`[Dashboard -> RCP Sync] Zaktualizowano konto '${username}' w bazie RCP.`);
      }
    } else {
      if (password_hash) {
        await sequelize.query(
          `INSERT INTO \`${rcpDb}\`.\`users\` (username, password_hash, full_name, email, role, permissions, max_hours_per_day, holiday_hours, is_active, preferences) VALUES (?, ?, ?, ?, ?, ?, 8, 0, ?, ?)`,
          {
            replacements: [
              username,
              password_hash,
              full_name || '',
              email || null,
              role || 'user',
              permissions !== undefined ? (typeof permissions === 'string' ? permissions : JSON.stringify(permissions || {})) : '{}',
              is_active !== undefined ? (is_active ? 1 : 0) : 1,
              mergedPreferences || '{}'
            ]
          }
        );
        logger.info(`[Dashboard -> RCP Sync] Utworzono nowe konto '${username}' w bazie RCP.`);
      }
    }
  } catch (err) {
    logger.warn(`[Dashboard -> RCP Sync Warning] ${err.message}`);
  }
};

/**
 * Szuka użytkownika w bazie RCP (weryfikacja / import do Dashboard)
 */
export const findUserInRcp = async (username) => {
  if (!username) return null;
  const rcpDb = getRcpDbName();
  try {
    const [rows] = await sequelize.query(
      `SELECT * FROM \`${rcpDb}\`.\`users\` WHERE username = ? LIMIT 1`,
      { replacements: [username] }
    );
    return rows[0] || null;
  } catch (err) {
    logger.warn(`[RCP Sync Check] Nie udało się odpytać bazy RCP: ${err.message}`);
    return null;
  }
};

/**
 * Usuwa użytkownika z bazy RCP
 */
export const deleteUserFromRcp = async (username) => {
  if (!username) return;
  const rcpDb = getRcpDbName();
  try {
    await sequelize.query(
      `DELETE FROM \`${rcpDb}\`.\`users\` WHERE username = ?`,
      { replacements: [username] }
    );
    logger.info(`[Dashboard -> RCP Sync] Usunięto konto '${username}' z RCP.`);
  } catch (err) {
    logger.warn(`[RCP Sync Delete Warning] ${err.message}`);
  }
};
