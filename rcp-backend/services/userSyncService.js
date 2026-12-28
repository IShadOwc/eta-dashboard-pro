import sequelize from '../config/db.js';

const getMainDbName = () => process.env.MAIN_DB_NAME || 'eta_dashboard_pro';

/**
 * Synchronizuje dane użytkownika z bazy RCP do bazy głównej ETA Dashboard
 */
export const syncUserToDashboard = async ({ username, password_hash, full_name, email, preferences, role, token_version, two_factor_enabled, two_factor_secret }) => {
  if (!username) return;
  const mainDb = getMainDbName();

  try {
    const [existing] = await sequelize.query(
      `SELECT id, preferences FROM \`${mainDb}\`.\`users\` WHERE username = ? LIMIT 1`,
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
        updates.push('is_admin = ?');
        replacements.push(role === 'admin' ? 1 : 0);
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
          `UPDATE \`${mainDb}\`.\`users\` SET ${updates.join(', ')} WHERE username = ?`,
          { replacements }
        );
        console.log(`[RCP -> Dashboard Sync] Zsynchronizowano profil '${username}' w Dashboard.`);
      }
    } else {
      // Jeśli użytkownik jeszcze nie istnieje w Dashboard, utwórz go
      if (password_hash) {
        await sequelize.query(
          `INSERT INTO \`${mainDb}\`.\`users\` (username, password_hash, full_name, email, preferences, is_admin, is_chat_enabled, permissions) VALUES (?, ?, ?, ?, ?, ?, 1, '{}')`,
          {
            replacements: [
              username,
              password_hash,
              full_name || '',
              email || null,
              mergedPreferences || '{}',
              role === 'admin' ? 1 : 0
            ]
          }
        );
        console.log(`[RCP -> Dashboard Sync] Utworzono konto '${username}' w bazie Dashboard.`);
      }
    }
  } catch (err) {
    console.warn(`[RCP -> Dashboard Sync Warning] ${err.message}`);
  }
};

/**
 * Pobiera dane użytkownika z Dashboard w celu weryfikacji / importu
 */
export const findUserInDashboard = async (username) => {
  if (!username) return null;
  const mainDb = getMainDbName();
  try {
    const [rows] = await sequelize.query(
      `SELECT * FROM \`${mainDb}\`.\`users\` WHERE username = ? LIMIT 1`,
      { replacements: [username] }
    );
    return rows[0] || null;
  } catch (err) {
    console.warn(`[RCP Sync] Nie udało się odpytać bazy Dashboard: ${err.message}`);
    return null;
  }
};
