import cron from 'node-cron';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { exec } from 'child_process';
import util from 'util';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import logger from '../utils/logger.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKUPS_DIR = path.resolve(__dirname, '..', 'backups');

// Ścieżka wyłącznie do odczytu statusu zewnętrznego backupu NAS (PBS) — nigdy nie tworzymy tego pliku
export const NAS_BACKUP_STATUS_FILE =
  process.env.NAS_BACKUP_STATUS_FILE || '/opt/lampp/htdocs/dashboardeta/backup/NAS/backup-status.json';

const execAsync = util.promisify(exec);

const MAIN_DB = process.env.DB_NAME || 'eta_dashboard_pro';
const WARRANTY_DB = process.env.WARRANTY_DB_NAME || 'eta_warranty';
const BAZA_DB = process.env.BAZA_DB_NAME || 'ETA_Baza';

// Konfiguracja celów lokalnych backupów MySQL (Dashboard, RCP, Gwarancje, ETA Baza)
export const BACKUP_TARGETS = [
  { name: MAIN_DB, label: `Baza Główna (${MAIN_DB})`, type: 'mysql' },
  { name: 'eta_rcp_pro', label: 'Baza Czasu Pracy (eta_rcp_pro)', type: 'mysql' },
  { name: WARRANTY_DB, label: `Baza Gwarancji (${WARRANTY_DB})`, type: 'mysql' },
  { name: BAZA_DB, label: `Baza Floty i Magazynu (${BAZA_DB})`, type: 'mysql' },
];

const dbHost = process.env.DB_HOST || 'localhost';
const dbUser = process.env.DB_USER || 'root';
const dbPass = process.env.DB_PASS || '';

const getBackupEncryptionKey = () => {
  const raw = process.env.BACKUP_ENCRYPTION_KEY || process.env.ENCRYPTION_KEY;
  if (!raw) return null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(String(raw)).digest();
};

/**
 * Szyfruje plik kopii zapasowej algorytmem AES-256-GCM (ISO/IEC 27001 A.8.13 / A.8.24)
 * Tworzy zaszyfrowany plik .enc obok pliku źródłowego (lub zastępuje, jeśli ENCRYPT_ONLY=true)
 */
export const encryptBackupFile = async (sourcePath, onProgress = null) => {
  const key = getBackupEncryptionKey();
  if (!key || !fs.existsSync(sourcePath)) return null;

  const totalSize = fs.statSync(sourcePath).size;
  let processedBytes = 0;
  let lastReport = 0;

  const encPath = `${sourcePath}.enc`;
  const tempEncPath = `${encPath}.tmp`;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  return new Promise((resolve, reject) => {
    const input = fs.createReadStream(sourcePath);
    const output = fs.createWriteStream(tempEncPath);

    // Zapisz 12-bajtowy IV na początku pliku
    output.write(iv);

    if (onProgress) {
      input.on('data', (chunk) => {
        processedBytes += chunk.length;
        const now = Date.now();
        if (now - lastReport > 400 || processedBytes >= totalSize) {
          lastReport = now;
          onProgress(processedBytes, totalSize);
        }
      });
    }

    input.pipe(cipher).pipe(output, { end: false });

    cipher.on('end', () => {
      try {
        const authTag = cipher.getAuthTag();
        output.write(authTag);
        output.end();
      } catch (err) {
        reject(err);
      }
    });

    output.on('finish', () => {
      try {
        fs.renameSync(tempEncPath, encPath);
        logger.info(`[BACKUP CRYPTO] Wygenerowano zaszyfrowaną kopię AES-256-GCM: ${path.basename(encPath)}`);
        resolve(encPath);
      } catch (err) {
        reject(err);
      }
    });

    const handleErr = (err) => {
      if (fs.existsSync(tempEncPath)) {
        try { fs.unlinkSync(tempEncPath); } catch {}
      }
      reject(err);
    };

    input.on('error', handleErr);
    output.on('error', handleErr);
  });
};

const ensureDirectories = () => {
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
  BACKUP_TARGETS.forEach(target => {
    const dir = path.join(BACKUPS_DIR, target.name);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  });
};

