import { DataTypes } from 'sequelize';
import sequelizeMain from '../config/dbMain.js';

export const MainClient = sequelizeMain.define('Client', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING(255), allowNull: false }
}, {
  tableName: 'clients',
  timestamps: false
});

export const MainProduct = sequelizeMain.define('Product', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  order_id: { type: DataTypes.INTEGER, allowNull: true },
  client_id: { type: DataTypes.INTEGER, allowNull: true },
  order_number: { type: DataTypes.STRING(100), allowNull: true },
  order_item_number: { type: DataTypes.STRING(100), allowNull: true },
  name: { type: DataTypes.STRING(255), allowNull: true },
  marker: { type: DataTypes.STRING(100), allowNull: true },
  serial_number: { type: DataTypes.STRING(100), allowNull: true },
  line_number: { type: DataTypes.STRING(100), allowNull: true },
  kilometer: { type: DataTypes.STRING(100), allowNull: true },
  city: { type: DataTypes.STRING(100), allowNull: true },
  address: { type: DataTypes.STRING(255), allowNull: true },
  coordinate_x: { type: DataTypes.DECIMAL(10, 6), allowNull: true },
  coordinate_y: { type: DataTypes.DECIMAL(10, 6), allowNull: true },
  receipt_date: { type: DataTypes.DATEONLY, allowNull: true },
  warranty_date: { type: DataTypes.DATEONLY, allowNull: true },
  status: { type: DataTypes.STRING(50), allowNull: true }
}, {
  tableName: 'eta_products',
  timestamps: false
});

export const MainOrder = sequelizeMain.define('Order', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING(255), allowNull: true },
  order_number: { type: DataTypes.STRING(100), allowNull: false },
  commission_number: { type: DataTypes.STRING(100), allowNull: true },
  construction_number: { type: DataTypes.STRING(100), allowNull: true },
  client_id: { type: DataTypes.INTEGER, allowNull: true },
  city: { type: DataTypes.STRING(100), allowNull: true },
  address: { type: DataTypes.STRING(255), allowNull: true },
  railway_line_number: { type: DataTypes.STRING(100), allowNull: true },
  kilometer: { type: DataTypes.STRING(100), allowNull: true },
  coordinate_x: { type: DataTypes.DECIMAL(10, 6), allowNull: true },
  coordinate_y: { type: DataTypes.DECIMAL(10, 6), allowNull: true },
  reception_date: { type: DataTypes.DATEONLY, allowNull: true },
  warranty_date: { type: DataTypes.DATEONLY, allowNull: true },
  status: { type: DataTypes.STRING(50), allowNull: true }
}, {
  tableName: 'eta_orders',
  timestamps: false
});

export const MainComponent = sequelizeMain.define('Component', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING(255), allowNull: false },
  index_code: { type: DataTypes.STRING(100), allowNull: true },
  category: { type: DataTypes.STRING(100), allowNull: true },
  manufacturer_code: { type: DataTypes.STRING(100), allowNull: true },
  is_serialized: { type: DataTypes.BOOLEAN, defaultValue: false },
  current_stock: { type: DataTypes.INTEGER, defaultValue: 0 }
}, {
  tableName: 'components',
  timestamps: false
});

export const MainComponentSerial = sequelizeMain.define('ComponentSerial', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  component_id: { type: DataTypes.INTEGER, allowNull: true, field: 'component_id' },
  serial_number: { type: DataTypes.STRING(150), allowNull: false },
  status: { type: DataTypes.STRING(60), defaultValue: 'w magazynie' },
  warranty_end_date: { type: DataTypes.DATE, allowNull: true }
}, {
  tableName: 'componentserials',
  timestamps: false
});

export const MainProductBOM = sequelizeMain.define('ProductBOM', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  product_id: { type: DataTypes.INTEGER, allowNull: true, field: 'product_id' },
  component_id: { type: DataTypes.INTEGER, allowNull: true, field: 'component_id' },
  quantity: { type: DataTypes.INTEGER, defaultValue: 1 },
  component_serial_id: { type: DataTypes.INTEGER, allowNull: true },
  additional_info: { type: DataTypes.TEXT, allowNull: true }
}, {
  tableName: 'productboms',
  timestamps: false
});

export const MainAppNotification = sequelizeMain.define('AppNotification', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  title: { type: DataTypes.STRING(255), allowNull: false },
  message: { type: DataTypes.TEXT, allowNull: true },
  module_type: { type: DataTypes.STRING(60), allowNull: true },
  link: { type: DataTypes.STRING(255), allowNull: true },
  is_read: { type: DataTypes.BOOLEAN, defaultValue: false }
}, {
  tableName: 'app_notifications',
  timestamps: true
});

export const MainUser = sequelizeMain.define('MainUser', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  username: { type: DataTypes.STRING(100), allowNull: false },
  full_name: { type: DataTypes.STRING(150), allowNull: true },
  email: { type: DataTypes.STRING(150), allowNull: true },
  is_admin: { type: DataTypes.BOOLEAN, defaultValue: false },
  token_version: { type: DataTypes.INTEGER, defaultValue: 0 },
  preferences: { type: DataTypes.JSON, allowNull: true }
}, {
  tableName: 'users',
  timestamps: false
});

export const MainIssue = sequelizeMain.define('Issue', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  issue_number: { type: DataTypes.STRING(50), allowNull: true, unique: true },
  product_id: { type: DataTypes.INTEGER, allowNull: true },
  client_id: { type: DataTypes.INTEGER, allowNull: true },
  component_id: { type: DataTypes.INTEGER, allowNull: true },
  component_serial_id: { type: DataTypes.INTEGER, allowNull: true },
  replacement_serial_id: { type: DataTypes.INTEGER, allowNull: true },
  status: { type: DataTypes.STRING(50), defaultValue: 'Nowe zgłoszenie' },
  priority: { type: DataTypes.STRING(30), defaultValue: 'Normalny' },
  description: { type: DataTypes.TEXT, allowNull: true },
  diagnosis: { type: DataTypes.TEXT, allowNull: true },
  solution: { type: DataTypes.TEXT, allowNull: true },
  reported_by: { type: DataTypes.STRING(255), allowNull: true },
  assigned_to: { type: DataTypes.STRING(255), allowNull: true },
  assigned_to_id: { type: DataTypes.INTEGER, allowNull: true },
  reported_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  planned_visit_date: { type: DataTypes.DATEONLY, allowNull: true },
  repair_date: { type: DataTypes.DATEONLY, allowNull: true },
  closed_at: { type: DataTypes.DATE, allowNull: true },
  location: { type: DataTypes.STRING(255), allowNull: true },
  marker: { type: DataTypes.STRING(100), allowNull: true },
  service_notes: { type: DataTypes.TEXT, allowNull: true }
}, {
  tableName: 'issues',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});
