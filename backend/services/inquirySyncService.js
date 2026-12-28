import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Op } from 'sequelize';
import logger from '../utils/logger.js';
import { getIO } from '../utils/socket.js';
import { encryptBufferGCM } from '../utils/encryption.js';
import InquiryThread from '../models/InquiryThread.js';
import InquiryMessage from '../models/InquiryMessage.js';
import InquiryAttachment from '../models/InquiryAttachment.js';
import InquiryDeviceTag from '../models/InquiryDeviceTag.js';
import InquiryDeviceRule from '../models/InquiryDeviceRule.js';
import InquiryParticipant from '../models/InquiryParticipant.js';
import InquiryOrderLink from '../models/InquiryOrderLink.js';
import Client from '../models/Client.js';
import Product from '../models/Product.js';
import AppNotification from '../models/AppNotification.js';
import SystemSetting from '../models/SystemSetting.js';
import {
  getMicrosoftConfig,
  fetchMicrosoftGraphFolderMessages,
  fetchMicrosoftGraphMessageAttachments
} from './microsoftGraphService.js';

const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads', 'inquiries');

const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'wp.pl',
  'onet.pl',
  'op.pl',
  'poczta.onet.pl',
  'o2.pl',
  'tlen.pl',
  'interia.pl',
  'interia.eu',
  'poczta.fm',
  'gazeta.pl',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
  'etagliwice.pl' // własna domena firmowa — nigdy nie przypisuj automatycznie losowego klienta z tej domeny
]);

const DEFAULT_DEVICE_RULES = [
  {
    device_code: 'EZP-1',
    display_name: 'EZP-1',
    keywords: ['EZP-1', 'EZP1', 'EZP 1'],
    color: 'blue'
  },
  {
    device_code: 'EDFR-10',
    display_name: 'EDFR-10',
    keywords: ['EDFR-10', 'EDFR10', 'EDFR 10'],
    color: 'emerald'
  },
  {
    device_code: 'EGSL',
    display_name: 'EGSL',
    keywords: ['EGSL', 'E-GSL'],
    color: 'purple'
  }
];

let syncInProgress = false;
let syncTimer = null;
let tablesEnsured = false;
let tablesEnsurePromise = null;

/**
 * Gwarantuje utworzenie wszystkich 7 tabel modułu Zapytań Ofertowych niezależnie od ewentualnych błędów sync innych tabel
 */
export const ensureInquiryTables = async () => {
  if (tablesEnsured) return;
  if (tablesEnsurePromise) return tablesEnsurePromise;

  tablesEnsurePromise = (async () => {
    const models = [
      InquiryThread,
      InquiryMessage,
      InquiryAttachment,
      InquiryOrderLink,
      InquiryDeviceTag,
      InquiryParticipant,
      InquiryDeviceRule
    ];
    for (const m of models) {
      await m.sync();
    }
    tablesEnsured = true;
  })().catch((err) => {
    tablesEnsurePromise = null;
    logger.error(`[Inquiries] Błąd tworzenia tabel inquiry_*: ${err.message}`);
    throw err;
  });

  return tablesEnsurePromise;
};
let lastSyncState = {
  lastRunAt: null,
  lastSuccessAt: null,
  lastError: null,
  importedMessages: 0,
  configured: false
};

export const getInquirySyncState = () => ({ ...lastSyncState, syncInProgress });

export const ensureThreadUploadDir = (threadId) => {
  const dir = path.join(UPLOADS_ROOT, String(threadId));
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
};

export const sanitizeFilename = (name) => {
  const base = path.basename(String(name || 'zalacznik.bin')).replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');
  return base.slice(0, 180) || 'zalacznik.bin';
};

/**
 * Zasilenie domyślnych reguł urządzeń (EZP-1, EDFR-10, EGSL)
 */
export const ensureDefaultDeviceRules = async () => {
  try {
    for (const rule of DEFAULT_DEVICE_RULES) {
      await InquiryDeviceRule.findOrCreate({
        where: { device_code: rule.device_code },
        defaults: {
          display_name: rule.display_name,
          keywords: rule.keywords,
          color: rule.color,
          is_active: true
        }
      });
    }
  } catch (err) {
    logger.warn(`[Inquiries] Błąd inicjalizacji domyślnych reguł urządzeń: ${err.message}`);
  }
};

/**
 * Generuje kolejny numer ticketu ofertowego w formacie ZAP/YYYY/0001
 */
