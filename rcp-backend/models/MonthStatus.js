import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const MonthStatus = sequelize.define('MonthStatus', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  month: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  year: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  status: {
    type: DataTypes.STRING(50),
    defaultValue: 'oczekuje',
    allowNull: false,
  },
  approval_status: {
    type: DataTypes.STRING(50),
    defaultValue: 'oczekuje',
    allowNull: false,
  },
  approved_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  approved_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  approved_by_name: {
    type: DataTypes.STRING(150),
    allowNull: true,
  },
  payout_note: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  scan_file_path: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  scan_file_name: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  scan_uploaded_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  scan_uploaded_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  }
}, {
  tableName: 'rcp_month_status',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [
    {
      unique: true,
      fields: ['user_id', 'month', 'year']
    }
  ]
});

export default MonthStatus;
