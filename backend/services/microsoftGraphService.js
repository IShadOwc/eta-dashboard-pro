import https from 'https';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import logger from '../utils/logger.js';
import EmailLog from '../models/EmailLog.js';
import SystemSetting from '../models/SystemSetting.js';
import { renderEmailTemplate } from './emailService.js';
import { decryptStringGCM } from '../utils/encryption.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Domyślne wartości Microsoft 365 (Entra ID / Exchange Online Graph API) — pobierane wyłącznie ze zmiennych środowiskowych (.env)
const DEFAULT_MS_CONFIG = {
  tenantId: process.env.MICROSOFT_TENANT_ID || '',
  clientId: process.env.MICROSOFT_CLIENT_ID || '',
  clientSecret: process.env.MICROSOFT_CLIENT_SECRET || '',
  mailbox: process.env.MICROSOFT_MAILBOX || '',
  warrantyTenantId: process.env.MICROSOFT_WARRANTY_TENANT_ID || '',
  warrantyClientId: process.env.MICROSOFT_WARRANTY_CLIENT_ID || '',
  warrantyClientSecret: process.env.MICROSOFT_WARRANTY_CLIENT_SECRET || '',
  warrantyMailbox: process.env.MICROSOFT_WARRANTY_MAILBOX || '',
  inquiriesTenantId: process.env.MICROSOFT_INQUIRIES_TENANT_ID || '',
  inquiriesClientId: process.env.MICROSOFT_INQUIRIES_CLIENT_ID || '',
  inquiriesClientSecret: process.env.MICROSOFT_INQUIRIES_CLIENT_SECRET || '',
  inquiriesMailbox: process.env.MICROSOFT_INQUIRIES_MAILBOX || ''
};

// Pamięć podręczna tokenów OAuth2 (klucz: tenantId:clientId)
const tokenCache = new Map();

/**
 * Pobiera aktualną konfigurację Microsoft Graph dla wybranego modułu ('dashboard', 'warranty' lub 'inquiries')
 * z tabeli SystemSetting lub fallback do .env / wartości domyślnych.
 */
export const getMicrosoftConfig = async (overrides = {}, target = 'dashboard') => {
  const mode = target === 'warranty' ? 'warranty' : target === 'inquiries' ? 'inquiries' : 'dashboard';
  const saved = {};
  try {
    const rows = await SystemSetting.findAll({
      where: {
        key: [
          'ms_tenant_id',
          'ms_client_id',
          'ms_client_secret',
          'ms_mailbox',
          'ms_warranty_tenant_id',
          'ms_warranty_client_id',
          'ms_warranty_client_secret',
          'ms_warranty_mailbox',
          'ms_inquiries_tenant_id',
          'ms_inquiries_client_id',
          'ms_inquiries_client_secret',
          'ms_inquiries_mailbox'
        ]
      }
    });
    rows.forEach((r) => {
      if (r.value && String(r.value).trim()) saved[r.key] = String(r.value).trim();
    });
  } catch {}

  // Jeśli w bazie został stary UUID Secret ID (błędny), ignorujemy go na rzecz poprawnego Value z .env
  const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || '').trim());
  const sanitizeSecret = (dbVal, envVal) => {
    if (dbVal && !isUuid(dbVal)) return dbVal;
    return envVal;
  };

  const baseTenant = saved.ms_tenant_id || DEFAULT_MS_CONFIG.tenantId;
  const baseClient = saved.ms_client_id || DEFAULT_MS_CONFIG.clientId;
  const baseSecret = sanitizeSecret(saved.ms_client_secret, DEFAULT_MS_CONFIG.clientSecret);
  const baseMailbox = saved.ms_mailbox || DEFAULT_MS_CONFIG.mailbox;

  if (mode === 'inquiries') {
    const tenantId = String(overrides.tenantId || saved.ms_inquiries_tenant_id || DEFAULT_MS_CONFIG.inquiriesTenantId || '').trim();
    const clientId = String(overrides.clientId || saved.ms_inquiries_client_id || DEFAULT_MS_CONFIG.inquiriesClientId || '').trim();
    const clientSecret = String(
      overrides.clientSecret ||
        decryptStringGCM(sanitizeSecret(saved.ms_inquiries_client_secret, DEFAULT_MS_CONFIG.inquiriesClientSecret)) ||
        ''
    ).trim();
    const mailbox = String(overrides.mailbox || saved.ms_inquiries_mailbox || DEFAULT_MS_CONFIG.inquiriesMailbox || '').trim();
    return {
      target: 'inquiries',
      tenantId,
      clientId,
      clientSecret,
      mailbox,
      configured: Boolean(tenantId && clientId && clientSecret && mailbox)
    };
  }

  if (mode === 'warranty') {
    return {
      target: 'warranty',
      tenantId: String(overrides.tenantId || saved.ms_warranty_tenant_id || DEFAULT_MS_CONFIG.warrantyTenantId).trim(),
      clientId: String(overrides.clientId || saved.ms_warranty_client_id || DEFAULT_MS_CONFIG.warrantyClientId).trim(),
      clientSecret: String(
        overrides.clientSecret ||
          sanitizeSecret(saved.ms_warranty_client_secret, DEFAULT_MS_CONFIG.warrantyClientSecret)
      ).trim(),
      mailbox: String(overrides.mailbox || saved.ms_warranty_mailbox || DEFAULT_MS_CONFIG.warrantyMailbox).trim()
    };
  }

  return {
    target: 'dashboard',
    tenantId: String(overrides.tenantId || baseTenant).trim(),
    clientId: String(overrides.clientId || baseClient).trim(),
    clientSecret: String(overrides.clientSecret || baseSecret).trim(),
    mailbox: String(overrides.mailbox || baseMailbox).trim()
  };
};

