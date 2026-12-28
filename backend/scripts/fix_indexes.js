import sequelize from '../config/db.js';

async function run() {
  for (let i = 2; i <= 62; i++) {
    try {
      await sequelize.query(`ALTER TABLE users DROP INDEX username_${i}`);
      console.log(`Dropped username_${i}`);
    } catch(e) {}
  }
  console.log('Done cleaning duplicated indexes');
  process.exit(0);
}

run();
