import crypto from 'crypto';
import dotenv from 'dotenv';
dotenv.config();

const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY;
const IV_LENGTH = 16;
const GCM_PREFIX = 'enc:v1:';
const FILE_MAGIC = Buffer.from('ETAENC01', 'ascii'); // 8 bajtów

const getGcmKeyBuffer = () => {
  const raw = process.env.INQUIRIES_ENCRYPTION_KEY || process.env.ENCRYPTION_KEY;
  if (raw && /^[0-9a-fA-F]{64}$/.test(raw.trim())) {
    return Buffer.from(raw.trim(), 'hex');
  }
  const seed = raw || process.env.JWT_SECRET;
  if (!seed) {
    throw new Error('Brak zmiennej środowiskowej ENCRYPTION_KEY lub JWT_SECRET w pliku .env');
  }
  return crypto.createHash('sha256').update(`eta_aes256_gcm:${seed}`).digest();
};

export function encryptText(text) {
  if (!text) return text;
  if (!ENCRYPTION_KEY) return text; // Fallback w przypadku braku klucza
  try {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv('aes-256-cbc', Buffer.from(ENCRYPTION_KEY, 'hex'), iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return iv.toString('hex') + ':' + encrypted;
  } catch (error) {
    console.error('Błąd szyfrowania:', error);
    return text;
  }
}

export function decryptText(text) {
  if (!text) return text;
  if (!ENCRYPTION_KEY) return text;
  try {
    const textParts = text.split(':');
    if (textParts.length !== 2) return text; // Zwróć oryginalny tekst (prawdopodobnie nieszyfrowany z poprzedniej wersji)
    const iv = Buffer.from(textParts.shift(), 'hex');
    const encryptedText = Buffer.from(textParts.join(':'), 'hex');
    const decipher = crypto.createDecipheriv('aes-256-cbc', Buffer.from(ENCRYPTION_KEY, 'hex'), iv);
    let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (error) {
    console.error('Błąd deszyfrowania:', error);
    return text; // Zwróć oryginał w razie błędu deszyfrowania
  }
}

/**
 * Uwierzytelnione szyfrowanie AES-256-GCM dla pól tekstowych w MySQL (format: enc:v1:<iv>:<tag>:<ciphertext>)
 */
export function encryptStringGCM(plaintext) {
  if (plaintext === null || plaintext === undefined || plaintext === '') return plaintext;
  const str = String(plaintext);
  if (str.startsWith(GCM_PREFIX)) return str; // Już zaszyfrowane
  try {
    const key = getGcmKeyBuffer();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(str, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${GCM_PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
  } catch (error) {
    console.error('Błąd szyfrowania AES-256-GCM:', error);
    return str;
  }
}

/**
 * Deszyfrowanie AES-256-GCM z bezpiecznym fallbackiem dla ewentualnych starszych wpisów niezaszyfrowanych
 */
export function decryptStringGCM(value) {
  if (value === null || value === undefined || value === '') return value;
  const str = String(value);
  if (!str.startsWith(GCM_PREFIX)) return str;
  try {
    const parts = str.slice(GCM_PREFIX.length).split(':');
    if (parts.length !== 3) return str;
    const [ivB64, tagB64, dataB64] = parts;
    const key = getGcmKeyBuffer();
    const iv = Buffer.from(ivB64, 'base64');
    const tag = Buffer.from(tagB64, 'base64');
    const data = Buffer.from(dataB64, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString('utf8');
  } catch (error) {
    console.error('Błąd deszyfrowania AES-256-GCM:', error);
    return str;
  }
}

/**
 * Uwierzytelnione szyfrowanie AES-256-GCM dla plików binarnych (załączników) na dysku
 * Format: [8B magic 'ETAENC01'][12B IV][16B AuthTag][ciphertext...]
 */
export function encryptBufferGCM(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  if (buf.length >= FILE_MAGIC.length && buf.subarray(0, FILE_MAGIC.length).equals(FILE_MAGIC)) {
    return buf; // Już zaszyfrowany
  }
  const key = getGcmKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(buf), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([FILE_MAGIC, iv, tag, encrypted]);
}

/**
 * Deszyfrowanie pliku binarnego AES-256-GCM (z fallbackiem dla ewentualnego pliku niezaszyfrowanego)
 */
export function decryptBufferGCM(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  if (buf.length < FILE_MAGIC.length + 28 || !buf.subarray(0, FILE_MAGIC.length).equals(FILE_MAGIC)) {
    return buf;
  }
  const key = getGcmKeyBuffer();
  const iv = buf.subarray(8, 20);
  const tag = buf.subarray(20, 36);
  const ciphertext = buf.subarray(36);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
