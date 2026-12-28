import path from 'path';
import fs from 'fs';
import { Op } from 'sequelize';
import sequelize from '../config/db.js';
import ChatMessage from '../models/ChatMessage.js';
import Document from '../models/Document.js';
import DocumentVersion from '../models/DocumentVersion.js';
import DocumentLog from '../models/DocumentLog.js';
import SoftwareFile from '../models/SoftwareFile.js';
import IssueAttachment from '../models/IssueAttachment.js';
import TestCaseAttachment from '../models/TestCaseAttachment.js';
import Product from '../models/Product.js';
import Order from '../models/Order.js';
import AuditLog from '../models/AuditLog.js';
import { INLINE_SAFE_EXTENSIONS } from '../utils/security.js';
import { findPhysicalFileForDbPath } from '../utils/fileStorageHelper.js';

const hasModuleRead = (user, moduleName) => {
  if (!user) return false;
  if (user.is_admin) return true;
  let perms = user.permissions || {};
  if (typeof perms === 'string') {
    try {
      perms = JSON.parse(perms);
    } catch {
      perms = {};
    }
  }
  return !!(perms[moduleName] && perms[moduleName].read);
};

const logForbiddenFileAccess = async (userId, requestedPath, reason) => {
  try {
    await AuditLog.create({
      user_id: userId || null,
      action: 'FORBIDDEN_FILE_ACCESS',
      details: `Odmowa dostępu do pliku ${requestedPath}: ${reason}`
    });
  } catch {}
};

