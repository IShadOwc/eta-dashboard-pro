import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const ChangelogEntry = sequelize.define('ChangelogEntry', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  title: {
    type: DataTypes.STRING,
    allowNull: false
  },
  category: {
    type: DataTypes.STRING,
    defaultValue: 'other'
  },
  category_name: {
    type: DataTypes.STRING,
    defaultValue: 'Inne'
  },
  type: {
    type: DataTypes.STRING,
    defaultValue: 'NOWOŚĆ' // NOWOŚĆ, ULEPSZENIE, POPRAWKA, PLANOWANE
  },
  tag: {
    type: DataTypes.STRING,
    defaultValue: 'System'
  },
  version: {
    type: DataTypes.STRING,
    defaultValue: 'v2.0.2'
  },
  old_system: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  new_system: {
    type: DataTypes.TEXT,
    allowNull: false
  },
  benefit: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  author_name: {
    type: DataTypes.STRING,
    allowNull: true
  }
}, {
  tableName: 'eta_changelog_entries',
  timestamps: true
});

export default ChangelogEntry;
