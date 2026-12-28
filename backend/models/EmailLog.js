import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const EmailLog = sequelize.define('EmailLog', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  recipient_email: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  recipient_name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  subject: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  module: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: 'system',
  },
  action_type: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  status: {
    type: DataTypes.STRING, // 'SENT', 'FAILED', 'OPENED'
    allowNull: false,
    defaultValue: 'SENT',
  },
  message_id: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  error_message: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  tracking_id: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  opened_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  sent_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW,
    allowNull: false,
  }
}, {
  tableName: 'email_logs',
  timestamps: true,
  indexes: [
    { fields: ['tracking_id'] },
    { fields: ['recipient_email'] },
    { fields: ['status'] },
    { fields: ['module'] },
    { fields: ['sent_at'] }
  ]
});

export default EmailLog;
