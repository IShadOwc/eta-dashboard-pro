import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Op } from 'sequelize';
import logger from '../utils/logger.js';
import { getIO } from '../utils/socket.js';
import { encryptStringGCM, encryptBufferGCM, decryptBufferGCM } from '../utils/encryption.js';
import InquiryThread from '../models/InquiryThread.js';
import InquiryMessage from '../models/InquiryMessage.js';
import InquiryAttachment from '../models/InquiryAttachment.js';
import InquiryOrderLink from '../models/InquiryOrderLink.js';
import InquiryDeviceTag from '../models/InquiryDeviceTag.js';
import InquiryParticipant from '../models/InquiryParticipant.js';
import InquiryDeviceRule from '../models/InquiryDeviceRule.js';
import Client from '../models/Client.js';
import Order from '../models/Order.js';
import User from '../models/User.js';
import SystemSetting from '../models/SystemSetting.js';
import {
  getMicrosoftConfig,
  sendInquiryGraphEmail,
  fetchMicrosoftGraphInboxSample
} from '../services/microsoftGraphService.js';
import {
  ensureInquiryTables,
  ensureDefaultDeviceRules,
  ensureThreadUploadDir,
  sanitizeFilename,
  generateInquiryTicketNumber,
  stripHtmlToText,
  matchClientByEmail,
  getDynamicDeviceCatalog,
  detectAndApplyDeviceTags,
  notifyInquiryParticipants,
  syncInquiriesMailbox,
  getInquirySyncState
} from '../services/inquirySyncService.js';

const router = express.Router();

const parsePermissions = (perms) => {
  if (!perms) return {};
  if (typeof perms === 'string') {
    try { return JSON.parse(perms) || {}; } catch { return {}; }
  }
  return perms;
};

const isAdminUser = (user) => Boolean(user?.is_admin || user?.username === 'admin');

const hasInquiriesAccess = (user) => {
  if (!user) return false;
  // Tymczasowa blokada testowa: moduł Zapytania ofertowe dostępny wyłącznie dla użytkownika o ID 1
  return Number(user.id) === 1;
};

const requireInquiriesAccess = async (req, res, next) => {
  if (!hasInquiriesAccess(req.user)) {
    return res.status(403).json({
      message: 'Moduł Zapytania ofertowe jest obecnie w trybie testowym (dostęp ograniczony).'
    });
  }
  try {
    await ensureInquiryTables();
    return next();
  } catch (err) {
    return res.status(500).json({ message: 'Błąd inicjalizacji tabel zapytań: ' + err.message });
  }
};

const requireInquiriesOrOrdersAccess = async (req, res, next) => {
  if (!hasInquiriesAccess(req.user)) {
    return res.status(403).json({ message: 'Moduł Zapytania ofertowe jest obecnie w trybie testowym.' });
  }
  try {
    await ensureInquiryTables();
    return next();
  } catch (err) {
    return res.status(500).json({ message: 'Błąd inicjalizacji tabel zapytań: ' + err.message });
  }
};

const requireAdminOnly = (req, res, next) => {
  if (isAdminUser(req.user)) return next();
  return res.status(403).json({ message: 'Ta akcja jest dostępna wyłącznie dla administratora.' });
};

// Multer w pamięci — pliki zapisujemy po utworzeniu wiadomości w folderze konkretnego wątku
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 35 * 1024 * 1024, // 35 MB na plik
    files: 20
  }
});

