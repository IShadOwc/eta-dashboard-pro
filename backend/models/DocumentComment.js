import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const DocumentComment = sequelize.define('DocumentComment', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  document_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  parent_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  user_name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  comment: {
    type: DataTypes.TEXT,
    allowNull: false,
  },
  tag: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: 'Komentarz',
  },
  status: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: 'Do zrobienia',
  },
  created_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW,
  },
}, {
  tableName: 'document_comments',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: false,
});

export default DocumentComment;
