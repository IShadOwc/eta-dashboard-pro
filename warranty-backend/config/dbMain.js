import { Sequelize } from 'sequelize';
import dotenv from 'dotenv';

dotenv.config();

const mainDbName = process.env.MAIN_DB_NAME || 'eta_dashboard_pro';
const dbHost = process.env.DB_HOST || '127.0.0.1';
const dbUser = process.env.DB_USER || 'root';
const dbPass = process.env.DB_PASS || '';

const sequelizeMain = new Sequelize(mainDbName, dbUser, dbPass, {
  host: dbHost,
  dialect: 'mysql',
  logging: false,
  pool: { max: 10, min: 0, acquire: 30000, idle: 10000 }
});

export const connectMainDB = async () => {
  try {
    await sequelizeMain.authenticate();
    console.log(`\x1b[32m✓ Połączono z bazą główną: ${mainDbName} (odczyt użytkowników/klientów)\x1b[0m`);
  } catch (error) {
    console.warn(`\x1b[33m⚠ Uwaga: Brak połączenia z bazą główną (${mainDbName}): ${error.message}\x1b[0m`);
  }
};

export default sequelizeMain;
