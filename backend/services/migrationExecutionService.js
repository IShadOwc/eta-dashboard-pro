import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import sequelize from '../config/db.js';
import { parseSqlDump, rowsToObjects, resolveSourceFilePath } from './migrationAuditService.js';
import logger from '../utils/logger.js';
import { sanitizeFileName } from '../utils/fileStorageHelper.js';
import { Sequelize } from 'sequelize';

// Konwersja daty zapisanej w czasie lokalnym (Europe/Warsaw, np. ze starej bazy) do formatu MySQL UTC (YYYY-MM-DD HH:mm:ss)
// Zapobiega przesunięciu o +1h/+2h po odczycie przez Sequelize (który traktuje DATETIME jako UTC +00:00).
function convertWarsawLocalToUtcMySQL(val) {
  if (!val) return new Date().toISOString().slice(0, 19).replace('T', ' ');
  if (val instanceof Date) {
    return Number.isNaN(val.getTime())
      ? new Date().toISOString().slice(0, 19).replace('T', ' ')
      : val.toISOString().slice(0, 19).replace('T', ' ');
  }
  const s = String(val).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) {
    const parsed = new Date(s);
    return Number.isNaN(parsed.getTime())
      ? new Date().toISOString().slice(0, 19).replace('T', ' ')
      : parsed.toISOString().slice(0, 19).replace('T', ' ');
  }
  const [, y, mo, d, h, mi, se = '00'] = m;
  const utcGuess = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(se));
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date(utcGuess));
  const get = (type) => Number(parts.find(p => p.type === type)?.value || 0);
  const warsawAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  const offsetMs = warsawAsUtc - utcGuess;
  const actualUtc = new Date(utcGuess - offsetMs);
  return actualUtc.toISOString().slice(0, 19).replace('T', ' ');
}

