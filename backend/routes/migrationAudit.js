import express from 'express';
import { runCompleteMigrationAudit } from '../services/migrationAuditService.js';
import { executeMigration, resetNewSystem, clearNewUploadsOnly } from '../services/migrationExecutionService.js';
import { protect } from '../middleware/authMiddleware.js';
import { adminProtect } from './admin.js';
import logger from '../utils/logger.js';
import path from 'path';
import fs from 'fs';

const router = express.Router();

// Cały moduł migracji wymaga autoryzacji zalogowanego administratora
router.use(protect, adminProtect);
router.use((req, res, next) => {
  if (process.env.ENABLE_MIGRATION_API === 'false') {
    return res.status(403).json({
      success: false,
      message: 'API migracji zostało wyłączone w konfiguracji produkcyjnej (ENABLE_MIGRATION_API=false).'
    });
  }
  next();
});

// Cached report
let latestAuditReport = null;
let lastAuditTime = null;

/**
 * GET /api/migration/status
 * Check availability of source dumps and directories
 */
router.get('/status', async (req, res) => {
  try {
    const isLinux = process.platform === 'linux';
    const workspaceDir = isLinux ? '/var/www/dashboardeta' : path.resolve(process.cwd(), '../..');
    const oldBaseDir = isLinux ? '/opt/lampp/htdocs/dashboardeta' : path.resolve(process.cwd(), '../..');

    const dashDump = path.join(oldBaseDir, 'eta_dashboard_backup.sql');
    const rcpDump = path.join(oldBaseDir, 'rcp', 'rcp_2026-09-08_00-00.sql');
    const docsDir = path.join(oldBaseDir, 'Documents');
    const uploadsDir = path.join(oldBaseDir, 'uploads');

    res.json({
      success: true,
      workspaceDir,
      oldBaseDir,
      isLinux,
      sources: {
        dashDump: { path: dashDump, exists: fs.existsSync(dashDump), size: fs.existsSync(dashDump) ? fs.statSync(dashDump).size : 0 },
        rcpDump: { path: rcpDump, exists: fs.existsSync(rcpDump), size: fs.existsSync(rcpDump) ? fs.statSync(rcpDump).size : 0 },
        docsDir: { path: docsDir, exists: fs.existsSync(docsDir) },
        uploadsDir: { path: uploadsDir, exists: fs.existsSync(uploadsDir) },
      },
      hasCachedReport: !!latestAuditReport,
      lastAuditTime
    });
  } catch (error) {
    logger.error('Error in /api/migration/status:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * POST /api/migration/run-audit
 * Run full or customized migration audit
 */
router.post('/run-audit', async (req, res) => {
  try {
    const options = req.body || {};
    logger.info('Uruchamianie pełnego audytu migracji danych i dokumentów...');
    const startTime = Date.now();

    const report = await runCompleteMigrationAudit(options);
    report.executionTimeMs = Date.now() - startTime;

    latestAuditReport = report;
    lastAuditTime = new Date().toISOString();

    logger.success(`Audyt migracji zakończony pomyślnie w ${report.executionTimeMs} ms.`);
    res.json({
      success: true,
      report
    });
  } catch (error) {
    logger.error('Błąd podczas uruchamiania audytu migracji:', error);
    res.status(500).json({
      success: false,
      message: 'Nie udało się przeprowadzić audytu: ' + error.message
    });
  }
});

/**
 * GET /api/migration/latest-report
 * Retrieve latest cached report or run initial audit
 */
router.get('/latest-report', async (req, res) => {
  try {
    if (!latestAuditReport) {
      logger.info('Brak zapisanego raportu audytu, generowanie pierwszego audytu...');
      const startTime = Date.now();
      latestAuditReport = await runCompleteMigrationAudit();
      latestAuditReport.executionTimeMs = Date.now() - startTime;
      lastAuditTime = new Date().toISOString();
    }
    res.json({
      success: true,
      report: latestAuditReport
    });
  } catch (error) {
    logger.error('Błąd pobierania raportu audytu:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * GET /api/migration/referenced-files
 * Returns all files referenced in DB (products, orders, documents, software)
 */
router.get('/referenced-files', async (req, res) => {
  try {
    if (!latestAuditReport) {
      latestAuditReport = await runCompleteMigrationAudit();
      lastAuditTime = new Date().toISOString();
    }

    const { status, category, search } = req.query;
    let list = latestAuditReport.referencedFilesAudit?.allFiles || [];

    if (status === 'missing') list = list.filter(f => !f.existsOnDisk);
    if (status === 'exists') list = list.filter(f => f.existsOnDisk);
    if (category) list = list.filter(f => f.category === category);
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(f =>
        f.entityName.toLowerCase().includes(q) ||
        f.rawDbPath.toLowerCase().includes(q) ||
        f.field.toLowerCase().includes(q)
      );
    }

    res.json({
      success: true,
      total: list.length,
      stats: latestAuditReport.referencedFilesAudit,
      files: list
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * POST /api/migration/execute
 * Execute migration or Dry-Run (Non-destructive to old system)
 */
router.post('/execute', async (req, res) => {
  try {
    const options = req.body || {};
    logger.info(`Rozpoczęto migrację przez API (dryRun: ${options.dryRun !== false})...`);

    const result = await executeMigration(options);

    // Refresh audit after real execution
    if (!options.dryRun) {
      latestAuditReport = await runCompleteMigrationAudit(options);
      lastAuditTime = new Date().toISOString();
    }

    res.json({
      success: result.success,
      result
    });
  } catch (error) {
    logger.error('Błąd podczas wykonywania migracji:', error);
    res.status(500).json({
      success: false,
      message: 'Błąd procedury migracji: ' + error.message
    });
  }
});

/**
 * POST /api/migration/reset-new-system
 * Resets / wipes test data in the NEW system only
 */
router.post('/reset-new-system', async (req, res) => {
  try {
    const { confirmToken } = req.body || {};
    if (confirmToken !== 'RESET_NEW_SYSTEM_PRO') {
      return res.status(400).json({
        success: false,
        message: 'Nieprawidłowy token potwierdzenia. Wpisz "RESET_NEW_SYSTEM_PRO".'
      });
    }

    logger.warn('Uruchomiono bezpieczne czyszczenie NOWEGO systemu...');
    const result = await resetNewSystem({ confirmToken });

    // Refresh audit cache
    latestAuditReport = null;

    res.json({
      success: true,
      result
    });
  } catch (error) {
    logger.error('Błąd podczas resetowania nowego systemu:', error);
    res.status(500).json({
      success: false,
      message: 'Błąd resetu: ' + error.message
    });
  }
});

/**
 * POST /api/migration/clear-new-uploads
 * Deletes copied files ONLY from the NEW system backend/uploads/ directory.
 * STRICT GUARANTEE: NEVER deletes or touches anything on the OLD system (/opt/lampp/...).
 * Databases are NOT modified.
 */
router.post('/clear-new-uploads', async (req, res) => {
  try {
    const { confirmToken } = req.body || {};
    if (confirmToken !== 'CLEAR_NEW_UPLOADS') {
      return res.status(400).json({
        success: false,
        message: 'Nieprawidłowy token potwierdzenia. Wpisz "CLEAR_NEW_UPLOADS".'
      });
    }

    logger.warn('Uruchomiono bezpieczne czyszczenie uploads w NOWYM systemie...');
    const result = await clearNewUploadsOnly();

    res.json({
      success: true,
      result
    });
  } catch (error) {
    logger.error('Błąd podczas czyszczenia uploads nowego systemu:', error);
    res.status(500).json({
      success: false,
      message: 'Błąd czyszczenia uploads: ' + error.message
    });
  }
});

/**
 * GET /api/migration/export
 * Export audit report as JSON, CSV (blockers) or CSV (missing-files)
 */
router.get('/export', (req, res) => {
  try {
    if (!latestAuditReport) {
      return res.status(404).json({ success: false, message: 'Brak wygenerowanego raportu do eksportu. Najpierw uruchom audyt.' });
    }

    const format = req.query.format || 'json';
    const type = req.query.type || 'blockers'; // 'blockers' or 'missing_files'

    if (format === 'csv') {
      if (type === 'missing_files') {
        const rows = [];
        rows.push(['ID', 'Kategoria', 'Powiązany rekord', 'Pole w bazie', 'Ścieżka w bazie', 'Status fizyczny', 'Ścieżka docelowa']);
        for (const f of latestAuditReport.referencedFilesAudit?.missingFilesOnly || []) {
          rows.push([
            f.refId,
            `"${f.categoryLabel}"`,
            `"${(f.entityName || '').replace(/"/g, '""')}"`,
            `"${f.field}"`,
            `"${(f.rawDbPath || '').replace(/"/g, '""')}"`,
            'BRAK NA DYSKU',
            `"${f.targetPath}"`
          ]);
        }
        const csvContent = rows.map(r => r.join(';')).join('\r\n');
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="brakujace_pliki_na_dysku.csv"');
        return res.send('\uFEFF' + csvContent);
      }

      // Default CSV: blockers & warnings
      const rows = [];
      rows.push(['Kategoria', 'ID', 'Nazwa / Identyfikator', 'Typ problemu', 'Powód / Opis']);

      for (const b of latestAuditReport.dashboard?.blockers || []) {
        rows.push([`Dashboard: ${b.entity}`, b.id || '-', `"${(b.name || '').replace(/"/g, '""')}"`, 'BLOKADA', `"${(b.reason || '').replace(/"/g, '""')}"`]);
      }
      for (const b of latestAuditReport.rcp?.blockers || []) {
        rows.push([`RCP: ${b.entity}`, b.id || '-', `"${(b.name || '').replace(/"/g, '""')}"`, 'BLOKADA', `"${(b.reason || '').replace(/"/g, '""')}"`]);
      }
      for (const b of latestAuditReport.documentsAndFiles?.blockers || []) {
        rows.push([`Dokumenty: ${b.entity}`, b.id || '-', `"${(b.name || '').replace(/"/g, '""')}"`, 'BLOKADA', `"${(b.reason || '').replace(/"/g, '""')}"`]);
      }
      for (const w of latestAuditReport.documentsAndFiles?.warnings || []) {
        rows.push([`Dokumenty: ${w.entity}`, w.id || '-', `"${(w.name || '').replace(/"/g, '""')}"`, 'OSTRZEŻENIE', `"${(w.reason || '').replace(/"/g, '""')}"`]);
      }

      const csvContent = rows.map(r => r.join(';')).join('\r\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="audyt_migracji_problemy.csv"');
      return res.send('\uFEFF' + csvContent);
    }

    // Default JSON export
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="audyt_migracji_raport.json"');
    res.json(latestAuditReport);
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
