import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const CalendarEventRecipient = sequelize.define('CalendarEventRecipient', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  event_id: { type: DataTypes.INTEGER, allowNull: false },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  status: { type: DataTypes.ENUM('pending', 'accepted', 'rejected'), defaultValue: 'accepted' },
}, {
  tableName: 'calendar_event_recipients',
  timestamps: true,
});

export default CalendarEventRecipient;
