import { Sequelize } from 'sequelize';
import mysql from 'mysql2/promise';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

export const dbHost = process.env.DB_HOST || '127.0.0.1';
export const dbUser = process.env.DB_USER || 'root';
export const dbPass = process.env.DB_PASS || '';
export const dbName = process.env.DB_NAME || 'ETA_Baza';
export const mainDb = process.env.MAIN_DB_NAME || 'eta_dashboard_pro';

const resolveSqlSeedFile = () => {
  const candidates = [
    process.env.SQL_SEED_PATH ? path.resolve(__dirname, '..', process.env.SQL_SEED_PATH) : null,
    path.resolve(__dirname, '../../ETA_Baza.sql'),
    path.resolve(process.cwd(), '../ETA_Baza.sql'),
    path.resolve(process.cwd(), 'ETA_Baza.sql')
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
};

export const ensureDatabaseAndImport = async () => {
  let conn;
  try {
    conn = await mysql.createConnection({
      host: dbHost,
      user: dbUser,
      password: dbPass,
      multipleStatements: true,
      charset: 'utf8mb4'
    });

    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;`);
    await conn.query(`USE \`${dbName}\`;`);

    const [tables] = await conn.query(
      `SELECT TABLE_NAME, TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?`,
      [dbName]
    );
    const tableSet = new Set(tables.map((t) => t.TABLE_NAME.toLowerCase()));

    if (!tableSet.has('cars')) {
      const seedPath = resolveSqlSeedFile();
      if (seedPath) {
        console.log(`\x1b[36m[ETA Baza DB] Baza '${dbName}' jest pusta — trwa automatyczny import z ${path.basename(seedPath)}...\x1b[0m`);
        const rawSql = fs.readFileSync(seedPath, 'utf8');
        try {
          await conn.query(rawSql);
          console.log(`\x1b[32m✓ [ETA Baza DB] Pomyślnie zaimportowano plik ${path.basename(seedPath)} do bazy '${dbName}'.\x1b[0m`);
        } catch (bulkErr) {
          console.warn(`[ETA Baza DB] Import grupowy zgłosił ostrzeżenie (${bulkErr.message}), uruchamiam import sekwencyjny...`);
          const normalized = rawSql.replace(/\r\n/g, '\n');
          const statements = normalized
            .split(/;\n/)
            .map((s) => s.trim())
            .filter((s) => s && !s.startsWith('--'));
          for (const stmt of statements) {
            try {
              await conn.query(stmt);
            } catch (stmtErr) {
              console.warn(`[ETA Baza DB] Pominięto instrukcję SQL: ${stmtErr.message.slice(0, 120)}`);
            }
          }
          console.log(`\x1b[32m✓ [ETA Baza DB] Zakończono import sekwencyjny pliku ${path.basename(seedPath)}.\x1b[0m`);
        }
      } else {
        console.warn(`\x1b[33m[ETA Baza DB] Nie znaleziono pliku ETA_Baza.sql — zostaną utworzone puste tabele.\x1b[0m`);
      }
    }

    // Zachowaj starą tabelę users z ETA_Baza jako legacy_baza_users (do mapowania uprawnień),
    // a w jej miejsce podepnij widok z głównej bazy eta_dashboard_pro (identycznie jak w eta_warranty)
    const [userTblRows] = await conn.query(
      `SELECT TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users'`,
      [dbName]
    );
    if (userTblRows.length > 0 && userTblRows[0].TABLE_TYPE === 'BASE TABLE') {
      const [legRows] = await conn.query(
        `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'legacy_baza_users'`,
        [dbName]
      );
      if (legRows.length === 0) {
        await conn.query(`RENAME TABLE \`users\` TO \`legacy_baza_users\`;`);
        console.log(`\x1b[36m[ETA Baza DB] Zachowano dawną tabelę użytkowników jako 'legacy_baza_users'.\x1b[0m`);
      } else {
        await conn.query(`DROP TABLE \`users\`;`);
      }
    }

    try {
      await conn.query(`
        CREATE OR REPLACE VIEW \`users\` AS
        SELECT id, username, password_hash, full_name, email, is_admin
        FROM \`${mainDb}\`.\`users\`;
      `);
      console.log(`\x1b[32m✓ [ETA Baza DB] Widok 'users' zsynchronizowany z bazą główną '${mainDb}'.\x1b[0m`);
    } catch (viewErr) {
      console.warn(`\x1b[33m[ETA Baza DB] Ostrzeżenie widoku 'users': ${viewErr.message}\x1b[0m`);
    }
  } catch (err) {
    console.error(`\x1b[31m[ETA Baza DB] Błąd inicjalizacji bazy '${dbName}': ${err.message}\x1b[0m`);
  } finally {
    if (conn) {
      try { await conn.end(); } catch {}
    }
  }
};

const sequelizeBaza = new Sequelize(dbName, dbUser, dbPass, {
  host: dbHost,
  dialect: 'mysql',
  logging: false,
  pool: { max: 12, min: 0, acquire: 30000, idle: 10000 }
});

export const connectDB = async () => {
  try {
    await ensureDatabaseAndImport();
    await sequelizeBaza.authenticate();
    console.log(`\x1b[32m✓ Połączono z bazą modułu ETA Baza: ${dbName} (MySQL)\x1b[0m`);
  } catch (error) {
    console.error(`\x1b[31m✗ Błąd połączenia z bazą ETA Baza (${dbName}): ${error.message}\x1b[0m`);
  }
};

export default sequelizeBaza;
