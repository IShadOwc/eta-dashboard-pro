import tls from 'tls';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Op } from 'sequelize';
import {
  WarrantyTicket, WarrantyContract, WarrantySlaRule, WarrantyVendor,
  WarrantyEvent, WarrantyAttachment, WarrantyTimer, WarrantyDraft,
  WarrantyEmailSync, WarrantyDevice, WarrantyTicketDevice
} from '../models/warranty.js';
import { MainProduct } from '../models/MainHelpers.js';
import {
  getMailTransporter, sendWarrantyNotification, generateTicketNumber,
  computeDueDate, logError, logAudit, renderTemplate,
  notifyWarrantyUsers, getTicketRecipientIds
} from './warrantyService.js';
import {
  isWarrantyGraphProvider,
  checkWarrantyGraphStatus,
  fetchWarrantyGraphInboxMessages,
  fetchWarrantyGraphMessageByUid
} from './warrantyMicrosoftGraphService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.resolve(__dirname, '../uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const settingsFilePath = path.join(uploadDir, 'email_settings.json');
let cachedEmailSettings = null;

export const getEmailSettings = () => {
  if (cachedEmailSettings) return cachedEmailSettings;
  try {
    if (fs.existsSync(settingsFilePath)) {
      const raw = JSON.parse(fs.readFileSync(settingsFilePath, 'utf8'));
      cachedEmailSettings = {
        autoCreateUrgent: Boolean(raw.autoCreateUrgent),
        hideLinkedByDefault: Boolean(raw.hideLinkedByDefault),
        notifyUnassignedByEmail: Boolean(raw.notifyUnassignedByEmail)
      };
      return cachedEmailSettings;
    }
  } catch (_) {}
  cachedEmailSettings = {
    autoCreateUrgent: false,
    hideLinkedByDefault: false,
    notifyUnassignedByEmail: false
  };
  return cachedEmailSettings;
};

export const updateEmailSettings = (patch = {}) => {
  const cur = getEmailSettings();
  cachedEmailSettings = {
    ...cur,
    ...(patch.autoCreateUrgent !== undefined ? { autoCreateUrgent: Boolean(patch.autoCreateUrgent) } : {}),
    ...(patch.hideLinkedByDefault !== undefined ? { hideLinkedByDefault: Boolean(patch.hideLinkedByDefault) } : {}),
    ...(patch.notifyUnassignedByEmail !== undefined ? { notifyUnassignedByEmail: Boolean(patch.notifyUnassignedByEmail) } : {})
  };
  try {
    fs.writeFileSync(settingsFilePath, JSON.stringify(cachedEmailSettings, null, 2), 'utf8');
  } catch (_) {}
  return cachedEmailSettings;
};

export const setInboxEmailHidden = async ({ uid, messageId, subject, from, date, hidden = true, reason = null }) => {
  const uidStr = uid ? String(uid) : null;
  let syncRecord = null;
  if (uidStr) {
    syncRecord = await WarrantyEmailSync.findOne({ where: { uid: uidStr }, order: [['id', 'DESC']] });
  }
  if (!syncRecord && messageId) {
    syncRecord = await WarrantyEmailSync.findOne({ where: { message_id: messageId }, order: [['id', 'DESC']] });
  }

  if (syncRecord) {
    syncRecord.is_hidden = Boolean(hidden);
    syncRecord.hidden_reason = hidden ? (reason || 'Ukryto ręcznie z widoku skrzynki') : null;
    if (hidden && (!syncRecord.action_taken || syncRecord.action_taken === 'oczekuje_w_skrzynce')) {
      syncRecord.action_taken = 'ukryto_z_widoku';
    } else if (!hidden && syncRecord.action_taken === 'ukryto_z_widoku') {
      syncRecord.action_taken = syncRecord.ticket_id ? 'utworzono_nowa_sprawe' : 'oczekuje_w_skrzynce';
    }
    await syncRecord.save();
  } else {
    syncRecord = await WarrantyEmailSync.create({
      uid: uidStr,
      message_id: messageId || null,
      direction: 'in',
      from_address: from || null,
      subject: subject || '(Brak tematu)',
      action_taken: hidden ? 'ukryto_z_widoku' : 'oczekuje_w_skrzynce',
      received_at: date ? new Date(date) : new Date(),
      is_hidden: Boolean(hidden),
      hidden_reason: hidden ? (reason || 'Ukryto ręcznie z widoku skrzynki') : null
    });
  }
  return syncRecord;
};

// ============================================================================================
// Dekodowanie RFC 2047 (nagłówki MIME =?UTF-8?B?...?= oraz =?UTF-8?Q?...?=) i Quoted-Printable
// ============================================================================================
export const decodeQuotedPrintable = (str, charset = 'utf-8') => {
  const cleaned = String(str || '').replace(/=\r?\n/g, '');
  const bytes = [];
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(cleaned.slice(i + 1, i + 3))) {
      bytes.push(parseInt(cleaned.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(cleaned.charCodeAt(i));
    }
  }
  try {
    return new TextDecoder(charset).decode(new Uint8Array(bytes));
  } catch {
    return Buffer.from(bytes).toString('utf8');
  }
};

export const decodeMimeWords = (str) => {
  if (!str) return '';
  return String(str)
    .replace(/\?=(\s+)=\?/g, '?==?')
    .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, charset, encoding, text) => {
      try {
        if (encoding.toUpperCase() === 'B') {
          const buf = Buffer.from(text, 'base64');
          return new TextDecoder(charset).decode(buf);
        }
        const qText = text.replace(/_/g, ' ');
        return decodeQuotedPrintable(qText, charset);
      } catch {
        return text;
      }
    });
};

// ============================================================================================
// Parser surowej wiadomości RFC822 (nagłówki, treść tekstowa, HTML, załączniki)
// ============================================================================================
export const parseHeaders = (headerBlock) => {
  const unfolded = String(headerBlock || '').replace(/\r?\n[ \t]+/g, ' ');
  const headers = {};
  for (const line of unfolded.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx > 0) {
      const key = line.slice(0, idx).trim().toLowerCase();
      const val = line.slice(idx + 1).trim();
      headers[key] = headers[key] ? `${headers[key]}, ${val}` : val;
    }
  }
  return headers;
};

const extractParam = (headerVal, paramName) => {
  if (!headerVal) return null;
  // Obsługa RFC 2231 filename*=UTF-8''...
  const starRegex = new RegExp(`${paramName}\\*=([^']*)'[^']*'([^;\\s]+)`, 'i');
  const starMatch = headerVal.match(starRegex);
  if (starMatch) {
    try {
      return decodeURIComponent(starMatch[2]);
    } catch {
      return starMatch[2];
    }
  }
  const regex = new RegExp(`${paramName}\\s*=\\s*(?:"([^"]+)"|([^;\\s]+))`, 'i');
  const match = headerVal.match(regex);
  if (!match) return null;
  return decodeMimeWords(match[1] || match[2]);
};

export const parseMimePart = (rawPart) => {
  const sepMatch = rawPart.match(/\r?\n\r?\n/);
  if (!sepMatch) return { headers: {}, body: rawPart };
  const sepIdx = sepMatch.index;
  const headerBlock = rawPart.slice(0, sepIdx);
  const bodyBlock = rawPart.slice(sepIdx + sepMatch[0].length);
  return { headers: parseHeaders(headerBlock), body: bodyBlock };
};

export const parseRawEmail = (rawEmail) => {
  const result = {
    subject: '',
    from: '',
    fromEmail: '',
    to: '',
    date: null,
    messageId: '',
    textBody: '',
    htmlBody: '',
    attachments: []
  };

  const { headers, body } = parseMimePart(rawEmail);
  result.subject = decodeMimeWords(headers['subject'] || '').trim();
  result.from = decodeMimeWords(headers['from'] || '').trim();
  const emailMatch = result.from.match(/<([^>]+)>/) || result.from.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  result.fromEmail = emailMatch ? emailMatch[1].toLowerCase().trim() : result.from.toLowerCase().trim();
  result.to = decodeMimeWords(headers['to'] || '').trim();
  result.messageId = (headers['message-id'] || '').trim();
  result.date = headers['date'] ? new Date(headers['date']) : new Date();
  if (isNaN(result.date.getTime())) result.date = new Date();

  const walkPart = (partHeaders, partBody) => {
    const ct = (partHeaders['content-type'] || 'text/plain').toLowerCase();
    const cd = (partHeaders['content-disposition'] || '').toLowerCase();
    const cte = (partHeaders['content-transfer-encoding'] || '').toLowerCase().trim();
    const charset = extractParam(partHeaders['content-type'], 'charset') || 'utf-8';
    const boundary = extractParam(partHeaders['content-type'], 'boundary');

    if (ct.startsWith('multipart/') && boundary) {
      const escaped = boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const parts = partBody.split(new RegExp(`--${escaped}(?:--)?\\r?\\n?`));
      for (let i = 1; i < parts.length; i++) {
        const sub = parts[i].trim();
        if (!sub || sub === '--') continue;
        const parsedSub = parseMimePart(parts[i]);
        if (Object.keys(parsedSub.headers).length > 0) {
          walkPart(parsedSub.headers, parsedSub.body);
        }
      }
      return;
    }

    const filename =
      extractParam(partHeaders['content-disposition'], 'filename') ||
      extractParam(partHeaders['content-type'], 'name');

    const isAttachment = cd.includes('attachment') || (filename && !ct.startsWith('text/plain') && !ct.startsWith('text/html'));

    if (isAttachment || filename) {
      let buffer;
      if (cte === 'base64') {
        buffer = Buffer.from(partBody.replace(/\s+/g, ''), 'base64');
      } else if (cte === 'quoted-printable') {
        buffer = Buffer.from(decodeQuotedPrintable(partBody, charset), 'utf8');
      } else {
        buffer = Buffer.from(partBody, 'binary');
      }
      if (buffer.length > 0) {
        result.attachments.push({
          filename: filename || `zalacznik_${Date.now()}.bin`,
          mimeType: ct.split(';')[0].trim(),
          buffer,
          size: buffer.length
        });
      }
      return;
    }

    let decodedText = partBody;
    if (cte === 'base64') {
      try {
        const buf = Buffer.from(partBody.replace(/\s+/g, ''), 'base64');
        decodedText = new TextDecoder(charset).decode(buf);
      } catch {
        decodedText = Buffer.from(partBody.replace(/\s+/g, ''), 'base64').toString('utf8');
      }
    } else if (cte === 'quoted-printable') {
      decodedText = decodeQuotedPrintable(partBody, charset);
    } else {
      try {
        const buf = Buffer.from(partBody, 'binary');
        decodedText = new TextDecoder(charset || 'utf-8').decode(buf);
      } catch {
        decodedText = Buffer.from(partBody, 'binary').toString('utf8');
      }
    }

    if (ct.startsWith('text/plain')) {
      result.textBody += (result.textBody ? '\n' : '') + decodedText.trim();
    } else if (ct.startsWith('text/html')) {
      result.htmlBody += (result.htmlBody ? '\n' : '') + decodedText.trim();
    }
  };

  walkPart(headers, body);

  if (!result.textBody && result.htmlBody) {
    result.textBody = result.htmlBody
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .trim();
  }

  return result;
};