export const generateInquiryTicketNumber = async (dateObj = new Date()) => {
  const year = (dateObj instanceof Date && !isNaN(dateObj) ? dateObj : new Date()).getFullYear();
  const prefix = `ZAP/${year}/`;
  const last = await InquiryThread.findOne({
    where: { ticket_number: { [Op.like]: `${prefix}%` } },
    order: [['id', 'DESC']]
  });

  let nextNum = 1;
  if (last?.ticket_number) {
    const tail = last.ticket_number.slice(prefix.length);
    const parsed = parseInt(tail, 10);
    if (!isNaN(parsed)) nextNum = parsed + 1;
  }

  // Zabezpieczenie przed duplikatem przy równoczesnych zapisach
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = `${prefix}${String(nextNum + attempt).padStart(4, '0')}`;
    const exists = await InquiryThread.findOne({ where: { ticket_number: candidate }, attributes: ['id'] });
    if (!exists) return candidate;
  }

  return `${prefix}${Date.now().toString().slice(-6)}`;
};

/**
 * Konwertuje HTML wiadomości na czysty tekst do podglądu i wyszukiwania
 */
export const stripHtmlToText = (html = '') => {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

/**
 * Automatyczne dopasowanie klienta z tabeli clients.
 * exactOnly = true -> dopasowuje TYLKO po dokładnym adresie email (do auto-przypisania przy syncu).
 * exactOnly = false -> pozwala zasugerować klienta po domenie firmowej (do ręcznego zatwierdzenia w UI).
 */
export const matchClientByEmail = async (email, { exactOnly = false } = {}) => {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) return null;

  const domain = cleanEmail.split('@')[1];
  if (domain === 'etagliwice.pl') return null;

  try {
    // 1. Dokładne dopasowanie po polu email
    const candidates = await Client.findAll({
      where: {
        email: { [Op.like]: `%${cleanEmail}%` }
      }
    });
    const exactMatch = candidates.find((c) => {
      const emails = String(c.email || '')
        .toLowerCase()
        .split(/[;,\s]+/)
        .filter(Boolean);
      return emails.includes(cleanEmail);
    });
    if (exactMatch) return exactMatch;

    if (exactOnly) return null;

    // 2. Sugestia po domenie firmowej (tylko gdy exactOnly = false)
    if (domain && !FREE_EMAIL_DOMAINS.has(domain)) {
      const domainMatch = await Client.findOne({
        where: {
          email: { [Op.like]: `%@${domain}%` }
        }
      });
      if (domainMatch) return domainMatch;
    }
  } catch (err) {
    logger.warn(`[Inquiries] Błąd dopasowania klienta dla ${cleanEmail}: ${err.message}`);
  }
  return null;
};

/**
 * Pobiera dynamiczną listę urządzeń do wykrywania:
 * reguły z inquiry_device_rules + unikalne nazwy z tabeli eta_products
 */
export const getDynamicDeviceCatalog = async () => {
  const rules = await InquiryDeviceRule.findAll({
    where: { is_active: true },
    order: [['id', 'ASC']]
  });

  const catalogMap = new Map();
  for (const r of rules) {
    const code = String(r.device_code || '').trim();
    if (!code) continue;
    const kw = Array.isArray(r.keywords) && r.keywords.length > 0 ? r.keywords : [code];
    catalogMap.set(code.toUpperCase(), {
      device_code: code,
      display_name: r.display_name || code,
      keywords: Array.from(new Set([code, ...kw].filter(Boolean))),
      color: r.color || 'blue',
      fromRule: true
    });
  }

  // Dynamiczne nazwy produktów z bazy (tylko do ręcznego podpowiadania — bez śmieciowych nazw typu "test")
  const IGNORED_PRODUCT_NAMES = new Set(['test', 'testowy', 'demo', 'brak', 'inne', 'nowy', 'produkt', 'urzadzenie', 'urządzenie']);
  try {
    const products = await Product.findAll({
      attributes: ['name'],
      where: { name: { [Op.ne]: null } },
      group: ['name'],
      limit: 200
    });

    for (const p of products) {
      const rawName = String(p.name || '').trim();
      if (!rawName || rawName.length < 3) continue;
      if (IGNORED_PRODUCT_NAMES.has(rawName.toLowerCase())) continue;
      const upper = rawName.toUpperCase();
      let matchedExisting = false;
      for (const entry of catalogMap.values()) {
        if (entry.keywords.some((k) => upper.includes(String(k).toUpperCase()))) {
          matchedExisting = true;
          break;
        }
      }
      if (!matchedExisting && !catalogMap.has(upper)) {
        catalogMap.set(upper, {
          device_code: rawName,
          display_name: rawName,
          keywords: [rawName],
          color: 'slate',
          fromRule: false
        });
      }
    }
  } catch {}

  return Array.from(catalogMap.values());
};

