import sequelize from '../config/db.js';
import {
  BazaRole, BazaAudit, Car, CarHistory, CarServiceItem, CarFuel, CarReminder, CarPhoto,
  CarReservation, CarIssue, InventoryItem, InventoryHistory, BarrelDispense,
  AdvMaterial, AdvDelivery, AdvIssue, CableDrum, WarehouseZone, BazaCalendarEvent
} from '../models/baza.js';
import { MainUser } from '../models/MainHelpers.js';

// ============================================================================================
// Role i uprawnienia modułu ETA Baza (z możliwością blokowania widoku jak w eta_warranty)
// ============================================================================================
export const ROLES = {
  administrator: 'Administrator Bazy',
  koordynator: 'Koordynator (Flota + Magazyn)',
  mechanik: 'Mechanik / Flota i Warsztat',
  magazynier: 'Magazynier',
  podglad: 'Podgląd i Rezerwacje',
  brak_dostepu: 'Brak dostępu (zablokowany)'
};

const ALL_ACTIVE = ['administrator', 'koordynator', 'mechanik', 'magazynier', 'podglad'];

export const PERMS = {
  view: ALL_ACTIVE,
  fleet_write: ['administrator', 'koordynator', 'mechanik'],
  reservation_write: ALL_ACTIVE,
  reservation_manage: ['administrator', 'koordynator', 'mechanik'],
  parts_write: ['administrator', 'koordynator', 'mechanik'],
  barrels_write: ['administrator', 'koordynator', 'mechanik'],
  warehouse_write: ['administrator', 'koordynator', 'magazynier'],
  map_write: ['administrator', 'koordynator', 'magazynier', 'mechanik'],
  calendar_write: ['administrator', 'koordynator', 'mechanik', 'magazynier'],
  roles_admin: ['administrator', 'koordynator']
};

export const getUserRole = async (user) => {
  if (!user) return 'brak_dostepu';
  if (user.is_admin || user.username === 'admin') return 'administrator';

  let perms = {};
  try {
    perms = typeof user.permissions === 'string' ? JSON.parse(user.permissions) : (user.permissions || {});
    if (perms?._systems && perms._systems.baza === false) {
      return 'brak_dostepu';
    }
  } catch {}

  const r = await BazaRole.findByPk(user.id);
  const permRole = perms?._baza_role && ROLES[perms._baza_role] ? perms._baza_role : null;

  // Jeśli w permissions zapisano rolę (z głównego Panelu Admina), zsynchronizuj i użyj jej
  if (permRole && permRole !== 'brak_dostepu' && (!r || r.role === 'brak_dostepu')) {
    await BazaRole.upsert({ user_id: user.id, role: permRole }).catch(() => {});
    return permRole;
  }

  if (r && r.role && r.role !== 'brak_dostepu') {
    return r.role;
  }

  // Jeżeli w głównym Panelu Admina włączono przełącznik "Dostęp do systemu ETA Baza" (_systems.baza === true)
  if (perms?._systems?.baza === true) {
    const fallback = permRole && permRole !== 'brak_dostepu' ? permRole : 'podglad';
    await BazaRole.upsert({ user_id: user.id, role: fallback }).catch(() => {});
    return fallback;
  }

  return r?.role || 'brak_dostepu';
};

export const can = (role, perm) => {
  if (role === 'administrator') return true;
  if (!role || role === 'brak_dostepu') return false;
  if (perm === 'view') return true;
  return (PERMS[perm] || []).includes(role);
};

export const attachRole = async (req, res, next) => {
  try {
    if (req.user?.is_admin || req.user?.username === 'admin') {
      req.bazaRole = 'administrator';
      return next();
    }
    req.bazaRole = await getUserRole(req.user);
    if (req.bazaRole === 'brak_dostepu') {
      if (req.method === 'GET' && (req.path === '/me' || req.path === '/me/')) {
        return next();
      }
      return res.status(403).json({
        message: 'Brak dostępu: Twoje konto ma zablokowany dostęp do modułu ETA Baza.',
        blocked: true
      });
    }
    next();
  } catch (err) {
    next(err);
  }
};

export const need = (perm) => (req, res, next) => {
  if (can(req.bazaRole, perm)) return next();
  return res.status(403).json({
    message: 'Twoja rola w module ETA Baza nie pozwala na wykonanie tej operacji.'
  });
};

export const logAudit = async ({ userId, action, entity, entityId = null, details = null, ip = null }) => {
  try {
    await BazaAudit.create({
      user_id: userId || null,
      action,
      entity,
      entity_id: entityId,
      details,
      ip_address: ip
    });
  } catch (err) {
    console.warn('[BazaAudit Warning]', err.message);
  }
};

