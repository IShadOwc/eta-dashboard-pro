import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const Issue = sequelize.define('Issue', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  issue_number: {
    type: DataTypes.STRING(50),
    allowNull: true,
    unique: true
  },
  product_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  client_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  component_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  component_serial_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  replacement_serial_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING(50),
    defaultValue: 'Nowe zgłoszenie'
  },
  priority: {
    type: DataTypes.STRING(30),
    defaultValue: 'Normalny'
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
  },
  reported_by: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  assigned_to: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  assigned_to_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  reported_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW
  },
  planned_visit_date: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  repair_date: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  closed_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  location: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  marker: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  service_notes: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  tableName: 'issues',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

export default Issue;
