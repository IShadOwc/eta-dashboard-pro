import express from 'express';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { Op } from 'sequelize';
import User from '../models/User.js';
import SystemSetting from '../models/SystemSetting.js';
import LoginHistory from '../models/LoginHistory.js';
import AuditLog from '../models/AuditLog.js';
import { protect, ensureDashboardAuthColumns } from '../middleware/authMiddleware.js';
import logger from '../utils/logger.js';
import { getIO } from '../utils/socket.js';
import { syncUserToRcp, findUserInRcp } from '../services/rcpSyncService.js';
import { sendDirectEmail } from '../services/emailService.js';
import {
  getJwtSecret,
  setAuthCookie,
  clearAuthCookie,
  setTrusted2faCookie,
  hasValidTrusted2faCookie,
  getTrusted2faExpiry,
  getClientIp,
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

import { getVisibleUsersForModule } from '../utils/moduleUsersHelper.js';

const router = express.Router();
const JWT_SECRET = getJwtSecret();

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minut

// Pamięć podręczna jednorazowych kodów resetu hasła (ważne 15 minut)
const passwordResetStore = new Map();

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Zbyt wiele prób logowania z tego adresu IP. Odczekaj 15 minut.',
  keyPrefix: 'dash_login'
});

const resetRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: 'Zbyt wiele żądań resetu hasła. Spróbuj ponownie za 15 minut.',
  keyPrefix: 'pwd_reset'
});

const isBcryptHash = (str) => typeof str === 'string' && /^\$2[aby]\$\d{2}\$/.test(str);

/**
 * Bezpieczne porównanie hasła: jeśli w bazie znajduje się jeszcze stary (niezahaszowany) wpis po migracji,
 * jednorazowo migruje go w locie do bcrypt i zapisuje w bazie (poprzez bezpieczne User.update).
 */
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
      await User.update({ password_hash: upgradedHash }, { where: { id: userRecord.id } }).catch(() => {});
    }
    return true;
  }
  return false;
};

const recordLoginAttempt = async (req, userId, usernameAttempted, status) => {
  try {
    await LoginHistory.create({
      user_id: userId || null,
      username_attempted: String(usernameAttempted || '').slice(0, 100),
      status,
      ip_address: getClientIp(req),
      user_agent: req.headers['user-agent'] || 'Unknown'
    });
  } catch (err) {
    logger.error('Błąd zapisu historii logowania: ' + err.message);
  }
};

const issueSessionResponse = async (req, res, user, passwordWarning = false) => {
  await User.update(
    {
      last_login: new Date(),
      failed_login_attempts: 0,
      locked_until: null
    },
    { where: { id: user.id } }
  ).catch(() => {});

  await recordLoginAttempt(req, user.id, user.username, 'SUCCESS');

  const tokenVersion = user.token_version || 0;
  const token = jwt.sign(
    { id: user.id, username: user.username, full_name: user.full_name, tv: tokenVersion },
    JWT_SECRET,
    { expiresIn: '12h' }
  );

  // Ciasteczko HttpOnly umożliwia bezpieczne ładowanie obrazków i plików z /uploads bez publicznego dostępu
  setAuthCookie(req, res, 'eta_token', token, 12 * 60 * 60 * 1000);

  let isMaintenanceMode = false;
  try {
    const setting = await SystemSetting.findOne({ where: { key: 'maintenance_mode' } });
    if (setting && setting.value === 'true') {
      isMaintenanceMode = true;
    }
  } catch {}

  const trustedUntil = user.two_factor_enabled ? getTrusted2faExpiry(req, user, JWT_SECRET) : null;

  logger.success(`Użytkownik zalogowany: ${user.username}`);
  return res.json({
    id: user.id,
    username: user.username,
    full_name: user.full_name,
    email: user.email,
    is_admin: user.is_admin,
    two_factor_enabled: !!user.two_factor_enabled,
    two_factor_recommended: !user.two_factor_enabled,
    two_factor_required_for_admin: !!(user.is_admin && !user.two_factor_enabled),
    two_factor_trusted_until: trustedUntil,
    password_policy_warning: !!passwordWarning,
    is_maintenance_mode: isMaintenanceMode,
    permissions: user.permissions,
    preferences: user.preferences,
    token
  });
};