// ============================================================================================
// Parser linii raportów napraw z car_history.description
// ============================================================================================
export function parseRepairLine(rawLine) {
  const line = String(rawLine || '').replace(/\t+/g, '  ').trim();
  if (!line) return null;

  // Wykryj litry (np. "8L", "6.5l", "wlano 6.5l", "40l")
  let quantity = 1;
  let unit = 'szt';

  const wlanoMatch = line.match(/wlano\s+([\d.,]+)\s*l/i) || line.match(/weszło\s+([\d.,]+)/i);
  const literMatch = line.match(/(?:^|\s|\()([\d.,]+)\s*l(?:\b|\s|\)|$)/i);
  const multMatch = line.match(/(?:x\s*(\d+)|(\d+)\s*(?:szt|kpl)\.?)/i);

  if (wlanoMatch) {
    quantity = parseFloat(wlanoMatch[1].replace(',', '.')) || 1;
    unit = 'L';
  } else if (literMatch && /olej|castrol|mobil|motul|liqui|total|daytona|hart|hipol|hv\s*46|płyn|g11|g12|g13|adblue|mocznik|dot[\s-]?4|ate\s*sl/i.test(line)) {
    quantity = parseFloat(literMatch[1].replace(',', '.')) || 1;
    unit = 'L';
  } else if (multMatch) {
    quantity = parseInt(multMatch[1] || multMatch[2], 10) || 1;
    unit = /kpl/i.test(line) ? 'kpl' : 'szt';
  }

  // Klasyfikacja typu pozycji
  let itemType = 'part';
  if (/olej|castrol|mobil\s*delvac|motul|liqui\s*moly|total\s*10w|daytona|hv\s*46|hipol|0w30|5w30|5w40|10w40|15w40|75w80|75w90|80w90/i.test(line) && !/filtr|korek|miska|czujnik|uszczel|przewód|pasek/i.test(line)) {
    itemType = 'oil';
    if (unit === 'szt') unit = 'L';
  } else if (/płyn|g11|g12|g13|adblue|mocznik|dot[\s-]?4|odgrzyb|klima\s*doktor|cleanair/i.test(line) && !/zbiornik|przewód|pomp|wtryskiwacz|wlew/i.test(line)) {
    itemType = 'fluid';
  } else if (/filtr|wkład\s+paliwa/i.test(line)) {
    itemType = 'filter';
  } else if (/opon|kleber|dębica|barum|continental|zimow|letni/i.test(line)) {
    itemType = 'tire';
  } else if (/zbieżność|geometria|regeneracja|recykling|klejenie|prostowanie|lutowanie|przegląd|płukanie|diagnostyka/i.test(line) && !/:/i.test(line)) {
    itemType = 'service';
  }

  let name = line;
  let catalogNumber = null;

  // Format 1: "Filtr Oleju: OE 688/3" lub "Tarcze Hamulcowe Tył: DF4752 x2"
  if (line.includes(':')) {
    const [left, ...rest] = line.split(':');
    const right = rest.join(':').trim();
    name = left.replace(/\s*x\d+\s*$/i, '').trim();
    if (right) {
      if (itemType === 'oil' || itemType === 'fluid') {
        name = `${name} (${right})`.slice(0, 240);
        const visc = right.match(/\b(\d+W-?\d+(?:LL)?|HV\s*46|G1[123]\+?|DOT-?4|AdBlue)\b/i);
        catalogNumber = visc ? visc[1].toUpperCase().replace(/\s+/g, '') : right.slice(0, 80);
      } else {
        catalogNumber = right.replace(/\s*x\d+\s*$/i, '').trim().slice(0, 100) || null;
      }
    }
  } else {
    // Format 2: "OE 688/3   Filtr oleju" lub "GDB 2379  Klocki hamulcowe tył" lub "HU 931/5x   Filtr oleju"
    const codeFirst = line.match(/^([A-Z0-9][A-Z0-9./\-\s]{2,22}?)\s{2,}(.+)$/i);
    if (codeFirst && itemType !== 'oil') {
      catalogNumber = codeFirst[1].replace(/\s*x\d+\s*$/i, '').trim();
      name = codeFirst[2].trim();
    } else {
      // Format 3: "OP 557 Filtr oleju silnikowy" lub "K 1311A Filtr kabinowy"
      const knownFilter = line.match(/^((?:OE|OP|AP|PE|PP|PU|HU|WK|CU|CUK|SL|SA|SH|HY|EY|SK|SN|GDB|DF|VKBA|CT|6PK|4PK)\s*[A-Z0-9./\-]+(?:\s+[A-Z0-9./\-]{1,6})?)\s+((?:Filtr|Tarcze|Klocki|Piasta|Rozrząd|Pasek|Wkład|Zestaw|Świece|Pióra|Czujnik|Uszczelka|Tuleja|Łącznik|Amortyzator|Akumulator).+)$/i);
      if (knownFilter) {
        catalogNumber = knownFilter[1].trim();
        name = knownFilter[2].trim();
      } else if (itemType === 'oil') {
        const visc = line.match(/\b(\d+W-?\d+(?:LL)?|HV\s*46)\b/i);
        if (visc) catalogNumber = visc[1].toUpperCase().replace(/\s+/g, '');
      }
    }
  }

  return {
    item_type: itemType,
    name: name.slice(0, 250),
    catalog_number: catalogNumber ? catalogNumber.slice(0, 110) : null,
    quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
    unit
  };
}

export function classifyMaterialCategory(name = '', symbol = '') {
  const txt = `${name} ${symbol}`.toLowerCase();
  if (/kabel|przewód|xztkmxpw|yksy|yakxs|ytksy|ftph|ftp|liycy|jz-500|xotktsd|świat/i.test(txt)) return 'Kable i światłowody';
  if (/rura|rhdpe|peszel|złączka|korytko|pokrywa korytka|uszczelka dn|arot/i.test(txt)) return 'Rury osłonowe i trasy';
  if (/napęd|umocowanie|kontroler|elektromagnes|zwrotnik|pręt|układ nastawczy|korba|przymiar|alstom|praha|elp/i.test(txt)) return 'Napędy i osprzęt zwrotnicowy';
  if (/semafor|powtarzacz|sygnalizator|latarnia|tarcza|wskażnik|wskaźnik|pas świetlny|drąg/i.test(txt)) return 'Sygnalizatory i wskaźniki';
  if (/szaf|obudowa|stojak|zasilacz|transformator|grzejnik|płyta grzewcza|grzałka|termostat|zasobnik|garnek|puszka|słupek rozdz|blok opisowy|gniazdo|łącz\.rozł|gniezdnik/i.test(txt)) return 'Szafy, zasilanie i teletechnika';
  if (/fundament|krąg|podstawa betonowa|słup|maszt|kołek|łacznik szynowy|łącznik szynowy|uchwyt/i.test(txt)) return 'Fundamenty i konstrukcje';
  if (/taśma|znak|tabliczka|słupek prowadzący/i.test(txt)) return 'Taśmy i oznakowanie';
  return 'Pozostałe materiały';
}

const safeAlter = async (sql) => {
  try {
    await sequelize.query(sql);
  } catch {
    // kolumna lub indeks już istnieje
  }
};

