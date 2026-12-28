import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const InquiryDeviceTag = sequelize.define('InquiryDeviceTag', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  thread_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  device_code: {
    type: DataTypes.STRING(120),
    allowNull: false,
  },
  product_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  color: {
    type: DataTypes.STRING(32),
    allowNull: true,
  },
  source: {
    type: DataTypes.STRING(20),
    allowNull: false,
    defaultValue: 'auto',
    // auto | manual
  }
}, {
  tableName: 'inquiry_device_tags',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [
    { unique: true, fields: ['thread_id', 'device_code'] },
    { fields: ['device_code'] }
  ]
});

export default InquiryDeviceTag;
