import path from 'path';
import sequelize from '../config/db.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Issue from '../models/Issue.js';
import IssueVisit from '../models/IssueVisit.js';
import IssueAttachment from '../models/IssueAttachment.js';
import Client from '../models/Client.js';
import User from '../models/User.js';
import InquiryThread from '../models/InquiryThread.js';
import InquiryMessage from '../models/InquiryMessage.js';
import InquiryOrderLink from '../models/InquiryOrderLink.js';
import { ensureExecutiveSchema } from '../middleware/executiveMiddleware.js';

const getRcpDb = () => (process.env.RCP_DB_NAME || 'eta_rcp_pro').replace(/[^a-zA-Z0-9_]/g, '');
const getWarrantyDb = () => (process.env.WARRANTY_DB_NAME || 'eta_warranty').replace(/[^a-zA-Z0-9_]/g, '');
const getBazaDb = () => (process.env.BAZA_DB_NAME || 'ETA_Baza').replace(/[^a-zA-Z0-9_]/g, '');

const POLISH_MONTHS_FULL = [
  'Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec',
  'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'
];
const POLISH_MONTHS_SHORT = ['Sty', 'Lut', 'Mar', 'Kwi', 'Maj', 'Cze', 'Lip', 'Sie', 'Wrz', 'Paź', 'Lis', 'Gru'];

const toDateStr = (val) => {
  if (!val) return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed || trimmed.startsWith('0000-00-00')) return null;
    return trimmed.slice(0, 10);
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  return null;
};

