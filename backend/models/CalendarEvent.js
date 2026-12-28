import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';
import { encryptText, decryptText } from '../utils/encryption.js';

const CalendarEvent = sequelize.define('CalendarEvent', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  title: { type: DataTypes.STRING, allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: true },
  start_time: { type: DataTypes.DATE, allowNull: false },
  end_time: { type: DataTypes.DATE, allowNull: true },
  is_private: { type: DataTypes.BOOLEAN, defaultValue: true },
  is_encrypted: { type: DataTypes.BOOLEAN, defaultValue: true },
  created_by: { type: DataTypes.INTEGER, allowNull: false },
  reminder_minutes: { type: DataTypes.INTEGER, defaultValue: 15 },
  reminder_sent: { type: DataTypes.BOOLEAN, defaultValue: false }
}, {
  tableName: 'calendar_events',
  timestamps: true,
  hooks: {
    beforeCreate: (event) => {
      if (event.description && event.is_encrypted) {
        event.description = encryptText(event.description);
      }
    },
    beforeUpdate: (event) => {
      if (event.changed('description') && event.is_encrypted) {
        event.description = encryptText(event.description);
      }
    },
    afterFind: (results) => {
      if (!results) return;
      if (Array.isArray(results)) {
        results.forEach(event => {
          if (event.description && event.is_encrypted) {
            try { event.description = decryptText(event.description); } catch(e) {}
          }
        });
      } else {
        if (results.description && results.is_encrypted) {
          try { results.description = decryptText(results.description); } catch(e) {}
        }
      }
    }
  }
});

export default CalendarEvent;
