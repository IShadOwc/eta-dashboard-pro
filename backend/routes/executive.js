import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import sequelize from '../config/db.js';
import User from '../models/User.js';
import AuditLog from '../models/AuditLog.js';
import LoginHistory from '../models/LoginHistory.js';
import AppNotification from '../models/AppNotification.js';
import ChatMessage from '../models/ChatMessage.js';
import Order from '../models/Order.js';
import Client from '../models/Client.js';
import Product from '../models/Product.js';
import logger from '../utils/logger.js';
import { getIO, getUserSocketId } from '../utils/socket.js';
import { sendDirectEmail } from '../services/emailService.js';
import { syncUserToRcp } from '../services/rcpSyncService.js';
import { findPhysicalFileForDbPath } from '../utils/fileStorageHelper.js';
import {
  getJwtSecret,
  setAuthCookie,
  clearAuthCookie,
  setTrusted2faCookie,
  hasValidTrusted2faCookie,
  getTrusted2faExpiry,
  getClientIp,
  createRateLimiter,
  validatePasswordStrength,
  multerFileFilter,
  INLINE_SAFE_EXTENSIONS
} from '../utils/security.js';
import {
  generateTotpSecret,
  verifyTotpCode,
  buildOtpAuthUri,
  encryptTotpSecret,
  decryptTotpSecret
} from '../utils/totp.js';
import {
  ensureExecutiveSchema,
  hasExecutiveAccess,
  executiveProtect,
  noStoreHeaders
} from '../middleware/executiveMiddleware.js';
import {
  buildExecutiveOverview,
  getExecutiveEntityDetails
} from '../services/executiveAnalyticsService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();
const JWT_SECRET = getJwtSecret();

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const EXEC_SESSION_HOURS = 8;
const EXEC_SESSION_MS = EXEC_SESSION_HOURS * 60 * 60 * 1000;

router.use(noStoreHeaders);

