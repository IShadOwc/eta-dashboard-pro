import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';
import TestExecution from './TestExecution.js';
import TestCaseTemplate from './TestCaseTemplate.js';

const TestCaseExecution = sequelize.define('TestCaseExecution', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  execution_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: TestExecution,
      key: 'id'
    }
  },
  case_template_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: TestCaseTemplate,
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
  is_passed: {
    type: DataTypes.BOOLEAN,
    allowNull: true,
  },
  status: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'PENDING', // PENDING, PASSED, FAILED, ERROR
  },
  notes: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  tester_notes: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  tested_by: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  assigned_to: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'users',
      key: 'id'
    }
  },
  is_fixed: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  order_index: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  }
}, {
  tableName: 'eta_test_case_executions',
  timestamps: true,
});

export default TestCaseExecution;