const saveUploadedFiles = async ({ files = [], threadId, messageId, userId }) => {
  if (!Array.isArray(files) || files.length === 0) return [];
  const dir = ensureThreadUploadDir(threadId);
  const created = [];

  for (const f of files) {
    const origName = sanitizeFilename(Buffer.from(f.originalname || 'plik', 'latin1').toString('utf8'));
    const storedName = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}.enc`;
    const fullPath = path.join(dir, storedName);
    fs.writeFileSync(fullPath, encryptBufferGCM(f.buffer));

    const record = await InquiryAttachment.create({
      thread_id: threadId,
      message_id: messageId,
      original_name: origName,
      stored_name: storedName,
      file_path: `/uploads/inquiries/${threadId}/${storedName}`,
      mime_type: f.mimetype || 'application/octet-stream',
      size_bytes: f.size || f.buffer.length,
      is_encrypted: true,
      is_inline: false,
      uploaded_by_user_id: userId || null
    });
    created.push({ record, fullPath, buffer: f.buffer });
  }

  return created;
};

const escapeHtml = (str = '') =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const formatPlainTextToHtml = (text = '') =>
  escapeHtml(text).replace(/\r?\n/g, '<br/>');

// ============================================================
// PUBLICZNE DLA ZAMÓWIEŃ (by-order & podgląd załącznika)
// ============================================================

router.get('/by-order/:orderId', requireInquiriesOrOrdersAccess, async (req, res) => {
  try {
    const orderId = Number(req.params.orderId);
    if (!orderId) return res.status(400).json({ message: 'Nieprawidłowy identyfikator zamówienia.' });

    const links = await InquiryOrderLink.findAll({
      where: { order_id: orderId },
      order: [['created_at', 'DESC']]
    });

    if (links.length === 0) {
      return res.json({ threads: [], attachments: [] });
    }

    const threadIds = links.map((l) => l.thread_id);
    const [threads, attachments] = await Promise.all([
      InquiryThread.findAll({
        where: { id: { [Op.in]: threadIds } },
        include: [
          { model: Client, as: 'client', attributes: ['id', 'name', 'company_name', 'email'] },
          { model: InquiryDeviceTag, as: 'device_tags' },
          {
            model: InquiryParticipant,
            as: 'participants',
            include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name', 'email'] }]
          }
        ],
        order: [['last_message_at', 'DESC']]
      }),
      InquiryAttachment.findAll({
        where: { thread_id: { [Op.in]: threadIds } },
        include: [
          {
            model: InquiryMessage,
            as: 'message',
            attributes: ['id', 'direction', 'from_name', 'from_email', 'sent_at', 'subject']
          }
        ],
        order: [['created_at', 'DESC']]
      })
    ]);

    const linkByThread = new Map(links.map((l) => [l.thread_id, l]));
    const enrichedThreads = threads.map((t) => ({
      ...t.toJSON(),
      link_note: linkByThread.get(t.id)?.note || null,
      linked_at: linkByThread.get(t.id)?.created_at || null
    }));

    res.json({
      threads: enrichedThreads,
      attachments
    });
  } catch (err) {
    logger.error(`[Inquiries] GET /by-order error: ${err.message}`);
    res.status(500).json({ message: 'Błąd pobierania korespondencji zamówienia.' });
  }
});

router.get('/attachments/:attachmentId', requireInquiriesOrOrdersAccess, async (req, res) => {
  try {
    const att = await InquiryAttachment.findByPk(req.params.attachmentId);
    if (!att) return res.status(404).json({ message: 'Załącznik nie został znaleziony.' });

    const relPath = String(att.file_path || '').replace(/^\/+/, '');
    const fullPath = path.resolve(process.cwd(), relPath);
    const uploadsBase = path.resolve(process.cwd(), 'uploads', 'inquiries');
    if (!fullPath.startsWith(uploadsBase) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ message: 'Plik fizyczny nie istnieje na serwerze.' });
    }

    const isInline = req.query.inline === '1' || req.query.inline === 'true';
    const disposition = isInline ? 'inline' : 'attachment';
    const rawBuf = fs.readFileSync(fullPath);
    const decryptedBuf = decryptBufferGCM(rawBuf);
    res.setHeader('Content-Type', att.mime_type || 'application/octet-stream');
    res.setHeader('Content-Length', decryptedBuf.length);
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename*=UTF-8''${encodeURIComponent(att.original_name)}`
    );
    res.send(decryptedBuf);
  } catch (err) {
    logger.error(`[Inquiries] GET /attachments error: ${err.message}`);
    res.status(500).json({ message: 'Błąd pobierania załącznika.' });
  }
});

// ============================================================
// CHRONIONE UPRAWNIENIEM MODUŁU ZAPYTANIA OFERTOWE
// ============================================================
router.use(requireInquiriesAccess);

router.get('/meta', async (req, res) => {
  try {
    await ensureDefaultDeviceRules();
    const [msCfg, deviceCatalog, rules, users, clients] = await Promise.all([
      getMicrosoftConfig({}, 'inquiries'),
      getDynamicDeviceCatalog(),
      InquiryDeviceRule.findAll({ order: [['id', 'ASC']] }),
      User.findAll({
        attributes: ['id', 'username', 'full_name', 'email', 'is_admin'],
        order: [['full_name', 'ASC'], ['username', 'ASC']]
      }),
      Client.findAll({
        attributes: ['id', 'name', 'company_name', 'email', 'city', 'phone', 'type'],
        order: [['name', 'ASC']]
      })
    ]);

    res.json({
      mailbox: {
        configured: Boolean(msCfg.configured),
        address: msCfg.mailbox || null,
        sync: getInquirySyncState()
      },
      deviceCatalog,
      deviceRules: rules,
      users,
      clients,
      statuses: [
        { id: 'nowe', label: 'Nowe zapytanie', color: 'blue' },
        { id: 'wycena', label: 'Wycena w toku', color: 'amber' },
        { id: 'oferta_wyslana', label: 'Oferta wysłana', color: 'indigo' },
        { id: 'negocjacje', label: 'Negocjacje', color: 'purple' },
        { id: 'zamowienie', label: 'Zamówienie', color: 'emerald' },
        { id: 'odrzucone', label: 'Odrzucone', color: 'rose' },
        { id: 'nie_dotyczy', label: 'Nie dotyczy / Spam', color: 'slate' }
      ],
      roles: [
        { id: 'opiekun', label: 'Opiekun sprawy' },
        { id: 'handlowiec', label: 'Handlowiec' },
        { id: 'technik', label: 'Technik' },
        { id: 'monter', label: 'Monter' },
        { id: 'obserwator', label: 'Obserwator' }
      ]
    });
  } catch (err) {
    logger.error(`[Inquiries] GET /meta error: ${err.message}`);
    res.status(500).json({ message: 'Błąd pobierania metadanych modułu.' });
  }
});