// Upload załączników do próśb o weryfikację (współdzielony z czatem, dzięki czemu odbiorca od razu otworzy plik w czacie)
const verifyUploadDir = path.resolve(__dirname, '..', 'uploads', 'chat');
if (!fs.existsSync(verifyUploadDir)) {
  fs.mkdirSync(verifyUploadDir, { recursive: true });
}
const verifyStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, verifyUploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '');
    cb(null, `exec-verify-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  }
});
const verifyUpload = multer({
  storage: verifyStorage,
  fileFilter: multerFileFilter,
  limits: { fileSize: 50 * 1024 * 1024 }
});

// Zaszyfrowany skarbiec sprawozdań Zarządu (pliki szyfrowane AES-256-GCM przed zapisem na dysk)
const executiveVaultDir = path.resolve(__dirname, '..', 'uploads', '.executive_vault');
if (!fs.existsSync(executiveVaultDir)) {
  fs.mkdirSync(executiveVaultDir, { recursive: true });
}
const reportMemoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 60 * 1024 * 1024 }
});

const getVaultEncryptionKey = () => {
  const raw = process.env.ENCRYPTION_KEY || JWT_SECRET;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(`eta_exec_vault:${raw}`).digest();
};

const execLoginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Zbyt wiele prób logowania do Panelu Zarządu. Odczekaj 15 minut.',
  keyPrefix: 'exec_portal_login'
});

const isBcryptHash = (str) => typeof str === 'string' && /^\$2[aby]\$\d{2}\$/.test(str);
const DUMMY_BCRYPT_HASH = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8p8R6V2n2K7M1uQ9sH1pL0zV5yK9aG';

const recordExecLoginHistory = async (req, userId, usernameAttempted, status) => {
  try {
    await LoginHistory.create({
      user_id: userId || null,
      username_attempted: `[ZARZĄD] ${String(usernameAttempted || '').slice(0, 85)}`,
      status,
      ip_address: getClientIp(req),
      user_agent: req.headers['user-agent'] || 'Unknown'
    });
  } catch (err) {
    logger.error('[Executive Auth] Błąd zapisu historii logowania: ' + err.message);
  }
};

const issueExecutiveSession = async (req, res, user) => {
  await User.update(
    {
      last_login: new Date(),
      failed_login_attempts: 0,
      locked_until: null
    },
    { where: { id: user.id } }
  ).catch(() => {});

  await recordExecLoginHistory(req, user.id, user.username, 'EXEC_SUCCESS');
  await AuditLog.create({
    user_id: user.id,
    action: 'EXECUTIVE_PORTAL_LOGIN',
    details: `Zalogowano do Panelu Zarządu: '${user.username}' (IP: ${getClientIp(req)})`
  }).catch(() => {});

  const tokenVersion = user.token_version || 0;
  const token = jwt.sign(
    {
      id: user.id,
      username: user.username,
      purpose: 'executive_session',
      tv: tokenVersion
    },
    JWT_SECRET,
    { expiresIn: `${EXEC_SESSION_HOURS}h` }
  );

  setAuthCookie(req, res, 'eta_exec_token', token, EXEC_SESSION_MS);

  const trustedUntil = user.two_factor_enabled ? getTrusted2faExpiry(req, user, JWT_SECRET) : null;

  return res.json({
    id: user.id,
    username: user.username,
    full_name: user.full_name,
    email: user.email,
    is_super_admin: Number(user.id) === 1,
    two_factor_enabled: !!user.two_factor_enabled,
    two_factor_trusted_until: trustedUntil,
    preferences: user.preferences,
    token
  });
};

// =========================================================================
// OSOBNE LOGOWANIE DO PANELU ZARZĄDU + 2FA + USTAWIENIA KONTA
// =========================================================================
router.post('/auth/login', execLoginLimiter, async (req, res) => {
  await ensureExecutiveSchema();
  const { username, password, totp_code } = req.body || {};

  if (!username || !password) {
    return res.status(400).json({ message: 'Podaj login oraz hasło.' });
  }

  try {
    const cleanUsername = String(username).trim();
    const user = await User.findOne({ where: { username: cleanUsername } });

    if (user && user.locked_until && new Date(user.locked_until) > new Date()) {
      const minutesLeft = Math.ceil((new Date(user.locked_until) - new Date()) / 60000);
      await recordExecLoginHistory(req, user.id, cleanUsername, 'EXEC_LOCKED');
      return res.status(423).json({
        message: `Konto tymczasowo zablokowane ze względów bezpieczeństwa. Spróbuj ponownie za ${minutesLeft} min.`
      });
    }

    let passwordValid = false;
    if (user && user.password_hash) {
      if (isBcryptHash(user.password_hash)) {
        passwordValid = await bcrypt.compare(String(password), user.password_hash).catch(() => false);
      } else if (String(password) === user.password_hash) {
        const upgraded = await bcrypt.hash(String(password), 10);
        await User.update({ password_hash: upgraded }, { where: { id: user.id } }).catch(() => {});
        passwordValid = true;
      }
    } else {
      await bcrypt.compare(String(password), DUMMY_BCRYPT_HASH).catch(() => false);
    }

    if (!user || !passwordValid || !hasExecutiveAccess(user)) {
      if (user && !passwordValid) {
        const nextAttempts = (user.failed_login_attempts || 0) + 1;
        const lockUpdate = nextAttempts >= MAX_FAILED_ATTEMPTS
          ? { failed_login_attempts: nextAttempts, locked_until: new Date(Date.now() + LOCKOUT_DURATION_MS) }
          : { failed_login_attempts: nextAttempts };
        await User.update(lockUpdate, { where: { id: user.id } }).catch(() => {});
      }

      if (user && passwordValid && !hasExecutiveAccess(user)) {
        await recordExecLoginHistory(req, user.id, cleanUsername, 'EXEC_DENIED_ROLE');
        await AuditLog.create({
          user_id: user.id,
          action: 'EXECUTIVE_PORTAL_ACCESS_DENIED',
          details: `Odrzucono próbę logowania do Panelu Zarządu przez konto bez uprawnień: '${cleanUsername}' (ID: ${user.id}, IP: ${getClientIp(req)})`
        }).catch(() => {});
      } else {
        await recordExecLoginHistory(req, user?.id || null, cleanUsername, 'EXEC_FAILED');
      }

      return res.status(401).json({
        message: 'Nieprawidłowe dane uwierzytelniające lub brak autoryzacji dostępu.'
      });
    }

    if (user.two_factor_enabled && user.two_factor_secret) {
      const isTrusted = hasValidTrusted2faCookie(req, user, JWT_SECRET);
      if (!isTrusted) {
        const decryptedSecret = decryptTotpSecret(user.two_factor_secret);
        if (totp_code) {
          const validCode = verifyTotpCode(decryptedSecret, totp_code);
          if (!validCode) {
            await recordExecLoginHistory(req, user.id, cleanUsername, 'EXEC_FAILED_2FA');
            return res.status(401).json({ message: 'Nieprawidłowy 6-cyfrowy kod 2FA z aplikacji Authenticator.' });
          }
          setTrusted2faCookie(req, res, user, JWT_SECRET);
        } else {
          const tempToken = jwt.sign(
            {
              id: user.id,
              username: user.username,
              purpose: 'executive_2fa_challenge',
              tv: user.token_version || 0
            },
            JWT_SECRET,
            { expiresIn: '5m' }
          );
          return res.json({
            requires_2fa: true,
            temp_token: tempToken,
            message: 'Wprowadź 6-cyfrowy kod z aplikacji Microsoft / Google Authenticator.'
          });
        }
      }
    }

    return await issueExecutiveSession(req, res, user);
  } catch (err) {
    logger.error('[Executive Login Error] ' + err.message);
    return res.status(500).json({ message: 'Błąd serwera uwierzytelniania.' });
  }
});

router.post('/auth/verify-2fa', execLoginLimiter, async (req, res) => {
  await ensureExecutiveSchema();
  const { temp_token, totp_code } = req.body || {};
  if (!temp_token || !totp_code) {
    return res.status(400).json({ message: 'Wymagany token tymczasowy oraz 6-cyfrowy kod 2FA.' });
  }

  try {
    const decoded = jwt.verify(temp_token, JWT_SECRET);
    if (decoded.purpose !== 'executive_2fa_challenge') {
      return res.status(400).json({ message: 'Nieprawidłowy token sesji weryfikacji 2FA.' });
    }

    const user = await User.findByPk(decoded.id);
    if (!user || !hasExecutiveAccess(user) || !user.two_factor_enabled || !user.two_factor_secret) {
      return res.status(401).json({ message: 'Brak autoryzacji do weryfikacji 2FA.' });
    }

    const decryptedSecret = decryptTotpSecret(user.two_factor_secret);
    const valid = verifyTotpCode(decryptedSecret, totp_code);
    if (!valid) {
      const nextAttempts = (user.failed_login_attempts || 0) + 1;
      await User.update(
        {
          failed_login_attempts: nextAttempts,
          ...(nextAttempts >= MAX_FAILED_ATTEMPTS ? { locked_until: new Date(Date.now() + LOCKOUT_DURATION_MS) } : {})
        },
        { where: { id: user.id } }
      ).catch(() => {});
      await recordExecLoginHistory(req, user.id, user.username, 'EXEC_FAILED_2FA');
      return res.status(401).json({ message: 'Nieprawidłowy lub wygasły 6-cyfrowy kod Authenticator.' });
    }

    setTrusted2faCookie(req, res, user, JWT_SECRET);
    return await issueExecutiveSession(req, res, user);
  } catch {
    return res.status(401).json({ message: 'Sesja weryfikacji 2FA wygasła. Zaloguj się ponownie.' });
  }
});

router.get('/auth/me', executiveProtect, async (req, res) => {
  const user = req.execUser;
  const trustedUntil = user.two_factor_enabled ? getTrusted2faExpiry(req, user, JWT_SECRET) : null;
  return res.json({
    id: user.id,
    username: user.username,
    full_name: user.full_name,
    email: user.email,
    is_super_admin: Number(user.id) === 1,
    two_factor_enabled: !!user.two_factor_enabled,
    two_factor_trusted_until: trustedUntil,
    preferences: user.preferences
  });
});

router.post('/auth/logout', (req, res) => {
  clearAuthCookie(req, res, 'eta_exec_token');
  return res.json({ message: 'Wylogowano z Panelu Zarządu.' });
});

router.post('/auth/2fa/setup', executiveProtect, async (req, res) => {
  try {
    const user = await User.findByPk(req.execUser.id);
    if (!user) return res.status(404).json({ message: 'Nie znaleziono konta.' });

    const secret = generateTotpSecret();
    const otpauthUrl = buildOtpAuthUri({
      secret,
      username: user.username,
      issuer: 'ETA Panel Zarzadu'
    });

    return res.json({
      secret,
      otpauth_url: otpauthUrl,
      two_factor_enabled: !!user.two_factor_enabled
    });
  } catch {
    return res.status(500).json({ message: 'Nie udało się wygenerować klucza 2FA.' });
  }
});

router.post('/auth/2fa/enable', executiveProtect, async (req, res) => {
  const { secret, code } = req.body || {};
  if (!secret || !code) {
    return res.status(400).json({ message: 'Podaj sekret oraz 6-cyfrowy kod z aplikacji Authenticator.' });
  }
  try {
    if (!verifyTotpCode(secret, code)) {
      return res.status(400).json({ message: 'Nieprawidłowy kod weryfikacyjny. Sprawdź czas w telefonie.' });
    }
    const encrypted = encryptTotpSecret(secret);
    await User.update(
      { two_factor_secret: encrypted, two_factor_enabled: true },
      { where: { id: req.execUser.id } }
    );
    await syncUserToRcp({
      username: req.execUser.username,
      two_factor_enabled: true,
      two_factor_secret: encrypted
    }).catch(() => {});
    await AuditLog.create({
      user_id: req.execUser.id,
      action: 'ENABLE_2FA_EXECUTIVE',
      details: `Użytkownik '${req.execUser.username}' aktywował ochronę 2FA w Panelu Zarządu`
    }).catch(() => {});

    setTrusted2faCookie(req, res, req.execUser, JWT_SECRET);
    return res.json({ message: 'Ochrona 2FA została aktywowana.', two_factor_enabled: true });
  } catch {
    return res.status(500).json({ message: 'Błąd aktywacji 2FA.' });
  }
});

router.post('/auth/2fa/disable', executiveProtect, async (req, res) => {
  const { current_password, code } = req.body || {};
  try {
    const user = await User.findByPk(req.execUser.id);
    if (!user) return res.status(404).json({ message: 'Nie znaleziono konta.' });

    let authorized = false;
    if (current_password && user.password_hash) {
      authorized = await bcrypt.compare(String(current_password), user.password_hash).catch(() => false);
    }
    if (!authorized && code && user.two_factor_secret) {
      authorized = verifyTotpCode(decryptTotpSecret(user.two_factor_secret), code);
    }

    if (!authorized) {
      return res.status(400).json({ message: 'Podaj prawidłowe obecne hasło lub kod 2FA, aby wyłączyć ochronę.' });
    }

    await User.update(
      { two_factor_enabled: false, two_factor_secret: null },
      { where: { id: user.id } }
    );
    await syncUserToRcp({
      username: user.username,
      two_factor_enabled: false,
      two_factor_secret: null
    }).catch(() => {});
    await AuditLog.create({
      user_id: user.id,
      action: 'DISABLE_2FA_EXECUTIVE',
      details: `Użytkownik '${user.username}' wyłączył ochronę 2FA w Ustawieniach Panelu Zarządu`
    }).catch(() => {});

    return res.json({ message: 'Ochrona 2FA została wyłączona.', two_factor_enabled: false });
  } catch {
    return res.status(500).json({ message: 'Błąd podczas wyłączania 2FA.' });
  }
});

router.put('/auth/password', executiveProtect, async (req, res) => {
  const { current_password, new_password } = req.body || {};
  if (!current_password || !new_password) {
    return res.status(400).json({ message: 'Podaj obecne oraz nowe hasło.' });
  }
  try {
    const user = await User.findByPk(req.execUser.id);
    if (!user) return res.status(404).json({ message: 'Nie znaleziono konta.' });

    const match = await bcrypt.compare(String(current_password), user.password_hash).catch(() => false);
    if (!match) {
      return res.status(400).json({ message: 'Obecne hasło jest nieprawidłowe.' });
    }

    const pwdCheck = validatePasswordStrength(new_password, true);
    if (!pwdCheck.valid) {
      return res.status(400).json({ message: pwdCheck.message });
    }

    const newHash = await bcrypt.hash(String(new_password), 10);
    const nextTv = (user.token_version || 0) + 1;
    await User.update(
      { password_hash: newHash, token_version: nextTv },
      { where: { id: user.id } }
    );
    await syncUserToRcp({
      username: user.username,
      password_hash: newHash,
      token_version: nextTv
    }).catch(() => {});

    const freshToken = jwt.sign(
      { id: user.id, username: user.username, purpose: 'executive_session', tv: nextTv },
      JWT_SECRET,
      { expiresIn: `${EXEC_SESSION_HOURS}h` }
    );
    setAuthCookie(req, res, 'eta_exec_token', freshToken, EXEC_SESSION_MS);

    await AuditLog.create({
      user_id: user.id,
      action: 'EXECUTIVE_PASSWORD_CHANGED',
      details: `Użytkownik '${user.username}' zmienił hasło w Panelu Zarządu`
    }).catch(() => {});

    return res.json({ message: 'Hasło zostało zmienione.', token: freshToken });
  } catch {
    return res.status(500).json({ message: 'Błąd zmiany hasła.' });
  }
});

// =========================================================================
// GŁÓWNE DANE ANALITYCZNE Z 4 SYSTEMÓW + PORÓWNANIA CZASOWE
// =========================================================================
router.get('/overview', executiveProtect, async (req, res) => {
  try {
    const {
      preset = 'year',
      startDate,
      endDate,
      monthKey,
      compareMode = 'prev_period',
      compareMonthKey,
      compareStartDate,
      compareEndDate
    } = req.query;

    const overview = await buildExecutiveOverview({
      preset,
      startDate,
      endDate,
      monthKey,
      compareMode,
      compareMonthKey,
      compareStartDate,
      compareEndDate
    });
    return res.json(overview);
  } catch (err) {
    logger.error('[Executive Overview Error] ' + err.message);
    return res.status(500).json({ message: 'Błąd generowania danych analitycznych Panelu Zarządu.' });
  }
});

// =========================================================================
// DANE MAPY (TYLKO ODCZYT) — ZLECENIA Z WSPÓŁRZĘDNYMI, PRODUKTY I KLIENCI
// =========================================================================
router.get('/map-data', executiveProtect, async (_req, res) => {
  try {
    const [ordersRaw, clientsRaw, productsRaw] = await Promise.all([
      Order.findAll({
        order: [['created_at', 'DESC']],
        raw: true
      }),
      Client.findAll({
        where: { active: true },
        order: [['created_at', 'DESC']],
        raw: true
      }),
      Product.findAll({
        attributes: ['id', 'order_id', 'name', 'serial_number', 'status'],
        raw: true
      })
    ]);

    const clientsById = new Map();
    const orderCountByClient = new Map();
    for (const c of clientsRaw) {
      clientsById.set(c.id, c);
      orderCountByClient.set(c.id, 0);
    }

    for (const o of ordersRaw) {
      if (o.client_id && orderCountByClient.has(o.client_id)) {
        orderCountByClient.set(o.client_id, orderCountByClient.get(o.client_id) + 1);
      }
      if (o.recipient_id && o.recipient_id !== o.client_id && orderCountByClient.has(o.recipient_id)) {
        orderCountByClient.set(o.recipient_id, orderCountByClient.get(o.recipient_id) + 1);
      }
    }

    const productsByOrder = new Map();
    for (const p of productsRaw) {
      if (!p.order_id) continue;
      if (!productsByOrder.has(p.order_id)) productsByOrder.set(p.order_id, []);
      productsByOrder.get(p.order_id).push(p);
    }

    const orders = ordersRaw
      .filter((o) => o.coordinate_x != null && o.coordinate_y != null)
      .map((o) => ({
        ...o,
        client: o.client_id ? clientsById.get(o.client_id) || null : null,
        recipient: o.recipient_id ? clientsById.get(o.recipient_id) || null : null,
        products: productsByOrder.get(o.id) || []
      }));

    const clients = clientsRaw.map((c) => ({
      ...c,
      orderCount: orderCountByClient.get(c.id) || 0
    }));

    return res.json({ orders, clients });
  } catch (err) {
    logger.error('[Executive Map Data Error] ' + err.message);
    return res.status(500).json({ message: 'Błąd pobierania danych mapy dla Panelu Zarządu.' });
  }
});

// =========================================================================
// KARTA SZCZEGÓŁÓW REKORDU (ZLECENIA, PRODUKTU, USTERKI, GWARANCJI, FLOTY, RCP)
// =========================================================================
router.get('/entity/:type/:id', executiveProtect, async (req, res) => {
  try {
    const detail = await getExecutiveEntityDetails(req.params.type, req.params.id, {
      start: req.query.start || null,
      end: req.query.end || null,
      periodLabel: req.query.periodLabel || null
    });
    if (!detail) {
      return res.status(404).json({ message: 'Nie znaleziono wybranej pozycji.' });
    }
    return res.json(detail);
  } catch (err) {
    logger.error('[Executive Entity Detail Error] ' + err.message);
    return res.status(500).json({ message: 'Błąd pobierania szczegółów pozycji.' });
  }
});

// =========================================================================
// BEZPIECZNE PODGLĄDANIE I POBIERANIE PLIKÓW Z 4 SYSTEMÓW (READ-ONLY)
// =========================================================================
router.get('/file', executiveProtect, async (req, res) => {
  try {
    const source = String(req.query.source || 'dashboard').toLowerCase();
    const rawPath = String(req.query.path || '').trim();
    if (!rawPath || rawPath.includes('\0')) {
      return res.status(400).json({ message: 'Brak ścieżki pliku.' });
    }

    let uploadsBaseDir;
    if (source === 'warranty') {
      uploadsBaseDir = path.resolve(__dirname, '..', '..', 'warranty-backend', 'uploads');
    } else if (source === 'baza') {
      uploadsBaseDir = path.resolve(__dirname, '..', '..', 'baza-backend', 'uploads');
    } else {
      uploadsBaseDir = path.resolve(__dirname, '..', 'uploads');
    }

    // Normalizacja względnej ścieżki po usunięciu prefiksu /uploads/
    const cleanSubPath = decodeURIComponent(rawPath)
      .replace(/\\/g, '/')
      .replace(/^https?:\/\/[^/]+/i, '')
      .replace(/^\/?(api\/(warranty|baza)\/)?uploads\/+/i, '')
      .replace(/^\/+/, '');

    let targetPath = path.resolve(uploadsBaseDir, cleanSubPath);
    if (!targetPath.startsWith(uploadsBaseDir + path.sep)) {
      return res.status(403).json({ message: 'Niedozwolona ścieżka pliku.' });
    }

    if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
      if (source === 'dashboard') {
        const relocated = findPhysicalFileForDbPath(`/uploads/${cleanSubPath}`);
        if (relocated && path.resolve(relocated).startsWith(uploadsBaseDir + path.sep) && fs.existsSync(relocated)) {
          targetPath = path.resolve(relocated);
        } else {
          return res.status(404).json({ message: 'Plik nie został odnaleziony na serwerze.' });
        }
      } else {
        return res.status(404).json({ message: 'Plik nie został odnaleziony na serwerze.' });
      }
    }

    const ext = path.extname(targetPath).toLowerCase();
    const fileName = path.basename(targetPath);
    const forceDownload = req.query.download === '1';

    if (!forceDownload && INLINE_SAFE_EXTENSIONS && INLINE_SAFE_EXTENSIONS.has(ext)) {
      res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(fileName)}"`);
    } else {
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
    }

    return res.sendFile(targetPath);
  } catch (err) {
    logger.error('[Executive File Error] ' + err.message);
    return res.status(500).json({ message: 'Błąd odczytu pliku.' });
  }
});

