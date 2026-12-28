import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';
import { encryptText, decryptText } from '../utils/encryption.js';

const ChatMessage = sequelize.define('ChatMessage', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  user_name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  attachment_url: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  attachment_type: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  message: {
    type: DataTypes.TEXT,
    allowNull: false,
  },
  receiver_id: {
    type: DataTypes.INTEGER,
    allowNull: true, // null = team chat
  },
  is_read: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
}, {
  tableName: 'chat_messages',
  timestamps: true,
  hooks: {
    beforeCreate: (message) => {
      if (message.message) {
        message.message = encryptText(message.message);
      }
    },
    beforeUpdate: (message) => {
      if (message.changed('message')) {
        message.message = encryptText(message.message);
      }
    },
    afterFind: (results) => {
      if (!results) return;
      if (Array.isArray(results)) {
        results.forEach(msg => {
          if (msg.message) msg.message = decryptText(msg.message);
        });
      } else {
        if (results.message) results.message = decryptText(results.message);
      }
    }
  }
});

export default ChatMessage;