// Logowanie użytkownika
router.post('/login', loginRateLimiter, async (req, res) => {
  await ensureDashboardAuthColumns();
  const { username, password, totp_code } = req.body || {};

  if (!username || !password) {
    return res.status(400).json({ message: 'Podaj login i hasło.' });
  }

  try {
    let user = await User.findOne({ where: { username } });

    if (user && user.locked_until && new Date(user.locked_until) > new Date()) {
      const minutesLeft = Math.ceil((new Date(user.locked_until) - new Date()) / 60000);
      await recordLoginAttempt(req, user.id, username, 'LOCKED_OUT');
      return res.status(423).json({
        message: `Konto zostało tymczasowo zablokowane ze względów bezpieczeństwa po ${MAX_FAILED_ATTEMPTS} nieudanych próbach. Spróbuj ponownie za ${minutesLeft} min.`
      });
    }

    let passwordMatch = false;
    if (user) {
      passwordMatch = await verifyAndUpgradePassword(password, user);
    }

    // Jeśli brak użytkownika lub hasło niezgodne, sprawdź bazę RCP (wspólne konto)
    if (!user || !passwordMatch) {
      const rcpUser = await findUserInRcp(username);
      if (rcpUser) {
        let rcpMatch = false;
        if (isBcryptHash(rcpUser.password_hash)) {
          rcpMatch = await bcrypt.compare(password, rcpUser.password_hash).catch(() => false);
        } else if (password === rcpUser.password_hash) {
          rcpUser.password_hash = await bcrypt.hash(password, 10);
          rcpMatch = true;
        }

        if (rcpMatch) {
          if (!user) {
            user = await User.create({
              username: rcpUser.username,
              password_hash: rcpUser.password_hash,
              full_name: rcpUser.full_name,
              email: rcpUser.email || null,
              is_admin: rcpUser.role === 'admin',
              is_chat_enabled: true,
              two_factor_enabled: !!rcpUser.two_factor_enabled,
              two_factor_secret: rcpUser.two_factor_secret || null,
              permissions: {},
              preferences: rcpUser.preferences
                ? typeof rcpUser.preferences === 'string'
                  ? JSON.parse(rcpUser.preferences)
                  : rcpUser.preferences
                : {}
            });
            logger.info(`[Dashboard Auth] Zaimportowano i zsynchronizowano konto '${username}' z RCP.`);
          } else {
            await User.update(
              {
                password_hash: rcpUser.password_hash,
                ...(rcpUser.full_name ? { full_name: rcpUser.full_name } : {}),
                ...(rcpUser.email ? { email: rcpUser.email } : {})
              },
              { where: { id: user.id } }
            ).catch(() => {});
          }
          passwordMatch = true;
        }
      }
    }

    if (!user || !passwordMatch) {
      if (user) {
        const nextAttempts = (user.failed_login_attempts || 0) + 1;
        if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
          const lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
          await User.update(
            { failed_login_attempts: nextAttempts, locked_until: lockedUntil },
            { where: { id: user.id } }
          ).catch(() => {});
          await recordLoginAttempt(req, user.id, username, 'FAILED_LOCKOUT');
          await AuditLog.create({
            user_id: user.id,
            action: 'ACCOUNT_LOCKOUT',
            details: `Konto '${username}' zostało zablokowane na 15 min po ${MAX_FAILED_ATTEMPTS} nieudanych próbach logowania z IP ${getClientIp(req)}`
          }).catch(() => {});
          return res.status(423).json({
            message: `Konto zostało zablokowane na 15 minut po ${MAX_FAILED_ATTEMPTS} nieudanych próbach logowania.`
          });
        }
        await User.update({ failed_login_attempts: nextAttempts }, { where: { id: user.id } }).catch(() => {});
      }

      await recordLoginAttempt(req, user?.id || null, username, 'FAILED_PASSWORD');
      logger.warn(`Nieudana próba logowania dla: ${username} (IP: ${getClientIp(req)})`);
      return res.status(401).json({ message: 'Nieprawidłowy login lub hasło.' });
    }

    const passwordWarning = !validatePasswordStrength(password, !!user.is_admin).valid;

    // Obsługa dwuskładnikowego uwierzytelniania (2FA TOTP - Microsoft / Google Authenticator)
    if (user.two_factor_enabled && user.two_factor_secret) {
      const isTrustedBrowser = hasValidTrusted2faCookie(req, user, JWT_SECRET);
      if (!isTrustedBrowser) {
        const decryptedSecret = decryptTotpSecret(user.two_factor_secret);
        if (totp_code) {
          const validCode = verifyTotpCode(decryptedSecret, totp_code);
          if (!validCode) {
            await recordLoginAttempt(req, user.id, username, 'FAILED_2FA');
            return res.status(401).json({ message: 'Nieprawidłowy kod weryfikacyjny 2FA z aplikacji Authenticator.' });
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
            message: 'Wprowadź 6-cyfrowy kod z aplikacji Microsoft / Google Authenticator.'
          });
        }
      }
    }

    return await issueSessionResponse(req, res, user, passwordWarning);
  } catch (error) {
    logger.error('Błąd logowania: ' + error.message);
    res.status(500).json({ message: 'Błąd serwera' });
  }
});

