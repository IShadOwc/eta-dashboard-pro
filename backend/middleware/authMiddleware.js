import jwt from 'jsonwebtoken';
import sequelize from '../config/db.js';
import User from '../models/User.js';
import SystemSetting from '../models/SystemSetting.js';
import logger from '../utils/logger.js';
import { getJwtSecret, parseCookies } from '../utils/security.js';

const JWT_SECRET = getJwtSecret();

let columnsEnsured = false;
export const ensureDashboardAuthColumns = async () => {
  if (columnsEnsured) return;
  columnsEnsured = true;
  const queries = [
    'ALTER TABLE users ADD COLUMN failed_login_attempts INT DEFAULT 0',
    'ALTER TABLE users ADD COLUMN locked_until DATETIME DEFAULT NULL',
    'ALTER TABLE users ADD COLUMN token_version INT DEFAULT 0',
    'ALTER TABLE users ADD COLUMN two_factor_enabled TINYINT(1) DEFAULT 0',
    'ALTER TABLE users ADD COLUMN two_factor_secret VARCHAR(255) DEFAULT NULL',
    'ALTER TABLE users ADD COLUMN is_executive TINYINT(1) DEFAULT 0',
    "ALTER TABLE login_history ADD COLUMN status VARCHAR(30) DEFAULT 'SUCCESS'",
    'ALTER TABLE login_history ADD COLUMN username_attempted VARCHAR(100) DEFAULT NULL'
  ];
  for (const sql of queries) {
    try {
      await sequelize.query(sql);
    } catch {}
  }
};

const protect = async (req, res, next) => {
  await ensureDashboardAuthColumns();

  let token = null;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.query && req.query.token) {
    token = req.query.token;
  } else {
    const cookies = parseCookies(req);
    if (cookies.eta_token) {
      token = cookies.eta_token;
    } else if (cookies.eta_rcp_token) {
      token = cookies.eta_rcp_token;
    }
  }

  if (!token) {
    return res.status(401).json({ message: 'Brak dostępu, wymagane uwierzytelnienie.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    if (decoded.purpose === '2fa_challenge') {
      return res.status(401).json({ message: 'Wymagana weryfikacja dwuskładnikowa (2FA).' });
    }

    let user = await User.findByPk(decoded.id, {
      attributes: { exclude: ['password_hash', 'two_factor_secret', 'is_executive'] }
    }).catch(() => null);

    if ((!user || (decoded.username && user.username !== decoded.username)) && decoded.username) {
      user = await User.findOne({
        where: { username: decoded.username },
        attributes: { exclude: ['password_hash', 'two_factor_secret', 'is_executive'] }
      }).catch(() => null);
    }

    if (!user) {
      return res.status(401).json({ message: 'Brak dostępu. Użytkownik nie istnieje.' });
    }

    if (
      decoded.tv !== undefined &&
      user.token_version !== undefined &&
      user.token_version !== null &&
      Number(decoded.tv) !== Number(user.token_version)
    ) {
      return res.status(401).json({ message: 'Sesja została unieważniona (zmiana hasła lub uprawnień). Zaloguj się ponownie.' });
    }

    req.user = user;

    // Sprawdź tryb konserwacji (READ-ONLY dla nie-adminów)
    try {
      const maintenanceSetting = await SystemSetting.findOne({ where: { key: 'maintenance_mode' } });
      if (maintenanceSetting && maintenanceSetting.value === 'true' && !req.user.is_admin) {
        if (req.method !== 'GET' && req.originalUrl !== '/api/auth/logout') {
          return res.status(503).json({ message: 'System jest w trybie konserwacji. Edycja danych jest zablokowana.' });
        }
      }
    } catch {}

    // Aktualizacja aktywności (max co 1 minutę żeby nie obciążać bazy)
    if (!req.user.last_active || new Date() - new Date(req.user.last_active) > 60000) {
      req.user.last_active = new Date();
      User.update({ last_active: new Date() }, { where: { id: req.user.id } }).catch((err) =>
        logger.error('Błąd aktualizacji last_active: ' + err.message)
      );
    }

    return next();
  } catch (error) {
    logger.error('Błąd weryfikacji JWT: ' + error.message);
    return res.status(401).json({ message: 'Sesja nieważna lub wygasła. Zaloguj się ponownie.' });
  }
};

export { protect };
