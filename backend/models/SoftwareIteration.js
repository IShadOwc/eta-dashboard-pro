import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const SoftwareIteration = sequelize.define('SoftwareIteration', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  version: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  changelog: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  is_deleted: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  deleted_at: {
    type: DataTypes.DATE,
    allowNull: true,
  }
}, {
  tableName: 'software_iterations',
  timestamps: true,
});

export default SoftwareIteration;
