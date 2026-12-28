import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const GanttLink = sequelize.define('GanttLink', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  project_id: { type: DataTypes.INTEGER, allowNull: false },
  source: { type: DataTypes.INTEGER, allowNull: false },
  target: { type: DataTypes.INTEGER, allowNull: false },
  type: { type: DataTypes.STRING(10), allowNull: false }
}, {
  tableName: 'gantt_links',
  timestamps: false
});

export default GanttLink;
