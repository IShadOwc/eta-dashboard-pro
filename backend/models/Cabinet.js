import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const Cabinet = sequelize.define('Cabinet', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  rows: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 5
  },
  columns: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 5
  }
}, {
  tableName: 'cabinets',
  timestamps: true
});

export default Cabinet;