// ============================================================================================
// Narzędzia folderów załączników (osobny folder dla każdego zgłoszenia + archiwum usuniętych)
// ============================================================================================
export const getTicketFolderName = (ticketNumber, ticketId) => {
  const base = ticketNumber
    ? String(ticketNumber).trim().replace(/[\/\\:*?"<>|\s]+/g, '_')
    : `SPRAWA_${ticketId || 'NIEZNANA'}`;
  return base.replace(/_+/g, '_').replace(/^_|_$/g, '');
};

export const ensureTicketUploadFolder = (ticketNumber, ticketId) => {
  const folderName = getTicketFolderName(ticketNumber, ticketId);
  const folderPath = path.join(uploadDir, folderName);
  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath, { recursive: true });
  }
  return { folderName, folderPath };
};

export const ensureDeletedArchiveFolder = (ticketNumber, ticketId) => {
  const folderName = getTicketFolderName(ticketNumber, ticketId);
  const archivePath = path.join(uploadDir, '_ARCHIWUM_USUNIETE', folderName);
  if (!fs.existsSync(archivePath)) {
    fs.mkdirSync(archivePath, { recursive: true });
  }
  return { folderName: `_ARCHIWUM_USUNIETE/${folderName}`, archivePath };
};

export const buildSafeTicketFilename = (originalName = 'plik.bin') => {
  const ext = path.extname(originalName || '') || '.bin';
  const base = path.basename(originalName || 'plik', ext)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 80) || 'zalacznik';
  const now = new Date();
  const stamp = now.toISOString().slice(0, 19).replace(/[-:T]/g, '');
  const shortRand = crypto.randomBytes(2).toString('hex');
  return `${stamp}_${shortRand}_${base}${ext}`;
};

export const stripEmailSignature = (rawText = '') => {
  if (!rawText) return '';
  let text = String(rawText);
  // Odcięcie po standardowym separatorze stopki "--" lub stopce korporacyjnej RODO
  const sigPatterns = [
    /\r?\n--\s*\r?\n[\s\S]*$/,
    /\s*--\s*Email Signature[\s\S]*$/i,
    /\r?\nInformujemy,\s*że\s*administratorem\s*Państwa\s*danych\s*osobowych[\s\S]*$/i,
    /\r?\nNiniejsza\s*wiadomość\s*może\s*zawierać\s*informacje\s*prawnie\s*chronione[\s\S]*$/i
  ];
  for (const pat of sigPatterns) {
    text = text.replace(pat, '');
  }
  return text.trim();
};

