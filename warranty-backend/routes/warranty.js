import express from 'express';
import { Op } from 'sequelize';
import multer from 'multer';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import { protect } from '../middleware/authMiddleware.js';
import { multerFileFilter } from '../utils/security.js';
import { MainProduct, MainOrder, MainIssue, MainComponent, MainComponentSerial, MainProductBOM } from '../models/MainHelpers.js';
import {
  User,
  WarrantyContract, WarrantySlaRule, WarrantyVendor, WarrantyVendorGuarantee, WarrantyDevice,
  WarrantyTicket, WarrantyTicketDevice, WarrantyEvent, WarrantyTask, WarrantyAttachment,
  WarrantyTimer, WarrantyTimerChange, WarrantyTemplate, WarrantyDraft, WarrantyRole,
  WarrantyAudit, WarrantyErrorLog, WarrantyEmailSync, WarrantyComponentSwap,
  STATUSES, AUX_FLAGS, PRIORITIES, LIABILITIES, CHANNELS, ROLES, FAILURE_CAUSES
} from '../models/warranty.js';

import {
  attachRole, need, can, PERMS, getUserRole, logAudit, logError, generateTicketNumber,
  computeDueDate, renderTemplate, sendWarrantyNotification, buildStyledWarrantyEmailHtml,
  DEFAULT_TEMPLATES, seedTemplates, notifyWarrantyUsers, getTicketRecipientIds
} from '../services/warrantyService.js';

import {
  checkEmailStatus, syncImapInbox, parseWarrantyEmailSubject,
  fetchLiveImapInbox, createTicketFromImapUid,
  ensureTicketUploadFolder, ensureDeletedArchiveFolder, buildSafeTicketFilename,
  resolveOrCreateContractFromHint, matchOrAttachDeviceFromParsedEmail,
  getEmailSettings, updateEmailSettings, setInboxEmailHidden
} from '../services/warrantyEmailService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.resolve(__dirname, '../uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const safe = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
    cb(null, safe);
  }
});
const upload = multer({ storage, fileFilter: multerFileFilter, limits: { fileSize: 50 * 1024 * 1024 } }); // 50MB

// Funkcja pomocnicza wzbogacająca zgłoszenie (nowe lub istniejące) na podstawie treści maila
async function enrichExistingTicketFromEmail(ticket) {
  if (!ticket) return ticket;
  const emailEvent = await WarrantyEvent.findOne({
    where: { ticket_id: ticket.id, kind: 'email_in' },
    order: [['id', 'ASC']]
  });
  const rawSubject = ticket.client_reference || emailEvent?.title?.replace(/^Wpływ zgłoszenia e-mail:\s*/i, '') || ticket.title || '';
  const rawBody = ticket.description || emailEvent?.details || '';
  const parsedSub = parseWarrantyEmailSubject(rawSubject, rawBody, ticket.received_at || new Date());

  const contract = !ticket.contract_id
    ? await resolveOrCreateContractFromHint(parsedSub)
    : await WarrantyContract.findByPk(ticket.contract_id, { include: [{ model: WarrantySlaRule, as: 'slaRules' }] });

  const updates = {};
  if (!ticket.contract_id && contract?.id) updates.contract_id = contract.id;
  if ((!ticket.pkp_unit || ticket.pkp_unit === '-') && (parsedSub.pkpUnit || contract?.pkp_unit)) {
    updates.pkp_unit = parsedSub.pkpUnit || contract?.pkp_unit;
  }
  if (!ticket.occurred_at && parsedSub.occurredAt) updates.occurred_at = parsedSub.occurredAt;
  if ((!ticket.station || ticket.station.startsWith('km ')) && (parsedSub.stationName || parsedSub.locationHint)) {
    updates.station = parsedSub.stationName || parsedSub.locationHint;
  }
  if ((!ticket.station_location || ticket.station_location.startsWith('km ')) && (parsedSub.locationHint || parsedSub.stationName)) {
    updates.station_location = parsedSub.locationHint || parsedSub.stationName;
  }
  if ((!ticket.location_text || ticket.location_text.startsWith('km ')) && (parsedSub.locationHint || parsedSub.stationName)) {
    updates.location_text = parsedSub.locationHint || parsedSub.stationName;
  }
  if (!ticket.line_number && parsedSub.lineNumber) updates.line_number = parsedSub.lineNumber;
  if (!ticket.kilometer && parsedSub.kilometer) updates.kilometer = parsedSub.kilometer;
  const computedLineKm = [
    (updates.line_number || ticket.line_number) && `LK ${updates.line_number || ticket.line_number}`,
    (updates.kilometer || ticket.kilometer) && `km ${updates.kilometer || ticket.kilometer}`
  ].filter(Boolean).join(' ');
  if (computedLineKm && (!ticket.line_km || !ticket.line_km.includes('LK'))) {
    updates.line_km = computedLineKm;
  }
  if (!ticket.branch && parsedSub.branch) updates.branch = parsedSub.branch;
  if (!ticket.traffic_impact && parsedSub.trafficImpact) updates.traffic_impact = parsedSub.trafficImpact;
  if (parsedSub.reporter && (!ticket.reporter || ticket.reporter.includes('@'))) {
    updates.reporter = parsedSub.reporter.slice(0, 150);
  }
  if (parsedSub.contactPerson && (!ticket.contact_person || !ticket.contact_person.includes('tel') && parsedSub.contactPerson.length > ticket.contact_person.length)) {
    updates.contact_person = parsedSub.contactPerson.slice(0, 150);
  }
  if ((!ticket.warranty_basis || ticket.warranty_basis === 'nieustalone') && (contract?.eta_warranty_end || /gwarancj/i.test(rawBody))) {
    updates.warranty_basis = 'w gwarancji ETA';
  }
  if (parsedSub.cleanBody && ticket.description && ticket.description.includes('Informujemy, że administratorem')) {
    updates.description = parsedSub.cleanBody;
  }

  if (Object.keys(updates).length > 0) {
    await ticket.update(updates);
  }

  await matchOrAttachDeviceFromParsedEmail(ticket, parsedSub);

  // Jeśli przypisano kontrakt, a zgłoszenie nie ma jeszcze uruchomionych zegarów SLA, uruchommy je
  const existingTimersCount = await WarrantyTimer.count({ where: { ticket_id: ticket.id } });
  if (existingTimersCount === 0 && contract?.slaRules?.length) {
    const prio = ticket.priority || 'P3';
    for (const rule of contract.slaRules) {
      if (rule.active !== false && (rule.applies_to_priority === 'ALL' || !rule.applies_to_priority || rule.applies_to_priority === prio || rule.priority === prio)) {
        const due = computeDueDate(ticket.received_at || new Date(), rule.duration, rule.unit);
        await WarrantyTimer.create({
          ticket_id: ticket.id,
          sla_rule_id: rule.id,
          party: 'client',
          kind: rule.kind,
          label: rule.label,
          started_at: ticket.received_at || new Date(),
          original_due: due,
          current_due: due,
          status: 'running'
        });
      }
    }
  }

  return ticket;
}

const router = express.Router();
router.use(protect);
router.use(attachRole);

// Automatyczna migracja nowych kolumn oraz uporządkowanie folderów załączników i istniejących maili
let confirmedAtMigrated = false;
router.use(async (req, res, next) => {
  if (!confirmedAtMigrated) {
    confirmedAtMigrated = true;
    const cols = [
      'ALTER TABLE warranty_tickets ADD COLUMN confirmed_at DATETIME NULL AFTER received_at',
      'ALTER TABLE warranty_tickets ADD COLUMN product_id INT NULL AFTER device_id',
      'ALTER TABLE warranty_tickets ADD COLUMN main_issue_id INT NULL AFTER product_id',
      'ALTER TABLE warranty_tickets ADD COLUMN main_issue_number VARCHAR(50) NULL AFTER main_issue_id',
      'ALTER TABLE warranty_timers ADD COLUMN notes TEXT NULL AFTER label',
      'ALTER TABLE warranty_attachments ADD COLUMN folder_name VARCHAR(150) NULL AFTER file_path',
      'ALTER TABLE warranty_attachments ADD COLUMN is_archived BOOLEAN DEFAULT FALSE AFTER description',
      'ALTER TABLE warranty_attachments ADD COLUMN archived_at DATETIME NULL AFTER is_archived',
      'ALTER TABLE warranty_attachments ADD COLUMN archived_by INT NULL AFTER archived_at',
      'ALTER TABLE warranty_attachments ADD COLUMN archive_reason VARCHAR(255) NULL AFTER archived_by',
      'ALTER TABLE warranty_email_syncs ADD COLUMN text_body LONGTEXT NULL AFTER subject',
      'ALTER TABLE warranty_email_syncs ADD COLUMN html_body LONGTEXT NULL AFTER text_body',
      'ALTER TABLE warranty_email_syncs ADD COLUMN error_message TEXT NULL AFTER html_body',
      'ALTER TABLE warranty_email_syncs ADD COLUMN attachments_meta TEXT NULL AFTER error_message',
      'ALTER TABLE warranty_drafts ADD COLUMN attachment_ids TEXT NULL AFTER sent_at'
    ];
    for (const sql of cols) {
      try { await WarrantyTicket.sequelize.query(sql); } catch (_) {}
    }

    // W tle: uporządkowanie płaskich plików do dedykowanych folderów zgłoszeń GW_... oraz wzbogacenie istniejących zgłoszeń e-mail
    (async () => {
      try {
        await seedTemplates();
        const allAtts = await WarrantyAttachment.findAll();
        for (const att of allAtts) {
          if (!att.folder_name && att.ticket_id && att.file_path && fs.existsSync(att.file_path)) {
            const t = await WarrantyTicket.findByPk(att.ticket_id, { attributes: ['id', 'ticket_number'] });
            if (t) {
              const { folderName, folderPath } = ensureTicketUploadFolder(t.ticket_number, t.id);
              const currentDir = path.dirname(path.resolve(att.file_path));
              if (currentDir !== path.resolve(folderPath)) {
                const newFileName = buildSafeTicketFilename(att.original_name || att.file_name);
                const targetPath = path.join(folderPath, newFileName);
                fs.copyFileSync(att.file_path, targetPath);
                try { fs.unlinkSync(att.file_path); } catch (_) {}
                await att.update({ file_path: targetPath, file_name: newFileName, folder_name: folderName });
              } else {
                await att.update({ folder_name: folderName });
              }
            }
          }
        }
        const emailTickets = await WarrantyTicket.findAll({ where: { channel: 'email' } });
        for (const et of emailTickets) {
          if (!et.branch || !et.pkp_unit || !et.contract_id || (et.description && et.description.includes('Informujemy, że administratorem'))) {
            await enrichExistingTicketFromEmail(et);
          }
        }
      } catch (bgErr) {
        console.warn('[Warranty Auto-Migrate] Ostrzeżenie:', bgErr.message);
      }
    })();
  }
  next();
});

