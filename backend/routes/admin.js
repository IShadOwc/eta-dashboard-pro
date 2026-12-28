import express from 'express';
import bcrypt from 'bcrypt';
import User from '../models/User.js';
import AuditLog from '../models/AuditLog.js';
import SystemSetting from '../models/SystemSetting.js';
import ClientError from '../models/ClientError.js';
import { protect } from '../middleware/authMiddleware.js';
import logger from '../utils/logger.js';
import LoginHistory from '../models/LoginHistory.js';
import EmailLog from '../models/EmailLog.js';
import { Op } from 'sequelize';
import { sendDirectEmail } from '../services/emailService.js';
import {
  getMicrosoftConfig,
  acquireMicrosoftGraphToken,
  sendMicrosoftGraphTestEmail,
  fetchMicrosoftGraphInboxSample
} from '../services/microsoftGraphService.js';
import { encryptStringGCM } from '../utils/encryption.js';
import { syncUserToRcp, deleteUserFromRcp } from '../services/rcpSyncService.js';
import sequelize from '../config/db.js';

const getRcpDbName = () => process.env.RCP_DB_NAME || 'eta_rcp_pro';
const getWarrantyDbName = () => process.env.WARRANTY_DB_NAME || 'eta_warranty';
const getBazaDbName = () => process.env.BAZA_DB_NAME || 'ETA_Baza';

const syncWarrantyRole = async (userId, role, assignedBy) => {
  if (!userId || !role) return;
  const warrantyDb = getWarrantyDbName();
  try {
    await sequelize.query(
      `INSERT INTO \`${warrantyDb}\`.\`warranty_roles\` (user_id, role, assigned_by, created_at, updated_at)
       VALUES (?, ?, ?, NOW(), NOW())
       ON DUPLICATE KEY UPDATE role = VALUES(role), assigned_by = VALUES(assigned_by), updated_at = NOW()`,
      { replacements: [userId, role, assignedBy || null] }
    );
  } catch (err) {
    logger.warn(`[Dashboard -> Warranty Sync Warning] ${err.message}`);
  }
};

const syncBazaRole = async (userId, role, assignedBy) => {
  if (!userId || !role) return;
  const bazaDb = getBazaDbName();
  try {
    await sequelize.query(
      `INSERT INTO \`${bazaDb}\`.\`baza_roles\` (user_id, role, assigned_by, created_at, updated_at)
       VALUES (?, ?, ?, NOW(), NOW())
       ON DUPLICATE KEY UPDATE role = VALUES(role), assigned_by = VALUES(assigned_by), updated_at = NOW()`,
      { replacements: [userId, role, assignedBy || null] }
    );
  } catch (err) {
    logger.warn(`[Dashboard -> ETA Baza Sync Warning] ${err.message}`);
  }
};

const router = express.Router();

// Middleware blokujące dostęp dla osób bez flagi is_admin
export const adminProtect = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (user && user.is_admin) {
      next();
    } else {
      res.status(403).json({ message: 'Brak uprawnień administratora' });
    }
  } catch (error) {
    res.status(500).json({ message: 'Błąd weryfikacji uprawnień' });
  }
};