/**
 * Pomocniczy klient HTTPS (zero zewnętrznych zależności)
 */
const httpsRequestJson = (urlStr, { method = 'GET', headers = {}, body = null } = {}) =>
  new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const req = https.request(
      {
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname + url.search,
        method,
        headers,
        timeout: 15000
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = raw ? JSON.parse(raw) : null;
          } catch {}
          resolve({
            status: res.statusCode,
            headers: res.headers,
            raw,
            data: json
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Przekroczono czas oczekiwania na odpowiedź z serwerów Microsoft (15s).'));
    });

    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });

/**
 * Krok 1: Pobiera token OAuth2 Client Credentials z Microsoft Entra ID (z bezpiecznym cache)
 */
export const acquireMicrosoftGraphToken = async (configOverrides = {}, target = 'dashboard', { forceRefresh = false } = {}) => {
  const cfg = await getMicrosoftConfig(configOverrides, target);

  if (!cfg.tenantId || !cfg.clientId || !cfg.clientSecret) {
    throw new Error('Brak pełnej konfiguracji MICROSOFT_TENANT_ID, MICROSOFT_CLIENT_ID lub MICROSOFT_CLIENT_SECRET.');
  }

  const cacheKey = `${cfg.tenantId}:${cfg.clientId}:${crypto.createHash('sha256').update(cfg.clientSecret).digest('hex').slice(0, 12)}`;
  const cached = tokenCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now() + 120000) {
    return {
      accessToken: cached.accessToken,
      expiresIn: Math.round((cached.expiresAt - Date.now()) / 1000),
      grantedRoles: cached.grantedRoles,
      config: cfg
    };
  }

  const tokenUrl = `https://login.microsoftonline.com/${encodeURIComponent(cfg.tenantId)}/oauth2/v2.0/token`;
  const formBody = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    scope: 'https://graph.microsoft.com/.default',
    grant_type: 'client_credentials'
  }).toString();

  const res = await httpsRequestJson(tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(formBody)
    },
    body: formBody
  });

  if (res.status < 200 || res.status >= 300 || !res.data?.access_token) {
    const errCode = res.data?.error || 'oauth_error';
    const errDesc = res.data?.error_description || res.raw || `HTTP ${res.status}`;

    let hint = '';
    if (
      errDesc.includes('AADSTS7000215') ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cfg.clientSecret)
    ) {
      hint =
        ' UWAGA: Wygląda na to, że podany MICROSOFT_CLIENT_SECRET to "Secret ID" (identyfikator UUID), a Microsoft wymaga pola "Value" (Wartość klucza tajnego klienta z Azure App Registrations -> Certificates & secrets).';
    }

    throw new Error(`Błąd autoryzacji Microsoft Entra (${errCode}): ${errDesc}${hint}`);
  }

  let grantedRoles = [];
  try {
    const parts = res.data.access_token.split('.');
    if (parts.length === 3) {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      grantedRoles = payload.roles || [];
    }
  } catch {}

  const expiresIn = Number(res.data.expires_in) || 3599;
  tokenCache.set(cacheKey, {
    accessToken: res.data.access_token,
    expiresAt: Date.now() + expiresIn * 1000,
    grantedRoles
  });

  return {
    accessToken: res.data.access_token,
    expiresIn,
    grantedRoles,
    config: cfg
  };
};

