import { Op } from 'sequelize';
import nodemailer from 'nodemailer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import sequelize from '../config/db.js';
import {
  User,
  allWarrantyModels, WarrantyContract, WarrantySlaRule, WarrantyTicket, WarrantyCounter,
  WarrantyEvent, WarrantyTask, WarrantyTimer, WarrantyTimerChange, WarrantyTemplate,
  WarrantyRole, WarrantyAudit, WarrantyErrorLog, WarrantyAttachment, WarrantyEmailSync, STATUSES,
  WarrantyNotifyState
} from '../models/warranty.js';
import { MainAppNotification, MainUser } from '../models/MainHelpers.js';
import { isWarrantyGraphProvider, sendWarrantyGraphEmail } from './warrantyMicrosoftGraphService.js';

const __serviceDir = path.dirname(fileURLToPath(import.meta.url));
const __settingsPath = path.resolve(__serviceDir, '../uploads/email_settings.json');

export const getEmailNotificationSettings = () => {
  try {
    if (fs.existsSync(__settingsPath)) {
      return JSON.parse(fs.readFileSync(__settingsPath, 'utf8'));
    }
  } catch (_) {}
  return { autoCreateUrgent: false, hideLinkedByDefault: false, notifyUnassignedByEmail: false };
};

// ============================================================================================
// Role i uprawnienia
// ============================================================================================
const ALL = ['administrator', 'koordynator', 'kierownik', 'serwisant', 'kierownictwo'];
const MANAGE = ['administrator', 'koordynator', 'kierownik'];

export const PERMS = {
  view: ALL,
  reports: ALL,
  ticket_write: ['administrator', 'koordynator', 'kierownik', 'serwisant'],
  ticket_manage: MANAGE,
  liability_approve: MANAGE,
  verify: MANAGE,
  close: MANAGE,
  draft_approve: MANAGE,
  contract_write: ['administrator', 'kierownik'],
  vendor_write: MANAGE,
  device_write: MANAGE,
  sla_admin: ['administrator', 'koordynator'],
  template_write: ['administrator', 'koordynator'],
  roles_admin: ['administrator', 'koordynator'],
  logs_view: ALL
};

export const SERVICE_STATUSES = ['W diagnostyce', 'W realizacji', 'Do weryfikacji'];

export const getUserRole = async (user) => {
  if (!user) return 'brak_dostepu';
  // Administrator systemu ZAWSZE ma pełne uprawnienia administratora
  if (user.is_admin || user.username === 'admin') return 'administrator';
  const r = await WarrantyRole.findByPk(user.id);
  // Jeśli użytkownik ma wyraźnie przypisaną rolę w tabeli warranty_roles, zwracamy ją
  if (r) return r.role;
  // Wszyscy pozostali użytkownicy mają domyślnie BRAK DOSTĘPU dopóki administrator im go nie nada
  return 'brak_dostepu';
};

export const can = (role, perm) => {
  if (role === 'administrator') return true;
  if (role === 'brak_dostepu') return false;
  if (perm === 'view' || perm === 'reports') return true;
  return !!role && (PERMS[perm] || []).includes(role);
};

export const attachRole = async (req, res, next) => {
  try {
    if (req.user?.is_admin || req.user?.username === 'admin') {
      req.wRole = 'administrator';
      return next();
    }
    req.wRole = await getUserRole(req.user);
    if (req.wRole === 'brak_dostepu') {
      // Zezwalamy tylko na GET /me aby frontend mógł pobrać profil i pokazać ekran blokady
      if (req.method === 'GET' && (req.path === '/me' || req.path === '/me/')) {
        return next();
      }
      return res.status(403).json({
        message: 'Brak dostępu: Twoje konto zostało zablokowane w module Gwarancji przez administratora.',
        blocked: true
      });
    }
    next();
  } catch (e) {
    next(e);
  }
};

export const need = (perm) => (req, res, next) => {
  if (can(req.wRole, perm)) return next();
  const msg = req.wRole
    ? 'Twoja rola w module Gwarancji nie pozwala na wykonanie tej operacji.'
    : 'Nie masz przypisanej roli w module Gwarancji. Skontaktuj się z administratorem.';
  return res.status(403).json({ message: msg });
};

// ============================================================================================
// Dziennik audytowy & Błędy
// ============================================================================================
export const logAudit = async ({ ticketId = null, userId, action, entity, entityId = null, details = null, ip = null }) => {
  try {
    await WarrantyAudit.create({
      ticket_id: ticketId,
      user_id: userId || null,
      action,
      entity,
      entity_id: entityId,
      details,
      ip_address: ip
    });
  } catch (e) {
    console.error('[WarrantyAudit Error]', e.message);
  }
};

export const logError = async ({ kind, message, stack = null, context = null }) => {
  try {
    await WarrantyErrorLog.create({ kind, message, stack, context });
  } catch (e) {
    console.error('[WarrantyErrorLog Error]', e.message);
  }
};

// ============================================================================================
// Wysyłka powiadomień Email
// ============================================================================================
let mailTransporter = null;
export const getMailTransporter = () => {
  if (!mailTransporter && process.env.SMTP_HOST) {
    mailTransporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 465,
      secure: process.env.SMTP_SECURE === 'true' || String(process.env.SMTP_PORT) === '465',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      },
      tls: {
        rejectUnauthorized: false
      }
    });
  }
  return mailTransporter;
};

const escapeHtml = (s) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const cleanEmailQuoteText = (txt) =>
  String(txt || '')
    .split(/\r?\n--\s*(?:Email\s*Signature|\r?\n)/i)[0]
    .split(/Informujemy,\s*że\s*administratorem\s*Państwa\s*danych\s*osobowych/i)[0]
    .trim();

