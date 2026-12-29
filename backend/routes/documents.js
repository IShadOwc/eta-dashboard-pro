import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import multer from 'multer';
import { multerFileFilter } from '../utils/security.js';
import mammoth from 'mammoth';
import { protect } from '../middleware/authMiddleware.js';
import Document from '../models/Document.js';
import DocumentVersion from '../models/DocumentVersion.js';
import DocumentComment from '../models/DocumentComment.js';
import DocumentFolder from '../models/DocumentFolder.js';
import DocumentLog from '../models/DocumentLog.js';
import User from '../models/User.js';
import { Sequelize, Op } from 'sequelize';
import sequelize from '../config/db.js';
import logger from '../utils/logger.js';
import { sendNotification } from '../services/notificationService.js';
import { trashEntity, rollbackTrash, trashFolder } from '../services/trashService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

// ==================== UPRAWNIENIA MODUŁU DOKUMENTY ====================
const hasDocReadPermission = (user) => {
  if (!user) return false;
  if (user.is_admin) return true;
  const perms = user.permissions || {};
  const docPerms = perms.documents || {};
  if (typeof docPerms.read === 'boolean') return docPerms.read;
  if (perms._pages?.dashboard && typeof perms._pages.dashboard.documents === 'boolean') {
    return perms._pages.dashboard.documents;
  }
  return false;
};

const hasDocWritePermission = (user) => {
  if (!user) return false;
  if (user.is_admin) return true;
  const perms = user.permissions || {};
  return Boolean(perms.documents?.write);
};

const isDocumentParticipant = (user, doc, roles = ['owner', 'pm']) => {
  if (!user || !doc) return false;
  if (user.is_admin) return true;
  const uid = Number(user.id);
  const checks = {
    owner:
      (doc.creator_id && Number(doc.creator_id) === uid) ||
      (user.full_name && doc.created_by === user.full_name) ||
      (user.username && doc.created_by === user.username),
    pm: Boolean(doc.pm_id && Number(doc.pm_id) === uid),
    reviewer: Boolean(doc.reviewer_id && Number(doc.reviewer_id) === uid),
    approver: Boolean(doc.approver_id && Number(doc.approver_id) === uid)
  };
  return roles.some((r) => checks[r]);
};

// Każdy endpoint w /api/documents wymaga co najmniej uprawnienia odczytu.
// Uprawnienie zapisu jest wymagane domyślnie dla mutacji, z wyjątkiem ścieżek współpracy/workflow
// (propozycja korekty, komentarze, akcje przypisanego autora/weryfikatora/zatwierdzającego/PM),
// które weryfikują uprawnienia indywidualnie na poziomie konkretnego dokumentu.
const PARTICIPANT_OR_COLLAB_PATTERNS = [
  { method: 'POST', regex: /^\/\d+\/versions\/correction\/?$/ },
  { method: 'POST', regex: /^\/\d+\/request-correction\/?$/ },
  { method: 'POST', regex: /^\/\d+\/versions\/?$/ },
  { method: 'PUT', regex: /^\/\d+\/?$/ },
  { method: 'POST', regex: /^\/\d+\/reject\/?$/ },
  { method: 'PUT', regex: /^\/\d+\/acknowledge-update\/?$/ },
  { method: 'PUT', regex: /^\/\d+\/clear-parent-update\/?$/ },
  { method: 'POST', regex: /^\/\d+\/comments\/?$/ },
  { method: 'PATCH', regex: /^\/\d+\/comments\/\d+\/status\/?$/ }
];

router.use((req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Brak autoryzacji' });
  }
  if (req.user.is_admin) {
    return next();
  }
  if (!hasDocReadPermission(req.user)) {
    logger.warn(`Odmowa dostępu do documents (read - ${req.method}) dla ${req.user.username}`);
    return res.status(403).json({
      message: 'Odmowa dostępu. Nie masz uprawnień do modułu Dokumenty.'
    });
  }
  if (req.method === 'GET' || hasDocWritePermission(req.user)) {
    return next();
  }

  const isAllowedCollabOrParticipantRoute = PARTICIPANT_OR_COLLAB_PATTERNS.some(
    (p) => p.method === req.method && p.regex.test(req.path)
  );
  if (isAllowedCollabOrParticipantRoute) {
    return next();
  }

  logger.warn(`Odmowa dostępu do documents (write - ${req.method} ${req.path}) dla ${req.user.username}`);
  return res.status(403).json({
    message: 'Odmowa dostępu. Nie masz uprawnień do zapisu w module Dokumenty.'
  });
});

// Automatyczne upewnienie się, że tabela document_logs ma wymagane kolumny dla załączników
const ensureDocLogColumns = async () => {
  try {
    await sequelize.query('ALTER TABLE document_logs ADD COLUMN file_path TEXT NULL');
  } catch (e) { }
  try {
    await sequelize.query('ALTER TABLE document_logs ADD COLUMN file_name VARCHAR(255) NULL');
  } catch (e) { }
};
ensureDocLogColumns();

// Automatyczna synchronizacja statusów wersji w całej bazie (usuwa niespójne 'submitted' na odrzuconych/szkicowych dokumentach)
const syncAllExistingDocumentVersionStatuses = async () => {
  try {
    // 1. Ustawienie statusu najnowszej wersji każdego dokumentu na zgodny ze statusem dokumentu (jeśli to nie pending_correction)
    await sequelize.query(`
      UPDATE document_versions dv
      INNER JOIN (
        SELECT document_id, MAX(id) AS max_id 
        FROM document_versions 
        GROUP BY document_id
      ) latest ON dv.id = latest.max_id
      INNER JOIN documents d ON dv.document_id = d.id
      SET dv.status = CASE 
        WHEN d.status IN ('ZGŁOSZONO DO WERYFIKACJI', 'DO_WERYFIKACJI') THEN 'submitted'
        WHEN d.status = 'ZWERYFIKOWANY' THEN 'verified'
        WHEN d.status = 'ZATWIERDZONY' THEN 'approved'
        WHEN d.status = 'ODRZUCONY' THEN 'rejected'
        WHEN d.status = 'ARCHIWUM' THEN 'archived'
        ELSE 'draft'
      END
      WHERE dv.status != 'pending_correction';
    `);

    // 2. Wszystkie starsze wersje / zastąpione pliki przestawione na 'archived'
    await sequelize.query(`
      UPDATE document_versions dv
      INNER JOIN (
        SELECT document_id, MAX(id) AS max_id 
        FROM document_versions 
        GROUP BY document_id
      ) latest ON dv.document_id = latest.document_id AND dv.id != latest.max_id
      SET dv.status = 'archived'
      WHERE dv.status != 'pending_correction';
    `);

    // 3. Synchronizuj current_version dokumentu z najnowszą wersją z document_versions (jeśli różna i nie jest to korekta odrzucona)
    await sequelize.query(`
      UPDATE documents d
      INNER JOIN (
        SELECT dv1.document_id, dv1.version_string
        FROM document_versions dv1
        INNER JOIN (
          SELECT document_id, MAX(id) AS max_id
          FROM document_versions
          WHERE status != 'rejected'
          GROUP BY document_id
        ) latest ON dv1.id = latest.max_id
      ) lv ON d.id = lv.document_id
      SET d.current_version = lv.version_string
      WHERE lv.version_string IS NOT NULL
        AND lv.version_string != ''
        AND (d.current_version IS NULL OR d.current_version = 'v00' OR d.current_version != lv.version_string)
        AND NOT (lv.version_string = 'v00' AND d.current_version IS NOT NULL AND d.current_version != 'v00');
    `);
  } catch (e) { }
};
syncAllExistingDocumentVersionStatuses();

// Folder przechowywania dokumentów
const DOCUMENTS_DIR = path.resolve(__dirname, '../uploads/documents');
if (!fs.existsSync(DOCUMENTS_DIR)) {
  fs.mkdirSync(DOCUMENTS_DIR, { recursive: true });
}

// Sanitizacja nazwy katalogu
const sanitizeFolderName = (name) => {
  if (!name) return 'Dokumenty';
  return name
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/gi, 'l')
    .replace(/[^a-zA-Z0-9_\-\.]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Dokumenty';
};

// Określenie nazwy folderu kategorii dla dokumentu (np. 'Dokumenty', 'Faza_przygotowawcza')
const resolveCategoryFolderName = async (doc) => {
  if (doc?.folder_id) {
    try {
      const folder = await DocumentFolder.findByPk(doc.folder_id);
      if (folder && folder.name) return sanitizeFolderName(folder.name);
    } catch (e) { }
  }
  if (doc?.file_path) {
    const parts = doc.file_path.replace(/\\/g, '/').replace(/^(\/?uploads\/?|\/?documents\/)+/i, '').split('/');
    if (parts.length > 2) {
      return sanitizeFolderName(parts[0]);
    }
  }
  return 'Dokumenty';
};

// Określenie nazwy podfolderu dokumentu (np. 'P-2026091500v01')
const resolveDocFolderName = (doc) => {
  const docNum = doc?.document_number || `doc_${doc?.id || 'unknown'}`;
  return sanitizeFolderName(docNum);
};

// Zapewnienie istnienia katalogu dokumentu i ewentualna zmiana nazwy z poprzedniej wersji
const ensureDocumentDirectory = async (doc, oldDocNumber = null, transaction = null) => {
  const categoryFolder = await resolveCategoryFolderName(doc);
  const newDocFolder = resolveDocFolderName(doc);
  const targetDir = path.join(DOCUMENTS_DIR, categoryFolder, newDocFolder);

  // Jeśli poprzedni numer dokumentu był inny, sprawdź czy istnieje poprzedni katalog do aktualizacji
  if (oldDocNumber) {
    const oldDocFolder = sanitizeFolderName(oldDocNumber);
    if (oldDocFolder !== newDocFolder) {
      const oldDir = path.join(DOCUMENTS_DIR, categoryFolder, oldDocFolder);
      if (fs.existsSync(oldDir)) {
        try {
          if (!fs.existsSync(targetDir)) {
            fs.renameSync(oldDir, targetDir);
            logger.info(`Zaktualizowano nazwę katalogu dokumentu z ${oldDocFolder} na ${newDocFolder}`);

            // Zaktualizuj ścieżki w bazie dla starych wersji tego dokumentu
            const oldPrefix = `${categoryFolder}/${oldDocFolder}/`;
            const newPrefix = `${categoryFolder}/${newDocFolder}/`;
            await sequelize.query(
              `UPDATE document_versions SET file_path = REPLACE(file_path, ?, ?) WHERE document_id = ?`,
              { replacements: [oldPrefix, newPrefix, doc.id], transaction }
            );
            if (doc.file_path && doc.file_path.includes(oldDocFolder)) {
              doc.file_path = doc.file_path.replace(oldDocFolder, newDocFolder);
            }
          }
        } catch (err) {
          logger.error(`Błąd podczas zmiany nazwy katalogu dokumentu: ${err.message}`);
        }
      }
    }
  }

  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  return { categoryFolder, docFolder: newDocFolder, targetDir };
};

// Mapowanie statusu dokumentu (PL) na status wersji (EN)
const mapDocStatusToVersionStatus = (docStatus) => {
  switch (docStatus) {
    case 'ZGŁOSZONO DO WERYFIKACJI':
    case 'DO_WERYFIKACJI':
      return 'submitted';
    case 'ZWERYFIKOWANY':
      return 'verified';
    case 'ZATWIERDZONY':
      return 'approved';
    case 'ODRZUCONY':
      return 'rejected';
    case 'ARCHIWUM':
      return 'archived';
    case 'SZKIC':
    default:
      return 'draft';
  }
};

// Synchronizacja statusu wersji: najnowszy plik dostaje bieżący status dokumentu, a starsze zastąpione stają się 'draft'
const syncDocumentVersionStatuses = async (documentId, currentDocStatus, transaction = null) => {
  try {
    const versions = await DocumentVersion.findAll({
      where: { document_id: documentId },
      order: [['createdAt', 'DESC'], ['id', 'DESC']],
      transaction
    });
    if (!versions || versions.length === 0) return;

    const targetLatestStatus = mapDocStatusToVersionStatus(currentDocStatus);
    const [latestVer, ...olderVers] = versions;

    // Najnowszy plik otrzymuje bieżący status dokumentu
    if (latestVer && latestVer.status !== targetLatestStatus && latestVer.status !== 'pending_correction') {
      latestVer.status = targetLatestStatus;
      await latestVer.save({ transaction });
    }

    // Starsze zastąpione pliki: jeśli miały aktywny status weryfikacji, przechodzą w 'draft' (Szkic)
    for (const oldVer of olderVers) {
      if (['submitted', 'verified'].includes(oldVer.status)) {
        oldVer.status = 'draft';
        await oldVer.save({ transaction });
      }
    }
  } catch (err) {
    logger.error(`Błąd synchronizacji statusów wersji dla dokumentu ${documentId}: ${err.message}`);
  }
};