const formatYMD = (d) => {
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${da}`;
};

const parseYMD = (str) => {
  if (!str || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
};

const addDays = (d, days) => {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  copy.setDate(copy.getDate() + days);
  return copy;
};

const getMonthBounds = (year, monthIdx0) => {
  const first = new Date(year, monthIdx0, 1);
  const last = new Date(year, monthIdx0 + 1, 0);
  return {
    startObj: first,
    endObj: last,
    label: `${POLISH_MONTHS_FULL[first.getMonth()]} ${first.getFullYear()}`
  };
};

export const resolvePeriodRanges = ({
  preset = 'year',
  startDate,
  endDate,
  monthKey,
  compareMode = 'prev_period',
  compareMonthKey,
  compareStartDate,
  compareEndDate
} = {}) => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (preset === 'all') {
    return {
      preset: 'all',
      compareMode: 'none',
      label: 'Cała historia',
      start: null,
      end: null,
      prevStart: null,
      prevEnd: null,
      prevLabel: null
    };
  }

  let startObj = null;
  let endObj = today;
  let label = `Rok ${today.getFullYear()}`;

  if (preset === 'custom' && parseYMD(startDate) && parseYMD(endDate)) {
    startObj = parseYMD(startDate);
    endObj = parseYMD(endDate);
    if (startObj > endObj) {
      const tmp = startObj;
      startObj = endObj;
      endObj = tmp;
    }
    label = `${formatYMD(startObj)} — ${formatYMD(endObj)}`;
  } else if (preset === 'specific_month' && monthKey && /^\d{4}-\d{2}$/.test(monthKey)) {
    const [y, m] = monthKey.split('-').map(Number);
    const bounds = getMonthBounds(y, m - 1);
    startObj = bounds.startObj;
    endObj = bounds.endObj;
    label = bounds.label;
  } else if (preset === 'prev_month') {
    const bounds = getMonthBounds(today.getFullYear(), today.getMonth() - 1);
    startObj = bounds.startObj;
    endObj = bounds.endObj;
    label = `Poprzedni miesiąc (${bounds.label})`;
  } else if (preset === 'prev_year') {
    const yr = today.getFullYear() - 1;
    startObj = new Date(yr, 0, 1);
    endObj = new Date(yr, 11, 31);
    label = `Poprzedni rok (${yr})`;
  } else if (preset === 'today') {
    startObj = today;
    endObj = today;
    label = `Dzisiaj (${formatYMD(today)})`;
  } else if (preset === '7d') {
    startObj = addDays(today, -6);
    endObj = today;
    label = 'Ostatnie 7 dni';
  } else if (preset === 'month') {
    startObj = new Date(today.getFullYear(), today.getMonth(), 1);
    endObj = today;
    label = `Ten miesiąc (${POLISH_MONTHS_FULL[today.getMonth()]} ${today.getFullYear()})`;
  } else if (preset === 'quarter') {
    const qStartMonth = Math.floor(today.getMonth() / 3) * 3;
    startObj = new Date(today.getFullYear(), qStartMonth, 1);
    endObj = today;
    const qNum = Math.floor(today.getMonth() / 3) + 1;
    label = `Q${qNum} ${today.getFullYear()}`;
  } else {
    startObj = new Date(today.getFullYear(), 0, 1);
    endObj = today;
    label = `Ten rok (${today.getFullYear()})`;
  }

  const spanDays = Math.max(1, Math.round((endObj - startObj) / 86400000) + 1);

  // Obliczenie okresu porównawczego wg wybranego trybu
  let prevStartObj = null;
  let prevEndObj = null;
  let prevLabel = '';

  if (compareMode === 'none') {
    return {
      preset,
      compareMode: 'none',
      label,
      spanDays,
      start: formatYMD(startObj),
      end: formatYMD(endObj),
      prevStart: null,
      prevEnd: null,
      prevLabel: null
    };
  }

  if (compareMode === 'specific_month' && compareMonthKey && /^\d{4}-\d{2}$/.test(compareMonthKey)) {
    const [cy, cm] = compareMonthKey.split('-').map(Number);
    const b = getMonthBounds(cy, cm - 1);
    prevStartObj = b.startObj;
    prevEndObj = b.endObj;
    prevLabel = b.label;
  } else if (compareMode === 'prev_month') {
    const b = getMonthBounds(startObj.getFullYear(), startObj.getMonth() - 1);
    prevStartObj = b.startObj;
    prevEndObj = b.endObj;
    prevLabel = b.label;
  } else if (compareMode === 'yoy') {
    prevStartObj = new Date(startObj.getFullYear() - 1, startObj.getMonth(), startObj.getDate());
    prevEndObj = new Date(endObj.getFullYear() - 1, endObj.getMonth(), endObj.getDate());
    prevLabel = `${formatYMD(prevStartObj)} — ${formatYMD(prevEndObj)} (rok wcześniej)`;
  } else if (compareMode === 'prev_year') {
    const py = startObj.getFullYear() - 1;
    prevStartObj = new Date(py, 0, 1);
    prevEndObj = new Date(py, 11, 31);
    prevLabel = `Rok ${py}`;
  } else if (compareMode === 'custom' && parseYMD(compareStartDate) && parseYMD(compareEndDate)) {
    prevStartObj = parseYMD(compareStartDate);
    prevEndObj = parseYMD(compareEndDate);
    if (prevStartObj > prevEndObj) {
      const t = prevStartObj;
      prevStartObj = prevEndObj;
      prevEndObj = t;
    }
    prevLabel = `${formatYMD(prevStartObj)} — ${formatYMD(prevEndObj)}`;
  } else {
    // Domyślny 'prev_period'
    if (preset === 'specific_month' || preset === 'prev_month') {
      const b = getMonthBounds(startObj.getFullYear(), startObj.getMonth() - 1);
      prevStartObj = b.startObj;
      prevEndObj = b.endObj;
      prevLabel = b.label;
    } else if (preset === 'prev_year') {
      const py = startObj.getFullYear() - 1;
      prevStartObj = new Date(py, 0, 1);
      prevEndObj = new Date(py, 11, 31);
      prevLabel = `Rok ${py}`;
    } else {
      prevEndObj = addDays(startObj, -1);
      prevStartObj = addDays(prevEndObj, -(spanDays - 1));
      prevLabel = `${formatYMD(prevStartObj)} — ${formatYMD(prevEndObj)}`;
    }
  }

  return {
    preset,
    compareMode,
    label,
    spanDays,
    start: formatYMD(startObj),
    end: formatYMD(endObj),
    prevStart: formatYMD(prevStartObj),
    prevEnd: formatYMD(prevEndObj),
    prevLabel
  };
};

const inRange = (dateStr, start, end) => {
  if (!start && !end) return true;
  if (!dateStr) return false;
  if (start && dateStr < start) return false;
  if (end && dateStr > end) return false;
  return true;
};

const calcDelta = (current, previous) => {
  if (previous === null || previous === undefined) return null;
  const currNum = Number(current) || 0;
  const prevNum = Number(previous) || 0;
  if (prevNum === 0 && currNum === 0) return 0;
  if (prevNum === 0) return 100;
  return Math.round(((currNum - prevNum) / prevNum) * 100);
};

const safeSql = async (sql, replacements = []) => {
  try {
    const [rows] = await sequelize.query(sql, { replacements });
    return { ok: true, rows: Array.isArray(rows) ? rows : [] };
  } catch {
    return { ok: false, rows: [] };
  }
};

const buildLast12MonthsKeys = () => {
  const now = new Date();
  const keys = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = `${POLISH_MONTHS_SHORT[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
    keys.push({ key, label });
  }
  return keys;
};

// Kanoniczne statusy i ich jednolita hierarchia sortowania (od aktywnych do zamkniętych)
const ORDER_STATUS_RANK = {
  'Otwarte': 1,
  'Potwierdzone': 2,
  'W realizacji': 3,
  'Wyprodukowane': 4,
  'Wysłano': 5,
  'Dostarczone': 6,
  'Zakończone': 7,
  'Anulowane': 8
};

const PRODUCT_STATUS_RANK = {
  'W przygotowaniu': 1,
  'Potwierdzony': 2,
  'W realizacji': 3,
  'Wyprodukowany': 4,
  'Wysłano': 5,
  'Zainstalowane': 6,
  'Zakończony': 7,
  'Anulowany': 8
};

const PRIORITY_RANK = {
  'Krytyczny': 1,
  'Pilny': 1,
  'P1': 1,
  'Wysoki': 2,
  'P2': 2,
  'Normalny': 3,
  'P3': 3,
  'Niski': 4,
  'P4': 4
};

const normalizeOrderStatus = (raw) => {
  const s = String(raw || '').trim();
  const lower = s.toLowerCase();
  if (['8', 'zakończony', 'zakończone', 'zamknięte'].includes(lower)) return 'Zakończone';
  if (['6', 'dostarczone', 'zainstalowane'].includes(lower)) return 'Dostarczone';
  if (['5', 'wysłano', 'wyslane'].includes(lower)) return 'Wysłano';
  if (['4', 'wyprodukowany', 'wyprodukowane'].includes(lower)) return 'Wyprodukowane';
  if (['3', 'w trakcie realizacji', 'w realizacji'].includes(lower)) return 'W realizacji';
  if (['2', 'potwierdzony', 'potwierdzone'].includes(lower)) return 'Potwierdzone';
  if (['7', 'anulowany', 'anulowane'].includes(lower)) return 'Anulowane';
  return 'Otwarte';
};

const isOrderCompleted = (normStatus) => ['Zakończone', 'Dostarczone'].includes(normStatus);
const isOrderCancelled = (normStatus) => normStatus === 'Anulowane';

const normalizeProductStatus = (raw) => {
  const s = String(raw ?? '').trim();
  if (!s || s === '0') return 'W przygotowaniu';
  const map = {
    '1': 'W realizacji',
    '2': 'Potwierdzony',
    '3': 'W realizacji',
    '4': 'Wyprodukowany',
    '5': 'Wysłano',
    '6': 'Zainstalowane',
    '7': 'Anulowany',
    '8': 'Zakończony'
  };
  return map[s] || s;
};

const isIssueClosed = (status) => {
  const lower = String(status || '').trim().toLowerCase();
  return ['zakończone', 'zamknięte', 'rozwiązane', 'zrealizowane'].includes(lower);
};

const isWarrantyClosed = (status) => {
  const lower = String(status || '').trim().toLowerCase();
  return ['zamknięte', 'zakończone', 'odrzucone', 'anulowane'].includes(lower);
};

const splitMultiFileUrls = (raw, categoryLabel, source = 'dashboard') => {
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(/[|,]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((filePath) => ({
      category: categoryLabel,
      name: path.basename(filePath.replace(/\\/g, '/')),
      path: filePath,
      source
    }));
};

export const buildExecutiveOverview = async (queryParams = {}) => {
  await ensureExecutiveSchema();

  const range = resolvePeriodRanges(queryParams);
  const { start, end, prevStart, prevEnd, preset } = range;
  const hasPrev = Boolean(prevStart && prevEnd);
  const months12 = buildLast12MonthsKeys();
  const todayStr = formatYMD(new Date());

  const rcpDb = getRcpDb();
  const warrantyDb = getWarrantyDb();
  const bazaDb = getBazaDb();

  const [
    ordersRaw,
    productsRaw,
    issuesRaw,
    clientsRaw,
    inquiriesRaw,
    valuationsRes,
    targetsRes,
    rcpUsersRes,
    rcpProjectsRes,
    rcpEntriesRes,
    wContractsRes,
    wVendorsRes,
    wTicketsRes,
    carsRes,
    carResvRes,
    carHistoryRes,
    carFuelsRes
  ] = await Promise.all([
    Order.findAll({ order: [['id', 'DESC']] }).catch(() => []),
    Product.findAll({ order: [['id', 'DESC']] }).catch(() => []),
    Issue.findAll({ order: [['id', 'DESC']] }).catch(() => []),
    Client.findAll({ order: [['id', 'ASC']] }).catch(() => []),
    InquiryThread.findAll({ where: { is_archived: false }, order: [['id', 'DESC']] }).catch(() => []),
    safeSql('SELECT order_id, net_value, estimated_cost, currency, notes, updated_at FROM executive_order_valuations'),
    safeSql('SELECT month_key, revenue_target, cost_budget, extra_revenue, extra_cost, notes FROM executive_financial_targets ORDER BY month_key DESC'),
    safeSql(`SELECT id, username, full_name, role, is_active FROM \`${rcpDb}\`.\`users\` WHERE LOWER(username) != 'admin' AND id != 1`),
    safeSql(`SELECT id, name, code, status, color, client FROM \`${rcpDb}\`.\`projects\``),
    safeSql(`SELECT we.id, we.user_id, we.project_id, we.date, we.hours, we.location
             FROM \`${rcpDb}\`.\`work_entries\` we
             INNER JOIN \`${rcpDb}\`.\`users\` u ON u.id = we.user_id
             WHERE we.work_mode = 'praca' AND LOWER(u.username) != 'admin' AND u.id != 1`),
    safeSql(`SELECT id, contract_number, task_name, pkp_unit, eta_warranty_start, eta_warranty_end, status, created_at FROM \`${warrantyDb}\`.\`warranty_contracts\``),
    safeSql(`SELECT id, name, type, is_active FROM \`${warrantyDb}\`.\`warranty_vendors\``),
    safeSql(`SELECT id, ticket_number, contract_id, vendor_id, title, received_at, pkp_unit, station, priority, status, liability, closed_at, repair_date, service_cost, sla_warning, sla_breached, owner_id, coordinator_id, created_at FROM \`${warrantyDb}\`.\`warranty_tickets\``),
    safeSql(`SELECT id, brand, model, plate_number, production_year, mileage, next_inspection_date, insurance_expiry, udt_expiry, status, vehicle_type, current_site FROM \`${bazaDb}\`.\`cars\``),
    safeSql(`SELECT id, car_id, driver_name, site, purpose, start_date, end_date, status, created_at FROM \`${bazaDb}\`.\`car_reservations\``),
    safeSql(`SELECT id, car_id, event_date, event_type, title, cost FROM \`${bazaDb}\`.\`car_history\``),
    safeSql(`SELECT id, car_id, fuel_date, liters, total_cost FROM \`${bazaDb}\`.\`car_fuels\``)
  ]);

  const clientMap = new Map();
  clientsRaw.forEach((c) => {
    clientMap.set(Number(c.id), c.company_name || c.name || `Klient #${c.id}`);
  });

  const valuationsMap = new Map();
  valuationsRes.rows.forEach((v) => {
    valuationsMap.set(Number(v.order_id), {
      order_id: Number(v.order_id),
      net_value: Number(v.net_value) || 0,
      estimated_cost: Number(v.estimated_cost) || 0,
      currency: v.currency || 'PLN',
      notes: v.notes || '',
      updated_at: v.updated_at
    });
  });

  // =========================================================================
  // 1. DASHBOARD ETA: ZLECENIA, ZAPYTANIA, PRODUKTY, USTERKI
  // =========================================================================
  const ordersEnriched = ordersRaw
    .map((o) => {
      const dateKey = toDateStr(o.order_date) || toDateStr(o.reception_date) || toDateStr(o.created_at);
      const normStatus = normalizeOrderStatus(o.status);
      const doc = o.documentation_status || {};
      const docComplete = Boolean(doc.order_document && doc.handover_protocol && doc.type_declaration);
      const filesCount =
        splitMultiFileUrls(o.document_url, 'Zamówienie').length +
        splitMultiFileUrls(o.handover_protocol_url, 'Protokół').length +
        splitMultiFileUrls(o.type_declaration_url, 'Deklaracja').length;
      const val = valuationsMap.get(Number(o.id));
      return {
        id: o.id,
        entity_type: 'order',
        order_number: o.order_number || `ZL-${o.id}`,
        commission_number: o.commission_number || '—',
        name: o.name || '—',
        client_name: o.client_id ? (clientMap.get(Number(o.client_id)) || '—') : '—',
        city: o.city || o.signal_box_abbreviation || '—',
        status: normStatus,
        status_rank: ORDER_STATUS_RANK[normStatus] || 5,
        date: dateKey || '',
        reception_date: toDateStr(o.reception_date) || '',
        doc_complete: docComplete,
        files_count: filesCount,
        responsible_user_id: o.created_by || null,
        net_value: val ? val.net_value : 0,
        estimated_cost: val ? val.estimated_cost : 0,
        has_valuation: Boolean(val && (val.net_value > 0 || val.estimated_cost > 0)),
        valuation_notes: val?.notes || ''
      };
    })
    // Jednolite sortowanie: najpierw hierarchia statusu (od Otwartych do Zakończonych), potem najnowsza data
    .sort((a, b) => a.status_rank - b.status_rank || String(b.date).localeCompare(String(a.date)) || b.id - a.id);

  const ordersInPeriod = ordersEnriched.filter((o) => (preset === 'all' ? true : inRange(o.date, start, end)));
  const ordersInPrev = hasPrev ? ordersEnriched.filter((o) => inRange(o.date, prevStart, prevEnd)) : [];

  const activeOrdersAll = ordersEnriched.filter((o) => !isOrderCompleted(o.status) && !isOrderCancelled(o.status));
  const completedOrdersPeriod = ordersInPeriod.filter((o) => isOrderCompleted(o.status));
  const completedOrdersPrev = hasPrev ? ordersInPrev.filter((o) => isOrderCompleted(o.status)) : [];

  const orderStatusCounts = {};
  ordersInPeriod.forEach((o) => {
    orderStatusCounts[o.status] = (orderStatusCounts[o.status] || 0) + 1;
  });
  const ordersByStatus = Object.entries(orderStatusCounts)
    .map(([name, value]) => ({ name, value, rank: ORDER_STATUS_RANK[name] || 9 }))
    .sort((a, b) => a.rank - b.rank);

  const clientOrderCounts = {};
  ordersInPeriod.forEach((o) => {
    if (o.client_name && o.client_name !== '—') {
      clientOrderCounts[o.client_name] = (clientOrderCounts[o.client_name] || 0) + 1;
    }
  });
  const topClients = Object.entries(clientOrderCounts)
    .map(([name, orders]) => ({ name, orders }))
    .sort((a, b) => b.orders - a.orders)
    .slice(0, 7);

  // Produkty / urządzenia
  const productsEnriched = productsRaw
    .map((p) => {
      const dateKey =
        toDateStr(p.production_date) ||
        toDateStr(p.receipt_date) ||
        toDateStr(p.delivery_sent_date) ||
        toDateStr(p.last_update);
      const normStatus = normalizeProductStatus(p.status);
      const doc = p.documentation_status || {};
      const docReady = Boolean(doc.fat_protocol && doc.conformity_declaration && doc.handover_protocol);
      const filesCount =
        splitMultiFileUrls(p.pdf_path, 'FAT').length +
        splitMultiFileUrls(p.soft_path, 'Konfiguracja').length +
        splitMultiFileUrls(p.conformity_declaration_path, 'Deklaracja').length +
        splitMultiFileUrls(p.handover_protocol, 'Protokół').length;
      return {
        id: p.id,
        entity_type: 'product',
        name: p.name || 'Urządzenie ETA',
        serial_number: p.serial_number || '—',
        order_number: p.order_number || '—',
        order_id: p.order_id || null,
        client_name: p.client_id ? (clientMap.get(Number(p.client_id)) || '—') : '—',
        city: p.city || '—',
        status: normStatus,
        status_rank: PRODUCT_STATUS_RANK[normStatus] || 5,
        date: dateKey || '',
        doc_ready: docReady,
        files_count: filesCount
      };
    })
    .sort((a, b) => a.status_rank - b.status_rank || String(b.date).localeCompare(String(a.date)) || b.id - a.id);

  const productsInPeriod = productsEnriched.filter((p) => (preset === 'all' ? true : inRange(p.date, start, end)));
  const productsInPrev = hasPrev ? productsEnriched.filter((p) => inRange(p.date, prevStart, prevEnd)) : [];

  const prodByModelMap = {};
  const prodByStatusMap = {};
  productsInPeriod.forEach((p) => {
    prodByModelMap[p.name] = (prodByModelMap[p.name] || 0) + 1;
    prodByStatusMap[p.status] = (prodByStatusMap[p.status] || 0) + 1;
  });
  const topProductModels = Object.entries(prodByModelMap)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 7);
  const productsByStatus = Object.entries(prodByStatusMap)
    .map(([name, value]) => ({ name, value, rank: PRODUCT_STATUS_RANK[name] || 9 }))
    .sort((a, b) => a.rank - b.rank);

  const prodDocReadyPct = productsInPeriod.length > 0
    ? Math.round((productsInPeriod.filter((p) => p.doc_ready).length / productsInPeriod.length) * 100)
    : 100;

  // Zapytania ofertowe
  const INQUIRY_STAGE_RANK = {
    nowe: 1,
    wycena: 2,
    oferta_wyslana: 3,
    negocjacje: 4,
    zamowienie: 5,
    odrzucone: 6,
    nie_dotyczy: 7
  };
  const inquiryStageLabels = {
    nowe: 'Nowe zapytania',
    wycena: 'W wycenie',
    oferta_wyslana: 'Oferta wysłana',
    negocjacje: 'Negocjacje',
    zamowienie: 'Zamówienie (Wygrane)',
    odrzucone: 'Odrzucone'
  };

  const inquiriesEnriched = inquiriesRaw
    .map((inq) => {
      const dateKey = toDateStr(inq.created_at);
      const st = inq.status || 'nowe';
      return {
        id: inq.id,
        entity_type: 'inquiry',
        ticket_number: inq.ticket_number,
        subject: inq.subject || '(Bez tematu)',
        status: inquiryStageLabels[st] || st,
        raw_status: st,
        status_rank: INQUIRY_STAGE_RANK[st] || 5,
        priority: inq.priority || 'normalny',
        sender_name: inq.sender_name || '—',
        has_attachments: Boolean(inq.has_attachments),
        responsible_user_id: inq.created_by || null,
        date: dateKey || ''
      };
    })
    .sort((a, b) => a.status_rank - b.status_rank || String(b.date).localeCompare(String(a.date)) || b.id - a.id);

  const inquiriesInPeriod = inquiriesEnriched.filter((i) => (preset === 'all' ? true : inRange(i.date, start, end)));
  const inquiriesInPrev = hasPrev ? inquiriesEnriched.filter((i) => inRange(i.date, prevStart, prevEnd)) : [];

  const inquiryFunnel = Object.entries(inquiryStageLabels).map(([key, label]) => ({
    stage: label,
    key,
    count: inquiriesInPeriod.filter((i) => i.raw_status === key).length
  }));
  const wonInquiries = inquiriesInPeriod.filter((i) => i.raw_status === 'zamowienie').length;
  const actionableInquiries = inquiriesInPeriod.filter((i) => i.raw_status !== 'nie_dotyczy').length;
  const inquiryConversionPct = actionableInquiries > 0 ? Math.round((wonInquiries / actionableInquiries) * 100) : 0;

  // Usterki
  const issuesEnriched = issuesRaw
    .map((iss) => {
      const dateKey = toDateStr(iss.reported_at) || toDateStr(iss.created_at);
      const closedDate = toDateStr(iss.closed_at) || toDateStr(iss.repair_date);
      const closed = isIssueClosed(iss.status);
      let resolutionDays = null;
      if (closed && dateKey && closedDate && closedDate >= dateKey) {
        resolutionDays = Math.max(0, Math.round((parseYMD(closedDate) - parseYMD(dateKey)) / 86400000));
      }
      const prio = iss.priority || 'Normalny';
      return {
        id: iss.id,
        entity_type: 'issue',
        issue_number: iss.issue_number || `UST-${iss.id}`,
        status: iss.status || 'Nowe zgłoszenie',
        status_rank: closed ? 2 : 1,
        priority: prio,
        priority_rank: PRIORITY_RANK[prio] || 3,
        location: iss.location || '—',
        assigned_to: iss.assigned_to || '—',
        responsible_user_id: iss.assigned_to_id || null,
        description: String(iss.description || '').slice(0, 140),
        date: dateKey || '',
        closed,
        resolution_days: resolutionDays
      };
    })
    .sort((a, b) => a.status_rank - b.status_rank || a.priority_rank - b.priority_rank || String(b.date).localeCompare(String(a.date)));

  const issuesInPeriod = issuesEnriched.filter((i) => (preset === 'all' ? true : inRange(i.date, start, end)));
  const issuesInPrev = hasPrev ? issuesEnriched.filter((i) => inRange(i.date, prevStart, prevEnd)) : [];
  const openIssuesNow = issuesEnriched.filter((i) => !i.closed);
  const resolvedInPeriod = issuesInPeriod.filter((i) => i.closed);
  const resolvedWithDays = resolvedInPeriod.filter((i) => i.resolution_days !== null);
  const avgIssueResolutionDays = resolvedWithDays.length > 0
    ? Number((resolvedWithDays.reduce((s, x) => s + x.resolution_days, 0) / resolvedWithDays.length).toFixed(1))
    : 0;
  const issueResolutionRate = issuesInPeriod.length > 0
    ? Math.round((resolvedInPeriod.length / issuesInPeriod.length) * 100)
    : 100;

  const issuePriorityMap = {};
  issuesInPeriod.forEach((i) => {
    issuePriorityMap[i.priority] = (issuePriorityMap[i.priority] || 0) + 1;
  });
  const issuesByPriority = Object.entries(issuePriorityMap).map(([name, value]) => ({ name, value }));

  const dashboardMonthlyTrend = months12.map(({ key, label }) => ({
    month: label,
    monthKey: key,
    orders: ordersEnriched.filter((o) => o.date && o.date.startsWith(key)).length,
    products: productsEnriched.filter((p) => p.date && p.date.startsWith(key)).length,
    issues: issuesEnriched.filter((i) => i.date && i.date.startsWith(key)).length
  }));

  // =========================================================================
  // 2. SYSTEM RCP: ROBOCZOGODZINY, ZESPÓŁ, PROJEKTY
  // =========================================================================
  const rcpUsers = rcpUsersRes.rows;
  const rcpActiveStaffCount = rcpUsers.filter((u) => Number(u.is_active) !== 0).length;
  const rcpProjectMap = new Map();
  const excludedProjectIds = new Set();
  const ABSENCE_PROJECT_REGEX = /^(urlop|l4|zwolnienie|chorobowe|opieka|nieobecno)/i;
  rcpProjectsRes.rows.forEach((pr) => {
    const pName = String(pr.name || '').trim();
    if (ABSENCE_PROJECT_REGEX.test(pName)) {
      excludedProjectIds.add(Number(pr.id));
    }
    rcpProjectMap.set(Number(pr.id), {
      id: Number(pr.id),
      name: pName || `Projekt #${pr.id}`,
      code: pr.code || '',
      client: pr.client || '—',
      status: pr.status || 'aktywny'
    });
  });

  const rcpEntries = rcpEntriesRes.rows
    .filter((e) => !excludedProjectIds.has(Number(e.project_id || 0)))
    .map((e) => ({
      id: e.id,
      user_id: Number(e.user_id),
      project_id: e.project_id ? Number(e.project_id) : 0,
      date: toDateStr(e.date),
      hours: Number(e.hours) || 0,
      location: (e.location || 'Gliwice').trim()
    }));

  const rcpInPeriod = rcpEntries.filter((e) => (preset === 'all' ? true : inRange(e.date, start, end)));
  const rcpInPrev = hasPrev ? rcpEntries.filter((e) => inRange(e.date, prevStart, prevEnd)) : [];

  const totalHoursPeriod = Math.round(rcpInPeriod.reduce((s, e) => s + e.hours, 0) * 10) / 10;
  const totalHoursPrev = Math.round(rcpInPrev.reduce((s, e) => s + e.hours, 0) * 10) / 10;

  const uniqueWorkersInPeriod = new Set(rcpInPeriod.map((e) => e.user_id)).size;
  const activeWorkersToday = new Set(rcpEntries.filter((e) => e.date === todayStr).map((e) => e.user_id)).size;
  const avgHoursPerWorker = uniqueWorkersInPeriod > 0
    ? Math.round((totalHoursPeriod / uniqueWorkersInPeriod) * 10) / 10
    : 0;

  const projAggMap = new Map();
  const hoursByLocationMap = {};

  rcpInPeriod.forEach((e) => {
    const pid = e.project_id || 0;
    const pMeta = pid ? rcpProjectMap.get(pid) : null;
    const pLabel = pMeta ? (pMeta.code ? `${pMeta.code} — ${pMeta.name}` : pMeta.name) : 'Prace ogólne / bez projektu';
    if (!projAggMap.has(pid)) {
      projAggMap.set(pid, {
        id: pid,
        entity_type: 'rcp_project',
        name: pLabel,
        client: pMeta?.client || 'Wewnętrzne ETA',
        status: pMeta?.status || 'aktywny',
        hours: 0,
        workerSet: new Set()
      });
    }
    const bucket = projAggMap.get(pid);
    bucket.hours += e.hours;
    bucket.workerSet.add(e.user_id);

    const loc = e.location || 'Gliwice';
    hoursByLocationMap[loc] = (hoursByLocationMap[loc] || 0) + e.hours;
  });

  const topRcpProjects = Array.from(projAggMap.values())
    .map((b) => ({
      id: b.id,
      entity_type: 'rcp_project',
      name: b.name,
      client: b.client,
      status: b.status,
      hours: Math.round(b.hours * 10) / 10,
      workers: b.workerSet.size,
      sharePct: totalHoursPeriod > 0 ? Math.round((b.hours / totalHoursPeriod) * 100) : 0
    }))
    .sort((a, b) => b.hours - a.hours);

  const rcpByLocation = Object.entries(hoursByLocationMap)
    .map(([name, hours]) => ({ name, hours: Math.round(hours * 10) / 10 }))
    .sort((a, b) => b.hours - a.hours)
    .slice(0, 6);

  const rcpMonthlyTrend = months12.map(({ key, label }) => {
    const monthEntries = rcpEntries.filter((e) => e.date && e.date.startsWith(key));
    const hrs = Math.round(monthEntries.reduce((s, e) => s + e.hours, 0) * 10) / 10;
    const staff = new Set(monthEntries.map((e) => e.user_id)).size;
    return { month: label, monthKey: key, hours: hrs, staff };
  });

  // =========================================================================
  // 3. GWARANCJE I SERWIS
  // =========================================================================
  const wContractMap = new Map();
  wContractsRes.rows.forEach((c) => {
    wContractMap.set(Number(c.id), c);
  });
  const wVendorMap = new Map();
  wVendorsRes.rows.forEach((v) => {
    wVendorMap.set(Number(v.id), v.name || `Dostawca #${v.id}`);
  });

  const wTickets = wTicketsRes.rows
    .map((t) => {
      const dateKey = toDateStr(t.received_at) || toDateStr(t.created_at);
      const closedDate = toDateStr(t.closed_at) || toDateStr(t.repair_date);
      const closed = isWarrantyClosed(t.status);
      let handlingDays = null;
      if (closed && dateKey && closedDate && closedDate >= dateKey) {
        handlingDays = Math.max(0, Math.round((parseYMD(closedDate) - parseYMD(dateKey)) / 86400000));
      }
      const contract = t.contract_id ? wContractMap.get(Number(t.contract_id)) : null;
      const prio = t.priority || 'P3';
      return {
        id: t.id,
        entity_type: 'warranty_ticket',
        ticket_number: t.ticket_number || `GW-${t.id}`,
        title: t.title || 'Zgłoszenie gwarancyjne',
        contract_number: contract?.contract_number || '—',
        pkp_unit: t.pkp_unit || contract?.pkp_unit || '—',
        vendor_name: t.vendor_id ? (wVendorMap.get(Number(t.vendor_id)) || '—') : 'Własne / ETA',
        station: t.station || '—',
        priority: prio,
        priority_rank: PRIORITY_RANK[prio] || 3,
        status: t.status || 'Nowe',
        status_rank: closed ? 2 : 1,
        liability: t.liability || 'W weryfikacji',
        date: dateKey || '',
        closed,
        handling_days: handlingDays,
        service_cost: Number(t.service_cost) || 0,
        sla_warning: Boolean(t.sla_warning),
        sla_breached: Boolean(t.sla_breached),
        responsible_user_id: t.owner_id || t.coordinator_id || null
      };
    })
    .sort((a, b) => a.status_rank - b.status_rank || (b.sla_breached ? 1 : 0) - (a.sla_breached ? 1 : 0) || a.priority_rank - b.priority_rank || String(b.date).localeCompare(String(a.date)));

  const wTicketsInPeriod = wTickets.filter((t) => (preset === 'all' ? true : inRange(t.date, start, end)));
  const wTicketsInPrev = hasPrev ? wTickets.filter((t) => inRange(t.date, prevStart, prevEnd)) : [];
  const wOpenNow = wTickets.filter((t) => !t.closed);
  const wClosedInPeriod = wTicketsInPeriod.filter((t) => t.closed);
  const wBreachedInPeriod = wTicketsInPeriod.filter((t) => t.sla_breached);
  const wSlaCompliancePct = wTicketsInPeriod.length > 0
    ? Math.round(((wTicketsInPeriod.length - wBreachedInPeriod.length) / wTicketsInPeriod.length) * 100)
    : 100;

  const wClosedWithDays = wClosedInPeriod.filter((t) => t.handling_days !== null);
  const wAvgHandlingDays = wClosedWithDays.length > 0
    ? Number((wClosedWithDays.reduce((s, t) => s + t.handling_days, 0) / wClosedWithDays.length).toFixed(1))
    : 0;

  const wByStatusMap = {};
  const wByVendorMap = {};
  const wByPriorityMap = {};
  wTicketsInPeriod.forEach((t) => {
    wByStatusMap[t.status] = (wByStatusMap[t.status] || 0) + 1;
    wByVendorMap[t.vendor_name] = (wByVendorMap[t.vendor_name] || 0) + 1;
    wByPriorityMap[t.priority] = (wByPriorityMap[t.priority] || 0) + 1;
  });

  const warrantyByStatus = Object.entries(wByStatusMap)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);

  const warrantyByVendor = Object.entries(wByVendorMap)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 7);

  const warrantyByPriority = Object.entries(wByPriorityMap)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const in180DaysStr = formatYMD(addDays(new Date(), 180));
  const activeContracts = wContractsRes.rows.filter(
    (c) => String(c.status || 'aktywny').toLowerCase() === 'aktywny'
  );
  const expiringContracts = activeContracts
    .map((c) => ({
      id: c.id,
      contract_number: c.contract_number,
      task_name: c.task_name || '—',
      pkp_unit: c.pkp_unit || '—',
      end_date: toDateStr(c.eta_warranty_end),
      days_left: toDateStr(c.eta_warranty_end)
        ? Math.round((parseYMD(toDateStr(c.eta_warranty_end)) - parseYMD(todayStr)) / 86400000)
        : null
    }))
    .filter((c) => c.end_date && c.end_date >= todayStr && c.end_date <= in180DaysStr)
    .sort((a, b) => (a.end_date > b.end_date ? 1 : -1));

  const warrantyMonthlyTrend = months12.map(({ key, label }) => {
    const monthT = wTickets.filter((t) => t.date && t.date.startsWith(key));
    return {
      month: label,
      monthKey: key,
      received: monthT.length,
      closed: monthT.filter((t) => t.closed).length,
      breached: monthT.filter((t) => t.sla_breached).length
    };
  });

  // =========================================================================
  // 4. ETA BAZA: FLOTA I MOBILNOŚĆ
  // =========================================================================
  const in30DaysStr = formatYMD(addDays(new Date(), 30));
  const vehicleTypeLabels = {
    car: 'Samochody',
    heavy: 'Maszyny ciężkie',
    excavator: 'Koparki / Maszyny',
    trailer: 'Przyczepy / Sprzęt',
    other: 'Pozostały sprzęt'
  };

  const fleetVehicles = carsRes.rows
    .map((c) => {
      const inspDate = toDateStr(c.next_inspection_date);
      const insExp = toDateStr(c.insurance_expiry);
      const udtExp = toDateStr(c.udt_expiry);

      const docsValid =
        (!inspDate || inspDate >= todayStr) &&
        (!insExp || insExp >= todayStr) &&
        (!udtExp || udtExp >= todayStr);

      const dueSoon =
        (inspDate && inspDate >= todayStr && inspDate <= in30DaysStr) ||
        (insExp && insExp >= todayStr && insExp <= in30DaysStr) ||
        (udtExp && udtExp >= todayStr && udtExp <= in30DaysStr);

      const rawStatus = String(c.status || 'active').toLowerCase();
      const isOperational = ['active', 'aktywny', 'available', 'in_use'].includes(rawStatus);

      return {
        id: c.id,
        entity_type: 'fleet_vehicle',
        name: `${c.brand || ''} ${c.model || ''}`.trim() || `Pojazd #${c.id}`,
        plate_number: c.plate_number || '—',
        production_year: c.production_year || '—',
        mileage: Number(c.mileage) || 0,
        status: isOperational ? 'Gotowy / Aktywny' : 'Serwis / Wyłączony',
        status_rank: isOperational ? 1 : 2,
        is_operational: isOperational,
        type_label: vehicleTypeLabels[c.vehicle_type] || 'Samochody',
        current_site: c.current_site || 'Baza Gliwice',
        next_inspection_date: inspDate || '—',
        insurance_expiry: insExp || '—',
        docs_valid: docsValid,
        due_soon: dueSoon
      };
    })
    .sort((a, b) => a.status_rank - b.status_rank || a.name.localeCompare(b.name, 'pl'));

  const totalFleetCount = fleetVehicles.length;
  const operationalFleetCount = fleetVehicles.filter((v) => v.is_operational).length;
  const fleetReadinessPct = totalFleetCount > 0
    ? Math.round((operationalFleetCount / totalFleetCount) * 100)
    : 100;
  const fleetCompliantCount = fleetVehicles.filter((v) => v.docs_valid).length;
  const fleetCompliancePct = totalFleetCount > 0
    ? Math.round((fleetCompliantCount / totalFleetCount) * 100)
    : 100;

  const fleetByTypeMap = {};
  fleetVehicles.forEach((v) => {
    fleetByTypeMap[v.type_label] = (fleetByTypeMap[v.type_label] || 0) + 1;
  });
  const fleetByType = Object.entries(fleetByTypeMap).map(([name, value]) => ({ name, value }));

  const carNameMap = new Map();
  fleetVehicles.forEach((v) => {
    carNameMap.set(Number(v.id), `${v.name} (${v.plate_number})`);
  });

  const reservationsEnriched = carResvRes.rows
    .map((r) => {
      const startD = toDateStr(r.start_date) || toDateStr(r.created_at);
      const endD = toDateStr(r.end_date) || startD;
      return {
        id: r.id,
        car_id: Number(r.car_id),
        entity_type: 'fleet_vehicle',
        entity_id_override: Number(r.car_id),
        vehicle: carNameMap.get(Number(r.car_id)) || `Pojazd #${r.car_id}`,
        driver_name: r.driver_name || '—',
        site: r.site || 'Wyjazd służbowy',
        purpose: r.purpose || '—',
        start_date: startD || '',
        end_date: endD || '',
        status: r.status || 'reserved'
      };
    })
    .sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)));

  const tripsInPeriod = reservationsEnriched.filter(
    (r) => r.status !== 'cancelled' && (preset === 'all' ? true : inRange(r.start_date, start, end))
  );
  const tripsInPrev = hasPrev
    ? reservationsEnriched.filter((r) => r.status !== 'cancelled' && inRange(r.start_date, prevStart, prevEnd))
    : [];
  const activeTripsToday = reservationsEnriched.filter(
    (r) => r.status !== 'cancelled' && r.start_date && r.end_date && r.start_date <= todayStr && r.end_date >= todayStr
  );

  const tripsBySiteMap = {};
  tripsInPeriod.forEach((t) => {
    const s = (t.site || 'Inne').trim();
    tripsBySiteMap[s] = (tripsBySiteMap[s] || 0) + 1;
  });
  const topFleetSites = Object.entries(tripsBySiteMap)
    .map(([name, trips]) => ({ name, trips }))
    .sort((a, b) => b.trips - a.trips)
    .slice(0, 6);

  const fuelsInPeriod = carFuelsRes.rows.filter((f) =>
    preset === 'all' ? true : inRange(toDateStr(f.fuel_date), start, end)
  );
  const fuelsInPrev = hasPrev
    ? carFuelsRes.rows.filter((f) => inRange(toDateStr(f.fuel_date), prevStart, prevEnd))
    : [];
  const carMaintInPeriod = carHistoryRes.rows.filter((h) =>
    preset === 'all' ? true : inRange(toDateStr(h.event_date), start, end)
  );
  const carMaintInPrev = hasPrev
    ? carHistoryRes.rows.filter((h) => inRange(toDateStr(h.event_date), prevStart, prevEnd))
    : [];

  const fleetFuelCostPeriod = Math.round(fuelsInPeriod.reduce((s, f) => s + (Number(f.total_cost) || 0), 0));
  const fleetMaintCostPeriod = Math.round(carMaintInPeriod.reduce((s, h) => s + (Number(h.cost) || 0), 0));
  const fleetTotalCostPeriod = fleetFuelCostPeriod + fleetMaintCostPeriod;
  const fleetTotalCostPrev = Math.round(
    fuelsInPrev.reduce((s, f) => s + (Number(f.total_cost) || 0), 0) +
    carMaintInPrev.reduce((s, h) => s + (Number(h.cost) || 0), 0)
  );

  // =========================================================================
  // 5. FINANSE I WYCENY ZARZĄDCZE
  // =========================================================================
  const targetsMap = new Map();
  targetsRes.rows.forEach((t) => {
    targetsMap.set(String(t.month_key), {
      month_key: String(t.month_key),
      revenue_target: Number(t.revenue_target) || 0,
      cost_budget: Number(t.cost_budget) || 0,
      extra_revenue: Number(t.extra_revenue) || 0,
      extra_cost: Number(t.extra_cost) || 0,
      notes: t.notes || ''
    });
  });

  const valuedOrdersPeriod = ordersInPeriod.filter((o) => o.has_valuation);
  const orderRevenuePeriod = Math.round(ordersInPeriod.reduce((s, o) => s + o.net_value, 0));
  const orderRevenuePrev = hasPrev ? Math.round(ordersInPrev.reduce((s, o) => s + o.net_value, 0)) : null;
  const orderEstCostPeriod = Math.round(ordersInPeriod.reduce((s, o) => s + o.estimated_cost, 0));

  const warrantyCostPeriod = Math.round(wTicketsInPeriod.reduce((s, t) => s + t.service_cost, 0));
  const warrantyCostPrev = hasPrev ? Math.round(wTicketsInPrev.reduce((s, t) => s + t.service_cost, 0)) : 0;

  let extraRevPeriod = 0;
  let extraCostPeriod = 0;
  targetsRes.rows.forEach((t) => {
    const mDate = `${t.month_key}-01`;
    if (preset === 'all' || inRange(mDate, start ? `${start.slice(0, 7)}-01` : null, end)) {
      extraRevPeriod += Number(t.extra_revenue) || 0;
      extraCostPeriod += Number(t.extra_cost) || 0;
    }
  });

  const totalExecutiveRevenue = Math.round(orderRevenuePeriod + extraRevPeriod);
  const totalRecordedCosts = Math.round(orderEstCostPeriod + warrantyCostPeriod + fleetTotalCostPeriod + extraCostPeriod);
  const estimatedMargin = totalExecutiveRevenue - totalRecordedCosts;
  const marginPct = totalExecutiveRevenue > 0
    ? Math.round((estimatedMargin / totalExecutiveRevenue) * 100)
    : null;

  const financeMonthlyTrend = months12.map(({ key, label }) => {
    const mOrders = ordersEnriched.filter((o) => o.date && o.date.startsWith(key));
    const mOrderRev = mOrders.reduce((s, o) => s + o.net_value, 0);
    const mOrderCost = mOrders.reduce((s, o) => s + o.estimated_cost, 0);
    const mWarrantyCost = wTickets
      .filter((t) => t.date && t.date.startsWith(key))
      .reduce((s, t) => s + t.service_cost, 0);
    const mFuelCost = carFuelsRes.rows
      .filter((f) => (toDateStr(f.fuel_date) || '').startsWith(key))
      .reduce((s, f) => s + (Number(f.total_cost) || 0), 0);
    const mMaintCost = carHistoryRes.rows
      .filter((h) => (toDateStr(h.event_date) || '').startsWith(key))
      .reduce((s, h) => s + (Number(h.cost) || 0), 0);
    const targetRow = targetsMap.get(key);

    const revenue = Math.round(mOrderRev + (targetRow?.extra_revenue || 0));
    const costs = Math.round(mOrderCost + mWarrantyCost + mFuelCost + mMaintCost + (targetRow?.extra_cost || 0));
    return {
      month: label,
      monthKey: key,
      revenue,
      costs,
      target: Math.round(targetRow?.revenue_target || 0),
      margin: revenue - costs
    };
  });

  const costStructure = [
    { name: 'Koszty wytworzenia zleceń (wyceny)', value: orderEstCostPeriod },
    { name: 'Eksploatacja floty — paliwo', value: fleetFuelCostPeriod },
    { name: 'Utrzymanie i serwis floty', value: fleetMaintCostPeriod },
    { name: 'Obsługa zgłoszeń gwarancyjnych', value: warrantyCostPeriod },
    ...(extraCostPeriod > 0 ? [{ name: 'Inne koszty zarządcze', value: Math.round(extraCostPeriod) }] : [])
  ].filter((c) => c.value > 0);

  return {
    generatedAt: new Date().toISOString(),
    range,
    systemsHealth: {
      dashboard: true,
      rcp: rcpUsersRes.ok,
      warranty: wTicketsRes.ok,
      baza: carsRes.ok
    },
    kpis: {
      ordersPeriod: {
        value: ordersInPeriod.length,
        prev: hasPrev ? ordersInPrev.length : null,
        deltaPct: hasPrev ? calcDelta(ordersInPeriod.length, ordersInPrev.length) : null,
        activeTotal: activeOrdersAll.length,
        completedPeriod: completedOrdersPeriod.length,
        completedDeltaPct: hasPrev ? calcDelta(completedOrdersPeriod.length, completedOrdersPrev.length) : null
      },
      productsPeriod: {
        value: productsInPeriod.length,
        prev: hasPrev ? productsInPrev.length : null,
        deltaPct: hasPrev ? calcDelta(productsInPeriod.length, productsInPrev.length) : null,
        docReadyPct: prodDocReadyPct,
        totalAll: productsEnriched.length
      },
      inquiriesPeriod: {
        value: inquiriesInPeriod.length,
        prev: hasPrev ? inquiriesInPrev.length : null,
        deltaPct: hasPrev ? calcDelta(inquiriesInPeriod.length, inquiriesInPrev.length) : null,
        conversionPct: inquiryConversionPct,
        wonCount: wonInquiries
      },
      qualityIssues: {
        value: issuesInPeriod.length,
        prev: hasPrev ? issuesInPrev.length : null,
        deltaPct: hasPrev ? calcDelta(issuesInPeriod.length, issuesInPrev.length) : null,
        openNow: openIssuesNow.length,
        resolutionRatePct: issueResolutionRate,
        avgResolutionDays: avgIssueResolutionDays
      },
      workforceRcp: {
        hoursPeriod: totalHoursPeriod,
        hoursPrev: hasPrev ? totalHoursPrev : null,
        deltaPct: hasPrev ? calcDelta(totalHoursPeriod, totalHoursPrev) : null,
        activeStaffTotal: rcpActiveStaffCount,
        activeToday: activeWorkersToday,
        engagedInPeriod: uniqueWorkersInPeriod,
        avgHoursPerWorker
      },
      warrantySla: {
        ticketsPeriod: wTicketsInPeriod.length,
        ticketsPrev: hasPrev ? wTicketsInPrev.length : null,
        deltaPct: hasPrev ? calcDelta(wTicketsInPeriod.length, wTicketsInPrev.length) : null,
        openNow: wOpenNow.length,
        slaCompliancePct: wSlaCompliancePct,
        avgHandlingDays: wAvgHandlingDays,
        activeContracts: activeContracts.length,
        expiringSoonCount: expiringContracts.length
      },
      fleetMobility: {
        totalFleet: totalFleetCount,
        operationalCount: operationalFleetCount,
        readinessPct: fleetReadinessPct,
        compliancePct: fleetCompliancePct,
        tripsPeriod: tripsInPeriod.length,
        tripsDeltaPct: hasPrev ? calcDelta(tripsInPeriod.length, tripsInPrev.length) : null,
        activeTripsToday: activeTripsToday.length,
        fleetCostPeriod: fleetTotalCostPeriod,
        fleetCostDeltaPct: hasPrev ? calcDelta(fleetTotalCostPeriod, fleetTotalCostPrev) : null
      },
      financeExecutive: {
        revenuePeriod: totalExecutiveRevenue,
        revenueDeltaPct: hasPrev && orderRevenuePrev !== null ? calcDelta(orderRevenuePeriod, orderRevenuePrev) : null,
        recordedCostsPeriod: totalRecordedCosts,
        estimatedMargin,
        marginPct,
        valuedOrdersCount: valuedOrdersPeriod.length,
        totalOrdersInPeriod: ordersInPeriod.length,
        fleetFuelCostPeriod,
        fleetMaintCostPeriod,
        warrantyCostPeriod,
        warrantyCostDeltaPct: hasPrev ? calcDelta(warrantyCostPeriod, warrantyCostPrev) : null
      }
    },
    charts: {
      dashboardMonthlyTrend,
      ordersByStatus,
      topClients,
      topProductModels,
      productsByStatus,
      inquiryFunnel,
      issuesByPriority,
      rcpMonthlyTrend,
      topRcpProjects: topRcpProjects.slice(0, 10),
      rcpByLocation,
      warrantyMonthlyTrend,
      warrantyByStatus,
      warrantyByVendor,
      warrantyByPriority,
      fleetByType,
      topFleetSites,
      financeMonthlyTrend,
      costStructure
    },
    drilldowns: {
      orders: ordersInPeriod.slice(0, 300),
      allOrdersForValuation: ordersEnriched.slice(0, 350),
      products: productsInPeriod.slice(0, 300),
      inquiries: inquiriesInPeriod.slice(0, 250),
      issues: issuesInPeriod.slice(0, 250),
      openIssues: openIssuesNow.slice(0, 250),
      rcpProjects: topRcpProjects,
      warrantyTickets: wTicketsInPeriod.slice(0, 300),
      openWarrantyTickets: wOpenNow.slice(0, 250),
      expiringContracts,
      fleetVehicles,
      fleetTrips: tripsInPeriod.slice(0, 250),
      monthlyTargets: months12.map(({ key, label }) => {
        const t = targetsMap.get(key);
        return {
          month_key: key,
          label,
          revenue_target: t?.revenue_target || 0,
          cost_budget: t?.cost_budget || 0,
          extra_revenue: t?.extra_revenue || 0,
          extra_cost: t?.extra_cost || 0,
          notes: t?.notes || ''
        };
      })
    }
  };
};