// =========================================================================
// LISTA PRACOWNIKÓW + WYSYŁKA PROŚBY O WERYFIKACJĘ DANYCH (Z ZAŁĄCZNIKIEM!)
// =========================================================================
router.get('/staff', executiveProtect, async (_req, res) => {
  try {
    const users = await User.findAll({
      attributes: ['id', 'username', 'full_name', 'email', 'is_admin'],
      order: [['full_name', 'ASC'], ['username', 'ASC']]
    });
    return res.json(
      users.map((u) => ({
        id: u.id,
        username: u.username,
        full_name: u.full_name || u.username,
        email: u.email || null
      }))
    );
  } catch {
    return res.status(500).json({ message: 'Błąd pobierania listy pracowników.' });
  }
});

router.post('/verify-request', executiveProtect, verifyUpload.single('attachment'), async (req, res) => {
  const {
    recipient_id,
    entity_type,
    entity_id,
    entity_label,
    message,
    send_email
  } = req.body || {};

  const targetUserId = Number(recipient_id);
  const cleanMsg = String(message || '').trim();
  const cleanType = String(entity_type || 'record').slice(0, 40);
  const cleanEntityId = Number(entity_id) || 0;
  const cleanLabel = String(entity_label || 'Pozycja w systemie').slice(0, 255);
  const shouldEmail = send_email === 'true' || send_email === true;

  if (!targetUserId || !cleanMsg) {
    return res.status(400).json({ message: 'Wybierz pracownika oraz wpisz treść pytania / weryfikacji.' });
  }

  try {
    const recipient = await User.findByPk(targetUserId);
    if (!recipient) {
      return res.status(404).json({ message: 'Wybrany pracownik nie istnieje.' });
    }

    const senderLabel = req.execUser.full_name || req.execUser.username;
    const file = req.file;
    const attachmentUrl = file ? `/uploads/chat/${file.filename}` : null;
    const attachmentName = file ? file.originalname : null;
    const attachmentType = file
      ? (file.mimetype && file.mimetype.startsWith('image/') ? 'image' : 'file')
      : null;

    // Dobór linku docelowego w aplikacji pracownika
    const linkMap = {
      order: `/orders/${cleanEntityId}`,
      product: `/products/${cleanEntityId}`,
      inquiry: '/inquiries',
      issue: '/issues',
      rcp_project: '/rcp/reports',
      warranty_ticket: `/warranty/tickets/${cleanEntityId}`,
      fleet_vehicle: `/baza/fleet/${cleanEntityId}`
    };
    const appLink = linkMap[cleanType] || '/';

    await ensureExecutiveSchema();
    await sequelize.query(
      `INSERT INTO executive_verification_requests
       (entity_type, entity_id, entity_label, sender_id, recipient_id, message, attachment_url, attachment_name, send_email, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      {
        replacements: [
          cleanType,
          cleanEntityId,
          cleanLabel,
          req.execUser.id,
          recipient.id,
          cleanMsg,
          attachmentUrl,
          attachmentName,
          shouldEmail ? 1 : 0
        ]
      }
    );

    // 1. Powiadomienie na Dzwoneczku (AppNotification + live Socket.IO)
    const notifTitle = `Prośba o weryfikację danych: ${cleanLabel}`;
    const notifBody = `${senderLabel}: ${cleanMsg}${attachmentName ? ` [Załącznik: ${attachmentName}]` : ''}`;

    const createdNotif = await AppNotification.create({
      user_id: recipient.id,
      title: notifTitle,
      message: notifBody,
      module_type: 'orders',
      link: appLink
    });

    // 2. Bezpośrednia wiadomość w Czacie z użyciem natywnej składni "Linkuj zasób" [[typ:id:nazwa]]
    const safeLinkLabel = cleanLabel.replace(/[\[\]]/g, '').trim();
    const linkedResourceTag =
      cleanEntityId > 0
        ? `[[${cleanType}:${cleanEntityId}:${safeLinkLabel}]]`
        : safeLinkLabel;
    const chatText = `📌 Prośba o weryfikację danych: ${linkedResourceTag}\n${cleanMsg}`;
    const createdChat = await ChatMessage.create({
      user_id: req.execUser.id,
      user_name: req.execUser.username,
      message: chatText,
      attachment_url: attachmentUrl,
      attachment_type: attachmentType,
      receiver_id: recipient.id,
      is_read: false
    });

    const fullChatMsg = await ChatMessage.findByPk(createdChat.id, {
      include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name', 'preferences'] }]
    });

    try {
      const io = getIO();
      if (io) {
        const recSocketId = getUserSocketId(recipient.id);
        if (recSocketId) {
          io.to(recSocketId).emit('new_notification', createdNotif);
          if (fullChatMsg) {
            io.to(recSocketId).emit('new_message', fullChatMsg);
            io.to(recSocketId).emit('receive_message', fullChatMsg);
          }
        }
      }
    } catch (sockErr) {
      logger.warn('[Executive Verify Socket Warning] ' + sockErr.message);
    }

    // 3. Opcjonalna wysyłka wiadomości E-mail (z dokładnym raportem statusu)
    let emailSent = false;
    let emailStatusNote = '';
    if (shouldEmail) {
      if (!recipient.email) {
        emailStatusNote = ' (uwaga: pracownik nie ma wpisanego adresu e-mail w systemie)';
      } else {
        emailSent = await sendDirectEmail(
          recipient.email,
          `[ETA Weryfikacja] ${cleanLabel}`,
          `Witaj ${recipient.full_name || recipient.username},\n\n${senderLabel} przesłał(a) prośbę o weryfikację poprawności danych dotyczących pozycji:\n${cleanLabel}\n\nTreść wiadomości:\n"${cleanMsg}"\n${attachmentName ? `\nDo wiadomości dołączono plik "${attachmentName}" (dostępny bezpośrednio w komunikatorze platformy ETA).` : ''}\n\nZaloguj się do platformy ETA, aby sprawdzić i potwierdzić dane.`,
          null,
          appLink,
          'system',
          recipient.full_name || recipient.username
        ).catch(() => false);
        emailStatusNote = emailSent
          ? ` + e-mail na ${recipient.email}`
          : ' (nie udało się wysłać e-maila — sprawdź dziennik SMTP/Graph w Panelu Admina)';
      }
    }

    await AuditLog.create({
      user_id: req.execUser.id,
      action: 'EXECUTIVE_VERIFY_REQUEST',
      details: `Wysłano prośbę o weryfikację (${cleanLabel}) do '${recipient.username}' (ID: ${recipient.id}, email: ${emailSent ? 'TAK' : 'NIE'})`
    }).catch(() => {});

    return res.status(201).json({
      success: true,
      email_sent: emailSent,
      recipient_email: recipient.email || null,
      message: `Wysłano powiadomienie w systemie i na czacie do ${recipient.full_name || recipient.username}${emailStatusNote}`
    });
  } catch (err) {
    logger.error('[Executive Verify Request Error] ' + err.message);
    return res.status(500).json({ message: 'Błąd podczas wysyłania prośby o weryfikację.' });
  }
});

// =========================================================================
// IZOLOWANE WYCENY ZARZĄDCZE I BUDŻETY
// =========================================================================
router.put('/finance/order-valuation/:orderId', executiveProtect, async (req, res) => {
  const orderId = Number(req.params.orderId);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ message: 'Nieprawidłowy identyfikator zlecenia.' });
  }

  const netValue = Math.max(0, Number(req.body?.net_value) || 0);
  const estimatedCost = Math.max(0, Number(req.body?.estimated_cost) || 0);
  const currency = String(req.body?.currency || 'PLN').slice(0, 10).toUpperCase();
  const notes = req.body?.notes ? String(req.body.notes).slice(0, 500) : null;

  try {
    await ensureExecutiveSchema();
    await sequelize.query(
      `INSERT INTO executive_order_valuations (order_id, net_value, estimated_cost, currency, notes, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE
         net_value = VALUES(net_value),
         estimated_cost = VALUES(estimated_cost),
         currency = VALUES(currency),
         notes = VALUES(notes),
         updated_by = VALUES(updated_by),
         updated_at = NOW()`,
      { replacements: [orderId, netValue, estimatedCost, currency, notes, req.execUser.id] }
    );

    await AuditLog.create({
      user_id: req.execUser.id,
      action: 'EXECUTIVE_UPDATE_VALUATION',
      details: `Zaktualizowano wycenę zarządczą zlecenia ID=${orderId} (${netValue} ${currency})`
    }).catch(() => {});

    return res.json({
      success: true,
      order_id: orderId,
      net_value: netValue,
      estimated_cost: estimatedCost,
      currency,
      notes
    });
  } catch (err) {
    logger.error('[Executive Valuation Error] ' + err.message);
    return res.status(500).json({ message: 'Nie udało się zapisać wyceny zarządczej.' });
  }
});

router.put('/finance/monthly-target/:monthKey', executiveProtect, async (req, res) => {
  const monthKey = String(req.params.monthKey || '').trim();
  if (!/^\d{4}-\d{2}$/.test(monthKey)) {
    return res.status(400).json({ message: 'Nieprawidłowy format miesiąca (wymagany YYYY-MM).' });
  }

  const revenueTarget = Math.max(0, Number(req.body?.revenue_target) || 0);
  const costBudget = Math.max(0, Number(req.body?.cost_budget) || 0);
  const extraRevenue = Math.max(0, Number(req.body?.extra_revenue) || 0);
  const extraCost = Math.max(0, Number(req.body?.extra_cost) || 0);
  const notes = req.body?.notes ? String(req.body.notes).slice(0, 500) : null;

  try {
    await ensureExecutiveSchema();
    await sequelize.query(
      `INSERT INTO executive_financial_targets (month_key, revenue_target, cost_budget, extra_revenue, extra_cost, notes, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE
         revenue_target = VALUES(revenue_target),
         cost_budget = VALUES(cost_budget),
         extra_revenue = VALUES(extra_revenue),
         extra_cost = VALUES(extra_cost),
         notes = VALUES(notes),
         updated_by = VALUES(updated_by),
         updated_at = NOW()`,
      { replacements: [monthKey, revenueTarget, costBudget, extraRevenue, extraCost, notes, req.execUser.id] }
    );

    return res.json({
      success: true,
      month_key: monthKey,
      revenue_target: revenueTarget,
      cost_budget: costBudget,
      extra_revenue: extraRevenue,
      extra_cost: extraCost,
      notes
    });
  } catch (err) {
    logger.error('[Executive Target Error] ' + err.message);
    return res.status(500).json({ message: 'Nie udało się zapisać planu miesięcznego.' });
  }
});

// =========================================================================
// ZASZYFROWANE ARCHIWUM SPRAWOZDAŃ ZARZĄDU (AES-256-GCM)
// =========================================================================
router.get('/reports', executiveProtect, async (_req, res) => {
  try {
    await ensureExecutiveSchema();
    const [rows] = await sequelize.query(
      `SELECT r.id, r.title, r.format, r.filename, r.mime_type, r.file_size,
              r.period_label, r.compare_label, r.sections_count, r.detail_count,
              r.created_by, r.created_at,
              COALESCE(NULLIF(u.full_name, ''), u.username) AS author_name
       FROM executive_saved_reports r
       LEFT JOIN users u ON u.id = r.created_by
       ORDER BY r.created_at DESC
       LIMIT 100`
    );
    return res.json(rows);
  } catch (err) {
    logger.error('[Executive Reports List Error] ' + err.message);
    return res.status(500).json({ message: 'Błąd pobierania archiwum sprawozdań.' });
  }
});

router.post('/reports', executiveProtect, reportMemoryUpload.single('file'), async (req, res) => {
  try {
    await ensureExecutiveSchema();
    const file = req.file;
    if (!file || !file.buffer || file.buffer.length === 0) {
      return res.status(400).json({ message: 'Brak pliku sprawozdania do zarchiwizowania.' });
    }

    const format = String(req.body?.format || 'pdf').toLowerCase() === 'xlsx' ? 'xlsx' : 'pdf';
    const title = String(req.body?.title || 'Sprawozdanie Zarządcze ETA').slice(0, 255);
    const rawFilename = String(req.body?.filename || file.originalname || `Sprawozdanie_ETA.${format}`).replace(/[^a-zA-Z0-9._-]/g, '_');
    const periodLabel = req.body?.period_label ? String(req.body.period_label).slice(0, 160) : null;
    const compareLabel = req.body?.compare_label ? String(req.body.compare_label).slice(0, 160) : null;
    const sectionsCount = Number(req.body?.sections_count) || 0;
    const detailCount = Number(req.body?.detail_count) || 0;
    const mimeType = format === 'xlsx'
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'application/pdf';

    // Szyfrowanie pliku algorytmem AES-256-GCM przed zapisaniem w chronionym katalogu
    const key = getVaultEncryptionKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encryptedBuffer = Buffer.concat([cipher.update(file.buffer), cipher.final()]);
    const authTag = cipher.getAuthTag();

    const storedFilename = `rep_${Date.now()}_${crypto.randomBytes(8).toString('hex')}.enc`;
    const storedPath = path.join(executiveVaultDir, storedFilename);
    fs.writeFileSync(storedPath, encryptedBuffer, { mode: 0o600 });

    const [insertResult] = await sequelize.query(
      `INSERT INTO executive_saved_reports
       (title, format, filename, stored_filename, mime_type, file_size, period_label, compare_label, sections_count, detail_count, iv_hex, auth_tag_hex, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      {
        replacements: [
          title,
          format,
          rawFilename,
          storedFilename,
          mimeType,
          file.buffer.length,
          periodLabel,
          compareLabel,
          sectionsCount,
          detailCount,
          iv.toString('hex'),
          authTag.toString('hex'),
          req.execUser.id
        ]
      }
    );

    await AuditLog.create({
      user_id: req.execUser.id,
      action: 'EXECUTIVE_ARCHIVE_REPORT',
      details: `Zapisano zaszyfrowane sprawozdanie (${format.toUpperCase()}): '${title}' (${rawFilename})`
    }).catch(() => {});

    return res.status(201).json({
      success: true,
      id: insertResult,
      filename: rawFilename
    });
  } catch (err) {
    logger.error('[Executive Archive Report Error] ' + err.message);
    return res.status(500).json({ message: 'Nie udało się zapisać sprawozdania w zaszyfrowanym archiwum.' });
  }
});

router.get('/reports/:id/download', executiveProtect, async (req, res) => {
  try {
    await ensureExecutiveSchema();
    const repId = Number(req.params.id);
    const [rows] = await sequelize.query(
      'SELECT * FROM executive_saved_reports WHERE id = ? LIMIT 1',
      { replacements: [repId] }
    );
    const rep = rows[0];
    if (!rep) {
      return res.status(404).json({ message: 'Nie znaleziono sprawozdania w archiwum.' });
    }

    const storedPath = path.resolve(executiveVaultDir, path.basename(rep.stored_filename));
    if (!storedPath.startsWith(executiveVaultDir + path.sep) || !fs.existsSync(storedPath)) {
      return res.status(404).json({ message: 'Zaszyfrowany plik sprawozdania nie istnieje na dysku.' });
    }

    const encryptedBuffer = fs.readFileSync(storedPath);
    const key = getVaultEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(rep.iv_hex, 'hex'));
    decipher.setAuthTag(Buffer.from(rep.auth_tag_hex, 'hex'));
    const decryptedBuffer = Buffer.concat([decipher.update(encryptedBuffer), decipher.final()]);

    const inlinePreview = req.query.inline === '1' && rep.format === 'pdf';
    res.setHeader('Content-Type', rep.mime_type);
    res.setHeader(
      'Content-Disposition',
      `${inlinePreview ? 'inline' : 'attachment'}; filename="${encodeURIComponent(rep.filename)}"`
    );
    return res.send(decryptedBuffer);
  } catch (err) {
    logger.error('[Executive Report Download Error] ' + err.message);
    return res.status(500).json({ message: 'Błąd odszyfrowywania sprawozdania.' });
  }
});

router.delete('/reports/:id', executiveProtect, async (req, res) => {
  try {
    await ensureExecutiveSchema();
    const repId = Number(req.params.id);
    const [rows] = await sequelize.query(
      'SELECT * FROM executive_saved_reports WHERE id = ? LIMIT 1',
      { replacements: [repId] }
    );
    const rep = rows[0];
    if (!rep) {
      return res.status(404).json({ message: 'Nie znaleziono sprawozdania.' });
    }

    const storedPath = path.resolve(executiveVaultDir, path.basename(rep.stored_filename));
    if (storedPath.startsWith(executiveVaultDir + path.sep) && fs.existsSync(storedPath)) {
      fs.unlinkSync(storedPath);
    }

    await sequelize.query('DELETE FROM executive_saved_reports WHERE id = ?', { replacements: [repId] });
    await AuditLog.create({
      user_id: req.execUser.id,
      action: 'EXECUTIVE_DELETE_REPORT',
      details: `Usunięto sprawozdanie z archiwum Zarządu: '${rep.title}' (ID: ${repId})`
    }).catch(() => {});

    return res.json({ success: true, message: 'Usunięto sprawozdanie z archiwum.' });
  } catch (err) {
    logger.error('[Executive Report Delete Error] ' + err.message);
    return res.status(500).json({ message: 'Błąd usuwania sprawozdania.' });
  }
});

// =========================================================================
// ZARZĄDZANIE DOSTĘPEM DO PANELU ZARZĄDU — WYŁĄCZNIE DLA SUPER ADMINA (ID 1)
// =========================================================================
router.get('/access/users', executiveProtect, async (req, res) => {
  if (Number(req.execUser.id) !== 1) {
    return res.status(403).json({ message: 'Wyłącznie główny administrator (ID 1) może zarządzać dostępem.' });
  }

  try {
    const users = await User.findAll({
      attributes: ['id', 'username', 'full_name', 'email', 'is_admin', 'is_executive', 'two_factor_enabled', 'last_login'],
      order: [['id', 'ASC']]
    });

    return res.json(
      users.map((u) => ({
        id: u.id,
        username: u.username,
        full_name: u.full_name,
        email: u.email,
        is_admin: !!u.is_admin,
        is_executive: Number(u.id) === 1 ? true : !!u.is_executive,
        two_factor_enabled: !!u.two_factor_enabled,
        last_login: u.last_login
      }))
    );
  } catch {
    return res.status(500).json({ message: 'Błąd pobierania listy użytkowników.' });
  }
});

router.put('/access/users/:userId', executiveProtect, async (req, res) => {
  if (Number(req.execUser.id) !== 1) {
    return res.status(403).json({ message: 'Wyłącznie główny administrator (ID 1) może zmieniać uprawnienia zarządu.' });
  }

  const targetId = Number(req.params.userId);
  if (targetId === 1) {
    return res.status(400).json({ message: 'Główny administrator (ID 1) posiada stały dostęp do Panelu Zarządu.' });
  }

  try {
    const targetUser = await User.findByPk(targetId);
    if (!targetUser) {
      return res.status(404).json({ message: 'Nie znaleziono użytkownika.' });
    }

    const grant = Boolean(req.body?.is_executive);
    targetUser.is_executive = grant;
    if (!grant) {
      targetUser.token_version = (targetUser.token_version || 0) + 1;
    }
    await targetUser.save();

    await AuditLog.create({
      user_id: 1,
      action: grant ? 'GRANT_EXECUTIVE_ACCESS' : 'REVOKE_EXECUTIVE_ACCESS',
      details: `Główny Administrator (ID 1) ${grant ? 'nadał' : 'odebrał'} dostęp do Panelu Zarządu dla '${targetUser.username}' (ID: ${targetUser.id})`
    }).catch(() => {});

    return res.json({
      id: targetUser.id,
      username: targetUser.username,
      is_executive: grant,
      message: grant
        ? `Nadano dostęp do Panelu Zarządu dla @${targetUser.username}.`
        : `Odebrano dostęp do Panelu Zarządu dla @${targetUser.username}.`
    });
  } catch {
    return res.status(500).json({ message: 'Błąd aktualizacji uprawnień.' });
  }
});

export default router;
