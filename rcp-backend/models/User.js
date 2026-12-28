import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const RCPUser = sequelize.define('User', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  username: { type: DataTypes.STRING(100), allowNull: false, unique: true },
  password_hash: { type: DataTypes.STRING(255), allowNull: true },
  full_name: { type: DataTypes.STRING(150), allowNull: true },
  email: { type: DataTypes.STRING(150), allowNull: true },
  role: { type: DataTypes.STRING(50), defaultValue: 'user' },
  permissions: { type: DataTypes.JSON, allowNull: true, defaultValue: {} },
  max_hours_per_day: { type: DataTypes.DECIMAL(4, 1), defaultValue: 8 },
  holiday_hours: { type: DataTypes.INTEGER, defaultValue: 0 },
  employment_start: { type: DataTypes.DATE, allowNull: true },
  is_active: { type: DataTypes.TINYINT, defaultValue: 1 },
  failed_login_attempts: { type: DataTypes.INTEGER, defaultValue: 0 },
  locked_until: { type: DataTypes.DATE, allowNull: true },
  token_version: { type: DataTypes.INTEGER, defaultValue: 0 },
  two_factor_enabled: { type: DataTypes.BOOLEAN, defaultValue: false },
  two_factor_secret: { type: DataTypes.STRING(255), allowNull: true },
  preferences: { type: DataTypes.JSON, allowNull: true },
}, {
  tableName: 'users',
  timestamps: false,
});

export default RCPUser;
