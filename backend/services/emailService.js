import nodemailer from 'nodemailer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import logger from '../utils/logger.js';
import User from '../models/User.js';
import EmailLog from '../models/EmailLog.js';
import { sendMicrosoftGraphEmail } from './microsoftGraphService.js';

dotenv.config();

const isGraphMailProvider = () => (process.env.MAIL_PROVIDER || 'graph').toLowerCase() !== 'smtp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Konfiguracja transportera SMTP
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.iq.pl',
  port: parseInt(process.env.SMTP_PORT, 10) || 465,
  secure: process.env.SMTP_SECURE !== 'false', // true dla 465 (SSL)
  auth: {
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
  },
  tls: {
    rejectUnauthorized: false
  }
});

// Mapowanie modułów na przyjazne nazwy i kolory tagów (z ciepłymi pomarańczowymi akcentami ETA)
const MODULE_CONFIG = {
  documents: { label: 'Dokumenty', color: '#f97316', bg: 'rgba(249, 115, 22, 0.15)', border: 'rgba(249, 115, 22, 0.35)' },
  issues: { label: 'Usterki', color: '#fb7185', bg: 'rgba(244, 63, 94, 0.15)', border: 'rgba(244, 63, 94, 0.35)' },
  software: { label: 'Oprogramowanie', color: '#fb923c', bg: 'rgba(251, 146, 60, 0.15)', border: 'rgba(251, 146, 60, 0.35)' },
  chat: { label: 'Czat', color: '#fdba74', bg: 'rgba(253, 186, 116, 0.15)', border: 'rgba(253, 186, 116, 0.35)' },
  orders: { label: 'Zamówienia', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.15)', border: 'rgba(245, 158, 11, 0.35)' },
  products: { label: 'Produkty', color: '#ea580c', bg: 'rgba(234, 88, 12, 0.15)', border: 'rgba(234, 88, 12, 0.35)' },
  tests: { label: 'Testy (QA)', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.15)', border: 'rgba(56, 189, 248, 0.35)' },
  calendar: { label: 'Kalendarz', color: '#facc15', bg: 'rgba(250, 204, 21, 0.15)', border: 'rgba(250, 204, 21, 0.35)' },
  system: { label: 'Powiadomienie', color: '#f97316', bg: 'rgba(249, 115, 22, 0.15)', border: 'rgba(249, 115, 22, 0.35)' }
};

/**
 * Szablon HTML dla powiadomień mailowych w stylistyce ETA ORANGE (pomarańczowy motyw)
 */