/**
 * Konwertuje listę załączników (format nodemailer lub bufor) na format Microsoft Graph (#microsoft.graph.fileAttachment)
 */
const buildGraphAttachments = (attachments = []) => {
  const result = [];
  for (const att of attachments || []) {
    try {
      let buf = null;
      if (att.content) {
        buf = Buffer.isBuffer(att.content) ? att.content : Buffer.from(att.content, att.encoding || 'utf8');
      } else if (att.path && fs.existsSync(att.path)) {
        buf = fs.readFileSync(att.path);
      }
      if (!buf) continue;

      const name = att.filename || att.name || (att.path ? path.basename(att.path) : 'zalacznik.bin');
      const ext = path.extname(name).toLowerCase();
      const guessedMime =
        att.contentType ||
        (ext === '.png'
          ? 'image/png'
          : ext === '.jpg' || ext === '.jpeg'
          ? 'image/jpeg'
          : ext === '.pdf'
          ? 'application/pdf'
          : 'application/octet-stream');

      const item = {
        '@odata.type': '#microsoft.graph.fileAttachment',
        name,
        contentType: guessedMime,
        contentBytes: buf.toString('base64')
      };

      if (att.cid) {
        item.contentId = att.cid;
        item.isInline = true;
      }

      result.push(item);
    } catch (e) {
      logger.warn(`[Microsoft Graph] Pominięto załącznik (${att?.filename || att?.path}): ${e.message}`);
    }
  }
  return result;
};

/**
 * Produkcyjna wysyłka wiadomości e-mail przez Microsoft Graph API (/users/{mailbox}/sendMail)
 */
