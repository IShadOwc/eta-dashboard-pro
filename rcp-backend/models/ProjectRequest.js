import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const ProjectRequest = sequelize.define('ProjectRequest', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  name: { type: DataTypes.STRING(255), allowNull: false },
  code: { type: DataTypes.STRING(50), allowNull: true },
  client: { type: DataTypes.STRING(150), allowNull: true },
  description: { type: DataTypes.TEXT, allowNull: true },
  color: { type: DataTypes.STRING(20), allowNull: true, defaultValue: '#3b82f6' },
  status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'oczekuje' }, // oczekuje | zatwierdzony | odrzucony
  reviewed_by: { type: DataTypes.INTEGER, allowNull: true },
  reviewed_at: { type: DataTypes.DATE, allowNull: true },
  rejection_reason: { type: DataTypes.TEXT, allowNull: true },
  created_project_id: { type: DataTypes.INTEGER, allowNull: true },
  created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
}, {
  tableName: 'rcp_project_requests',
  timestamps: false,
});

export default ProjectRequest;
