import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';
import User from './User.js';

const EmployeeScheduleOverride = sequelize.define('EmployeeScheduleOverride', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: User,
      key: 'id'
    }
  },
  week_start: {
    type: DataTypes.DATEONLY,
    allowNull: false,
    comment: 'Must be a Monday'
  },
  day_of_week: {
    type: DataTypes.TINYINT,
    allowNull: false,
    comment: '1=Monday, 7=Sunday'
  },
  hours: {
    type: DataTypes.DECIMAL(4, 2),
    allowNull: false
  },
  is_remote: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false
  },
  location: {
    type: DataTypes.STRING(150),
    allowNull: false,
    defaultValue: 'Gliwice'
  }
}, {
  tableName: 'employee_schedule_overrides',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

User.hasMany(EmployeeScheduleOverride, { foreignKey: 'user_id', as: 'scheduleOverrides' });
EmployeeScheduleOverride.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

export default EmployeeScheduleOverride;
