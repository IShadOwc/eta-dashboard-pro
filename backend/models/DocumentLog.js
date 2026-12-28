import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const DocumentLog = sequelize.define('DocumentLog', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  document_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  action: {
    type: DataTypes.STRING,
    allowNull: false, // np. 'Weryfikacja', 'Nowa wersja', 'Zgłoszono do weryfikacji', 'Utworzenie'
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  user_name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  is_reverted: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false
  },
  file_path: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  file_name: {
    type: DataTypes.STRING,
    allowNull: true,
  }
}, {
  tableName: 'document_logs',
  timestamps: true, // creates createdAt to track when the action happened
});

export default DocumentLog;
