import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';
import User from './User.js';

const LoginHistory = sequelize.define('LoginHistory', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  ip_address: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  user_agent: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  status: {
    type: DataTypes.STRING(30),
    defaultValue: 'SUCCESS',
    allowNull: true,
  },
  username_attempted: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  login_time: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW,
    allowNull: false,
  }
}, {
  tableName: 'login_history',
  timestamps: false, // My manually track login_time, but we can also let sequelize handle createdAt
});

LoginHistory.belongsTo(User, { foreignKey: 'user_id', as: 'user' });
User.hasMany(LoginHistory, { foreignKey: 'user_id', as: 'login_history' });

export default LoginHistory;
