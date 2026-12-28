import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const TestTemplate = sequelize.define('TestTemplate', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  target_type: {
    type: DataTypes.STRING, // 'GENERAL', 'MARKER', 'PRODUCT'
    allowNull: false,
    defaultValue: 'GENERAL',
  },
  target_value: {
    type: DataTypes.STRING, // empty if GENERAL, marker name if MARKER, product id if PRODUCT
    allowNull: true,
  },
  created_by: {
    type: DataTypes.STRING,
    allowNull: true,
  }
}, {
  tableName: 'eta_test_templates',
  timestamps: true,
});

export default TestTemplate;