// Konfiguracja skrzynki Exchange (tylko Admin)
router.get('/config', requireAdminOnly, async (req, res) => {
  try {
    const cfg = await getMicrosoftConfig({}, 'inquiries');
    res.json({
      configured: Boolean(cfg.configured),
      tenantId: cfg.tenantId || '',
      clientId: cfg.clientId || '',
      mailbox: cfg.mailbox || '',
      hasSecret: Boolean(cfg.clientSecret)
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/config', requireAdminOnly, async (req, res) => {
  try {
    const { tenantId, clientId, clientSecret, mailbox } = req.body || {};
    const pairs = [
      ['ms_inquiries_tenant_id', String(tenantId || '').trim()],
      ['ms_inquiries_client_id', String(clientId || '').trim()],
      ['ms_inquiries_mailbox', String(mailbox || '').trim()]
    ];
    if (clientSecret && String(clientSecret).trim()) {
      pairs.push(['ms_inquiries_client_secret', encryptStringGCM(String(clientSecret).trim())]);
    }

    for (const [key, value] of pairs) {
      await SystemSetting.upsert({ key, value });
    }

    const updated = await getMicrosoftConfig({}, 'inquiries');
    res.json({
      success: true,
      configured: Boolean(updated.configured),
      mailbox: updated.mailbox
    });
  } catch (err) {
    res.status(500).json({ message: 'Błąd zapisu konfiguracji: ' + err.message });
  }
});

router.post('/config/test', requireAdminOnly, async (req, res) => {
  try {
    const overrides = req.body || {};
    const result = await fetchMicrosoftGraphInboxSample(overrides, 'inquiries');
    res.json({
      success: true,
      mailbox: result.mailbox,
      grantedRoles: result.grantedRoles,
      sampleCount: result.messages.length
    });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

router.post('/sync', async (req, res) => {
  try {
    const result = await syncInquiriesMailbox({ top: 50 });
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DRY-TEST: symuluje przychodzący mail z załącznikiem PDF, szyfrowaniem AES-256-GCM i auto-wykrywaniem urządzeń
router.post('/dry-test', async (req, res) => {
  try {
    await ensureDefaultDeviceRules();
    const now = new Date();
    const ticketNumber = await generateInquiryTicketNumber(now);
    const subject = '[DRY-TEST] Zapytanie ofertowe: zestaw EZP-1 + EDFR-10 (linia 137)';
    const senderName = 'Jan Testowy (PKP Dry-Test)';
    const senderEmail = 'jan.testowy@example-drytest.pl';
    const bodyText =
      'Dzień dobry,\n\nProsimy o przygotowanie oferty cenowej na dostawę i uruchomienie urządzeń:\n' +
      '- 1x EZP-1 (zestaw podstawowy)\n' +
      '- 1x EDFR-10 (współpracujący z EZP-1)\n\n' +
      'W załączniku przesyłamy specyfikację techniczną PDF.\n' +
      'To jest symulacja dry-test — treść w MySQL oraz załącznik .enc na dysku są zaszyfrowane AES-256-GCM.\n\nPozdrawiam,\nJan Testowy';

    const matchedClient = await matchClientByEmail(senderEmail);
    const thread = await InquiryThread.create({
      ticket_number: ticketNumber,
      subject,
      conversation_id: `dry-test-${crypto.randomUUID()}`,
      status: 'nowe',
      priority: 'wysoki',
      client_id: matchedClient ? matchedClient.id : null,
      sender_email: senderEmail,
      sender_name: senderName,
      mailbox_address: 'dry-test@local',
      unread_count: 1,
      has_attachments: true,
      last_message_at: now,
      last_message_preview: bodyText.slice(0, 240),
      created_by: req.user.id
    });

    const msg = await InquiryMessage.create({
      thread_id: thread.id,
      direction: 'inbound',
      from_email: senderEmail,
      from_name: senderName,
      to_emails: ['oferty@dry-test.local'],
      subject,
      body_html: formatPlainTextToHtml(bodyText),
      body_text: bodyText,
      sent_at: now,
      delivery_status: 'received'
    });

    // Wygeneruj minimalny poprawny plik PDF i zapisz go zaszyfrowany AES-256-GCM (.enc)
    const samplePdf = Buffer.from(
      '%PDF-1.4\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n' +
      '2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n' +
      '3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>endobj\n' +
      '4 0 obj<< /Length 74 >>stream\nBT /F1 16 Tf 50 760 Td (DRY-TEST ETA: Specyfikacja EZP-1 + EDFR-10) Tj ET\nendstream\nendobj\n' +
      '5 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj\n' +
      'xref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000241 00000 n \n0000000365 00000 n \n' +
      'trailer<< /Size 6 /Root 1 0 R >>\nstartxref\n435\n%%EOF\n',
      'utf8'
    );

    const dir = ensureThreadUploadDir(thread.id);
    const origName = 'Specyfikacja_EZP-1_EDFR-10_DryTest.pdf';
    const storedName = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}.enc`;
    const fullPath = path.join(dir, storedName);
    fs.writeFileSync(fullPath, encryptBufferGCM(samplePdf));

    await InquiryAttachment.create({
      thread_id: thread.id,
      message_id: msg.id,
      original_name: origName,
      stored_name: storedName,
      file_path: `/uploads/inquiries/${thread.id}/${storedName}`,
      mime_type: 'application/pdf',
      size_bytes: samplePdf.length,
      is_encrypted: true,
      is_inline: false,
      uploaded_by_user_id: req.user.id
    });

    await detectAndApplyDeviceTags(thread.id, [subject, bodyText, origName]);

    res.status(201).json({
      success: true,
      id: thread.id,
      ticket_number: thread.ticket_number
    });
  } catch (err) {
    logger.error(`[Inquiries] POST /dry-test error: ${err.message}`);
    res.status(500).json({ message: 'Błąd tworzenia dry-testu: ' + err.message });
  }
});

// Czyszczenie wszystkich wątków utworzonych przez dry-test (wraz z plikami na dysku)
router.delete('/dry-test', async (req, res) => {
  try {
    const testThreads = await InquiryThread.findAll({
      where: { mailbox_address: 'dry-test@local' }
    });
    let removed = 0;
    for (const t of testThreads) {
      const dir = path.resolve(process.cwd(), 'uploads', 'inquiries', String(t.id));
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
      await InquiryAttachment.destroy({ where: { thread_id: t.id } });
      await InquiryMessage.destroy({ where: { thread_id: t.id } });
      await InquiryDeviceTag.destroy({ where: { thread_id: t.id } });
      await InquiryParticipant.destroy({ where: { thread_id: t.id } });
      await InquiryOrderLink.destroy({ where: { thread_id: t.id } });
      await t.destroy();
      removed++;
    }
    res.json({ success: true, removed });
  } catch (err) {
    res.status(500).json({ message: 'Błąd czyszczenia dry-testów: ' + err.message });
  }
});

// Słownik wykrywania urządzeń
router.get('/device-rules', async (req, res) => {
  await ensureDefaultDeviceRules();
  const rules = await InquiryDeviceRule.findAll({ order: [['id', 'ASC']] });
  res.json(rules);
});

router.post('/device-rules', async (req, res) => {
  try {
    const { device_code, display_name, keywords, color } = req.body || {};
    const cleanCode = String(device_code || '').trim();
    if (!cleanCode) return res.status(400).json({ message: 'Podaj kod urządzenia (np. EZP-1).' });

    const kwArr = Array.isArray(keywords)
      ? keywords.map((k) => String(k).trim()).filter(Boolean)
      : String(keywords || cleanCode)
          .split(/[,;\n]/)
          .map((k) => k.trim())
          .filter(Boolean);

    const rule = await InquiryDeviceRule.create({
      device_code: cleanCode,
      display_name: String(display_name || cleanCode).trim(),
      keywords: Array.from(new Set([cleanCode, ...kwArr])),
      color: color || 'blue',
      is_active: true
    });
    res.status(201).json(rule);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.delete('/device-rules/:ruleId', requireAdminOnly, async (req, res) => {
  try {
    await InquiryDeviceRule.destroy({ where: { id: req.params.ruleId } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Lista wątków
router.get('/', async (req, res) => {
  try {
    const {
      status,
      device,
      search,
      assignedTo,
      mine,
      unreadOnly,
      clientId,
      includeSpam
    } = req.query;

    const where = { is_archived: false };
    if (status && status !== 'all') {
      where.status = status;
    } else if (includeSpam !== 'true') {
      where.status = { [Op.ne]: 'nie_dotyczy' };
    }

    if (unreadOnly === 'true') {
      where.unread_count = { [Op.gt]: 0 };
    }

    if (clientId) {
      where.client_id = Number(clientId);
    }

    const searchQuery = search && String(search).trim() ? String(search).trim().toLowerCase() : '';

    const include = [
      { model: Client, as: 'client', attributes: ['id', 'name', 'company_name', 'email'] },
      {
        model: InquiryDeviceTag,
        as: 'device_tags',
        ...(device && device !== 'all' ? { where: { device_code: device }, required: true } : {})
      },
      {
        model: InquiryParticipant,
        as: 'participants',
        include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name', 'email'] }],
        ...(mine === 'true'
          ? { where: { user_id: req.user.id }, required: true }
          : assignedTo && assignedTo !== 'all'
          ? { where: { user_id: Number(assignedTo) }, required: true }
          : {})
      },
      {
        model: InquiryOrderLink,
        as: 'order_links',
        include: [{ model: Order, as: 'order', attributes: ['id', 'order_number', 'name', 'status', 'order_date'] }]
      }
    ];

    let threads = await InquiryThread.findAll({
      where,
      include,
      order: [['last_message_at', 'DESC'], ['id', 'DESC']],
      limit: searchQuery ? 1000 : 200
    });

    // Wyszukiwanie po odszyfrowanych polach (subject, sender_name, sender_email, preview, client)
    if (searchQuery) {
      threads = threads.filter((t) => {
        const haystack = [
          t.ticket_number,
          t.subject,
          t.sender_name,
          t.sender_email,
          t.last_message_preview,
          t.client?.name,
          t.client?.company_name,
          ...(t.device_tags || []).map((d) => d.device_code)
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(searchQuery);
      }).slice(0, 200);
    }

    // Zlicz załączniki i wiadomości per wątek
    const threadIds = threads.map((t) => t.id);
    const [msgCounts, attCounts] = threadIds.length
      ? await Promise.all([
          InquiryMessage.findAll({
            where: { thread_id: { [Op.in]: threadIds } },
            attributes: ['thread_id', 'direction']
          }),
          InquiryAttachment.findAll({
            where: { thread_id: { [Op.in]: threadIds } },
            attributes: ['thread_id']
          })
        ])
      : [[], []];

    const msgCountMap = new Map();
    const noteCountMap = new Map();
    for (const m of msgCounts) {
      if (m.direction === 'internal_note') {
        noteCountMap.set(m.thread_id, (noteCountMap.get(m.thread_id) || 0) + 1);
      } else {
        msgCountMap.set(m.thread_id, (msgCountMap.get(m.thread_id) || 0) + 1);
      }
    }

    const attCountMap = new Map();
    for (const a of attCounts) {
      attCountMap.set(a.thread_id, (attCountMap.get(a.thread_id) || 0) + 1);
    }

    const result = threads.map((t) => ({
      ...t.toJSON(),
      messages_count: msgCountMap.get(t.id) || 0,
      notes_count: noteCountMap.get(t.id) || 0,
      attachments_count: attCountMap.get(t.id) || 0
    }));

    // Szybkie statystyki wszystkich statusów
    const allForStats = await InquiryThread.findAll({
      where: { is_archived: false },
      attributes: ['status', 'unread_count']
    });
    const statusCounts = {};
    let totalUnread = 0;
    for (const row of allForStats) {
      statusCounts[row.status] = (statusCounts[row.status] || 0) + 1;
      if (row.status !== 'nie_dotyczy') {
        totalUnread += Number(row.unread_count || 0) > 0 ? 1 : 0;
      }
    }

    res.json({ threads: result, statusCounts, totalUnread });
  } catch (err) {
    logger.error(`[Inquiries] GET / error: ${err.message}`);
    res.status(500).json({ message: 'Błąd pobierania listy zapytań.' });
  }
});

// Szczegóły jednego wątku
router.get('/:id', async (req, res) => {
  try {
    const thread = await InquiryThread.findByPk(req.params.id, {
      include: [
        { model: Client, as: 'client' },
        { model: InquiryDeviceTag, as: 'device_tags' },
        {
          model: InquiryParticipant,
          as: 'participants',
          include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name', 'email'] }]
        },
        {
          model: InquiryOrderLink,
          as: 'order_links',
          include: [
            {
              model: Order,
              as: 'order',
              attributes: ['id', 'order_number', 'commission_number', 'name', 'status', 'order_date', 'city', 'client_id']
            }
          ]
        },
        {
          model: InquiryMessage,
          as: 'messages',
          include: [
            { model: InquiryAttachment, as: 'attachments' },
            { model: User, as: 'sender_user', attributes: ['id', 'username', 'full_name', 'email'] }
          ]
        }
      ],
      order: [[{ model: InquiryMessage, as: 'messages' }, 'sent_at', 'ASC']]
    });

    if (!thread) return res.status(404).json({ message: 'Wątek nie istnieje.' });

    if (req.query.markRead !== 'false' && thread.unread_count > 0) {
      await thread.update({ unread_count: 0 });
    }

    const allAttachments = await InquiryAttachment.findAll({
      where: { thread_id: thread.id },
      order: [['created_at', 'DESC']]
    });

    // Jeśli brak przypisanego klienta, spróbuj zasugerować dopasowanie po e-mailu/domenie
    let suggestedClient = null;
    if (!thread.client_id && thread.sender_email) {
      suggestedClient = await matchClientByEmail(thread.sender_email);
    }

    res.json({
      thread: thread.toJSON(),
      allAttachments,
      suggestedClient
    });
  } catch (err) {
    logger.error(`[Inquiries] GET /:id error: ${err.message}`);
    res.status(500).json({ message: 'Błąd pobierania szczegółów wątku.' });
  }
});

// Utworzenie nowego wątku ręcznie (nowa wiadomość wychodząca lub symulacja przychodzącego zapytania / zapis tel.)
router.post('/', upload.array('attachments', 20), async (req, res) => {
  try {
    const {
      subject,
      sender_email,
      sender_name,
      body_text,
      direction = 'inbound',
      client_id,
      priority = 'normalny',
      reply_as_mode = 'mailbox',
      device_codes
    } = req.body || {};

    const cleanSubject = String(subject || '').trim() || '(Bez tematu)';
    const cleanEmail = String(sender_email || '').trim();
    const cleanName = String(sender_name || cleanEmail || 'Klient').trim();
    const cleanBody = String(body_text || '').trim();

    if (!cleanBody && (!req.files || req.files.length === 0)) {
      return res.status(400).json({ message: 'Podaj treść wiadomości lub dodaj załącznik.' });
    }

    let resolvedClientId = client_id ? Number(client_id) : null;
    if (!resolvedClientId && cleanEmail) {
      const matched = await matchClientByEmail(cleanEmail, { exactOnly: true });
      if (matched) resolvedClientId = matched.id;
    }

    const msCfg = await getMicrosoftConfig({}, 'inquiries');
    const ticketNumber = await generateInquiryTicketNumber(new Date());
    const now = new Date();

    const thread = await InquiryThread.create({
      ticket_number: ticketNumber,
      subject: cleanSubject,
      status: direction === 'outbound' ? 'oferta_wyslana' : 'nowe',
      priority,
      client_id: resolvedClientId,
      sender_email: cleanEmail || null,
      sender_name: cleanName || null,
      mailbox_address: msCfg.mailbox || null,
      unread_count: 0,
      has_attachments: Boolean(req.files && req.files.length > 0),
      last_message_at: now,
      last_message_preview: cleanBody.slice(0, 260),
      created_by: req.user.id
    });

    // Automatycznie przypisz twórcę jako opiekuna sprawy
    await InquiryParticipant.findOrCreate({
      where: { thread_id: thread.id, user_id: req.user.id },
      defaults: { role: 'opiekun', assigned_by_user_id: req.user.id }
    });

    let deliveryStatus = direction === 'inbound' ? 'received' : 'local_only';
    let deliveryError = null;
    let graphMessageId = null;

    const msg = await InquiryMessage.create({
      thread_id: thread.id,
      direction: direction === 'outbound' ? 'outbound' : 'inbound',
      from_email: direction === 'outbound' ? (msCfg.mailbox || req.user.email || 'oferty@local') : cleanEmail,
      from_name: direction === 'outbound' ? (req.user.full_name || req.user.username) : cleanName,
      to_emails: direction === 'outbound' ? [cleanEmail].filter(Boolean) : [msCfg.mailbox].filter(Boolean),
      reply_as_mode: direction === 'outbound' ? reply_as_mode : null,
      sent_by_user_id: direction === 'outbound' ? req.user.id : null,
      subject: cleanSubject,
      body_html: formatPlainTextToHtml(cleanBody),
      body_text: cleanBody,
      sent_at: now,
      delivery_status: deliveryStatus
    });

    const savedAttachments = await saveUploadedFiles({
      files: req.files || [],
      threadId: thread.id,
      messageId: msg.id,
      userId: req.user.id
    });

    // Jeśli wiadomość wychodząca i skrzynka Exchange jest skonfigurowana — wyślij faktycznie przez Graph
    if (direction === 'outbound' && cleanEmail && msCfg.configured) {
      try {
        const userSig =
          reply_as_mode === 'user_signature'
            ? `<br/><br/><hr style="border:none;border-top:1px solid #e2e8f0;margin:16px 0;"/><p style="font-size:12px;color:#64748b;">Pozdrawiam,<br/><strong>${escapeHtml(req.user.full_name || req.user.username)}</strong>${req.user.email ? `<br/>${escapeHtml(req.user.email)}` : ''}</p>`
            : '';

        const sent = await sendInquiryGraphEmail({
          to: cleanEmail,
          replyTo: reply_as_mode === 'user_signature' && req.user.email ? req.user.email : null,
          subject: cleanSubject,
          html: `${formatPlainTextToHtml(cleanBody)}${userSig}`,
          text: cleanBody,
          attachments: savedAttachments.map((a) => ({
            filename: a.record.original_name,
            content: a.buffer,
            contentType: a.record.mime_type
          })),
          fromMailboxOverride: reply_as_mode === 'user_mailbox' && req.user.email ? req.user.email : null
        });
        deliveryStatus = 'sent';
        graphMessageId = sent.messageId;
      } catch (sendErr) {
        deliveryStatus = 'failed';
        deliveryError = sendErr.message;
      }
      await msg.update({
        delivery_status: deliveryStatus,
        delivery_error: deliveryError,
        graph_message_id: graphMessageId
      });
    }

    // Automatyczne + ręczne tagi urządzeń
    await detectAndApplyDeviceTags(thread.id, [
      cleanSubject,
      cleanBody,
      ...savedAttachments.map((a) => a.record.original_name)
    ]);

    if (device_codes) {
      const manualCodes = Array.isArray(device_codes)
        ? device_codes
        : String(device_codes).split(',').map((s) => s.trim()).filter(Boolean);
      for (const code of manualCodes) {
        await InquiryDeviceTag.findOrCreate({
          where: { thread_id: thread.id, device_code: code },
          defaults: { source: 'manual', color: 'blue' }
        });
      }
    }

    const io = getIO();
    if (io) io.emit('inquiry_updated', { threadId: thread.id });

    res.status(201).json({
      id: thread.id,
      ticket_number: thread.ticket_number,
      delivery_status: deliveryStatus,
      delivery_error: deliveryError,
      mailbox_configured: Boolean(msCfg.configured)
    });
  } catch (err) {
    logger.error(`[Inquiries] POST / error: ${err.message}`);
    res.status(500).json({ message: 'Błąd tworzenia wątku: ' + err.message });
  }
});

// Odpowiedź mailowa lub notatka wewnętrzna
router.post('/:id/reply', upload.array('attachments', 20), async (req, res) => {
  try {
    const thread = await InquiryThread.findByPk(req.params.id);
    if (!thread) return res.status(404).json({ message: 'Wątek nie istnieje.' });

    const {
      mode = 'reply', // reply | internal_note
      to_email,
      cc_emails,
      reply_as_mode = 'user_signature', // mailbox | user_signature | user_mailbox
      body_text
    } = req.body || {};

    const cleanBody = String(body_text || '').trim();
    if (!cleanBody && (!req.files || req.files.length === 0)) {
      return res.status(400).json({ message: 'Wpisz treść lub dołącz plik.' });
    }

    const now = new Date();
    const isNote = mode === 'internal_note';
    const msCfg = await getMicrosoftConfig({}, 'inquiries');
    const targetTo = String(to_email || thread.sender_email || '').trim();
    const ccList = String(cc_emails || '')
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter(Boolean);

    const msg = await InquiryMessage.create({
      thread_id: thread.id,
      direction: isNote ? 'internal_note' : 'outbound',
      from_email: isNote
        ? req.user.email || req.user.username
        : reply_as_mode === 'user_mailbox' && req.user.email
        ? req.user.email
        : msCfg.mailbox || req.user.email || 'skrzynka-ofertowa',
      from_name: isNote
        ? req.user.full_name || req.user.username
        : reply_as_mode === 'mailbox'
        ? msCfg.mailbox || 'Dział Ofert'
        : req.user.full_name || req.user.username,
      to_emails: isNote ? [] : [targetTo].filter(Boolean),
      cc_emails: isNote ? [] : ccList,
      reply_as_mode: isNote ? null : reply_as_mode,
      sent_by_user_id: req.user.id,
      subject: thread.subject.startsWith('Re:') ? thread.subject : `Re: ${thread.subject}`,
      body_html: formatPlainTextToHtml(cleanBody),
      body_text: cleanBody,
      sent_at: now,
      delivery_status: isNote ? 'note' : 'local_only'
    });

    const savedAttachments = await saveUploadedFiles({
      files: req.files || [],
      threadId: thread.id,
      messageId: msg.id,
      userId: req.user.id
    });

    let deliveryStatus = msg.delivery_status;
    let deliveryError = null;

    if (!isNote && targetTo && msCfg.configured) {
      try {
        // Znajdź ostatnią wiadomość z graph_message_id żeby zachować natywny wątek Exchange
        const lastGraphMsg = await InquiryMessage.findOne({
          where: { thread_id: thread.id, graph_message_id: { [Op.ne]: null } },
          order: [['sent_at', 'DESC']]
        });

        const userSig =
          reply_as_mode === 'user_signature'
            ? `<br/><br/><hr style="border:none;border-top:1px solid #e2e8f0;margin:16px 0;"/><p style="font-size:12px;color:#64748b;">Pozdrawiam,<br/><strong>${escapeHtml(req.user.full_name || req.user.username)}</strong>${req.user.email ? `<br/>${escapeHtml(req.user.email)}` : ''}</p>`
            : '';

        const sent = await sendInquiryGraphEmail({
          to: targetTo,
          cc: ccList,
          replyTo: reply_as_mode === 'user_signature' && req.user.email ? req.user.email : null,
          subject: msg.subject,
          html: `${formatPlainTextToHtml(cleanBody)}${userSig}`,
          text: cleanBody,
          attachments: savedAttachments.map((a) => ({
            filename: a.record.original_name,
            content: a.buffer,
            contentType: a.record.mime_type
          })),
          replyToGraphMessageId: lastGraphMsg?.graph_message_id || null,
          fromMailboxOverride: reply_as_mode === 'user_mailbox' && req.user.email ? req.user.email : null
        });

        deliveryStatus = 'sent';
        await msg.update({
          delivery_status: 'sent',
          graph_message_id: sent.messageId
        });
        if (sent.conversationId && !thread.conversation_id) {
          await thread.update({ conversation_id: sent.conversationId });
        }
      } catch (sendErr) {
        deliveryStatus = 'failed';
        deliveryError = sendErr.message;
        await msg.update({ delivery_status: 'failed', delivery_error: sendErr.message });
      }
    }

    const threadUpdates = {
      last_message_at: now,
      last_message_preview: (isNote ? `[Notatka] ${cleanBody}` : cleanBody).slice(0, 260)
    };
    if (savedAttachments.length > 0) {
      threadUpdates.has_attachments = true;
    }
    if (!isNote && thread.status === 'nowe') {
      threadUpdates.status = 'wycena';
    }
    await thread.update(threadUpdates);

    // Wykryj ewentualne nowe urządzenia w odpowiedzi/załącznikach
    await detectAndApplyDeviceTags(thread.id, [
      cleanBody,
      ...savedAttachments.map((a) => a.record.original_name)
    ]);

    if (isNote) {
      await notifyInquiryParticipants({
        thread,
        title: `Notatka w ${thread.ticket_number}`,
        message: `${req.user.full_name || req.user.username}: ${cleanBody.slice(0, 120)}`,
        excludeUserId: req.user.id
      });
    }

    const io = getIO();
    if (io) io.emit('inquiry_updated', { threadId: thread.id });

    res.status(201).json({
      message: msg.toJSON(),
      attachments: savedAttachments.map((a) => a.record),
      delivery_status: deliveryStatus,
      delivery_error: deliveryError,
      mailbox_configured: Boolean(msCfg.configured)
    });
  } catch (err) {
    logger.error(`[Inquiries] POST /:id/reply error: ${err.message}`);
    res.status(500).json({ message: 'Błąd wysyłania odpowiedzi: ' + err.message });
  }
});

// Aktualizacja metadanych wątku
router.patch('/:id', async (req, res) => {
  try {
    const thread = await InquiryThread.findByPk(req.params.id);
    if (!thread) return res.status(404).json({ message: 'Wątek nie istnieje.' });

    const allowed = ['status', 'priority', 'subject', 'client_id', 'unread_count', 'is_archived'];
    const updates = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        updates[key] = req.body[key];
      }
    }
    await thread.update(updates);
    res.json(thread);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Tagi urządzeń
router.post('/:id/tags', async (req, res) => {
  try {
    const { device_code, color = 'blue' } = req.body || {};
    const cleanCode = String(device_code || '').trim();
    if (!cleanCode) return res.status(400).json({ message: 'Podaj nazwę urządzenia.' });

    const [tag] = await InquiryDeviceTag.findOrCreate({
      where: { thread_id: req.params.id, device_code: cleanCode },
      defaults: { color, source: 'manual' }
    });
    res.status(201).json(tag);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.delete('/:id/tags/:tagId', async (req, res) => {
  try {
    await InquiryDeviceTag.destroy({ where: { id: req.params.tagId, thread_id: req.params.id } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Uczestnicy wątku (opiekun, monter, technik...)
router.post('/:id/participants', async (req, res) => {
  try {
    const { user_id, role = 'opiekun' } = req.body || {};
    if (!user_id) return res.status(400).json({ message: 'Wybierz użytkownika.' });

    const thread = await InquiryThread.findByPk(req.params.id);
    if (!thread) return res.status(404).json({ message: 'Wątek nie istnieje.' });

    const [participant, created] = await InquiryParticipant.findOrCreate({
      where: { thread_id: thread.id, user_id: Number(user_id) },
      defaults: { role: String(role).trim() || 'opiekun', assigned_by_user_id: req.user.id }
    });

    if (!created) {
      await participant.update({ role: String(role).trim() || 'opiekun' });
    } else if (Number(user_id) !== Number(req.user.id)) {
      await notifyInquiryParticipants({
        thread,
        title: `Przypisano Cię do ${thread.ticket_number}`,
        message: `Rola: ${participant.role} • ${thread.subject}`,
        excludeUserId: req.user.id
      });
    }

    const withUser = await InquiryParticipant.findByPk(participant.id, {
      include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name', 'email'] }]
    });
    res.status(201).json(withUser);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.delete('/:id/participants/:participantId', async (req, res) => {
  try {
    await InquiryParticipant.destroy({ where: { id: req.params.participantId, thread_id: req.params.id } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Powiązania N:M z zamówieniami
router.post('/:id/orders', async (req, res) => {
  try {
    const { order_id, note } = req.body || {};
    if (!order_id) return res.status(400).json({ message: 'Wybierz zamówienie.' });

    const [thread, order] = await Promise.all([
      InquiryThread.findByPk(req.params.id),
      Order.findByPk(order_id)
    ]);
    if (!thread) return res.status(404).json({ message: 'Wątek nie istnieje.' });
    if (!order) return res.status(404).json({ message: 'Zamówienie nie istnieje.' });

    const [link] = await InquiryOrderLink.findOrCreate({
      where: { thread_id: thread.id, order_id: order.id },
      defaults: { linked_by_user_id: req.user.id, note: note || null }
    });

    if (thread.status !== 'zamowienie') {
      await thread.update({ status: 'zamowienie' });
    }

    res.status(201).json({ link, order });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.delete('/:id/orders/:orderId', async (req, res) => {
  try {
    await InquiryOrderLink.destroy({
      where: { thread_id: req.params.id, order_id: req.params.orderId }
    });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Utworzenie nowego zamówienia prosto z wątku (można wywołać wielokrotnie dla różnych urządzeń w 1 mailu!)
router.post('/:id/create-order', async (req, res) => {
  try {
    const thread = await InquiryThread.findByPk(req.params.id, {
      include: [{ model: InquiryDeviceTag, as: 'device_tags' }]
    });
    if (!thread) return res.status(404).json({ message: 'Wątek nie istnieje.' });

    const {
      name,
      order_number,
      commission_number,
      order_date,
      city,
      address,
      notes,
      client_id,
      recipient_id,
      link_note
    } = req.body || {};

    if (!name || !order_number) {
      return res.status(400).json({ message: 'Podaj nazwę urządzenia/zamówienia oraz numer zamówienia.' });
    }

    const order = await Order.create({
      name: String(name).trim(),
      order_number: String(order_number).trim(),
      commission_number: commission_number ? String(commission_number).trim() : null,
      order_date: order_date || new Date().toISOString().slice(0, 10),
      city: city ? String(city).trim() : null,
      address: address ? String(address).trim() : null,
      notes: notes ? String(notes).trim() : null,
      client_id: client_id || thread.client_id || null,
      recipient_id: recipient_id || null,
      created_by: req.user.id,
      status: 'Otwarty'
    });

    await InquiryOrderLink.findOrCreate({
      where: { thread_id: thread.id, order_id: order.id },
      defaults: { linked_by_user_id: req.user.id, note: link_note || name }
    });

    await thread.update({ status: 'zamowienie' });

    res.status(201).json({ order });
  } catch (err) {
    logger.error(`[Inquiries] POST /:id/create-order error: ${err.message}`);
    res.status(500).json({ message: 'Błąd tworzenia zamówienia: ' + err.message });
  }
});

// 1-klik utworzenie klienta z danych nadawcy wątku
router.post('/:id/create-client', async (req, res) => {
  try {
    const thread = await InquiryThread.findByPk(req.params.id);
    if (!thread) return res.status(404).json({ message: 'Wątek nie istnieje.' });

    const { name, company_name, email, phone, city } = req.body || {};
    const clientName = String(name || thread.sender_name || thread.sender_email || 'Nowy klient').trim();

    const client = await Client.create({
      name: clientName,
      company_name: company_name ? String(company_name).trim() : clientName,
      email: String(email || thread.sender_email || '').trim() || null,
      phone: phone ? String(phone).trim() : null,
      city: city ? String(city).trim() : null,
      type: 'klient',
      active: true
    });

    await thread.update({ client_id: client.id });
    res.status(201).json({ client });
  } catch (err) {
    res.status(400).json({ message: 'Błąd tworzenia klienta: ' + err.message });
  }
});

export default router;
