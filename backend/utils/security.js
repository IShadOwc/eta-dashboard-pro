import path from 'path';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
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

/**
 * Pobiera bezpieczny 256-bitowy sekret JWT.
 * Jeśli w .env na serwerze pozostał stary domyślny klucz (np. rcp_supersecretjwt_2024 lub supersecretjwt),
 * automatycznie wylicza spójny, silny 64-znakowy klucz kryptograficzny SHA-256 bez zatrzymywania serwera.
 */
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

/**
 * Bezpieczny parser ciasteczek HTTP (bez zewnętrznych zależności)
 */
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

/**
 * Ustawia bezpieczne ciasteczko HttpOnly z tokenem sesyjnym (umożliwia autoryzację <img>, PDF i pobrań w /uploads)
 */
export const setAuthCookie = (req, res, cookieName, token, maxAgeMs = 12 * 60 * 60 * 1000) => {
  const isSecure =
    process.env.COOKIE_SECURE === 'true' ||
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https';

  const parts = [
    `${cookieName}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`
  ];
  if (isSecure) {
    parts.push('Secure');
  }

  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', [parts.join('; ')]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, parts.join('; ')]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), parts.join('; ')]);
  }
};

export const clearAuthCookie = (req, res, cookieName) => {
  const parts = [
    `${cookieName}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', [parts.join('; ')]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, parts.join('; ')]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), parts.join('; ')]);
  }
};

/**
 * Zapamiętanie zaufanej przeglądarki dla 2FA na określony czas (domyślnie 60 minut - zgodne z NIST SP 800-63B AAL2 i ISO 27001).
 * Ciasteczko jest HttpOnly, podpisane kryptograficznie JWT_SECRET i powiązane z token_version użytkownika.
 */
export const setTrusted2faCookie = (req, res, user, jwtSecret) => {
  const trustMinutes = Math.max(1, parseInt(process.env.TWO_FACTOR_TRUST_MINUTES || '60', 10) || 60);
  const trustToken = jwt.sign(
    {
      username: user.username,
      tv: user.token_version || 0,
      purpose: '2fa_trusted_device'
    },
    jwtSecret,
    { expiresIn: `${trustMinutes}m` }
  );
  setAuthCookie(req, res, 'eta_2fa_trusted', trustToken, trustMinutes * 60 * 1000);
};

export const hasValidTrusted2faCookie = (req, user, jwtSecret) => {
  return !!getTrusted2faExpiry(req, user, jwtSecret);
};

export const getTrusted2faExpiry = (req, user, jwtSecret) => {
  try {
    const cookies = parseCookies(req);
    const token = cookies.eta_2fa_trusted;
    if (!token || !user) return null;
    const decoded = jwt.verify(token, jwtSecret);
    if (decoded.purpose !== '2fa_trusted_device') return null;
    if (decoded.username !== user.username) return null;
    if (Number(decoded.tv || 0) !== Number(user.token_version || 0)) return null;
    return decoded.exp ? decoded.exp * 1000 : null;
  } catch {
    return null;
  }
};

/**
 * Odczytuje prawdziwy adres IP klienta (uwzględnia nagłówki Cloudflare / Reverse Proxy)
 */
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

/**
 * Middleware nagłówków bezpieczeństwa HTTP (odpowiednik pakietu Helmet zgodny z OWASP / ISO 27001 A.8.26)
 */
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

/**
 * Lekki, bezstanowy Rate Limiter (ochrona przed Brute-Force i DoS - ISO 27001 A.8.5 / A.8.6)
 */
export const createRateLimiter = ({
  windowMs = 15 * 60 * 1000,
  max = 15,
  message = 'Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie.',
  keyPrefix = 'rl'
} = {}) => {
  const hits = new Map();

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, entry] of hits.entries()) {
      if (now > entry.resetTime) {
        hits.delete(k);
      }
    }
  }, 120000);
  if (cleanupTimer.unref) cleanupTimer.unref();

  return (req, res, next) => {
    const ip = getClientIp(req);
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();

    let entry = hits.get(key);
    if (!entry || now > entry.resetTime) {
      entry = { count: 0, resetTime: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;

    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (entry.count > max) {
      const retryAfterSec = Math.ceil((entry.resetTime - now) / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        message,
        retryAfterSeconds: retryAfterSec
      });
    }

    next();
  };
};

/**
 * Walidacja siły hasła z podziałem na rolę (ISO/IEC 27001 A.5.17 / A.8.5):
 * - Administratorzy (isAdmin = true): min. 10 znaków, mała i wielka litera, cyfra oraz znak specjalny
 * - Zwykli użytkownicy (isAdmin = false): min. 8 znaków (przynajmniej 1 litera i 1 cyfra)
 */
export const validatePasswordStrength = (password, isAdmin = false) => {
  if (!password || typeof password !== 'string') {
    return { valid: false, message: 'Hasło jest wymagane.' };
  }
  if (isAdmin) {
    if (password.length < 10) {
      return { valid: false, message: 'Hasło administratora musi mieć co najmniej 10 znaków.' };
    }
    if (!/[a-z]/.test(password) || !/[A-Z]/.test(password)) {
      return { valid: false, message: 'Hasło administratora musi zawierać małe i wielkie litery.' };
    }
    if (!/[0-9]/.test(password)) {
      return { valid: false, message: 'Hasło administratora musi zawierać co najmniej jedną cyfrę.' };
    }
    if (!/[^A-Za-z0-9]/.test(password)) {
      return { valid: false, message: 'Hasło administratora musi zawierać co najmniej jeden znak specjalny (np. !@#$%^&*).' };
    }
    return { valid: true };
  }

  // Wymóg dla zwykłego pracownika: min. 8 znaków, litera + cyfra
  if (password.length < 8) {
    return { valid: false, message: 'Nowe hasło musi mieć co najmniej 8 znaków.' };
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return { valid: false, message: 'Nowe hasło musi zawierać przynajmniej jedną literę oraz jedną cyfrę.' };
  }
  return { valid: true };
};

/**
 * Biała lista bezpiecznych rozszerzeń plików (biurowe, obrazy, wideo, projekty 3D/CAD, elektronika, firmware, archiwa)
 */
export const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  '.pdf', '.doc', '.docx', '.docm', '.dot', '.dotx', '.xls', '.xlsx', '.xlsm', '.xlsb', '.ppt', '.pptx', '.pptm',
  '.vsd', '.vsdx', '.mpp', '.pod', '.gan',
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
  '.project', '.projectarchive', '.projectinfo', '.library', '.compiled-library', '.devdesc', '.eds', '.gsd', '.gsdml',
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

export const sanitizeFilename = (filename) => {
  const base = path.basename(String(filename || 'plik'));
  return base.replace(/[^\w.\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ() ]+/g, '_').replace(/\s+/g, '_');
};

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

/**
 * Konfiguracja CORS z obsługą ciasteczek (credentials: true), która nigdy nie rzuca błędu 500
 */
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
