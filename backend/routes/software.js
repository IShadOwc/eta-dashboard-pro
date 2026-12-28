import express from 'express';
import multer from 'multer';
import {
  multerFileFilter,
  ALLOWED_UPLOAD_EXTENSIONS,
  BLOCKED_UPLOAD_EXTENSIONS
} from '../utils/security.js';
import path from 'path';
import fs from 'fs';
import { Op } from 'sequelize';
import { protect } from '../middleware/authMiddleware.js';
import SoftwareProject from '../models/SoftwareProject.js';
import SoftwareIteration from '../models/SoftwareIteration.js';
import SoftwareFile from '../models/SoftwareFile.js';
import SoftwareComment from '../models/SoftwareComment.js';
import SoftwareLog from '../models/SoftwareLog.js';
import TrashItem from '../models/TrashItem.js';
import User from '../models/User.js';
import { sendNotification } from '../services/notificationService.js';
import { trashEntity, rollbackTrash } from '../services/trashService.js';
import {
  UPLOADS_ROOT,
  SOFTWARE_UPLOADS_DIR,
  findPhysicalFileForDbPath
} from '../utils/fileStorageHelper.js';
const router = express.Router();

const parseOptionalUploadDate = (rawValue) => {
  if (rawValue === undefined || rawValue === null || rawValue === '') return null;
  const parsed = new Date(rawValue);
  if (Number.isNaN(parsed.getTime())) return 'INVALID';
  return parsed;
};

const formatDateForLog = (dateVal) => {
  if (!dateVal) return 'brak';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return 'brak';
  return d.toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' });
};

const resolveSoftwareFilePath = (fileRecord) => {
  if (!fileRecord?.file_path) return null;

  const rawPath = String(fileRecord.file_path).trim();
  if (!rawPath) return null;

  const normalized = rawPath.replace(/\\/g, '/');
  const withoutLeadingSlashes = normalized.replace(/^\/+/, '');
  const relFromUploads = withoutLeadingSlashes.replace(/^api\//i, '').replace(/^uploads\//i, '');
  let decodedRelFromUploads = relFromUploads;
  try {
    decodedRelFromUploads = decodeURIComponent(relFromUploads);
  } catch {}

  const candidates = [
    path.resolve(UPLOADS_ROOT, relFromUploads),
    path.resolve(UPLOADS_ROOT, decodedRelFromUploads),
    path.resolve(process.cwd(), 'uploads', relFromUploads),
    path.resolve(process.cwd(), 'uploads', decodedRelFromUploads),
    path.resolve(process.cwd(), withoutLeadingSlashes),
    path.resolve(rawPath)
  ];

  for (const cand of candidates) {
    try {
      if (cand && fs.existsSync(cand) && fs.statSync(cand).isFile()) {
        return cand;
      }
    } catch {}
  }

  // Fallback przez fileStorageHelper (obsługuje pliki przeniesione do podfolderów projektów, mojibake, usunięte prefiksy timestampu)
  const foundByPath = findPhysicalFileForDbPath(rawPath, [SOFTWARE_UPLOADS_DIR]);
  if (foundByPath && fs.existsSync(foundByPath)) {
    return foundByPath;
  }

  // Ostateczny fallback po oryginalnej nazwie w folderze projektu
  if (fileRecord.original_name) {
    const projectPrefix = `projekt_${fileRecord.project_id}_`;
    const extraDirs = [SOFTWARE_UPLOADS_DIR];
    try {
      if (fs.existsSync(SOFTWARE_UPLOADS_DIR)) {
        const entries = fs.readdirSync(SOFTWARE_UPLOADS_DIR, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory() && entry.name.startsWith(projectPrefix)) {
            extraDirs.unshift(path.join(SOFTWARE_UPLOADS_DIR, entry.name));
          }
        }
      }
    } catch {}

    const foundByOrig = findPhysicalFileForDbPath(fileRecord.original_name, extraDirs);
    if (foundByOrig && fs.existsSync(foundByOrig)) {
      return foundByOrig;
    }
  }

  return null;
};

const uploadDir = 'uploads/software/';
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Konfiguracja multer (wysoki limit 5GB dla oprogramowania)
const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, uploadDir);
  },
  filename(req, file, cb) {
    cb(null, `${Date.now()}-${file.originalname.replace(/\s+/g, '_')}`);
  }
});

const upload = multer({
  storage,
  fileFilter: multerFileFilter,
  limits: { fileSize: 5 * 1024 * 1024 * 1024 } // 5 GB
});