// ============================================================================================
// Parser tytułu (tematu) i treści wiadomości e-mail wg konwencji ETA Gwarancje
// (obsługuje zarówno wiadomości ustrukturyzowane, jak i potoczne zgłoszenia z terenu)
// ============================================================================================
export const parseWarrantyEmailSubject = (subject = '', body = '', refDate = null) => {
  const s = String(subject || '').trim();
  const b = String(body || '').trim();
  const cleanBody = stripEmailSignature(b);
  const combined = `${s}\n${cleanBody}`;

  // 0. Wykrycie automatycznych zwrotek serwerowych (MAILER-DAEMON / Autoresponder)
  const isSystemBounce = /(MAILER-DAEMON|postmaster@|failure notice|\[Autoresponder\]|Delivery Status Notification|Undelivered Mail)/i.test(combined);

  // 1. Szukamy numeru istniejącego zgłoszenia: GW/RRRR/NNNN, GW/RRRR/BUDOWA/NNNN lub GW/BUDOWA/RRRR/NNNN
  const gwMatch = combined.match(/\b(GW\/(?:[A-Z0-9_-]+\/)?\d{4}\/(?:[A-Z0-9_-]+\/)?\d{1,6})\b/i);
  const ticketNumber = gwMatch ? gwMatch[1].toUpperCase() : null;

  // Pomocnicza funkcja wyciągająca wartość "Klucz: Wartość" z wiersza tekstu
  const extractLineField = (labelsRegex) => {
    const re = new RegExp(`(?:^|\\r?\\n)\\s*(?:[-*•]\\s*)?(?:${labelsRegex})\\s*:\\s*([^\\r\\n]+)`, 'i');
    const m = cleanBody.match(re);
    return m && m[1] ? m[1].trim() : null;
  };

  // 2. Priorytet z tagów w temacie lub treści: [P1], [P2], [P3], PILNE, KRYTYCZNE, AWARIA
  let priority = 'P3';
  if (/(\[P1\]|\bP1\b|KRYTYCZN|AWARIA\s+KRYTYCZN|BEZPIECZEŃSTW|WSTRZYMANIE\s+RUCHU)/i.test(combined)) {
    priority = 'P1';
  } else if (/(\[P2\]|\bP2\b|WYSOKI|\bPILNE\b|\bPILNY\b|PILNIE)/i.test(combined)) {
    priority = 'P2';
  }

  // 3. Numer budowy lub kontraktu z tematu lub treści np. [BUDOWA: LK131], [UMOWA: 12/2025] lub "Umowa: 12/2025 (Modernizacja...)"
  const buildTagMatch = combined.match(/\[\s*(?:BUDOWA|BUD|KONTRAKT|UMOWA)\s*:\s*([^\]]+)\]/i);
  const contractLineRaw = extractLineField('Umowa|Kontrakt|Nr\\s+umowy|Numer\\s+umowy');
  let contractHint = buildTagMatch ? buildTagMatch[1].trim() : null;
  let taskNameHint = extractLineField('Zadanie|Nazwa\\s+zadania|Inwestycja|Projekt');

  if (contractLineRaw) {
    const parenMatch = contractLineRaw.match(/^([^(]+?)\s*\(([^)]+)\)\s*$/);
    if (parenMatch) {
      if (!contractHint) contractHint = parenMatch[1].trim();
      if (!taskNameHint) taskNameHint = parenMatch[2].trim();
    } else if (!contractHint) {
      contractHint = contractLineRaw.trim();
    }
  }

  if (!contractHint && ticketNumber) {
    const parts = ticketNumber.split('/');
    if (parts.length === 4 && !/^\d{4}$/.test(parts[2])) {
      contractHint = parts[2];
    } else if (parts.length === 4 && !/^\d{4}$/.test(parts[1])) {
      contractHint = parts[1];
    }
  }

  // 4. Jednostka PKP PLK (np. "Jednostka PKP PLK: IZ Sosnowiec" lub "Zakład Linii Kolejowych w Sosnowcu")
  let pkpUnit = extractLineField('Jednostka\\s+PKP\\s+PLK|Jednostka\\s+PLK|Jednostka|Zakład\\s+PLK|Sekcja');
  if (!pkpUnit) {
    const izMatch = cleanBody.match(/\b(IZ\s+[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż -]{2,25}|Zakład\s+Linii\s+Kolejowych\s+w\s+[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż -]{2,25}|ISE\s+[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż -]{2,25})/i);
    if (izMatch) pkpUnit = izMatch[1].trim();
  }

  // 5. Linia kolejowa (LK) i kilometr (obsługuje zarówno "LK 131", jak i "linia 139", "linii kolejowej nr 131")
  const lkMatch =
    combined.match(/\bLK\s*[-:]?\s*(\d+[a-zA-Z]?)\b/i) ||
    combined.match(/\blini[ai]\s+(?:kolejow(?:a|ej)\s+)?(?:nr\s*)?(\d{1,4}[a-zA-Z]?)\b/i);
  const kmMatch = combined.match(/\bkm\s*(\d+[.,]?\d*)\b/i);
  const lineNumber = lkMatch ? lkMatch[1] : null;
  const kilometer = kmMatch ? kmMatch[1].replace(',', '.') : null;

  // 6. Lokalizacja / Stacja / Obiekt (obsługuje "Lokalizacja: ...", "[STACJA: ...]", "na stacji Katowice Ligota", "stacja Chorzów Batory")
  const objTagMatch = combined.match(/\[\s*(?:OBIEKT|STACJA|MIEJSCE|LOKALIZACJA)\s*:\s*([^\]]+)\]/i);
  const locLineRaw = extractLineField('Lokalizacja|Miejsce|Obiekt|Stacja|Posterunek');
  const stationInflectedMatch = combined.match(
    /\b(?:na\s+)?(stacji|stacja|przystanku|przystanek|posterunku|posterunek|nastawni|nastawnia)[ \t]+([A-ZĄĆĘŁŃÓŚŹŻ][A-Za-ząćęłńóśźż0-9 \t-]{2,35}?)(?=\s*\(|\s*,|\s+linia|\s+LK|\s+km|\r|\n|--|[.;]|$)/i
  );

  let stationName = null;
  if (stationInflectedMatch) {
    stationName = stationInflectedMatch[2].trim();
  } else if (locLineRaw) {
    stationName = locLineRaw.split(',')[0].replace(/^(?:stacja|stacji)\s+/i, '').trim();
  }

  const locationHint =
    locLineRaw ||
    (objTagMatch ? objTagMatch[1].trim() : null) ||
    (stationInflectedMatch ? `stacja ${stationInflectedMatch[2].trim()}` : null);

  // 7. Branża (jawna z "Branża: ..." lub wnioskowana ze słów kluczowych)
  let branch = extractLineField('Branża|System|Kategoria');
  if (!branch) {
    if (/(zegar|wyświetlacz|tablic|megafon|nagłośnieni|csdip|sdip|monitoring|kamer|kasownik|infokiosk)/i.test(combined)) {
      branch = 'CSDIP / Teletechnika';
    } else if (/(srk|semafor|zwrotnic|przejazd|rogatk|ssp|blokad|tarcza)/i.test(combined)) {
      branch = 'SRK (Sterowanie Ruchem Kolejowym)';
    } else if (/(zasilacz|zasilani|rozdzielni|kabel|transformator|ups|napięci|bezpiecznik)/i.test(combined)) {
      branch = 'Elektroenergetyka / Teletechnika';
    }
  }

  // 8. Wpływ na ruch (jawny z "Wpływ na ruch: ..." lub wnioskowany z treści)
  let trafficImpact = extractLineField('Wpływ\\s+na\\s+ruch|Zagrożenie\\s+ruchu|Skutki');
  if (!trafficImpact) {
    if (/wstrzymani[ea]\s+ruchu|zatrzymani[ea]\s+pociąg/i.test(combined)) {
      trafficImpact = 'Wstrzymanie / opóźnienia w ruchu pociągów';
    } else if (/pasażerowie\s+się\s+skarżą|brak\s+informacji|utrudnieni[ea]\s+dla\s+podróżnych|nie\s+pokazuje\s+rozkładu/i.test(combined)) {
      trafficImpact = 'Utrudnienie dla podróżnych (brak poprawnej informacji pasażerskiej)';
    }
  }

  // 9. Urządzenie, numer seryjny, wyróżnik
  const deviceNameHint = extractLineField('Urządzenie|Przedmiot\\s+zgłoszenia|Nazwa\\s+urządzenia|Element');
  const serialHint = extractLineField('Nr\\s+seryjny|Numer\\s+seryjny|S\\/N|SN|Nr\\s+fabryczny');
  const markerHint = extractLineField('Wyróżnik|Oznaczenie|Symbol');

  // 10. Zgłaszający, Osoba kontaktowa, Telefon
  let reporter = extractLineField('Zgłaszający|Zgłosił|Autor\\s+zgłoszenia');
  let contactPerson = extractLineField('Osoba\\s+kontaktowa|Kontakt|Do\\s+kontaktu');
  const phoneLine = extractLineField('Telefon|Tel\\.?|Kom\\.?|Nr\\s+tel\\.?');
  const emailLine = extractLineField('E-mail|Email|Mail');

  // Wykrywanie telefonu i podpisu w nieustrukturyzowanym mailu (np. "Tomasz Wiśniewski\ntel. 509 888 777\nNastawnia KL")
  const inlinePhoneMatch = cleanBody.match(/(?:tel\.?|telefon|kom\.?)\s*[:.]?\s*(\+?\d[\d\s-]{7,14}\d)/i);
  const detectedPhone = phoneLine || (inlinePhoneMatch ? inlinePhoneMatch[1].trim() : null);

  if (!reporter || !contactPerson) {
    // Szukamy bloku typu "W razie pytań dzwonić do mnie:\nImię Nazwisko" lub podpisu po "Z poważaniem,"
    const callMeMatch = cleanBody.match(/(?:dzwonić\s+do\s+mnie|kontakt\s+do\s+mnie|w\s+razie\s+pytań[^\r\n]*)[:\s]*\r?\n\s*([A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż]+\s+[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż-]+)/i);
    const regardsMatch = cleanBody.match(/(?:Z\s+poważaniem|Pozdrawiam)[,\s]*\r?\n\s*([A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż]+\s+[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż-]+)/i);
    const nastawniaMatch = cleanBody.match(/\b(Nastawnia\s+[A-Z0-9_-]{1,12})\b/i);

    const inferredPerson = (callMeMatch && callMeMatch[1].trim()) || (regardsMatch && regardsMatch[1].trim()) || null;
    if (inferredPerson) {
      const extraParts = [
        nastawniaMatch ? nastawniaMatch[1].trim() : null,
        detectedPhone ? `tel. ${detectedPhone}` : null
      ].filter(Boolean);
      const formattedPerson = extraParts.length ? `${inferredPerson} (${extraParts.join(', ')})` : inferredPerson;
      if (!reporter) reporter = inferredPerson;
      if (!contactPerson) contactPerson = formattedPerson;
    }
  }

  if (contactPerson && detectedPhone && !contactPerson.includes(detectedPhone)) {
    contactPerson = `${contactPerson} (tel. ${detectedPhone}${emailLine ? `, ${emailLine}` : ''})`;
  } else if (!contactPerson && detectedPhone) {
    contactPerson = `tel. ${detectedPhone}${emailLine ? `, ${emailLine}` : ''}`;
  }

  // 11. Data i godzina wystąpienia usterki (np. "W dniu dzisiejszym od godziny 07:45")
  let occurredAt = null;
  const occurredLine = extractLineField('Data\\s+wystąpienia|Wystąpienie\\s+awarii|Godzina\\s+wystąpienia');
  if (occurredLine) {
    const d = new Date(occurredLine);
    if (!isNaN(d.getTime())) occurredAt = d;
  }
  if (!occurredAt) {
    const timeMatch = cleanBody.match(/\b(?:od\s+godziny|od\s+godz\.?|o\s+godzinie|o\s+godz\.?)\s*(\d{1,2})[:.](\d{2})\b/i);
    if (timeMatch) {
      const baseDate = refDate ? new Date(refDate) : new Date();
      if (!isNaN(baseDate.getTime())) {
        const d = new Date(baseDate);
        d.setHours(Number(timeMatch[1]), Number(timeMatch[2]), 0, 0);
        occurredAt = d;
      }
    }
  }

  // 12. Czysty tytuł usterki (bez tagów w nawiasach kwadratowych)
  const cleanSubject = s.replace(/\[[^\]]+\]/g, '').replace(/\s+/g, ' ').trim();
  const cleanTitle = cleanSubject || s || 'Zgłoszenie e-mail';

  // 13. Czy temat lub treść wskazuje na zgłoszenie / korespondencję gwarancyjną
  const isNewTicketIntent = !isSystemBounce && /(\[ZGŁOSZENIE\]|\[USTERKA\]|\[REKLAMACJA\]|\[GWARANCJA\]|\[AWARIA\]|\[P1\]|\[P2\]|\[P3\]|GW\/|zgłoszenie|usterk|reklamacj|awari|gwarancj|protokół|serwis|mruga|nie\s+działa|uszkodz)/i.test(combined);

  return {
    ticketNumber,
    priority,
    contractHint,
    taskNameHint,
    pkpUnit,
    lineNumber,
    kilometer,
    locationHint,
    stationName,
    branch,
    trafficImpact,
    deviceNameHint,
    serialHint,
    markerHint,
    reporter,
    contactPerson,
    detectedPhone,
    occurredAt,
    cleanTitle,
    cleanBody: cleanBody || b,
    isNewTicketIntent,
    isSystemBounce
  };
};