export const sendMicrosoftGraphEmail = async ({
  to,
  subject,
  html,
  text = '',
  attachments = [],
  target = 'dashboard',
  configOverrides = {},
  saveToSentItems = true
}) => {
  const recipientsRaw = Array.isArray(to) ? to : String(to || '').split(/[;,]/);
  const toRecipients = recipientsRaw
    .map((addr) => String(addr || '').trim())
    .filter(Boolean)
    .map((address) => ({ emailAddress: { address } }));

  if (toRecipients.length === 0) {
    throw new Error('Brak prawidłowego adresu odbiorcy e-mail.');
  }

  const { accessToken, grantedRoles, config } = await acquireMicrosoftGraphToken(configOverrides, target);
  const graphAttachments = buildGraphAttachments(attachments);

  const graphUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(config.mailbox)}/sendMail`;
  const payload = JSON.stringify({
    message: {
      subject: String(subject || '(Bez tematu)'),
      body: {
        contentType: html ? 'HTML' : 'Text',
        content: html || text || ''
      },
      toRecipients,
      ...(graphAttachments.length > 0 ? { attachments: graphAttachments } : {})
    },
    saveToSentItems
  });

  const res = await httpsRequestJson(graphUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload)
    },
    body: payload
  });

  if (res.status !== 202 && (res.status < 200 || res.status >= 300)) {
    const graphErrCode = res.data?.error?.code || `HTTP_${res.status}`;
    const graphErrMsg = res.data?.error?.message || res.raw || 'Nieznany błąd Graph API';
    throw new Error(
      `Błąd wysyłki Microsoft Graph (${graphErrCode}): ${graphErrMsg}. Skrzynka: ${config.mailbox}. Role w tokenie: [${grantedRoles.join(', ') || 'brak'}]`
    );
  }

  return {
    messageId: `ms-graph-${crypto.randomUUID()}`,
    mailbox: config.mailbox,
    grantedRoles
  };
};

/**
 * Krok 2 (Tester w Panelu Admina): Wysyła testową wiadomość przez Microsoft Graph REST API
 */
export const sendMicrosoftGraphTestEmail = async ({
  to,
  subject = 'Test poczty Microsoft 365 (Exchange / Graph API) - Dashboard ETA',
  message = '',
  target = 'dashboard',
  configOverrides = {}
}) => {
  if (!to || !String(to).trim()) {
    throw new Error('Podaj adres e-mail odbiorcy.');
  }

  const recipient = String(to).trim();
  const mode = target === 'warranty' ? 'warranty' : target === 'inquiries' ? 'inquiries' : 'dashboard';
  const cfg = await getMicrosoftConfig(configOverrides, mode);
  const trackingId = crypto.randomUUID();
  const appUrl = process.env.APP_URL || 'http://192.168.2.18:8000';
  const trackingUrl = `${appUrl}/api/public/email-track/${trackingId}.png`;
  const actionUrl = mode === 'warranty' ? `${appUrl}/warranty` : mode === 'inquiries' ? `${appUrl}/inquiries` : `${appUrl}/`;

  const moduleLabel = mode === 'warranty' ? 'ETA Gwarancje' : mode === 'inquiries' ? 'ETA Oferty' : 'Dashboard ETA';
  const defaultText =
    message && String(message).trim()
      ? String(message).trim()
      : `To jest testowa wiadomość wysłana przez Microsoft Exchange Online (Microsoft Graph API) dla modułu ${moduleLabel}.\n\nSkrzynka nadawcza: ${cfg.mailbox}\nTenant ID: ${cfg.tenantId}\nData testu: ${new Date().toLocaleString('pl-PL')}`;

  const htmlContent = renderEmailTemplate(subject, defaultText, actionUrl, 'system', trackingUrl, false);

  const logoCandidates = [
    path.resolve(__dirname, '../assets/ETA-logo-small.png'),
    path.resolve(__dirname, '../../ETA-logo-small.png'),
    path.resolve(__dirname, '../../ETA-logo.png')
  ];
  const logoPath = logoCandidates.find((p) => fs.existsSync(p));
  const attachments = logoPath
    ? [{ filename: 'ETA-logo-small.png', path: logoPath, contentType: 'image/png', cid: 'etalogo' }]
    : [];

  try {
    const sent = await sendMicrosoftGraphEmail({
      to: recipient,
      subject: `[${moduleLabel} - Exchange] ${subject}`,
      html: htmlContent,
      attachments,
      target: mode,
      configOverrides
    });

    await EmailLog.create({
      recipient_email: recipient,
      recipient_name: `Test Exchange (${moduleLabel})`,
      subject: `[MS Graph - ${moduleLabel}] ${subject}`,
      module: mode === 'warranty' ? 'warranty' : 'system',
      action_type: 'MS_GRAPH_TEST',
      status: 'SENT',
      message_id: sent.messageId,
      tracking_id: trackingId,
      sent_at: new Date()
    }).catch(() => {});

    logger.success(`[Microsoft Graph] Wysłano testowy e-mail (${mode}) z ${sent.mailbox} do ${recipient}`);

    return {
      success: true,
      target: mode,
      recipient,
      mailbox: sent.mailbox,
      grantedRoles: sent.grantedRoles,
      isInternalDomainWarning: null
    };
  } catch (err) {
    await EmailLog.create({
      recipient_email: recipient,
      recipient_name: `Test Exchange (${moduleLabel})`,
      subject: `[MS Graph - ${moduleLabel}] ${subject}`,
      module: mode === 'warranty' ? 'warranty' : 'system',
      action_type: 'MS_GRAPH_TEST',
      status: 'FAILED',
      error_message: err.message,
      tracking_id: trackingId,
      sent_at: new Date()
    }).catch(() => {});

    throw err;
  }
};

/**
 * Krok 3: Test odczytu wiadomości ze skrzynki odbiorczej przez Microsoft Graph API (zamiennik IMAP)
 */
export const fetchMicrosoftGraphInboxSample = async (configOverrides = {}, target = 'dashboard') => {
  const { accessToken, grantedRoles, config } = await acquireMicrosoftGraphToken(configOverrides, target);

  const graphUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(
    config.mailbox
  )}/mailFolders/inbox/messages?$top=5&$select=id,subject,from,receivedDateTime,isRead,bodyPreview&$orderby=receivedDateTime%20desc`;

  const res = await httpsRequestJson(graphUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json'
    }
  });

  if (res.status < 200 || res.status >= 300) {
    const graphErrCode = res.data?.error?.code || `HTTP_${res.status}`;
    const graphErrMsg = res.data?.error?.message || res.raw || 'Nieznany błąd Graph API';
    throw new Error(
      `Błąd odczytu skrzynki Microsoft Graph (${graphErrCode}): ${graphErrMsg}. Skrzynka: ${config.mailbox}. Nadane role w tokenie: [${grantedRoles.join(', ') || 'brak (wymagane Mail.Read)'}]`
    );
  }

  const messages = (res.data?.value || []).map((m) => ({
    id: m.id,
    subject: m.subject || '(Brak tematu)',
    from: m.from?.emailAddress?.address || m.from?.emailAddress?.name || 'Nieznany',
    receivedAt: m.receivedDateTime,
    isRead: !!m.isRead,
    preview: m.bodyPreview || ''
  }));

  return {
    success: true,
    target: config.target,
    mailbox: config.mailbox,
    grantedRoles,
    messages
  };
};

