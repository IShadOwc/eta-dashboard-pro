import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const OrderBOM = sequelize.define('OrderBOM', {
  quantity: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1
  }
}, {
  tableName: 'orderboms'
});

export default OrderBOM;
