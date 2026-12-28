import express from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import sequelize from '../config/db.js';
import RCPUser from '../models/User.js';
import { protect, ensureRcpAuthColumns } from '../middleware/authMiddleware.js';
import { syncUserToDashboard, findUserInDashboard } from '../services/userSyncService.js';
import {
  getJwtSecret,
  setAuthCookie,
  clearAuthCookie,
  setTrusted2faCookie,
  hasValidTrusted2faCookie,
  createRateLimiter,
  validatePasswordStrength
} from '../utils/security.js';
import {
  generateTotpSecret,
  verifyTotpCode,
  buildOtpAuthUri,
  encryptTotpSecret,
  decryptTotpSecret
} from '../utils/totp.js';

const router = express.Router();
const JWT_SECRET = getJwtSecret();

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Zbyt wiele prób logowania do RCP. Odczekaj 15 minut.',
  keyPrefix: 'rcp_login'
});

const isBcryptHash = (str) => typeof str === 'string' && /^\$2[aby]\$\d{2}\$/.test(str);

const safeParseJson = (val, fallback = {}) => {
  if (!val) return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
};

const verifyAndUpgradePassword = async (plainPassword, userRecord) => {
  if (!userRecord || !userRecord.password_hash) return false;
  if (isBcryptHash(userRecord.password_hash)) {
    try {
      return await bcrypt.compare(plainPassword, userRecord.password_hash);
    } catch {
      return false;
    }
  }
  if (plainPassword === userRecord.password_hash) {
    const upgradedHash = await bcrypt.hash(plainPassword, 10);
    userRecord.password_hash = upgradedHash;
    if (userRecord.id) {
      await RCPUser.update({ password_hash: upgradedHash }, { where: { id: userRecord.id } }).catch(() => {});
    }
    return true;
  }
  return false;
};

const issueRcpSessionResponse = async (req, res, user, passwordWarning = false) => {
  // Bezpieczny zapis tylko licznika nieudanych prób (bez walidacji całego modelu JSON/email)
  await RCPUser.update(
    { failed_login_attempts: 0, locked_until: null },
    { where: { id: user.id } }
  ).catch(() => {});

  const tokenVersion = user.token_version || 0;
  const token = jwt.sign(
    { id: user.id, username: user.username, role: user.role, full_name: user.full_name, tv: tokenVersion },
    JWT_SECRET,
    { expiresIn: '12h' }
  );

  setAuthCookie(req, res, 'eta_rcp_token', token, 12 * 60 * 60 * 1000);

  return res.json({
    id: user.id,
    username: user.username,
    full_name: user.full_name,
    role: user.role,
    email: user.email,
    max_hours_per_day: user.max_hours_per_day,
    is_admin: user.role === 'admin',
    two_factor_enabled: !!user.two_factor_enabled,
    two_factor_recommended: !user.two_factor_enabled,
    two_factor_required_for_admin: !!(user.role === 'admin' && !user.two_factor_enabled),
    password_policy_warning: !!passwordWarning,
    permissions: safeParseJson(user.permissions, {}),
    preferences: safeParseJson(user.preferences, {}),
    token
  });
};

