import path from 'path';
import fs from 'fs';
import { Op } from 'sequelize';
import MonthStatus from '../models/MonthStatus.js';
import { hasReportsPermission } from './authMiddleware.js';
import { INLINE_SAFE_EXTENSIONS } from '../utils/security.js';

export const createProtectedUploadsMiddleware = (uploadsBaseDir) => {
  const resolvedBaseDir = path.resolve(uploadsBaseDir);

  return async (req, res) => {
    try {
      const user = req.user;
      if (!user) {
        return res.status(401).json({ message: 'Brak autoryzacji do pobrania pliku.' });
      }

      const rawSubPath = decodeURIComponent(req.path || '').replace(/^\/+/, '');
      if (!rawSubPath || rawSubPath.includes('\0')) {
        return res.status(400).json({ message: 'Nieprawidłowa ścieżka pliku.' });
      }

      const targetPath = path.resolve(resolvedBaseDir, rawSubPath);
      if (!targetPath.startsWith(resolvedBaseDir + path.sep)) {
        return res.status(403).json({ message: 'Zabroniona ścieżka pliku.' });
      }

      if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
        return res.status(404).json({ message: 'Plik nie istnieje.' });
      }

      const dbLookupPath = `/uploads/${rawSubPath.replace(/\\/g, '/')}`;
      const baseName = path.basename(targetPath);

      if (!hasReportsPermission(user)) {
        const scanRecord = await MonthStatus.findOne({
          where: {
            [Op.or]: [
              { scan_file_path: dbLookupPath },
              { scan_file_path: { [Op.like]: `%/${baseName}` } }
            ]
          }
        });

        if (scanRecord && Number(scanRecord.user_id) !== Number(user.id)) {
          return res.status(403).json({
            message: 'Brak uprawnień: nie możesz przeglądać skanów czasu pracy innego pracownika.'
          });
        }
      }

      const ext = path.extname(targetPath).toLowerCase();
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=3600');

      if (!INLINE_SAFE_EXTENSIONS.has(ext)) {
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(baseName)}"`);
      }

      return res.sendFile(targetPath);
    } catch {
      return res.status(500).json({ message: 'Błąd podczas bezpiecznego pobierania pliku.' });
    }
  };
};