// Konfiguracja dla przesyłania fragmentami (Chunked Upload dla dużych plików > 100MB)
const chunkTempDir = path.join(uploadDir, '_chunks');
if (!fs.existsSync(chunkTempDir)) {
  fs.mkdirSync(chunkTempDir, { recursive: true });
}

const chunkStorage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, chunkTempDir);
  },
  filename(req, file, cb) {
    cb(null, `tmp-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`);
  }
});

const chunkUpload = multer({
  storage: chunkStorage,
  limits: { fileSize: 50 * 1024 * 1024 } // 50MB na pojedynczy fragment (standardowo 5MB)
});

// Endpoint do wgrywania pojedynczego fragmentu pliku (obsługa plików dowolnej wielkości)
router.post('/upload/chunk', protect, chunkUpload.single('chunk'), async (req, res) => {
  try {
    const chunkFile = req.file;
    if (!chunkFile) {
      return res.status(400).json({ message: 'Brak fragmentu pliku' });
    }

    const { uploadId, fileName } = req.body;
    const chunkIndex = parseInt(req.body.chunkIndex, 10);
    const totalChunks = parseInt(req.body.totalChunks, 10);

    if (!uploadId || isNaN(chunkIndex) || isNaN(totalChunks) || !fileName) {
      if (fs.existsSync(chunkFile.path)) {
        try { fs.unlinkSync(chunkFile.path); } catch (e) {}
      }
      return res.status(400).json({ message: 'Nieprawidłowe parametry fragmentu' });
    }

    const ext = path.extname(String(fileName)).toLowerCase();
    if (!ext || BLOCKED_UPLOAD_EXTENSIONS.has(ext) || !ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
      if (fs.existsSync(chunkFile.path)) {
        try { fs.unlinkSync(chunkFile.path); } catch (e) {}
      }
      return res.status(400).json({ message: `Niedozwolony typ pliku (${ext || 'brak rozszerzenia'}).` });
    }

    const safeUploadId = uploadId.replace(/[^a-zA-Z0-9_-]/g, '');
    const fileChunkDir = path.join(chunkTempDir, safeUploadId);
    if (!fs.existsSync(fileChunkDir)) {
      fs.mkdirSync(fileChunkDir, { recursive: true });
    }

    const targetChunkPath = path.join(fileChunkDir, `chunk_${String(chunkIndex).padStart(6, '0')}`);
    fs.renameSync(chunkFile.path, targetChunkPath);

    const existingChunks = fs.readdirSync(fileChunkDir).filter(f => f.startsWith('chunk_'));
    if (existingChunks.length < totalChunks) {
      return res.json({
        status: 'chunk_received',
        chunkIndex,
        totalChunks,
        received: existingChunks.length
      });
    }

    // Wszystkie fragmenty dotarły - scalanie w finalny plik
    const safeOrigName = path.basename(fileName);
    const cleanFileName = `${Date.now()}-${safeOrigName.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const finalFilePath = path.join(uploadDir, cleanFileName);

    const writeStream = fs.createWriteStream(finalFilePath);
    for (let i = 0; i < totalChunks; i++) {
      const partPath = path.join(fileChunkDir, `chunk_${String(i).padStart(6, '0')}`);
      if (!fs.existsSync(partPath)) {
        writeStream.close();
        return res.status(400).json({ message: `Brakujący fragment ${i} podczas scalania` });
      }
      const data = fs.readFileSync(partPath);
      writeStream.write(data);
      try { fs.unlinkSync(partPath); } catch (e) {}
    }
    writeStream.end();

    await new Promise((resolve, reject) => {
      writeStream.on('finish', resolve);
      writeStream.on('error', reject);
    });

    try { fs.rmdirSync(fileChunkDir); } catch (e) {}

    const fileStat = fs.statSync(finalFilePath);

    res.json({
      status: 'complete',
      file: {
        original_name: safeOrigName,
        file_path: finalFilePath.replace(/\\/g, '/'),
        size: fileStat.size
      }
    });
  } catch (error) {
    console.error('Błąd uploadu chunk:', error);
    res.status(500).json({ message: 'Błąd uploadu fragmentu', error: error.message });
  }
});

// Pobieranie wszystkich projektów
router.get('/projects', protect, async (req, res) => {
  try {
    const projects = await SoftwareProject.findAll({
      include: [
        { model: User, as: 'verifier', attributes: ['id', 'username', 'full_name'] },
        { model: User, as: 'approver', attributes: ['id', 'username', 'full_name'] },
        { model: User, as: 'creator', attributes: ['id', 'username'] }
      ],
      order: [['updatedAt', 'DESC']]
    });
    res.json(projects);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania projektów', error: error.message });
  }
});

// Tworzenie nowego projektu (może mieć pliki)
router.post('/projects', protect, upload.array('files'), async (req, res) => {
  try {
    const { name, version, type, tech, description, verifier_id, approver_id, repoUrl } = req.body;
    
    const project = await SoftwareProject.create({
      name,
      version: version || 'v1.0',
      type,
      tech,
      description,
      status: 'Draft',
      repoUrl,
      verifier_id: verifier_id ? parseInt(verifier_id) : null,
      approver_id: approver_id ? parseInt(approver_id) : null,
      created_by: req.user.id
    });

    // Zapisanie plików jeśli istnieją (z chunked upload lub tradycyjnego multipart)
    let filesToSave = [];
    if (req.body.uploadedFiles) {
      if (typeof req.body.uploadedFiles === 'string') {
        try { filesToSave = JSON.parse(req.body.uploadedFiles); } catch (e) {}
      } else if (Array.isArray(req.body.uploadedFiles)) {
        filesToSave = req.body.uploadedFiles;
      }
    }
    if (req.files && req.files.length > 0) {
      for (const file of req.files) {
        filesToSave.push({
          original_name: file.originalname,
          file_path: file.path.replace(/\\/g, '/'),
          size: file.size
        });
      }
    }

    const customUploadDate = parseOptionalUploadDate(req.body.uploaded_at);
    if (customUploadDate === 'INVALID') {
      return res.status(400).json({ message: 'Nieprawidłowy format daty wgrania plików' });
    }

    for (const file of filesToSave) {
      const fileCreatePayload = {
        project_id: project.id,
        original_name: file.original_name,
        file_path: file.file_path,
        size: file.size,
        uploader_id: req.user.id
      };
      if (customUploadDate) {
        fileCreatePayload.createdAt = customUploadDate;
      }
      await SoftwareFile.create(fileCreatePayload);
    }

    // Powiadomienia o utworzeniu projektu
    if (project.verifier_id) {
      await sendNotification(
        project.verifier_id,
        'software',
        'verifier',
        'Nowy projekt oprogramowania do weryfikacji',
        `Projekt ${project.name} (${project.version || 'v1.0'}) oczekuje na weryfikację.`,
        `/software`
      );
    }
    if (project.approver_id) {
      await sendNotification(
        project.approver_id,
        'software',
        'approver',
        'Nowy projekt oprogramowania do zatwierdzenia',
        `Projekt ${project.name} (${project.version || 'v1.0'}) oczekuje na zatwierdzenie.`,
        `/software`
      );
    }

    // Zapisz utworzenie w historii
    await SoftwareLog.create({
      project_id: project.id,
      user_id: req.user?.id,
      user_name: req.user?.username || req.user?.full_name || 'Użytkownik',
      action: 'PROJECT_CREATED',
      old_status: null,
      new_status: project.status || 'Draft',
      details: `Utworzono projekt "${project.name}" (wersja: ${project.version || 'v1.0'})`
    });

    res.status(201).json(project);
  } catch (error) {
    res.status(500).json({ message: 'Błąd tworzenia projektu', error: error.message });
  }
});

// Pobieranie szczegółów projektu z iteracjami i plikami
router.get('/projects/:id', protect, async (req, res) => {
  try {
    const project = await SoftwareProject.findByPk(req.params.id, {
      include: [
        { model: User, as: 'creator', attributes: ['id', 'username', 'full_name'] },
        { model: User, as: 'verifier', attributes: ['id', 'username', 'full_name'] },
        { model: User, as: 'approver', attributes: ['id', 'username', 'full_name'] },
        { 
          model: SoftwareIteration, 
          as: 'iterations',
          required: false,
          where: { [Op.or]: [{ is_deleted: false }, { is_deleted: null }] },
          include: [{ model: User, as: 'creator', attributes: ['id', 'username'] }]
        },
        { 
          model: SoftwareFile, 
          as: 'files',
          required: false,
          where: { [Op.or]: [{ is_deleted: false }, { is_deleted: null }] },
          include: [{ model: User, as: 'uploader', attributes: ['id', 'username'] }]
        },
        {
          model: SoftwareLog,
          as: 'logs',
          include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name'] }]
        }
      ],
      order: [
        [{ model: SoftwareIteration, as: 'iterations' }, 'createdAt', 'DESC'],
        [{ model: SoftwareFile, as: 'files' }, 'createdAt', 'DESC'],
        [{ model: SoftwareLog, as: 'logs' }, 'createdAt', 'DESC']
      ]
    });

    if (!project) return res.status(404).json({ message: 'Projekt nie znaleziony' });

    // Pobieramy elementy w koszu dla tego projektu
    const deletedFiles = await SoftwareFile.findAll({
      where: { project_id: req.params.id, is_deleted: true },
      include: [{ model: User, as: 'uploader', attributes: ['id', 'username'] }],
      order: [['deleted_at', 'DESC'], ['updatedAt', 'DESC']]
    });

    const deletedIterations = await SoftwareIteration.findAll({
      where: { project_id: req.params.id, is_deleted: true },
      include: [{ model: User, as: 'creator', attributes: ['id', 'username'] }],
      order: [['deleted_at', 'DESC'], ['updatedAt', 'DESC']]
    });

    const projectData = project.toJSON();
    projectData.deletedFiles = deletedFiles;
    projectData.deletedIterations = deletedIterations;

    res.json(projectData);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania projektu', error: error.message });
  }
});

// Zmiana statusu projektu
router.put('/projects/:id/status', protect, async (req, res) => {
  try {
    const { status, comment } = req.body;
    const project = await SoftwareProject.findByPk(req.params.id);
    if (!project) return res.status(404).json({ message: 'Projekt nie znaleziony' });

    const oldStatus = project.status;
    project.status = status;
    await project.save();

    // Zapisz zmianę statusu w historii
    await SoftwareLog.create({
      project_id: project.id,
      user_id: req.user?.id,
      user_name: req.user?.username || req.user?.full_name || 'Użytkownik',
      action: 'STATUS_CHANGE',
      old_status: oldStatus,
      new_status: status,
      comment: comment ? String(comment).trim() : null,
      details: `Zmiana statusu z "${oldStatus}" na "${status}"`
    });

    if (['Do weryfikacji', 'DO_WERYFIKACJI', 'To Verify'].includes(status) && project.verifier_id) {
      await sendNotification(
        project.verifier_id,
        'software',
        'verifier',
        'Projekt zgłoszony do weryfikacji',
        `Projekt oprogramowania ${project.name} oczekuje na Twoją weryfikację.`,
        `/software`
      );
    } else if (['Do zatwierdzenia', 'DO_ZATWIERDZENIA', 'To Approve'].includes(status) && project.approver_id) {
      await sendNotification(
        project.approver_id,
        'software',
        'approver',
        'Projekt zgłoszony do zatwierdzenia',
        `Projekt oprogramowania ${project.name} oczekuje na Twoje zatwierdzenie.`,
        `/software`
      );
    } else if (['Zatwierdzony', 'ZATWIERDZONY', 'Approved', 'Odrzucony', 'ODRZUCONY', 'Rejected'].includes(status)) {
      if (project.created_by) {
        await sendNotification(
          project.created_by,
          'software',
          'author',
          `Status projektu oprogramowania: ${status}`,
          `Projekt ${project.name} zmienił status z "${oldStatus}" na "${status}".`,
          `/software`
        );
      }
    }

    res.json(project);
  } catch (error) {
    res.status(500).json({ message: 'Błąd zmiany statusu', error: error.message });
  }
});

// Edycja szczegółów projektu
router.put('/projects/:id', protect, async (req, res) => {
  try {
    const { name, version, type, tech, description, verifier_id, approver_id, repoUrl } = req.body;
    const project = await SoftwareProject.findByPk(req.params.id);
    if (!project) return res.status(404).json({ message: 'Projekt nie znaleziony' });

    project.name = name || project.name;
    project.version = version || project.version;
    project.type = type || project.type;
    project.tech = tech !== undefined ? tech : project.tech;
    project.description = description !== undefined ? description : project.description;
    project.verifier_id = verifier_id ? parseInt(verifier_id) : null;
    project.approver_id = approver_id ? parseInt(approver_id) : null;
    project.repoUrl = repoUrl !== undefined ? repoUrl : project.repoUrl;

    await project.save();
    res.json(project);
  } catch (error) {
    res.status(500).json({ message: 'Błąd edycji projektu', error: error.message });
  }
});

// Usuwanie projektu
router.delete('/projects/:id', protect, async (req, res) => {
  let trashItem = null;
  try {
    const project = await SoftwareProject.findByPk(req.params.id);
    if (!project) return res.status(404).json({ message: 'Projekt nie znaleziony' });
    
    // Zbieramy powiązane pliki fizyczne projektu ze wszystkich iteracji
    const files = await SoftwareFile.findAll({ where: { project_id: project.id } });
    const filePaths = files.map((f) => f.file_path);

    trashItem = await trashEntity('software', project, { user: req.user, files: filePaths });
    await project.destroy();
    res.json({ message: 'Projekt przeniesiony do kosza' });
  } catch (error) {
    if (trashItem) await rollbackTrash(trashItem);
    res.status(500).json({ message: 'Błąd usuwania', error: error.message });
  }
});

// Dodawanie iteracji
router.post('/projects/:id/iterations', protect, upload.array('files'), async (req, res) => {
  try {
    const { version, changelog } = req.body;
    const project_id = req.params.id;

    const iteration = await SoftwareIteration.create({
      project_id,
      version: version || `v${Date.now()}`,
      changelog: changelog || '',
      created_by: req.user.id
    });

    let filesToSave = [];
    if (req.body.uploadedFiles) {
      if (typeof req.body.uploadedFiles === 'string') {
        try { filesToSave = JSON.parse(req.body.uploadedFiles); } catch (e) {}
      } else if (Array.isArray(req.body.uploadedFiles)) {
        filesToSave = req.body.uploadedFiles;
      }
    }

    if (req.files && req.files.length > 0) {
      for (const file of req.files) {
        filesToSave.push({
          original_name: file.originalname,
          file_path: file.path.replace(/\\/g, '/'),
          size: file.size
        });
      }
    }

    const customUploadDate = parseOptionalUploadDate(req.body.uploaded_at);
    if (customUploadDate === 'INVALID') {
      return res.status(400).json({ message: 'Nieprawidłowy format daty wgrania plików' });
    }

    // Zapis plików iteracji
    if (filesToSave.length > 0) {
      for (const file of filesToSave) {
        const fileCreatePayload = {
          project_id,
          iteration_id: iteration.id,
          original_name: file.original_name,
          file_path: file.file_path,
          size: file.size,
          uploader_id: req.user.id
        };
        if (customUploadDate) {
          fileCreatePayload.createdAt = customUploadDate;
        }
        await SoftwareFile.create(fileCreatePayload);
      }
    }

    // Log w historii projektu
    await SoftwareLog.create({
      project_id,
      user_id: req.user?.id,
      user_name: req.user?.username || req.user?.full_name || 'Użytkownik',
      action: 'ITERATION_CREATED',
      old_status: null,
      new_status: null,
      details: `Utworzono nową iterację "${iteration.version}" (${filesToSave.length} plików)`
    });

    res.status(201).json(iteration);
  } catch (error) {
    console.error('Błąd tworzenia iteracji:', error);
    res.status(500).json({ message: 'Błąd tworzenia iteracji', error: error.message });
  }
});

// Dodawanie plików bezpośrednio do projektu lub istniejącej iteracji (bez tworzenia nowej iteracji)
router.post('/projects/:id/files', protect, upload.array('files'), async (req, res) => {
  try {
    const project_id = req.params.id;
    const iteration_id = req.body.iteration_id ? parseInt(req.body.iteration_id) : null;
    let filesToSave = [];

    if (req.body.uploadedFiles) {
      if (typeof req.body.uploadedFiles === 'string') {
        try { filesToSave = JSON.parse(req.body.uploadedFiles); } catch (e) {}
      } else if (Array.isArray(req.body.uploadedFiles)) {
        filesToSave = req.body.uploadedFiles;
      }
    }

    if (req.files && req.files.length > 0) {
      for (const file of req.files) {
        filesToSave.push({
          original_name: file.originalname,
          file_path: file.path.replace(/\\/g, '/'),
          size: file.size
        });
      }
    }

    if (filesToSave.length === 0) {
      return res.status(400).json({ message: 'Brak plików do dodania' });
    }

    const customUploadDate = parseOptionalUploadDate(req.body.uploaded_at);
    if (customUploadDate === 'INVALID') {
      return res.status(400).json({ message: 'Nieprawidłowy format daty wgrania plików' });
    }

    const createdRecords = [];
    for (const f of filesToSave) {
      const fileCreatePayload = {
        project_id,
        iteration_id,
        original_name: f.original_name,
        file_path: f.file_path,
        size: f.size,
        uploader_id: req.user.id
      };
      if (customUploadDate) {
        fileCreatePayload.createdAt = customUploadDate;
      }
      const rec = await SoftwareFile.create(fileCreatePayload);
      createdRecords.push(rec);
    }

    await SoftwareLog.create({
      project_id,
      user_id: req.user?.id,
      user_name: req.user?.username || req.user?.full_name || 'Użytkownik',
      action: 'FILES_UPLOADED',
      old_status: null,
      new_status: null,
      details: `Dodano ${createdRecords.length} plik(ów) do ${iteration_id ? `iteracji #${iteration_id}` : 'projektu'}`
    });

    res.status(201).json(createdRecords);
  } catch (error) {
    console.error('Błąd dodawania plików:', error);
    res.status(500).json({ message: 'Błąd dodawania plików', error: error.message });
  }
});

// Pobieranie pliku
router.get('/download/:fileId', protect, async (req, res) => {
  try {
    const fileRecord = await SoftwareFile.findByPk(req.params.fileId);
    if (!fileRecord) return res.status(404).json({ message: 'Plik nie istnieje w bazie' });

    const filePath = resolveSoftwareFilePath(fileRecord);
    if (!filePath) {
      console.warn(`[Software Download] Nie znaleziono pliku na dysku (id=${fileRecord.id}, file_path=${fileRecord.file_path})`);
      return res.status(404).json({ message: 'Plik nie istnieje na serwerze' });
    }

    res.download(filePath, fileRecord.original_name || path.basename(filePath));
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania', error: error.message });
  }
});

// Aktualizacja pliku (przypisanie do iteracji i/lub edycja daty wgrania)
router.put('/files/:fileId', protect, async (req, res) => {
  try {
    const { iteration_id } = req.body;
    const rawUploadedAt = req.body.uploaded_at !== undefined ? req.body.uploaded_at : req.body.createdAt;
    const fileRecord = await SoftwareFile.findByPk(req.params.fileId);
    if (!fileRecord) return res.status(404).json({ message: 'Plik nie istnieje' });

    if (iteration_id !== undefined) {
      fileRecord.iteration_id = iteration_id ? parseInt(iteration_id, 10) : null;
      await fileRecord.save();
    }

    if (rawUploadedAt !== undefined) {
      const parsedDate = parseOptionalUploadDate(rawUploadedAt);
      if (!parsedDate || parsedDate === 'INVALID') {
        return res.status(400).json({ message: 'Nieprawidłowy format daty wgrania' });
      }

      const oldDate = fileRecord.createdAt;
      const mysqlUtcDatetime = parsedDate.toISOString().slice(0, 19).replace('T', ' ');

      await SoftwareFile.sequelize.query(
        'UPDATE software_files SET createdAt = ? WHERE id = ?',
        { replacements: [mysqlUtcDatetime, fileRecord.id] }
      );

      await fileRecord.reload();

      await SoftwareLog.create({
        project_id: fileRecord.project_id,
        user_id: req.user?.id,
        user_name: req.user?.username || req.user?.full_name || 'Użytkownik',
        action: 'FILE_DATE_UPDATED',
        old_status: null,
        new_status: null,
        details: `Zmieniono datę wgrania pliku "${fileRecord.original_name}" z ${formatDateForLog(oldDate)} na ${formatDateForLog(parsedDate)}`
      });
    }

    res.json(fileRecord);
  } catch (error) {
    res.status(500).json({ message: 'Błąd edycji pliku', error: error.message });
  }
});

// Przeniesienie konkretnego pliku do kosza
router.delete('/files/:fileId', protect, async (req, res) => {
  try {
    const fileRecord = await SoftwareFile.findByPk(req.params.fileId);
    if (!fileRecord) return res.status(404).json({ message: 'Plik nie istnieje w bazie' });

    const projectId = fileRecord.project_id;
    const fileName = fileRecord.original_name;

    fileRecord.is_deleted = true;
    fileRecord.deleted_at = new Date();
    await fileRecord.save();

    // Rejestracja w systemowym TrashItem (dla ogólnego kosza administratora)
    try {
      await TrashItem.create({
        entity_type: 'software_file',
        entity_id: fileRecord.id,
        title: fileRecord.original_name,
        subtitle: `Projekt #${projectId} • ${(Number(fileRecord.size) / (1024 * 1024)).toFixed(2)} MB`,
        deleted_by: req.user?.full_name || req.user?.username || null,
        deleted_by_id: req.user?.id || null,
        snapshot: { record: fileRecord.toJSON() },
        files: [{ original: fileRecord.file_path, size: fileRecord.size }],
        summary: { 'Rozmiar': `${(Number(fileRecord.size) / (1024 * 1024)).toFixed(2)} MB` },
        total_size: Number(fileRecord.size) || 0
      });
    } catch (err) {
      console.error('Błąd rejestracji w TrashItem:', err.message);
    }

    // Log w historii projektu
    await SoftwareLog.create({
      project_id: projectId,
      user_id: req.user?.id,
      user_name: req.user?.username || req.user?.full_name || 'Użytkownik',
      action: 'FILE_TRASHED',
      old_status: null,
      new_status: null,
      details: `Przeniesiono plik "${fileName}" do kosza (ID: ${req.params.fileId})`
    });

    res.json({ message: 'Plik został przeniesiony do kosza' });
  } catch (error) {
    console.error('Błąd przenoszenia pliku do kosza:', error);
    res.status(500).json({ message: 'Błąd usuwania pliku', error: error.message });
  }
});

