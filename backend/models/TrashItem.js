import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

// Kosz systemowy: migawka usuniętego obiektu (wraz z powiązanymi rekordami) + lista plików w kwarantannie.
const TrashItem = sequelize.define('TrashItem', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  entity_type: {
    type: DataTypes.STRING(50),
    allowNull: false,
  },
  entity_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  title: {
    type: DataTypes.STRING(500),
    allowNull: false,
  },
  subtitle: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  deleted_by: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  deleted_by_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  // { record, children: [{ key, rows, nested: [...] }], extra }
  snapshot: {
    type: DataTypes.JSON,
    allowNull: false,
    get() {
      const val = this.getDataValue('snapshot');
      if (typeof val === 'string') {
        try { return JSON.parse(val); } catch { return {}; }
      }
      return val || {};
    },
  },
  // [{ original: absPath, trash: absPath, size }]
  files: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: [],
    get() {
      const val = this.getDataValue('files');
      if (typeof val === 'string') {
        try { return JSON.parse(val); } catch { return []; }
      }
      return Array.isArray(val) ? val : [];
    },
  },
  // { "Wersje": 3, "Komentarze": 2 } - do wyświetlenia w UI
  summary: {
    type: DataTypes.JSON,
    allowNull: true,
    get() {
      const val = this.getDataValue('summary');
      if (typeof val === 'string') {
        try { return JSON.parse(val); } catch { return {}; }
      }
      return (val && typeof val === 'object') ? val : {};
    },
  },
  total_size: {
    type: DataTypes.BIGINT,
    allowNull: false,
    defaultValue: 0,
  },
}, {
  tableName: 'trash_items',
  timestamps: true, // createdAt = moment of deletion
});

export default TrashItem;
