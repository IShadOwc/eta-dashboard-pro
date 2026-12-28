import fs from 'fs';
import path from 'path';
import cron from 'node-cron';
import { fileURLToPath } from 'url';
import { Op } from 'sequelize';
import sequelize from '../config/db.js';
import logger from '../utils/logger.js';
import TrashItem from '../models/TrashItem.js';
import SystemSetting from '../models/SystemSetting.js';
import Document from '../models/Document.js';
import DocumentVersion from '../models/DocumentVersion.js';
import DocumentLog from '../models/DocumentLog.js';
import DocumentComment from '../models/DocumentComment.js';
import DocumentFolder from '../models/DocumentFolder.js';
import Product from '../models/Product.js';
import ProductBOM from '../models/ProductBOM.js';
import TestExecution from '../models/TestExecution.js';
import TestCaseExecution from '../models/TestCaseExecution.js';
import Order from '../models/Order.js';
import OrderBOM from '../models/OrderBOM.js';
import Component from '../models/Component.js';
import ComponentSerial from '../models/ComponentSerial.js';
import ComponentBatch from '../models/ComponentBatch.js';
import ComponentLocation from '../models/ComponentLocation.js';
import SoftwareProject from '../models/SoftwareProject.js';
import SoftwareIteration from '../models/SoftwareIteration.js';
import SoftwareFile from '../models/SoftwareFile.js';
import SoftwareComment from '../models/SoftwareComment.js';
import SoftwareLog from '../models/SoftwareLog.js';
import GanttProject from '../models/GanttProject.js';
import GanttTask from '../models/GanttTask.js';
import GanttLink from '../models/GanttLink.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Kwarantanna plików - celowo POZA katalogiem /uploads (który jest serwowany publicznie)
export const TRASH_FILES_DIR = path.resolve(__dirname, '../trash/files');
if (!fs.existsSync(TRASH_FILES_DIR)) {
  fs.mkdirSync(TRASH_FILES_DIR, { recursive: true });
}

export const DEFAULT_RETENTION_DAYS = 30;
const RETENTION_KEY = 'trash_retention_days';

/**
 * Konfiguracja obsługiwanych typów obiektów.
 * children: rekordy powiązane, które znikają razem z obiektem (kaskada / ręczne czyszczenie).
 * Kolejność ma znaczenie - przy przywracaniu rodzice są wstawiani przed dziećmi.
 */
