import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const jsonField = (field, fallback = null) => ({
  type: DataTypes.TEXT('long'),
  allowNull: true,
  get() {
    const raw = this.getDataValue(field);
    if (!raw) return fallback;
    try { return JSON.parse(raw); } catch { return fallback; }
  },
  set(v) {
    this.setDataValue(field, v === null || v === undefined ? null : JSON.stringify(v));
  }
});

// Widok użytkowników z bazy głównej
export const User = sequelize.define('User', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  username: { type: DataTypes.STRING(100), allowNull: false },
  full_name: { type: DataTypes.STRING(150), allowNull: true },
  email: { type: DataTypes.STRING(150), allowNull: true },
  is_admin: { type: DataTypes.BOOLEAN, defaultValue: false }
}, {
  tableName: 'users',
  timestamps: false
});

// Role i blokowanie dostępu do modułu ETA Baza (analogicznie jak warranty_roles)
export const BazaRole = sequelize.define('BazaRole', {
  user_id: { type: DataTypes.INTEGER, primaryKey: true },
  role: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'brak_dostepu' },
  assigned_by: { type: DataTypes.INTEGER, allowNull: true }
}, {
  tableName: 'baza_roles',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

// Dziennik audytowy modułu ETA Baza
export const BazaAudit = sequelize.define('BazaAudit', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: true },
  action: { type: DataTypes.STRING(100), allowNull: false },
  entity: { type: DataTypes.STRING(60), allowNull: false },
  entity_id: { type: DataTypes.INTEGER, allowNull: true },
  details: jsonField('details', null),
  ip_address: { type: DataTypes.STRING(60), allowNull: true }
}, {
  tableName: 'baza_audits',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: false
});

// Pojazdy / Maszyny ciężkie (koparki, ładowarki) / Inne (przyczepy, sprężarki)
export const Car = sequelize.define('Car', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  brand: { type: DataTypes.STRING(100), allowNull: true },
  model: { type: DataTypes.STRING(100), allowNull: true },
  plate_number: { type: DataTypes.STRING(40), allowNull: true },
  vin: { type: DataTypes.STRING(60), allowNull: true },
  production_year: { type: DataTypes.INTEGER, allowNull: true },
  mileage: { type: DataTypes.INTEGER, defaultValue: 0 },
  last_oil_change_mileage: { type: DataTypes.INTEGER, defaultValue: 0 },
  next_inspection_date: { type: DataTypes.DATEONLY, allowNull: true },
  insurance_expiry: { type: DataTypes.DATEONLY, allowNull: true },
  udt_expiry: { type: DataTypes.DATEONLY, allowNull: true },
  tire_type: { type: DataTypes.STRING(20), defaultValue: 'summer' },
  status: { type: DataTypes.STRING(20), defaultValue: 'active' },
  owner_name: { type: DataTypes.STRING(255), allowNull: true },
  owner_email: { type: DataTypes.STRING(255), allowNull: true },
  owner_phone: { type: DataTypes.STRING(50), allowNull: true },
  vehicle_type: { type: DataTypes.STRING(30), defaultValue: 'car' },
  subtype: { type: DataTypes.STRING(40), allowNull: true },
  meter_unit: { type: DataTypes.STRING(10), defaultValue: 'km' },
  oil_interval_km: { type: DataTypes.INTEGER, defaultValue: 15000 },
  fuel_kind: { type: DataTypes.STRING(20), defaultValue: 'ON' },
  current_site: { type: DataTypes.STRING(255), defaultValue: 'Baza Gliwice' },
  zone_id: { type: DataTypes.INTEGER, allowNull: true },
  map_x: { type: DataTypes.DECIMAL(6, 2), allowNull: true },
  map_y: { type: DataTypes.DECIMAL(6, 2), allowNull: true },
  notes: { type: DataTypes.TEXT, allowNull: true },
  service_spec_json: jsonField('service_spec_json', null),
  damage_diagram_json: jsonField('damage_diagram_json', null),
  created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, {
  tableName: 'cars',
  timestamps: false
});

