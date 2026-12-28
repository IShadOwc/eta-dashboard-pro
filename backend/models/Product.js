import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const Product = sequelize.define('Product', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  order_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  client_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  name: {
    type: DataTypes.STRING(255),
    allowNull: false
  },
  line_number: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  kilometer: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true
  },
  marker: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  serial_number: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  order_number: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  order_item_number: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  production_date: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  delivery_sent_date: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  receipt_date: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  warranty_date: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING(50),
    allowNull: true,
    defaultValue: 'W trakcie realizacji'
  },
  address: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  city: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  coordinate_x: {
    type: DataTypes.DECIMAL(10, 6),
    allowNull: true
  },
  coordinate_y: {
    type: DataTypes.DECIMAL(10, 6),
    allowNull: true
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  pdf_path: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  soft_path: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  conformity_declaration_path: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  software_version: {
    type: DataTypes.STRING(50),
    allowNull: true
  },
  handover_protocol: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  active: {
    type: DataTypes.BOOLEAN,
    defaultValue: true
  },
  stock: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  to_order: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  invoice_number: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  project_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  parent_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  total_items: {
    type: DataTypes.INTEGER,
    defaultValue: 1
  },
  photos: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  circuit_names: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  screenshots: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  documentation_status: {
    type: DataTypes.TEXT,
    allowNull: true,
    get() {
      const raw = this.getDataValue('documentation_status');
      let overrides = {};
      if (raw) {
        try {
          overrides = typeof raw === 'string' ? JSON.parse(raw) : (raw || {});
        } catch {}
      }
      const hasFat = !!this.getDataValue('pdf_path');
      const hasSoft = !!this.getDataValue('soft_path');
      const hasConf = !!this.getDataValue('conformity_declaration_path');
      const hasHand = !!this.getDataValue('handover_protocol');

      return {
        fat_protocol: hasFat || !!overrides.fat_protocol,
        config_files: hasSoft || !!overrides.config_files,
        conformity_declaration: hasConf || !!overrides.conformity_declaration,
        handover_protocol: hasHand || !!overrides.handover_protocol,
        _files: {
          fat_protocol: hasFat,
          config_files: hasSoft,
          conformity_declaration: hasConf,
          handover_protocol: hasHand
        },
        _overrides: {
          fat_protocol: !hasFat && !!overrides.fat_protocol,
          config_files: !hasSoft && !!overrides.config_files,
          conformity_declaration: !hasConf && !!overrides.conformity_declaration,
          handover_protocol: !hasHand && !!overrides.handover_protocol
        }
      };
    },
    set(val) {
      this.setDataValue('documentation_status', typeof val === 'object' ? JSON.stringify(val) : val);
    }
  }
}, {
  tableName: 'eta_products',
  timestamps: true,
  createdAt: false,
  updatedAt: 'last_update'
});

export default Product;
