import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const SoftwareLog = sequelize.define('SoftwareLog', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  project_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  user_name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  action: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'STATUS_CHANGE',
  },
  old_status: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  new_status: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  comment: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  details: {
    type: DataTypes.TEXT,
    allowNull: true,
  }
}, {
  tableName: 'software_logs',
  timestamps: true,
});

export default SoftwareLog;