export const buildStyledWarrantyEmailHtml = ({ subject, text, ticket = null, attachments = [] }) => {
  const raw = String(text || '').trim();
  let mainResponse = raw;
  let quotedReport = '';

  // 1. Sprawdź czy w tekście jest wyraźny separator "--- Zarejestrowana treść zgłoszenia ---"
  const sepIdx = raw.indexOf('--- Zarejestrowana treść zgłoszenia ---');
  if (sepIdx !== -1) {
    mainResponse = raw.slice(0, sepIdx).trim();
    quotedReport = cleanEmailQuoteText(raw.slice(sepIdx + '--- Zarejestrowana treść zgłoszenia ---'.length));
  } else {
    // 2. Obsługa starszego układu, gdzie "Opis zgłoszenia:" lub "Opis usterki:" był w środku pisma
    const legacyMatch = raw.match(/([\s\S]*?)\n*(?:Opis zgłoszenia|Opis usterki):\s*\n?([\s\S]*)/i);
    if (legacyMatch) {
      const beforeQuote = legacyMatch[1].trim();
      const afterLabel = legacyMatch[2];
      // Szukamy końcowych zdań naszego pisma ("Sprawa została skierowana...", "Osobą prowadzącą...", "W załączeniu przesyłamy...", "Z poważaniem")
      const tailRegex = /\n+(Sprawa została skierowana[\s\S]*|Osobą prowadzącą sprawę[\s\S]*|W załączeniu przesyłamy[\s\S]*|Z poważaniem[\s\S]*)$/i;
      const tailMatch = afterLabel.match(tailRegex);
      if (tailMatch) {
        const quoteRaw = afterLabel.slice(0, tailMatch.index);
        const ourTail = tailMatch[1].trim();
        mainResponse = `${beforeQuote}\n\n${ourTail}`.trim();
        quotedReport = cleanEmailQuoteText(quoteRaw);
      } else {
        mainResponse = beforeQuote;
        quotedReport = cleanEmailQuoteText(afterLabel);
      }
    }
  }

  // Oczyść również główną odpowiedź z ewentualnie wklejonej cudzej stopki RODO
  mainResponse = cleanEmailQuoteText(mainResponse);

  const isTest = Boolean(subject && subject.includes('[TEST]'));
  const ticketNum = ticket?.ticket_number || (subject && subject.match(/GW\/\d{4}(?:\/[A-Za-z0-9_-]+)?\/\d+/i)?.[0]) || (isTest ? 'TEST POWIADOMIEŃ' : 'Zgłoszenie Gwarancyjne');
  const locationStr = [ticket?.station_location || ticket?.location_text, ticket?.line_km].filter(Boolean).join(' · ');

  return `<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>${escapeHtml(subject || ticketNum)}</title>
  <style type="text/css">
    :root {
      color-scheme: light dark;
      supported-color-schemes: light dark;
    }
    body {
      margin: 0;
      padding: 0;
      background-color: #f1f5f9;
      color: #1e293b;
      font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .eta-bg {
      background-color: #f1f5f9;
    }
    .eta-card {
      background-color: #ffffff;
      border: 1px solid #e2e8f0;
    }
    .eta-header {
      background-color: #ea580c !important;
      background-image: linear-gradient(135deg, #ea580c 0%, #c2410c 100%) !important;
      color: #ffffff !important;
    }
    .eta-header * {
      color: #ffffff !important;
    }
    .eta-sub-header {
      background-color: #fff7ed;
      border-bottom: 1px solid #fed7aa;
      color: #9a3412;
    }
    .eta-sub-header * {
      color: #9a3412 !important;
    }
    .eta-body-cell {
      background-color: #ffffff;
    }
    .eta-section-label {
      color: #059669;
    }
    .eta-main-text {
      color: #1e293b;
    }
    .eta-quote-box {
      background-color: #f8fafc;
      border: 1px solid #cbd5e1;
      border-left: 4px solid #ea580c;
    }
    .eta-quote-title {
      color: #64748b;
      border-bottom: 1px solid #e2e8f0;
    }
    .eta-quote-text {
      color: #475569;
    }
    .eta-footer {
      background-color: #f8fafc;
      border-top: 1px solid #e2e8f0;
      color: #64748b;
    }
    .eta-footer-strong {
      color: #334155;
    }
    .eta-attachments-box {
      border-top: 1px solid #e2e8f0;
    }
    .eta-attachments-label {
      color: #334155;
    }
    .eta-attachments-num {
      color: #64748b;
    }
    .eta-attachments-item {
      color: #1e293b;
    }

    /* Dopracowany, natywny Dark Mode (Thunderbird, Apple Mail, iOS, Outlook) */
    @media (prefers-color-scheme: dark) {
      body, .eta-bg {
        background-color: #0b1120 !important;
      }
      .eta-card {
        background-color: #1e293b !important;
        border-color: #334155 !important;
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45) !important;
      }
      .eta-header {
        background-color: #ea580c !important;
        background-image: none !important;
        color: #ffffff !important;
      }
      .eta-header * {
        color: #ffffff !important;
      }
      .eta-sub-header {
        background-color: #2c1a11 !important;
        border-color: #7c2d12 !important;
        color: #fdba74 !important;
      }
      .eta-sub-header * {
        color: #fdba74 !important;
      }
      .eta-body-cell {
        background-color: #1e293b !important;
      }
      .eta-section-label {
        color: #34d399 !important;
      }
      .eta-main-text {
        color: #f1f5f9 !important;
      }
      .eta-quote-box {
        background-color: #0f172a !important;
        border-color: #334155 !important;
        border-left: 4px solid #ea580c !important;
      }
      .eta-quote-title {
        color: #94a3b8 !important;
        border-color: #1e293b !important;
      }
      .eta-quote-text {
        color: #cbd5e1 !important;
      }
      .eta-attachments-box {
        border-color: #334155 !important;
      }
      .eta-attachments-label {
        color: #cbd5e1 !important;
      }
      .eta-attachments-num {
        color: #94a3b8 !important;
      }
      .eta-attachments-item {
        color: #f1f5f9 !important;
      }
      .eta-footer {
        background-color: #0f172a !important;
        border-color: #334155 !important;
        color: #94a3b8 !important;
      }
      .eta-footer * {
        color: #94a3b8 !important;
      }
      .eta-footer-strong {
        color: #f1f5f9 !important;
      }
      .eta-footer a {
        color: #fb923c !important;
      }
    }

    /* Thunderbird i systemy bazujące na Gecko w trybie ciemnym */
    [data-system-color-scheme="dark"] body, [data-system-color-scheme="dark"] .eta-bg { background-color: #0b1120 !important; }
    [data-system-color-scheme="dark"] .eta-card { background-color: #1e293b !important; border-color: #334155 !important; }
    [data-system-color-scheme="dark"] .eta-header { background-color: #ea580c !important; background-image: none !important; color: #ffffff !important; }
    [data-system-color-scheme="dark"] .eta-header * { color: #ffffff !important; }
    [data-system-color-scheme="dark"] .eta-sub-header { background-color: #2c1a11 !important; border-color: #7c2d12 !important; color: #fdba74 !important; }
    [data-system-color-scheme="dark"] .eta-sub-header * { color: #fdba74 !important; }
    [data-system-color-scheme="dark"] .eta-body-cell { background-color: #1e293b !important; }
    [data-system-color-scheme="dark"] .eta-section-label { color: #34d399 !important; }
    [data-system-color-scheme="dark"] .eta-main-text { color: #f1f5f9 !important; }
    [data-system-color-scheme="dark"] .eta-quote-box { background-color: #0f172a !important; border-color: #334155 !important; border-left-color: #ea580c !important; }
    [data-system-color-scheme="dark"] .eta-quote-title { color: #94a3b8 !important; border-color: #1e293b !important; }
    [data-system-color-scheme="dark"] .eta-quote-text { color: #cbd5e1 !important; }
    [data-system-color-scheme="dark"] .eta-attachments-box { border-color: #334155 !important; }
    [data-system-color-scheme="dark"] .eta-attachments-label { color: #cbd5e1 !important; }
    [data-system-color-scheme="dark"] .eta-attachments-num { color: #94a3b8 !important; }
    [data-system-color-scheme="dark"] .eta-attachments-item { color: #f1f5f9 !important; }
    [data-system-color-scheme="dark"] .eta-footer { background-color: #0f172a !important; color: #94a3b8 !important; }

    /* Outlook.com Web i aplikacje Office 365 Dark Mode */
    [data-ogsc] body, [data-ogsc] .eta-bg { background-color: #0b1120 !important; }
    [data-ogsc] .eta-card { background-color: #1e293b !important; border-color: #334155 !important; }
    [data-ogsc] .eta-header { background-color: #ea580c !important; background-image: none !important; color: #ffffff !important; }
    [data-ogsc] .eta-header * { color: #ffffff !important; }
    [data-ogsc] .eta-body-cell { background-color: #1e293b !important; }
    [data-ogsc] .eta-main-text { color: #f1f5f9 !important; }
    [data-ogsc] .eta-quote-box { background-color: #0f172a !important; border-color: #334155 !important; border-left-color: #ea580c !important; }
    [data-ogsc] .eta-quote-text { color: #cbd5e1 !important; }
    [data-ogsc] .eta-attachments-box { border-color: #334155 !important; }
    [data-ogsc] .eta-attachments-label { color: #cbd5e1 !important; }
    [data-ogsc] .eta-attachments-num { color: #94a3b8 !important; }
    [data-ogsc] .eta-attachments-item { color: #f1f5f9 !important; }
    [data-ogsc] .eta-footer { background-color: #0f172a !important; color: #94a3b8 !important; }
  </style>
</head>
<body class="eta-bg" style="margin:0;padding:0;background-color:#f1f5f9;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="eta-bg" style="background-color:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="eta-card" style="max-width:680px;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 14px rgba(15,23,42,0.06);">
          <!-- Pasek nagłówkowy ETA -->
          <tr>
            <td class="eta-header" style="background-color:#ea580c;background-image:linear-gradient(135deg,#ea580c 0%,#c2410c 100%);padding:18px 24px;color:#ffffff;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#ffffff;opacity:0.92;">
                      ETA Gliwice Sp. z o.o. · Dział Gwarancji i Serwisu
                    </div>
                    <div style="font-size:18px;font-weight:800;margin-top:4px;letter-spacing:0.01em;color:#ffffff;">
                      ${escapeHtml(subject || `Korespondencja w sprawie ${ticketNum}`)}
                    </div>
                  </td>
                  <td align="right" valign="top">
                    <span style="display:inline-block;background-color:rgba(255,255,255,0.22);border:1px solid rgba(255,255,255,0.45);color:#ffffff !important;font-family:Consolas,monospace;font-size:12px;font-weight:700;padding:5px 10px;border-radius:8px;white-space:nowrap;">
                      ${escapeHtml(ticketNum)}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          ${locationStr ? `
          <tr>
            <td class="eta-sub-header" style="background-color:#fff7ed;border-bottom:1px solid #fed7aa;padding:9px 24px;font-size:12px;color:#9a3412;">
              <strong>Obiekt / Lokalizacja:</strong> <span>${escapeHtml(locationStr)}</span>
              ${ticket?.priority ? ` &nbsp;·&nbsp; <strong>Priorytet:</strong> <span>${escapeHtml(ticket.priority)}</span>` : ''}
              ${ticket?.contract?.contract_number ? ` &nbsp;·&nbsp; <strong>Umowa:</strong> <span>${escapeHtml(ticket.contract.contract_number)}</span>` : ''}
            </td>
          </tr>` : ''}

          <!-- Część 1: Nasza oficjalna odpowiedź / stanowisko ETA -->
          <tr>
            <td class="eta-body-cell" style="padding:24px 26px 20px 26px;background-color:#ffffff;">
              <div class="eta-section-label" style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#059669;margin-bottom:10px;">
                Oficjalne stanowisko / Wiadomość z Zespołu Gwarancji ETA
              </div>
              <div class="eta-main-text" style="font-size:14px;line-height:1.65;color:#1e293b;white-space:pre-wrap;">${escapeHtml(mainResponse)}</div>
            </td>
          </tr>

          <!-- Część 2: Zamknięta w ramce treść zgłoszenia / wiadomość źródłowa -->
          ${quotedReport ? `
          <tr>
            <td class="eta-body-cell" style="padding:0 26px 24px 26px;background-color:#ffffff;">
              <div class="eta-quote-box" style="background-color:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #ea580c;border-radius:10px;padding:14px 18px;">
                <div class="eta-quote-title" style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;margin-bottom:8px;border-bottom:1px solid #e2e8f0;padding-bottom:6px;">
                  Załączona treść zgłoszenia / wiadomość źródłowa (Sprawa ${escapeHtml(ticketNum)})
                </div>
                <div class="eta-quote-text" style="font-size:12.5px;line-height:1.55;color:#475569;white-space:pre-wrap;font-family:'Segoe UI',Roboto,sans-serif;">${escapeHtml(quotedReport)}</div>
              </div>
            </td>
          </tr>` : ''}

          <!-- Załączniki pisma / korespondencji (oficjalny, tradycyjny format biurowy) -->
          ${attachments && attachments.length > 0 ? `
          <tr>
            <td class="eta-body-cell" style="padding:0 26px 20px 26px;background-color:#ffffff;">
              <div class="eta-attachments-box" style="border-top:1px solid #e2e8f0;padding-top:14px;margin-top:4px;">
                <div class="eta-attachments-label" style="font-size:12px;font-weight:700;color:#334155;margin-bottom:6px;letter-spacing:0.01em;">
                  Załączniki:
                </div>
                <table role="presentation" cellspacing="0" cellpadding="0" style="font-size:13px;line-height:1.6;color:#1e293b;">
                  ${attachments.map((a, idx) => {
                    const name = a.filename || a.original_name || a.name || 'Dokument';
                    return `<tr>
                      <td valign="top" class="eta-attachments-num" style="padding:2px 8px 2px 0;color:#64748b;font-size:12px;font-weight:600;">${idx + 1}.</td>
                      <td valign="top" class="eta-attachments-item" style="padding:2px 0;color:#1e293b;">${escapeHtml(name)}</td>
                    </tr>`;
                  }).join('')}
                </table>
              </div>
            </td>
          </tr>` : ''}

          <!-- Stopka korporacyjna -->
          <tr>
            <td class="eta-footer" style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 26px;font-size:11px;color:#64748b;line-height:1.5;">
              <strong class="eta-footer-strong" style="color:#334155;">ETA Gliwice Sp. z o.o.</strong> · ul. Jasna 14, 44-100 Gliwice · Konto obsługi zgłoszeń: <a href="mailto:serwis@etagliwice.pl" style="color:#ea580c;text-decoration:none;font-weight:600;">serwis@etagliwice.pl</a><br/>
              Prosimy o zachowanie numeru sprawy <strong class="eta-footer-strong" style="color:#334155;">${escapeHtml(ticketNum)}</strong> w temacie wiadomości przy dalszej korespondencji.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

export const sendWarrantyNotification = async ({
  to,
  subject,
  html,
  text,
  ticket = null,
  context = {},
  attachments = [],
  skipSync = false,
  syncAction = 'sent_notification',
  dedupeMinutes = 60
}) => {
  try {
    const cleanTo = String(to || '').trim().toLowerCase();
    const cleanSub = String(subject || '').trim();

    // 1. Zabezpieczenie przed podwójną / wielokrotną wysyłką identycznego maila do tego samego adresata
    if (!skipSync && cleanTo && cleanSub && !cleanSub.includes('[TEST]')) {
      const windowMin = Number(dedupeMinutes || 60);
      const recentCutoff = new Date(Date.now() - windowMin * 60000);
      const alreadySent = await WarrantyEmailSync.findOne({
        where: {
          direction: 'out',
          to_address: { [Op.like]: `%${cleanTo}%` },
          subject: cleanSub,
          action_taken: { [Op.ne]: 'error' },
          received_at: { [Op.gte]: recentCutoff }
        }
      });
      if (alreadySent) {
        console.log(`[Warranty Email Dedupe] Pominięto duplikat e-mail do ${cleanTo}: "${cleanSub}" (wysłano już o ${alreadySent.received_at})`);
        return { sent: false, duplicate: true, reason: 'Pominięto wysyłkę duplikatu e-mail.' };
      }
    }

    const useGraph = isWarrantyGraphProvider();
    const transporter = useGraph ? null : getMailTransporter();
    const styledHtml = (html && html.includes('<!DOCTYPE html>'))
      ? html
      : buildStyledWarrantyEmailHtml({ subject, text: text || html || '', ticket, attachments });

    if ((!useGraph && !transporter) || !to) {
      console.log(`[Warranty Email Notification] DO: ${to} | TEMAT: ${subject} | ZAŁĄCZNIKI: ${attachments?.length || 0}`);
      if (!skipSync && to) {
        try {
          await WarrantyEmailSync.create({
            message_id: `nosmtp-${Date.now()}`,
            direction: 'out',
            from_address: process.env.MICROSOFT_MAILBOX || process.env.SMTP_FROM || process.env.EMAIL_FROM || 'serwis@etagliwice.pl',
            to_address: to,
            subject: subject || '(Bez tematu)',
            text_body: text || '',
            html_body: styledHtml,
            error_message: !to ? 'Brak adresu odbiorcy' : 'Brak skonfigurowanego transportera SMTP',
            ticket_id: ticket?.id || null,
            ticket_number: ticket?.ticket_number || null,
            action_taken: 'error',
            received_at: new Date()
          });
        } catch (_) {}
      }
      return { sent: false, reason: !to ? 'Brak adresu odbiorcy' : 'Brak skonfigurowanego transportera SMTP', html: styledHtml };
    }

    const plainText = text || (html ? html.replace(/<[^>]+>/g, '') : '');
    let info;
    let fromAddress = process.env.MICROSOFT_MAILBOX || process.env.SMTP_FROM || process.env.EMAIL_FROM || '"ETA Gwarancje" <serwis@etagliwice.pl>';

    if (useGraph) {
      info = await sendWarrantyGraphEmail({
        to,
        subject,
        html: styledHtml,
        text: plainText,
        attachments
      });
      if (info?.from) fromAddress = info.from;
    } else {
      const mailOptions = {
        from: process.env.SMTP_FROM || process.env.EMAIL_FROM || '"ETA Gwarancje" <serwis@etagliwice.pl>',
        to,
        subject,
        text: plainText,
        html: styledHtml
      };

      if (Array.isArray(attachments) && attachments.length > 0) {
        mailOptions.attachments = attachments.map((att) => ({
          filename: att.filename || att.original_name || att.name,
          path: att.path || att.file_path,
          contentType: att.contentType || att.mime_type || undefined
        }));
      }

      fromAddress = mailOptions.from;
      info = await transporter.sendMail(mailOptions);
    }

    if (!skipSync) {
      try {
        const attachedNames = (Array.isArray(attachments) && attachments.length > 0)
          ? attachments.map((a) => a.filename || a.original_name || a.name || 'plik')
          : [];

        await WarrantyEmailSync.create({
          message_id: info?.messageId || `mail-notif-${Date.now()}`,
          direction: 'out',
          from_address: fromAddress,
          to_address: to,
          subject: subject || '(Bez tematu)',
          text_body: plainText,
          html_body: styledHtml,
          attachments_meta: attachedNames.length > 0 ? JSON.stringify(attachedNames) : null,
          ticket_id: ticket?.id || null,
          ticket_number: ticket?.ticket_number || null,
          action_taken: syncAction || 'sent_notification',
          error_message: null,
          received_at: new Date()
        });
      } catch (syncErr) {
        console.error('[sendWarrantyNotification] Błąd zapisu do WarrantyEmailSync:', syncErr.message);
      }
    }

    return { sent: true, messageId: info?.messageId || null, html: styledHtml };
  } catch (err) {
    if (!skipSync && to) {
      try {
        await WarrantyEmailSync.create({
          message_id: `err-${Date.now()}`,
          direction: 'out',
          from_address: process.env.SMTP_FROM || process.env.EMAIL_FROM || 'serwis@etagliwice.pl',
          to_address: to,
          subject: subject || '(Bez tematu)',
          text_body: text || '',
          html_body: null,
          error_message: err.message,
          ticket_id: ticket?.id || null,
          ticket_number: ticket?.ticket_number || null,
          action_taken: 'error',
          received_at: new Date()
        });
      } catch (_) {}
    }
    await logError({
      kind: 'notification_failure',
      message: `Błąd wysyłki e-mail do ${to}: ${err.message}`,
      stack: err.stack,
      context: { to, subject, attachments_count: attachments?.length || 0, ...context }
    });
    return { sent: false, reason: err.message };
  }
};

// ============================================================================================
// Generator numeru zgłoszenia: GW/{rok}/{numer budowy}/{sekwencja}
// ============================================================================================
export const generateTicketNumber = async (constructionNumber = 'MAIN') => {
  const year = new Date().getFullYear();
  const cNum = String(constructionNumber || 'MAIN').trim().toUpperCase();

  const [counter] = await WarrantyCounter.findOrCreate({
    where: { year, construction_number: cNum },
    defaults: { year, construction_number: cNum, last_seq: 0 }
  });

  await counter.increment('last_seq', { by: 1 });
  await counter.reload();

  const seq = String(counter.last_seq).padStart(4, '0');
  const number = cNum === 'MAIN' ? `GW/${year}/${seq}` : `GW/${year}/${cNum}/${seq}`;
  return { number, year, seq: counter.last_seq };
};

// ============================================================================================
// Kalkulacja terminów SLA w dniach roboczych (z polskimi świętami)
// ============================================================================================
const getEasterSunday = (year) => {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month, day));
};

export const isPolishHoliday = (date) => {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth();
  const d = date.getUTCDate();

  const fixed = [
    [0, 1], [0, 6], [4, 1], [4, 3], [7, 15], [10, 1], [10, 11], [11, 25], [11, 26]
  ];
  if (fixed.some(([fm, fd]) => fm === m && fd === d)) return true;

  const easter = getEasterSunday(y);
  const easterMonday = new Date(easter.getTime() + 86400000);
  const corpusChristi = new Date(easter.getTime() + 60 * 86400000);

  const isSame = (d1, d2) => d1.getUTCMonth() === d2.getUTCMonth() && d1.getUTCDate() === d2.getUTCDate();
  return isSame(date, easterMonday) || isSame(date, corpusChristi);
};

export const addBusinessDays = (startDate, count) => {
  let cur = new Date(startDate);
  let added = 0;
  while (added < count) {
    cur.setUTCDate(cur.getUTCDate() + 1);
    const day = cur.getUTCDay();
    if (day !== 0 && day !== 6 && !isPolishHoliday(cur)) {
      added++;
    }
  }
  return cur;
};

export const computeDueDate = (startedAt, duration, unit) => {
  const base = new Date(startedAt);
  if (!duration || duration <= 0) return base;
  if (unit === 'hours') {
    return new Date(base.getTime() + duration * 3600000);
  }
  if (unit === 'business_days' || unit === 'days_work') {
    return addBusinessDays(base, duration);
  }
  return new Date(base.getTime() + duration * 86400000);
};

// ============================================================================================
// Powiadomienia In-App (Dzwoneczek w eta_dashboard_pro) + opcjonalny e-mail dla użytkowników
// ============================================================================================
export const getTicketRecipientIds = (ticket) => {
  if (!ticket) return [];
  const ids = new Set();
  if (ticket.owner_id) ids.add(Number(ticket.owner_id));
  if (Array.isArray(ticket.owner_ids)) {
    ticket.owner_ids.forEach((id) => { if (Number(id)) ids.add(Number(id)); });
  } else if (typeof ticket.owner_ids === 'string') {
    try {
      const parsed = JSON.parse(ticket.owner_ids);
      if (Array.isArray(parsed)) parsed.forEach((id) => { if (Number(id)) ids.add(Number(id)); });
    } catch (_) {
      ticket.owner_ids.split(',').forEach((x) => { if (Number(x.trim())) ids.add(Number(x.trim())); });
    }
  }
  if (ticket.coordinator_id) ids.add(Number(ticket.coordinator_id));
  if (Array.isArray(ticket.coordinator_ids)) {
    ticket.coordinator_ids.forEach((id) => { if (Number(id)) ids.add(Number(id)); });
  } else if (typeof ticket.coordinator_ids === 'string') {
    try {
      const parsed = JSON.parse(ticket.coordinator_ids);
      if (Array.isArray(parsed)) parsed.forEach((id) => { if (Number(id)) ids.add(Number(id)); });
    } catch (_) {
      ticket.coordinator_ids.split(',').forEach((x) => { if (Number(x.trim())) ids.add(Number(x.trim())); });
    }
  }
  if (ticket.executor_id) ids.add(Number(ticket.executor_id));
  if (ticket.next_action_assignee_id) ids.add(Number(ticket.next_action_assignee_id));
  return Array.from(ids).filter(Boolean);
};

export const notifyWarrantyUsers = async ({
  userIds = [],
  includeManagers = false,
  excludeUserId = null,
  title,
  message,
  link = null,
  ticketId = null,
  sendEmail = false,
  ticket = null,
  dedupeHours = 12
}) => {
  try {
    const resolvedLink = link || (ticketId ? `/warranty/tickets/${ticketId}` : (ticket?.id ? `/warranty/tickets/${ticket.id}` : '/warranty'));
    const targetIds = new Set((userIds || []).map(Number).filter(Boolean));

    // Pobierz identyfikatory osób bezpośrednio przypisanych do tego zgłoszenia
    const assignedIds = ticket ? getTicketRecipientIds(ticket) : [];
    const hasAssignedRecipients = assignedIds.length > 0;

    // Jeśli nie podano ręcznie userIds, ale przekazano obiekt zgłoszenia ticket, bierzemy przypisanych
    if (ticket && targetIds.size === 0) {
      assignedIds.forEach((id) => targetIds.add(Number(id)));
    }

    const emailSettings = getEmailNotificationSettings();

    // ZASADA BEZWZGLĘDNA:
    // Jeśli zgłoszenie posiada przypisane osoby (właściciel, koordynator, wykonawca), powiadomienia
    // (zarówno dzwoneczek w aplikacji, jak i e-maile) otrzymują WYŁĄCZNIE osoby przypisane do tej sprawy.
    // Pozostali użytkownicy (w tym nieprzypisani menedżerowie czy admini) NIE otrzymują powiadomień.
    // Jedynie gdy sprawa NIE MA żadnego przypisanego opiekuna (targetIds.size === 0),
    // powiadamiamy w Dzwoneczku koordynatorów i kierowników, aby sprawa nie pozostała bez opieki.
    if (targetIds.size === 0 && includeManagers) {
      const roles = await WarrantyRole.findAll({
        where: { role: { [Op.in]: ['administrator', 'koordynator', 'kierownik'] } }
      });
      roles.forEach((r) => { if (r.user_id) targetIds.add(Number(r.user_id)); });

      const admins = await User.findAll({ where: { is_admin: true } });
      admins.forEach((a) => { if (a.id) targetIds.add(Number(a.id)); });
    }

    if (excludeUserId) targetIds.delete(Number(excludeUserId));
    if (targetIds.size === 0) return { notified: 0 };

    // BEZWZGLĘDNA BRAMKA BEZPIECZEŃSTWA:
    // Tylko osoby z aktywną rolą w module Gwarancji (lub administratorzy systemu) mogą otrzymać powiadomienie.
    // Osoby z rolą 'brak_dostepu' lub bez przypisanej roli w warranty_roles są natychmiast wykluczane.
    const activeRoles = await WarrantyRole.findAll({
      where: {
        user_id: { [Op.in]: Array.from(targetIds) },
        role: { [Op.in]: ['administrator', 'koordynator', 'kierownik', 'serwisant', 'kierownictwo'] }
      }
    });
    const allowedUserIds = new Set(activeRoles.map((r) => Number(r.user_id)));

    // Administratorzy systemu (User.is_admin = true lub username = 'admin') również posiadają pełen dostęp
    const adminUsers = await User.findAll({
      where: {
        [Op.or]: [{ is_admin: true }, { username: 'admin' }],
        id: { [Op.in]: Array.from(targetIds) }
      }
    });
    adminUsers.forEach((a) => allowedUserIds.add(Number(a.id)));

    // Odfiltruj ostateczną listę: wyłącznie użytkownicy z potwierdzonym dostępem do modułu Gwarancji
    const finalIds = Array.from(targetIds).filter((uid) => allowedUserIds.has(uid));
    if (finalIds.length === 0) return { notified: 0 };

    const users = await MainUser.findAll({ where: { id: { [Op.in]: finalIds } } }).catch(() => []);
    const userMap = new Map(users.map((u) => [Number(u.id), u]));

    let notifiedCount = 0;
    const dedupeCutoff = dedupeHours > 0 ? new Date(Date.now() - dedupeHours * 3600000) : null;

    for (const uid of finalIds) {
      try {
        const u = userMap.get(uid);
        if (!u) continue;

        const prefs = (u && typeof u.preferences === 'object' ? u.preferences : {}) || {};
        const notifs = (prefs && typeof prefs.notifications === 'object' ? prefs.notifications : {}) || {};

        // 1. Sprawdzenie uprawnień do powiadomień w aplikacji (Dzwoneczek)
        let inAppEnabled = prefs.app_notifications !== false;
        if (prefs.notify_warranty === false) inAppEnabled = false;
        if (notifs.warranty && notifs.warranty.inApp !== undefined) {
          inAppEnabled = Boolean(notifs.warranty.inApp);
        }

        // 2. Sprawdzenie uprawnień do powiadomień e-mail
        let emailEnabled = prefs.email_notifications !== false;
        if (prefs.notify_warranty === false) emailEnabled = false;
        if (notifs.warranty && notifs.warranty.email !== undefined) {
          emailEnabled = Boolean(notifs.warranty.email);
        }

        // BEZWZGLĘDNA BRAMKA WYSYŁKI E-MAIL:
        // 1) Jeśli sprawa ma przypisanych opiekunów (hasAssignedRecipients):
        //    E-mail może otrzymać WYŁĄCZNIE osoba przypisana (assignedIds.includes(uid)).
        //    Osoby nieprzypisane (nawet jeśli są adminami, kierownikami czy koordynatorami) NIGDY NIE OTRZYMUJĄ MAILA!
        // 2) Jeśli sprawa NIE MA ŻADNEGO przypisanego opiekuna (!hasAssignedRecipients):
        //    E-mail może wyjść TYLKO i WYŁĄCZNIE wtedy, gdy administrator włączył opcję `notifyUnassignedByEmail` w ustawieniach,
        //    i odbiorca posiada rolę 'koordynator' (nie wysyłamy do całego zespołu!).
        //    Domyślnie nikt nie dostaje maila o nieprzypisanej sprawie — powiadomienie trafia jedynie do Dzwoneczka w systemie.
        const userIsAssignedToTicket = assignedIds.includes(uid);
        const userRoleObj = activeRoles.find((r) => Number(r.user_id) === uid);
        const userRole = userRoleObj ? userRoleObj.role : (adminUsers.some((a) => Number(a.id) === uid) ? 'administrator' : null);

        const allowEmailForUnassigned = !hasAssignedRecipients &&
          Boolean(emailSettings?.notifyUnassignedByEmail) &&
          userRole === 'koordynator';

        const canDeliverEmail = sendEmail && emailEnabled && Boolean(u?.email) && (
          !ticket || // jeśli to alert ogólny bez kontekstu sprawy
          userIsAssignedToTicket ||
          allowEmailForUnassigned
        );

        if (dedupeCutoff) {
          const existing = await MainAppNotification.findOne({
            where: {
              user_id: uid,
              title,
              createdAt: { [Op.gte]: dedupeCutoff }
            }
          });
          if (existing) continue;
        }

        if (inAppEnabled) {
          await MainAppNotification.create({
            user_id: uid,
            title: String(title || 'Powiadomienie Gwarancji').slice(0, 250),
            message: String(message || ''),
            module_type: 'warranty',
            link: resolvedLink,
            is_read: false
          });
          notifiedCount++;
        }

        if (canDeliverEmail) {
          await sendWarrantyNotification({
            to: u.email,
            subject: title,
            text: `${message}\n\nLink do systemu: http://192.168.2.18:8000${resolvedLink}`,
            ticket,
            dedupeMinutes: Math.max(30, dedupeHours * 60)
          });
        }
      } catch (uErr) {
        console.warn(`[Warranty Notify] Błąd powiadomienia użytkownika #${uid}:`, uErr.message);
      }
    }

    return { notified: notifiedCount };
  } catch (err) {
    console.warn('[Warranty Notify Error]:', err.message);
    return { notified: 0, error: err.message };
  }
};

