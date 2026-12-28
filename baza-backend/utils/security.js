import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const WEAK_SECRETS = new Set([
  'supersecretjwt',
  'rcp_supersecretjwt_2024',
  'secret',
  'jwt_secret',
  'changeme',
  '123456'
]);

export const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (secret && !WEAK_SECRETS.has(secret) && secret.length >= 32) {
    return secret;
  }
  const seed = process.env.ENCRYPTION_KEY;
  if (!seed) {
    throw new Error('Brak bezpiecznego klucza JWT_SECRET (min. 32 znaki) lub ENCRYPTION_KEY w pliku .env');
  }
  return crypto.createHash('sha256').update(`eta_unified_jwt_secret:${seed}`).digest('hex');
};

export const parseCookies = (req) => {
  const list = {};
  const cookieHeader = req?.headers?.cookie;
  if (!cookieHeader) return list;

  cookieHeader.split(';').forEach((cookie) => {
    let [name, ...rest] = cookie.split('=');
    name = name?.trim();
    if (!name) return;
    const value = rest.join('=').trim();
    if (!value) return;
    try {
      list[name] = decodeURIComponent(value);
    } catch {
      list[name] = value;
    }
  });
  return list;
};

export const getClientIp = (req) => {
  const cfIp = req.headers['cf-connecting-ip'];
  if (cfIp) return String(cfIp).trim();
  const realIp = req.headers['x-real-ip'];
  if (realIp) return String(realIp).trim();
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) return String(forwarded).split(',')[0].trim();
  return req.ip || req.socket?.remoteAddress || req.connection?.remoteAddress || 'unknown';
};

export const securityHeadersMiddleware = (req, res, next) => {
  res.removeHeader('X-Powered-By');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
};

export const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.xlsm', '.csv', '.txt', '.json', '.xml',
  '.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.heic', '.svg',
  '.mp4', '.mov', '.webm', '.zip', '.rar', '.7z'
]);

export const BLOCKED_UPLOAD_EXTENSIONS = new Set([
  '.exe', '.dll', '.bat', '.cmd', '.ps1', '.vbs', '.js', '.mjs', '.cjs',
  '.php', '.phtml', '.sh', '.bash', '.py', '.rb', '.pl', '.jar', '.msi',
  '.html', '.htm', '.xhtml', '.asp', '.aspx', '.jsp', '.cgi'
]);

export const INLINE_SAFE_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.ico', '.pdf', '.mp4', '.webm'
]);

export const multerFileFilter = (req, file, cb) => {
  const orig = String(file?.originalname || '').trim();
  const ext = path.extname(orig).toLowerCase();
  if (!ext || BLOCKED_UPLOAD_EXTENSIONS.has(ext) || !ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
    return cb(
      new Error(`Niedozwolony typ pliku (${ext || 'brak rozszerzenia'}).`),
      false
    );
  }
  cb(null, true);
};

export const buildCorsOptions = () => {
  const rawOrigins = process.env.ALLOWED_ORIGINS || '';
  const allowedList = rawOrigins.split(',').map((o) => o.trim()).filter(Boolean);
  return {
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (allowedList.length === 0 || allowedList.includes(origin)) return callback(null, true);
      if (process.env.STRICT_CORS !== 'true') return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    exposedHeaders: ['Content-Disposition']
  };
};
