import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const SerialCounter = sequelize.define('SerialCounter', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  marker: {
    type: DataTypes.STRING(50),
    allowNull: false
  },
  year: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  last_number: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  }
}, {
  tableName: 'serial_counters',
  timestamps: false
});

export default SerialCounter;
