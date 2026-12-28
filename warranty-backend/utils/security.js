import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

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
  if (forwarded) {
    return String(forwarded).split(',')[0].trim();
  }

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
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.xlsm', '.ppt', '.pptx',
  '.odt', '.ods', '.odp', '.csv', '.txt', '.rtf', '.md', '.json', '.xml',
  '.yaml', '.yml', '.eml', '.msg', '.log', '.ini', '.cfg', '.conf',
  '.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.tif', '.tiff', '.ico', '.heic', '.svg',
  '.mp4', '.mov', '.avi', '.mkv', '.webm', '.wmv', '.m4v', '.flv', '.3gp', '.mp3', '.wav', '.ogg', '.m4a',
  '.dwg', '.dxf', '.step', '.stp', '.iges', '.igs', '.stl', '.obj', '.3mf', '.fbx', '.dae', '.gltf', '.glb', '.blend',
  '.sldprt', '.sldasm', '.slddrw', '.ipt', '.iam', '.idw', '.f3d', '.f3z',
  '.catpart', '.catproduct', '.cgr', '.prt', '.asm', '.drw', '.eprt', '.easm', '.edrw',
  '.skp', '.ifc', '.rvt', '.rfa',
  '.pcb', '.sch', '.pcbdoc', '.schdoc', '.prjpcb', '.ger', '.gbr', '.drl', '.xln',
  '.bin', '.hex', '.elf', '.fw', '.uf2', '.dfu', '.s19', '.mot', '.eep',
  '.zip', '.rar', '.7z', '.tar', '.gz', '.tgz', '.bz2', '.xz'
]);

export const BLOCKED_UPLOAD_EXTENSIONS = new Set([
  '.exe', '.dll', '.bat', '.cmd', '.ps1', '.vbs', '.vbe', '.js', '.mjs', '.cjs',
  '.php', '.phtml', '.phar', '.sh', '.bash', '.csh', '.ksh', '.py', '.rb', '.pl',
  '.jar', '.war', '.msi', '.msp', '.com', '.scr', '.hta', '.cpl', '.msc',
  '.html', '.htm', '.xhtml', '.shtml', '.asp', '.aspx', '.jsp', '.jspx', '.cgi'
]);

export const INLINE_SAFE_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.ico',
  '.pdf',
  '.mp4', '.webm', '.mov', '.mp3', '.wav', '.ogg'
]);

export const multerFileFilter = (req, file, cb) => {
  const orig = String(file?.originalname || '').trim();
  const ext = path.extname(orig).toLowerCase();

  if (!ext || BLOCKED_UPLOAD_EXTENSIONS.has(ext) || !ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
    return cb(
      new Error(`Niedozwolony typ pliku (${ext || 'brak rozszerzenia'}). Pliki wykonywalne i skrypty są zablokowane ze względów bezpieczeństwa.`),
      false
    );
  }
  cb(null, true);
};

export const buildCorsOptions = () => {
  const rawOrigins = process.env.ALLOWED_ORIGINS || '';
  const allowedList = rawOrigins
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  return {
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (allowedList.length === 0 || allowedList.includes(origin)) {
        return callback(null, true);
      }
      if (process.env.STRICT_CORS !== 'true') {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    exposedHeaders: ['Content-Disposition']
  };
};
