import sequelize from '../config/db.js';

// Obsługa powiadomień współdzielonych bezpośrednio z bazą główną ETA (np. eta_dashboard_pro)
const getMainDbName = () => process.env.MAIN_DB_NAME || 'eta_dashboard_pro';

const AppNotification = {
  create: async (data) => {
    const mainDb = getMainDbName();
    return sequelize.query(
      `INSERT INTO \`${mainDb}\`.\`app_notifications\` (user_id, title, message, module_type, link, is_read, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      {
        replacements: [
          data.user_id,
          data.title,
          data.message || '',
          data.module_type || 'rcp',
          data.link || '',
          data.is_read ? 1 : 0
        ]
      }
    );
  },

  bulkCreate: async (list) => {
    if (!Array.isArray(list) || list.length === 0) return;
    for (const item of list) {
      await AppNotification.create(item);
    }
  }
};

export default AppNotification;
