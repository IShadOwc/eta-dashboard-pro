import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import multer from 'multer';
import { multerFileFilter } from '../utils/security.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const sharedUploadDir = path.resolve(__dirname, '../../backend/uploads');
const localUploadDir = path.resolve(__dirname, '../uploads');
export const uploadDir = fs.existsSync(path.resolve(__dirname, '../../backend')) ? sharedUploadDir : localUploadDir;

export const rcpScansDir = path.join(uploadDir, 'rcp_scans');
if (!fs.existsSync(rcpScansDir)) {
  fs.mkdirSync(rcpScansDir, { recursive: true });
}

const scanStorage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, rcpScansDir);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname);
    const base = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_\u00C0-\u024F-]/g, '_');
    cb(null, `rcp_scan_${Date.now()}_${base}${ext}`);
  }
});

export const scanUpload = multer({
  storage: scanStorage,
  fileFilter: multerFileFilter,
  limits: { fileSize: 35 * 1024 * 1024 }, // 35 MB
});
