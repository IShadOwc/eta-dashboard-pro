import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';
import TestTemplate from './TestTemplate.js';

const TestCaseTemplate = sequelize.define('TestCaseTemplate', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  template_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: TestTemplate,
      key: 'id'
    }
  },
  title: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  expected_result: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  order_index: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  }
}, {
  tableName: 'eta_test_case_templates',
  timestamps: true,
});

export default TestCaseTemplate;