// Wyszukiwanie pliku na dysku (w dedykowanym folderze, w uploads/documents lub rekursywnie)
const resolveDocumentFilePath = (filePath, categoryFolder = null, docFolder = null) => {
  if (!filePath) return null;
  const cleanRel = filePath.replace(/\\/g, '/').replace(/^(\/?uploads\/?|\/?documents\/)+/i, '');
  const filename = path.basename(filePath);

  const candidates = [
    path.join(DOCUMENTS_DIR, cleanRel),
  ];

  if (categoryFolder && docFolder) {
    candidates.push(path.join(DOCUMENTS_DIR, categoryFolder, docFolder, filename));
  }
  candidates.push(path.join(DOCUMENTS_DIR, filename));

  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) {
      return c;
    }
  }

  // Rekursywne przeszukanie
  const searchRecursive = (dir) => {
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          const found = searchRecursive(full);
          if (found) return found;
        } else if (entry.isFile() && entry.name.toLowerCase() === filename.toLowerCase()) {
          return full;
        }
      }
    } catch (e) { }
    return null;
  };

  return searchRecursive(DOCUMENTS_DIR);
};

// Multer config for document uploads
const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, DOCUMENTS_DIR);
  },
  filename(req, file, cb) {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1E6)}`;
    const ext = path.extname(file.originalname);
    const baseName = path.basename(file.originalname, ext).replace(/\s+/g, '_');
    cb(null, `${uniqueSuffix}-${baseName}${ext}`);
  }
});

const upload = multer({
  storage,
  fileFilter: multerFileFilter,
  limits: { fileSize: 100 * 1024 * 1024 } // 100MB limit
});

// ==================== FOLDERY ====================

// Pobierz wszystkie foldery i ich drzewo
router.get('/folders', async (req, res) => {
  try {
    const folders = await DocumentFolder.findAll({
      include: [
        { model: Document, as: 'documents' },
        { model: DocumentFolder, as: 'subfolders' }
      ]
    });
    res.json(folders);
  } catch (error) {
    logger.error('Error fetching folders:', error);
    res.status(500).json({ message: 'Błąd pobierania folderów', error: error.message });
  }
});

router.post('/folders', async (req, res) => {
  try {
    const folder = await DocumentFolder.create(req.body);
    res.status(201).json(folder);
  } catch (error) {
    logger.error('Error creating folder:', error);
    res.status(500).json({ message: 'Błąd tworzenia folderu', error: error.message });
  }
});

router.put('/folders/:id', async (req, res) => {
  try {
    const folder = await DocumentFolder.findByPk(req.params.id);
    if (!folder) return res.status(404).json({ message: 'Nie znaleziono folderu' });
    await folder.update(req.body);
    res.json(folder);
  } catch (error) {
    logger.error('Error updating folder:', error);
    res.status(500).json({ message: 'Błąd aktualizacji folderu', error: error.message });
  }
});

router.delete('/folders/:id', async (req, res) => {
  try {
    const folder = await DocumentFolder.findByPk(req.params.id);
    if (!folder) return res.status(404).json({ message: 'Nie znaleziono folderu' });
    await trashFolder(req.params.id, req.user);
    res.json({ message: 'Katalog przeniesiony do kosza' });
  } catch (error) {
    logger.error('Error deleting folder:', error);
    res.status(500).json({ message: 'Błąd usuwania folderu', error: error.message });
  }
});

// ==================== DOKUMENTY ====================

// Pobierz wszystkie
router.get('/', async (req, res) => {
  try {
    const whereClause = {};
    if (req.query.folder_id !== undefined) {
      if (req.query.folder_id === 'null' || req.query.folder_id === '') {
        whereClause.folder_id = null;
      } else {
        whereClause.folder_id = req.query.folder_id;
      }
    }

    let documents;
    try {
      documents = await Document.findAll({
        where: whereClause,
        include: [
          { model: DocumentFolder, as: 'folder' },
          { model: DocumentVersion, as: 'versions' },
          { model: DocumentLog, as: 'logs' },
          { model: User, as: 'reviewer', attributes: ['id', 'username', 'full_name'] },
          { model: User, as: 'approver', attributes: ['id', 'username', 'full_name'] }
        ],
        order: [['createdAt', 'DESC']]
      });
    } catch (dbErr) {
      // Auto-heal: jeśli brak kolumny w document_logs, dodaj ją natychmiast
      if (dbErr.message && (dbErr.message.includes('file_path') || dbErr.message.includes('file_name') || dbErr.message.includes('Unknown column'))) {
        logger.warn('Wykryto brakującą kolumnę w document_logs, uruchamiam automatyczne ALTER TABLE...');
        await ensureDocLogColumns();
        try {
          documents = await Document.findAll({
            where: whereClause,
            include: [
              { model: DocumentFolder, as: 'folder' },
              { model: DocumentVersion, as: 'versions' },
              { model: DocumentLog, as: 'logs' },
              { model: User, as: 'reviewer', attributes: ['id', 'username', 'full_name'] },
              { model: User, as: 'approver', attributes: ['id', 'username', 'full_name'] }
            ],
            order: [['createdAt', 'DESC']]
          });
        } catch (retryErr) {
          // Bezpieczny fallback bez tabeli logów na liście głównej (aby strona i testy nigdy nie zwracały 500)
          documents = await Document.findAll({
            where: whereClause,
            include: [
              { model: DocumentFolder, as: 'folder' },
              { model: DocumentVersion, as: 'versions' },
              { model: User, as: 'reviewer', attributes: ['id', 'username', 'full_name'] },
              { model: User, as: 'approver', attributes: ['id', 'username', 'full_name'] }
            ],
            order: [['createdAt', 'DESC']]
          });
        }
      } else {
        throw dbErr;
      }
    }

    res.json(documents);
  } catch (error) {
    logger.error('Error fetching documents:', error);
    res.status(500).json({ message: 'Błąd pobierania', error: error.message });
  }
});

// Zdobądź proponowany numer dokumentu
router.get('/next-number', async (req, res) => {
  try {
    const { type } = req.query;
    if (!type) return res.status(400).json({ message: 'Brak typu dokumentu' });

    const typeLetter = type.charAt(0).toUpperCase();
    const now = new Date();
    const dateStr = now.getFullYear().toString() +
      (now.getMonth() + 1).toString().padStart(2, '0') +
      now.getDate().toString().padStart(2, '0');

    const prefix = `${typeLetter}-${dateStr}`;

    const { Op } = await import('sequelize');
    const todayDocs = await Document.findAll({
      where: {
        document_number: {
          [Op.like]: `${prefix}%`
        }
      },
      order: [['document_number', 'DESC']],
      limit: 1
    });

    let nextIndex = 0;
    if (todayDocs.length > 0 && todayDocs[0].document_number) {
      const match = todayDocs[0].document_number.match(new RegExp(`${prefix}(\\d{2})v`));
      if (match && match[1]) {
        nextIndex = parseInt(match[1], 10) + 1;
      }
    }

    const generatedNumber = `${prefix}${nextIndex.toString().padStart(2, '0')}v00`;
    res.json({ document_number: generatedNumber });
  } catch (error) {
    logger.error('Error fetching next number:', error);
    res.status(500).json({ message: 'Błąd generowania numeru', error: error.message });
  }
});

// ==================== GENERATOR PROJEKTÓW I SZABLONY ====================

// Upewnij się, że katalog na szablony istnieje jako fallback
const TEMPLATES_DIR = path.resolve(__dirname, '../templates');
if (!fs.existsSync(TEMPLATES_DIR)) {
  try { fs.mkdirSync(TEMPLATES_DIR, { recursive: true }); } catch (e) { }
}

// Pomocnicza funkcja do znajdowania dokumentu szablonu w bazie (Q-2019100200)
const findTemplateDocument = async () => {
  // 1. Szukaj po fladze is_template
  let doc = await Document.findOne({
    where: { is_template: true },
    order: [['id', 'DESC']]
  });

  // 2. Szukaj po numerze bazowym Q-2019100200
  if (!doc) {
    doc = await Document.findOne({
      where: {
        document_number: { [Op.like]: 'Q-2019100200%' }
      },
      order: [['id', 'DESC']]
    });
  }

  // 3. Szukaj po tytule "Szablon dokumentu"
  if (!doc) {
    doc = await Document.findOne({
      where: {
        title: { [Op.like]: '%Szablon dokumentu%' }
      },
      order: [['id', 'DESC']]
    });
  }

  return doc;
};

// Pomocnicza funkcja do wyszukiwania fizycznego pliku szablonu na dysku
const resolveTemplateFilePath = (doc) => {
  const possiblePaths = [];

  // Ścieżki z rekordu dokumentu
  if (doc && doc.file_path) {
    const cleanRel = doc.file_path.replace(/\\/g, '/').replace(/^(\/?uploads\/?|\/?documents\/)+/i, '');
    possiblePaths.push(path.join(DOCUMENTS_DIR, cleanRel));
    possiblePaths.push(path.join(DOCUMENTS_DIR, path.basename(doc.file_path)));
    possiblePaths.push(path.resolve(__dirname, '../../Documents', cleanRel));
    possiblePaths.push(path.resolve(__dirname, '../../Documents', path.basename(doc.file_path)));
  }

  // Sprawdź dedykowany folder backend/templates/
  if (fs.existsSync(TEMPLATES_DIR)) {
    try {
      const files = fs.readdirSync(TEMPLATES_DIR).filter(f => {
        const ext = path.extname(f).toLowerCase();
        return ['.docx', '.dotx', '.doc'].includes(ext);
      });
      if (files.length > 0) {
        const matched = files.find(f => f.includes('Q-2019100200')) || files[0];
        possiblePaths.push(path.join(TEMPLATES_DIR, matched));
      }
    } catch (e) { }
  }

  // Sprawdź folder Documents/ z ewentualnym podfolderem Q-2019100200...
  const rootDocs = path.resolve(__dirname, '../../Documents');
  if (fs.existsSync(rootDocs)) {
    try {
      const docEntries = fs.readdirSync(rootDocs);
      for (const entry of docEntries) {
        if (entry.includes('Q-2019100200') || entry.includes('Szablon')) {
          const subDir = path.join(rootDocs, entry);
          if (fs.existsSync(subDir) && fs.statSync(subDir).isDirectory()) {
            const subFiles = fs.readdirSync(subDir).filter(f => f.toLowerCase().endsWith('.docx') || f.toLowerCase().endsWith('.dotx'));
            for (const sf of subFiles) {
              possiblePaths.push(path.join(subDir, sf));
            }
          } else if (entry.toLowerCase().endsWith('.docx') || entry.toLowerCase().endsWith('.dotx')) {
            possiblePaths.push(subDir);
          }
        }
      }
    } catch (e) { }
  }

  for (const p of possiblePaths) {
    if (p && fs.existsSync(p) && fs.statSync(p).isFile()) {
      return p;
    }
  }

  return null;
};

// Pobierz informacje o aktualnym dokumencie szablonu
router.get('/generator/template-info', async (req, res) => {
  try {
    const doc = await findTemplateDocument();

    // Sprawdź najnowszą wersję w DocumentVersion
    let latestVersion = null;
    if (doc) {
      try {
        latestVersion = await DocumentVersion.findOne({
          where: { document_id: doc.id },
          order: [['id', 'DESC']]
        });
      } catch (e) { }
    }

    const filePath = latestVersion?.file_path || doc?.file_path;
    const fullPath = resolveTemplateFilePath(doc ? { ...doc.toJSON(), file_path: filePath } : null);

    if (!doc && !fullPath) {
      return res.json({
        status: 'not_found',
        hasTemplate: false,
        document: null
      });
    }

    const docNum = doc?.document_number || (fullPath ? path.basename(fullPath, path.extname(fullPath)) : 'Q-2019100200v04');
    const curVer = doc?.current_version || (docNum.match(/v\d+$/i)?.[0] || 'v04');

    res.json({
      status: 'success',
      hasTemplate: true,
      document: {
        id: doc ? doc.id : null,
        document_number: docNum,
        title: doc?.title || 'Szablon dokumentu',
        current_version: curVer,
        status: doc?.status || 'ZATWIERDZONY',
        hasFile: !!fullPath,
        filename: fullPath ? path.basename(fullPath) : `${docNum}.docx`
      }
    });
  } catch (error) {
    logger.error('Error fetching template info:', error);
    res.status(500).json({ message: 'Błąd pobierania informacji o szablonie', error: error.message });
  }
});

// Pobierz fizyczny plik szablonu
router.get('/generator/template-download', async (req, res) => {
  try {
    const doc = await findTemplateDocument();
    let latestVersion = null;
    if (doc) {
      try {
        latestVersion = await DocumentVersion.findOne({
          where: { document_id: doc.id },
          order: [['id', 'DESC']]
        });
      } catch (e) { }
    }

    const filePath = latestVersion?.file_path || doc?.file_path;
    const fullPath = resolveTemplateFilePath(doc ? { ...doc.toJSON(), file_path: filePath } : null);

    if (!fullPath || !fs.existsSync(fullPath)) {
      return res.status(404).json({ message: 'Plik szablonu nie został znaleziony na serwerze.' });
    }

    const ext = path.extname(fullPath) || '.docx';
    const downloadFilename = doc?.document_number
      ? `${doc.document_number.replace(/[\\/:*?"<>|]/g, '_')}${ext}`
      : path.basename(fullPath);

    res.download(fullPath, downloadFilename);
  } catch (error) {
    logger.error('Error downloading template:', error);
    res.status(500).json({ message: 'Błąd pobierania szablonu', error: error.message });
  }
});