// Przywrócenie pliku z kosza
router.post('/files/:fileId/restore', protect, async (req, res) => {
  try {
    const fileRecord = await SoftwareFile.findByPk(req.params.fileId);
    if (!fileRecord) return res.status(404).json({ message: 'Plik nie istnieje' });

    fileRecord.is_deleted = false;
    fileRecord.deleted_at = null;
    await fileRecord.save();

    // Usunięcie z systemowego kosza
    await TrashItem.destroy({
      where: { entity_type: 'software_file', entity_id: fileRecord.id }
    }).catch(() => {});

    await SoftwareLog.create({
      project_id: fileRecord.project_id,
      user_id: req.user?.id,
      user_name: req.user?.username || req.user?.full_name || 'Użytkownik',
      action: 'FILE_RESTORED',
      old_status: null,
      new_status: null,
      details: `Przywrócono plik "${fileRecord.original_name}" z kosza`
    });

    res.json({ message: 'Plik został pomyślnie przywrócony', file: fileRecord });
  } catch (error) {
    console.error('Błąd przywracania pliku:', error);
    res.status(500).json({ message: 'Błąd przywracania pliku', error: error.message });
  }
});

// Trwałe usunięcie pliku (fizyczne usunięcie z dysku i bazy)
router.delete('/files/:fileId/permanent', protect, async (req, res) => {
  try {
    const fileRecord = await SoftwareFile.findByPk(req.params.fileId);
    if (!fileRecord) return res.status(404).json({ message: 'Plik nie istnieje w bazie' });

    // Próba fizycznego usunięcia pliku z dysku
    const resolvedFilePath = resolveSoftwareFilePath(fileRecord);
    if (resolvedFilePath && fs.existsSync(resolvedFilePath)) {
      try { fs.unlinkSync(resolvedFilePath); } catch (e) {}
    }

    const projectId = fileRecord.project_id;
    const fileName = fileRecord.original_name;

    await fileRecord.destroy();

    await TrashItem.destroy({
      where: { entity_type: 'software_file', entity_id: req.params.fileId }
    }).catch(() => {});

    await SoftwareLog.create({
      project_id: projectId,
      user_id: req.user?.id,
      user_name: req.user?.username || req.user?.full_name || 'Użytkownik',
      action: 'FILE_PURGED',
      old_status: null,
      new_status: null,
      details: `Trwale usunięto plik "${fileName}" z dysku i bazy`
    });

    res.json({ message: 'Plik został trwale usunięty' });
  } catch (error) {
    console.error('Błąd trwałego usuwania pliku:', error);
    res.status(500).json({ message: 'Błąd trwałego usuwania pliku', error: error.message });
  }
});

