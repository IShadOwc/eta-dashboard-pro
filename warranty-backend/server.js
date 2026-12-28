import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

import { connectDB } from './config/db.js';
import { connectMainDB } from './config/dbMain.js';
import { initWarranty } from './services/warrantyService.js';
import { syncImapInbox } from './services/warrantyEmailService.js';
import { isWarrantyGraphProvider } from './services/warrantyMicrosoftGraphService.js';
import warrantyRoutes from './routes/warranty.js';
import { protect } from './middleware/authMiddleware.js';
import { createProtectedUploadsMiddleware } from './middleware/protectedUploadsMiddleware.js';
import { securityHeadersMiddleware, buildCorsOptions } from './utils/security.js';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.resolve(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const app = express();
const PORT = process.env.PORT || 5002;

app.set('trust proxy', 1);
app.use(securityHeadersMiddleware);
app.use(cors(buildCorsOptions()));

app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// Chronione pliki załączników gwarancyjnych (wymaga zalogowania i aktywnej roli w Gwarancjach)
app.use('/uploads', protect, createProtectedUploadsMiddleware(uploadDir));

// Trasy modułu Gwarancji
app.use('/api/warranty', warrantyRoutes);
app.use('/warranty', warrantyRoutes);

// Healthcheck
app.get('/health', (req, res) => res.json({ status: 'ok', service: 'ETA Warranty Backend', port: PORT }));
app.get('/', (req, res) => res.send('ETA Warranty API running on port ' + PORT));

app.use((err, req, res, next) => {
  if (err) {
    const status = err.status || (err.message?.includes('Niedozwolony typ pliku') ? 400 : 500);
    return res.status(status).json({
      message: status === 400 ? err.message : 'Wystąpił błąd podczas przetwarzania żądania.'
    });
  }
  next();
});

const startServer = async () => {
  console.log('\x1b[36m====================================================\x1b[0m');
  console.log('\x1b[36m   START SERWERA: ETA GWARANCJE (WARRANTY-BACKEND)  \x1b[0m');
  console.log('\x1b[36m====================================================\x1b[0m');

  await connectDB();
  await connectMainDB();
  await initWarranty();

  app.listen(PORT, () => {
    console.log(`\x1b[32m✓ Serwer Gwarancji ETA uruchomiony na porcie ${PORT}\x1b[0m`);
    console.log(`  Adres lokalny: http://localhost:${PORT}/api/warranty`);

    const pollInterval = Number(process.env.EMAIL_POLL_INTERVAL_MS) || 120000;
    const graphEnabled = isWarrantyGraphProvider();
    const imapEnabled = Boolean(process.env.IMAP_HOST && process.env.IMAP_USER && process.env.IMAP_PASS);
    if (graphEnabled || imapEnabled) {
      const modeLabel = graphEnabled
        ? `Microsoft Graph / Exchange (${process.env.MICROSOFT_MAILBOX || 'serwis@etagliwice.pl'})`
        : `IMAP (${process.env.IMAP_USER})`;
      console.log(`  Automatyczne sprawdzanie skrzynki ${modeLabel} co ${Math.round(pollInterval / 1000)}s`);
      setInterval(() => {
        syncImapInbox({ limit: 20, createNewForAll: false }).catch((err) => {
          console.error('[Mail Poll Error]:', err.message);
        });
      }, pollInterval);
    }
  });
};

startServer();