export const renderEmailTemplate = (subject, text, actionUrl = null, moduleName = 'system', trackingUrl = null, isHtml = false) => {
  const mod = MODULE_CONFIG[moduleName] || MODULE_CONFIG.system;
  const now = new Date().toLocaleString('pl-PL', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });

  return `
<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
</head>
<body style="margin: 0; padding: 24px 12px; background-color: #0c0e14; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased;">
  <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 620px; margin: 0 auto; background-color: #141722; border-radius: 16px; overflow: hidden; box-shadow: 0 12px 30px -5px rgba(0, 0, 0, 0.6), 0 4px 12px rgba(234, 88, 12, 0.15); border: 1px solid #23293a;">
    
    <!-- Top Accent Gradient Line (ETA Orange) -->
    <tr>
      <td style="background: linear-gradient(90deg, #c2410c 0%, #ea580c 35%, #f97316 70%, #fbbf24 100%); height: 5px; font-size: 0; line-height: 0;">&nbsp;</td>
    </tr>

    <!-- Header z Logo i Badge -->
    <tr>
      <td style="background-color: #0d101a; padding: 22px 30px; border-bottom: 1px solid #1f2536;">
        <table border="0" cellpadding="0" cellspacing="0" width="100%">
          <tr>
            <td valign="middle" align="left">
              <table border="0" cellpadding="0" cellspacing="0">
                <tr>
                  <td valign="middle" style="padding-right: 12px;">
                    <img src="cid:etalogo" alt="ETA Logo" style="height: 32px; width: auto; display: block;" />
                  </td>
                  <td valign="middle">
                    <span style="color: #ffffff; font-size: 16px; font-weight: 800; letter-spacing: 0.5px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">DASHBOARD ETA</span>
                  </td>
                </tr>
              </table>
            </td>
            <td valign="middle" align="right">
              <span style="display: inline-block; background-color: ${mod.bg}; color: ${mod.color}; border: 1px solid ${mod.border}; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; padding: 5px 13px; border-radius: 9999px;">
                ${mod.label}
              </span>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    
    <!-- Treść główna -->
    <tr>
      <td style="padding: 34px 30px 26px 30px; background-color: #141722;">
        <h2 style="color: #f8fafc; margin: 0 0 18px 0; font-size: 20px; font-weight: 700; line-height: 1.4;">
          ${subject}
        </h2>
        
        <!-- Karta komunikatu z pomarańczowym akcentem ETA -->
        <div style="background-color: #1a1e2d; border: 1px solid #283046; border-left: 4px solid #ea580c; border-radius: 10px; padding: 20px 22px; margin: 0 0 28px 0;">
          <div style="color: #f1f5f9; font-size: 15px; line-height: 1.7; margin: 0;">
            ${isHtml ? text : text.replace(/\n/g, '<br>')}
          </div>
        </div>
        
        ${actionUrl ? `
          <div style="margin: 26px 0 14px 0;">
            <table border="0" cellpadding="0" cellspacing="0">
              <tr>
                <td align="center" style="border-radius: 8px; background: linear-gradient(135deg, #ea580c 0%, #f97316 100%); box-shadow: 0 4px 16px rgba(234, 88, 12, 0.45);">
                  <a href="${actionUrl}" target="_blank" style="display: inline-block; padding: 13px 30px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 14px; font-weight: 700; color: #ffffff !important; text-decoration: none; border-radius: 8px; letter-spacing: 0.3px;">
                    Otwórz w systemie &rarr;
                  </a>
                </td>
              </tr>
            </table>
          </div>
        ` : ''}
      </td>
    </tr>
    
    <!-- Stopka -->
    <tr>
      <td style="background-color: #0d101a; padding: 20px 30px; border-top: 1px solid #1f2536; text-align: center;">
        <p style="color: #94a3b8; font-size: 12px; margin: 0 0 4px 0; line-height: 1.5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
          Wiadomość wygenerowana automatycznie przez system <strong>Dashboard ETA</strong>.
        </p>
        <p style="color: #64748b; font-size: 11px; margin: 0; line-height: 1.5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
          Prosimy nie odpowiadać na ten adres e-mail.
        </p>
      </td>
    </tr>
  </table>

  ${trackingUrl ? `<img src="${trackingUrl}" width="1" height="1" border="0" style="display:block;width:1px;height:1px;border:0;opacity:0.01;" alt="" />` : ''}
</body>
</html>
  `;
};

/**
 * Pomocnik do załączników (dodaje logo jako CID)
 */
const getAttachments = () => {
  const logoPath = path.resolve(__dirname, '../assets/ETA-logo-small.png');
  const attachments = [];
  if (fs.existsSync(logoPath)) {
    attachments.push({
      filename: 'logo.png',
      path: logoPath,
      cid: 'etalogo'
    });
  }
  return attachments;
};

/**
 * Wysyła e-mail do użytkownika na podstawie ID i rejestruje status w EmailLog
 */
