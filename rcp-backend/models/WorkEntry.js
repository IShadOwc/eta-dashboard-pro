import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const WorkEntry = sequelize.define('WorkEntry', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  project_id: { type: DataTypes.INTEGER, allowNull: true },
  work_mode: { type: DataTypes.ENUM('praca', 'urlop', 'L4', 'opieka', 'inne', 'wyłączony'), defaultValue: 'praca' },
  date: { type: DataTypes.DATEONLY, allowNull: false },
  hours: { type: DataTypes.DECIMAL(5, 2), allowNull: false },
  start_time: { type: DataTypes.STRING(5), allowNull: true, defaultValue: '07:00' },
  end_time: { type: DataTypes.STRING(5), allowNull: true, defaultValue: null },
  location: { type: DataTypes.STRING(150), allowNull: true, defaultValue: 'Gliwice' },
  note: { type: DataTypes.TEXT, allowNull: true },
  created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  updated_at: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: 'work_entries',
  timestamps: false,
});

export default WorkEntry;
