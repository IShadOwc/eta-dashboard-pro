import path from 'path';
import fs from 'fs';
import { getUserRole } from '../services/bazaService.js';
import { INLINE_SAFE_EXTENSIONS } from '../utils/security.js';

export const createProtectedUploadsMiddleware = (uploadsBaseDir) => {
  const resolvedBaseDir = path.resolve(uploadsBaseDir);

  return async (req, res) => {
    try {
      const user = req.user;
      if (!user) {
        return res.status(401).json({ message: 'Brak autoryzacji do pobrania pliku.' });
      }

      const role = await getUserRole(user);
      if (role === 'brak_dostepu') {
        return res.status(403).json({
          message: 'Brak dostępu: Twoje konto ma zablokowany dostęp do modułu ETA Baza.'
        });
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

      const ext = path.extname(targetPath).toLowerCase();
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=3600');

      if (!INLINE_SAFE_EXTENSIONS.has(ext)) {
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${encodeURIComponent(path.basename(targetPath))}"`
        );
      }

      return res.sendFile(targetPath);
    } catch {
      return res.status(500).json({ message: 'Błąd pobierania załącznika.' });
    }
  };
};