// Aktualizacja iteracji (edycja wersji i changelogu)
router.put('/iterations/:iterationId', protect, async (req, res) => {
  try {
    const iteration = await SoftwareIteration.findByPk(req.params.iterationId);
    if (!iteration) return res.status(404).json({ message: 'Iteracja nie istnieje' });

    const { version, changelog } = req.body;
    const oldVersion = iteration.version;

    if (version) iteration.version = version;
    if (changelog !== undefined) iteration.changelog = changelog;

    await iteration.save();

    await SoftwareLog.create({
      project_id: iteration.project_id,
      user_id: req.user?.id,
      user_name: req.user?.username || req.user?.full_name || 'Użytkownik',
      action: 'ITERATION_UPDATED',
      old_status: null,
      new_status: null,
      details: `Zaktualizowano iterację "${oldVersion}" -> "${iteration.version}"`
    });

    res.json(iteration);
  } catch (error) {
    console.error('Błąd aktualizacji iteracji:', error);
    res.status(500).json({ message: 'Błąd aktualizacji iteracji', error: error.message });
  }
});

// Przeniesienie konkretnej iteracji do kosza
router.delete('/iterations/:iterationId', protect, async (req, res) => {
  try {
    const iteration = await SoftwareIteration.findByPk(req.params.iterationId);
    if (!iteration) return res.status(404).json({ message: 'Iteracja nie istnieje' });

    const projectId = iteration.project_id;
    const version = iteration.version;

    iteration.is_deleted = true;
    iteration.deleted_at = new Date();
    await iteration.save();

    // Pliki powiązane z tą iteracją również oznaczamy jako usunięte
    await SoftwareFile.update(
      { is_deleted: true, deleted_at: new Date() },
      { where: { iteration_id: iteration.id } }
    );

    try {
      await TrashItem.create({
        entity_type: 'software_iteration',
        entity_id: iteration.id,
        title: `Iteracja ${iteration.version}`,
        subtitle: `Projekt #${projectId} • ${iteration.changelog ? iteration.changelog.slice(0, 80) : ''}`,
        deleted_by: req.user?.full_name || req.user?.username || null,
        deleted_by_id: req.user?.id || null,
        snapshot: { record: iteration.toJSON() },
        files: [],
        summary: { 'Wersja': iteration.version },
        total_size: 0
      });
    } catch (err) {
      console.error('Błąd rejestracji iteracji w TrashItem:', err.message);
    }

    // Log w historii projektu
    await SoftwareLog.create({
      project_id: projectId,
      user_id: req.user?.id,
      user_name: req.user?.username || req.user?.full_name || 'Użytkownik',
      action: 'ITERATION_TRASHED',
      old_status: null,
      new_status: null,
      details: `Przeniesiono iterację "${version}" do kosza (ID: ${req.params.iterationId})`
    });

    res.json({ message: 'Iteracja została przeniesiona do kosza' });
  } catch (error) {
    console.error('Błąd przenoszenia iteracji do kosza:', error);
    res.status(500).json({ message: 'Błąd usuwania iteracji', error: error.message });
  }
});