// Weryfikacja kodu 2FA po pierwszym kroku logowania
router.post('/verify-2fa', loginRateLimiter, async (req, res) => {
  const { temp_token, totp_code } = req.body || {};
  if (!temp_token || !totp_code) {
    return res.status(400).json({ message: 'Wymagany token tymczasowy oraz 6-cyfrowy kod 2FA.' });
  }

  try {
    const decoded = jwt.verify(temp_token, JWT_SECRET);
    if (decoded.purpose !== '2fa_challenge') {
      return res.status(400).json({ message: 'Nieprawidłowy token weryfikacji 2FA.' });
    }

    const user = await User.findByPk(decoded.id);
    if (!user || !user.two_factor_enabled || !user.two_factor_secret) {
      return res.status(401).json({ message: 'Nie można zweryfikować 2FA dla tego konta.' });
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
      await recordLoginAttempt(req, user.id, user.username, 'FAILED_2FA');
      return res.status(401).json({ message: 'Nieprawidłowy lub wygasły 6-cyfrowy kod Authenticator.' });
    }

    setTrusted2faCookie(req, res, user, JWT_SECRET);
    return await issueSessionResponse(req, res, user, !!decoded.pwWarn);
  } catch (error) {
    return res.status(401).json({ message: 'Sesja weryfikacji 2FA wygasła. Zaloguj się ponownie.' });
  }
});

