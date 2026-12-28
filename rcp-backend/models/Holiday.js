import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const Holiday = sequelize.define('Holiday', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  date: { type: DataTypes.DATEONLY, allowNull: false },
  name: { type: DataTypes.STRING(255), allowNull: false },
}, {
  tableName: 'holidays',
  timestamps: false,
});

export default Holiday;