// Pobieranie wszystkich użytkowników
router.get('/users', protect, adminProtect, async (req, res) => {
  try {
    const isSuperAdmin = Number(req.user?.id) === 1;
    const baseAttributes = [
      'id',
      'username',
      'full_name',
      'email',
      'last_login',
      'is_admin',
      'permissions',
      'is_chat_enabled',
      'two_factor_enabled',
      'failed_login_attempts',
      'locked_until'
    ];
    if (isSuperAdmin) {
      baseAttributes.push('is_executive');
    }

    const users = await User.findAll({
      attributes: baseAttributes,
      order: [['id', 'ASC']]
    });

    const rcpMap = new Map();
    try {
      const [rcpRows] = await sequelize.query(`SELECT username, role, is_active FROM \`${getRcpDbName()}\`.\`users\``);
      for (const r of rcpRows) {
        rcpMap.set(r.username, { role: r.role, is_active: r.is_active !== 0 });
      }
    } catch { }

    const warrantyMap = new Map();
    try {
      const [wRows] = await sequelize.query(`SELECT user_id, role FROM \`${getWarrantyDbName()}\`.\`warranty_roles\``);
      for (const w of wRows) {
        warrantyMap.set(w.user_id, w.role);
      }
    } catch { }

    const bazaMap = new Map();
    try {
      const [bRows] = await sequelize.query(`SELECT user_id, role FROM \`${getBazaDbName()}\`.\`baza_roles\``);
      for (const b of bRows) {
        bazaMap.set(b.user_id, b.role);
      }
    } catch { }

    const enriched = users.map((u) => {
      const plain = u.toJSON();
      const rcpInfo = rcpMap.get(plain.username);
      const wRole = warrantyMap.get(plain.id);
      const bRole = bazaMap.get(plain.id);
      const result = {
        ...plain,
        rcp_role: rcpInfo?.role || (plain.is_admin ? 'admin' : 'user'),
        rcp_is_active: rcpInfo ? rcpInfo.is_active : true,
        warranty_role: plain.is_admin ? 'administrator' : (wRole || 'brak_dostepu'),
        baza_role: plain.is_admin ? 'administrator' : (bRole || 'brak_dostepu')
      };
      if (isSuperAdmin) {
        result.is_executive = Number(plain.id) === 1 ? true : Boolean(plain.is_executive);
      } else {
        delete result.is_executive;
      }
      return result;
    });

    res.json(enriched);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania użytkowników' });
  }
});

// Dodawanie nowego użytkownika
router.post('/users', protect, adminProtect, async (req, res) => {
  const { username, password, full_name, email, is_admin, is_executive, permissions, is_chat_enabled, rcp_role, warranty_role, baza_role } = req.body;
  const isSuperAdmin = Number(req.user?.id) === 1;

  if (!username || !password) {
    return res.status(400).json({ message: 'Nazwa użytkownika i hasło są wymagane.' });
  }

  try {
    const existingUser = await User.findOne({ where: { username } });
    if (existingUser) {
      return res.status(400).json({ message: 'Użytkownik o takiej nazwie już istnieje.' });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);
    const grantExecutive = isSuperAdmin ? Boolean(is_executive) : false;

    const newUser = await User.create({
      username,
      password_hash,
      full_name: full_name || '',
      email: email || null,
      is_admin: is_admin || false,
      is_executive: grantExecutive,
      permissions: permissions || {},
      is_chat_enabled: is_chat_enabled !== undefined ? is_chat_enabled : true
    });

    if (grantExecutive) {
      await AuditLog.create({
        user_id: req.user.id,
        action: 'GRANT_EXECUTIVE_ACCESS',
        details: `Główny Administrator (ID: 1) nadał dostęp do Panelu Zarządu nowemu użytkownikowi '${username}' (ID: ${newUser.id})`
      }).catch(() => {});
    }

    logger.success(`Administrator utworzył nowe konto: ${username}`);

    // Synchronizacja z bazą RCP
    const rcpEnabled = newUser.is_admin ? true : (newUser.permissions?._systems?.rcp !== false);
    const effectiveRcpRole = newUser.is_admin ? 'admin' : (rcp_role || 'user');
    try {
      await syncUserToRcp({
        username: newUser.username,
        password_hash: newUser.password_hash,
        full_name: newUser.full_name,
        email: newUser.email,
        role: effectiveRcpRole,
        permissions: newUser.permissions,
        is_active: rcpEnabled ? 1 : 0
      });
    } catch (err) { }

    // Synchronizacja z bazą Gwarancji
    const warrantyEnabled = newUser.is_admin ? true : (newUser.permissions?._systems?.warranty !== false);
    const effectiveWarrantyRole = newUser.is_admin
      ? 'administrator'
      : (warrantyEnabled ? (warranty_role || 'brak_dostepu') : 'brak_dostepu');
    await syncWarrantyRole(newUser.id, effectiveWarrantyRole, req.user.id);

    // Synchronizacja z bazą ETA Baza (Flota i Magazyn)
    const bazaEnabled = newUser.is_admin ? true : (newUser.permissions?._systems?.baza !== false);
    const effectiveBazaRole = newUser.is_admin
      ? 'administrator'
      : (bazaEnabled ? (baza_role || 'brak_dostepu') : 'brak_dostepu');
    await syncBazaRole(newUser.id, effectiveBazaRole, req.user.id);

    res.status(201).json({
      id: newUser.id,
      username: newUser.username,
      full_name: newUser.full_name,
      email: newUser.email,
      is_admin: newUser.is_admin,
      permissions: newUser.permissions,
      is_chat_enabled: newUser.is_chat_enabled,
      rcp_role: effectiveRcpRole,
      rcp_is_active: rcpEnabled,
      warranty_role: effectiveWarrantyRole,
      baza_role: effectiveBazaRole,
      ...(isSuperAdmin ? { is_executive: Boolean(newUser.is_executive) } : {})
    });
  } catch (error) {
    logger.error('Błąd tworzenia użytkownika: ' + error.message);
    res.status(500).json({ message: 'Błąd serwera' });
  }
});

