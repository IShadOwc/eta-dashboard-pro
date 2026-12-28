import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const InquiryOrderLink = sequelize.define('InquiryOrderLink', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  thread_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  order_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  linked_by_user_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  note: {
    type: DataTypes.STRING(500),
    allowNull: true,
  }
}, {
  tableName: 'inquiry_order_links',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [
    { unique: true, fields: ['thread_id', 'order_id'] },
    { fields: ['order_id'] }
  ]
});

export default InquiryOrderLink;