export const sendNotificationEmail = async (userId, subject, text, html = null, link = null, module = 'system', actionType = null) => {
  let recipientEmail = null;
  let recipientName = null;
  let trackingId = crypto.randomUUID();

  try {
    const user = await User.findByPk(userId);
    if (!user) {
      logger.warn(`Powiadomienie email anulowane: Nie znaleziono użytkownika o ID: ${userId}`);
      return false;
    }

    recipientEmail = user.email ? user.email.trim() : null;
    recipientName = user.full_name || user.username;

    // Jeśli użytkownik nie ma uzupełnionego adresu e-mail, odnotuj to w EmailLog ze statusem FAILED
    if (!recipientEmail) {
      logger.warn(`Powiadomienie email pominięte: Brak adresu email dla @${user.username} (ID: ${userId})`);
      try {
        await EmailLog.create({
          recipient_email: `@${user.username} (brak e-mail)`,
          recipient_name: recipientName,
          subject,
          module,
          action_type: actionType,
          status: 'FAILED',
          error_message: `Brak skonfigurowanego adresu e-mail w profilu użytkownika @${user.username}`,
          tracking_id: trackingId,
          sent_at: new Date()
        });
      } catch (logErr) {
        logger.error('Błąd zapisu EmailLog: ' + logErr.message);
      }
      return false;
    }

    const appUrl = process.env.APP_URL || 'http://192.168.2.18:8000';
    const directUrl = link ? `${appUrl}${link.startsWith('/') ? '' : '/'}${link}` : null;
    const actionUrl = link ? `${appUrl}/api/public/email-click/${trackingId}?redirect=${encodeURIComponent(link)}` : null;
    const trackingUrl = `${appUrl}/api/public/email-track/${trackingId}.png`;
    const bodyHtml = (typeof html === 'string' && html.trim()) ? html : renderEmailTemplate(subject, text, actionUrl, module, trackingUrl);

    const mailOptions = {
      from: process.env.EMAIL_FROM || '"Dashboard ETA" <dashboard@etagliwice.pl>',
      to: recipientEmail,
      subject: `[ETA Dashboard] ${subject}`,
      text: `${subject}\n\n${text}${directUrl ? `\n\nLink: ${directUrl}` : ''}\n\n---\nWiadomość wygenerowana automatycznie przez system Dashboard ETA.\nProsimy nie odpowiadać na ten adres e-mail.`,
      html: bodyHtml,
      attachments: getAttachments()
    };

    let info;
    if (isGraphMailProvider()) {
      info = await sendMicrosoftGraphEmail({
        to: recipientEmail,
        subject: mailOptions.subject,
        html: bodyHtml,
        text: mailOptions.text,
        attachments: mailOptions.attachments,
        target: 'dashboard'
      });
    } else {
      info = await transporter.sendMail(mailOptions);
    }
    logger.success(`Wysłano email (${isGraphMailProvider() ? 'Exchange Graph' : 'SMTP'}) do ${recipientEmail} (ID wiadomości: ${info.messageId})`);

    // Zapisz sukces w EmailLog
    try {
      await EmailLog.create({
        recipient_email: recipientEmail,
        recipient_name: recipientName,
        subject,
        module,
        action_type: actionType,
        status: 'SENT',
        message_id: info.messageId,
        tracking_id: trackingId,
        sent_at: new Date()
      });
    } catch (logErr) {
      logger.error('Błąd zapisu EmailLog: ' + logErr.message);
    }

    return true;
  } catch (error) {
    logger.error('Błąd podczas wysyłania emaila: ' + error.message);
    try {
      await EmailLog.create({
        recipient_email: recipientEmail || `user_id_${userId}`,
        recipient_name: recipientName,
        subject,
        module,
        action_type: actionType,
        status: 'FAILED',
        error_message: error.message,
        tracking_id: trackingId,
        sent_at: new Date()
      });
    } catch (logErr) {
      logger.error('Błąd zapisu błędnego EmailLog: ' + logErr.message);
    }
    return false;
  }
};

/**
 * Bezpośrednia wysyłka maila pod wskazany adres email i rejestracja w EmailLog
 */