// ============================================================================================
// Nadzór terminów SLA, ponagleń i braku aktywności w tle (cykl minutowy)
// ============================================================================================
export const runSlaCycle = async () => {
  try {
    const runningTimers = await WarrantyTimer.findAll({
      where: { status: 'running' },
      include: [
        { model: WarrantyTicket, as: 'ticket' },
        { model: WarrantySlaRule, as: 'slaRule' }
      ]
    });

    const now = Date.now();
    for (const timer of runningTimers) {
      const due = new Date(timer.current_due).getTime();
      const diff = due - now;
      const rule = timer.slaRule || null;

      if (diff <= 0) {
        if (!timer.breach_sent) {
          timer.breach_sent = true;
          await timer.save();
          if (timer.ticket) {
            timer.ticket.sla_breached = true;
            await timer.ticket.save();
            await WarrantyEvent.create({
              ticket_id: timer.ticket.id,
              kind: 'sla_breached',
              title: `Przekroczenie terminu SLA: ${timer.label}`,
              details: `Termin upłynął: ${new Date(timer.current_due).toLocaleString('pl-PL')}. Sprawa oznaczona jako przeterminowana.`,
              audience: 'internal'
            });

            const recIds = getTicketRecipientIds(timer.ticket);
            await notifyWarrantyUsers({
              userIds: recIds,
              includeManagers: recIds.length === 0,
              title: `[SLA Przekroczenie] Upłynął termin: ${timer.ticket.ticket_number} (${timer.label})`,
              message: `W sprawie ${timer.ticket.ticket_number} (${timer.ticket.station_location || timer.ticket.title || 'Obiekt'}) upłynął termin umowny SLA: "${timer.label}" (${new Date(timer.current_due).toLocaleString('pl-PL')}). Wymagane natychmiastowe podjęcie działań!`,
              link: `/warranty/tickets/${timer.ticket.id}`,
              sendEmail: true,
              ticket: timer.ticket,
              dedupeHours: 12
            });
          }
        }

        // Automatyczna eskalacja wg ustawień reguły SLA (escalation_user_id + escalation_after_hours)
        const escUserId = rule?.escalation_user_id ? Number(rule.escalation_user_id) : null;
        const escAfterHours = Number(rule?.escalation_after_hours ?? 0);
        const overdueMs = now - due;
        if (escUserId && !timer.escalated_at && overdueMs >= escAfterHours * 3600000) {
          timer.escalated_at = new Date();
          await timer.save();
          if (timer.ticket) {
            await WarrantyEvent.create({
              ticket_id: timer.ticket.id,
              kind: 'sla_escalation',
              title: `Eskalacja SLA: ${timer.label}`,
              details: `Przekroczenie terminu o ponad ${escAfterHours}h (termin: ${new Date(timer.current_due).toLocaleString('pl-PL')}). Automatyczna eskalacja zgodnie z regułą kontraktu.`,
              audience: 'internal'
            });

            await notifyWarrantyUsers({
              userIds: [escUserId, ...getTicketRecipientIds(timer.ticket)],
              title: `[ESKALACJA SLA] ${timer.ticket.ticket_number} — przekroczono "${timer.label}"`,
              message: `Automatyczna eskalacja SLA w sprawie ${timer.ticket.ticket_number} (${timer.ticket.station_location || timer.ticket.title || 'Obiekt'}). Termin "${timer.label}" minął ${new Date(timer.current_due).toLocaleString('pl-PL')} (próg eskalacji: +${escAfterHours}h).`,
              link: `/warranty/tickets/${timer.ticket.id}`,
              sendEmail: true,
              ticket: timer.ticket,
              dedupeHours: 6
            });
          }
        }
      } else {
        // Indywidualne progi ostrzeżeń z reguły SLA (warn_before_hours, np. [24, 4]) lub domyślne [24]
        let thresholds = [24];
        if (rule && Array.isArray(rule.warn_before_hours) && rule.warn_before_hours.length > 0) {
          thresholds = rule.warn_before_hours.map(Number).filter((n) => n > 0).sort((a, b) => b - a);
        } else if (rule && typeof rule.warn_before_hours === 'string' && rule.warn_before_hours.trim()) {
          try {
            const parsed = JSON.parse(rule.warn_before_hours);
            if (Array.isArray(parsed) && parsed.length > 0) {
              thresholds = parsed.map(Number).filter((n) => n > 0).sort((a, b) => b - a);
            }
          } catch (_) {
            const nums = rule.warn_before_hours.split(',').map((x) => Number(x.trim())).filter((n) => n > 0);
            if (nums.length > 0) thresholds = nums.sort((a, b) => b - a);
          }
        }

        const alreadyWarned = Array.isArray(timer.warned_thresholds) ? [...timer.warned_thresholds].map(Number) : [];
        let triggeredThreshold = null;

        for (const h of thresholds) {
          if (diff <= h * 3600000 && !alreadyWarned.includes(h)) {
            alreadyWarned.push(h);
            triggeredThreshold = h;
          }
        }

        if (triggeredThreshold !== null || (diff <= 24 * 3600000 && !timer.warning_sent && alreadyWarned.length === 0)) {
          const warnH = triggeredThreshold || 24;
          if (!alreadyWarned.includes(warnH)) alreadyWarned.push(warnH);
          timer.warning_sent = true;
          timer.warned_thresholds = alreadyWarned;
          await timer.save();

          if (timer.ticket) {
            timer.ticket.sla_warning = true;
            await timer.ticket.save();
            const hoursLeft = Math.max(0.1, Math.round((diff / 3600000) * 10) / 10);
            await WarrantyEvent.create({
              ticket_id: timer.ticket.id,
              kind: 'sla_warning',
              title: `Ostrzeżenie SLA (próg ${warnH}h): zbliża się termin "${timer.label}"`,
              details: `Pozostało ok. ${hoursLeft}h (próg alarmowy: ${warnH}h przed terminem ${new Date(timer.current_due).toLocaleString('pl-PL')}).`,
              audience: 'internal'
            });

            const recIds = getTicketRecipientIds(timer.ticket);
            if (rule?.escalation_user_id && warnH <= 4) {
              recIds.push(Number(rule.escalation_user_id));
            }
            await notifyWarrantyUsers({
              userIds: recIds,
              includeManagers: recIds.length === 0,
              title: `[SLA Ostrzeżenie] Zbliża się termin: ${timer.ticket.ticket_number} (-${warnH}h)`,
              message: `W sprawie ${timer.ticket.ticket_number} pozostało ok. ${hoursLeft}h (próg ostrzegawczy ${warnH}h) do upływu terminu "${timer.label}" (do: ${new Date(timer.current_due).toLocaleString('pl-PL')}).`,
              link: `/warranty/tickets/${timer.ticket.id}`,
              sendEmail: timer.ticket.priority === 'P1' || warnH <= 4,
              ticket: timer.ticket,
              dedupeHours: Math.max(2, Math.min(12, Math.floor(warnH / 2)))
            });
          }
        }
      }
    }

    // Przypomnienia cykliczne dla otwartych zgłoszeń:
    // 1) brak aktywności (inactivity reminder)
    // 2) przeterminowane next_action_due
    // 3) przeterminowany termin odpowiedzi producenta (ponaglenie producenta)
    //
    // ZASADY (deterministyczne, niezależne od tego czy użytkownik usunął/przeczytał powiadomienie):
    // - Każde przypomnienie jest wysyłane JEDEN RAZ dla danego stanu sprawy (fingerprint),
    //   np. dla konkretnej daty terminu albo konkretnego momentu ostatniej aktywności.
    // - Ponowienie (reminder) tylko po upływie REMINDER_REPEAT_HOURS dla tego samego stanu.
    // - Zmiana stanu (nowy termin, nowa aktywność w sprawie) => licznik startuje od nowa.
    // - Przypomnienia cykliczne wysyłane są wyłącznie w godzinach pracy (pn–pt 7:00–16:00),
    //   aby nie generować alertów w nocy i w weekendy. Alarmy SLA (wyżej) działają zawsze.
    if (!isWorkingHoursNow()) return;

    const openTickets = await WarrantyTicket.findAll({
      where: { status: { [Op.notIn]: ['Zamknięte'] } }
    });

    for (const ticket of openTickets) {
      const recIds = getTicketRecipientIds(ticket);
      const lastActivityRaw = ticket.updated_at || ticket.received_at;
      const lastActivityMs = new Date(lastActivityRaw).getTime();
      const hoursInactive = (now - lastActivityMs) / 3600000;
      const daysInactive = Math.floor(hoursInactive / 24);
      const activityFp = new Date(lastActivityRaw).toISOString();

      // Sprawy oczekujące wyłącznie na formalne zamknięcie nie generują alertów o braku aktywności
      const skipInactivity = ticket.status === 'Do zamknięcia';

      // Krytyczne P1 bez akcji >= 12h lub pozostałe zgłoszenia bez akcji >= 3 dni
      if (!skipInactivity && ticket.priority === 'P1' && hoursInactive >= 12) {
        if (await shouldSendReminder(ticket.id, 'inactivity', activityFp, REMINDER_REPEAT_HOURS.inactivityP1, `[PILNE] Brak aktywności w P1: ${ticket.ticket_number}`)) {
          await notifyWarrantyUsers({
            userIds: recIds,
            includeManagers: recIds.length === 0,
            title: `[PILNE] Brak aktywności w P1: ${ticket.ticket_number}`,
            message: `Zgłoszenie krytyczne ${ticket.ticket_number} (${ticket.title || ticket.station_location || ''}) nie miało żadnej aktualizacji od ${Math.round(hoursInactive)} godz. Status: ${ticket.status}.`,
            link: `/warranty/tickets/${ticket.id}`,
            sendEmail: false,
            ticket,
            dedupeHours: 1
          });
        }
      } else if (!skipInactivity && daysInactive >= 3) {
        if (await shouldSendReminder(ticket.id, 'inactivity', activityFp, REMINDER_REPEAT_HOURS.inactivity, `[UWAGA] Brak aktywności: ${ticket.ticket_number}`)) {
          await notifyWarrantyUsers({
            userIds: recIds,
            includeManagers: recIds.length === 0,
            title: `[UWAGA] Brak aktywności: ${ticket.ticket_number}`,
            message: `W sprawie ${ticket.ticket_number} (${ticket.title || ticket.station_location || ''}) nie odnotowano działań od ${daysInactive} dni. Zweryfikuj postęp lub wyślij ponaglenie.`,
            link: `/warranty/tickets/${ticket.id}`,
            sendEmail: false,
            ticket,
            dedupeHours: 1
          });
        }
      }

      // Przeterminowane najbliższe działanie (next_action_due) — jeden raz na dany termin
      if (ticket.next_action_due && new Date(ticket.next_action_due).getTime() < now) {
        const dueFp = new Date(ticket.next_action_due).toISOString();
        if (await shouldSendReminder(ticket.id, 'next_action_overdue', dueFp, REMINDER_REPEAT_HOURS.nextAction, `[TERMIN] Minął termin działania w sprawie ${ticket.ticket_number}`)) {
          await notifyWarrantyUsers({
            userIds: recIds,
            includeManagers: recIds.length === 0,
            title: `[TERMIN] Minął termin działania w sprawie ${ticket.ticket_number}`,
            message: `Zaplanowane działanie "${ticket.next_action || 'Weryfikacja'}" miało termin na ${new Date(ticket.next_action_due).toLocaleString('pl-PL')}. Zaktualizuj termin lub oznacz działanie jako wykonane.`,
            link: `/warranty/tickets/${ticket.id}`,
            sendEmail: false,
            ticket,
            dedupeHours: 1
          });
        }
      }

      // Przeterminowana deklarowana odpowiedź producenta — jeden raz na dany termin
      if (ticket.vendor_declared_response_due && new Date(ticket.vendor_declared_response_due).getTime() < now) {
        const vFp = new Date(ticket.vendor_declared_response_due).toISOString();
        if (await shouldSendReminder(ticket.id, 'vendor_overdue', vFp, REMINDER_REPEAT_HOURS.vendor, `[PONAGLENIE] Wymagane ponaglenie producenta: ${ticket.ticket_number}`)) {
          await notifyWarrantyUsers({
            userIds: recIds,
            includeManagers: recIds.length === 0,
            title: `[PONAGLENIE] Wymagane ponaglenie producenta: ${ticket.ticket_number}`,
            message: `Minął deklarowany termin odpowiedzi producenta/podwykonawcy (${new Date(ticket.vendor_declared_response_due).toLocaleString('pl-PL')}) w sprawie ${ticket.ticket_number}. Wyślij pismo ponaglające.`,
            link: `/warranty/tickets/${ticket.id}`,
            sendEmail: false,
            ticket,
            dedupeHours: 1
          });
        }
      }
    }
  } catch (err) {
    console.error('[SLA Cycle Error]', err.message);
  }
};

