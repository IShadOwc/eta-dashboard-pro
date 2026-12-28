import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const BOMTemplateItem = sequelize.define('BOMTemplateItem', {
  quantity: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1
  },
  sub_template_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  parent_item_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  }
}, {
  tableName: 'bomtemplateitems'
});

export default BOMTemplateItem;