export const sendDirectEmail = async (to, subject, text, html = null, link = null, module = 'system', recipientName = null, extraAttachments = []) => {
  const trackingId = crypto.randomUUID();

  try {
    if (!to || !to.trim()) {
      return false;
    }

    const appUrl = process.env.APP_URL || 'http://192.168.2.18:8000';
    const actionUrl = link ? `${appUrl}${link.startsWith('/') ? '' : '/'}${link}` : null;
    const trackingUrl = `${appUrl}/api/public/email-track/${trackingId}.png`;
    const bodyHtml = (typeof html === 'string' && html.trim()) ? html : renderEmailTemplate(subject, text, actionUrl, module, trackingUrl);

    const mailOptions = {
      from: process.env.EMAIL_FROM || '"Dashboard ETA" <dashboard@etagliwice.pl>',
      to: to.trim(),
      subject: `[ETA Dashboard] ${subject}`,
      text: `${subject}\n\n${text}${actionUrl ? `\n\nLink: ${actionUrl}` : ''}\n\n---\nWiadomość wygenerowana automatycznie przez system Dashboard ETA.\nProsimy nie odpowiadać na ten adres e-mail.`,
      html: bodyHtml,
      attachments: [...getAttachments(), ...(extraAttachments || [])]
    };

    let info;
    if (isGraphMailProvider()) {
      info = await sendMicrosoftGraphEmail({
        to: to.trim(),
        subject: mailOptions.subject,
        html: bodyHtml,
        text: mailOptions.text,
        attachments: mailOptions.attachments,
        target: 'dashboard'
      });
    } else {
      info = await transporter.sendMail(mailOptions);
    }
    logger.success(`Wysłano bezpośredni email (${isGraphMailProvider() ? 'Exchange Graph' : 'SMTP'}) do ${to} (ID: ${info.messageId})`);

    try {
      await EmailLog.create({
        recipient_email: to.trim(),
        recipient_name: recipientName,
        subject,
        module,
        status: 'SENT',
        message_id: info.messageId,
        tracking_id: trackingId,
        sent_at: new Date()
      });
    } catch (logErr) {
      logger.error('Błąd zapisu EmailLog: ' + logErr.message);
    }

    return true;
  } catch (error) {
    logger.error(`Błąd podczas wysyłania bezpośredniego emaila do ${to}: ` + error.message);
    try {
      await EmailLog.create({
        recipient_email: to,
        recipient_name: recipientName,
        subject,
        module,
        status: 'FAILED',
        error_message: error.message,
        tracking_id: trackingId,
        sent_at: new Date()
      });
    } catch (logErr) {
      logger.error('Błąd zapisu błędnego EmailLog: ' + logErr.message);
    }
    return false;
  }
};

/**
 * Katalogi, w których mogą znajdować się wgrane pliki (static /uploads serwowany jest z process.cwd()/uploads).
 */
const getUploadRoots = () => {
  const roots = [
    process.env.UPLOADS_DIR,
    path.resolve(process.cwd(), 'uploads'),
    path.resolve(__dirname, '../uploads'),
    path.resolve(__dirname, '../../uploads'),
  ].filter(Boolean).map(p => path.resolve(p));
  return [...new Set(roots)].filter(r => {
    try { return fs.existsSync(r) && fs.statSync(r).isDirectory(); } catch { return false; }
  });
};

const isInsideRoots = (filePath, roots) => {
  const resolved = path.resolve(filePath).toLowerCase();
  return roots.some(r => {
    const root = path.resolve(r).toLowerCase();
    return resolved === root || resolved.startsWith(root + path.sep);
  });
};

const isReadableFile = (p) => {
  try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch { return false; }
};

const normalizeName = (s) => String(s || '').normalize('NFC').toLowerCase();

/**
 * Generuje warianty zapisu ścieżki z bazy: surowy, zdekodowany z URL (%20, %C5%82), NFC/NFD,
 * bez domeny (http://host/...), bez query stringa, bez prefiksu /api.
 */
const buildPathVariants = (url) => {
  const variants = new Set();
  let raw = String(url).trim();

  // Wiele plików zapisanych jako "a|b" – bierzemy pierwszy
  if (raw.includes('|')) raw = raw.split('|')[0].trim();

  // Pełny adres URL -> sama ścieżka
  if (/^https?:\/\//i.test(raw)) {
    try { raw = new URL(raw).pathname; } catch {}
  }
  raw = raw.split('?')[0].split('#')[0];

  const add = (v) => {
    if (!v) return;
    const cleaned = v.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^api\//i, '');
    variants.add(cleaned);
    variants.add(cleaned.normalize('NFC'));
    variants.add(cleaned.normalize('NFD'));
  };

  add(raw);
  try { add(decodeURIComponent(raw)); } catch {}
  try { add(decodeURI(raw)); } catch {}
  return [...variants];
};

/**
 * Rekurencyjne szukanie pliku po nazwie w katalogach uploads (ostatnia deska ratunku).
 */
