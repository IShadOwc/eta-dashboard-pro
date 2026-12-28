import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const IssueVisit = sequelize.define('IssueVisit', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  issue_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  visit_date: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING(50),
    defaultValue: 'Zaplanowany'
  },
  technician: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  purpose: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  diagnosis: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  solution: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  tableName: 'issue_visits',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

export default IssueVisit;
