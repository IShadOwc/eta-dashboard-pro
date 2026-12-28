import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const DeliveryItem = sequelize.define('DeliveryItem', {
  quantity: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1
  },
  // We'll store serial numbers here temporarily until delivery is accepted
  // When accepted, they get moved to ComponentSerial table
  serial_numbers: {
    type: DataTypes.JSON,
    defaultValue: [] 
  }
}, {
  tableName: 'deliveryitems'
});

export default DeliveryItem;
