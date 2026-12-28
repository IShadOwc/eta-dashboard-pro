import { Sequelize } from 'sequelize';
import logger from '../utils/logger.js';
import dotenv from 'dotenv';

dotenv.config();

const sequelize = new Sequelize(
  process.env.DB_NAME || 'eta_dashboard_pro',
  process.env.DB_USER || 'root',
  process.env.DB_PASS || '',
  {
    host: process.env.DB_HOST || 'localhost',
    dialect: 'mysql',
    logging: msg => logger.debug(msg),
  }
);

export const connectDB = async () => {
  try {
    await sequelize.authenticate();
    logger.success('MySQL Database connected successfully.');
  } catch (error) {
    logger.error('Unable to connect to the database: ' + error.message);
  }
};

export default sequelize;