// Edycja użytkownika
router.put('/users/:id', protect, adminProtect, async (req, res) => {
  const { id } = req.params;
  const { full_name, email, password, is_admin, is_executive, permissions, is_chat_enabled, rcp_role, warranty_role, baza_role } = req.body;
  const isSuperAdmin = Number(req.user?.id) === 1;

  try {
    const user = await User.findByPk(id);
    if (!user) {
      return res.status(404).json({ message: 'Nie znaleziono użytkownika.' });
    }

    // Zabezpieczenie konta głównego administratora (ID 1) przed modyfikacją przez innych adminów
    if (Number(user.id) === 1 && !isSuperAdmin) {
      return res.status(403).json({ message: 'Tylko główny administrator (ID 1) może modyfikować to konto.' });
    }

    if (full_name !== undefined) user.full_name = full_name;
    if (email !== undefined) user.email = email || null;
    if (is_admin !== undefined && Number(user.id) !== 1) user.is_admin = is_admin;
    if (permissions !== undefined) user.permissions = permissions;
    if (is_chat_enabled !== undefined) user.is_chat_enabled = is_chat_enabled;

    let execChanged = null;
    if (isSuperAdmin && is_executive !== undefined) {
      const nextExec = Number(user.id) === 1 ? true : Boolean(is_executive);
      if (Boolean(user.is_executive) !== nextExec) {
        user.is_executive = nextExec;
        execChanged = nextExec;
        if (!nextExec) {
          // Natychmiastowe unieważnienie aktywnych tokenów po odebraniu uprawnień zarządu
          user.token_version = (user.token_version || 0) + 1;
        }
      }
    }

    if (password && password.trim() !== '') {
      const salt = await bcrypt.genSalt(10);
      user.password_hash = await bcrypt.hash(password, salt);
      user.token_version = (user.token_version || 0) + 1;
      user.failed_login_attempts = 0;
      user.locked_until = null;
    }

    await user.save();

    if (execChanged !== null) {
      await AuditLog.create({
        user_id: req.user.id,
        action: execChanged ? 'GRANT_EXECUTIVE_ACCESS' : 'REVOKE_EXECUTIVE_ACCESS',
        details: `Główny Administrator (ID: 1) ${execChanged ? 'nadał' : 'odebrał'} dostęp do Panelu Zarządu użytkownikowi '${user.username}' (ID: ${user.id})`
      }).catch(() => {});
    }

    await AuditLog.create({
      user_id: req.user.id,
      action: 'UPDATE_USER',
      details: `Administrator zaktualizował konto '${user.username}' (ID: ${id}${password && password.trim() !== '' ? ', zmieniono hasło' : ''})`
    });

    // Synchronizacja z bazą RCP
    const rcpEnabled = user.is_admin ? true : (user.permissions?._systems?.rcp !== false);
    const effectiveRcpRole = user.is_admin ? 'admin' : (rcp_role || undefined);
    try {
      await syncUserToRcp({
        username: user.username,
        password_hash: user.password_hash,
        full_name: user.full_name,
        email: user.email,
        role: effectiveRcpRole,
        permissions: user.permissions,
        is_active: rcpEnabled ? 1 : 0,
        token_version: user.token_version
      });
    } catch (err) { }

    // Synchronizacja z bazą Gwarancji
    if (warranty_role !== undefined || user.permissions?._systems?.warranty !== undefined) {
      const warrantyEnabled = user.is_admin ? true : (user.permissions?._systems?.warranty !== false);
      const effectiveWarrantyRole = user.is_admin
        ? 'administrator'
        : (warrantyEnabled ? (warranty_role || 'brak_dostepu') : 'brak_dostepu');
      await syncWarrantyRole(user.id, effectiveWarrantyRole, req.user.id);
    }

    // Synchronizacja z bazą ETA Baza (Flota i Magazyn)
    if (baza_role !== undefined || user.permissions?._systems?.baza !== undefined) {
      const bazaEnabled = user.is_admin ? true : (user.permissions?._systems?.baza !== false);
      const effectiveBazaRole = user.is_admin
        ? 'administrator'
        : (bazaEnabled ? (baza_role || 'brak_dostepu') : 'brak_dostepu');
      await syncBazaRole(user.id, effectiveBazaRole, req.user.id);
    }

    logger.success(`Zaktualizowano dane użytkownika (ID: ${id})`);
    res.json({
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      email: user.email,
      is_admin: user.is_admin,
      permissions: user.permissions,
      is_chat_enabled: user.is_chat_enabled,
      two_factor_enabled: !!user.two_factor_enabled,
      ...(isSuperAdmin ? { is_executive: Number(user.id) === 1 ? true : Boolean(user.is_executive) } : {})
    });
  } catch (error) {
    logger.error('Błąd edycji użytkownika: ' + error.message);
    res.status(500).json({ message: 'Błąd serwera' });
  }
});

