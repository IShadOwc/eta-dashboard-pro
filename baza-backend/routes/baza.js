import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { Op } from 'sequelize';
import sequelize from '../config/db.js';
import { protect } from '../middleware/authMiddleware.js';
import { getClientIp, multerFileFilter } from '../utils/security.js';
import {
  BazaRole, BazaAudit, Car, CarHistory, CarServiceItem, CarFuel, CarReminder, CarPhoto,
  CarReservation, CarIssue, InventoryItem, InventoryHistory, BarrelDispense,
  AdvMaterial, AdvDelivery, AdvIssue, CableDrum, WarehouseZone, BazaCalendarEvent, User
} from '../models/baza.js';
import { MainUser } from '../models/MainHelpers.js';
import {
  ROLES, PERMS, can, attachRole, need, logAudit, parseRepairLine, classifyMaterialCategory
} from '../services/bazaService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.resolve(__dirname, '../uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    cb(null, `baza_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`);
  }
});
const upload = multer({ storage, fileFilter: multerFileFilter, limits: { fileSize: 20 * 1024 * 1024 } });

const router = express.Router();
router.use(protect, attachRole);

const nullIfEmpty = (v) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
};

// ============================================================================================
// 1. Profil użytkownika, uprawnienia i słowniki meta (tak jak w eta_warranty)
// ============================================================================================
router.get('/me', async (req, res) => {
  const role = req.bazaRole || 'brak_dostepu';
  const isBlocked = role === 'brak_dostepu';
  const permsObj = {};
  Object.keys(PERMS).forEach((k) => {
    permsObj[k] = can(role, k);
  });

  res.json({
    user: {
      id: req.user.id,
      username: req.user.username,
      full_name: req.user.full_name,
      email: req.user.email,
      is_admin: Boolean(req.user.is_admin)
    },
    role,
    role_label: ROLES[role] || role,
    is_admin: Boolean(req.user.is_admin || role === 'administrator'),
    has_access: !isBlocked,
    blocked: isBlocked,
    perms: permsObj
  });
});

router.get('/meta', async (req, res) => {
  try {
    const [zones, sitesFromIssues, receiversFromIssues] = await Promise.all([
      WarehouseZone.findAll({ order: [['sort_order', 'ASC']] }),
      sequelize.query(`SELECT DISTINCT TRIM(site) AS site FROM adv_issues WHERE site IS NOT NULL AND TRIM(site) != '' ORDER BY site ASC`),
      sequelize.query(`SELECT DISTINCT TRIM(receiver) AS receiver FROM adv_issues WHERE receiver IS NOT NULL AND TRIM(receiver) != '' ORDER BY receiver ASC`)
    ]);

    res.json({
      roles: ROLES,
      zones,
      known_sites: ['Baza Gliwice', ...(sitesFromIssues[0] || []).map((r) => r.site).filter(Boolean)],
      known_receivers: (receiversFromIssues[0] || []).map((r) => r.receiver).filter(Boolean),
      vehicle_types: [
        { id: 'car', label: 'Samochody (osobowe / dostawcze / ciężarowe)' },
        { id: 'heavy_machinery', label: 'Maszyny ciężkie (koparki / ładowarki / układarki)' },
        { id: 'other', label: 'Inne (przyczepy / sprężarki / osprzęt)' }
      ]
    });
  } catch (err) {
    res.status(500).json({ message: 'Błąd pobierania metadanych modułu ETA Baza', error: err.message });
  }
});

// ============================================================================================
// Helper: wyliczanie stanów magazynowych materiałów
// ============================================================================================
async function computeWarehouseMaterials() {
  const [materials, delSums, issSums] = await Promise.all([
    AdvMaterial.findAll({ where: { is_archived: false }, order: [['name', 'ASC']] }),
    sequelize.query(`
      SELECT material_id,
             COALESCE(SUM(quantity), 0) AS delivered_qty,
             MAX(delivery_date) AS last_delivery_date
      FROM adv_deliveries
      WHERE COALESCE(status, 'confirmed') != 'cancelled'
      GROUP BY material_id
    `),
    sequelize.query(`
      SELECT material_id,
             COALESCE(SUM(CASE WHEN COALESCE(movement_kind, 'issue') = 'return' THEN 0 ELSE quantity END), 0) AS issued_qty,
             COALESCE(SUM(CASE WHEN movement_kind = 'return' THEN quantity ELSE 0 END), 0) AS returned_qty,
             MAX(issue_date) AS last_issue_date
      FROM adv_issues
      WHERE COALESCE(status, 'confirmed') != 'cancelled'
      GROUP BY material_id
    `)
  ]);

  const delMap = new Map((delSums[0] || []).map((r) => [Number(r.material_id), r]));
  const issMap = new Map((issSums[0] || []).map((r) => [Number(r.material_id), r]));

  return materials.map((m) => {
    const plain = m.toJSON();
    const d = delMap.get(plain.id);
    const i = issMap.get(plain.id);
    const delivered = Number(d?.delivered_qty || 0);
    const issued = Number(i?.issued_qty || 0);
    const returned = Number(i?.returned_qty || 0);
    const start = Number(plain.starting_stock || 0);
    const calcStock = +(start + delivered + returned - issued).toFixed(2);
    const onHand = plain.manual_on_hand !== null && plain.manual_on_hand !== undefined
      ? Number(plain.manual_on_hand)
      : calcStock;
    const minStock = Number(plain.min_stock || 0);

    return {
      ...plain,
      delivered_qty: delivered,
      issued_qty: issued,
      returned_qty: returned,
      calculated_stock: calcStock,
      on_hand: onHand,
      is_low_stock: minStock > 0 && onHand <= minStock,
      last_movement_date: [d?.last_delivery_date, i?.last_issue_date].filter(Boolean).sort().pop() || null
    };
  });
}

// Helper: wzbogacanie pojazdów o alerty przeglądów / OC / oleju
function enrichCarAlerts(carPlain, todayStr) {
  const alerts = [];
  const todayMs = new Date(todayStr).getTime();
  const daysUntil = (d) => {
    if (!d) return null;
    return Math.ceil((new Date(d).getTime() - todayMs) / 86400000);
  };

  const inspDays = daysUntil(carPlain.next_inspection_date);
  if (inspDays !== null && inspDays <= 30) {
    alerts.push({
      kind: 'inspection',
      severity: inspDays < 0 ? 'overdue' : (inspDays <= 14 ? 'urgent' : 'soon'),
      days: inspDays,
      label: inspDays < 0 ? `Przegląd po terminie (${Math.abs(inspDays)} dni)` : `Przegląd za ${inspDays} dni`
    });
  }

  const insDays = daysUntil(carPlain.insurance_expiry);
  if (insDays !== null && insDays <= 30) {
    alerts.push({
      kind: 'insurance',
      severity: insDays < 0 ? 'overdue' : (insDays <= 14 ? 'urgent' : 'soon'),
      days: insDays,
      label: insDays < 0 ? `Polisa OC po terminie (${Math.abs(insDays)} dni)` : `Polisa OC za ${insDays} dni`
    });
  }

  const udtDays = daysUntil(carPlain.udt_expiry);
  if (udtDays !== null && udtDays <= 45) {
    alerts.push({
      kind: 'udt',
      severity: udtDays < 0 ? 'overdue' : (udtDays <= 14 ? 'urgent' : 'soon'),
      days: udtDays,
      label: udtDays < 0 ? `UDT po terminie (${Math.abs(udtDays)} dni)` : `Dozór UDT za ${udtDays} dni`
    });
  }

  const interval = Number(carPlain.oil_interval_km || 0);
  const mileage = Number(carPlain.mileage || 0);
  const lastOil = Number(carPlain.last_oil_change_mileage || 0);
  const unit = carPlain.meter_unit || (carPlain.vehicle_type === 'heavy_machinery' ? 'mth' : 'km');
  let oilRemaining = null;

  if (interval > 0 && lastOil > 0 && mileage > 0) {
    const nextOilAt = lastOil + interval;
    oilRemaining = nextOilAt - mileage;
    const warnThreshold = unit === 'mth' ? 35 : 2000;
    if (oilRemaining <= warnThreshold) {
      alerts.push({
        kind: 'oil',
        severity: oilRemaining <= 0 ? 'overdue' : 'soon',
        remaining: oilRemaining,
        label: oilRemaining <= 0
          ? `Przekroczony interwał oleju o ${Math.abs(oilRemaining)} ${unit}`
          : `Serwis olejowy za ${oilRemaining} ${unit}`
      });
    }
  }

  return {
    ...carPlain,
    meter_unit: unit,
    inspection_days: inspDays,
    insurance_days: insDays,
    udt_days: udtDays,
    oil_remaining: oilRemaining,
    alerts
  };
}

// ============================================================================================
// 2. Pulpit główny ETA Baza (/dashboard)
// ============================================================================================
router.get('/dashboard', async (req, res) => {
  try {
    const todayStr = new Date().toISOString().slice(0, 10);
    const now = new Date();

    const [
      cars,
      barrels,
      materials,
      drums,
      activeReservations,
      openIssues,
      recentRepairs,
      recentDeliveries,
      recentIssues
    ] = await Promise.all([
      Car.findAll({ order: [['brand', 'ASC'], ['model', 'ASC']] }),
      InventoryItem.findAll({ where: { is_barrel: true }, order: [['id', 'ASC']] }),
      computeWarehouseMaterials(),
      CableDrum.findAll(),
      CarReservation.findAll({
        where: {
          status: { [Op.in]: ['reserved', 'active'] },
          end_date: { [Op.gte]: new Date(now.getTime() - 86400000) }
        },
        include: [{ model: Car, as: 'car' }],
        order: [['start_date', 'ASC']],
        limit: 12
      }),
      CarIssue.findAll({
        where: { status: { [Op.ne]: 'resolved' } },
        include: [{ model: Car, as: 'car' }],
        order: [['created_at', 'DESC']],
        limit: 10
      }),
      CarHistory.findAll({
        include: [{ model: Car, as: 'car' }, { model: CarServiceItem, as: 'items' }],
        order: [['event_date', 'DESC'], ['id', 'DESC']],
        limit: 8
      }),
      AdvDelivery.findAll({
        include: [{ model: AdvMaterial, as: 'material' }],
        order: [['delivery_date', 'DESC'], ['id', 'DESC']],
        limit: 6
      }),
      AdvIssue.findAll({
        include: [{ model: AdvMaterial, as: 'material' }],
        order: [['issue_date', 'DESC'], ['id', 'DESC']],
        limit: 6
      })
    ]);

    const enrichedCars = cars.map((c) => enrichCarAlerts(c.toJSON(), todayStr));
    const activeCars = enrichedCars.filter((c) => c.status !== 'inactive');
    const carsCount = activeCars.filter((c) => c.vehicle_type === 'car').length;
    const heavyCount = activeCars.filter((c) => c.vehicle_type === 'heavy_machinery' || c.vehicle_type === 'excavator').length;
    const otherCount = activeCars.filter((c) => c.vehicle_type === 'other').length;

    const fleetAlerts = [];
    for (const c of activeCars) {
      for (const a of c.alerts) {
        fleetAlerts.push({
          car_id: c.id,
          vehicle_label: `${c.brand || ''} ${c.model || ''}`.trim(),
          plate_number: c.plate_number,
          vehicle_type: c.vehicle_type,
          ...a
        });
      }
    }
    fleetAlerts.sort((a, b) => (a.severity === 'overdue' ? -1 : 1) - (b.severity === 'overdue' ? -1 : 1));

    const inStockMaterials = materials.filter((m) => m.on_hand > 0);
    const lowBarrels = barrels.filter((b) => Number(b.quantity) <= Number(b.min_quantity_alert || 20));

    res.json({
      kpis: {
        total_fleet: activeCars.length,
        cars_count: carsCount,
        heavy_count: heavyCount,
        other_count: otherCount,
        fleet_alerts_count: fleetAlerts.length,
        open_car_issues: openIssues.length,
        active_reservations: activeReservations.length,
        barrels_count: barrels.length,
        low_barrels_count: lowBarrels.length,
        materials_total: materials.length,
        materials_in_stock: inStockMaterials.length,
        drums_active: drums.filter((d) => d.status !== 'zwrocony').length
      },
      fleetAlerts: fleetAlerts.slice(0, 15),
      barrels: barrels.map((b) => {
        const cap = Number(b.initial_capacity || 208);
        const qty = Number(b.quantity || 0);
        return {
          ...b.toJSON(),
          fill_pct: cap > 0 ? Math.max(0, Math.min(100, Math.round((qty / cap) * 100))) : 0
        };
      }),
      activeReservations,
      openIssues,
      recentRepairs,
      recentMovements: [
        ...recentDeliveries.map((d) => ({
          id: `del-${d.id}`,
          kind: 'delivery',
          date: d.delivery_date,
          doc_no: d.delivery_no,
          material_name: d.material?.name || `#${d.material_id}`,
          unit: d.material?.unit || '',
          quantity: Number(d.quantity),
          site: d.site || d.comments || 'Dostawa na bazę',
          person: d.received_info || ''
        })),
        ...recentIssues.map((i) => ({
          id: `iss-${i.id}`,
          kind: i.movement_kind === 'return' ? 'return' : 'issue',
          date: i.issue_date,
          doc_no: i.issue_no,
          material_name: i.material?.name || `#${i.material_id}`,
          unit: i.material?.unit || '',
          quantity: Number(i.quantity),
          site: i.site || '',
          person: i.receiver || ''
        }))
      ].sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 10)
    });
  } catch (err) {
    res.status(500).json({ message: 'Błąd ładowania pulpitu ETA Baza', error: err.message });
  }
});

