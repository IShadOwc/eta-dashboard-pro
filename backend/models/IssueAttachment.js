import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const IssueAttachment = sequelize.define('IssueAttachment', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  issue_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  visit_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  file_path: {
    type: DataTypes.STRING(500),
    allowNull: false
  },
  original_name: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  file_type: {
    type: DataTypes.STRING(50),
    defaultValue: 'inne'
  }
}, {
  tableName: 'issue_attachments',
  timestamps: true,
  createdAt: 'uploaded_at',
  updatedAt: false
});

export default IssueAttachment;