const ENTITY_CONFIG = {
  document: {
    label: 'Dokument',
    model: Document,
    title: (r) => (r.document_number ? `${r.document_number} — ${r.title}` : r.title),
    subtitle: (r) => [r.document_type, r.status, r.current_version].filter(Boolean).join(' • '),
    children: [
      { key: 'Wersje', model: DocumentVersion, fk: 'document_id' },
      { key: 'Komentarze', model: DocumentComment, fk: 'document_id' },
      { key: 'Historia zmian', model: DocumentLog, fk: 'document_id' },
    ],
    collectFiles: async (instance) => {
      const list = [];
      if (instance.file_path) list.push(instance.file_path);
      if (instance.versions && Array.isArray(instance.versions)) {
        instance.versions.forEach((v) => { if (v?.file_path) list.push(v.file_path); });
      } else {
        try {
          const vers = await DocumentVersion.findAll({ where: { document_id: instance.id } });
          vers.forEach((v) => { if (v?.file_path) list.push(v.file_path); });
        } catch {}
      }
      return list;
    },
    // Zerwane powiązania (np. usunięty folder / dokument nadrzędny) ustawiamy na NULL
    beforeRestore: async (record, t) => {
      if (record.folder_id) {
        const f = await DocumentFolder.findByPk(record.folder_id, { transaction: t });
        if (!f) record.folder_id = null;
      }
      if (record.parent_document_id) {
        const p = await Document.findByPk(record.parent_document_id, { transaction: t });
        if (!p) record.parent_document_id = null;
      }
    },
  },
  product: {
    label: 'Produkt',
    model: Product,
    title: (r) => r.name || `Produkt #${r.id}`,
    subtitle: (r) => [r.serial_number && `S/N ${r.serial_number}`, r.order_number].filter(Boolean).join(' • '),
    children: [
      { key: 'Pozycje BOM', model: ProductBOM, fk: 'product_id' },
      {
        key: 'Wykonania testów',
        model: TestExecution,
        fk: 'product_id',
        nested: [{ key: 'Przypadki testowe', model: TestCaseExecution, fk: 'execution_id' }],
      },
    ],
    collectExtra: async (instance) => {
      const docFields = [
        { key: 'Protokół FAT', val: instance.pdf_path },
        { key: 'Pliki konfiguracyjne', val: instance.soft_path },
        { key: 'Deklaracja zgodności', val: instance.conformity_declaration_path },
        { key: 'Protokół zdawczo-odbiorczy', val: instance.handover_protocol },
      ];
      const uploadedDocs = docFields.filter((d) => !!d.val);
      return { doc_count: uploadedDocs.length, doc_names: uploadedDocs.map((d) => d.key) };
    },
    collectFiles: async (instance) => {
      const list = [
        instance.pdf_path,
        instance.soft_path,
        instance.conformity_declaration_path,
        instance.handover_protocol,
        instance.photos,
        instance.screenshots,
      ];
      // Wyszukaj dedykowany folder produktu na dysku:
      // np. uploads/products/produkt_${instance.id}_* lub produkt_${instance.id} lub ${instance.id}_*
      const searchDirs = [PRODUCTS_DIR, UPLOADS_DIR];
      for (const sDir of searchDirs) {
        if (!fs.existsSync(sDir)) continue;
        try {
          const entries = fs.readdirSync(sDir, { withFileTypes: true });
          for (const ent of entries) {
            if (ent.isDirectory() && (
              ent.name.startsWith(`produkt_${instance.id}_`) ||
              ent.name === `produkt_${instance.id}` ||
              ent.name.startsWith(`${instance.id}_`)
            )) {
              const scanDir = (dir) => {
                try {
                  const subEntries = fs.readdirSync(dir, { withFileTypes: true });
                  for (const sub of subEntries) {
                    const full = path.join(dir, sub.name);
                    if (sub.isFile()) list.push(full);
                    else if (sub.isDirectory()) scanDir(full);
                  }
                } catch {}
              };
              scanDir(path.join(sDir, ent.name));
            }
          }
        } catch {}
      }
      return list;
    },
    customSummary: (record, extra, moved) => {
      const s = {};
      if (extra?.doc_count) {
        s['Dokumenty'] = extra.doc_count;
      }
      return s;
    },
    beforeRestore: async (record, t) => {
      if (record.order_id) {
        const o = await Order.findByPk(record.order_id, { transaction: t });
        if (!o) record.order_id = null;
      }
    },
  },
  order: {
    label: 'Zamówienie',
    model: Order,
    title: (r) => r.name || r.order_number || `Zamówienie #${r.id}`,
    subtitle: (r) => [r.order_number, r.city].filter(Boolean).join(' • '),
    children: [{ key: 'Pozycje BOM', model: OrderBOM, fk: 'order_id' }],
    collectFiles: async (instance) => {
      const splitPaths = (val) => (typeof val === 'string' ? val.split(val.includes('|') ? '|' : ',').map(s => s.trim()).filter(Boolean) : []);
      const list = [
        ...splitPaths(instance.document_url),
        ...splitPaths(instance.handover_protocol_url),
        ...splitPaths(instance.type_declaration_url),
        ...splitPaths(instance.location_url),
      ];
      // Wyszukaj dedykowany folder zamówienia na dysku:
      // np. uploads/orders/zamowienie_${instance.id}_* lub zamowienie_${instance.id}
      const searchDirs = [ORDERS_DIR, UPLOADS_DIR];
      for (const sDir of searchDirs) {
        if (!fs.existsSync(sDir)) continue;
        try {
          const entries = fs.readdirSync(sDir, { withFileTypes: true });
          for (const ent of entries) {
            if (ent.isDirectory() && (
              ent.name.startsWith(`zamowienie_${instance.id}_`) ||
              ent.name === `zamowienie_${instance.id}` ||
              ent.name.startsWith(`order_${instance.id}_`)
            )) {
              const scanDir = (dir) => {
                try {
                  const subEntries = fs.readdirSync(dir, { withFileTypes: true });
                  for (const sub of subEntries) {
                    const full = path.join(dir, sub.name);
                    if (sub.isFile()) list.push(full);
                    else if (sub.isDirectory()) scanDir(full);
                  }
                } catch {}
              };
              scanDir(path.join(sDir, ent.name));
            }
          }
        } catch {}
      }
      return list;
    },
    customSummary: (record, extra, moved) => {
      const s = {};
      const splitPaths = (val) => (typeof val === 'string' ? val.split(val.includes('|') ? '|' : ',').map(p => p.trim()).filter(Boolean) : []);
      const orderDocs = [
        ...splitPaths(record.document_url),
        ...splitPaths(record.handover_protocol_url),
        ...splitPaths(record.type_declaration_url),
        ...splitPaths(record.location_url)
      ];
      if (orderDocs.length > 0) {
        s['Dokumenty'] = orderDocs.length;
      }
      return s;
    },
    // Produkty były odpinane od zamówienia - zapamiętujemy je, aby przypiąć z powrotem
    collectExtra: async (instance) => {
      const products = await Product.findAll({ where: { order_id: instance.id }, attributes: ['id'] });
      return { product_ids: products.map((p) => p.id) };
    },
    afterRestore: async (item, snapshot, t) => {
      const ids = snapshot.extra?.product_ids || [];
      if (ids.length) {
        await Product.update(
          { order_id: item.entity_id },
          { where: { id: { [Op.in]: ids }, order_id: null }, transaction: t }
        );
      }
    },
  },
  component: {
    label: 'Komponent',
    model: Component,
    title: (r) => r.name || `Komponent #${r.id}`,
    subtitle: (r) => [r.index_code, r.category].filter(Boolean).join(' • '),
    children: [
      { key: 'Numery seryjne', model: ComponentSerial, fk: 'component_id' },
      { key: 'Partie', model: ComponentBatch, fk: 'component_id' },
      { key: 'Lokalizacje', model: ComponentLocation, fk: 'component_id' },
    ],
  },
  software: {
    label: 'Oprogramowanie',
    model: SoftwareProject,
    title: (r) => r.name || `Projekt #${r.id}`,
    subtitle: (r) => [r.version && `v${r.version}`, r.type, r.status].filter(Boolean).join(' • '),
    children: [
      {
        key: 'Iteracje',
        model: SoftwareIteration,
        fk: 'project_id',
        nested: [{ key: 'Komentarze', model: SoftwareComment, fk: 'iteration_id' }],
      },
      { key: 'Pliki', model: SoftwareFile, fk: 'project_id' },
      { key: 'Logi', model: SoftwareLog, fk: 'project_id' },
    ],
    collectFiles: async (instance) => {
      const list = [];
      try {
        const files = await SoftwareFile.findAll({ where: { project_id: instance.id } });
        files.forEach((f) => { if (f?.file_path) list.push(f.file_path); });
      } catch {}
      return list;
    },
  },
  software_file: {
    label: 'Plik oprogramowania',
    model: SoftwareFile,
    title: (r) => r.original_name || `Plik #${r.id}`,
    subtitle: (r) => [r.description, r.size && `${(Number(r.size) / (1024 * 1024)).toFixed(2)} MB`].filter(Boolean).join(' • '),
    collectFiles: async (instance) => {
      return instance.file_path ? [instance.file_path] : [];
    },
    beforeRestore: async (record, t) => {
      if (record.project_id) {
        const p = await SoftwareProject.findByPk(record.project_id, { transaction: t });
        if (!p) record.project_id = null;
      }
      if (record.iteration_id) {
        const it = await SoftwareIteration.findByPk(record.iteration_id, { transaction: t });
        if (!it) record.iteration_id = null;
      }
      record.is_deleted = false;
      record.deleted_at = null;
    },
  },
  software_iteration: {
    label: 'Iteracja oprogramowania',
    model: SoftwareIteration,
    title: (r) => (r.version ? `Iteracja ${r.version}` : `Iteracja #${r.id}`),
    subtitle: (r) => (r.changelog ? r.changelog.slice(0, 100) : ''),
    children: [
      { key: 'Komentarze', model: SoftwareComment, fk: 'iteration_id' },
    ],
    beforeRestore: async (record, t) => {
      if (record.project_id) {
        const p = await SoftwareProject.findByPk(record.project_id, { transaction: t });
        if (!p) record.project_id = null;
      }
      record.is_deleted = false;
      record.deleted_at = null;
    },
  },
};

