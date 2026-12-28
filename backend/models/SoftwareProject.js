import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const SoftwareProject = sequelize.define('SoftwareProject', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  version: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  type: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  tech: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  status: {
    type: DataTypes.STRING,
    defaultValue: 'Draft',
  },
  repoUrl: {
    type: DataTypes.STRING,
    allowNull: true,
  }
}, {
  tableName: 'software_projects',
  timestamps: true,
});

export default SoftwareProject;