// ============================================================================================
// Kontrola częstotliwości przypomnień cyklicznych
// ============================================================================================
// Co ile godzin wolno PONOWIĆ to samo przypomnienie, jeśli stan sprawy się nie zmienił
// (0 = nigdy nie ponawiaj, wyślij tylko raz).
export const REMINDER_REPEAT_HOURS = {
  inactivityP1: 72,  // P1 bez aktywności: raz, potem co 3 dni
  inactivity: 168,   // P2/P3 bez aktywności: raz, potem co 7 dni
  nextAction: 168,   // minięty termin działania: raz, potem co 7 dni (do zmiany terminu)
  vendor: 72         // brak odpowiedzi producenta: raz, potem co 3 dni
};

const isWorkingHoursNow = () => {
  const d = new Date();
  const day = d.getDay(); // 0 = niedziela, 6 = sobota
  const h = d.getHours();
  return day >= 1 && day <= 5 && h >= 7 && h < 16;
};

const shouldSendReminder = async (ticketId, key, fingerprint, repeatHours = 0, seedTitle = null) => {
  try {
    const nowDate = new Date();
    const fp = String(fingerprint || '').slice(0, 120);
    const state = await WarrantyNotifyState.findOne({ where: { ticket_id: ticketId, notify_key: key } });

    if (!state) {
      // Pierwsze uruchomienie po wdrożeniu: jeśli identyczne przypomnienie było już wysłane
      // w ciągu ostatnich `repeatHours`, tylko zapisujemy stan (bez ponownej wysyłki).
      let lastSent = null;
      if (seedTitle && repeatHours > 0) {
        const recent = await MainAppNotification.findOne({
          where: { title: seedTitle, createdAt: { [Op.gte]: new Date(nowDate.getTime() - repeatHours * 3600000) } },
          order: [['createdAt', 'DESC']]
        }).catch(() => null);
        if (recent) lastSent = recent.createdAt || recent.created_at || nowDate;
      }
      await WarrantyNotifyState.create({
        ticket_id: ticketId, notify_key: key, fingerprint: fp,
        last_sent_at: lastSent || nowDate, sent_count: 1
      });
      return !lastSent;
    }
    if (state.fingerprint !== fp) {
      // Stan sprawy się zmienił (nowy termin / nowa aktywność) — nowe, jednorazowe powiadomienie
      await state.update({ fingerprint: fp, last_sent_at: nowDate, sent_count: 1 });
      return true;
    }
    if (repeatHours > 0 && nowDate.getTime() - new Date(state.last_sent_at).getTime() >= repeatHours * 3600000) {
      await state.update({ last_sent_at: nowDate, sent_count: (state.sent_count || 1) + 1 });
      return true;
    }
    return false;
  } catch (e) {
    // W razie problemu z tabelą stanu NIE wysyłamy (lepiej pominąć niż zaspamować)
    console.warn('[Warranty Reminder State]', e.message);
    return false;
  }
};