// POST /api/rcp/auth/login
router.post('/login', loginRateLimiter, async (req, res) => {
  await ensureRcpAuthColumns();
  const { username, password, totp_code } = req.body || {};

  if (!username || !password) {
    return res.status(400).json({ message: 'Podaj login i hasło.' });
  }

  try {
    let user = null;
    try {
      user = await RCPUser.findOne({ where: { username } });
    } catch {
      const [rows] = await sequelize.query('SELECT * FROM users WHERE username = ? LIMIT 1', {
        replacements: [username]
      });
      user = rows?.[0] || null;
    }

    if (user && user.locked_until && new Date(user.locked_until) > new Date()) {
      const minutesLeft = Math.ceil((new Date(user.locked_until) - new Date()) / 60000);
      return res.status(423).json({
        message: `Konto zostało tymczasowo zablokowane po ${MAX_FAILED_ATTEMPTS} nieudanych próbach. Spróbuj ponownie za ${minutesLeft} min.`
      });
    }

    let passwordMatch = false;
    if (user) {
      passwordMatch = await verifyAndUpgradePassword(password, user);
    }

    // Sprawdź bazę Dashboard (wspólne konto)
    if (!user || !passwordMatch) {
      const dashUser = await findUserInDashboard(username);
      if (dashUser) {
        let dashPasswordMatch = false;
        if (isBcryptHash(dashUser.password_hash)) {
          dashPasswordMatch = await bcrypt.compare(password, dashUser.password_hash).catch(() => false);
        } else if (password === dashUser.password_hash) {
          dashUser.password_hash = await bcrypt.hash(password, 10);
          dashPasswordMatch = true;
        }

        if (dashPasswordMatch) {
          if (!user) {
            user = await RCPUser.create({
              username: dashUser.username,
              password_hash: dashUser.password_hash,
              full_name: dashUser.full_name,
              email: dashUser.email || null,
              role: dashUser.is_admin ? 'admin' : 'user',
              two_factor_enabled: !!dashUser.two_factor_enabled,
              two_factor_secret: dashUser.two_factor_secret || null,
              permissions: safeParseJson(dashUser.permissions, {}),
              max_hours_per_day: 8,
              holiday_hours: 0,
              is_active: 1,
              preferences: safeParseJson(dashUser.preferences, {})
            });
          } else {
            await RCPUser.update(
              {
                password_hash: dashUser.password_hash,
                ...(dashUser.full_name ? { full_name: dashUser.full_name } : {}),
                ...(dashUser.email !== undefined ? { email: dashUser.email || null } : {}),
                ...(dashUser.two_factor_enabled !== undefined
                  ? {
                      two_factor_enabled: !!dashUser.two_factor_enabled,
                      two_factor_secret: dashUser.two_factor_secret || null
                    }
                  : {}),
                ...(dashUser.permissions ? { permissions: safeParseJson(dashUser.permissions, {}) } : {})
              },
              { where: { id: user.id } }
            ).catch(() => {});
          }
          passwordMatch = true;
        }
      }
    }

    if (!user || !passwordMatch) {
      if (user && user.id) {
        const nextAttempts = (user.failed_login_attempts || 0) + 1;
        await RCPUser.update(
          {
            failed_login_attempts: nextAttempts,
            ...(nextAttempts >= MAX_FAILED_ATTEMPTS ? { locked_until: new Date(Date.now() + LOCKOUT_DURATION_MS) } : {})
          },
          { where: { id: user.id } }
        ).catch(() => {});
      }
      return res.status(401).json({ message: 'Nieprawidłowy login lub hasło.' });
    }

    if (user.is_active === 0 || user.is_active === false) {
      return res.status(403).json({ message: 'Konto użytkownika jest nieaktywne.' });
    }

    const passwordWarning = !validatePasswordStrength(password, user.role === 'admin').valid;

    // Weryfikacja 2FA TOTP
    if (user.two_factor_enabled && user.two_factor_secret) {
      const isTrustedBrowser = hasValidTrusted2faCookie(req, user, JWT_SECRET);
      if (!isTrustedBrowser) {
        const decryptedSecret = decryptTotpSecret(user.two_factor_secret);
        if (totp_code) {
          if (!verifyTotpCode(decryptedSecret, totp_code)) {
            return res.status(401).json({ message: 'Nieprawidłowy kod weryfikacyjny 2FA.' });
          }
          setTrusted2faCookie(req, res, user, JWT_SECRET);
        } else {
          const tempToken = jwt.sign(
            { id: user.id, username: user.username, purpose: '2fa_challenge', pwWarn: passwordWarning },
            JWT_SECRET,
            { expiresIn: '5m' }
          );
          return res.json({
            requires_2fa: true,
            temp_token: tempToken,
            message: 'Wprowadź 6-cyfrowy kod z aplikacji Authenticator.'
          });
        }
      }
    }

    return await issueRcpSessionResponse(req, res, user, passwordWarning);
  } catch (error) {
    console.error('Błąd logowania RCP:', error);
    res.status(500).json({ message: 'Błąd serwera: ' + error.message });
  }
});

