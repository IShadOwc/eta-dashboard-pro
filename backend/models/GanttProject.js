import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const GanttProject = sequelize.define('GanttProject', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING, allowNull: false },
  description: { type: DataTypes.TEXT },
  created_by: { type: DataTypes.INTEGER, allowNull: true }
}, {
  tableName: 'gantt_projects',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: false
});

export default GanttProject;
