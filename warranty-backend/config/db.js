import { Sequelize } from 'sequelize';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const dbHost = process.env.DB_HOST || '127.0.0.1';
const dbUser = process.env.DB_USER || 'root';
const dbPass = process.env.DB_PASS || '';
const dbName = process.env.DB_NAME || 'eta_warranty';
const mainDb = process.env.MAIN_DB_NAME || 'eta_dashboard_pro';

// Automatyczne utworzenie bazy danych jeśli nie istnieje
export const ensureDatabaseExists = async () => {
  try {
    const conn = await mysql.createConnection({
      host: dbHost,
      user: dbUser,
      password: dbPass
    });
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
    await conn.end();
    console.log(`\x1b[32m[Warranty DB] Baza danych '${dbName}' gotowa (zweryfikowana / utworzona).\x1b[0m`);
  } catch (err) {
    console.error(`\x1b[31m[Warranty DB] Błąd tworzenia bazy '${dbName}': ${err.message}\x1b[0m`);
  }
};

const sequelizeWarranty = new Sequelize(dbName, dbUser, dbPass, {
  host: dbHost,
  dialect: 'mysql',
  logging: false,
  pool: { max: 10, min: 0, acquire: 30000, idle: 10000 }
});

// Automatyczne utworzenie widoków łączących z bazą główną (users, clients, products)
export const syncViews = async () => {
  try {
    await sequelizeWarranty.query(`
      CREATE OR REPLACE VIEW \`users\` AS 
      SELECT id, username, password_hash, full_name, email, is_admin 
      FROM \`${mainDb}\`.\`users\`;
    `);
    console.log(`\x1b[32m[Warranty DB] Widok 'users' powiązany z bazą główną '${mainDb}'.\x1b[0m`);
  } catch (err) {
    console.warn(`\x1b[33m[Warranty DB] Ostrzeżenie przy tworzeniu widoku 'users': ${err.message}\x1b[0m`);
  }
};

export const connectDB = async () => {
  try {
    await ensureDatabaseExists();
    await sequelizeWarranty.authenticate();
    console.log(`\x1b[32m✓ Połączono z bazą gwarancji: ${dbName} (MySQL)\x1b[0m`);
    await syncViews();
  } catch (error) {
    console.error(`\x1b[31m✗ Błąd połączenia z bazą gwarancji (${dbName}): ${error.message}\x1b[0m`);
  }
};

export default sequelizeWarranty;
