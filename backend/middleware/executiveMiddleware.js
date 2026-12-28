import jwt from 'jsonwebtoken';
import sequelize from '../config/db.js';
import User from '../models/User.js';
import logger from '../utils/logger.js';
import { getJwtSecret, parseCookies, clearAuthCookie } from '../utils/security.js';

const JWT_SECRET = getJwtSecret();

let executiveSchemaEnsured = false;

export const ensureExecutiveSchema = async () => {
  if (executiveSchemaEnsured) return;
  executiveSchemaEnsured = true;

  const queries = [
    'ALTER TABLE users ADD COLUMN is_executive TINYINT(1) DEFAULT 0',
    'UPDATE users SET is_executive = 1 WHERE id = 1',
    `CREATE TABLE IF NOT EXISTS executive_order_valuations (
      order_id INT PRIMARY KEY,
      net_value DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
      estimated_cost DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
      currency VARCHAR(10) NOT NULL DEFAULT 'PLN',
      notes VARCHAR(500) DEFAULT NULL,
      updated_by INT DEFAULT NULL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS executive_financial_targets (
      month_key VARCHAR(7) PRIMARY KEY,
      revenue_target DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
      cost_budget DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
      extra_revenue DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
      extra_cost DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
      notes VARCHAR(500) DEFAULT NULL,
      updated_by INT DEFAULT NULL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS executive_verification_requests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      entity_type VARCHAR(40) NOT NULL,
      entity_id INT NOT NULL,
      entity_label VARCHAR(255) NOT NULL,
      sender_id INT NOT NULL,
      recipient_id INT NOT NULL,
      message TEXT NOT NULL,
      attachment_url VARCHAR(500) DEFAULT NULL,
      attachment_name VARCHAR(255) DEFAULT NULL,
      send_email TINYINT(1) DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_exec_ver_entity (entity_type, entity_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS executive_saved_reports (
      id INT AUTO_INCREMENT PRIMARY KEY,
      title VARCHAR(255) NOT NULL,
      format VARCHAR(16) NOT NULL,
      filename VARCHAR(255) NOT NULL,
      stored_filename VARCHAR(255) NOT NULL,
      mime_type VARCHAR(120) NOT NULL,
      file_size INT NOT NULL DEFAULT 0,
      period_label VARCHAR(160) DEFAULT NULL,
      compare_label VARCHAR(160) DEFAULT NULL,
      sections_count INT DEFAULT 0,
      detail_count INT DEFAULT 0,
      iv_hex VARCHAR(32) NOT NULL,
      auth_tag_hex VARCHAR(64) NOT NULL,
      created_by INT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_exec_rep_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
  ];

  for (const sql of queries) {
    try {
      await sequelize.query(sql);
    } catch {
      // Kolumna lub tabela już istnieje
    }
  }
};

export const hasExecutiveAccess = (user) => {
  if (!user) return false;
  return Number(user.id) === 1 || Boolean(user.is_executive);
};

export const noStoreHeaders = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  next();
};

export const executiveProtect = async (req, res, next) => {
  await ensureExecutiveSchema();

  let token = null;

  if (req.headers['x-executive-token']) {
    token = String(req.headers['x-executive-token']).trim();
  } else if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.query && req.query.exec_token) {
    token = String(req.query.exec_token).trim();
  } else {
    const cookies = parseCookies(req);
    if (cookies.eta_exec_token) {
      token = cookies.eta_exec_token;
    }
  }

  if (!token) {
    return res.status(401).json({ message: 'Wymagane uwierzytelnienie w Panelu Zarządu.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    if (decoded.purpose !== 'executive_session') {
      return res.status(401).json({ message: 'Wymagane odrębne logowanie do Panelu Zarządu.' });
    }

    const user = await User.findByPk(decoded.id, {
      attributes: [
        'id',
        'username',
        'full_name',
        'email',
        'is_admin',
        'is_executive',
        'token_version',
        'two_factor_enabled',
        'preferences',
        'locked_until'
      ]
    });

    if (!user) {
      clearAuthCookie(req, res, 'eta_exec_token');
      return res.status(401).json({ message: 'Konto nie istnieje.' });
    }

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      clearAuthCookie(req, res, 'eta_exec_token');
      return res.status(423).json({ message: 'Konto jest tymczasowo zablokowane.' });
    }

    if (
      decoded.tv !== undefined &&
      user.token_version !== undefined &&
      user.token_version !== null &&
      Number(decoded.tv) !== Number(user.token_version)
    ) {
      clearAuthCookie(req, res, 'eta_exec_token');
      return res.status(401).json({ message: 'Sesja wygasła (zmiana hasła lub uprawnień). Zaloguj się ponownie.' });
    }

    if (!hasExecutiveAccess(user)) {
      clearAuthCookie(req, res, 'eta_exec_token');
      logger.warn(`[Executive Security] Zablokowano próbę dostępu bez uprawnień przez konto ID=${user.id} (${user.username})`);
      return res.status(403).json({ message: 'Brak uprawnień dostępu do Panelu Zarządu.' });
    }

    req.execUser = user;
    return next();
  } catch {
    clearAuthCookie(req, res, 'eta_exec_token');
    return res.status(401).json({ message: 'Sesja Panelu Zarządu wygasła. Zaloguj się ponownie.' });
  }
};
