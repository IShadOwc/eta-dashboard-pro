import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';
import Product from './Product.js';
import Document from './Document.js';
import TestTemplate from './TestTemplate.js';

const TestExecution = sequelize.define('TestExecution', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  template_id: {
    type: DataTypes.INTEGER,
    allowNull: true, // Could be null if they start a custom test not based on a template
    references: {
      model: TestTemplate,
      key: 'id'
    }
  },
  product_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: Product,
      key: 'id'
    }
  },
  document_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: Document,
      key: 'id'
    }
  },
  status: {
    type: DataTypes.STRING, // 'W TRAKCIE', 'ZAKOŃCZONY', 'ZAKOŃCZONY BŁĘDEM'
    allowNull: false,
    defaultValue: 'W TRAKCIE',
  },
  started_by: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  completed_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  notes: {
    type: DataTypes.TEXT,
    allowNull: true,
  }
}, {
  tableName: 'eta_test_executions',
  timestamps: true,
});

export default TestExecution;