// ============================================================================================
// ZAPOMNIAŁEŚ HASŁA? (Wyszukanie konta po adresie e-mail lub loginie i wysyłka 6-cyfrowego kodu)
// ============================================================================================
router.post('/forgot-password', resetRateLimiter, async (req, res) => {
  await ensureDashboardAuthColumns();
  const rawIdentifier = String(req.body?.identifier || req.body?.email || '').trim();
  if (!rawIdentifier) {
    return res.status(400).json({ message: 'Podaj swój adres e-mail lub nazwę użytkownika.' });
  }

  try {
    let user = await User.findOne({
      where: {
        [Op.or]: [{ email: rawIdentifier }, { username: rawIdentifier }]
      }
    });

    if (!user) {
      const rcpUser = await findUserInRcp(rawIdentifier);
      if (rcpUser && rcpUser.email) {
        user = await User.create({
          username: rcpUser.username,
          password_hash: rcpUser.password_hash || (await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10)),
          full_name: rcpUser.full_name || '',
          email: rcpUser.email,
          is_admin: rcpUser.role === 'admin',
          is_chat_enabled: true,
          permissions: {},
          preferences: {}
        });
      }
    }

    if (!user || !user.email) {
      return res.status(400).json({
        message: 'Nie znaleziono konta z przypisanym adresem e-mail. Skontaktuj się z administratorem systemu, aby zresetować hasło.'
      });
    }

    const resetCode = String(crypto.randomInt(100000, 999999));
    const codeHash = crypto.createHash('sha256').update(resetCode).digest('hex');
    const expiresAt = Date.now() + 15 * 60 * 1000; // 15 minut

    passwordResetStore.set(user.id, {
      codeHash,
      expiresAt,
      attempts: 0
    });

    const maskedEmail = user.email.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => `${a}${'*'.repeat(Math.max(2, b.length))}${c}`);

    const emailSent = await sendDirectEmail(
      user.email,
      'Kod odzyskiwania hasła - Platforma ETA',
      `Witaj ${user.full_name || user.username}!\n\nOtrzymaliśmy prośbę o zresetowanie hasła do Twojego konta (${user.username}) w Platformie ETA (Dashboard / RCP / Gwarancje).\n\nTwój jednorazowy 6-cyfrowy kod autoryzacyjny to:\n\n${resetCode}\n\nKod jest ważny przez 15 minut. Jeśli to nie Ty wysłałeś prośbę, zignoruj tę wiadomość.`,
      null,
      '/login',
      'system',
      user.full_name || user.username
    );

    if (!emailSent) {
      return res.status(500).json({
        message: 'Nie udało się wysłać wiadomości e-mail z kodem. Sprawdź konfigurację serwera SMTP lub skontaktuj się z administratorem.'
      });
    }

    await AuditLog.create({
      user_id: user.id,
      action: 'PASSWORD_RESET_REQUEST',
      details: `Wysłano kod resetu hasła na adres ${maskedEmail} (IP: ${getClientIp(req)})`
    }).catch(() => {});

    return res.json({
      success: true,
      masked_email: maskedEmail,
      message: `Wysłaliśmy 6-cyfrowy kod odzyskiwania hasła na adres ${maskedEmail}.`
    });
  } catch (error) {
    logger.error('Błąd forgot-password: ' + error.message);
    return res.status(500).json({ message: 'Błąd serwera podczas wysyłania kodu odzyskiwania.' });
  }
});

router.post('/reset-password', resetRateLimiter, async (req, res) => {
  await ensureDashboardAuthColumns();
  const { identifier, code, new_password } = req.body || {};
  const cleanId = String(identifier || '').trim();
  const cleanCode = String(code || '').replace(/\s+/g, '');

  if (!cleanId || !cleanCode || !new_password) {
    return res.status(400).json({ message: 'Podaj login/e-mail, 6-cyfrowy kod z wiadomości oraz nowe hasło.' });
  }

  try {
    const user = await User.findOne({
      where: {
        [Op.or]: [{ email: cleanId }, { username: cleanId }]
      }
    });

    if (!user) {
      return res.status(400).json({ message: 'Nieprawidłowe dane lub wygasły kod odzyskiwania.' });
    }

    const entry = passwordResetStore.get(user.id);
    if (!entry || Date.now() > entry.expiresAt) {
      passwordResetStore.delete(user.id);
      return res.status(400).json({ message: 'Kod odzyskiwania wygasł lub nie został wygenerowany. Wyślij prośbę ponownie.' });
    }

    entry.attempts += 1;
    if (entry.attempts > 5) {
      passwordResetStore.delete(user.id);
      return res.status(400).json({ message: 'Przekroczono limit prób wpisania kodu. Wygeneruj nowy kod.' });
    }

    const incomingHash = crypto.createHash('sha256').update(cleanCode).digest('hex');
    if (incomingHash !== entry.codeHash) {
      return res.status(400).json({ message: 'Wprowadzony 6-cyfrowy kod jest nieprawidłowy.' });
    }

    const pwdCheck = validatePasswordStrength(new_password, !!user.is_admin);
    if (!pwdCheck.valid) {
      return res.status(400).json({ message: pwdCheck.message });
    }

    const newHash = await bcrypt.hash(new_password, 10);
    const nextTokenVersion = (user.token_version || 0) + 1;

    await User.update(
      {
        password_hash: newHash,
        token_version: nextTokenVersion,
        failed_login_attempts: 0,
        locked_until: null
      },
      { where: { id: user.id } }
    );

    passwordResetStore.delete(user.id);

    await syncUserToRcp({
      username: user.username,
      password_hash: newHash,
      token_version: nextTokenVersion
    }).catch(() => {});

    await AuditLog.create({
      user_id: user.id,
      action: 'PASSWORD_RESET_COMPLETED',
      details: `Użytkownik '${user.username}' zresetował hasło kodem e-mail (IP: ${getClientIp(req)})`
    }).catch(() => {});

    return res.json({
      success: true,
      message: 'Hasło zostało pomyślnie zmienione! Możesz się teraz zalogować.'
    });
  } catch (error) {
    logger.error('Błąd reset-password: ' + error.message);
    return res.status(500).json({ message: 'Błąd serwera podczas zmiany hasła.' });
  }
});