// Przywrócenie iteracji z kosza
router.post('/iterations/:iterationId/restore', protect, async (req, res) => {
  try {
    const iteration = await SoftwareIteration.findByPk(req.params.iterationId);
    if (!iteration) return res.status(404).json({ message: 'Iteracja nie istnieje' });

    iteration.is_deleted = false;
    iteration.deleted_at = null;
    await iteration.save();

    // Przywracamy pliki powiązane z tą iteracją
    await SoftwareFile.update(
      { is_deleted: false, deleted_at: null },
      { where: { iteration_id: iteration.id, is_deleted: true } }
    );

    await TrashItem.destroy({
      where: { entity_type: 'software_iteration', entity_id: iteration.id }
    }).catch(() => {});

    await SoftwareLog.create({
      project_id: iteration.project_id,
      user_id: req.user?.id,
      user_name: req.user?.username || req.user?.full_name || 'Użytkownik',
      action: 'ITERATION_RESTORED',
      old_status: null,
      new_status: null,
      details: `Przywrócono iterację "${iteration.version}" z kosza`
    });

    res.json({ message: 'Iteracja została pomyślnie przywrócona', iteration });
  } catch (error) {
    console.error('Błąd przywracania iteracji:', error);
    res.status(500).json({ message: 'Błąd przywracania iteracji', error: error.message });
  }
});

