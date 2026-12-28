/**
 * Jednorazowy skrypt migracji danych z bazy SQLite narzędzia kolegi
 * (Sowa_QA_Narzedzie_Testowe/Sowa_QA/narzedzie_testowe/sowa_testy.db)
 * oraz plików załączników (zalaczniki_sowa_testy/) do MySQL (tabele qa_*).
 *
 * Uruchomienie:
 *   node backend/scripts/import_sowa_sqlite.js [opcjonalna_sciezka_do_db] [opcjonalna_nazwa_projektu]
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { default: sequelize, connectDB } = await import('../config/db.js');
const {
  QaProject, QaSoftwareVersion, QaTestCase, QaTestRun, QaDefect,
  QaDefectHistory, QaTestRunDefect, QaLogSection, QaAttachment, QaDefinition,
  syncQaModels,
} = await import('../models/QaModels.js');

const ROOT_DIR = path.resolve(__dirname, '../..');

const DEFAULT_SQLITE_PATH = path.join(
  ROOT_DIR,
  'Sowa_QA_Narzedzie_Testowe', 'Sowa_QA', 'narzedzie_testowe', 'sowa_testy.db',
);
const QA_UPLOADS_DIR = path.resolve(__dirname, '../uploads/qa_tests');

const dumpSqliteToJson = (dbPath) => {
  const pyCode = `
import sqlite3, json, sys
conn = sqlite3.connect(sys.argv[1])
conn.row_factory = sqlite3.Row
tables = ['settings','software_versions','test_cases','test_runs','defects','defect_history','test_run_defects','definitions','attachments','log_sections']
out = {}
for t in tables:
    try:
        out[t] = [dict(r) for r in conn.execute(f"SELECT * FROM [{t}]").fetchall()]
    except Exception:
        out[t] = []
conn.close()
print(json.dumps(out, ensure_ascii=False))
`;
  const raw = execFileSync('python', ['-c', pyCode, dbPath], {
    encoding: 'utf8',
    maxBuffer: 50 * 1024 * 1024,
  });
  return JSON.parse(raw);
};

async function run() {
  const dbPath = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_SQLITE_PATH;
  const projectNameArg = process.argv[3] || '';

  if (!fs.existsSync(dbPath)) {
    console.error(`Nie znaleziono pliku bazy SQLite: ${dbPath}`);
    process.exit(1);
  }

  const dbStem = path.basename(dbPath, path.extname(dbPath));
  const attSourceDir = path.join(path.dirname(dbPath), `zalaczniki_${dbStem}`);

  console.log(`Odczytywanie bazy SQLite: ${dbPath}`);
  const data = dumpSqliteToJson(dbPath);
  const settings = Object.fromEntries((data.settings || []).map((r) => [r.key, r.value]));

  const targetName = projectNameArg
    || (dbStem === 'sowa_testy' ? `${settings.project_name || 'Sowa'} – Iteracja 6` : `${settings.project_name || dbStem}`);

  await connectDB();
  await syncQaModels();

  const existing = await QaProject.findOne({ where: { name: targetName } });
  if (existing) {
    console.log(`Projekt QA "${targetName}" (ID=${existing.id}) już istnieje w MySQL – pomijam import (usuń go lub podaj inną nazwę, aby zaimportować ponownie).`);
    await sequelize.close();
    return;
  }

  const project = await QaProject.create({
    name: targetName,
    description: `Zaimportowano z ${path.basename(dbPath)}`,
    project_name: settings.project_name || 'Sowa',
    project_system_name: settings.project_system_name || '',
    system_subtitle: settings.system_subtitle || '',
    document_number: settings.document_number || '',
    doc_version: settings.doc_version || '',
    classification: settings.classification || 'Poufne',
    related_report: settings.related_report || '',
    default_spec: settings.default_spec || '',
    default_reporter: settings.default_reporter || '',
    doc_reviewer: settings.doc_reviewer || '',
    doc_approver: settings.doc_approver || '',
    distribution_list: settings.distribution_list || '',
    team_members: settings.team_members || '',
    components: settings.components || '',
    created_by: 'import_sowa_sqlite',
  });
  console.log(`Utworzono projekt QA: "${project.name}" (ID=${project.id})`);

  // 1. Wersje PLC
  const verMap = new Map();
  for (const v of data.software_versions || []) {
    const created = await QaSoftwareVersion.create({
      qa_project_id: project.id,
      plc: v.plc,
      software_name: v.software_name || '',
      version_num: String(v.version_num || ''),
      label: v.label || `${v.version_num}_${v.plc}`,
      build_date: v.build_date || null,
      size_mb: v.size_mb || null,
      changelog: v.changelog || '',
    });
    verMap.set(v.id, created.id);
  }
  console.log(`  Wersje PLC: ${verMap.size}`);

  // Ustaw bieżącą wersję A/B (z settings lub najnowsza)
  const curA = settings.current_version_a_id ? verMap.get(Number(settings.current_version_a_id)) : null;
  const curB = settings.current_version_b_id ? verMap.get(Number(settings.current_version_b_id)) : null;
  const versA = (data.software_versions || []).filter((v) => v.plc === 'PLCA');
  const versB = (data.software_versions || []).filter((v) => v.plc === 'PLCB');
  project.current_version_a_id = curA || (versA.length ? verMap.get(versA[versA.length - 1].id) : null);
  project.current_version_b_id = curB || (versB.length ? verMap.get(versB[versB.length - 1].id) : null);
  await project.save();

  // 2. Katalog przypadków testowych
  let casesCount = 0;
  for (const c of data.test_cases || []) {
    await QaTestCase.create({
      qa_project_id: project.id,
      code: c.code,
      title: c.title || '',
      requirement: c.requirement || '',
      spec_section: c.spec_section || '',
      notes: c.notes || '',
      sort_order: c.sort_order || 0,
    });
    casesCount += 1;
  }
  console.log(`  Przypadki testowe: ${casesCount}`);

  // 3. Uruchomienia testów
  const runMap = new Map();
  for (const r of data.test_runs || []) {
    const created = await QaTestRun.create({
      qa_project_id: project.id,
      case_group_id: r.case_group_id || null,
      test_case: r.test_case,
      version_a_id: r.version_a_id ? (verMap.get(r.version_a_id) || null) : null,
      version_b_id: r.version_b_id ? (verMap.get(r.version_b_id) || null) : null,
      result: r.result || 'W trakcie',
      execution_date: r.execution_date ? String(r.execution_date).slice(0, 10) : null,
      notes: r.notes || '',
      created_by: 'import_sowa_sqlite',
    });
    runMap.set(r.id, created.id);
  }
  console.log(`  Uruchomienia testów: ${runMap.size}`);

  // 4. Defekty
  const defMap = new Map();
  for (const d of data.defects || []) {
    const created = await QaDefect.create({
      qa_project_id: project.id,
      defect_number: d.defect_number,
      document_ref: d.document_ref || '',
      test_spec: d.test_spec || '',
      test_case: d.test_case,
      defect_type: d.defect_type || 'Usterka',
      status: d.status || 'Nowy',
      component: d.component || '',
      reporter: d.reporter || '',
      assignee: d.assignee || '',
      reported_date: d.reported_date ? String(d.reported_date).slice(0, 10) : null,
      closed_date: d.closed_date ? String(d.closed_date).slice(0, 10) : null,
      description: d.description || '',
      comment: d.comment || '',
      detected_a_id: d.detected_a_id ? (verMap.get(d.detected_a_id) || null) : null,
      detected_b_id: d.detected_b_id ? (verMap.get(d.detected_b_id) || null) : null,
      fixed_a_id: d.fixed_a_id ? (verMap.get(d.fixed_a_id) || null) : null,
      fixed_b_id: d.fixed_b_id ? (verMap.get(d.fixed_b_id) || null) : null,
    });
    defMap.set(d.id, created.id);
  }
  console.log(`  Defekty: ${defMap.size}`);

  // 5. Historia Re-openów
  let histCount = 0;
  for (const h of data.defect_history || []) {
    const newDefId = defMap.get(h.defect_id);
    if (!newDefId) continue;
    await QaDefectHistory.create({
      defect_id: newDefId,
      iteration: h.iteration || 1,
      reported_date: h.reported_date ? String(h.reported_date).slice(0, 10) : null,
      closed_date: h.closed_date ? String(h.closed_date).slice(0, 10) : null,
      assignee: h.assignee || '',
      detected_a_id: h.detected_a_id ? (verMap.get(h.detected_a_id) || null) : null,
      detected_b_id: h.detected_b_id ? (verMap.get(h.detected_b_id) || null) : null,
      fixed_a_id: h.fixed_a_id ? (verMap.get(h.fixed_a_id) || null) : null,
      fixed_b_id: h.fixed_b_id ? (verMap.get(h.fixed_b_id) || null) : null,
      comment: h.comment || '',
    });
    histCount += 1;
  }
  console.log(`  Historia defektów: ${histCount}`);

  // 6. Powiązania uruchomień z defektami
  let linksCount = 0;
  for (const l of data.test_run_defects || []) {
    const newRunId = runMap.get(l.test_run_id);
    const newDefId = defMap.get(l.defect_id);
    if (!newRunId || !newDefId) continue;
    await QaTestRunDefect.findOrCreate({
      where: { test_run_id: newRunId, defect_id: newDefId },
      defaults: { link_type: l.link_type || '' },
    });
    linksCount += 1;
  }
  console.log(`  Powiązania test–defekt: ${linksCount}`);

  // 7. Sekcje logów
  const secMap = new Map();
  for (const s of data.log_sections || []) {
    const newRunId = runMap.get(s.test_run_id);
    if (!newRunId) continue;
    const created = await QaLogSection.create({
      test_run_id: newRunId,
      title: s.title || '',
      sort_order: s.sort_order || 0,
    });
    secMap.set(`sec_${s.id}`, `sec_${created.id}`);
  }
  console.log(`  Sekcje logów: ${secMap.size}`);

  // 8. Załączniki + kopiowanie plików
  const destDir = path.join(QA_UPLOADS_DIR, `project_${project.id}`);
  fs.mkdirSync(destDir, { recursive: true });
  let attCount = 0;
  let copiedFiles = 0;
  for (const a of data.attachments || []) {
    const newEntityId = a.entity_type === 'test_run' ? runMap.get(a.entity_id) : defMap.get(a.entity_id);
    if (!newEntityId) continue;
    const mappedGroup = a.log_group && secMap.has(a.log_group) ? secMap.get(a.log_group) : (a.log_group || '');
    const srcFile = path.join(attSourceDir, a.stored_name);
    let sizeBytes = 0;
    if (fs.existsSync(srcFile)) {
      fs.copyFileSync(srcFile, path.join(destDir, a.stored_name));
      sizeBytes = fs.statSync(srcFile).size;
      copiedFiles += 1;
    }
    await QaAttachment.create({
      qa_project_id: project.id,
      entity_type: a.entity_type,
      entity_id: newEntityId,
      filename: a.filename,
      stored_name: a.stored_name,
      mime_type: a.mime_type || 'application/octet-stream',
      size_bytes: sizeBytes,
      caption: a.caption || '',
      log_group: mappedGroup,
      uploaded_by: 'import_sowa_sqlite',
    });
    attCount += 1;
  }
  console.log(`  Załączniki: ${attCount} (skopiowanych plików: ${copiedFiles})`);

  // 9. Definicje
  let defnCount = 0;
  for (const d of data.definitions || []) {
    await QaDefinition.create({
      qa_project_id: project.id,
      abbr: d.abbr,
      explanation: d.explanation,
    });
    defnCount += 1;
  }
  console.log(`  Definicje: ${defnCount}`);
  console.log('Migracja zakończona pomyślnie!');
  await sequelize.close();
}

run().catch(async (err) => {
  console.error('Błąd migracji:', err);
  try { await sequelize.close(); } catch { /* ignore */ }
  process.exit(1);
});
