import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const GanttTask = sequelize.define('GanttTask', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  project_id: { type: DataTypes.INTEGER, allowNull: false },
  text: { type: DataTypes.STRING, allowNull: false },
  start_date: { type: DataTypes.DATE, allowNull: false },
  duration: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  progress: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
  parent: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  sort_order: { type: DataTypes.INTEGER, allowNull: true, defaultValue: 0 },
  assigned_to: { type: DataTypes.TEXT, allowNull: true },
  document_id: { type: DataTypes.INTEGER, allowNull: true },
  // Role
  author_id: { type: DataTypes.INTEGER, allowNull: true },
  reviewer_id: { type: DataTypes.INTEGER, allowNull: true },
  approver_id: { type: DataTypes.INTEGER, allowNull: true },
  pm_id: { type: DataTypes.INTEGER, allowNull: true },
  validator_id: { type: DataTypes.INTEGER, allowNull: true },      // AL - Validator
  designer_id: { type: DataTypes.INTEGER, allowNull: true },       // ES - Designer
  verificator_id: { type: DataTypes.INTEGER, allowNull: true },    // ER - Verificator
  rqm_id: { type: DataTypes.INTEGER, allowNull: true },            // RQM - Requirements Designer
  implementer_id: { type: DataTypes.INTEGER, allowNull: true },    // IMP - Implementer
  tester_id: { type: DataTypes.INTEGER, allowNull: true },         // ST - Tester
  cm_id: { type: DataTypes.INTEGER, allowNull: true },             // CM - Configuration Manager
  // Status
  task_status: { type: DataTypes.ENUM('todo', 'in_progress', 'done', 'blocked'), allowNull: false, defaultValue: 'todo' },
  status_note: { type: DataTypes.TEXT, allowNull: true },
  type: { type: DataTypes.STRING, allowNull: false, defaultValue: 'task' },
  color: { type: DataTypes.STRING, allowNull: true }
}, {
  tableName: 'gantt_tasks',
  timestamps: false
});

export default GanttTask;