// ============================================================================================
// Inicjalizacja bazy ETA_Baza, rozszerzenie schematu i inteligentna migracja danych z SQL
// ============================================================================================
export const initBaza = async () => {
  // 1. Utwórz nowe tabele (bez ruszania istniejących danych)
  await BazaRole.sync();
  await BazaAudit.sync();
  await CarServiceItem.sync();
  await CarReservation.sync();
  await CarIssue.sync();
  await BarrelDispense.sync();
  await CableDrum.sync();
  await WarehouseZone.sync();

  // 2. Bezpieczne rozszerzenie istniejących tabel z ETA_Baza.sql o nowe kolumny
  await safeAlter(`ALTER TABLE cars MODIFY COLUMN plate_number VARCHAR(40) NULL`);
  await safeAlter(`ALTER TABLE cars MODIFY COLUMN vin VARCHAR(60) NULL`);
  await safeAlter(`ALTER TABLE cars MODIFY COLUMN tire_type VARCHAR(20) DEFAULT 'summer'`);
  await safeAlter(`ALTER TABLE cars MODIFY COLUMN status VARCHAR(20) DEFAULT 'active'`);
  await safeAlter(`ALTER TABLE cars MODIFY COLUMN vehicle_type VARCHAR(30) DEFAULT 'car'`);
  await safeAlter(`ALTER TABLE cars ADD COLUMN subtype VARCHAR(40) NULL`);
  await safeAlter(`ALTER TABLE cars ADD COLUMN udt_expiry DATE NULL`);
  await safeAlter(`ALTER TABLE cars ADD COLUMN meter_unit VARCHAR(10) DEFAULT 'km'`);
  await safeAlter(`ALTER TABLE cars ADD COLUMN oil_interval_km INT DEFAULT 15000`);
  await safeAlter(`ALTER TABLE cars ADD COLUMN fuel_kind VARCHAR(20) DEFAULT 'ON'`);
  await safeAlter(`ALTER TABLE cars ADD COLUMN current_site VARCHAR(255) DEFAULT 'Baza Gliwice'`);
  await safeAlter(`ALTER TABLE cars ADD COLUMN zone_id INT NULL`);
  await safeAlter(`ALTER TABLE cars ADD COLUMN map_x DECIMAL(6,2) NULL`);
  await safeAlter(`ALTER TABLE cars ADD COLUMN map_y DECIMAL(6,2) NULL`);
  await safeAlter(`ALTER TABLE cars ADD COLUMN notes TEXT NULL`);
  await safeAlter(`ALTER TABLE cars ADD COLUMN service_spec_json LONGTEXT NULL`);
  await safeAlter(`ALTER TABLE cars ADD COLUMN damage_diagram_json LONGTEXT NULL`);

  // Zamień puste stringi w VIN / rejestracji na NULL, żeby UNIQUE nie blokował przyczep bez VIN
  await safeAlter(`UPDATE cars SET vin = NULL WHERE vin = '' OR vin = '-'`);
  await safeAlter(`UPDATE cars SET plate_number = NULL WHERE plate_number = ''`);

  await safeAlter(`ALTER TABLE car_history MODIFY COLUMN event_type VARCHAR(30) DEFAULT 'repair'`);
  await safeAlter(`ALTER TABLE car_history ADD COLUMN title VARCHAR(255) NULL`);
  await safeAlter(`ALTER TABLE car_history ADD COLUMN workshop_name VARCHAR(150) NULL`);
  await safeAlter(`ALTER TABLE car_history ADD COLUMN invoice_no VARCHAR(100) NULL`);

  await safeAlter(`ALTER TABLE car_reminders ADD COLUMN target_date DATE NULL`);
  await safeAlter(`ALTER TABLE car_reminders ADD COLUMN is_completed TINYINT(1) DEFAULT 0`);

  await safeAlter(`ALTER TABLE inventory MODIFY COLUMN unit VARCHAR(20) DEFAULT 'szt'`);
  await safeAlter(`ALTER TABLE inventory MODIFY COLUMN category VARCHAR(80) DEFAULT 'Części Samochodowe'`);
  await safeAlter(`ALTER TABLE inventory MODIFY COLUMN category_color VARCHAR(15) DEFAULT '#3b82f6'`);
  await safeAlter(`ALTER TABLE inventory MODIFY COLUMN catalog_number VARCHAR(120) NULL`);
  await safeAlter(`ALTER TABLE inventory MODIFY COLUMN initial_capacity DECIMAL(10,2) NULL`);
  await safeAlter(`ALTER TABLE inventory ADD COLUMN brand_manufacturer VARCHAR(100) NULL`);
  await safeAlter(`ALTER TABLE inventory ADD COLUMN fluid_kind VARCHAR(60) NULL`);
  await safeAlter(`ALTER TABLE inventory ADD COLUMN viscosity VARCHAR(40) NULL`);
  await safeAlter(`ALTER TABLE inventory ADD COLUMN batch_number VARCHAR(80) NULL`);
  await safeAlter(`ALTER TABLE inventory ADD COLUMN opened_at DATE NULL`);
  await safeAlter(`ALTER TABLE inventory ADD COLUMN barrel_status VARCHAR(20) DEFAULT 'active'`);
  await safeAlter(`ALTER TABLE inventory ADD COLUMN zone_id INT NULL`);
  await safeAlter(`ALTER TABLE inventory ADD COLUMN map_x DECIMAL(6,2) NULL`);
  await safeAlter(`ALTER TABLE inventory ADD COLUMN map_y DECIMAL(6,2) NULL`);

  await safeAlter(`ALTER TABLE adv_materials ADD COLUMN category_group VARCHAR(60) NULL`);
  await safeAlter(`ALTER TABLE adv_materials ADD COLUMN min_stock DECIMAL(10,2) DEFAULT 0`);
  await safeAlter(`ALTER TABLE adv_materials ADD COLUMN rack_location VARCHAR(120) NULL`);
  await safeAlter(`ALTER TABLE adv_materials ADD COLUMN zone_id INT NULL`);
  await safeAlter(`ALTER TABLE adv_materials ADD COLUMN map_x DECIMAL(6,2) NULL`);
  await safeAlter(`ALTER TABLE adv_materials ADD COLUMN map_y DECIMAL(6,2) NULL`);
  await safeAlter(`ALTER TABLE adv_materials ADD COLUMN is_archived TINYINT(1) DEFAULT 0`);

  await safeAlter(`ALTER TABLE adv_deliveries ADD COLUMN supplier VARCHAR(150) NULL`);
  await safeAlter(`ALTER TABLE adv_deliveries ADD COLUMN site VARCHAR(255) NULL`);

  await safeAlter(`ALTER TABLE adv_issues ADD COLUMN movement_kind VARCHAR(20) DEFAULT 'issue'`);
  await safeAlter(`ALTER TABLE adv_issues ADD COLUMN issuer VARCHAR(150) NULL`);

  await safeAlter(`ALTER TABLE calendar_events ADD COLUMN end_date DATE NULL`);
  await safeAlter(`ALTER TABLE calendar_events ADD COLUMN category VARCHAR(40) DEFAULT 'general'`);
  await safeAlter(`ALTER TABLE calendar_events ADD COLUMN color VARCHAR(20) DEFAULT '#f59e0b'`);
  await safeAlter(`ALTER TABLE calendar_events ADD COLUMN car_id INT NULL`);
  await safeAlter(`ALTER TABLE calendar_events ADD COLUMN site VARCHAR(255) NULL`);

  await safeAlter(`ALTER TABLE warehouse_zones ADD COLUMN shape_type VARCHAR(30) DEFAULT 'rect'`);
  await safeAlter(`ALTER TABLE warehouse_zones ADD COLUMN rotation DECIMAL(6,2) DEFAULT 0`);
  await safeAlter(`ALTER TABLE warehouse_zones ADD COLUMN meta_json TEXT NULL`);

  // 3. Synchronizacja ról ze starej tabeli legacy_baza_users (jeśli istnieje)
  try {
    const existingRolesCount = await BazaRole.count();
    if (existingRolesCount === 0) {
      const mainUsers = await MainUser.findAll();
      const [legacyUsers] = await sequelize.query(`SELECT username, role_id, can_edit_inventory, can_edit_cars FROM legacy_baza_users`).catch(() => [[]]);
      const legacyByLogin = new Map((legacyUsers || []).map((u) => [String(u.username || '').toLowerCase(), u]));

      for (const mu of mainUsers) {
        if (mu.is_admin || mu.username === 'admin') {
          await BazaRole.upsert({ user_id: mu.id, role: 'administrator' });
          continue;
        }
        const leg = legacyByLogin.get(String(mu.username || '').toLowerCase());
        if (leg) {
          let mapped = 'podglad';
          if (leg.can_edit_cars && leg.can_edit_inventory) mapped = 'koordynator';
          else if (leg.can_edit_cars) mapped = 'mechanik';
          else if (leg.can_edit_inventory) mapped = 'magazynier';
          await BazaRole.upsert({ user_id: mu.id, role: mapped });
        }
      }
    }
  } catch (err) {
    console.warn('[ETA Baza Init] Pominięto mapowanie legacy_baza_users:', err.message);
  }

  // 4. Uporządkowanie jednostek maszyn ciężkich (motogodziny mth dla koparek/ładowarek) i statusów ZŁOM/Sprzedany
  try {
    await sequelize.query(`
      UPDATE cars
      SET meter_unit = 'mth',
          oil_interval_km = CASE WHEN oil_interval_km = 15000 THEN 250 ELSE oil_interval_km END,
          vehicle_type = 'heavy_machinery'
      WHERE vehicle_type IN ('heavy_machinery', 'excavator')
    `);
    await sequelize.query(`
      UPDATE cars
      SET fuel_kind = 'Brak', oil_interval_km = 0
      WHERE vehicle_type = 'other' AND brand NOT LIKE '%Atlas Copco%'
    `);
    await sequelize.query(`
      UPDATE cars
      SET status = 'inactive'
      WHERE status = 'active' AND (UPPER(COALESCE(owner_name, '')) IN ('ZŁOM', 'SPRZEDANY'))
    `);
  } catch {}

  // 5. Utwórz domyślne strefy na interaktywnej Mapie 2D Bazy (jeśli tabela pusta)
  let zones = await WarehouseZone.findAll({ order: [['sort_order', 'ASC']] });
  if (zones.length === 0) {
    const defaultZones = [
      { code: 'HALA-A', name: 'Hala Magazynowa Główna (Regały SRK / Teletechnika)', zone_type: 'warehouse', x: 4, y: 6, width: 34, height: 36, color: '#3b82f6', description: 'Napędy zwrotnicowe, kontrolery, zasilacze, szafy, złączki i drobny osprzęt.', sort_order: 1 },
      { code: 'WARSZTAT', name: 'Warsztat Samochodowy i Magazyn Części', zone_type: 'workshop', x: 40, y: 6, width: 26, height: 24, color: '#f59e0b', description: 'Stanowiska serwisowe, filtry, klocki, tarcze i części zamienne floty.', sort_order: 2 },
      { code: 'OLEJARNIA', name: 'Strefa Beczek i Płynów Eksploatacyjnych', zone_type: 'barrels', x: 40, y: 32, width: 26, height: 16, color: '#8b5cf6', description: 'Beczki olejowe 208L/60L (5W30, 15W40, HV46), mauzer AdBlue i płyny G12/G13.', sort_order: 3 },
      { code: 'PLAC-BEBNY', name: 'Plac Kablowy (Bębny i Szpule)', zone_type: 'drums', x: 4, y: 45, width: 34, height: 26, color: '#06b6d4', description: 'Składowisko bębnów kablowych Wimex / Elpar / Telefonika i kabli sygnalizacyjnych.', sort_order: 4 },
      { code: 'PLAC-RURY', name: 'Plac Składowy (Rury RHDPE, Fundamenty, Semafory)', zone_type: 'yard', x: 4, y: 74, width: 52, height: 22, color: '#10b981', description: 'Rury osłonowe RHDPE, kręgi betonowe, fundamenty palowe, maszty i semafory.', sort_order: 5 },
      { code: 'PARKING-FLOTA', name: 'Parking Floty Samochodowej', zone_type: 'parking_cars', x: 69, y: 6, width: 27, height: 42, color: '#6366f1', description: 'Samochody osobowe, dostawcze (Crafter, Transit, Berlingo, Fiorino) i ciężarowe.', sort_order: 6 },
      { code: 'PLAC-MASZYNY', name: 'Sektor Maszyn Ciężkich i Przyczep', zone_type: 'parking_heavy', x: 69, y: 51, width: 27, height: 28, color: '#ea580c', description: 'Koparki Kubota, ładowarka, układarka Bagela, sprężarka i przyczepy transportowe.', sort_order: 7 },
      { code: 'BIURO-BRAMA', name: 'Biuro Bazy / Wjazd i Strefa Załadunku WZ', zone_type: 'office', x: 59, y: 81, width: 37, height: 15, color: '#64748b', description: 'Brama wjazdowa, waga/rampa załadunkowa i biuro wydań magazynowych.', sort_order: 8 }
    ];
    await WarehouseZone.bulkCreate(defaultZones);
    zones = await WarehouseZone.findAll({ order: [['sort_order', 'ASC']] });
    console.log(`\x1b[32m✓ [ETA Baza] Utworzono ${zones.length} stref na interaktywnej Mapie 2D Bazy.\x1b[0m`);
  }

  const zoneByType = Object.fromEntries(zones.map((z) => [z.zone_type, z]));

  // 6. Kategoryzacja materiałów magazynowych i przypisanie stref 2D
  const uncategorizedMats = await AdvMaterial.findAll({ where: { category_group: null } });
  if (uncategorizedMats.length > 0) {
    for (let idx = 0; idx < uncategorizedMats.length; idx++) {
      const m = uncategorizedMats[idx];
      const cat = classifyMaterialCategory(m.name, m.symbol);
      let targetZone = zoneByType.warehouse;
      if (cat === 'Kable i światłowody') targetZone = zoneByType.drums || targetZone;
      else if (cat === 'Rury osłonowe i trasy' || cat === 'Fundamenty i konstrukcje' || cat === 'Sygnalizatory i wskaźniki') {
        targetZone = zoneByType.yard || targetZone;
      }
      const z = targetZone || zones[0];
      const col = idx % 6;
      const row = Math.floor((idx % 24) / 6);
      const px = Number(z.x) + 3 + ((col + 0.5) / 6) * (Number(z.width) - 6);
      const py = Number(z.y) + 5 + ((row + 0.5) / 4) * (Number(z.height) - 8);
      await m.update({
        category_group: cat,
        zone_id: z.id,
        rack_location: z.code,
        map_x: +px.toFixed(1),
        map_y: +py.toFixed(1)
      });
    }
    console.log(`\x1b[32m✓ [ETA Baza] Skategoryzowano ${uncategorizedMats.length} materiałów magazynowych.\x1b[0m`);
  }

  // 7. Ekstrakcja bębnów i szpul kablowych z komentarzy adv_deliveries (jeśli tabela pusta)
  const drumCount = await CableDrum.count();
  if (drumCount === 0) {
    const allDeliveries = await AdvDelivery.findAll({
      include: [{ model: AdvMaterial, as: 'material' }],
      order: [['delivery_date', 'ASC']]
    });
    const drumsToInsert = [];
    const seenCodes = new Set();
    const drumZone = zoneByType.drums || zones[0];

    for (const d of allDeliveries) {
      const cmt = String(d.comments || '').trim();
      if (!cmt || !/bęben|beben|szpul/i.test(cmt)) continue;

      const isSpool = /szpul/i.test(cmt);
      // Wyciągnij kod bębna na początku komentarza (np. "100T00699U bęben Gierałtowice" lub "W10-8 Wimex szpula")
      const tokens = cmt.split(/\s+/);
      let code = tokens[0] || `BEB-${d.id}`;
      if (/^(bęben|beben|szpula|szpul)$/i.test(code)) {
        code = `BEB-${d.delivery_no || d.id}`;
      }
      const uniqKey = `${code}-${d.material_id}-${d.delivery_date}`;
      if (seenCodes.has(uniqKey)) continue;
      seenCodes.add(uniqKey);

      let supplier = 'Dostawca kabli';
      if (/wimex/i.test(cmt)) supplier = 'Wimex';
      else if (/eta\b/i.test(cmt)) supplier = 'ETA (własny)';
      else if (/^ep\d/i.test(code)) supplier = 'Elpar';
      else if (/^t2[25]/i.test(code)) supplier = 'Telefonika';

      const siteClean = cmt
        .replace(code, '')
        .replace(/\b(wimex|eta|bęben|beben|szpula|szpul|pcv)\b/gi, '')
        .trim();

      const idx = drumsToInsert.length;
      const dx = Number(drumZone.x) + 3 + ((idx % 7) / 7) * (Number(drumZone.width) - 6);
      const dy = Number(drumZone.y) + 5 + ((Math.floor(idx / 7) % 4) / 4) * (Number(drumZone.height) - 8);

      drumsToInsert.push({
        drum_code: code.slice(0, 100),
        drum_type: isSpool ? 'szpula' : 'bęben',
        supplier,
        material_id: d.material_id,
        cable_name: d.material?.name || `Materiał #${d.material_id}`,
        initial_length: Number(d.quantity) || 0,
        current_length: Number(d.quantity) || 0,
        unit: d.material?.unit || 'km',
        current_site: siteClean || 'Baza Gliwice',
        delivery_no: d.delivery_no || null,
        delivery_date: d.delivery_date || null,
        status: siteClean ? 'na_budowie' : 'na_bazie',
        zone_id: drumZone.id,
        map_x: +dx.toFixed(1),
        map_y: +dy.toFixed(1),
        notes: cmt
      });
    }

    if (drumsToInsert.length > 0) {
      await CableDrum.bulkCreate(drumsToInsert);
      console.log(`\x1b[32m✓ [ETA Baza] Wyodrębniono ${drumsToInsert.length} bębnów i szpul kablowych z dostaw.\x1b[0m`);
    }
  }

  // 8. Migracja opisów napraw car_history -> car_service_items + Karta części pojazdu + Beczki olejowe
  const serviceItemsCount = await CarServiceItem.count();
  if (serviceItemsCount === 0) {
    const allCars = await Car.findAll();
    const carMap = new Map(allCars.map((c) => [c.id, c]));
    const histories = await CarHistory.findAll({ order: [['event_date', 'ASC'], ['id', 'ASC']] });

    // Upewnij się, że istnieją beczki warsztatowe (aby od razu pokazać co i ile zostało wlane gdzie)
    const barrelZone = zoneByType.barrels || zones[0];
    const workshopZone = zoneByType.workshop || zones[0];
    let barrels = await InventoryItem.findAll({ where: { is_barrel: true } });

    if (barrels.length === 0) {
      const seedBarrels = [
        {
          name: 'Beczka Castrol Edge / Magnatec 5W-30 LL',
          quantity: 134.5,
          initial_capacity: 208,
          unit: 'L',
          location: 'Olejarnia - Stanowisko 1',
          category: 'Beczki i Oleje',
          category_color: '#8b5cf6',
          catalog_number: '5W30LL',
          brand_manufacturer: 'Castrol',
          compatible_cars: 'VW Crafter, Skoda Fabia/Octavia/Superb/Karoq, Ford Transit, Citroen, BMW',
          is_barrel: true,
          fluid_kind: 'engine_oil',
          viscosity: '5W-30 LL',
          batch_number: 'BECZKA-208L-01',
          opened_at: '2026-06-01',
          min_quantity_alert: 30,
          unit_price: 29.50,
          zone_id: barrelZone.id,
          map_x: Number(barrelZone.x) + 4,
          map_y: Number(barrelZone.y) + 7
        },
        {
          name: 'Beczka Mobil Delvac MX 15W-40 (Maszyny ciężkie)',
          quantity: 148.0,
          initial_capacity: 208,
          unit: 'L',
          location: 'Olejarnia - Stanowisko 2',
          category: 'Beczki i Oleje',
          category_color: '#f59e0b',
          catalog_number: '15W40',
          brand_manufacturer: 'Mobil Delvac',
          compatible_cars: 'Koparki Kubota KX019-4, KX030-4, KX71-3, U27-4',
          is_barrel: true,
          fluid_kind: 'engine_oil',
          viscosity: '15W-40',
          batch_number: 'BECZKA-208L-02',
          opened_at: '2026-05-15',
          min_quantity_alert: 25,
          unit_price: 24.00,
          zone_id: barrelZone.id,
          map_x: Number(barrelZone.x) + 10,
          map_y: Number(barrelZone.y) + 7
        },
        {
          name: 'Beczka Olej Hydrauliczny HV 46 (Koparki)',
          quantity: 88.0,
          initial_capacity: 208,
          unit: 'L',
          location: 'Olejarnia - Stanowisko 3',
          category: 'Beczki i Oleje',
          category_color: '#06b6d4',
          catalog_number: 'HV46',
          brand_manufacturer: 'Orlen / Shell Tellus',
          compatible_cars: 'Układy hydrauliczne koparek Kubota i maszyn ciężkich',
          is_barrel: true,
          fluid_kind: 'hydraulic_oil',
          viscosity: 'HV 46',
          batch_number: 'BECZKA-208L-03',
          opened_at: '2026-04-10',
          min_quantity_alert: 40,
          unit_price: 18.50,
          zone_id: barrelZone.id,
          map_x: Number(barrelZone.x) + 16,
          map_y: Number(barrelZone.y) + 7
        },
        {
          name: 'Beczka Castrol CRB Turbomax 10W-40',
          quantity: 25.0,
          initial_capacity: 60,
          unit: 'L',
          location: 'Olejarnia - Stanowisko 4',
          category: 'Beczki i Oleje',
          category_color: '#10b981',
          catalog_number: '10W40',
          brand_manufacturer: 'Castrol',
          compatible_cars: 'Mercedes Atego, Fiat Fiorino, Toyota Corolla',
          is_barrel: true,
          fluid_kind: 'engine_oil',
          viscosity: '10W-40',
          batch_number: 'BECZKA-60L-04',
          opened_at: '2026-05-01',
          min_quantity_alert: 12,
          unit_price: 26.00,
          zone_id: barrelZone.id,
          map_x: Number(barrelZone.x) + 22,
          map_y: Number(barrelZone.y) + 7
        },
        {
          name: 'Pojemnik Hipol GL-4 80W-90 (Zwolnice / Napędy)',
          quantity: 11.0,
          initial_capacity: 20,
          unit: 'L',
          location: 'Warsztat - Regał olejowy',
          category: 'Beczki i Oleje',
          category_color: '#ec4899',
          catalog_number: '80W90',
          brand_manufacturer: 'Orlen Oil',
          compatible_cars: 'Zwolnice i napędy koparek Kubota',
          is_barrel: true,
          fluid_kind: 'gear_oil',
          viscosity: '80W-90',
          batch_number: 'KAN-20L-05',
          opened_at: '2026-05-20',
          min_quantity_alert: 4,
          unit_price: 21.00,
          zone_id: barrelZone.id,
          map_x: Number(barrelZone.x) + 7,
          map_y: Number(barrelZone.y) + 12
        },
        {
          name: 'Beczka Płyn Chłodniczy G12+ / G13',
          quantity: 38.5,
          initial_capacity: 60,
          unit: 'L',
          location: 'Olejarnia - Stanowisko 5',
          category: 'Beczki i Oleje',
          category_color: '#f43f5e',
          catalog_number: 'G12/G13',
          brand_manufacturer: 'K2 / Dynagel',
          compatible_cars: 'Cała flota samochodowa i maszyny',
          is_barrel: true,
          fluid_kind: 'coolant',
          viscosity: 'G12+/G13',
          batch_number: 'BECZKA-60L-06',
          opened_at: '2026-04-15',
          min_quantity_alert: 10,
          unit_price: 11.50,
          zone_id: barrelZone.id,
          map_x: Number(barrelZone.x) + 15,
          map_y: Number(barrelZone.y) + 12
        },
        {
          name: 'Mauzer IBC AdBlue 1000L',
          quantity: 640.0,
          initial_capacity: 1000,
          unit: 'L',
          location: 'Olejarnia - Paleta IBC',
          category: 'Beczki i Oleje',
          category_color: '#0ea5e9',
          catalog_number: 'ADBLUE',
          brand_manufacturer: 'NOXy / Grupa Azoty',
          compatible_cars: 'VW Crafter, BMW X3/X5, Citroen, Mercedes Atego, Iveco Daily',
          is_barrel: true,
          fluid_kind: 'adblue',
          viscosity: 'ISO 22241',
          batch_number: 'IBC-1000L-07',
          opened_at: '2026-03-01',
          min_quantity_alert: 150,
          unit_price: 3.40,
          zone_id: barrelZone.id,
          map_x: Number(barrelZone.x) + 21,
          map_y: Number(barrelZone.y) + 12
        }
      ];
      await InventoryItem.bulkCreate(seedBarrels);
      barrels = await InventoryItem.findAll({ where: { is_barrel: true } });
    }

    const matchBarrel = (parsedItem, rawLine) => {
      const txt = `${parsedItem.name} ${parsedItem.catalog_number || ''} ${rawLine}`.toLowerCase();
      if (/5w-?30/i.test(txt)) return barrels.find((b) => /5w-?30/i.test(b.viscosity || b.name));
      if (/15w-?40|delvac/i.test(txt)) return barrels.find((b) => /15w-?40/i.test(b.viscosity || b.name));
      if (/hv\s*46|olej\s+hydrauliczny/i.test(txt)) return barrels.find((b) => /hv\s*46/i.test(b.viscosity || b.name));
      if (/10w-?40|crb/i.test(txt)) return barrels.find((b) => /10w-?40/i.test(b.viscosity || b.name));
      if (/80w-?90|hipol/i.test(txt)) return barrels.find((b) => /80w-?90/i.test(b.viscosity || b.name));
      if (/\bg1[123]\b|płyn\s+chłod/i.test(txt)) return barrels.find((b) => /g12/i.test(b.viscosity || b.name));
      if (/adblue|mocznik/i.test(txt)) return barrels.find((b) => /adblue/i.test(b.catalog_number || b.name));
      return null;
    };

    const itemsBatch = [];
    const dispensesBatch = [];
    const carSpecs = new Map(); // car_id -> spec
    const lastOilMileageByCar = new Map();
    const discoveredParts = new Map(); // normalizedCatalog -> { name, catalog_number, category, cars: Set }

    for (const h of histories) {
      if (!h.car_id || !h.description) continue;
      const car = carMap.get(h.car_id);
      const carLabel = car ? `${car.brand || ''} ${car.model || ''}`.trim() : `Pojazd #${h.car_id}`;
      const lines = String(h.description).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const spec = carSpecs.get(h.car_id) || {
        oil_name: null,
        oil_liters: null,
        oil_filter: null,
        air_filter: null,
        fuel_filter: null,
        cabin_filter: null,
        hydraulic_filter: null
      };

      let hasOilChange = h.event_type === 'oil_change';

      for (const rawLine of lines) {
        const parsed = parseRepairLine(rawLine);
        if (!parsed) continue;

        let matchedBarrel = null;
        if (parsed.item_type === 'oil' || parsed.item_type === 'fluid') {
          matchedBarrel = matchBarrel(parsed, rawLine);
        }

        itemsBatch.push({
          history_id: h.id,
          car_id: h.car_id,
          item_type: parsed.item_type,
          name: parsed.name,
          catalog_number: parsed.catalog_number,
          quantity: parsed.quantity,
          unit: parsed.unit,
          barrel_id: matchedBarrel ? matchedBarrel.id : null,
          notes: rawLine.slice(0, 250)
        });

        // Zapisz historyczne nalanie z beczki (jeśli znane są litry > 0)
        if (matchedBarrel && parsed.unit === 'L' && parsed.quantity > 0 && h.event_date) {
          dispensesBatch.push({
            barrel_id: matchedBarrel.id,
            car_id: h.car_id,
            target_label: car ? `${car.brand || ''} ${car.model || ''} (${car.plate_number || 'brak nr'})`.trim() : carLabel,
            history_id: h.id,
            dispense_date: h.event_date,
            liters: parsed.quantity,
            mileage_at_dispense: h.mileage || null,
            purpose: /hydraul/i.test(rawLine) ? 'hydraulic' : (/dolewk/i.test(rawLine) ? 'top_up' : 'oil_change'),
            performer: h.performer || 'Warsztat ETA',
            notes: rawLine.slice(0, 240),
            is_historical_import: true
          });
        }

        // Uzupełnij Kartę Stałych Części i Oleju pojazdu
        const low = `${parsed.name} ${rawLine}`.toLowerCase();
        if (parsed.item_type === 'oil' && !/skrzyni|napęd|hydraul/i.test(low)) {
          hasOilChange = true;
          spec.oil_name = parsed.catalog_number || parsed.name;
          if (parsed.unit === 'L' && parsed.quantity >= 2) spec.oil_liters = parsed.quantity;
        } else if (parsed.item_type === 'filter' && parsed.catalog_number) {
          if (/olej/i.test(low)) spec.oil_filter = parsed.catalog_number;
          else if (/powietrz/i.test(low)) spec.air_filter = parsed.catalog_number;
          else if (/paliw/i.test(low)) spec.fuel_filter = parsed.catalog_number;
          else if (/kabin/i.test(low)) spec.cabin_filter = parsed.catalog_number;
          else if (/hydraul/i.test(low)) spec.hydraulic_filter = parsed.catalog_number;
        }

        // Zbierz unikalne skatalogowane części do katalogu warsztatowego
        if (parsed.catalog_number && (parsed.item_type === 'filter' || parsed.item_type === 'part')) {
          const normKey = parsed.catalog_number.replace(/\s+/g, '').toUpperCase();
          if (normKey.length >= 4 && normKey.length <= 28) {
            if (!discoveredParts.has(normKey)) {
              let subCat = 'Części Samochodowe';
              if (parsed.item_type === 'filter') subCat = 'Filtry';
              else if (/klocki|tarcz|szczęk|bębn|zacisk/i.test(low)) subCat = 'Układ hamulcowy';
              else if (/rozrząd|pasek|napinacz|rolka/i.test(low)) subCat = 'Rozrząd i napęd';
              else if (/wahacz|tulej|łącznik|sworzeń|amortyzator|sprężyn|łożysko|piasta/i.test(low)) subCat = 'Zawieszenie i układ jezdny';
              else if (/wycieracz/i.test(low)) subCat = 'Wycieraczki i nadwozie';
              else if (/świec|cewk|akumulator|czujnik|alternator|rozrusznik|sonda/i.test(low)) subCat = 'Elektryka i osprzęt silnika';

              discoveredParts.set(normKey, {
                name: parsed.name,
                catalog_number: parsed.catalog_number,
                category: subCat,
                unit: parsed.unit === 'L' ? 'szt' : parsed.unit,
                cars: new Set()
              });
            }
            if (carLabel) discoveredParts.get(normKey).cars.add(carLabel);
          }
        }
      }

      if (hasOilChange && h.mileage && h.mileage > (lastOilMileageByCar.get(h.car_id) || 0)) {
        lastOilMileageByCar.set(h.car_id, h.mileage);
      }
      carSpecs.set(h.car_id, spec);

      // Nadaj czytelny tytuł wpisu historii jeśli pusty
      if (!h.title) {
        let autoTitle = 'Naprawa warsztatowa';
        if (hasOilChange && lines.length >= 3) autoTitle = 'Serwis olejowo-filtrowy';
        else if (hasOilChange) autoTitle = 'Wymiana / dolewka oleju';
        else if (h.event_type === 'tire_change') autoTitle = 'Wymiana opon';
        else if (h.event_type === 'inspection') autoTitle = 'Przegląd techniczny';
        else if (h.event_type === 'accident') autoTitle = 'Szkoda / kolizja';
        else if (lines[0]) autoTitle = lines[0].split(':')[0].slice(0, 90);
        await h.update({ title: autoTitle });
      }
    }

    if (itemsBatch.length > 0) {
      await CarServiceItem.bulkCreate(itemsBatch);
      console.log(`\x1b[32m✓ [ETA Baza] Rozbito 370+ opisów napraw na ${itemsBatch.length} ustrukturyzowanych pozycji części i płynów.\x1b[0m`);
    }

    if (dispensesBatch.length > 0) {
      await BarrelDispense.bulkCreate(dispensesBatch);
      console.log(`\x1b[32m✓ [ETA Baza] Powiązano ${dispensesBatch.length} historycznych nalań olejów i płynów z beczkami.\x1b[0m`);
    }

    // Zapisz wyliczone karty stałych części i przebiegi ostatniej wymiany oleju oraz rozmieść pojazdy na Mapie 2D
    const carParking = zoneByType.parking_cars || zones[0];
    const heavyParking = zoneByType.parking_heavy || zones[0];
    let carIdx = 0;
    let heavyIdx = 0;

    for (const c of allCars) {
      const spec = carSpecs.get(c.id) || null;
      const oilMil = lastOilMileageByCar.get(c.id) || c.last_oil_change_mileage || 0;
      const isHeavyOrOther = c.vehicle_type !== 'car';
      const z = isHeavyOrOther ? heavyParking : carParking;
      const i = isHeavyOrOther ? heavyIdx++ : carIdx++;
      const cols = 5;
      const px = Number(z.x) + 3 + ((i % cols) / cols) * (Number(z.width) - 5);
      const py = Number(z.y) + 5 + ((Math.floor(i / cols) % 7) / 7) * (Number(z.height) - 7);

      await c.update({
        service_spec_json: spec,
        last_oil_change_mileage: c.last_oil_change_mileage > 0 ? c.last_oil_change_mileage : oilMil,
        zone_id: c.zone_id || z.id,
        map_x: c.map_x ?? +px.toFixed(1),
        map_y: c.map_y ?? +py.toFixed(1)
      });
    }

    // Uzupełnij katalog części warsztatowych w tabeli inventory (bez duplikowania istniejących)
    const existingInv = await InventoryItem.findAll({ where: { is_barrel: false } });
    const existingNorm = new Set(
      existingInv
        .map((it) => String(it.catalog_number || '').replace(/\s+/g, '').toUpperCase())
        .filter(Boolean)
    );

    const colorByCat = {
      'Filtry': '#3b82f6',
      'Układ hamulcowy': '#ef4444',
      'Rozrząd i napęd': '#f59e0b',
      'Zawieszenie i układ jezdny': '#10b981',
      'Wycieraczki i nadwozie': '#06b6d4',
      'Elektryka i osprzęt silnika': '#8b5cf6',
      'Części Samochodowe': '#64748b'
    };

    const newPartsToInsert = [];
    let pIdx = 0;
    for (const [normKey, info] of discoveredParts.entries()) {
      if (existingNorm.has(normKey)) continue;
      if (newPartsToInsert.length >= 140) break; // najpopularniejsze części z historii floty
      const px = Number(workshopZone.x) + 3 + ((pIdx % 6) / 6) * (Number(workshopZone.width) - 6);
      const py = Number(workshopZone.y) + 5 + ((Math.floor(pIdx / 6) % 4) / 4) * (Number(workshopZone.height) - 8);
      pIdx++;
      newPartsToInsert.push({
        name: info.name.slice(0, 240),
        quantity: 0,
        unit: info.unit || 'szt',
        location: 'Warsztat - Katalog części',
        description: 'Pozycja wyodrębniona automatycznie z historii napraw floty ETA',
        category: info.category,
        min_quantity_alert: 1,
        unit_price: 0,
        category_color: colorByCat[info.category] || '#3b82f6',
        catalog_number: info.catalog_number,
        compatible_cars: Array.from(info.cars).slice(0, 8).join(', '),
        is_barrel: false,
        zone_id: workshopZone.id,
        map_x: +px.toFixed(1),
        map_y: +py.toFixed(1)
      });
    }

    if (newPartsToInsert.length > 0) {
      await InventoryItem.bulkCreate(newPartsToInsert);
      console.log(`\x1b[32m✓ [ETA Baza] Utworzono katalog ${newPartsToInsert.length} części samochodowych powiązanych z modelami aut i koparek.\x1b[0m`);
    }
  }
};