// ============================================================================================
// 3. Kalendarz Samochodów i Magazynu (/calendar)
// ============================================================================================
router.get('/calendar', async (req, res) => {
  try {
    const year = Number(req.query.year) || new Date().getFullYear();
    const month = req.query.month ? Number(req.query.month) : null;

    let startStr = `${year - 1}-01-01`;
    let endStr = `${year + 1}-12-31`;
    if (month && month >= 1 && month <= 12) {
      const mStart = new Date(year, month - 2, 1);
      const mEnd = new Date(year, month + 1, 0);
      startStr = mStart.toISOString().slice(0, 10);
      endStr = mEnd.toISOString().slice(0, 10);
    }

    const [cars, reminders, reservations, repairs, deliveries, issues, drums, customEvents] = await Promise.all([
      Car.findAll(),
      CarReminder.findAll({ where: { is_completed: false }, include: [{ model: Car, as: 'car' }] }),
      CarReservation.findAll({
        where: { status: { [Op.ne]: 'cancelled' } },
        include: [{ model: Car, as: 'car' }]
      }),
      CarHistory.findAll({
        where: { event_date: { [Op.between]: [startStr, endStr] } },
        include: [{ model: Car, as: 'car' }]
      }),
      AdvDelivery.findAll({
        where: { delivery_date: { [Op.between]: [startStr, endStr] } },
        include: [{ model: AdvMaterial, as: 'material' }]
      }),
      AdvIssue.findAll({
        where: { issue_date: { [Op.between]: [startStr, endStr] } },
        include: [{ model: AdvMaterial, as: 'material' }]
      }),
      CableDrum.findAll({ where: { return_due_date: { [Op.ne]: null }, status: { [Op.ne]: 'zwrocony' } } }),
      BazaCalendarEvent.findAll({ where: { event_date: { [Op.between]: [startStr, endStr] } } })
    ]);

    const events = [];

    // Terminy z pojazdów i maszyn (przeglądy, ubezpieczenia, UDT)
    for (const c of cars) {
      if (c.status === 'inactive') continue;
      const label = `${c.brand || ''} ${c.model || ''} (${c.plate_number || 'brak nr'})`.trim();
      if (c.next_inspection_date) {
        events.push({
          id: `insp-${c.id}`,
          source: 'fleet_inspection',
          group: 'fleet',
          date: c.next_inspection_date,
          title: `Przegląd: ${label}`,
          subtitle: c.owner_name ? `Opiekun: ${c.owner_name}` : 'Badanie techniczne SKP',
          color: '#ef4444',
          car_id: c.id
        });
      }
      if (c.insurance_expiry) {
        events.push({
          id: `ins-${c.id}`,
          source: 'fleet_insurance',
          group: 'fleet',
          date: c.insurance_expiry,
          title: `Polisa OC/AC: ${label}`,
          subtitle: 'Koniec ważności ubezpieczenia',
          color: '#f59e0b',
          car_id: c.id
        });
      }
      if (c.udt_expiry) {
        events.push({
          id: `udt-${c.id}`,
          source: 'fleet_udt',
          group: 'fleet',
          date: c.udt_expiry,
          title: `Dozór UDT: ${label}`,
          subtitle: 'Badanie UDT maszyny ciężkiej',
          color: '#d97706',
          car_id: c.id
        });
      }
    }

    // Przypomnienia serwisowe
    for (const r of reminders) {
      let dueDate = r.target_date;
      if (!dueDate && r.last_service_date) {
        if (r.interval_months > 0) {
          const dt = new Date(r.last_service_date);
          dt.setMonth(dt.getMonth() + Number(r.interval_months));
          dueDate = dt.toISOString().slice(0, 10);
        } else {
          dueDate = r.last_service_date;
        }
      }
      if (dueDate) {
        const cLabel = r.car ? `${r.car.brand || ''} ${r.car.model || ''} (${r.car.plate_number || ''})`.trim() : `Pojazd #${r.car_id}`;
        events.push({
          id: `rem-${r.id}`,
          source: 'fleet_reminder',
          group: 'fleet',
          date: dueDate,
          title: `${r.title}: ${cLabel}`,
          subtitle: r.interval_km ? `Co ${r.interval_km} ${r.car?.meter_unit || 'km'}` : 'Przypomnienie serwisowe',
          color: '#8b5cf6',
          car_id: r.car_id
        });
      }
    }

    // Rezerwacje pojazdów / maszyn
    for (const rv of reservations) {
      const sDate = new Date(rv.start_date).toISOString().slice(0, 10);
      const eDate = new Date(rv.end_date).toISOString().slice(0, 10);
      const cLabel = rv.car ? `${rv.car.brand || ''} ${rv.car.model || ''} (${rv.car.plate_number || ''})`.trim() : `Pojazd #${rv.car_id}`;
      events.push({
        id: `res-${rv.id}`,
        source: 'reservation',
        group: 'reservations',
        date: sDate,
        end_date: eDate,
        title: `Rezerwacja: ${cLabel}`,
        subtitle: `${rv.driver_name}${rv.site ? ` → ${rv.site}` : ''}`,
        color: '#6366f1',
        car_id: rv.car_id,
        reservation_id: rv.id
      });
    }

    // Historia wykonanych napraw w wybranym zakresie
    for (const h of repairs) {
      if (!h.event_date) continue;
      const cLabel = h.car ? `${h.car.brand || ''} ${h.car.model || ''} (${h.car.plate_number || ''})`.trim() : `Pojazd #${h.car_id}`;
      events.push({
        id: `hist-${h.id}`,
        source: 'fleet_service',
        group: 'fleet_history',
        date: h.event_date,
        title: `${h.title || 'Serwis'}: ${cLabel}`,
        subtitle: (h.description || '').split(/\r?\n/)[0]?.slice(0, 80) || '',
        color: '#0ea5e9',
        car_id: h.car_id
      });
    }

    // Zgrupowane dostawy PZ po dacie i numerze WZ/PZ (żeby dzień nie miał 20 osobnych kafelków z jednego dokumentu)
    const delGrouped = new Map();
    for (const d of deliveries) {
      if (!d.delivery_date) continue;
      const key = `${d.delivery_date}|${d.delivery_no || d.id}`;
      if (!delGrouped.has(key)) {
        delGrouped.set(key, { date: d.delivery_date, doc_no: d.delivery_no, items: [], site: d.site || d.comments || '' });
      }
      delGrouped.get(key).items.push(`${d.material?.name || 'Materiał'} (${Number(d.quantity)} ${d.material?.unit || ''})`);
    }
    for (const [key, g] of delGrouped.entries()) {
      events.push({
        id: `pz-${key}`,
        source: 'warehouse_delivery',
        group: 'warehouse',
        date: g.date,
        title: `Dostawa PZ${g.doc_no ? ` (${g.doc_no})` : ''} — ${g.items.length} poz.`,
        subtitle: g.items.slice(0, 3).join(', '),
        color: '#10b981'
      });
    }

    // Zgrupowane wydania WZ po dacie i budowie
    const issGrouped = new Map();
    for (const i of issues) {
      if (!i.issue_date || String(i.issue_date).startsWith('0202') || String(i.issue_date).startsWith('3035')) continue;
      const key = `${i.issue_date}|${i.site || 'Budowa'}|${i.movement_kind || 'issue'}`;
      if (!issGrouped.has(key)) {
        issGrouped.set(key, {
          date: i.issue_date,
          site: i.site || 'Budowa',
          kind: i.movement_kind || 'issue',
          receiver: i.receiver || '',
          items: []
        });
      }
      issGrouped.get(key).items.push(`${i.material?.name || 'Materiał'} (${Number(i.quantity)} ${i.material?.unit || ''})`);
    }
    for (const [key, g] of issGrouped.entries()) {
      const isRet = g.kind === 'return';
      events.push({
        id: `wz-${key}`,
        source: isRet ? 'warehouse_return' : 'warehouse_issue',
        group: 'warehouse',
        date: g.date,
        title: `${isRet ? 'Zwrot ZW' : 'Wydanie WZ'}: ${g.site} (${g.items.length} poz.)`,
        subtitle: `${g.receiver ? `Odb.: ${g.receiver} • ` : ''}${g.items.slice(0, 3).join(', ')}`,
        color: isRet ? '#14b8a6' : '#f97316'
      });
    }

    // Zwroty bębnów kablowych
    for (const dr of drums) {
      events.push({
        id: `drum-${dr.id}`,
        source: 'drum_return',
        group: 'warehouse',
        date: dr.return_due_date,
        title: `Zwrot bębna ${dr.drum_code} (${dr.supplier || ''})`,
        subtitle: `${dr.cable_name || ''} • Lokalizacja: ${dr.current_site || 'Baza'}`,
        color: '#06b6d4'
      });
    }

    // Własne notatki / terminy w kalendarzu
    for (const ev of customEvents) {
      events.push({
        id: `ev-${ev.id}`,
        raw_id: ev.id,
        source: 'custom',
        group: ev.category === 'warehouse' ? 'warehouse' : (ev.category === 'fleet' ? 'fleet' : 'custom'),
        date: ev.event_date,
        end_date: ev.end_date,
        title: ev.title,
        subtitle: ev.description || ev.site || '',
        color: ev.color || '#eab308',
        editable: true
      });
    }

    res.json(events);
  } catch (err) {
    res.status(500).json({ message: 'Błąd pobierania kalendarza ETA Baza', error: err.message });
  }
});

router.post('/calendar/events', need('calendar_write'), async (req, res) => {
  try {
    const { title, description, event_date, end_date, category, color, car_id, site } = req.body;
    if (!title || !event_date) return res.status(400).json({ message: 'Tytuł i data wydarzenia są wymagane.' });

    const ev = await BazaCalendarEvent.create({
      user_id: req.user.id,
      title: String(title).trim(),
      description: nullIfEmpty(description),
      event_date,
      end_date: nullIfEmpty(end_date),
      category: category || 'general',
      color: color || '#eab308',
      car_id: car_id ? Number(car_id) : null,
      site: nullIfEmpty(site),
      is_public: true
    });
    await logAudit({ userId: req.user.id, action: 'calendar_create', entity: 'calendar_event', entityId: ev.id, details: { title }, ip: getClientIp(req) });
    res.status(201).json(ev);
  } catch (err) {
    res.status(500).json({ message: 'Błąd dodawania wydarzenia', error: err.message });
  }
});

