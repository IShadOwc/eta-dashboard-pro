import sequelize from './config/db.js';

async function migrate() {
  try {
    await sequelize.query('ALTER TABLE users ADD COLUMN last_active DATETIME NULL;');
    console.log('Column added');
  } catch (err) {
    console.error('Error adding column', err.message);
  }
  process.exit();
}

migrate();
