import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export const base32Encode = (buffer) => {
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
};

export const base32Decode = (base32Str) => {
  const cleaned = String(base32Str || '')
    .toUpperCase()
    .replace(/=+$/, '')
    .replace(/[^A-Z2-7]/g, '');

  let bits = 0;
  let value = 0;
  const bytes = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
};

/**
 * Generuje nowy sekret TOTP (160-bitowy, zakodowany w Base32 - zgodny z Microsoft / Google Authenticator)
 */
export const generateTotpSecret = () => {
  const randomBytes = crypto.randomBytes(20);
  return base32Encode(randomBytes);
};

/**
 * Oblicza 6-cyfrowy kod TOTP (RFC 6238 / HOTP RFC 4226)
 */
export const generateTotpCode = (base32Secret, counter = Math.floor(Date.now() / 30000)) => {
  const key = base32Decode(base32Secret);
  const counterBuf = Buffer.alloc(8);
  let tmp = BigInt(counter);
  for (let i = 7; i >= 0; i--) {
    counterBuf[i] = Number(tmp & 0xffn);
    tmp >>= 8n;
  }

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % 1000000;
  return String(otp).padStart(6, '0');
};

/**
 * Weryfikuje 6-cyfrowy kod z aplikacji Authenticator z tolerancją +-1 okna (30s)
 */
export const verifyTotpCode = (base32Secret, userCode, windowSteps = 1) => {
  if (!base32Secret || !userCode) return false;
  const cleanCode = String(userCode).replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) return false;

  const currentCounter = Math.floor(Date.now() / 30000);
  const userBuf = Buffer.from(cleanCode, 'utf8');

  for (let step = -windowSteps; step <= windowSteps; step++) {
    const expected = generateTotpCode(base32Secret, currentCounter + step);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (userBuf.length === expectedBuf.length && crypto.timingSafeEqual(userBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
};

/**
 * Buduje standardowy adres URI otpauth:// dla generatora kodów QR
 */
export const buildOtpAuthUri = ({ secret, username, issuer = 'Dashboard ETA' }) => {
  const cleanIssuer = encodeURIComponent(issuer);
  const cleanUser = encodeURIComponent(username);
  return `otpauth://totp/${cleanIssuer}:${cleanUser}?secret=${secret}&issuer=${cleanIssuer}&algorithm=SHA1&digits=6&period=30`;
};

const getEncryptionKeyBuffer = () => {
  const raw = process.env.ENCRYPTION_KEY || process.env.JWT_SECRET || '';
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(String(raw)).digest();
};

/**
 * Szyfruje sekret 2FA w bazie danych (AES-256-GCM - ISO 27001 A.8.24)
 */
export const encryptTotpSecret = (plainSecret) => {
  if (!plainSecret) return null;
  if (String(plainSecret).startsWith('enc:')) return plainSecret;
  const key = getEncryptionKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainSecret), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
};

export const decryptTotpSecret = (storedSecret) => {
  if (!storedSecret) return null;
  const str = String(storedSecret);
  if (!str.startsWith('enc:')) return str;
  try {
    const [, ivHex, tagHex, dataHex] = str.split(':');
    const key = getEncryptionKeyBuffer();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
};