// Wylogowanie (czyszczenie ciasteczek HttpOnly)
router.post('/logout', (req, res) => {
  clearAuthCookie(req, res, 'eta_token');
  clearAuthCookie(req, res, 'eta_rcp_token');
  res.json({ message: 'Wylogowano pomyślnie' });
});

// Konfiguracja 2FA - Krok 1: Wygeneruj sekret i URI dla kodu QR
router.post('/2fa/setup', protect, async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id);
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
  } catch (err) {
    res.status(500).json({ message: 'Błąd generowania klucza 2FA.' });
  }
});

// Konfiguracja 2FA - Krok 2: Potwierdź kodem z aplikacji i aktywuj 2FA
router.post('/2fa/enable', protect, async (req, res) => {
  const { secret, code } = req.body || {};
  if (!secret || !code) {
    return res.status(400).json({ message: 'Podaj wygenerowany sekret oraz 6-cyfrowy kod z aplikacji Authenticator.' });
  }

  try {
    const isValid = verifyTotpCode(secret, code);
    if (!isValid) {
      return res.status(400).json({ message: 'Nieprawidłowy kod weryfikacyjny. Upewnij się, że czas w telefonie jest zsynchronizowany.' });
    }

    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ message: 'Nie znaleziono użytkownika.' });

    const encrypted = encryptTotpSecret(secret);
    await User.update(
      { two_factor_secret: encrypted, two_factor_enabled: true },
      { where: { id: user.id } }
    );

    await syncUserToRcp({
      username: user.username,
      two_factor_enabled: true,
      two_factor_secret: encrypted
    });

    await AuditLog.create({
      user_id: user.id,
      action: 'ENABLE_2FA',
      details: `Użytkownik '${user.username}' włączył weryfikację dwuskładnikową (2FA Authenticator)`
    }).catch(() => {});

    setTrusted2faCookie(req, res, user, JWT_SECRET);

    res.json({
      message: 'Weryfikacja dwuskładnikowa (2FA) została pomyślnie aktywowana!',
      two_factor_enabled: true
    });
  } catch (err) {
    res.status(500).json({ message: 'Błąd podczas aktywacji 2FA.' });
  }
});

// Wyłączenie 2FA przez użytkownika (wymaga podania aktualnego hasła lub kodu 2FA)
router.post('/2fa/disable', protect, async (req, res) => {
  const { current_password, code } = req.body || {};
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ message: 'Nie znaleziono użytkownika.' });

    let authorized = false;
    if (current_password) {
      authorized = await bcrypt.compare(current_password, user.password_hash).catch(() => false);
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
    });

    await AuditLog.create({
      user_id: user.id,
      action: 'DISABLE_2FA',
      details: `Użytkownik '${user.username}' wyłączył weryfikację dwuskładnikową (2FA)`
    }).catch(() => {});

    res.json({
      message: 'Weryfikacja dwuskładnikowa (2FA) została wyłączona.',
      two_factor_enabled: false
    });
  } catch (err) {
    res.status(500).json({ message: 'Błąd podczas wyłączania 2FA.' });
  }
});

