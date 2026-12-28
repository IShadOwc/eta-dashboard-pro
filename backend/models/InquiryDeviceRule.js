import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const InquiryDeviceRule = sequelize.define('InquiryDeviceRule', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  device_code: {
    type: DataTypes.STRING(120),
    allowNull: false,
    unique: true,
  },
  display_name: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  keywords: {
    type: DataTypes.TEXT,
    allowNull: true,
    // JSON array of strings, e.g. ["EZP-1", "EZP1", "EZP 1"]
    get() {
      const raw = this.getDataValue('keywords');
      if (!raw) return [];
      try { return JSON.parse(raw); } catch { return []; }
    },
    set(val) {
      this.setDataValue('keywords', Array.isArray(val) ? JSON.stringify(val) : (val || '[]'));
    }
  },
  color: {
    type: DataTypes.STRING(32),
    allowNull: false,
    defaultValue: 'blue',
  },
  is_active: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true,
  }
}, {
  tableName: 'inquiry_device_rules',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
});

export default InquiryDeviceRule;
