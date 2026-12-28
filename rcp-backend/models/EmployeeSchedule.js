import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';
import User from './User.js';

const EmployeeSchedule = sequelize.define('EmployeeSchedule', {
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
  day_of_week: {
    type: DataTypes.TINYINT,
    allowNull: false,
    comment: '1=Monday, 7=Sunday'
  },
  hours: {
    type: DataTypes.DECIMAL(4, 2),
    allowNull: false,
    defaultValue: 8.00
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
  },
  valid_from: {
    type: DataTypes.DATEONLY,
    allowNull: false,
    defaultValue: DataTypes.NOW
  }
}, {
  tableName: 'employee_schedules',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

User.hasMany(EmployeeSchedule, { foreignKey: 'user_id', as: 'schedules' });
EmployeeSchedule.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

export default EmployeeSchedule;