const findFileByBasename = (roots, basenames, maxEntries = 50000) => {
  const wanted = new Set(basenames.map(normalizeName));
  let visited = 0;
  for (const root of roots) {
    const stack = [root];
    while (stack.length) {
      const dir = stack.pop();
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        if (++visited > maxEntries) return null;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) stack.push(full);
        else if (e.isFile() && wanted.has(normalizeName(e.name))) return full;
      }
    }
  }
  return null;
};

/**
 * Rozwiązuje ścieżkę do pliku na dysku dla adresu zapisanego w bazie (np. /uploads/orders/zamowienie_X/plik.pdf).
 * Zwraca bezwzględną ścieżkę lub null. Ze względów bezpieczeństwa zwraca tylko pliki z katalogów uploads.
 */
export const resolveDiskFilePath = (url) => {
  if (!url || typeof url !== 'string' || !url.trim()) return null;
  const roots = getUploadRoots();
  if (roots.length === 0) {
    logger.warn(`[ORDER MAIL] Nie znaleziono żadnego katalogu uploads (cwd: ${process.cwd()})`);
    return null;
  }

  const variants = buildPathVariants(url);

  // 1. Dokładne dopasowanie ścieżki względem katalogów uploads
  for (const v of variants) {
    const withoutUploads = v.replace(/^uploads\//i, '');
    const candidates = [];
    for (const root of roots) {
      candidates.push(path.join(root, withoutUploads));
      candidates.push(path.join(path.dirname(root), v));
    }
    for (const c of candidates) {
      if (isReadableFile(c) && isInsideRoots(c, roots)) return c;
    }
  }

  // 2. Wyszukiwanie po samej nazwie pliku w całym drzewie uploads
  const basenames = [...new Set(variants.map(v => path.basename(v)).filter(Boolean))];
  const found = findFileByBasename(roots, basenames);
  if (found && isInsideRoots(found, roots)) return found;

  return null;
};

/**
 * Czytelna nazwa załącznika: bez prefiksu timestampu multera, z naprawą polskich znaków (latin1 -> utf8).
 */
const buildAttachmentFilename = (diskPath, fallback) => {
  let name = path.basename(diskPath);
  if (/[ÃÅÄÂ]/.test(name)) {
    try {
      const fixed = Buffer.from(name, 'latin1').toString('utf8');
      if (!fixed.includes('\uFFFD')) name = fixed;
    } catch {}
  }
  name = name.replace(/^\d{10,14}[-_]/, '');
  return name || fallback;
};

/**
 * Zbiera pliki zamówienia (Protokół przekazania, Dokument zamówienia, Deklaracja typu — obsługuje wiele plików w każdym polu)
 * jako załączniki. Pliki są od razu wczytywane do pamięci (content), więc brak dostępu wychodzi przed wysyłką, a nie po cichu.
 */
export const collectOrderAttachments = (orderData) => {
  const orderNumber = orderData.order_number || orderData.name || `ID ${orderData.id}`;
  const items = [
    { key: 'Protokół przekazania', url: orderData.handover_protocol_url, defaultName: `Protokol_przekazania_${orderNumber}.pdf` },
    { key: 'Dokument zamówienia', url: orderData.document_url, defaultName: `Dokument_zamowienia_${orderNumber}.pdf` },
    { key: 'Deklaracja typu', url: orderData.type_declaration_url, defaultName: `Deklaracja_typu_${orderNumber}.pdf` }
  ];

  const attachments = [];
  const report = [];
  const usedFilenames = new Set();

  const ensureUniqueAttachmentName = (rawFilename) => {
    const ext = path.extname(rawFilename);
    const base = path.basename(rawFilename, ext);
    let candidate = rawFilename;
    let counter = 2;
    while (usedFilenames.has(candidate.toLowerCase())) {
      candidate = `${base}_${counter}${ext}`;
      counter += 1;
    }
    usedFilenames.add(candidate.toLowerCase());
    return candidate;
  };

  for (const item of items) {
    const urls = typeof item.url === 'string'
      ? item.url.split(item.url.includes('|') ? '|' : ',').map(u => u.trim()).filter(Boolean)
      : [];

    if (urls.length === 0) {
      report.push({ key: item.key, url: null, attached: false, reason: 'brak pliku w zamówieniu' });
      continue;
    }

    urls.forEach((singleUrl, idx) => {
      const labelKey = urls.length > 1 ? `${item.key} (${idx + 1})` : item.key;
      const diskPath = resolveDiskFilePath(singleUrl);
      if (!diskPath) {
        logger.error(`[ORDER MAIL] ${orderNumber}: nie znaleziono na dysku pliku "${labelKey}" (${singleUrl}). Katalogi uploads: ${getUploadRoots().join(', ') || 'brak'}`);
        report.push({ key: labelKey, url: singleUrl, attached: false, reason: 'plik nie istnieje na serwerze' });
        return;
      }
      try {
        const content = fs.readFileSync(diskPath);
        const filename = ensureUniqueAttachmentName(buildAttachmentFilename(diskPath, item.defaultName));
        attachments.push({ filename, content });
        logger.info(`[ORDER MAIL] ${orderNumber}: załączono "${labelKey}" -> ${diskPath} (${content.length} B)`);
        report.push({ key: labelKey, url: singleUrl, attached: true, filename, size: content.length, diskPath });
      } catch (err) {
        logger.error(`[ORDER MAIL] ${orderNumber}: błąd odczytu ${diskPath}: ${err.message}`);
        report.push({ key: labelKey, url: singleUrl, attached: false, reason: `błąd odczytu: ${err.message}` });
      }
    });
  }

  return { attachments, report };
};

/**
 * Konfiguracja odbiorców wiadomości e-mail o zakończeniu zamówienia (wgraniu protokołu przekazania).
 * Docelowi adresaci:
 *   - 'agnieszka.pociask@etagliwice.pl' (użytkownik a.pociask)
 *   - 'jakub.kuchorz@etagliwice.pl' (admin kontrolnie)
 * 
 * AKTUALNIE: na życzenie w trybie testowym wysyłka TYLKO do:
 *   - 'jakub.kuchorz@etagliwice.pl'
 */
export const ORDER_COMPLETED_RECIPIENTS = [
  'jakub.kuchorz@etagliwice.pl',
  // 'agnieszka.pociask@etagliwice.pl', // Odkomentuj po zakończeniu testów
];

/**
 * Wysyła e-mail o zakończeniu zamówienia (wraz ze wszystkimi dołączonymi plikami jako załączniki fizyczne)
 * do skonfigurowanych odbiorców.
 */
export const sendOrderCompletedWithFilesEmail = async (orderData) => {
  if (!orderData) return { success: false, report: [] };

  const orderNumber = orderData.order_number || orderData.name || `ID ${orderData.id}`;

  // Pliki zamówienia (Protokół przekazania, Dokument zamówienia, Deklaracja typu) wczytane do pamięci
  const { attachments: fileAttachments, report: attachmentReport } = collectOrderAttachments(orderData);
  const candidateFiles = attachmentReport;

  const attachedFileDescriptions = attachmentReport.map(r => {
    if (r.attached) {
      return `• <strong>${r.key}:</strong> ${r.filename} <span style="color: #10b981;">(w załączniku)</span>`;
    }
    if (!r.url) {
      return `• <strong>${r.key}:</strong> <span style="color: #64748b;">brak pliku w zamówieniu</span>`;
    }
    return `• <strong>${r.key}:</strong> <span style="color: #f87171;">NIE ZAŁĄCZONO – ${r.reason}</span> <span style="color: #64748b;">(${r.url})</span>`;
  });

  // Lista produktów
  const productsList = Array.isArray(orderData.products) && orderData.products.length > 0
    ? orderData.products.map(p => `&bull; <strong>${p.name || 'Produkt'}</strong> ${p.serial_number ? `(SN: <code>${p.serial_number}</code>)` : ''} ${p.line_number ? `[Linia: ${p.line_number}]` : ''}`).join('<br>')
    : '<span style="color: #64748b;">Brak przypisanych produktów</span>';

  const clientName = orderData.client?.name || '-';
  const recipientName = orderData.recipient?.name || '-';
  const commissionNumber = orderData.commission_number || '-';
  const orderDate = orderData.order_date || '-';
  const receptionDate = orderData.reception_date || '-';
  const warrantyInfo = orderData.warranty_period ? `${orderData.warranty_period} mies. ${orderData.warranty_date ? `(do ${orderData.warranty_date})` : ''}` : (orderData.warranty_date || '-');

  const textBody = `
ZAMÓWIENIE ZAKOŃCZONE
Dla zamówienia ${orderNumber} wgrano protokół przekazania.
Status zamówienia został oznaczony jako: Zakończony.

Szczegóły zamówienia:
- Numer zamówienia: ${orderNumber}
- Nazwa zamówienia: ${orderData.name || '-'}
- Numer zlecenia: ${commissionNumber}
- Klient: ${clientName}
- Odbiorca: ${recipientName}
- Data wpłynięcia: ${orderDate}
- Data odbioru: ${receptionDate}
- Gwarancja: ${warrantyInfo}

Przypisane produkty:
${Array.isArray(orderData.products) && orderData.products.length > 0 ? orderData.products.map(p => `- ${p.name} (SN: ${p.serial_number || '-'})`).join('\n') : '- Brak'}

Dołączone pliki:
${candidateFiles.map(f => `- ${f.key}: ${f.attached ? `w załączniku (${f.filename})` : (f.url ? `NIE ZAŁĄCZONO - ${f.reason}` : 'brak')}`).join('\n')}
  `.trim();

  const customContentHtml = `
    <div style="display: inline-block; background-color: rgba(16, 185, 129, 0.15); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.35); font-size: 11px; font-weight: 700; text-transform: uppercase; padding: 4px 10px; border-radius: 6px; margin-bottom: 14px;">
      Status: Zakończony (Wgrano protokół przekazania)
    </div>
    <p style="margin: 0 0 16px 0; font-size: 15px; color: #f8fafc;">
      Dla zamówienia <strong>${orderNumber}</strong> wgrano protokół przekazania. Status zamówienia został automatycznie oznaczony jako <strong>Zakończony</strong>.
    </p>

    <!-- Tabela parametrów zamówienia -->
    <table style="width: 100%; border-collapse: collapse; margin: 16px 0 20px 0; font-size: 13px; color: #cbd5e1; background-color: #161a26; border-radius: 8px; overflow: hidden; border: 1px solid #283046;">
      <tr style="border-bottom: 1px solid #23293a;">
        <td style="padding: 9px 14px; font-weight: 600; color: #94a3b8; width: 38%;">Numer zamówienia:</td>
        <td style="padding: 9px 14px; color: #ffffff; font-weight: 700;">${orderNumber}</td>
      </tr>
      <tr style="border-bottom: 1px solid #23293a;">
        <td style="padding: 9px 14px; font-weight: 600; color: #94a3b8;">Nazwa zamówienia:</td>
        <td style="padding: 9px 14px; color: #f8fafc;">${orderData.name || '-'}</td>
      </tr>
      <tr style="border-bottom: 1px solid #23293a;">
        <td style="padding: 9px 14px; font-weight: 600; color: #94a3b8;">Numer zlecenia:</td>
        <td style="padding: 9px 14px; color: #f8fafc;">${commissionNumber}</td>
      </tr>
      <tr style="border-bottom: 1px solid #23293a;">
        <td style="padding: 9px 14px; font-weight: 600; color: #94a3b8;">Klient / Odbiorca:</td>
        <td style="padding: 9px 14px; color: #f8fafc;">${clientName} ${recipientName !== clientName && recipientName !== '-' ? ` / Odb: ${recipientName}` : ''}</td>
      </tr>
      <tr style="border-bottom: 1px solid #23293a;">
        <td style="padding: 9px 14px; font-weight: 600; color: #94a3b8;">Data wpłynięcia / odbioru:</td>
        <td style="padding: 9px 14px; color: #f8fafc;">${orderDate} / ${receptionDate}</td>
      </tr>
      <tr>
        <td style="padding: 9px 14px; font-weight: 600; color: #94a3b8;">Gwarancja:</td>
        <td style="padding: 9px 14px; color: #f8fafc;">${warrantyInfo}</td>
      </tr>
    </table>

    <!-- Przypisane produkty -->
    <div style="background-color: #161a26; border: 1px solid #283046; border-radius: 8px; padding: 12px 14px; margin-bottom: 16px;">
      <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #fb923c; margin-bottom: 6px; letter-spacing: 0.5px;">
        Przypisane produkty (${Array.isArray(orderData.products) ? orderData.products.length : 0} szt.):
      </div>
      <div style="font-size: 13px; line-height: 1.6; color: #e2e8f0;">
        ${productsList}
      </div>
    </div>

    <!-- Załączone pliki -->
    <div style="background-color: #161a26; border: 1px solid #283046; border-radius: 8px; padding: 12px 14px; margin-bottom: 8px;">
      <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #38bdf8; margin-bottom: 6px; letter-spacing: 0.5px;">
        Dołączone pliki dokumentacji (${fileAttachments.length}):
      </div>
      <div style="font-size: 13px; line-height: 1.7; color: #cbd5e1;">
        ${attachedFileDescriptions.join('<br>')}
      </div>
    </div>
  `;

  const appUrl = process.env.APP_URL || 'http://192.168.2.18:8000';
  const link = `/orders`;

  let anySuccess = false;

  for (const recipientEmail of ORDER_COMPLETED_RECIPIENTS) {
    if (!recipientEmail || !recipientEmail.trim()) continue;
    const cleanEmail = recipientEmail.trim();

    try {
      const trackingId = crypto.randomUUID();
      const actionUrl = `${appUrl}/api/public/email-click/${trackingId}?redirect=${encodeURIComponent(link)}`;
      const trackingUrl = `${appUrl}/api/public/email-track/${trackingId}.png`;
      const fullHtml = renderEmailTemplate(
        `[ETA Dashboard] Zamówienie zakończone: ${orderNumber}`, 
        customContentHtml, 
        actionUrl, 
        'orders', 
        trackingUrl, 
        true
      );

      const mailOptions = {
        from: process.env.EMAIL_FROM || '"Dashboard ETA" <dashboard@etagliwice.pl>',
        to: cleanEmail,
        subject: `[ETA Dashboard] Zamówienie zakończone (Protokół): ${orderNumber}`,
        text: textBody,
        html: fullHtml,
        attachments: [...getAttachments(), ...fileAttachments]
      };

      const info = await transporter.sendMail(mailOptions);
      logger.success(`Wysłano e-mail o zakończeniu zamówienia do: ${cleanEmail} z ${fileAttachments.length} załącznikami (ID: ${info.messageId})`);

      try {
        await EmailLog.create({
          recipient_email: cleanEmail,
          recipient_name: cleanEmail.includes('jakub') ? 'Jakub Kuchorz' : 'Agnieszka Pociask',
          subject: `[ETA Dashboard] Zamówienie zakończone (Protokół): ${orderNumber}`,
          module: 'orders',
          action_type: 'ORDER_COMPLETED',
          status: 'SENT',
          message_id: info.messageId,
          tracking_id: trackingId,
          error_message: attachmentReport.some(r => r.url && !r.attached)
            ? 'Brakujące załączniki: ' + attachmentReport.filter(r => r.url && !r.attached).map(r => `${r.key} (${r.url}) - ${r.reason}`).join('; ')
            : null,
          sent_at: new Date()
        });
      } catch (logErr) {
        logger.error('Błąd zapisu EmailLog: ' + logErr.message);
      }

      anySuccess = true;
    } catch (err) {
      logger.error(`Błąd podczas wysyłania e-maila o zakończeniu zamówienia do ${cleanEmail}: ` + err.message);
      try {
        await EmailLog.create({
          recipient_email: cleanEmail,
          recipient_name: cleanEmail.includes('jakub') ? 'Jakub Kuchorz' : 'Agnieszka Pociask',
          subject: `[ETA Dashboard] Zamówienie zakończone (Protokół): ${orderNumber}`,
          module: 'orders',
          action_type: 'ORDER_COMPLETED',
          status: 'FAILED',
          error_message: err.message,
          tracking_id: crypto.randomUUID(),
          sent_at: new Date()
        });
      } catch (logErr) {
        logger.error('Błąd zapisu błędnego EmailLog: ' + logErr.message);
      }
    }
  }

  return { success: anySuccess, report: attachmentReport, attachedCount: fileAttachments.length };
};
