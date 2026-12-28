/**
 * Skrypt odtwarzania / odszyfrowywania kopii zapasowych AES-256-GCM (ISO/IEC 27001 A.8.13 / A.8.24)
 * Użycie: node scripts/decryptBackup.js <sciezka_do_pliku.enc> [sciezka_wyjsciowa]
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

const getBackupEncryptionKey = () => {
  const raw = process.env.BACKUP_ENCRYPTION_KEY || process.env.ENCRYPTION_KEY;
  if (!raw) {
    console.error('BŁĄD: Brak BACKUP_ENCRYPTION_KEY lub ENCRYPTION_KEY w pliku .env');
    process.exit(1);
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(String(raw)).digest();
};

const inputPath = process.argv[2];
if (!inputPath || !fs.existsSync(inputPath)) {
  console.error('Użycie: node scripts/decryptBackup.js <plik.sql.enc | plik.zip.enc> [plik_wyjsciowy]');
  process.exit(1);
}

const outputPath = process.argv[3] || inputPath.replace(/\.enc$/i, '');
const key = getBackupEncryptionKey();

const stat = fs.statSync(inputPath);
if (stat.size < 28) {
  console.error('BŁĄD: Plik jest uszkodzony lub za mały na nagłówek AES-256-GCM.');
  process.exit(1);
}

const fd = fs.openSync(inputPath, 'r');
const iv = Buffer.alloc(12);
const authTag = Buffer.alloc(16);
fs.readSync(fd, iv, 0, 12, 0);
fs.readSync(fd, authTag, 0, 16, stat.size - 16);
fs.closeSync(fd);

const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
decipher.setAuthTag(authTag);

const readStream = fs.createReadStream(inputPath, { start: 12, end: stat.size - 17 });
const writeStream = fs.createWriteStream(outputPath);

readStream
  .pipe(decipher)
  .pipe(writeStream)
  .on('finish', () => {
    console.log(`✓ Pomyślnie odszyfrowano kopię zapasową do: ${path.resolve(outputPath)}`);
  })
  .on('error', (err) => {
    console.error('BŁĄD odszyfrowywania (nieprawidłowy klucz lub naruszona integralność pliku):', err.message);
    process.exit(1);
  });
