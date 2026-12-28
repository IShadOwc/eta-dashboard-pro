import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';
import User from './User.js';

const ChatReceipt = sequelize.define('ChatReceipt', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  chat_type: {
    type: DataTypes.STRING, // 'team' or 'private'
    allowNull: false,
  },
  chat_with: {
    type: DataTypes.INTEGER, // null for team, user_id for private
    allowNull: true,
  },
  last_read_message_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  }
}, {
  tableName: 'chat_receipts',
  timestamps: true,
});

ChatReceipt.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

export default ChatReceipt;
