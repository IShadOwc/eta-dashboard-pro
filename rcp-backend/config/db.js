import { Sequelize } from 'sequelize';
import dotenv from 'dotenv';

dotenv.config();

const sequelize = new Sequelize(
  process.env.DB_NAME || 'eta_rcp_pro',
  process.env.DB_USER || 'root',
  process.env.DB_PASS || '',
  {
    host: process.env.DB_HOST || 'localhost',
    dialect: 'mysql',
    logging: false,
  }
);

export const connectDB = async () => {
  try {
    await sequelize.authenticate();
    console.log('\x1b[32m✓ RCP Database connected successfully.\x1b[0m');
  } catch (error) {
    console.error('\x1b[31m✗ Unable to connect to RCP database: ' + error.message + '\x1b[0m');
    process.exit(1);
  }
};

export default sequelize;