/**
 * Wykrywa urządzenia w tekście wiadomości, temacie oraz nazwach załączników i zapisuje tagi na wątku.
 * Używa wyłącznie aktywnych reguł z inquiry_device_rules (żeby przypadkowe słowa typu "test" z bazy produktów nie tworzyły fałszywych tagów).
 */
export const detectAndApplyDeviceTags = async (threadId, textSources = []) => {
  const combined = textSources.filter(Boolean).join('\n');
  if (!combined.trim()) return [];

  const catalog = (await getDynamicDeviceCatalog()).filter((item) => item.fromRule);
  const detected = [];

  for (const item of catalog) {
    const matched = item.keywords.some((kw) => {
      const cleanKw = String(kw || '').trim();
      if (!cleanKw || cleanKw.length < 2) return false;
      const escaped = cleanKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(^|[^a-zA-Z0-9])${escaped}($|[^a-zA-Z0-9])`, 'i');
      return regex.test(combined);
    });

    if (matched) {
      const [tag] = await InquiryDeviceTag.findOrCreate({
        where: { thread_id: threadId, device_code: item.device_code },
        defaults: {
          color: item.color || 'blue',
          source: 'auto'
        }
      });
      detected.push(tag);
    }
  }

  return detected;
};

/**
 * Powiadamia przypisanych uczestników (a dla nowych / nieprzypisanych wątków — uprawnionych użytkowników modułu)
 */
export const notifyInquiryParticipants = async ({ thread, title, message, excludeUserId = null, notifyAllAllowedIfEmpty = true }) => {
  try {
    const participants = await InquiryParticipant.findAll({
      where: { thread_id: thread.id }
    });
    const recipientIds = new Set(
      participants
        .map((p) => Number(p.user_id))
        .filter((uid) => uid && uid !== Number(excludeUserId))
    );

    // Jeśli nikt jeszcze nie jest przypisany (np. nowy mail / FW) — wyślij powiadomienie do uprawnionego użytkownika (obecnie ID 1)
    if (recipientIds.size === 0 && notifyAllAllowedIfEmpty) {
      if (Number(excludeUserId) !== 1) {
        recipientIds.add(1);
      }
    }

    if (recipientIds.size === 0) return;

    const notifications = Array.from(recipientIds).map((user_id) => ({
      user_id,
      title,
      message,
      module_type: 'inquiries',
      link: `/inquiries?thread=${thread.id}`,
      is_read: false
    }));

    await AppNotification.bulkCreate(notifications);

    const io = getIO();
    if (io) {
      for (const uid of recipientIds) {
        io.emit('new_notification', {
          user_id: uid,
          title,
          message,
          module_type: 'inquiries',
          link: `/inquiries?thread=${thread.id}`
        });
      }
    }
  } catch (err) {
    logger.warn(`[Inquiries] Błąd wysyłania powiadomień: ${err.message}`);
  }
};

/**
 * Główna funkcja synchronizacji skrzynki ofertowej przez Microsoft Graph API
 */
export const syncInquiriesMailbox = async ({ top = 50 } = {}) => {
  if (syncInProgress) {
    return { skipped: true, reason: 'Synchronizacja już trwa' };
  }

  const cfg = await getMicrosoftConfig({}, 'inquiries');
  lastSyncState.configured = Boolean(cfg.configured);
  lastSyncState.lastRunAt = new Date().toISOString();

  if (!cfg.configured) {
    return { skipped: true, configured: false, reason: 'Skrzynka ofertowa nie jest jeszcze skonfigurowana.' };
  }

  syncInProgress = true;
  let importedCount = 0;

  try {
    await ensureDefaultDeviceRules();

    // Pobierz ostatnie wiadomości z Odebranych i Wysłanych (bez pomijania datą — nowa skrzynka)
    const [inboxRes, sentRes] = await Promise.all([
      fetchMicrosoftGraphFolderMessages({ target: 'inquiries', folder: 'inbox', top }),
      fetchMicrosoftGraphFolderMessages({ target: 'inquiries', folder: 'sentitems', top: Math.min(30, top) }).catch(() => ({
        messages: []
      }))
    ]);

    const mailboxLower = String(cfg.mailbox || '').trim().toLowerCase();
    const combinedMessages = [
      ...(inboxRes.messages || []).map((m) => ({ ...m, _folder: 'inbox' })),
      ...(sentRes.messages || []).map((m) => ({ ...m, _folder: 'sentitems' }))
    ];

    // Sortuj chronologicznie od najstarszych, żeby wątki budowały się we właściwej kolejności
    combinedMessages.sort((a, b) => {
      const da = new Date(a.receivedDateTime || a.sentDateTime || 0).getTime();
      const db = new Date(b.receivedDateTime || b.sentDateTime || 0).getTime();
      return da - db;
    });

    for (const gm of combinedMessages) {
      if (!gm.id) continue;

      // Deduplikacja po graph_message_id lub internet_message_id
      const existingMsg = await InquiryMessage.findOne({
        where: {
          [Op.or]: [
            { graph_message_id: gm.id },
            ...(gm.internetMessageId ? [{ internet_message_id: gm.internetMessageId }] : [])
          ]
        },
        attributes: ['id']
      });
      if (existingMsg) continue;

      const fromEmail = String(gm.from?.emailAddress?.address || '').trim();
      const fromName = String(gm.from?.emailAddress?.name || fromEmail || 'Nieznany nadawca').trim();
      const toEmails = (gm.toRecipients || []).map((r) => r.emailAddress?.address).filter(Boolean);
      const ccEmails = (gm.ccRecipients || []).map((r) => r.emailAddress?.address).filter(Boolean);
      const isOutbound = gm._folder === 'sentitems' || fromEmail.toLowerCase() === mailboxLower;
      const direction = isOutbound ? 'outbound' : 'inbound';

      const headers = Array.isArray(gm.internetMessageHeaders) ? gm.internetMessageHeaders : [];
      const inReplyToHeader = headers.find((h) => String(h.name || '').toLowerCase() === 'in-reply-to')?.value || null;

      const sentAt = new Date(gm.receivedDateTime || gm.sentDateTime || Date.now());
      const subject = String(gm.subject || '(Bez tematu)').trim();
      const bodyHtml = gm.body?.contentType === 'html' || gm.body?.contentType === 'HTML' ? gm.body?.content || '' : '';
      const bodyText = bodyHtml ? stripHtmlToText(bodyHtml) : String(gm.body?.content || gm.bodyPreview || '');
      const preview = String(gm.bodyPreview || bodyText || '').slice(0, 260);

      // Znajdź istniejący wątek po conversationId lub inReplyTo
      let thread = null;
      if (gm.conversationId) {
        thread = await InquiryThread.findOne({ where: { conversation_id: gm.conversationId } });
      }
      if (!thread && inReplyToHeader) {
        const parentMsg = await InquiryMessage.findOne({ where: { internet_message_id: inReplyToHeader } });
        if (parentMsg) {
          thread = await InquiryThread.findByPk(parentMsg.thread_id);
        }
      }

      const counterpartEmail = isOutbound ? (toEmails[0] || '') : fromEmail;
      const counterpartName = isOutbound ? (toEmails[0] || fromName) : fromName;

      if (!thread) {
        const matchedClient = await matchClientByEmail(counterpartEmail, { exactOnly: true });
        const ticketNumber = await generateInquiryTicketNumber(sentAt);

        thread = await InquiryThread.create({
          ticket_number: ticketNumber,
          subject,
          conversation_id: gm.conversationId || null,
          status: 'nowe',
          priority: 'normalny',
          client_id: matchedClient ? matchedClient.id : null,
          sender_email: counterpartEmail || null,
          sender_name: counterpartName || null,
          mailbox_address: cfg.mailbox,
          unread_count: isOutbound ? 0 : 1,
          has_attachments: Boolean(gm.hasAttachments),
          last_message_at: sentAt,
          last_message_preview: preview
        });
      } else {
        const updates = {
          last_message_at: !thread.last_message_at || sentAt > new Date(thread.last_message_at) ? sentAt : thread.last_message_at,
          last_message_preview: preview || thread.last_message_preview
        };
        if (!isOutbound) {
          updates.unread_count = Number(thread.unread_count || 0) + 1;
        }
        if (gm.hasAttachments) {
          updates.has_attachments = true;
        }
        if (!thread.client_id && counterpartEmail) {
          const matchedClient = await matchClientByEmail(counterpartEmail, { exactOnly: true });
          if (matchedClient) updates.client_id = matchedClient.id;
        }
        await thread.update(updates);
      }

      const savedMsg = await InquiryMessage.create({
        thread_id: thread.id,
        direction,
        graph_message_id: gm.id,
        internet_message_id: gm.internetMessageId || null,
        in_reply_to: inReplyToHeader,
        from_email: fromEmail || null,
        from_name: fromName || null,
        to_emails: toEmails,
        cc_emails: ccEmails,
        subject,
        body_html: bodyHtml || null,
        body_text: bodyText || null,
        sent_at: sentAt,
        delivery_status: isOutbound ? 'sent' : 'received'
      });

      // Pobierz i zapisz WSZYSTKIE załączniki wiadomości
      const attachmentNames = [];
      if (gm.hasAttachments) {
        try {
          const graphAttachments = await fetchMicrosoftGraphMessageAttachments({
            messageId: gm.id,
            target: 'inquiries'
          });

          if (graphAttachments.length > 0) {
            const dir = ensureThreadUploadDir(thread.id);
            for (const att of graphAttachments) {
              if (!att.contentBytes) continue;
              const origName = sanitizeFilename(att.name || 'zalacznik.bin');
              const storedName = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}.enc`;
              const fullPath = path.join(dir, storedName);
              const buf = Buffer.from(att.contentBytes, 'base64');
              fs.writeFileSync(fullPath, encryptBufferGCM(buf));

              await InquiryAttachment.create({
                thread_id: thread.id,
                message_id: savedMsg.id,
                original_name: origName,
                stored_name: storedName,
                file_path: `/uploads/inquiries/${thread.id}/${storedName}`,
                mime_type: att.contentType || 'application/octet-stream',
                size_bytes: buf.length,
                is_encrypted: true,
                graph_attachment_id: att.id || null,
                content_id: att.contentId || null,
                is_inline: Boolean(att.isInline)
              });
              attachmentNames.push(origName);
            }
          }
        } catch (attErr) {
          logger.warn(`[Inquiries] Nie udało się pobrać załączników dla wiadomości ${gm.id}: ${attErr.message}`);
        }
      }

      // Automatyczne wykrywanie urządzeń z tematu, treści i nazw załączników
      await detectAndApplyDeviceTags(thread.id, [subject, bodyText, ...attachmentNames]);

      if (!isOutbound) {
        await notifyInquiryParticipants({
          thread,
          title: `Nowa wiadomość w ${thread.ticket_number}`,
          message: `${fromName}: ${subject}`
        });
      }

      importedCount++;
    }

    lastSyncState.lastSuccessAt = new Date().toISOString();
    lastSyncState.lastError = null;
    lastSyncState.importedMessages = importedCount;

    await SystemSetting.upsert({
      key: 'inquiries_last_sync_at',
      value: lastSyncState.lastSuccessAt
    }).catch(() => {});

    if (importedCount > 0) {
      const io = getIO();
      if (io) io.emit('inquiry_updated', { importedCount });
      logger.info(`[Inquiries] Zsynchronizowano ${importedCount} nowych wiadomości ze skrzynki ${cfg.mailbox}`);
    }

    return { success: true, configured: true, mailbox: cfg.mailbox, importedCount };
  } catch (err) {
    lastSyncState.lastError = err.message;
    logger.error(`[Inquiries] Błąd synchronizacji skrzynki: ${err.message}`);
    return { success: false, configured: true, error: err.message };
  } finally {
    syncInProgress = false;
  }
};

export const startInquirySyncCron = () => {
  ensureInquiryTables()
    .then(() => ensureDefaultDeviceRules())
    .catch((err) => logger.error(`[Inquiries] Init error: ${err.message}`));
  if (syncTimer) return;
  // Pierwsza próba po 8s, potem co 20s (szybki auto-odczyt nowych maili bez ręcznego klikania Synchronizuj)
  setTimeout(() => {
    syncInquiriesMailbox().catch(() => {});
  }, 8000);
  syncTimer = setInterval(() => {
    syncInquiriesMailbox().catch(() => {});
  }, 20 * 1000);
};