export const UPLOADS_DIR = path.resolve(__dirname, '../uploads');
export const DOCUMENTS_DIR = path.resolve(UPLOADS_DIR, 'documents');
export const SOFTWARE_DIR = path.resolve(UPLOADS_DIR, 'software');
export const TESTS_DIR = path.resolve(UPLOADS_DIR, 'tests');
export const PRODUCTS_DIR = path.resolve(UPLOADS_DIR, 'products');
export const ORDERS_DIR = path.resolve(UPLOADS_DIR, 'orders');
export const TEMPLATES_DIR = path.resolve(UPLOADS_DIR, 'templates');
export const CHAT_DIR = path.resolve(UPLOADS_DIR, 'chat');
export const BASE_DIR = path.resolve(__dirname, '..');

for (const dir of [UPLOADS_DIR, DOCUMENTS_DIR, SOFTWARE_DIR, TESTS_DIR, PRODUCTS_DIR, ORDERS_DIR, TEMPLATES_DIR, CHAT_DIR, TRASH_FILES_DIR]) {
  if (!fs.existsSync(dir)) {
    try { fs.mkdirSync(dir, { recursive: true }); } catch {}
  }
}

/**
 * Sprawdza, czy podana ścieżka / URL / relatywna nazwa pliku istnieje fizycznie na dysku
 * w jednym z katalogów uploadu systemu, i zwraca jej pełną ścieżkę bezwzględną.
 */
export const resolveExistingFilePath = (input) => {
  if (!input || typeof input !== 'string') return null;
  const raw = input.trim();
  if (!raw) return null;

  // 1. Jeśli to bezpośrednia ścieżka bezwzględna i istnieje
  try {
    if (fs.existsSync(raw) && fs.statSync(raw).isFile()) {
      return path.resolve(raw);
    }
  } catch {}

  // 2. Normalizacja: slashe, usunięcie cudzysłowów
  let normalized = raw.replace(/\\/g, '/').replace(/^["']|["']$/g, '').trim();

  // Jeśli podano ścieżkę z literą dysku (np. C:/uploads/...), która nie istniała wprost,
  // usuwamy literę dysku, by sprawdzić ją względem katalogów projektu
  if (/^[a-zA-Z]:/i.test(normalized)) {
    normalized = normalized.replace(/^[a-zA-Z]:/i, '');
  }

  const stripped = normalized.replace(/^\/+/, '');
  const withoutUploads = stripped.replace(/^(uploads\/)+/i, '');
  const basename = path.basename(normalized);

  const candidates = [
    // Względem folderu uploads
    path.resolve(UPLOADS_DIR, stripped),
    path.resolve(UPLOADS_DIR, withoutUploads),
    path.resolve(BASE_DIR, stripped),
    path.resolve(BASE_DIR, normalized),

    // Względem dedykowanych podkatalogów
    path.resolve(DOCUMENTS_DIR, withoutUploads.replace(/^(documents\/)+/i, '')),
    path.resolve(DOCUMENTS_DIR, basename),
    path.resolve(PRODUCTS_DIR, withoutUploads.replace(/^(products\/)+/i, '')),
    path.resolve(PRODUCTS_DIR, basename),
    path.resolve(ORDERS_DIR, withoutUploads.replace(/^(orders\/)+/i, '')),
    path.resolve(ORDERS_DIR, basename),
    path.resolve(SOFTWARE_DIR, withoutUploads.replace(/^(software\/)+/i, '')),
    path.resolve(SOFTWARE_DIR, basename),
    path.resolve(TESTS_DIR, withoutUploads.replace(/^(tests\/)+/i, '')),
    path.resolve(TESTS_DIR, basename),
    path.resolve(UPLOADS_DIR, basename),
  ];

  for (const cand of candidates) {
    try {
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
        return path.resolve(cand);
      }
    } catch {}
  }

  // 3. Ostateczne rekurencyjne przeszukanie folderu uploads po basename dla konkretnego pliku
  if (basename && basename.length > 3 && basename.includes('.')) {
    try {
      const searchInDir = (dir, depth = 0) => {
        if (depth > 4 || !fs.existsSync(dir)) return null;
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          const full = path.join(dir, entry.name);
          if (entry.isFile() && entry.name === basename) {
            return path.resolve(full);
          } else if (entry.isDirectory() && entry.name !== 'node_modules' && entry.name !== '.git') {
            const found = searchInDir(full, depth + 1);
            if (found) return found;
          }
        }
        return null;
      };
      const foundInUploads = searchInDir(UPLOADS_DIR);
      if (foundInUploads) return foundInUploads;
    } catch {}
  }

  return null;
};

/**
 * Z tablicy wartości (ścieżki, tablice, ciągi rozdzielone '|', obiekty)
 * wyciąga listę istniejących fizycznie plików na dysku.
 */