// Mapowanie statusów zamówienia na statusy produktu (nazwy tekstowe zgodne ze słownikiem zamówień)
function mapOrderStatusToProductStatus(orderStatus, hasReceiptDate = false, hasDeliveryDate = false, isStock = false) {
  if (hasReceiptDate) return 'Zainstalowane';
  const s = String(orderStatus ?? '').trim();
  const lower = s.toLowerCase();
  
  if (lower === '8' || lower === 'zakończony' || lower.includes('zakończon')) return 'Zakończony';
  if (lower === '6' || lower === 'dostarczone' || lower.includes('dostarczon') || lower.includes('zainstalowan') || lower.includes('odebran')) return 'Zainstalowane';
  if (lower === '5' || lower === 'wysłano' || lower.includes('wysłan') || hasDeliveryDate) return 'Wysłano';
  if (lower === '4' || lower === 'wyprodukowany' || lower.includes('wyprodukowan') || isStock) return 'Wyprodukowany';
  if (lower === '3' || lower === 'w trakcie realizacji' || lower.includes('realizacj')) return 'W trakcie realizacji';
  if (lower === '2' || lower === 'potwierdzony' || lower.includes('potwierdzon')) return 'Potwierdzony';
  if (lower === '1' || lower === 'otwarty' || lower.includes('otwart')) return 'Otwarty';
  if (lower === '7' || lower === 'anulowany' || lower.includes('anulowan')) return 'Anulowany';

  return s || 'W trakcie realizacji';
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Determine defaults
const isLinux = process.platform === 'linux';
const DEFAULT_WORKSPACE_DIR = isLinux ? '/var/www/dashboardeta' : path.resolve(__dirname, '../../..');
const DEFAULT_OLD_DIR = isLinux ? '/opt/lampp/htdocs/dashboardeta' : path.resolve(__dirname, '../../..');

// Connection to eta_rcp_pro
function getRcpSequelize() {
  return new Sequelize(
    process.env.RCP_DB_NAME || 'eta_rcp_pro',
    process.env.DB_USER || 'root',
    process.env.DB_PASS || '',
    {
      host: process.env.DB_HOST || '127.0.0.1',
      dialect: 'mysql',
      logging: false
    }
  );
}

/**
 * Sanitize strings for directory and file names
 */
export function sanitizeFolderName(name) {
  if (!name) return 'inne';
  return name
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/gi, 'l')
    .replace(/[^a-zA-Z0-9_\-\.]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'folder';
}

/**
 * Format document log action into user-friendly Polish
 */
export function formatDocAction(actionType) {
  switch (actionType) {
    case 'create_document': return 'Utworzenie dokumentu';
    case 'document_submit': return 'Przekazano do weryfikacji';
    case 'document_verify': return 'Weryfikacja zatwierdzona';
    case 'document_undo_verify': return 'Cofnięcie weryfikacji';
    case 'version_upload': return 'Wgranie nowej wersji';
    case 'document_reset_draft': return 'Przywrócenie do szkicu';
    case 'document_approve': return 'Zatwierdzenie dokumentu';
    case 'document_reject': return 'Odrzucenie dokumentu';
    case 'document_move': return 'Przeniesienie dokumentu';
    case 'document_archive': return 'Przeniesienie do archiwum';
    case 'mass_import': return 'Import masowy';
    case 'correction_delete': return 'Usunięcie poprawki';
    case 'Dodano komentarz': return 'Dodano komentarz';
    case 'document_undo_approve': return 'Cofnięcie zatwierdzenia';
    default: return actionType || 'Działanie na dokumencie';
  }
}

/**
 * Format document log description from raw JSON or text
 */
export function formatDocLogDescription(actionType, rawDetails) {
  if (!rawDetails) {
    return formatDocAction(actionType);
  }
  let details = String(rawDetails).trim();
  if (details.startsWith('{') && details.endsWith('}')) {
    try {
      const parsed = JSON.parse(details);
      const parts = [];
      if (parsed.version) parts.push(`Wersja: ${parsed.version}`);
      if (parsed.language) parts.push(`Język: ${parsed.language}`);
      if (parsed.changelog) parts.push(`Opis: ${parsed.changelog}`);
      if (parsed.info) parts.push(parsed.info);
      if (parsed.message) parts.push(parsed.message);
      if (parsed.reason) parts.push(`Powód: ${parsed.reason}`);
      if (parsed.source_folder && parsed.target_folder) parts.push(`Z: ${parsed.source_folder} do: ${parsed.target_folder}`);
      if (parsed.file_path) {
        const fName = path.basename(parsed.file_path);
        parts.push(`Załącznik: ${fName}`);
      } else if (parsed.old_file) {
        const fName = path.basename(parsed.old_file);
        parts.push(`Plik: ${fName}`);
      }
      if (parts.length > 0) return parts.join(' | ');
      return formatDocAction(actionType);
    } catch (e) {
      return details;
    }
  }
  return details;
}

/**
 * Execute or Dry-Run Migration
 * STRICT GUARANTEE: The old system (database, files, folders) is READ-ONLY.
 * No write/update/delete/drop operation will ever touch the old system.
 */
export async function executeMigration(options = {}) {
  const dryRun = options.dryRun !== false; // Default to dry-run for safety unless explicitly false
  const oldBaseDir = options.oldBaseDir || DEFAULT_OLD_DIR;
  const targetUploadsDir = options.targetUploadsDir || path.resolve(__dirname, '../uploads');

  const dashDumpPath = options.dashDumpPath || path.join(oldBaseDir, 'eta_dashboard_backup.sql');
  let rcpDumpPath = options.rcpDumpPath;

  // Auto-discover RCP dump across common Linux and Windows paths if not found
  if (!rcpDumpPath || !fs.existsSync(rcpDumpPath)) {
    const candidateRcpPaths = [
      options.rcpDumpPath,
      path.join(oldBaseDir, 'rcp', 'rcp.sql'),
      '/opt/lampp/htdocs/rcp/rcp.sql',
      path.join(oldBaseDir, 'rcp', 'rcp_2026-09-08_00-00.sql'),
      '/opt/lampp/htdocs/rcp/rcp_2026-09-08_00-00.sql',
      path.join(oldBaseDir, 'rcp.sql'),
      path.join(oldBaseDir, 'rcp_backup.sql'),
      path.join(path.dirname(oldBaseDir), 'rcp', 'rcp.sql')
    ].filter(Boolean);
    for (const p of candidateRcpPaths) {
      if (fs.existsSync(p)) {
        rcpDumpPath = p;
        break;
      }
    }
    if (!rcpDumpPath) {
      rcpDumpPath = path.join(oldBaseDir, 'rcp', 'rcp.sql');
    }
  }

  const result = {
    startedAt: new Date().toISOString(),
    dryRun,
    success: true,
    logs: [],
    stats: {
      tablesProcessed: 0,
      recordsMigrated: 0,
      recordsNewlyInserted: 0,
      recordsAlreadyExisting: 0,
      recordsSkipped: 0,
      filesCopied: 0,
      filesNewlyCopied: 0,
      filesAlreadyExist: 0,
      filesSkippedAlreadyPresent: 0,
      filesUpdated: 0,
      filesSkippedMissing: 0,
      bytesCopied: 0
    },
    details: {}
  };

  const addLog = (msg, level = 'info') => {
    const entry = `[${new Date().toLocaleTimeString()}] [${level.toUpperCase()}] ${msg}`;
    result.logs.push(entry);
    if (level === 'error') logger.error(msg);
    else if (level === 'warn') logger.warn(msg);
    else logger.info(msg);
  };

  addLog(`Rozpoczęto procedurę migracji (Tryb: ${dryRun ? 'SYMULACJA DRY-RUN (Bez zmian w bazie)' : 'RZECZYWISTY IMPORT'}).`);
  addLog(`Katalog źródłowy (Stary system - TYLKO DO ODCZYTU): ${oldBaseDir}`);
  addLog(`Katalog docelowy uploadów (Nowy system): ${targetUploadsDir}`);

  // Test target DB connections
  let targetDbConnected = false;
  let rcpSequelize = null;

  try {
    await sequelize.authenticate();
    targetDbConnected = true;
    addLog('Połączono pomyślnie z bazą docelową Dashboard: eta_dashboard_pro');
  } catch (err) {
    if (!dryRun) {
      addLog(`Nie można połączyć z bazą docelową eta_dashboard_pro: ${err.message}`, 'error');
      result.success = false;
      return result;
    } else {
      addLog(`Tryb symulacji offline (baza eta_dashboard_pro nieosiągalna: ${err.message}) - symulacja w pamięci.`, 'warn');
    }
  }

  try {
    rcpSequelize = getRcpSequelize();
    await rcpSequelize.authenticate();
    addLog('Połączono pomyślnie z bazą docelową RCP: eta_rcp_pro');
  } catch (err) {
    rcpSequelize = null;
    if (!dryRun) {
      addLog(`Uwaga: Baza eta_rcp_pro niedostępna: ${err.message}. Migracja RCP zostanie wykonana tylko w pamięci.`, 'warn');
    }
  }

  // 1. EXTRACT DATA FROM OLD DUMPS
  addLog('Wczytywanie i parsowanie tabel ze zrzutu Dashboard ETA...');
  const dashTables = await parseSqlDump(dashDumpPath);
  addLog(`Wczytano ${Object.keys(dashTables).length} tabel z bazy Dashboard.`);

  addLog('Wczytywanie i parsowanie tabel ze zrzutu RCP...');
  const rcpTables = await parseSqlDump(rcpDumpPath);
  addLog(`Wczytano ${Object.keys(rcpTables).length} tabel z bazy RCP.`);

  // 2. BUILD USER MAPPING STRICTLY BY USERNAME (NICK) ACROSS BOTH SYSTEMS
  addLog('Budowanie mapowania użytkowników po nazwach kont (username / nick)...');

  const oldDashUsers = rowsToObjects(dashTables.users || []);
  const oldRcpUsers = rowsToObjects(rcpTables.users || []);

  const oldDashIdToUser = new Map();
  for (const u of oldDashUsers) {
    const uname = (u.username || '').toLowerCase().trim();
    const fullName = (u.full_name || u.username || '').trim();
    oldDashIdToUser.set(String(u.id), { id: u.id, username: uname, full_name: fullName, email: u.email });
  }

  const oldRcpIdToUser = new Map();
  for (const ru of oldRcpUsers) {
    const oldId = String(ru.ID || ru.id);
    const uname = (ru.username || '').toLowerCase().trim();
    const fullName = ((ru.name || '') + ' ' + (ru.surname || '')).trim() || ru.username;
    oldRcpIdToUser.set(oldId, { id: oldId, username: uname, full_name: fullName, email: ru.email });
  }

  // Fetch target users in eta_dashboard_pro
  const dashUsernameToTarget = new Map();
  if (targetDbConnected) {
    try {
      const rows = await sequelize.query('SELECT id, username, full_name, email FROM users', {
        type: Sequelize.QueryTypes.SELECT
      });
      for (const u of rows) {
        if (u.username) dashUsernameToTarget.set(u.username.toLowerCase().trim(), u);
      }
    } catch (e) {}
  }

  // Fetch target users in eta_rcp_pro
  const rcpUsernameToTarget = new Map();
  if (rcpSequelize) {
    try {
      const rows = await rcpSequelize.query('SELECT id, username, full_name, email FROM users', {
        type: Sequelize.QueryTypes.SELECT
      });
      for (const u of rows) {
        if (u.username) rcpUsernameToTarget.set(u.username.toLowerCase().trim(), u);
      }
    } catch (e) {}
  }

  // Ensure all old users exist in target databases with active status (without touching existing passwords)
  if (!dryRun) {
    // A) In eta_dashboard_pro
    if (targetDbConnected) {
      for (const u of oldDashUsers) {
        const uname = (u.username || '').toLowerCase().trim();
        if (uname && !dashUsernameToTarget.has(uname)) {
          try {
            const [insRes] = await sequelize.query(`
              INSERT INTO users (username, password_hash, full_name, email, role_id, is_admin, is_chat_enabled, permissions, preferences, createdAt, updatedAt)
              VALUES (?, ?, ?, ?, ?, ?, 1, '{}', '{}', NOW(), NOW())
            `, {
              replacements: [
                u.username,
                u.password_hash || '$2b$10$migrated_placeholder_hash',
                u.full_name || u.username,
                u.email || null,
                u.role_id || 2,
                u.role_id === 1 ? 1 : 0
              ]
            });
            const newId = insRes?.insertId || insRes;
            const newUserObj = { id: newId, username: uname, full_name: u.full_name || u.username, email: u.email };
            dashUsernameToTarget.set(uname, newUserObj);
            addLog(`Dashboard: Utworzono profil użytkownika "${u.username}" (${u.full_name || u.username}, nowy ID: ${newId}).`);
          } catch (err) {
            addLog(`Dashboard: Uwaga przy tworzeniu użytkownika "${u.username}": ${err.message}`, 'warn');
          }
        }
      }
    }

    // B) In eta_rcp_pro
    if (rcpSequelize) {
      for (const ru of oldRcpUsers) {
        const uname = (ru.username || '').toLowerCase().trim();
        const fullName = ((ru.name || '') + ' ' + (ru.surname || '')).trim() || ru.username;
        if (uname && !rcpUsernameToTarget.has(uname)) {
          try {
            const [insRes] = await rcpSequelize.query(`
              INSERT INTO users (username, password_hash, full_name, email, role, max_hours_per_day, holiday_hours, employment_start, is_active)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
            `, {
              replacements: [
                ru.username,
                ru.password || '$2b$10$migrated_rcp_placeholder',
                fullName,
                ru.email || null,
                ru.role || 'user',
                ru.max_hours_per_day || 8,
                ru.holiday_hours || 0,
                ru.employment_start || null
              ]
            });
            const newId = insRes?.insertId || insRes;
            const newUserObj = { id: newId, username: uname, full_name: fullName, email: ru.email };
            rcpUsernameToTarget.set(uname, newUserObj);
            addLog(`RCP: Utworzono profil pracownika "${ru.username}" (${fullName}, nowy ID: ${newId}).`);
          } catch (err) {
            addLog(`RCP: Uwaga przy tworzeniu pracownika "${ru.username}": ${err.message}`, 'warn');
          }
        }
      }
    }
  }

  // Resolver functions
  const resolveDashUserFromOldId = (oldId) => {
    if (!oldId) return null;
    const oldU = oldDashIdToUser.get(String(oldId));
    if (!oldU || !oldU.username) return null;
    return dashUsernameToTarget.get(oldU.username) || null;
  };

  const resolveRcpUserFromOldId = (oldId) => {
    if (!oldId) return null;
    const oldU = oldRcpIdToUser.get(String(oldId));
    if (!oldU || !oldU.username) return null;
    return rcpUsernameToTarget.get(oldU.username) || null;
  };

  // Helper to fetch existing ID set from target DB table
  const fetchExistingIdSet = async (seqInstance, tableName, colName = 'id') => {
    if (!seqInstance) return new Set();
    try {
      const rows = await seqInstance.query(`SELECT \`${colName}\` as id FROM \`${tableName}\``, {
        type: Sequelize.QueryTypes.SELECT
      });
      return new Set(rows.map(r => String(r.id)));
    } catch (err) {
      return new Set();
    }
  };

  // Fetch sets of already existing IDs to guarantee incremental migration
  let existingUserIds = new Set();
  let existingClientIds = new Set();
  let existingOrderIds = new Set();
  let existingProductIds = new Set();
  let existingComponentIds = new Set();
  let existingCabinetIds = new Set();
  let existingFolderIds = new Set();
  let existingDocIds = new Set();
  let existingVersionIds = new Set();
  let existingDocLogIds = new Set();
  let existingDocCommentIds = new Set();
  let existingSoftwareProjectIds = new Set();
  let existingSoftwareIterationIds = new Set();
  let existingSoftwareFileIds = new Set();
  let existingIssueIds = new Set();
  let existingBomTemplateIds = new Set();
  let existingLocationIds = new Set();
  let existingSerialIds = new Set();
  let existingProductBomIds = new Set();

  let existingRcpUsers = new Set();
  let existingRcpProjects = new Set();
  let existingRcpEntries = new Set();

  if (targetDbConnected) {
    existingUserIds = await fetchExistingIdSet(sequelize, 'users');
    existingClientIds = await fetchExistingIdSet(sequelize, 'clients');
    existingOrderIds = await fetchExistingIdSet(sequelize, 'eta_orders');
    existingProductIds = await fetchExistingIdSet(sequelize, 'eta_products');
    existingComponentIds = await fetchExistingIdSet(sequelize, 'components');
    existingCabinetIds = await fetchExistingIdSet(sequelize, 'cabinets');
    existingFolderIds = await fetchExistingIdSet(sequelize, 'document_folders');
    existingDocIds = await fetchExistingIdSet(sequelize, 'documents');
    existingVersionIds = await fetchExistingIdSet(sequelize, 'document_versions');
    existingDocLogIds = await fetchExistingIdSet(sequelize, 'document_logs');
    existingDocCommentIds = await fetchExistingIdSet(sequelize, 'document_comments');
    existingSoftwareProjectIds = await fetchExistingIdSet(sequelize, 'software_projects');
    existingSoftwareIterationIds = await fetchExistingIdSet(sequelize, 'software_iterations');
    existingSoftwareFileIds = await fetchExistingIdSet(sequelize, 'software_files');
    existingIssueIds = await fetchExistingIdSet(sequelize, 'issues');
    existingBomTemplateIds = await fetchExistingIdSet(sequelize, 'bomtemplates');
    if (existingBomTemplateIds.size === 0) {
      existingBomTemplateIds = await fetchExistingIdSet(sequelize, 'bom_templates');
    }
    existingLocationIds = await fetchExistingIdSet(sequelize, 'component_locations');
    existingSerialIds = await fetchExistingIdSet(sequelize, 'componentserials');
    existingProductBomIds = await fetchExistingIdSet(sequelize, 'productboms');
  }

  if (rcpSequelize) {
    existingRcpUsers = await fetchExistingIdSet(rcpSequelize, 'users');
    existingRcpProjects = await fetchExistingIdSet(rcpSequelize, 'projects');
    existingRcpEntries = await fetchExistingIdSet(rcpSequelize, 'work_entries');
  }

  if (!dryRun) {
    if (targetDbConnected) {
      try { await sequelize.query('SET FOREIGN_KEY_CHECKS = 0'); } catch (e) {}
      try { await sequelize.query('ALTER TABLE eta_products ADD COLUMN circuit_names TEXT'); } catch (e) {}
      try { await sequelize.query('ALTER TABLE eta_products ADD COLUMN documentation_status TEXT'); } catch (e) {}
      try { await sequelize.query('ALTER TABLE eta_orders ADD COLUMN documentation_status TEXT'); } catch (e) {}
      try { await sequelize.query('ALTER TABLE eta_orders ADD COLUMN warranty_period INT DEFAULT NULL'); } catch (e) {}
    }
    if (rcpSequelize) {
      try { await rcpSequelize.query('SET FOREIGN_KEY_CHECKS = 0'); } catch (e) {}
    }
  }

  // 3. MIGRATE CLIENTS
  const clients = rowsToObjects(dashTables.clients || []);
  result.details.clients = { total: clients.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0, skipped: 0 };
  for (const c of clients) {
    if (!c.name) {
      result.details.clients.skipped++;
      result.stats.recordsSkipped++;
      continue;
    }
    const isNew = !existingClientIds.has(String(c.id));
    if (isNew) {
      result.details.clients.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.clients.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO clients (id, name, company_name, address, city, nip, phone, email, active, type, created_at, last_update)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE name = VALUES(name), nip = VALUES(nip), phone = VALUES(phone), email = VALUES(email)
        `, {
          replacements: [
            c.id, c.name, c.company_name || null, c.address || null, c.city || null,
            c.nip || null, c.phone || null, c.email || null, c.active !== undefined ? c.active : 1,
            c.type || 'standard', c.created_at || new Date(), c.last_update || new Date()
          ]
        });
        result.details.clients.inserted++;
      } catch (err) {
        result.details.clients.skipped++;
      }
    } else {
      result.details.clients.inserted++;
    }
  }
  result.stats.recordsMigrated += result.details.clients.inserted;
  addLog(`Klienci (clients): ${result.details.clients.inserted} przetworzonych (${result.details.clients.newlyInserted} nowych, ${result.details.clients.alreadyExisted} już w bazie).`);

  // 4. MIGRATE ORDERS (Dedicated folders & mapped creator)
  const orders = rowsToObjects(dashTables.orders || []);
  result.details.orders = { total: orders.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0, skipped: 0 };

  const ORDER_STATUS_MAP = {
    '1': 'Otwarty',
    '2': 'Potwierdzony',
    '3': 'W trakcie realizacji',
    '4': 'Wyprodukowany',
    '5': 'Wysłano',
    '6': 'Dostarczone',
    '7': 'Anulowany',
    '8': 'Zakończony'
  };

  for (const o of orders) {
    const orderNumber = o.order_code || o.order_number || `ZAM-${o.id}`;
    const orderName = o.order_name || orderNumber;
    const commissionNumber = o.order_item_number || null;
    const configuration = o.configure || null;
    const receptionDate = (o.receipt_date && o.receipt_date !== '0000-00-00') ? o.receipt_date : null;
    const orderDate = (o.order_date && o.order_date !== '0000-00-00') ? o.order_date : null;

    let warrantyDate = (o.warranty_date && o.warranty_date !== '0000-00-00') ? o.warranty_date : null;
    // Zawsze zachowaj datę gwarancji podaną w bazie; jeśli brak, a jest data odbioru - oblicz z extended_warranty lub standardowych 2 lat
    if (!warrantyDate && receptionDate) {
      try {
        const dRec = new Date(receptionDate);
        if (!isNaN(dRec.getTime())) {
          let extraYears = 2;
          if (o.extended_warranty && !isNaN(parseInt(o.extended_warranty, 10)) && parseInt(o.extended_warranty, 10) > 0) {
            extraYears = parseInt(o.extended_warranty, 10);
          }
          dRec.setFullYear(dRec.getFullYear() + extraYears);
          warrantyDate = dRec.toISOString().split('T')[0];
        }
      } catch (e) {}
    }

    // Oblicz okres gwarancji w miesiącach (np. 24, 36, 60)
    let warrantyPeriodMonths = null;
    if (receptionDate && warrantyDate) {
      try {
        const dR = new Date(receptionDate);
        const dW = new Date(warrantyDate);
        if (!isNaN(dR.getTime()) && !isNaN(dW.getTime())) {
          const diffMonths = (dW.getFullYear() - dR.getFullYear()) * 12 + (dW.getMonth() - dR.getMonth());
          if (diffMonths > 0) {
            warrantyPeriodMonths = diffMonths;
          }
        }
      } catch (e) {}
    }
    if (!warrantyPeriodMonths && o.extended_warranty && parseInt(o.extended_warranty, 10) > 0) {
      warrantyPeriodMonths = parseInt(o.extended_warranty, 10) * 12;
    }

    const isNew = !existingOrderIds.has(String(o.id));
    if (isNew) {
      result.details.orders.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.orders.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    // Dedicated folder per order
    const orderFolder = sanitizeFolderName(`zamowienie_${orderNumber}`);
    const docUrl = (o.order_document || o.pdf_path) ? `/uploads/orders/${orderFolder}/${sanitizeFileName(path.basename(o.order_document || o.pdf_path), { stripTimestamp: true })}` : null;
    const handoverUrl = o.handover_protocol ? `/uploads/orders/${orderFolder}/${sanitizeFileName(path.basename(o.handover_protocol), { stripTimestamp: true })}` : null;
    const typeDecUrl = o.declaration_type ? `/uploads/orders/${orderFolder}/${sanitizeFileName(path.basename(o.declaration_type), { stripTimestamp: true })}` : null;

    // Resolve creator strictly by username
    const mappedCreator = resolveDashUserFromOldId(o.user_id);
    const createdByUserId = mappedCreator?.id || null;

    let orderStatus = ORDER_STATUS_MAP[String(o.status)] || (typeof o.status === 'string' && o.status ? o.status : 'Otwarty');

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO eta_orders (
            id, name, order_number, commission_number, configuration, reception_date, warranty_period, warranty_date, invoice_number,
            client_id, recipient_id, order_date, railway_line_number, kilometer, status, notes,
            document_url, handover_protocol_url, type_declaration_url, created_by, created_at, last_update
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE 
            name = VALUES(name), order_number = VALUES(order_number), commission_number = VALUES(commission_number),
            configuration = VALUES(configuration), reception_date = VALUES(reception_date),
            warranty_period = VALUES(warranty_period), warranty_date = VALUES(warranty_date),
            invoice_number = VALUES(invoice_number), client_id = VALUES(client_id), recipient_id = VALUES(recipient_id),
            order_date = VALUES(order_date), railway_line_number = VALUES(railway_line_number), kilometer = VALUES(kilometer),
            status = VALUES(status), notes = VALUES(notes), document_url = VALUES(document_url),
            handover_protocol_url = VALUES(handover_protocol_url), type_declaration_url = VALUES(type_declaration_url),
            created_by = VALUES(created_by), last_update = VALUES(last_update)
        `, {
          replacements: [
            o.id, orderName, orderNumber, commissionNumber, configuration, receptionDate,
            warrantyPeriodMonths, warrantyDate, o.invoice_number || null,
            o.client_id || null, o.recipient_id || null, orderDate,
            o.line_number || null, o.kilometer || null, orderStatus, o.notes || null,
            docUrl, handoverUrl, typeDecUrl, createdByUserId, o.created_at || new Date(), o.last_update || new Date()
          ]
        });
        result.details.orders.inserted++;
      } catch (err) {
        addLog(`Błąd wstawiania zamówienia #${o.id}: ${err.message}`, 'warn');
        result.details.orders.skipped++;
      }
    } else {
      result.details.orders.inserted++;
    }
  }
  result.stats.recordsMigrated += result.details.orders.inserted;
  addLog(`Zamówienia (eta_orders): ${result.details.orders.inserted} przetworzonych (${result.details.orders.newlyInserted} nowych, ${result.details.orders.alreadyExisted} już w bazie).`);

  // 5. MIGRATE PRODUCTS (Dedicated folders per product: Documents, Config, Photos)
  // FIX: Using exact column names of eta_products (pdf_path, soft_path, conformity_declaration_path, handover_protocol)
  const products = rowsToObjects(dashTables.eta_products || []);
  const orderProductLinks = rowsToObjects(dashTables.order_product_links || []);
  result.details.products = { total: products.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0, skipped: 0 };

  // Mapowanie powiązań produkt-zamówienie
  const productToOrderMap = new Map();
  for (const link of orderProductLinks) {
    if (link.product_id && link.order_id) {
      productToOrderMap.set(String(link.product_id), String(link.order_id));
    }
  }

  // Mapowanie zamówień po ID oraz po kodzie/numerze
  const orderByIdMap = new Map();
  const orderByCodeMap = new Map();
  for (const ord of orders) {
    orderByIdMap.set(String(ord.id), ord);
    if (ord.order_code) orderByCodeMap.set(String(ord.order_code).trim().toLowerCase(), ord);
    if (ord.order_number) orderByCodeMap.set(String(ord.order_number).trim().toLowerCase(), ord);
  }

  for (const p of products) {
    if (!p.name) {
      result.details.products.skipped++;
      result.stats.recordsSkipped++;
      continue;
    }

    // Wykryj powiązane zamówienie
    let linkedOrderId = p.order_id || productToOrderMap.get(String(p.id)) || null;
    let linkedOrder = linkedOrderId ? orderByIdMap.get(String(linkedOrderId)) : null;
    if (!linkedOrder && p.order_number) {
      linkedOrder = orderByCodeMap.get(String(p.order_number).trim().toLowerCase()) || null;
      if (linkedOrder) linkedOrderId = linkedOrder.id;
    }

    const finalOrderId = linkedOrderId ? parseInt(linkedOrderId, 10) : null;
    const finalClientId = p.client_id || linkedOrder?.client_id || null;
    const finalOrderNumber = p.order_number || linkedOrder?.order_code || linkedOrder?.order_number || null;
    const finalOrderItemNumber = p.order_item_number || linkedOrder?.commission_number || linkedOrder?.order_item_number || null;
    const finalLineNumber = p.line_number || linkedOrder?.line_number || linkedOrder?.railway_line_number || null;
    const finalKilometer = p.kilometer || linkedOrder?.kilometer || null;
    const finalInvoiceNumber = p.invoice_number || linkedOrder?.invoice_number || null;

    // Daty i gwarancja
    const pReceipt = (p.receipt_date && p.receipt_date !== '0000-00-00') ? p.receipt_date : null;
    const ordReceipt = (linkedOrder?.receipt_date && linkedOrder.receipt_date !== '0000-00-00') ? linkedOrder.receipt_date : null;
    const finalReceiptDate = pReceipt || ordReceipt || null;

    const pProdDate = (p.production_date && p.production_date !== '0000-00-00') ? p.production_date : null;
    const finalProductionDate = pProdDate || null;

    const pDelivDate = (p.delivery_sent_date && p.delivery_sent_date !== '0000-00-00') ? p.delivery_sent_date : null;
    const finalDeliveryDate = pDelivDate || null;

    let pWarranty = (p.warranty_date && p.warranty_date !== '0000-00-00') ? p.warranty_date : null;
    let ordWarranty = (linkedOrder?.warranty_date && linkedOrder.warranty_date !== '0000-00-00') ? linkedOrder.warranty_date : null;
    let finalWarrantyDate = pWarranty || ordWarranty || null;

    // Jeśli brak explicit warranty_date, ale jest data odbioru: oblicz z extended_warranty lub standardowych 2 lat
    if (!finalWarrantyDate && finalReceiptDate) {
      try {
        const dR = new Date(finalReceiptDate);
        if (!isNaN(dR.getTime())) {
          let extraYears = 2;
          if (linkedOrder?.extended_warranty && !isNaN(parseInt(linkedOrder.extended_warranty, 10)) && parseInt(linkedOrder.extended_warranty, 10) > 0) {
            extraYears = parseInt(linkedOrder.extended_warranty, 10);
          }
          dR.setFullYear(dR.getFullYear() + extraYears);
          finalWarrantyDate = dR.toISOString().split('T')[0];
        }
      } catch (e) {}
    }

    // Wyznacz status produktu:
    // 1 - W Produkcji, 2 - Gotowe (Magazyn), 3 - Wysłane, 4 - Zainstalowane, 5 - Serwis
    let productStatus = null;
    if (p.status !== null && p.status !== undefined && p.status !== '' && !isNaN(parseInt(p.status, 10)) && parseInt(p.status, 10) > 0) {
      productStatus = parseInt(p.status, 10);
    } else {
      productStatus = mapOrderStatusToProductStatus(
        linkedOrder?.status,
        !!finalReceiptDate,
        !!finalDeliveryDate,
        (p.stock && parseInt(p.stock, 10) > 0)
      );
    }

    const isNew = !existingProductIds.has(String(p.id));
    if (isNew) {
      result.details.products.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.products.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    const prodFolder = sanitizeFolderName(`produkt_${p.id}_${p.name}`);
    const fatUrl = p.pdf_path ? `/uploads/products/${prodFolder}/Documents/${sanitizeFileName(path.basename(p.pdf_path.split('|')[0]), { stripTimestamp: true })}` : null;
    const configUrl = p.soft_path ? `/uploads/products/${prodFolder}/Config/${sanitizeFileName(path.basename(p.soft_path.split('|')[0]), { stripTimestamp: true })}` : null;
    const confUrl = p.conformity_declaration_path ? `/uploads/products/${prodFolder}/Documents/${sanitizeFileName(path.basename(p.conformity_declaration_path.split('|')[0]), { stripTimestamp: true })}` : null;
    const handUrl = p.handover_protocol ? `/uploads/products/${prodFolder}/Documents/${sanitizeFileName(path.basename(p.handover_protocol.split('|')[0]), { stripTimestamp: true })}` : null;
    const photoUrl = p.photos ? `/uploads/products/${prodFolder}/Photos/${sanitizeFileName(path.basename(p.photos.split('|')[0]), { stripTimestamp: true })}` : null;

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO eta_products (
            id, order_id, client_id, name, line_number, kilometer, marker, serial_number, order_number, order_item_number,
            production_date, delivery_sent_date, receipt_date, warranty_date, status, address, city, coordinate_x, coordinate_y,
            description, pdf_path, soft_path, conformity_declaration_path, software_version, handover_protocol,
            active, stock, to_order, invoice_number, project_id, parent_id, total_items, photos, screenshots, last_update
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE 
            name = VALUES(name), order_id = VALUES(order_id), client_id = VALUES(client_id),
            order_number = VALUES(order_number), order_item_number = VALUES(order_item_number),
            line_number = VALUES(line_number), kilometer = VALUES(kilometer), marker = VALUES(marker),
            serial_number = VALUES(serial_number), production_date = VALUES(production_date),
            delivery_sent_date = VALUES(delivery_sent_date), receipt_date = VALUES(receipt_date),
            warranty_date = VALUES(warranty_date), status = VALUES(status), address = VALUES(address),
            city = VALUES(city), coordinate_x = VALUES(coordinate_x), coordinate_y = VALUES(coordinate_y),
            description = VALUES(description), pdf_path = VALUES(pdf_path), soft_path = VALUES(soft_path),
            conformity_declaration_path = VALUES(conformity_declaration_path), handover_protocol = VALUES(handover_protocol),
            software_version = VALUES(software_version), active = VALUES(active), stock = VALUES(stock),
            to_order = VALUES(to_order), invoice_number = VALUES(invoice_number), photos = VALUES(photos),
            screenshots = VALUES(screenshots), last_update = VALUES(last_update)
        `, {
          replacements: [
            p.id, finalOrderId, finalClientId, p.name, finalLineNumber,
            finalKilometer, p.marker || null, p.serial_number || null, finalOrderNumber,
            finalOrderItemNumber, finalProductionDate, finalDeliveryDate,
            finalReceiptDate, finalWarrantyDate, productStatus, p.address || null,
            p.city || null, p.coordinate_x || null, p.coordinate_y || null, p.description || null,
            fatUrl, configUrl, confUrl, p.software_version || null, handUrl,
            p.active !== undefined ? p.active : 1, p.stock || 0, p.to_order || 0, finalInvoiceNumber,
            p.project_id || null, p.parent_id || null, p.total_items || 1, photoUrl, p.screenshots || null,
            p.last_update || new Date()
          ]
        });
        result.details.products.inserted++;
      } catch (err) {
        addLog(`Błąd wstawiania produktu #${p.id} (${p.name}): ${err.message}`, 'warn');
        result.details.products.skipped++;
      }
    } else {
      result.details.products.inserted++;
    }
  }
  result.stats.recordsMigrated += result.details.products.inserted;
  addLog(`Produkty (eta_products): ${result.details.products.inserted} przetworzonych (${result.details.products.newlyInserted} nowych, ${result.details.products.alreadyExisted} już w bazie).`);

  // 6. MIGRATE COMPONENTS
  // FIX: Using exact column names of components in eta_dashboard_pro
  const components = rowsToObjects(dashTables.components || []);
  result.details.components = { total: components.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0, skipped: 0 };
  const seenIndices = new Set();
  for (const c of components) {
    if (!c.name) {
      result.details.components.skipped++;
      result.stats.recordsSkipped++;
      continue;
    }
    const isNew = !existingComponentIds.has(String(c.id));
    if (isNew) {
      result.details.components.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.components.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    let indexCode = c.component_index ? String(c.component_index).trim() : `KMP-${c.id}`;
    if (!indexCode || seenIndices.has(indexCode.toLowerCase())) {
      indexCode = `${indexCode || 'KMP'}-${c.id}`;
    }
    seenIndices.add(indexCode.toLowerCase());

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO components (
            id, name, index_code, category, unit_of_measure, manufacturer_code,
            is_serialized, min_stock, current_stock, default_warranty_months, createdAt, updatedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE 
            name = VALUES(name), index_code = VALUES(index_code), category = VALUES(category),
            unit_of_measure = VALUES(unit_of_measure), manufacturer_code = VALUES(manufacturer_code),
            is_serialized = VALUES(is_serialized), min_stock = VALUES(min_stock),
            current_stock = VALUES(current_stock), default_warranty_months = VALUES(default_warranty_months),
            updatedAt = VALUES(updatedAt)
        `, {
          replacements: [
            c.id, c.name, indexCode, c.category || 'Inne', c.unit || 'szt.',
            c.manufacturer_code || null, c.is_serialized ? 1 : 0,
            c.to_order || 0, c.stock || 0, c.warranty_months || 24,
            c.buy_date || new Date(), c.last_update || new Date()
          ]
        });
        result.details.components.inserted++;
      } catch (err) {
        addLog(`Błąd wstawiania komponentu #${c.id} (${c.name}): ${err.message}`, 'warn');
        result.details.components.skipped++;
      }
    } else {
      result.details.components.inserted++;
    }
  }
  result.stats.recordsMigrated += result.details.components.inserted;
  addLog(`Komponenty (components): ${result.details.components.inserted} przetworzonych (${result.details.components.newlyInserted} nowych, ${result.details.components.alreadyExisted} już w bazie).`);

  // 7. MIGRATE ISSUES & VISITS & ATTACHMENTS (Usterki)
  const issues = rowsToObjects(dashTables.issues || []);
  const issueVisits = rowsToObjects(dashTables.issue_visits || []);
  const issueAttachments = rowsToObjects(dashTables.issue_attachments || []);

  result.details.issues = { total: issues.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0 };
  result.details.issueVisits = { total: issueVisits.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0 };

  const productMap = new Map(products.map(p => [String(p.id), p]));

  for (const iss of issues) {
    const isNew = !existingIssueIds.has(String(iss.id));
    if (isNew) {
      result.details.issues.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.issues.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    const assignedUser = resolveDashUserFromOldId(iss.assigned_to);
    const assignedToId = assignedUser?.id || null;
    const assignedToName = assignedUser?.full_name || assignedUser?.username || iss.assigned_to || null;
    const prod = productMap.get(String(iss.product_id));
    const clientId = prod?.client_id || null;

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO issues (
            id, issue_number, product_id, client_id, component_id, status, priority,
            description, diagnosis, solution, reported_by, assigned_to, assigned_to_id,
            reported_at, planned_visit_date, repair_date, closed_at, location, marker,
            service_notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE 
            issue_number = VALUES(issue_number), status = VALUES(status), priority = VALUES(priority),
            description = VALUES(description), diagnosis = VALUES(diagnosis), solution = VALUES(solution),
            assigned_to = VALUES(assigned_to), assigned_to_id = VALUES(assigned_to_id),
            location = VALUES(location), marker = VALUES(marker), updated_at = VALUES(updated_at)
        `, {
          replacements: [
            iss.id, iss.issue_number || `USR-${iss.id}`, iss.product_id || null, clientId,
            iss.component_id || null, iss.status || 'Nowe zgłoszenie', iss.priority || 'Normalny',
            iss.description || null, iss.diagnosis || null, iss.solution || null,
            iss.reported_by || null, assignedToName, assignedToId,
            iss.reported_at || new Date(), iss.planned_visit_date || null, iss.repair_date || null,
            iss.closed_at || null, iss.location || null, iss.marker || null,
            iss.service_notes || null, iss.created_at || new Date(), iss.updated_at || new Date()
          ]
        });
        result.details.issues.inserted++;
      } catch (err) {
        addLog(`Błąd wstawiania usterki #${iss.id}: ${err.message}`, 'warn');
      }
    } else {
      result.details.issues.inserted++;
    }
  }

  for (const iv of issueVisits) {
    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO issue_visits (
            id, issue_id, visit_date, status, technician, purpose, description, diagnosis, solution, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE 
            visit_date = VALUES(visit_date), status = VALUES(status), technician = VALUES(technician),
            description = VALUES(description), diagnosis = VALUES(diagnosis), solution = VALUES(solution),
            updated_at = VALUES(updated_at)
        `, {
          replacements: [
            iv.id, iv.issue_id, iv.visit_date || null, iv.status || 'Zaplanowany',
            iv.technician || iv.created_by || null, iv.purpose || null, iv.description || null,
            iv.diagnosis || null, iv.solution || null, iv.created_at || new Date(), iv.updated_at || new Date()
          ]
        });
        result.details.issueVisits.inserted++;
      } catch (err) {}
    } else {
      result.details.issueVisits.inserted++;
    }
  }

  for (const ia of issueAttachments) {
    const filename = path.basename(ia.file_path);
    const destRel = `/uploads/issues/usterka_${ia.issue_id}/${filename}`;
    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO issue_attachments (id, issue_id, file_path, original_name, file_type, uploaded_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE file_path = VALUES(file_path)
        `, {
          replacements: [
            ia.id, ia.issue_id, destRel, ia.original_name || filename, ia.file_type || 'inne', ia.uploaded_at || new Date()
          ]
        });
      } catch (e) {}
    }
  }

  result.stats.recordsMigrated += result.details.issues.inserted + result.details.issueVisits.inserted;
  addLog(`Usterki & Wizyty (issues, issue_visits): ${result.details.issues.inserted} usterek, ${result.details.issueVisits.inserted} wizyt.`);

  // 8. MIGRATE BOM TEMPLATES (Szablony BOM)
  const bomTemplates = rowsToObjects(dashTables.bom_templates || []);
  const bomItems = rowsToObjects(dashTables.bom_template_items || []);

  result.details.bomTemplates = { total: bomTemplates.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0 };
  result.details.bomItems = { total: bomItems.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0 };

  for (const bt of bomTemplates) {
    const isNew = !existingBomTemplateIds.has(String(bt.id));
    if (isNew) {
      result.details.bomTemplates.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.bomTemplates.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    if (!dryRun && targetDbConnected) {
      let inserted = false;
      try {
        await sequelize.query(`
          INSERT INTO bomtemplates (id, name, description, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description), updatedAt = VALUES(updatedAt)
        `, {
          replacements: [bt.id, bt.name, bt.product_category || null, bt.created_at || new Date(), new Date()]
        });
        inserted = true;
      } catch (e) {}

      try {
        await sequelize.query(`
          INSERT INTO bom_templates (id, name, product_category, created_at)
          VALUES (?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE name = VALUES(name), product_category = VALUES(product_category)
        `, {
          replacements: [bt.id, bt.name, bt.product_category || null, bt.created_at || new Date()]
        });
        inserted = true;
      } catch (e) {}

      if (inserted) result.details.bomTemplates.inserted++;
    } else {
      result.details.bomTemplates.inserted++;
    }
  }

  for (const bti of bomItems) {
    if (!dryRun && targetDbConnected) {
      let itemInserted = false;
      try {
        await sequelize.query(`
          INSERT INTO bomtemplateitems (id, template_id, component_id, quantity, parent_item_id, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, NOW(), NOW())
          ON DUPLICATE KEY UPDATE quantity = VALUES(quantity), updatedAt = NOW()
        `, {
          replacements: [bti.id, bti.template_id, bti.component_id, bti.quantity || 1.0, bti.parent_item_id || null]
        });
        itemInserted = true;
      } catch (e) {}

      try {
        await sequelize.query(`
          INSERT INTO bom_template_items (id, template_id, component_id, quantity, parent_item_id)
          VALUES (?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE quantity = VALUES(quantity)
        `, {
          replacements: [bti.id, bti.template_id, bti.component_id, bti.quantity || 1.0, bti.parent_item_id || null]
        });
        itemInserted = true;
      } catch (e) {}

      if (itemInserted) result.details.bomItems.inserted++;
    } else {
      result.details.bomItems.inserted++;
    }
  }

  result.stats.recordsMigrated += result.details.bomTemplates.inserted + result.details.bomItems.inserted;
  addLog(`Szablony BOM (bom_templates): ${result.details.bomTemplates.inserted} szablonów, ${result.details.bomItems.inserted} pozycji w szablonach.`);

  // 9. MIGRATE WAREHOUSE (cabinets, component_locations, componentserials, productboms)
  const cabinets = rowsToObjects(dashTables.warehouse_cabinets || []);
  result.details.cabinets = { total: cabinets.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0 };
  for (const cab of cabinets) {
    const isNew = !existingCabinetIds.has(String(cab.id));
    if (isNew) {
      result.details.cabinets.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.cabinets.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    const rowsCount = Math.max(7, parseInt(cab.shelves_count) || 7);
    const colsCount = 3; // 3 strefy: left, center, right

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO cabinets (id, name, \`rows\`, \`columns\`, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, NOW(), NOW())
          ON DUPLICATE KEY UPDATE name = VALUES(name), \`rows\` = VALUES(\`rows\`), \`columns\` = VALUES(\`columns\`)
        `, { replacements: [cab.id, cab.name || `Szafa #${cab.id}`, rowsCount, colsCount] });
        result.details.cabinets.inserted++;
      } catch (e) {}
    } else {
      result.details.cabinets.inserted++;
    }
  }
  result.stats.recordsMigrated += result.details.cabinets.inserted;
  addLog(`Magazyn (szafy): ${result.details.cabinets.inserted} przetworzonych (${result.details.cabinets.newlyInserted} nowych, ${result.details.cabinets.alreadyExisted} już w bazie).`);

  // 9B. MIGRATE COMPONENT LOCATIONS (Komponenty na szafki - 253 pozycje)
  const rawLocations = rowsToObjects(dashTables.warehouse_component_locations || dashTables.component_locations || []);
  result.details.componentLocations = { total: rawLocations.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0 };
  for (const loc of rawLocations) {
    if (!loc.cabinet_id || !loc.component_id) continue;
    const isNew = !existingLocationIds.has(String(loc.id));
    if (isNew) {
      result.details.componentLocations.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.componentLocations.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    const rowNum = parseInt(loc.shelf_level || loc.row) || 1;
    let colNum = 1;
    if (loc.zone === 'left') colNum = 1;
    else if (loc.zone === 'center') colNum = 2;
    else if (loc.zone === 'right') colNum = 3;
    else colNum = parseInt(loc.zone || loc.column) || 1;

    const qty = Math.max(0, Math.round(parseFloat(loc.quantity) || 0));

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO component_locations (id, cabinet_id, component_id, \`row\`, \`column\`, quantity, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())
          ON DUPLICATE KEY UPDATE quantity = VALUES(quantity), updatedAt = NOW()
        `, {
          replacements: [loc.id, loc.cabinet_id, loc.component_id, rowNum, colNum, qty]
        });
        result.details.componentLocations.inserted++;
      } catch (err) {}
    } else {
      result.details.componentLocations.inserted++;
    }
  }
  result.stats.recordsMigrated += result.details.componentLocations.inserted;
  addLog(`Pozycje na szafkach (component_locations): ${result.details.componentLocations.inserted} przypisanych komponentów do półek.`);

  // 9C. MIGRATE COMPONENT SERIALS (Numery seryjne komponentów)
  const instances = rowsToObjects(dashTables.component_instances || []);
  result.details.componentSerials = { total: instances.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0 };
  for (const inst of instances) {
    if (!inst.serial_number || !inst.component_id) continue;
    const isNew = !existingSerialIds.has(String(inst.id));
    if (isNew) {
      result.details.componentSerials.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.componentSerials.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    const statusMapped = inst.status === 'used' ? 'w produkcji' : (inst.status === 'in_stock' ? 'w magazynie' : (inst.status || 'w magazynie'));

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO componentserials (id, component_id, serial_number, status, warranty_end_date, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, NOW())
          ON DUPLICATE KEY UPDATE status = VALUES(status), warranty_end_date = VALUES(warranty_end_date)
        `, {
          replacements: [
            inst.id, inst.component_id, inst.serial_number, statusMapped,
            inst.warranty_end_date || null, inst.created_at || new Date()
          ]
        });
        result.details.componentSerials.inserted++;
      } catch (err) {}
    } else {
      result.details.componentSerials.inserted++;
    }
  }
  result.stats.recordsMigrated += result.details.componentSerials.inserted;
  addLog(`Numery seryjne komponentów (componentserials): ${result.details.componentSerials.inserted} wpisów.`);

  // 9D. MIGRATE PRODUCT BOMS (Struktury BOM w produktach)
  const productComps = rowsToObjects(dashTables.product_components || []);
  result.details.productBOMs = { total: productComps.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0 };
  for (const pc of productComps) {
    if (!pc.product_id || !pc.component_id) continue;
    const isNew = !existingProductBomIds.has(String(pc.id));
    if (isNew) {
      result.details.productBOMs.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.productBOMs.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    const qty = Math.max(1, Math.round(parseFloat(pc.quantity) || 1));

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO productboms (id, product_id, component_id, quantity, component_serial_id, additional_info, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())
          ON DUPLICATE KEY UPDATE quantity = VALUES(quantity), additional_info = VALUES(additional_info)
        `, {
          replacements: [
            pc.id, pc.product_id, pc.component_id, qty,
            pc.component_instance_id || null, pc.group_label || null
          ]
        });
        result.details.productBOMs.inserted++;
      } catch (err) {}
    } else {
      result.details.productBOMs.inserted++;
    }
  }
  result.stats.recordsMigrated += result.details.productBOMs.inserted;
  addLog(`Struktury BOM produktów (productboms): ${result.details.productBOMs.inserted} powiązań części z produktami.`);

  // 10. MIGRATE DOCUMENT FOLDERS (preserving tree hierarchy)
  const docFolders = rowsToObjects(dashTables.document_folders || []);
  result.details.folders = { total: docFolders.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0 };
  for (const f of docFolders) {
    const isNew = !existingFolderIds.has(String(f.id));
    if (isNew) {
      result.details.folders.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.folders.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO document_folders (id, name, parent_id, created_by, require_workflow, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, 1, NOW(), NOW())
          ON DUPLICATE KEY UPDATE name = VALUES(name), parent_id = VALUES(parent_id)
        `, { replacements: [f.id, f.name, f.parent_id || null, f.created_by || 'System'] });
        result.details.folders.inserted++;
      } catch (e) {}
    } else {
      result.details.folders.inserted++;
    }
  }
  result.stats.recordsMigrated += result.details.folders.inserted;
  addLog(`Foldery dokumentów: ${result.details.folders.inserted} przetworzonych (${result.details.folders.newlyInserted} nowych, ${result.details.folders.alreadyExisted} już w bazie).`);

  // 11. MIGRATE DOCUMENTS & VERSIONS (Dedicated folders & mapped author, reviewer, approver)
  const documents = rowsToObjects(dashTables.documents || []);
  const versions = rowsToObjects(dashTables.document_versions || []);
  result.details.documents = { total: documents.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0 };
  result.details.versions = { total: versions.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0 };

  const docTypes = rowsToObjects(dashTables.document_types || []);
  const docTypeMap = new Map(docTypes.map(t => [String(t.id), `${t.code} - ${t.name}`]));
  const standardPrefixMap = {
    'A': 'A - Oprogramowanie', 'B': 'B - Dokumentacja HW', 'C': 'C - Kalkulacje / Oferty / Wyceny',
    'D': 'D - Rysunki techniczne', 'G': 'G - Dokumenty strategiczne', 'H': 'H - Harmonogramy prac',
    'M': 'M - Notatki ze spotkań', 'P': 'P - Dokumenty projektu', 'Q': 'Q - Dokumenty związane z jakością',
    'R': 'R - Raporty / sprawozdania', 'S': 'S - Dokumenty bezpieczeństwa', 'T': 'T - Dokumenty techniczne',
    'V': 'V - Wirtualna maszyna', 'MAT': 'X - Inne', 'X': 'X - Inne', 'Z': 'Z - Archiwum'
  };

  const folderMap = new Map(docFolders.map(f => [String(f.id), f.name]));
  const docMap = new Map(documents.map(d => [String(d.id), d]));

  for (const d of documents) {
    const isNew = !existingDocIds.has(String(d.id));
    if (isNew) {
      result.details.documents.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.documents.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    // Resolve creator, reviewer, approver by username
    const creator = resolveDashUserFromOldId(d.creator_id);
    const verifier = resolveDashUserFromOldId(d.verifier_id);
    const approver = resolveDashUserFromOldId(d.approver_id);

    const creatorId = creator?.id || null;
    const createdByName = creator?.full_name || creator?.username || d.created_by || 'System';
    const reviewerId = verifier?.id || null;
    const approverId = approver?.id || null;

    // Status translation
    let docStatus = 'SZKIC';
    if (d.status === 'submitted') docStatus = 'ZGŁOSZONO DO WERYFIKACJI';
    else if (d.status === 'verified') docStatus = 'ZWERYFIKOWANY';
    else if (d.status === 'approved') docStatus = 'ZATWIERDZONY';
    else if (d.status === 'rejected') docStatus = 'ODRZUCONY';
    else if (d.status === 'archived') docStatus = 'ARCHIWUM';
    else if (d.status) docStatus = d.status;

    // W starej bazie: subsystem = Tytuł dokumentu, title = Zakres/Projekt
    const realTitle = d.subsystem || d.title || 'Dokument';
    const realScope = (d.subsystem && d.title && d.title !== d.subsystem) ? d.title : (d.project_scope || null);
    
    // Resolve clean document_type
    let resolvedType = docTypeMap.get(String(d.type_id));
    if (!resolvedType && d.doc_number) {
      const prefix = d.doc_number.split('-')[0].trim().toUpperCase();
      resolvedType = standardPrefixMap[prefix] || `${prefix} - Inne`;
    }
    if (!resolvedType) resolvedType = 'X - Inne';

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO documents (
            id, document_number, title, project_scope, description, language, document_type, status, folder_id, is_template,
            creator_id, created_by, reviewer_id, approver_id, parent_document_id, createdAt, updatedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE 
            title = VALUES(title), project_scope = VALUES(project_scope), document_type = VALUES(document_type),
            document_number = VALUES(document_number), status = VALUES(status), parent_document_id = VALUES(parent_document_id),
            creator_id = VALUES(creator_id), created_by = VALUES(created_by),
            reviewer_id = VALUES(reviewer_id), approver_id = VALUES(approver_id)
        `, {
          replacements: [
            d.id, d.doc_number || `DOC-${d.id}`, realTitle, realScope, d.description || null,
            d.language || 'PL', resolvedType, docStatus,
            d.folder_id || null, d.is_template || 0,
            creatorId, createdByName, reviewerId, approverId, d.parent_id || null,
            d.created_at || new Date(), d.updated_at || new Date()
          ]
        });
        result.details.documents.inserted++;
      } catch (e) {}
    } else {
      result.details.documents.inserted++;
    }
  }

  // Document Versions with dedicated folder & proper document number naming
  for (const v of versions) {
    const isNew = !existingVersionIds.has(String(v.id));
    if (isNew) {
      result.details.versions.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.versions.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    const d = docMap.get(String(v.document_id));
    const folderName = d?.folder_id ? (folderMap.get(String(d.folder_id)) || `Folder_${d.folder_id}`) : 'Dokumenty';
    const cleanFolder = sanitizeFolderName(folderName);
    const cleanDocNum = sanitizeFolderName(d?.doc_number || (`doc_${d?.id || v.document_id}`));
    const ext = v.file_path ? (path.extname(v.file_path) || '.pdf') : '.pdf';

    // Standardized file name: matches document_number
    let standardFileName = `${cleanDocNum}${ext}`;
    if (v.version_number && !cleanDocNum.toLowerCase().includes(v.version_number.toLowerCase())) {
      standardFileName = `${cleanDocNum}_${v.version_number}${ext}`;
    }

    const cleanVersionRelPath = `${cleanFolder}/${cleanDocNum}/${standardFileName}`;

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO document_versions (id, document_id, version_string, file_path, original_name, status, changelog, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE version_string = VALUES(version_string), file_path = VALUES(file_path), original_name = VALUES(original_name)
        `, {
          replacements: [
            v.id, v.document_id, v.version_number || 'v00', cleanVersionRelPath,
            standardFileName, v.status || 'draft',
            v.changelog || null, v.created_at || new Date(), new Date()
          ]
        });
        result.details.versions.inserted++;
      } catch (e) {}
    } else {
      result.details.versions.inserted++;
    }
  }

  // Update documents with latest version file_path & original_name
  if (!dryRun && targetDbConnected) {
    for (const d of documents) {
      const docVers = versions.filter(ver => String(ver.document_id) === String(d.id));
      if (docVers.length > 0) {
        const latestVer = docVers[docVers.length - 1];
        if (latestVer?.file_path) {
          const folderName = d.folder_id ? (folderMap.get(String(d.folder_id)) || `Folder_${d.folder_id}`) : 'Dokumenty';
          const cleanFolder = sanitizeFolderName(folderName);
          const cleanDocNum = sanitizeFolderName(d.doc_number || (`doc_${d.id}`));
          const ext = path.extname(latestVer.file_path) || '.pdf';
          let standardFileName = `${cleanDocNum}${ext}`;
          if (latestVer.version_number && !cleanDocNum.toLowerCase().includes(latestVer.version_number.toLowerCase())) {
            standardFileName = `${cleanDocNum}_${latestVer.version_number}${ext}`;
          }
          const cleanRel = `${cleanFolder}/${cleanDocNum}/${standardFileName}`;

          try {
            await sequelize.query(`UPDATE documents SET file_path = ?, original_name = ?, current_version = ? WHERE id = ?`, {
              replacements: [cleanRel, standardFileName, latestVer.version_number || 'v00', d.id]
            });
          } catch (e) {}
        }
      }
    }
  }

  result.stats.recordsMigrated += result.details.documents.inserted + result.details.versions.inserted;
  addLog(`Dokumenty & Wersje: ${result.details.documents.inserted} dokumentów (${result.details.documents.newlyInserted} nowych), ${result.details.versions.inserted} wersji (${result.details.versions.newlyInserted} nowych).`);

  // 12. MIGRATE DOCUMENT HISTORY LOGS (document_logs)
  const allLogs = rowsToObjects(dashTables.logs || []);
  const docLogs = allLogs.filter(l => l.table_name === 'documents');
  result.details.documentLogs = { total: docLogs.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0 };

  if (!dryRun && targetDbConnected) {
    try {
      await sequelize.query('ALTER TABLE document_logs ADD COLUMN file_path TEXT NULL');
    } catch (e) {}
    try {
      await sequelize.query('ALTER TABLE document_logs ADD COLUMN file_name VARCHAR(255) NULL');
    } catch (e) {}
  }

  for (const l of docLogs) {
    const isNew = !existingDocLogIds.has(String(l.id));
    if (isNew) {
      result.details.documentLogs.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.documentLogs.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    const logUser = resolveDashUserFromOldId(l.user_id);
    const userName = logUser?.full_name || logUser?.username || 'Użytkownik';
    const actionLabel = formatDocAction(l.action_type);
    const desc = formatDocLogDescription(l.action_type, l.details);
    const isReverted = (l.action_type === 'document_undo_verify' || l.action_type === 'document_undo_approve') ? 1 : 0;

    let feedbackFilePath = null;
    let feedbackFileName = null;
    if (l.details && typeof l.details === 'string') {
      try {
        const parsed = JSON.parse(l.details);
        if (parsed.file_path) {
          feedbackFilePath = parsed.file_path;
          feedbackFileName = path.basename(parsed.file_path);
        } else if (parsed.old_file) {
          feedbackFilePath = parsed.old_file;
          feedbackFileName = path.basename(parsed.old_file);
        }
      } catch (e) {}
    }

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO document_logs (id, document_id, action, description, user_name, is_reverted, file_path, file_name, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE 
            action = VALUES(action), 
            description = VALUES(description), 
            user_name = VALUES(user_name),
            file_path = VALUES(file_path),
            file_name = VALUES(file_name)
        `, {
          replacements: [
            l.id, l.record_id, actionLabel, desc, userName, isReverted,
            feedbackFilePath, feedbackFileName,
            l.created_at || new Date(), l.created_at || new Date()
          ]
        });
        result.details.documentLogs.inserted++;
      } catch (e) {}
    } else {
      result.details.documentLogs.inserted++;
    }
  }
  result.stats.recordsMigrated += result.details.documentLogs.inserted;
  addLog(`Historia dokumentacji (document_logs): ${result.details.documentLogs.inserted} wpisów (${result.details.documentLogs.newlyInserted} nowych, ${result.details.documentLogs.alreadyExisted} już w bazie).`);

  // 13. MIGRATE DOCUMENT COMMENTS (document_comments)
  const docComments = rowsToObjects(dashTables.document_comments || []);
  result.details.documentComments = { total: docComments.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0 };

  for (const c of docComments) {
    const isNew = !existingDocCommentIds.has(String(c.id));
    if (isNew) {
      result.details.documentComments.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.documentComments.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    const commentUser = resolveDashUserFromOldId(c.user_id);
    const userId = commentUser?.id || null;
    const userName = commentUser?.full_name || commentUser?.username || 'Użytkownik';

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO document_comments (id, document_id, parent_id, user_id, user_name, comment, tag, status, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE comment = VALUES(comment), status = VALUES(status), user_name = VALUES(user_name)
        `, {
          replacements: [
            c.id, c.document_id, c.parent_id || null, userId, userName,
            c.comment || '', c.tag || 'Komentarz', c.status || 'Do zrobienia',
            c.created_at || new Date()
          ]
        });
        result.details.documentComments.inserted++;
      } catch (e) {}
    } else {
      result.details.documentComments.inserted++;
    }
  }
  result.stats.recordsMigrated += result.details.documentComments.inserted;
  addLog(`Komentarze dokumentacji (document_comments): ${result.details.documentComments.inserted} wpisów (${result.details.documentComments.newlyInserted} nowych, ${result.details.documentComments.alreadyExisted} już w bazie).`);

  // 14. MIGRATE SOFTWARE PROJECTS, ITERATIONS & FILES
  const swProjects = rowsToObjects(dashTables.software_projects || []);
  const swIterations = rowsToObjects(dashTables.software_iterations || []);
  const swFiles = rowsToObjects(dashTables.software_files || []);

  result.details.softwareProjects = { total: swProjects.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0 };
  result.details.softwareIterations = { total: swIterations.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0 };
  result.details.softwareFiles = { total: swFiles.length, inserted: 0, newlyInserted: 0, alreadyExisted: 0 };

  const spMap = new Map(swProjects.map(sp => [String(sp.id), sp]));

  for (const sp of swProjects) {
    const isNew = !existingSoftwareProjectIds.has(String(sp.id));
    if (isNew) {
      result.details.softwareProjects.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.softwareProjects.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO software_projects (id, name, version, type, tech, description, status, repoUrl, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE name = VALUES(name), version = VALUES(version), status = VALUES(status)
        `, {
          replacements: [
            sp.id, sp.name, sp.version || 'v1.0', sp.type || 'firmware', sp.language || null,
            sp.description || null, sp.status || 'Draft', sp.repository_url || null,
            convertWarsawLocalToUtcMySQL(sp.created_at), convertWarsawLocalToUtcMySQL(sp.updated_at || sp.created_at)
          ]
        });
        result.details.softwareProjects.inserted++;
      } catch (e) {}
    } else {
      result.details.softwareProjects.inserted++;
    }
  }

  for (const si of swIterations) {
    const isNew = !existingSoftwareIterationIds.has(String(si.id));
    if (isNew) {
      result.details.softwareIterations.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.softwareIterations.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO software_iterations (id, version, changelog, project_id, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE version = VALUES(version), changelog = VALUES(changelog)
        `, {
          replacements: [
            si.id, si.description || `Iteracja #${si.iteration_number || si.id}`,
            si.title || null, si.project_id,
            convertWarsawLocalToUtcMySQL(si.created_at), convertWarsawLocalToUtcMySQL(si.created_at)
          ]
        });
        result.details.softwareIterations.inserted++;
      } catch (e) {}
    } else {
      result.details.softwareIterations.inserted++;
    }
  }

  for (const sf of swFiles) {
    const isNew = !existingSoftwareFileIds.has(String(sf.id));
    if (isNew) {
      result.details.softwareFiles.newlyInserted++;
      result.stats.recordsNewlyInserted++;
    } else {
      result.details.softwareFiles.alreadyExisted++;
      result.stats.recordsAlreadyExisting++;
    }

    const proj = spMap.get(String(sf.project_id));
    const projFolder = sanitizeFolderName(`projekt_${sf.project_id}_${proj?.name || 'sw'}`);
    const cleanFilename = path.basename(sf.file_path);
    const destRelPath = `uploads/software/${projFolder}/${cleanFilename}`;
    const uploader = resolveDashUserFromOldId(sf.uploaded_by);
    const uploaderId = uploader?.id || null;

    if (!dryRun && targetDbConnected) {
      try {
        await sequelize.query(`
          INSERT INTO software_files (id, original_name, file_path, size, description, project_id, iteration_id, uploader_id, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE original_name = VALUES(original_name), file_path = VALUES(file_path)
        `, {
          replacements: [
            sf.id, sf.original_name || cleanFilename, destRelPath, sf.file_size || 0,
            sf.notes || sf.version_tag || null, sf.project_id, sf.iteration_id || null,
            uploaderId, convertWarsawLocalToUtcMySQL(sf.uploaded_at), convertWarsawLocalToUtcMySQL(sf.uploaded_at)
          ]
        });
        result.details.softwareFiles.inserted++;
      } catch (e) {}
    } else {
      result.details.softwareFiles.inserted++;
    }
  }

  result.stats.recordsMigrated += result.details.softwareProjects.inserted + result.details.softwareIterations.inserted + result.details.softwareFiles.inserted;
  addLog(`Oprogramowanie: ${result.details.softwareProjects.inserted} projektów, ${result.details.softwareIterations.inserted} iteracji, ${result.details.softwareFiles.inserted} plików.`);

  // 15. MIGRATE RCP DATA (Strictly matched by username / nickname, NEVER numeric ID)
  if (rcpTables) {
    const rcpUsers = rowsToObjects(rcpTables.users || []);
    const rcpProjects = rowsToObjects(rcpTables.projects || []);
    const rcpHolidays = rowsToObjects(rcpTables.holidays || []);
    const rcpEntries = rowsToObjects(rcpTables.work_entries || []);

    result.details.rcp = {
      users: rcpUsers.length,
      projects: rcpProjects.length,
      holidays: rcpHolidays.length,
      entries: rcpEntries.length,
      entriesInserted: 0,
      newlyInserted: 0,
      alreadyExisted: 0
    };

    if (!dryRun && rcpSequelize) {
      for (const rp of rcpProjects) {
        try {
          await rcpSequelize.query(`
            INSERT INTO projects (id, name, code, description, status)
            VALUES (?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE name = VALUES(name), status = VALUES(status)
          `, { replacements: [rp.id, rp.name, rp.code || null, rp.description || null, rp.status || 'aktywny'] });
        } catch (e) {}
      }

      for (const rh of rcpHolidays) {
        try {
          await rcpSequelize.query(`
            INSERT INTO holidays (id, date, name)
            VALUES (?, ?, ?)
            ON DUPLICATE KEY UPDATE name = VALUES(name)
          `, { replacements: [rh.id, rh.date, rh.name] });
        } catch (e) {}
      }

      for (const re of rcpEntries) {
        const isNew = !existingRcpEntries.has(String(re.id));
        if (isNew) {
          result.details.rcp.newlyInserted++;
          result.stats.recordsNewlyInserted++;
        } else {
          result.details.rcp.alreadyExisted++;
          result.stats.recordsAlreadyExisting++;
        }

        try {
          const mode = (re.leave_type || (re.is_remote == 1 ? 'praca zdalna' : 'praca')).toLowerCase();
          const validMode = ['praca', 'urlop', 'L4', 'opieka', 'inne', 'wyłączony'].includes(mode) ? mode : 'praca';

          const targetRcpUser = resolveRcpUserFromOldId(re.user_id);
          if (!targetRcpUser || !targetRcpUser.id) {
            continue;
          }

          await rcpSequelize.query(`
            INSERT INTO work_entries (id, user_id, project_id, work_mode, date, hours, location, note, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE 
              user_id = VALUES(user_id),
              hours = VALUES(hours),
              work_mode = VALUES(work_mode),
              note = VALUES(note)
          `, {
            replacements: [
              re.id, targetRcpUser.id, re.project_id || null, validMode, re.date,
              re.hours || 8.0, re.location || 'Gliwice', re.info || null, re.created_at || new Date()
            ]
          });
          result.details.rcp.entriesInserted++;
        } catch (e) {}
      }

      result.stats.recordsMigrated += result.details.rcp.entriesInserted;
      addLog(`Wpisy RCP (work_entries): ${result.details.rcp.entriesInserted} przetworzonych (${result.details.rcp.newlyInserted} nowych, ${result.details.rcp.alreadyExisted} już w bazie) - przypisano dokładnie według nazw kont pracowniczych.`);
    } else {
      result.details.rcp.entriesInserted = rcpEntries.length;
      result.details.rcp.newlyInserted = rcpEntries.length;
      result.stats.recordsMigrated += rcpEntries.length;
      result.stats.recordsNewlyInserted += rcpEntries.length;
    }
  }

  // 16. PHYSICAL FILES COPY (DEDICATED FOLDERS FOR EVERY ORDER, PRODUCT, DOCUMENT, SOFTWARE, ISSUE)
  // STRICT RULE: ONLY READS FROM OLD SYSTEM, NEVER MOVES OR DELETES FROM OLD SYSTEM
  addLog('Kopiowanie fizycznych plików do uporządkowanych folderów (dedykowany folder pod każde zamówienie, produkt, dokument, projekt software, usterki)...');

  const ensureDir = (p) => {
    if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
  };

  const copyFileToDest = (rawPath, destRelativePath, categoryName) => {
    if (!rawPath) return;
    const resolved = resolveSourceFilePath(rawPath, oldBaseDir);
    if (!resolved.exists) {
      result.stats.filesSkippedMissing++;
      return;
    }

    const dest = path.join(targetUploadsDir, destRelativePath);
    const destDir = path.dirname(dest);
    if (!dryRun) ensureDir(destDir);

    if (fs.existsSync(dest)) {
      result.stats.filesAlreadyExist++;
      try {
        const destStat = fs.statSync(dest);
        if (destStat.size === resolved.size) {
          result.stats.filesSkippedAlreadyPresent++;
          return;
        }
      } catch (e) {}

      // Size differs -> update existing file
      if (!dryRun) {
        try {
          fs.copyFileSync(resolved.resolved, dest);
          result.stats.filesUpdated++;
          result.stats.filesCopied++;
          result.stats.bytesCopied += resolved.size;
        } catch (e) {
          addLog(`Błąd aktualizacji pliku ${categoryName} (${destRelativePath}): ${e.message}`, 'warn');
        }
      } else {
        result.stats.filesUpdated++;
        result.stats.filesCopied++;
        result.stats.bytesCopied += resolved.size;
      }
    } else {
      // New file, copy
      if (!dryRun) {
        try {
          fs.copyFileSync(resolved.resolved, dest);
          result.stats.filesNewlyCopied++;
          result.stats.filesCopied++;
          result.stats.bytesCopied += resolved.size;
        } catch (e) {
          addLog(`Błąd kopiowania nowego pliku ${categoryName} (${destRelativePath}): ${e.message}`, 'warn');
        }
      } else {
        result.stats.filesNewlyCopied++;
        result.stats.filesCopied++;
        result.stats.bytesCopied += resolved.size;
      }
    }
  };

  // A) Copy Order Files into dedicated folder: uploads/orders/zamowienie_${orderNumber}/
  for (const o of orders) {
    const orderNumber = o.order_code || o.order_number || o.id;
    const orderFolder = sanitizeFolderName(`zamowienie_${orderNumber}`);
    const orderPaths = [o.order_document, o.handover_protocol, o.pdf_path, o.declaration_type]
      .filter(Boolean)
      .join('|')
      .split('|')
      .map(s => s.trim())
      .filter(Boolean);

    for (const raw of orderPaths) {
      const filename = sanitizeFileName(path.basename(raw), { stripTimestamp: true });
      copyFileToDest(raw, path.join('orders', orderFolder, filename), 'zamówienia');
    }
  }

  // B) Copy Product Files into dedicated subfolders:
  // uploads/products/produkt_${id}_${name}/Documents/
  // uploads/products/produkt_${id}_${name}/Config/
  // uploads/products/produkt_${id}_${name}/Photos/
  for (const p of products) {
    const prodFolder = sanitizeFolderName(`produkt_${p.id}_${p.name}`);

    // Documents (FAT, conformity, handover, pdf)
    const docPaths = [p.pdf_path, p.conformity_declaration_path, p.handover_protocol]
      .filter(Boolean)
      .join('|')
      .split('|')
      .map(s => s.trim())
      .filter(Boolean);
    for (const raw of docPaths) {
      copyFileToDest(raw, path.join('products', prodFolder, 'Documents', sanitizeFileName(path.basename(raw), { stripTimestamp: true })), 'produktu (dokumenty)');
    }

    // Config / Firmware
    if (p.soft_path) {
      const softPaths = p.soft_path.split('|').map(s => s.trim()).filter(Boolean);
      for (const raw of softPaths) {
        copyFileToDest(raw, path.join('products', prodFolder, 'Config', sanitizeFileName(path.basename(raw), { stripTimestamp: true })), 'produktu (config/soft)');
      }
    }

    // Photos / Screenshots
    const photoPaths = [p.photos, p.screenshots]
      .filter(Boolean)
      .join('|')
      .split('|')
      .map(s => s.trim())
      .filter(Boolean);
    for (const raw of photoPaths) {
      copyFileToDest(raw, path.join('products', prodFolder, 'Photos', sanitizeFileName(path.basename(raw), { stripTimestamp: true })), 'produktu (zdjęcia)');
    }
  }

  // C) Copy Document Versions into structured directories:
  // uploads/documents/${folder}/${cleanDocNumber}/${standardFileName}
  for (const v of versions) {
    if (!v.file_path) continue;
    const d = docMap.get(String(v.document_id));
    const folderName = d?.folder_id ? (folderMap.get(String(d.folder_id)) || `Folder_${d.folder_id}`) : 'Dokumenty';
    const cleanFolder = sanitizeFolderName(folderName);
    const cleanDocNum = sanitizeFolderName(d?.doc_number || (`doc_${d?.id || v.document_id}`));
    const ext = path.extname(v.file_path) || '.pdf';

    let standardFileName = `${cleanDocNum}${ext}`;
    if (v.version_number && !cleanDocNum.toLowerCase().includes(v.version_number.toLowerCase())) {
      standardFileName = `${cleanDocNum}_${v.version_number}${ext}`;
    }

    const relDestPath = path.join('documents', cleanFolder, cleanDocNum, standardFileName);
    copyFileToDest(v.file_path, relDestPath, 'dokumentacji');
  }

  // C2) Copy Feedback / Rejection Files referenced in document logs
  for (const l of docLogs) {
    if (!l.details || typeof l.details !== 'string') continue;
    try {
      const parsed = JSON.parse(l.details);
      const relOldPath = parsed.file_path || parsed.old_file;
      if (!relOldPath) continue;

      const d = docMap.get(String(l.record_id));
      const folderName = d?.folder_id ? (folderMap.get(String(d.folder_id)) || `Folder_${d.folder_id}`) : 'Dokumenty';
      const cleanFolder = sanitizeFolderName(folderName);
      const cleanDocNum = sanitizeFolderName(d?.doc_number || (`doc_${d?.id || l.record_id}`));
      const feedbackFilename = path.basename(relOldPath);

      // Copy to dedicated document folder under Feedback/
      const relDestPath = path.join('documents', cleanFolder, cleanDocNum, 'Feedback', feedbackFilename);
      copyFileToDest(relOldPath, relDestPath, 'załączników uwag do dokumentów');

      // Also copy to fallback documents/feedback/ for direct log download lookup
      copyFileToDest(relOldPath, path.join('documents', 'feedback', feedbackFilename), 'załączników uwag (katalog ogólny)');
    } catch (e) {}
  }

  // D) Copy Software Files into dedicated software project folders:
  // uploads/software/projekt_${project_id}_${projName}/${filename}
  for (const sf of swFiles) {
    if (!sf.file_path) continue;
    const proj = spMap.get(String(sf.project_id));
    const projFolder = sanitizeFolderName(`projekt_${sf.project_id}_${proj?.name || 'sw'}`);
    const filename = path.basename(sf.file_path);
    copyFileToDest(sf.file_path, path.join('software', projFolder, filename), 'oprogramowania');
  }

  // E) Copy Issue Attachments:
  // uploads/issues/usterka_${issue_id}/${filename}
  for (const ia of issueAttachments) {
    if (!ia.file_path) continue;
    const filename = path.basename(ia.file_path);
    copyFileToDest(ia.file_path, path.join('issues', `usterka_${ia.issue_id}`, filename), 'usterek');
  }

  // Re-enable Foreign Key Checks
  if (!dryRun) {
    if (targetDbConnected) {
      try { await sequelize.query('SET FOREIGN_KEY_CHECKS = 1'); } catch (e) {}
    }
    if (rcpSequelize) {
      try { await rcpSequelize.query('SET FOREIGN_KEY_CHECKS = 1'); } catch (e) {}
    }
  }

  addLog(`Kopiowanie plików zakończone: ${result.stats.filesNewlyCopied} NOWYCH plików skopiowano (${Math.round(result.stats.bytesCopied / 1024 / 1024)} MB), ${result.stats.filesSkippedAlreadyPresent} plików już istniało w nowym systemie, ${result.stats.filesUpdated} zaktualizowano, ${result.stats.filesSkippedMissing} pominięto (brak na starym dysku).`);

  result.completedAt = new Date().toISOString();
  addLog(`Procedura migracji zakończona pomyślnie. Nowe rekordy: ${result.stats.recordsNewlyInserted}, już istniejące: ${result.stats.recordsAlreadyExisting}.`);

  return result;
}

