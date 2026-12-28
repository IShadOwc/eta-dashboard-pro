import { connectDB } from './config/db.js';
import sequelize from './config/db.js';
import RCPUser from './models/User.js';
import Project from './models/Project.js';
import Holiday from './models/Holiday.js';
import WorkEntry from './models/WorkEntry.js';
import bcrypt from 'bcrypt';

async function rebuild() {
  await connectDB();

  try {
    console.log('Czyszczenie całej bazy...');
    await sequelize.query('SET FOREIGN_KEY_CHECKS = 0');
    const [tables] = await sequelize.query('SHOW TABLES');
    for (let row of tables) {
      const tableName = Object.values(row)[0];
      await sequelize.query(`DROP TABLE IF EXISTS \`${tableName}\``);
    }
    await sequelize.query('SET FOREIGN_KEY_CHECKS = 1');

    console.log('Odbudowa tabel (Sequelize sync)...');
    await sequelize.sync({ force: true });

    console.log('Tworzenie konta admin...');
    const seedPassword = process.env.SEED_ADMIN_PASSWORD || 'ChangeMe_Admin123!';
    const hash = await bcrypt.hash(seedPassword, 10);
    
    await RCPUser.create({
      username: 'admin',
      password_hash: hash,
      full_name: 'Administrator',
      email: 'admin@test.pl',
      role: 'admin',
      max_hours_per_day: 8,
      holiday_hours: 240,
      is_active: 1
    });

    console.log('Gotowe!');
    process.exit(0);
  } catch (e) {
    console.error(e);
    process.exit(1);
  }
}

rebuild();