// ============================================================================================
// Metadane, słowniki i uprawnienia
// ============================================================================================
router.get('/meta', async (req, res) => {
  try {
    const [contracts, vendors, rawTemplates, usersData] = await Promise.all([
      WarrantyContract.findAll({
        attributes: ['id', 'contract_number', 'task_name', 'construction_number', 'pkp_unit', 'status'],
        order: [['id', 'DESC']]
      }).catch((err) => {
        console.warn('Błąd pobierania kontraktów w /meta:', err.message);
        return [];
      }),
      WarrantyVendor.findAll({
        attributes: ['id', 'name', 'type', 'contact_person', 'email', 'phone', 'service_contact', 'response_due_days', 'is_active'],
        order: [['name', 'ASC']]
      }).catch((err) => {
        console.warn('Błąd pobierania dostawców w /meta:', err.message);
        return [];
      }),
      (async () => {
        try {
          let tpls = await WarrantyTemplate.findAll({ order: [['sort_order', 'ASC']] });
          if (!tpls || tpls.length === 0) {
            await seedTemplates();
            tpls = await WarrantyTemplate.findAll({ order: [['sort_order', 'ASC']] });
          }
          return tpls;
        } catch (err) {
          console.warn('Błąd pobierania szablonów w /meta:', err.message);
          return [];
        }
      })(),
      Promise.all([
        User.findAll({ attributes: ['id', 'username', 'full_name', 'email', 'is_admin'] }),
        WarrantyRole.findAll()
      ]).catch((err) => {
        console.warn('Błąd pobierania użytkowników w /meta:', err.message);
        return [[], []];
      })
    ]);

    const templates = (rawTemplates && rawTemplates.length > 0) ? rawTemplates : DEFAULT_TEMPLATES;
    const [rawUsers, roles] = usersData;
    const roleMap = new Map(roles.map(r => [r.user_id, r.role]));
    const users = rawUsers
      .map(u => {
        const role = (u.is_admin || u.username === 'admin') ? 'administrator' : (roleMap.get(u.id) || 'brak_dostepu');
        const hasAccess = role !== 'brak_dostepu';
        return {
          id: u.id,
          username: u.username,
          full_name: u.full_name,
          email: u.email,
          name: u.full_name || u.username,
          is_admin: u.is_admin,
          role,
          has_access: hasAccess
        };
      })
      .filter(u => u.has_access);

    res.json({
      statuses: STATUSES,
      service_statuses: ['W diagnostyce', 'W realizacji', 'Do weryfikacji'],
      aux_flags: AUX_FLAGS,
      priorities: PRIORITIES,
      liabilities: LIABILITIES,
      failure_causes: FAILURE_CAUSES,
      channels: CHANNELS,
      roles: ROLES,
      timer_kinds: {
        confirmation: 'Potwierdzenie przyjęcia zgłoszenia',
        reaction: 'Czas reakcji / podjęcie działań',
        diagnosis: 'Czas diagnostyki wady',
        repair: 'Czas usunięcia wady (naprawa docelowa)',
        replacement: 'Czas dostarczenia urządzenia zastępczego',
        other: 'Inny termin umowny'
      },
      units: {
        hours: 'godzin',
        days_cal: 'dni kalendarzowych',
        days_work: 'dni roboczych'
      },
      start_events: {
        received: 'Wpływ zgłoszenia (received_at)',
        confirmed: 'Potwierdzenie przyjęcia (confirmed_at)',
        diagnosed: 'Rozstrzygnięcie odpowiedzialności'
      },
      contracts,
      vendors,
      users,
      templates
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ============================================================================================
// Panel bieżącego nadzoru (Dashboard)
// ============================================================================================
router.get('/dashboard', need('view'), async (req, res) => {
  try {
    const now = new Date();
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const in7Days = new Date(Date.now() + 7 * 86400000);
    const in60Days = new Date(Date.now() + 60 * 86400000);

    const [allTickets, closedCount, toCloseCount] = await Promise.all([
      WarrantyTicket.findAll({
        where: { status: { [Op.ne]: 'Zamknięte' } },
        include: [
          { model: WarrantyContract, as: 'contract', attributes: ['id', 'contract_number', 'task_name'] },
          { model: WarrantyDevice, as: 'primaryDevice', attributes: ['id', 'name', 'serial_number'] },
          { model: User, as: 'owner', attributes: ['id', 'username', 'full_name'] },
          { model: User, as: 'coordinator', attributes: ['id', 'username', 'full_name'] },
          { model: WarrantyTimer, as: 'timers', separate: true }
        ]
      }),
      WarrantyTicket.count({ where: { status: 'Zamknięte' } }),
      WarrantyTicket.count({ where: { status: 'Do zamknięcia' } })
    ]);

    let openCount = allTickets.length;
    let newCount = 0;
    let unassignedCount = 0;
    let criticalCount = 0;
    let overdueCount = 0;
    let dueSoonCount = 0;
    let waitingVendorCount = 0;
    let mineCount = 0;

    const byStatus = {};
    for (const s of STATUSES) byStatus[s] = 0;
    byStatus['Zamknięte'] = closedCount;

    const todayItems = [];
    const deadlines = [];

    for (const t of allTickets) {
      if (byStatus[t.status] !== undefined) byStatus[t.status]++;
      if (t.status === 'Nowe') newCount++;
      if (!t.owner_id && !(t.owner_ids || []).length) unassignedCount++;
      if (t.priority === 'P1') criticalCount++;
      if (t.owner_id === req.user.id || (t.owner_ids || []).includes(req.user.id) || t.coordinator_id === req.user.id || (t.coordinator_ids || []).includes(req.user.id)) mineCount++;

      const flags = Array.isArray(t.flags) ? t.flags : [];
      if (flags.includes('Oczekiwanie na producenta')) waitingVendorCount++;

      const isOverdue = t.sla_breached || (t.next_action_due && new Date(t.next_action_due) < now);
      if (isOverdue) overdueCount++;

      const reasons = [];
      if (t.priority === 'P1') reasons.push('Krytyczne P1');
      if (isOverdue) reasons.push('Przekroczony termin');
      if (t.next_action_due && new Date(t.next_action_due) <= todayEnd) reasons.push('Działanie na dziś');
      if (!t.owner_id) reasons.push('Wymaga przydziału');

      if (reasons.length > 0) {
        todayItems.push({
          id: t.id,
          ticket_number: t.ticket_number,
          priority: t.priority,
          status: t.status,
          title: t.description ? t.description.slice(0, 120) : '',
          location_text: t.station_location || t.contract?.task_name || '',
          aux_flags: flags,
          reasons,
          owner: t.owner?.full_name || t.owner?.username || null,
          next_action: t.next_action,
          next_action_due: t.next_action_due,
          overdue: isOverdue
        });
      }

      if (t.timers) {
        for (const tm of t.timers) {
          if (tm.status === 'running') {
            const due = new Date(tm.current_due);
            if (due <= in7Days) {
              if (due <= new Date(Date.now() + 3 * 86400000)) dueSoonCount++;
              deadlines.push({
                ticket_id: t.id,
                ticket_number: t.ticket_number,
                label: tm.label,
                type: tm.kind,
                party: tm.kind.startsWith('vendor') ? 'vendor' : 'plk',
                due_at: tm.current_due,
                overdue: due < now
              });
            }
          }
        }
      }
    }

    deadlines.sort((a, b) => new Date(a.due_at) - new Date(b.due_at));

    let warrantyEnding = [];
    try {
      warrantyEnding = await WarrantyContract.findAll({
        where: {
          status: 'aktywny',
          eta_warranty_end: {
            [Op.gte]: now,
            [Op.lte]: in60Days
          }
        },
        attributes: ['id', 'contract_number', 'task_name', 'eta_warranty_end'],
        limit: 10
      });
    } catch (e) {}

    res.json({
      counters: {
        open: openCount,
        new: newCount,
        unassigned: unassignedCount,
        critical: criticalCount,
        overdue: overdueCount,
        due_soon: dueSoonCount,
        waiting_vendor: waitingVendorCount,
        to_close: toCloseCount,
        mine: mineCount
      },
      today: todayItems,
      deadlines: deadlines.slice(0, 15),
      by_status: byStatus,
      warranty_ending: warrantyEnding
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.get('/me', async (req, res) => {
  const role = req.wRole;
  const isBlocked = !role || role === 'brak_dostepu';
  res.json({
    id: req.user?.id,
    username: req.user?.username,
    full_name: req.user?.full_name,
    email: req.user?.email,
    is_admin: Boolean(req.user?.is_admin),
    user: req.user,
    role: role || 'brak_dostepu',
    role_label: ROLES[role] || (isBlocked ? 'Brak dostępu (zablokowany)' : 'Brak roli'),
    blocked: isBlocked,
    has_access: !isBlocked,
    perms: Object.keys(PERMS).reduce((acc, k) => {
      acc[k] = !isBlocked && (PERMS[k] || []).includes(role);
      return acc;
    }, {})
  });
});

// ============================================================================================
// Zgłoszenia (Tickets) - Rejestr, Filtry, CRUD
// ============================================================================================
router.get('/tickets', need('view'), async (req, res) => {
  try {
    const {
      q, search, status, priority, flag, liability, contract_id, contract, vendor_id, owner_id,
      unit, line, km, kilometer, location, station, branch, date_from, date_to, open, overdue, mine, device_id,
      sla_breached, sla_warning, ids
    } = req.query;

    const where = {};
    if (ids) {
      const idList = String(ids).split(',').map(Number).filter(Boolean);
      if (idList.length > 0) {
        where.id = { [Op.in]: idList };
      }
    }

    if (status) where.status = status;
    else if (open === '1' || open === 'true') where.status = { [Op.ne]: 'Zamknięte' };

    if (priority) where.priority = priority;
    if (liability) where.liability = liability;
    if (contract_id) where.contract_id = contract_id;
    if (vendor_id) where.vendor_id = vendor_id;

    if (owner_id === 'none') {
      where.owner_id = null;
    }

    if (unit) where.pkp_unit = { [Op.like]: `%${unit}%` };
    if (branch) where.branch = { [Op.like]: `%${branch}%` };
    if (line) {
      where[Op.and] = [
        ...(where[Op.and] || []),
        {
          [Op.or]: [
            { location_text: { [Op.like]: `%${line}%` } },
            { station_location: { [Op.like]: `%${line}%` } },
            { line_number: { [Op.like]: `%${line}%` } },
            { line_km: { [Op.like]: `%${line}%` } },
            { kilometer: { [Op.like]: `%${line}%` } },
            { station: { [Op.like]: `%${line}%` } }
          ]
        }
      ];
    }

    const kmFilter = (km || kilometer || '').trim();
    if (kmFilter) {
      where[Op.and] = [
        ...(where[Op.and] || []),
        {
          [Op.or]: [
            { line_km: { [Op.like]: `%${kmFilter}%` } },
            { kilometer: { [Op.like]: `%${kmFilter}%` } },
            { location_text: { [Op.like]: `%${kmFilter}%` } },
            { station_location: { [Op.like]: `%${kmFilter}%` } }
          ]
        }
      ];
    }

    const locFilter = (location || station || '').trim();
    if (locFilter) {
      where[Op.and] = [
        ...(where[Op.and] || []),
        {
          [Op.or]: [
            { location_text: { [Op.like]: `%${locFilter}%` } },
            { station_location: { [Op.like]: `%${locFilter}%` } },
            { station: { [Op.like]: `%${locFilter}%` } },
            { line_number: { [Op.like]: `%${locFilter}%` } },
            { line_km: { [Op.like]: `%${locFilter}%` } }
          ]
        }
      ];
    }

    if (date_from || date_to) {
      where.received_at = {};
      if (date_from) where.received_at[Op.gte] = new Date(`${date_from}T00:00:00`);
      if (date_to) where.received_at[Op.lte] = new Date(`${date_to}T23:59:59`);
    }

    if (sla_breached === 'true') where.sla_breached = true;
    if (sla_warning === 'true') where.sla_warning = true;

    const queryText = (q || search || '').trim();
    let matchedEventTicketIds = new Set();
    if (queryText) {
      try {
        const matchingEvents = await WarrantyEvent.findAll({
          attributes: ['ticket_id'],
          where: {
            [Op.or]: [
              { title: { [Op.like]: `%${queryText}%` } },
              { details: { [Op.like]: `%${queryText}%` } }
            ]
          }
        });
        matchingEvents.forEach((ev) => {
          if (ev.ticket_id) matchedEventTicketIds.add(Number(ev.ticket_id));
        });
      } catch (_) {}
    }

    const rows = await WarrantyTicket.findAll({
      where,
      include: [
        { model: WarrantyContract, as: 'contract', attributes: ['id', 'contract_number', 'task_name', 'construction_number'] },
        { model: WarrantyDevice, as: 'primaryDevice' },
        { model: WarrantyTicketDevice, as: 'ticketDevices', separate: true, include: [{ model: WarrantyDevice, as: 'device' }] },
        { model: WarrantyVendor, as: 'vendor', attributes: ['id', 'name', 'email', 'phone'] },
        { model: User, as: 'owner', attributes: ['id', 'username', 'full_name'] },
        { model: User, as: 'coordinator', attributes: ['id', 'username', 'full_name'] },
        { model: WarrantyTimer, as: 'timers', separate: true }
      ],
      order: [['id', 'DESC']]
    });

    const now = new Date();
    let enriched = rows.map(row => {
      const t = row.toJSON();
      const devMap = new Map();
      if (t.primaryDevice) devMap.set(t.primaryDevice.id, t.primaryDevice);
      if (Array.isArray(t.ticketDevices)) {
        t.ticketDevices.forEach(td => {
          if (td.device) devMap.set(td.device.id, td.device);
        });
      }
      t.devices = Array.from(devMap.values());
      t.flags = Array.isArray(t.flags) ? t.flags : [];
      t.aux_flags = t.flags;
      t.location_text = t.location_text || t.station_location || '';
      t.is_open = t.status !== 'Zamknięte';

      const runningTimers = (t.timers || [])
        .filter(tm => tm.status === 'running')
        .sort((a, b) => new Date(a.current_due) - new Date(b.current_due));

      const hasBreachedTimer = runningTimers.some(tm => new Date(tm.current_due) < now);
      const isActionOverdue = t.next_action_due && new Date(t.next_action_due) < now;
      t.overdue = t.is_open && Boolean(t.sla_breached || hasBreachedTimer || isActionOverdue);

      if (runningTimers.length > 0) {
        t.next_deadline = {
          label: runningTimers[0].label,
          due_at: runningTimers[0].current_due,
          party: runningTimers[0].party || 'client'
        };
      } else if (t.next_action_due) {
        t.next_deadline = {
          label: t.next_action || 'Następne działanie',
          due_at: t.next_action_due,
          party: 'client'
        };
      } else {
        t.next_deadline = null;
      }

      return t;
    });

    // Filtr "Tylko przypisane do mnie" (mine=1) lub konkretny owner_id (obsługuje również multi-owner owner_ids i coordinator_ids)
    if (mine === '1' || mine === 'true') {
      const myId = Number(req.user.id);
      enriched = enriched.filter((t) => {
        const oIds = Array.isArray(t.owner_ids) ? t.owner_ids.map(Number) : [];
        const cIds = Array.isArray(t.coordinator_ids) ? t.coordinator_ids.map(Number) : [];
        return (
          Number(t.owner_id) === myId ||
          oIds.includes(myId) ||
          Number(t.coordinator_id) === myId ||
          cIds.includes(myId) ||
          Number(t.executor_id) === myId ||
          Number(t.next_action_assignee_id) === myId
        );
      });
    } else if (owner_id && owner_id !== 'none') {
      const targetUid = Number(owner_id);
      enriched = enriched.filter((t) => {
        const oIds = Array.isArray(t.owner_ids) ? t.owner_ids.map(Number) : [];
        const cIds = Array.isArray(t.coordinator_ids) ? t.coordinator_ids.map(Number) : [];
        return (
          Number(t.owner_id) === targetUid ||
          oIds.includes(targetUid) ||
          Number(t.coordinator_id) === targetUid ||
          cIds.includes(targetUid)
        );
      });
    }

    // Rozszerzona wyszukiwarka pełnotekstowa (nr GW, nr umowy, obiekt, opis, nr seryjny urządzenia, producent, treść korespondencji/zdarzeń)
    if (queryText) {
      const qLower = queryText.toLowerCase();
      enriched = enriched.filter((t) => {
        if (matchedEventTicketIds.has(Number(t.id))) return true;
        const fields = [
          t.ticket_number,
          t.title,
          t.client_reference,
          t.reporter,
          t.contact_person,
          t.description,
          t.station_location,
          t.location_text,
          t.station,
          t.line_km,
          t.kilometer,
          t.line_number,
          t.pkp_unit,
          t.branch,
          t.traffic_impact,
          t.failure_cause,
          t.protocol_number,
          t.contract?.contract_number,
          t.contract?.task_name,
          t.contract?.construction_number,
          t.vendor?.name,
          t.owner?.full_name,
          t.owner?.username,
          ...(t.devices || []).flatMap((d) => [d?.name, d?.serial_number, d?.model, d?.type, d?.marker, d?.location, d?.order_number])
        ];
        return fields.some((val) => val && String(val).toLowerCase().includes(qLower));
      });
    }

    if (flag) {
      enriched = enriched.filter(t => t.aux_flags.includes(flag));
    }
    if (overdue === '1' || overdue === 'true') {
      enriched = enriched.filter(t => t.overdue);
    }
    if (device_id) {
      const dId = Number(device_id);
      enriched = enriched.filter(t => t.device_id === dId || t.devices.some(d => d.id === dId));
    }

    res.json(enriched);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.get('/tickets/:id', need('view'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id, {
      include: [
        { model: WarrantyContract, as: 'contract', include: [{ model: WarrantySlaRule, as: 'slaRules', separate: true }] },
        { model: WarrantyDevice, as: 'primaryDevice', include: [{ model: WarrantyVendor, as: 'vendor' }] },
        { model: WarrantyTicketDevice, as: 'ticketDevices', separate: true, include: [{ model: WarrantyDevice, as: 'device' }] },
        { model: WarrantyVendor, as: 'vendor' },
        { model: User, as: 'owner', attributes: ['id', 'username', 'full_name', 'email'] },
        { model: User, as: 'coordinator', attributes: ['id', 'username', 'full_name', 'email'] },
        { model: User, as: 'executor', attributes: ['id', 'username', 'full_name', 'email'] },
        { model: User, as: 'nextActionAssignee', attributes: ['id', 'username', 'full_name'] },
        { model: User, as: 'closedByUser', attributes: ['id', 'username', 'full_name'] },
        { model: WarrantyEvent, as: 'events', separate: true, include: [{ model: User, as: 'author', attributes: ['id', 'username', 'full_name'] }] },
        { model: WarrantyTask, as: 'tasks', separate: true, include: [{ model: User, as: 'assignee', attributes: ['id', 'username', 'full_name'] }, { model: WarrantyVendor, as: 'vendor' }] },
        { model: WarrantyAttachment, as: 'attachments', separate: true, include: [{ model: User, as: 'uploader', attributes: ['id', 'username', 'full_name'] }] },
        { model: WarrantyTimer, as: 'timers', separate: true, include: [{ model: WarrantyTimerChange, as: 'changes', separate: true, include: [{ model: User, as: 'author', attributes: ['id', 'username', 'full_name'] }] }] },
        { model: WarrantyDraft, as: 'drafts', separate: true },
        { model: WarrantyAudit, as: 'audit', separate: true, include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name'] }] },
        { model: WarrantyComponentSwap, as: 'componentSwaps', separate: true, include: [{ model: User, as: 'swapper', attributes: ['id', 'username', 'full_name'] }] }
      ]
    });
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });
    
    const json = ticket.toJSON();
    const devMap = new Map();
    if (json.primaryDevice) devMap.set(json.primaryDevice.id, json.primaryDevice);
    if (Array.isArray(json.ticketDevices)) {
      json.ticketDevices.forEach(td => {
        if (td.device) devMap.set(td.device.id, td.device);
      });
    }
    json.devices = Array.from(devMap.values());
    json.component_swaps = (json.componentSwaps || []).sort((a, b) => new Date(b.swapped_at || b.created_at) - new Date(a.swapped_at || a.created_at));
    json.flags = Array.isArray(json.flags) ? json.flags : [];
    json.aux_flags = json.flags;
    json.location_text = json.location_text || json.station_location || '';
    json.reopened_count = json.reopen_count || 0;
    json.liability_approved_at = json.liability_decided_at;
    json.resolution_type = json.resolution_type || json.close_reason || '';
    json.events = json.events || [];
    json.tasks = json.tasks || [];
    json.timers = (json.timers || []).map(tm => ({
      ...tm,
      party: tm.party || (String(tm.kind || '').startsWith('vendor') ? 'vendor' : 'client'),
      due_at: tm.current_due,
      original_due_at: tm.original_due
    }));
    json.attachments = json.attachments || [];
    json.drafts = json.drafts || [];
    json.audit = json.audit || [];

    // Pobierz równolegle właścicieli, koordynatorów, produkt z głównego Dashboardu oraz usterkę (Issue)
    const ownerIdsArr = Array.isArray(json.owner_ids) ? json.owner_ids.map(Number).filter(Boolean) : [];
    const coordIdsArr = Array.isArray(json.coordinator_ids) ? json.coordinator_ids.map(Number).filter(Boolean) : [];
    const linkedProdId = json.product_id || json.primaryDevice?.product_id || null;

    const [ownersRes, coordsRes, linkedProdRes, mainIssueRes] = await Promise.all([
      ownerIdsArr.length > 0
        ? User.findAll({ where: { id: ownerIdsArr }, attributes: ['id', 'username', 'full_name', 'email'] }).catch(() => null)
        : Promise.resolve(null),
      coordIdsArr.length > 0
        ? User.findAll({ where: { id: coordIdsArr }, attributes: ['id', 'username', 'full_name', 'email'] }).catch(() => null)
        : Promise.resolve(null),
      linkedProdId ? MainProduct.findByPk(linkedProdId).catch(() => null) : Promise.resolve(null),
      json.main_issue_id ? MainIssue.findByPk(json.main_issue_id).catch(() => null) : Promise.resolve(null)
    ]);

    json.owners = ownersRes || (json.owner ? [json.owner] : []);
    json.coordinators = coordsRes || (json.coordinator ? [json.coordinator] : []);
    if (linkedProdRes) json.linked_product = linkedProdRes.toJSON();
    if (mainIssueRes) json.main_issue = mainIssueRes.toJSON();

    res.json(json);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Rejestracja nowego zgłoszenia
router.post('/tickets', need('ticket_write'), async (req, res) => {
  try {
    const {
      contract_id, device_id, device_ids = [], vendor_id,
      received_at, occurred_at, channel, client_reference,
      reporter, contact_person, pkp_unit,
      title, description,
      station_location, location_text, line_km, line_number, kilometer, station,
      branch, traffic_impact,
      owner_id, executor_id, priority = 'P3',
      next_action, next_action_due, next_action_assignee_id
    } = req.body;

    const isCritical = priority === 'P1';
    const finalDesc = (description || title || (isCritical ? 'Awaria krytyczna P1 - w trakcie uzupełniania danych' : '')).trim();
    if (!finalDesc) {
      return res.status(400).json({ message: 'Podaj tytuł lub opis zgłoszenia.' });
    }

    let constructionNumber = 'MAIN';
    let contract = null;
    if (contract_id) {
      contract = await WarrantyContract.findByPk(contract_id, { include: [{ model: WarrantySlaRule, as: 'slaRules' }] });
      if (contract?.construction_number) constructionNumber = contract.construction_number;
    }

    let warrantyBasis = 'nieustalone';
    if (contract?.eta_warranty_end) {
      warrantyBasis = new Date(contract.eta_warranty_end) >= new Date() ? 'w gwarancji ETA' : 'po gwarancji';
    }

    const { number, year, seq } = await generateTicketNumber(constructionNumber);
    const locCombined = location_text || station_location || station || null;
    const lkCombined = line_km || [line_number && `LK ${line_number}`, kilometer && `km ${kilometer}`].filter(Boolean).join(' ') || null;

    const ticket = await WarrantyTicket.create({
      ticket_number: number,
      year,
      seq_in_year: seq,
      contract_id: contract_id || null,
      device_id: device_id || (device_ids[0] || null),
      vendor_id: vendor_id || null,
      title: title || finalDesc.slice(0, 140),
      received_at: received_at ? new Date(received_at) : new Date(),
      occurred_at: occurred_at ? new Date(occurred_at) : null,
      channel: channel || 'email',
      client_reference: client_reference || reporter || null,
      reporter: reporter || null,
      contact_person: contact_person || null,
      pkp_unit: pkp_unit || contract?.pkp_unit || null,
      description: finalDesc,
      station_location: locCombined,
      location_text: locCombined,
      line_km: lkCombined,
      line_number: line_number || null,
      kilometer: kilometer || null,
      station: station || null,
      branch: branch || null,
      traffic_impact: traffic_impact || null,
      warranty_basis: warrantyBasis,
      owner_id: owner_id !== undefined && owner_id !== '' ? owner_id : req.user.id,
      executor_id: executor_id || null,
      priority,
      status: isCritical ? 'W diagnostyce' : 'Nowe',
      next_action: next_action || (isCritical ? 'Pilna diagnostyka i kontakt z PKP PLK' : 'Kwalifikacja zgłoszenia'),
      next_action_due: next_action_due ? new Date(next_action_due) : new Date(Date.now() + (isCritical ? 4 : 24) * 3600000),
      next_action_assignee_id: next_action_assignee_id || owner_id || req.user.id
    });

    if (Array.isArray(device_ids) && device_ids.length > 0) {
      for (const dId of device_ids) {
        await WarrantyTicketDevice.create({ ticket_id: ticket.id, device_id: dId });
      }
    }

    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'created',
      title: 'Zarejestrowano zgłoszenie w systemie',
      details: `Kanał wpływu: ${channel || 'email'}, Zgłaszający: ${reporter || client_reference || 'brak'}, Priorytet: ${priority}`,
      author_id: req.user.id,
      audience: 'internal'
    });

    if (contract?.slaRules?.length) {
      const now = ticket.received_at;
      for (const rule of contract.slaRules) {
        const rulePrio = rule.priority || rule.applies_to_priority || 'ALL';
        const startEvent = rule.start_event || 'received';
        if (rule.active !== false && startEvent === 'received' && (rulePrio === 'ALL' || !rulePrio || rulePrio === priority)) {
          const due = computeDueDate(now, rule.duration, rule.unit);
          await WarrantyTimer.create({
            ticket_id: ticket.id,
            sla_rule_id: rule.id,
            party: 'client',
            kind: rule.kind,
            label: rule.label,
            started_at: now,
            original_due: due,
            current_due: due,
            status: 'running'
          });
        }
      }
    }

    await logAudit({
      ticketId: ticket.id,
      userId: req.user.id,
      action: 'ticket_created',
      entity: 'WarrantyTicket',
      entityId: ticket.id,
      details: { ticket_number: number, priority, title: ticket.title },
      ip: req.ip
    });

    res.status(201).json(ticket);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Zmiana statusu (z bramkami walidacyjnymi zgodnymi z prospektem funkcjonalnym)
router.post('/tickets/:id/status', async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id);
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    const { status, comment, note, next_action, next_action_due, owner_id, verification_result, repair_date } = req.body;
    const statusNote = note || comment || null;

    if (!STATUSES.includes(status)) {
      return res.status(400).json({ message: 'Nieprawidłowy status: ' + status });
    }

    if (req.wRole === 'serwisant' && !['W diagnostyce', 'W realizacji', 'Do weryfikacji'].includes(status)) {
      return res.status(403).json({ message: 'Serwisant może przełączać sprawę wyłącznie między: W diagnostyce, W realizacji, Do weryfikacji.' });
    }
    if (status === 'Zamknięte' && !can(req.wRole, 'close')) {
      return res.status(403).json({ message: 'Brak uprawnień do formalnego zamknięcia sprawy (wymagana rola Koordynator/Kierownik/Admin).' });
    }

    const isBackwards = STATUSES.indexOf(status) < STATUSES.indexOf(ticket.status);
    if (isBackwards && (!statusNote || !statusNote.trim())) {
      return res.status(400).json({ message: 'Cofnięcie statusu wymaga podania uzasadnienia w notatce.' });
    }

    const effectiveOwner = owner_id !== undefined ? owner_id : ticket.owner_id;
    const effectiveAction = next_action !== undefined ? next_action : ticket.next_action;
    const effectiveDue = next_action_due !== undefined ? next_action_due : ticket.next_action_due;

    // Reguła z prospektu: każda otwarta sprawa ma właściciela, następne działanie i termin (brak danych nie blokuje P1!)
    if (ticket.priority !== 'P1' && status !== 'Nowe' && status !== 'Zamknięte') {
      if (!effectiveOwner) {
        return res.status(400).json({ message: 'Każda otwarta sprawa musi mieć przypisanego właściciela.' });
      }
      if (!effectiveAction || !String(effectiveAction).trim()) {
        return res.status(400).json({ message: 'Podaj następne wymagane działanie w sprawie.' });
      }
      if (!effectiveDue) {
        return res.status(400).json({ message: 'Podaj termin następnego wymaganego działania.' });
      }
    }

    if (status === 'Do zamknięcia' && !verification_result && !ticket.verification_result) {
      return res.status(400).json({ message: 'Przed przekazaniem sprawy "Do zamknięcia" wymagane jest wpisanie wyniku weryfikacji naprawy.' });
    }

    const oldStatus = ticket.status;
    const oldOwner = ticket.owner_id;
    ticket.status = status;
    if (owner_id !== undefined) ticket.owner_id = owner_id ? Number(owner_id) : null;
    if (next_action !== undefined) ticket.next_action = next_action;
    if (next_action_due !== undefined) ticket.next_action_due = next_action_due ? new Date(next_action_due) : null;
    if (verification_result !== undefined) ticket.verification_result = verification_result;
    if (repair_date !== undefined && repair_date) ticket.repair_date = new Date(repair_date);
    else if (status === 'Do weryfikacji' && !ticket.repair_date) ticket.repair_date = new Date();

    await ticket.save();

    let ownerName = null;
    if (ticket.owner_id) {
      try {
        const ou = await User.findByPk(ticket.owner_id, { attributes: ['id', 'username', 'full_name'] });
        if (ou) ownerName = ou.full_name || ou.username;
      } catch (_) {}
    }

    const detailParts = [];
    if (statusNote) detailParts.push(statusNote);
    if (verification_result) detailParts.push(`Wynik weryfikacji: ${verification_result}`);
    if (owner_id !== undefined) detailParts.push(`Właściciel sprawy: ${ownerName || 'brak'}`);
    if (next_action) detailParts.push(`Następne działanie: ${next_action}`);

    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'status_change',
      title: `Zmiana statusu: ${oldStatus} ➔ ${status}`,
      details: detailParts.length ? detailParts.join('\n') : null,
      author_id: req.user.id,
      audience: 'internal'
    });

    // Jeśli w oknie zmiany statusu zmieniono lub wskazano właściciela sprawy, dodajemy również czytelny wpis przydziału w historii
    if (owner_id !== undefined && String(oldOwner || '') !== String(ticket.owner_id || '')) {
      let oldOwnerName = 'brak';
      if (oldOwner) {
        try {
          const prevU = await User.findByPk(oldOwner, { attributes: ['id', 'username', 'full_name'] });
          if (prevU) oldOwnerName = prevU.full_name || prevU.username;
        } catch (_) {}
      }
      await WarrantyEvent.create({
        ticket_id: ticket.id,
        kind: 'assignment_change',
        title: 'Zmiana przydziału / właściciela sprawy',
        details: `Właściciel sprawy: ${oldOwnerName} ➔ ${ownerName || 'brak'} (Priorytet: ${ticket.priority})`,
        author_id: req.user.id,
        audience: 'internal'
      });
      await logAudit({
        ticketId: ticket.id,
        userId: req.user.id,
        action: 'owner_assigned',
        entity: 'WarrantyTicket',
        entityId: ticket.id,
        details: { owner: { from: oldOwnerName, to: ownerName || 'brak' } },
        ip: req.ip
      });
    }

    await logAudit({
      ticketId: ticket.id,
      userId: req.user.id,
      action: 'status_changed',
      entity: 'WarrantyTicket',
      entityId: ticket.id,
      details: {
        status: { from: oldStatus, to: status },
        ...(owner_id !== undefined ? { owner: ownerName || 'brak' } : {}),
        note: statusNote
      },
      ip: req.ip
    });

    res.json(ticket);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Zmiana właścicieli / koordynatorów / priorytetu
router.post('/tickets/:id/assign', need('ticket_manage'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id);
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    const oldOwner = ticket.owner_id;
    const { owner_id, owner_ids, coordinator_id, coordinator_ids, executor_id, priority, next_action, next_action_due } = req.body;

    if (owner_ids !== undefined) {
      const arr = Array.isArray(owner_ids) ? owner_ids.map(Number).filter(Boolean) : [];
      ticket.owner_ids = arr;
      ticket.owner_id = arr[0] || (owner_id ? Number(owner_id) : null);
    } else if (owner_id !== undefined) {
      ticket.owner_id = owner_id ? Number(owner_id) : null;
      ticket.owner_ids = ticket.owner_id ? [ticket.owner_id] : [];
    }

    if (coordinator_ids !== undefined) {
      const arrC = Array.isArray(coordinator_ids) ? coordinator_ids.map(Number).filter(Boolean) : [];
      ticket.coordinator_ids = arrC;
      ticket.coordinator_id = arrC[0] || (coordinator_id ? Number(coordinator_id) : null);
    } else if (coordinator_id !== undefined) {
      ticket.coordinator_id = coordinator_id ? Number(coordinator_id) : null;
      ticket.coordinator_ids = ticket.coordinator_id ? [ticket.coordinator_id] : [];
    }

    if (executor_id !== undefined) ticket.executor_id = executor_id ? Number(executor_id) : null;
    if (priority && PRIORITIES[priority]) ticket.priority = priority;
    if (next_action !== undefined) ticket.next_action = next_action;
    if (next_action_due !== undefined) ticket.next_action_due = next_action_due ? new Date(next_action_due) : null;
    await ticket.save();

    let ownersStr = 'brak';
    let coordsStr = 'brak';
    try {
      const ownerIdsArr = Array.isArray(ticket.owner_ids) ? ticket.owner_ids : (ticket.owner_id ? [ticket.owner_id] : []);
      if (ownerIdsArr.length > 0) {
        const uList = await User.findAll({ where: { id: ownerIdsArr }, attributes: ['id', 'username', 'full_name'] });
        ownersStr = uList.map((u) => u.full_name || u.username).join(', ');
      }
      const coordIdsArr = Array.isArray(ticket.coordinator_ids) ? ticket.coordinator_ids : (ticket.coordinator_id ? [ticket.coordinator_id] : []);
      if (coordIdsArr.length > 0) {
        const cList = await User.findAll({ where: { id: coordIdsArr }, attributes: ['id', 'username', 'full_name'] });
        coordsStr = cList.map((u) => u.full_name || u.username).join(', ');
      }
    } catch (_) {}

    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'assignment_change',
      title: 'Zmiana przydziału / właścicieli i koordynatorów sprawy',
      details: `Właściciel(e): ${ownersStr} · Koordynator(zy): ${coordsStr} · Priorytet: ${ticket.priority}`,
      author_id: req.user.id,
      audience: 'internal'
    });

    await logAudit({
      ticketId: ticket.id,
      userId: req.user.id,
      action: 'owner_assigned',
      entity: 'WarrantyTicket',
      entityId: ticket.id,
      details: { owners: ownersStr, coordinators: coordsStr },
      ip: req.ip
    });

    try {
      const recipients = getTicketRecipientIds(ticket).filter((uid) => uid !== Number(req.user.id));
      if (recipients.length > 0) {
        await notifyWarrantyUsers({
          userIds: recipients,
          title: `Przydzielono sprawę ${ticket.ticket_number} (${ticket.priority})`,
          message: `Zostałeś przypisany do zgłoszenia gwarancyjnego ${ticket.ticket_number}: "${ticket.title || ''}". Właściciel(e): ${ownersStr}.${ticket.next_action ? ` Następne działanie: ${ticket.next_action}.` : ''}`,
          type: ticket.priority === 'P1' ? 'warning' : 'info',
          ticketId: ticket.id,
          dedupeHours: 1
        });
      }
    } catch (_) {}

    res.json(ticket);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Potwierdzenie przyjęcia zgłoszenia klientowi
router.post('/tickets/:id/confirm', need('ticket_write'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id, {
      include: [{ model: WarrantyContract, as: 'contract', include: [{ model: WarrantySlaRule, as: 'slaRules' }] }]
    });
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    ticket.confirmed_at = new Date();
    if (ticket.status === 'Nowe') {
      ticket.status = 'Przyjęte';
    }
    await ticket.save();

    // Zamknij zegar SLA potwierdzenia jeśli biegnie
    try {
      const timers = await WarrantyTimer.findAll({
        where: { ticket_id: ticket.id, kind: 'confirmation', status: 'running' }
      });
      for (const tm of timers) {
        tm.status = 'completed';
        tm.completed_at = new Date();
        await tm.save();
      }
    } catch (tmErr) {
      console.warn('Nie udało się zamknąć zegara potwierdzenia:', tmErr.message);
    }

    // Uruchom zegary SLA startujące od momentu potwierdzenia (confirmed)
    if (ticket.contract?.slaRules?.length) {
      for (const rule of ticket.contract.slaRules) {
        const rulePrio = rule.priority || rule.applies_to_priority || 'ALL';
        if (rule.active !== false && rule.start_event === 'confirmed' && (rulePrio === 'ALL' || !rulePrio || rulePrio === ticket.priority)) {
          const due = computeDueDate(ticket.confirmed_at, rule.duration, rule.unit);
          await WarrantyTimer.create({
            ticket_id: ticket.id,
            sla_rule_id: rule.id,
            party: 'client',
            kind: rule.kind,
            label: rule.label,
            started_at: ticket.confirmed_at,
            original_due: due,
            current_due: due,
            status: 'running'
          });
        }
      }
    }

    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'confirmation',
      title: 'Potwierdzono przyjęcie zgłoszenia klientowi',
      details: `Potwierdzenie przyjęcia zarejestrowane w systemie (${new Date().toLocaleString('pl-PL')}).`,
      author_id: req.user.id,
      audience: 'client'
    });

    const json = ticket.toJSON();
    json.confirmed_at = ticket.confirmed_at || new Date();
    res.json(json);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Aktualizacja danych zgłoszenia (Edycja) - z pełnym audytem zmian (kto, co, kiedy)
router.put('/tickets/:id', need('ticket_write'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id);
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    const b = req.body;
    const changes = {};
    const setField = (col, val) => {
      const oldVal = ticket[col];
      if (val !== undefined && String(oldVal ?? '') !== String(val ?? '')) {
        changes[col] = { from: oldVal ?? null, to: val ?? null };
        ticket[col] = val;
      }
    };

    if (b.owner_ids !== undefined) {
      const arr = Array.isArray(b.owner_ids) ? b.owner_ids.map(Number).filter(Boolean) : [];
      setField('owner_ids', arr);
      if (b.owner_id === undefined) setField('owner_id', arr[0] || null);
    }
    if (b.owner_id !== undefined) setField('owner_id', b.owner_id ? Number(b.owner_id) : null);

    if (b.coordinator_ids !== undefined) {
      const arrC = Array.isArray(b.coordinator_ids) ? b.coordinator_ids.map(Number).filter(Boolean) : [];
      setField('coordinator_ids', arrC);
      if (b.coordinator_id === undefined) setField('coordinator_id', arrC[0] || null);
    }
    if (b.coordinator_id !== undefined) setField('coordinator_id', b.coordinator_id ? Number(b.coordinator_id) : null);

    if (b.title !== undefined) setField('title', b.title);
    if (b.description !== undefined) setField('description', b.description);
    if (b.priority !== undefined && PRIORITIES[b.priority]) setField('priority', b.priority);
    if (b.channel !== undefined) setField('channel', b.channel);
    if (b.contract_id !== undefined) setField('contract_id', b.contract_id ? Number(b.contract_id) : null);
    if (b.device_id !== undefined) setField('device_id', b.device_id ? Number(b.device_id) : null);
    if (b.vendor_id !== undefined) setField('vendor_id', b.vendor_id ? Number(b.vendor_id) : null);
    if (b.reporter !== undefined) setField('reporter', b.reporter || null);
    if (b.contact_person !== undefined) setField('contact_person', b.contact_person || null);
    if (b.client_reference !== undefined) setField('client_reference', b.client_reference || null);
    if (b.pkp_unit !== undefined) setField('pkp_unit', b.pkp_unit || null);
    if (b.location_text !== undefined) {
      setField('location_text', b.location_text || null);
      ticket.station_location = b.location_text || ticket.station_location;
    }
    if (b.station_location !== undefined) setField('station_location', b.station_location || null);
    if (b.line_number !== undefined) setField('line_number', b.line_number || null);
    if (b.kilometer !== undefined) setField('kilometer', b.kilometer || null);
    if (b.station !== undefined) setField('station', b.station || null);
    if (b.line_number !== undefined || b.kilometer !== undefined || b.line_km !== undefined) {
      const parts = [ticket.line_number && `LK ${ticket.line_number}`, ticket.kilometer && `km ${ticket.kilometer}`].filter(Boolean).join(' ');
      ticket.line_km = b.line_km || parts || ticket.line_km;
    }
    if (b.branch !== undefined) setField('branch', b.branch || null);
    if (b.traffic_impact !== undefined) setField('traffic_impact', b.traffic_impact || null);
    if (b.occurred_at !== undefined) setField('occurred_at', b.occurred_at ? new Date(b.occurred_at) : null);
    if (b.next_action !== undefined) setField('next_action', b.next_action || null);
    if (b.next_action_due !== undefined) setField('next_action_due', b.next_action_due ? new Date(b.next_action_due) : null);
    if (b.vendor_declared_response_due !== undefined) {
      setField('vendor_declared_response_due', b.vendor_declared_response_due ? new Date(b.vendor_declared_response_due) : null);
    }
    if (b.vendor_declared_fix_due !== undefined) {
      setField('vendor_declared_fix_due', b.vendor_declared_fix_due ? new Date(b.vendor_declared_fix_due) : null);
    }
    if (b.protocol_number !== undefined) setField('protocol_number', b.protocol_number || null);
    if (b.service_cost !== undefined) setField('service_cost', b.service_cost === '' || b.service_cost === null ? null : Number(b.service_cost));
    if (b.warranty_basis !== undefined) setField('warranty_basis', b.warranty_basis || null);
    if (b.repair_date !== undefined) setField('repair_date', b.repair_date ? new Date(b.repair_date) : null);

    await ticket.save();

    // Automatyczna synchronizacja deklarowanych terminów producenta z zakładką Terminy (party = 'vendor')
    if (ticket.vendor_declared_response_due) {
      const existingRespTimer = await WarrantyTimer.findOne({
        where: { ticket_id: ticket.id, kind: 'vendor_response', party: 'vendor' }
      });
      if (!existingRespTimer) {
        await WarrantyTimer.create({
          ticket_id: ticket.id,
          party: 'vendor',
          kind: 'vendor_response',
          label: 'Deklarowany termin odpowiedzi producenta',
          started_at: new Date(),
          original_due: ticket.vendor_declared_response_due,
          current_due: ticket.vendor_declared_response_due,
          status: 'running'
        });
      } else if (existingRespTimer.status === 'running') {
        existingRespTimer.current_due = ticket.vendor_declared_response_due;
        await existingRespTimer.save();
      }
    }

    if (ticket.vendor_declared_fix_due) {
      const existingFixTimer = await WarrantyTimer.findOne({
        where: { ticket_id: ticket.id, kind: 'vendor_fix', party: 'vendor' }
      });
      if (!existingFixTimer) {
        await WarrantyTimer.create({
          ticket_id: ticket.id,
          party: 'vendor',
          kind: 'vendor_fix',
          label: 'Deklarowany termin naprawy przez producenta',
          started_at: new Date(),
          original_due: ticket.vendor_declared_fix_due,
          current_due: ticket.vendor_declared_fix_due,
          status: 'running'
        });
      } else if (existingFixTimer.status === 'running') {
        existingFixTimer.current_due = ticket.vendor_declared_fix_due;
        await existingFixTimer.save();
      }
    }

    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'edit',
      title: 'Zaktualizowano dane zgłoszenia',
      details: Object.keys(changes).length
        ? `Zmienione pola: ${Object.keys(changes).join(', ')}`
        : 'Zapisano formularz edycji danych sprawy.',
      author_id: req.user.id,
      audience: 'internal'
    });

    await logAudit({
      ticketId: ticket.id,
      userId: req.user.id,
      action: 'ticket_updated',
      entity: 'WarrantyTicket',
      entityId: ticket.id,
      details: changes,
      ip: req.ip
    });

    res.json(ticket);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Wyszukiwanie produktów ETA z głównej bazy (do podpięcia pod zgłoszenie)
router.get(['/eta-products', '/source/products'], need('view'), async (req, res) => {
  try {
    const { q = '', limit = 50 } = req.query;
    const where = {};
    if (q && q.trim()) {
      const term = `%${q.trim()}%`;
      where[Op.or] = [
        { name: { [Op.like]: term } },
        { serial_number: { [Op.like]: term } },
        { marker: { [Op.like]: term } },
        { order_number: { [Op.like]: term } },
        { line_number: { [Op.like]: term } },
        { city: { [Op.like]: term } },
        { address: { [Op.like]: term } }
      ];
    }
    const products = await MainProduct.findAll({
      where,
      limit: Number(limit),
      order: [['id', 'DESC']]
    });
    res.json(products);
  } catch (e) {
    console.error('Błąd wyszukiwania produktów ETA:', e);
    res.status(500).json({ message: e.message });
  }
});

// Funkcja pomocnicza tworząca Usterkę (Issue) w głównym Dashboardzie na podstawie zgłoszenia GW i produktu ETA
const createIssueInMainDashboard = async (ticket, product, issuePayload = {}, user = null) => {
  const year = new Date().getFullYear();
  const count = await MainIssue.count();
  let issueNumber = `UST-${year}-${String(count + 1).padStart(4, '0')}`;
  const collision = await MainIssue.findOne({ where: { issue_number: issueNumber } });
  if (collision) {
    issueNumber = `UST-${year}-${String(count + 1).padStart(4, '0')}-${Math.floor(10 + Math.random() * 89)}`;
  }

  const prioMap = { P1: 'Krytyczny', P2: 'Wysoki', P3: 'Standardowy' };
  const resolvedPriority = issuePayload.priority || prioMap[ticket.priority] || 'Standardowy';
  const defaultLoc = [product.city, product.address].filter(Boolean).join(', ') || ticket.location_text || ticket.station_location || null;
  const defaultDesc = `[Zgłoszenie Gwarancyjne ${ticket.ticket_number}] ${ticket.title ? ticket.title + ' — ' : ''}${ticket.description || ''}`.trim();

  const createdIssue = await MainIssue.create({
    issue_number: issueNumber,
    product_id: product.id,
    client_id: product.client_id || null,
    marker: product.marker || null,
    location: issuePayload.location !== undefined ? issuePayload.location : defaultLoc,
    priority: resolvedPriority,
    status: issuePayload.status || 'Otwarta',
    reported_by: issuePayload.reported_by || ticket.reporter || user?.full_name || user?.username || 'Dział Gwarancji ETA',
    description: issuePayload.description || defaultDesc,
    diagnosis: issuePayload.diagnosis || null,
    planned_visit_date: issuePayload.planned_visit_date || null,
    service_notes: issuePayload.service_notes || `Utworzono ze zgłoszenia gwarancyjnego ${ticket.ticket_number}`
  });

  if (issuePayload.set_product_service_status !== false) {
    try {
      await product.update({ status: 'Serwis' });
    } catch (_) {}
  }

  ticket.main_issue_id = createdIssue.id;
  ticket.main_issue_number = createdIssue.issue_number;
  await ticket.save();

  await WarrantyEvent.create({
    ticket_id: ticket.id,
    kind: 'dashboard_issue_created',
    title: `Utworzono usterkę w głównym Dashboardzie: ${createdIssue.issue_number}`,
    details: `Produkt: ${product.name} (SN: ${product.serial_number || '-'})\nPriorytet usterki: ${createdIssue.priority} | Status: ${createdIssue.status}\nOpis: ${createdIssue.description}`,
    author_id: user?.id || null,
    audience: 'internal',
    metadata: {
      main_issue_id: createdIssue.id,
      main_issue_number: createdIssue.issue_number,
      product_id: product.id
    }
  });

  return createdIssue;
};

// Podłączenie konkretnego produktu ETA pod zgłoszenie (z opcjonalnym zatwierdzeniem utworzenia Usterki w głównym Dashboardzie)
router.post('/tickets/:id/link-product', need('ticket_write'), async (req, res) => {
  try {
    const { product_id, create_dashboard_issue, issue_data } = req.body;
    if (!product_id) return res.status(400).json({ message: 'Wybierz produkt z bazy ETA.' });

    const product = await MainProduct.findByPk(product_id);
    if (!product) return res.status(404).json({ message: 'Produkt nie istnieje w bazie ETA.' });

    const ticket = await WarrantyTicket.findByPk(req.params.id);
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    let [device] = await WarrantyDevice.findOrCreate({
      where: { product_id: product.id },
      defaults: {
        contract_id: ticket.contract_id || null,
        product_id: product.id,
        order_id: product.order_id || null,
        name: product.name || `Produkt ETA #${product.id}`,
        type: 'Produkt ETA',
        serial_number: product.serial_number || null,
        location: [product.city, product.address].filter(Boolean).join(', ') || null,
        line_track_km: [product.line_number && `LK ${product.line_number}`, product.kilometer && `km ${product.kilometer}`].filter(Boolean).join(' ') || null,
        notes: `Połączono z bazą produktów ETA (Zlecenie: ${product.order_number || '-'})`
      }
    });

    ticket.device_id = device.id;
    ticket.product_id = product.id;
    await ticket.save();

    await WarrantyTicketDevice.findOrCreate({
      where: { ticket_id: ticket.id, device_id: device.id },
      defaults: { ticket_id: ticket.id, device_id: device.id, notes: `Produkt ETA: ${product.name}` }
    });

    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'assignment_change',
      title: `Podłączono produkt ETA: ${product.name}`,
      details: `Nr seryjny: ${product.serial_number || '-'}\nZlecenie: ${product.order_number || '-'}\nID produktu w bazie ETA: ${product.id}`,
      author_id: req.user.id,
      audience: 'internal'
    });

    let mainIssue = null;
    if (create_dashboard_issue) {
      mainIssue = await createIssueInMainDashboard(ticket, product, issue_data || req.body, req.user);
    }

    res.json({ success: true, device, product, mainIssue, ticket });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Utworzenie usterki w głównym Dashboardzie dla zgłoszenia, które ma już podpięty produkt ETA
router.post('/tickets/:id/create-dashboard-issue', need('ticket_write'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id, {
      include: [{ model: WarrantyDevice, as: 'primaryDevice' }]
    });
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    const prodId = req.body.product_id || ticket.product_id || ticket.primaryDevice?.product_id;
    if (!prodId) {
      return res.status(400).json({ message: 'Najpierw podłącz produkt z bazy ETA pod to zgłoszenie gwarancyjne.' });
    }

    const product = await MainProduct.findByPk(prodId);
    if (!product) {
      return res.status(404).json({ message: 'Powiązany produkt nie istnieje w bazie głównej ETA.' });
    }

    const mainIssue = await createIssueInMainDashboard(ticket, product, req.body, req.user);
    res.status(201).json({ success: true, mainIssue, product, ticket });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Flagi pomocnicze (działają równolegle i nie zawieszają terminów wobec PKP PLK)
router.post('/tickets/:id/flags', need('ticket_write'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id);
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    const oldFlags = Array.isArray(ticket.flags) ? [...ticket.flags] : [];
    let newFlags = Array.isArray(req.body.flags) ? [...req.body.flags] : [...oldFlags];
    if (Array.isArray(req.body.add)) {
      for (const a of req.body.add) {
        if (!newFlags.includes(a)) newFlags.push(a);
      }
    }
    if (Array.isArray(req.body.remove)) {
      newFlags = newFlags.filter(f => !req.body.remove.includes(f));
    }

    ticket.flags = newFlags;
    await ticket.save();

    const detailsText = newFlags.length > 0 ? newFlags.join(', ') : 'Brak aktywnych statusów pomocniczych';
    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'flags_change',
      title: 'Aktualizacja statusów pomocniczych',
      details: req.body.reason ? `${detailsText}\nUzasadnienie: ${req.body.reason}` : detailsText,
      author_id: req.user.id,
      audience: 'internal'
    });

    await logAudit({
      ticketId: ticket.id,
      userId: req.user.id,
      action: 'flags_updated',
      entity: 'WarrantyTicket',
      entityId: ticket.id,
      details: { flags: { from: oldFlags, to: newFlags }, reason: req.body.reason },
      ip: req.ip
    });

    const json = ticket.toJSON();
    json.flags = newFlags;
    json.aux_flags = newFlags;
    res.json(json);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Rozstrzygnięcie odpowiedzialności (z wyborem Producenta / Podwykonawcy z bazy)
router.post('/tickets/:id/liability', need('liability_approve'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id, {
      include: [{ model: WarrantyContract, as: 'contract', include: [{ model: WarrantySlaRule, as: 'slaRules' }] }]
    });
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    const { liability, failure_cause, justification, evidence, vendor_id, vendor_declared_response_due, vendor_declared_fix_due } = req.body;
    const evText = (evidence || justification || '').trim();
    if (!LIABILITIES.includes(liability)) {
      return res.status(400).json({ message: 'Nieprawidłowa kategoria odpowiedzialności.' });
    }
    if (!evText) {
      return res.status(400).json({ message: 'Każde rozstrzygnięcie odpowiedzialności musi posiadać dowód / uzasadnienie.' });
    }

    const oldLiability = ticket.liability;
    ticket.liability = liability;
    if (failure_cause !== undefined) {
      ticket.failure_cause = failure_cause ? String(failure_cause).trim() : null;
    }
    ticket.liability_justification = justification || evText;
    ticket.liability_evidence = evText;
    ticket.liability_decided_by = req.user.id;
    ticket.liability_decided_at = new Date();

    let selectedVendor = null;
    if (vendor_id !== undefined) {
      ticket.vendor_id = vendor_id ? Number(vendor_id) : null;
      if (ticket.vendor_id) {
        selectedVendor = await WarrantyVendor.findByPk(ticket.vendor_id);
        if (selectedVendor && !vendor_declared_response_due && !ticket.vendor_declared_response_due) {
          const days = Number(selectedVendor.response_due_days) || 7;
          ticket.vendor_declared_response_due = computeDueDate(new Date(), days, 'business_days');
        }
      }
    }
    if (vendor_declared_response_due) ticket.vendor_declared_response_due = new Date(vendor_declared_response_due);
    if (vendor_declared_fix_due) ticket.vendor_declared_fix_due = new Date(vendor_declared_fix_due);

    // Automatyczne oznaczenie sporu dla "Przyczyna nieustalona / sporna" (lub zdjęcie sporu po ustaleniu)
    let curFlags = Array.isArray(ticket.flags) ? [...ticket.flags] : [];
    if (liability === 'Przyczyna nieustalona / sporna') {
      if (!curFlags.includes('Spór co do odpowiedzialności')) curFlags.push('Spór co do odpowiedzialności');
    } else {
      curFlags = curFlags.filter((f) => f !== 'Spór co do odpowiedzialności');
    }
    ticket.flags = curFlags;

    await ticket.save();

    // Uruchom zegary SLA startujące od rozstrzygnięcia diagnostyki (diagnosed)
    if (ticket.contract?.slaRules?.length) {
      for (const rule of ticket.contract.slaRules) {
        const rulePrio = rule.priority || rule.applies_to_priority || 'ALL';
        if (rule.active !== false && rule.start_event === 'diagnosed' && (rulePrio === 'ALL' || !rulePrio || rulePrio === ticket.priority)) {
          const due = computeDueDate(ticket.liability_decided_at, rule.duration, rule.unit);
          await WarrantyTimer.create({
            ticket_id: ticket.id,
            sla_rule_id: rule.id,
            party: 'client',
            kind: rule.kind,
            label: rule.label,
            started_at: ticket.liability_decided_at,
            original_due: due,
            current_due: due,
            status: 'running'
          });
        }
      }
    }

    const vendorInfo = selectedVendor
      ? `\nWyznaczony podmiot (${selectedVendor.type || 'Dostawca'}): ${selectedVendor.name}${selectedVendor.contact_person ? ` — ${selectedVendor.contact_person}` : ''}${selectedVendor.email ? ` (${selectedVendor.email})` : ''}${selectedVendor.phone ? `, tel. ${selectedVendor.phone}` : ''}`
      : '';

    const causeInfo = ticket.failure_cause ? `\nKategoria przyczyny usterki: ${ticket.failure_cause}` : '';
    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'liability_decision',
      title: `Ustalenie odpowiedzialności: ${liability}${selectedVendor ? ` → ${selectedVendor.name}` : ''}`,
      details: `Dowody / uzasadnienie: ${evText}${causeInfo}${vendorInfo}`,
      author_id: req.user.id,
      audience: 'internal'
    });

    await logAudit({
      ticketId: ticket.id,
      userId: req.user.id,
      action: 'liability_decided',
      entity: 'WarrantyTicket',
      entityId: ticket.id,
      details: {
        liability: { from: oldLiability, to: liability },
        failure_cause: ticket.failure_cause || null,
        vendor_id: ticket.vendor_id,
        vendor_name: selectedVendor?.name || null,
        evidence: evText
      },
      ip: req.ip
    });

    res.json(ticket);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Krok 5: Zapis danych Realizacji (Rodzaj rozwiązania, Data naprawy/realizacji, Koszt, Status)
router.post('/tickets/:id/realization', need('ticket_write'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id);
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    const { resolution_type, repair_date, service_cost, status, note, failure_cause, component_swaps } = req.body;
    if (resolution_type !== undefined) ticket.resolution_type = resolution_type;
    if (repair_date !== undefined) ticket.repair_date = repair_date ? new Date(repair_date) : null;
    if (service_cost !== undefined && service_cost !== '') ticket.service_cost = Number(service_cost);
    if (failure_cause !== undefined && failure_cause !== '') ticket.failure_cause = String(failure_cause).trim();
    if (status && STATUSES.includes(status)) {
      ticket.status = status;
    }
    await ticket.save();

    const swapSummaries = [];
    if (Array.isArray(component_swaps) && component_swaps.length > 0) {
      for (const sw of component_swaps) {
        if (!sw.component_name || !String(sw.component_name).trim()) continue;
        const createdSwap = await WarrantyComponentSwap.create({
          ticket_id: ticket.id,
          device_id: sw.device_id || ticket.device_id || null,
          product_id: sw.product_id || ticket.product_id || null,
          component_id: sw.component_id ? Number(sw.component_id) : null,
          component_name: String(sw.component_name).trim(),
          old_serial_id: sw.old_serial_id ? Number(sw.old_serial_id) : null,
          old_serial_number: sw.old_serial_number ? String(sw.old_serial_number).trim() : null,
          new_serial_id: sw.new_serial_id ? Number(sw.new_serial_id) : null,
          new_serial_number: sw.new_serial_number ? String(sw.new_serial_number).trim() : null,
          old_part_status: sw.old_part_status || 'Do ekspertyzy / RMA',
          swapped_at: sw.swapped_at ? new Date(sw.swapped_at) : (repair_date ? new Date(repair_date) : new Date()),
          swapped_by: req.user.id,
          notes: sw.notes || null
        });

        // Synchronizacja z BOM produktu oraz magazynem S/N ETA Dashboard
        await syncComponentSwapWithBOM({
          ticket,
          swap: createdSwap,
          update_bom: sw.update_bom !== false,
          effectiveProductId: sw.product_id || ticket.product_id || ticket.primaryDevice?.product_id
        });

        swapSummaries.push(`Wymieniono: ${createdSwap.component_name} (zdemontowany S/N: ${createdSwap.old_serial_number || 'brak'} ➔ zamontowany S/N: ${createdSwap.new_serial_number || 'brak'})`);
      }
    }

    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'visit',
      title: `Krok 5. Realizacja: ${resolution_type || 'Aktualizacja postępu naprawy'} (${ticket.status})`,
      details: [
        resolution_type && `Sposób rozwiązania: ${resolution_type}`,
        repair_date && `Termin / data naprawy: ${new Date(repair_date).toLocaleString('pl-PL')}`,
        service_cost && `Koszt obsługi: ${Number(service_cost).toFixed(2)} PLN`,
        ...swapSummaries,
        note && `Uwagi: ${note}`
      ].filter(Boolean).join('\n'),
      author_id: req.user.id,
      audience: 'internal'
    });

    res.json(ticket);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Krok 6: Zapis danych Weryfikacji (Wynik weryfikacji, Nr protokołu, Status "Do zamknięcia")
router.post('/tickets/:id/verification', need('ticket_write'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id);
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    const { verification_result, protocol_number, status, clear_doc_wait } = req.body;
    if (verification_result !== undefined) ticket.verification_result = verification_result;
    if (protocol_number !== undefined) ticket.protocol_number = protocol_number;
    if (status && STATUSES.includes(status)) {
      ticket.status = status;
    }
    if (clear_doc_wait && Array.isArray(ticket.flags)) {
      ticket.flags = ticket.flags.filter((f) => f !== 'Oczekiwanie na dokumenty');
    }
    await ticket.save();

    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'decision',
      title: `Krok 6. Weryfikacja naprawy (${ticket.status})`,
      details: [
        verification_result && `Wynik weryfikacji: ${verification_result}`,
        protocol_number && `Nr protokołu: ${protocol_number}`
      ].filter(Boolean).join('\n'),
      author_id: req.user.id,
      audience: 'internal'
    });

    res.json(ticket);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Zamknięcie sprawy (z pełną listą kontrolną wymaganą przez prospekt)
router.post('/tickets/:id/close', need('close'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id, {
      include: [{ model: WarrantyAttachment, as: 'attachments' }]
    });
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    const {
      resolution_type, close_reason, repair_date, protocol_number,
      verification_result, client_response_summary, client_response_date, close_notes
    } = req.body;

    const finalResolution = (resolution_type || close_reason || ticket.resolution_type || '').trim();
    let finalResponse = (client_response_summary || close_notes || client_response_date || ticket.client_response_summary || '').trim();
    if (!finalResponse) {
      const drafts = await WarrantyDraft.findAll({
        where: { ticket_id: ticket.id },
        order: [['id', 'DESC']]
      });
      const closingDraft = drafts.find((d) =>
        ['zatwierdzony', 'approved', 'wysłany', 'sent'].includes(d.status) &&
        (d.template_key === 'plk_done' || d.recipient_type === 'plk' || /usuni[eę]ci[ea]\s+wady|zako[nń]czeni|zamkni[eę]ci/i.test(d.subject || ''))
      );
      if (closingDraft) {
        finalResponse = (closingDraft.content || closingDraft.subject || 'Wysłano pismo końcowe do PKP PLK / klienta').trim();
      }
    }

    if (!finalResolution) return res.status(400).json({ message: 'Podanie rodzaju rozwiązania jest wymagane.' });
    if (!repair_date) return res.status(400).json({ message: 'Data wykonania naprawy jest wymagana.' });
    if (!verification_result || !verification_result.trim()) {
      return res.status(400).json({ message: 'Wymagany jest wynik weryfikacji usunięcia wady.' });
    }
    if (!finalResponse) {
      return res.status(400).json({ message: 'Wymagane jest odnotowanie odpowiedzi końcowej do klienta / PKP PLK.' });
    }

    const flags = Array.isArray(ticket.flags) ? ticket.flags : [];
    if (flags.includes('Spór co do odpowiedzialności')) {
      return res.status(400).json({ message: 'Nie można zamknąć sprawy z aktywnym oznaczeniem "Spór co do odpowiedzialności".' });
    }
    if (flags.includes('Oczekiwanie na dokumenty')) {
      return res.status(400).json({ message: 'Nie można zamknąć sprawy z aktywnym oznaczeniem "Oczekiwanie na dokumenty".' });
    }

    const hasEvidenceAttachment = (ticket.attachments || []).some(a =>
      ['protokol', 'pomiar', 'zdjecie', 'potwierdzenie'].includes(a.category || a.kind)
    );
    if (!hasEvidenceAttachment && !protocol_number) {
      return res.status(400).json({ message: 'Zamknięcie sprawy wymaga załączenia dowodu naprawy (protokół, pomiar, zdjęcie lub potwierdzenie odbioru).' });
    }

    ticket.status = 'Zamknięte';
    ticket.closed_at = new Date();
    ticket.closed_by = req.user.id;
    ticket.close_reason = finalResolution;
    ticket.resolution_type = finalResolution;
    ticket.repair_date = new Date(repair_date);
    ticket.protocol_number = protocol_number || null;
    ticket.verification_result = verification_result;
    ticket.client_response_summary = finalResponse;
    ticket.client_response_date = client_response_date || new Date().toISOString().slice(0, 10);
    ticket.close_notes = close_notes || finalResponse;
    await ticket.save();

    await WarrantyTimer.update(
      { status: 'completed', completed_at: new Date() },
      { where: { ticket_id: ticket.id, status: 'running' } }
    );

    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'closed',
      title: `Formalne zamknięcie sprawy (${finalResolution})`,
      details: `Data naprawy: ${new Date(repair_date).toLocaleString('pl-PL')}\nProtokół: ${protocol_number || '-'}\nWynik weryfikacji: ${verification_result}\nOdpowiedź do PKP PLK: ${finalResponse}`,
      author_id: req.user.id,
      audience: 'internal'
    });

    await logAudit({
      ticketId: ticket.id,
      userId: req.user.id,
      action: 'ticket_closed',
      entity: 'WarrantyTicket',
      entityId: ticket.id,
      details: { resolution_type: finalResolution, protocol_number, verification_result },
      ip: req.ip
    });

    res.json(ticket);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Ponowne otwarcie sprawy (z zachowaniem pełnej historii i pierwotnych dat)
router.post('/tickets/:id/reopen', need('ticket_manage'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id, {
      include: [{ model: WarrantyContract, as: 'contract', include: [{ model: WarrantySlaRule, as: 'slaRules' }] }]
    });
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    const { reason, next_action, next_action_due } = req.body;
    if (!reason || !reason.trim()) {
      return res.status(400).json({ message: 'Powód ponownego otwarcia sprawy jest wymagany.' });
    }

    const now = new Date();
    ticket.status = 'W diagnostyce';
    ticket.reopened_at = now;
    ticket.reopened_by = req.user.id;
    ticket.reopen_reason = reason;
    ticket.reopen_count = (ticket.reopen_count || 0) + 1;
    ticket.next_action = next_action || 'Weryfikacja zgłoszenia po ponownym otwarciu';
    ticket.next_action_due = next_action_due ? new Date(next_action_due) : new Date(Date.now() + 24 * 3600000);
    await ticket.save();

    // Uruchom nowe zegary SLA dla wznowionej sprawy (z zachowaniem starych w historii)
    if (ticket.contract?.slaRules?.length) {
      for (const rule of ticket.contract.slaRules) {
        const rulePrio = rule.priority || rule.applies_to_priority || 'ALL';
        if (rule.active !== false && (rulePrio === 'ALL' || !rulePrio || rulePrio === ticket.priority)) {
          const due = computeDueDate(now, rule.duration, rule.unit);
          await WarrantyTimer.create({
            ticket_id: ticket.id,
            sla_rule_id: rule.id,
            party: 'client',
            kind: rule.kind,
            label: `${rule.label} (wznowienie #${ticket.reopen_count})`,
            started_at: now,
            original_due: due,
            current_due: due,
            status: 'running'
          });
        }
      }
    }

    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'reopened',
      title: `Ponowne otwarcie sprawy (#${ticket.reopen_count})`,
      details: reason,
      author_id: req.user.id,
      audience: 'internal'
    });

    await logAudit({
      ticketId: ticket.id,
      userId: req.user.id,
      action: 'ticket_reopened',
      entity: 'WarrantyTicket',
      entityId: ticket.id,
      details: { reopen_count: ticket.reopen_count, reason },
      ip: req.ip
    });

    res.json(ticket);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Zdarzenia w sprawie
router.post('/tickets/:id/events', need('ticket_write'), async (req, res) => {
  try {
    const kind = req.body.kind || req.body.type || 'notatka';
    const title = req.body.title || req.body.subject || (kind === 'note' || kind === 'notatka' ? 'Notatka' : 'Wpis w historii');
    const details = req.body.details || req.body.content || null;
    const audience = req.body.audience || req.body.party || 'internal';
    const metadata = {
      counterparty: req.body.counterparty || null,
      occurred_at: req.body.occurred_at || null,
      complete_timer_id: req.body.complete_timer_id || null
    };

    const event = await WarrantyEvent.create({
      ticket_id: req.params.id,
      kind,
      title,
      details,
      author_id: req.user.id,
      audience,
      metadata
    });

    if (req.body.complete_timer_id) {
      try {
        const timer = await WarrantyTimer.findByPk(req.body.complete_timer_id);
        if (timer && timer.status === 'running') {
          timer.status = 'completed';
          timer.completed_at = new Date();
          await timer.save();
        }
      } catch (tErr) {
        console.warn('Nie udało się zamknąć terminu wraz ze zdarzeniem:', tErr.message);
      }
    }

    res.status(201).json(event);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Zadania serwisowe
router.post('/tickets/:id/tasks', need('ticket_write'), async (req, res) => {
  try {
    const { title, description, task_type, assignee_id, vendor_id, due_date, due_at, scope } = req.body;
    if (!title) return res.status(400).json({ message: 'Nazwa zadania jest wymagana.' });

    const finalDue = due_at || due_date;
    const task = await WarrantyTask.create({
      ticket_id: req.params.id,
      title,
      description,
      task_type: task_type || 'diagnostyka',
      scope: scope || (vendor_id ? 'vendor' : 'internal'),
      assignee_id: assignee_id || null,
      vendor_id: vendor_id || null,
      due_date: finalDue ? new Date(finalDue) : null
    });

    if (assignee_id && Number(assignee_id) !== Number(req.user.id)) {
      try {
        const t = await WarrantyTicket.findByPk(req.params.id, { attributes: ['id', 'ticket_number', 'title', 'priority'] });
        if (t) {
          await notifyWarrantyUsers({
            userIds: [Number(assignee_id)],
            title: `Nowe zadanie w sprawie ${t.ticket_number}`,
            message: `Przydzielono Ci zadanie "${title}" w zgłoszeniu ${t.ticket_number} (${t.title || ''}).${finalDue ? ` Termin: ${new Date(finalDue).toLocaleString('pl-PL')}.` : ''}`,
            type: t.priority === 'P1' ? 'warning' : 'info',
            ticketId: t.id,
            dedupeHours: 1
          });
        }
      } catch (_) {}
    }

    res.status(201).json(task);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.put('/tasks/:id', need('ticket_write'), async (req, res) => {
  try {
    const task = await WarrantyTask.findByPk(req.params.id);
    if (!task) return res.status(404).json({ message: 'Zadanie nie istnieje.' });

    const { done, status, completed_at, done_at, due_at, due_date, reason, result_notes, title, description } = req.body;
    const customDoneTime = completed_at || done_at;

    if (done !== undefined) {
      if (done) {
        task.status = 'wykonane';
        task.completed_at = customDoneTime ? new Date(customDoneTime) : new Date();
        if (task.ticket_id) {
          await WarrantyEvent.create({
            ticket_id: task.ticket_id,
            kind: 'visit',
            title: `Wykonano zadanie: "${task.title}"`,
            details: `Data i godzina wykonania: ${task.completed_at.toLocaleString('pl-PL')}${result_notes ? `\nNotatka: ${result_notes}` : ''}`,
            author_id: req.user.id,
            audience: 'internal'
          });
        }
      } else {
        task.status = 'zaplanowane';
        task.completed_at = null;
      }
    } else if (customDoneTime !== undefined && task.completed_at) {
      task.completed_at = customDoneTime ? new Date(customDoneTime) : task.completed_at;
    }

    if (status !== undefined) {
      task.status = status;
      if (status === 'wykonane') {
        task.completed_at = customDoneTime ? new Date(customDoneTime) : (task.completed_at || new Date());
      }
    }
    if (due_at !== undefined || due_date !== undefined) {
      const nextDue = due_at !== undefined ? due_at : due_date;
      task.due_date = nextDue ? new Date(nextDue) : null;
      if (reason && task.ticket_id) {
        await WarrantyEvent.create({
          ticket_id: task.ticket_id,
          kind: 'note',
          title: `Zmiana terminu zadania "${task.title}"`,
          details: `Nowy termin: ${task.due_date ? task.due_date.toLocaleString('pl-PL') : 'brak'}. Powód: ${reason}`,
          author_id: req.user.id,
          audience: 'internal'
        });
      }
    }
    if (result_notes !== undefined) task.result_notes = result_notes;
    if (title !== undefined) task.title = title;
    if (description !== undefined) task.description = description;

    await task.save();
    res.json(task);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/tasks/:id/status', need('ticket_write'), async (req, res) => {
  try {
    const task = await WarrantyTask.findByPk(req.params.id);
    if (!task) return res.status(404).json({ message: 'Zadanie nie istnieje.' });

    const { status, result_notes } = req.body;
    task.status = status;
    if (status === 'wykonane') task.completed_at = new Date();
    if (result_notes !== undefined) task.result_notes = result_notes;
    await task.save();

    res.json(task);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Załączniki i pliki (z sumą SHA-256 i dedykowanym folderem zgłoszenia GW_...)
router.post('/tickets/:id/attachments', need('ticket_write'), upload.any(), async (req, res) => {
  try {
    const rawFiles = req.files || (req.file ? [req.file] : []);
    if (!rawFiles || rawFiles.length === 0) {
      return res.status(400).json({ message: 'Nie przesłano żadnych plików.' });
    }

    const ticket = await WarrantyTicket.findByPk(req.params.id, { attributes: ['id', 'ticket_number'] });
    const { folderName, folderPath } = ensureTicketUploadFolder(ticket?.ticket_number, req.params.id);

    const category = req.body.category || req.body.kind || 'inny';
    const description = req.body.description || null;
    const createdAttachments = [];

    for (const file of rawFiles) {
      let hash = null;
      let finalPath = file.path || '';
      let finalFileName = file.filename || file.originalname;

      try {
        if (file.path && fs.existsSync(file.path)) {
          finalFileName = buildSafeTicketFilename(file.originalname || file.filename);
          finalPath = path.join(folderPath, finalFileName);
          fs.copyFileSync(file.path, finalPath);
          try { fs.unlinkSync(file.path); } catch (_) {}

          const fileBuffer = fs.readFileSync(finalPath);
          hash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
        }
      } catch (hErr) {
        console.warn('Nie udało się przenieść załącznika lub wyliczyć sumy SHA-256:', hErr.message);
      }

      const attachment = await WarrantyAttachment.create({
        ticket_id: req.params.id,
        category,
        file_name: finalFileName,
        original_name: file.originalname,
        file_path: finalPath,
        folder_name: folderName,
        file_size: file.size,
        mime_type: file.mimetype,
        sha256_hash: hash,
        uploaded_by: req.user.id,
        description,
        is_archived: false
      });

      await WarrantyEvent.create({
        ticket_id: req.params.id,
        kind: 'attachment_added',
        title: `Dodano załącznik: ${file.originalname} (${category})`,
        details: `Folder: ${folderName}/${finalFileName}${hash ? `\nSHA-256: ${hash}` : ''}${description ? `\nOpis: ${description}` : ''}`,
        author_id: req.user.id,
        audience: 'internal'
      });

      createdAttachments.push(attachment);
    }

    res.status(201).json(createdAttachments.length === 1 ? createdAttachments[0] : createdAttachments);
  } catch (e) {
    console.error('Błąd podczas zapisywania załącznika:', e);
    res.status(500).json({ message: e.message });
  }
});

// Bezpieczne usunięcie załącznika (Soft-Delete / Archiwizacja — pliki NIGDY nie giną z dysku!)
router.delete('/attachments/:id', need('ticket_write'), async (req, res) => {
  try {
    const att = await WarrantyAttachment.findByPk(req.params.id);
    if (!att) return res.status(404).json({ message: 'Załącznik nie istnieje.' });

    const ticket = await WarrantyTicket.findByPk(att.ticket_id, { attributes: ['id', 'ticket_number'] });
    const reason = (req.body?.reason || req.query?.reason || 'Wycofano z widoku aktywnych załączników').slice(0, 250);
    const archiveDir = ensureDeletedArchiveFolder(ticket?.ticket_number, att.ticket_id);

    let archivedPath = att.file_path;
    if (att.file_path && fs.existsSync(att.file_path)) {
      const targetArchivePath = path.join(archiveDir, path.basename(att.file_path));
      if (path.resolve(att.file_path) !== path.resolve(targetArchivePath)) {
        fs.copyFileSync(att.file_path, targetArchivePath);
        try { fs.unlinkSync(att.file_path); } catch (_) {}
        archivedPath = targetArchivePath;
      }
    }

    await att.update({
      file_path: archivedPath,
      is_archived: true,
      archived_at: new Date(),
      archived_by: req.user.id,
      archive_reason: reason
    });

    await WarrantyEvent.create({
      ticket_id: att.ticket_id,
      kind: 'note',
      title: `Przeniesiono załącznik do bezpiecznego archiwum: ${att.original_name}`,
      details: `Plik został zachowany na serwerze w folderze archiwalnym (_ARCHIWUM_USUNIETE/${att.folder_name || ''}). Powód: ${reason}`,
      author_id: req.user.id,
      audience: 'internal'
    });

    await logAudit({
      ticketId: att.ticket_id,
      userId: req.user.id,
      action: 'attachment_archived_soft_delete',
      entityType: 'WarrantyAttachment',
      entityId: att.id,
      details: { original_name: att.original_name, archived_path: archivedPath, reason },
      ipAddress: req.ip
    });

    res.json({ success: true, attachment: att });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Przywrócenie załącznika z bezpiecznego archiwum z powrotem do sprawy
router.post('/attachments/:id/restore', need('ticket_write'), async (req, res) => {
  try {
    const att = await WarrantyAttachment.findByPk(req.params.id);
    if (!att) return res.status(404).json({ message: 'Załącznik nie istnieje.' });

    const ticket = await WarrantyTicket.findByPk(att.ticket_id, { attributes: ['id', 'ticket_number'] });
    const { folderName, folderPath } = ensureTicketUploadFolder(ticket?.ticket_number, att.ticket_id);

    let restoredPath = att.file_path;
    if (att.file_path && fs.existsSync(att.file_path)) {
      const targetRestorePath = path.join(folderPath, path.basename(att.file_path));
      if (path.resolve(att.file_path) !== path.resolve(targetRestorePath)) {
        fs.copyFileSync(att.file_path, targetRestorePath);
        try { fs.unlinkSync(att.file_path); } catch (_) {}
        restoredPath = targetRestorePath;
      }
    }

    await att.update({
      file_path: restoredPath,
      folder_name: folderName,
      is_archived: false,
      archived_at: null,
      archived_by: null,
      archive_reason: null
    });

    await WarrantyEvent.create({
      ticket_id: att.ticket_id,
      kind: 'attachment_added',
      title: `Przywrócono załącznik z archiwum: ${att.original_name}`,
      details: `Plik przywrócony do aktywnego folderu zgłoszenia (${folderName}) przez ${req.user.full_name || req.user.username}.`,
      author_id: req.user.id,
      audience: 'internal'
    });

    res.json({ success: true, attachment: att });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Ponowna inteligentna analiza treści maila dla istniejącego zgłoszenia (wzbogacenie pól + uporządkowanie załączników)
router.post('/tickets/:id/reparse-email', need('ticket_write'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id);
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    await enrichExistingTicketFromEmail(ticket);

    // Upewnij się też, że wszystkie załączniki tego zgłoszenia są w dedykowanym folderze GW_...
    const { folderName, folderPath } = ensureTicketUploadFolder(ticket.ticket_number, ticket.id);
    const atts = await WarrantyAttachment.findAll({ where: { ticket_id: ticket.id, is_archived: false } });
    for (const att of atts) {
      if (att.file_path && fs.existsSync(att.file_path)) {
        const currentDir = path.dirname(path.resolve(att.file_path));
        if (currentDir !== path.resolve(folderPath)) {
          const newFileName = buildSafeTicketFilename(att.original_name || att.file_name);
          const targetPath = path.join(folderPath, newFileName);
          fs.copyFileSync(att.file_path, targetPath);
          try { fs.unlinkSync(att.file_path); } catch (_) {}
          await att.update({ file_path: targetPath, file_name: newFileName, folder_name: folderName });
        } else if (!att.folder_name) {
          await att.update({ folder_name: folderName });
        }
      }
    }

    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'note',
      title: 'Automatyczne rozpoznanie i uzupełnienie danych z treści wiadomości e-mail',
      details: `Uzupełniono dane identyfikacyjne, lokalizacyjne, kontraktowe oraz uporządkowano folder załączników (${folderName}).`,
      author_id: req.user.id,
      audience: 'internal'
    });

    const refreshed = await WarrantyTicket.findByPk(ticket.id);
    res.json({ success: true, ticket: refreshed, folder_name: folderName });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Eksport pełnej historii zgłoszenia
router.get('/tickets/:id/export', need('view'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id, {
      include: [
        { model: WarrantyContract, as: 'contract', include: [{ model: WarrantySlaRule, as: 'slaRules', separate: true }] },
        { model: WarrantyDevice, as: 'primaryDevice', include: [{ model: WarrantyVendor, as: 'vendor' }] },
        { model: WarrantyVendor, as: 'vendor' },
        { model: WarrantyTicketDevice, as: 'ticketDevices', separate: true, include: [{ model: WarrantyDevice, as: 'device' }] },
        { model: User, as: 'owner', attributes: ['id', 'username', 'full_name', 'email'] },
        { model: User, as: 'executor', attributes: ['id', 'username', 'full_name', 'email'] },
        { model: User, as: 'nextActionAssignee', attributes: ['id', 'username', 'full_name'] },
        { model: User, as: 'closedByUser', attributes: ['id', 'username', 'full_name'] },
        { model: WarrantyEvent, as: 'events', separate: true, include: [{ model: User, as: 'author', attributes: ['id', 'username', 'full_name'] }] },
        { model: WarrantyTask, as: 'tasks', separate: true, include: [{ model: User, as: 'assignee', attributes: ['id', 'username', 'full_name'] }, { model: WarrantyVendor, as: 'vendor' }] },
        { model: WarrantyAttachment, as: 'attachments', separate: true, include: [{ model: User, as: 'uploader', attributes: ['id', 'username', 'full_name'] }] },
        { model: WarrantyTimer, as: 'timers', separate: true, include: [{ model: WarrantyTimerChange, as: 'changes', separate: true }] },
        { model: WarrantyDraft, as: 'drafts', separate: true }
      ]
    });
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    const safeNumber = (ticket.ticket_number || 'export').replace(/[\/\\]/g, '_');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeNumber}_historia.json"`);
    res.send(JSON.stringify(ticket.toJSON(), null, 2));
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.get('/attachments/:id/download', need('view'), async (req, res) => {
  try {
    const att = await WarrantyAttachment.findByPk(req.params.id);
    if (!att || !fs.existsSync(att.file_path)) {
      return res.status(404).json({ message: 'Plik nie istnieje na serwerze.' });
    }
    res.download(att.file_path, att.original_name);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/attachments/:id/verify-hash', need('view'), async (req, res) => {
  try {
    const att = await WarrantyAttachment.findByPk(req.params.id);
    if (!att || !fs.existsSync(att.file_path)) return res.status(404).json({ message: 'Plik nie istnieje.' });

    const buf = fs.readFileSync(att.file_path);
    const currentHash = crypto.createHash('sha256').update(buf).digest('hex');
    const valid = currentHash === att.sha256_hash;

    res.json({ valid, recordedHash: att.sha256_hash, currentHash });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Ręczne dodanie zegara SLA / terminu do zgłoszenia (w tym wewnętrzne terminy/przypomnienia z powiadomieniami)
router.post('/tickets/:id/timers', need('ticket_write'), async (req, res) => {
  try {
    const { label, notes, description, due_at, current_due, party, kind, notify_target, notify_user_ids } = req.body;
    const dueDate = due_at || current_due;
    if (!label || !dueDate) return res.status(400).json({ message: 'Wymagana nazwa i termin zegara.' });

    const timerNotes = (notes || description || '').trim() || null;
    const resolvedParty = party || 'vendor';

    const timer = await WarrantyTimer.create({
      ticket_id: req.params.id,
      kind: kind || (resolvedParty === 'vendor' ? 'vendor_response' : resolvedParty === 'internal' ? 'internal_reminder' : 'response'),
      party: resolvedParty,
      label,
      notes: timerNotes,
      started_at: new Date(),
      original_due: new Date(dueDate),
      current_due: new Date(dueDate),
      status: 'running'
    });

    const ticket = await WarrantyTicket.findByPk(req.params.id, {
      include: [
        { model: User, as: 'owner' },
        { model: User, as: 'coordinator' }
      ]
    });

    const partyLabel = resolvedParty === 'internal'
      ? 'Wewnętrzny ETA'
      : (resolvedParty === 'vendor' ? 'Producent' : 'PKP PLK / Klient');

    await WarrantyEvent.create({
      ticket_id: req.params.id,
      kind: 'timer_adjusted',
      title: `Dodano termin: ${label} (${partyLabel})`,
      details: `Termin: ${new Date(dueDate).toLocaleString('pl-PL')}${timerNotes ? `\nOpis / ustalenia: ${timerNotes}` : ''}`,
      author_id: req.user.id,
      audience: 'internal'
    });

    // Powiadomienia w aplikacji + e-mail dla mnie / właściciela / koordynatora
    if (notify_target || (Array.isArray(notify_user_ids) && notify_user_ids.length > 0) || resolvedParty === 'internal') {
      const targetIds = new Set();
      if (Array.isArray(notify_user_ids)) {
        notify_user_ids.forEach((uid) => { if (Number(uid)) targetIds.add(Number(uid)); });
      }
      if (notify_target === 'me' || notify_target === 'all') {
        targetIds.add(req.user.id);
      }
      if (notify_target === 'owner' || notify_target === 'all') {
        if (ticket?.owner_id) targetIds.add(Number(ticket.owner_id));
        if (Array.isArray(ticket?.owner_ids)) ticket.owner_ids.forEach((id) => targetIds.add(Number(id)));
      }
      if (notify_target === 'coordinator' || notify_target === 'all') {
        if (ticket?.coordinator_id) targetIds.add(Number(ticket.coordinator_id));
        if (Array.isArray(ticket?.coordinator_ids)) ticket.coordinator_ids.forEach((id) => targetIds.add(Number(id)));
      }

      const finalUserIds = Array.from(targetIds).filter(Boolean);
      if (finalUserIds.length > 0) {
        await notifyWarrantyUsers({
          userIds: finalUserIds,
          includeManagers: false,
          title: `Nowy termin w sprawie ${ticket?.ticket_number || req.params.id}: ${label}`,
          message: `Ustalono termin (${partyLabel}): "${label}" na dzień ${new Date(dueDate).toLocaleString('pl-PL')}.${timerNotes ? ` Uwagi: ${timerNotes}` : ''}`,
          link: `/warranty/tickets/${req.params.id}?tab=timers`,
          sendEmail: true,
          ticket,
          dedupeHours: 1
        });
      }
    }

    res.status(201).json(timer);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Oznaczenie zegara SLA jako zrealizowanego
router.post('/timers/:id/complete', need('ticket_write'), async (req, res) => {
  try {
    const timer = await WarrantyTimer.findByPk(req.params.id);
    if (!timer) return res.status(404).json({ message: 'Licznik nie istnieje.' });

    const doneAt = req.body?.completed_at ? new Date(req.body.completed_at) : new Date();
    timer.status = 'completed';
    timer.completed_at = doneAt;
    await timer.save();

    await WarrantyEvent.create({
      ticket_id: timer.ticket_id,
      kind: 'timer_adjusted',
      title: `Zrealizowano zobowiązanie SLA: "${timer.label}"`,
      details: `Zegar zamknięty przez ${req.user.full_name || req.user.username} (data wykonania: ${doneAt.toLocaleString('pl-PL')})`,
      author_id: req.user.id,
      audience: 'internal'
    });

    res.json(timer);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Liczniki SLA: wstrzymanie, wznowienie, zmiana terminu (obsługuje /timers/:id/action oraz /timers/:id/:actionType)
router.post('/timers/:id/:actionType', need('ticket_manage'), async (req, res) => {
  try {
    const timer = await WarrantyTimer.findByPk(req.params.id);
    if (!timer) return res.status(404).json({ message: 'Licznik nie istnieje.' });

    const rawAction = req.params.actionType === 'action' ? req.body.action : req.params.actionType;
    const legal_basis = req.body.legal_basis || req.body.basis;
    const justification = req.body.justification;
    const scope = req.body.scope || timer.label;
    const new_due = req.body.new_due || req.body.new_due_at;

    if (!legal_basis || !justification) {
      return res.status(400).json({ message: 'Wymagane jest podanie podstawy umownej oraz uzasadnienia.' });
    }

    const oldDue = timer.current_due;
    let mappedAction = rawAction;

    if (rawAction === 'pause' || rawAction === 'suspend') {
      mappedAction = 'pause';
      if (timer.status !== 'running') return res.status(400).json({ message: 'Licznik nie jest aktywny.' });
      timer.status = 'paused';
      timer.paused_at = new Date();
    } else if (rawAction === 'resume') {
      mappedAction = 'resume';
      if (timer.status !== 'paused') return res.status(400).json({ message: 'Licznik nie jest wstrzymany.' });
      const pausedMs = timer.paused_at ? Date.now() - new Date(timer.paused_at).getTime() : 0;
      timer.status = 'running';
      timer.paused_duration_ms = (timer.paused_duration_ms || 0) + pausedMs;
      timer.current_due = new Date(new Date(timer.current_due).getTime() + pausedMs);
      timer.paused_at = null;
    } else if (rawAction === 'extend' || rawAction === 'adjust') {
      mappedAction = 'extend';
      if (!new_due) return res.status(400).json({ message: 'Wymagany jest nowy termin.' });
      timer.current_due = new Date(new_due);
    } else {
      return res.status(400).json({ message: `Nieznana akcja zegara: ${rawAction}` });
    }

    await timer.save();

    await WarrantyTimerChange.create({
      timer_id: timer.id,
      ticket_id: timer.ticket_id,
      action: mappedAction,
      old_due: oldDue,
      new_due: timer.current_due,
      legal_basis,
      justification,
      scope,
      author_id: req.user.id
    });

    await WarrantyEvent.create({
      ticket_id: timer.ticket_id,
      kind: 'timer_adjusted',
      title: `Modyfikacja terminu SLA "${timer.label}" (${rawAction})`,
      details: `Podstawa: ${legal_basis}\nUzasadnienie: ${justification}\nZakres: ${scope}\nNowy termin: ${new Date(timer.current_due).toLocaleString('pl-PL')}`,
      author_id: req.user.id,
      audience: 'internal'
    });

    await logAudit({
      ticketId: timer.ticket_id,
      userId: req.user.id,
      action: `timer_${mappedAction}`,
      entityType: 'WarrantyTimer',
      entityId: timer.id,
      oldValue: { current_due: oldDue },
      newValue: { current_due: timer.current_due, legal_basis, justification, scope },
      ipAddress: req.ip
    });

    res.json(timer);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Projekty pism (Drafts) i Szablony
router.get('/templates', need('view'), async (req, res) => {
  try {
    const list = await WarrantyTemplate.findAll({ order: [['sort_order', 'ASC']] });
    res.json(list);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.put('/templates/:id', need('template_write'), async (req, res) => {
  try {
    const param = req.params.id;
    let t = await WarrantyTemplate.findOne({ where: { key: param } });
    if (!t && !isNaN(Number(param))) {
      t = await WarrantyTemplate.findByPk(Number(param));
    }
    if (!t) return res.status(404).json({ message: 'Szablon nie istnieje.' });
    await t.update(req.body);
    res.json(t);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/tickets/:id/drafts', need('ticket_write'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id, {
      include: [
        { model: WarrantyContract, as: 'contract' },
        { model: WarrantyDevice, as: 'primaryDevice' },
        { model: WarrantyVendor, as: 'vendor' },
        { model: WarrantyTimer, as: 'timers' },
        { model: User, as: 'owner' }
      ]
    });
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    const payload = req.body || {};
    const { template_key, recipient_type, recipient_email, to_address, custom_subject, custom_body } = payload;

    let subject = custom_subject;
    let content = custom_body;
    let resolvedRecipientType = recipient_type || 'plk';
    let resolvedRecipientEmail = recipient_email || to_address || null;

    if (template_key) {
      const tpl = await WarrantyTemplate.findOne({ where: { key: template_key } });
      if (tpl) {
        resolvedRecipientType = recipient_type || tpl.recipient_type || (template_key.startsWith('vendor_') ? 'vendor' : 'plk');
        if (!resolvedRecipientEmail && resolvedRecipientType === 'vendor' && ticket.vendor?.email) {
          resolvedRecipientEmail = ticket.vendor.email;
        }
        const repairTimer = (ticket.timers || []).find((tm) => tm.kind === 'naprawa' || tm.kind === 'fix' || /napraw|usunięc/i.test(tm.label || ''));
        const realizationDateRaw = ticket.repair_date || repairTimer?.current_due || ticket.next_action_due;
        const realizationDueStr = realizationDateRaw ? new Date(realizationDateRaw).toLocaleString('pl-PL') : '-';

        const ctx = {
          ticket_number: ticket.ticket_number,
          contract_number: ticket.contract?.contract_number || '-',
          task_name: ticket.contract?.task_name || '-',
          device: ticket.primaryDevice?.name || '-',
          serial: ticket.primaryDevice?.serial_number || '-',
          location: ticket.location_text || ticket.station_location || '-',
          received_at: new Date(ticket.received_at).toLocaleDateString('pl-PL'),
          description: ticket.description,
          owner: ticket.owner?.full_name || ticket.owner?.username || '-',
          next_action: ticket.next_action || '-',
          next_action_due: ticket.next_action_due ? new Date(ticket.next_action_due).toLocaleDateString('pl-PL') : '-',
          realization_due: realizationDueStr,
          resolution_type: ticket.resolution_type || 'Naprawa gwarancyjna',
          resolution_or_action: ticket.resolution_type || ticket.next_action || 'Diagnostyka i naprawa serwisowa',
          liability: ticket.liability || 'W toku ustaleń',
          liability_evidence: ticket.liability_evidence || '-',
          repair_date: ticket.repair_date ? new Date(ticket.repair_date).toLocaleDateString('pl-PL') : realizationDueStr,
          protocol_number: ticket.protocol_number || '-',
          verification_result: ticket.verification_result || '-',
          vendor_declared_response_due: ticket.vendor_declared_response_due ? new Date(ticket.vendor_declared_response_due).toLocaleDateString('pl-PL') : '-'
        };
        subject = subject || renderTemplate(tpl.subject, ctx);
        content = content || renderTemplate(tpl.body, ctx);
      }
    }

    const draft = await WarrantyDraft.create({
      ticket_id: ticket.id,
      template_key: template_key || null,
      recipient_type: resolvedRecipientType,
      recipient_email: resolvedRecipientEmail,
      subject: subject || `[${ticket.ticket_number}] Pismo formalne`,
      content: content || '',
      status: 'roboczy',
      created_by: req.user.id
    });

    res.status(201).json(draft);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Szybkie utworzenie ponaglenia producenta (Reguła: nie zawiesza terminu wobec PKP PLK)
router.post('/tickets/:id/vendor-chase', need('ticket_write'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id, {
      include: [
        { model: WarrantyContract, as: 'contract' },
        { model: WarrantyDevice, as: 'primaryDevice' },
        { model: WarrantyVendor, as: 'vendor' },
        { model: User, as: 'owner' }
      ]
    });
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    const tpl = await WarrantyTemplate.findOne({ where: { key: 'vendor_chase' } });
    const ctx = {
      ticket_number: ticket.ticket_number,
      contract_number: ticket.contract?.contract_number || '-',
      task_name: ticket.contract?.task_name || '-',
      device: ticket.primaryDevice?.name || '-',
      serial: ticket.primaryDevice?.serial_number || '-',
      location: ticket.location_text || ticket.station_location || '-',
      received_at: new Date(ticket.received_at).toLocaleDateString('pl-PL'),
      description: ticket.description,
      owner: ticket.owner?.full_name || ticket.owner?.username || '-',
      vendor_declared_response_due: ticket.vendor_declared_response_due ? new Date(ticket.vendor_declared_response_due).toLocaleDateString('pl-PL') : 'przekroczony'
    };

    const subject = tpl
      ? renderTemplate(tpl.subject, ctx)
      : `[${ticket.ticket_number}] PONAGLENIE – Brak odpowiedzi serwisowej dot. ${ctx.device}`;
    const content = tpl
      ? renderTemplate(tpl.body, ctx)
      : `Szanowni Państwo,\n\nW związku z brakiem odpowiedzi na zgłoszenie reklamacyjne ${ticket.ticket_number} dotyczące urządzenia ${ctx.device} (nr seryjny: ${ctx.serial}) w lokalizacji ${ctx.location}, wzywamy do niezwłocznego przekazania stanowiska oraz harmonogramu naprawy.\n\nZ poważaniem,\nDział Gwarancji ETA Gliwice`;

    const draft = await WarrantyDraft.create({
      ticket_id: ticket.id,
      template_key: 'vendor_chase',
      recipient_type: 'vendor',
      recipient_email: ticket.vendor?.email || null,
      subject,
      content,
      status: 'roboczy',
      created_by: req.user.id
    });

    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'chase',
      title: `Wygenerowano ponaglenie producenta (${ticket.vendor?.name || 'Dostawca'})`,
      details: `Utworzono projekt ponaglenia do akceptacji (terminy SLA wobec PKP PLK biegną bez zawieszenia).\nTemat: ${subject}`,
      author_id: req.user.id,
      audience: 'vendor'
    });

    res.status(201).json(draft);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

async function syncTicketFromDraft(ticket, draft) {
  if (!ticket || !draft) return;
  const isClosingDraft =
    draft.template_key === 'plk_done' ||
    /usuni[eę]ci[ea]\s+wady|zako[nń]czeni|zamkni[eę]ci/i.test(draft.subject || '') ||
    /usuni[eę]ci[ea]\s+wady|potwierdzenie\s+zako[nń]czenia/i.test(draft.content || '');
  const isAckDraft =
    draft.template_key === 'plk_ack' ||
    /potwierdzenie\s+przyj[eę]cia/i.test(draft.subject || '');

  let changed = false;
  if (isClosingDraft && !ticket.client_response_summary) {
    const cleanBody = String(draft.content || '')
      .split(/\n\nZ poważaniem/i)[0]
      .trim();
    ticket.client_response_summary = cleanBody || draft.subject || 'Wysłano pismo końcowe o usunięciu wady i zakończeniu sprawy';
    ticket.client_response_date = new Date().toISOString().slice(0, 10);
    changed = true;
  }
  if (isAckDraft && !ticket.confirmed_at) {
    ticket.confirmed_at = new Date();
    changed = true;
  }
  if (changed) {
    await ticket.save();
  }
}

router.post('/drafts/:id/status', need('draft_approve'), async (req, res) => {
  try {
    const draft = await WarrantyDraft.findByPk(req.params.id);
    if (!draft) return res.status(404).json({ message: 'Projekt nie istnieje.' });

    const { status } = req.body;
    draft.status = status;
    const ticket = await WarrantyTicket.findByPk(draft.ticket_id, { include: [{ model: WarrantyContract, as: 'contract' }] });
    if (status === 'zatwierdzony') {
      draft.approved_by = req.user.id;
      draft.approved_at = new Date();
      await syncTicketFromDraft(ticket, draft);
    }
    if (status === 'wysłany') {
      draft.sent_at = new Date();
      if (draft.recipient_email) {
        const emailResult = await sendWarrantyNotification({
          to: draft.recipient_email,
          subject: draft.subject,
          text: draft.content,
          ticket,
          skipSync: true
        });
        await WarrantyEmailSync.create({
          message_id: emailResult?.messageId || `out-${draft.id}-${Date.now()}`,
          direction: 'out',
          from_address: process.env.SMTP_FROM || process.env.SMTP_USER || 'serwis@etagliwice.pl',
          to_address: draft.recipient_email,
          subject: draft.subject,
          text_body: draft.content,
          html_body: emailResult?.html || null,
          ticket_id: draft.ticket_id,
          ticket_number: ticket?.ticket_number || null,
          action_taken: emailResult?.sent ? 'sent_smtp' : 'error',
          error_message: emailResult?.reason || null,
          received_at: new Date()
        });
      }
      await WarrantyEvent.create({
        ticket_id: draft.ticket_id,
        kind: 'email_out',
        title: `Wysłano pismo: ${draft.subject}`,
        details: draft.content,
        author_id: req.user.id,
        audience: draft.recipient_type === 'vendor' ? 'vendor' : 'plk',
        metadata: { counterparty: draft.recipient_email || '' }
      });
      await syncTicketFromDraft(ticket, draft);
    }
    await draft.save();
    res.json(draft);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.put('/drafts/:id', need('ticket_write'), async (req, res) => {
  try {
    const draft = await WarrantyDraft.findByPk(req.params.id);
    if (!draft) return res.status(404).json({ message: 'Projekt nie istnieje.' });
    const payload = req.body || {};
    const { to_address, recipient_email, subject, body, content, attachment_ids } = payload;
    if (to_address !== undefined || recipient_email !== undefined) {
      draft.recipient_email = to_address !== undefined ? to_address : recipient_email;
    }
    if (subject !== undefined) draft.subject = subject;
    if (body !== undefined || content !== undefined) draft.content = body !== undefined ? body : content;
    if (attachment_ids !== undefined) {
      draft.attachment_ids = typeof attachment_ids === 'string' ? attachment_ids : JSON.stringify(attachment_ids);
    }
    await draft.save();
    res.json(draft);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/drafts/:id/approve', need('draft_approve'), async (req, res) => {
  try {
    const draft = await WarrantyDraft.findByPk(req.params.id);
    if (!draft) return res.status(404).json({ message: 'Projekt nie istnieje.' });
    draft.status = 'zatwierdzony';
    draft.approved_by = req.user.id;
    draft.approved_at = new Date();
    await draft.save();
    const ticket = await WarrantyTicket.findByPk(draft.ticket_id);
    await syncTicketFromDraft(ticket, draft);
    res.json(draft);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/drafts/:id/sent', need('ticket_write'), async (req, res) => {
  try {
    const draft = await WarrantyDraft.findByPk(req.params.id);
    if (!draft) return res.status(404).json({ message: 'Projekt nie istnieje.' });

    const payload = req.body || {};
    const toEmail = payload.to_address || payload.recipient_email || draft.recipient_email;
    if (toEmail) draft.recipient_email = toEmail;

    const ticket = await WarrantyTicket.findByPk(draft.ticket_id, { include: [{ model: WarrantyContract, as: 'contract' }] });

    let emailResult = null;
    if (payload.send_smtp && draft.recipient_email) {
      emailResult = await sendWarrantyNotification({
        to: draft.recipient_email,
        subject: draft.subject,
        text: draft.content,
        ticket,
        skipSync: true
      });
      await WarrantyEmailSync.create({
        message_id: emailResult?.messageId || `out-${draft.id}-${Date.now()}`,
        direction: 'out',
        from_address: process.env.SMTP_FROM || process.env.SMTP_USER || 'serwis@etagliwice.pl',
        to_address: draft.recipient_email,
        subject: draft.subject,
        text_body: draft.content,
        html_body: emailResult?.html || null,
        ticket_id: draft.ticket_id,
        ticket_number: ticket?.ticket_number || null,
        action_taken: emailResult?.sent ? 'sent_smtp' : 'error',
        error_message: emailResult?.reason || null,
        received_at: new Date()
      });
    }

    draft.status = 'wysłany';
    draft.sent_at = new Date();
    await draft.save();

    await WarrantyEvent.create({
      ticket_id: draft.ticket_id,
      kind: 'email_out',
      title: `Wysłano pismo${draft.recipient_email ? ` do ${draft.recipient_email}` : ''}: ${draft.subject}`,
      details: draft.content,
      author_id: req.user.id,
      audience: draft.recipient_type === 'vendor' ? 'vendor' : 'plk',
      metadata: { counterparty: draft.recipient_email || '', smtp_sent: Boolean(emailResult?.sent) }
    });

    await syncTicketFromDraft(ticket, draft);

    res.json({ ...draft.toJSON(), emailResult });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Bezpośrednia wysyłka zatwierdzonego pisma przez serwer SMTP (serwis@etagliwice.pl) z obsługą załączników
router.post('/drafts/:id/send-email', need('ticket_write'), upload.any(), async (req, res) => {
  try {
    const draft = await WarrantyDraft.findByPk(req.params.id);
    if (!draft) return res.status(404).json({ message: 'Projekt nie istnieje.' });

    const body = req.body || {};
    const toEmail = (body.to_address || body.recipient_email || draft.recipient_email || '').trim();
    if (!toEmail) {
      return res.status(400).json({ message: 'Podaj adres e-mail odbiorcy przed wysyłką.' });
    }

    draft.recipient_email = toEmail;
    if (body.subject) draft.subject = body.subject;
    if (body.body || body.content) draft.content = body.body || body.content;

    const ticket = await WarrantyTicket.findByPk(draft.ticket_id, {
      include: [
        { model: WarrantyContract, as: 'contract' },
        { model: WarrantyAttachment, as: 'attachments' }
      ]
    });

    const mailAttachments = [];
    let selectedIds = [];
    if (body.attachment_ids) {
      try {
        selectedIds = Array.isArray(body.attachment_ids)
          ? body.attachment_ids
          : JSON.parse(body.attachment_ids);
      } catch (_) {
        selectedIds = String(body.attachment_ids).split(',').map((x) => x.trim()).filter(Boolean);
      }
    } else if (draft.attachment_ids) {
      try {
        selectedIds = JSON.parse(draft.attachment_ids);
      } catch (_) {}
    }
    selectedIds = Array.from(new Set(selectedIds.map(Number).filter(Boolean)));

    // Dołącz istniejące załączniki ze sprawy
    if (selectedIds.length > 0 && ticket?.attachments) {
      for (const id of selectedIds) {
        const att = ticket.attachments.find((a) => a.id === id);
        if (att && att.file_path && fs.existsSync(att.file_path)) {
          mailAttachments.push({
            filename: att.original_name,
            path: att.file_path,
            size: att.file_size,
            contentType: att.mime_type || undefined
          });
        }
      }
    }

    // Dołącz nowe pliki wgrane bezpośrednio w formularzu
    const rawFiles = req.files || (req.file ? [req.file] : []);
    if (rawFiles && rawFiles.length > 0) {
      const { folderName, folderPath } = ensureTicketUploadFolder(ticket?.ticket_number, ticket?.id);
      for (const file of rawFiles) {
        let finalPath = file.path;
        let finalFileName = file.filename || file.originalname;
        if (file.path && fs.existsSync(file.path)) {
          finalFileName = buildSafeTicketFilename(file.originalname || file.filename);
          finalPath = path.join(folderPath, finalFileName);
          fs.copyFileSync(file.path, finalPath);
          try { fs.unlinkSync(file.path); } catch (_) {}
        }
        const createdAtt = await WarrantyAttachment.create({
          ticket_id: ticket.id,
          category: 'pismo',
          file_name: finalFileName,
          original_name: file.originalname || finalFileName,
          file_path: finalPath,
          folder_name: folderName,
          file_size: file.size,
          mime_type: file.mimetype,
          uploaded_by: req.user.id,
          description: `Załącznik do wysłanego e-maila: ${draft.subject}`
        });
        selectedIds.push(createdAtt.id);
        mailAttachments.push({
          filename: createdAtt.original_name,
          path: createdAtt.file_path,
          size: createdAtt.file_size,
          contentType: createdAtt.mime_type || undefined
        });
      }
    }

    const emailResult = await sendWarrantyNotification({
      to: toEmail,
      subject: draft.subject,
      text: draft.content,
      ticket,
      attachments: mailAttachments,
      skipSync: true
    });

    const attachedNames = mailAttachments.map((m) => m.filename);

    await WarrantyEmailSync.create({
      message_id: emailResult?.messageId || `out-${draft.id}-${Date.now()}`,
      direction: 'out',
      from_address: process.env.SMTP_FROM || process.env.SMTP_USER || 'serwis@etagliwice.pl',
      to_address: toEmail,
      subject: draft.subject,
      text_body: draft.content,
      html_body: emailResult?.html || null,
      error_message: emailResult?.reason || null,
      attachments_meta: attachedNames.length > 0 ? JSON.stringify(attachedNames) : null,
      ticket_id: draft.ticket_id,
      ticket_number: ticket?.ticket_number || null,
      action_taken: emailResult?.sent ? 'sent_smtp' : 'error',
      received_at: new Date()
    });

    if (!emailResult?.sent) {
      draft.smtp_status = 'error';
      draft.smtp_error = emailResult?.reason || 'Nieznany błąd wysyłki SMTP';
      await draft.save();
      return res.status(500).json({ message: `Błąd wysyłki SMTP: ${emailResult?.reason || 'Nieznany błąd'}` });
    }

    draft.status = 'wysłany';
    draft.sent_at = new Date();
    draft.attachment_ids = JSON.stringify(selectedIds);
    draft.smtp_status = 'sent';
    draft.smtp_error = null;
    draft.smtp_message_id = emailResult?.messageId || null;
    await draft.save();

    await WarrantyEvent.create({
      ticket_id: draft.ticket_id,
      kind: 'email_out',
      title: `Wysłano e-mail (SMTP) do ${toEmail}: ${draft.subject}` +
        (attachedNames.length > 0 ? ` [Załączniki (${attachedNames.length}): ${attachedNames.join(', ')}]` : ''),
      details: draft.content,
      author_id: req.user.id,
      audience: draft.recipient_type === 'vendor' ? 'vendor' : 'plk',
      metadata: {
        counterparty: toEmail,
        smtp_sent: true,
        message_id: emailResult.messageId,
        attachments: attachedNames
      }
    });

    await syncTicketFromDraft(ticket, draft);

    res.json({ ...draft.toJSON(), emailResult, attachedCount: mailAttachments.length, attachedNames });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ============================================================================================
// Kontrakty ETA i reguły SLA
// ============================================================================================
router.get('/contracts', need('view'), async (req, res) => {
  try {
    const where = {};
    if (req.query.status) where.status = req.query.status;
    if (req.query.q) {
      const q = `%${req.query.q}%`;
      where[Op.or] = [
        { contract_number: { [Op.like]: q } },
        { task_name: { [Op.like]: q } },
        { construction_number: { [Op.like]: q } },
        { pkp_unit: { [Op.like]: q } }
      ];
    }

    const [list, allTickets] = await Promise.all([
      WarrantyContract.findAll({
        where,
        include: [
          { model: WarrantySlaRule, as: 'slaRules' },
          { model: WarrantyDevice, as: 'devices' }
        ],
        order: [['id', 'DESC']]
      }),
      WarrantyTicket.findAll({ attributes: ['id', 'contract_id', 'status'] })
    ]);

    const result = list.map(c => {
      const json = c.toJSON();
      const cTickets = allTickets.filter(t => t.contract_id === c.id);
      json.sla_rules = json.slaRules || [];
      json.tickets_total = cTickets.length;
      json.tickets_open = cTickets.filter(t => t.status !== 'Zamknięte').length;
      return json;
    });

    res.json(result);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/contracts', need('contract_write'), async (req, res) => {
  try {
    const { contract_number, task_name, construction_number, client_id, pkp_unit, eta_warranty_start, eta_warranty_end, obligations, required_documents, notes, status } = req.body;
    if (!contract_number) return res.status(400).json({ message: 'Numer kontraktu jest wymagany.' });

    const contract = await WarrantyContract.create({
      contract_number, task_name, construction_number, client_id, pkp_unit,
      eta_warranty_start: eta_warranty_start || null,
      eta_warranty_end: eta_warranty_end || null,
      obligations, required_documents, notes,
      status: status || 'active',
      created_by: req.user.id
    });
    res.status(201).json(contract);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.get('/contracts/:id', need('view'), async (req, res) => {
  try {
    let contract = null;
    try {
      contract = await WarrantyContract.findByPk(req.params.id, {
        include: [
          { model: WarrantySlaRule, as: 'slaRules', separate: true },
          { model: WarrantyDevice, as: 'devices', separate: true },
          { 
            model: WarrantyVendorGuarantee, 
            as: 'vendorGuarantees', 
            separate: true,
            include: [{ model: WarrantyVendor, as: 'vendor' }] 
          }
        ]
      });
    } catch (incErr) {
      console.warn('Ostrzeżenie przy pobieraniu relacji kontraktu:', incErr.message);
      contract = await WarrantyContract.findByPk(req.params.id);
      if (contract) {
        let slaRules = [];
        let devices = [];
        let vendorGuarantees = [];
        try { slaRules = await WarrantySlaRule.findAll({ where: { contract_id: contract.id } }); } catch (_) {}
        try { devices = await WarrantyDevice.findAll({ where: { contract_id: contract.id } }); } catch (_) {}
        try { vendorGuarantees = await WarrantyVendorGuarantee.findAll({ where: { contract_id: contract.id } }); } catch (_) {}
        const json = contract.toJSON();
        json.sla_rules = slaRules;
        json.vendor_guarantees = vendorGuarantees;
        json.devices = devices;
        return res.json(json);
      }
    }

    if (!contract) return res.status(404).json({ message: 'Nie znaleziono kontraktu' });
    const json = contract.toJSON();
    json.sla_rules = json.slaRules || [];
    json.vendor_guarantees = json.vendorGuarantees || [];
    json.devices = json.devices || [];
    res.json(json);
  } catch (e) {
    console.error('Błąd pobierania kontraktu:', e);
    res.status(500).json({ message: e.message });
  }
});

router.put('/contracts/:id', need('contract_write'), async (req, res) => {
  try {
    const contract = await WarrantyContract.findByPk(req.params.id);
    if (!contract) return res.status(404).json({ message: 'Nie znaleziono kontraktu' });
    await contract.update(req.body);
    res.json(contract);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.delete('/contracts/:id', need('contract_write'), async (req, res) => {
  try {
    const contract = await WarrantyContract.findByPk(req.params.id);
    if (!contract) return res.status(404).json({ message: 'Nie znaleziono kontraktu' });
    await contract.destroy();
    res.json({ success: true, message: 'Usunięto kontrakt' });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/contracts/:id/sla-rules', need('sla_admin'), async (req, res) => {
  try {
    const {
      kind, label, duration, unit, applies_to_priority, priority,
      start_event, warn_before_hours, escalation_user_id, escalation_after_hours,
      active, description
    } = req.body;
    if (!kind || !label || !duration) return res.status(400).json({ message: 'Wszystkie pola są wymagane.' });

    const rule = await WarrantySlaRule.create({
      contract_id: req.params.id,
      kind,
      label,
      duration: Number(duration),
      unit: unit || 'hours',
      start_event: start_event || 'received_at',
      applies_to_priority: applies_to_priority || priority || 'ALL',
      priority: priority || applies_to_priority || null,
      warn_before_hours: Array.isArray(warn_before_hours)
        ? warn_before_hours.map(Number).filter((n) => n > 0)
        : (warn_before_hours ? [Number(warn_before_hours)].filter((n) => n > 0) : [24, 4]),
      escalation_user_id: escalation_user_id || null,
      escalation_after_hours: escalation_after_hours ? Number(escalation_after_hours) : null,
      active: active !== undefined ? Boolean(active) : true,
      description
    });
    res.status(201).json(rule);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.put('/sla-rules/:id', need('sla_admin'), async (req, res) => {
  try {
    const rule = await WarrantySlaRule.findByPk(req.params.id);
    if (!rule) return res.status(404).json({ message: 'Reguła SLA nie istnieje.' });
    await rule.update(req.body);
    res.json(rule);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ============================================================================================
// Baza dostawców i odrębne gwarancje producenta
// ============================================================================================
router.get('/vendors', need('view'), async (req, res) => {
  try {
    const [list, allTickets] = await Promise.all([
      WarrantyVendor.findAll({
        include: [{ model: WarrantyVendorGuarantee, as: 'guarantees', separate: true }],
        order: [['name', 'ASC']]
      }),
      WarrantyTicket.findAll({
        attributes: ['id', 'vendor_id', 'device_id', 'status'],
        include: [{ model: WarrantyDevice, as: 'primaryDevice', attributes: ['id', 'vendor_id'] }]
      })
    ]);

    const result = list.map(v => {
      const json = v.toJSON();
      const vTickets = allTickets.filter(t => t.vendor_id === v.id || t.primaryDevice?.vendor_id === v.id);
      json.tickets_total = vTickets.length;
      json.tickets_open = vTickets.filter(t => t.status !== 'Zamknięte').length;
      return json;
    });

    res.json(result);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/vendors', need('vendor_write'), async (req, res) => {
  try {
    const { name, type, contact_person, email, phone, service_contact, complaint_rules, claim_portal_url, claim_rules, response_due_days, notes, active } = req.body;
    if (!name) return res.status(400).json({ message: 'Nazwa dostawcy jest wymagana.' });

    const vendor = await WarrantyVendor.create({
      name,
      type: type || 'producent',
      contact_person,
      email,
      phone,
      service_contact: service_contact || null,
      complaint_rules: complaint_rules || claim_rules || null,
      claim_portal_url,
      claim_rules: claim_rules || complaint_rules || null,
      response_due_days: response_due_days || 14,
      notes,
      is_active: active !== undefined ? Boolean(active) : true
    });
    res.status(201).json(vendor);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.put('/vendors/:id', need('vendor_write'), async (req, res) => {
  try {
    const vendor = await WarrantyVendor.findByPk(req.params.id);
    if (!vendor) return res.status(404).json({ message: 'Dostawca nie istnieje.' });

    const payload = { ...req.body };
    if (payload.active !== undefined) payload.is_active = Boolean(payload.active);
    if (payload.complaint_rules !== undefined && payload.claim_rules === undefined) {
      payload.claim_rules = payload.complaint_rules;
    }
    await vendor.update(payload);
    res.json(vendor);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/vendors/:id/guarantees', need('vendor_write'), async (req, res) => {
  try {
    const {
      contract_id, device_id, guarantee_number, scope,
      start_date, end_date, response_hours, fix_days,
      claim_rules, claim_contact, service_terms, notes
    } = req.body;
    const g = await WarrantyVendorGuarantee.create({
      vendor_id: req.params.id,
      contract_id: contract_id || null,
      device_id: device_id || null,
      guarantee_number,
      scope: scope || null,
      start_date: start_date || null,
      end_date: end_date || null,
      response_hours: response_hours ? Number(response_hours) : null,
      fix_days: fix_days ? Number(fix_days) : null,
      claim_rules: claim_rules || service_terms || null,
      claim_contact,
      service_terms: service_terms || claim_rules || null,
      notes
    });
    res.status(201).json(g);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ============================================================================================
// Karty Urządzeń (Devices) + Import z bazy produktów ETA
// ============================================================================================
router.get('/devices', need('view'), async (req, res) => {
  try {
    const list = await WarrantyDevice.findAll({
      include: [
        { model: WarrantyContract, as: 'contract', attributes: ['id', 'contract_number'] },
        { model: WarrantyVendor, as: 'vendor', attributes: ['id', 'name'] }
      ],
      order: [['id', 'DESC']]
    });
    res.json(list);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/devices', need('device_write'), async (req, res) => {
  try {
    const { name, serial_number, type, category, model, location, line_track_km, contract_id, vendor_id, installation_date, notes } = req.body;
    if (!name) return res.status(400).json({ message: 'Nazwa urządzenia jest wymagana.' });

    const dev = await WarrantyDevice.create({
      name,
      serial_number,
      type: type || category || model || null,
      location,
      line_track_km,
      contract_id: contract_id || null,
      vendor_id: vendor_id || null,
      installation_date: installation_date || null,
      notes
    });
    res.status(201).json(dev);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post(['/devices/import-from-product', '/devices/import-product'], need('device_write'), async (req, res) => {
  try {
    const { product_id, contract_id, location } = req.body;
    let prod = null;
    try {
      prod = await MainProduct.findByPk(product_id);
    } catch (dbErr) {
      return res.status(400).json({ message: 'Baza główna niedostępna do importu.' });
    }
    if (!prod) return res.status(404).json({ message: 'Produkt nie istnieje w bazie ETA.' });

    const existing = await WarrantyDevice.findOne({ where: { product_id: prod.id } });
    if (existing) {
      if (contract_id && !existing.contract_id) {
        existing.contract_id = contract_id;
        await existing.save();
      }
      return res.json(existing);
    }

    const locParts = [prod.city, prod.address, prod.line_number ? `LK ${prod.line_number}` : null, prod.kilometer ? `km ${prod.kilometer}` : null].filter(Boolean);

    const dev = await WarrantyDevice.create({
      contract_id: contract_id || null,
      product_id: prod.id,
      order_id: prod.order_id,
      name: prod.name || `Produkt #${prod.id}`,
      type: 'Urządzenie ETA',
      serial_number: prod.serial_number || `P-${prod.id}`,
      location: location || locParts.join(', ') || null,
      line_track_km: [prod.line_number ? `LK ${prod.line_number}` : null, prod.kilometer ? `km ${prod.kilometer}` : null].filter(Boolean).join(' ') || null,
      notes: `Zaimportowano z produktu ETA #${prod.id} (zlecenie: ${prod.order_number || '-'})`
    });
    res.status(201).json(dev);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ============================================================================================
// Raporty, Analityka i Eksport CSV
// ============================================================================================
const PL_SHORT_MONTHS = ['Sty', 'Lut', 'Mar', 'Kwi', 'Maj', 'Cze', 'Lip', 'Sie', 'Wrz', 'Paź', 'Lis', 'Gru'];
function formatPeriodLabel(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
  const [y, m] = ym.split('-').map(Number);
  return `${PL_SHORT_MONTHS[(m - 1) % 12] || m} ${y}`;
}

function sanitizeCsvCell(val, key = '') {
  if (val === null || val === undefined) return '""';
  // Zamień wieloliniowe opisy na czytelny 1-liniowy ciąg, aby Excel nie rozciągał wierszy w pionie
  const str = String(val)
    .replace(/\r?\n+/g, ' | ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const escaped = str.replace(/"/g, '""');
  // Zabezpieczenie przed auto-konwersją numerów umów (np. "12/2025" -> "gru.25") i numerów linii/km przez polski MS Excel
  if (
    key === 'contract' ||
    key === 'contract_number' ||
    key === 'serial_number' ||
    /^\d{1,2}[/.-]\d{2,4}$/.test(str)
  ) {
    return `="${escaped}"`;
  }
  return `"${escaped}"`;
}

function sendReportResponse(req, res, reportPayload, csvFilenamePrefix = 'raport') {
  if (req.query.format === 'csv') {
    const cols = reportPayload.columns || [];
    const rows = reportPayload.rows || [];
    const summary = reportPayload.summary || [];
    const lines = [];

    // 1. Nagłówek raportu i sekcja wskaźników KPI (dzięki czemu plik w Excelu zawiera konkretne podsumowanie kierownicze)
    lines.push(`"RAPORT MODUŁU GWARANCJI ETA GLIWICE";"${String(reportPayload.title || csvFilenamePrefix).replace(/"/g, '""')}"`);
    lines.push(`"Data wygenerowania";"${new Date().toLocaleString('pl-PL')}"`);
    if (summary.length > 0) {
      lines.push('');
      lines.push('"PODSUMOWANIE WSKAŹNIKÓW KPI";"WARTOŚĆ"');
      for (const s of summary) {
        lines.push(`"${String(s.label || '').replace(/"/g, '""')}";"${String(s.value ?? 0).replace(/"/g, '""')}"`);
      }
    }
    lines.push('');

    // 2. Tabela szczegółowa zgłoszeń / dostawców
    const header = cols.map((c) => `"${String(c.label || c.key).replace(/"/g, '""')}"`).join(';');
    lines.push(header);
    for (const r of rows) {
      lines.push(cols.map((c) => sanitizeCsvCell(r[c.key], c.key)).join(';'));
    }

    const csv = lines.join('\r\n') + '\r\n';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${csvFilenamePrefix}_${new Date().toISOString().slice(0, 10)}.csv"`);
    return res.send('\uFEFF' + csv);
  }
  return res.json(reportPayload);
}

router.get('/reports/summary', need('reports'), async (req, res) => {
  try {
    const total = await WarrantyTicket.count();
    const open = await WarrantyTicket.count({ where: { status: { [Op.ne]: 'Zamknięte' } } });
    const p1 = await WarrantyTicket.count({ where: { priority: 'P1', status: { [Op.ne]: 'Zamknięte' } } });
    const slaBreached = await WarrantyTicket.count({ where: { sla_breached: true, status: { [Op.ne]: 'Zamknięte' } } });
    const slaWarning = await WarrantyTicket.count({ where: { sla_warning: true, status: { [Op.ne]: 'Zamknięte' } } });
    const closed = await WarrantyTicket.count({ where: { status: 'Zamknięte' } });

    res.json({ total, open, p1, slaBreached, slaWarning, closed });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Dane do wykresów wizualnych w zakładce Raporty (styl BI Dashboardu: AreaChart dynamiki, Donut Produktów, Geografia Stacji, SLA, Producenci)
router.get('/reports/charts', need('reports'), async (req, res) => {
  try {
    const tickets = await WarrantyTicket.findAll({
      include: [
        { model: WarrantyDevice, as: 'primaryDevice' },
        { model: WarrantyVendor, as: 'vendor', attributes: ['id', 'name', 'type'] },
        { model: WarrantyContract, as: 'contract', attributes: ['id', 'contract_number', 'task_name'] }
      ],
      order: [['id', 'ASC']]
    });

    const prodIds = [...new Set(tickets.map(t => t.product_id || t.primaryDevice?.product_id).filter(Boolean))];
    const mainProdMap = {};
    if (prodIds.length > 0) {
      try {
        const prods = await MainProduct.findAll({ where: { id: prodIds } });
        for (const p of prods) mainProdMap[p.id] = p;
      } catch (_) {}
    }

    const byPriorityMap = {
      P1: { count: 0, ticket_ids: [] },
      P2: { count: 0, ticket_ids: [] },
      P3: { count: 0, ticket_ids: [] }
    };
    const byStatusMap = {};
    const byProductMap = {};
    const byLiabilityMap = {};
    const byBranchMap = {};
    const byStationMap = {};
    const byVendorMap = {};
    const monthBuckets = {};

    let closedDurationHoursSum = 0;
    let closedDurationCount = 0;
    let totalServiceCost = 0;

    for (const t of tickets) {
      const p = t.priority || 'P3';
      if (!byPriorityMap[p]) byPriorityMap[p] = { count: 0, ticket_ids: [] };
      byPriorityMap[p].count++;
      byPriorityMap[p].ticket_ids.push(t.id);

      const st = t.status || 'Nowe';
      if (!byStatusMap[st]) byStatusMap[st] = { count: 0, ticket_ids: [] };
      byStatusMap[st].count++;
      byStatusMap[st].ticket_ids.push(t.id);

      const liab = t.liability || 'Nieustalona';
      if (!byLiabilityMap[liab]) byLiabilityMap[liab] = { count: 0, ticket_ids: [] };
      byLiabilityMap[liab].count++;
      byLiabilityMap[liab].ticket_ids.push(t.id);

      const br = t.branch || 'Nieskategoryzowana';
      if (!byBranchMap[br]) byBranchMap[br] = { count: 0, ticket_ids: [] };
      byBranchMap[br].count++;
      byBranchMap[br].ticket_ids.push(t.id);

      const stationRaw = (t.station || t.station_location || t.location_text || '')
        .split(/\r?\n|--/)[0]
        .trim();
      const stationLabel = stationRaw
        ? `${stationRaw}${t.line_km && !stationRaw.includes(t.line_km) ? ` (${t.line_km})` : ''}`
        : (t.line_km || 'Brak określonej lokalizacji');
      if (!byStationMap[stationLabel]) byStationMap[stationLabel] = { count: 0, ticket_ids: [] };
      byStationMap[stationLabel].count++;
      byStationMap[stationLabel].ticket_ids.push(t.id);

      const vendorLabel = t.vendor?.name
        ? `${t.vendor.name}${t.vendor.type ? ` (${t.vendor.type})` : ''}`
        : 'Obsługa wewnętrzna ETA / Nieprzypisano';
      if (!byVendorMap[vendorLabel]) byVendorMap[vendorLabel] = { count: 0, ticket_ids: [] };
      byVendorMap[vendorLabel].count++;
      byVendorMap[vendorLabel].ticket_ids.push(t.id);

      const pid = t.product_id || t.primaryDevice?.product_id;
      const mp = pid ? mainProdMap[pid] : null;
      const prodLabel = mp
        ? `${mp.name || 'Produkt ETA'}${mp.marker ? ` [${mp.marker}]` : ''}`
        : (t.primaryDevice?.name
          ? `${t.primaryDevice.name}${t.primaryDevice.model ? ` [${t.primaryDevice.model}]` : ''}`
          : 'Nieprzypisane urządzenie');
      if (!byProductMap[prodLabel]) byProductMap[prodLabel] = { count: 0, ticket_ids: [] };
      byProductMap[prodLabel].count++;
      byProductMap[prodLabel].ticket_ids.push(t.id);

      if (t.service_cost) totalServiceCost += Number(t.service_cost) || 0;
      const endDt = t.repair_date || t.closed_at;
      if (endDt && t.received_at) {
        const hrs = (new Date(endDt) - new Date(t.received_at)) / 3600000;
        if (hrs >= 0) {
          closedDurationHoursSum += hrs;
          closedDurationCount++;
        }
      }

      const recDate = t.received_at ? new Date(t.received_at) : new Date();
      const recMonth = recDate.toISOString().slice(0, 7);
      if (!monthBuckets[recMonth]) {
        monthBuckets[recMonth] = { period: recMonth, month: formatPeriodLabel(recMonth), zgloszenia: 0, zamkniete: 0, p1: 0 };
      }
      monthBuckets[recMonth].zgloszenia++;
      if (t.priority === 'P1') monthBuckets[recMonth].p1++;

      if (t.status === 'Zamknięte' || t.closed_at || t.repair_date) {
        const clDate = new Date(t.closed_at || t.repair_date || t.received_at);
        const clMonth = clDate.toISOString().slice(0, 7);
        if (!monthBuckets[clMonth]) {
          monthBuckets[clMonth] = { period: clMonth, month: formatPeriodLabel(clMonth), zgloszenia: 0, zamkniete: 0, p1: 0 };
        }
        monthBuckets[clMonth].zamkniete++;
      }
    }

    // Zbuduj ciągłą oś czasu z ostatnich 8 miesięcy do najnowszego miesiąca w danych, aby wykres AreaChart wyglądał jak na Dashboardzie
    const now = new Date();
    const maxDate = tickets.length > 0
      ? new Date(Math.max(now.getTime(), ...tickets.map(t => new Date(t.received_at || now).getTime())))
      : now;
    for (let i = 7; i >= 0; i--) {
      const d = new Date(maxDate.getFullYear(), maxDate.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!monthBuckets[ym]) {
        monthBuckets[ym] = { period: ym, month: formatPeriodLabel(ym), zgloszenia: 0, zamkniete: 0, p1: 0 };
      }
    }
    const timeline = Object.values(monthBuckets)
      .sort((a, b) => a.period.localeCompare(b.period))
      .map((item) => ({
        ...item,
        month: item.month || formatPeriodLabel(item.period)
      }));

    const toSortedList = (obj) =>
      Object.entries(obj)
        .map(([label, val]) => {
          if (typeof val === 'object' && val !== null) {
            return { label, count: val.count || 0, ticket_ids: val.ticket_ids || [] };
          }
          return { label, count: Number(val) || 0, ticket_ids: [] };
        })
        .sort((a, b) => b.count - a.count);

    const slaBreachedCount = tickets.filter(t => t.sla_breached).length;
    const slaCompliancePct = tickets.length > 0
      ? Math.round(((tickets.length - slaBreachedCount) / tickets.length) * 100)
      : 100;
    const disputesCount = tickets.filter((t) => {
      const flags = Array.isArray(t.flags) ? t.flags : [];
      return flags.includes('Spór co do odpowiedzialności') || /sporn/i.test(t.liability || '');
    }).length;
    const withDashboardIssue = tickets.filter((t) => Boolean(t.main_issue_id)).length;

    res.json({
      total: tickets.length,
      open: tickets.filter(t => t.status !== 'Zamknięte').length,
      closed: tickets.filter(t => t.status === 'Zamknięte').length,
      p1Open: tickets.filter(t => t.priority === 'P1' && t.status !== 'Zamknięte').length,
      linkedToEta: tickets.filter(t => t.product_id || t.primaryDevice?.product_id).length,
      withDashboardIssue,
      disputesCount,
      slaBreached: slaBreachedCount,
      slaBreachedCount,
      slaCompliancePct,
      avgResolutionHours: closedDurationCount > 0 ? Number((closedDurationHoursSum / closedDurationCount).toFixed(1)) : null,
      totalServiceCost: Number(totalServiceCost.toFixed(2)),
      timeline,
      byPriority: [
        { key: 'P1', label: 'P1 — Krytyczny', count: byPriorityMap.P1?.count || 0, ticket_ids: byPriorityMap.P1?.ticket_ids || [], color: '#ef4444' },
        { key: 'P2', label: 'P2 — Wysoki', count: byPriorityMap.P2?.count || 0, ticket_ids: byPriorityMap.P2?.ticket_ids || [], color: '#f97316' },
        { key: 'P3', label: 'P3 — Standardowy', count: byPriorityMap.P3?.count || 0, ticket_ids: byPriorityMap.P3?.ticket_ids || [], color: '#3b82f6' }
      ],
      byStatus: toSortedList(byStatusMap),
      byProductOrMarker: toSortedList(byProductMap).slice(0, 8),
      byStation: toSortedList(byStationMap).slice(0, 8),
      byVendor: toSortedList(byVendorMap).slice(0, 8),
      byLiability: toSortedList(byLiabilityMap),
      byBranch: toSortedList(byBranchMap).slice(0, 8)
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Pomocnicza funkcja formatująca wiersz zgłoszenia do tabel i raportów CSV
function formatTicketReportRow(t) {
  const cleanDesc = String(t.description || '-')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const loc = [t.station_location || t.station, t.line_km].filter(Boolean).join(' · ') || '-';
  const devStr = t.primaryDevice
    ? `${t.primaryDevice.name}${t.primaryDevice.serial_number ? ` [S/N: ${t.primaryDevice.serial_number}]` : ''}`
    : '-';
  return {
    id: t.id,
    ticket_id: t.id,
    ticket_number: t.ticket_number,
    received_at: t.received_at ? new Date(t.received_at).toLocaleDateString('pl-PL') : '-',
    priority: t.priority,
    status: t.status,
    contract: t.contract?.contract_number || '-',
    contract_id: t.contract_id || t.contract?.id || null,
    task_name: t.contract?.task_name || '-',
    location: loc,
    device: devStr,
    vendor: t.vendor?.name || '-',
    owner: t.owner?.full_name || t.owner?.username || '-',
    liability: t.liability || 'W toku',
    next_action: t.next_action
      ? `${t.next_action}${t.next_action_due ? ` (do ${new Date(t.next_action_due).toLocaleDateString('pl-PL')})` : ''}`
      : '-',
    title: t.title || '-',
    description: cleanDesc.length > 180 ? `${cleanDesc.slice(0, 180)}...` : cleanDesc
  };
}

const REPORT_TICKET_COLUMNS = [
  { key: 'ticket_number', label: 'Nr zgłoszenia' },
  { key: 'received_at', label: 'Data wpływu' },
  { key: 'priority', label: 'Priorytet' },
  { key: 'status', label: 'Status' },
  { key: 'contract', label: 'Umowa / Kontrakt' },
  { key: 'location', label: 'Stacja / Lokalizacja' },
  { key: 'device', label: 'Urządzenie i S/N' },
  { key: 'vendor', label: 'Producent / Dostawca' },
  { key: 'owner', label: 'Prowadzący' },
  { key: 'liability', label: 'Odpowiedzialność' },
  { key: 'next_action', label: 'Najbliższe działanie i termin' },
  { key: 'title', label: 'Tytuł usterki' },
  { key: 'description', label: 'Opis usterki' }
];

// Raport tygodniowy
router.get('/reports/weekly', need('reports'), async (req, res) => {
  try {
    const targetDate = req.query.date ? new Date(req.query.date) : new Date();
    const day = targetDate.getDay() || 7;
    const startOfWeek = new Date(targetDate);
    startOfWeek.setDate(targetDate.getDate() - (day - 1));
    startOfWeek.setHours(0, 0, 0, 0);

    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 6);
    endOfWeek.setHours(23, 59, 59, 999);

    const allWeekOrActiveTickets = await WarrantyTicket.findAll({
      where: {
        [Op.or]: [
          { received_at: { [Op.between]: [startOfWeek, endOfWeek] } },
          { created_at: { [Op.between]: [startOfWeek, endOfWeek] } },
          { status: { [Op.ne]: 'Zamknięte' } }
        ]
      },
      include: [
        { model: WarrantyContract, as: 'contract', attributes: ['id', 'contract_number', 'task_name'] },
        { model: WarrantyDevice, as: 'primaryDevice', attributes: ['id', 'name', 'serial_number'] },
        { model: WarrantyVendor, as: 'vendor', attributes: ['id', 'name'] },
        { model: User, as: 'owner', attributes: ['id', 'username', 'full_name'] }
      ],
      order: [['id', 'DESC']]
    });

    const newInWeek = allWeekOrActiveTickets.filter((t) => {
      const dt = new Date(t.received_at || t.created_at);
      return dt >= startOfWeek && dt <= endOfWeek;
    });
    const ticketsToShow = newInWeek.length > 0 ? newInWeek : allWeekOrActiveTickets;

    const openTickets = await WarrantyTicket.count({ where: { status: { [Op.ne]: 'Zamknięte' } } });
    const p1Count = ticketsToShow.filter(t => t.priority === 'P1').length;
    const closedThisWeek = allWeekOrActiveTickets.filter(t => {
      if (t.status !== 'Zamknięte') return false;
      const cl = new Date(t.closed_at || t.updated_at || t.received_at);
      return cl >= startOfWeek && cl <= endOfWeek;
    }).length;
    const overdueCount = await WarrantyTicket.count({ where: { sla_breached: true, status: { [Op.ne]: 'Zamknięte' } } });
    const decisionCount = await WarrantyTicket.count({
      where: {
        status: { [Op.ne]: 'Zamknięte' },
        flags: { [Op.like]: '%Wymaga decyzji%' }
      }
    });

    return sendReportResponse(req, res, {
      title: `Raport tygodniowy (${startOfWeek.toLocaleDateString('pl-PL')} – ${endOfWeek.toLocaleDateString('pl-PL')})`,
      summary: [
        { label: 'Nowe zgłoszenia w tygodniu', value: newInWeek.length },
        { label: 'Zamknięte w tygodniu', value: closedThisWeek },
        { label: 'Zgłoszenia krytyczne P1', value: p1Count },
        { label: 'Otwarte / Aktywne łącznie', value: openTickets },
        { label: 'Zaległe (po terminie SLA)', value: overdueCount },
        { label: 'Wymagające decyzji', value: decisionCount }
      ],
      columns: REPORT_TICKET_COLUMNS,
      rows: ticketsToShow.map(formatTicketReportRow)
    }, 'raport_tygodniowy');
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Raport miesięczny
router.get('/reports/monthly', need('reports'), async (req, res) => {
  try {
    const rawMonth = req.query.month || req.query.date || new Date().toISOString().slice(0, 7);
    const monthStr = String(rawMonth).slice(0, 7);
    const [year, month] = monthStr.split('-').map(Number);
    const startOfMonth = new Date(year, (month || 1) - 1, 1, 0, 0, 0, 0);
    const endOfMonth = new Date(year, month || 1, 0, 23, 59, 59, 999);

    const tickets = await WarrantyTicket.findAll({
      where: {
        [Op.or]: [
          { received_at: { [Op.between]: [startOfMonth, endOfMonth] } },
          { created_at: { [Op.between]: [startOfMonth, endOfMonth] } }
        ]
      },
      include: [
        { model: WarrantyContract, as: 'contract', attributes: ['id', 'contract_number', 'task_name'] },
        { model: WarrantyDevice, as: 'primaryDevice', attributes: ['id', 'name', 'serial_number'] },
        { model: WarrantyVendor, as: 'vendor', attributes: ['id', 'name'] },
        { model: User, as: 'owner', attributes: ['id', 'username', 'full_name'] }
      ],
      order: [['id', 'DESC']]
    });

    const p1Count = tickets.filter(t => t.priority === 'P1').length;
    const closedCount = tickets.filter(t => t.status === 'Zamknięte').length;
    const slaBreached = tickets.filter(t => t.sla_breached).length;

    return sendReportResponse(req, res, {
      title: `Raport miesięczny (${monthStr})`,
      summary: [
        { label: 'Wpływ w miesiącu', value: tickets.length },
        { label: 'Zamknięte w miesiącu', value: closedCount },
        { label: 'Sprawy krytyczne P1', value: p1Count },
        { label: 'Przekroczenia terminów SLA', value: slaBreached }
      ],
      columns: REPORT_TICKET_COLUMNS,
      rows: tickets.map(formatTicketReportRow)
    }, `raport_miesieczny_${monthStr}`);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Raport producentów i dostawców
router.get('/reports/vendors', need('reports'), async (req, res) => {
  try {
    const [vendors, tasks, tickets] = await Promise.all([
      WarrantyVendor.findAll({
        include: [{ model: WarrantyVendorGuarantee, as: 'guarantees' }]
      }),
      WarrantyTask.findAll({
        where: { vendor_id: { [Op.ne]: null } }
      }),
      WarrantyTicket.findAll({
        include: [{ model: WarrantyDevice, as: 'primaryDevice' }]
      })
    ]);

    return sendReportResponse(req, res, {
      title: 'Raport rzetelności, awaryjności i czasów reakcji dostawców',
      summary: [
        { label: 'Liczba dostawców w bazie', value: vendors.length },
        { label: 'Zgłoszone zadania do dostawców', value: tasks.length },
        { label: 'Zadania ukończone', value: tasks.filter(t => t.status === 'wykonane').length }
      ],
      columns: [
        { key: 'name', label: 'Nazwa dostawcy' },
        { key: 'type', label: 'Rola / Typ' },
        { key: 'tickets_count', label: 'Liczba awarii' },
        { key: 'response_due_days', label: 'Dekl. termin odp. (dni)' },
        { key: 'avg_fix_days', label: 'Śr. czas usunięcia wady' },
        { key: 'guarantees_count', label: 'Gwarancje w bazie' },
        { key: 'tasks_count', label: 'Zadania serwisowe' },
        { key: 'contact', label: 'Kontakt' }
      ],
      rows: vendors.map(v => {
        const vTickets = tickets.filter(t => t.vendor_id === v.id || t.primaryDevice?.vendor_id === v.id);
        const closedWithDates = vTickets.filter(t => t.closed_at && t.received_at);
        const avgDays = closedWithDates.length > 0
          ? (closedWithDates.reduce((s, t) => s + (new Date(t.closed_at) - new Date(t.received_at)) / 86400000, 0) / closedWithDates.length).toFixed(1) + ' dni'
          : '-';
        return {
          name: v.name,
          type: v.type,
          tickets_count: vTickets.length,
          response_due_days: v.response_due_days || 14,
          avg_fix_days: avgDays,
          guarantees_count: v.guarantees?.length || 0,
          tasks_count: tasks.filter(t => t.vendor_id === v.id).length,
          contact: v.email || v.phone || v.contact_person || '-'
        };
      })
    }, 'raport_dostawcow');
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Raport kontraktowy
router.get('/reports/contract/:id', need('reports'), async (req, res) => {
  try {
    const contract = await WarrantyContract.findByPk(req.params.id, {
      include: [
        { model: WarrantySlaRule, as: 'slaRules' },
        { model: WarrantyDevice, as: 'devices' }
      ]
    });
    if (!contract) return res.status(404).json({ message: 'Kontrakt nie istnieje.' });

    const tickets = await WarrantyTicket.findAll({
      where: { contract_id: contract.id },
      include: [
        { model: WarrantyContract, as: 'contract', attributes: ['id', 'contract_number', 'task_name'] },
        { model: WarrantyDevice, as: 'primaryDevice', attributes: ['id', 'name', 'serial_number'] },
        { model: WarrantyVendor, as: 'vendor', attributes: ['id', 'name'] },
        { model: User, as: 'owner', attributes: ['id', 'username', 'full_name'] }
      ],
      order: [['id', 'DESC']]
    });

    return sendReportResponse(req, res, {
      title: `Raport kontraktu: ${contract.contract_number} (${contract.task_name || 'Brak nazwy'})`,
      summary: [
        { label: 'Łącznie zgłoszeń', value: tickets.length },
        { label: 'Otwarte sprawy', value: tickets.filter(t => t.status !== 'Zamknięte').length },
        { label: 'Zamknięte sprawy', value: tickets.filter(t => t.status === 'Zamknięte').length },
        { label: 'Zarejestrowane urządzenia', value: contract.devices?.length || 0 }
      ],
      columns: REPORT_TICKET_COLUMNS,
      rows: tickets.map(formatTicketReportRow)
    }, `raport_kontraktu_${contract.id}`);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Awarie powtarzalne
router.get(['/analytics/repeat', '/reports/repeat-failures'], need('reports'), async (req, res) => {
  try {
    const min = Number(req.query.min) || 2;
    const tickets = await WarrantyTicket.findAll({
      include: [{ model: WarrantyDevice, as: 'primaryDevice' }],
      order: [['id', 'DESC']]
    });

    const groups = {};
    for (const t of tickets) {
      const dev = t.primaryDevice;
      const key = dev
        ? `${dev.name} [SN: ${dev.serial_number || 'brak'}]`
        : (t.product_id ? `Produkt ETA #${t.product_id}` : 'Urządzenia nieskategoryzowane');
      if (!groups[key]) {
        groups[key] = {
          device_name: dev?.name || (t.product_id ? `Produkt ETA #${t.product_id}` : 'Brak nazwy'),
          serial_number: dev?.serial_number || '-',
          count: 0,
          tickets: []
        };
      }
      groups[key].count++;
      groups[key].tickets.push(t);
    }

    const rows = Object.values(groups)
      .filter(g => g.count >= min)
      .sort((a, b) => b.count - a.count);

    return sendReportResponse(req, res, {
      title: `Analiza powtarzalności awarii (minimum ${min} wystąpienia)`,
      summary: [
        { label: 'Urządzenia z powtarzalną awarią', value: rows.length },
        { label: 'Łączna liczba powiązanych zgłoszeń', value: rows.reduce((s, r) => s + r.count, 0) }
      ],
      columns: [
        { key: 'device_name', label: 'Nazwa urządzenia' },
        { key: 'serial_number', label: 'Nr seryjny' },
        { key: 'count', label: 'Liczba awarii' },
        { key: 'tickets_list', label: 'Zgłoszenia' }
      ],
      rows: rows.map(r => ({
        device_name: r.device_name,
        serial_number: r.serial_number,
        count: r.count,
        tickets_list: r.tickets.map(t => t.ticket_number).join(', ')
      }))
    }, 'raport_awarie_powtarzalne');
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.get('/reports/:type/export', need('reports'), async (req, res) => {
  try {
    const { type } = req.params;
    let csv = '';

    const tickets = await WarrantyTicket.findAll({
      include: [
        { model: WarrantyContract, as: 'contract' },
        { model: User, as: 'owner' }
      ],
      order: [['id', 'DESC']]
    });

    csv = 'Numer;Status;Priorytet;Data wplywu;Umowa;Lokalizacja;Wlasciciel;Odpowiedzialnosc\n';
    for (const t of tickets) {
      csv += `"${t.ticket_number}";"${t.status}";"${t.priority}";"${t.received_at}";"${t.contract?.contract_number || ''}";"${t.location_text || t.station_location || ''}";"${t.owner?.username || ''}";"${t.liability || ''}"\n`;
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="raport_gwarancji_${type}_${Date.now()}.csv"`);
    res.send('\uFEFF' + csv);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ============================================================================================
// Integracja Poczty E-mail (SMTP + IMAP: serwis@etagliwice.pl)
// ============================================================================================
router.get('/email/status', need('view'), async (req, res) => {
  try {
    const status = await checkEmailStatus();
    const recentSyncs = await WarrantyEmailSync.count();
    res.json({ ...status, totalSyncedMessages: recentSyncs });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.get('/email/history', need('view'), async (req, res) => {
  try {
    const list = await WarrantyEmailSync.findAll({
      order: [['id', 'DESC']],
      limit: Number(req.query.limit) || 50
    });
    res.json(list);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Pobranie listy wysłanych wiadomości e-mail (SMTP out) wraz z wygenerowanym podglądem HTML 1:1
router.get('/email/sent', need('view'), async (req, res) => {
  try {
    const [syncOut, sentDrafts] = await Promise.all([
      WarrantyEmailSync.findAll({
        where: { direction: 'out' },
        order: [['id', 'DESC']],
        limit: Number(req.query.limit) || 50
      }),
      WarrantyDraft.findAll({
        where: { status: 'wysłany' },
        order: [['sent_at', 'DESC'], ['id', 'DESC']],
        limit: 50
      })
    ]);

    const ticketIds = [...new Set([
      ...syncOut.map(s => s.ticket_id).filter(Boolean),
      ...sentDrafts.map(d => d.ticket_id).filter(Boolean)
    ])];
    const ticketsMap = {};
    if (ticketIds.length > 0) {
      const tickets = await WarrantyTicket.findAll({
        where: { id: ticketIds },
        include: [{ model: WarrantyContract, as: 'contract', attributes: ['id', 'contract_number'] }]
      });
      for (const t of tickets) ticketsMap[t.id] = t;
    }

    // Dopasuj brakujące treści z wysłanych pism (WarrantyDraft) dla starszych wpisów w WarrantyEmailSync
    const items = syncOut.map((s) => {
      const json = s.toJSON();
      const t = json.ticket_id ? ticketsMap[json.ticket_id] : null;
      const matchingDraft = sentDrafts.find(
        (d) => (json.ticket_id && d.ticket_id === json.ticket_id && d.subject === json.subject) || d.subject === json.subject
      );
      const textBody = json.text_body || matchingDraft?.content || '';
      const htmlBody = json.html_body || buildStyledWarrantyEmailHtml({
        subject: json.subject,
        text: textBody,
        ticket: t
      });
      return {
        id: `sync-${json.id}`,
        uid: `OUT-${json.id}`,
        messageId: json.message_id,
        from: json.from_address || 'serwis@etagliwice.pl',
        to: json.to_address || matchingDraft?.recipient_email || '-',
        subject: json.subject || '(Bez tematu)',
        date: json.received_at || json.created_at,
        textBody,
        htmlBody,
        action_taken: json.action_taken,
        error_message: json.error_message,
        linkedTicket: t ? {
          id: t.id,
          ticket_number: t.ticket_number,
          title: t.title,
          status: t.status,
          priority: t.priority
        } : null
      };
    });

    // Dodaj wysłane pisma z WarrantyDraft, które nie miały wpisu w WarrantyEmailSync
    for (const d of sentDrafts) {
      const alreadyIn = items.some((it) => it.linkedTicket?.id === d.ticket_id && it.subject === d.subject);
      if (!alreadyIn) {
        const t = d.ticket_id ? ticketsMap[d.ticket_id] : null;
        items.push({
          id: `draft-${d.id}`,
          uid: `DRAFT-${d.id}`,
          messageId: `draft-${d.id}`,
          from: 'serwis@etagliwice.pl',
          to: d.recipient_email || '-',
          subject: d.subject,
          date: d.sent_at || d.updated_at,
          textBody: d.content || '',
          htmlBody: buildStyledWarrantyEmailHtml({ subject: d.subject, text: d.content || '', ticket: t }),
          action_taken: 'sent_draft',
          linkedTicket: t ? {
            id: t.id,
            ticket_number: t.ticket_number,
            title: t.title,
            status: t.status,
            priority: t.priority
          } : null
        });
      }
    }

    res.json({ messages: items });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Podgląd wyrenderowanego szablonu HTML wiadomości e-mail na żywo
router.post('/email/preview-html', need('view'), async (req, res) => {
  try {
    const { subject, text, ticket_id } = req.body;
    let ticket = null;
    if (ticket_id) {
      ticket = await WarrantyTicket.findByPk(ticket_id, {
        include: [{ model: WarrantyContract, as: 'contract', attributes: ['id', 'contract_number'] }]
      });
    }
    const html = buildStyledWarrantyEmailHtml({ subject, text, ticket });
    res.json({ html });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Pobranie żywej listy wiadomości ze skrzynki IMAP serwis@etagliwice.pl (wraz z automatyczną synchronizacją)
router.get('/email/inbox', need('view'), async (req, res) => {
  try {
    const limit = Number(req.query.limit) || 30;
    const autoSync = req.query.sync !== '0' && req.query.sync !== 'false';
    const data = await fetchLiveImapInbox({ limit, autoSync });
    res.json(data);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Ręczne utworzenie lub podpięcie zgłoszenia GW z konkretnej wiadomości ze skrzynki IMAP (po UID) z możliwością edycji pól
router.post('/email/inbox/:uid/create-ticket', need('ticket_write'), async (req, res) => {
  try {
    const result = await createTicketFromImapUid(req.params.uid, req.body || {}, req.user?.id || null);
    res.json(result);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Ukrycie / przywrócenie wiadomości e-mail w widoku Skrzynki bez usuwania z serwera IMAP
router.post('/email/inbox/:uid/hide', need('view'), async (req, res) => {
  try {
    const { hidden = true, reason, messageId, subject, from, date } = req.body || {};
    const syncRecord = await setInboxEmailHidden({
      uid: req.params.uid,
      messageId,
      subject,
      from,
      date,
      hidden: Boolean(hidden),
      reason
    });
    res.json({ success: true, isHidden: Boolean(syncRecord.is_hidden), syncRecord });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Ustawienia automatyzacji skrzynki e-mail (np. auto-tworzenie zgłoszeń z pilnych maili [ZGŁOSZENIE] / [P1])
router.get('/email/settings', need('view'), async (req, res) => {
  try {
    res.json(getEmailSettings());
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.put('/email/settings', need('ticket_write'), async (req, res) => {
  try {
    const updated = updateEmailSettings(req.body || {});
    res.json(updated);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/email/sync', need('ticket_write'), async (req, res) => {
  try {
    const result = await syncImapInbox({
      limit: Number(req.body?.limit) || 25,
      createNewForAll: Boolean(req.body?.createNewForAll)
    });
    res.json(result);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/email/test-send', need('ticket_write'), async (req, res) => {
  try {
    const targetEmail = (req.body?.to || req.body?.email || process.env.SMTP_USER || 'serwis@etagliwice.pl').trim();
    const mode = req.body?.mode || 'test';
    const ticketNumber = req.body?.ticket_number || null;

    let subject = req.body?.subject;
    let bodyText = req.body?.body;

    if (!subject) {
      if (mode === 'existing_ticket' && ticketNumber) {
        subject = `Re: [${ticketNumber}] Powiadomienie z Modułu Gwarancji ETA`;
      } else {
        subject = `[TEST] Testowe powiadomienie z Modułu Gwarancji ETA`;
      }
    }

    if (!bodyText) {
      bodyText = [
        `Szanowni Państwo,`,
        ``,
        `To jest wiadomość testowa wysłana z Modułu Gwarancji ETA Gliwice.`,
        `Otrzymanie tego e-maila potwierdza prawidłowe działanie powiadomień systemowych dla wskazanego adresu.`,
        ``,
        `Data wysyłki: ${new Date().toLocaleString('pl-PL')}`,
        ``,
        `Z poważaniem,`,
        `Zespół Obsługi Gwarancji ETA Sp. z o.o.`
      ].join('\n');
    }

    const sendRes = await sendWarrantyNotification({
      to: targetEmail,
      subject,
      text: bodyText,
      skipSync: true
    });

    await WarrantyEmailSync.create({
      message_id: sendRes?.messageId || `test-out-${Date.now()}`,
      direction: 'out',
      from_address: process.env.SMTP_FROM || process.env.SMTP_USER || 'serwis@etagliwice.pl',
      to_address: targetEmail,
      subject,
      text_body: bodyText,
      html_body: sendRes?.html || null,
      action_taken: sendRes?.sent ? 'sent_smtp_test' : 'error',
      error_message: sendRes?.reason || null,
      received_at: new Date()
    });

    res.json({
      sent: Boolean(sendRes?.sent),
      messageId: sendRes?.messageId || null,
      reason: sendRes?.reason || null,
      to: targetEmail,
      subject
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Bezpośrednia odpowiedź na wiadomość ze skrzynki e-mail (z opcją załączników)
router.post('/email/reply', need('ticket_write'), upload.any(), async (req, res) => {
  try {
    const toEmail = (req.body?.to || req.body?.to_address || '').trim();
    const subject = (req.body?.subject || '').trim();
    const content = req.body?.body || req.body?.content || '';
    const ticketId = req.body?.ticket_id ? Number(req.body.ticket_id) : null;
    const inReplyToUid = req.body?.in_reply_to_uid || null;

    if (!toEmail) return res.status(400).json({ message: 'Podaj adres e-mail odbiorcy.' });
    if (!subject) return res.status(400).json({ message: 'Podaj temat wiadomości.' });
    if (!content) return res.status(400).json({ message: 'Treść wiadomości nie może być pusta.' });

    let ticket = null;
    if (ticketId) {
      ticket = await WarrantyTicket.findByPk(ticketId, {
        include: [
          { model: WarrantyContract, as: 'contract' },
          { model: WarrantyAttachment, as: 'attachments' }
        ]
      });
    }

    const mailAttachments = [];
    let selectedIds = [];
    if (req.body?.attachment_ids) {
      try {
        selectedIds = Array.isArray(req.body.attachment_ids)
          ? req.body.attachment_ids
          : JSON.parse(req.body.attachment_ids);
      } catch (_) {
        selectedIds = String(req.body.attachment_ids).split(',').map((x) => x.trim()).filter(Boolean);
      }
    }
    selectedIds = Array.from(new Set(selectedIds.map(Number).filter(Boolean)));

    // Dołącz załączniki ze sprawy
    if (selectedIds.length > 0 && ticket?.attachments) {
      for (const id of selectedIds) {
        const att = ticket.attachments.find((a) => a.id === id);
        if (att && att.file_path && fs.existsSync(att.file_path)) {
          mailAttachments.push({
            filename: att.original_name,
            path: att.file_path,
            size: att.file_size,
            contentType: att.mime_type || undefined
          });
        }
      }
    }

    // Dołącz nowe wgrane pliki z dysku
    const rawFiles = req.files || (req.file ? [req.file] : []);
    if (rawFiles && rawFiles.length > 0) {
      const { folderName, folderPath } = ensureTicketUploadFolder(ticket?.ticket_number || 'INBOX', ticket?.id || 0);
      for (const file of rawFiles) {
        let finalPath = file.path;
        let finalFileName = file.filename || file.originalname;
        if (file.path && fs.existsSync(file.path)) {
          finalFileName = buildSafeTicketFilename(file.originalname || file.filename);
          finalPath = path.join(folderPath, finalFileName);
          fs.copyFileSync(file.path, finalPath);
          try { fs.unlinkSync(file.path); } catch (_) {}
        }
        if (ticket) {
          const createdAtt = await WarrantyAttachment.create({
            ticket_id: ticket.id,
            category: 'email',
            file_name: finalFileName,
            original_name: file.originalname || finalFileName,
            file_path: finalPath,
            folder_name: folderName,
            file_size: file.size,
            mime_type: file.mimetype,
            uploaded_by: req.user.id,
            description: `Załącznik do odpowiedzi e-mail: ${subject}`
          });
          selectedIds.push(createdAtt.id);
        }
        mailAttachments.push({
          filename: file.originalname || finalFileName,
          path: finalPath,
          size: file.size,
          contentType: file.mimetype || undefined
        });
      }
    }

    const emailResult = await sendWarrantyNotification({
      to: toEmail,
      subject,
      text: content,
      ticket,
      attachments: mailAttachments,
      skipSync: true
    });

    const attachedNames = mailAttachments.map((m) => m.filename);

    await WarrantyEmailSync.create({
      message_id: emailResult?.messageId || `reply-${Date.now()}`,
      direction: 'out',
      from_address: process.env.SMTP_FROM || process.env.SMTP_USER || 'serwis@etagliwice.pl',
      to_address: toEmail,
      subject,
      text_body: content,
      html_body: emailResult?.html || null,
      error_message: emailResult?.reason || null,
      attachments_meta: attachedNames.length > 0 ? JSON.stringify(attachedNames) : null,
      ticket_id: ticket?.id || null,
      ticket_number: ticket?.ticket_number || null,
      action_taken: emailResult?.sent ? 'reply_smtp' : 'error',
      received_at: new Date()
    });

    if (!emailResult?.sent) {
      return res.status(500).json({ message: `Błąd wysyłki SMTP: ${emailResult?.reason || 'Nieznany błąd'}` });
    }

    if (ticket) {
      await WarrantyEvent.create({
        ticket_id: ticket.id,
        kind: 'email_out',
        title: `Wysłano odpowiedź e-mail (SMTP) do ${toEmail}: ${subject}` +
          (attachedNames.length > 0 ? ` [Załączniki (${attachedNames.length}): ${attachedNames.join(', ')}]` : ''),
        details: content,
        author_id: req.user.id,
        audience: 'plk',
        metadata: {
          counterparty: toEmail,
          smtp_sent: true,
          in_reply_to_uid: inReplyToUid,
          message_id: emailResult.messageId,
          attachments: attachedNames
        }
      });
    }

    res.json({ success: true, emailResult, attachedCount: mailAttachments.length, attachedNames });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ============================================================================================
// Zarządzanie rolami, Szablony, Audyt & Dziennik Błędów
// ============================================================================================
router.get('/roles', need('roles_admin'), async (req, res) => {
  try {
    const [users, roles] = await Promise.all([
      User.findAll({ attributes: ['id', 'username', 'full_name', 'email', 'is_admin'] }),
      WarrantyRole.findAll()
    ]);

    const roleMap = {};
    for (const r of roles) roleMap[r.user_id] = r.role;

    const list = users.map(u => ({
      id: u.id,
      username: u.username,
      full_name: u.full_name,
      name: u.full_name || u.username,
      email: u.email,
      is_admin: u.is_admin,
      role: roleMap[u.id] || (u.is_admin ? 'administrator' : 'brak_dostepu')
    }));

    res.json(list);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.put('/roles/:userId', need('roles_admin'), async (req, res) => {
  try {
    const { role } = req.body;
    const targetUserId = Number(req.params.userId);

    if (targetUserId === req.user.id && role === 'brak_dostepu') {
      return res.status(400).json({ message: 'Nie możesz odebrać dostępu własnemu kontu.' });
    }

    if (!role) {
      await WarrantyRole.destroy({ where: { user_id: targetUserId } });
      return res.json({ success: true, role: null });
    }

    if (!ROLES[role]) {
      return res.status(400).json({ message: 'Nieprawidłowa rola.' });
    }

    await WarrantyRole.upsert({
      user_id: targetUserId,
      role,
      assigned_by: req.user.id
    });
    res.json({ success: true, role });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.put('/templates/:keyOrId', need('template_write'), async (req, res) => {
  try {
    const param = req.params.keyOrId;
    let tpl = await WarrantyTemplate.findOne({ where: { key: param } });
    if (!tpl && !isNaN(Number(param))) {
      tpl = await WarrantyTemplate.findByPk(Number(param));
    }
    if (!tpl) return res.status(404).json({ message: 'Szablon nie istnieje.' });

    await tpl.update(req.body);
    res.json(tpl);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.get(['/errors', '/error-logs'], need('logs_view'), async (req, res) => {
  try {
    const where = {};
    if (!req.query.all) {
      where.resolved = false;
    }
    const list = await WarrantyErrorLog.findAll({ where, order: [['id', 'DESC']], limit: 100 });
    res.json(list);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/errors/:id/resolve', need('logs_view'), async (req, res) => {
  try {
    const err = await WarrantyErrorLog.findByPk(req.params.id);
    if (err) {
      err.resolved = true;
      err.resolved_at = new Date();
      await err.save();
    }
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.get('/audit', need('logs_view'), async (req, res) => {
  try {
    const list = await WarrantyAudit.findAll({
      include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name'] }],
      order: [['id', 'DESC']],
      limit: 100
    });
    res.json(list);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.get('/integrity', need('view'), async (req, res) => {
  try {
    const attachments = await WarrantyAttachment.findAll();
    let checked = 0;
    let ok = 0;
    let missing = 0;
    let mismatched = 0;
    const items = [];
    const problems = [];

    for (const att of attachments) {
      checked++;
      if (!fs.existsSync(att.file_path)) {
        missing++;
        items.push({ id: att.id, original_name: att.original_name, status: 'missing' });
        problems.push({ id: att.id, name: att.original_name, ticket_id: att.ticket_id, problem: 'Brak pliku fizycznego na dysku serwera' });
        continue;
      }
      const buf = fs.readFileSync(att.file_path);
      const hash = crypto.createHash('sha256').update(buf).digest('hex');
      if (hash === att.sha256_hash) {
        ok++;
        items.push({ id: att.id, original_name: att.original_name, status: 'ok' });
      } else {
        mismatched++;
        items.push({ id: att.id, original_name: att.original_name, status: 'mismatched' });
        problems.push({ id: att.id, name: att.original_name, ticket_id: att.ticket_id, problem: 'Niezgodna suma kontrolna SHA-256 pliku' });
      }
    }

    res.json({ checked, ok, missing, mismatched, items, problems });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ============================================================================================
// Kopia zapasowa (Backup & Restore) całego modułu Gwarancji jednym kliknięciem
// ============================================================================================
router.get('/backup', need('logs_view'), async (req, res) => {
  try {
    const [
      contracts, slaRules, vendors, vendorGuarantees, devices,
      tickets, ticketDevices, events, tasks, attachments,
      timers, timerChanges, templates, drafts, roles, componentSwaps
    ] = await Promise.all([
      WarrantyContract.findAll(),
      WarrantySlaRule.findAll(),
      WarrantyVendor.findAll(),
      WarrantyVendorGuarantee.findAll(),
      WarrantyDevice.findAll(),
      WarrantyTicket.findAll(),
      WarrantyTicketDevice.findAll(),
      WarrantyEvent.findAll(),
      WarrantyTask.findAll(),
      WarrantyAttachment.findAll(),
      WarrantyTimer.findAll(),
      WarrantyTimerChange.findAll(),
      WarrantyTemplate.findAll(),
      WarrantyDraft.findAll(),
      WarrantyRole.findAll(),
      WarrantyComponentSwap.findAll()
    ]);

    const snapshot = {
      meta: {
        module: 'ETA_WARRANTY',
        version: '2.0',
        exported_at: new Date().toISOString(),
        exported_by: req.user?.username || req.user?.id || 'system',
        counts: {
          contracts: contracts.length,
          slaRules: slaRules.length,
          vendors: vendors.length,
          vendorGuarantees: vendorGuarantees.length,
          devices: devices.length,
          tickets: tickets.length,
          events: events.length,
          tasks: tasks.length,
          attachments: attachments.length,
          timers: timers.length,
          templates: templates.length,
          drafts: drafts.length,
          roles: roles.length,
          componentSwaps: componentSwaps.length
        }
      },
      data: {
        contracts: contracts.map((r) => r.get({ plain: true })),
        slaRules: slaRules.map((r) => r.get({ plain: true })),
        vendors: vendors.map((r) => r.get({ plain: true })),
        vendorGuarantees: vendorGuarantees.map((r) => r.get({ plain: true })),
        devices: devices.map((r) => r.get({ plain: true })),
        tickets: tickets.map((r) => r.get({ plain: true })),
        ticketDevices: ticketDevices.map((r) => r.get({ plain: true })),
        events: events.map((r) => r.get({ plain: true })),
        tasks: tasks.map((r) => r.get({ plain: true })),
        attachments: attachments.map((r) => r.get({ plain: true })),
        timers: timers.map((r) => r.get({ plain: true })),
        timerChanges: timerChanges.map((r) => r.get({ plain: true })),
        templates: templates.map((r) => r.get({ plain: true })),
        drafts: drafts.map((r) => r.get({ plain: true })),
        roles: roles.map((r) => r.get({ plain: true })),
        componentSwaps: componentSwaps.map((r) => r.get({ plain: true }))
      }
    };

    await logAudit({
      userId: req.user?.id || null,
      action: 'backup_exported',
      entity: 'WarrantyBackup',
      details: snapshot.meta.counts,
      ip: req.ip
    });

    if (req.query.download === '1') {
      const fname = `eta_warranty_backup_${new Date().toISOString().slice(0, 10)}.json`;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
      return res.send(JSON.stringify(snapshot, null, 2));
    }

    res.json(snapshot);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/restore', need('roles_admin'), async (req, res) => {
  try {
    const payload = req.body?.data || req.body;
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.tickets)) {
      return res.status(400).json({ message: 'Nieprawidłowy format pliku kopii zapasowej (brak sekcji data.tickets).' });
    }

    const restoredCounts = {};
    const upsertTable = async (Model, rows, key = 'id') => {
      if (!Array.isArray(rows)) return 0;
      let count = 0;
      for (const row of rows) {
        try {
          await Model.upsert(row);
          count++;
        } catch (_) {}
      }
      return count;
    };

    restoredCounts.contracts = await upsertTable(WarrantyContract, payload.contracts);
    restoredCounts.slaRules = await upsertTable(WarrantySlaRule, payload.slaRules);
    restoredCounts.vendors = await upsertTable(WarrantyVendor, payload.vendors);
    restoredCounts.vendorGuarantees = await upsertTable(WarrantyVendorGuarantee, payload.vendorGuarantees);
    restoredCounts.devices = await upsertTable(WarrantyDevice, payload.devices);
    restoredCounts.tickets = await upsertTable(WarrantyTicket, payload.tickets);
    restoredCounts.ticketDevices = await upsertTable(WarrantyTicketDevice, payload.ticketDevices);
    restoredCounts.events = await upsertTable(WarrantyEvent, payload.events);
    restoredCounts.tasks = await upsertTable(WarrantyTask, payload.tasks);
    restoredCounts.attachments = await upsertTable(WarrantyAttachment, payload.attachments);
    restoredCounts.timers = await upsertTable(WarrantyTimer, payload.timers);
    restoredCounts.timerChanges = await upsertTable(WarrantyTimerChange, payload.timerChanges);
    restoredCounts.templates = await upsertTable(WarrantyTemplate, payload.templates);
    restoredCounts.drafts = await upsertTable(WarrantyDraft, payload.drafts);
    restoredCounts.roles = await upsertTable(WarrantyRole, payload.roles, 'user_id');
    restoredCounts.componentSwaps = await upsertTable(WarrantyComponentSwap, payload.componentSwaps);

    await logAudit({
      userId: req.user?.id || null,
      action: 'backup_restored',
      entity: 'WarrantyBackup',
      details: restoredCounts,
      ip: req.ip
    });

    res.json({
      success: true,
      message: 'Kopia zapasowa modułu Gwarancji została pomyślnie odtworzona.',
      restoredCounts
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ============================================================================================
// Ewidencja wymiany komponentów (Component Swap Log) + BOM produktu
// ============================================================================================
router.get('/tickets/:id/bom-components', need('view'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id, {
      include: [{ model: WarrantyDevice, as: 'primaryDevice' }]
    });
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    const productId = ticket.product_id || ticket.primaryDevice?.product_id || null;
    let bomItems = [];
    let allComponents = [];
    let availableSerials = [];

    try {
      allComponents = await MainComponent.findAll({ order: [['name', 'ASC']] });
    } catch (_) {}

    const compMap = new Map(allComponents.map((c) => [c.id, c.toJSON()]));

    if (productId) {
      try {
        const rawBom = await MainProductBOM.findAll({ where: { product_id: productId } });
        const serialIds = rawBom.map((b) => b.component_serial_id).filter(Boolean);
        let bomSerialsMap = new Map();
        if (serialIds.length > 0) {
          const sList = await MainComponentSerial.findAll({ where: { id: serialIds } });
          bomSerialsMap = new Map(sList.map((s) => [s.id, s.toJSON()]));
        }
        bomItems = rawBom.map((b) => {
          const comp = compMap.get(b.component_id) || null;
          const ser = b.component_serial_id ? bomSerialsMap.get(b.component_serial_id) : null;
          return {
            bom_id: b.id,
            product_id: b.product_id,
            component_id: b.component_id,
            component_name: comp?.name || `Komponent #${b.component_id}`,
            component_code: comp?.code || '',
            quantity_required: b.quantity_required,
            installed_serial_id: ser?.id || null,
            installed_serial_number: ser?.serial_number || null
          };
        });
      } catch (bomErr) {
        console.warn('Błąd pobierania BOM produktu:', bomErr.message);
      }
    }

    try {
      const rawSerials = await MainComponentSerial.findAll({
        where: { status: { [Op.in]: ['dostępny', 'zainstalowany', 'magazyn', 'available'] } },
        limit: 500,
        order: [['id', 'DESC']]
      });
      availableSerials = rawSerials.map((s) => ({
        id: s.id,
        component_id: s.component_id,
        component_name: compMap.get(s.component_id)?.name || '',
        serial_number: s.serial_number,
        status: s.status
      }));
    } catch (_) {
      try {
        const fallbackSerials = await MainComponentSerial.findAll({ limit: 300, order: [['id', 'DESC']] });
        availableSerials = fallbackSerials.map((s) => ({
          id: s.id,
          component_id: s.component_id,
          component_name: compMap.get(s.component_id)?.name || '',
          serial_number: s.serial_number,
          status: s.status
        }));
      } catch (_) {}
    }

    res.json({
      product_id: productId,
      bom_items: bomItems,
      components: allComponents,
      serials: availableSerials
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Funkcja synchronizująca wymianę podzespołu z magazynem numerów seryjnych oraz strukturą BOM produktu ETA Dashboard
async function syncComponentSwapWithBOM({ ticket, swap, update_bom = true, effectiveProductId = null }) {
  const prodId = effectiveProductId || swap.product_id || ticket?.product_id || ticket?.primaryDevice?.product_id || null;
  const compId = swap.component_id ? Number(swap.component_id) : null;
  const oldSerialId = swap.old_serial_id ? Number(swap.old_serial_id) : null;
  const newSerialId = swap.new_serial_id ? Number(swap.new_serial_id) : null;
  const oldSerialNum = swap.old_serial_number ? String(swap.old_serial_number).trim() : null;
  const newSerialNum = swap.new_serial_number ? String(swap.new_serial_number).trim() : null;

  try {
    // 1. Zdemontowany numer seryjny -> oznacz jako 'uszkodzony'
    if (oldSerialId) {
      await MainComponentSerial.update(
        { status: 'uszkodzony' },
        { where: { id: oldSerialId } }
      );
    } else if (oldSerialNum && compId) {
      await MainComponentSerial.update(
        { status: 'uszkodzony' },
        { where: { component_id: compId, serial_number: oldSerialNum } }
      );
    }

    // 2. Nowo zamontowany numer seryjny -> oznacz jako 'w produkcie'
    const productTag = prodId
      ? `w produkcie ID:${prodId}`
      : `w produkcie GW #${ticket?.ticket_number || ticket?.id || 'serwis'}`;

    if (newSerialId) {
      await MainComponentSerial.update(
        { status: productTag },
        { where: { id: newSerialId } }
      );
    } else if (newSerialNum && compId) {
      await MainComponentSerial.update(
        { status: productTag },
        { where: { component_id: compId, serial_number: newSerialNum } }
      );
    }
  } catch (serErr) {
    console.warn('Ostrzeżenie przy aktualizacji statusu S/N komponentu:', serErr.message);
  }

  // 3. Synchronizacja struktury BOM produktu po stronie ETA Dashboard
  if (update_bom !== false && prodId && compId) {
    try {
      const existingBom = await MainProductBOM.findOne({
        where: {
          product_id: Number(prodId),
          component_id: Number(compId)
        }
      });

      const swapNote = `Wymiana GW (${ticket?.ticket_number || `#${ticket?.id}`}, ${new Date().toLocaleDateString('pl-PL')}): stary S/N ${oldSerialNum || 'brak'} ➔ nowy S/N ${newSerialNum || 'brak'}`;

      if (existingBom) {
        // Jeśli komponent był już wpisany w BOM produktu -> aktualizujemy jego numer seryjny i historię
        if (newSerialId) {
          existingBom.component_serial_id = Number(newSerialId);
        }
        existingBom.additional_info = existingBom.additional_info
          ? `${existingBom.additional_info} | ${swapNote}`
          : swapNote;
        await existingBom.save();
      } else {
        // Jeśli komponent NIE był pierwotnie wpisany w BOM -> wprowadzamy go do BOM produktu i montujemy ten nowy!
        await MainProductBOM.create({
          product_id: Number(prodId),
          component_id: Number(compId),
          quantity: 1,
          component_serial_id: newSerialId ? Number(newSerialId) : null,
          additional_info: `Dopisano w trakcie wymiany gwarancyjnej (${ticket?.ticket_number || `#${ticket?.id}`}): zdemontowano stary S/N ${oldSerialNum || 'brak'}, zamontowano nowy S/N ${newSerialNum || 'brak'}`
        });
      }
    } catch (bomErr) {
      console.warn('Ostrzeżenie przy aktualizacji BOM produktu ETA:', bomErr.message);
    }
  }
}

router.post('/tickets/:id/component-swaps', need('ticket_write'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id, {
      include: [{ model: WarrantyDevice, as: 'primaryDevice' }]
    });
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    const {
      device_id,
      product_id,
      component_id,
      component_name,
      old_serial_id,
      old_serial_number,
      new_serial_id,
      new_serial_number,
      old_part_status,
      swapped_at,
      notes,
      update_bom
    } = req.body;

    if (!component_name || !String(component_name).trim()) {
      return res.status(400).json({ message: 'Podaj nazwę wymienianego komponentu / podzespołu.' });
    }

    const effectiveProductId = product_id || ticket.product_id || ticket.primaryDevice?.product_id || null;
    const effectiveDeviceId = device_id || ticket.device_id || null;

    const swap = await WarrantyComponentSwap.create({
      ticket_id: ticket.id,
      device_id: effectiveDeviceId ? Number(effectiveDeviceId) : null,
      product_id: effectiveProductId ? Number(effectiveProductId) : null,
      component_id: component_id ? Number(component_id) : null,
      component_name: String(component_name).trim(),
      old_serial_id: old_serial_id ? Number(old_serial_id) : null,
      old_serial_number: old_serial_number ? String(old_serial_number).trim() : null,
      new_serial_id: new_serial_id ? Number(new_serial_id) : null,
      new_serial_number: new_serial_number ? String(new_serial_number).trim() : null,
      old_part_status: old_part_status || 'Do ekspertyzy / RMA',
      swapped_at: swapped_at ? new Date(swapped_at) : new Date(),
      swapped_by: req.user.id,
      notes: notes ? String(notes).trim() : null
    });

    // Pełna synchronizacja z magazynem numerów seryjnych oraz strukturą BOM produktu
    await syncComponentSwapWithBOM({
      ticket,
      swap,
      update_bom: update_bom !== false,
      effectiveProductId
    });

    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'visit',
      title: `Wymiana komponentu: ${swap.component_name}`,
      details: [
        `Zdemontowano (uszkodzony): S/N ${swap.old_serial_number || 'brak'} (${swap.old_part_status || '-'})`,
        `Zamontowano (nowy/sprawny): S/N ${swap.new_serial_number || 'brak'}`,
        swap.notes && `Uwagi: ${swap.notes}`
      ].filter(Boolean).join('\n'),
      author_id: req.user.id,
      audience: 'internal'
    });

    await logAudit({
      ticketId: ticket.id,
      userId: req.user.id,
      action: 'component_swapped',
      entity: 'WarrantyComponentSwap',
      entityId: swap.id,
      details: {
        component_name: swap.component_name,
        old_serial_number: swap.old_serial_number,
        new_serial_number: swap.new_serial_number,
        old_part_status: swap.old_part_status
      },
      ip: req.ip
    });

    const fullSwap = await WarrantyComponentSwap.findByPk(swap.id, {
      include: [{ model: User, as: 'swapper', attributes: ['id', 'username', 'full_name'] }]
    });

    res.status(201).json(fullSwap || swap);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.delete('/component-swaps/:swapId', need('ticket_write'), async (req, res) => {
  try {
    const swap = await WarrantyComponentSwap.findByPk(req.params.swapId);
    if (!swap) return res.status(404).json({ message: 'Wpis wymiany nie istnieje.' });
    const ticketId = swap.ticket_id;
    const compName = swap.component_name;
    await swap.destroy();

    await logAudit({
      ticketId,
      userId: req.user.id,
      action: 'component_swap_deleted',
      entity: 'WarrantyComponentSwap',
      entityId: Number(req.params.swapId),
      details: { component_name: compName },
      ip: req.ip
    });

    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ============================================================================================
// Ręczne wysłanie ponaglenia / przypomnienia do właścicieli / serwisantów / podwykonawcy
// ============================================================================================
router.post('/tickets/:id/nudge', need('ticket_write'), async (req, res) => {
  try {
    const ticket = await WarrantyTicket.findByPk(req.params.id, {
      include: [{ model: WarrantyVendor, as: 'vendor' }]
    });
    if (!ticket) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });

    const { message, send_email = true, target = 'internal' } = req.body || {};
    const senderName = req.user?.full_name || req.user?.username || 'Użytkownik';
    const customMsg = (message || '').trim() || `Proszę o pilną aktualizację statusu lub podjęcie następnego działania (${ticket.next_action || 'Weryfikacja zgłoszenia'}).`;

    if (target === 'vendor' && ticket.vendor?.email) {
      await sendWarrantyNotification({
        to: ticket.vendor.email,
        subject: `[PONAGLENIE] [${ticket.ticket_number}] Prośba o informację zwrotną dot. zgłoszenia gwarancyjnego`,
        text: `Szanowni Państwo,\n\nPrzypominamy o oczekującym zgłoszeniu gwarancyjnym ${ticket.ticket_number} (${ticket.title || ''}).\n\n${customMsg}\n\nProsimy o pilną odpowiedź.\n\nZ poważaniem,\n${senderName}\nETA Gliwice Sp. z o.o.`,
        ticket,
        syncAction: 'sent_vendor_nudge'
      });
    } else {
      const recipients = getTicketRecipientIds(ticket);
      await notifyWarrantyUsers({
        userIds: recipients,
        title: `[PONAGLENIE] Ponaglenie w sprawie ${ticket.ticket_number} (${ticket.priority})`,
        message: `${senderName} wysłał ponaglenie dot. sprawy ${ticket.ticket_number} ("${ticket.title || ''}"): ${customMsg}`,
        type: 'warning',
        ticketId: ticket.id,
        dedupeHours: 0,
        sendEmail: Boolean(send_email),
        emailSubject: `[PONAGLENIE Gwarancje] ${ticket.ticket_number} — ${ticket.title || ''}`,
        emailText: `Użytkownik ${senderName} wysłał ponaglenie w sprawie ${ticket.ticket_number}.\n\nPriorytet: ${ticket.priority}\nStatus: ${ticket.status}\nLokalizacja: ${ticket.station_location || ticket.station || '-'}\nWiadomość: ${customMsg}`
      });
    }

    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'notatka',
      title: `Wysłano ponaglenie (${target === 'vendor' ? `Podwykonawca: ${ticket.vendor?.name || ''}` : 'Wewnętrzne'})`,
      details: customMsg,
      author_id: req.user.id,
      audience: 'internal'
    });

    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ============================================================================================
// Mapa Obiektów, Zamówień, Produktów i Zgłoszeń Gwarancyjnych (OpenRailwayMap)
// ============================================================================================
const POLISH_STATION_COORDS = {
  'gliwice': [50.3014, 18.6758],
  'katowice': [50.2584, 19.0175],
  'warszawa': [52.2288, 21.0030],
  'warszawa zachodnia': [52.2197, 20.9655],
  'warszawa wschodnia': [52.2515, 21.0539],
  'kraków': [50.0686, 19.9475],
  'krakow': [50.0686, 19.9475],
  'wrocław': [51.0988, 17.0365],
  'wroclaw': [51.0988, 17.0365],
  'poznań': [52.4025, 16.9122],
  'poznan': [52.4025, 16.9122],
  'gdańsk': [54.3556, 18.6442],
  'gdansk': [54.3556, 18.6442],
  'gdynia': [54.5215, 18.5290],
  'szczecin': [53.4181, 14.5517],
  'łódź': [51.7700, 19.4790],
  'lodz': [51.7700, 19.4790],
  'lublin': [51.2314, 22.5692],
  'białystok': [53.1200, 23.1356],
  'bialystok': [53.1200, 23.1356],
  'bydgoszcz': [53.1342, 17.9906],
  'toruń': [53.0005, 18.6064],
  'torun': [53.0005, 18.6064],
  'rzeszów': [50.0436, 22.0061],
  'rzeszow': [50.0436, 22.0061],
  'olsztyn': [53.7849, 20.5015],
  'opole': [50.6625, 17.9269],
  'częstochowa': [50.8118, 19.1241],
  'czestochowa': [50.8118, 19.1241],
  'sosnowiec': [50.2781, 19.1270],
  'zabrze': [50.3059, 18.7867],
  'bytom': [50.3453, 18.9158],
  'tychy': [50.1250, 18.9722],
  'rybnik': [50.0975, 18.5536],
  'bielsko-biała': [49.8286, 19.0453],
  'bielsko': [49.8286, 19.0453],
  'tarnowskie góry': [50.4439, 18.8639],
  'kędzierzyn-koźle': [50.3408, 18.2111],
  'kedzierzyn': [50.3408, 18.2111],
  'zawiercie': [50.4856, 19.4189],
  'psim': [50.3014, 18.6758],
  'pszczyna': [49.9817, 18.9522],
  'czechowice-dziedzice': [49.9144, 19.0067],
  'oświęcim': [50.0433, 19.1994],
  'oswiecim': [50.0433, 19.1994],
  'trzebinia': [50.1519, 19.4683],
  'tarnow': [50.0056, 20.9767],
  'tarnów': [50.0056, 20.9767],
  'przemyśl': [49.7836, 22.7764],
  'przemysl': [49.7836, 22.7764],
  'kielce': [50.8739, 20.6186],
  'radom': [51.3914, 21.1558],
  'siedlce': [52.1614, 22.2722],
  'kalisz': [51.7453, 18.0675],
  'ostrów wielkopolski': [51.6442, 17.8017],
  'ostrow': [51.6442, 17.8017],
  'leszno': [51.8447, 16.5644],
  'zielona góra': [51.9469, 15.5150],
  'zielona gora': [51.9469, 15.5150],
  'gorzów': [52.7258, 15.2286],
  'stargard': [53.3422, 15.0342],
  'koszalin': [54.1903, 16.1714],
  'słupsk': [54.4658, 17.0158],
  'slupsk': [54.4658, 17.0158],
  'tczew': [54.0956, 18.7867],
  'malbork': [54.0419, 19.0411],
  'iława': [53.5831, 19.5708],
  'ilawa': [53.5831, 19.5708],
  'działdowo': [53.2414, 20.1819],
  'dzialdowo': [53.2414, 20.1819],
  'kutno': [52.2256, 19.3547],
  'łowicz': [52.1097, 19.9519],
  'lowicz': [52.1097, 19.9519],
  'skierniewice': [51.9669, 20.1517],
  'koluszki': [51.7422, 19.8167],
  'piotrków trybunalski': [51.4078, 19.6836],
  'skaryszew': [51.3125, 21.2486],
  'inowrocław': [52.8017, 18.2481],
  'inowroclaw': [52.8017, 18.2481],
  'gniezno': [52.5311, 17.6056],
  'piła': [53.1422, 16.7433],
  'pila': [53.1422, 16.7433],
  'krzyż': [52.8806, 16.0172],
  'zbąszynek': [52.2442, 15.8181],
  'rzepin': [52.3497, 14.8322],
  'legnica': [51.2133, 16.1683],
  'wałbrzych': [50.7850, 16.2994],
  'walbrzych': [50.7850, 16.2994],
  'kłodzko': [50.4478, 16.6625],
  'klodzko': [50.4478, 16.6625],
  'nysa': [50.4789, 17.3422],
  'brzeg': [50.8542, 17.4650],
  'kluczbork': [50.9658, 18.2108],
  'lubliniec': [50.6656, 18.6789],
  'nowy sącz': [49.6064, 20.7031],
  'nowy sacz': [49.6064, 20.7031],
  'zakopane': [49.3008, 19.9628],
  'chełm': [51.1456, 23.4917],
  'zamość': [50.7206, 23.2414],
  'suwałki': [54.1069, 22.9417],
  'ełk': [53.8256, 22.3681],
  'elk': [53.8256, 22.3681]
};

function resolveCoordsFromText(...texts) {
  const combined = texts.filter(Boolean).join(' ').toLowerCase();
  if (!combined) return null;
  for (const [key, coords] of Object.entries(POLISH_STATION_COORDS)) {
    if (combined.includes(key)) {
      return { lat: coords[0], lng: coords[1], approximated_station: key };
    }
  }
  return null;
}

router.get('/map-data', need('view'), async (req, res) => {
  try {
    const [orders, products, devices, tickets, swaps] = await Promise.all([
      MainOrder.findAll({ order: [['id', 'DESC']] }).catch(() => []),
      MainProduct.findAll({ order: [['id', 'DESC']] }).catch(() => []),
      WarrantyDevice.findAll({
        include: [
          { model: WarrantyContract, as: 'contract', attributes: ['id', 'contract_number', 'task_name', 'pkp_unit'] },
          { model: WarrantyVendor, as: 'vendor', attributes: ['id', 'name', 'type'] }
        ],
        order: [['id', 'DESC']]
      }).catch(() => []),
      WarrantyTicket.findAll({
        include: [
          { model: WarrantyContract, as: 'contract', attributes: ['id', 'contract_number', 'task_name', 'pkp_unit'] },
          { model: WarrantyDevice, as: 'primaryDevice', attributes: ['id', 'name', 'serial_number', 'station_location', 'coordinate_x', 'coordinate_y', 'product_id'] },
          { model: User, as: 'owner', attributes: ['id', 'username', 'full_name'] },
          { model: WarrantyComponentSwap, as: 'componentSwaps', separate: true }
        ],
        order: [['id', 'DESC']]
      }).catch(() => []),
      WarrantyComponentSwap.findAll({ order: [['id', 'DESC']] }).catch(() => [])
    ]);

    const orderMap = new Map(orders.map((o) => [o.id, o.toJSON()]));
    const productMap = new Map(products.map((p) => [p.id, p.toJSON()]));
    const deviceMap = new Map(devices.map((d) => [d.id, d.toJSON()]));

    const pointsMap = new Map();

    const getOrCreatePoint = (lat, lng, label, meta = {}) => {
      const numLat = Number(lat);
      const numLng = Number(lng);
      if (isNaN(numLat) || isNaN(numLng) || !numLat || !numLng) return null;
      // Zaokrąglenie do ~4 miejsc po przecinku (~11m) żeby zgrupować ten sam obiekt / posterunek w 1 klikalny punkt na mapie
      const key = `${numLat.toFixed(4)}_${numLng.toFixed(4)}`;
      if (!pointsMap.has(key)) {
        pointsMap.set(key, {
          key,
          lat: numLat,
          lng: numLng,
          label: label || meta.station || meta.city || 'Punkt kolejowy',
          station: meta.station || meta.city || label || '',
          line_number: meta.line_number || '',
          kilometer: meta.kilometer || '',
          address: meta.address || '',
          is_approximated: Boolean(meta.is_approximated),
          orders: [],
          products: [],
          devices: [],
          tickets: [],
          component_swaps: []
        });
      }
      const pt = pointsMap.get(key);
      if (!pt.line_number && meta.line_number) pt.line_number = meta.line_number;
      if (!pt.kilometer && meta.kilometer) pt.kilometer = meta.kilometer;
      if (!pt.address && meta.address) pt.address = meta.address;
      if (meta.is_approximated === false) pt.is_approximated = false;
      return pt;
    };

    // 1. Zamówienia ETA
    for (const oRaw of orders) {
      const o = oRaw.toJSON();
      let lat = o.coordinate_x;
      let lng = o.coordinate_y;
      let approx = false;
      if (!lat || !lng) {
        const fallback = resolveCoordsFromText(o.city, o.address, o.name);
        if (fallback) {
          lat = fallback.lat;
          lng = fallback.lng;
          approx = true;
        }
      }
      if (lat && lng) {
        const pt = getOrCreatePoint(lat, lng, o.city || o.name || o.commission_number, {
          station: o.city,
          line_number: o.railway_line_number,
          kilometer: o.kilometer,
          address: o.address,
          is_approximated: approx
        });
        if (pt && !pt.orders.some((x) => x.id === o.id)) {
          pt.orders.push({ ...o, is_approximated: approx });
        }
      }
    }

    // 2. Produkty ETA
    for (const pRaw of products) {
      const p = pRaw.toJSON();
      const parentOrder = p.order_id ? orderMap.get(p.order_id) : null;
      let lat = p.coordinate_x || parentOrder?.coordinate_x;
      let lng = p.coordinate_y || parentOrder?.coordinate_y;
      let approx = false;
      if (!lat || !lng) {
        const fallback = resolveCoordsFromText(p.city, p.address, p.name, parentOrder?.city, parentOrder?.name);
        if (fallback) {
          lat = fallback.lat;
          lng = fallback.lng;
          approx = true;
        }
      }
      if (lat && lng) {
        const pt = getOrCreatePoint(lat, lng, p.city || parentOrder?.city || p.name || p.serial_number, {
          station: p.city || parentOrder?.city,
          line_number: p.railway_line_number || parentOrder?.railway_line_number,
          kilometer: p.kilometer || parentOrder?.kilometer,
          address: p.address || parentOrder?.address,
          is_approximated: approx
        });
        if (pt && !pt.products.some((x) => x.id === p.id)) {
          pt.products.push({ ...p, order_number: parentOrder?.commission_number || null, is_approximated: approx });
        }
      }
    }

    // 3. Urządzenia Gwarancyjne
    for (const dRaw of devices) {
      const d = dRaw.toJSON();
      const linkedProd = d.product_id ? productMap.get(d.product_id) : null;
      const parentOrder = linkedProd?.order_id ? orderMap.get(linkedProd.order_id) : null;
      let lat = d.coordinate_x || linkedProd?.coordinate_x || parentOrder?.coordinate_x;
      let lng = d.coordinate_y || linkedProd?.coordinate_y || parentOrder?.coordinate_y;
      let approx = false;
      if (!lat || !lng) {
        const fallback = resolveCoordsFromText(d.station_location, d.name, d.contract?.task_name, linkedProd?.city);
        if (fallback) {
          lat = fallback.lat;
          lng = fallback.lng;
          approx = true;
        }
      }
      if (lat && lng) {
        const pt = getOrCreatePoint(lat, lng, d.station_location || linkedProd?.city || d.name, {
          station: d.station_location || linkedProd?.city,
          line_number: d.line_km || linkedProd?.railway_line_number,
          is_approximated: approx
        });
        if (pt && !pt.devices.some((x) => x.id === d.id)) {
          pt.devices.push({ ...d, is_approximated: approx });
        }
      }
    }

    // 4. Zgłoszenia Gwarancyjne (GW)
    for (const tRaw of tickets) {
      const t = tRaw.toJSON();
      const dev = t.primaryDevice || (t.device_id ? deviceMap.get(t.device_id) : null);
      const prodId = t.product_id || dev?.product_id || null;
      const linkedProd = prodId ? productMap.get(prodId) : null;
      const parentOrder = linkedProd?.order_id ? orderMap.get(linkedProd.order_id) : null;

      let lat = t.coordinate_x || dev?.coordinate_x || linkedProd?.coordinate_x || parentOrder?.coordinate_x;
      let lng = t.coordinate_y || dev?.coordinate_y || linkedProd?.coordinate_y || parentOrder?.coordinate_y;
      let approx = false;
      if (!lat || !lng) {
        const fallback = resolveCoordsFromText(
          t.station,
          t.station_location,
          t.location_text,
          dev?.station_location,
          t.contract?.task_name,
          t.title
        );
        if (fallback) {
          lat = fallback.lat;
          lng = fallback.lng;
          approx = true;
        }
      }
      if (lat && lng) {
        const pt = getOrCreatePoint(lat, lng, t.station || t.station_location || dev?.station_location || linkedProd?.city || t.ticket_number, {
          station: t.station || t.station_location || dev?.station_location || linkedProd?.city,
          line_number: t.line_number || t.line_km || linkedProd?.railway_line_number,
          kilometer: t.kilometer || linkedProd?.kilometer,
          is_approximated: approx
        });
        if (pt) {
          pt.tickets.push({
            id: t.id,
            ticket_number: t.ticket_number,
            title: t.title,
            status: t.status,
            priority: t.priority,
            liability: t.liability,
            failure_cause: t.failure_cause,
            station_location: t.station_location || t.station,
            line_km: t.line_km,
            received_at: t.received_at,
            closed_at: t.closed_at,
            owner_name: t.owner?.full_name || t.owner?.username || null,
            contract_number: t.contract?.contract_number || null,
            device_name: dev?.name || null,
            device_sn: dev?.serial_number || null,
            product_id: prodId,
            component_swaps: t.componentSwaps || [],
            is_approximated: approx
          });
          if (Array.isArray(t.componentSwaps)) {
            for (const sw of t.componentSwaps) {
              pt.component_swaps.push({
                ...sw,
                ticket_number: t.ticket_number
              });
            }
          }
        }
      }
    }

    const points = Array.from(pointsMap.values()).map((pt) => {
      const openTickets = pt.tickets.filter((t) => t.status !== 'Zamknięte');
      const hasP1 = openTickets.some((t) => t.priority === 'P1');
      const hasP2 = openTickets.some((t) => t.priority === 'P2');
      return {
        ...pt,
        open_tickets_count: openTickets.length,
        total_tickets_count: pt.tickets.length,
        highest_priority: hasP1 ? 'P1' : hasP2 ? 'P2' : openTickets.length > 0 ? 'P3' : null
      };
    });

    res.json({
      points,
      counts: {
        points: points.length,
        orders: orders.length,
        products: products.length,
        devices: devices.length,
        tickets: tickets.length,
        swaps: swaps.length
      },
      catalog: {
        tickets: tickets.map((tRaw) => {
          const t = tRaw.toJSON();
          return {
            id: t.id,
            ticket_number: t.ticket_number,
            title: t.title || '',
            station: t.station_location || t.station || '',
            priority: t.priority || '',
            status: t.status || '',
            lat: t.coordinate_x || null,
            lng: t.coordinate_y || null
          };
        }),
        devices: devices.map((dRaw) => {
          const d = dRaw.toJSON();
          return {
            id: d.id,
            name: d.name || `Urządzenie #${d.id}`,
            serial_number: d.serial_number || '',
            station: d.station_location || '',
            contract_number: d.contract?.contract_number || '',
            lat: d.coordinate_x || null,
            lng: d.coordinate_y || null
          };
        }),
        products: products.map((pRaw) => {
          const p = pRaw.toJSON();
          const parentOrder = p.order_id ? orderMap.get(p.order_id) : null;
          return {
            id: p.id,
            name: p.name || `Produkt #${p.id}`,
            serial_number: p.serial_number || '',
            city: p.city || parentOrder?.city || '',
            order_number: parentOrder?.commission_number || '',
            lat: p.coordinate_x || null,
            lng: p.coordinate_y || null
          };
        }),
        orders: orders.map((oRaw) => {
          const o = oRaw.toJSON();
          return {
            id: o.id,
            commission_number: o.commission_number || `Zlecenie #${o.id}`,
            name: o.name || '',
            city: o.city || '',
            lat: o.coordinate_x || null,
            lng: o.coordinate_y || null
          };
        })
      }
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/map-coordinates', need('ticket_write'), async (req, res) => {
  try {
    const { entity_type, entity_id, lat, lng } = req.body;
    const numLat = lat !== null && lat !== '' ? Number(lat) : null;
    const numLng = lng !== null && lng !== '' ? Number(lng) : null;

    if (entity_type === 'ticket') {
      const t = await WarrantyTicket.findByPk(entity_id);
      if (!t) return res.status(404).json({ message: 'Zgłoszenie nie istnieje.' });
      t.coordinate_x = numLat;
      t.coordinate_y = numLng;
      await t.save();
      return res.json({ success: true, entity: t });
    }
    if (entity_type === 'device') {
      const d = await WarrantyDevice.findByPk(entity_id);
      if (!d) return res.status(404).json({ message: 'Urządzenie nie istnieje.' });
      d.coordinate_x = numLat;
      d.coordinate_y = numLng;
      await d.save();
      return res.json({ success: true, entity: d });
    }
    if (entity_type === 'product') {
      const p = await MainProduct.findByPk(entity_id);
      if (!p) return res.status(404).json({ message: 'Produkt nie istnieje.' });
      p.coordinate_x = numLat;
      p.coordinate_y = numLng;
      await p.save();
      return res.json({ success: true, entity: p });
    }
    if (entity_type === 'order') {
      const o = await MainOrder.findByPk(entity_id);
      if (!o) return res.status(404).json({ message: 'Zamówienie nie istnieje.' });
      o.coordinate_x = numLat;
      o.coordinate_y = numLng;
      await o.save();
      return res.json({ success: true, entity: o });
    }

    res.status(400).json({ message: 'Nieznany typ obiektu (dozwolone: ticket, device, product, order).' });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

export default router;