// ============================================================================================
// Klient IMAP SSL (oparty o natywny moduł tls w Node.js - port 993 SSL)
// ============================================================================================
const runImapSession = async (callback) => {
  const host = process.env.IMAP_HOST || 'imap.iq.pl';
  const port = Number(process.env.IMAP_PORT) || 993;
  const user = process.env.IMAP_USER || process.env.SMTP_USER || 'serwis@etagliwice.pl';
  const pass = process.env.IMAP_PASS || process.env.SMTP_PASS || '';

  if (!host || !user || !pass) {
    throw new Error('Brak pełnej konfiguracji IMAP w pliku .env');
  }

  return new Promise((resolve, reject) => {
    let tagCounter = 1;
    let buffer = '';
    let currentWait = null;
    let settled = false;

    const socket = tls.connect({ host, port, servername: host, rejectUnauthorized: false });
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { socket.destroy(); } catch {}
        reject(new Error(`Przekroczono limit czasu połączenia IMAP (${host}:${port})`));
      }
    }, 60000);

    const checkBuffer = () => {
      if (!currentWait) return;
      const { tag, onDone, onFail } = currentWait;
      if (!tag) {
        // Czekamy na powitanie serwera "* OK"
        if (/\* OK[^\r\n]*\r?\n/.test(buffer)) {
          const out = buffer;
          buffer = '';
          currentWait = null;
          onDone(out);
        }
        return;
      }
      const lineRegex = new RegExp(`(^|\\r?\\n)${tag} (OK|NO|BAD) ([^\\r\\n]*)\\r?\\n`);
      const match = buffer.match(lineRegex);
      if (match) {
        const status = match[2];
        const msg = match[3];
        const fullResponse = buffer;
        buffer = '';
        currentWait = null;
        if (status === 'OK') onDone(fullResponse);
        else onFail(new Error(`IMAP ${status}: ${msg}`));
      }
    };

    socket.on('data', (chunk) => {
      buffer += chunk.toString('binary');
      checkBuffer();
    });

    socket.on('error', (err) => {
      clearTimeout(timeout);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });

    const sendCommand = (cmd) => new Promise((resCmd, rejCmd) => {
      const tag = `A${String(tagCounter++).padStart(3, '0')}`;
      currentWait = { tag, onDone: resCmd, onFail: rejCmd };
      socket.write(`${tag} ${cmd}\r\n`);
    });

    const waitGreeting = () => new Promise((resGreet, rejGreet) => {
      currentWait = { tag: null, onDone: resGreet, onFail: rejGreet };
      checkBuffer();
    });

    (async () => {
      try {
        await waitGreeting();
        const escapedUser = `"${user.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
        const escapedPass = `"${pass.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
        await sendCommand(`LOGIN ${escapedUser} ${escapedPass}`);
        const result = await callback(sendCommand);
        try { await sendCommand('LOGOUT'); } catch {}
        clearTimeout(timeout);
        if (!settled) {
          settled = true;
          try { socket.end(); } catch {}
          resolve(result);
        }
      } catch (err) {
        clearTimeout(timeout);
        if (!settled) {
          settled = true;
          try { socket.destroy(); } catch {}
          reject(err);
        }
      }
    })();
  });
};

// ============================================================================================
// Sprawdzenie statusu połączenia SMTP i IMAP
// ============================================================================================
export const checkEmailStatus = async () => {
  if (isWarrantyGraphProvider()) {
    return await checkWarrantyGraphStatus();
  }

  const status = {
    email: process.env.SMTP_USER || 'serwis@etagliwice.pl',
    smtp: { host: process.env.SMTP_HOST || 'smtp.iq.pl', port: Number(process.env.SMTP_PORT) || 465, ok: false, message: '' },
    imap: { host: process.env.IMAP_HOST || 'imap.iq.pl', port: Number(process.env.IMAP_PORT) || 993, ok: false, totalMessages: 0, unseenMessages: 0, message: '' },
    pop3: { host: process.env.POP3_HOST || 'pop3.iq.pl', port: Number(process.env.POP3_PORT) || 995 }
  };

  try {
    const transporter = getMailTransporter();
    if (transporter) {
      await transporter.verify();
      status.smtp.ok = true;
      status.smtp.message = 'Połączenie SMTP SSL aktywne i zweryfikowane';
    } else {
      status.smtp.message = 'Brak konfiguracji SMTP';
    }
  } catch (e) {
    status.smtp.ok = false;
    status.smtp.message = e.message;
  }

  try {
    await runImapSession(async (cmd) => {
      const selectRes = await cmd('SELECT INBOX');
      const existsMatch = selectRes.match(/\* (\d+) EXISTS/);
      status.imap.totalMessages = existsMatch ? Number(existsMatch[1]) : 0;

      const searchRes = await cmd('UID SEARCH UNSEEN');
      const unseenLine = searchRes.match(/\* SEARCH([^\r\n]*)/);
      const unseenIds = unseenLine && unseenLine[1].trim() ? unseenLine[1].trim().split(/\s+/).filter(Boolean) : [];
      status.imap.unseenMessages = unseenIds.length;
      status.imap.ok = true;
      status.imap.message = 'Połączenie IMAP SSL aktywne i zweryfikowane';
    });
  } catch (e) {
    status.imap.ok = false;
    status.imap.message = e.message;
  }

  return status;
};

// ============================================================================================
// Zapis załączników wyodrębnionych z wiadomości e-mail w dedykowanym folderze zgłoszenia
// ============================================================================================
const saveEmailAttachments = async (ticketId, attachments = [], ticketNumber = null) => {
  const saved = [];
  if (!attachments || attachments.length === 0) return saved;
  const { folderName, folderPath } = ensureTicketUploadFolder(ticketNumber, ticketId);

  for (const att of attachments) {
    try {
      const safeName = buildSafeTicketFilename(att.filename);
      const fullPath = path.join(folderPath, safeName);
      fs.writeFileSync(fullPath, att.buffer);
      const hash = crypto.createHash('sha256').update(att.buffer).digest('hex');

      const isImage = /^image\//i.test(att.mimeType) || /\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(att.filename);
      const category = isImage ? 'zdjecie' : 'korespondencja';

      const created = await WarrantyAttachment.create({
        ticket_id: ticketId,
        category,
        file_name: safeName,
        original_name: att.filename,
        file_path: fullPath,
        folder_name: folderName,
        file_size: att.size,
        mime_type: att.mimeType,
        sha256_hash: hash,
        description: 'Załącznik pobrany automatycznie z wiadomości e-mail',
        is_archived: false
      });
      saved.push(created);
    } catch (e) {
      console.warn('[Warranty Email] Błąd zapisu załącznika z maila:', e.message);
    }
  }
  return saved;
};

// ============================================================================================
// Rozwiązywanie lub automatyczne zakładanie kontraktu z podpowiedzi w mailu + urządzenie
// ============================================================================================
export const resolveOrCreateContractFromHint = async (parsedSub) => {
  if (!parsedSub?.contractHint) return null;
  const hint = parsedSub.contractHint.trim();
  let contract = await WarrantyContract.findOne({
    where: {
      [Op.or]: [
        { construction_number: { [Op.like]: `%${hint}%` } },
        { contract_number: { [Op.like]: `%${hint}%` } },
        { task_name: { [Op.like]: `%${hint}%` } }
      ]
    },
    include: [{ model: WarrantySlaRule, as: 'slaRules' }]
  });

  if (!contract) {
    try {
      const start = new Date();
      start.setMonth(start.getMonth() - 6);
      const end = new Date();
      end.setFullYear(end.getFullYear() + 3);
      const created = await WarrantyContract.create({
        contract_number: hint.slice(0, 100),
        construction_number: hint.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60),
        task_name: (parsedSub.taskNameHint || (parsedSub.lineNumber ? `Zadanie inwestycyjne LK ${parsedSub.lineNumber}` : `Kontrakt gwarancyjny ${hint}`)).slice(0, 250),
        pkp_unit: parsedSub.pkpUnit || null,
        client_name: 'PKP Polskie Linie Kolejowe S.A.',
        eta_warranty_start: start.toISOString().slice(0, 10),
        eta_warranty_end: end.toISOString().slice(0, 10),
        status: 'w gwarancji',
        penalty_summary: 'Domyślne warunki SLA utworzone automatycznie na podstawie zgłoszenia e-mail (do weryfikacji).'
      });

      const defaultRules = [
        { contract_id: created.id, priority: 'P1', applies_to_priority: 'P1', kind: 'reakcja', label: 'Potwierdzenie i reakcja P1 (krytyczny)', duration: 4, unit: 'hours', calendar_type: '24/7', active: true },
        { contract_id: created.id, priority: 'P1', applies_to_priority: 'P1', kind: 'naprawa', label: 'Usunięcie awarii P1 (krytyczny)', duration: 24, unit: 'hours', calendar_type: '24/7', active: true },
        { contract_id: created.id, priority: 'P2', applies_to_priority: 'P2', kind: 'reakcja', label: 'Potwierdzenie zgłoszenia P2 (wysoki)', duration: 24, unit: 'hours', calendar_type: 'dni_robocze', active: true },
        { contract_id: created.id, priority: 'P2', applies_to_priority: 'P2', kind: 'naprawa', label: 'Usunięcie usterki P2 (wysoki)', duration: 7, unit: 'business_days', calendar_type: 'dni_robocze', active: true },
        { contract_id: created.id, priority: 'P3', applies_to_priority: 'P3', kind: 'reakcja', label: 'Potwierdzenie zgłoszenia P3 (standardowy)', duration: 3, unit: 'business_days', calendar_type: 'dni_robocze', active: true },
        { contract_id: created.id, priority: 'P3', applies_to_priority: 'P3', kind: 'naprawa', label: 'Usunięcie usterki P3 (standardowy)', duration: 14, unit: 'business_days', calendar_type: 'dni_robocze', active: true }
      ];
      await WarrantySlaRule.bulkCreate(defaultRules);
      contract = await WarrantyContract.findByPk(created.id, {
        include: [{ model: WarrantySlaRule, as: 'slaRules' }]
      });
    } catch (e) {
      console.warn('[Warranty Email] Nie udało się automatycznie utworzyć kontraktu:', e.message);
    }
  }
  return contract;
};

