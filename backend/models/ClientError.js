import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';
import User from './User.js';

const ClientError = sequelize.define('ClientError', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  error_message: {
    type: DataTypes.TEXT,
    allowNull: false,
  },
  error_stack: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  url: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  resolved: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  }
}, {
  tableName: 'client_errors',
  timestamps: true,
  updatedAt: false,
});

ClientError.belongsTo(User, { foreignKey: 'user_id', as: 'user', constraints: false });

export default ClientError;