router.delete('/calendar/events/:id', need('calendar_write'), async (req, res) => {
  try {
    await BazaCalendarEvent.destroy({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Błąd usuwania wydarzenia', error: err.message });
  }
});

// ============================================================================================
// 4. Flota: Samochody / Maszyny ciężkie (koparki) / Inne (przyczepy, sprężarki)
// ============================================================================================
router.get('/vehicles', async (req, res) => {
  try {
    const todayStr = new Date().toISOString().slice(0, 10);
    const now = new Date();
    const [cars, openIssues, activeRes, historyCounts] = await Promise.all([
      Car.findAll({ order: [['brand', 'ASC'], ['model', 'ASC']] }),
      CarIssue.findAll({ where: { status: { [Op.ne]: 'resolved' } } }),
      CarReservation.findAll({
        where: {
          status: { [Op.in]: ['reserved', 'active'] },
          start_date: { [Op.lte]: new Date(now.getTime() + 86400000 * 7) },
          end_date: { [Op.gte]: now }
        },
        order: [['start_date', 'ASC']]
      }),
      sequelize.query(`SELECT car_id, COUNT(*) AS cnt, MAX(event_date) AS last_service FROM car_history GROUP BY car_id`)
    ]);

    const issuesByCar = new Map();
    openIssues.forEach((iss) => {
      issuesByCar.set(iss.car_id, (issuesByCar.get(iss.car_id) || 0) + 1);
    });

    const resByCar = new Map();
    activeRes.forEach((rv) => {
      if (!resByCar.has(rv.car_id)) resByCar.set(rv.car_id, rv);
    });

    const histByCar = new Map((historyCounts[0] || []).map((r) => [Number(r.car_id), r]));

    const result = cars.map((c) => {
      const enriched = enrichCarAlerts(c.toJSON(), todayStr);
      const hInfo = histByCar.get(c.id);
      return {
        ...enriched,
        open_issues_count: issuesByCar.get(c.id) || 0,
        current_reservation: resByCar.get(c.id) || null,
        repairs_count: Number(hInfo?.cnt || 0),
        last_service_date: hInfo?.last_service || null
      };
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: 'Błąd pobierania pojazdów i maszyn', error: err.message });
  }
});

router.get('/vehicles/:id', async (req, res) => {
  try {
    const todayStr = new Date().toISOString().slice(0, 10);
    const car = await Car.findByPk(req.params.id, {
      include: [
        {
          model: CarHistory,
          as: 'history',
          include: [{ model: CarServiceItem, as: 'items' }]
        },
        { model: CarFuel, as: 'fuels' },
        { model: CarReminder, as: 'reminders' },
        { model: CarPhoto, as: 'photos' },
        { model: CarReservation, as: 'reservations' },
        { model: CarIssue, as: 'issues' }
      ]
    });
    if (!car) return res.status(404).json({ message: 'Nie znaleziono pojazdu / maszyny.' });

    const dispenses = await BarrelDispense.findAll({
      where: { car_id: car.id },
      include: [{ model: InventoryItem, as: 'barrel' }],
      order: [['dispense_date', 'DESC'], ['id', 'DESC']]
    });

    const plain = enrichCarAlerts(car.toJSON(), todayStr);
    plain.history = (plain.history || []).sort((a, b) => String(b.event_date || '').localeCompare(String(a.event_date || '')) || (b.id - a.id));
    plain.fuels = (plain.fuels || []).sort((a, b) => String(b.fuel_date || '').localeCompare(String(a.fuel_date || '')) || (b.id - a.id));
    plain.reservations = (plain.reservations || []).sort((a, b) => new Date(b.start_date) - new Date(a.start_date));
    plain.issues = (plain.issues || []).sort((a, b) => (a.status === 'resolved' ? 1 : -1) - (b.status === 'resolved' ? 1 : -1));
    plain.barrel_dispenses = dispenses;

    res.json(plain);
  } catch (err) {
    res.status(500).json({ message: 'Błąd pobierania karty pojazdu', error: err.message });
  }
});

router.post('/vehicles', need('fleet_write'), async (req, res) => {
  try {
    const b = req.body;
    const vType = b.vehicle_type || 'car';
    const meterUnit = b.meter_unit || (vType === 'heavy_machinery' ? 'mth' : 'km');

    const created = await Car.create({
      brand: String(b.brand || '').trim() || 'Nieznana',
      model: String(b.model || '').trim() || '-',
      plate_number: nullIfEmpty(b.plate_number),
      vin: nullIfEmpty(b.vin),
      production_year: b.production_year ? Number(b.production_year) : null,
      mileage: Number(b.mileage || 0),
      last_oil_change_mileage: Number(b.last_oil_change_mileage || 0),
      next_inspection_date: nullIfEmpty(b.next_inspection_date),
      insurance_expiry: nullIfEmpty(b.insurance_expiry),
      udt_expiry: nullIfEmpty(b.udt_expiry),
      tire_type: b.tire_type || 'summer',
      status: b.status || 'active',
      owner_name: nullIfEmpty(b.owner_name),
      owner_email: nullIfEmpty(b.owner_email),
      owner_phone: nullIfEmpty(b.owner_phone),
      vehicle_type: vType,
      subtype: nullIfEmpty(b.subtype),
      meter_unit: meterUnit,
      oil_interval_km: b.oil_interval_km !== undefined ? Number(b.oil_interval_km) : (meterUnit === 'mth' ? 250 : 15000),
      fuel_kind: b.fuel_kind || (vType === 'other' ? 'Brak' : 'ON'),
      current_site: b.current_site || 'Baza Gliwice',
      zone_id: b.zone_id ? Number(b.zone_id) : null,
      notes: nullIfEmpty(b.notes),
      service_spec_json: b.service_spec_json || null
    });

    await logAudit({
      userId: req.user.id,
      action: 'vehicle_create',
      entity: 'car',
      entityId: created.id,
      details: { brand: created.brand, model: created.model, plate: created.plate_number, type: created.vehicle_type },
      ip: getClientIp(req)
    });
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ message: `Błąd dodawania pojazdu: ${err.message}`, error: err.message });
  }
});

router.put('/vehicles/:id', need('fleet_write'), async (req, res) => {
  try {
    const car = await Car.findByPk(req.params.id);
    if (!car) return res.status(404).json({ message: 'Nie znaleziono pojazdu.' });
    const b = req.body;

    const patch = {};
    const strFields = ['brand', 'model', 'tire_type', 'status', 'vehicle_type', 'meter_unit', 'fuel_kind', 'current_site'];
    strFields.forEach((f) => { if (b[f] !== undefined) patch[f] = b[f]; });

    const nullableFields = ['plate_number', 'vin', 'next_inspection_date', 'insurance_expiry', 'udt_expiry', 'owner_name', 'owner_email', 'owner_phone', 'subtype', 'notes'];
    nullableFields.forEach((f) => { if (b[f] !== undefined) patch[f] = nullIfEmpty(b[f]); });

    const numFields = ['production_year', 'mileage', 'last_oil_change_mileage', 'oil_interval_km', 'zone_id', 'map_x', 'map_y'];
    numFields.forEach((f) => {
      if (b[f] !== undefined) patch[f] = b[f] === null || b[f] === '' ? null : Number(b[f]);
    });

    if (b.service_spec_json !== undefined) patch.service_spec_json = b.service_spec_json;
    if (b.damage_diagram_json !== undefined) patch.damage_diagram_json = b.damage_diagram_json;

    await car.update(patch);
    await logAudit({
      userId: req.user.id,
      action: 'vehicle_update',
      entity: 'car',
      entityId: car.id,
      details: { brand: car.brand, model: car.model, plate: car.plate_number },
      ip: getClientIp(req)
    });
    res.json(car);
  } catch (err) {
    res.status(500).json({ message: `Błąd zapisu pojazdu: ${err.message}`, error: err.message });
  }
});

router.delete('/vehicles/:id', need('fleet_write'), async (req, res) => {
  try {
    const car = await Car.findByPk(req.params.id);
    if (!car) return res.status(404).json({ message: 'Nie znaleziono pojazdu.' });
    await CarServiceItem.destroy({ where: { car_id: car.id } });
    await CarReservation.destroy({ where: { car_id: car.id } });
    await CarIssue.destroy({ where: { car_id: car.id } });
    await car.destroy();
    await logAudit({ userId: req.user.id, action: 'vehicle_delete', entity: 'car', entityId: Number(req.params.id), details: { brand: car.brand, plate: car.plate_number }, ip: getClientIp(req) });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Błąd usuwania pojazdu', error: err.message });
  }
});

// Dodanie naprawy / serwisu (z ustrukturyzowanymi częściami i opcjonalnym pobraniem oleju z beczki!)
router.post('/vehicles/:id/history', need('fleet_write'), async (req, res) => {
  try {
    const car = await Car.findByPk(req.params.id);
    if (!car) return res.status(404).json({ message: 'Nie znaleziono pojazdu.' });

    const {
      event_date,
      event_type = 'repair',
      title,
      description,
      mileage,
      cost = 0,
      performer,
      workshop_name,
      invoice_no,
      update_oil_mileage = false,
      next_inspection_date,
      items = []
    } = req.body;

    let structuredItems = Array.isArray(items) ? items.filter((it) => it && it.name) : [];

    // Jeśli użytkownik wkleił tekst bez rozbicia na wiersze, automatycznie sparsuj linie
    if (structuredItems.length === 0 && description) {
      structuredItems = String(description)
        .split(/\r?\n/)
        .map((line) => parseRepairLine(line))
        .filter(Boolean);
    }

    // Zbuduj czytelny opis tekstowy (kompatybilność wsteczna z tabelą car_history)
    const finalDescription = description && String(description).trim()
      ? String(description).trim()
      : structuredItems
          .map((it) => `${it.name}${it.catalog_number ? `: ${it.catalog_number}` : ''} (${it.quantity || 1} ${it.unit || 'szt'})`)
          .join('\n');

    const hist = await CarHistory.create({
      car_id: car.id,
      event_date: event_date || new Date().toISOString().slice(0, 10),
      event_type,
      title: nullIfEmpty(title) || (event_type === 'oil_change' ? 'Serwis olejowo-filtrowy' : 'Naprawa serwisowa'),
      description: finalDescription,
      mileage: mileage !== undefined && mileage !== '' ? Number(mileage) : car.mileage,
      cost: Number(cost || 0),
      performer: nullIfEmpty(performer) || req.user.full_name || req.user.username,
      workshop_name: nullIfEmpty(workshop_name),
      invoice_no: nullIfEmpty(invoice_no)
    });

    let hasOilItem = event_type === 'oil_change' || Boolean(update_oil_mileage);
    for (const it of structuredItems) {
      const qty = Number(it.quantity || 1);
      if (it.item_type === 'oil') hasOilItem = true;

      await CarServiceItem.create({
        history_id: hist.id,
        car_id: car.id,
        item_type: it.item_type || 'part',
        name: String(it.name).trim(),
        catalog_number: nullIfEmpty(it.catalog_number),
        quantity: qty,
        unit: it.unit || 'szt',
        unit_price: Number(it.unit_price || 0),
        inventory_id: it.inventory_id ? Number(it.inventory_id) : null,
        barrel_id: it.barrel_id ? Number(it.barrel_id) : null,
        notes: nullIfEmpty(it.notes)
      });

      // Jeśli wskazano część z magazynu warsztatowego -> odejmij ze stanu
      if (it.inventory_id && it.deduct_stock !== false) {
        const invPart = await InventoryItem.findByPk(it.inventory_id);
        if (invPart && !invPart.is_barrel && Number(invPart.quantity) > 0) {
          const newQty = Math.max(0, +(Number(invPart.quantity) - qty).toFixed(2));
          await invPart.update({ quantity: newQty, last_update: new Date() });
          await InventoryHistory.create({
            item_id: invPart.id,
            user_id: req.user.id,
            type: 'out',
            quantity: qty,
            reason: `Naprawa ${car.brand} ${car.model} (${car.plate_number || ''}) [Serwis #${hist.id}]`
          });
        }
      }

      // Jeśli wskazano beczkę olejową -> odejmij litry z beczki i zapisz w rejestrze rozlewu!
      if (it.barrel_id && qty > 0) {
        const barrel = await InventoryItem.findByPk(it.barrel_id);
        if (barrel && barrel.is_barrel) {
          const nextLiters = Math.max(0, +(Number(barrel.quantity) - qty).toFixed(2));
          await barrel.update({
            quantity: nextLiters,
            barrel_status: nextLiters <= 0 ? 'empty' : 'active',
            last_update: new Date()
          });
          await BarrelDispense.create({
            barrel_id: barrel.id,
            car_id: car.id,
            target_label: `${car.brand || ''} ${car.model || ''} (${car.plate_number || 'brak nr'})`.trim(),
            history_id: hist.id,
            dispense_date: hist.event_date,
            liters: qty,
            mileage_at_dispense: hist.mileage || car.mileage,
            purpose: event_type === 'oil_change' ? 'oil_change' : 'top_up',
            performer: hist.performer,
            notes: it.name,
            is_historical_import: false,
            created_by: req.user.id
          });
        }
      }
    }

    // Aktualizuj przebieg / ostatnią wymianę oleju / przegląd w karcie pojazdu
    const carPatch = {};
    if (hist.mileage && Number(hist.mileage) > Number(car.mileage || 0)) {
      carPatch.mileage = Number(hist.mileage);
    }
    if (hasOilItem && hist.mileage && Number(hist.mileage) >= Number(car.last_oil_change_mileage || 0)) {
      carPatch.last_oil_change_mileage = Number(hist.mileage);
    }
    if (next_inspection_date) {
      carPatch.next_inspection_date = next_inspection_date;
    }
    if (Object.keys(carPatch).length > 0) {
      await car.update(carPatch);
    }

    const fullHist = await CarHistory.findByPk(hist.id, { include: [{ model: CarServiceItem, as: 'items' }] });
    await logAudit({
      userId: req.user.id,
      action: 'service_create',
      entity: 'car_history',
      entityId: hist.id,
      details: { car_id: car.id, plate: car.plate_number, items_count: structuredItems.length },
      ip: getClientIp(req)
    });
    res.status(201).json(fullHist);
  } catch (err) {
    res.status(500).json({ message: 'Błąd zapisywania raportu naprawy', error: err.message });
  }
});