// POST /api/rcp/auth/verify-2fa
router.post('/verify-2fa', loginRateLimiter, async (req, res) => {
  await ensureRcpAuthColumns();
  const { temp_token, totp_code } = req.body || {};
  if (!temp_token || !totp_code) {
    return res.status(400).json({ message: 'Wymagany token tymczasowy oraz 6-cyfrowy kod 2FA.' });
  }

  try {
    const decoded = jwt.verify(temp_token, JWT_SECRET);
    if (decoded.purpose !== '2fa_challenge') {
      return res.status(400).json({ message: 'Nieprawidłowy token weryfikacji 2FA.' });
    }

    const user = await RCPUser.findByPk(decoded.id);
    if (!user || !user.two_factor_enabled || !user.two_factor_secret) {
      return res.status(401).json({ message: 'Nie można zweryfikować 2FA dla tego konta.' });
    }

    const valid = verifyTotpCode(decryptTotpSecret(user.two_factor_secret), totp_code);
    if (!valid) {
      const nextAttempts = (user.failed_login_attempts || 0) + 1;
      await RCPUser.update(
        {
          failed_login_attempts: nextAttempts,
          ...(nextAttempts >= MAX_FAILED_ATTEMPTS ? { locked_until: new Date(Date.now() + LOCKOUT_DURATION_MS) } : {})
        },
        { where: { id: user.id } }
      ).catch(() => {});
      return res.status(401).json({ message: 'Nieprawidłowy lub wygasły 6-cyfrowy kod Authenticator.' });
    }

    setTrusted2faCookie(req, res, user, JWT_SECRET);
    return await issueRcpSessionResponse(req, res, user, !!decoded.pwWarn);
  } catch {
    return res.status(401).json({ message: 'Sesja weryfikacji 2FA wygasła. Zaloguj się ponownie.' });
  }
});

// POST /api/rcp/auth/logout
router.post('/logout', (req, res) => {
  clearAuthCookie(req, res, 'eta_rcp_token');
  res.json({ message: 'Wylogowano z RCP' });
});

// Konfiguracja 2FA w RCP - Krok 1: Wygeneruj sekret i URI dla kodu QR
router.post('/2fa/setup', protect, async (req, res) => {
  try {
    const user = await RCPUser.findByPk(req.user.id);
    if (!user) return res.status(404).json({ message: 'Nie znaleziono użytkownika.' });

    const secret = generateTotpSecret();
    const otpauthUrl = buildOtpAuthUri({
      secret,
      username: user.username,
      issuer: 'Dashboard ETA'
    });

    res.json({
      secret,
      otpauth_url: otpauthUrl,
      two_factor_enabled: !!user.two_factor_enabled
    });
  } catch {
    res.status(500).json({ message: 'Błąd generowania klucza 2FA.' });
  }
});

// Konfiguracja 2FA w RCP - Krok 2: Weryfikacja i włączenie
router.post('/2fa/enable', protect, async (req, res) => {
  const { secret, code } = req.body || {};
  if (!secret || !code) {
    return res.status(400).json({ message: 'Podaj wygenerowany sekret oraz 6-cyfrowy kod z aplikacji Authenticator.' });
  }
  try {
    if (!verifyTotpCode(secret, code)) {
      return res.status(400).json({ message: 'Nieprawidłowy kod weryfikacyjny.' });
    }
    const user = await RCPUser.findByPk(req.user.id);
    if (!user) return res.status(404).json({ message: 'Nie znaleziono użytkownika.' });

    const encrypted = encryptTotpSecret(secret);
    await RCPUser.update(
      { two_factor_secret: encrypted, two_factor_enabled: true },
      { where: { id: user.id } }
    );

    await syncUserToDashboard({
      username: user.username,
      two_factor_enabled: true,
      two_factor_secret: encrypted
    }).catch(() => {});

    res.json({
      message: 'Weryfikacja dwuskładnikowa (2FA) została pomyślnie aktywowana!',
      two_factor_enabled: true
    });
  } catch {
    res.status(500).json({ message: 'Błąd podczas aktywacji 2FA.' });
  }
});

// Wyłączenie 2FA w RCP
router.post('/2fa/disable', protect, async (req, res) => {
  const { current_password, code } = req.body || {};
  try {
    const user = await RCPUser.findByPk(req.user.id);
    if (!user) return res.status(404).json({ message: 'Nie znaleziono użytkownika.' });

    let authorized = false;
    if (current_password) {
      authorized = await verifyAndUpgradePassword(current_password, user);
    }
    if (!authorized && code && user.two_factor_secret) {
      authorized = verifyTotpCode(decryptTotpSecret(user.two_factor_secret), code);
    }
    if (!authorized) {
      return res.status(400).json({ message: 'Podaj prawidłowe obecne hasło lub kod 2FA.' });
    }

    await RCPUser.update(
      { two_factor_enabled: false, two_factor_secret: null },
      { where: { id: user.id } }
    );

    await syncUserToDashboard({
      username: user.username,
      two_factor_enabled: false,
      two_factor_secret: null
    }).catch(() => {});

    res.json({
      message: 'Weryfikacja dwuskładnikowa (2FA) została wyłączona.',
      two_factor_enabled: false
    });
  } catch {
    res.status(500).json({ message: 'Błąd podczas wyłączania 2FA.' });
  }
});

