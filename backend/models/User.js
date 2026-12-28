import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const User = sequelize.define('User', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  username: {
    type: DataTypes.STRING,
    allowNull: false,
    // unique jest zdefiniowane w indexes na dole, by uniknąć bugów z max keys
  },
  password_hash: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  full_name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  email: {
    type: DataTypes.STRING,
    allowNull: true,
    validate: {
      isEmail: true
    }
  },
  last_login: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  last_active: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  is_admin: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  is_executive: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  is_chat_enabled: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
  failed_login_attempts: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
  locked_until: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  token_version: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
  two_factor_enabled: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  two_factor_secret: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  permissions: {
    type: DataTypes.TEXT,
    allowNull: true,
    defaultValue: '{}',
    get() {
      const rawValue = this.getDataValue('permissions');
      try {
        return rawValue ? JSON.parse(rawValue) : {};
      } catch (e) {
        return {};
      }
    },
    set(value) {
      if (typeof value === 'string') {
        this.setDataValue('permissions', value);
      } else {
        this.setDataValue('permissions', JSON.stringify(value || {}));
      }
    }
  },
  preferences: {
    type: DataTypes.TEXT,
    allowNull: true,
    defaultValue: '{}',
    get() {
      const rawValue = this.getDataValue('preferences');
      try {
        return rawValue ? JSON.parse(rawValue) : {};
      } catch (e) {
        return {};
      }
    },
    set(value) {
      if (typeof value === 'string') {
        this.setDataValue('preferences', value);
      } else {
        this.setDataValue('preferences', JSON.stringify(value || {}));
      }
    }
  }
}, {
  tableName: 'users',
  timestamps: false,
  indexes: [
    {
      unique: true,
      fields: ['username']
    }
  ]
});

export default User;