export const collectExistingFilePaths = (rawList = []) => {
  const result = new Set();

  const processOne = (val) => {
    if (!val) return;
    if (Array.isArray(val)) {
      val.forEach(processOne);
      return;
    }
    if (typeof val === 'object') {
      if (val.file_path) processOne(val.file_path);
      if (val.url) processOne(val.url);
      if (val.document_url) processOne(val.document_url);
      return;
    }
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed) return;
      if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
        try {
          const arr = JSON.parse(trimmed);
          if (Array.isArray(arr)) {
            arr.forEach(processOne);
            return;
          }
        } catch {}
      }
      if (trimmed.includes('|')) {
        trimmed.split('|').forEach(processOne);
        return;
      }
      if (trimmed.includes(',') && !trimmed.includes('T') && !trimmed.includes('-')) {
        trimmed.split(',').forEach(processOne);
        return;
      }

      const resolved = resolveExistingFilePath(trimmed);
      if (resolved) {
        result.add(resolved);
      }
    }
  };

  rawList.forEach(processOne);
  return Array.from(result);
};

export const parseJSON = (val, fallback = null) => {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'object') return val;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  }
  return fallback;
};

const sanitizeRow = (model, row) => {
  if (!row || typeof row !== 'object') return {};
  const allowed = new Set(Object.keys(model.rawAttributes));
  const clean = {};
  for (const [k, v] of Object.entries(row)) {
    if (allowed.has(k)) clean[k] = v;
  }
  return clean;
};

const MODEL_MAP = {
  Document,
  DocumentVersion,
  DocumentLog,
  DocumentComment,
  DocumentFolder,
  Product,
  ProductBOM,
  TestExecution,
  TestCaseExecution,
  Order,
  OrderBOM,
  Component,
  ComponentSerial,
  ComponentBatch,
  ComponentLocation,
  SoftwareProject,
  SoftwareIteration,
  SoftwareFile,
  SoftwareComment,
  SoftwareLog,
  GanttProject,
  GanttTask,
  GanttLink,
};

export const TRASH_ENTITY_LABELS = {
  ...Object.fromEntries(Object.entries(ENTITY_CONFIG).map(([k, v]) => [k, v.label])),
  folder: 'Katalog / Projekt',
  gantt_task: 'Zadanie / Grupa Gantt',
  gantt_project: 'Harmonogram Gantt',
};

// ---------- Operacje na plikach ----------

const moveFile = (from, to) => {
  try {
    fs.renameSync(from, to);
  } catch (err) {
    if (err.code === 'EXDEV') {
      fs.copyFileSync(from, to);
      fs.unlinkSync(from);
    } else {
      throw err;
    }
  }
};

/** Przenosi pliki do kwarantanny. Zwraca listę wpisów do zapisania w rekordzie kosza. */
export const quarantineFiles = (rawPaths = []) => {
  const result = [];
  const seen = new Set();
  const validAbsPaths = collectExistingFilePaths(rawPaths);
  for (const abs of validAbsPaths) {
    if (!abs || seen.has(abs)) continue;
    seen.add(abs);
    try {
      if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue;
      const size = fs.statSync(abs).size;
      const trashName = `${Date.now()}_${Math.round(Math.random() * 1e6)}_${path.basename(abs)}`;
      const trashPath = path.join(TRASH_FILES_DIR, trashName);
      moveFile(abs, trashPath);
      result.push({ original: abs, trash: trashPath, size });
    } catch (err) {
      logger.error(`[Trash] Nie udało się przenieść pliku do kwarantanny: ${abs} - ${err.message}`);
    }
  }
  return result;
};

const restoreFiles = (files = []) => {
  let restored = 0;
  const missing = [];
  for (const f of files) {
    try {
      if (!fs.existsSync(f.trash)) {
        missing.push(path.basename(f.original));
        continue;
      }
      fs.mkdirSync(path.dirname(f.original), { recursive: true });
      // Jeśli w międzyczasie powstał plik o tej samej nazwie - nie nadpisuj
      const target = fs.existsSync(f.original)
        ? f.original.replace(/(\.[^.]*)?$/, `_przywrocony_${Date.now()}$1`)
        : f.original;
      moveFile(f.trash, target);
      restored++;
    } catch (err) {
      logger.error(`[Trash] Błąd przywracania pliku ${f.original}: ${err.message}`);
      missing.push(path.basename(f.original));
    }
  }
  return { restored, missing };
};

const deleteTrashFiles = (files = []) => {
  for (const f of files) {
    try {
      if (f.trash && fs.existsSync(f.trash)) fs.unlinkSync(f.trash);
    } catch (err) {
      logger.error(`[Trash] Błąd usuwania pliku z kwarantanny ${f.trash}: ${err.message}`);
    }
  }
};

// ---------- Migawka danych ----------

const plain = (row) => (typeof row.toJSON === 'function' ? row.toJSON() : row);

const snapshotChildren = async (childConfigs, parentIds) => {
  const out = [];
  for (const cfg of childConfigs) {
    const rows = (await cfg.model.findAll({ where: { [cfg.fk]: { [Op.in]: parentIds } } })).map(plain);
    const entry = { key: cfg.key, model: cfg.model.name, rows };
    if (cfg.nested && rows.length) {
      const ids = rows.map((r) => r.id);
      entry.nested = await snapshotChildren(cfg.nested, ids);
    }
    out.push(entry);
  }
  return out;
};

const summarize = (children, acc = {}) => {
  for (const c of children) {
    if (c.rows.length) acc[c.key] = (acc[c.key] || 0) + c.rows.length;
    if (c.nested) summarize(c.nested, acc);
  }
  return acc;
};

/**
 * Zapisuje migawkę obiektu w koszu i przenosi pliki do kwarantanny.
 * Wywołaj PRZED fizycznym usunięciem rekordu. Gdy usunięcie się nie powiedzie - wywołaj rollbackTrash(item).
 */
