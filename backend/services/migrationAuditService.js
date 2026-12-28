import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Determine default workspace and server paths
const isLinux = process.platform === 'linux';
const DEFAULT_WORKSPACE_DIR = isLinux
  ? '/var/www/dashboardeta'
  : path.resolve(__dirname, '../../..');

const DEFAULT_OLD_DASHBOARD_DIR = isLinux
  ? '/opt/lampp/htdocs/dashboardeta'
  : path.resolve(__dirname, '../../..');

const DEFAULT_OLD_RCP_DIR = isLinux
  ? '/opt/lampp/htdocs/rcp'
  : path.resolve(__dirname, '../../../rcp');

/**
 * Fast streaming SQL Dump Parser that extracts CREATE TABLE definitions and INSERT rows
 */
export async function parseSqlDump(filePath, requestedTables = null) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Plik zrzutu SQL nie istnieje: ${filePath}`);
  }

  const fileStream = fs.createReadStream(filePath, { encoding: 'utf8' });
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  const tables = {};
  let currentTable = null;
  let inCreateTable = false;

  for await (const line of rl) {
    const trimmed = line.trim();

    const createMatch = trimmed.match(/^CREATE TABLE [`"]([^`"]+)[`"]/i);
    if (createMatch) {
      currentTable = createMatch[1];
      const shouldCapture = !requestedTables || requestedTables.includes(currentTable);
      if (shouldCapture) {
        tables[currentTable] = { columns: [], rows: [] };
        inCreateTable = true;
      } else {
        inCreateTable = false;
      }
      continue;
    }

    if (inCreateTable) {
      if (trimmed.startsWith(') ENGINE') || trimmed.endsWith(';')) {
        inCreateTable = false;
        continue;
      }
      const colMatch = trimmed.match(/^[`"]([^`"]+)[`"]\s+([A-Za-z0-9_()]+)(.*)/);
      if (colMatch) {
        tables[currentTable].columns.push({
          name: colMatch[1],
          type: colMatch[2],
          raw: trimmed.replace(/,$/, '')
        });
      }
    }

    if (trimmed.startsWith('INSERT INTO')) {
      const insMatch = trimmed.match(/^INSERT INTO [`"]([^`"]+)[`"]/i);
      if (insMatch) {
        const tbl = insMatch[1];
        if (tables[tbl]) {
          const valPart = trimmed.substring(trimmed.indexOf('VALUES') + 6);
          const tuples = extractTuples(valPart);
          for (const t of tuples) {
            tables[tbl].rows.push(t);
          }
        }
      }
    }
  }

  return tables;
}

/**
 * Tuple extraction from SQL INSERT string
 */
function extractTuples(str) {
  const results = [];
  let inParen = false;
  let inQuote = false;
  let quoteChar = '';
  let isEscaped = false;
  let current = '';

  for (let i = 0; i < str.length; i++) {
    const char = str[i];

    if (isEscaped) {
      current += char;
      isEscaped = false;
      continue;
    }

    if (char === '\\') {
      current += char;
      isEscaped = true;
      continue;
    }

    if (inQuote) {
      current += char;
      if (char === quoteChar) inQuote = false;
      continue;
    }

    if (char === "'" || char === '"') {
      inQuote = true;
      quoteChar = char;
      current += char;
      continue;
    }

    if (char === '(' && !inParen) {
      inParen = true;
      current = '';
      continue;
    }

    if (char === ')' && inParen) {
      inParen = false;
      results.push(parseTupleValues(current));
      current = '';
      continue;
    }

    if (inParen) {
      current += char;
    }
  }

  return results;
}

function parseTupleValues(content) {
  const values = [];
  let inQuote = false;
  let quoteChar = '';
  let isEscaped = false;
  let curVal = '';

  for (let i = 0; i < content.length; i++) {
    const c = content[i];

    if (isEscaped) {
      curVal += c;
      isEscaped = false;
      continue;
    }

    if (c === '\\') {
      isEscaped = true;
      continue;
    }

    if (inQuote) {
      if (c === quoteChar) inQuote = false;
      else curVal += c;
      continue;
    }

    if (c === "'" || c === '"') {
      inQuote = true;
      quoteChar = c;
      continue;
    }

    if (c === ',') {
      values.push(cleanVal(curVal));
      curVal = '';
      continue;
    }

    curVal += c;
  }
  values.push(cleanVal(curVal));
  return values;
}

function cleanVal(v) {
  let trimmed = v.trim();
  if (trimmed === 'NULL' || trimmed === 'null') return null;
  if ((trimmed.startsWith("'") && trimmed.endsWith("'")) || (trimmed.startsWith('"') && trimmed.endsWith('"'))) {
    trimmed = trimmed.substring(1, trimmed.length - 1);
  }
  return trimmed.replace(/\\'/g, "'").replace(/\\"/g, '"');
}

export function rowsToObjects(tableData) {
  if (!tableData || !tableData.columns || !tableData.rows) return [];
  const colNames = tableData.columns.map(c => (typeof c === 'string' ? c : c.name));
  return tableData.rows.map(row => {
    const obj = {};
    colNames.forEach((col, idx) => {
      obj[col] = row[idx] !== undefined ? row[idx] : null;
    });
    return obj;
  });
}

function scanDirRecursive(dirPath, baseDir = dirPath) {
  const results = [];
  if (!fs.existsSync(dirPath)) return results;

  try {
    const items = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const item of items) {
      const full = path.join(dirPath, item.name);
      if (item.isDirectory()) {
        results.push(...scanDirRecursive(full, baseDir));
      } else if (item.isFile()) {
        const stats = fs.statSync(full);
        results.push({
          fullPath: full,
          relativePath: path.relative(baseDir, full).replace(/\\/g, '/'),
          name: item.name,
          size: stats.size,
          mtime: stats.mtime
        });
      }
    }
  } catch (err) {
    console.error(`Error scanning directory ${dirPath}:`, err.message);
  }

  return results;
}

/**
 * Normalizes string for fuzzy file matching (diacritics, underscores, normalization)
 */
export function normalizeFuzzy(str) {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/gi, 'l')
    .replace(/[_ \-\.]+/g, '_')
    .toLowerCase();
}

/**
 * Case-insensitive, diacritic-insensitive path resolver for Linux environments
 */
export function resolveCaseInsensitive(baseDir, relativePath) {
  if (!baseDir || !fs.existsSync(baseDir)) return path.join(baseDir || '', relativePath || '');
  const parts = (relativePath || '').split(/[\/\\]+/).filter(Boolean);
  let current = baseDir;
  for (const part of parts) {
    if (!fs.existsSync(current)) return path.join(baseDir, relativePath);
    try {
      const entries = fs.readdirSync(current);
      // 1. Exact match
      let match = entries.find(e => e === part);
      // 2. Case-insensitive
      if (!match) match = entries.find(e => e.toLowerCase() === part.toLowerCase());
      // 3. Unicode NFC normalized
      if (!match) match = entries.find(e => e.normalize('NFC').toLowerCase() === part.normalize('NFC').toLowerCase());
      // 4. Diacritic-stripped fuzzy match (e.g. NowySącz vs NowySacz, moduł vs modul / modu__)
      if (!match) {
        const fuzzyPart = normalizeFuzzy(part);
        match = entries.find(e => normalizeFuzzy(e) === fuzzyPart);
      }
      // 5. Partial match for files with hash/suffix
      if (!match && part.includes('.')) {
        const base = path.parse(part).name;
        const ext = path.parse(part).ext.toLowerCase();
        match = entries.find(e => e.toLowerCase().endsWith(ext) && (e.toLowerCase().includes(base.toLowerCase()) || base.toLowerCase().includes(e.toLowerCase())));
      }

      if (match) {
        current = path.join(current, match);
      } else {
        current = path.join(current, part);
      }
    } catch (e) {
      current = path.join(current, part);
    }
  }
  return current;
}

/**
 * Searches for an SQL dump file across common server and local directories
 */
export function findSqlDump(preferredPath, fallbackDirs = [], searchKeywords = ['dashboard', 'eta']) {
  if (preferredPath && fs.existsSync(preferredPath)) {
    try {
      if (fs.statSync(preferredPath).isFile()) return preferredPath;
    } catch (e) {}
  }
  for (const dir of fallbackDirs) {
    if (!dir || !fs.existsSync(dir)) continue;
    try {
      const files = fs.readdirSync(dir);
      const match = files.find(f => f.endsWith('.sql') && searchKeywords.some(kw => f.toLowerCase().includes(kw)));
      if (match) return path.join(dir, match);
      const anySql = files.find(f => f.endsWith('.sql'));
      if (anySql) return path.join(dir, anySql);
    } catch (e) {}
  }
  return preferredPath;
}

/**
 * Normalizes file path stored in database into an absolute path on current system
 * Handles Linux case-sensitivity, diacritics (NowySącz vs NowySacz), Archive subfolders, and relative uploads
 */
export function resolveSourceFilePath(rawPath, sourceBaseDir) {
  if (!rawPath) return { resolved: '', exists: false, size: 0 };
  let clean = rawPath.trim();
  if (!clean) return { resolved: '', exists: false, size: 0 };

  // Strip prefixes like /dashboardeta/, ../, ./
  clean = clean.replace(/^\/?dashboardeta\//i, '').replace(/^\.\.\//, '').replace(/^\.\//, '').replace(/^\//, '');

  const candidatePaths = [
    // 1. Direct path inside sourceBaseDir
    path.resolve(sourceBaseDir, clean),
    // 2. Case and diacritic insensitive
    resolveCaseInsensitive(sourceBaseDir, clean),
    // 3. Parent directory checks (e.g. /opt/lampp/htdocs/ instead of /opt/lampp/htdocs/dashboardeta/)
    path.resolve(path.dirname(sourceBaseDir), clean),
    resolveCaseInsensitive(path.dirname(sourceBaseDir), clean)
  ];

  // 4. Documents specific paths and Archive subfolder fallback
  if (clean.toLowerCase().includes('documents')) {
    const sub = clean.replace(/^documents[\/\\]/i, '');
    candidatePaths.push(
      resolveCaseInsensitive(path.join(sourceBaseDir, 'Documents'), sub),
      resolveCaseInsensitive(path.join(sourceBaseDir, 'documents'), sub),
      resolveCaseInsensitive(path.join(path.dirname(sourceBaseDir), 'Documents'), sub)
    );

    // Archive fallback: if path has /Archive/, also try without /Archive/, or vice versa
    if (sub.includes('/Archive/') || sub.includes('\\Archive\\')) {
      const withoutArchive = sub.replace(/[\/\\]Archive[\/\\]/i, '/');
      candidatePaths.push(
        resolveCaseInsensitive(path.join(sourceBaseDir, 'Documents'), withoutArchive),
        resolveCaseInsensitive(sourceBaseDir, withoutArchive)
      );
    } else {
      const dirName = path.dirname(sub);
      const baseName = path.basename(sub);
      const withArchive = path.join(dirName, 'Archive', baseName);
      candidatePaths.push(
        resolveCaseInsensitive(path.join(sourceBaseDir, 'Documents'), withArchive),
        resolveCaseInsensitive(sourceBaseDir, withArchive)
      );
    }
  }

  // 5. Uploads / Orders / Products specific paths
  if (clean.toLowerCase().includes('uploads')) {
    const sub = clean.replace(/^uploads[\/\\]/i, '');
    candidatePaths.push(
      resolveCaseInsensitive(path.join(sourceBaseDir, 'uploads'), sub),
      resolveCaseInsensitive(path.join(path.dirname(sourceBaseDir), 'uploads'), sub),
      resolveCaseInsensitive(path.join(sourceBaseDir, 'Uploads'), sub)
    );
  }

  for (const p of candidatePaths) {
    if (p && fs.existsSync(p)) {
      try {
        const stats = fs.statSync(p);
        if (stats.isFile()) {
          return { resolved: p, exists: true, size: stats.size };
        }
      } catch (e) {}
    }
  }

  return { resolved: path.resolve(sourceBaseDir, clean), exists: false, size: 0 };
}

/**
 * MAIN AUDIT RUNNER
 */
export async function runCompleteMigrationAudit(options = {}) {
  const workspaceDir = options.workspaceDir || DEFAULT_WORKSPACE_DIR;
  const oldBaseDir = options.oldBaseDir || DEFAULT_OLD_DASHBOARD_DIR;

  // Auto-discover SQL dumps across standard Linux & Windows locations
  const dashDumpPath = findSqlDump(
    options.dashDumpPath || path.join(oldBaseDir, 'eta_dashboard_backup.sql'),
    [
      oldBaseDir,
      path.join(oldBaseDir, '..'),
      workspaceDir,
      path.join(workspaceDir, 'backend'),
      '/opt/lampp/htdocs/dashboardeta',
      '/var/www/dashboardeta',
      '/home/jk_dev'
    ],
    ['dashboard', 'eta', 'backup']
  );

  const rcpDumpPath = findSqlDump(
    options.rcpDumpPath || path.join(oldBaseDir, 'rcp', 'rcp_2026-09-08_00-00.sql'),
    [
      path.join(oldBaseDir, 'rcp'),
      '/opt/lampp/htdocs/rcp',
      '/opt/lampp/htdocs/dashboardeta/rcp',
      oldBaseDir,
      workspaceDir,
      '/var/www/dashboardeta/rcp',
      '/home/jk_dev'
    ],
    ['rcp']
  );

  const docsDir = resolveCaseInsensitive(oldBaseDir, options.docsDir || 'Documents');
  const uploadsDir = resolveCaseInsensitive(oldBaseDir, options.uploadsDir || 'uploads');
  const softwareDir = resolveCaseInsensitive(oldBaseDir, options.softwareDir || 'Software');

  const report = {
    timestamp: new Date().toISOString(),
    config: {
      workspaceDir,
      oldBaseDir,
      dashDumpPath: fs.existsSync(dashDumpPath) ? dashDumpPath : 'BRAK PLIKU',
      rcpDumpPath: fs.existsSync(rcpDumpPath) ? rcpDumpPath : 'BRAK PLIKU',
      docsDir: fs.existsSync(docsDir) ? docsDir : 'BRAK FOLDERU',
      uploadsDir: fs.existsSync(uploadsDir) ? uploadsDir : 'BRAK FOLDERU',
      softwareDir: fs.existsSync(softwareDir) ? softwareDir : 'BRAK FOLDERU',
      isLinux
    },
    summary: {
      totalEntitiesChecked: 0,
      totalTransferrable: 0,
      totalBlocked: 0,
      totalWarnings: 0,
      healthScorePercent: 100,
      referencedFilesTotal: 0,
      referencedFilesOnDisk: 0,
      referencedFilesMissing: 0,
    },
    dashboard: {
      status: 'success',
      entities: {},
      blockers: [],
      warnings: [],
      stats: { total: 0, ready: 0, blocked: 0, warnings: 0 }
    },
    rcp: {
      status: 'success',
      entities: {},
      blockers: [],
      warnings: [],
      stats: { total: 0, ready: 0, blocked: 0, warnings: 0 }
    },
    documentsAndFiles: {
      status: 'success',
      folderHierarchy: [],
      documentsAudit: [],
      diskFiles: [],
      unmappedDiskFiles: [],
      stats: {
        totalFolders: 0,
        foldersReady: 0,
        foldersOrphaned: 0,
        totalDocuments: 0,
        docsWithAllFiles: 0,
        docsWithPartialFiles: 0,
        docsWithNoFiles: 0,
        totalVersions: 0,
        versionsWithFile: 0,
        versionsMissingFile: 0,
        diskFilesCount: 0,
        unmappedDiskFilesCount: 0,
      },
      blockers: [],
      warnings: [],
    },
    referencedFilesAudit: {
      total: 0,
      existsCount: 0,
      missingCount: 0,
      byCategory: {
        orders: { total: 0, exists: 0, missing: 0 },
        products: { total: 0, exists: 0, missing: 0 },
        documents: { total: 0, exists: 0, missing: 0 },
        software: { total: 0, exists: 0, missing: 0 },
      },
      allFiles: [],
      missingFilesOnly: []
    }
  };

  // Entity arrays scoped for whole audit report
  let users = [];
  let clients = [];
  let products = [];
  let orders = [];
  let components = [];
  let cabinets = [];
  let locations = [];
  let issues = [];
  let softwareProjects = [];
  let softwareFiles = [];
  let ganttTasks = [];
  let bomTemplates = [];
  let bomItems = [];
  let changeLogs = [];
  let folders = [];
  let documents = [];
  let versions = [];
  let rcpUsers = [];
  let rcpProjects = [];
  let rcpHolidays = [];
  let rcpEntries = [];

  // ==========================================
  // 1. AUDYT BAZY DANYCH ETA DASHBOARD
  // ==========================================
  let dashTables = {};
  try {
    dashTables = await parseSqlDump(dashDumpPath, [
      'users', 'clients', 'eta_products', 'orders', 'components',
      'warehouse_cabinets', 'warehouse_component_locations',
      'issues', 'issue_visits', 'software_projects', 'software_iterations', 'software_files',
      'gantt_projects', 'gantt_tasks', 'bom_templates', 'bom_template_items',
      'document_folders', 'documents', 'document_versions', 'change_logs',
      'logs', 'document_comments'
    ]);

    users = rowsToObjects(dashTables.users);
    clients = rowsToObjects(dashTables.clients);
    products = rowsToObjects(dashTables.eta_products);
    orders = rowsToObjects(dashTables.orders);
    components = rowsToObjects(dashTables.components);
    cabinets = rowsToObjects(dashTables.warehouse_cabinets);
    locations = rowsToObjects(dashTables.warehouse_component_locations);
    issues = rowsToObjects(dashTables.issues);
    softwareProjects = rowsToObjects(dashTables.software_projects);
    softwareFiles = rowsToObjects(dashTables.software_files);
    ganttTasks = rowsToObjects(dashTables.gantt_tasks);
    bomTemplates = rowsToObjects(dashTables.bom_templates);
    bomItems = rowsToObjects(dashTables.bom_template_items);
    changeLogs = rowsToObjects(dashTables.change_logs);

    const clientIds = new Set(clients.map(c => String(c.id)));
    const orderIds = new Set(orders.map(o => String(o.id)));
    const userIds = new Set(users.map(u => String(u.id)));
    const productIds = new Set(products.map(p => String(p.id)));
    const componentIds = new Set(components.map(c => String(c.id)));
    const cabinetIds = new Set(cabinets.map(c => String(c.id)));

    // --- USERS AUDIT ---
    const userAudit = { name: 'Użytkownicy (users)', total: users.length, ready: 0, blocked: 0, warnings: 0, items: [] };
    const seenUsernames = new Set();
    for (const u of users) {
      const issuesList = [];
      let isBlocked = false;
      if (!u.username) {
        issuesList.push({ type: 'BLOCKED', field: 'username', message: 'Brak nazwy użytkownika (username).' });
        isBlocked = true;
      } else if (seenUsernames.has(u.username.toLowerCase())) {
        issuesList.push({ type: 'BLOCKED', field: 'username', message: `Zduplikowana nazwa użytkownika w starej bazie: ${u.username}` });
        isBlocked = true;
      } else {
        seenUsernames.add(u.username.toLowerCase());
      }
      if (!u.password_hash) {
        issuesList.push({ type: 'BLOCKED', field: 'password_hash', message: 'Brak hasha hasła.' });
        isBlocked = true;
      }
      if (!u.email) {
        issuesList.push({ type: 'WARNING', field: 'email', message: 'Brak adresu e-mail.' });
      }

      if (isBlocked) {
        userAudit.blocked++;
        report.dashboard.blockers.push({
          entity: 'users',
          id: u.id,
          name: u.username || `User #${u.id}`,
          reason: issuesList.filter(i => i.type === 'BLOCKED').map(i => i.message).join(' | ')
        });
      } else {
        userAudit.ready++;
      }
      if (issuesList.some(i => i.type === 'WARNING')) userAudit.warnings++;

      userAudit.items.push({
        id: u.id,
        identifier: u.username,
        secondary: u.full_name || u.email,
        status: isBlocked ? 'BLOCKED' : 'READY',
        issues: issuesList,
        targetMapping: 'users (nowa tabela z uprawnieniami JSON)'
      });
    }
    report.dashboard.entities.users = userAudit;

    // --- CLIENTS AUDIT ---
    const clientAudit = { name: 'Klienci (clients)', total: clients.length, ready: 0, blocked: 0, warnings: 0, items: [] };
    for (const c of clients) {
      clientAudit.ready++;
      clientAudit.items.push({
        id: c.id,
        identifier: c.name,
        secondary: c.city ? `${c.city}, NIP: ${c.nip || '-'}` : `NIP: ${c.nip || '-'}`,
        status: 'READY',
        issues: [],
        targetMapping: 'clients'
      });
    }
    report.dashboard.entities.clients = clientAudit;

    // --- ORDERS AUDIT ---
    const orderAudit = { name: 'Zamówienia (orders -> eta_orders)', total: orders.length, ready: 0, blocked: 0, warnings: 0, items: [] };
    for (const o of orders) {
      const issuesList = [];
      const orderCode = o.order_code || o.order_name || `Zamówienie #${o.id}`;

      if (o.client_id && !clientIds.has(String(o.client_id))) {
        issuesList.push({ type: 'WARNING', field: 'client_id', message: `Nieistniejący klient (client_id: ${o.client_id}). Klucz zostanie ustawiony na NULL.` });
      }
      if (o.user_id && !userIds.has(String(o.user_id))) {
        issuesList.push({ type: 'WARNING', field: 'user_id', message: `Nieistniejący autor (user_id: ${o.user_id}). Klucz zostanie ustawiony na NULL.` });
      }

      orderAudit.ready++;
      if (issuesList.length > 0) orderAudit.warnings++;

      orderAudit.items.push({
        id: o.id,
        identifier: orderCode,
        secondary: `Data: ${o.order_date || '-'}, Nr faktury: ${o.invoice_number || '-'}`,
        status: 'READY',
        issues: issuesList,
        targetMapping: 'eta_orders (mapowanie: order_code->order_number, configure->configuration)'
      });
    }
    report.dashboard.entities.orders = orderAudit;

    // --- PRODUCTS AUDIT ---
    const productAudit = { name: 'Produkty (eta_products)', total: products.length, ready: 0, blocked: 0, warnings: 0, items: [] };
    for (const p of products) {
      const issuesList = [];
      let isBlocked = !p.name;
      if (isBlocked) {
        issuesList.push({ type: 'BLOCKED', field: 'name', message: 'Brak nazwy produktu.' });
        productAudit.blocked++;
      } else {
        productAudit.ready++;
      }
      if (p.order_id && !orderIds.has(String(p.order_id))) {
        issuesList.push({ type: 'WARNING', field: 'order_id', message: `Powiązane zamówienie nie istnieje (order_id: ${p.order_id}). Pole zostanie ustawione na NULL.` });
      }
      if (p.client_id && !clientIds.has(String(p.client_id))) {
        issuesList.push({ type: 'WARNING', field: 'client_id', message: `Powiązany klient nie istnieje (client_id: ${p.client_id}). Pole zostanie ustawione na NULL.` });
      }
      if (issuesList.some(i => i.type === 'WARNING')) productAudit.warnings++;

      productAudit.items.push({
        id: p.id,
        identifier: p.name,
        secondary: `SN: ${p.serial_number || '-'}, Zamówienie: ${p.order_number || p.order_id || '-'}`,
        status: isBlocked ? 'BLOCKED' : 'READY',
        issues: issuesList,
        targetMapping: 'eta_products'
      });
    }
    report.dashboard.entities.products = productAudit;

    // --- COMPONENTS AUDIT ---
    const componentAudit = { name: 'Komponenty (components)', total: components.length, ready: 0, blocked: 0, warnings: 0, items: [] };
    for (const c of components) {
      componentAudit.ready++;
      componentAudit.items.push({
        id: c.id,
        identifier: c.name,
        secondary: `Indeks: ${c.component_index || '-'}, Stan: ${c.stock || 0} ${c.unit || 'szt.'}`,
        status: 'READY',
        issues: [],
        targetMapping: 'components'
      });
    }
    report.dashboard.entities.components = componentAudit;

    // --- WAREHOUSE & LOCATIONS ---
    const warehouseAudit = {
      name: 'Magazyn & Lokalizacje (warehouse_cabinets -> cabinets, locations)',
      total: cabinets.length + locations.length,
      ready: 0,
      blocked: 0,
      warnings: 0,
      items: []
    };
    for (const cab of cabinets) {
      warehouseAudit.ready++;
      warehouseAudit.items.push({
        id: cab.id,
        identifier: `Szafa: ${cab.name || '#' + cab.id}`,
        secondary: `${cab.rows || 5} rzędów x ${cab.columns || 5} kolumn`,
        status: 'READY',
        issues: [],
        targetMapping: 'cabinets'
      });
    }
    for (const loc of locations) {
      const isOrphan = (loc.cabinet_id && !cabinetIds.has(String(loc.cabinet_id))) || (loc.component_id && !componentIds.has(String(loc.component_id)));
      if (isOrphan) warehouseAudit.blocked++;
      else warehouseAudit.ready++;
      warehouseAudit.items.push({
        id: loc.id,
        identifier: `Lokalizacja [Szafa ${loc.cabinet_id}, R:${loc.row_num || loc.row || 1}, K:${loc.col_num || loc.column || 1}]`,
        secondary: `Komponent ID: ${loc.component_id}, Ilość: ${loc.quantity || 0}`,
        status: isOrphan ? 'BLOCKED' : 'READY',
        issues: isOrphan ? [{ type: 'BLOCKED', message: 'Nieistniejący komponent lub szafa' }] : [],
        targetMapping: 'component_locations'
      });
    }
    report.dashboard.entities.warehouse = warehouseAudit;

    // --- ISSUES AUDIT (Usterki) ---
    const issueAudit = {
      name: 'Usterki i Zgłoszenia Serwisowe (issues, issue_visits)',
      total: issues.length,
      ready: issues.length,
      blocked: 0,
      warnings: 0,
      items: issues.map(iss => ({
        id: iss.id,
        identifier: iss.issue_number || `Usterka #${iss.id}`,
        secondary: `Status: ${iss.status || 'Nowe'}, Priorytet: ${iss.priority || 'Normalny'}, Produkt ID: ${iss.product_id}`,
        status: 'READY',
        issues: [],
        targetMapping: 'issues'
      }))
    };
    report.dashboard.entities.issues = issueAudit;

    // --- BOM TEMPLATES AUDIT (Szablony BOM) ---
    const bomAudit = {
      name: 'Szablony BOM (bom_templates, bom_template_items)',
      total: bomTemplates.length,
      ready: bomTemplates.length,
      blocked: 0,
      warnings: 0,
      items: bomTemplates.map(bt => ({
        id: bt.id,
        identifier: bt.name,
        secondary: `Kategoria: ${bt.product_category || 'Brak'}`,
        status: 'READY',
        issues: [],
        targetMapping: 'bomtemplates'
      }))
    };
    report.dashboard.entities.bomTemplates = bomAudit;

    // --- SOFTWARE & GANTT ---
    const miscAudit = {
      name: 'Oprogramowanie, Projekty Gantt & Changelog',
      total: softwareProjects.length + softwareFiles.length + ganttTasks.length + changeLogs.length,
      ready: softwareProjects.length + softwareFiles.length + ganttTasks.length + changeLogs.length,
      blocked: 0,
      warnings: 0,
      items: []
    };
    report.dashboard.entities.softwareAndMisc = miscAudit;

    // --- DOCUMENT LOGS & COMMENTS ---
    const allParsedLogs = rowsToObjects(dashTables.logs || []);
    const docLogsAudit = allParsedLogs.filter(l => l.table_name === 'documents');
    report.dashboard.entities.documentLogs = {
      name: 'Historia dokumentacji (document_logs)',
      total: docLogsAudit.length,
      ready: docLogsAudit.length,
      blocked: 0,
      warnings: 0,
      items: []
    };

    const docCommentsAudit = rowsToObjects(dashTables.document_comments || []);
    report.dashboard.entities.documentComments = {
      name: 'Komentarze dokumentacji (document_comments)',
      total: docCommentsAudit.length,
      ready: docCommentsAudit.length,
      blocked: 0,
      warnings: 0,
      items: []
    };

    // Stats
    let dTotal = 0, dReady = 0, dBlocked = 0, dWarn = 0;
    for (const ent of Object.values(report.dashboard.entities)) {
      dTotal += ent.total;
      dReady += ent.ready;
      dBlocked += ent.blocked;
      dWarn += ent.warnings;
    }
    report.dashboard.stats = { total: dTotal, ready: dReady, blocked: dBlocked, warnings: dWarn };

  } catch (err) {
    report.dashboard.status = 'error';
    report.dashboard.error = err.message;
  }

  // ==========================================
  // 2. AUDYT BAZY DANYCH RCP
  // ==========================================
  try {
    const rcpTables = await parseSqlDump(rcpDumpPath, [
      'users', 'work_entries', 'projects', 'holidays'
    ]);

    rcpUsers = rowsToObjects(rcpTables.users);
    rcpEntries = rowsToObjects(rcpTables.work_entries);
    rcpProjects = rowsToObjects(rcpTables.projects);
    rcpHolidays = rowsToObjects(rcpTables.holidays);

    const rcpUserIds = new Set(rcpUsers.map(u => String(u.ID || u.id)));
    const rcpProjectIds = new Set(rcpProjects.map(p => String(p.id)));

    // Users
    const rUsersAudit = { name: 'Pracownicy RCP (users)', total: rcpUsers.length, ready: rcpUsers.length, blocked: 0, warnings: 0, items: [] };
    for (const u of rcpUsers) {
      rUsersAudit.items.push({
        id: u.ID || u.id,
        identifier: ((u.name || '') + ' ' + (u.surname || '')).trim() || u.username,
        secondary: `Login: ${u.username}, Rola: ${u.role || 'user'}`,
        status: 'READY',
        issues: [],
        targetMapping: 'eta_rcp_pro.users'
      });
    }
    report.rcp.entities.users = rUsersAudit;

    // Projects
    const rProjectsAudit = { name: 'Projekty RCP (projects)', total: rcpProjects.length, ready: rcpProjects.length, blocked: 0, warnings: 0, items: [] };
    report.rcp.entities.projects = rProjectsAudit;

    // Holidays
    const rHolidaysAudit = { name: 'Święta i Dni Wolne (holidays)', total: rcpHolidays.length, ready: rcpHolidays.length, blocked: 0, warnings: 0, items: [] };
    report.rcp.entities.holidays = rHolidaysAudit;

    // Work Entries
    const rEntriesAudit = {
      name: 'Wpisy Czasu Pracy (work_entries)',
      total: rcpEntries.length,
      ready: 0,
      blocked: 0,
      warnings: 0,
      leaveTypeDistribution: {},
      invalidSamples: []
    };

    for (const e of rcpEntries) {
      const issuesList = [];
      let isBlocked = false;

      if (!e.user_id || !rcpUserIds.has(String(e.user_id))) {
        issuesList.push({ type: 'BLOCKED', message: `Nieistniejący pracownik (user_id: ${e.user_id}). Wpis wymaga utworzenia konta.` });
        isBlocked = true;
      }
      if (!e.date) {
        issuesList.push({ type: 'BLOCKED', message: `Brak daty wpisu.` });
        isBlocked = true;
      }
      if (e.project_id && !rcpProjectIds.has(String(e.project_id))) {
        issuesList.push({ type: 'WARNING', message: `Projekt #${e.project_id} nie istnieje w liście.` });
      }

      const mode = (e.leave_type || (e.is_remote == 1 ? 'praca zdalna' : 'praca')).toLowerCase();
      rEntriesAudit.leaveTypeDistribution[mode] = (rEntriesAudit.leaveTypeDistribution[mode] || 0) + 1;

      if (isBlocked) {
        rEntriesAudit.blocked++;
        if (rEntriesAudit.invalidSamples.length < 50) {
          rEntriesAudit.invalidSamples.push({
            id: e.id,
            user: e.username || `User #${e.user_id}`,
            date: e.date,
            hours: e.hours,
            reasons: issuesList.map(i => i.message)
          });
        }
        report.rcp.blockers.push({
          entity: 'work_entries',
          id: e.id,
          name: `Wpis #${e.id} (${e.username || 'user'}, ${e.date})`,
          reason: issuesList.map(i => i.message).join(' | ')
        });
      } else {
        rEntriesAudit.ready++;
      }
      if (issuesList.some(i => i.type === 'WARNING')) rEntriesAudit.warnings++;
    }
    report.rcp.entities.workEntries = rEntriesAudit;

    // Stats
    let rTotal = 0, rReady = 0, rBlocked = 0, rWarn = 0;
    for (const ent of Object.values(report.rcp.entities)) {
      rTotal += ent.total;
      rReady += ent.ready;
      rBlocked += ent.blocked;
      rWarn += ent.warnings;
    }
    report.rcp.stats = { total: rTotal, ready: rReady, blocked: rBlocked, warnings: rWarn };

  } catch (err) {
    report.rcp.status = 'error';
    report.rcp.error = err.message;
  }

  // =========================================================================
  // 3. WSZECHSTRONNY AUDYT WSZYSTKICH PLIKÓW POWIĄZANYCH W BAZIE (REFERENCED FILES)
  // =========================================================================
  try {
    const docTables = await parseSqlDump(dashDumpPath, [
      'document_folders', 'documents', 'document_versions', 'eta_products', 'orders', 'software_files'
    ]);
    folders = rowsToObjects(docTables.document_folders);
    documents = rowsToObjects(docTables.documents);
    versions = rowsToObjects(docTables.document_versions);
    const products = rowsToObjects(docTables.eta_products);
    const orders = rowsToObjects(docTables.orders);
    const softwareFiles = rowsToObjects(docTables.software_files);

    const folderMap = new Map();
    for (const f of folders) folderMap.set(String(f.id), f);

    function getFullFolderPath(folderId) {
      if (!folderId) return '/ (Katalog główny)';
      const parts = [];
      let cur = folderMap.get(String(folderId));
      let depth = 0;
      while (cur && depth < 10) {
        parts.unshift(cur.name);
        if (!cur.parent_id || cur.parent_id === cur.id) break;
        cur = folderMap.get(String(cur.parent_id));
        depth++;
      }
      return parts.join(' / ');
    }

    // Folders
    const folderHierarchy = [];
    let foldersReady = 0, foldersOrphaned = 0;
    for (const f of folders) {
      const isOrphan = f.parent_id && !folderMap.has(String(f.parent_id));
      if (isOrphan) foldersOrphaned++;
      else foldersReady++;
      folderHierarchy.push({
        id: f.id,
        name: f.name,
        parentId: f.parent_id,
        fullPath: getFullFolderPath(f.id),
        status: isOrphan ? 'ORPHANED_PARENT' : 'READY',
      });
    }

    // Master list of referenced files
    const allReferencedFiles = [];
    let fileRefCounter = 0;

    // A) Document Versions Files
    const docMap = new Map();
    for (const d of documents) docMap.set(String(d.id), d);

    for (const v of versions) {
      if (!v.file_path) continue;
      fileRefCounter++;
      const resolved = resolveSourceFilePath(v.file_path, oldBaseDir);
      const doc = docMap.get(String(v.document_id));
      const docName = doc ? `${doc.doc_number || ''} ${doc.title || ''}`.trim() : `Dokument #${v.document_id}`;
      const folderName = doc?.folder_id ? (folderMap.get(String(doc.folder_id))?.name || `Folder_${doc.folder_id}`) : 'Dokumenty';
      const cleanFolder = (folderName || 'Dokumenty').toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/gi, 'l').replace(/[^a-zA-Z0-9_\-\.]+/g, '_').replace(/^_+|_+$/g, '');
      const cleanDocNum = (doc?.doc_number || (`doc_${v.document_id}`)).toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/gi, 'l').replace(/[^a-zA-Z0-9_\-\.]+/g, '_').replace(/^_+|_+$/g, '');
      const ext = v.file_path ? (path.extname(v.file_path) || '.pdf') : '.pdf';
      let standardFileName = `${cleanDocNum}${ext}`;
      if (v.version_number && !cleanDocNum.toLowerCase().includes(v.version_number.toLowerCase())) {
        standardFileName = `${cleanDocNum}_${v.version_number}${ext}`;
      }
      const targetPath = `uploads/documents/${cleanFolder}/${cleanDocNum}/${standardFileName}`;

      const item = {
        refId: fileRefCounter,
        category: 'documents',
        categoryLabel: 'Dokumentacja',
        entityId: v.document_id,
        entityName: docName,
        field: `file_path (Wersja ${v.version_number})`,
        rawDbPath: v.file_path,
        resolvedDiskPath: resolved.resolved,
        existsOnDisk: resolved.exists,
        fileSize: resolved.size,
        targetPath,
        status: resolved.exists ? 'EXISTS' : 'MISSING'
      };
      allReferencedFiles.push(item);
      report.referencedFilesAudit.byCategory.documents.total++;
      if (resolved.exists) report.referencedFilesAudit.byCategory.documents.exists++;
      else report.referencedFilesAudit.byCategory.documents.missing++;
    }

    // A2) Document Logs Feedback Files
    for (const l of docLogsAudit) {
      if (!l.details || typeof l.details !== 'string') continue;
      try {
        const parsed = JSON.parse(l.details);
        const relOldPath = parsed.file_path || parsed.old_file;
        if (!relOldPath) continue;

        fileRefCounter++;
        const resolved = resolveSourceFilePath(relOldPath, oldBaseDir);
        const doc = docMap.get(String(l.record_id));
        const docName = doc ? `${doc.doc_number || ''} ${doc.title || ''}`.trim() : `Dokument #${l.record_id}`;
        const folderName = doc?.folder_id ? (folderMap.get(String(doc.folder_id))?.name || `Folder_${doc.folder_id}`) : 'Dokumenty';
        const cleanFolder = (folderName || 'Dokumenty').toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/gi, 'l').replace(/[^a-zA-Z0-9_\-\.]+/g, '_').replace(/^_+|_+$/g, '');
        const cleanDocNum = (doc?.doc_number || (`doc_${l.record_id}`)).toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/gi, 'l').replace(/[^a-zA-Z0-9_\-\.]+/g, '_').replace(/^_+|_+$/g, '');
        const feedbackFilename = path.basename(relOldPath);
        const targetPath = `uploads/documents/${cleanFolder}/${cleanDocNum}/Feedback/${feedbackFilename}`;

        const item = {
          refId: fileRefCounter,
          category: 'documents',
          categoryLabel: 'Dokumentacja (Załącznik uwag)',
          entityId: l.record_id,
          entityName: docName,
          field: 'details.file_path (Załącznik uwag/odrzucenia)',
          rawDbPath: relOldPath,
          resolvedDiskPath: resolved.resolved,
          existsOnDisk: resolved.exists,
          fileSize: resolved.size,
          targetPath,
          status: resolved.exists ? 'EXISTS' : 'MISSING'
        };
        allReferencedFiles.push(item);
        report.referencedFilesAudit.byCategory.documents.total++;
        if (resolved.exists) report.referencedFilesAudit.byCategory.documents.exists++;
        else report.referencedFilesAudit.byCategory.documents.missing++;
      } catch (e) {}
    }

    // B) Orders Attachments
    for (const o of orders) {
      const orderName = o.order_code || o.order_name || `Zamówienie #${o.id}`;
      const orderFolder = `zamowienie_${(o.order_number || o.id).toString().replace(/[^a-zA-Z0-9_\-\.]+/g, '_')}`;
      const fields = [
        { key: 'order_document', label: 'Dokument zamówienia' },
        { key: 'handover_protocol', label: 'Protokół zdawczy' },
        { key: 'pdf_path', label: 'Plik PDF zamówienia' }
      ];

      for (const f of fields) {
        const raw = o[f.key];
        if (!raw || raw === 'null' || raw === 'NULL') continue;

        const subPaths = raw.split('|').map(s => s.trim()).filter(Boolean);
        for (const sp of subPaths) {
          fileRefCounter++;
          const resolved = resolveSourceFilePath(sp, oldBaseDir);
          const item = {
            refId: fileRefCounter,
            category: 'orders',
            categoryLabel: 'Zamówienia',
            entityId: o.id,
            entityName: orderName,
            field: f.label,
            rawDbPath: sp,
            resolvedDiskPath: resolved.resolved,
            existsOnDisk: resolved.exists,
            fileSize: resolved.size,
            targetPath: `uploads/orders/${orderFolder}/${path.basename(sp)}`,
            status: resolved.exists ? 'EXISTS' : 'MISSING'
          };
          allReferencedFiles.push(item);
          report.referencedFilesAudit.byCategory.orders.total++;
          if (resolved.exists) report.referencedFilesAudit.byCategory.orders.exists++;
          else report.referencedFilesAudit.byCategory.orders.missing++;
        }
      }
    }

    // C) Products Attachments
    for (const p of products) {
      const productName = p.name ? `${p.name} (SN: ${p.serial_number || '-'})` : `Produkt #${p.id}`;
      const prodFolder = `produkt_${p.id}_${(p.name || 'produkt').toString().replace(/[^a-zA-Z0-9_\-\.]+/g, '_')}`;
      const fields = [
        { key: 'pdf_path', label: 'Instrukcje i dokumenty PDF', sub: 'Documents' },
        { key: 'soft_path', label: 'Oprogramowanie / Config', sub: 'Config' },
        { key: 'handover_protocol', label: 'Protokół przekazania', sub: 'Documents' },
        { key: 'conformity_declaration_path', label: 'Deklaracja zgodności', sub: 'Documents' },
        { key: 'photos', label: 'Zdjęcia produktu', sub: 'Photos' },
        { key: 'screenshots', label: 'Zrzuty ekranu', sub: 'Photos' }
      ];

      for (const f of fields) {
        const raw = p[f.key];
        if (!raw || raw === 'null' || raw === 'NULL') continue;

        const subPaths = raw.split('|').map(s => s.trim()).filter(Boolean);
        for (const sp of subPaths) {
          fileRefCounter++;
          const resolved = resolveSourceFilePath(sp, oldBaseDir);
          const item = {
            refId: fileRefCounter,
            category: 'products',
            categoryLabel: 'Produkty',
            entityId: p.id,
            entityName: productName,
            field: f.label,
            rawDbPath: sp,
            resolvedDiskPath: resolved.resolved,
            existsOnDisk: resolved.exists,
            fileSize: resolved.size,
            targetPath: `uploads/products/${prodFolder}/${f.sub}/${path.basename(sp)}`,
            status: resolved.exists ? 'EXISTS' : 'MISSING'
          };
          allReferencedFiles.push(item);
          report.referencedFilesAudit.byCategory.products.total++;
          if (resolved.exists) report.referencedFilesAudit.byCategory.products.exists++;
          else report.referencedFilesAudit.byCategory.products.missing++;
        }
      }
    }

    // D) Software Files
    const spMap = new Map();
    for (const sp of softwareProjects) spMap.set(String(sp.id), sp);

    for (const sf of softwareFiles) {
      if (!sf.file_path) continue;
      fileRefCounter++;
      const resolved = resolveSourceFilePath(sf.file_path, oldBaseDir);
      const proj = spMap.get(String(sf.project_id));
      const projName = (proj?.name || 'sw').toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/gi, 'l').replace(/[^a-zA-Z0-9_\-\.]+/g, '_').replace(/^_+|_+$/g, '');
      const projFolder = `projekt_${sf.project_id}_${projName}`;
      const filename = path.basename(sf.file_path);

      const item = {
        refId: fileRefCounter,
        category: 'software',
        categoryLabel: 'Oprogramowanie',
        entityId: sf.id,
        entityName: sf.original_name || `Plik SW #${sf.id}`,
        field: 'file_path',
        rawDbPath: sf.file_path,
        resolvedDiskPath: resolved.resolved,
        existsOnDisk: resolved.exists,
        fileSize: resolved.size,
        targetPath: `uploads/software/${projFolder}/${filename}`,
        status: resolved.exists ? 'EXISTS' : 'MISSING'
      };
      allReferencedFiles.push(item);
      report.referencedFilesAudit.byCategory.software.total++;
      if (resolved.exists) report.referencedFilesAudit.byCategory.software.exists++;
      else report.referencedFilesAudit.byCategory.software.missing++;
    }

    const missingOnly = allReferencedFiles.filter(f => !f.existsOnDisk);
    const existingOnly = allReferencedFiles.filter(f => f.existsOnDisk);

    report.referencedFilesAudit.total = allReferencedFiles.length;
    report.referencedFilesAudit.existsCount = existingOnly.length;
    report.referencedFilesAudit.missingCount = missingOnly.length;
    report.referencedFilesAudit.allFiles = allReferencedFiles;
    report.referencedFilesAudit.missingFilesOnly = missingOnly;

    // Scan actual physical files in Documents/ folder
    const diskFiles = scanDirRecursive(docsDir, oldBaseDir);
    const unmappedDiskFiles = diskFiles.filter(df => {
      const rel = df.relativePath.toLowerCase();
      return !allReferencedFiles.some(af => af.rawDbPath.toLowerCase().includes(rel));
    });

    report.documentsAndFiles.folderHierarchy = folderHierarchy;
    report.documentsAndFiles.diskFiles = diskFiles.slice(0, 50);
    report.documentsAndFiles.unmappedDiskFiles = unmappedDiskFiles;

    report.documentsAndFiles.stats = {
      totalFolders: folders.length,
      foldersReady,
      foldersOrphaned,
      totalDocuments: documents.length,
      totalVersions: versions.length,
      versionsWithFile: report.referencedFilesAudit.byCategory.documents.exists,
      versionsMissingFile: report.referencedFilesAudit.byCategory.documents.missing,
      diskFilesCount: diskFiles.length,
      unmappedDiskFilesCount: unmappedDiskFiles.length,
    };

    // Add missing files as blockers
    if (missingOnly.length > 0) {
      report.documentsAndFiles.blockers.push({
        entity: 'referenced_files',
        id: 'missing_files_batch',
        name: `Brakujące pliki fizyczne na dysku (${missingOnly.length} plików)`,
        reason: `W bazie danych istnieje ${missingOnly.length} odniesień do plików w produktach, zamówieniach i dokumentach, których nie znaleziono pod wskazaną ścieżką na dysku.`
      });
    }

  } catch (err) {
    report.documentsAndFiles.status = 'error';
    report.documentsAndFiles.error = err.message;
  }

  // ==========================================
  // 4. OVERALL SUMMARY
  // ==========================================
  const totalEntities = (report.dashboard.stats.total || 0) + (report.rcp.stats.total || 0);
  const totalReady = (report.dashboard.stats.ready || 0) + (report.rcp.stats.ready || 0);
  const totalBlocked = (report.dashboard.stats.blocked || 0) + (report.rcp.stats.blocked || 0);
  const totalWarnings = (report.dashboard.stats.warnings || 0) + (report.rcp.stats.warnings || 0);

  const healthScore = totalEntities > 0 ? Math.round((totalReady / totalEntities) * 100) : 100;

  report.summary = {
    totalEntitiesChecked: totalEntities,
    totalTransferrable: totalReady,
    totalBlocked: totalBlocked,
    totalWarnings: totalWarnings,
    healthScorePercent: healthScore,
    referencedFilesTotal: report.referencedFilesAudit.total,
    referencedFilesOnDisk: report.referencedFilesAudit.existsCount,
    referencedFilesMissing: report.referencedFilesAudit.missingCount,
  };

  // Structured checklist for pre-migration confirmation
  report.preflightChecklist = {
    entities: [
      { name: 'Użytkownicy Dashboard (users)', count: '0 (Pominięte)', targetTable: 'users', note: 'POMINIĘTO: Ochrona istniejących kont nowego systemu' },
      { name: 'Klienci i Kontrahenci', count: clients ? clients.length : 0, targetTable: 'clients', note: 'NIP, adresy, kontakty, statusy aktywności' },
      { name: 'Zamówienia Produkcyjne', count: orders ? orders.length : 0, targetTable: 'eta_orders', note: 'Mapowanie: order_code -> order_number, receipt_date itp.' },
      { name: 'Produkty / Urządzenia', count: products ? products.length : 0, targetTable: 'eta_products', note: 'Numery seryjne, powiązania z zamówieniami i klientami' },
      { name: 'Komponenty Magazynowe', count: components ? components.length : 0, targetTable: 'components', note: 'Indeksy magazynowe, stany ilościowe i opisy' },
      { name: 'Magazyn (Szafy i Lokalizacje)', count: (cabinets?.length || 0) + (locations?.length || 0), targetTable: 'cabinets & component_locations', note: 'Struktura szaf, rzędy, kolumny i przypisania części' },
      { name: 'Foldery Dokumentacji', count: folders ? folders.length : 0, targetTable: 'document_folders', note: 'Hierarchia 38 katalogów dokumentacji technicznej' },
      { name: 'Dokumenty & Wersje', count: (documents?.length || 0) + (versions?.length || 0), targetTable: 'documents & document_versions', note: 'Metadane dokumentów i numery rewizji' },
      { name: 'Pracownicy RCP (users)', count: `${rcpUsers?.length || 0} profili`, targetTable: 'eta_rcp_pro.users', note: 'Dopasowanie wg loginu (istniejące zachowane, brakujące profile tworzone dla powiązania godzin)' },
      { name: 'Projekty & Święta RCP', count: (rcpProjects?.length || 0) + (rcpHolidays?.length || 0), targetTable: 'eta_rcp_pro.projects & holidays', note: 'Definicje projektów i kalendarz świąt' },
      { name: 'Wpisy Czasu Pracy RCP', count: rcpEntries ? rcpEntries.length : 0, targetTable: 'eta_rcp_pro.work_entries', note: 'Pełna historia 3328 ewidencji (przypisanie do właściwych pracowników)' }
    ],
    files: [
      { category: 'Załączniki produktów', count: report.referencedFilesAudit.byCategory.products.total, existsOnDisk: report.referencedFilesAudit.byCategory.products.exists, targetFolder: 'backend/uploads/products/produkt_{id}_{nazwa}/' },
      { category: 'Załączniki zamówień', count: report.referencedFilesAudit.byCategory.orders.total, existsOnDisk: report.referencedFilesAudit.byCategory.orders.exists, targetFolder: 'backend/uploads/orders/zamowienie_{nr}/' },
      { category: 'Pliki dokumentacji technicznej', count: report.referencedFilesAudit.byCategory.documents.total, existsOnDisk: report.referencedFilesAudit.byCategory.documents.exists, targetFolder: 'backend/uploads/documents/{katalog}/{kod_dok}/' },
      { category: 'Pliki oprogramowania', count: report.referencedFilesAudit.byCategory.software.total, existsOnDisk: report.referencedFilesAudit.byCategory.software.exists, targetFolder: 'backend/uploads/software/{projekt}/' }
    ]
  };

  return report;
}