// Pobranie obecnego użytkownika
router.get('/me', protect, async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id, {
      attributes: { exclude: ['password_hash', 'two_factor_secret', 'is_executive'] }
    });

    if (user) {
      let isMaintenanceMode = false;
      try {
        const setting = await SystemSetting.findOne({ where: { key: 'maintenance_mode' } });
        if (setting && setting.value === 'true') {
          isMaintenanceMode = true;
        }
      } catch {}

      const userJSON = user.toJSON();
      userJSON.is_maintenance_mode = isMaintenanceMode;
      userJSON.two_factor_enabled = !!user.two_factor_enabled;
      userJSON.two_factor_recommended = !user.two_factor_enabled;
      userJSON.two_factor_required_for_admin = !!(user.is_admin && !user.two_factor_enabled);
      userJSON.two_factor_trusted_until = user.two_factor_enabled
        ? getTrusted2faExpiry(req, user, JWT_SECRET)
        : null;

      res.json(userJSON);
    } else {
      res.status(404).json({ message: 'User not found' });
    }
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Edycja obecnego użytkownika (Mój Profil)
router.put('/me', protect, async (req, res) => {
  try {
    const { full_name, email, preferences, current_password, new_password, totp_code } = req.body;
    const user = await User.findByPk(req.user.id);

    if (!user) {
      return res.status(404).json({ message: 'Nie znaleziono użytkownika' });
    }

    if (full_name !== undefined) {
      user.full_name = full_name;
    }

    if (email !== undefined) {
      user.email = email === '' ? null : email;
    }

    if (preferences !== undefined) {
      user.preferences = typeof preferences === 'string' ? JSON.parse(preferences) : preferences;
    }

    if (new_password) {
      if (!current_password) {
        return res.status(400).json({ message: 'Podaj obecne hasło, aby ustawić nowe.' });
      }
      const isMatch = await verifyAndUpgradePassword(current_password, user);
      if (!isMatch) {
        return res.status(400).json({ message: 'Obecne hasło jest nieprawidłowe' });
      }
      const pwdCheck = validatePasswordStrength(new_password, !!user.is_admin);
      if (!pwdCheck.valid) {
        return res.status(400).json({ message: pwdCheck.message });
      }

      // Wymóg 2FA dla Administratora przy zmianie hasła
      if (user.is_admin) {
        if (!user.two_factor_enabled || !user.two_factor_secret) {
          return res.status(403).json({
            message: 'Konta Administratora wymagają aktywnego 2FA (Authenticator) do zmiany hasła. Aktywuj 2FA w sekcji poniżej, a następnie zmień hasło.'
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

      await AuditLog.create({
        user_id: user.id,
        action: 'CHANGE_PASSWORD',
        details: `Użytkownik '${user.username}' zmienił swoje hasło`
      }).catch(() => {});
    }

    await user.save();

    try {
      await syncUserToRcp({
        username: user.username,
        password_hash: user.password_hash,
        full_name: user.full_name,
        email: user.email,
        preferences: user.preferences,
        role: user.is_admin ? 'admin' : 'user',
        token_version: user.token_version
      });
    } catch (syncErr) {
      logger.warn(`[Sync Error Dashboard -> RCP] ${syncErr.message}`);
    }

    const io = getIO();
    if (io) {
      io.emit('user_updated', {
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        preferences: user.preferences
      });
    }

    let freshToken = undefined;
    if (new_password) {
      freshToken = jwt.sign(
        { id: user.id, username: user.username, full_name: user.full_name, tv: user.token_version || 0 },
        JWT_SECRET,
        { expiresIn: '12h' }
      );
      setAuthCookie(req, res, 'eta_token', freshToken, 12 * 60 * 60 * 1000);
    }

    res.json({
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      email: user.email,
      two_factor_enabled: !!user.two_factor_enabled,
      preferences: user.preferences,
      ...(freshToken ? { token: freshToken } : {})
    });
  } catch (error) {
    logger.error('Błąd aktualizacji profilu: ' + error.message);
    res.status(500).json({ message: 'Błąd podczas aktualizacji profilu' });
  }
});

// Pobranie listy wszystkich użytkowników (np. serwisanci)
router.get('/users', protect, async (req, res) => {
  try {
    const users = await getVisibleUsersForModule(req.query?.module || '');
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania listy użytkowników' });
  }
});

export default router;
