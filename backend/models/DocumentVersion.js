import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const DocumentVersion = sequelize.define('DocumentVersion', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  document_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  version_string: {
    type: DataTypes.STRING,
    allowNull: false, // np. 'v00', 'v01'
  },
  file_path: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  original_name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  file_size: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  mime_type: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  created_by: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  status: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'draft', // draft, submitted, verified, approved, rejected, archived
  },
  changelog: {
    type: DataTypes.TEXT,
    allowNull: true,
  }
}, {
  tableName: 'document_versions',
  timestamps: true,
});

export default DocumentVersion;
