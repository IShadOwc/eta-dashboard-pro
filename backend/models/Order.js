import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const Order = sequelize.define('Order', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  order_number: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  commission_number: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  configuration: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  signal_box_abbreviation: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  reception_date: {
    type: DataTypes.DATEONLY,
    allowNull: true,
  },
  warranty_period: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  warranty_date: {
    type: DataTypes.DATEONLY,
    allowNull: true,
  },
  order_date: {
    type: DataTypes.DATEONLY,
    allowNull: true,
  },
  invoice_number: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  notes: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  city: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  address: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  railway_line_number: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  kilometer: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  document_url: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  client_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  recipient_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  location_url: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  coordinate_x: {
    type: DataTypes.DECIMAL(10, 6),
    allowNull: true,
  },
  coordinate_y: {
    type: DataTypes.DECIMAL(10, 6),
    allowNull: true,
  },
  handover_protocol_url: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  type_declaration_url: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  created_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  status: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'Otwarty'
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
      const hasAnyFile = (val) => typeof val === 'string' && val.split(/[|,]/).some(p => p.trim().length > 0);
      const hasOrderDoc = hasAnyFile(this.getDataValue('document_url'));
      const hasHandover = hasAnyFile(this.getDataValue('handover_protocol_url'));
      const hasTypeDec = hasAnyFile(this.getDataValue('type_declaration_url'));

      return {
        order_document: hasOrderDoc || !!overrides.order_document,
        handover_protocol: hasHandover || !!overrides.handover_protocol,
        type_declaration: hasTypeDec || !!overrides.type_declaration,
        _files: {
          order_document: hasOrderDoc,
          handover_protocol: hasHandover,
          type_declaration: hasTypeDec
        },
        _overrides: {
          order_document: !hasOrderDoc && !!overrides.order_document,
          handover_protocol: !hasHandover && !!overrides.handover_protocol,
          type_declaration: !hasTypeDec && !!overrides.type_declaration
        }
      };
    },
    set(val) {
      this.setDataValue('documentation_status', typeof val === 'object' ? JSON.stringify(val) : val);
    }
  }
}, {
  tableName: 'eta_orders',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'last_update',
});

export default Order;