/**
 * Chronione serwowanie plików z katalogu /uploads z weryfikacją ról, modułów i właściciela (ochrona przed IDOR)
 */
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

      let targetPath = path.resolve(resolvedBaseDir, rawSubPath);
      if (!targetPath.startsWith(resolvedBaseDir + path.sep)) {
        await logForbiddenFileAccess(user.id, rawSubPath, 'Próba Path Traversal');
        return res.status(403).json({ message: 'Zabroniona ścieżka pliku.' });
      }

      if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
        const relocated = findPhysicalFileForDbPath(`/uploads/${rawSubPath}`);
        if (relocated && path.resolve(relocated).startsWith(resolvedBaseDir + path.sep) && fs.existsSync(relocated)) {
          targetPath = path.resolve(relocated);
        } else {
          return res.status(404).json({ message: 'Plik nie istnieje.' });
        }
      }

      const dbLookupPath = `/uploads/${rawSubPath.replace(/\\/g, '/')}`;
      const rcpDbName = process.env.RCP_DB_NAME || 'eta_rcp_pro';

      // Jeśli użytkownik nie jest administratorem, weryfikujemy uprawnienia do konkretnego zasobu
      if (!user.is_admin) {
        // 1. Sprawdź czy to skan RCP w bazie eta_rcp_pro (współdzielony katalog uploads)
        try {
          const [rcpRows] = await sequelize.query(
            `SELECT ms.user_id, u.username
             FROM \`${rcpDbName}\`.rcp_month_status ms
             LEFT JOIN \`${rcpDbName}\`.users u ON u.id = ms.user_id
             WHERE ms.scan_file_path = :p OR ms.scan_file_path LIKE :pLike
             LIMIT 1`,
            {
              replacements: { p: dbLookupPath, pLike: `%/${path.basename(targetPath)}` }
            }
          );

          if (rcpRows && rcpRows.length > 0) {
            const scanOwner = rcpRows[0];
            const isOwner =
              (scanOwner.username && scanOwner.username === user.username) ||
              Number(scanOwner.user_id) === Number(user.id);
            const canReadRcpReports = hasModuleRead(user, 'rcp_reports');

            if (!isOwner && !canReadRcpReports) {
              await logForbiddenFileAccess(user.id, dbLookupPath, 'Cudzy skan RCP');
              return res.status(403).json({
                message: 'Brak uprawnień: nie możesz przeglądać skanów czasu pracy innego pracownika.'
              });
            }
          }
        } catch {
          // Ignoruj jeśli baza RCP ma inną nazwę lub tabela jeszcze nie istnieje
        }

        // 2. Sprawdź czy to prywatny załącznik czatu
        const chatMsg = await ChatMessage.findOne({
          where: { attachment_url: dbLookupPath }
        });
        if (chatMsg && chatMsg.receiver_id !== null) {
          if (Number(chatMsg.user_id) !== Number(user.id) && Number(chatMsg.receiver_id) !== Number(user.id)) {
            await logForbiddenFileAccess(user.id, dbLookupPath, 'Prywatny załącznik czatu innej osoby');
            return res.status(403).json({ message: 'Brak dostępu do prywatnego załącznika czatu.' });
          }
        }

        // 3. Sprawdź przynależność do modułów Dashboardu (Dokumenty, Oprogramowanie, Usterki, Testy, Produkty, Zamówienia)
        const [isDoc, isDocVer, isDocLog] = await Promise.all([
          Document.findOne({ where: { file_path: dbLookupPath }, attributes: ['id'] }),
          DocumentVersion.findOne({ where: { file_path: dbLookupPath }, attributes: ['id'] }),
          DocumentLog.findOne({ where: { file_path: dbLookupPath }, attributes: ['id'] })
        ]);
        if ((isDoc || isDocVer || isDocLog) && !hasModuleRead(user, 'documents')) {
          await logForbiddenFileAccess(user.id, dbLookupPath, 'Brak uprawnień do modułu Dokumenty');
          return res.status(403).json({ message: 'Brak uprawnień do modułu Dokumenty.' });
        }

        const isSoft = await SoftwareFile.findOne({ where: { file_path: dbLookupPath }, attributes: ['id'] });
        if (isSoft && !hasModuleRead(user, 'software')) {
          await logForbiddenFileAccess(user.id, dbLookupPath, 'Brak uprawnień do modułu Oprogramowanie');
          return res.status(403).json({ message: 'Brak uprawnień do modułu Oprogramowanie.' });
        }

        const isIssue = await IssueAttachment.findOne({ where: { file_path: dbLookupPath }, attributes: ['id'] });
        if (isIssue && !hasModuleRead(user, 'issues')) {
          await logForbiddenFileAccess(user.id, dbLookupPath, 'Brak uprawnień do modułu Usterki');
          return res.status(403).json({ message: 'Brak uprawnień do modułu Usterki.' });
        }

        const isTest = await TestCaseAttachment.findOne({ where: { file_path: dbLookupPath }, attributes: ['id'] });
        if (isTest && !hasModuleRead(user, 'tests')) {
          await logForbiddenFileAccess(user.id, dbLookupPath, 'Brak uprawnień do modułu Testy');
          return res.status(403).json({ message: 'Brak uprawnień do modułu Testy.' });
        }

        const isProd = await Product.findOne({
          where: {
            [Op.or]: [
              { pdf_path: dbLookupPath },
              { soft_path: dbLookupPath },
              { conformity_declaration_path: dbLookupPath }
            ]
          },
          attributes: ['id']
        });
        if (isProd && !hasModuleRead(user, 'products')) {
          await logForbiddenFileAccess(user.id, dbLookupPath, 'Brak uprawnień do modułu Produkty');
          return res.status(403).json({ message: 'Brak uprawnień do modułu Produkty.' });
        }

        const isOrder = await Order.findOne({
          where: {
            [Op.or]: [
              { document_url: { [Op.like]: `%${dbLookupPath}%` } },
              { handover_protocol_url: { [Op.like]: `%${dbLookupPath}%` } },
              { type_declaration_url: { [Op.like]: `%${dbLookupPath}%` } }
            ]
          },
          attributes: ['id']
        });
        if (isOrder && !hasModuleRead(user, 'orders')) {
          await logForbiddenFileAccess(user.id, dbLookupPath, 'Brak uprawnień do modułu Zamówienia');
          return res.status(403).json({ message: 'Brak uprawnień do modułu Zamówienia.' });
        }
      }

      // Bezpieczne nagłówki przy wysyłaniu pliku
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
    } catch (error) {
      return res.status(500).json({ message: 'Błąd podczas bezpiecznego pobierania pliku.' });
    }
  };
};