// Historia serwisowa i napraw
export const CarHistory = sequelize.define('CarHistory', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  car_id: { type: DataTypes.INTEGER, allowNull: true },
  event_date: { type: DataTypes.DATEONLY, allowNull: true },
  event_type: { type: DataTypes.STRING(30), defaultValue: 'repair' },
  title: { type: DataTypes.STRING(255), allowNull: true },
  description: { type: DataTypes.TEXT, allowNull: true },
  mileage: { type: DataTypes.INTEGER, allowNull: true },
  cost: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
  performer: { type: DataTypes.STRING(150), allowNull: true },
  workshop_name: { type: DataTypes.STRING(150), allowNull: true },
  invoice_no: { type: DataTypes.STRING(100), allowNull: true }
}, {
  tableName: 'car_history',
  timestamps: false
});

// Ustrukturyzowane pozycje napraw (części, filtry, oleje, płyny użyte w naprawie)
export const CarServiceItem = sequelize.define('CarServiceItem', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  history_id: { type: DataTypes.INTEGER, allowNull: false },
  car_id: { type: DataTypes.INTEGER, allowNull: false },
  item_type: { type: DataTypes.STRING(30), defaultValue: 'part' }, // 'part' | 'filter' | 'oil' | 'fluid' | 'tire' | 'service'
  name: { type: DataTypes.STRING(255), allowNull: false },
  catalog_number: { type: DataTypes.STRING(120), allowNull: true },
  quantity: { type: DataTypes.DECIMAL(10, 2), defaultValue: 1 },
  unit: { type: DataTypes.STRING(20), defaultValue: 'szt' },
  unit_price: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
  inventory_id: { type: DataTypes.INTEGER, allowNull: true },
  barrel_id: { type: DataTypes.INTEGER, allowNull: true },
  notes: { type: DataTypes.STRING(255), allowNull: true }
}, {
  tableName: 'car_service_items',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: false
});

export const CarFuel = sequelize.define('CarFuel', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  car_id: { type: DataTypes.INTEGER, allowNull: false },
  fuel_date: { type: DataTypes.DATEONLY, allowNull: false },
  mileage: { type: DataTypes.INTEGER, allowNull: false },
  liters: { type: DataTypes.DECIMAL(8, 2), allowNull: false },
  price_per_liter: { type: DataTypes.DECIMAL(6, 3), defaultValue: 0 },
  total_cost: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
  station: { type: DataTypes.STRING(255), allowNull: true },
  fuel_type: { type: DataTypes.STRING(20), defaultValue: 'ON' },
  is_full_tank: { type: DataTypes.BOOLEAN, defaultValue: true },
  notes: { type: DataTypes.TEXT, allowNull: true },
  created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, {
  tableName: 'car_fuels',
  timestamps: false
});

export const CarReminder = sequelize.define('CarReminder', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  car_id: { type: DataTypes.INTEGER, allowNull: false },
  title: { type: DataTypes.STRING(150), allowNull: false },
  interval_km: { type: DataTypes.INTEGER, defaultValue: 0 },
  interval_months: { type: DataTypes.INTEGER, defaultValue: 0 },
  last_service_mileage: { type: DataTypes.BIGINT, defaultValue: 0 },
  last_service_date: { type: DataTypes.DATEONLY, allowNull: true },
  target_date: { type: DataTypes.DATEONLY, allowNull: true },
  is_completed: { type: DataTypes.BOOLEAN, defaultValue: false },
  created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, {
  tableName: 'car_reminders',
  timestamps: false
});

export const CarPhoto = sequelize.define('CarPhoto', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  car_id: { type: DataTypes.INTEGER, allowNull: true },
  history_id: { type: DataTypes.INTEGER, allowNull: true },
  fuel_id: { type: DataTypes.INTEGER, allowNull: true },
  file_path: { type: DataTypes.STRING(255), allowNull: false },
  description: { type: DataTypes.STRING(255), allowNull: true },
  created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, {
  tableName: 'car_photos',
  timestamps: false
});

