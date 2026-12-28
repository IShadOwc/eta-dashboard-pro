import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const DocumentFolder = sequelize.define('DocumentFolder', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  parent_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  created_by: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  require_workflow: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true,
  }
}, {
  tableName: 'document_folders',
  timestamps: true,
});

export default DocumentFolder;