export const trashEntity = async (entityType, instance, { user, files = [] } = {}) => {
  const cfg = ENTITY_CONFIG[entityType];
  if (!cfg) throw new Error(`Nieobsługiwany typ obiektu kosza: ${entityType}`);

  const record = plain(instance);
  const children = await snapshotChildren(cfg.children || [], [record.id]);
  const extra = cfg.collectExtra ? await cfg.collectExtra(instance) : null;

  // Automatyczne zebranie plików powiązanych z encją + przekazane ręcznie
  const autoFiles = cfg.collectFiles ? await cfg.collectFiles(instance) : [];
  const candidateFiles = [
    ...(Array.isArray(files) ? files : [files]),
    ...autoFiles,
  ];
  const moved = quarantineFiles(candidateFiles);

  const sum = summarize(children);
  if (cfg.customSummary) {
    Object.assign(sum, cfg.customSummary(record, extra, moved));
  }

  try {
    return await TrashItem.create({
      entity_type: entityType,
      entity_id: record.id,
      title: String(cfg.title(record)).slice(0, 500),
      subtitle: (cfg.subtitle ? cfg.subtitle(record) : '').slice(0, 500) || null,
      deleted_by: user?.full_name || user?.username || null,
      deleted_by_id: user?.id || null,
      snapshot: { record, children, extra },
      files: moved,
      summary: sum,
      total_size: moved.reduce((s, f) => s + (f.size || 0), 0),
    });
  } catch (err) {
    // Nie udało się zapisać wpisu - pliki wracają na miejsce
    restoreFiles(moved);
    throw err;
  }
};

/** Cofnięcie wpisu w koszu, gdy właściwe usunięcie obiektu się nie powiodło. */
export const rollbackTrash = async (item) => {
  if (!item) return;
  try {
    restoreFiles(item.files || []);
    await item.destroy();
  } catch (err) {
    logger.error(`[Trash] Błąd cofania wpisu kosza #${item?.id}: ${err.message}`);
  }
};

// ---------- Przywracanie ----------

const upsertRows = async (model, rows, t) => {
  if (!rows || !rows.length) return;
  const sanitizedRows = rows.map((r) => sanitizeRow(model, r)).filter((r) => Object.keys(r).length > 0);
  if (!sanitizedRows.length) return;
  const fields = Object.keys(model.rawAttributes);
  await model.bulkCreate(sanitizedRows, { transaction: t, updateOnDuplicate: fields, validate: false, hooks: false });
};

const restoreChildren = async (children, t) => {
  for (const c of children || []) {
    const targetModel = MODEL_MAP[c.model];
    if (!targetModel) continue;
    await upsertRows(targetModel, c.rows || [], t);
    if (c.nested && Array.isArray(c.nested)) await restoreChildren(c.nested, t);
  }
};

/**
 * Usuwa folder (katalog/projekt) wraz ze wszystkimi jego podkatalogami, dokumentami,
 * wersjami, komentarzami, historią zmian i plikami fizycznymi, przenosząc całość do kosza.
 */
export const trashFolder = async (folderId, user) => {
  const folder = await DocumentFolder.findByPk(folderId);
  if (!folder) {
    const e = new Error('Nie znaleziono katalogu');
    e.status = 404;
    throw e;
  }

  // Rekurencyjne zebranie wszystkich podfolderów
  const allFoldersInDb = await DocumentFolder.findAll();
  const childrenMap = new Map();
  for (const f of allFoldersInDb) {
    if (f.parent_id) {
      if (!childrenMap.has(f.parent_id)) childrenMap.set(f.parent_id, []);
      childrenMap.get(f.parent_id).push(f);
    }
  }

  const collectSubtree = (parentId) => {
    const result = [];
    const queue = [...(childrenMap.get(parentId) || [])];
    while (queue.length > 0) {
      const current = queue.shift();
      result.push(current);
      const subs = childrenMap.get(current.id) || [];
      queue.push(...subs);
    }
    return result;
  };

  const subfolders = collectSubtree(folder.id);
  const allFolderIds = [folder.id, ...subfolders.map((f) => f.id)];

  // Zbieramy wszystkie dokumenty należące do folderu lub jego podfolderów
  const docs = await Document.findAll({ where: { folder_id: { [Op.in]: allFolderIds } } });
  const docIds = docs.map((d) => d.id);

  let versions = [];
  let comments = [];
  let logs = [];
  if (docIds.length > 0) {
    versions = await DocumentVersion.findAll({ where: { document_id: { [Op.in]: docIds } } });
    comments = await DocumentComment.findAll({ where: { document_id: { [Op.in]: docIds } } });
    logs = await DocumentLog.findAll({ where: { document_id: { [Op.in]: docIds } } });
  }

  // Zbieramy pliki fizyczne do kwarantanny
  const filesToQuarantine = [];
  for (const v of versions) {
    if (v.file_path) {
      filesToQuarantine.push(v.file_path);
      filesToQuarantine.push(path.basename(v.file_path));
    }
  }
  for (const d of docs) {
    if (d.file_path) {
      filesToQuarantine.push(d.file_path);
      filesToQuarantine.push(path.basename(d.file_path));
    }
  }
  const movedFiles = quarantineFiles(filesToQuarantine);

  const summary = {};
  if (subfolders.length) summary['Podfoldery'] = subfolders.length;
  summary['Dokumenty'] = docs.length;
  if (versions.length) summary['Wersje'] = versions.length;
  if (comments.length) summary['Komentarze'] = comments.length;
  if (logs.length) summary['Historia zmian'] = logs.length;

  let trashItem = null;
  try {
    trashItem = await TrashItem.create({
      entity_type: 'folder',
      entity_id: folder.id,
      title: folder.name,
      subtitle: `Katalog • ${docs.length} ${docs.length === 1 ? 'dokument' : 'dokumentów'}${subfolders.length ? ` • ${subfolders.length} podkatalogów` : ''}`,
      deleted_by: user?.full_name || user?.username || null,
      deleted_by_id: user?.id || null,
      snapshot: {
        folder: plain(folder),
        subfolders: subfolders.map(plain),
        documents: docs.map(plain),
        versions: versions.map(plain),
        comments: comments.map(plain),
        logs: logs.map(plain),
      },
      files: movedFiles,
      summary,
      total_size: movedFiles.reduce((s, f) => s + (f.size || 0), 0),
    });
  } catch (err) {
    restoreFiles(movedFiles);
    throw err;
  }

  const t = await sequelize.transaction();
  try {
    if (docIds.length > 0) {
      await DocumentLog.destroy({ where: { document_id: { [Op.in]: docIds } }, transaction: t });
      await DocumentComment.destroy({ where: { document_id: { [Op.in]: docIds } }, transaction: t });
      await DocumentVersion.destroy({ where: { document_id: { [Op.in]: docIds } }, transaction: t });
      await Document.destroy({ where: { id: { [Op.in]: docIds } }, transaction: t });
    }
    // Usuwamy podkatalogi od najgłębszych do najwyższych
    for (const sf of [...subfolders].reverse()) {
      await DocumentFolder.destroy({ where: { id: sf.id }, transaction: t });
    }
    await DocumentFolder.destroy({ where: { id: folder.id }, transaction: t });
    await t.commit();
    logger.info(`[Trash] Przeniesiono folder #${folder.id} (${folder.name}) do kosza (${docs.length} dok., ${subfolders.length} podkatalogów)`);
    return trashItem;
  } catch (err) {
    await t.rollback();
    restoreFiles(movedFiles);
    if (trashItem) await trashItem.destroy();
    throw err;
  }
};