// Pobierz szablony generatora
router.get('/generator/templates', async (req, res) => {
  try {
    const templatesPath = path.resolve(__dirname, '../config/project_templates.json');
    if (!fs.existsSync(templatesPath)) {
      return res.json([]);
    }
    const data = fs.readFileSync(templatesPath, 'utf8');
    res.json(JSON.parse(data));
  } catch (error) {
    logger.error('Error fetching project templates:', error);
    res.status(500).json({ message: 'Błąd pobierania szablonów', error: error.message });
  }
});

// Generuj projekt z szablonu
router.post('/generator/generate', async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { project_name, folder_id, documents, created_by } = req.body;

    // 1. Ustal folder docelowy projektu
    let targetFolderId = folder_id;
    let targetFolderName = project_name;

    if (!targetFolderId && project_name) {
      const newFolder = await DocumentFolder.create({
        name: project_name,
        color: '#3b82f6'
      }, { transaction: t });
      targetFolderId = newFolder.id;
    }

    // 2. Mapowanie podfolderów by ich nie dublować w ramach fazy
    const phaseFolders = {};

    let createdCount = 0;

    for (const docReq of documents) {
      const { phase_name, doc_name, doc_type, creator_id, verifier_id, approver_id } = docReq;

      // Tworzenie/wyszukiwanie folderu fazy
      let phaseFolderId;
      if (phaseFolders[phase_name]) {
        phaseFolderId = phaseFolders[phase_name];
      } else {
        let pFolder = null;
        if (targetFolderId) {
          pFolder = await DocumentFolder.findOne({
            where: { name: phase_name, parent_id: targetFolderId },
            transaction: t
          });
        }

        if (!pFolder) {
          pFolder = await DocumentFolder.create({
            name: phase_name,
            parent_id: targetFolderId,
            color: '#8b5cf6'
          }, { transaction: t });
        }

        phaseFolders[phase_name] = pFolder.id;
        phaseFolderId = pFolder.id;
      }

      // Tworzenie pustego dokumentu
      const typeLetter = (doc_type || 'Specyfikacja').charAt(0).toUpperCase();
      const now = new Date();
      const dateStr = now.getFullYear().toString() + (now.getMonth() + 1).toString().padStart(2, '0') + now.getDate().toString().padStart(2, '0');
      const prefix = `${typeLetter}-${dateStr}`;

      const { Op } = await import('sequelize');
      const todayDocs = await Document.findAll({
        where: { document_number: { [Op.like]: `${prefix}%` } },
        order: [['document_number', 'DESC']],
        limit: 1,
        transaction: t
      });
      let nextIndex = 0;
      if (todayDocs.length > 0 && todayDocs[0].document_number) {
        const match = todayDocs[0].document_number.match(new RegExp(`${prefix}(\\d{2})v`));
        if (match && match[1]) nextIndex = parseInt(match[1], 10) + 1;
      }
      const generatedNumber = `${prefix}${nextIndex.toString().padStart(2, '0')}v00`;

      const doc = await Document.create({
        document_number: generatedNumber,
        title: doc_name,
        description: 'Dokument wygenerowany z szablonu',
        language: 'PL',
        document_type: doc_type,
        status: 'SZKIC',
        folder_id: phaseFolderId,
        created_by: created_by || 'System',
        creator_id: creator_id || null,
        verifier_id: verifier_id || null,
        approver_id: approver_id || null,
        current_version: 'v00'
      }, { transaction: t });

      await DocumentLog.create({
        document_id: doc.id,
        action: 'Utworzenie',
        description: 'Dokument został wygenerowany z szablonu projektu',
        user_name: created_by || 'System'
      }, { transaction: t });

      createdCount++;
    }

    await t.commit();
    res.status(201).json({ message: 'Zakończono', createdCount, projectFolderId: targetFolderId });
  } catch (error) {
    await t.rollback();
    logger.error('Error generating project:', error);
    res.status(500).json({ message: 'Błąd generowania projektu', error: error.message });
  }
});

// Pobierz pojedynczy
router.get('/:id', async (req, res) => {
  try {
    const doc = await Document.findByPk(req.params.id, {
      include: [
        { model: DocumentFolder, as: 'folder' },
        { model: DocumentVersion, as: 'versions' },
        { model: DocumentLog, as: 'logs' },
        {
          model: DocumentComment,
          as: 'comments',
          where: { parent_id: null },
          required: false,
          include: [
            {
              model: DocumentComment,
              as: 'replies',
              required: false,
              include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name'] }]
            },
            { model: User, as: 'user', attributes: ['id', 'username', 'full_name'] }
          ]
        },
        { model: User, as: 'reviewer', attributes: ['id', 'username', 'full_name'] },
        { model: User, as: 'approver', attributes: ['id', 'username', 'full_name'] },
        { model: Document, as: 'parent', attributes: ['id', 'document_number', 'title', 'status', 'document_type'] },
        { model: Document, as: 'children', attributes: ['id', 'document_number', 'title', 'status', 'document_type'] }
      ],
    });
    if (!doc) return res.status(404).json({ message: 'Nie znaleziono' });

    const docObj = doc.toJSON();

    try {
      const [parentRows] = await sequelize.query(`
        SELECT d.id, d.document_number, d.title, d.status, d.document_type
        FROM documents d
        JOIN document_relations r ON r.parent_id = d.id
        WHERE r.child_id = ?
      `, { replacements: [doc.id] });

      const [childRows] = await sequelize.query(`
        SELECT d.id, d.document_number, d.title, d.status, d.document_type
        FROM documents d
        JOIN document_relations r ON r.child_id = d.id
        WHERE r.parent_id = ?
      `, { replacements: [doc.id] });

      docObj.parents = parentRows || [];
      if (docObj.parents.length === 0 && doc.parent) {
        docObj.parents = [doc.parent];
      }

      const existingChildIds = new Set((childRows || []).map(c => c.id));
      const legacyChildren = doc.children || [];
      const mergedChildren = [...(childRows || [])];
      for (const lc of legacyChildren) {
        if (!existingChildIds.has(lc.id)) {
          mergedChildren.push(lc);
        }
      }
      docObj.children = mergedChildren;
    } catch (relErr) {
      docObj.parents = doc.parent ? [doc.parent] : [];
      docObj.children = doc.children || [];
    }

    res.json(docObj);
  } catch (error) {
    logger.error('Error fetching document:', error);
    res.status(500).json({ message: 'Błąd serwera', error: error.message });
  }
});

// Tworzenie (z plikiem)
router.post('/', upload.single('file'), async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const {
      document_number: provided_document_number,
      title, description, language, document_type,
      project_scope, status, folder_id, created_by, creator_id, reviewer_id, approver_id, tags,
      custom_version, is_historical, classification, pm_id, parent_document_id
    } = req.body;


    let tagsArray = [];
    if (tags) {
      try { tagsArray = JSON.parse(tags); } catch (e) { tagsArray = tags.split(','); }
    }

    // Auto-generate document_number if not provided
    let generatedNumber = provided_document_number || '';
    if (req.body.is_external === 'true' || req.body.is_external === true) {
      generatedNumber = ''; // Nie nadawaj wewnętrznego numeru
    } else if (!generatedNumber && document_type) {
      const typeLetter = document_type.charAt(0).toUpperCase();
      const now = new Date();
      const dateStr = now.getFullYear().toString() +
        (now.getMonth() + 1).toString().padStart(2, '0') +
        now.getDate().toString().padStart(2, '0');

      const prefix = `${typeLetter}-${dateStr}`;

      const { Op } = await import('sequelize');
      const todayDocs = await Document.findAll({
        where: {
          document_number: {
            [Op.like]: `${prefix}%`
          }
        },
        order: [['document_number', 'DESC']],
        limit: 1,
        transaction: t
      });

      let nextIndex = 0;
      if (todayDocs.length > 0 && todayDocs[0].document_number) {
        const match = todayDocs[0].document_number.match(new RegExp(`${prefix}(\\d{2})v`));
        if (match && match[1]) {
          nextIndex = parseInt(match[1], 10) + 1;
        }
      }

      generatedNumber = `${prefix}${nextIndex.toString().padStart(2, '0')}${custom_version || 'v00'}`;
    } else if (generatedNumber && is_historical && custom_version && !generatedNumber.includes('v')) {
      generatedNumber = `${generatedNumber}${custom_version}`;
    } else if (generatedNumber && is_historical && custom_version && generatedNumber.includes('v')) {
      generatedNumber = generatedNumber.split('v')[0] + custom_version;
    }

    // Duplicate Check
    if (generatedNumber) {
      const existing = await Document.findOne({ where: { document_number: generatedNumber }, transaction: t });
      if (existing) {
        await t.rollback();
        return res.status(409).json({ message: `Konflikt: Numer dokumentu ${generatedNumber} jest już zajęty. Zmień go lub wygeneruj ponownie.` });
      }
    }

    const doc = await Document.create({
      document_number: generatedNumber,
      title,
      description,
      language: language || 'PL',
      document_type,
      project_scope,
      status: status || 'SZKIC',
      previous_status: null,
      classification: classification || 'Niezastrzeżone',
      folder_id: folder_id || null,
      created_by,
      creator_id: creator_id || null,
      reviewer_id: reviewer_id || null,
      approver_id: approver_id || null,
      pm_id: pm_id || null,
      parent_document_id: parent_document_id || null,
      needs_parent_update: false,
      tags: tagsArray,
      current_version: custom_version || 'v00',
      verified_at: (status === 'ZATWIERDZONY' || status === 'ZWERYFIKOWANY' || status === 'ARCHIWUM') ? new Date() : null,
      approved_at: (status === 'ZATWIERDZONY' || status === 'ARCHIWUM') ? new Date() : null,
      archived_at: (status === 'ARCHIWUM') ? new Date() : null
    }, { transaction: t });

    let uploadedFileRelPath = null;
    let targetUploadDir = null;
    let finalFileName = null;

    if (req.file) {
      const ext = path.extname(req.file.originalname);
      finalFileName = generatedNumber ? `${generatedNumber}${ext}` : req.file.originalname;

      const { categoryFolder, docFolder, targetDir } = await ensureDocumentDirectory({
        id: doc.id,
        document_number: generatedNumber,
        folder_id
      }, null, t);
      targetUploadDir = targetDir;
      uploadedFileRelPath = `${categoryFolder}/${docFolder}/${finalFileName}`.replace(/\\/g, '/');

      doc.file_path = uploadedFileRelPath;
      doc.original_name = finalFileName;
      doc.file_size = req.file.size;
      doc.mime_type = req.file.mimetype;
      await doc.save({ transaction: t });

      await DocumentVersion.create({
        document_id: doc.id,
        version_string: custom_version || 'v00',
        file_path: uploadedFileRelPath,
        original_name: finalFileName,
        file_size: req.file.size,
        mime_type: req.file.mimetype,
        status: mapDocStatusToVersionStatus(doc.status),
        created_by
      }, { transaction: t });
    }

    await DocumentLog.create({
      document_id: doc.id,
      action: is_historical ? 'Dodanie archiwalne' : 'Utworzenie',
      description: is_historical ? `Dodano historyczny dokument w wersji ${custom_version || 'v00'}` : 'Dokument został utworzony',
      user_name: created_by
    }, { transaction: t });

    if (req.body.parent_document_ids) {
      let parentIds = [];
      try {
        parentIds = typeof req.body.parent_document_ids === 'string'
          ? JSON.parse(req.body.parent_document_ids)
          : req.body.parent_document_ids;
      } catch (e) { }
      if (Array.isArray(parentIds)) {
        for (const pid of parentIds) {
          if (pid && pid !== doc.id) {
            await sequelize.query('INSERT IGNORE INTO document_relations (parent_id, child_id, createdAt, updatedAt) VALUES (?, ?, NOW(), NOW())', { replacements: [pid, doc.id], transaction: t });
          }
        }
      }
    } else if (parent_document_id) {
      const pid = parseInt(parent_document_id);
      if (pid && pid !== doc.id) {
        await sequelize.query('INSERT IGNORE INTO document_relations (parent_id, child_id, createdAt, updatedAt) VALUES (?, ?, NOW(), NOW())', { replacements: [pid, doc.id], transaction: t });
      }
    }

    if (req.body.child_document_ids) {
      let childIds = [];
      try {
        childIds = typeof req.body.child_document_ids === 'string'
          ? JSON.parse(req.body.child_document_ids)
          : req.body.child_document_ids;
      } catch (e) { }
      if (Array.isArray(childIds) && childIds.length > 0) {
        for (const cid of childIds) {
          if (cid && cid !== doc.id) {
            await sequelize.query('INSERT IGNORE INTO document_relations (parent_id, child_id, createdAt, updatedAt) VALUES (?, ?, NOW(), NOW())', { replacements: [doc.id, cid], transaction: t });
          }
        }
        await Document.update(
          { parent_document_id: doc.id },
          { where: { id: childIds }, transaction: t }
        );
      }
    }

    await t.commit();

    if (req.file && targetUploadDir && finalFileName) {
      const tempUploadPath = path.join(DOCUMENTS_DIR, req.file.filename);
      const destPath = path.join(targetUploadDir, finalFileName);
      try {
        if (fs.existsSync(tempUploadPath)) {
          fs.renameSync(tempUploadPath, destPath);
        }
      } catch (fsErr) {
        logger.error(`Błąd przenoszenia pliku po utworzeniu dokumentu: ${fsErr.message}`);
      }
    }
    res.status(201).json(doc);
  } catch (error) {
    await t.rollback();
    logger.error('Error creating document:', error);
    res.status(500).json({ message: 'Błąd zapisu', error: error.message });
  }
});

