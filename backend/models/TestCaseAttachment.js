import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';
import TestCaseExecution from './TestCaseExecution.js';

const TestCaseAttachment = sequelize.define('TestCaseAttachment', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  execution_case_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: TestCaseExecution,
      key: 'id'
    }
  },
  file_name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  file_path: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  uploaded_by: {
    type: DataTypes.STRING,
    allowNull: true,
  }
}, {
  tableName: 'eta_test_case_attachments',
  timestamps: true,
});

export default TestCaseAttachment;