/**
 * Statystyki skrzynki Exchange Online dla ekranu Serwer (/api/server/mail-quota)
 */
export const getMicrosoftGraphMailboxSummary = async (target = 'dashboard', configOverrides = {}) => {
  const { accessToken, grantedRoles, config } = await acquireMicrosoftGraphToken(configOverrides, target);
  const folderUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(
    config.mailbox
  )}/mailFolders/inbox?$select=displayName,totalItemCount,unreadItemCount`;

  const res = await httpsRequestJson(folderUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json'
    }
  });

  if (res.status < 200 || res.status >= 300) {
    const graphErrCode = res.data?.error?.code || `HTTP_${res.status}`;
    const graphErrMsg = res.data?.error?.message || res.raw || 'Nieznany błąd Graph API';

    if (res.status === 401 || res.status === 403 || graphErrCode === 'ErrorAccessDenied') {
      const rolesInfo = grantedRoles.length > 0 ? grantedRoles.join(', ') : 'brak';
      logger.warn(
        `[Microsoft Graph] Brak uprawnień odczytu skrzynki ${config.mailbox} (${graphErrCode}). Role w tokenie: [${rolesInfo}]`
      );
      return {
        unavailable: true,
        email: config.mailbox,
        host: 'graph.microsoft.com',
        port: 443,
        protocol: 'Microsoft Graph (Exchange Online)',
        mailbox: 'Brak dostępu (Mail.Read)',
        quotaName: 'Exchange Online',
        usedKiB: 0,
        totalKiB: 0,
        usedBytes: 0,
        totalBytes: 0,
        freeBytes: 0,
        percentage: 0,
        grantedRoles,
        status: 'UNAVAILABLE',
        reason: `Brak uprawnień Microsoft Graph (wymagane Application Permission: Mail.Read + Admin Consent w Entra ID). Nadane role w tokenie: [${rolesInfo}].`,
        updatedAt: new Date().toISOString()
      };
    }

    throw new Error(`Błąd odczytu statusu skrzynki Exchange (${graphErrCode}): ${graphErrMsg}`);
  }

  const totalItems = Number(res.data?.totalItemCount || 0);
  const unreadItems = Number(res.data?.unreadItemCount || 0);
  // Standardowy limit skrzynki Exchange Online (50 GB)
  const totalBytes = 50 * 1024 * 1024 * 1024;
  // Szacunkowa zajętość na podstawie liczby wiadomości, jeśli Graph nie zwraca dokładnego rozmiaru
  const estimatedUsedBytes = totalItems * 120 * 1024;
  const freeBytes = Math.max(0, totalBytes - estimatedUsedBytes);
  const percentage = Math.min(100, Math.round((estimatedUsedBytes / totalBytes) * 1000) / 10);

  return {
    email: config.mailbox,
    host: 'graph.microsoft.com',
    port: 443,
    protocol: 'Microsoft Graph (Exchange Online)',
    mailbox: `${res.data?.displayName || 'Inbox'} (${totalItems} wiad., ${unreadItems} nieprzecz.)`,
    quotaName: 'Exchange Online 50 GB',
    usedKiB: Math.round(estimatedUsedBytes / 1024),
    totalKiB: Math.round(totalBytes / 1024),
    usedBytes: estimatedUsedBytes,
    totalBytes,
    freeBytes,
    percentage,
    totalMessages: totalItems,
    unseenMessages: unreadItems,
    grantedRoles,
    status: 'OK',
    updatedAt: new Date().toISOString()
  };
};

/**
 * Pobiera wiadomości ze wskazanego folderu skrzynki ('inbox' lub 'sentitems') dla modułu Zapytań Ofertowych
 */
export const fetchMicrosoftGraphFolderMessages = async ({
  target = 'inquiries',
  folder = 'inbox',
  top = 50,
  sinceIso = null,
  configOverrides = {}
} = {}) => {
  const { accessToken, grantedRoles, config } = await acquireMicrosoftGraphToken(configOverrides, target);
  if (!config.mailbox) {
    throw new Error('Brak skonfigurowanego adresu skrzynki pocztowej.');
  }

  const selectFields = [
    'id',
    'conversationId',
    'internetMessageId',
    'subject',
    'body',
    'bodyPreview',
    'from',
    'toRecipients',
    'ccRecipients',
    'receivedDateTime',
    'sentDateTime',
    'hasAttachments',
    'isRead',
    'internetMessageHeaders'
  ].join(',');

  const params = new URLSearchParams({
    $top: String(Math.min(100, Math.max(1, Number(top) || 50))),
    $select: selectFields,
    $orderby: 'receivedDateTime desc'
  });

  if (sinceIso) {
    params.set('$filter', `receivedDateTime ge ${sinceIso}`);
  }

  const folderName = folder === 'sentitems' ? 'sentitems' : 'inbox';
  const graphUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(
    config.mailbox
  )}/mailFolders/${folderName}/messages?${params.toString()}`;

  const res = await httpsRequestJson(graphUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json'
    }
  });

  if (res.status < 200 || res.status >= 300) {
    const graphErrCode = res.data?.error?.code || `HTTP_${res.status}`;
    const graphErrMsg = res.data?.error?.message || res.raw || 'Nieznany błąd Graph API';
    throw new Error(`Błąd odczytu folderu ${folderName} (${graphErrCode}): ${graphErrMsg}`);
  }

  return {
    mailbox: config.mailbox,
    grantedRoles,
    messages: res.data?.value || []
  };
};