/**
 * Przywraca usunięty folder wraz z całą jego hierarchią, dokumentami i plikami.
 */
export const restoreFolderItem = async (item) => {
  const existing = await DocumentFolder.findByPk(item.entity_id);
  if (existing) {
    const e = new Error('Katalog o tym ID już istnieje w systemie - nie można przywrócić.');
    e.status = 409;
    throw e;
  }

  const snapshot = parseJSON(item.snapshot, {});
  const folder = snapshot.folder || snapshot.record;
  if (!folder) {
    const e = new Error('Brak danych katalogu w migawce');
    e.status = 500;
    throw e;
  }

  const subfolders = snapshot.subfolders || [];
  const documents = snapshot.documents || [];
  const versions = snapshot.versions || [];
  const comments = snapshot.comments || [];
  const logs = snapshot.logs || [];

  const t = await sequelize.transaction();
  try {
    if (folder.parent_id) {
      const p = await DocumentFolder.findByPk(folder.parent_id, { transaction: t });
      if (!p) folder.parent_id = null;
    }

    const cleanFolder = sanitizeRow(DocumentFolder, folder);
    await DocumentFolder.bulkCreate([cleanFolder], { transaction: t, validate: false, hooks: false });

    if (subfolders.length > 0) {
      const cleanSub = subfolders.map((sf) => sanitizeRow(DocumentFolder, sf));
      await DocumentFolder.bulkCreate(cleanSub, {
        transaction: t,
        updateOnDuplicate: Object.keys(DocumentFolder.rawAttributes),
        validate: false,
        hooks: false,
      });
    }

    if (documents.length > 0) {
      const cleanDocs = documents.map((d) => sanitizeRow(Document, d));
      await Document.bulkCreate(cleanDocs, {
        transaction: t,
        updateOnDuplicate: Object.keys(Document.rawAttributes),
        validate: false,
        hooks: false,
      });
    }

    if (versions.length > 0) {
      await upsertRows(DocumentVersion, versions, t);
    }
    if (comments.length > 0) {
      await upsertRows(DocumentComment, comments, t);
    }
    if (logs.length > 0) {
      await upsertRows(DocumentLog, logs, t);
    }

    await t.commit();
  } catch (err) {
    await t.rollback();
    logger.error(`[Trash] Błąd przywracania katalogu #${item.entity_id}: ${err.message}`);
    const e = new Error(`Nie udało się przywrócić katalogu: ${err.message}`);
    e.status = 500;
    throw e;
  }

  const files = parseJSON(item.files, []);
  const fileResult = restoreFiles(files);
  await item.destroy();
  logger.info(`[Trash] Przywrócono katalog #${item.entity_id} (${item.title}) wraz z ${documents.length} dok.`);
  return { item, ...fileResult };
};

/**
 * Usuwa zadanie lub grupę/fazę z modułu Gantta wraz z podzadaniami i linkami,
 * przenosząc je do kosza systemowego.
 */
export const trashGanttTask = async (taskId, user) => {
  const task = await GanttTask.findByPk(taskId);
  if (!task) {
    const e = new Error('Nie znaleziono zadania Gantta');
    e.status = 404;
    throw e;
  }

  // Rekurencyjne zebranie wszystkich podzadań (jeśli task to grupa/faza o parent = task.id)
  const allTasksInProject = await GanttTask.findAll({ where: { project_id: task.project_id } });
  const childrenMap = new Map();
  for (const t of allTasksInProject) {
    if (t.parent) {
      if (!childrenMap.has(t.parent)) childrenMap.set(t.parent, []);
      childrenMap.get(t.parent).push(t);
    }
  }

  const collectSubtree = (parentId) => {
    const result = [];
    const queue = [...(childrenMap.get(parentId) || [])];
    while (queue.length > 0) {
      const cur = queue.shift();
      result.push(cur);
      const subs = childrenMap.get(cur.id) || [];
      queue.push(...subs);
    }
    return result;
  };

  const descendantTasks = collectSubtree(task.id);
  const allTaskIds = [task.id, ...descendantTasks.map((t) => t.id)];

  // Zbieramy powiązane linki (zależności)
  const links = await GanttLink.findAll({
    where: {
      [Op.or]: [
        { source: { [Op.in]: allTaskIds } },
        { target: { [Op.in]: allTaskIds } }
      ]
    }
  });

  const isGroup = task.type === 'project';
  const summary = {};
  if (descendantTasks.length > 0) summary['Podzadania'] = descendantTasks.length;
  if (links.length > 0) summary['Zależności'] = links.length;

  let trashItem = null;
  try {
    trashItem = await TrashItem.create({
      entity_type: 'gantt_task',
      entity_id: task.id,
      title: task.text,
      subtitle: isGroup
        ? `Grupa Gantt • ${descendantTasks.length} ${descendantTasks.length === 1 ? 'podzadanie' : 'podzadań'}`
        : `Zadanie Gantt • Status: ${task.task_status}`,
      deleted_by: user?.full_name || user?.username || null,
      deleted_by_id: user?.id || null,
      snapshot: {
        task: plain(task),
        subtasks: descendantTasks.map(plain),
        links: links.map(plain),
      },
      files: [],
      summary,
      total_size: 0,
    });
  } catch (err) {
    throw err;
  }

  const t = await sequelize.transaction();
  try {
    if (links.length > 0) {
      const linkIds = links.map((l) => l.id);
      await GanttLink.destroy({ where: { id: { [Op.in]: linkIds } }, transaction: t });
    }
    if (descendantTasks.length > 0) {
      for (const st of [...descendantTasks].reverse()) {
        await GanttTask.destroy({ where: { id: st.id }, transaction: t });
      }
    }
    await GanttTask.destroy({ where: { id: task.id }, transaction: t });
    await t.commit();
    logger.info(`[Trash] Przeniesiono zadanie/grupę Gantt #${task.id} (${task.text}) do kosza`);
    return trashItem;
  } catch (err) {
    await t.rollback();
    if (trashItem) await trashItem.destroy();
    throw err;
  }
};