export const matchOrAttachDeviceFromParsedEmail = async (ticket, parsedSub) => {
  if (!ticket || !parsedSub) return null;
  let mainProd = null;
  try {
    const orConds = [];
    if (parsedSub.serialHint) orConds.push({ serial_number: { [Op.like]: `%${parsedSub.serialHint}%` } });
    if (parsedSub.markerHint) orConds.push({ marker: { [Op.like]: `%${parsedSub.markerHint}%` } });
    if (parsedSub.deviceNameHint && parsedSub.deviceNameHint.length >= 4) {
      orConds.push({ name: { [Op.like]: `%${parsedSub.deviceNameHint.slice(0, 40)}%` } });
    }
    if (orConds.length > 0) {
      mainProd = await MainProduct.findOne({ where: { [Op.or]: orConds } });
    }
  } catch (e) {
    console.warn('[Warranty Email] Błąd wyszukiwania MainProduct:', e.message);
  }

  // Jeśli w mailu podano nazwę urządzenia lub nr seryjny albo znaleziono produkt ETA, upewnijmy się że sprawa ma przypisane WarrantyDevice
  const devName = mainProd?.name || parsedSub.deviceNameHint;
  const devSerial = mainProd?.serial_number || parsedSub.serialHint;
  if (!devName && !devSerial) return null;

  try {
    let wDevice = null;
    if (mainProd) {
      wDevice = await WarrantyDevice.findOne({ where: { product_id: mainProd.id } });
    }
    if (!wDevice && devSerial) {
      wDevice = await WarrantyDevice.findOne({ where: { serial_number: devSerial } });
    }
    if (!wDevice) {
      wDevice = await WarrantyDevice.create({
        contract_id: ticket.contract_id || null,
        product_id: mainProd?.id || null,
        name: (devName || 'Urządzenie zgłoszone w mailu').slice(0, 200),
        category: parsedSub.branch || 'Urządzenie z maila',
        model: parsedSub.markerHint || mainProd?.marker || null,
        serial_number: devSerial || null,
        station: ticket.station || ticket.station_location || null,
        line_km: ticket.line_km || null,
        location_description: ticket.location_text || null
      });
    }

    await WarrantyTicketDevice.findOrCreate({
      where: { ticket_id: ticket.id, device_id: wDevice.id },
      defaults: { ticket_id: ticket.id, device_id: wDevice.id }
    });

    const updates = {};
    if (!ticket.primary_device_id) updates.primary_device_id = wDevice.id;
    if (!ticket.product_id && mainProd?.id) updates.product_id = mainProd.id;
    if (Object.keys(updates).length > 0) {
      await ticket.update(updates);
    }
    return wDevice;
  } catch (e) {
    console.warn('[Warranty Email] Błąd dopinania urządzenia z maila:', e.message);
    return null;
  }
};

// ============================================================================================
// ============================================================================================
// Pamięć podręczna sparsowanych wiadomości IMAP (przyspiesza odświeżanie i zapobiega timeoutom)
// ============================================================================================
const imapParsedCache = new Map();

const extractRawMailFromImapFetch = (fetchRes) => {
  if (!fetchRes) return '';
  const litMatch = fetchRes.match(/BODY(?:\.PEEK)?\[\]\s*\{(\d+)\}\r?\n/i);
  if (litMatch) {
    const startIdx = litMatch.index + litMatch[0].length;
    const byteLen = Number(litMatch[1]);
    return fetchRes.slice(startIdx, startIdx + byteLen);
  }
  const firstNewline = fetchRes.indexOf('\n');
  const lastParen = fetchRes.lastIndexOf(')\r\n');
  return fetchRes.slice(firstNewline + 1, lastParen > firstNewline ? lastParen : undefined);
};

