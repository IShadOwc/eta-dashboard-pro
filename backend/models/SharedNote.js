import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const SharedNote = sequelize.define('SharedNote', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  author_id: {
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
  is_pinned: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  tags: {
    type: DataTypes.STRING,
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
  tableName: 'sharednotes'
});

export default SharedNote;
