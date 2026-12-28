import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const ComponentSerial = sequelize.define('ComponentSerial', {
  serial_number: {
    type: DataTypes.STRING,
    allowNull: false
  },
  status: {
    type: DataTypes.STRING,
    defaultValue: 'w magazynie' // w magazynie, zaplanowana dostawa, w produkcji, zużyty, uszkodzony
  },
  delivery_date: {
    type: DataTypes.DATE
  },
  warranty_end_date: {
    type: DataTypes.DATE
  },
  location_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  }
}, {
  tableName: 'componentserials'
});

export default ComponentSerial;