// Rezerwacje i wypożyczenia pojazdów, koparek i przyczep
export const CarReservation = sequelize.define('CarReservation', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  car_id: { type: DataTypes.INTEGER, allowNull: false },
  user_id: { type: DataTypes.INTEGER, allowNull: true },
  driver_name: { type: DataTypes.STRING(150), allowNull: false },
  site: { type: DataTypes.STRING(255), allowNull: true },
  purpose: { type: DataTypes.STRING(255), allowNull: true },
  start_date: { type: DataTypes.DATE, allowNull: false },
  end_date: { type: DataTypes.DATE, allowNull: false },
  status: { type: DataTypes.STRING(25), defaultValue: 'reserved' }, // 'reserved' | 'active' | 'completed' | 'cancelled'
  start_mileage: { type: DataTypes.INTEGER, allowNull: true },
  end_mileage: { type: DataTypes.INTEGER, allowNull: true },
  notes: { type: DataTypes.TEXT, allowNull: true },
  created_by: { type: DataTypes.INTEGER, allowNull: true }
}, {
  tableName: 'car_reservations',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

// Zgłoszenia usterek / braków w pojazdach i maszynach
export const CarIssue = sequelize.define('CarIssue', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  car_id: { type: DataTypes.INTEGER, allowNull: false },
  reported_by_name: { type: DataTypes.STRING(150), allowNull: true },
  reported_by: { type: DataTypes.INTEGER, allowNull: true },
  title: { type: DataTypes.STRING(255), allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: true },
  priority: { type: DataTypes.STRING(20), defaultValue: 'normal' }, // 'low' | 'normal' | 'high' | 'critical'
  status: { type: DataTypes.STRING(25), defaultValue: 'open' }, // 'open' | 'in_progress' | 'resolved'
  resolved_history_id: { type: DataTypes.INTEGER, allowNull: true },
  resolved_at: { type: DataTypes.DATE, allowNull: true }
}, {
  tableName: 'car_issues',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

// Części samochodowe / warsztatowe oraz Beczki olejowe (is_barrel = 1)
export const InventoryItem = sequelize.define('InventoryItem', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING(255), allowNull: false },
  quantity: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
  unit: { type: DataTypes.STRING(20), defaultValue: 'szt' },
  location: { type: DataTypes.STRING(255), allowNull: true },
  warranty_expiry: { type: DataTypes.DATEONLY, allowNull: true },
  description: { type: DataTypes.TEXT, allowNull: true },
  category: { type: DataTypes.STRING(80), defaultValue: 'Części Samochodowe' },
  min_quantity_alert: { type: DataTypes.DECIMAL(8, 2), defaultValue: 2 },
  unit_price: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
  photo_path: { type: DataTypes.STRING(255), allowNull: true },
  category_color: { type: DataTypes.STRING(15), defaultValue: '#3b82f6' },
  catalog_number: { type: DataTypes.STRING(120), allowNull: true },
  brand_manufacturer: { type: DataTypes.STRING(100), allowNull: true },
  compatible_cars: { type: DataTypes.TEXT, allowNull: true },
  is_barrel: { type: DataTypes.BOOLEAN, defaultValue: false },
  initial_capacity: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
  fluid_kind: { type: DataTypes.STRING(60), allowNull: true }, // 'engine_oil' | 'hydraulic_oil' | 'gear_oil' | 'coolant' | 'adblue' | 'brake_fluid'
  viscosity: { type: DataTypes.STRING(40), allowNull: true },
  batch_number: { type: DataTypes.STRING(80), allowNull: true },
  opened_at: { type: DataTypes.DATEONLY, allowNull: true },
  barrel_status: { type: DataTypes.STRING(20), defaultValue: 'active' }, // 'active' | 'empty' | 'archived'
  zone_id: { type: DataTypes.INTEGER, allowNull: true },
  map_x: { type: DataTypes.DECIMAL(6, 2), allowNull: true },
  map_y: { type: DataTypes.DECIMAL(6, 2), allowNull: true },
  created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  last_update: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, {
  tableName: 'inventory',
  timestamps: false
});

export const InventoryHistory = sequelize.define('InventoryHistory', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  item_id: { type: DataTypes.INTEGER, allowNull: false },
  user_id: { type: DataTypes.INTEGER, defaultValue: 1 },
  type: { type: DataTypes.STRING(10), allowNull: false }, // 'in' | 'out'
  quantity: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  reason: { type: DataTypes.STRING(255), allowNull: true },
  created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, {
  tableName: 'inventory_history',
  timestamps: false
});

// Rejestr rozlewu z beczek (co, ile litrów i gdzie zostało wlane)
export const BarrelDispense = sequelize.define('BarrelDispense', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  barrel_id: { type: DataTypes.INTEGER, allowNull: false },
  car_id: { type: DataTypes.INTEGER, allowNull: true },
  target_label: { type: DataTypes.STRING(200), allowNull: true },
  history_id: { type: DataTypes.INTEGER, allowNull: true },
  dispense_date: { type: DataTypes.DATEONLY, allowNull: false },
  liters: { type: DataTypes.DECIMAL(8, 2), allowNull: false },
  mileage_at_dispense: { type: DataTypes.INTEGER, allowNull: true },
  purpose: { type: DataTypes.STRING(30), defaultValue: 'oil_change' }, // 'oil_change' | 'top_up' | 'hydraulic' | 'gearbox' | 'other'
  performer: { type: DataTypes.STRING(150), allowNull: true },
  notes: { type: DataTypes.STRING(255), allowNull: true },
  is_historical_import: { type: DataTypes.BOOLEAN, defaultValue: false },
  created_by: { type: DataTypes.INTEGER, allowNull: true }
}, {
  tableName: 'barrel_dispenses',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: false
});

