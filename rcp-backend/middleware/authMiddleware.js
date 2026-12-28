import jwt from 'jsonwebtoken';
import sequelize from '../config/db.js';
import RCPUser from '../models/User.js';
import { getJwtSecret, parseCookies } from '../utils/security.js';

const JWT_SECRET = getJwtSecret();

let rcpColumnsEnsured = false;
export const ensureRcpAuthColumns = async () => {
  if (rcpColumnsEnsured) return;
  rcpColumnsEnsured = true;
  const queries = [
    'ALTER TABLE users ADD COLUMN failed_login_attempts INT DEFAULT 0',
    'ALTER TABLE users ADD COLUMN locked_until DATETIME DEFAULT NULL',
    'ALTER TABLE users ADD COLUMN token_version INT DEFAULT 0',
    'ALTER TABLE users ADD COLUMN two_factor_enabled TINYINT(1) DEFAULT 0',
    'ALTER TABLE users ADD COLUMN two_factor_secret VARCHAR(255) DEFAULT NULL'
  ];
  for (const sql of queries) {
    try {
      await sequelize.query(sql);
    } catch {}
  }
};

export const protect = async (req, res, next) => {
  await ensureRcpAuthColumns();

  let token = null;
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (req.query && req.query.token) {
    token = req.query.token;
  } else {
    const cookies = parseCookies(req);
    if (cookies.eta_rcp_token) {
      token = cookies.eta_rcp_token;
    } else if (cookies.eta_token) {
      token = cookies.eta_token;
    }
  }

  if (!token) {
    return res.status(401).json({ message: 'Brak dostępu. Brak tokenu.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    if (decoded.purpose === '2fa_challenge') {
      return res.status(401).json({ message: 'Wymagana weryfikacja dwuskładnikowa (2FA).' });
    }

    let user = await RCPUser.findByPk(decoded.id, {
      attributes: { exclude: ['password_hash', 'two_factor_secret'] }
    }).catch(() => null);

    if ((!user || (decoded.username && user.username !== decoded.username)) && decoded.username) {
      user = await RCPUser.findOne({
        where: { username: decoded.username },
        attributes: { exclude: ['password_hash', 'two_factor_secret'] }
      }).catch(() => null);
    }

    if (!user) {
      return res.status(401).json({ message: 'Brak dostępu. Użytkownik nie istnieje.' });
    }

    if (user.is_active === 0 || user.is_active === false) {
      return res.status(403).json({ message: 'Brak dostępu. Konto użytkownika jest nieaktywne.' });
    }

    if (
      decoded.tv !== undefined &&
      user.token_version !== undefined &&
      user.token_version !== null &&
      Number(decoded.tv) !== Number(user.token_version)
    ) {
      return res.status(401).json({ message: 'Sesja wygasła po zmianie hasła. Zaloguj się ponownie.' });
    }

    req.user = user;
    return next();
  } catch (error) {
    return res.status(401).json({ message: 'Token nieważny lub wygasł.' });
  }
};

export const requireAdmin = (req, res, next) => {
  if (req.user && (req.user.role === 'admin' || req.user.is_admin)) {
    next();
  } else {
    res.status(403).json({ message: 'Brak uprawnień administratora.' });
  }
};

export const hasReportsPermission = (user) => {
  if (!user) return false;
  if (user.role === 'admin' || user.is_admin) return true;
  if (user.role === 'manager' || user.role === 'kadry' || user.role === 'kierownik') return true;

  let perms = user.permissions;
  if (typeof perms === 'string') {
    try {
      perms = JSON.parse(perms || '{}');
    } catch {
      perms = {};
    }
  }
  return !!(perms && perms.rcp_reports && perms.rcp_reports.read);
};

export const requireReportsAccess = (req, res, next) => {
  if (hasReportsPermission(req.user)) {
    next();
  } else {
    res.status(403).json({ message: 'Brak uprawnień do przeglądania raportów RCP.' });
  }
};