// GET /api/rcp/auth/me
router.get('/me', protect, async (req, res) => {
  try {
    const user = await RCPUser.findByPk(req.user.id, {
      attributes: { exclude: ['password_hash', 'two_factor_secret'] }
    });

    if (!user) return res.status(404).json({ message: 'Użytkownik nie znaleziony' });

    res.json({
      ...user.toJSON(),
      is_admin: user.role === 'admin',
      two_factor_enabled: !!user.two_factor_enabled,
      two_factor_recommended: !user.two_factor_enabled,
      two_factor_required_for_admin: !!(user.role === 'admin' && !user.two_factor_enabled)
    });
  } catch {
    res.status(401).json({ message: 'Nieprawidłowy token' });
  }
});

// PUT /api/rcp/auth/me
router.put('/me', protect, async (req, res) => {
  try {
    const user = await RCPUser.findByPk(req.user.id);
    if (!user) return res.status(404).json({ message: 'Użytkownik nie znaleziony' });

    const { full_name, email, current_password, new_password, preferences, totp_code } = req.body;

    if (full_name) user.full_name = full_name;

    if (email !== undefined) {
      user.email = email === '' ? null : email;
    }

    if (preferences !== undefined) user.preferences = preferences;

    if (new_password) {
      if (!current_password) {
        return res.status(400).json({ message: 'Podaj obecne hasło, aby zmienić na nowe' });
      }

      const passwordMatch = await verifyAndUpgradePassword(current_password, user);
      if (!passwordMatch) {
        return res.status(400).json({ message: 'Obecne hasło jest nieprawidłowe' });
      }

      const pwdCheck = validatePasswordStrength(new_password, user.role === 'admin');
      if (!pwdCheck.valid) {
        return res.status(400).json({ message: pwdCheck.message });
      }

      // Wymóg 2FA dla Administratora przy zmianie hasła
      if (user.role === 'admin') {
        if (!user.two_factor_enabled || !user.two_factor_secret) {
          return res.status(403).json({
            message: 'Konta Administratora wymagają aktywnego 2FA (Authenticator) do zmiany hasła. Aktywuj 2FA w Ustawieniach Dashboardu, a następnie zmień hasło.'
          });
        }
        const cleanTotp = String(totp_code || '').replace(/\s+/g, '');
        if (!cleanTotp || !verifyTotpCode(decryptTotpSecret(user.two_factor_secret), cleanTotp)) {
          return res.status(401).json({
            message: 'Nieprawidłowy lub brakujący 6-cyfrowy kod 2FA z aplikacji Authenticator.'
          });
        }
      }

      user.password_hash = await bcrypt.hash(new_password, 10);
      user.token_version = (user.token_version || 0) + 1;
    }

    await user.save();

    try {
      await syncUserToDashboard({
        username: user.username,
        password_hash: user.password_hash,
        full_name: user.full_name,
        email: user.email,
        preferences: user.preferences,
        role: user.role,
        token_version: user.token_version
      });
    } catch (syncErr) {
      console.warn('[RCP -> Dashboard Sync Error]', syncErr.message);
    }

    let freshToken = undefined;
    if (new_password) {
      freshToken = jwt.sign(
        { id: user.id, username: user.username, role: user.role, full_name: user.full_name, tv: user.token_version || 0 },
        JWT_SECRET,
        { expiresIn: '12h' }
      );
      setAuthCookie(req, res, 'eta_rcp_token', freshToken, 12 * 60 * 60 * 1000);
    }

    const updatedUser = await RCPUser.findByPk(user.id, {
      attributes: { exclude: ['password_hash', 'two_factor_secret'] }
    });

    res.json({
      ...updatedUser.toJSON(),
      is_admin: user.role === 'admin',
      ...(freshToken ? { token: freshToken } : {})
    });
  } catch (error) {
    console.error('Błąd aktualizacji profilu RCP:', error);
    res.status(500).json({ message: 'Błąd serwera' });
  }
});

export default router;
