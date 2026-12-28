import https from 'https';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';
import sequelizeMain from '../config/dbMain.js';

dotenv.config();

const DEFAULT_WARRANTY_MS = {
  tenantId: process.env.MICROSOFT_TENANT_ID || '',
  clientId: process.env.MICROSOFT_CLIENT_ID || '',
  clientSecret: process.env.MICROSOFT_CLIENT_SECRET || '',
  mailbox: process.env.MICROSOFT_MAILBOX || process.env.IMAP_USER || process.env.SMTP_USER || ''
};

const tokenCache = new Map();
const graphUidToMsgId = new Map();

export const isWarrantyGraphProvider = () => (process.env.MAIL_PROVIDER || 'graph').toLowerCase() !== 'smtp';

const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || '').trim());

/**
 * Pobiera konfigurację Microsoft 365 dla modułu Gwarancji z bazy głównej (SystemSetting)
 * z fallbackiem do warranty-backend/.env.
 */
export const getWarrantyMicrosoftConfig = async () => {
  const saved = {};
  try {
    const [rows] = await sequelizeMain.query(
      "SELECT `key`, `value` FROM `system_settings` WHERE `key` IN ('ms_tenant_id','ms_client_id','ms_client_secret','ms_mailbox','ms_warranty_tenant_id','ms_warranty_client_id','ms_warranty_client_secret','ms_warranty_mailbox')"
    );
    for (const r of rows || []) {
      if (r.value && String(r.value).trim()) {
        saved[r.key] = String(r.value).trim();
      }
    }
  } catch {}

  const pickSecret = (dbWarranty, envVal) => {
    if (dbWarranty && !isUuid(dbWarranty)) return dbWarranty;
    return envVal;
  };

  return {
    tenantId: (saved.ms_warranty_tenant_id || DEFAULT_WARRANTY_MS.tenantId || saved.ms_tenant_id).trim(),
    clientId: (saved.ms_warranty_client_id || DEFAULT_WARRANTY_MS.clientId).trim(),
    clientSecret: pickSecret(saved.ms_warranty_client_secret, DEFAULT_WARRANTY_MS.clientSecret).trim(),
    mailbox: (saved.ms_warranty_mailbox || DEFAULT_WARRANTY_MS.mailbox).trim()
  };
};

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
        timeout: 20000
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
          resolve({ status: res.statusCode, headers: res.headers, raw, data: json });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Przekroczono czas oczekiwania na odpowiedź Microsoft Graph (20s).'));
    });

    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });

export const acquireWarrantyGraphToken = async ({ forceRefresh = false } = {}) => {
  const cfg = await getWarrantyMicrosoftConfig();
  if (!cfg.tenantId || !cfg.clientId || !cfg.clientSecret) {
    throw new Error('Brak konfiguracji Microsoft 365 (TENANT_ID / CLIENT_ID / CLIENT_SECRET) dla modułu Gwarancji.');
  }

  const cacheKey = `${cfg.tenantId}:${cfg.clientId}:${crypto.createHash('sha256').update(cfg.clientSecret).digest('hex').slice(0, 12)}`;
  const cached = tokenCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now() + 120000) {
    return { accessToken: cached.accessToken, grantedRoles: cached.grantedRoles, config: cfg };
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
    throw new Error(`Błąd autoryzacji Microsoft Entra (${errCode}): ${errDesc}`);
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

  return { accessToken: res.data.access_token, grantedRoles, config: cfg };
};

export const sendWarrantyGraphEmail = async ({ to, subject, html, text = '', attachments = [] }) => {
  const recipientsRaw = Array.isArray(to) ? to : String(to || '').split(/[;,]/);
  const toRecipients = recipientsRaw
    .map((addr) => String(addr || '').trim())
    .filter(Boolean)
    .map((address) => ({ emailAddress: { address } }));

  if (toRecipients.length === 0) {
    throw new Error('Brak adresu odbiorcy e-mail.');
  }

  const { accessToken, grantedRoles, config } = await acquireWarrantyGraphToken();

  const graphAttachments = [];
  for (const att of attachments || []) {
    try {
      let buf = null;
      if (att.content) {
        buf = Buffer.isBuffer(att.content) ? att.content : Buffer.from(att.content);
      } else {
        const filePath = att.path || att.file_path;
        if (filePath && fs.existsSync(filePath)) {
          buf = fs.readFileSync(filePath);
        }
      }
      if (!buf) continue;
      const name = att.filename || att.original_name || att.name || 'zalacznik.bin';
      graphAttachments.push({
        '@odata.type': '#microsoft.graph.fileAttachment',
        name,
        contentType: att.contentType || att.mime_type || 'application/octet-stream',
        contentBytes: buf.toString('base64')
      });
    } catch (e) {
      console.warn('[Warranty Graph] Pominięto załącznik:', e.message);
    }
  }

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
    const code = res.data?.error?.code || `HTTP_${res.status}`;
    const msg = res.data?.error?.message || res.raw || 'Nieznany błąd Graph API';
    throw new Error(`Microsoft Graph sendMail (${code}): ${msg}. Skrzynka: ${config.mailbox}. Role: [${grantedRoles.join(', ')}]`);
  }

  return {
    messageId: `ms-graph-gw-${crypto.randomUUID()}`,
    from: config.mailbox
  };
};