// ============================================================================================
// Przetworzenie pojedynczej wiadomości e-mail:
// - jeśli zawiera numer istniejącej sprawy GW/... -> dopina do sprawy i wysyła powiadomienie
// - jeśli jest nową wiadomością podczas auto-synchronizacji -> rejestruje w skrzynce i wysyła powiadomienie,
//   aby użytkownik na Skrzynce e-mail mógł zweryfikować/edytować pola przed utworzeniem zgłoszenia GW
// - jeśli wywołano ręcznie z formularza (forceCreate: true) -> tworzy zgłoszenie GW z uwzględnieniem edycji użytkownika
// ============================================================================================
export const processIncomingEmail = async (parsedEmail, uidStr, options = { createNewForAll: false }) => {
  const { subject, from, fromEmail, to, date, messageId, textBody, attachments } = parsedEmail;
  const ov = options.overrides || {};

  // Sprawdzamy, czy wiadomość była już zaimportowana i przypisana do sprawy
  const existingSync = await WarrantyEmailSync.findOne({
    where: {
      [Op.or]: [
        ...(uidStr ? [{ uid: String(uidStr) }] : []),
        ...(messageId ? [{ message_id: messageId }] : [])
      ]
    }
  });
  if (existingSync && (existingSync.ticket_id || !options.forceCreate)) {
    return { skipped: true, reason: 'already_synced', sync: existingSync };
  }

  const ownEmail = (process.env.SMTP_USER || 'serwis@etagliwice.pl').toLowerCase();
  const parsedSub = parseWarrantyEmailSubject(subject, textBody, date || new Date());

  // Ignorujemy zwrotki serwerowe (MAILER-DAEMON / Autoresponder), chyba że użytkownik kliknął ręcznie "Utwórz zgłoszenie"
  if (parsedSub.isSystemBounce && !options.forceCreate) {
    return { skipped: true, reason: 'system_bounce_or_autoresponder' };
  }

  // 1. Sprawdzenie czy w temacie lub treści (albo w nadpisaniu) jest numer istniejącego zgłoszenia GW/...
  let ticket = null;
  const targetTicketNum = ov.ticket_number || parsedSub.ticketNumber;
  if (ov.attach_to_ticket_id) {
    ticket = await WarrantyTicket.findByPk(Number(ov.attach_to_ticket_id));
  } else if (targetTicketNum && !ov.force_new_ticket) {
    ticket = await WarrantyTicket.findOne({ where: { ticket_number: targetTicketNum } });
  }

  // Sprawdzenie, czy nadawca to zarejestrowany producent / podwykonawca
  let vendor = null;
  if (ov.vendor_id) {
    vendor = await WarrantyVendor.findByPk(Number(ov.vendor_id));
  } else if (fromEmail) {
    vendor = await WarrantyVendor.findOne({
      where: { email: { [Op.like]: `%${fromEmail}%` } }
    });
  }
  const audience = vendor ? 'vendor' : 'client';

  if (ticket) {
    const savedAtts = await saveEmailAttachments(ticket.id, attachments, ticket.ticket_number);
    const attSummary = savedAtts.length > 0 ? `\n\nZałączniki zapisane w sprawie (${savedAtts.length}): ${savedAtts.map(a => a.original_name).join(', ')}` : '';

    await WarrantyEvent.create({
      ticket_id: ticket.id,
      kind: 'email_in',
      title: subject || 'Wiadomość e-mail przychodząca',
      details: `${parsedSub.cleanBody || textBody || '(brak treści tekstowej)'}${attSummary}`,
      audience,
      metadata: {
        counterparty: from,
        from_email: fromEmail,
        to_email: to,
        message_id: messageId,
        uid: uidStr,
        direction: 'in',
        occurred_at: (date || new Date()).toISOString(),
        attachments_count: savedAtts.length
      }
    });

    let syncRecord = existingSync;
    if (syncRecord) {
      await syncRecord.update({
        ticket_id: ticket.id,
        ticket_number: ticket.ticket_number,
        action_taken: 'dopięto_do_sprawy'
      });
    } else {
      syncRecord = await WarrantyEmailSync.create({
        uid: uidStr ? String(uidStr) : null,
        message_id: messageId || null,
        direction: 'in',
        from_address: from,
        to_address: to,
        subject,
        text_body: parsedSub.cleanBody || textBody || '',
        ticket_id: ticket.id,
        ticket_number: ticket.ticket_number,
        action_taken: 'dopięto_do_sprawy',
        received_at: date || new Date()
      });
    }

    await logAudit({
      ticketId: ticket.id,
      userId: options.userId || null,
      action: 'email_received',
      entity: 'WarrantyTicket',
      entityId: ticket.id,
      details: { from, subject, attachments: savedAtts.length }
    });

    const recIds = getTicketRecipientIds(ticket);
    await notifyWarrantyUsers({
      userIds: recIds,
      includeManagers: recIds.length === 0,
      title: `[ODPOWIEDŹ E-MAIL] Nowa odpowiedź w sprawie ${ticket.ticket_number}`,
      message: `Od: ${from || fromEmail}\nTemat: ${subject || '(brak tematu)'}${savedAtts.length ? `\nZałączniki: ${savedAtts.length}` : ''}`,
      link: `/warranty/tickets/${ticket.id}`,
      sendEmail: false,
      ticket,
      dedupeHours: 1
    });

    return { skipped: false, action: 'attached_to_existing', ticket, sync: syncRecord };
  }

  // 2. Jeśli to automatyczna synchronizacja w tle (bez kliknięcia przez użytkownika "Utwórz zgłoszenie GW z tego maila"):
  // Sprawdzamy, czy włączony jest przełącznik automatycznego zakładania spraw dla pilnych maili [ZGŁOSZENIE] / [P1].
  const settings = getEmailSettings();
  const hasExplicitUrgentTag = /\[\s*(ZGŁOSZENIE|ZGLOSZENIE|P1|AWARIA|KRYTYCZNY)\s*\]/i.test(subject || '');
  const shouldAutoCreateUrgent = Boolean(settings.autoCreateUrgent && hasExplicitUrgentTag && !parsedSub.isSystemBounce);

  if (!options.forceCreate && !shouldAutoCreateUrgent) {
    const syncRecord = await WarrantyEmailSync.create({
      uid: uidStr ? String(uidStr) : null,
      message_id: messageId || null,
      direction: 'in',
      from_address: from,
      to_address: to,
      subject,
      text_body: parsedSub.cleanBody || textBody || '',
      ticket_id: null,
      ticket_number: null,
      action_taken: 'oczekuje_w_skrzynce',
      received_at: date || new Date()
    });

    await notifyWarrantyUsers({
      userIds: [],
      includeManagers: true,
      title: `[NOWA WIADOMOŚĆ] Nowa wiadomość na skrzynce Gwarancji: ${(subject || 'Brak tematu').slice(0, 120)}`,
      message: `Od: ${from || fromEmail || 'Nieznany nadawca'}. Przejdź do zakładki „Skrzynka e-mail”, zweryfikuj automatycznie rozpoznane pola i utwórz zgłoszenie GW.`,
      link: '/warranty/inbox',
      sendEmail: false,
      dedupeHours: 2
    });

    return { skipped: false, action: 'registered_in_inbox', sync: syncRecord };
  }

  // 3. Ręczne utworzenie zgłoszenia GW z wiadomości e-mail (z uwzględnieniem edycji użytkownika w modalu)
  let contract = null;
  if (ov.contract_id) {
    contract = await WarrantyContract.findByPk(Number(ov.contract_id), {
      include: [{ model: WarrantySlaRule, as: 'slaRules' }]
    });
  } else {
    const hintToUse = ov.contract_hint !== undefined ? ov.contract_hint : parsedSub.contractHint;
    if (hintToUse) {
      contract = await resolveOrCreateContractFromHint({ ...parsedSub, contractHint: hintToUse });
    }
  }

  const constructionNumber = contract?.construction_number || 'MAIN';
  const { number, year, seq } = await generateTicketNumber(constructionNumber);
  const priority = ov.priority || parsedSub.priority || 'P3';

  // Wyliczenie podstawy gwarancyjnej
  let warrantyBasis = ov.warranty_basis || 'nieustalone';
  if (!ov.warranty_basis) {
    if (contract?.eta_warranty_end) {
      warrantyBasis = new Date(contract.eta_warranty_end) >= new Date() ? 'w gwarancji ETA' : 'po gwarancji';
    } else if (/w\s+ramach\s+gwarancji\s+ETA|na\s+gwarancji/i.test(textBody || '')) {
      warrantyBasis = 'w gwarancji ETA';
    }
  }

  const finalLineNumber = ov.line_number !== undefined ? ov.line_number : (parsedSub.lineNumber || null);
  const finalKilometer = ov.kilometer !== undefined ? ov.kilometer : (parsedSub.kilometer || null);
  const finalStation = ov.station_location !== undefined
    ? ov.station_location
    : (parsedSub.locationHint || parsedSub.stationName || null);
  const finalLineKm = ov.line_km || [finalLineNumber && `LK ${finalLineNumber}`, finalKilometer && `km ${finalKilometer}`].filter(Boolean).join(' ') || null;

  let ownerId = null;
  if (ov.owner_id !== undefined && ov.owner_id !== null && ov.owner_id !== '' && ov.owner_id !== 'none') {
    ownerId = Number(ov.owner_id) || null;
  } else if (userId && (ov.owner_id === undefined || ov.owner_id === 'me')) {
    ownerId = Number(userId);
  }
  const coordinatorId = ov.coordinator_id ? Number(ov.coordinator_id) : null;

  const newTicket = await WarrantyTicket.create({
    ticket_number: number,
    year,
    seq_in_year: seq,
    contract_id: contract?.id || null,
    vendor_id: vendor?.id || null,
    product_id: ov.product_id ? Number(ov.product_id) : null,
    owner_id: ownerId,
    owner_ids: ownerId ? [ownerId] : [],
    coordinator_id: coordinatorId,
    coordinator_ids: coordinatorId ? [coordinatorId] : [],
    title: String(ov.title || parsedSub.cleanTitle || subject || 'Zgłoszenie e-mail').slice(0, 250),
    received_at: ov.received_at ? new Date(ov.received_at) : (date || new Date()),
    occurred_at: ov.occurred_at ? new Date(ov.occurred_at) : (parsedSub.occurredAt || null),
    channel: 'email',
    reporter: String(ov.reporter !== undefined ? ov.reporter : (parsedSub.reporter || from || '')).slice(0, 150),
    contact_person: String(ov.contact_person !== undefined ? ov.contact_person : (parsedSub.contactPerson || fromEmail || '')).slice(0, 150),
    client_reference: String(ov.client_reference !== undefined ? ov.client_reference : (subject || '')).slice(0, 150),
    pkp_unit: ov.pkp_unit !== undefined ? ov.pkp_unit : (parsedSub.pkpUnit || contract?.pkp_unit || null),
    description: ov.description !== undefined
      ? ov.description
      : (parsedSub.cleanBody || textBody || subject || 'Zgłoszenie zarejestrowane na podstawie wiadomości e-mail.'),
    station: finalStation,
    station_location: finalStation,
    location_text: finalStation,
    line_number: finalLineNumber,
    kilometer: finalKilometer,
    line_km: finalLineKm,
    branch: ov.branch !== undefined ? ov.branch : (parsedSub.branch || null),
    traffic_impact: ov.traffic_impact !== undefined ? ov.traffic_impact : (parsedSub.trafficImpact || null),
    warranty_basis: warrantyBasis,
    priority,
    status: priority === 'P1' ? 'W diagnostyce' : 'Nowe',
    next_action: priority === 'P1' ? 'Pilna diagnostyka i kontakt z PKP PLK' : 'Kwalifikacja zgłoszenia i przypisanie właściciela',
    next_action_due: new Date(Date.now() + (priority === 'P1' ? 4 : 24) * 3600000)
  });

  // Automatyczne utworzenie / powiązanie urządzenia zgłoszonego w mailu (oraz ew. produktu z bazy ETA)
  const mergedParsedForDevice = {
    ...parsedSub,
    deviceNameHint: ov.device_name !== undefined ? ov.device_name : parsedSub.deviceNameHint,
    serialHint: ov.serial_number !== undefined ? ov.serial_number : parsedSub.serialHint,
    markerHint: ov.marker !== undefined ? ov.marker : parsedSub.markerHint
  };
  if (ov.product_id) {
    try {
      const mp = await MainProduct.findByPk(Number(ov.product_id));
      if (mp) {
        const [dev] = await WarrantyDevice.findOrCreate({
          where: { product_id: mp.id },
          defaults: {
            contract_id: newTicket.contract_id || null,
            product_id: mp.id,
            order_id: mp.order_id || null,
            name: mp.name || `Produkt ETA #${mp.id}`,
            type: 'Produkt ETA',
            serial_number: mp.serial_number || null,
            location: [mp.city, mp.address].filter(Boolean).join(', ') || newTicket.station_location || null,
            line_track_km: [mp.line_number && `LK ${mp.line_number}`, mp.kilometer && `km ${mp.kilometer}`].filter(Boolean).join(' ') || newTicket.line_km || null
          }
        });
        await newTicket.update({ device_id: dev.id, product_id: mp.id });
        await WarrantyTicketDevice.findOrCreate({
          where: { ticket_id: newTicket.id, device_id: dev.id },
          defaults: { ticket_id: newTicket.id, device_id: dev.id }
        });
      }
    } catch (_) {}
  } else {
    await matchOrAttachDeviceFromParsedEmail(newTicket, mergedParsedForDevice);
  }

  const savedAtts = await saveEmailAttachments(newTicket.id, attachments, newTicket.ticket_number);

  await WarrantyEvent.create({
    ticket_id: newTicket.id,
    kind: 'email_in',
    title: `Utworzono zgłoszenie z wiadomości e-mail: ${subject}`,
    details: `Nadawca: ${from}\nData wiadomości: ${(date || new Date()).toLocaleString('pl-PL')}\n\n${newTicket.description}`,
    author_id: options.userId || null,
    audience: 'client',
    metadata: {
      counterparty: from,
      from_email: fromEmail,
      to_email: to,
      message_id: messageId,
      uid: uidStr,
      direction: 'in',
      occurred_at: (date || new Date()).toISOString(),
      attachments_count: savedAtts.length
    }
  });

  // Automatyczny start zegarów SLA z kontraktu
  if (contract?.slaRules?.length) {
    for (const rule of contract.slaRules) {
      if (rule.active !== false && (rule.applies_to_priority === 'ALL' || !rule.applies_to_priority || rule.applies_to_priority === priority || rule.priority === priority)) {
        const due = computeDueDate(newTicket.received_at, rule.duration, rule.unit);
        await WarrantyTimer.create({
          ticket_id: newTicket.id,
          sla_rule_id: rule.id,
          party: 'client',
          kind: rule.kind,
          label: rule.label,
          started_at: newTicket.received_at,
          original_due: due,
          current_due: due,
          status: 'running'
        });
      }
    }
  }

  // Automatyczne wygenerowanie roboczego projektu potwierdzenia przyjęcia
  await WarrantyDraft.create({
    ticket_id: newTicket.id,
    template_key: 'plk_ack',
    recipient_type: 'plk',
    recipient_email: fromEmail !== ownEmail ? fromEmail : '',
    subject: `Potwierdzenie przyjęcia zgłoszenia ${newTicket.ticket_number}`,
    content: `Szanowni Państwo,\n\npotwierdzamy przyjęcie zgłoszenia przesłanego drogą elektroniczną dnia ${new Date(newTicket.received_at).toLocaleString('pl-PL')}.\nZgłoszeniu nadano numer sprawy: ${newTicket.ticket_number}${newTicket.station_location ? ` (${newTicket.station_location}${newTicket.line_km ? `, ${newTicket.line_km}` : ''})` : ''}.\n\nSprawa została skierowana do weryfikacji technicznej. O dalszych krokach poinformujemy w kolejnej wiadomości.\n\nZ poważaniem,\nZespół Obsługi Gwarancji ETA Sp. z o.o.\n\n--- Zarejestrowana treść zgłoszenia ---\n${newTicket.description}`,
    status: 'roboczy'
  });

  let syncRecord = existingSync;
  if (syncRecord) {
    await syncRecord.update({
      ticket_id: newTicket.id,
      ticket_number: newTicket.ticket_number,
      action_taken: 'utworzono_nowe_zgloszenie'
    });
  } else {
    syncRecord = await WarrantyEmailSync.create({
      uid: uidStr ? String(uidStr) : null,
      message_id: messageId || null,
      direction: 'in',
      from_address: from,
      to_address: to,
      subject,
      text_body: parsedSub.cleanBody || textBody || '',
      ticket_id: newTicket.id,
      ticket_number: newTicket.ticket_number,
      action_taken: 'utworzono_nowe_zgloszenie',
      received_at: date || new Date()
    });
  }

  await logAudit({
    ticketId: newTicket.id,
    userId: options.userId || null,
    action: 'ticket_created_from_email',
    entity: 'WarrantyTicket',
    entityId: newTicket.id,
    details: { ticket_number: newTicket.ticket_number, from, subject, priority }
  });

  const newRecIds = getTicketRecipientIds(newTicket);
  await notifyWarrantyUsers({
    userIds: newRecIds,
    includeManagers: newRecIds.length === 0,
    excludeUserId: options.userId || null,
    title: `[NOWE ZGŁOSZENIE] Utworzono zgłoszenie gwarancyjne ${newTicket.ticket_number} (${priority})`,
    message: `${newTicket.title} — ${newTicket.station_location || ''} ${newTicket.line_km || ''}`.trim(),
    link: `/warranty/tickets/${newTicket.id}`,
    sendEmail: priority === 'P1',
    ticket: newTicket,
    dedupeHours: 1
  });

  return { skipped: false, action: 'created_new_ticket', ticket: newTicket, sync: syncRecord };
};