/**
 * Przywraca zadanie / grupę Gantta wraz z podzadaniami i zależnościami.
 */
export const restoreGanttTask = async (item) => {
  const existing = await GanttTask.findByPk(item.entity_id);
  if (existing) {
    const e = new Error('Zadanie o tym ID już istnieje w systemie - nie można przywrócić.');
    e.status = 409;
    throw e;
  }

  const snapshot = parseJSON(item.snapshot, {});
  const task = snapshot.task || snapshot.record;
  if (!task) {
    const e = new Error('Brak danych zadania w migawce kosza');
    e.status = 500;
    throw e;
  }

  const subtasks = snapshot.subtasks || [];
  const links = snapshot.links || [];

  const t = await sequelize.transaction();
  try {
    const project = await GanttProject.findByPk(task.project_id, { transaction: t });
    if (!project) {
      throw new Error(`Projekt Gantta #${task.project_id} już nie istnieje w systemie`);
    }

    if (task.parent && task.parent !== 0) {
      const parentTask = await GanttTask.findByPk(task.parent, { transaction: t });
      if (!parentTask) task.parent = 0;
    }

    const cleanTask = sanitizeRow(GanttTask, task);
    await GanttTask.bulkCreate([cleanTask], { transaction: t, validate: false, hooks: false });

    if (subtasks.length > 0) {
      const cleanSub = subtasks.map((st) => sanitizeRow(GanttTask, st));
      await GanttTask.bulkCreate(cleanSub, {
        transaction: t,
        updateOnDuplicate: Object.keys(GanttTask.rawAttributes),
        validate: false,
        hooks: false,
      });
    }

    if (links.length > 0) {
      const allExistingTaskIds = new Set(
        (await GanttTask.findAll({ where: { project_id: task.project_id }, attributes: ['id'], transaction: t })).map((x) => x.id)
      );
      const validLinks = links
        .filter((l) => allExistingTaskIds.has(l.source) && allExistingTaskIds.has(l.target))
        .map((l) => sanitizeRow(GanttLink, l));
      if (validLinks.length > 0) {
        await GanttLink.bulkCreate(validLinks, {
          transaction: t,
          updateOnDuplicate: Object.keys(GanttLink.rawAttributes),
          validate: false,
          hooks: false,
        });
      }
    }

    await t.commit();
  } catch (err) {
    await t.rollback();
    logger.error(`[Trash] Błąd przywracania zadania Gantt #${item.entity_id}: ${err.message}`);
    const e = new Error(`Nie udało się przywrócić zadania: ${err.message}`);
    e.status = 500;
    throw e;
  }

  await item.destroy();
  logger.info(`[Trash] Przywrócono zadanie Gantt #${item.entity_id} (${item.title})`);
  return { item, restored: 0, missing: [] };
};

/**
 * Usuwa cały projekt Gantta (wraz ze wszystkimi zadaniami i powiązaniami), przenosząc do kosza.
 */
export const trashGanttProject = async (projectId, user) => {
  const project = await GanttProject.findByPk(projectId);
  if (!project) {
    const e = new Error('Nie znaleziono projektu Gantta');
    e.status = 404;
    throw e;
  }

  const tasks = await GanttTask.findAll({ where: { project_id: projectId } });
  const links = await GanttLink.findAll({ where: { project_id: projectId } });

  const summary = {};
  if (tasks.length > 0) summary['Zadania'] = tasks.length;
  if (links.length > 0) summary['Zależności'] = links.length;

  let trashItem = null;
  try {
    trashItem = await TrashItem.create({
      entity_type: 'gantt_project',
      entity_id: project.id,
      title: project.name,
      subtitle: `Harmonogram Gantt • ${tasks.length} ${tasks.length === 1 ? 'zadanie' : 'zadań'}`,
      deleted_by: user?.full_name || user?.username || null,
      deleted_by_id: user?.id || null,
      snapshot: {
        project: plain(project),
        tasks: tasks.map(plain),
        links: links.map(plain),
      },
      files: [],
      summary,
      total_size: 0,
    });
  } catch (err) {
    throw err;
  }

  const t = await sequelize.transaction();
  try {
    await GanttLink.destroy({ where: { project_id: projectId }, transaction: t });
    await GanttTask.destroy({ where: { project_id: projectId }, transaction: t });
    await GanttProject.destroy({ where: { id: projectId }, transaction: t });
    await t.commit();
    logger.info(`[Trash] Przeniesiono projekt Gantta #${project.id} (${project.name}) do kosza (${tasks.length} zadań)`);
    return trashItem;
  } catch (err) {
    await t.rollback();
    if (trashItem) await trashItem.destroy();
    throw err;
  }
};

/**
 * Przywraca usunięty projekt Gantta wraz ze wszystkimi zadaniami i powiązaniami.
 */
