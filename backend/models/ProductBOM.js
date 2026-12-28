import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const ProductBOM = sequelize.define('ProductBOM', {
  quantity: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1
  },
  component_serial_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  additional_info: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  tableName: 'productboms'
});

export default ProductBOM;
