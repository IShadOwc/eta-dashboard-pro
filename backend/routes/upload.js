import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { protect } from '../middleware/authMiddleware.js';
import {
  multerFileFilter,
  ALLOWED_UPLOAD_EXTENSIONS,
  BLOCKED_UPLOAD_EXTENSIONS
} from '../utils/security.js';
import {
  sanitizeFileName,
  sanitizeFolderName,
  fixMojibake,
  getProductSubfolderForField,
  resolveUniqueFileName
} from '../utils/fileStorageHelper.js';

const router = express.Router();

// Upewnij się, że folder uploads istnieje
const uploadDir = 'uploads/';
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

/**
 * Wyznacza docelowy podkatalog wewnątrz uploads/ na podstawie parametrów (query lub body).
 * Jeśli znany jest numer zamówienia lub ID produktu, od razu zapisuje plik w dedykowanym folderze.
 */
function resolveTargetUploadSubdir(req) {
  const targetType = req.query?.targetType || req.body?.targetType || '';
  const orderNumber = req.query?.orderNumber || req.body?.orderNumber || '';
  const productId = req.query?.productId || req.body?.productId || '';
  const productName = req.query?.productName || req.body?.productName || '';
  const fieldName = req.query?.fieldName || req.body?.fieldName || '';
  const issueId = req.query?.issueId || req.body?.issueId || '';

  if (targetType === 'order' && orderNumber && String(orderNumber).trim()) {
    const folder = sanitizeFolderName(`zamowienie_${orderNumber}`);
    return path.join(uploadDir, 'orders', folder);
  }

  if (targetType === 'product' && productId && String(productId).trim()) {
    const folder = sanitizeFolderName(`produkt_${productId}_${productName || 'produkt'}`);
    const sub = getProductSubfolderForField(fieldName);
    return path.join(uploadDir, 'products', folder, sub);
  }

  if (targetType === 'issue' && issueId && String(issueId).trim()) {
    return path.join(uploadDir, 'issues', `usterka_${sanitizeFolderName(issueId)}`);
  }

  return uploadDir;
}

// Konfiguracja multer
const storage = multer.diskStorage({
  destination(req, file, cb) {
    const targetDir = resolveTargetUploadSubdir(req);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    cb(null, targetDir);
  },
  filename(req, file, cb) {
    const targetDir = resolveTargetUploadSubdir(req);
    const isDedicatedFolder = path.resolve(targetDir) !== path.resolve(uploadDir);
    const cleanName = sanitizeFileName(file.originalname, { stripTimestamp: true });
    // Jeśli plik trafia już bezpośrednio do dedykowanego folderu zamówienia/produktu, nie dodajemy zbędnego timestampu,
    // ale zawsze chronimy istniejące pliki przed nadpisaniem (sufiks _2, _3...)
    const baseCandidate = isDedicatedFolder ? cleanName : `${Date.now()}-${cleanName}`;
    const uniqueName = resolveUniqueFileName(targetDir, baseCandidate);
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage,
  fileFilter: multerFileFilter,
  limits: { fileSize: 5 * 1024 * 1024 * 1024 } // limit 5GB
});

// Konfiguracja dla przesyłania fragmentami (Chunked Upload dla dużych plików)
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
  limits: { fileSize: 50 * 1024 * 1024 } // 50MB na pojedynczy fragment
});

// Endpoint do uploadu plików (pojedynczy request)
router.post('/', protect, upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'Nie wybrano pliku' });
  }
  
  const normalizedPath = `/${req.file.path.replace(/\\/g, '/').replace(/^\/+/, '')}`;
  res.status(200).json({ 
    message: 'Plik przesłany pomyślnie',
    filePath: normalizedPath,
    originalName: fixMojibake(req.file.originalname)
  });
});

// Endpoint do wgrywania pojedynczego fragmentu pliku (Chunked Upload z paskiem postępu)
router.post('/chunk', protect, chunkUpload.single('chunk'), async (req, res) => {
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
    const targetDir = resolveTargetUploadSubdir(req);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    const isDedicatedFolder = path.resolve(targetDir) !== path.resolve(uploadDir);
    const cleanBaseName = sanitizeFileName(fileName, { stripTimestamp: true });
    const baseCandidate = isDedicatedFolder ? cleanBaseName : `${Date.now()}-${cleanBaseName}`;
    const finalFileName = resolveUniqueFileName(targetDir, baseCandidate);
    const finalFilePath = path.join(targetDir, finalFileName);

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
    const normalizedPath = `/${finalFilePath.replace(/\\/g, '/').replace(/^\/+/, '')}`;

    res.json({
      status: 'complete',
      filePath: normalizedPath,
      file: {
        original_name: fixMojibake(path.basename(fileName)),
        file_path: normalizedPath,
        size: fileStat.size
      }
    });
  } catch (error) {
    console.error('Błąd uploadu chunk:', error);
    res.status(500).json({ message: 'Błąd uploadu fragmentu', error: error.message });
  }
});

export default router;
