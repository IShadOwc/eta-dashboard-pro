import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const InquiryParticipant = sequelize.define('InquiryParticipant', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  thread_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  role: {
    type: DataTypes.STRING(64),
    allowNull: false,
    defaultValue: 'opiekun',
    // opiekun | monter | technik | handlowiec | obserwator | dowolna
  },
  assigned_by_user_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  }
}, {
  tableName: 'inquiry_participants',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [
    { unique: true, fields: ['thread_id', 'user_id'] },
    { fields: ['user_id'] }
  ]
});

export default InquiryParticipant;
