import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const SharedNoteRecipient = sequelize.define('SharedNoteRecipient', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  shared_note_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  status: {
    type: DataTypes.STRING,
    defaultValue: 'pending', // 'pending', 'accepted', 'rejected'
  },
  can_edit: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  }
}, {
  tableName: 'sharednoterecipients'
});

export default SharedNoteRecipient;