router.delete('/history/:id', need('fleet_write'), async (req, res) => {
  try {
    await CarServiceItem.destroy({ where: { history_id: req.params.id } });
    await CarHistory.destroy({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Błąd usuwania wpisu serwisowego', error: err.message });
  }
});

// Tankowania
router.post('/vehicles/:id/fuels', need('fleet_write'), async (req, res) => {
  try {
    const car = await Car.findByPk(req.params.id);
    if (!car) return res.status(404).json({ message: 'Nie znaleziono pojazdu.' });
    const b = req.body;
    const liters = Number(b.liters || 0);
    const price = Number(b.price_per_liter || 0);
    const total = b.total_cost ? Number(b.total_cost) : +(liters * price).toFixed(2);
    const mileage = Number(b.mileage || car.mileage || 0);

    const fuel = await CarFuel.create({
      car_id: car.id,
      fuel_date: b.fuel_date || new Date().toISOString().slice(0, 10),
      mileage,
      liters,
      price_per_liter: price,
      total_cost: total,
      station: nullIfEmpty(b.station),
      fuel_type: b.fuel_type || car.fuel_kind || 'ON',
      is_full_tank: b.is_full_tank !== false,
      notes: nullIfEmpty(b.notes)
    });

    if (mileage > Number(car.mileage || 0)) {
      await car.update({ mileage });
    }
    res.status(201).json(fuel);
  } catch (err) {
    res.status(500).json({ message: 'Błąd dodawania tankowania', error: err.message });
  }
});

router.delete('/fuels/:id', need('fleet_write'), async (req, res) => {
  try {
    await CarFuel.destroy({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Błąd usuwania tankowania', error: err.message });
  }
});

// Przypomnienia serwisowe
router.post('/vehicles/:id/reminders', need('fleet_write'), async (req, res) => {
  try {
    const b = req.body;
    const rem = await CarReminder.create({
      car_id: Number(req.params.id),
      title: String(b.title || 'Przypomnienie serwisowe').trim(),
      interval_km: Number(b.interval_km || 0),
      interval_months: Number(b.interval_months || 0),
      last_service_mileage: Number(b.last_service_mileage || 0),
      last_service_date: nullIfEmpty(b.last_service_date),
      target_date: nullIfEmpty(b.target_date),
      is_completed: false
    });
    res.status(201).json(rem);
  } catch (err) {
    res.status(500).json({ message: 'Błąd dodawania przypomnienia', error: err.message });
  }
});

router.put('/reminders/:id', need('fleet_write'), async (req, res) => {
  try {
    const rem = await CarReminder.findByPk(req.params.id);
    if (!rem) return res.status(404).json({ message: 'Nie znaleziono przypomnienia.' });
    await rem.update(req.body);
    res.json(rem);
  } catch (err) {
    res.status(500).json({ message: 'Błąd edycji przypomnienia', error: err.message });
  }
});

router.delete('/reminders/:id', need('fleet_write'), async (req, res) => {
  try {
    await CarReminder.destroy({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Błąd usuwania przypomnienia', error: err.message });
  }
});

// Zdjęcia pojazdów / dokumentacji szkód
router.post('/vehicles/:id/photos', need('fleet_write'), upload.single('photo'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'Nie przesłano pliku.' });
    const photo = await CarPhoto.create({
      car_id: Number(req.params.id),
      history_id: req.body.history_id ? Number(req.body.history_id) : null,
      file_path: `/api/baza/uploads/${req.file.filename}`,
      description: nullIfEmpty(req.body.description) || req.file.originalname
    });
    res.status(201).json(photo);
  } catch (err) {
    res.status(500).json({ message: 'Błąd zapisywania zdjęcia', error: err.message });
  }
});

router.delete('/photos/:id', need('fleet_write'), async (req, res) => {
  try {
    await CarPhoto.destroy({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Błąd usuwania zdjęcia', error: err.message });
  }
});

// ============================================================================================
// 5. Rezerwacje pojazdów, koparek i przyczep + Zgłoszenia usterek
// ============================================================================================
router.get('/reservations', async (req, res) => {
  try {
    const where = {};
    if (req.query.car_id) where.car_id = Number(req.query.car_id);
    if (req.query.status) where.status = req.query.status;

    const list = await CarReservation.findAll({
      where,
      include: [{ model: Car, as: 'car' }],
      order: [['start_date', 'DESC']]
    });
    res.json(list);
  } catch (err) {
    res.status(500).json({ message: 'Błąd pobierania rezerwacji', error: err.message });
  }
});

router.post('/reservations', need('reservation_write'), async (req, res) => {
  try {
    const { car_id, driver_name, site, purpose, start_date, end_date, start_mileage, notes } = req.body;
    if (!car_id || !start_date || !end_date) {
      return res.status(400).json({ message: 'Wybierz pojazd oraz datę rozpoczęcia i zakończenia.' });
    }
    const sDt = new Date(start_date);
    const eDt = new Date(end_date);
    if (eDt < sDt) {
      return res.status(400).json({ message: 'Data zakończenia nie może być wcześniejsza niż rozpoczęcia.' });
    }

    // Sprawdź kolizję terminów dla tego samego pojazdu / maszyny
    const conflict = await CarReservation.findOne({
      where: {
        car_id: Number(car_id),
        status: { [Op.in]: ['reserved', 'active'] },
        start_date: { [Op.lt]: eDt },
        end_date: { [Op.gt]: sDt }
      }
    });
    if (conflict) {
      return res.status(409).json({
        message: `Ten pojazd jest już zarezerwowany w tym terminie przez: ${conflict.driver_name} (${conflict.site || 'wyjazd'}).`
      });
    }

    const car = await Car.findByPk(car_id);
    const created = await CarReservation.create({
      car_id: Number(car_id),
      user_id: req.user.id,
      driver_name: String(driver_name || req.user.full_name || req.user.username).trim(),
      site: nullIfEmpty(site),
      purpose: nullIfEmpty(purpose),
      start_date: sDt,
      end_date: eDt,
      status: req.body.status || 'reserved',
      start_mileage: start_mileage ? Number(start_mileage) : (car?.mileage || null),
      notes: nullIfEmpty(notes),
      created_by: req.user.id
    });

    if (created.status === 'active' && car && site) {
      await car.update({ current_site: site });
    }

    const full = await CarReservation.findByPk(created.id, { include: [{ model: Car, as: 'car' }] });
    await logAudit({ userId: req.user.id, action: 'reservation_create', entity: 'car_reservation', entityId: created.id, details: { car_id, driver_name: created.driver_name, site }, ip: getClientIp(req) });
    res.status(201).json(full);
  } catch (err) {
    res.status(500).json({ message: 'Błąd tworzenia rezerwacji', error: err.message });
  }
});

router.put('/reservations/:id', need('reservation_write'), async (req, res) => {
  try {
    const rv = await CarReservation.findByPk(req.params.id);
    if (!rv) return res.status(404).json({ message: 'Nie znaleziono rezerwacji.' });

    // Zwykły użytkownik może edytować tylko własną rezerwację, koordynator/mechanik każdą
    if (!can(req.bazaRole, 'reservation_manage') && rv.created_by !== req.user.id && rv.user_id !== req.user.id) {
      return res.status(403).json({ message: 'Możesz modyfikować wyłącznie własne rezerwacje.' });
    }

    const b = req.body;
    await rv.update({
      status: b.status ?? rv.status,
      driver_name: b.driver_name ?? rv.driver_name,
      site: b.site !== undefined ? nullIfEmpty(b.site) : rv.site,
      purpose: b.purpose !== undefined ? nullIfEmpty(b.purpose) : rv.purpose,
      start_date: b.start_date ? new Date(b.start_date) : rv.start_date,
      end_date: b.end_date ? new Date(b.end_date) : rv.end_date,
      start_mileage: b.start_mileage !== undefined ? Number(b.start_mileage) : rv.start_mileage,
      end_mileage: b.end_mileage !== undefined && b.end_mileage !== '' ? Number(b.end_mileage) : rv.end_mileage,
      notes: b.notes !== undefined ? nullIfEmpty(b.notes) : rv.notes
    });

    // Przy wydaniu lub zwrocie pojazdu zaktualizuj jego aktualną budowę i przebieg/mth
    const car = await Car.findByPk(rv.car_id);
    if (car) {
      const carPatch = {};
      if (b.status === 'active' && rv.site) carPatch.current_site = rv.site;
      if (b.status === 'completed') {
        carPatch.current_site = b.return_site || 'Baza Gliwice';
        if (rv.end_mileage && Number(rv.end_mileage) > Number(car.mileage || 0)) {
          carPatch.mileage = Number(rv.end_mileage);
        }
      }
      if (Object.keys(carPatch).length > 0) await car.update(carPatch);
    }

    const full = await CarReservation.findByPk(rv.id, { include: [{ model: Car, as: 'car' }] });
    res.json(full);
  } catch (err) {
    res.status(500).json({ message: 'Błąd aktualizacji rezerwacji', error: err.message });
  }
});

router.delete('/reservations/:id', need('reservation_write'), async (req, res) => {
  try {
    const rv = await CarReservation.findByPk(req.params.id);
    if (!rv) return res.status(404).json({ message: 'Nie znaleziono rezerwacji.' });
    if (!can(req.bazaRole, 'reservation_manage') && rv.created_by !== req.user.id) {
      return res.status(403).json({ message: 'Brak uprawnień do usunięcia tej rezerwacji.' });
    }
    await rv.destroy();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Błąd usuwania rezerwacji', error: err.message });
  }
});

// Zgłoszenia usterek w pojazdach
router.get('/vehicle-issues', async (req, res) => {
  try {
    const list = await CarIssue.findAll({
      include: [{ model: Car, as: 'car' }],
      order: [['created_at', 'DESC']]
    });
    res.json(list);
  } catch (err) {
    res.status(500).json({ message: 'Błąd pobierania zgłoszeń usterek floty', error: err.message });
  }
});

router.post('/vehicle-issues', need('reservation_write'), async (req, res) => {
  try {
    const { car_id, title, description, priority } = req.body;
    if (!car_id || !title) return res.status(400).json({ message: 'Wybierz pojazd i opisz usterkę.' });
    const created = await CarIssue.create({
      car_id: Number(car_id),
      reported_by: req.user.id,
      reported_by_name: req.user.full_name || req.user.username,
      title: String(title).trim(),
      description: nullIfEmpty(description),
      priority: priority || 'normal',
      status: 'open'
    });
    const full = await CarIssue.findByPk(created.id, { include: [{ model: Car, as: 'car' }] });
    res.status(201).json(full);
  } catch (err) {
    res.status(500).json({ message: 'Błąd zgłaszania usterki', error: err.message });
  }
});

router.put('/vehicle-issues/:id', need('fleet_write'), async (req, res) => {
  try {
    const iss = await CarIssue.findByPk(req.params.id);
    if (!iss) return res.status(404).json({ message: 'Nie znaleziono usterki.' });
    await iss.update({
      status: req.body.status ?? iss.status,
      priority: req.body.priority ?? iss.priority,
      resolved_at: req.body.status === 'resolved' ? new Date() : iss.resolved_at
    });
    res.json(iss);
  } catch (err) {
    res.status(500).json({ message: 'Błąd aktualizacji usterki', error: err.message });
  }
});

// ============================================================================================
// 6. Części Samochodowe i Warsztat (/parts)
// ============================================================================================
router.get('/parts', async (req, res) => {
  try {
    const [parts, usageRows] = await Promise.all([
      InventoryItem.findAll({
        where: { is_barrel: false },
        order: [['quantity', 'DESC'], ['name', 'ASC']]
      }),
      sequelize.query(`
        SELECT UPPER(REPLACE(COALESCE(catalog_number, ''), ' ', '')) AS norm_code,
               COUNT(*) AS times_used,
               MAX(created_at) AS last_used
        FROM car_service_items
        WHERE catalog_number IS NOT NULL AND catalog_number != ''
        GROUP BY norm_code
      `)
    ]);

    const usageMap = new Map((usageRows[0] || []).map((r) => [r.norm_code, Number(r.times_used || 0)]));

    const enriched = parts.map((p) => {
      const plain = p.toJSON();
      const norm = String(plain.catalog_number || '').replace(/\s+/g, '').toUpperCase();
      return {
        ...plain,
        times_used_in_fleet: norm ? (usageMap.get(norm) || 0) : 0
      };
    });

    res.json(enriched);
  } catch (err) {
    res.status(500).json({ message: 'Błąd pobierania katalogu części samochodowych', error: err.message });
  }
});

router.get('/parts/usage-history', async (req, res) => {
  try {
    const q = String(req.query.search || '').trim();
    const where = {};
    if (q) {
      where[Op.or] = [
        { name: { [Op.like]: `%${q}%` } },
        { catalog_number: { [Op.like]: `%${q}%` } },
        { notes: { [Op.like]: `%${q}%` } }
      ];
    }
    if (req.query.item_type) where.item_type = req.query.item_type;
    if (req.query.car_id) where.car_id = Number(req.query.car_id);

    const items = await CarServiceItem.findAll({
      where,
      include: [
        {
          model: CarHistory,
          as: 'history',
          include: [{ model: Car, as: 'car' }]
        }
      ],
      order: [['id', 'DESC']],
      limit: Number(req.query.limit) || 200
    });

    res.json(items);
  } catch (err) {
    res.status(500).json({ message: 'Błąd pobierania historii użycia części', error: err.message });
  }
});

router.post('/parts', need('parts_write'), async (req, res) => {
  try {
    const b = req.body;
    if (!b.name) return res.status(400).json({ message: 'Nazwa części jest wymagana.' });
    const created = await InventoryItem.create({
      name: String(b.name).trim(),
      quantity: Number(b.quantity || 0),
      unit: b.unit || 'szt',
      location: nullIfEmpty(b.location) || 'Warsztat',
      description: nullIfEmpty(b.description),
      category: b.category || 'Filtry',
      min_quantity_alert: Number(b.min_quantity_alert ?? 2),
      unit_price: Number(b.unit_price || 0),
      category_color: b.category_color || '#3b82f6',
      catalog_number: nullIfEmpty(b.catalog_number),
      brand_manufacturer: nullIfEmpty(b.brand_manufacturer),
      compatible_cars: nullIfEmpty(b.compatible_cars),
      is_barrel: false,
      zone_id: b.zone_id ? Number(b.zone_id) : null
    });
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ message: 'Błąd dodawania części samochodowej', error: err.message });
  }
});

router.put('/parts/:id', need('parts_write'), async (req, res) => {
  try {
    const item = await InventoryItem.findByPk(req.params.id);
    if (!item) return res.status(404).json({ message: 'Nie znaleziono części.' });
    await item.update({ ...req.body, last_update: new Date() });
    res.json(item);
  } catch (err) {
    res.status(500).json({ message: 'Błąd edycji części', error: err.message });
  }
});

router.post('/parts/:id/adjust', need('parts_write'), async (req, res) => {
  try {
    const item = await InventoryItem.findByPk(req.params.id);
    if (!item) return res.status(404).json({ message: 'Nie znaleziono części.' });
    const delta = Number(req.body.delta || 0);
    if (!delta) return res.status(400).json({ message: 'Podaj ilość różną od 0.' });

    const nextQty = Math.max(0, +(Number(item.quantity || 0) + delta).toFixed(2));
    await item.update({ quantity: nextQty, last_update: new Date() });
    await InventoryHistory.create({
      item_id: item.id,
      user_id: req.user.id,
      type: delta > 0 ? 'in' : 'out',
      quantity: Math.abs(delta),
      reason: nullIfEmpty(req.body.reason) || (delta > 0 ? 'Przyjęcie do warsztatu' : 'Pobranie do naprawy')
    });
    res.json(item);
  } catch (err) {
    res.status(500).json({ message: 'Błąd zmiany stanu części', error: err.message });
  }
});

router.delete('/parts/:id', need('parts_write'), async (req, res) => {
  try {
    await InventoryItem.destroy({ where: { id: req.params.id, is_barrel: false } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Błąd usuwania części', error: err.message });
  }
});

// ============================================================================================
// 7. Beczki i Płyny Warsztatowe (/barrels — co i ile jest wlane gdzie)
// ============================================================================================
router.get('/barrels', async (req, res) => {
  try {
    const barrels = await InventoryItem.findAll({
      where: { is_barrel: true },
      include: [
        {
          model: BarrelDispense,
          as: 'dispenses',
          include: [{ model: Car, as: 'car' }]
        }
      ],
      order: [['id', 'ASC']]
    });

    const formatted = barrels.map((b) => {
      const plain = b.toJSON();
      const cap = Number(plain.initial_capacity || 208);
      const qty = Number(plain.quantity || 0);
      const sortedDisp = (plain.dispenses || []).sort(
        (x, y) => String(y.dispense_date || '').localeCompare(String(x.dispense_date || '')) || (y.id - x.id)
      );
      const totalDispensed = +sortedDisp.reduce((acc, d) => acc + Number(d.liters || 0), 0).toFixed(2);

      return {
        ...plain,
        fill_pct: cap > 0 ? Math.max(0, Math.min(100, Math.round((qty / cap) * 100))) : 0,
        total_dispensed_recorded: totalDispensed,
        dispenses: sortedDisp
      };
    });

    res.json(formatted);
  } catch (err) {
    res.status(500).json({ message: 'Błąd pobierania beczek olejowych', error: err.message });
  }
});

router.get('/barrels/dispenses', async (req, res) => {
  try {
    const where = {};
    if (req.query.barrel_id) where.barrel_id = Number(req.query.barrel_id);
    if (req.query.car_id) where.car_id = Number(req.query.car_id);

    const rows = await BarrelDispense.findAll({
      where,
      include: [
        { model: InventoryItem, as: 'barrel' },
        { model: Car, as: 'car' }
      ],
      order: [['dispense_date', 'DESC'], ['id', 'DESC']],
      limit: Number(req.query.limit) || 300
    });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Błąd pobierania rejestru nalań z beczek', error: err.message });
  }
});

router.post('/barrels', need('barrels_write'), async (req, res) => {
  try {
    const b = req.body;
    const cap = Number(b.initial_capacity || 208);
    const qty = b.quantity !== undefined && b.quantity !== '' ? Number(b.quantity) : cap;

    const created = await InventoryItem.create({
      name: String(b.name || 'Nowa beczka oleju').trim(),
      quantity: qty,
      initial_capacity: cap,
      unit: 'L',
      location: nullIfEmpty(b.location) || 'Olejarnia',
      description: nullIfEmpty(b.description),
      category: 'Beczki i Oleje',
      category_color: b.category_color || '#8b5cf6',
      catalog_number: nullIfEmpty(b.viscosity) || nullIfEmpty(b.catalog_number),
      brand_manufacturer: nullIfEmpty(b.brand_manufacturer),
      compatible_cars: nullIfEmpty(b.compatible_cars),
      is_barrel: true,
      fluid_kind: b.fluid_kind || 'engine_oil',
      viscosity: nullIfEmpty(b.viscosity),
      batch_number: nullIfEmpty(b.batch_number),
      opened_at: nullIfEmpty(b.opened_at) || new Date().toISOString().slice(0, 10),
      min_quantity_alert: Number(b.min_quantity_alert ?? Math.round(cap * 0.15)),
      unit_price: Number(b.unit_price || 0),
      barrel_status: qty <= 0 ? 'empty' : 'active',
      zone_id: b.zone_id ? Number(b.zone_id) : null
    });

    await logAudit({ userId: req.user.id, action: 'barrel_create', entity: 'barrel', entityId: created.id, details: { name: created.name, capacity: cap }, ip: getClientIp(req) });
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ message: 'Błąd dodawania beczki', error: err.message });
  }
});

router.put('/barrels/:id', need('barrels_write'), async (req, res) => {
  try {
    const barrel = await InventoryItem.findByPk(req.params.id);
    if (!barrel || !barrel.is_barrel) return res.status(404).json({ message: 'Nie znaleziono beczki.' });

    const { id: _ignoreId, is_barrel: _ignoreBarrel, ...payload } = req.body || {};
    const patch = { ...payload, last_update: new Date() };

    if (patch.initial_capacity !== undefined) {
      const cap = Number(patch.initial_capacity);
      if (!Number.isFinite(cap) || cap <= 0) {
        return res.status(400).json({ message: 'Pojemność pełna beczki musi być większa od 0.' });
      }
      patch.initial_capacity = cap;
    }

    if (patch.quantity !== undefined) {
      const qty = Number(patch.quantity);
      if (!Number.isFinite(qty) || qty < 0) {
        return res.status(400).json({ message: 'Aktualna ilość w beczce nie może być ujemna.' });
      }
      patch.quantity = qty;
      patch.barrel_status = qty <= 0 ? 'empty' : 'active';
    }

    if (patch.min_quantity_alert !== undefined) {
      const minAlert = Number(patch.min_quantity_alert);
      if (!Number.isFinite(minAlert) || minAlert < 0) {
        return res.status(400).json({ message: 'Próg alertu nie może być ujemny.' });
      }
      patch.min_quantity_alert = minAlert;
    }

    if (patch.name !== undefined) {
      const trimmed = String(patch.name).trim();
      if (!trimmed) return res.status(400).json({ message: 'Nazwa beczki jest wymagana.' });
      patch.name = trimmed;
    }

    await barrel.update(patch);
    await logAudit({
      userId: req.user.id,
      action: 'barrel_update',
      entity: 'barrel',
      entityId: barrel.id,
      details: {
        name: barrel.name,
        initial_capacity: Number(barrel.initial_capacity),
        quantity: Number(barrel.quantity)
      },
      ip: getClientIp(req)
    });
    res.json(barrel);
  } catch (err) {
    res.status(500).json({ message: 'Błąd aktualizacji beczki', error: err.message });
  }
});

// Nalej z beczki do pojazdu / maszyny / innego odbiornika
router.post('/barrels/:id/dispense', need('barrels_write'), async (req, res) => {
  try {
    const barrel = await InventoryItem.findByPk(req.params.id);
    if (!barrel || !barrel.is_barrel) return res.status(404).json({ message: 'Nie znaleziono beczki.' });

    const liters = Number(req.body.liters || 0);
    if (liters <= 0) return res.status(400).json({ message: 'Podaj dodatnią ilość litrów.' });

    const car = req.body.car_id ? await Car.findByPk(req.body.car_id) : null;
    const dispenseDate = req.body.dispense_date || new Date().toISOString().slice(0, 10);
    const mileage = req.body.mileage !== undefined && req.body.mileage !== ''
      ? Number(req.body.mileage)
      : (car?.mileage || null);
    const purpose = req.body.purpose || 'top_up';
    const performer = nullIfEmpty(req.body.performer) || req.user.full_name || req.user.username;
    const targetLabel = car
      ? `${car.brand || ''} ${car.model || ''} (${car.plate_number || 'brak nr'})`.trim()
      : (nullIfEmpty(req.body.target_label) || 'Inne urządzenie / kanister');

    let historyId = null;
    // Opcjonalnie dopisz od razu do historii serwisowej pojazdu
    if (car && req.body.create_car_history !== false) {
      const purposeName = purpose === 'oil_change'
        ? 'Wymiana oleju z beczki'
        : (purpose === 'hydraulic' ? 'Uzupełnienie oleju hydraulicznego' : 'Dolewka z beczki');

      const hist = await CarHistory.create({
        car_id: car.id,
        event_date: dispenseDate,
        event_type: purpose === 'oil_change' ? 'oil_change' : 'other',
        title: `${purposeName}: ${barrel.name}`,
        description: `${barrel.name}: ${liters} L${req.body.notes ? ` (${req.body.notes})` : ''}`,
        mileage: mileage || car.mileage,
        cost: +(liters * Number(barrel.unit_price || 0)).toFixed(2),
        performer
      });
      historyId = hist.id;

      await CarServiceItem.create({
        history_id: hist.id,
        car_id: car.id,
        item_type: barrel.fluid_kind === 'coolant' || barrel.fluid_kind === 'adblue' ? 'fluid' : 'oil',
        name: barrel.name,
        catalog_number: barrel.viscosity || barrel.catalog_number,
        quantity: liters,
        unit: 'L',
        unit_price: Number(barrel.unit_price || 0),
        barrel_id: barrel.id,
        notes: nullIfEmpty(req.body.notes)
      });

      const carPatch = {};
      if (mileage && mileage > Number(car.mileage || 0)) carPatch.mileage = mileage;
      if (purpose === 'oil_change' && mileage) carPatch.last_oil_change_mileage = mileage;
      if (Object.keys(carPatch).length > 0) await car.update(carPatch);
    }

    const nextQty = Math.max(0, +(Number(barrel.quantity || 0) - liters).toFixed(2));
    await barrel.update({
      quantity: nextQty,
      barrel_status: nextQty <= 0 ? 'empty' : 'active',
      last_update: new Date()
    });

    const disp = await BarrelDispense.create({
      barrel_id: barrel.id,
      car_id: car ? car.id : null,
      target_label: targetLabel,
      history_id: historyId,
      dispense_date: dispenseDate,
      liters,
      mileage_at_dispense: mileage,
      purpose,
      performer,
      notes: nullIfEmpty(req.body.notes),
      is_historical_import: false,
      created_by: req.user.id
    });

    await InventoryHistory.create({
      item_id: barrel.id,
      user_id: req.user.id,
      type: 'out',
      quantity: liters,
      reason: `Wlano do: ${targetLabel}`
    });

    await logAudit({
      userId: req.user.id,
      action: 'barrel_dispense',
      entity: 'barrel',
      entityId: barrel.id,
      details: { barrel: barrel.name, liters, target: targetLabel },
      ip: getClientIp(req)
    });

    res.status(201).json({ barrel, dispense: disp });
  } catch (err) {
    res.status(500).json({ message: 'Błąd rejestracji pobrania z beczki', error: err.message });
  }
});

// Wymiana pustej beczki na nową pełną / dolewka do mauzera
router.post('/barrels/:id/refill', need('barrels_write'), async (req, res) => {
  try {
    const barrel = await InventoryItem.findByPk(req.params.id);
    if (!barrel || !barrel.is_barrel) return res.status(404).json({ message: 'Nie znaleziono beczki.' });

    const mode = req.body.mode || 'replace_full'; // 'replace_full' | 'add_liters'
    const cap = Number(req.body.initial_capacity || barrel.initial_capacity || 208);
    const addedLiters = mode === 'replace_full'
      ? cap
      : Number(req.body.liters || 0);

    const newQty = mode === 'replace_full'
      ? cap
      : Math.min(cap, +(Number(barrel.quantity || 0) + addedLiters).toFixed(2));

    await barrel.update({
      quantity: newQty,
      initial_capacity: cap,
      batch_number: nullIfEmpty(req.body.batch_number) || barrel.batch_number,
      opened_at: mode === 'replace_full' ? new Date().toISOString().slice(0, 10) : barrel.opened_at,
      barrel_status: 'active',
      last_update: new Date()
    });

    await InventoryHistory.create({
      item_id: barrel.id,
      user_id: req.user.id,
      type: 'in',
      quantity: addedLiters,
      reason: mode === 'replace_full' ? 'Podstawienie nowej pełnej beczki' : 'Uzupełnienie stanu beczki / mauzera'
    });

    res.json(barrel);
  } catch (err) {
    res.status(500).json({ message: 'Błąd uzupełniania beczki', error: err.message });
  }
});

router.delete('/barrels/:id', need('barrels_write'), async (req, res) => {
  try {
    await BarrelDispense.destroy({ where: { barrel_id: req.params.id } });
    await InventoryItem.destroy({ where: { id: req.params.id, is_barrel: true } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Błąd usuwania beczki', error: err.message });
  }
});

// ============================================================================================
// 8. Uproszczony Magazyn Główny (/warehouse) + Budowy + Bębny kablowe
// ============================================================================================
router.get('/warehouse/materials', async (req, res) => {
  try {
    const list = await computeWarehouseMaterials();
    res.json(list);
  } catch (err) {
    res.status(500).json({ message: 'Błąd pobierania stanów magazynowych', error: err.message });
  }
});

router.post('/warehouse/materials', need('warehouse_write'), async (req, res) => {
  try {
    const b = req.body;
    if (!b.name) return res.status(400).json({ message: 'Podaj nazwę materiału.' });
    const cat = b.category_group || classifyMaterialCategory(b.name, b.symbol);

    const mat = await AdvMaterial.create({
      name: String(b.name).trim(),
      symbol: nullIfEmpty(b.symbol),
      unit: b.unit || 'szt',
      category_group: cat,
      min_stock: Number(b.min_stock || 0),
      rack_location: nullIfEmpty(b.rack_location),
      zone_id: b.zone_id ? Number(b.zone_id) : null,
      starting_stock: Number(b.starting_stock || 0),
      comments: nullIfEmpty(b.comments)
    });

    // Jeśli przy tworzeniu wpisano ilość początkową jako pierwszą dostawę PZ
    if (b.initial_delivery_qty && Number(b.initial_delivery_qty) > 0) {
      await AdvDelivery.create({
        delivery_no: b.delivery_no || 'STAN POCZ.',
        delivery_date: new Date().toISOString().slice(0, 10),
        material_id: mat.id,
        quantity: Number(b.initial_delivery_qty),
        comments: 'Stan początkowy przy utworzeniu kartoteki',
        status: 'confirmed'
      });
    }

    res.status(201).json(mat);
  } catch (err) {
    res.status(500).json({ message: 'Błąd dodawania materiału', error: err.message });
  }
});

router.put('/warehouse/materials/:id', need('warehouse_write'), async (req, res) => {
  try {
    const mat = await AdvMaterial.findByPk(req.params.id);
    if (!mat) return res.status(404).json({ message: 'Nie znaleziono materiału.' });
    const b = req.body;
    await mat.update({
      name: b.name !== undefined ? String(b.name).trim() : mat.name,
      symbol: b.symbol !== undefined ? nullIfEmpty(b.symbol) : mat.symbol,
      unit: b.unit ?? mat.unit,
      category_group: b.category_group ?? mat.category_group,
      min_stock: b.min_stock !== undefined ? Number(b.min_stock) : mat.min_stock,
      rack_location: b.rack_location !== undefined ? nullIfEmpty(b.rack_location) : mat.rack_location,
      zone_id: b.zone_id !== undefined ? (b.zone_id ? Number(b.zone_id) : null) : mat.zone_id,
      map_x: b.map_x !== undefined ? b.map_x : mat.map_x,
      map_y: b.map_y !== undefined ? b.map_y : mat.map_y,
      manual_on_hand: b.manual_on_hand !== undefined
        ? (b.manual_on_hand === '' || b.manual_on_hand === null ? null : Number(b.manual_on_hand))
        : mat.manual_on_hand,
      is_archived: b.is_archived !== undefined ? Boolean(b.is_archived) : mat.is_archived,
      comments: b.comments !== undefined ? nullIfEmpty(b.comments) : mat.comments
    });
    res.json(mat);
  } catch (err) {
    res.status(500).json({ message: 'Błąd zapisu materiału', error: err.message });
  }
});

// Błyskawiczne Przyjęcie Towaru (PZ) — pojedyncze lub wielopozycyjne
router.post('/warehouse/quick-delivery', need('warehouse_write'), async (req, res) => {
  try {
    const {
      delivery_no,
      delivery_date = new Date().toISOString().slice(0, 10),
      supplier,
      site,
      order_no,
      comments,
      items = []
    } = req.body;

    const rows = Array.isArray(items) && items.length > 0
      ? items
      : (req.body.material_id ? [{ material_id: req.body.material_id, quantity: req.body.quantity, comments: req.body.comments, drum_code: req.body.drum_code }] : []);

    if (rows.length === 0) return res.status(400).json({ message: 'Dodaj co najmniej jedną pozycję do przyjęcia.' });

    const created = [];
    for (const r of rows) {
      if (!r.material_id || Number(r.quantity) <= 0) continue;
      const mat = await AdvMaterial.findByPk(r.material_id);
      const del = await AdvDelivery.create({
        delivery_no: nullIfEmpty(delivery_no),
        delivery_date,
        material_id: Number(r.material_id),
        quantity: Number(r.quantity),
        supplier: nullIfEmpty(supplier),
        site: nullIfEmpty(site),
        order_no: nullIfEmpty(order_no),
        comments: nullIfEmpty(r.comments || comments),
        received_info: req.user.full_name || req.user.username,
        status: 'confirmed'
      });
      created.push(del);

      // Jeśli przy dostawie podano numer bębna kablowego -> zarejestruj automatycznie bęben!
      if (r.drum_code && String(r.drum_code).trim()) {
        await CableDrum.create({
          drum_code: String(r.drum_code).trim(),
          drum_type: r.drum_type || 'bęben',
          supplier: nullIfEmpty(supplier) || 'Dostawca kabli',
          material_id: Number(r.material_id),
          cable_name: mat?.name || '',
          initial_length: Number(r.quantity),
          current_length: Number(r.quantity),
          unit: mat?.unit || 'km',
          current_site: nullIfEmpty(site) || 'Baza Gliwice',
          delivery_no: nullIfEmpty(delivery_no),
          delivery_date,
          status: site && site !== 'Baza Gliwice' ? 'na_budowie' : 'na_bazie',
          zone_id: mat?.zone_id || null
        });
      }
    }

    await logAudit({ userId: req.user.id, action: 'warehouse_pz', entity: 'adv_delivery', details: { delivery_no, count: created.length }, ip: getClientIp(req) });
    res.status(201).json({ count: created.length, deliveries: created });
  } catch (err) {
    res.status(500).json({ message: 'Błąd rejestracji dostawy PZ', error: err.message });
  }
});

// Błyskawiczne Wydanie na Budowę (WZ) lub Zwrot z Budowy (ZW) — koszyk wielopozycyjny
router.post('/warehouse/quick-issue', need('warehouse_write'), async (req, res) => {
  try {
    const {
      movement_kind = 'issue', // 'issue' (WZ) | 'return' (ZW)
      issue_no,
      issue_date = new Date().toISOString().slice(0, 10),
      site,
      receiver,
      comments,
      items = []
    } = req.body;

    const rows = Array.isArray(items) && items.length > 0
      ? items
      : (req.body.material_id ? [{ material_id: req.body.material_id, quantity: req.body.quantity, comments: req.body.comments }] : []);

    if (rows.length === 0) return res.status(400).json({ message: 'Wybierz co najmniej jeden materiał i podaj ilość.' });
    if (!site) return res.status(400).json({ message: 'Podaj nazwę budowy / obiektu docelowego.' });

    const autoDocNo = nullIfEmpty(issue_no) || `${movement_kind === 'return' ? 'ZW' : 'WZ'}/${issue_date.replace(/-/g, '')}/${Math.floor(100 + Math.random() * 900)}`;

    const created = [];
    for (const r of rows) {
      if (!r.material_id || Number(r.quantity) <= 0) continue;
      const iss = await AdvIssue.create({
        issue_no: autoDocNo,
        issue_date,
        material_id: Number(r.material_id),
        quantity: Number(r.quantity),
        movement_kind: movement_kind === 'return' ? 'return' : 'issue',
        site: String(site).trim(),
        receiver: nullIfEmpty(receiver),
        issuer: req.user.full_name || req.user.username,
        comments: nullIfEmpty(r.comments || comments),
        status: 'confirmed'
      });
      created.push(iss);
    }

    await logAudit({
      userId: req.user.id,
      action: movement_kind === 'return' ? 'warehouse_zw' : 'warehouse_wz',
      entity: 'adv_issue',
      details: { doc_no: autoDocNo, site, receiver, count: created.length },
      ip: getClientIp(req)
    });

    res.status(201).json({ doc_no: autoDocNo, count: created.length, issues: created });
  } catch (err) {
    res.status(500).json({ message: 'Błąd zapisu wydania / zwrotu magazynowego', error: err.message });
  }
});

// Historia ruchów magazynowych (połączone PZ + WZ + ZW)
router.get('/warehouse/movements', async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 250, 1000);
    const matWhere = req.query.material_id ? { material_id: Number(req.query.material_id) } : {};

    const [dels, issues] = await Promise.all([
      AdvDelivery.findAll({
        where: matWhere,
        include: [{ model: AdvMaterial, as: 'material' }],
        order: [['delivery_date', 'DESC'], ['id', 'DESC']],
        limit
      }),
      AdvIssue.findAll({
        where: {
          ...matWhere,
          ...(req.query.site ? { site: req.query.site } : {})
        },
        include: [{ model: AdvMaterial, as: 'material' }],
        order: [['issue_date', 'DESC'], ['id', 'DESC']],
        limit
      })
    ]);

    const combined = [
      ...(req.query.site ? [] : dels.map((d) => ({
        uid: `delivery-${d.id}`,
        raw_id: d.id,
        kind: 'delivery',
        date: d.delivery_date,
        doc_no: d.delivery_no || '',
        material_id: d.material_id,
        material_name: d.material?.name || `#${d.material_id}`,
        symbol: d.material?.symbol || '',
        unit: d.material?.unit || '',
        quantity: Number(d.quantity),
        site: d.site || d.comments || 'Magazyn Baza',
        person: d.received_info || d.supplier || '',
        order_no: d.order_no || '',
        comments: d.comments || ''
      }))),
      ...issues.map((i) => ({
        uid: `issue-${i.id}`,
        raw_id: i.id,
        kind: i.movement_kind === 'return' ? 'return' : 'issue',
        date: i.issue_date,
        doc_no: i.issue_no || '',
        material_id: i.material_id,
        material_name: i.material?.name || `#${i.material_id}`,
        symbol: i.material?.symbol || '',
        unit: i.material?.unit || '',
        quantity: Number(i.quantity),
        site: i.site || '',
        person: i.receiver || '',
        issuer: i.issuer || '',
        comments: i.comments || ''
      }))
    ].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

    res.json(combined.slice(0, limit));
  } catch (err) {
    res.status(500).json({ message: 'Błąd pobierania historii ruchów magazynowych', error: err.message });
  }
});

router.delete('/warehouse/movements/:kind/:id', need('warehouse_write'), async (req, res) => {
  try {
    const { kind, id } = req.params;
    if (kind === 'delivery') {
      await AdvDelivery.destroy({ where: { id: Number(id) } });
    } else {
      await AdvIssue.destroy({ where: { id: Number(id) } });
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Błąd usuwania operacji magazynowej', error: err.message });
  }
});

// Podsumowanie materiałów wydanych per budowa / kontrakt
router.get('/warehouse/sites-summary', async (req, res) => {
  try {
    const [rows] = await sequelize.query(`
      SELECT
        TRIM(i.site) AS site,
        COUNT(*) AS operations_count,
        COUNT(DISTINCT i.material_id) AS distinct_materials,
        MAX(i.issue_date) AS last_issue_date
      FROM adv_issues i
      WHERE i.site IS NOT NULL AND TRIM(i.site) != ''
      GROUP BY TRIM(i.site)
      ORDER BY last_issue_date DESC, operations_count DESC
    `);

    const [detailRows] = await sequelize.query(`
      SELECT
        TRIM(i.site) AS site,
        i.material_id,
        m.name AS material_name,
        m.symbol,
        m.unit,
        SUM(CASE WHEN COALESCE(i.movement_kind, 'issue') = 'return' THEN -i.quantity ELSE i.quantity END) AS net_issued,
        MAX(i.issue_date) AS last_date
      FROM adv_issues i
      LEFT JOIN adv_materials m ON m.id = i.material_id
      WHERE i.site IS NOT NULL AND TRIM(i.site) != ''
      GROUP BY TRIM(i.site), i.material_id, m.name, m.symbol, m.unit
      ORDER BY net_issued DESC
    `);

    const detailsBySite = new Map();
    for (const d of detailRows || []) {
      if (!detailsBySite.has(d.site)) detailsBySite.set(d.site, []);
      detailsBySite.get(d.site).push({
        material_id: d.material_id,
        material_name: d.material_name || `#${d.material_id}`,
        symbol: d.symbol,
        unit: d.unit || 'szt',
        net_issued: Number(d.net_issued || 0),
        last_date: d.last_date
      });
    }

    const result = (rows || []).map((r) => ({
      site: r.site,
      operations_count: Number(r.operations_count || 0),
      distinct_materials: Number(r.distinct_materials || 0),
      last_issue_date: r.last_issue_date,
      materials: detailsBySite.get(r.site) || []
    }));

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: 'Błąd pobierania zestawienia budów', error: err.message });
  }
});

// ============================================================================================
// 9. Ewidencja Bębnów i Szpul Kablowych (/drums)
// ============================================================================================
router.get('/drums', async (req, res) => {
  try {
    const drums = await CableDrum.findAll({
      include: [{ model: AdvMaterial, as: 'material' }],
      order: [['delivery_date', 'DESC'], ['id', 'DESC']]
    });
    res.json(drums);
  } catch (err) {
    res.status(500).json({ message: 'Błąd pobierania ewidencji bębnów', error: err.message });
  }
});

router.post('/drums', need('warehouse_write'), async (req, res) => {
  try {
    const b = req.body;
    if (!b.drum_code) return res.status(400).json({ message: 'Podaj numer / kod bębna.' });
    const mat = b.material_id ? await AdvMaterial.findByPk(b.material_id) : null;
    const initLen = Number(b.initial_length || 0);
    const curLen = b.current_length !== undefined && b.current_length !== '' ? Number(b.current_length) : initLen;

    const drum = await CableDrum.create({
      drum_code: String(b.drum_code).trim(),
      drum_type: b.drum_type || 'bęben',
      supplier: nullIfEmpty(b.supplier) || 'Wimex',
      material_id: mat ? mat.id : null,
      cable_name: nullIfEmpty(b.cable_name) || mat?.name || 'Kabel',
      initial_length: initLen,
      current_length: curLen,
      unit: b.unit || mat?.unit || 'km',
      current_site: nullIfEmpty(b.current_site) || 'Baza Gliwice',
      delivery_no: nullIfEmpty(b.delivery_no),
      delivery_date: nullIfEmpty(b.delivery_date) || new Date().toISOString().slice(0, 10),
      return_due_date: nullIfEmpty(b.return_due_date),
      status: b.status || 'na_bazie',
      zone_id: b.zone_id ? Number(b.zone_id) : null,
      notes: nullIfEmpty(b.notes)
    });
    res.status(201).json(drum);
  } catch (err) {
    res.status(500).json({ message: 'Błąd dodawania bębna kablowego', error: err.message });
  }
});

router.put('/drums/:id', need('warehouse_write'), async (req, res) => {
  try {
    const drum = await CableDrum.findByPk(req.params.id);
    if (!drum) return res.status(404).json({ message: 'Nie znaleziono bębna.' });
    await drum.update(req.body);
    res.json(drum);
  } catch (err) {
    res.status(500).json({ message: 'Błąd edycji bębna', error: err.message });
  }
});

// Odcięcie kabla z bębna + opcjonalne WZ na budowę
router.post('/drums/:id/cut', need('warehouse_write'), async (req, res) => {
  try {
    const drum = await CableDrum.findByPk(req.params.id);
    if (!drum) return res.status(404).json({ message: 'Nie znaleziono bębna.' });

    const cutQty = Number(req.body.cut_length || 0);
    if (cutQty <= 0) return res.status(400).json({ message: 'Podaj dodatnią długość odciętego odcinka.' });

    const nextLen = Math.max(0, +(Number(drum.current_length || 0) - cutQty).toFixed(3));
    const nextStatus = nextLen <= 0 ? 'pusty_do_zwrotu' : (req.body.site && req.body.site !== 'Baza Gliwice' ? 'na_budowie' : drum.status);

    await drum.update({
      current_length: nextLen,
      current_site: req.body.site || drum.current_site,
      status: nextStatus
    });

    if (drum.material_id && req.body.record_wz !== false && req.body.site) {
      await AdvIssue.create({
        issue_no: `BEB/${drum.drum_code}`,
        issue_date: new Date().toISOString().slice(0, 10),
        material_id: drum.material_id,
        quantity: cutQty,
        movement_kind: 'issue',
        site: req.body.site,
        receiver: nullIfEmpty(req.body.receiver),
        issuer: req.user.full_name || req.user.username,
        comments: `Odcięto z bębna ${drum.drum_code}`,
        status: 'confirmed'
      });
    }

    res.json(drum);
  } catch (err) {
    res.status(500).json({ message: 'Błąd odcinania kabla z bębna', error: err.message });
  }
});

router.delete('/drums/:id', need('warehouse_write'), async (req, res) => {
  try {
    await CableDrum.destroy({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Błąd usuwania bębna', error: err.message });
  }
});

// ============================================================================================
// 10. Interaktywna Mapa 2D Bazy i Magazynu (/map2d)
// ============================================================================================
router.get('/map2d', async (req, res) => {
  try {
    const [zones, cars, barrels, drums, materials] = await Promise.all([
      WarehouseZone.findAll({ order: [['sort_order', 'ASC']] }),
      Car.findAll({ where: { status: { [Op.ne]: 'inactive' } } }),
      InventoryItem.findAll({ where: { is_barrel: true } }),
      CableDrum.findAll({ where: { status: { [Op.ne]: 'zwrocony' } } }),
      computeWarehouseMaterials()
    ]);

    res.json({
      zones,
      vehicles: cars.map((c) => ({
        id: c.id,
        kind: 'vehicle',
        vehicle_type: c.vehicle_type,
        label: `${c.brand || ''} ${c.model || ''}`.trim(),
        sublabel: c.plate_number || '',
        current_site: c.current_site || 'Baza Gliwice',
        zone_id: c.zone_id,
        x: c.map_x !== null ? Number(c.map_x) : null,
        y: c.map_y !== null ? Number(c.map_y) : null
      })),
      barrels: barrels.map((b) => {
        const cap = Number(b.initial_capacity || 208);
        const qty = Number(b.quantity || 0);
        return {
          id: b.id,
          kind: 'barrel',
          label: b.name,
          sublabel: `${qty} / ${cap} L (${cap > 0 ? Math.round((qty / cap) * 100) : 0}%)`,
          viscosity: b.viscosity,
          zone_id: b.zone_id,
          x: b.map_x !== null ? Number(b.map_x) : null,
          y: b.map_y !== null ? Number(b.map_y) : null
        };
      }),
      drums: drums.map((d) => ({
        id: d.id,
        kind: 'drum',
        label: `${d.drum_code} (${d.supplier || 'Bęben'})`,
        sublabel: `${d.cable_name || ''} • ${Number(d.current_length)} ${d.unit}`,
        current_site: d.current_site,
        status: d.status,
        zone_id: d.zone_id,
        x: d.map_x !== null ? Number(d.map_x) : null,
        y: d.map_y !== null ? Number(d.map_y) : null
      })),
      materials: materials
        .filter((m) => m.on_hand > 0 || m.zone_id)
        .map((m) => ({
          id: m.id,
          kind: 'material',
          label: m.name,
          sublabel: `${m.on_hand} ${m.unit}${m.symbol ? ` • ${m.symbol}` : ''}`,
          on_hand: m.on_hand,
          unit: m.unit,
          category_group: m.category_group,
          zone_id: m.zone_id,
          x: m.map_x !== null ? Number(m.map_x) : null,
          y: m.map_y !== null ? Number(m.map_y) : null
        }))
    });
  } catch (err) {
    res.status(500).json({ message: 'Błąd ładowania Mapy 2D Bazy', error: err.message });
  }
});

router.post('/map2d/zones', need('map_write'), async (req, res) => {
  try {
    const b = req.body;
    const zone = await WarehouseZone.create({
      code: String(b.code || `OB-${Date.now().toString().slice(-4)}`).trim(),
      name: String(b.name || 'Nowy obiekt').trim(),
      zone_type: b.zone_type || 'warehouse',
      shape_type: b.shape_type || 'rect',
      x: Number(b.x ?? 10),
      y: Number(b.y ?? 10),
      width: Number(b.width ?? 16),
      height: Number(b.height ?? 12),
      rotation: Number(b.rotation ?? 0),
      color: b.color || '#3b82f6',
      description: nullIfEmpty(b.description),
      meta_json: b.meta_json !== undefined ? (typeof b.meta_json === 'string' ? b.meta_json : JSON.stringify(b.meta_json)) : null,
      sort_order: Number(b.sort_order ?? 10)
    });
    res.status(201).json(zone);
  } catch (err) {
    res.status(500).json({ message: 'Błąd dodawania obiektu 2D', error: err.message });
  }
});

router.put('/map2d/zones/:id', need('map_write'), async (req, res) => {
  try {
    const zone = await WarehouseZone.findByPk(req.params.id);
    if (!zone) return res.status(404).json({ message: 'Nie znaleziono obiektu.' });
    const patch = { ...req.body };
    if (patch.meta_json !== undefined && patch.meta_json !== null && typeof patch.meta_json !== 'string') {
      patch.meta_json = JSON.stringify(patch.meta_json);
    }
    await zone.update(patch);
    res.json(zone);
  } catch (err) {
    res.status(500).json({ message: 'Błąd zapisu obiektu 2D', error: err.message });
  }
});

router.delete('/map2d/zones/:id', need('map_write'), async (req, res) => {
  try {
    await WarehouseZone.destroy({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Błąd usuwania strefy 2D', error: err.message });
  }
});

// Szablon rzeczywistego planu placu ETA Gliwice (DK 44 / ul. Gliwicka)
router.post('/map2d/preset-gliwice', need('map_write'), async (req, res) => {
  try {
    await WarehouseZone.destroy({ where: {} });
    const preset = [
      // Droga DK 44 / ul. Gliwicka po przekątnej (prawa górna strona)
      { code: 'DK44', name: 'DK 44 • ul. Gliwicka', zone_type: 'road', shape_type: 'road', x: 18, y: 18, width: 92, height: 8, rotation: 36, color: '#475569', description: 'Droga krajowa nr 44 (ul. Gliwicka)', sort_order: 1 },
      { code: 'LBL-DK44', name: 'DK 44 — ul. Gliwicka', zone_type: 'text', shape_type: 'text', x: 64, y: 20, width: 16, height: 4, rotation: 0, color: '#cbd5e1', sort_order: 2 },

      // Główny plac żwirowy (duża trójkątna/trapezowa strefa)
      { code: 'PLAC-GL', name: 'Plac żwirowy / Manewrowy', zone_type: 'yard', shape_type: 'yard', x: 37, y: 34, width: 42, height: 22, rotation: 0, color: '#64748b', description: 'Główny plac zewnętrzny — maszyny, busy, załadunek', sort_order: 3 },

      // Wjazd i parking osobowy (góra-lewo)
      { code: 'PARKING', name: 'Parking osobowy', zone_type: 'parking_cars', shape_type: 'yard', x: 14, y: 14, width: 22, height: 13, rotation: 24, color: '#6366f1', description: 'Rząd miejsc postojowych przy wjeździe', sort_order: 4 },
      { code: 'WJAZD', name: 'Dojazd / Wjazd na plac', zone_type: 'road', shape_type: 'road', x: 25, y: 25, width: 17, height: 5, rotation: 30, color: '#64748b', sort_order: 5 },

      // Zabudowa po lewej stronie (Biuro, Hala/Warsztat, Olejarnia)
      { code: 'BIURO', name: 'Biuro / Budynek główny', zone_type: 'office', shape_type: 'building', x: 13, y: 31, width: 12, height: 8, rotation: 10, color: '#3b82f6', description: 'Budynek biurowo-socjalny (ETA Gliwice Baza)', sort_order: 6 },
      { code: 'HALA', name: 'Hala / Magazyn / Warsztat', zone_type: 'workshop', shape_type: 'building', x: 19, y: 39, width: 10, height: 9, rotation: 10, color: '#0ea5e9', description: 'Hala główna, magazyn i stanowisko warsztatowe', sort_order: 7 },
      { code: 'OLEJ', name: 'Olejarnia / Beczki', zone_type: 'barrels', shape_type: 'building', x: 28, y: 42, width: 7, height: 7, rotation: 10, color: '#8b5cf6', description: 'Magazyn beczek z olejami i płynami', sort_order: 8 },
      { code: 'WIATA', name: 'Strefa sprzętu / Przyczepy', zone_type: 'yard', shape_type: 'yard', x: 12, y: 49, width: 24, height: 7, rotation: 3, color: '#f59e0b', description: 'Przyczepy, kontenery, drobny sprzęt budowlany', sort_order: 9 },

      // Składowiska materiałów wzdłuż płotów (jak na zdjęciu satelitarnym)
      { code: 'SKL-DK44', name: 'Składowisko przy DK 44', zone_type: 'drums', shape_type: 'rect', x: 54, y: 38, width: 26, height: 5, rotation: 36, color: '#eab308', description: 'Palety, rury, bębny kablowe wzdłuż ogrodzenia od ul. Gliwickiej', sort_order: 10 },
      { code: 'SKL-DOL', name: 'Składowisko dolne (przy płocie)', zone_type: 'warehouse', shape_type: 'rect', x: 51, y: 52, width: 28, height: 4.5, rotation: 3, color: '#10b981', description: 'Materiały, rury i palety wzdłuż dolnego ogrodzenia', sort_order: 11 },
      { code: 'BEBNY-1', name: 'Bębny kablowe', zone_type: 'drums', shape_type: 'circle', x: 42, y: 45, width: 6, height: 6, rotation: 0, color: '#06b6d4', description: 'Okrągłe bębny kablowe na placu', sort_order: 12 },

      // Ogrodzenie (płoty wokół całego placu)
      { code: 'PLOT-L', name: 'Ogrodzenie lewe', zone_type: 'fence', shape_type: 'fence', x: 12, y: 10, width: 2, height: 46, color: '#94a3b8', meta_json: JSON.stringify({ x2: 10, y2: 56 }), sort_order: 20 },
      { code: 'PLOT-D', name: 'Ogrodzenie dolne', zone_type: 'fence', shape_type: 'fence', x: 10, y: 56, width: 74, height: 3, color: '#94a3b8', meta_json: JSON.stringify({ x2: 84, y2: 59 }), sort_order: 21 },
      { code: 'PLOT-DK', name: 'Ogrodzenie od DK 44', zone_type: 'fence', shape_type: 'fence', x: 43, y: 26, width: 41, height: 33, color: '#94a3b8', meta_json: JSON.stringify({ x2: 84, y2: 59 }), sort_order: 22 },
      { code: 'PLOT-G', name: 'Ogrodzenie górne (parking)', zone_type: 'fence', shape_type: 'fence', x: 12, y: 10, width: 26, height: 12, color: '#94a3b8', meta_json: JSON.stringify({ x2: 38, y2: 22 }), sort_order: 23 },

      // Brama wjazdowa
      { code: 'BRAMA', name: 'BRAMA WJAZDOWA', zone_type: 'gate', shape_type: 'gate', x: 38, y: 22, width: 5, height: 4, color: '#eab308', meta_json: JSON.stringify({ x2: 43, y2: 26 }), sort_order: 24 }
    ];

    const created = await WarehouseZone.bulkCreate(preset);
    res.json({ success: true, zones: created });
  } catch (err) {
    res.status(500).json({ message: 'Błąd ładowania szablonu Bazy Gliwice', error: err.message });
  }
});

// Przypięcie / przesunięcie dowolnego obiektu (pojazd, beczka, bęben, materiał) na Mapie 2D
router.put('/map2d/pin', need('map_write'), async (req, res) => {
  try {
    const { kind, id, x, y, zone_id } = req.body;
    const patch = {};
    if (x !== undefined) patch.map_x = x === null ? null : Number(x);
    if (y !== undefined) patch.map_y = y === null ? null : Number(y);
    if (zone_id !== undefined) patch.zone_id = zone_id ? Number(zone_id) : null;

    if (kind === 'vehicle') {
      await Car.update(patch, { where: { id: Number(id) } });
    } else if (kind === 'barrel' || kind === 'part') {
      await InventoryItem.update(patch, { where: { id: Number(id) } });
    } else if (kind === 'drum') {
      await CableDrum.update(patch, { where: { id: Number(id) } });
    } else if (kind === 'material') {
      await AdvMaterial.update(patch, { where: { id: Number(id) } });
    } else {
      return res.status(400).json({ message: 'Nieznany typ obiektu na mapie 2D.' });
    }

    res.json({ success: true, kind, id, ...patch });
  } catch (err) {
    res.status(500).json({ message: 'Błąd zapisywania pozycji na Mapie 2D', error: err.message });
  }
});

// ============================================================================================
// 11. Administracja, Role i Blokowanie Dostępu (/roles, /audit) — jak w eta_warranty
// ============================================================================================
router.get('/roles', need('roles_admin'), async (req, res) => {
  try {
    const [mainUsers, roleRows] = await Promise.all([
      MainUser.findAll({
        attributes: ['id', 'username', 'full_name', 'email', 'is_admin', 'permissions'],
        order: [['id', 'ASC']]
      }),
      BazaRole.findAll()
    ]);

    const roleMap = new Map(roleRows.map((r) => [r.user_id, r.role]));
    const list = mainUsers.map((u) => {
      const role = u.is_admin || u.username === 'admin'
        ? 'administrator'
        : (roleMap.get(u.id) || 'brak_dostepu');
      return {
        id: u.id,
        username: u.username,
        full_name: u.full_name,
        email: u.email,
        is_admin: Boolean(u.is_admin),
        role,
        role_label: ROLES[role] || role,
        blocked: role === 'brak_dostepu'
      };
    });

    res.json(list);
  } catch (err) {
    res.status(500).json({ message: 'Błąd pobierania ról użytkowników', error: err.message });
  }
});

router.put('/roles/:userId', need('roles_admin'), async (req, res) => {
  try {
    const userId = Number(req.params.userId);
    const role = req.body.role;
    if (!ROLES[role]) return res.status(400).json({ message: 'Nieprawidłowa rola.' });

    const targetUser = await MainUser.findByPk(userId);
    if (!targetUser) return res.status(404).json({ message: 'Użytkownik nie istnieje.' });
    if (targetUser.is_admin || targetUser.username === 'admin') {
      return res.status(400).json({ message: 'Głównego administratora systemu nie można zablokować.' });
    }

    await BazaRole.upsert({
      user_id: userId,
      role,
      assigned_by: req.user.id
    });

    // Zsynchronizuj flagę _systems.baza w głównej tabeli users (eta_dashboard_pro)
    try {
      const rawPerms = typeof targetUser.permissions === 'string'
        ? JSON.parse(targetUser.permissions || '{}')
        : (targetUser.permissions || {});
      const nextPerms = {
        ...rawPerms,
        _systems: {
          ...(rawPerms._systems || {}),
          baza: role !== 'brak_dostepu'
        }
      };
      targetUser.permissions = nextPerms;
      await targetUser.save();
    } catch {}

    await logAudit({
      userId: req.user.id,
      action: 'role_change',
      entity: 'baza_role',
      entityId: userId,
      details: { username: targetUser.username, new_role: role },
      ip: getClientIp(req)
    });

    res.json({ user_id: userId, role, role_label: ROLES[role] });
  } catch (err) {
    res.status(500).json({ message: 'Błąd zapisu roli użytkownika', error: err.message });
  }
});

router.get('/audit', need('roles_admin'), async (req, res) => {
  try {
    const logs = await BazaAudit.findAll({
      order: [['id', 'DESC']],
      limit: 150
    });
    const users = await MainUser.findAll({ attributes: ['id', 'username', 'full_name'] });
    const uMap = new Map(users.map((u) => [u.id, u.full_name || u.username]));

    res.json(logs.map((l) => ({
      ...l.toJSON(),
      user_name: l.user_id ? (uMap.get(l.user_id) || `ID #${l.user_id}`) : 'System'
    })));
  } catch (err) {
    res.status(500).json({ message: 'Błąd pobierania dziennika audytowego', error: err.message });
  }
});

export default router;