const backupMySQL = async (dbName, targetDir) => {
  const timestamp = new Date().toISOString().replace(/[:T]/g, '-').split('.')[0];
  const fileName = `backup_${dbName}_${timestamp}.sql`;
  const outputPath = path.join(targetDir, fileName);

  const mysqldumpBin = fs.existsSync('C:\\xampp\\mysql\\bin\\mysqldump.exe')
    ? '"C:\\xampp\\mysql\\bin\\mysqldump.exe"'
    : 'mysqldump';

  const safeDbName = String(dbName).replace(/[^a-zA-Z0-9_]/g, '');
  const safeHost = String(dbHost).replace(/[^a-zA-Z0-9._-]/g, '');
  const safeUser = String(dbUser).replace(/[^a-zA-Z0-9._-]/g, '');

  // Hasło przekazywane przez zmienną środowiskową MYSQL_PWD procesu potomnego (niewidoczne w ps aux)
  const dumpCommand = `${mysqldumpBin} -h ${safeHost} -u ${safeUser} ${safeDbName} > "${outputPath}"`;
  const childEnv = { ...process.env };
  if (dbPass) {
    childEnv.MYSQL_PWD = dbPass;
  }

  try {
    await execAsync(dumpCommand, { env: childEnv });
    logger.info(`[BACKUP] MySQL dump dla bazy ${safeDbName} zakończony sukcesem.`);
    await encryptBackupFile(outputPath).catch((e) =>
      logger.warn(`[BACKUP CRYPTO] Ostrzeżenie szyfrowania: ${e.message}`)
    );
    return true;
  } catch (error) {
    logger.error(`[BACKUP] Błąd dumpa MySQL dla bazy ${safeDbName}: ${error.message}`);
    if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
    return false;
  }
};

let backupJobStatus = {
  inProgress: false,
  startedAt: null,
  finishedAt: null,
  currentStep: null,
  currentStepIndex: 0,
  totalSteps: BACKUP_TARGETS.length,
  percent: 0,
  stepDetail: null,
  bytesProcessed: 0,
  bytesTotal: 0,
  lastError: null,
  lastSuccess: null,
};

export const getBackupStatus = () => ({ ...backupJobStatus });

export const runAllBackups = async () => {
  if (backupJobStatus.inProgress) {
    logger.warn('[BACKUP] Procedura backupów już trwa — pomijam równoległe uruchomienie.');
    return { alreadyRunning: true };
  }

  backupJobStatus = {
    inProgress: true,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    currentStep: 'Inicjalizacja',
    currentStepIndex: 0,
    totalSteps: BACKUP_TARGETS.length,
    percent: 1,
    stepDetail: 'Przygotowanie katalogów backupów...',
    bytesProcessed: 0,
    bytesTotal: 0,
    lastError: null,
    lastSuccess: backupJobStatus.lastSuccess,
  };

  logger.info('[BACKUP] Rozpoczynam procedurę automatycznych backupów...');
  try {
    ensureDirectories();

    const mysqlTargets = BACKUP_TARGETS.filter(t => t.type === 'mysql').length;
    let mysqlDone = 0;

    for (let idx = 0; idx < BACKUP_TARGETS.length; idx++) {
      const target = BACKUP_TARGETS[idx];
      backupJobStatus.currentStep = target.label || target.name;
      backupJobStatus.currentStepIndex = idx + 1;
      const targetDir = path.join(BACKUPS_DIR, target.name);

      if (target.type === 'mysql') {
        backupJobStatus.stepDetail = `Eksport bazy MySQL (${target.name})...`;
        await backupMySQL(target.name, targetDir);
        mysqlDone += 1;
        backupJobStatus.percent = Math.round((mysqlDone / Math.max(mysqlTargets, 1)) * 100);
      }
    }

    backupJobStatus.inProgress = false;
    backupJobStatus.finishedAt = new Date().toISOString();
    backupJobStatus.currentStep = null;
    backupJobStatus.stepDetail = null;
    backupJobStatus.percent = 100;
    backupJobStatus.lastSuccess = backupJobStatus.finishedAt;
    logger.info('[BACKUP] Procedura backupów zakończona.');
    return { alreadyRunning: false, success: true };
  } catch (error) {
    backupJobStatus.inProgress = false;
    backupJobStatus.finishedAt = new Date().toISOString();
    backupJobStatus.currentStep = null;
    backupJobStatus.stepDetail = null;
    backupJobStatus.lastError = error.message;
    logger.error(`[BACKUP] Błąd podczas procedury backupów: ${error.message}`);
    throw error;
  }
};

export const triggerBackupsAsync = () => {
  if (backupJobStatus.inProgress) {
    return { started: false, alreadyRunning: true, status: getBackupStatus() };
  }

  // runAllBackups ustawia inProgress = true synchronicznie przed pierwszym await
  // i wykonuje właściwe zrzuty w tle (zapobiega 504 Gateway Timeout)
  runAllBackups().catch((err) => {
    logger.error(`[BACKUP] Nieobsłużony błąd backupu w tle: ${err.message}`);
  });

  return { started: true, alreadyRunning: false, status: getBackupStatus() };
};

export const startCronBackup = () => {
  cron.schedule('0 0 * * *', async () => {
    await runAllBackups();
  });
  logger.success('Harmonogram backupów (cron) został zarejestrowany na godzinę 00:00.');
};
