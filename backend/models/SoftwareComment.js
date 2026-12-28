import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const SoftwareComment = sequelize.define('SoftwareComment', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  iteration_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  user_name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  comment: {
    type: DataTypes.TEXT,
    allowNull: false,
  }
}, {
  tableName: 'software_comments',
  timestamps: true,
});

export default SoftwareComment;