// ============================================================================================
// Domyślne szablony pism formalnych
// ============================================================================================
const SIGN = '\n\nZ poważaniem,\nZespół Obsługi Gwarancji ETA Sp. z o.o.';

export const DEFAULT_TEMPLATES = [
  { key: 'plk_ack', audience: 'plk', name: 'Potwierdzenie przyjęcia zgłoszenia', sort_order: 1,
    subject: 'Potwierdzenie przyjęcia zgłoszenia {{ticket_number}}',
    body: 'Szanowni Państwo,\n\npotwierdzamy przyjęcie zgłoszenia dotyczącego urządzenia: {{device}} ({{location}}), data wpływu: {{received_at}}.\nZgłoszeniu nadano numer sprawy: {{ticket_number}} (umowa {{contract_number}}, {{task_name}}).\n\nOsobą prowadzącą sprawę jest {{owner}}. Sprawa została skierowana do weryfikacji technicznej — o dalszych działaniach będziemy Państwa informować.' + SIGN + '\n\n--- Zarejestrowana treść zgłoszenia ---\n{{description}}' },
  { key: 'plk_plan', audience: 'plk', name: 'Informacja o planowanych działaniach i terminie realizacji', sort_order: 2,
    subject: 'Planowane działania i termin realizacji - {{ticket_number}}',
    body: 'Szanowni Państwo,\n\nw związku ze zgłoszeniem {{ticket_number}} ({{device}}, {{location}}) informujemy o zaplanowanych działaniach serwisowych: {{resolution_or_action}}.\nPlanowany termin realizacji (usunięcia usterki): {{realization_due}}.' + SIGN },
  { key: 'plk_diag', audience: 'plk', name: 'Informacja o diagnostyce lub przyczynie zewnętrznej', sort_order: 3,
    subject: 'Wynik diagnostyki i plan realizacji - {{ticket_number}}',
    body: 'Szanowni Państwo,\n\nw sprawie {{ticket_number}} ({{device}}, {{location}}) przeprowadzono diagnostykę techniczną.\nRozstrzygnięcie / ustalenia: {{liability}}.\nUzasadnienie / dowody: {{liability_evidence}}\nPlanowany sposób i termin realizacji (Krok 5): {{resolution_or_action}} (termin: {{realization_due}}).' + SIGN },
  { key: 'plk_done', audience: 'plk', name: 'Informacja o usunięciu wady / zakończeniu', sort_order: 4,
    subject: 'Usunięcie wady / zakończenie sprawy {{ticket_number}}',
    body: 'Szanowni Państwo,\n\ninformujemy o usunięciu wady zgłoszonej w sprawie {{ticket_number}} ({{device}}, {{location}}).\nSposób rozwiązania: {{resolution_type}}.\nData wykonania naprawy: {{repair_date}}. Protokół odbioru: {{protocol_number}}.\nWynik weryfikacji końcowej: {{verification_result}}\n\nProsimy o potwierdzenie zakończenia sprawy.' + SIGN },
  { key: 'vendor_claim', audience: 'vendor', name: 'Przekazanie reklamacji i dokumentacji technicznej', sort_order: 5,
    subject: 'Reklamacja urządzenia - {{ticket_number}} - {{device}}',
    body: 'Szanowni Państwo,\n\nprzekazujemy reklamację urządzenia: {{device}}, nr seryjny: {{serial}}, lokalizacja: {{location}} (data zgłoszenia przez klienta: {{received_at}}).\n\nW załączeniu przesyłamy dokumentację techniczną, zdjęcia i pomiary. Prosimy o potwierdzenie przyjęcia reklamacji oraz podanie terminu odpowiedzi i usunięcia wady.\nNumer sprawy ETA: {{ticket_number}}.' + SIGN + '\n\n--- Zarejestrowana treść zgłoszenia ---\n{{description}}' },
  { key: 'vendor_chase', audience: 'vendor', name: 'Ponaglenie w sprawie braku odpowiedzi', sort_order: 6,
    subject: 'PONAGLENIE - {{ticket_number}} - {{device}}',
    body: 'Szanowni Państwo,\n\nw nawiązaniu do reklamacji {{ticket_number}} ({{device}}, nr seryjny: {{serial}}) z dnia {{received_at}} uprzejmie ponaglamy o odpowiedź.\nDeklarowany przez Państwa termin odpowiedzi: {{vendor_declared_response_due}}.\n\nZobowiązania ETA wobec klienta biegną niezależnie, dlatego prosimy o pilne stanowisko.' + SIGN },
  { key: 'vendor_report', audience: 'vendor', name: 'Żądanie raportu z czynności serwisowych', sort_order: 7,
    subject: 'Prośba o raport serwisowy - {{ticket_number}}',
    body: 'Szanowni Państwo,\n\nprosimy o przekazanie raportu z czynności serwisowych wykonanych w sprawie {{ticket_number}} ({{device}}, nr seryjny: {{serial}}), zawierającego: przyczynę usterki, zakres wykonanych prac, wykorzystane części oraz pomiary po naprawie.' + SIGN },
  { key: 'vendor_confirm', audience: 'vendor', name: 'Potwierdzenie wykonania i wyniku naprawy', sort_order: 8,
    subject: 'Potwierdzenie wykonania naprawy - {{ticket_number}}',
    body: 'Szanowni Państwo,\n\npotwierdzamy wykonanie naprawy w sprawie {{ticket_number}} ({{device}}, {{location}}). Data naprawy: {{repair_date}}.\nWynik weryfikacji: {{verification_result}}\n\nDziękujemy za współpracę.' + SIGN }
];