// Usuwanie użytkownika
router.delete('/users/:id', protect, adminProtect, async (req, res) => {
  const { id } = req.params;

  try {
    if (parseInt(id) === req.user.id) {
      return res.status(400).json({ message: 'Nie możesz usunąć własnego konta.' });
    }
    if (parseInt(id) === 1) {
      return res.status(403).json({ message: 'Konto głównego administratora (ID 1) nie może zostać usunięte.' });
    }

    const user = await User.findByPk(id);
    if (!user) {
      return res.status(404).json({ message: 'Nie znaleziono użytkownika.' });
    }

    const usernameToDelete = user.username;
    await user.destroy();

    // Synchronizacja z bazą RCP
    try {
      await deleteUserFromRcp(usernameToDelete);
    } catch (err) { }

    logger.success(`Usunięto konto użytkownika (ID: ${id})`);
    await AuditLog.create({
      user_id: req.user.id,
      action: 'DELETE_USER',
      details: `Administrator usunął konto użytkownika '${usernameToDelete}' (ID: ${id})`
    });
    res.json({ message: 'Użytkownik został usunięty.' });
  } catch (error) {
    logger.error('Błąd usuwania użytkownika: ' + error.message);
    res.status(500).json({ message: 'Błąd serwera' });
  }
});

// Reset 2FA dla użytkownika przez Administratora (np. zgubiony telefon)
router.post('/users/:id/reset-2fa', protect, adminProtect, async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ message: 'Nie znaleziono użytkownika.' });

    user.two_factor_enabled = false;
    user.two_factor_secret = null;
    user.token_version = (user.token_version || 0) + 1;
    await user.save();

    if (execChanged !== null) {
      await AuditLog.create({
        user_id: req.user.id,
        action: execChanged ? 'GRANT_EXECUTIVE_ACCESS' : 'REVOKE_EXECUTIVE_ACCESS',
        details: `Główny Administrator (ID: 1) ${execChanged ? 'nadał' : 'odebrał'} dostęp do Panelu Zarządu użytkownikowi '${user.username}' (ID: ${user.id})`
      }).catch(() => {});
    }

    try {
      await syncUserToRcp({
        username: user.username,
        two_factor_enabled: false,
        two_factor_secret: null,
        token_version: user.token_version
      });
    } catch { }

    await AuditLog.create({
      user_id: req.user.id,
      action: 'ADMIN_RESET_2FA',
      details: `Administrator zresetował 2FA dla użytkownika '${user.username}' (ID: ${user.id})`
    });

    res.json({ message: `Zresetowano 2FA dla użytkownika ${user.username}.` });
  } catch (error) {
    res.status(500).json({ message: 'Błąd resetowania 2FA' });
  }
});

