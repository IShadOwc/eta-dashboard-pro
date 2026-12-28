import { DataTypes } from 'sequelize';
import sequelizeMain from '../config/dbMain.js';

export const MainUser = sequelizeMain.define('MainUser', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  username: { type: DataTypes.STRING(100), allowNull: false },
  full_name: { type: DataTypes.STRING(150), allowNull: true },
  email: { type: DataTypes.STRING(150), allowNull: true },
  is_admin: { type: DataTypes.BOOLEAN, defaultValue: false },
  token_version: { type: DataTypes.INTEGER, defaultValue: 0 },
  permissions: { type: DataTypes.JSON, allowNull: true },
  preferences: { type: DataTypes.JSON, allowNull: true }
}, {
  tableName: 'users',
  timestamps: false
});

export const MainAppNotification = sequelizeMain.define('AppNotification', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  title: { type: DataTypes.STRING(255), allowNull: false },
  message: { type: DataTypes.TEXT, allowNull: true },
  module_type: { type: DataTypes.STRING(60), allowNull: true },
  type: { type: DataTypes.STRING(30), defaultValue: 'info' },
  link: { type: DataTypes.STRING(255), allowNull: true },
  is_read: { type: DataTypes.BOOLEAN, defaultValue: false }
}, {
  tableName: 'app_notifications',
  timestamps: true
});

export const MainOrder = sequelizeMain.define('MainOrder', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING(255), allowNull: true },
  order_number: { type: DataTypes.STRING(100), allowNull: true },
  construction_number: { type: DataTypes.STRING(100), allowNull: true },
  city: { type: DataTypes.STRING(100), allowNull: true },
  status: { type: DataTypes.STRING(50), allowNull: true }
}, {
  tableName: 'eta_orders',
  timestamps: false
});
