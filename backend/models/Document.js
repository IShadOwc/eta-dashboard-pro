import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const Document = sequelize.define('Document', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  document_number: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  title: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  language: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: 'PL',
  },
  document_type: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  project_scope: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  // the main file is usually the latest version, but we keep it here for quick access
  file_path: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  original_name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  file_size: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  mime_type: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  status: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'SZKIC' // SZKIC, ZGŁOSZONO DO WERYFIKACJI, ZWERYFIKOWANY, ZATWIERDZONY, ODRZUCONY, ARCHIWUM
  },
  previous_status: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  classification: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: 'Niezastrzeżone',
  },
  current_version: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'v00',
  },
  is_template: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  tags: {
    type: DataTypes.JSON,
    defaultValue: [],
  },
  folder_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  created_by: {
    type: DataTypes.STRING, // or could be user id, but we stick to name for simplicity or use relation
    allowNull: true,
  },
  creator_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  reviewer_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  approver_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  pm_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  parent_document_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  needs_parent_update: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false
  },
  verified_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  approved_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  archived_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
}, {
  tableName: 'documents',
  timestamps: true,
});

export default Document;