// Magazyn główny materiałów budowlanych / kolejowych
export const AdvMaterial = sequelize.define('AdvMaterial', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING(255), allowNull: false },
  symbol: { type: DataTypes.STRING(100), allowNull: true },
  unit: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'szt' },
  category_group: { type: DataTypes.STRING(60), allowNull: true },
  min_stock: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
  rack_location: { type: DataTypes.STRING(120), allowNull: true },
  zone_id: { type: DataTypes.INTEGER, allowNull: true },
  map_x: { type: DataTypes.DECIMAL(6, 2), allowNull: true },
  map_y: { type: DataTypes.DECIMAL(6, 2), allowNull: true },
  starting_stock: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
  manual_on_hand: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
  is_archived: { type: DataTypes.BOOLEAN, defaultValue: false },
  comments: { type: DataTypes.TEXT, allowNull: true },
  created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, {
  tableName: 'adv_materials',
  timestamps: false
});

export const AdvDelivery = sequelize.define('AdvDelivery', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  delivery_no: { type: DataTypes.STRING(100), allowNull: true },
  delivery_date: { type: DataTypes.DATEONLY, allowNull: true },
  material_id: { type: DataTypes.INTEGER, allowNull: false },
  quantity: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  supplier: { type: DataTypes.STRING(150), allowNull: true },
  site: { type: DataTypes.STRING(255), allowNull: true },
  comments: { type: DataTypes.TEXT, allowNull: true },
  received_info: { type: DataTypes.STRING(255), allowNull: true },
  order_no: { type: DataTypes.STRING(100), allowNull: true },
  status: { type: DataTypes.STRING(20), defaultValue: 'confirmed' },
  created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, {
  tableName: 'adv_deliveries',
  timestamps: false
});