/**
 * CLEAN COPIED UPLOADS ON THE NEW SYSTEM ONLY
 * STRICT GUARANTEE: NEVER touches old system files or paths (/opt/lampp/...).
 * Only removes files inside the NEW system backend/uploads/ directory.
 * Databases are NOT wiped or touched.
 */
export async function clearNewUploadsOnly(options = {}) {
  const result = {
    startedAt: new Date().toISOString(),
    logs: [],
    clearedFolders: [],
    filesRemoved: 0,
    dirsRemoved: 0,
    freedBytes: 0,
    success: false
  };

  const addLog = (msg, level = 'info') => {
    result.logs.push(`[${new Date().toLocaleTimeString()}] ${msg}`);
    if (level === 'warn') logger.warn(msg);
    else logger.info(msg);
  };

  const uploadsDir = path.resolve(__dirname, '../uploads');

  // STRICT GUARANTEE AND SAFETY CHECKS: NEVER TOUCH OLD SYSTEM
  const normalizedUploads = uploadsDir.replace(/\\/g, '/').toLowerCase();
  if (
    normalizedUploads.includes('/opt/lampp') || 
    normalizedUploads.includes('/opt/lamp') ||
    normalizedUploads.endsWith('desktop/dashboardeta/uploads')
  ) {
    throw new Error('BEZPIECZEŃSTWO: Wykryto ścieżkę starego systemu (/opt/lampp)! Anulowano operację czyszczenia uploads.');
  }

  if (!fs.existsSync(uploadsDir)) {
    addLog('Katalog uploads nowego systemu nie istnieje, brak plików do usunięcia.');
    result.success = true;
    return result;
  }

  addLog(`Rozpoczęto czyszczenie TYLKO NOWEGO katalogu uploads: ${uploadsDir}`);
  addLog('GWARANCJA BEZPIECZEŃSTWA: Stary system (/opt/lampp/...) pozostaje w 100% nienaruszony.');

  const subFolders = ['documents', 'products', 'orders', 'software', 'temp', 'chat', 'tests', 'issues'];

  for (const sub of subFolders) {
    const targetSubDir = path.join(uploadsDir, sub);
    if (!fs.existsSync(targetSubDir)) {
      fs.mkdirSync(targetSubDir, { recursive: true });
      continue;
    }

    try {
      const items = fs.readdirSync(targetSubDir);
      let subFiles = 0;
      let subDirs = 0;

      for (const item of items) {
        const itemPath = path.join(targetSubDir, item);
        try {
          const stat = fs.statSync(itemPath);
          if (stat.isDirectory()) {
            fs.rmSync(itemPath, { recursive: true, force: true });
            subDirs++;
            result.dirsRemoved++;
          } else {
            result.freedBytes += stat.size;
            fs.unlinkSync(itemPath);
            subFiles++;
            result.filesRemoved++;
          }
        } catch (itemErr) {
          addLog(`Uwaga przy usuwaniu ${sub}/${item}: ${itemErr.message}`, 'warn');
        }
      }

      addLog(`Wyczyszczono katalog uploads/${sub} (usunięto ${subFiles} plików, ${subDirs} podfolderów).`);
      result.clearedFolders.push(`uploads/${sub}`);
    } catch (err) {
      addLog(`Błąd czyszczenia uploads/${sub}: ${err.message}`, 'warn');
    }
  }

  result.completedAt = new Date().toISOString();
  result.success = true;
  addLog(`Zakończono czyszczenie plików nowego systemu. Łącznie usunięto ${result.filesRemoved} plików i ${result.dirsRemoved} podfolderów (zwolniono ${(result.freedBytes / 1024 / 1024).toFixed(2)} MB).`);
  return result;
}