// ============================================================================================
// Synchronizacja skrzynki odbiorczej IMAP (pobranie ostatnich wiadomości z INBOX)
// ============================================================================================
let isSyncing = false;
export const syncImapInbox = async ({ limit = 25, createNewForAll = false } = {}) => {
  if (isSyncing) return { busy: true, message: 'Synchronizacja IMAP jest już w toku.' };
  isSyncing = true;
  const summary = { checked: 0, imported: 0, createdTickets: [], updatedTickets: [], newEmailsInInbox: 0, skipped: 0, errors: [] };

  try {
    if (isWarrantyGraphProvider()) {
      const batch = await fetchWarrantyGraphInboxMessages({ limit, includeAttachments: true });
      for (const item of batch.items) {
        const { uid, seen, parsed } = item;
        summary.checked++;
        const already = await WarrantyEmailSync.findOne({
          where: {
            [Op.or]: [
              { uid: String(uid) },
              ...(parsed.messageId ? [{ message_id: parsed.messageId }] : [])
            ]
          }
        });
        if (already) {
          summary.skipped++;
          continue;
        }

        try {
          const analysis = parseWarrantyEmailSubject(parsed.subject, parsed.textBody, parsed.date);
          imapParsedCache.set(String(uid), { seen, parsed, analysis });

          if (!parsed.subject && !parsed.textBody) {
            summary.skipped++;
            continue;
          }

          const outcome = await processIncomingEmail(parsed, uid, { createNewForAll });
          if (outcome.skipped) {
            summary.skipped++;
          } else {
            summary.imported++;
            if (outcome.action === 'created_new_ticket') {
              summary.createdTickets.push(outcome.ticket.ticket_number);
            } else if (outcome.action === 'attached_to_existing') {
              summary.updatedTickets.push(outcome.ticket.ticket_number);
            } else if (outcome.action === 'registered_in_inbox') {
              summary.newEmailsInInbox++;
            }
          }
        } catch (msgErr) {
          summary.errors.push(`Graph UID ${uid}: ${msgErr.message}`);
          await logError({
            kind: 'email_import_error',
            message: `Błąd importu wiadomości Exchange (Graph) UID ${uid}: ${msgErr.message}`,
            stack: msgErr.stack,
            context: { uid }
          });
        }
      }
      return summary;
    }

    await runImapSession(async (cmd) => {
      await cmd('SELECT INBOX');
      const searchRes = await cmd('UID SEARCH ALL');
      const searchLine = searchRes.match(/\* SEARCH([^\r\n]*)/);
      const allUids = searchLine && searchLine[1].trim() ? searchLine[1].trim().split(/\s+/).filter(Boolean) : [];
      const recentUids = allUids.slice(-limit);

      for (const uid of recentUids) {
        summary.checked++;
        const already = await WarrantyEmailSync.findOne({ where: { uid: String(uid) } });
        if (already) {
          summary.skipped++;
          continue;
        }

        try {
          let parsed = imapParsedCache.get(String(uid))?.parsed;
          if (!parsed) {
            const fetchRes = await cmd(`UID FETCH ${uid} (UID FLAGS BODY.PEEK[])`);
            const flagsMatch = fetchRes.match(/FLAGS\s*\(([^)]*)\)/i);
            const seen = flagsMatch ? /\\Seen/i.test(flagsMatch[1]) : false;
            const rawMail = extractRawMailFromImapFetch(fetchRes);
            if (!rawMail || !rawMail.trim()) {
              summary.skipped++;
              continue;
            }
            parsed = parseRawEmail(rawMail);
            const analysis = parseWarrantyEmailSubject(parsed.subject, parsed.textBody, parsed.date);
            imapParsedCache.set(String(uid), { seen, parsed, analysis });
          }

          if (!parsed.subject && !parsed.textBody) {
            summary.skipped++;
            continue;
          }

          const outcome = await processIncomingEmail(parsed, uid, { createNewForAll });
          if (outcome.skipped) {
            summary.skipped++;
          } else {
            summary.imported++;
            if (outcome.action === 'created_new_ticket') {
              summary.createdTickets.push(outcome.ticket.ticket_number);
            } else if (outcome.action === 'attached_to_existing') {
              summary.updatedTickets.push(outcome.ticket.ticket_number);
            } else if (outcome.action === 'registered_in_inbox') {
              summary.newEmailsInInbox++;
            }
          }
        } catch (msgErr) {
          summary.errors.push(`UID ${uid}: ${msgErr.message}`);
          await logError({
            kind: 'email_import_error',
            message: `Błąd importu wiadomości IMAP UID ${uid}: ${msgErr.message}`,
            stack: msgErr.stack,
            context: { uid }
          });
        }
      }
    });
  } catch (err) {
    summary.errors.push(err.message);
    if (!String(err.message || '').includes('AUTHENTICATIONFAILED')) {
      await logError({
        kind: 'imap_connection_error',
        message: `Błąd połączenia ze skrzynką IMAP (${process.env.IMAP_HOST || 'imap.iq.pl'}): ${err.message}`,
        stack: err.stack
      });
    }
  } finally {
    isSyncing = false;
  }

  return summary;
};