// Odblokowanie konta zablokowanego po nieudanych próbach logowania
router.post('/users/:id/unlock', protect, adminProtect, async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ message: 'Nie znaleziono użytkownika.' });

    user.failed_login_attempts = 0;
    user.locked_until = null;
    await user.save();

    if (execChanged !== null) {
      await AuditLog.create({
        user_id: req.user.id,
        action: execChanged ? 'GRANT_EXECUTIVE_ACCESS' : 'REVOKE_EXECUTIVE_ACCESS',
        details: `Główny Administrator (ID: 1) ${execChanged ? 'nadał' : 'odebrał'} dostęp do Panelu Zarządu użytkownikowi '${user.username}' (ID: ${user.id})`
      }).catch(() => {});
    }

    await AuditLog.create({
      user_id: req.user.id,
      action: 'ADMIN_UNLOCK_USER',
      details: `Administrator odblokował konto '${user.username}' (ID: ${user.id})`
    });

    res.json({ message: `Konto użytkownika ${user.username} zostało odblokowane.` });
  } catch (error) {
    res.status(500).json({ message: 'Błąd odblokowywania konta' });
  }
});

// Pobieranie Logów Aktywności
router.get('/logs', protect, adminProtect, async (req, res) => {
  try {
    const logs = await AuditLog.findAll({
      include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name'] }],
      order: [['createdAt', 'DESC']],
      limit: 200
    });
    res.json(logs);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania logów', error: error.message });
  }
});

// Pobieranie Historii Logowań z paginacją i limitem
router.get('/login-history', protect, adminProtect, async (req, res) => {
  try {
    const { page = 1, limit = 25, search } = req.query;
    const parsedLimit = parseInt(limit, 10) || 25;
    const parsedPage = parseInt(page, 10) || 1;
    const offset = (parsedPage - 1) * parsedLimit;

    const where = {};
    if (search) {
      where[Op.or] = [
        { ip_address: { [Op.like]: `%${search}%` } },
        { username_attempted: { [Op.like]: `%${search}%` } },
        { status: { [Op.like]: `%${search}%` } },
        { '$user.username$': { [Op.like]: `%${search}%` } },
        { '$user.full_name$': { [Op.like]: `%${search}%` } }
      ];
    }

    const { count, rows } = await LoginHistory.findAndCountAll({
      where,
      include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name'], required: false }],
      order: [['login_time', 'DESC']],
      limit: parsedLimit,
      offset
    });

    res.json({
      total: count,
      page: parsedPage,
      limit: parsedLimit,
      totalPages: Math.ceil(count / parsedLimit),
      history: rows
    });
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania historii logowań', error: error.message });
  }
});

// Czyszczenie Historii Logowań
router.delete('/login-history', protect, adminProtect, async (req, res) => {
  try {
    await LoginHistory.destroy({ where: {}, truncate: true });
    await AuditLog.create({
      user_id: req.user.id,
      action: 'CLEAR_LOGIN_HISTORY',
      details: 'Wyczyszczono historię logowań użytkowników'
    });
    res.json({ message: 'Historia logowań została wyczyszczona' });
  } catch (error) {
    res.status(500).json({ message: 'Błąd podczas czyszczenia historii logowań', error: error.message });
  }
});