router.post('/bulk', upload.array('files', 50), async (req, res) => {
  try {
    const { created_by, creator_id } = req.body;
    const metadataStr = req.body.metadata;
    let fileMetaMap = {};
    try {
      if (metadataStr) fileMetaMap = JSON.parse(metadataStr);
    } catch (e) {
      logger.error('Failed to parse metadata JSON', e);
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ message: 'Brak plików' });
    }

    const createdDocs = [];

    for (const file of req.files) {
      const properName = file.originalname;
      const title = path.parse(file.originalname).name;
      const meta = fileMetaMap[properName] || {};

      // Defaults if not provided
      const isExternal = meta.is_external === true || meta.is_external === 'true';
      const docType = meta.document_type || 'Inne';
      const folderId = meta.folder_id || null;
      const status = meta.status || 'SZKIC';

      const doc = await Document.create({
        document_number: null, // Default
        title: meta.title || title,
        description: meta.description || 'Zaimportowano masowo',
        language: meta.language || 'PL',
        document_type: docType,
        status: status,
        classification: meta.classification || 'Niezastrzeżone',
        project_scope: meta.project_scope || null,
        reviewer_id: meta.reviewer_id || null,
        approver_id: meta.approver_id || null,
        folder_id: folderId,
        created_by,
        creator_id: creator_id || null,
        current_version: 'v00',
        file_path: file.filename,
        original_name: properName,
        file_size: file.size,
        mime_type: file.mimetype,
        is_external: isExternal,
        verified_at: status === 'ZWERYFIKOWANY' || status === 'ZATWIERDZONY' ? new Date() : null,
        approved_at: status === 'ZATWIERDZONY' ? new Date() : null
      });

      await DocumentVersion.create({
        document_id: doc.id,
        version_string: 'v00',
        file_path: file.filename,
        original_name: properName,
        file_size: file.size,
        mime_type: file.mimetype,
        created_by: created_by || 'System'
      });

      await DocumentLog.create({
        document_id: doc.id,
        action: 'Import masowy',
        description: 'Dokument został dodany podczas importu masowego',
        user_name: created_by || 'System'
      });

      createdDocs.push(doc);
    }

    res.status(201).json({ message: `Pomyślnie zaimportowano ${createdDocs.length} plików.`, docs: createdDocs });
  } catch (error) {
    logger.error('Error in bulk import:', error);
    res.status(500).json({ message: 'Błąd podczas importu masowego', error: error.message });
  }
});

// Naprawa zamienionych pól z importu legacy (title i document_type)
router.post('/fix-imported-metadata', async (req, res) => {
  try {
    const standardPrefixMap = {
      'A': 'A - Oprogramowanie',
      'B': 'B - Dokumentacja HW',
      'C': 'C - Kalkulacje / Oferty / Wyceny',
      'D': 'D - Rysunki techniczne',
      'G': 'G - Dokumenty strategiczne',
      'H': 'H - Harmonogramy prac',
      'M': 'M - Notatki ze spotkań',
      'P': 'P - Dokumenty projektu',
      'Q': 'Q - Dokumenty związane z jakością',
      'R': 'R - Raporty / sprawozdania',
      'S': 'S - Dokumenty bezpieczeństwa',
      'T': 'T - Dokumenty techniczne',
      'V': 'V - Wirtualna maszyna',
      'MAT': 'X - Inne',
      'X': 'X - Inne',
      'Z': 'Z - Archiwum'
    };

    const docs = await Document.findAll();
    let fixedCount = 0;

    for (const doc of docs) {
      const type = (doc.document_type || '').trim();
      // Check if document_type is NOT one of standard format (e.g. "T - Dokumenty techniczne")
      const isStandardType = Object.values(standardPrefixMap).includes(type) || /^[A-Z]\s*-\s*/.test(type);

      // If document_type holds a descriptive title (like "Opis systemu", "Szablon dokumentu")
      if (!isStandardType && type.length > 0) {
        let newTitle = type;
        let newScope = doc.project_scope || (doc.title && doc.title !== 'Dokument' ? doc.title : null);

        let newType = 'X - Inne';
        if (doc.document_number) {
          const prefix = doc.document_number.split('-')[0].trim().toUpperCase();
          newType = standardPrefixMap[prefix] || `${prefix} - Inne`;
        }

        await doc.update({
          title: newTitle,
          project_scope: newScope,
          document_type: newType
        });
        fixedCount++;
      }
    }

    res.json({ message: `Pomyślnie sprawdzono i zaktualizowano ${fixedCount} dokumentów.`, fixedCount });
  } catch (error) {
    logger.error('Error fixing document metadata:', error);
    res.status(500).json({ message: 'Błąd podczas naprawiania metadanych', error: error.message });
  }
});