// ============================================================================================
// Pobranie na żywo listy wiadomości ze skrzynki IMAP (serwis@etagliwice.pl)
// ============================================================================================
export const fetchLiveImapInbox = async ({ limit = 40, autoSync = true } = {}) => {
  let syncSummary = null;
  if (autoSync) {
    try {
      syncSummary = await syncImapInbox({ limit, createNewForAll: false });
    } catch (_) {}
  }

  const messages = [];
  let totalInBox = 0;

  // Pobieramy ostatnie wiadomości wychodzące (SMTP), aby pokazać przy mailach w INBOX, czy odpowiedź/potwierdzenie zostało wysłane poprawnie
  const recentOutgoing = await WarrantyEmailSync.findAll({
    where: { direction: 'out' },
    order: [['id', 'DESC']],
    limit: 200
  }).catch(() => []);

  const buildInboxMessageEntry = async (uid, seen, parsed, analysis) => {
    const syncRecord = await WarrantyEmailSync.findOne({
      where: {
        [Op.or]: [
          { uid: String(uid) },
          ...(parsed.messageId ? [{ message_id: parsed.messageId }] : [])
        ]
      },
      order: [['id', 'DESC']]
    });

    let linkedTicket = null;
    const ticketInclude = [{ model: WarrantyAttachment, as: 'attachments', attributes: ['id', 'original_name', 'file_name', 'file_size', 'category'] }];
    if (syncRecord?.ticket_id) {
      linkedTicket = await WarrantyTicket.findByPk(syncRecord.ticket_id, {
        attributes: ['id', 'ticket_number', 'status', 'priority', 'title'],
        include: ticketInclude
      });
    } else if (analysis.ticketNumber) {
      linkedTicket = await WarrantyTicket.findOne({
        where: { ticket_number: analysis.ticketNumber },
        attributes: ['id', 'ticket_number', 'status', 'priority', 'title'],
        include: ticketInclude
      });
    }

    const senderEmailLower = String(parsed.fromEmail || '').toLowerCase();
    const relatedSent = recentOutgoing
      .filter((out) => {
        if (linkedTicket && out.ticket_id === linkedTicket.id) return true;
        if (senderEmailLower && String(out.to_address || '').toLowerCase().includes(senderEmailLower)) {
          const cleanSub = String(parsed.subject || '').replace(/^Re:\s*/i, '').trim();
          if (cleanSub && String(out.subject || '').includes(cleanSub)) return true;
        }
        return false;
      })
      .slice(0, 5)
      .map((out) => ({
        id: out.id,
        to_address: out.to_address,
        subject: out.subject,
        action_taken: out.action_taken,
        error_message: out.error_message,
        received_at: out.received_at,
        success: out.action_taken !== 'error' && !out.error_message
      }));

    return {
      uid: String(uid),
      seen,
      subject: parsed.subject || '(Brak tematu)',
      from: parsed.from || '',
      fromEmail: parsed.fromEmail || '',
      to: parsed.to || '',
      date: parsed.date ? parsed.date.toISOString() : null,
      messageId: parsed.messageId || null,
      textBody: parsed.textBody || '',
      htmlBody: parsed.htmlBody || '',
      attachments: (parsed.attachments || []).map((a) => ({
        filename: a.filename,
        mimeType: a.mimeType,
        size: a.size
      })),
      analysis,
      syncRecord: syncRecord ? syncRecord.toJSON() : null,
      linkedTicket: linkedTicket ? linkedTicket.toJSON() : null,
      isHidden: Boolean(syncRecord?.is_hidden),
      hiddenReason: syncRecord?.hidden_reason || null,
      outgoingReplies: relatedSent
    };
  };

  if (isWarrantyGraphProvider()) {
    const batch = await fetchWarrantyGraphInboxMessages({ limit, includeAttachments: true });
    totalInBox = batch.totalInBox;

    for (const item of batch.items) {
      try {
        const analysis = parseWarrantyEmailSubject(item.parsed.subject, item.parsed.textBody, item.parsed.date);
        imapParsedCache.set(String(item.uid), { seen: item.seen, parsed: item.parsed, analysis });
        messages.push(await buildInboxMessageEntry(item.uid, item.seen, item.parsed, analysis));
      } catch (e) {
        messages.push({
          uid: String(item.uid),
          subject: `(Błąd odczytu wiadomości Exchange ${item.uid})`,
          from: '-',
          textBody: e.message,
          error: true
        });
      }
    }

    return {
      email: batch.mailbox,
      host: 'graph.microsoft.com',
      provider: 'graph',
      totalInBox,
      count: messages.length,
      syncSummary,
      settings: getEmailSettings(),
      messages
    };
  }

  await runImapSession(async (cmd) => {
    const selectRes = await cmd('SELECT INBOX');
    const existsMatch = selectRes.match(/\* (\d+) EXISTS/);
    totalInBox = existsMatch ? Number(existsMatch[1]) : 0;

    const searchRes = await cmd('UID SEARCH ALL');
    const searchLine = searchRes.match(/\* SEARCH([^\r\n]*)/);
    const allUids = searchLine && searchLine[1].trim() ? searchLine[1].trim().split(/\s+/).filter(Boolean) : [];
    const recentUids = allUids.slice(-limit).reverse(); // od najnowszych

    for (const uid of recentUids) {
      try {
        let cached = imapParsedCache.get(String(uid));
        if (!cached) {
          const fetchRes = await cmd(`UID FETCH ${uid} (UID FLAGS BODY.PEEK[])`);
          const flagsMatch = fetchRes.match(/FLAGS\s*\(([^)]*)\)/i);
          const seen = flagsMatch ? /\\Seen/i.test(flagsMatch[1]) : false;
          const rawMail = extractRawMailFromImapFetch(fetchRes);
          if (!rawMail || !rawMail.trim()) continue;
          const parsed = parseRawEmail(rawMail);
          const analysis = parseWarrantyEmailSubject(parsed.subject, parsed.textBody, parsed.date);
          cached = { seen, parsed, analysis };
          imapParsedCache.set(String(uid), cached);
        }

        const { seen, parsed, analysis } = cached;

        const syncRecord = await WarrantyEmailSync.findOne({
          where: {
            [Op.or]: [
              { uid: String(uid) },
              ...(parsed.messageId ? [{ message_id: parsed.messageId }] : [])
            ]
          },
          order: [['id', 'DESC']]
        });

        let linkedTicket = null;
        const ticketInclude = [{ model: WarrantyAttachment, as: 'attachments', attributes: ['id', 'original_name', 'file_name', 'file_size', 'category'] }];
        if (syncRecord?.ticket_id) {
          linkedTicket = await WarrantyTicket.findByPk(syncRecord.ticket_id, {
            attributes: ['id', 'ticket_number', 'status', 'priority', 'title'],
            include: ticketInclude
          });
        } else if (analysis.ticketNumber) {
          linkedTicket = await WarrantyTicket.findOne({
            where: { ticket_number: analysis.ticketNumber },
            attributes: ['id', 'ticket_number', 'status', 'priority', 'title'],
            include: ticketInclude
          });
        }

        // Powiązane odpowiedzi SMTP wysłane do tej sprawy lub na ten adres nadawcy
        const senderEmailLower = String(parsed.fromEmail || '').toLowerCase();
        const relatedSent = recentOutgoing
          .filter((out) => {
            if (linkedTicket && out.ticket_id === linkedTicket.id) return true;
            if (senderEmailLower && String(out.to_address || '').toLowerCase().includes(senderEmailLower)) {
              const cleanSub = String(parsed.subject || '').replace(/^Re:\s*/i, '').trim();
              if (cleanSub && String(out.subject || '').includes(cleanSub)) return true;
            }
            return false;
          })
          .slice(0, 5)
          .map((out) => ({
            id: out.id,
            to_address: out.to_address,
            subject: out.subject,
            action_taken: out.action_taken,
            error_message: out.error_message,
            received_at: out.received_at,
            success: out.action_taken !== 'error' && !out.error_message
          }));

        messages.push({
          uid: String(uid),
          seen,
          subject: parsed.subject || '(Brak tematu)',
          from: parsed.from || '',
          fromEmail: parsed.fromEmail || '',
          to: parsed.to || '',
          date: parsed.date ? parsed.date.toISOString() : null,
          messageId: parsed.messageId || null,
          textBody: parsed.textBody || '',
          htmlBody: parsed.htmlBody || '',
          attachments: (parsed.attachments || []).map(a => ({
            filename: a.filename,
            mimeType: a.mimeType,
            size: a.size
          })),
          analysis,
          syncRecord: syncRecord ? syncRecord.toJSON() : null,
          linkedTicket: linkedTicket ? linkedTicket.toJSON() : null,
          isHidden: Boolean(syncRecord?.is_hidden),
          hiddenReason: syncRecord?.hidden_reason || null,
          outgoingReplies: relatedSent
        });
      } catch (e) {
        messages.push({
          uid: String(uid),
          subject: `(Błąd odczytu wiadomości UID ${uid})`,
          from: '-',
          textBody: e.message,
          error: true
        });
      }
    }
  });

  return {
    email: process.env.IMAP_USER || process.env.SMTP_USER || 'serwis@etagliwice.pl',
    host: process.env.IMAP_HOST || 'imap.iq.pl',
    totalInBox,
    count: messages.length,
    syncSummary,
    settings: getEmailSettings(),
    messages
  };
};

// ============================================================================================
// Ręczne utworzenie lub podpięcie zgłoszenia GW z konkretnej wiadomości IMAP (po UID)
// obsługujące zredagowane przez użytkownika pola formularza (overrides)
// ============================================================================================
export const createTicketFromImapUid = async (uid, overrides = {}, userId = null) => {
  let parsed = imapParsedCache.get(String(uid))?.parsed;

  if (!parsed) {
    if (isWarrantyGraphProvider()) {
      const found = await fetchWarrantyGraphMessageByUid(String(uid));
      if (!found?.parsed) {
        throw new Error(`Nie znaleziono wiadomości o identyfikatorze ${uid} w skrzynce Microsoft 365 (Exchange).`);
      }
      parsed = found.parsed;
      const analysis = parseWarrantyEmailSubject(parsed.subject, parsed.textBody, parsed.date);
      imapParsedCache.set(String(uid), { seen: found.seen, parsed, analysis });
    } else {
      let rawMail = '';
      await runImapSession(async (cmd) => {
        await cmd('SELECT INBOX');
        const fetchRes = await cmd(`UID FETCH ${uid} (UID BODY.PEEK[])`);
        rawMail = extractRawMailFromImapFetch(fetchRes);
      });

      if (!rawMail || !rawMail.trim()) {
        throw new Error(`Nie znaleziono treści wiadomości o UID ${uid} w skrzynce INBOX.`);
      }
      parsed = parseRawEmail(rawMail);
      const analysis = parseWarrantyEmailSubject(parsed.subject, parsed.textBody, parsed.date);
      imapParsedCache.set(String(uid), { seen: true, parsed, analysis });
    }
  }

  // Jeżeli wcześniej był wpis synchronizacji z przypisanym zgłoszeniem, sprawdzamy czy zgłoszenie nadal istnieje
  const existing = await WarrantyEmailSync.findOne({ where: { uid: String(uid) } });
  if (existing && existing.ticket_id) {
    const existingTicket = await WarrantyTicket.findByPk(existing.ticket_id);
    if (existingTicket) {
      return { action: 'already_linked', ticket: existingTicket, sync: existing };
    }
    await existing.destroy();
  }

  return await processIncomingEmail(parsed, String(uid), {
    createNewForAll: true,
    forceCreate: true,
    overrides: overrides || {},
    userId
  });
};

