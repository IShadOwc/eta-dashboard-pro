import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const BOMTemplate = sequelize.define('BOMTemplate', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true
  },
  name: {
    type: DataTypes.STRING(255),
    allowNull: false
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  tableName: 'bomtemplates'
});

export default BOMTemplate;