const stripHtmlTags = (html = '') =>
  String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

export const toGraphUid = (graphMessageId) => {
  const hash = crypto.createHash('sha256').update(String(graphMessageId)).digest('hex').slice(0, 24);
  const uid = `graph_${hash}`;
  graphUidToMsgId.set(uid, String(graphMessageId));
  return uid;
};

const fetchMessageAttachments = async (accessToken, mailbox, graphMessageId) => {
  const attUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(mailbox)}/messages/${encodeURIComponent(graphMessageId)}/attachments`;
  const res = await httpsRequestJson(attUrl, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' }
  });
  if (res.status < 200 || res.status >= 300) return [];

  const list = [];
  for (const a of res.data?.value || []) {
    if (a['@odata.type'] === '#microsoft.graph.fileAttachment' && a.contentBytes) {
      const buffer = Buffer.from(a.contentBytes, 'base64');
      list.push({
        filename: a.name || 'zalacznik.bin',
        mimeType: a.contentType || 'application/octet-stream',
        size: buffer.length,
        buffer
      });
    }
  }
  return list;
};

const mapGraphMessageToParsed = async (m, accessToken, mailbox, includeAttachments = true) => {
  const fromName = m.from?.emailAddress?.name || '';
  const fromAddr = m.from?.emailAddress?.address || '';
  const fromFormatted = fromName && fromAddr && fromName.toLowerCase() !== fromAddr.toLowerCase()
    ? `${fromName} <${fromAddr}>`
    : (fromAddr || fromName);

  const toList = (m.toRecipients || [])
    .map((r) => r.emailAddress?.address)
    .filter(Boolean)
    .join(', ');

  const isHtml = (m.body?.contentType || '').toLowerCase() === 'html';
  const htmlBody = isHtml ? (m.body?.content || '') : '';
  const textBody = isHtml ? stripHtmlTags(htmlBody) : (m.body?.content || m.bodyPreview || '');

  const attachments = (includeAttachments && m.hasAttachments)
    ? await fetchMessageAttachments(accessToken, mailbox, m.id)
    : [];

  return {
    uid: toGraphUid(m.id),
    graphId: m.id,
    seen: Boolean(m.isRead),
    parsed: {
      subject: m.subject || '',
      from: fromFormatted,
      fromEmail: fromAddr,
      to: toList,
      date: m.receivedDateTime ? new Date(m.receivedDateTime) : new Date(),
      messageId: m.internetMessageId || m.id,
      textBody,
      htmlBody,
      attachments
    }
  };
};

export const fetchWarrantyGraphInboxMessages = async ({ limit = 25, includeAttachments = true } = {}) => {
  const { accessToken, config } = await acquireWarrantyGraphToken();

  const folderUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(config.mailbox)}/mailFolders/inbox?$select=totalItemCount,unreadItemCount`;
  const listUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(
    config.mailbox
  )}/mailFolders/inbox/messages?$top=${Math.min(Math.max(Number(limit) || 25, 1), 100)}&$select=id,internetMessageId,subject,from,toRecipients,receivedDateTime,isRead,hasAttachments,body,bodyPreview&$orderby=receivedDateTime%20desc`;

  const [folderRes, listRes] = await Promise.all([
    httpsRequestJson(folderUrl, { method: 'GET', headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' } }),
    httpsRequestJson(listUrl, { method: 'GET', headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' } })
  ]);

  if (listRes.status < 200 || listRes.status >= 300) {
    const code = listRes.data?.error?.code || `HTTP_${listRes.status}`;
    const msg = listRes.data?.error?.message || listRes.raw || 'Nieznany błąd Graph API';
    throw new Error(`Microsoft Graph Inbox (${code}): ${msg} (skrzynka: ${config.mailbox})`);
  }

  const totalInBox = Number(folderRes.data?.totalItemCount ?? (listRes.data?.value?.length || 0));
  const unseenMessages = Number(folderRes.data?.unreadItemCount ?? 0);

  const items = [];
  for (const m of listRes.data?.value || []) {
    items.push(await mapGraphMessageToParsed(m, accessToken, config.mailbox, includeAttachments));
  }

  return {
    mailbox: config.mailbox,
    totalInBox,
    unseenMessages,
    items
  };
};

export const fetchWarrantyGraphMessageByUid = async (uid) => {
  const { accessToken, config } = await acquireWarrantyGraphToken();
  const knownGraphId = graphUidToMsgId.get(String(uid));

  if (knownGraphId) {
    const msgUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(config.mailbox)}/messages/${encodeURIComponent(
      knownGraphId
    )}?$select=id,internetMessageId,subject,from,toRecipients,receivedDateTime,isRead,hasAttachments,body,bodyPreview`;
    const res = await httpsRequestJson(msgUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' }
    });
    if (res.status >= 200 && res.status < 300 && res.data?.id) {
      return await mapGraphMessageToParsed(res.data, accessToken, config.mailbox, true);
    }
  }

  // Fallback: przeskanuj ostatnie 60 wiadomości w Inbox i dopasuj po uid
  const batch = await fetchWarrantyGraphInboxMessages({ limit: 60, includeAttachments: false });
  const match = batch.items.find((it) => it.uid === String(uid) || it.graphId === String(uid));
  if (!match) return null;

  if (match.parsed.attachments.length === 0) {
    const fullUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(config.mailbox)}/messages/${encodeURIComponent(
      match.graphId
    )}?$select=id,internetMessageId,subject,from,toRecipients,receivedDateTime,isRead,hasAttachments,body,bodyPreview`;
    const res = await httpsRequestJson(fullUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' }
    });
    if (res.status >= 200 && res.status < 300 && res.data?.id) {
      return await mapGraphMessageToParsed(res.data, accessToken, config.mailbox, true);
    }
  }
  return match;
};

export const checkWarrantyGraphStatus = async () => {
  const cfg = await getWarrantyMicrosoftConfig();
  const status = {
    email: cfg.mailbox,
    provider: 'graph',
    smtp: { host: 'graph.microsoft.com', port: 443, ok: false, message: '' },
    imap: { host: 'graph.microsoft.com', port: 443, ok: false, totalMessages: 0, unseenMessages: 0, message: '' },
    pop3: { host: 'graph.microsoft.com', port: 443 }
  };

  try {
    const { accessToken, grantedRoles } = await acquireWarrantyGraphToken({ forceRefresh: true });
    const hasSend = grantedRoles.includes('Mail.Send');
    const hasRead = grantedRoles.includes('Mail.Read') || grantedRoles.includes('Mail.ReadWrite');

    const folderUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(cfg.mailbox)}/mailFolders/inbox?$select=totalItemCount,unreadItemCount`;
    const res = await httpsRequestJson(folderUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' }
    });

    if (res.status >= 200 && res.status < 300) {
      status.imap.ok = true;
      status.imap.totalMessages = Number(res.data?.totalItemCount || 0);
      status.imap.unseenMessages = Number(res.data?.unreadItemCount || 0);
      status.imap.message = `Microsoft Graph API (Exchange Online) — skrzynka ${cfg.mailbox} aktywna`;

      // Exchange Online RBAC for Applications nie dodaje ról do claimu JWT `roles`,
      // mimo że aplikacja ma nadane uprawnienia odczytu i wysyłki dla tej konkretnej skrzynki.
      status.smtp.ok = true;
      status.smtp.message = hasSend
        ? 'Microsoft Graph API (Exchange Online) — Mail.Send aktywne'
        : `Microsoft Graph API (Exchange Online RBAC) — aktywne dla ${cfg.mailbox}`;
    } else {
      status.imap.ok = false;
      const errCode = res.data?.error?.code || `HTTP_${res.status}`;
      const errMsg = res.data?.error?.message || res.raw || 'Błąd odczytu skrzynki';
      status.imap.message = `${errCode}: ${errMsg}${!hasRead ? ' (brak uprawnienia Mail.Read / Mail.ReadWrite)' : ''}`;

      status.smtp.ok = hasSend || grantedRoles.length > 0;
      status.smtp.message = hasSend
        ? 'Microsoft Graph API (Exchange Online) — Mail.Send aktywne'
        : `Token OAuth2 aktywny (role: ${grantedRoles.join(', ') || 'brak'})`;
    }
  } catch (e) {
    status.smtp.ok = false;
    status.smtp.message = e.message;
    status.imap.ok = false;
    status.imap.message = e.message;
  }

  return status;
};