export const AdvIssue = sequelize.define('AdvIssue', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  issue_no: { type: DataTypes.STRING(100), allowNull: true },
  issue_date: { type: DataTypes.DATEONLY, allowNull: true },
  material_id: { type: DataTypes.INTEGER, allowNull: false },
  quantity: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  movement_kind: { type: DataTypes.STRING(20), defaultValue: 'issue' }, // 'issue' (wydanie WZ) | 'return' (zwrot z budowy ZW)
  comments: { type: DataTypes.TEXT, allowNull: true },
  site: { type: DataTypes.STRING(255), allowNull: true },
  receiver: { type: DataTypes.STRING(255), allowNull: true },
  issuer: { type: DataTypes.STRING(150), allowNull: true },
  status: { type: DataTypes.STRING(20), defaultValue: 'confirmed' },
  created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, {
  tableName: 'adv_issues',
  timestamps: false
});

// Ewidencja bębnów i szpul kablowych
export const CableDrum = sequelize.define('CableDrum', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  drum_code: { type: DataTypes.STRING(120), allowNull: false },
  drum_type: { type: DataTypes.STRING(40), defaultValue: 'bęben' }, // 'bęben' | 'szpula'
  supplier: { type: DataTypes.STRING(120), allowNull: true }, // np. Wimex, Elpar, Telefonika, ETA
  material_id: { type: DataTypes.INTEGER, allowNull: true },
  cable_name: { type: DataTypes.STRING(255), allowNull: true },
  initial_length: { type: DataTypes.DECIMAL(10, 3), defaultValue: 0 },
  current_length: { type: DataTypes.DECIMAL(10, 3), defaultValue: 0 },
  unit: { type: DataTypes.STRING(15), defaultValue: 'km' },
  current_site: { type: DataTypes.STRING(255), defaultValue: 'Baza Gliwice' },
  delivery_no: { type: DataTypes.STRING(100), allowNull: true },
  delivery_date: { type: DataTypes.DATEONLY, allowNull: true },
  return_due_date: { type: DataTypes.DATEONLY, allowNull: true },
  status: { type: DataTypes.STRING(30), defaultValue: 'na_bazie' }, // 'na_bazie' | 'na_budowie' | 'pusty_do_zwrotu' | 'zwrocony'
  zone_id: { type: DataTypes.INTEGER, allowNull: true },
  map_x: { type: DataTypes.DECIMAL(6, 2), allowNull: true },
  map_y: { type: DataTypes.DECIMAL(6, 2), allowNull: true },
  notes: { type: DataTypes.TEXT, allowNull: true }
}, {
  tableName: 'cable_drums',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

// Strefy i obiekty na interaktywnej Mapie 2D Bazy / Placu / Magazynu
export const WarehouseZone = sequelize.define('WarehouseZone', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  code: { type: DataTypes.STRING(40), allowNull: false },
  name: { type: DataTypes.STRING(150), allowNull: false },
  zone_type: { type: DataTypes.STRING(40), defaultValue: 'storage' }, // 'building' | 'warehouse' | 'workshop' | 'barrels' | 'drums' | 'yard' | 'parking_cars' | 'parking_heavy' | 'office' | 'fence' | 'gate' | 'road' | 'circle' | 'item' | 'text'
  shape_type: { type: DataTypes.STRING(30), defaultValue: 'rect' }, // 'rect' | 'building' | 'yard' | 'circle' | 'fence' | 'gate' | 'road' | 'text'
  x: { type: DataTypes.DECIMAL(6, 2), allowNull: false, defaultValue: 5 },
  y: { type: DataTypes.DECIMAL(6, 2), allowNull: false, defaultValue: 5 },
  width: { type: DataTypes.DECIMAL(6, 2), allowNull: false, defaultValue: 20 },
  height: { type: DataTypes.DECIMAL(6, 2), allowNull: false, defaultValue: 18 },
  rotation: { type: DataTypes.DECIMAL(6, 2), defaultValue: 0 },
  color: { type: DataTypes.STRING(20), defaultValue: '#3b82f6' },
  description: { type: DataTypes.STRING(255), allowNull: true },
  meta_json: { type: DataTypes.TEXT, allowNull: true }, // JSON: { x2, y2, dashed, strokeWidth, opacity, linked_kind, linked_id }
  sort_order: { type: DataTypes.INTEGER, defaultValue: 0 }
}, {
  tableName: 'warehouse_zones',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

// Wydarzenia kalendarzowe ETA Baza
export const BazaCalendarEvent = sequelize.define('BazaCalendarEvent', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, defaultValue: 1 },
  title: { type: DataTypes.STRING(255), allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: true },
  event_date: { type: DataTypes.DATEONLY, allowNull: false },
  end_date: { type: DataTypes.DATEONLY, allowNull: true },
  category: { type: DataTypes.STRING(40), defaultValue: 'general' }, // 'general' | 'fleet' | 'warehouse' | 'delivery' | 'inspection'
  color: { type: DataTypes.STRING(20), defaultValue: '#f59e0b' },
  car_id: { type: DataTypes.INTEGER, allowNull: true },
  site: { type: DataTypes.STRING(255), allowNull: true },
  is_public: { type: DataTypes.BOOLEAN, defaultValue: true },
  created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, {
  tableName: 'calendar_events',
  timestamps: false
});

const rel = { constraints: false };
Car.hasMany(CarHistory, { foreignKey: 'car_id', as: 'history', ...rel });
CarHistory.belongsTo(Car, { foreignKey: 'car_id', as: 'car', ...rel });

CarHistory.hasMany(CarServiceItem, { foreignKey: 'history_id', as: 'items', ...rel });
CarServiceItem.belongsTo(CarHistory, { foreignKey: 'history_id', as: 'history', ...rel });
Car.hasMany(CarServiceItem, { foreignKey: 'car_id', as: 'serviceItems', ...rel });

Car.hasMany(CarFuel, { foreignKey: 'car_id', as: 'fuels', ...rel });
CarFuel.belongsTo(Car, { foreignKey: 'car_id', as: 'car', ...rel });

Car.hasMany(CarReminder, { foreignKey: 'car_id', as: 'reminders', ...rel });
CarReminder.belongsTo(Car, { foreignKey: 'car_id', as: 'car', ...rel });

Car.hasMany(CarPhoto, { foreignKey: 'car_id', as: 'photos', ...rel });
CarPhoto.belongsTo(Car, { foreignKey: 'car_id', as: 'car', ...rel });

Car.hasMany(CarReservation, { foreignKey: 'car_id', as: 'reservations', ...rel });
CarReservation.belongsTo(Car, { foreignKey: 'car_id', as: 'car', ...rel });

Car.hasMany(CarIssue, { foreignKey: 'car_id', as: 'issues', ...rel });
CarIssue.belongsTo(Car, { foreignKey: 'car_id', as: 'car', ...rel });

InventoryItem.hasMany(BarrelDispense, { foreignKey: 'barrel_id', as: 'dispenses', ...rel });
BarrelDispense.belongsTo(InventoryItem, { foreignKey: 'barrel_id', as: 'barrel', ...rel });
BarrelDispense.belongsTo(Car, { foreignKey: 'car_id', as: 'car', ...rel });

InventoryItem.hasMany(InventoryHistory, { foreignKey: 'item_id', as: 'movements', ...rel });
InventoryHistory.belongsTo(InventoryItem, { foreignKey: 'item_id', as: 'item', ...rel });

AdvMaterial.hasMany(AdvDelivery, { foreignKey: 'material_id', as: 'deliveries', ...rel });
AdvDelivery.belongsTo(AdvMaterial, { foreignKey: 'material_id', as: 'material', ...rel });

AdvMaterial.hasMany(AdvIssue, { foreignKey: 'material_id', as: 'issues', ...rel });
AdvIssue.belongsTo(AdvMaterial, { foreignKey: 'material_id', as: 'material', ...rel });

CableDrum.belongsTo(AdvMaterial, { foreignKey: 'material_id', as: 'material', ...rel });
AdvMaterial.hasMany(CableDrum, { foreignKey: 'material_id', as: 'drums', ...rel });