/**
 * Pobiera wszystkie załączniki konkretnej wiadomości z Microsoft Graph API
 */
export const fetchMicrosoftGraphMessageAttachments = async ({
  messageId,
  target = 'inquiries',
  configOverrides = {}
}) => {
  const { accessToken, config } = await acquireMicrosoftGraphToken(configOverrides, target);
  const graphUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(
    config.mailbox
  )}/messages/${encodeURIComponent(messageId)}/attachments`;

  const res = await httpsRequestJson(graphUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json'
    }
  });

  if (res.status < 200 || res.status >= 300) {
    const graphErrCode = res.data?.error?.code || `HTTP_${res.status}`;
    const graphErrMsg = res.data?.error?.message || res.raw || 'Nieznany błąd Graph API';
    throw new Error(`Błąd pobierania załączników (${graphErrCode}): ${graphErrMsg}`);
  }

  return (res.data?.value || []).filter((att) => att['@odata.type'] === '#microsoft.graph.fileAttachment' || att.contentBytes);
};

/**
 * Wysyła odpowiedź lub nową wiadomość dla modułu Zapytań Ofertowych z pełnym wsparciem CC, Reply-To i załączników
 */
export const sendInquiryGraphEmail = async ({
  to,
  cc = [],
  replyTo = null,
  subject,
  html,
  text = '',
  attachments = [],
  replyToGraphMessageId = null,
  fromMailboxOverride = null,
  target = 'inquiries',
  configOverrides = {}
}) => {
  const parseList = (list) => {
    const arr = Array.isArray(list) ? list : String(list || '').split(/[;,]/);
    return arr
      .map((a) => String(a || '').trim())
      .filter(Boolean)
      .map((address) => ({ emailAddress: { address } }));
  };

  const toRecipients = parseList(to);
  const ccRecipients = parseList(cc);
  const replyToRecipients = replyTo ? parseList(replyTo) : [];

  if (toRecipients.length === 0) {
    throw new Error('Brak prawidłowego adresu odbiorcy e-mail.');
  }

  const { accessToken, grantedRoles, config } = await acquireMicrosoftGraphToken(configOverrides, target);
  const effectiveMailbox = fromMailboxOverride || config.mailbox;
  if (!effectiveMailbox) {
    throw new Error('Skrzynka ofertowa nie jest jeszcze skonfigurowana.');
  }

  const graphAttachments = buildGraphAttachments(attachments);

  // Jeśli odpowiadamy na istniejącą wiadomość z Graph i nie zmieniamy skrzynki nadawczej,
  // używamy createReply + aktualizacja + send, aby Exchange zachował natywny conversationId!
  if (replyToGraphMessageId && !fromMailboxOverride) {
    const createReplyUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(
      effectiveMailbox
    )}/messages/${encodeURIComponent(replyToGraphMessageId)}/createReply`;

    const draftRes = await httpsRequestJson(createReplyUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Content-Length': 2
      },
      body: '{}'
    });

    if (draftRes.status >= 200 && draftRes.status < 300 && draftRes.data?.id) {
      const draftId = draftRes.data.id;
      const patchPayload = JSON.stringify({
        subject: String(subject || draftRes.data.subject || '(Bez tematu)'),
        body: {
          contentType: html ? 'HTML' : 'Text',
          content: html || text || ''
        },
        toRecipients,
        ...(ccRecipients.length > 0 ? { ccRecipients } : {}),
        ...(replyToRecipients.length > 0 ? { replyTo: replyToRecipients } : {})
      });

      const patchUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(
        effectiveMailbox
      )}/messages/${encodeURIComponent(draftId)}`;

      await httpsRequestJson(patchUrl, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(patchPayload)
        },
        body: patchPayload
      });

      for (const att of graphAttachments) {
        const attBody = JSON.stringify(att);
        await httpsRequestJson(`${patchUrl}/attachments`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(attBody)
          },
          body: attBody
        });
      }

      const sendRes = await httpsRequestJson(`${patchUrl}/send`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Length': 0
        }
      });

      if (sendRes.status === 202 || (sendRes.status >= 200 && sendRes.status < 300)) {
        return {
          messageId: draftId,
          conversationId: draftRes.data.conversationId || null,
          mailbox: effectiveMailbox,
          grantedRoles
        };
      }
    }
  }

  // Fallback lub nowa wiadomość (albo wysyłka z konta użytkownika jeśli nadano uprawnienia)
  const graphUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(effectiveMailbox)}/sendMail`;
  const payload = JSON.stringify({
    message: {
      subject: String(subject || '(Bez tematu)'),
      body: {
        contentType: html ? 'HTML' : 'Text',
        content: html || text || ''
      },
      toRecipients,
      ...(ccRecipients.length > 0 ? { ccRecipients } : {}),
      ...(replyToRecipients.length > 0 ? { replyTo: replyToRecipients } : {}),
      ...(graphAttachments.length > 0 ? { attachments: graphAttachments } : {})
    },
    saveToSentItems: true
  });

  const res = await httpsRequestJson(graphUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload)
    },
    body: payload
  });

  if (res.status !== 202 && (res.status < 200 || res.status >= 300)) {
    const graphErrCode = res.data?.error?.code || `HTTP_${res.status}`;
    const graphErrMsg = res.data?.error?.message || res.raw || 'Nieznany błąd Graph API';
    throw new Error(
      `Błąd wysyłki Microsoft Graph (${graphErrCode}): ${graphErrMsg}. Skrzynka: ${effectiveMailbox}.`
    );
  }

  return {
    messageId: `ms-graph-${crypto.randomUUID()}`,
    conversationId: null,
    mailbox: effectiveMailbox,
    grantedRoles
  };
};
