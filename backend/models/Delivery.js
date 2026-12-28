import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const Delivery = sequelize.define('Delivery', {
  supplier_name: {
    type: DataTypes.STRING
  },
  expected_date: {
    type: DataTypes.DATE,
    allowNull: false
  },
  status: {
    type: DataTypes.ENUM('Oczekująca', 'Przyjęta', 'Anulowana'),
    defaultValue: 'Oczekująca'
  },
  notes: {
    type: DataTypes.TEXT
  }
}, {
  tableName: 'deliveries'
});

export default Delivery;
