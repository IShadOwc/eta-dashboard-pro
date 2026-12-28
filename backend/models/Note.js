import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';
import { encryptText, decryptText } from '../utils/encryption.js';

const Note = sequelize.define('Note', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  title: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  content: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  is_encrypted: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
  is_pinned: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  tags: {
    type: DataTypes.STRING, // Store as JSON string array
    allowNull: true,
  },
  reminder_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  reminder_sent: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  }
}, {
  tableName: 'notes',
  timestamps: true,
  hooks: {
    beforeCreate: (note) => {
      if (note.content && note.is_encrypted) {
        note.content = encryptText(note.content);
      }
    },
    beforeUpdate: (note) => {
      if (note.changed('content') && note.is_encrypted) {
        note.content = encryptText(note.content);
      }
    },
    afterFind: (results) => {
      if (!results) return;
      if (Array.isArray(results)) {
        results.forEach(note => {
          if (note.content && note.is_encrypted) note.content = decryptText(note.content);
        });
      } else {
        if (results.content && results.is_encrypted) results.content = decryptText(results.content);
      }
    }
  }
});

export default Note;