export const restoreGanttProject = async (item) => {
  const existing = await GanttProject.findByPk(item.entity_id);
  if (existing) {
    const e = new Error('Projekt Gantta o tym ID już istnieje w systemie - nie można przywrócić.');
    e.status = 409;
    throw e;
  }

  const snapshot = parseJSON(item.snapshot, {});
  const project = snapshot.project || snapshot.record;
  if (!project) {
    const e = new Error('Brak danych projektu w migawce');
    e.status = 500;
    throw e;
  }

  const tasks = snapshot.tasks || [];
  const links = snapshot.links || [];

  const t = await sequelize.transaction();
  try {
    const cleanProject = sanitizeRow(GanttProject, project);
    await GanttProject.bulkCreate([cleanProject], { transaction: t, validate: false, hooks: false });

    if (tasks.length > 0) {
      const cleanTasks = tasks.map((tk) => sanitizeRow(GanttTask, tk));
      await GanttTask.bulkCreate(cleanTasks, {
        transaction: t,
        updateOnDuplicate: Object.keys(GanttTask.rawAttributes),
        validate: false,
        hooks: false,
      });
    }

    if (links.length > 0) {
      const cleanLinks = links.map((l) => sanitizeRow(GanttLink, l));
      await GanttLink.bulkCreate(cleanLinks, {
        transaction: t,
        updateOnDuplicate: Object.keys(GanttLink.rawAttributes),
        validate: false,
        hooks: false,
      });
    }

    await t.commit();
  } catch (err) {
    await t.rollback();
    logger.error(`[Trash] Błąd przywracania projektu Gantt #${item.entity_id}: ${err.message}`);
    const e = new Error(`Nie udało się przywrócić projektu: ${err.message}`);
    e.status = 500;
    throw e;
  }

  await item.destroy();
  logger.info(`[Trash] Przywrócono projekt Gantt #${item.entity_id} (${item.title}) wraz z ${tasks.length} zadaniami`);
  return { item, restored: 0, missing: [] };
};

export const restoreTrashItem = async (id) => {
  const item = await TrashItem.findByPk(id);
  if (!item) {
    const e = new Error('Nie znaleziono wpisu w koszu');
    e.status = 404;
    throw e;
  }

  if (item.entity_type === 'folder') {
    return await restoreFolderItem(item);
  }
  if (item.entity_type === 'gantt_task') {
    return await restoreGanttTask(item);
  }
  if (item.entity_type === 'gantt_project') {
    return await restoreGanttProject(item);
  }

  const cfg = ENTITY_CONFIG[item.entity_type];
  if (!cfg) {
    const e = new Error(`Nieobsługiwany typ: ${item.entity_type}`);
    e.status = 400;
    throw e;
  }

  const existing = await cfg.model.findByPk(item.entity_id);
  if (existing) {
    const e = new Error('Obiekt o tym ID już istnieje w systemie - nie można przywrócić.');
    e.status = 409;
    throw e;
  }

  const snapshot = parseJSON(item.snapshot, {});
  const rawRecord = snapshot.record;
  if (!rawRecord || typeof rawRecord !== 'object') {
    const e = new Error('Brak danych rekordu w migawce kosza');
    e.status = 500;
    throw e;
  }

  const record = sanitizeRow(cfg.model, rawRecord);
  if (Object.keys(record).length === 0) {
    const e = new Error('Brak poprawnych atrybutów rekordu w migawce kosza');
    e.status = 500;
    throw e;
  }

  const t = await sequelize.transaction();
  try {
    if (cfg.beforeRestore) await cfg.beforeRestore(record, t);

    await cfg.model.bulkCreate([record], { transaction: t, validate: false, hooks: false });
    await restoreChildren(snapshot.children || [], t);
    if (cfg.afterRestore) await cfg.afterRestore(item, snapshot, t);

    await t.commit();
  } catch (err) {
    await t.rollback();
    logger.error(`[Trash] Błąd przywracania ${item.entity_type} #${item.entity_id}: ${err.message}`);
    const e = new Error(`Nie udało się przywrócić: ${err.message}`);
    e.status = 500;
    throw e;
  }

  const files = parseJSON(item.files, []);
  const fileResult = restoreFiles(files);
  await item.destroy();
  logger.info(`[Trash] Przywrócono ${item.entity_type} #${item.entity_id} (${item.title})`);
  return { item, ...fileResult };
};

// ---------- Trwałe usuwanie i retencja ----------

export const purgeTrashItem = async (id) => {
  const item = await TrashItem.findByPk(id);
  if (!item) {
    const e = new Error('Nie znaleziono wpisu w koszu');
    e.status = 404;
    throw e;
  }
  deleteTrashFiles(item.files || []);
  await item.destroy();
  return item;
};

export const getRetentionDays = async () => {
  try {
    const s = await SystemSetting.findOne({ where: { key: RETENTION_KEY } });
    if (!s) return DEFAULT_RETENTION_DAYS;
    const n = parseInt(s.value, 10);
    return Number.isNaN(n) || n < 0 ? DEFAULT_RETENTION_DAYS : n;
  } catch {
    return DEFAULT_RETENTION_DAYS;
  }
};

export const setRetentionDays = async (days) => {
  const value = String(days);
  const [setting, created] = await SystemSetting.findOrCreate({ where: { key: RETENTION_KEY }, defaults: { value } });
  if (!created) {
    setting.value = value;
    await setting.save();
  }
};

export const purgeExpiredTrash = async () => {
  const days = await getRetentionDays();
  if (!days) return 0; // 0 = nie usuwaj automatycznie
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const expired = await TrashItem.findAll({ where: { createdAt: { [Op.lt]: cutoff } } });
  for (const item of expired) {
    deleteTrashFiles(item.files || []);
    await item.destroy();
  }
  if (expired.length) logger.info(`[Trash] Automatycznie usunięto ${expired.length} przeterminowanych elementów kosza (retencja: ${days} dni)`);
  return expired.length;
};

export const startTrashCron = () => {
  // Codziennie o 02:30
  cron.schedule('30 2 * * *', () => {
    purgeExpiredTrash().catch((err) => logger.error('[Trash] Błąd automatycznego czyszczenia: ' + err.message));
  });
  // Jednorazowe czyszczenie po starcie serwera
  setTimeout(() => purgeExpiredTrash().catch(() => {}), 15000);
};