// Pobieranie Błędów Klienta (Self Check) z paginacją i limitem
router.get('/client-errors', protect, adminProtect, async (req, res) => {
  try {
    const { page = 1, limit = 25, search } = req.query;
    const parsedLimit = parseInt(limit, 10) || 25;
    const parsedPage = parseInt(page, 10) || 1;
    const offset = (parsedPage - 1) * parsedLimit;

    const where = {};
    if (search) {
      where[Op.or] = [
        { error_message: { [Op.like]: `%${search}%` } },
        { url: { [Op.like]: `%${search}%` } },
        { '$user.username$': { [Op.like]: `%${search}%` } }
      ];
    }

    const { count, rows } = await ClientError.findAndCountAll({
      where,
      include: [{ model: User, as: 'user', attributes: ['id', 'username'] }],
      order: [['createdAt', 'DESC']],
      limit: parsedLimit,
      offset
    });

    let warrantyErrors = [];
    let warrantyTotal = 0;
    try {
      const warrantyDb = getWarrantyDbName();
      const baseCond = "NOT (kind = 'imap_connection_error' AND message LIKE '%AUTHENTICATIONFAILED%')";
      const searchCond = search
        ? `WHERE ${baseCond} AND (kind LIKE ? OR message LIKE ?)`
        : `WHERE ${baseCond}`;
      const searchParams = search ? [`%${search}%`, `%${search}%`] : [];
      const [[wCountRow]] = await sequelize.query(
        `SELECT COUNT(*) AS cnt FROM \`${warrantyDb}\`.\`warranty_error_logs\` ${searchCond}`,
        { replacements: searchParams }
      );
      warrantyTotal = Number(wCountRow?.cnt || 0);
      if (warrantyTotal > 0) {
        const [wRows] = await sequelize.query(
          `SELECT id, kind, message, stack, created_at FROM \`${warrantyDb}\`.\`warranty_error_logs\` ${searchCond} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
          { replacements: [...searchParams, parsedLimit, offset] }
        );
        warrantyErrors = wRows.map((w) => ({
          id: `warranty_${w.id}`,
          error_message: `[Gwarancje Backend: ${w.kind}] ${w.message}`,
          error_stack: w.stack || '',
          url: `warranty-backend/${w.kind}`,
          createdAt: w.created_at,
          user: null
        }));
      }
    } catch { }

    const combined = [...rows.map((r) => r.toJSON()), ...warrantyErrors]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, parsedLimit);

    const totalCount = count + warrantyTotal;

    res.json({
      total: totalCount,
      page: parsedPage,
      limit: parsedLimit,
      totalPages: Math.max(1, Math.ceil(totalCount / parsedLimit)),
      errors: combined
    });
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania błędów klienckich', error: error.message });
  }
});

// Czyszczenie logów błędów (tylko dla admina)
router.delete('/client-errors', protect, adminProtect, async (req, res) => {
  try {
    await ClientError.destroy({ where: {}, truncate: true });
    try {
      await sequelize.query(`TRUNCATE TABLE \`${getWarrantyDbName()}\`.\`warranty_error_logs\``);
    } catch { }
    await AuditLog.create({
      user_id: req.user.id,
      action: 'CLEAR_CLIENT_ERRORS',
      details: 'Wyczyszczono pamięć logów błędów klienta'
    });
    res.json({ message: 'Wszystkie logi błędów zostały wyczyszczone' });
  } catch (error) {
    res.status(500).json({ message: 'Błąd podczas czyszczenia logów błędów', error: error.message });
  }
});

// Pobieranie Ustawień Systemowych
router.get('/settings', protect, adminProtect, async (req, res) => {
  try {
    const settings = await SystemSetting.findAll();
    const settingsMap = {};
    settings.forEach(s => {
      settingsMap[s.key] = s.value;
    });
    res.json(settingsMap);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania ustawień', error: error.message });
  }
});

// Zmiana konkretnego ustawienia
router.put('/settings/:key', protect, adminProtect, async (req, res) => {
  const { key } = req.params;
  const { value } = req.body;

  try {
    const [setting, created] = await SystemSetting.findOrCreate({
      where: { key },
      defaults: { value: String(value) }
    });

    if (!created) {
      setting.value = String(value);
      await setting.save();
    }

    // Zaloguj do AuditLog (kto zmienił)
    await AuditLog.create({
      user_id: req.user.id,
      action: 'UPDATE_SETTING',
      details: `Zmieniono ustawienie: ${key} na ${value}`
    });

    res.json({ message: 'Ustawienie zaktualizowane', key, value: setting.value });
  } catch (error) {
    res.status(500).json({ message: 'Błąd zapisu ustawień', error: error.message });
  }
});

// Test konfiguracji poczty (Microsoft Exchange Online / Graph API lub SMTP)
router.post('/test-email', protect, async (req, res) => {
  const targetEmail = (req.user?.is_admin && req.body.email) ? req.body.email : (req.body.email || req.user.email);
  if (!targetEmail) {
    return res.status(400).json({ message: 'Podaj adres e-mail do wysyłki testowej.' });
  }

  const providerLabel = (process.env.MAIL_PROVIDER || 'graph').toLowerCase() !== 'smtp'
    ? 'Microsoft Exchange Online (Graph API)'
    : 'SMTP (smtp.iq.pl)';

  try {
    const success = await sendDirectEmail(
      targetEmail,
      `Test konfiguracji poczty (${providerLabel}) - Dashboard ETA`,
      `Cześć!\n\nTo jest testowa wiadomość potwierdzająca poprawne działanie poczty (${providerLabel}) w systemie Dashboard ETA.\nData testu: ${new Date().toLocaleString('pl-PL')}`,
      null,
      '/'
    );

    if (success) {
      res.json({ message: `Wiadomość testowa (${providerLabel}) została pomyślnie wysłana na adres: ${targetEmail}` });
    } else {
      res.status(500).json({ message: 'Nie udało się wysłać wiadomości testowej. Sprawdź logi serwera.' });
    }
  } catch (error) {
    res.status(500).json({ message: 'Błąd podczas wysyłania testu: ' + error.message });
  }
});

// Pobieranie logów wysyłki e-maili
router.get('/email-logs', protect, adminProtect, async (req, res) => {
  try {
    const { status, module, search, limit = 50, page = 1 } = req.query;
    const where = {};

    if (status && status !== 'all') {
      where.status = status;
    }
    if (module && module !== 'all') {
      where.module = module;
    }
    if (search) {
      where[Op.or] = [
        { recipient_email: { [Op.like]: `%${search}%` } },
        { recipient_name: { [Op.like]: `%${search}%` } },
        { subject: { [Op.like]: `%${search}%` } }
      ];
    }

    const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const { count, rows } = await EmailLog.findAndCountAll({
      where,
      order: [['sent_at', 'DESC']],
      limit: parseInt(limit, 10),
      offset
    });

    res.json({
      total: count,
      page: parseInt(page, 10),
      totalPages: Math.ceil(count / parseInt(limit, 10)),
      logs: rows
    });
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania logów e-mail', error: error.message });
  }
});

// Pobieranie statystyk wysyłki e-maili
router.get('/email-stats', protect, adminProtect, async (req, res) => {
  try {
    const total = await EmailLog.count();
    const sent = await EmailLog.count({ where: { status: 'SENT' } });
    const opened = await EmailLog.count({ where: { status: 'OPENED' } });
    const failed = await EmailLog.count({ where: { status: 'FAILED' } });
    const lastLog = await EmailLog.findOne({ order: [['sent_at', 'DESC']] });

    res.json({
      total,
      sent,
      opened,
      failed,
      lastSentAt: lastLog ? lastLog.sent_at : null
    });
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania statystyk e-mail', error: error.message });
  }
});

// Czyszczenie historii e-maili
router.delete('/email-logs/clear', protect, adminProtect, async (req, res) => {
  try {
    await EmailLog.destroy({ where: {}, truncate: true });
    await AuditLog.create({
      user_id: req.user.id,
      action: 'CLEAR_EMAIL_LOGS',
      details: 'Wyczyszczono historię wysyłki wiadomości e-mail'
    });
    res.json({ message: 'Historia wiadomości e-mail została wyczyszczona' });
  } catch (error) {
    res.status(500).json({ message: 'Błąd czyszczenia historii', error: error.message });
  }
});

// ============================================================================================
// KONFIGURACJA I TESTER POCZTY MICROSOFT 365 (EXCHANGE ONLINE / GRAPH API) — DASHBOARD + GWARANCJE
// ============================================================================================
router.get('/microsoft-mail/config', protect, adminProtect, async (req, res) => {
  try {
    const [dashboardCfg, warrantyCfg, inquiriesCfg] = await Promise.all([
      getMicrosoftConfig({}, 'dashboard'),
      getMicrosoftConfig({}, 'warranty'),
      getMicrosoftConfig({}, 'inquiries')
    ]);
    res.json({
      ...dashboardCfg,
      mailProvider: (process.env.MAIL_PROVIDER || 'graph').toLowerCase(),
      dashboard: dashboardCfg,
      warranty: warrantyCfg,
      inquiries: inquiriesCfg
    });
  } catch (error) {
    res.status(500).json({ message: 'Błąd odczytu konfiguracji Microsoft 365', error: error.message });
  }
});

router.post('/microsoft-mail/save-config', protect, adminProtect, async (req, res) => {
  try {
    const { target = 'dashboard', tenantId, clientId, clientSecret, mailbox } = req.body || {};
    const mode = target === 'warranty' ? 'warranty' : target === 'inquiries' ? 'inquiries' : 'dashboard';
    const prefix = mode === 'warranty' ? 'ms_warranty_' : mode === 'inquiries' ? 'ms_inquiries_' : 'ms_';
    const modeLabel = mode === 'warranty' ? 'Gwarancje' : mode === 'inquiries' ? 'Zapytania ofertowe' : 'Dashboard';
    const pairs = [
      [`${prefix}tenant_id`, tenantId],
      [`${prefix}client_id`, clientId],
      [`${prefix}client_secret`, mode === 'inquiries' && clientSecret ? encryptStringGCM(String(clientSecret).trim()) : clientSecret],
      [`${prefix}mailbox`, mailbox]
    ];
    for (const [key, val] of pairs) {
      if (val !== undefined && String(val).trim() !== '') {
        const [setting, created] = await SystemSetting.findOrCreate({
          where: { key },
          defaults: { value: String(val).trim() }
        });
        if (!created) {
          setting.value = String(val).trim();
          await setting.save();
        }
      }
    }

    await AuditLog.create({
      user_id: req.user.id,
      action: 'UPDATE_MS_GRAPH_CONFIG',
      details: `Zaktualizowano parametry Microsoft 365 Exchange (${modeLabel}, skrzynka: ${mailbox || '-'})`
    }).catch(() => { });

    const updated = await getMicrosoftConfig({}, mode);
    res.json({
      message: `Zapisano konfigurację Microsoft 365 dla modułu ${modeLabel}`,
      config: updated
    });
  } catch (error) {
    res.status(500).json({ message: 'Błąd zapisu konfiguracji Microsoft 365: ' + error.message });
  }
});

router.post('/microsoft-mail/test-token', protect, adminProtect, async (req, res) => {
  try {
    const { target = 'dashboard', tenantId, clientId, clientSecret, mailbox } = req.body || {};
    const result = await acquireMicrosoftGraphToken(
      { tenantId, clientId, clientSecret, mailbox },
      target,
      { forceRefresh: true }
    );
    const label =
      result.config.target === 'warranty'
        ? 'Gwarancje'
        : result.config.target === 'inquiries'
          ? 'Zapytania ofertowe'
          : 'Dashboard';
    res.json({
      success: true,
      target: result.config.target,
      message: `Pomyślnie uzyskano token OAuth2 z Microsoft Entra ID (${label})!`,
      expiresIn: result.expiresIn,
      grantedRoles: result.grantedRoles,
      mailbox: result.config.mailbox
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

router.post('/microsoft-mail/send-test', protect, adminProtect, async (req, res) => {
  try {
    const { target = 'dashboard', to, subject, message, tenantId, clientId, clientSecret, mailbox } = req.body || {};
    const result = await sendMicrosoftGraphTestEmail({
      to,
      subject,
      message,
      target,
      configOverrides: { tenantId, clientId, clientSecret, mailbox }
    });
    res.json({
      success: true,
      target: result.target,
      mailbox: result.mailbox,
      message: `Wysłano testowy e-mail ze skrzynki ${result.mailbox} (Microsoft Exchange / Graph API) na adres: ${result.recipient}`,
      warning: result.isInternalDomainWarning,
      grantedRoles: result.grantedRoles
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

router.post('/microsoft-mail/test-inbox', protect, adminProtect, async (req, res) => {
  try {
    const { target = 'dashboard', tenantId, clientId, clientSecret, mailbox } = req.body || {};
    const result = await fetchMicrosoftGraphInboxSample({ tenantId, clientId, clientSecret, mailbox }, target);
    res.json({
      success: true,
      target: result.target,
      mailbox: result.mailbox,
      message: `Pobrano ${result.messages.length} ostatnich wiadomości ze skrzynki ${result.mailbox} (Graph API).`,
      grantedRoles: result.grantedRoles,
      messages: result.messages
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

export default router;
