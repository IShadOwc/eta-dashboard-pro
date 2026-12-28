import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

import { connectDB } from './config/db.js';
import { connectMainDB } from './config/dbMain.js';
import { initBaza } from './services/bazaService.js';
import bazaRoutes from './routes/baza.js';
import { protect } from './middleware/authMiddleware.js';
import { createProtectedUploadsMiddleware } from './middleware/protectedUploadsMiddleware.js';
import { securityHeadersMiddleware, buildCorsOptions } from './utils/security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '.env') });
const uploadDir = path.resolve(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const app = express();
const PORT = process.env.PORT || 5003;

app.set('trust proxy', 1);
app.use(securityHeadersMiddleware);
app.use(cors(buildCorsOptions()));

app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// Chronione pliki zdjęć i załączników modułu ETA Baza
app.use('/api/baza/uploads', protect, createProtectedUploadsMiddleware(uploadDir));
app.use('/uploads', protect, createProtectedUploadsMiddleware(uploadDir));

// Trasy API modułu ETA Baza
app.use('/api/baza', bazaRoutes);
app.use('/baza', bazaRoutes);

// Healthcheck
app.get('/health', (req, res) => res.json({ status: 'ok', service: 'ETA Baza Backend', port: PORT }));
app.get('/', (req, res) => res.send(`ETA Baza API running on port ${PORT}`));

app.use((err, req, res, next) => {
  if (err) {
    const status = err.status || (err.message?.includes('Niedozwolony typ pliku') ? 400 : 500);
    return res.status(status).json({
      message: status === 400 ? err.message : 'Wystąpił błąd podczas przetwarzania żądania w module ETA Baza.',
      error: err.message
    });
  }
  next();
});

const startServer = async () => {
  console.log('\x1b[36m====================================================\x1b[0m');
  console.log('\x1b[36m   START SERWERA: ETA BAZA — FLOTA I MAGAZYN (5003) \x1b[0m');
  console.log('\x1b[36m====================================================\x1b[0m');

  await connectDB();
  await connectMainDB();
  await initBaza();

  app.listen(PORT, () => {
    console.log(`\x1b[32m✓ Serwer ETA Baza uruchomiony na porcie ${PORT}\x1b[0m`);
    console.log(`  Adres lokalny: http://localhost:${PORT}/api/baza`);
  });
};

startServer();