// Trwałe usunięcie iteracji
router.delete('/iterations/:iterationId/permanent', protect, async (req, res) => {
  try {
    const iteration = await SoftwareIteration.findByPk(req.params.iterationId);
    if (!iteration) return res.status(404).json({ message: 'Iteracja nie istnieje' });

    const projectId = iteration.project_id;
    const version = iteration.version;

    // Odpinamy powiązane pliki (pozostają w projekcie jako pliki główne)
    await SoftwareFile.update(
      { iteration_id: null },
      { where: { iteration_id: iteration.id } }
    );

    await iteration.destroy();

    await TrashItem.destroy({
      where: { entity_type: 'software_iteration', entity_id: req.params.iterationId }
    }).catch(() => {});

    await SoftwareLog.create({
      project_id: projectId,
      user_id: req.user?.id,
      user_name: req.user?.username || req.user?.full_name || 'Użytkownik',
      action: 'ITERATION_PURGED',
      old_status: null,
      new_status: null,
      details: `Trwale usunięto iterację "${version}"`
    });

    res.json({ message: 'Iteracja została trwale usunięta' });
  } catch (error) {
    console.error('Błąd trwałego usuwania iteracji:', error);
    res.status(500).json({ message: 'Błąd usuwania iteracji', error: error.message });
  }
});

// Pobranie komentarzy do iteracji
router.get('/iterations/:id/comments', protect, async (req, res) => {
  try {
    const comments = await SoftwareComment.findAll({
      where: { iteration_id: req.params.id },
      order: [['createdAt', 'DESC']]
    });
    res.json(comments);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania komentarzy', error: error.message });
  }
});

// Dodanie komentarza do iteracji
router.post('/iterations/:id/comments', protect, async (req, res) => {
  try {
    const { comment } = req.body;
    const iterationId = req.params.id;
    const user = await User.findByPk(req.user.id);
    
    const newComment = await SoftwareComment.create({
      iteration_id: iterationId,
      user_id: user.id,
      user_name: user.full_name,
      comment
    });
    
    res.status(201).json(newComment);
  } catch (error) {
    res.status(500).json({ message: 'Błąd dodawania komentarza', error: error.message });
  }
});

export default router;