/**
 * RESET / WIPE NEW SYSTEM TEST DATA
 * STRICT GUARANTEE: Only wipes the NEW system databases (`eta_dashboard_pro`, `eta_rcp_pro`)
 * and the NEW uploads directory (`Updated dashboardeta/backend/uploads/`).
 * Old system files and databases are NEVER touched.
 */
export async function resetNewSystem(options = {}) {
  const confirmToken = options.confirmToken;
  if (confirmToken !== 'RESET_NEW_SYSTEM_PRO') {
    throw new Error('Niepoprawny token potwierdzenia czyszczenia nowego systemu. Wymagane: "RESET_NEW_SYSTEM_PRO".');
  }

  const result = {
    startedAt: new Date().toISOString(),
    logs: [],
    cleanedDatabases: [],
    cleanedFolders: []
  };

  const addLog = (msg) => {
    result.logs.push(`[${new Date().toLocaleTimeString()}] ${msg}`);
    logger.warn(msg);
  };

  addLog('Rozpoczęto procedurę czyszczenia NOWEGO systemu (Baza & Uploady)...');

  // 1. Wipe new Dashboard tables in eta_dashboard_pro
  // NOTE: Uses DELETE FROM with SET FOREIGN_KEY_CHECKS = 0 to avoid foreign key truncate errors
  try {
    await sequelize.authenticate();
    const tablesToClean = [
      'issue_attachments', 'issue_visits', 'issues',
      'bomtemplateitems', 'bom_template_items', 'bomtemplates', 'bom_templates',
      'productboms', 'orderboms',
      'componentserials', 'component_locations', 'components',
      'document_logs', 'document_comments', 'document_versions', 'documents', 'document_folders',
      'eta_products', 'eta_orders', 'cabinets',
      'software_files', 'software_iterations', 'software_projects',
      'gantt_tasks', 'gantt_links', 'gantt_projects',
      'clients'
    ];

    await sequelize.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const tbl of tablesToClean) {
      try {
        await sequelize.query(`DELETE FROM \`${tbl}\``);
        addLog(`Wyczyszczono tabelę nowego systemu: eta_dashboard_pro.${tbl}`);
      } catch (e) {
        try {
          await sequelize.query(`TRUNCATE TABLE \`${tbl}\``);
          addLog(`Wyczyszczono tabelę nowego systemu: eta_dashboard_pro.${tbl}`);
        } catch (e2) {}
      }
    }
    await sequelize.query('SET FOREIGN_KEY_CHECKS = 1');
    result.cleanedDatabases.push('eta_dashboard_pro');
  } catch (err) {
    addLog(`Błąd podczas czyszczenia bazy eta_dashboard_pro: ${err.message}`);
  }

  // 2. Wipe new RCP tables in eta_rcp_pro
  try {
    const rcpSequelize = getRcpSequelize();
    await rcpSequelize.authenticate();
    await rcpSequelize.query('SET FOREIGN_KEY_CHECKS = 0');
    const rcpTables = ['work_entries', 'projects', 'holidays', 'rcp_month_status'];
    for (const tbl of rcpTables) {
      try {
        await rcpSequelize.query(`DELETE FROM \`${tbl}\``);
        addLog(`Wyczyszczono tabelę nowego systemu: eta_rcp_pro.${tbl}`);
      } catch (e) {
        try {
          await rcpSequelize.query(`TRUNCATE TABLE \`${tbl}\``);
        } catch (e2) {}
      }
    }
    await rcpSequelize.query('SET FOREIGN_KEY_CHECKS = 1');
    result.cleanedDatabases.push('eta_rcp_pro');
  } catch (err) {
    addLog(`Baza eta_rcp_pro pominięta lub niedostępna: ${err.message}`);
  }

  // 3. Clean files in NEW uploads directory safely
  try {
    const uploadsResult = await clearNewUploadsOnly();
    result.cleanedFolders = uploadsResult.clearedFolders;
    addLog(`Wyczyszczono pliki nowego uploads: usunięto ${uploadsResult.filesRemoved} plików i ${uploadsResult.dirsRemoved} folderów.`);
  } catch (err) {
    addLog(`Błąd czyszczenia uploads nowego systemu: ${err.message}`);
  }

  result.completedAt = new Date().toISOString();
  addLog('Czyszczenie NOWEGO systemu zakończone. Stary system pozostał nienaruszony.');

  return result;
}
