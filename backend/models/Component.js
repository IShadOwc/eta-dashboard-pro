import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const Component = sequelize.define('Component', {
  name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  index_code: {
    type: DataTypes.STRING,
    unique: true,
    allowNull: false
  },
  category: {
    type: DataTypes.STRING
  },
  unit_of_measure: {
    type: DataTypes.STRING,
    defaultValue: 'szt.'
  },
  manufacturer_code: {
    type: DataTypes.STRING
  },
  is_serialized: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  min_stock: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  current_stock: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  default_warranty_months: {
    type: DataTypes.INTEGER,
    defaultValue: 24
  }
}, {
  tableName: 'components'
});

export default Component;