export const seedTemplates = async () => {
  for (const t of DEFAULT_TEMPLATES) {
    const [tpl, created] = await WarrantyTemplate.findOrCreate({ where: { key: t.key }, defaults: t });
    if (!created && (tpl.body.includes('Opis zgłoszenia: {{description}}\n\nOsobą') || tpl.body.includes('Planowany termin: {{next_action_due}}') || !tpl.body.includes('realization_due') && ['plk_plan', 'plk_diag'].includes(t.key))) {
      await tpl.update({ subject: t.subject, body: t.body, name: t.name });
    }
  }
};

export const renderTemplate = (text, ctx) =>
  String(text || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (ctx[k] !== undefined && ctx[k] !== null && ctx[k] !== '' ? ctx[k] : '[brak: ' + k + ']'));

// ============================================================================================
// Inicjalizacja modułu (tabele, szablony, cykl SLA)
// ============================================================================================
const safeAlter = async (sql) => {
  try { await sequelize.query(sql); } catch (_) {}
};

let cronHandle = null;
export const initWarranty = async () => {
  try {
    for (const model of allWarrantyModels) await model.sync();

    // Bezpieczne migracje kolumn dla istniejącej bazy eta_warranty
    const migrations = [
      'ALTER TABLE warranty_tickets ADD COLUMN confirmed_at DATETIME NULL AFTER received_at',
      'ALTER TABLE warranty_tickets ADD COLUMN occurred_at DATETIME NULL AFTER received_at',
      'ALTER TABLE warranty_tickets ADD COLUMN product_id INT NULL AFTER device_id',
      'ALTER TABLE warranty_tickets ADD COLUMN main_issue_id INT NULL AFTER product_id',
      'ALTER TABLE warranty_tickets ADD COLUMN main_issue_number VARCHAR(50) NULL AFTER main_issue_id',
      'ALTER TABLE warranty_tickets ADD COLUMN vendor_id INT NULL AFTER device_id',
      'ALTER TABLE warranty_tickets ADD COLUMN title VARCHAR(255) NULL AFTER vendor_id',
      'ALTER TABLE warranty_tickets ADD COLUMN reporter VARCHAR(150) NULL AFTER client_reference',
      'ALTER TABLE warranty_tickets ADD COLUMN contact_person VARCHAR(150) NULL AFTER reporter',
      'ALTER TABLE warranty_tickets ADD COLUMN pkp_unit VARCHAR(255) NULL AFTER contact_person',
      'ALTER TABLE warranty_tickets ADD COLUMN location_text VARCHAR(255) NULL AFTER station_location',
      'ALTER TABLE warranty_tickets ADD COLUMN line_number VARCHAR(60) NULL AFTER line_km',
      'ALTER TABLE warranty_tickets ADD COLUMN kilometer VARCHAR(60) NULL AFTER line_number',
      'ALTER TABLE warranty_tickets ADD COLUMN station VARCHAR(150) NULL AFTER kilometer',
      'ALTER TABLE warranty_tickets ADD COLUMN branch VARCHAR(100) NULL AFTER station',
      'ALTER TABLE warranty_tickets ADD COLUMN traffic_impact VARCHAR(255) NULL AFTER branch',
      'ALTER TABLE warranty_tickets ADD COLUMN warranty_basis VARCHAR(80) NULL AFTER traffic_impact',
      'ALTER TABLE warranty_tickets ADD COLUMN owner_ids TEXT NULL AFTER owner_id',
      'ALTER TABLE warranty_tickets ADD COLUMN coordinator_id INT NULL AFTER owner_ids',
      'ALTER TABLE warranty_tickets ADD COLUMN coordinator_ids TEXT NULL AFTER coordinator_id',
      'ALTER TABLE warranty_tickets ADD COLUMN vendor_declared_response_due DATETIME NULL AFTER next_action_assignee_id',
      'ALTER TABLE warranty_tickets ADD COLUMN vendor_declared_fix_due DATETIME NULL AFTER vendor_declared_response_due',
      'ALTER TABLE warranty_tickets ADD COLUMN resolution_type VARCHAR(150) NULL AFTER close_reason',
      'ALTER TABLE warranty_tickets ADD COLUMN client_response_summary TEXT NULL AFTER client_response_date',
      'ALTER TABLE warranty_tickets ADD COLUMN service_cost DECIMAL(12,2) NULL AFTER client_response_summary',
      'ALTER TABLE warranty_sla_rules ADD COLUMN start_event VARCHAR(30) DEFAULT "received" AFTER unit',
      'ALTER TABLE warranty_sla_rules ADD COLUMN priority VARCHAR(30) NULL AFTER applies_to_priority',
      'ALTER TABLE warranty_sla_rules ADD COLUMN warn_before_hours LONGTEXT NULL AFTER priority',
      'ALTER TABLE warranty_sla_rules ADD COLUMN escalation_user_id INT NULL AFTER warn_before_hours',
      'ALTER TABLE warranty_sla_rules ADD COLUMN escalation_after_hours INT NULL AFTER escalation_user_id',
      'ALTER TABLE warranty_sla_rules ADD COLUMN active TINYINT(1) DEFAULT 1 AFTER escalation_after_hours',
      'ALTER TABLE warranty_vendors ADD COLUMN service_contact TEXT NULL AFTER phone',
      'ALTER TABLE warranty_vendors ADD COLUMN complaint_rules TEXT NULL AFTER service_contact',
      'ALTER TABLE warranty_vendor_guarantees ADD COLUMN scope VARCHAR(255) NULL AFTER guarantee_number',
      'ALTER TABLE warranty_vendor_guarantees ADD COLUMN response_hours INT NULL AFTER end_date',
      'ALTER TABLE warranty_vendor_guarantees ADD COLUMN fix_days INT NULL AFTER response_hours',
      'ALTER TABLE warranty_vendor_guarantees ADD COLUMN claim_rules TEXT NULL AFTER claim_contact',
      'ALTER TABLE warranty_tasks ADD COLUMN scope VARCHAR(30) DEFAULT "internal" AFTER description',
      'ALTER TABLE warranty_timers ADD COLUMN party VARCHAR(20) DEFAULT "client" AFTER sla_rule_id',
      'ALTER TABLE warranty_timers ADD COLUMN notes TEXT NULL AFTER label',
      'ALTER TABLE warranty_error_logs ADD COLUMN resolved TINYINT(1) DEFAULT 0 AFTER context',
      'ALTER TABLE warranty_error_logs ADD COLUMN resolved_at DATETIME NULL AFTER resolved',
      'ALTER TABLE warranty_drafts ADD COLUMN attachment_ids TEXT NULL AFTER sent_at',
      'ALTER TABLE warranty_email_syncs ADD COLUMN attachments_meta TEXT NULL AFTER error_message',
      'ALTER TABLE warranty_tickets ADD COLUMN coordinate_x DECIMAL(10,6) NULL AFTER station',
      'ALTER TABLE warranty_tickets ADD COLUMN coordinate_y DECIMAL(10,6) NULL AFTER coordinate_x',
      'ALTER TABLE warranty_tickets ADD COLUMN failure_cause VARCHAR(255) NULL AFTER warranty_basis',
      'ALTER TABLE warranty_devices ADD COLUMN coordinate_x DECIMAL(10,6) NULL AFTER line_track_km',
      'ALTER TABLE warranty_devices ADD COLUMN coordinate_y DECIMAL(10,6) NULL AFTER coordinate_x',
      'ALTER TABLE warranty_timers ADD COLUMN escalated_at DATETIME NULL AFTER breach_sent',
      'ALTER TABLE warranty_timers ADD COLUMN warned_thresholds LONGTEXT NULL AFTER escalated_at',
      'ALTER TABLE warranty_email_syncs ADD COLUMN is_hidden TINYINT(1) DEFAULT 0 AFTER received_at',
      'ALTER TABLE warranty_email_syncs ADD COLUMN hidden_reason VARCHAR(255) NULL AFTER is_hidden',
      'ALTER TABLE warranty_drafts ADD COLUMN smtp_status VARCHAR(30) NULL AFTER attachment_ids',
      'ALTER TABLE warranty_drafts ADD COLUMN smtp_error TEXT NULL AFTER smtp_status',
      'ALTER TABLE warranty_drafts ADD COLUMN smtp_message_id VARCHAR(255) NULL AFTER smtp_error'
    ];
    for (const sql of migrations) await safeAlter(sql);

    await seedTemplates();
    console.log('\x1b[32m[Warranty] Tabele i szablony w bazie eta_warranty zainicjalizowane.\x1b[0m');
    if (!cronHandle) {
      cronHandle = setInterval(runSlaCycle, 60000);
      setTimeout(runSlaCycle, 5000);
    }
  } catch (e) {
    console.error('\x1b[31m[Warranty] Błąd inicjalizacji: ' + e.message + '\x1b[0m');
  }
};
