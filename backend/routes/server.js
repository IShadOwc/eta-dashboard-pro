import express from 'express';
import si from 'systeminformation';
import fs from 'fs';
import path from 'path';
import tls from 'tls';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { getStatsHistory } from '../services/statsService.js';
import { runAllBackups, triggerBackupsAsync, getBackupStatus, BACKUP_TARGETS, NAS_BACKUP_STATUS_FILE } from '../services/backupService.js';
import { protect } from '../middleware/authMiddleware.js';
import { adminProtect } from './admin.js';
import logger from '../utils/logger.js';
import { getMicrosoftGraphMailboxSummary } from '../services/microsoftGraphService.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKUPS_DIR = path.resolve(__dirname, '..', 'backups');

const router = express.Router();

// Upewnij się, że folder na backupy istnieje
if (!fs.existsSync(BACKUPS_DIR)) {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}

// Pamięć podręczna dla zajętości skrzynki pocztowej (30s cache)
let mailQuotaCache = null;
let lastMailQuotaFetch = 0;
const MAIL_QUOTA_CACHE_TTL = 30 * 1000;

export const fetchMailQuota = async (forceRefresh = false) => {
  const now = Date.now();
  if (!forceRefresh && mailQuotaCache && (now - lastMailQuotaFetch < MAIL_QUOTA_CACHE_TTL)) {
    return mailQuotaCache;
  }

  // Tryb Microsoft Exchange Online (Microsoft Graph API)
  if ((process.env.MAIL_PROVIDER || 'graph').toLowerCase() !== 'smtp') {
    try {
      const summary = await getMicrosoftGraphMailboxSummary('dashboard');
      mailQuotaCache = summary;
      lastMailQuotaFetch = now;
      return mailQuotaCache;
    } catch (err) {
      if (mailQuotaCache) {
        return { ...mailQuotaCache, isCached: true, warning: err.message };
      }
      throw err;
    }
  }

  const imapUser = process.env.SMTP_USER || process.env.IMAP_USER;
  const imapPass = process.env.SMTP_PASS || process.env.IMAP_PASS;
  const imapHost = process.env.IMAP_HOST || 'imap.iq.pl';

  if (!imapUser || !imapPass) {
    throw new Error('Brak konfiguracji poświadczeń IMAP/SMTP w pliku .env');
  }

  // Natywne zapytanie TLS do serwera IMAP (bez wywoływania powłoki systemowej i bez wycieku hasła w procesach)
  const queryImapQuota = () =>
    new Promise((resolve, reject) => {
      let buffer = '';
      let step = 0;
      const escapeImap = (str) => `"${String(str).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

      const socket = tls.connect(
        {
          host: imapHost,
          port: 993,
          servername: imapHost,
          rejectUnauthorized: process.env.TLS_REJECT_UNAUTHORIZED !== 'false'
        },
        () => { }
      );

      socket.setTimeout(8000, () => {
        socket.destroy();
        reject(new Error('Przekroczono limit czasu połączenia IMAP (8s)'));
      });

      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        if (step === 0 && /\* OK/i.test(buffer)) {
          step = 1;
          buffer = '';
          socket.write(`A1 LOGIN ${escapeImap(imapUser)} ${escapeImap(imapPass)}\r\n`);
        } else if (step === 1 && /A1 (OK|NO|BAD)/i.test(buffer)) {
          if (!/A1 OK/i.test(buffer)) {
            socket.destroy();
            return reject(new Error('Błąd logowania IMAP'));
          }
          step = 2;
          buffer = '';
          socket.write('A2 GETQUOTAROOT INBOX\r\n');
        } else if (step === 2 && /A2 (OK|NO|BAD)/i.test(buffer)) {
          const result = buffer;
          step = 3;
          socket.write('A3 LOGOUT\r\n');
          socket.end();
          resolve(result);
        }
      });

      socket.on('error', (err) => {
        reject(err);
      });
    });

  try {
    const output = await queryImapQuota();

    // Format odpowiedzi z IQ.pl: * QUOTA "User quota" (STORAGE 48 512000)
    const match = output.match(/STORAGE\s+(\d+)\s+(\d+)/i);
    if (!match) {
      throw new Error('Nieoczekiwana odpowiedź IMAP: ' + (output.trim() || 'Brak danych'));
    }

    const usedKiB = parseInt(match[1], 10);
    const totalKiB = parseInt(match[2], 10);
    const usedBytes = usedKiB * 1024;
    const totalBytes = totalKiB * 1024;
    const freeBytes = Math.max(0, totalBytes - usedBytes);
    const percentage = totalKiB > 0 ? Math.round((usedKiB / totalKiB) * 1000) / 10 : 0;

    mailQuotaCache = {
      email: imapUser,
      host: imapHost,
      port: 993,
      protocol: 'IMAPS',
      mailbox: 'INBOX',
      quotaName: 'User quota',
      usedKiB,
      totalKiB,
      usedBytes,
      totalBytes,
      freeBytes,
      percentage,
      status: percentage >= 90 ? 'CRITICAL' : percentage >= 75 ? 'WARNING' : 'OK',
      updatedAt: new Date().toISOString()
    };
    lastMailQuotaFetch = now;
    return mailQuotaCache;
  } catch (err) {
    if (mailQuotaCache) {
      return { ...mailQuotaCache, isCached: true, warning: err.message };
    }
    throw err;
  }
};

// Pobierz zajętość skrzynki pocztowej IMAP
router.get('/mail-quota', protect, async (req, res) => {
  try {
    const force = req.query.force === 'true';
    const quota = await fetchMailQuota(force);
    res.json(quota);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania zajętości poczty', error: error.message });
  }
});

// Pobierz statystyki procesora i RAM
router.get('/stats', protect, (req, res) => {
  try {
    const history = getStatsHistory();
    res.json(history);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania statystyk', error: error.message });
  }
});

// Pobierz informacje o dyskach
router.get('/disks', protect, async (req, res) => {
  try {
    const fsSize = await si.fsSize();

    // Zwróć wszystkie dyski, frontend sobie przefiltruje lub wyświetli
    // W systemie Linux root (/) to dysk systemowy, inne to zamontowane zasoby
    res.json(fsSize);
  } catch (error) {
    res.status(500).json({ message: 'Błąd skanowania dysków', error: error.message });
  }
});

const parseHumanSizeToBytes = (sizeStr) => {
  if (typeof sizeStr === 'number') return sizeStr;
  if (!sizeStr || typeof sizeStr !== 'string') return 0;
  const match = sizeStr.trim().match(/^([\d.,]+)\s*(B|KB|KiB|MB|MiB|GB|GiB|TB|TiB)?$/i);
  if (!match) return 0;
  const value = parseFloat(match[1].replace(',', '.'));
  if (Number.isNaN(value)) return 0;
  const unit = (match[2] || 'B').toUpperCase();
  const multipliers = {
    B: 1,
    KB: 1000,
    KIB: 1024,
    MB: 1000 ** 2,
    MIB: 1024 ** 2,
    GB: 1000 ** 3,
    GIB: 1024 ** 3,
    TB: 1000 ** 4,
    TIB: 1024 ** 4,
  };
  return Math.round(value * (multipliers[unit] || 1));
};

const normalizeTimestamp = (ts) => {
  if (!ts || typeof ts !== 'string') return null;
  // Normalizuj offset typu +0100 -> +01:00 dla pełnej zgodności z Date()
  const fixed = ts.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const d = new Date(fixed);
  return Number.isNaN(d.getTime()) ? ts : d.toISOString();
};

const readNasBackupStatus = () => {
  const base = {
    name: 'NAS',
    label: 'Backup NAS (PBS)',
    type: 'nas_status',
  };

  if (!fs.existsSync(NAS_BACKUP_STATUS_FILE)) {
    return {
      ...base,
      status: 'MISSING',
      latest: null,
      previous: null,
      nasMeta: null,
    };
  }

  try {
    const raw = fs.readFileSync(NAS_BACKUP_STATUS_FILE, 'utf8');
    const data = JSON.parse(raw);
    const createdAt = normalizeTimestamp(data.timestamp);
    const isSuccess = String(data.status || '').toLowerCase() === 'success' && !data.error;

    return {
      ...base,
      status: isSuccess ? 'OK' : 'ERROR',
      latest: createdAt
        ? {
          fileName: `VM ${data.vmid ?? '-'} (${data.storage || 'NAS'})`,
          size: parseHumanSizeToBytes(data.size),
          sizeLabel: data.size || null,
          createdAt,
        }
        : null,
      previous: null,
      nasMeta: {
        status: data.status || 'unknown',
        vmid: data.vmid ?? null,
        storage: data.storage || null,
        duration_s: typeof data.duration_s === 'number' ? data.duration_s : null,
        size: data.size || null,
        error: data.error || '',
        timestamp: createdAt,
      },
    };
  } catch (err) {
    logger.error(`[BACKUP NAS] Błąd odczytu ${NAS_BACKUP_STATUS_FILE}: ${err.message}`);
    return {
      ...base,
      status: 'ERROR',
      latest: null,
      previous: null,
      nasMeta: {
        status: 'error',
        error: `Nieprawidłowy format pliku statusu: ${err.message}`,
      },
    };
  }
};

// Zwraca status dla każdego zdefiniowanego celu kopii (bazy MySQL + odczyt statusu NAS z backup-status.json)
router.get('/backups', protect, (req, res) => {
  try {
    const results = [];

    BACKUP_TARGETS.forEach(target => {
      const targetDir = path.join(BACKUPS_DIR, target.name);
      if (!fs.existsSync(targetDir)) {
        results.push({ name: target.name, label: target.label || target.name, type: target.type, status: 'MISSING', latest: null, previous: null });
        return;
      }

      // Znajdź pliki w folderze
      const files = fs.readdirSync(targetDir)
        .filter(f => f.endsWith('.sql') || f.endsWith('.zip'))
        .map(fileName => {
          const filePath = path.join(targetDir, fileName);
          const stats = fs.statSync(filePath);
          return {
            fileName,
            size: stats.size,
            createdAt: stats.mtime,
          };
        })
        .sort((a, b) => b.createdAt - a.createdAt); // najnowsze na górze

      if (files.length === 0) {
        results.push({ name: target.name, label: target.label || target.name, type: target.type, status: 'EMPTY', latest: null, previous: null });
      } else {
        results.push({
          name: target.name,
          label: target.label || target.name,
          type: target.type,
          status: 'OK',
          latest: files[0],
          previous: files.length > 1 ? files[1] : null
        });
      }
    });

    // Odczyt statusu zewnętrznego backupu NAS (tylko odczyt backup-status.json)
    results.push(readNasBackupStatus());

    res.json(results);
  } catch (error) {
    res.status(500).json({ message: 'Błąd odczytu katalogów backupów', error: error.message });
  }
});

// Status aktualnie trwającego backupu
router.get('/backups/status', protect, (req, res) => {
  res.json(getBackupStatus());
});

// Wymuś wykonanie wszystkich backupów w tle (tylko administrator)
router.post('/backups/trigger', protect, adminProtect, (req, res) => {
  try {
    const result = triggerBackupsAsync();
    res.status(202).json({
      message: result.alreadyRunning
        ? 'Procedura backupów jest już w trakcie wykonywania'
        : 'Procedura backupów została uruchomiona w tle',
      ...result,
    });
  } catch (error) {
    console.error('Błąd uruchamiania pełnego backupu:', error);
    res.status(500).json({ message: 'Błąd podczas uruchamiania procedury backupu', error: error.message });
  }
});

// Dodatkowe statystyki z serwera
router.get('/info', protect, async (req, res) => {
  try {
    const [osInfo, cpu, time, networkStats, mem, temp, processes] = await Promise.all([
      si.osInfo(),
      si.cpu(),
      si.time(),
      si.networkStats(),
      si.mem(),
      si.cpuTemperature(),
      si.processes()
    ]);

    // Pobierz 5 procesów z najwyższym CPU
    const topProcesses = processes.list
      .sort((a, b) => b.cpu - a.cpu)
      .slice(0, 5)
      .map(p => ({
        name: p.name,
        cpu: Math.round(p.cpu * 10) / 10,
        mem: Math.round(p.mem * 10) / 10,
        pid: p.pid
      }));

    res.json({
      os: `${osInfo.distro} ${osInfo.release}`,
      arch: osInfo.arch,
      cpu: `${cpu.manufacturer} ${cpu.brand} (${cpu.cores} cores)`,
      uptime: time.uptime,
      network: networkStats.length > 0 ? networkStats[0] : null,
      memory: {
        total: mem.total,
        used: mem.used,
        swapTotal: mem.swaptotal,
        swapUsed: mem.swapused
      },
      temp: temp.main || null, // Może być null na systemach nieobsługiwanych
      topProcesses
    });
  } catch (error) {
    res.status(500).json({ message: 'Błąd odczytu info serwera', error: error.message });
  }
});

export default router;