// Aktualizacja i Workflow
router.put('/:id', async (req, res) => {
  try {
    const doc = await Document.findByPk(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Nie znaleziono' });

    if (!hasDocWritePermission(req.user) && !isDocumentParticipant(req.user, doc, ['owner', 'pm', 'reviewer', 'approver'])) {
      return res.status(403).json({ message: 'Brak uprawnień do modyfikacji tego dokumentu.' });
    }

    const oldStatus = doc.status;
    const { status, action_user, action_note, ...updateData } = req.body;

    if (updateData.tags && typeof updateData.tags === 'string') {
      try { updateData.tags = JSON.parse(updateData.tags); } catch (e) { /* ignore */ }
    }

    // Synchronizacja dokumentów nadrzędnych
    if (updateData.parent_document_ids !== undefined) {
      let newParentIds = [];
      try {
        newParentIds = typeof updateData.parent_document_ids === 'string'
          ? JSON.parse(updateData.parent_document_ids)
          : updateData.parent_document_ids;
      } catch (e) { }
      if (Array.isArray(newParentIds)) {
        const cleanParentIds = newParentIds.map(id => parseInt(id)).filter(id => Boolean(id) && id !== doc.id);
        try {
          await sequelize.query('DELETE FROM document_relations WHERE child_id = ?', { replacements: [doc.id] });
          for (const pid of cleanParentIds) {
            await sequelize.query('INSERT IGNORE INTO document_relations (parent_id, child_id, createdAt, updatedAt) VALUES (?, ?, NOW(), NOW())', { replacements: [pid, doc.id] });
          }
        } catch (e) { }
        updateData.parent_document_id = cleanParentIds[0] || null;
        doc.parent_document_id = cleanParentIds[0] || null;
      }
      delete updateData.parent_document_ids;
    }

    // Synchronizacja dokumentów podrzędnych
    if (updateData.child_document_ids !== undefined) {
      let newChildIds = [];
      try {
        newChildIds = typeof updateData.child_document_ids === 'string'
          ? JSON.parse(updateData.child_document_ids)
          : updateData.child_document_ids;
      } catch (e) { }
      if (Array.isArray(newChildIds)) {
        const cleanIds = newChildIds.map(id => parseInt(id)).filter(id => Boolean(id) && id !== doc.id);
        try {
          await sequelize.query('DELETE FROM document_relations WHERE parent_id = ?', { replacements: [doc.id] });
          for (const cid of cleanIds) {
            await sequelize.query('INSERT IGNORE INTO document_relations (parent_id, child_id, createdAt, updatedAt) VALUES (?, ?, NOW(), NOW())', { replacements: [doc.id, cid] });
          }
        } catch (e) { }
        // Odłącz dokumenty, które nie są już na liście
        await Document.update(
          { parent_document_id: null },
          {
            where: {
              parent_document_id: doc.id,
              ...(cleanIds.length > 0 ? { id: { [Op.notIn]: cleanIds } } : {})
            }
          }
        ).catch(() => { });
        // Dołącz nowo wybrane dokumenty podrzędne
        if (cleanIds.length > 0) {
          await Document.update(
            { parent_document_id: doc.id },
            { where: { id: { [Op.in]: cleanIds } } }
          ).catch(() => { });
        }
      }
      delete updateData.child_document_ids;
    }

    if (updateData.document_number && updateData.document_number !== doc.document_number) {
      await ensureDocumentDirectory({ ...doc.toJSON(), ...updateData }, doc.document_number);
    }

    if (status && status !== oldStatus) {
      if (status === 'ZWERYFIKOWANY') doc.verified_at = new Date();
      if (status === 'ARCHIWUM') {
        doc.archived_at = new Date();
        doc.previous_status = oldStatus;

        // Przeniesienie do podfolderu Archiwum wewnątrz obecnego folderu (lub głównego)
        const currentParent = doc.folder_id || null;
        let archiveFolder = await DocumentFolder.findOne({
          where: { name: 'Archiwum', parent_id: currentParent }
        });

        if (!archiveFolder) {
          archiveFolder = await DocumentFolder.create({
            name: 'Archiwum',
            parent_id: currentParent,
            require_workflow: false
          });
        }

        updateData.folder_id = archiveFolder.id;
        doc.folder_id = archiveFolder.id;
      }

      if (req.body.unarchive && oldStatus === 'ARCHIWUM') {
        if (doc.folder_id) {
          const currentFolder = await DocumentFolder.findByPk(doc.folder_id);
          if (currentFolder && currentFolder.name === 'Archiwum') {
            updateData.folder_id = currentFolder.parent_id;
            doc.folder_id = currentFolder.parent_id;
          }
        }
        doc.status = doc.previous_status || 'SZKIC';
        doc.previous_status = null;
        updateData.status = doc.status; // override status from req.body if any
        updateData.previous_status = null;
      } else if (status) {
        doc.status = status;
      }

      if (doc.status === 'ZATWIERDZONY') {
        doc.approved_at = new Date();
      }

      await doc.update({ ...updateData, status: doc.status });
      await syncDocumentVersionStatuses(doc.id, doc.status);

      // -- Powiadomienia --
      try {
        let authorId = doc.creator_id;
        if (!authorId && doc.created_by) {
          const authorUser = await User.findOne({
            where: { [Op.or]: [{ username: doc.created_by }, { full_name: doc.created_by }] }
          });
          if (authorUser) authorId = authorUser.id;
        }

        const isVerification = ['DO_WERYFIKACJI', 'ZGŁOSZONO DO WERYFIKACJI'].includes(doc.status);
        const isApproval = ['DO_ZATWIERDZENIA', 'ZWERYFIKOWANY'].includes(doc.status);

        if (isVerification) {
          if (doc.reviewer_id) {
            await sendNotification(
              doc.reviewer_id,
              'documents',
              'verifier',
              'Nowy dokument do weryfikacji',
              `Dokument ${doc.document_number || doc.title} oczekuje na Twoją weryfikację.`,
              `/documents/${doc.id}`
            );
          } else {
            const admins = await User.findAll({ where: { is_admin: true } });
            const recipients = new Set(admins.map(a => a.id));
            if (doc.pm_id) recipients.add(doc.pm_id);
            for (const targetId of recipients) {
              await sendNotification(
                targetId,
                'documents',
                'verifier',
                'Nowy dokument do weryfikacji',
                `Dokument ${doc.document_number || doc.title} oczekuje na weryfikację.`,
                `/documents/${doc.id}`
              );
            }
          }
        } else if (isApproval) {
          if (doc.approver_id) {
            await sendNotification(
              doc.approver_id,
              'documents',
              'approver',
              'Nowy dokument do zatwierdzenia',
              `Dokument ${doc.document_number || doc.title} został zweryfikowany i oczekuje na zatwierdzenie.`,
              `/documents/${doc.id}`
            );
          } else {
            const admins = await User.findAll({ where: { is_admin: true } });
            const recipients = new Set(admins.map(a => a.id));
            if (doc.pm_id) recipients.add(doc.pm_id);
            for (const targetId of recipients) {
              await sendNotification(
                targetId,
                'documents',
                'approver',
                'Nowy dokument do zatwierdzenia',
                `Dokument ${doc.document_number || doc.title} oczekuje na zatwierdzenie.`,
                `/documents/${doc.id}`
              );
            }
          }
        } else if (doc.status === 'ZATWIERDZONY') {
          if (authorId) {
            await sendNotification(
              authorId,
              'documents',
              'author',
              `Twój dokument został zatwierdzony`,
              `Twój dokument ${doc.document_number || doc.title} zmienił status na ZATWIERDZONY.`,
              `/documents/${doc.id}`
            );
          }
          if (doc.pm_id) {
            await sendNotification(
              doc.pm_id,
              'documents',
              'pm',
              `Dokument został zatwierdzony`,
              `Dokument ${doc.document_number || doc.title} został zatwierdzony.`,
              `/documents/${doc.id}`
            );
          }
        } else if (doc.status === 'ODRZUCONY' && authorId) {
          await sendNotification(
            authorId,
            'documents',
            'author',
            `Twój dokument został odrzucony`,
            `Twój dokument ${doc.document_number || doc.title} zmienił status na ODRZUCONY.${action_note ? ` Powód: ${action_note}` : ''}`,
            `/documents/${doc.id}`
          );
        }
      } catch (notifyErr) {
        logger.error('Błąd podczas wysyłania powiadomień dokumentu: ' + notifyErr.message);
      }

      try {
        await DocumentLog.create({
          document_id: doc.id,
          action: doc.status === 'ODRZUCONY' ? 'Odrzucenie dokumentu' : `Zmiana statusu: ${doc.status}`,
          description: action_note || `Status zmieniony z ${oldStatus} na ${doc.status}`,
          user_name: typeof action_user === 'string' ? action_user : (action_user?.full_name || action_user?.username || 'Użytkownik'),
          file_path: req.body.action_file_path || null,
          file_name: req.body.action_file_name || null
        });
      } catch (logErr) {
        logger.error('Błąd zapisu DocumentLog: ' + logErr.message);
      }
    } else {
      await doc.update({ ...updateData });
    }

    res.json(doc);
  } catch (error) {
    logger.error('Error updating document:', error);
    res.status(500).json({ message: 'Błąd aktualizacji', error: error.message });
  }
});

// Połączenie dokumentów nadrzędnych
router.post('/:id/link-parents', async (req, res) => {
  try {
    const childId = parseInt(req.params.id);
    const rawParentIds = req.body.parent_ids || (req.body.parent_id ? [req.body.parent_id] : []);
    const parentIds = Array.isArray(rawParentIds) ? rawParentIds.map(id => parseInt(id)).filter(id => Boolean(id) && id !== childId) : [];

    if (parentIds.length === 0) {
      return res.status(400).json({ message: 'Brak identyfikatorów dokumentów nadrzędnych' });
    }

    for (const pid of parentIds) {
      await sequelize.query('INSERT IGNORE INTO document_relations (parent_id, child_id, createdAt, updatedAt) VALUES (?, ?, NOW(), NOW())', { replacements: [pid, childId] });
    }

    const doc = await Document.findByPk(childId);
    if (doc && !doc.parent_document_id && parentIds.length > 0) {
      await doc.update({ parent_document_id: parentIds[0] });
    }

    const userName = req.body.action_user || 'Użytkownik';
    await DocumentLog.create({
      document_id: childId,
      action: 'Powiązanie dokumentów nadrzędnych',
      description: `Połączono ${parentIds.length} dokument(ów) nadrzędny(ch)`,
      user_name: userName
    });

    res.json({ message: 'Pomyślnie powiązano dokumenty nadrzędne' });
  } catch (error) {
    logger.error('Error linking parents:', error);
    res.status(500).json({ message: 'Błąd podczas łączenia dokumentów', error: error.message });
  }
});

// Odłączenie dokumentu nadrzędnego
router.post('/:id/unlink-parent', async (req, res) => {
  try {
    const childId = parseInt(req.params.id);
    const parentId = parseInt(req.body.parent_id);
    if (!parentId) return res.status(400).json({ message: 'Brak identyfikatora dokumentu nadrzędnego' });

    await sequelize.query('DELETE FROM document_relations WHERE parent_id = ? AND child_id = ?', { replacements: [parentId, childId] });

    const doc = await Document.findByPk(childId);
    if (doc && doc.parent_document_id === parentId) {
      const [rem] = await sequelize.query('SELECT parent_id FROM document_relations WHERE child_id = ? LIMIT 1', { replacements: [childId] });
      await doc.update({ parent_document_id: rem.length > 0 ? rem[0].parent_id : null });
    }

    const userName = req.body.action_user || 'Użytkownik';
    await DocumentLog.create({
      document_id: childId,
      action: 'Odłączenie dokumentu nadrzędnego',
      description: `Odłączono dokument nadrzędny #${parentId}`,
      user_name: userName
    });

    res.json({ message: 'Pomyślnie odłączono dokument nadrzędny' });
  } catch (error) {
    logger.error('Error unlinking parent:', error);
    res.status(500).json({ message: 'Błąd podczas odłączania dokumentu', error: error.message });
  }
});

// Połączenie dokumentów podrzędnych
router.post('/:id/link-children', async (req, res) => {
  try {
    const parent = await Document.findByPk(req.params.id);
    if (!parent) return res.status(404).json({ message: 'Dokument nadrzędny nie istnieje' });

    const rawChildIds = req.body.child_ids || (req.body.child_id ? [req.body.child_id] : []);
    const childIds = Array.isArray(rawChildIds) ? rawChildIds.map(id => parseInt(id)).filter(Boolean) : [];

    if (childIds.length === 0) {
      return res.status(400).json({ message: 'Brak identyfikatorów dokumentów podrzędnych' });
    }

    // Bez cyklicznych referencji
    const safeChildIds = childIds.filter(id => id !== parent.id);

    for (const cid of safeChildIds) {
      await sequelize.query('INSERT IGNORE INTO document_relations (parent_id, child_id, createdAt, updatedAt) VALUES (?, ?, NOW(), NOW())', { replacements: [parent.id, cid] });
    }

    await Document.update(
      { parent_document_id: parent.id },
      { where: { id: { [Op.in]: safeChildIds } } }
    );

    const userName = req.body.action_user || 'Użytkownik';
    await DocumentLog.create({
      document_id: parent.id,
      action: 'Powiązanie dokumentów podrzędnych',
      description: `Połączono ${safeChildIds.length} dokument(ów) podrzędny(ch)`,
      user_name: userName
    });

    const updated = await Document.findByPk(parent.id, {
      include: [
        { model: Document, as: 'parent', attributes: ['id', 'document_number', 'title', 'status', 'document_type'] },
        { model: Document, as: 'children', attributes: ['id', 'document_number', 'title', 'status', 'document_type'] }
      ]
    });

    res.json({ message: 'Pomyślnie powiązano dokumenty podrzędne', doc: updated });
  } catch (error) {
    logger.error('Error linking children:', error);
    res.status(500).json({ message: 'Błąd podczas łączenia dokumentów', error: error.message });
  }
});

// Odłączenie dokumentu podrzędnego
router.post('/:id/unlink-child', async (req, res) => {
  try {
    const parentId = parseInt(req.params.id);
    const childId = parseInt(req.body.child_id);
    if (!childId) return res.status(400).json({ message: 'Brak identyfikatora dokumentu podrzędnego' });

    await sequelize.query('DELETE FROM document_relations WHERE parent_id = ? AND child_id = ?', { replacements: [parentId, childId] });

    await Document.update(
      { parent_document_id: null },
      { where: { id: childId, parent_document_id: parentId } }
    );

    const userName = req.body.action_user || 'Użytkownik';
    await DocumentLog.create({
      document_id: parentId,
      action: 'Odłączenie dokumentu podrzędnego',
      description: `Odłączono dokument #${childId}`,
      user_name: userName
    });

    res.json({ message: 'Pomyślnie odłączono dokument podrzędny' });
  } catch (error) {
    logger.error('Error unlinking child:', error);
    res.status(500).json({ message: 'Błąd podczas odłączania dokumentu', error: error.message });
  }
});

// ==================== ODRZUCENIE Z ZAŁĄCZNIKIEM I POBIERANIE ZAŁĄCZNIKÓW HISTORII ====================

// Odrzucenie dokumentu wraz z opcjonalnym plikiem z uwagami / feedbackiem
router.post('/:id/reject', upload.single('file'), async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const doc = await Document.findByPk(req.params.id, { transaction: t });
    if (!doc) {
      await t.rollback();
      return res.status(404).json({ message: 'Nie znaleziono dokumentu' });
    }

    if (!hasDocWritePermission(req.user) && !isDocumentParticipant(req.user, doc, ['reviewer', 'approver', 'pm'])) {
      await t.rollback();
      if (req.file?.path && fs.existsSync(req.file.path)) {
        try { fs.unlinkSync(req.file.path); } catch {}
      }
      return res.status(403).json({ message: 'Brak uprawnień do odrzucenia tego dokumentu.' });
    }

    const comment = (req.body.comment || req.body.action_note || '').trim();
    const oldStatus = doc.status;
    doc.status = 'ODRZUCONY';
    await doc.save({ transaction: t });

    let savedFilePath = null;
    let savedFileName = null;

    if (req.file) {
      const feedbackDir = path.join(DOCUMENTS_DIR, 'feedback');
      if (!fs.existsSync(feedbackDir)) {
        fs.mkdirSync(feedbackDir, { recursive: true });
      }
      const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e4)}`;
      const ext = path.extname(req.file.originalname);
      const safeDocNum = (doc.document_number || `doc_${doc.id}`).replace(/[\\/:*?"<>|]/g, '_');
      const finalFeedbackName = `${safeDocNum}_feedback_${uniqueSuffix}${ext}`;
      const destPath = path.join(feedbackDir, finalFeedbackName);

      const initialPath = req.file.path;
      fs.copyFileSync(initialPath, destPath);
      if (initialPath !== destPath && fs.existsSync(initialPath)) {
        try { fs.unlinkSync(initialPath); } catch (e) { }
      }

      savedFilePath = `documents/feedback/${finalFeedbackName}`;
      savedFileName = req.file.originalname;
    }

    const userName = (typeof req.body.action_user === 'string' && req.body.action_user)
      ? req.body.action_user
      : (req.user?.full_name || req.user?.username || 'Użytkownik');
    const desc = comment || 'Dokument został odrzucony';

    const logEntry = await DocumentLog.create({
      document_id: doc.id,
      action: 'Odrzucenie dokumentu',
      description: desc,
      user_name: userName,
      file_path: savedFilePath,
      file_name: savedFileName
    }, { transaction: t });

    await syncDocumentVersionStatuses(doc.id, 'ODRZUCONY', t);

    await t.commit();

    // Powiadomienie autora
    try {
      let authorId = doc.creator_id;
      if (!authorId && doc.created_by) {
        const authorUser = await User.findOne({
          where: { [Op.or]: [{ username: doc.created_by }, { full_name: doc.created_by }] }
        });
        if (authorUser) authorId = authorUser.id;
      }
      if (authorId) {
        await sendNotification(
          authorId,
          'documents',
          'author',
          'Twój dokument został odrzucony',
          `Twój dokument ${doc.document_number || doc.title} zmienił status na ODRZUCONY.${desc ? ` Powód: ${desc}` : ''}${savedFileName ? ` (Załączono plik: ${savedFileName})` : ''}`,
          `/documents/${doc.id}`
        );
      }
    } catch (e) { }

    res.json({ message: 'Dokument został odrzucony', doc, log: logEntry });
  } catch (error) {
    await t.rollback();
    logger.error('Error rejecting document:', error);
    res.status(500).json({ message: 'Błąd podczas odrzucania dokumentu', error: error.message });
  }
});

// Pobieranie załącznika z historii akcji dokumentu (np. plik uwag / feedback)
router.get('/logs/:logId/download', async (req, res) => {
  try {
    const log = await DocumentLog.findByPk(req.params.logId);
    if (!log || !log.file_path) {
      return res.status(404).json({ message: 'Brak załącznika dla tego wpisu historii' });
    }

    const rawPath = log.file_path.trim().replace(/\\/g, '/');
    const filename = path.basename(rawPath);
    const cleanSub = rawPath.replace(/^(\/?uploads\/?|\/?documents\/)+/i, '');

    const candidates = [
      path.resolve(process.cwd(), 'uploads', rawPath.replace(/^\/?uploads\/?/i, '')),
      path.resolve(DOCUMENTS_DIR, cleanSub),
      path.resolve(DOCUMENTS_DIR, 'feedback', filename),
      path.resolve(DOCUMENTS_DIR, filename),
    ];

    let resolvedPath = candidates.find(c => fs.existsSync(c));

    // Wyszukanie rekursywne w katalogu dokumentów, gdyby plik leżał w podfolderze projektu
    if (!resolvedPath) {
      const searchFile = (dir) => {
        try {
          const files = fs.readdirSync(dir);
          for (const f of files) {
            const cur = path.join(dir, f);
            if (fs.statSync(cur).isDirectory()) {
              const found = searchFile(cur);
              if (found) return found;
            } else if (f.toLowerCase() === filename.toLowerCase()) {
              return cur;
            }
          }
        } catch (e) { }
        return null;
      };
      resolvedPath = searchFile(DOCUMENTS_DIR);
    }

    if (!resolvedPath || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({ message: 'Plik załącznika nie istnieje na serwerze' });
    }

    const downloadName = log.file_name || filename;
    res.download(resolvedPath, downloadName);
  } catch (error) {
    logger.error('Error downloading log attachment:', error);
    res.status(500).json({ message: 'Błąd pobierania pliku', error: error.message });
  }
});

// Dodanie nowej wersji
router.post('/:id/versions', upload.single('file'), async (req, res) => {
  const t = await sequelize.transaction();
  const cleanupTempUpload = () => {
    if (req.file?.path && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch {}
    }
  };

  try {
    if (!req.file) {
      await t.rollback();
      return res.status(400).json({ message: 'Brak pliku' });
    }

    const doc = await Document.findByPk(req.params.id, { transaction: t });
    if (!doc) {
      await t.rollback();
      cleanupTempUpload();
      return res.status(404).json({ message: 'Nie znaleziono dokumentu' });
    }

    if (!hasDocWritePermission(req.user) && !isDocumentParticipant(req.user, doc, ['owner', 'pm'])) {
      await t.rollback();
      cleanupTempUpload();
      return res.status(403).json({ message: 'Brak uprawnień do wgrywania nowej wersji tego dokumentu.' });
    }

    const oldDocNumber = doc.document_number;
    let newVersionStr = (doc.current_version && String(doc.current_version).trim()) || 'v00';

    // Bump version if the current document is already approved
    if (doc.status === 'ZATWIERDZONY' || doc.status === 'ARCHIWUM') {
      const match = String(newVersionStr).match(/v(\d+)/i);
      let nextNum = 1;
      if (match) {
        nextNum = parseInt(match[1], 10) + 1;
      }
      newVersionStr = `v${nextNum.toString().padStart(2, '0')}`;
      doc.status = 'SZKIC'; // Reset status to draft for the new version
      doc.current_version = newVersionStr;

      if (doc.document_number) {
        const baseNum = doc.document_number.replace(/v\d+$/i, '');
        doc.document_number = `${baseNum}${newVersionStr}`;
      }
    } else if (!doc.current_version) {
      doc.current_version = newVersionStr;
    }

    // Upewnij się, że katalog istnieje (lub zaktualizuj nazwę katalogu ze starej wersji)
    const { categoryFolder, docFolder, targetDir } = await ensureDocumentDirectory(doc, oldDocNumber, t);

    const ext = path.extname(req.file.originalname) || '.docx';
    // Standardize file name: Single Source of Truth
    const safeDocNum = doc.document_number ? doc.document_number.replace(/[\\/:*?"<>|]/g, '_') : null;
    const finalFileName = safeDocNum ? `${safeDocNum}${ext}` : req.file.filename;
    const finalRelFilePath = `${categoryFolder}/${docFolder}/${finalFileName}`.replace(/\\/g, '/');

    // Starsze wersje w tej grupie (zastąpione) przechodzą w status 'draft' (Szkic)
    await DocumentVersion.update(
      { status: 'draft' },
      {
        where: {
          document_id: doc.id,
          status: ['submitted', 'verified']
        },
        transaction: t
      }
    );

    const initialVersionStatus = mapDocStatusToVersionStatus(doc.status);
    const uploaderName = req.body.created_by || req.user?.full_name || req.user?.username || 'System';

    doc.file_path = finalRelFilePath;
    doc.original_name = finalFileName;
    doc.file_size = req.file.size;
    doc.mime_type = req.file.mimetype;
    await doc.save({ transaction: t });

    await DocumentVersion.create({
      document_id: doc.id,
      version_string: newVersionStr,
      file_path: finalRelFilePath,
      original_name: finalFileName,
      file_size: req.file.size,
      mime_type: req.file.mimetype,
      status: initialVersionStatus,
      created_by: uploaderName
    }, { transaction: t });

    await DocumentLog.create({
      document_id: doc.id,
      action: 'Aktualizacja pliku',
      description: `Zaktualizowano plik dla wersji: ${newVersionStr}`,
      user_name: uploaderName
    }, { transaction: t });

    // Wyszukanie podrzędnych dokumentów i oznaczenie jako wymagające aktualizacji
    const childDocs = await Document.findAll({
      where: { parent_document_id: doc.id },
      transaction: t
    });

    const authorMap = {};
    if (childDocs && childDocs.length > 0) {
      await Document.update(
        { needs_parent_update: true },
        { where: { parent_document_id: doc.id }, transaction: t }
      );

      for (const child of childDocs) {
        if (child.creator_id) {
          if (!authorMap[child.creator_id]) {
            authorMap[child.creator_id] = [];
          }
          authorMap[child.creator_id].push(child);
        }
      }
    }

    await t.commit();

    // AFTER COMMIT: Fizycznie przenieś plik z uploadu do docelowego folderu dokumentu
    const tempUploadPath = req.file.path || path.join(DOCUMENTS_DIR, req.file.filename);
    const destinationPath = path.join(targetDir, finalFileName);
    try {
      if (tempUploadPath !== destinationPath && fs.existsSync(tempUploadPath)) {
        try {
          fs.renameSync(tempUploadPath, destinationPath);
        } catch (renameErr) {
          fs.copyFileSync(tempUploadPath, destinationPath);
          try { fs.unlinkSync(tempUploadPath); } catch {}
        }
      }
    } catch (fsErr) {
      logger.error(`Błąd przenoszenia pliku do folderu dokumentu:`, fsErr);
    }

    // Powiadomienia po zatwierdzeniu transakcji
    try {
      for (const creatorId of Object.keys(authorMap)) {
        const docs = authorMap[creatorId];
        const docsListStr = docs.map(d => `- ${d.document_number || d.title}`).join('\n');

        await sendNotification(
          creatorId,
          'documents',
          'author',
          `Wymagana aktualizacja dokumentów podrzędnych`,
          `Nadrzędny dokument ${doc.document_number || doc.title} otrzymał aktualizację. Możliwe, że musisz zaktualizować następujące dokumenty:\n${docsListStr}`,
          `/documents/${doc.id}`
        );
      }
    } catch (notifyErr) {
      logger.error('Błąd wysyłania powiadomień po aktualizacji wersji:', notifyErr);
    }

    res.status(201).json(doc);
  } catch (error) {
    await t.rollback();
    cleanupTempUpload();
    logger.error('Error adding version:', error);
    res.status(500).json({ message: 'Błąd nowej wersji', error: error.message });
  }
});

// Zgłoszenie drobnej poprawki (uploaduje plik, ale nie podnosi wersji, czeka na akceptację admina)
router.post('/:id/versions/correction', protect, upload.single('file'), async (req, res) => {
  const t = await sequelize.transaction();
  const cleanupTempUpload = () => {
    if (req.file?.path && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch {}
    }
  };

  try {
    if (!req.file) {
      await t.rollback();
      return res.status(400).json({ message: 'Brak pliku' });
    }

    const doc = await Document.findByPk(req.params.id, { transaction: t });
    if (!doc) {
      await t.rollback();
      cleanupTempUpload();
      return res.status(404).json({ message: 'Nie znaleziono dokumentu' });
    }

    const currentVer = (doc.current_version && String(doc.current_version).trim()) || 'v00';
    const uploaderName = req.body.created_by || req.user?.full_name || req.user?.username || 'Użytkownik';

    // Nie aktualizujemy samego pliku w głównym dokumencie! Tworzymy tylko pending version
    const version = await DocumentVersion.create({
      document_id: doc.id,
      version_string: currentVer,
      file_path: req.file.filename, // trzymamy tymczasową nazwę multerową
      original_name: req.file.originalname,
      file_size: req.file.size,
      mime_type: req.file.mimetype,
      created_by: uploaderName,
      status: 'pending_correction',
      changelog: 'Oczekuje na akceptację przez administratora'
    }, { transaction: t });

    await DocumentLog.create({
      document_id: doc.id,
      action: 'Zgłoszono korektę',
      description: `Wgrano poprawiony plik dla wersji ${currentVer}. Oczekuje na zatwierdzenie admina.`,
      user_name: uploaderName
    }, { transaction: t });

    await t.commit();

    // Powiadomienia po zatwierdzeniu transakcji (nie blokują transakcji DB)
    try {
      const admins = await User.findAll({ where: { is_admin: true } });
      const targetIds = new Set(admins.map(a => a.id));
      if (doc.pm_id) targetIds.add(doc.pm_id);
      if (doc.creator_id) targetIds.add(doc.creator_id);

      for (const adminId of targetIds) {
        await sendNotification(
          adminId,
          'documents',
          'info',
          'Dokument wymaga potwierdzenia',
          `Wgrano poprawiony plik do dokumentu ${doc.document_number || doc.title}. Wymaga Twojego potwierdzenia.`,
          `/documents?openDoc=${doc.id}`
        );
      }
    } catch (notifyErr) {
      logger.error('Błąd wysyłania powiadomień po zgłoszeniu korekty:', notifyErr);
    }

    res.status(201).json(version);
  } catch (error) {
    await t.rollback();
    cleanupTempUpload();
    logger.error('Error adding correction:', error);
    res.status(500).json({ message: 'Błąd wgrywania korekty', error: error.message });
  }
});

// Akceptacja drobnej poprawki przez admina
router.post('/:id/versions/:version_id/accept-correction', protect, async (req, res) => {
  if (!req.user?.is_admin) return res.status(403).json({ message: 'Brak uprawnień' });
  const t = await sequelize.transaction();
  let oldPathToRename = null;
  let newPathToRename = null;

  try {
    const doc = await Document.findByPk(req.params.id, { transaction: t });
    const version = await DocumentVersion.findByPk(req.params.version_id, { transaction: t });
    if (!doc || !version) throw new Error("Nie znaleziono");

    const { categoryFolder, docFolder, targetDir } = await ensureDocumentDirectory(doc, null, t);
    const ext = path.extname(version.original_name);
    const finalFileName = doc.document_number ? `${doc.document_number}${ext}` : version.file_path;
    const finalRelFilePath = `${categoryFolder}/${docFolder}/${finalFileName}`.replace(/\\/g, '/');

    oldPathToRename = resolveDocumentFilePath(version.file_path) || path.join(DOCUMENTS_DIR, version.file_path);
    newPathToRename = path.join(targetDir, finalFileName);

    // Nadpisanie w głównym dokumencie
    doc.file_path = finalRelFilePath;
    doc.original_name = finalFileName;
    doc.file_size = version.file_size;
    doc.mime_type = version.mime_type;
    await doc.save({ transaction: t });

    version.status = 'approved';
    version.file_path = finalRelFilePath;
    version.original_name = finalFileName;
    version.changelog = 'Korekta zatwierdzona przez administratora';
    await version.save({ transaction: t });

    await DocumentLog.create({
      document_id: doc.id,
      action: 'Akceptacja korekty',
      description: `Zatwierdzono i wdrożono drobną korektę dla wersji ${doc.current_version}.`,
      user_name: req.user?.full_name || req.user?.username || 'Admin'
    }, { transaction: t });

    await t.commit();

    if (oldPathToRename && newPathToRename && oldPathToRename !== newPathToRename) {
      if (fs.existsSync(oldPathToRename)) {
        fs.renameSync(oldPathToRename, newPathToRename);
      }
    }

    // Powiadomienie do autora poprawki
    const uploader = await User.findOne({ where: { full_name: version.created_by } });
    if (uploader) {
      await sendNotification(
        uploader.id,
        'documents',
        'info',
        'Korekta zatwierdzona',
        `Twoja poprawka do dokumentu ${doc.document_number} została zaakceptowana i wdrożona.`,
        `/documents`
      );
    }

    res.json({ message: 'Korekta zatwierdzona' });
  } catch (error) {
    await t.rollback();
    res.status(500).json({ message: error.message });
  }
});

// Odrzucenie drobnej poprawki przez admina
router.post('/:id/versions/:version_id/reject-correction', protect, async (req, res) => {
  if (!req.user?.is_admin) return res.status(403).json({ message: 'Brak uprawnień' });
  try {
    const doc = await Document.findByPk(req.params.id);
    const version = await DocumentVersion.findByPk(req.params.version_id);
    if (!version || !doc) return res.status(404).json({ message: 'Nie znaleziono' });

    // Nie usuwamy fizycznie pliku, aby można było go pobrać, zmieniamy tylko status
    version.status = 'rejected';
    version.changelog = 'Korekta została odrzucona przez administratora';
    await version.save();

    await DocumentLog.create({
      document_id: doc.id,
      action: 'Odrzucenie korekty',
      description: `Odrzucono zaproponowaną poprawkę (zostawiono w historii do wglądu).`,
      user_name: req.user?.full_name || req.user?.username || 'Admin'
    });

    // Powiadomienie do autora poprawki
    const uploader = await User.findOne({ where: { full_name: version.created_by } });
    if (uploader) {
      await sendNotification(
        uploader.id,
        'documents',
        'info',
        'Korekta odrzucona',
        `Twoja poprawka do dokumentu ${doc.document_number} została odrzucona przez administratora.`,
        `/documents`
      );
    }

    res.json({ message: 'Korekta odrzucona (zachowana w archiwum)' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Zgłoszenie prośby o odblokowanie do drobnej korekty
router.post('/:id/request-correction', protect, async (req, res) => {
  try {
    const doc = await Document.findByPk(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Nie znaleziono dokumentu' });

    await DocumentLog.create({
      document_id: doc.id,
      action: 'Prośba o korektę',
      description: `Użytkownik poprosił o odblokowanie dokumentu do drobnej korekty (bez podnoszenia wersji).`,
      user_name: req.user?.full_name || req.user?.username || 'Użytkownik'
    });

    // Pobierz wszystkich administratorów (plus właściciela), żeby na pewno ktoś to zobaczył
    const admins = await User.findAll({ where: { is_admin: true } });
    const targetIds = new Set(admins.map(a => a.id));
    if (doc.pm_id) targetIds.add(doc.pm_id);
    if (doc.creator_id) targetIds.add(doc.creator_id);

    // Nowy format sendNotification: (userId, module, actionType, subject, text, link)
    for (const adminId of targetIds) {
      await sendNotification(
        adminId,
        'documents',
        'info',
        'Prośba o odblokowanie dokumentu',
        `${req.user?.full_name || req.user?.username} prosi o odblokowanie dokumentu ${doc.document_number} do drobnej korekty.`,
        `/dashboard/documents`
      );
    }

    res.json({ message: 'Wysłano prośbę o odblokowanie do administratora' });
  } catch (error) {
    logger.error('Error requesting correction:', error);
    res.status(500).json({ message: 'Błąd wysyłania prośby', error: error.message });
  }
});

// Bezpieczne Wycofanie Ostatniej Wersji (Rollback)
router.post('/:id/versions/rollback', protect, async (req, res) => {
  if (!req.user?.is_admin) {
    return res.status(403).json({ message: 'Brak uprawnień do cofania wersji' });
  }

  const t = await sequelize.transaction();
  let fileToDelete = null;

  try {
    const doc = await Document.findByPk(req.params.id, { transaction: t });
    if (!doc) throw new Error("Nie znaleziono dokumentu");

    const latestVersion = await DocumentVersion.findOne({
      where: { document_id: doc.id },
      order: [['createdAt', 'DESC']],
      transaction: t
    });

    if (!latestVersion) throw new Error("Brak wersji do wycofania");

    const previousVersion = await DocumentVersion.findOne({
      where: { document_id: doc.id, id: { [Sequelize.Op.ne]: latestVersion.id } },
      order: [['createdAt', 'DESC']],
      transaction: t
    });

    fileToDelete = resolveDocumentFilePath(latestVersion.file_path) || (latestVersion.file_path ? path.join(DOCUMENTS_DIR, latestVersion.file_path) : null);

    if (previousVersion) {
      const oldDocNum = doc.document_number;
      doc.current_version = previousVersion.version_string;

      if (doc.document_number) {
        const baseNum = doc.document_number.split('v')[0];
        doc.document_number = `${baseNum}${previousVersion.version_string}`;
      }

      doc.status = 'ZATWIERDZONY'; // powrót do stabilnego stanu
      doc.file_path = previousVersion.file_path;
      doc.original_name = previousVersion.original_name;
      doc.file_size = previousVersion.file_size;
      doc.mime_type = previousVersion.mime_type;

      if (oldDocNum && oldDocNum !== doc.document_number) {
        await ensureDocumentDirectory(doc, oldDocNum, t);
      }
    } else {
      doc.current_version = 'v00';
      doc.status = 'SZKIC';
      if (doc.document_number) {
        const baseNum = doc.document_number.split('v')[0];
        doc.document_number = `${baseNum}v00`;
      }
      doc.file_path = null;
    }

    await doc.save({ transaction: t });

    await latestVersion.destroy({ transaction: t });
    await syncDocumentVersionStatuses(doc.id, doc.status, t);

    await DocumentLog.update(
      { is_reverted: true, description: sequelize.literal(`CONCAT('WYCOFANO: ', description)`) },
      {
        where: { document_id: doc.id, action: 'Aktualizacja pliku' },
        transaction: t
      }
    );

    await DocumentLog.create({
      document_id: doc.id,
      action: 'Rollback wersji',
      description: `Wycofano błędną wersję: ${latestVersion.version_string}`,
      user_name: req.user?.full_name || req.user?.username || 'Admin'
    }, { transaction: t });

    await t.commit();

    if (fileToDelete && fs.existsSync(fileToDelete)) {
      try {
        fs.unlinkSync(fileToDelete);
      } catch (fsErr) {
        logger.error(`Plik stał się osierocony (Orphan File): ${fileToDelete}`);
      }
    }

    res.json({ message: 'Z powodzeniem wycofano wersję.', doc });
  } catch (error) {
    await t.rollback();
    logger.error('Error during rollback:', error);
    res.status(500).json({ message: error.message || 'Błąd cofania wersji' });
  }
});

// Zignorowanie powiadomienia o aktualizacji rodzica
router.put('/:id/acknowledge-update', async (req, res) => {
  try {
    const doc = await Document.findByPk(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Nie znaleziono dokumentu' });

    if (!hasDocWritePermission(req.user) && !isDocumentParticipant(req.user, doc, ['owner', 'pm'])) {
      return res.status(403).json({ message: 'Brak uprawnień do wykonania tej operacji.' });
    }

    doc.needs_parent_update = false;
    await doc.save();

    await DocumentLog.create({
      document_id: doc.id,
      action: 'Potwierdzenie aktualności',
      description: 'Oznaczono, że zmiany w dokumencie nadrzędnym nie wymagają aktualizacji tego dokumentu',
      user_name: req.body.user_name || 'System'
    });

    res.json(doc);
  } catch (error) {
    logger.error('Error acknowledging parent update:', error);
    res.status(500).json({ message: 'Błąd podczas zatwierdzania', error: error.message });
  }
});

// Zmiana numeru całej grupy wersji (np. wszystkie pliki z v14 -> v13) – tylko administrator.
// Jeśli docelowa wersja już istnieje, pliki są scalane w jedną grupę i porządkowane wg daty wgrania.
const normalizeVersionString = (raw) => {
  if (raw === null || raw === undefined) return null;
  const m = String(raw).trim().match(/^v?(\d{1,3})$/i);
  if (!m) return null;
  return `v${String(parseInt(m[1], 10)).padStart(2, '0')}`;
};

router.post('/:id/versions/renumber', protect, async (req, res) => {
  if (!req.user?.is_admin) return res.status(403).json({ message: 'Brak uprawnień – funkcja dostępna tylko dla administratora' });

  const t = await sequelize.transaction();
  try {
    const { from_version, to_version } = req.body;
    const fromRaw = (from_version ?? '').toString().trim();
    const isEmptyGroup = fromRaw === '' || fromRaw === 'Brak_wersji';
    const toVersion = normalizeVersionString(to_version);

    if (!toVersion) {
      await t.rollback();
      return res.status(400).json({ message: 'Nieprawidłowy numer wersji docelowej (oczekiwany format np. v13)' });
    }
    if (!isEmptyGroup && fromRaw.toLowerCase() === toVersion.toLowerCase()) {
      await t.rollback();
      return res.status(400).json({ message: 'Wersja docelowa jest taka sama jak obecna' });
    }

    const doc = await Document.findByPk(req.params.id, { transaction: t });
    if (!doc) {
      await t.rollback();
      return res.status(404).json({ message: 'Nie znaleziono dokumentu' });
    }

    const whereFrom = isEmptyGroup
      ? { document_id: doc.id, [Op.or]: [{ version_string: null }, { version_string: '' }] }
      : { document_id: doc.id, version_string: fromRaw };

    const [movedCount] = await DocumentVersion.update(
      { version_string: toVersion },
      { where: whereFrom, transaction: t }
    );

    if (!movedCount) {
      await t.rollback();
      return res.status(404).json({ message: `Brak plików w wersji ${fromRaw || '(brak)'}` });
    }

    const mergedCount = await DocumentVersion.count({
      where: { document_id: doc.id, version_string: toVersion },
      transaction: t
    });

    // Przelicz aktualną wersję dokumentu na podstawie najnowszego (wg daty wgrania) nieodrzuconego pliku
    const allVersions = await DocumentVersion.findAll({
      where: { document_id: doc.id },
      order: [['createdAt', 'DESC'], ['id', 'DESC']],
      transaction: t
    });
    const latestActive = allVersions.find(v => v.status !== 'rejected') || allVersions[0];

    const oldDocNumber = doc.document_number;
    const oldCurrentVersion = doc.current_version;
    if (latestActive?.version_string) {
      doc.current_version = latestActive.version_string;
      if (doc.document_number) {
        doc.document_number = /v\d+$/i.test(doc.document_number)
          ? doc.document_number.replace(/v\d+$/i, latestActive.version_string)
          : `${doc.document_number.split('v')[0]}${latestActive.version_string}`;
      }
    }

    if (oldDocNumber && oldDocNumber !== doc.document_number) {
      await ensureDocumentDirectory(doc, oldDocNumber, t);
    }
    await doc.save({ transaction: t });

    const userName = req.user?.full_name || req.user?.username || 'Administrator';
    const mergeInfo = mergedCount > movedCount ? ` (scalono z istniejącą wersją – łącznie ${mergedCount} plików)` : '';
    await DocumentLog.create({
      document_id: doc.id,
      action: 'Zmiana numeru wersji',
      description: `Przeniesiono ${movedCount} plik(ów) z wersji ${fromRaw || '(brak)'} do ${toVersion}${mergeInfo}.` +
        (oldCurrentVersion !== doc.current_version ? ` Aktualna wersja dokumentu: ${oldCurrentVersion || '-'} → ${doc.current_version}.` : ''),
      user_name: userName
    }, { transaction: t });

    await t.commit();

    const versions = await DocumentVersion.findAll({
      where: { document_id: doc.id },
      order: [['createdAt', 'DESC'], ['id', 'DESC']]
    });

    res.json({
      message: `Przeniesiono ${movedCount} plik(ów) do wersji ${toVersion}`,
      moved: movedCount,
      merged: mergedCount,
      current_version: doc.current_version,
      document_number: doc.document_number,
      versions
    });
  } catch (error) {
    await t.rollback();
    logger.error('Error renumbering document versions:', error);
    res.status(500).json({ message: 'Błąd podczas zmiany numeru wersji', error: error.message });
  }
});

// Edycja parametrów wersji dokumentu
router.put('/:id/versions/:version_id', async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { version_string, status, changelog } = req.body;

    const doc = await Document.findByPk(req.params.id, { transaction: t });
    if (!doc) {
      await t.rollback();
      return res.status(404).json({ message: 'Nie znaleziono dokumentu' });
    }

    const version = await DocumentVersion.findByPk(req.params.version_id, { transaction: t });
    if (!version || version.document_id !== doc.id) {
      await t.rollback();
      return res.status(404).json({ message: 'Nie znaleziono wersji dokumentu' });
    }

    if (version_string !== undefined) version.version_string = version_string;
    if (changelog !== undefined) version.changelog = changelog;
    await version.save({ transaction: t });

    const latestVersion = await DocumentVersion.findOne({
      where: { document_id: doc.id },
      order: [['createdAt', 'DESC']],
      transaction: t
    });

    const isLatestIteration = latestVersion && latestVersion.id === version.id;

    if (isLatestIteration && version_string !== undefined) {
      const updateFields = {
        current_version: version_string || doc.current_version
      };
      if (doc.document_number) {
        const baseNum = doc.document_number.split('v')[0];
        updateFields.document_number = `${baseNum}${version_string}`;
      }
      await doc.update(updateFields, { transaction: t });
    }

    await t.commit();

    const allVersions = await DocumentVersion.findAll({
      where: { document_id: doc.id },
      order: [['createdAt', 'DESC']]
    });

    res.json({ message: 'Zaktualizowano wersję', versions: allVersions });
  } catch (error) {
    await t.rollback();
    logger.error('Error updating document version:', error);
    res.status(500).json({ message: 'Błąd podczas edycji wersji', error: error.message });
  }
});

// Trwałe usunięcie konkretnej wersji (np. odrzuconej korekty)
router.delete('/:id/versions/:version_id', protect, async (req, res) => {
  if (!req.user?.is_admin) return res.status(403).json({ message: 'Brak uprawnień' });
  try {
    const doc = await Document.findByPk(req.params.id);
    const version = await DocumentVersion.findByPk(req.params.version_id);
    if (!version || !doc) return res.status(404).json({ message: 'Nie znaleziono wersji' });

    // Nie pozwalamy usunąć jedynej/aktywnej wersji głównej (chyba że to 'rejected' korekta)
    if (doc.current_version === version.version_string && doc.file_path === version.file_path && version.status !== 'rejected') {
      return res.status(400).json({ message: 'Nie można usunąć aktywnej wersji, użyj Rollback' });
    }

    const fileToDelete = version.file_path ? path.join(DOCUMENTS_DIR, version.file_path) : null;
    await version.destroy();

    if (fileToDelete && fs.existsSync(fileToDelete)) {
      try { fs.unlinkSync(fileToDelete); } catch (e) { }
    }

    await DocumentLog.create({
      document_id: doc.id,
      action: 'Usunięcie pliku historii',
      description: `Trwale usunięto z historii plik (status: ${version.status}).`,
      user_name: req.user?.full_name || req.user?.username || 'Admin'
    });

    const allVersions = await DocumentVersion.findAll({
      where: { document_id: doc.id },
      order: [['createdAt', 'DESC']]
    });

    res.json({ message: 'Wersja trwale usunięta z bazy i serwera.', versions: allVersions });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.delete('/:id', async (req, res) => {
  let trashItem = null;
  try {
    const doc = await Document.findByPk(req.params.id, {
      include: [{ model: DocumentVersion, as: 'versions' }]
    });
    if (!doc) return res.status(404).json({ message: 'Nie znaleziono' });

    // Pliki fizyczne trafiają do kwarantanny (kosz systemowy) zamiast być kasowane z dysku
    const filePaths = [];
    if (doc.versions && doc.versions.length > 0) {
      for (const version of doc.versions) {
        if (version.file_path) {
          filePaths.push(version.file_path);
          filePaths.push(path.basename(version.file_path));
        }
      }
    }
    if (doc.file_path) {
      filePaths.push(doc.file_path);
      filePaths.push(path.basename(doc.file_path));
    }

    // Migawka dokumentu (bez załadowanych relacji) + wersje, komentarze i logi
    const plainDoc = await Document.findByPk(doc.id);
    trashItem = await trashEntity('document', plainDoc, { user: req.user, files: filePaths });

    await doc.destroy();
    res.json({ message: 'Dokument przeniesiony do kosza' });
  } catch (error) {
    if (trashItem) await rollbackTrash(trashItem);
    logger.error('Error deleting document:', error);
    res.status(500).json({ message: 'Błąd usuwania', error: error.message });
  }
});

// Obniżenie wersji dokumentu
router.post('/:id/downgrade', async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { user_name } = req.body;
    const doc = await Document.findByPk(req.params.id, {
      include: [{ model: DocumentVersion, as: 'versions' }],
      order: [[{ model: DocumentVersion, as: 'versions' }, 'id', 'DESC']]
    });

    if (!doc) {
      await t.rollback();
      return res.status(404).json({ message: 'Nie znaleziono' });
    }

    if (!doc.versions || doc.versions.length <= 1) {
      await t.rollback();
      return res.status(400).json({ message: 'Dokument ma tylko jedną wersję, nie można jej obniżyć.' });
    }

    // Najnowsza wersja do usunięcia
    const latestVersion = doc.versions[0];
    // Poprzednia wersja do przywrócenia
    const previousVersion = doc.versions[1];

    // Usuń fizyczny plik najnowszej wersji, jeśli istnieje
    if (latestVersion.file_path) {
      const fullPath = path.join(DOCUMENTS_DIR, latestVersion.file_path);
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
    }

    // Usuń wersję z bazy
    await latestVersion.destroy({ transaction: t });

    // Przywróć stan dokumentu do poprzedniej wersji
    doc.current_version = previousVersion.version_string;
    doc.file_path = previousVersion.file_path;
    doc.original_name = previousVersion.original_name;
    doc.file_size = previousVersion.file_size;
    doc.mime_type = previousVersion.mime_type;

    // Uaktualnij prefiks document_number jeśli potrzeba
    if (doc.document_number) {
      const baseNum = doc.document_number.split('v')[0];
      doc.document_number = `${baseNum}${previousVersion.version_string}`;
    }

    doc.status = 'SZKIC'; // Reset statusu do szkicu
    await doc.save({ transaction: t });

    await DocumentLog.create({
      document_id: doc.id,
      action: 'Obniżenie wersji',
      description: `Wersja została obniżona do ${previousVersion.version_string}`,
      user_name: user_name || 'Administrator'
    }, { transaction: t });

    await t.commit();
    res.json({ message: 'Obniżono wersję', doc });
  } catch (error) {
    await t.rollback();
    logger.error('Error downgrading document:', error);
    res.status(500).json({ message: 'Błąd podczas obniżania wersji', error: error.message });
  }
});

// ==================== KOMENTARZE I ODPOWIEDZI ====================

// Pobierz wszystkie komentarze dokumentu wraz z odpowiedziami
router.get('/:id/comments', async (req, res) => {
  try {
    const comments = await DocumentComment.findAll({
      where: {
        document_id: req.params.id,
        parent_id: null
      },
      include: [
        {
          model: DocumentComment,
          as: 'replies',
          required: false,
          include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name'] }]
        },
        { model: User, as: 'user', attributes: ['id', 'username', 'full_name'] }
      ],
      order: [
        ['created_at', 'ASC'],
        [{ model: DocumentComment, as: 'replies' }, 'created_at', 'ASC']
      ]
    });
    res.json(comments);
  } catch (error) {
    logger.error('Error fetching comments:', error);
    res.status(500).json({ message: 'Błąd pobierania komentarzy', error: error.message });
  }
});

// Dodaj komentarz główny lub bezpośrednią odpowiedź
router.post('/:id/comments', async (req, res) => {
  try {
    const { content, comment, parent_id, status, tag, user_name, user_id } = req.body;
    const text = (comment || content || '').trim();
    if (!text) {
      return res.status(400).json({ message: 'Treść komentarza jest wymagana' });
    }
    const doc = await Document.findByPk(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Nie znaleziono dokumentu' });

    let parentComment = null;
    if (parent_id) {
      parentComment = await DocumentComment.findOne({
        where: { id: parent_id, document_id: doc.id }
      });
      if (!parentComment) {
        return res.status(404).json({ message: 'Nie znaleziono komentarza nadrzędnego' });
      }
    }

    const initialStatus = parent_id ? 'Do zrobienia' : (status || 'Do zrobienia');

    const createdComment = await DocumentComment.create({
      document_id: doc.id,
      parent_id: parent_id || null,
      user_id: user_id || null,
      user_name: user_name || 'Użytkownik',
      comment: text,
      tag: tag || 'Komentarz',
      status: initialStatus,
    });

    // Rejestracja w historii zmian dokumentu
    await DocumentLog.create({
      document_id: doc.id,
      action: parent_id ? 'Odpowiedź na komentarz' : 'Komentarz',
      description: text,
      user_name: user_name || 'Użytkownik'
    });

    // Powiadomienia o oznaczeniach w tekście (np. @admin)
    const tagMatches = text.match(/@([a-zA-Z0-9_.\\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+)/g);
    if (tagMatches) {
      const uniqueTags = [...new Set(tagMatches.map(t => t.substring(1)))];

      for (const username of uniqueTags) {
        // Znajdź użytkownika po loginie (niezależnie od wielkości liter)
        const taggedUser = await User.findOne({
          where: Sequelize.where(
            Sequelize.fn('lower', Sequelize.col('username')),
            Sequelize.fn('lower', username)
          )
        });

        if (taggedUser && taggedUser.id !== user_id) {
          // Powiadom użytkownika, z wyjątkiem samego siebie
          await sendNotification(
            taggedUser.id,
            'documents',
            'mention',
            `Wspomniano o Tobie w komentarzu (Dokument ${doc.document_number})`,
            `${user_name || 'Ktoś'} oznaczył Cię w komentarzu: "${text}"`,
            `/documents?openDoc=${doc.id}`
          );
        }
      }
    }

    const fullComment = await DocumentComment.findByPk(createdComment.id, {
      include: [
        {
          model: DocumentComment,
          as: 'replies',
          include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name'] }]
        },
        { model: User, as: 'user', attributes: ['id', 'username', 'full_name'] }
      ]
    });

    res.status(201).json(fullComment);
  } catch (error) {
    logger.error('Error adding comment:', error);
    res.status(500).json({ message: 'Błąd dodawania komentarza', error: error.message });
  }
});

// Zmiana statusu komentarza / uwagi przez autora dokumentu
router.patch('/:id/comments/:commentId/status', async (req, res) => {
  try {
    const { status, action_user, user_id, user_role } = req.body;
    if (!status) {
      return res.status(400).json({ message: 'Status jest wymagany' });
    }

    const doc = await Document.findByPk(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Nie znaleziono dokumentu' });

    const comment = await DocumentComment.findOne({
      where: { id: req.params.commentId, document_id: doc.id }
    });
    if (!comment) return res.status(404).json({ message: 'Nie znaleziono komentarza' });

    // Uprawnienia: Autor dokumentu (wg id lub nazwy) lub administrator
    const isOwner = (user_id && doc.creator_id && Number(user_id) === Number(doc.creator_id)) ||
      (user_id && comment.user_id && Number(user_id) === Number(comment.user_id)) ||
      (action_user && (action_user === doc.created_by || action_user === comment.user_name)) ||
      (user_role === 'admin');

    if (!isOwner) {
      return res.status(403).json({ message: 'Tylko autor dokumentu lub administrator może zmieniać status tej uwagi' });
    }

    const oldStatus = comment.status;
    comment.status = status;
    await comment.save();

    await DocumentLog.create({
      document_id: doc.id,
      action: 'Zmiana statusu uwagi',
      description: `Status uwagi zmieniony z "${oldStatus}" na "${status}"`,
      user_name: action_user || 'Autor'
    });

    res.json(comment);
  } catch (error) {
    logger.error('Error updating comment status:', error);
    res.status(500).json({ message: 'Błąd zmiany statusu uwagi', error: error.message });
  }
});

// Usunięcie komentarza
router.delete('/:id/comments/:commentId', async (req, res) => {
  try {
    const comment = await DocumentComment.findOne({
      where: { id: req.params.commentId, document_id: req.params.id }
    });
    if (!comment) return res.status(404).json({ message: 'Nie znaleziono komentarza' });

    await comment.destroy();
    res.json({ message: 'Usunięto komentarz' });
  } catch (error) {
    logger.error('Error deleting comment:', error);
    res.status(500).json({ message: 'Błąd usuwania komentarza', error: error.message });
  }
});


// Podgląd dokumentu - natywnie lub z mammoth dla docx
router.get('/:id/preview', async (req, res) => {
  try {
    let filePath = '';

    if (req.query.version_id) {
      const v = await DocumentVersion.findByPk(req.query.version_id);
      if (v) filePath = v.file_path;
    } else {
      const doc = await Document.findByPk(req.params.id);
      if (doc) filePath = doc.file_path;
    }

    if (!filePath) return res.status(404).json({ message: 'Dokument nie ma pliku' });

    let fullPath = resolveDocumentFilePath(filePath);

    if (!fullPath || !fs.existsSync(fullPath)) return res.status(404).json({ message: 'Plik nie istnieje na serwerze' });

    const ext = path.extname(filePath).toLowerCase();

    // Jeśli frontend żąda raw pliku (np. dla docx-preview w przeglądarce)
    if (req.query.raw === 'true') {
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      return res.sendFile(fullPath);
    }

    // Jeśli to word, zamieniamy do HTML uzywajac Mammoth (fallback)
    if (ext === '.docx') {
      const result = await mammoth.convertToHtml({ path: fullPath });
      const html = `
        <!DOCTYPE html>
        <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; padding: 20px; line-height: 1.6; color: #333; background: white; }
            table { border-collapse: collapse; width: 100%; margin-bottom: 20px; }
            td, th { border: 1px solid #ccc; padding: 8px; }
          </style>
        </head>
        <body>${result.value}</body>
        </html>
      `;
      return res.send(html);
    }

    // Dla PDF, obrazkow idt.
    res.setHeader('Content-Disposition', `inline; filename="${path.basename(filePath)}"`);
    res.sendFile(fullPath);
  } catch (error) {
    logger.error('Preview error:', error);
    res.status(500).json({ message: 'Błąd podglądu', error: error.message });
  }
});

router.get('/:id/download', async (req, res) => {
  try {
    let filePath = '';
    let originalName = 'dokument';
    let doc = null;

    if (req.query.version_id) {
      const v = await DocumentVersion.findByPk(req.query.version_id);
      if (v) { filePath = v.file_path; originalName = v.original_name; }
      doc = await Document.findByPk(req.params.id);
    } else {
      doc = await Document.findByPk(req.params.id);
      if (doc) { filePath = doc.file_path; originalName = doc.original_name; }
    }

    if (!filePath) return res.status(404).json({ message: 'Brak pliku' });

    let fullPath = resolveDocumentFilePath(filePath);
    if (!fullPath || !fs.existsSync(fullPath)) return res.status(404).json({ message: 'Plik nie istnieje na serwerze' });

    // Poprawione nazewnictwo przy pobieraniu: nr dokumentu + rozszerzenie
    let downloadFilename = originalName || 'dokument';
    if (doc && doc.document_number) {
      const ext = path.extname(filePath) || path.extname(originalName) || '.pdf';
      const cleanDocNum = doc.document_number.replace(/[\\/:*?"<>|]/g, '_');
      downloadFilename = `${cleanDocNum}${ext}`;
    }

    res.download(fullPath, downloadFilename);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania', error: error.message });
  }
});

// ==================== GENERATOR PROJEKTÓW ====================



// Wyczyść flagę needs_parent_update
router.put('/:id/clear-parent-update', async (req, res) => {
  try {
    const doc = await Document.findByPk(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Nie znaleziono dokumentu' });

    if (!hasDocWritePermission(req.user) && !isDocumentParticipant(req.user, doc, ['owner', 'pm'])) {
      return res.status(403).json({ message: 'Brak uprawnień do wykonania tej operacji.' });
    }

    await doc.update({ needs_parent_update: false });
    res.json({ message: 'Zaktualizowano status' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
