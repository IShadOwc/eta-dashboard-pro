import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const ComponentLocation = sequelize.define('ComponentLocation', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  cabinet_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  component_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  row: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  column: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  quantity: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  }
}, {
  tableName: 'component_locations',
  timestamps: true,
  indexes: [
    {
      unique: true,
      fields: ['cabinet_id', 'component_id', 'row', 'column']
    }
  ]
});

export default ComponentLocation;