// =========================================================================
// PEŁNA KARTA SZCZEGÓŁÓW REKORDU (READ-ONLY) ZE WSZYSTKICH 4 SYSTEMÓW
// =========================================================================
export const getExecutiveEntityDetails = async (entityType, rawId, options = {}) => {
  await ensureExecutiveSchema();
  const id = Number(rawId);
  const startFilter = options?.start && /^\d{4}-\d{2}-\d{2}$/.test(options.start) ? options.start : null;
  const endFilter = options?.end && /^\d{4}-\d{2}-\d{2}$/.test(options.end) ? options.end : null;
  const periodLabel = options?.periodLabel || (startFilter && endFilter ? `${startFilter} — ${endFilter}` : 'Cała historia');
  const rcpDb = getRcpDb();
  const warrantyDb = getWarrantyDb();
  const bazaDb = getBazaDb();

  // Historia wysłanych próśb o weryfikację z poziomu Panelu Zarządu dla tego rekordu
  const verRes = await safeSql(
    `SELECT vr.*, s.full_name AS sender_name, s.username AS sender_username,
            r.full_name AS recipient_name, r.username AS recipient_username
     FROM executive_verification_requests vr
     LEFT JOIN users s ON s.id = vr.sender_id
     LEFT JOIN users r ON r.id = vr.recipient_id
     WHERE vr.entity_type = ? AND vr.entity_id = ?
     ORDER BY vr.created_at DESC`,
    [entityType, id]
  );
  const verificationHistory = verRes.rows;

  // 1. ZLECENIE (Dashboard ETA)
  if (entityType === 'order') {
    const order = await Order.findByPk(id);
    if (!order) return null;

    const [client, recipient, creator, relatedProducts, valRes] = await Promise.all([
      order.client_id ? Client.findByPk(order.client_id) : null,
      order.recipient_id ? Client.findByPk(order.recipient_id) : null,
      order.created_by ? User.findByPk(order.created_by, { attributes: ['id', 'username', 'full_name'] }) : null,
      Product.findAll({ where: { order_id: order.id }, order: [['id', 'ASC']] }).catch(() => []),
      safeSql('SELECT net_value, estimated_cost, currency, notes FROM executive_order_valuations WHERE order_id = ?', [order.id])
    ]);

    const files = [
      ...splitMultiFileUrls(order.getDataValue('document_url'), 'Dokument zamówienia'),
      ...splitMultiFileUrls(order.getDataValue('handover_protocol_url'), 'Protokół odbioru'),
      ...splitMultiFileUrls(order.getDataValue('type_declaration_url'), 'Deklaracja typu')
    ];

    const doc = order.documentation_status || {};
    const val = valRes.rows[0] || null;

    return {
      entity_type: 'order',
      id: order.id,
      badge: 'Zlecenie produkcyjne • Dashboard ETA',
      title: `${order.order_number} — ${order.name}`,
      status: normalizeOrderStatus(order.status),
      suggested_recipient_id: creator?.id || null,
      suggested_recipient_label: creator ? (creator.full_name || creator.username) : null,
      fields: [
        { label: 'Numer zamówienia', value: order.order_number },
        { label: 'Numer zlecenia / komisji', value: order.commission_number || '—' },
        { label: 'Klient (Zamawiający)', value: client ? (client.company_name || client.name) : '—' },
        { label: 'Odbiorca końcowy', value: recipient ? (recipient.company_name || recipient.name) : '—' },
        { label: 'Konfiguracja', value: order.configuration || '—' },
        { label: 'Skrót nastawni', value: order.signal_box_abbreviation || '—' },
        { label: 'Lokalizacja / Miasto', value: [order.city, order.address].filter(Boolean).join(', ') || '—' },
        { label: 'Linia kolejowa / Kilometr', value: [order.railway_line_number ? `LK ${order.railway_line_number}` : null, order.kilometer ? `km ${order.kilometer}` : null].filter(Boolean).join(' • ') || '—' },
        { label: 'Data zamówienia', value: toDateStr(order.order_date) || '—' },
        { label: 'Data odbioru', value: toDateStr(order.reception_date) || '—' },
        { label: 'Okres / Data gwarancji', value: [order.warranty_period ? `${order.warranty_period} mies.` : null, toDateStr(order.warranty_date)].filter(Boolean).join(' (do ') + (order.warranty_period && toDateStr(order.warranty_date) ? ')' : '') || '—' },
        { label: 'Numer faktury', value: order.invoice_number || '—' },
        { label: 'Utworzył w systemie', value: creator ? `${creator.full_name || creator.username} (@${creator.username})` : '—' },
        ...(val ? [{ label: 'Wycena zarządcza (Netto / Koszt)', value: `${Number(val.net_value).toLocaleString('pl-PL')} PLN / ${Number(val.estimated_cost).toLocaleString('pl-PL')} PLN` }] : [])
      ],
      checklist: [
        { label: 'Dokument zamówienia', ok: Boolean(doc.order_document) },
        { label: 'Protokół przekazania / odbioru', ok: Boolean(doc.handover_protocol) },
        { label: 'Deklaracja zgodności / typu', ok: Boolean(doc.type_declaration) }
      ],
      notes: order.notes || null,
      files,
      subTables: [
        {
          title: `Powiązane urządzenia / produkty w zleceniu (${relatedProducts.length})`,
          columns: [
            { key: 'name', label: 'Urządzenie' },
            { key: 'serial_number', label: 'Nr seryjny' },
            { key: 'status', label: 'Status' },
            { key: 'production_date', label: 'Data prod.' }
          ],
          rows: relatedProducts.map((p) => ({
            id: p.id,
            entity_type: 'product',
            name: p.name,
            serial_number: p.serial_number || '—',
            status: normalizeProductStatus(p.status),
            production_date: toDateStr(p.production_date) || '—'
          }))
        }
      ],
      verificationHistory
    };
  }

  // 2. PRODUKT / URZĄDZENIE (Dashboard ETA)
  if (entityType === 'product') {
    const prod = await Product.findByPk(id);
    if (!prod) return null;

    const [client, order, prodIssues] = await Promise.all([
      prod.client_id ? Client.findByPk(prod.client_id) : null,
      prod.order_id ? Order.findByPk(prod.order_id) : null,
      Issue.findAll({ where: { product_id: prod.id }, order: [['id', 'DESC']] }).catch(() => [])
    ]);

    const files = [
      ...splitMultiFileUrls(prod.getDataValue('pdf_path'), 'Protokół FAT (PDF)'),
      ...splitMultiFileUrls(prod.getDataValue('soft_path'), 'Pliki konfiguracyjne / Soft'),
      ...splitMultiFileUrls(prod.getDataValue('conformity_declaration_path'), 'Deklaracja zgodności'),
      ...splitMultiFileUrls(prod.getDataValue('handover_protocol'), 'Protokół przekazania')
    ];
    const doc = prod.documentation_status || {};

    return {
      entity_type: 'product',
      id: prod.id,
      badge: 'Urządzenie / Produkt • Dashboard ETA',
      title: `${prod.name} ${prod.serial_number ? `(SN: ${prod.serial_number})` : ''}`,
      status: normalizeProductStatus(prod.status),
      suggested_recipient_id: order?.created_by || null,
      fields: [
        { label: 'Model / Nazwa urządzenia', value: prod.name },
        { label: 'Numer seryjny', value: prod.serial_number || '—' },
        { label: 'Powiązane zamówienie', value: prod.order_number || order?.order_number || '—' },
        { label: 'Klient', value: client ? (client.company_name || client.name) : '—' },
        { label: 'Lokalizacja', value: [prod.city, prod.address].filter(Boolean).join(', ') || '—' },
        { label: 'Linia / Kilometr / Marker', value: [prod.line_number ? `LK ${prod.line_number}` : null, prod.kilometer ? `km ${prod.kilometer}` : null, prod.marker].filter(Boolean).join(' • ') || '—' },
        { label: 'Data produkcji', value: toDateStr(prod.production_date) || '—' },
        { label: 'Data wysyłki', value: toDateStr(prod.delivery_sent_date) || '—' },
        { label: 'Data odbioru', value: toDateStr(prod.receipt_date) || '—' },
        { label: 'Gwarancja do', value: toDateStr(prod.warranty_date) || '—' },
        { label: 'Wersja oprogramowania', value: prod.software_version || '—' },
        { label: 'Nr faktury', value: prod.invoice_number || '—' }
      ],
      checklist: [
        { label: 'Protokół FAT', ok: Boolean(doc.fat_protocol) },
        { label: 'Pliki konfiguracyjne', ok: Boolean(doc.config_files) },
        { label: 'Deklaracja zgodności', ok: Boolean(doc.conformity_declaration) },
        { label: 'Protokół odbioru', ok: Boolean(doc.handover_protocol) }
      ],
      notes: prod.description || null,
      files,
      subTables: prodIssues.length > 0 ? [
        {
          title: `Historia usterek tego urządzenia (${prodIssues.length})`,
          columns: [
            { key: 'issue_number', label: 'Nr zgłoszenia' },
            { key: 'status', label: 'Status' },
            { key: 'priority', label: 'Priorytet' },
            { key: 'date', label: 'Data' }
          ],
          rows: prodIssues.map((i) => ({
            id: i.id,
            entity_type: 'issue',
            issue_number: i.issue_number || `#${i.id}`,
            status: i.status,
            priority: i.priority,
            date: toDateStr(i.reported_at) || '—'
          }))
        }
      ] : [],
      verificationHistory
    };
  }

  // 3. ZAPYTANIE OFERTOWE (Dashboard ETA — z pełną treścią maili / konwersacją)
  if (entityType === 'inquiry') {
    const thread = await InquiryThread.findByPk(id);
    if (!thread) return null;

    const [client, messages, links] = await Promise.all([
      thread.client_id ? Client.findByPk(thread.client_id) : null,
      InquiryMessage.findAll({ where: { thread_id: thread.id }, order: [['sent_at', 'ASC'], ['id', 'ASC']], limit: 40 }).catch(() => []),
      InquiryOrderLink.findAll({ where: { thread_id: thread.id } }).catch(() => [])
    ]);

    const stripHtmlToReadableText = (htmlStr) => {
      if (!htmlStr) return '';
      return String(htmlStr)
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    };

    const conversation = messages.map((m) => {
      const textBody = (m.body_text && m.body_text.trim()) || stripHtmlToReadableText(m.body_html) || '(Brak treści tekstowej)';
      const toList = Array.isArray(m.to_emails) ? m.to_emails : [];
      return {
        id: m.id,
        direction: m.direction || 'inbound',
        from_name: m.from_name || '',
        from_email: m.from_email || '',
        to_emails: toList,
        subject: m.subject || thread.subject,
        sent_at: m.sent_at || m.created_at,
        body_text: textBody
      };
    });

    return {
      entity_type: 'inquiry',
      id: thread.id,
      badge: 'Zapytanie ofertowe • Sprzedaż ETA',
      title: `${thread.ticket_number} — ${thread.subject}`,
      status: thread.status,
      suggested_recipient_id: thread.created_by || null,
      fields: [
        { label: 'Numer zapytania', value: thread.ticket_number },
        { label: 'Temat', value: thread.subject },
        { label: 'Nadawca', value: [thread.sender_name, thread.sender_email].filter(Boolean).join(' • ') || '—' },
        { label: 'Przypisany klient', value: client ? (client.company_name || client.name) : '—' },
        { label: 'Etap lejka', value: thread.status },
        { label: 'Priorytet', value: thread.priority },
        { label: 'Skrzynka pocztowa', value: thread.mailbox_address || '—' },
        { label: 'Data wpływu', value: toDateStr(thread.created_at) || '—' },
        { label: 'Powiązane zamówienia', value: links.length > 0 ? `${links.length} powiązane` : 'Brak' }
      ],
      notes: conversation.length === 0 ? (thread.last_message_preview || null) : null,
      conversation,
      files: [],
      subTables: [],
      verificationHistory
    };
  }

  // 4. USTERKA / ZGŁOSZENIE JAKOŚCIOWE (Dashboard ETA)
  if (entityType === 'issue') {
    const issue = await Issue.findByPk(id);
    if (!issue) return null;

    const [prod, client, visits, attachments] = await Promise.all([
      issue.product_id ? Product.findByPk(issue.product_id) : null,
      issue.client_id ? Client.findByPk(issue.client_id) : null,
      IssueVisit.findAll({ where: { issue_id: issue.id }, order: [['visit_date', 'DESC']] }).catch(() => []),
      IssueAttachment.findAll({ where: { issue_id: issue.id } }).catch(() => [])
    ]);

    const files = attachments.map((a) => ({
      category: a.file_type || 'Załącznik usterki',
      name: a.original_name || path.basename(String(a.file_path || '')),
      path: a.file_path,
      source: 'dashboard'
    }));

    return {
      entity_type: 'issue',
      id: issue.id,
      badge: 'Zgłoszenie jakościowe / Usterka • Dashboard ETA',
      title: `${issue.issue_number || `UST-${issue.id}`} — ${issue.location || prod?.name || 'Zgłoszenie'}`,
      status: issue.status,
      suggested_recipient_id: issue.assigned_to_id || null,
      fields: [
        { label: 'Numer usterki', value: issue.issue_number || `#${issue.id}` },
        { label: 'Priorytet', value: issue.priority || 'Normalny' },
        { label: 'Status', value: issue.status },
        { label: 'Urządzenie', value: prod ? `${prod.name} (${prod.serial_number || 'brak SN'})` : '—' },
        { label: 'Klient', value: client ? (client.company_name || client.name) : '—' },
        { label: 'Lokalizacja / Marker', value: [issue.location, issue.marker].filter(Boolean).join(' • ') || '—' },
        { label: 'Zgłaszający', value: issue.reported_by || '—' },
        { label: 'Przypisany serwisant', value: issue.assigned_to || '—' },
        { label: 'Data zgłoszenia', value: toDateStr(issue.reported_at) || toDateStr(issue.created_at) || '—' },
        { label: 'Planowana wizyta / Naprawa', value: [toDateStr(issue.planned_visit_date), toDateStr(issue.repair_date)].filter(Boolean).join(' / ') || '—' }
      ],
      notes: [
        issue.description ? `Opis zgłoszenia:\n${issue.description}` : null,
        issue.diagnosis ? `Diagnoza:\n${issue.diagnosis}` : null,
        issue.solution ? `Rozwiązanie:\n${issue.solution}` : null,
        issue.service_notes ? `Notatki serwisowe:\n${issue.service_notes}` : null
      ].filter(Boolean).join('\n\n') || null,
      files,
      subTables: visits.length > 0 ? [
        {
          title: `Wizyty serwisowe (${visits.length})`,
          columns: [
            { key: 'visit_date', label: 'Data wizyty' },
            { key: 'technician', label: 'Serwisant' },
            { key: 'purpose', label: 'Cel' },
            { key: 'status', label: 'Status' }
          ],
          rows: visits.map((v) => ({
            id: v.id,
            visit_date: toDateStr(v.visit_date) || '—',
            technician: v.technician || '—',
            purpose: v.purpose || '—',
            status: v.status || '—'
          }))
        }
      ] : [],
      verificationHistory
    };
  }

  // 5. PROJEKT RCP (System RCP — z dokładnie tym samym okresem dat co na widoku głównym, bez admina i bez limitu 120!)
  if (entityType === 'rcp_project') {
    const dateClauses = [];
    const dateParams = [];
    if (startFilter) {
      dateClauses.push('we.date >= ?');
      dateParams.push(startFilter);
    }
    if (endFilter) {
      dateClauses.push('we.date <= ?');
      dateParams.push(endFilter);
    }
    const dateSql = dateClauses.length > 0 ? ` AND ${dateClauses.join(' AND ')}` : '';
    const projectFilterSql = id > 0 ? 'we.project_id = ?' : '(we.project_id IS NULL OR we.project_id = 0)';
    const projectParams = id > 0 ? [id, ...dateParams] : [...dateParams];

    const [projRes, aggRes] = await Promise.all([
      id > 0
        ? safeSql(`SELECT * FROM \`${rcpDb}\`.\`projects\` WHERE id = ? LIMIT 1`, [id])
        : Promise.resolve({ ok: true, rows: [{ id: 0, name: 'Prace ogólne / bez projektu', code: 'OGÓLNE', client: 'ETA', status: 'aktywny' }] }),
      safeSql(
        `SELECT u.id AS user_id, COALESCE(NULLIF(u.full_name, ''), u.username) AS worker_name,
                ROUND(SUM(we.hours), 1) AS total_hours,
                COUNT(we.id) AS entries_count
         FROM \`${rcpDb}\`.\`work_entries\` we
         INNER JOIN \`${rcpDb}\`.\`users\` u ON u.id = we.user_id
         WHERE we.work_mode = 'praca'
           AND LOWER(u.username) != 'admin' AND u.id != 1
           AND ${projectFilterSql}${dateSql}
         GROUP BY u.id, u.full_name, u.username
         ORDER BY total_hours DESC`,
        projectParams
      )
    ]);

    const proj = projRes.rows[0];
    if (!proj) return null;

    const totalHrs = Math.round(aggRes.rows.reduce((s, r) => s + (Number(r.total_hours) || 0), 0) * 10) / 10;
    const workerRows = aggRes.rows.map((w) => {
      const hrs = Math.round((Number(w.total_hours) || 0) * 10) / 10;
      const pct = totalHrs > 0 ? Math.round((hrs / totalHrs) * 100) : 0;
      return {
        name: w.worker_name,
        hours: `${hrs} h`,
        share: `${pct}%`,
        days: Number(w.entries_count) || 0
      };
    });

    return {
      entity_type: 'rcp_project',
      id,
      badge: 'Zaangażowanie Projektowe • System RCP',
      title: proj.code ? `${proj.code} — ${proj.name}` : proj.name,
      status: proj.status || 'aktywny',
      fields: [
        { label: 'Nazwa projektu', value: proj.name },
        { label: 'Kod projektu', value: proj.code || '—' },
        { label: 'Klient / Inwestor', value: proj.client || 'Wewnętrzny' },
        { label: 'Analizowany okres', value: periodLabel },
        { label: 'Suma godzin w okresie', value: `${totalHrs} h` },
        { label: 'Zaangażowane osoby (bez admina)', value: `${workerRows.length} os.` }
      ],
      notes: proj.description || null,
      files: [],
      subTables: [
        {
          title: `Podział godzin na pracowników w wybranym okresie (${workerRows.length})`,
          columns: [
            { key: 'name', label: 'Pracownik' },
            { key: 'hours', label: 'Suma godzin' },
            { key: 'share', label: 'Udział %' },
            { key: 'days', label: 'Liczba wpisów' }
          ],
          rows: workerRows
        }
      ],
      verificationHistory
    };
  }

  // 6. ZGŁOSZENIE GWARANCYJNE (Moduł Gwarancji)
  if (entityType === 'warranty_ticket') {
    const tRes = await safeSql(`SELECT * FROM \`${warrantyDb}\`.\`warranty_tickets\` WHERE id = ? LIMIT 1`, [id]);
    const t = tRes.rows[0];
    if (!t) return null;

    const [cRes, vRes, evRes, attRes] = await Promise.all([
      t.contract_id ? safeSql(`SELECT * FROM \`${warrantyDb}\`.\`warranty_contracts\` WHERE id = ?`, [t.contract_id]) : { rows: [] },
      t.vendor_id ? safeSql(`SELECT * FROM \`${warrantyDb}\`.\`warranty_vendors\` WHERE id = ?`, [t.vendor_id]) : { rows: [] },
      safeSql(`SELECT id, kind, title, details, created_at FROM \`${warrantyDb}\`.\`warranty_events\` WHERE ticket_id = ? ORDER BY id DESC LIMIT 15`, [id]),
      safeSql(`SELECT id, category, original_name, file_path FROM \`${warrantyDb}\`.\`warranty_attachments\` WHERE ticket_id = ? AND (is_archived = 0 OR is_archived IS NULL)`, [id])
    ]);

    const contract = cRes.rows[0] || null;
    const vendor = vRes.rows[0] || null;
    const files = attRes.rows.map((a) => ({
      category: a.category || 'Załącznik gwarancyjny',
      name: a.original_name || path.basename(String(a.file_path || '')),
      path: a.file_path,
      source: 'warranty'
    }));

    return {
      entity_type: 'warranty_ticket',
      id: t.id,
      badge: 'Zgłoszenie Gwarancyjne • Moduł Gwarancji',
      title: `${t.ticket_number} — ${t.title || 'Zgłoszenie serwisowe'}`,
      status: t.status,
      suggested_recipient_id: t.owner_id || t.coordinator_id || t.executor_id || null,
      fields: [
        { label: 'Numer zgłoszenia', value: t.ticket_number },
        { label: 'Kontrakt', value: contract ? `${contract.contract_number} (${contract.task_name || ''})` : '—' },
        { label: 'Jednostka PKP / Zgłaszający', value: [t.pkp_unit, t.reporter].filter(Boolean).join(' • ') || '—' },
        { label: 'Producent / Podwykonawca', value: vendor ? vendor.name : 'Własne / ETA' },
        { label: 'Stacja / Lokalizacja', value: [t.station || t.station_location, t.line_number ? `LK ${t.line_number}` : null, t.kilometer ? `km ${t.kilometer}` : null].filter(Boolean).join(' • ') || '—' },
        { label: 'Priorytet / SLA', value: `${t.priority || 'P3'} • ${t.sla_breached ? 'Przekroczone SLA' : 'SLA w normie'}` },
        { label: 'Odpowiedzialność', value: t.liability || 'W weryfikacji' },
        { label: 'Data wpływu', value: toDateStr(t.received_at) || '—' },
        { label: 'Data zamknięcia / naprawy', value: toDateStr(t.closed_at) || toDateStr(t.repair_date) || 'W toku' },
        { label: 'Koszt serwisowy', value: t.service_cost ? `${Number(t.service_cost).toLocaleString('pl-PL')} PLN` : '0 PLN' }
      ],
      notes: [
        t.description ? `Opis zgłoszenia:\n${t.description}` : null,
        t.failure_cause ? `Przyczyna usterki:\n${t.failure_cause}` : null,
        t.verification_result ? `Wynik weryfikacji:\n${t.verification_result}` : null,
        t.close_notes ? `Notatka końcowa:\n${t.close_notes}` : null
      ].filter(Boolean).join('\n\n') || null,
      files,
      subTables: evRes.rows.length > 0 ? [
        {
          title: `Oś czasu i zdarzenia (${evRes.rows.length})`,
          columns: [
            { key: 'date', label: 'Data' },
            { key: 'kind', label: 'Typ' },
            { key: 'title', label: 'Zdarzenie' }
          ],
          rows: evRes.rows.map((ev) => ({
            id: ev.id,
            date: toDateStr(ev.created_at) || '—',
            kind: ev.kind,
            title: ev.title
          }))
        }
      ] : [],
      verificationHistory
    };
  }

  // 7. POJAZD / MASZYNA FLOTY (ETA Baza)
  if (entityType === 'fleet_vehicle') {
    const carRes = await safeSql(`SELECT * FROM \`${bazaDb}\`.\`cars\` WHERE id = ? LIMIT 1`, [id]);
    const car = carRes.rows[0];
    if (!car) return null;

    const [histRes, resvRes, photoRes] = await Promise.all([
      safeSql(`SELECT id, event_date, event_type, title, cost, workshop_name FROM \`${bazaDb}\`.\`car_history\` WHERE car_id = ? ORDER BY event_date DESC LIMIT 12`, [id]),
      safeSql(`SELECT id, driver_name, site, purpose, start_date, end_date, status FROM \`${bazaDb}\`.\`car_reservations\` WHERE car_id = ? ORDER BY start_date DESC LIMIT 12`, [id]),
      safeSql(
        `SELECT DISTINCT p.id, p.file_path, p.description
         FROM \`${bazaDb}\`.\`car_photos\` p
         LEFT JOIN \`${bazaDb}\`.\`car_history\` h ON h.id = p.history_id
         LEFT JOIN \`${bazaDb}\`.\`car_fuels\` f ON f.id = p.fuel_id
         WHERE p.car_id = ? OR h.car_id = ? OR f.car_id = ?
         ORDER BY p.id DESC LIMIT 20`,
        [id, id, id]
      )
    ]);

    const files = photoRes.rows.map((ph) => ({
      category: 'Dokumentacja zdjęciowa pojazdu',
      name: ph.description || path.basename(String(ph.file_path || '')),
      path: ph.file_path,
      source: 'baza'
    }));

    return {
      entity_type: 'fleet_vehicle',
      id: car.id,
      badge: 'Flota i Mobilność • ETA Baza',
      title: `${car.brand || ''} ${car.model || ''} (${car.plate_number || 'brak rej.'})`.trim(),
      status: String(car.status || 'active').toLowerCase() === 'active' ? 'Gotowy / Aktywny' : car.status,
      fields: [
        { label: 'Marka i model', value: `${car.brand || ''} ${car.model || ''}`.trim() || '—' },
        { label: 'Numer rejestracyjny', value: car.plate_number || '—' },
        { label: 'VIN', value: car.vin || '—' },
        { label: 'Rok produkcji', value: car.production_year || '—' },
        { label: 'Przebieg / Licznik', value: `${Number(car.mileage || 0).toLocaleString('pl-PL')} ${car.meter_unit || 'km'}` },
        { label: 'Paliwo / Opony', value: `${car.fuel_kind || 'ON'} • ${car.tire_type || '—'}` },
        { label: 'Bieżąca lokalizacja', value: car.current_site || 'Baza Gliwice' },
        { label: 'Następne badanie techniczne', value: toDateStr(car.next_inspection_date) || '—' },
        { label: 'Ważność polisy OC/AC', value: toDateStr(car.insurance_expiry) || '—' },
        { label: 'Dozór UDT', value: toDateStr(car.udt_expiry) || 'Nie dotyczy' }
      ],
      notes: car.notes || null,
      files,
      subTables: [
        ...(resvRes.rows.length > 0 ? [{
          title: `Ostatnie wyjazdy i rezerwacje (${resvRes.rows.length})`,
          columns: [
            { key: 'driver_name', label: 'Kierowca' },
            { key: 'site', label: 'Cel / Budowa' },
            { key: 'dates', label: 'Termin' }
          ],
          rows: resvRes.rows.map((r) => ({
            id: r.id,
            driver_name: r.driver_name,
            site: r.site || r.purpose || '—',
            dates: `${toDateStr(r.start_date) || ''} → ${toDateStr(r.end_date) || ''}`
          }))
        }] : []),
        ...(histRes.rows.length > 0 ? [{
          title: `Historia serwisowa i koszty (${histRes.rows.length})`,
          columns: [
            { key: 'date', label: 'Data' },
            { key: 'title', label: 'Zakres serwisu' },
            { key: 'cost', label: 'Koszt' }
          ],
          rows: histRes.rows.map((h) => ({
            id: h.id,
            date: toDateStr(h.event_date) || '—',
            title: h.title || h.event_type,
            cost: `${Number(h.cost || 0).toLocaleString('pl-PL')} PLN`
          }))
        }] : [])
      ],
      verificationHistory
    };
  }

  return null;
};
