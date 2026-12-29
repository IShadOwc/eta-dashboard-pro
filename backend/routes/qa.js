/**
 * API modułu QA (Testy) – montowane pod /api/tests/qa
 * Port narzędzia "Sowa QA" (Flask) na Express + Sequelize (MySQL).
 */
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import multer from 'multer';
import { Op } from 'sequelize';
import { ZipArchive } from 'archiver';
import { BLOCKED_UPLOAD_EXTENSIONS } from '../utils/security.js';
import {
  QaProject, QaSoftwareVersion, QaTestCase, QaTestRun, QaDefect, QaDefectHistory,
  QaTestRunDefect, QaLogSection, QaAttachment, QaDefinition, QaDefectComment,
  QA_RESULTS, QA_DEFECT_TYPES, QA_DEFECT_STATUSES, QA_CLOSED_STATUSES, QA_PLCS, DEFAULT_QA_DEFINITIONS,
} from '../models/QaModels.js';
import { buildDashboard, loadProjectData, runQaAudit } from '../services/qaAuditService.js';
import { buildPreviewData, generateCombinedDocx } from '../services/qaDocxService.js';
import { seedSowaIfNeeded } from '../services/qaSeedService.js';
import Product from '../models/Product.js';
import Issue from '../models/Issue.js';
import User from '../models/User.js';
import SoftwareProject from '../models/SoftwareProject.js';
import SoftwareIteration from '../models/SoftwareIteration.js';
import SoftwareFile from '../models/SoftwareFile.js';
import { sendNotification } from '../services/notificationService.js';
import { sendDirectEmail } from '../services/emailService.js';
import { generateIssueNumber } from './issues.js';
import {
  findPhysicalFileForDbPath, UPLOADS_ROOT, SOFTWARE_UPLOADS_DIR,
  QA_UPLOADS_DIR, syncQaProjectDir, resolveQaAttachmentPath, removeQaProjectDirs,
} from '../utils/fileStorageHelper.js';
import { getVisibleUsersForModule } from '../utils/moduleUsersHelper.js';
import logger from '../utils/logger.js';

const router = express.Router();

export { QA_UPLOADS_DIR };
if (!fs.existsSync(QA_UPLOADS_DIR)) fs.mkdirSync(QA_UPLOADS_DIR, { recursive: true });

// ===================== Helpers =====================
const userName = (req) => req.user?.full_name || req.user?.username || '';
const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
const nullableDate = (v) => {
  const s = str(v);
  return s ? s.slice(0, 10) : null;
};
const nullableDateTime = (v) => {
  const s = str(v).replace('T', ' ');
  return s ? s.slice(0, 16) : null;
};
const nullableId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const today = () => new Date().toISOString().slice(0, 10);
const isClosed = (st) => QA_CLOSED_STATUSES.includes(st);

const ASSIGNEE_MAP = { JH: 'Janusz Hajda', MO: 'Michał Owieczko' };
const expandAssignee = (val) => {
  const parts = str(val).split(/[,/]+/).map((p) => p.trim()).filter(Boolean);
  return parts.map((p) => ASSIGNEE_MAP[p.toUpperCase()] || p).join(' / ');
};

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    logger.error(`[QA] ${req.method} ${req.originalUrl}: ${err.message}`);
    if (!res.headersSent) res.status(500).json({ message: err.message || 'Błąd serwera' });
  }
};

const sanitizeSegment = (s) => String(s || '')
  .replace(/[\u0000-\u001f<>:"|?*\\/]/g, '_')
  .replace(/^\.+$/, '')
  .trim()
  .slice(0, 200);

const sanitizeRelPath = (raw) => {
  const parts = String(raw || '').replace(/\\/g, '/').split('/')
    .filter((p) => p && p !== '.' && p !== '..')
    .map(sanitizeSegment)
    .filter(Boolean);
  return parts.join('/') || 'zalacznik.bin';
};

const attachmentPath = (att, project = null) => resolveQaAttachmentPath(att, project);

const removeFileSafe = (p) => {
  try { if (p && fs.existsSync(p)) fs.unlinkSync(p); } catch { /* ignore */ }
};

const deleteAttachmentsWhere = async (where) => {
  const rows = await QaAttachment.findAll({ where });
  rows.forEach((r) => removeFileSafe(attachmentPath(r)));
  await QaAttachment.destroy({ where });
  return rows.length;
};

const fixLatin1 = (name) => {
  try {
    const conv = Buffer.from(name, 'latin1').toString('utf8');
    return conv.includes('\uFFFD') ? name : conv;
  } catch {
    return name;
  }
};

// Uploady: pliki logów mogą mieć dowolne rozszerzenia (pcapng, bin, csv…) – blokujemy tylko pliki wykonywalne/skrypty
const qaUpload = multer({
  storage: multer.diskStorage({
    destination(req, file, cb) {
      const tmp = path.join(QA_UPLOADS_DIR, '_tmp');
      if (!fs.existsSync(tmp)) fs.mkdirSync(tmp, { recursive: true });
      cb(null, tmp);
    },
    filename(req, file, cb) {
      const ext = path.extname(file.originalname || '').toLowerCase().slice(0, 20);
      cb(null, `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`);
    },
  }),
  fileFilter(req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ext && BLOCKED_UPLOAD_EXTENSIONS.has(ext)) {
      return cb(new Error(`Niedozwolony typ pliku (${ext}). Pliki wykonywalne i skrypty są zablokowane.`), false);
    }
    cb(null, true);
  },
  limits: { fileSize: 500 * 1024 * 1024 },
});

const PROJECT_SETTING_FIELDS = [
  'name', 'description', 'is_archived', 'project_name', 'project_system_name', 'system_subtitle',
  'document_number', 'doc_version', 'classification', 'related_report', 'default_spec',
  'default_reporter', 'doc_reviewer', 'doc_approver', 'distribution_list', 'team_members', 'components',
  'estimated_end_date',
];
const PROJECT_ID_FIELDS = ['product_id', 'software_project_a_id', 'software_project_b_id', 'current_version_a_id', 'current_version_b_id'];

const loadProject = async (id) => QaProject.findByPk(id);

const requireProject = async (req, res, next) => {
  const project = await loadProject(req.params.projectId);
  if (!project) return res.status(404).json({ message: 'Nie znaleziono projektu QA.' });
  req.qaProject = project;
  next();
};

const syncCatalogFromRuns = async (projectId) => {
  const existing = new Set((await QaTestCase.findAll({ where: { qa_project_id: projectId }, attributes: ['code'], raw: true })).map((c) => c.code));
  let mx = (await QaTestCase.max('sort_order', { where: { qa_project_id: projectId } })) || 0;
  const runCodes = (await QaTestRun.findAll({ where: { qa_project_id: projectId }, attributes: ['test_case'], order: [['id', 'ASC']], raw: true })).map((r) => r.test_case);
  const defCodes = (await QaDefect.findAll({ where: { qa_project_id: projectId }, attributes: ['test_case'], order: [['defect_number', 'ASC']], raw: true })).map((r) => r.test_case);
  for (const tc of [...runCodes, ...defCodes]) {
    const code = str(tc);
    if (code && !existing.has(code)) {
      mx += 1;
      await QaTestCase.create({ qa_project_id: projectId, code, sort_order: mx });
      existing.add(code);
    }
  }
};

const setRunDefects = async (runId, defectIds) => {
  await QaTestRunDefect.destroy({ where: { test_run_id: runId } });
  const ids = [...new Set((defectIds || []).map(nullableId).filter(Boolean))];
  if (!ids.length) return;
  const defects = await QaDefect.findAll({ where: { id: ids }, attributes: ['id', 'defect_type'], raw: true });
  await QaTestRunDefect.bulkCreate(defects.map((d) => ({ test_run_id: runId, defect_id: d.id, link_type: d.defect_type })));
};

const verInfo = (verMap, id) => {
  const v = id ? verMap.get(id) : null;
  return v ? { num: v.version_num, label: v.label } : { num: null, label: null };
};

/** Wysyła powiadomienie (In-App + E-mail w szablonie ETA) do użytkowników pasujących po full_name, username lub email. */
const notifyUsersByName = async (namesStr, { title, message, actionType = null, link = '/tests', excludeUserId = null }) => {
  const names = str(namesStr).split(/[,/]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!names.length) return;
  try {
    const allUsers = await User.findAll({ attributes: ['id', 'username', 'full_name', 'email'], raw: true });
    const targets = allUsers.filter((u) => {
      if (excludeUserId && u.id === excludeUserId) return false;
      const fn = (u.full_name || '').trim().toLowerCase();
      const un = (u.username || '').trim().toLowerCase();
      const em = (u.email || '').trim().toLowerCase();
      return names.some((n) => n === fn || n === un || (em && n === em));
    });
    for (const u of targets) {
      sendNotification(u.id, 'tests', actionType, title, message, link)
        .catch((e) => logger.warn(`[QA notify] Błąd wysyłki powiadomienia do user #${u.id}: ${e.message}`));
    }
  } catch (e) {
    logger.warn('[QA notify] ' + e.message);
  }
};

/** Automatyczna synchronizacja nowych plików z powiązanego projektu Oprogramowanie. */
const autoSyncLinkedSoftwareFiles = async (project) => {
  const spIds = [...new Set([project.software_project_a_id, project.software_project_b_id].filter(Boolean))];
  if (!spIds.length) return 0;
  const files = await SoftwareFile.findAll({
    where: { project_id: spIds, is_deleted: { [Op.not]: true } },
    include: [{ model: SoftwareProject, as: 'project', attributes: ['id', 'name'], required: false }],
    order: [['createdAt', 'ASC']],
  });
  if (!files.length) return 0;

  const existingVers = await QaSoftwareVersion.findAll({ where: { qa_project_id: project.id }, raw: true });
  const existingFileIds = new Set(existingVers.map((v) => v.software_file_id).filter(Boolean));
  const maxByPlc = { PLCA: -1, PLCB: -1 };
  for (const v of existingVers) {
    const n = Number(v.version_num);
    if (!Number.isNaN(n) && maxByPlc[v.plc] !== undefined) maxByPlc[v.plc] = Math.max(maxByPlc[v.plc], n);
  }

  let added = 0;
  for (const f of files) {
    if (existingFileIds.has(f.id)) continue;
    let plc = detectPlcFromFilename(f.original_name);
    if (!plc) {
      if (project.software_project_a_id === f.project_id && project.software_project_b_id !== f.project_id) plc = 'PLCA';
      else if (project.software_project_b_id === f.project_id && project.software_project_a_id !== f.project_id) plc = 'PLCB';
      else continue;
    }
    maxByPlc[plc] += 1;
    const vnum = String(maxByPlc[plc]);
    const buildDate = fmtDateTimeSec(f.createdAt);
    const sizeMb = f.size ? `${(Number(f.size) / 1048576).toFixed(1)} MB` : null;
    const cleanName = String(f.original_name || '').replace(/\.[^.]+$/, '');
    await QaSoftwareVersion.create({
      qa_project_id: project.id,
      plc,
      software_file_id: f.id,
      software_name: cleanName || f.project?.name || '',
      version_num: vnum,
      label: `${vnum}_${plc} (${buildDate}${sizeMb ? ` · ${sizeMb}` : ''})`,
      build_date: buildDate,
      size_mb: sizeMb,
      changelog: f.description || '',
    });
    existingFileIds.add(f.id);
    added += 1;
  }
  return added;
};

/** Zwraca wszystkie dane projektu potrzebne do odświeżenia widoku (odpowiednik loadAll()). */
const buildBundle = async (project) => {
  syncQaProjectDir(project);
  await autoSyncLinkedSoftwareFiles(project).catch((e) => logger.warn('[QA auto-sync] ' + e.message));
  const pid = project.id;
  const data = await loadProjectData(pid);
  const { versions, cases, runs, defects, links } = data;
  const verMap = new Map(versions.map((v) => [v.id, v]));
  const runIds = runs.map((r) => r.id);
  const defectIds = defects.map((d) => d.id);

  const [history, attachments, sections, definitions, commentRows] = await Promise.all([
    defectIds.length ? QaDefectHistory.findAll({ where: { defect_id: defectIds }, order: [['defect_id', 'ASC'], ['iteration', 'ASC']], raw: true }) : [],
    QaAttachment.findAll({ where: { qa_project_id: pid }, order: [['id', 'ASC']], raw: true }),
    runIds.length ? QaLogSection.findAll({ where: { test_run_id: runIds }, order: [['sort_order', 'ASC'], ['id', 'ASC']], raw: true }) : [],
    QaDefinition.findAll({ where: { qa_project_id: pid }, order: [['abbr', 'ASC']], raw: true }),
    defectIds.length ? QaDefectComment.findAll({ where: { defect_id: defectIds }, attributes: ['defect_id'], raw: true }) : [],
  ]);
  const commentCountByDefect = new Map();
  for (const cr of commentRows) {
    commentCountByDefect.set(cr.defect_id, (commentCountByDefect.get(cr.defect_id) || 0) + 1);
  }

  const issueIds = defects.map((d) => d.issue_id).filter(Boolean);
  const issues = issueIds.length
    ? await Issue.findAll({ where: { id: issueIds }, attributes: ['id', 'issue_number', 'status', 'assigned_to'], raw: true })
    : [];
  const issueMap = new Map(issues.map((i) => [i.id, i]));

  const defMap = new Map(defects.map((d) => [d.id, d]));
  const linksByRun = new Map();
  for (const l of links) {
    const d = defMap.get(l.defect_id);
    if (!d) continue;
    if (!linksByRun.has(l.test_run_id)) linksByRun.set(l.test_run_id, []);
    linksByRun.get(l.test_run_id).push({
      test_run_id: l.test_run_id, link_type: l.link_type, defect_id: d.id, defect_number: d.defect_number,
      defect_type: d.defect_type, status: d.status, description: d.description,
    });
  }
  const runsByDefect = new Map();
  for (const l of links) {
    if (!runsByDefect.has(l.defect_id)) runsByDefect.set(l.defect_id, []);
    runsByDefect.get(l.defect_id).push(l.test_run_id);
  }

  const attByRun = new Map();
  const attCountByDefect = new Map();
  for (const a of attachments) {
    if (a.entity_type === 'test_run') {
      if (!attByRun.has(a.entity_id)) attByRun.set(a.entity_id, []);
      attByRun.get(a.entity_id).push(a);
    } else if (a.entity_type === 'defect') {
      attCountByDefect.set(a.entity_id, (attCountByDefect.get(a.entity_id) || 0) + 1);
    }
  }
  const secByRun = new Map();
  for (const s of sections) {
    if (!secByRun.has(s.test_run_id)) secByRun.set(s.test_run_id, []);
    secByRun.get(s.test_run_id).push({ ...s, log_group: `sec_${s.id}` });
  }
  const histByDefect = new Map();
  for (const h of history) {
    if (!histByDefect.has(h.defect_id)) histByDefect.set(h.defect_id, []);
    const da = verInfo(verMap, h.detected_a_id); const db = verInfo(verMap, h.detected_b_id);
    const fa = verInfo(verMap, h.fixed_a_id); const fb = verInfo(verMap, h.fixed_b_id);
    histByDefect.get(h.defect_id).push({
      ...h, det_a_label: da.label, det_b_label: db.label, fix_a_label: fa.label, fix_b_label: fb.label,
      det_a_num: da.num, det_b_num: db.num, fix_a_num: fa.num, fix_b_num: fb.num,
    });
  }

  const outRuns = [...runs]
    .sort((a, b) => ((a.case_group_id || a.id) - (b.case_group_id || b.id)) || (a.id - b.id))
    .map((r) => {
      const va = verInfo(verMap, r.version_a_id); const vb = verInfo(verMap, r.version_b_id);
      const atts = attByRun.get(r.id) || [];
      return {
        ...r, va_num: va.num, va_label: va.label, vb_num: vb.num, vb_label: vb.label,
        linked_defects: (linksByRun.get(r.id) || []).sort((x, y) => x.defect_number - y.defect_number),
        attachments: atts, attachment_count: atts.length, log_sections: secByRun.get(r.id) || [],
      };
    });

  const outDefects = defects.map((d) => {
    const da = verInfo(verMap, d.detected_a_id); const db = verInfo(verMap, d.detected_b_id);
    const fa = verInfo(verMap, d.fixed_a_id); const fb = verInfo(verMap, d.fixed_b_id);
    return {
      ...d,
      det_a_num: da.num, det_a_label: da.label, det_b_num: db.num, det_b_label: db.label,
      fix_a_num: fa.num, fix_a_label: fa.label, fix_b_num: fb.num, fix_b_label: fb.label,
      history: histByDefect.get(d.id) || [],
      attachment_count: attCountByDefect.get(d.id) || 0,
      comment_count: commentCountByDefect.get(d.id) || 0,
      linked_run_ids: runsByDefect.get(d.id) || [],
      issue: d.issue_id ? (issueMap.get(d.issue_id) || null) : null,
    };
  });

  const outVersions = [...versions].sort((a, b) => (a.plc === b.plc
    ? ((Number(a.version_num) || 0) - (Number(b.version_num) || 0)) || String(a.label).localeCompare(String(b.label))
    : a.plc.localeCompare(b.plc)));

  const issuesAudit = await runQaAudit(pid, data);
  const dashboard = await buildDashboardFromData(data, issuesAudit);

  return {
    project: project.toJSON ? project.toJSON() : project,
    dashboard,
    catalog: cases,
    runs: outRuns,
    defects: outDefects,
    versions: outVersions,
    definitions,
  };
};

const buildDashboardFromData = async (data, issues) => {
  const { cases, runs, defects } = data;
  const latestByTc = new Map();
  runs.forEach((r) => latestByTc.set(r.test_case, r));
  const allCodes = [...new Set([...cases.map((c) => c.code), ...latestByTc.keys()])];
  const total = allCodes.length;
  const executed = allCodes.filter((c) => latestByTc.has(c)).length;
  const latest = [...latestByTc.values()];
  const cnt = (res) => latest.filter((r) => r.result === res).length;
  const passed = cnt('Pozytywny');
  return {
    kpi: {
      total_cases: total, executed_cases: executed, untested_cases: total - executed,
      coverage_pct: total ? Math.round((executed / total) * 1000) / 10 : 0,
      total_runs: runs.length, passed, failed: cnt('Negatywny'), retry: cnt('Ponowić'), in_progress: cnt('W trakcie'),
      pass_rate: total ? Math.round((passed / total) * 1000) / 10 : 0,
      defects_total: defects.length,
      usterki_open: defects.filter((d) => d.defect_type === 'Usterka' && !isClosed(d.status)).length,
      usterki_closed: defects.filter((d) => d.defect_type === 'Usterka' && isClosed(d.status)).length,
      spostrzezenia_open: defects.filter((d) => d.defect_type === 'Spostrzeżenie' && !isClosed(d.status)).length,
      spostrzezenia_closed: defects.filter((d) => d.defect_type === 'Spostrzeżenie' && isClosed(d.status)).length,
      audit_errors: issues.filter((i) => i.severity === 'error').length,
      audit_warnings: issues.filter((i) => i.severity === 'warning').length,
    },
    issues,
  };
};

// ===================== LOOKUPS =====================
router.get('/lookups', handle(async (req, res) => {
  const [products, softwareProjects, users] = await Promise.all([
    Product.findAll({ attributes: ['id', 'name', 'serial_number'], order: [['name', 'ASC']], raw: true }).catch(() => []),
    SoftwareProject.findAll({ attributes: ['id', 'name', 'version', 'type'], order: [['name', 'ASC']], raw: true }).catch(() => []),
    getVisibleUsersForModule('tests').catch(() => []),
  ]);
  res.json({ products, softwareProjects, users });
}));

// ===================== ALL TICKETS (INBOX VIEW FOR TESTS & SOFTWARE) =====================
router.get('/tickets', handle(async (req, res) => {
  const where = {};
  if (req.query.project_id) where.qa_project_id = Number(req.query.project_id);
  const [projects, defects, versions] = await Promise.all([
    QaProject.findAll({ attributes: ['id', 'name', 'project_name'], raw: true }),
    QaDefect.findAll({ where, order: [['updatedAt', 'DESC'], ['id', 'DESC']], raw: true }),
    QaSoftwareVersion.findAll({ attributes: ['id', 'version_num', 'plc'], raw: true }),
  ]);
  const pMap = new Map(projects.map((p) => [p.id, p]));
  const vMap = new Map(versions.map((v) => [v.id, v]));
  const defIds = defects.map((d) => d.id);
  const comments = defIds.length
    ? await QaDefectComment.findAll({
      where: { defect_id: defIds },
      order: [['createdAt', 'ASC'], ['id', 'ASC']],
      raw: true,
    })
    : [];
  const cMap = new Map();
  for (const c of comments) {
    if (!cMap.has(c.defect_id)) cMap.set(c.defect_id, []);
    cMap.get(c.defect_id).push(c);
  }
  const vn = (id) => (id && vMap.get(id) ? vMap.get(id).version_num : null);
  res.json(defects.map((d) => {
    const list = cMap.get(d.id) || [];
    const last = list.length ? list[list.length - 1] : null;
    return {
      ...d,
      qa_project_name: pMap.get(d.qa_project_id)?.name || '',
      det_a_num: vn(d.detected_a_id),
      det_b_num: vn(d.detected_b_id),
      fix_a_num: vn(d.fixed_a_id),
      fix_b_num: vn(d.fixed_b_id),
      comment_count: list.length,
      last_comment_at: last?.createdAt || d.updatedAt,
      last_comment_author: last?.author_name || '',
      last_comment_preview: last?.message || '',
    };
  }));
}));

// ===================== PROJECTS =====================
router.post('/seed-sowa', handle(async (req, res) => {
  const result = await seedSowaIfNeeded();
  res.json(result);
}));

router.get('/projects', handle(async (req, res) => {
  const projects = await QaProject.findAll({ order: [['is_archived', 'ASC'], ['createdAt', 'DESC']], raw: true });
  const ids = projects.map((p) => p.id);
  const countBy = async (Model, extraWhere = {}) => {
    if (!ids.length) return new Map();
    const rows = await Model.findAll({
      where: { qa_project_id: ids, ...extraWhere },
      attributes: ['qa_project_id', [Model.sequelize.fn('COUNT', Model.sequelize.col('id')), 'cnt']],
      group: ['qa_project_id'], raw: true,
    });
    return new Map(rows.map((r) => [r.qa_project_id, Number(r.cnt)]));
  };
  const [cases, runs, defects, openDefects] = await Promise.all([
    countBy(QaTestCase), countBy(QaTestRun), countBy(QaDefect),
    countBy(QaDefect, { status: { [Op.notIn]: QA_CLOSED_STATUSES } }),
  ]);
  res.json(projects.map((p) => ({
    ...p,
    case_count: cases.get(p.id) || 0,
    run_count: runs.get(p.id) || 0,
    defect_count: defects.get(p.id) || 0,
    open_defect_count: openDefects.get(p.id) || 0,
  })));
}));

router.post('/projects', handle(async (req, res) => {
  const b = req.body || {};
  const name = str(b.name);
  if (!name) return res.status(400).json({ message: 'Podaj nazwę projektu / iteracji.' });
  const source = b.copy_from_project_id ? await loadProject(b.copy_from_project_id) : null;

  const payload = { name, created_by: userName(req) };
  if (source) {
    for (const f of PROJECT_SETTING_FIELDS) if (f !== 'name' && f !== 'is_archived') payload[f] = source[f];
    for (const f of ['product_id', 'software_project_a_id', 'software_project_b_id']) payload[f] = source[f];
  } else {
    Object.assign(payload, {
      project_name: name, classification: 'Poufne', distribution_list: 'Dział Rozwoju | Wewnętrzny',
      default_reporter: userName(req),
    });
  }
  for (const f of PROJECT_SETTING_FIELDS) if (b[f] !== undefined && f !== 'name') payload[f] = b[f];
  for (const f of ['product_id', 'software_project_a_id', 'software_project_b_id']) if (b[f] !== undefined) payload[f] = nullableId(b[f]);

  const project = await QaProject.create(payload);

  if (source) {
    const verMap = new Map();
    const vers = await QaSoftwareVersion.findAll({ where: { qa_project_id: source.id }, raw: true });
    for (const v of vers) {
      const { id, createdAt, updatedAt, ...rest } = v;
      const nv = await QaSoftwareVersion.create({ ...rest, qa_project_id: project.id });
      verMap.set(id, nv.id);
    }
    if (b.copy_catalog !== false) {
      const cases = await QaTestCase.findAll({ where: { qa_project_id: source.id }, raw: true });
      await QaTestCase.bulkCreate(cases.map(({ id, createdAt, updatedAt, ...rest }) => ({ ...rest, qa_project_id: project.id })));
    }
    const defs = await QaDefinition.findAll({ where: { qa_project_id: source.id }, raw: true });
    await QaDefinition.bulkCreate(defs.map(({ id, createdAt, updatedAt, ...rest }) => ({ ...rest, qa_project_id: project.id })));
    project.current_version_a_id = verMap.get(source.current_version_a_id) || null;
    project.current_version_b_id = verMap.get(source.current_version_b_id) || null;
    await project.save();
  } else {
    await QaDefinition.bulkCreate(DEFAULT_QA_DEFINITIONS.map(([abbr, explanation]) => ({ qa_project_id: project.id, abbr, explanation })));
  }
  res.status(201).json(project);
}));

router.get('/projects/:projectId', requireProject, handle(async (req, res) => {
  res.json(await buildBundle(req.qaProject));
}));

router.get('/projects/:projectId/dashboard', requireProject, handle(async (req, res) => {
  res.json(await buildDashboard(req.qaProject.id));
}));

router.put('/projects/:projectId', requireProject, handle(async (req, res) => {
  const b = req.body || {};
  const p = req.qaProject;
  for (const f of PROJECT_SETTING_FIELDS) if (b[f] !== undefined) p[f] = f === 'is_archived' ? !!b[f] : b[f];
  for (const f of PROJECT_ID_FIELDS) if (b[f] !== undefined) p[f] = nullableId(b[f]);
  if (b.name !== undefined && !str(b.name)) return res.status(400).json({ message: 'Nazwa projektu nie może być pusta.' });
  await p.save();
  syncQaProjectDir(p);
  res.json(p);
}));

router.delete('/projects/:projectId', requireProject, handle(async (req, res) => {
  const pid = req.qaProject.id;
  const runIds = (await QaTestRun.findAll({ where: { qa_project_id: pid }, attributes: ['id'], raw: true })).map((r) => r.id);
  const defectIds = (await QaDefect.findAll({ where: { qa_project_id: pid }, attributes: ['id'], raw: true })).map((r) => r.id);
  await deleteAttachmentsWhere({ qa_project_id: pid });
  if (runIds.length) {
    await QaLogSection.destroy({ where: { test_run_id: runIds } });
    await QaTestRunDefect.destroy({ where: { test_run_id: runIds } });
  }
  if (defectIds.length) {
    await QaDefectHistory.destroy({ where: { defect_id: defectIds } });
    await QaDefectComment.destroy({ where: { defect_id: defectIds } });
  }
  for (const M of [QaTestRun, QaDefect, QaTestCase, QaSoftwareVersion, QaDefinition]) {
    await M.destroy({ where: { qa_project_id: pid } });
  }
  await req.qaProject.destroy();
  removeQaProjectDirs(pid);
  res.json({ ok: true });
}));

// ===================== DEFINITIONS =====================
router.post('/projects/:projectId/definitions', requireProject, handle(async (req, res) => {
  const abbr = str(req.body?.abbr);
  const explanation = str(req.body?.explanation);
  if (!abbr || !explanation) return res.status(400).json({ message: 'Skrót i objaśnienie są wymagane.' });
  const d = await QaDefinition.create({ qa_project_id: req.qaProject.id, abbr, explanation });
  res.status(201).json(d);
}));

router.put('/definitions/:id', handle(async (req, res) => {
  const d = await QaDefinition.findByPk(req.params.id);
  if (!d) return res.status(404).json({ message: 'Nie znaleziono definicji.' });
  if (req.body?.abbr !== undefined) d.abbr = str(req.body.abbr);
  if (req.body?.explanation !== undefined) d.explanation = str(req.body.explanation);
  await d.save();
  res.json(d);
}));

router.delete('/definitions/:id', handle(async (req, res) => {
  await QaDefinition.destroy({ where: { id: req.params.id } });
  res.json({ ok: true });
}));

// ===================== TEST CASES =====================
router.post('/projects/:projectId/test-cases', requireProject, handle(async (req, res) => {
  const b = req.body || {};
  const code = str(b.code);
  if (!code) return res.status(400).json({ message: 'Kod przypadku (np. SW001) jest wymagany.' });
  const pid = req.qaProject.id;
  if (await QaTestCase.findOne({ where: { qa_project_id: pid, code } })) {
    return res.status(400).json({ message: `Przypadek '${code}' już istnieje.` });
  }
  const mx = (await QaTestCase.max('sort_order', { where: { qa_project_id: pid } })) || 0;
  const c = await QaTestCase.create({
    qa_project_id: pid, code, title: str(b.title), requirement: str(b.requirement),
    spec_section: str(b.spec_section), notes: str(b.notes), sort_order: mx + 1,
  });
  res.status(201).json(c);
}));

router.post('/projects/:projectId/test-cases/bulk', requireProject, handle(async (req, res) => {
  const pid = req.qaProject.id;
  const text = String(req.body?.text || '');
  const existing = new Set((await QaTestCase.findAll({ where: { qa_project_id: pid }, attributes: ['code'], raw: true })).map((c) => c.code));
  let mx = (await QaTestCase.max('sort_order', { where: { qa_project_id: pid } })) || 0;
  let added = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = (line.includes('\t') ? line.split('\t') : line.split(';')).map((p) => p.trim());
    const code = parts[0];
    if (!code || existing.has(code)) continue;
    mx += 1;
    await QaTestCase.create({ qa_project_id: pid, code, title: parts[1] || '', requirement: parts[2] || '', sort_order: mx });
    existing.add(code);
    added += 1;
  }
  res.json({ ok: true, added });
}));

router.put('/test-cases/:id', handle(async (req, res) => {
  const c = await QaTestCase.findByPk(req.params.id);
  if (!c) return res.status(404).json({ message: 'Nie znaleziono przypadku.' });
  const b = req.body || {};
  const oldCode = c.code;
  if (b.code !== undefined) {
    const code = str(b.code);
    if (!code) return res.status(400).json({ message: 'Kod przypadku nie może być pusty.' });
    if (code !== oldCode && await QaTestCase.findOne({ where: { qa_project_id: c.qa_project_id, code } })) {
      return res.status(400).json({ message: `Przypadek '${code}' już istnieje.` });
    }
    c.code = code;
  }
  for (const f of ['title', 'requirement', 'spec_section', 'notes']) if (b[f] !== undefined) c[f] = str(b[f]);
  if (b.sort_order !== undefined) c.sort_order = Number(b.sort_order) || 0;
  await c.save();
  if (c.code !== oldCode) {
    // Kaskadowa zmiana kodu w przebiegu i rejestrze defektów
    await QaTestRun.update({ test_case: c.code }, { where: { qa_project_id: c.qa_project_id, test_case: oldCode } });
    await QaDefect.update({ test_case: c.code }, { where: { qa_project_id: c.qa_project_id, test_case: oldCode } });
  }
  res.json(c);
}));

router.delete('/test-cases/:id', handle(async (req, res) => {
  await QaTestCase.destroy({ where: { id: req.params.id } });
  res.json({ ok: true });
}));

// ===================== TEST RUNS =====================
router.post('/projects/:projectId/test-runs', requireProject, handle(async (req, res) => {
  const b = req.body || {};
  const pid = req.qaProject.id;
  const tc = str(b.test_case);
  if (!tc) return res.status(400).json({ message: 'Przypadek testowy jest wymagany.' });
  const result = QA_RESULTS.includes(b.result) ? b.result : 'W trakcie';

  let groupId = nullableId(b.case_group_id);
  if (!groupId) {
    const existing = await QaTestRun.findOne({ where: { qa_project_id: pid, test_case: tc, case_group_id: { [Op.ne]: null } } });
    groupId = existing ? existing.case_group_id : ((await QaTestRun.max('case_group_id', { where: { qa_project_id: pid } })) || 0) + 1;
  }
  const run = await QaTestRun.create({
    qa_project_id: pid, case_group_id: groupId, test_case: tc,
    version_a_id: nullableId(b.version_a_id), version_b_id: nullableId(b.version_b_id),
    result, execution_date: nullableDateTime(b.execution_date), notes: str(b.notes), created_by: userName(req),
  });
  if (Array.isArray(b.defect_ids)) await setRunDefects(run.id, b.defect_ids);
  await syncCatalogFromRuns(pid);
  res.status(201).json(run);
}));

router.put('/test-runs/:id', handle(async (req, res) => {
  const run = await QaTestRun.findByPk(req.params.id);
  if (!run) return res.status(404).json({ message: 'Nie znaleziono uruchomienia.' });
  const b = req.body || {};
  if (b.test_case !== undefined) {
    const tc = str(b.test_case);
    if (!tc) return res.status(400).json({ message: 'Przypadek testowy jest wymagany.' });
    run.test_case = tc;
  }
  if (b.case_group_id !== undefined) run.case_group_id = nullableId(b.case_group_id);
  if (b.version_a_id !== undefined) run.version_a_id = nullableId(b.version_a_id);
  if (b.version_b_id !== undefined) run.version_b_id = nullableId(b.version_b_id);
  if (b.result !== undefined) run.result = QA_RESULTS.includes(b.result) ? b.result : 'W trakcie';
  if (b.execution_date !== undefined) run.execution_date = nullableDateTime(b.execution_date);
  if (b.notes !== undefined) run.notes = str(b.notes);
  await run.save();
  if (Array.isArray(b.defect_ids)) await setRunDefects(run.id, b.defect_ids);
  await syncCatalogFromRuns(run.qa_project_id);
  res.json(run);
}));

router.put('/test-runs/:id/defects', handle(async (req, res) => {
  const run = await QaTestRun.findByPk(req.params.id);
  if (!run) return res.status(404).json({ message: 'Nie znaleziono uruchomienia.' });
  await setRunDefects(run.id, req.body?.defect_ids || []);
  res.json({ ok: true });
}));

router.delete('/test-runs/:id', handle(async (req, res) => {
  const run = await QaTestRun.findByPk(req.params.id);
  if (!run) return res.json({ ok: true });
  await deleteAttachmentsWhere({ entity_type: 'test_run', entity_id: run.id });
  await QaLogSection.destroy({ where: { test_run_id: run.id } });
  await QaTestRunDefect.destroy({ where: { test_run_id: run.id } });
  await run.destroy();
  res.json({ ok: true });
}));

// ===================== DEFECTS =====================
const validateDefect = (d) => {
  if (d.reported_date && d.closed_date && d.closed_date < d.reported_date) return 'Data zamknięcia nie może być wcześniejsza niż data zgłoszenia.';
  if (isClosed(d.status) && !d.closed_date) return `Dla statusu '${d.status}' należy podać datę zamknięcia.`;
  if (!isClosed(d.status) && d.closed_date) return 'Data zamknięcia może być ustawiona tylko dla statusu zamkniętego.';
  return null;
};

router.post('/projects/:projectId/defects', requireProject, handle(async (req, res) => {
  const b = req.body || {};
  const p = req.qaProject;
  const tc = str(b.test_case);
  const description = str(b.description);
  if (!tc || !description) return res.status(400).json({ message: 'Przypadek testowy i opis błędu są wymagane.' });

  const payload = {
    qa_project_id: p.id,
    document_ref: b.document_ref !== undefined ? str(b.document_ref) : [p.default_spec, p.related_report].filter(Boolean).join('\n'),
    test_spec: str(b.test_spec) || p.default_spec || '',
    test_case: tc,
    defect_type: QA_DEFECT_TYPES.includes(b.defect_type) ? b.defect_type : 'Usterka',
    status: QA_DEFECT_STATUSES.includes(b.status) ? b.status : 'Nowy',
    component: str(b.component) || p.project_name || p.name,
    reporter: str(b.reporter) || p.default_reporter || userName(req),
    assignee: expandAssignee(b.assignee),
    reported_date: nullableDate(b.reported_date) || today(),
    closed_date: nullableDate(b.closed_date),
    description,
    comment: str(b.comment),
    dev_note: str(b.dev_note),
    target_plc: str(b.target_plc),
    detected_a_id: nullableId(b.detected_a_id),
    detected_b_id: nullableId(b.detected_b_id),
    fixed_a_id: nullableId(b.fixed_a_id),
    fixed_b_id: nullableId(b.fixed_b_id),
  };
  if (payload.status === 'Nowy' && payload.assignee && b.status === undefined) payload.status = 'Przydzielony';
  const err = validateDefect(payload);
  if (err && !b.force) return res.status(400).json({ message: err });

  let num = nullableId(b.defect_number);
  if (!num || await QaDefect.findOne({ where: { qa_project_id: p.id, defect_number: num } })) {
    num = ((await QaDefect.max('defect_number', { where: { qa_project_id: p.id } })) || 0) + 1;
  }
  const defect = await QaDefect.create({ ...payload, defect_number: num });

  const linkRun = nullableId(b.link_test_run_id);
  if (linkRun) {
    await QaTestRunDefect.findOrCreate({ where: { test_run_id: linkRun, defect_id: defect.id }, defaults: { link_type: defect.defect_type } });
  }
  await syncCatalogFromRuns(p.id);
  if (defect.assignee) {
    await notifyUsersByName(defect.assignee, {
      title: `Nowy ticket QA #${defect.defect_number} (${defect.test_case})`,
      message: `${userName(req)} przypisał(a) Ci ${defect.defect_type.toLowerCase()} w "${p.name}": ${defect.description.slice(0, 120)}`,
      actionType: 'qa_defect_assigned',
      link: `/tests?tab=tickets&ticketId=${defect.id}&projectId=${p.id}`,
      excludeUserId: req.user?.id,
    });
  }
  res.status(201).json(defect);
}));

router.put('/defects/:id', handle(async (req, res) => {
  const d = await QaDefect.findByPk(req.params.id);
  if (!d) return res.status(404).json({ message: 'Nie znaleziono defektu.' });
  const prevAssignee = d.assignee || '';
  const prevStatus = d.status;
  const b = req.body || {};
  const textFields = ['document_ref', 'test_spec', 'component', 'reporter', 'comment', 'dev_note', 'target_plc'];
  for (const f of textFields) if (b[f] !== undefined) d[f] = str(b[f]);
  if (b.test_case !== undefined) {
    if (!str(b.test_case)) return res.status(400).json({ message: 'Przypadek testowy jest wymagany.' });
    d.test_case = str(b.test_case);
  }
  if (b.description !== undefined) {
    if (!str(b.description)) return res.status(400).json({ message: 'Opis błędu jest wymagany.' });
    d.description = str(b.description);
  }
  if (b.assignee !== undefined) d.assignee = expandAssignee(b.assignee);
  if (b.defect_type !== undefined && QA_DEFECT_TYPES.includes(b.defect_type)) d.defect_type = b.defect_type;
  if (b.status !== undefined && QA_DEFECT_STATUSES.includes(b.status)) d.status = b.status;
  for (const f of ['reported_date', 'closed_date']) if (b[f] !== undefined) d[f] = nullableDate(b[f]);
  for (const f of ['detected_a_id', 'detected_b_id', 'fixed_a_id', 'fixed_b_id']) if (b[f] !== undefined) d[f] = nullableId(b[f]);
  if (b.defect_number !== undefined && nullableId(b.defect_number) && Number(b.defect_number) !== d.defect_number) {
    const clash = await QaDefect.findOne({ where: { qa_project_id: d.qa_project_id, defect_number: Number(b.defect_number) } });
    if (clash) return res.status(400).json({ message: `Defekt #${b.defect_number} już istnieje.` });
    d.defect_number = Number(b.defect_number);
  }
  const err = validateDefect(d);
  if (err && !b.force) return res.status(400).json({ message: err });
  await d.save();
  await QaTestRunDefect.update({ link_type: d.defect_type }, { where: { defect_id: d.id } });
  await syncCatalogFromRuns(d.qa_project_id);
  if (d.assignee && d.assignee !== prevAssignee) {
    await notifyUsersByName(d.assignee, {
      title: `Przypisano ticket QA #${d.defect_number} (${d.test_case})`,
      message: `${userName(req)} przypisał(a) Ci zgłoszenie: ${d.description.slice(0, 120)}`,
      actionType: 'qa_defect_assigned',
      link: `/tests?tab=tickets&ticketId=${d.id}&projectId=${d.qa_project_id}`,
      excludeUserId: req.user?.id,
    });
  }
  if (d.status === 'Do retestu' && prevStatus !== 'Do retestu') {
    const p = await QaProject.findByPk(d.qa_project_id);
    const tester = d.reporter || p?.default_reporter || '';
    if (tester) {
      await notifyUsersByName(tester, {
        title: `Ticket QA #${d.defect_number} gotowy do retestu`,
        message: `${userName(req)} oznaczył(a) zgłoszenie (${d.test_case}) jako naprawione.${d.dev_note ? ` Notatka: ${d.dev_note.slice(0, 100)}` : ''}`,
        actionType: 'qa_defect_retest',
        link: `/tests?tab=tickets&ticketId=${d.id}&projectId=${d.qa_project_id}`,
        excludeUserId: req.user?.id,
      });
    }
  }
  res.json(d);
}));

router.post('/defects/:id/reopen', handle(async (req, res) => {
  const d = await QaDefect.findByPk(req.params.id);
  if (!d) return res.status(404).json({ message: 'Nie znaleziono defektu.' });
  const b = req.body || {};
  const mx = (await QaDefectHistory.max('iteration', { where: { defect_id: d.id } })) || 0;
  await QaDefectHistory.create({
    defect_id: d.id, iteration: mx + 1, reported_date: d.reported_date, closed_date: d.closed_date,
    assignee: d.assignee, detected_a_id: d.detected_a_id, detected_b_id: d.detected_b_id,
    fixed_a_id: d.fixed_a_id, fixed_b_id: d.fixed_b_id, comment: d.comment || '',
  });
  const newAssignee = expandAssignee(b.assignee || d.assignee || '');
  const newDetA = nullableId(b.detected_a_id) || d.fixed_a_id || d.detected_a_id;
  const newDetB = nullableId(b.detected_b_id) || d.fixed_b_id || d.detected_b_id;
  d.status = newAssignee ? 'Przydzielony' : 'Nowy';
  d.assignee = newAssignee;
  d.reported_date = nullableDate(b.reported_date) || today();
  d.closed_date = null;
  d.detected_a_id = newDetA;
  d.detected_b_id = newDetB;
  d.fixed_a_id = null;
  d.fixed_b_id = null;
  d.comment = str(b.comment);
  await d.save();
  if (d.assignee) {
    await notifyUsersByName(d.assignee, {
      title: `Ponownie otwarto ticket QA #${d.defect_number} (${d.test_case})`,
      message: `${userName(req)} ponownie otworzył(a) zgłoszenie: ${d.description.slice(0, 120)}${d.comment ? ` (Komentarz: ${d.comment.slice(0, 100)})` : ''}`,
      actionType: 'qa_defect_reopened',
      link: `/tests?tab=tickets&ticketId=${d.id}&projectId=${d.qa_project_id}`,
      excludeUserId: req.user?.id,
    });
  }
  res.status(201).json({ ok: true, archived_iteration: mx + 1 });
}));

router.delete('/defects/:id', handle(async (req, res) => {
  const d = await QaDefect.findByPk(req.params.id);
  if (!d) return res.json({ ok: true });
  await deleteAttachmentsWhere({ entity_type: 'defect', entity_id: d.id });
  await QaDefectHistory.destroy({ where: { defect_id: d.id } });
  await QaDefectComment.destroy({ where: { defect_id: d.id } });
  await QaTestRunDefect.destroy({ where: { defect_id: d.id } });
  await d.destroy();
  res.json({ ok: true });
}));

// ===================== DEFECT CONVERSATION (TICKET THREAD) =====================
router.get('/defects/:id/comments', handle(async (req, res) => {
  const rows = await QaDefectComment.findAll({
    where: { defect_id: Number(req.params.id) || 0 },
    order: [['createdAt', 'ASC'], ['id', 'ASC']],
    raw: true,
  });
  res.json(rows);
}));

router.post('/defects/:id/comments', handle(async (req, res) => {
  const d = await QaDefect.findByPk(req.params.id);
  if (!d) return res.status(404).json({ message: 'Nie znaleziono defektu.' });
  const message = str(req.body?.message);
  if (!message) return res.status(400).json({ message: 'Wpisz treść wiadomości.' });

  const author = userName(req);
  const c = await QaDefectComment.create({
    defect_id: d.id,
    author_name: author,
    author_user_id: req.user?.id || null,
    message,
  });

  // Powiadom drugą stronę (przypisaną osobę i/lub zgłaszającego testera)
  const p = await QaProject.findByPk(d.qa_project_id);
  const recipients = [d.assignee, d.reporter, p?.default_reporter].filter(Boolean).join(' / ');
  await notifyUsersByName(recipients, {
    title: `Nowa wiadomość w tickecie QA #${d.defect_number} (${d.test_case})`,
    message: `${author}: ${message.slice(0, 140)}`,
    actionType: 'qa_defect_comment',
    link: `/tests?tab=tickets&ticketId=${d.id}&projectId=${d.qa_project_id}`,
    excludeUserId: req.user?.id,
  });

  res.status(201).json(c);
}));

router.delete('/defects/:id/comments/:commentId', handle(async (req, res) => {
  await QaDefectComment.destroy({
    where: { id: Number(req.params.commentId) || 0, defect_id: Number(req.params.id) || 0 },
  });
  res.json({ ok: true });
}));

// Integracja z modułem Usterki (Issues)
router.post('/defects/:id/issue', handle(async (req, res) => {
  const d = await QaDefect.findByPk(req.params.id);
  if (!d) return res.status(404).json({ message: 'Nie znaleziono defektu.' });
  if (d.issue_id) {
    const existing = await Issue.findByPk(d.issue_id);
    if (existing) return res.status(400).json({ message: `Defekt jest już powiązany ze zgłoszeniem ${existing.issue_number || '#' + existing.id}.` });
  }
  const project = await QaProject.findByPk(d.qa_project_id);
  const b = req.body || {};
  const verMap = new Map((await QaSoftwareVersion.findAll({ where: { qa_project_id: d.qa_project_id }, raw: true })).map((v) => [v.id, v]));
  const vtxt = (id) => (id && verMap.get(id) ? `v${verMap.get(id).version_num}` : '—');
  const assignedTo = str(b.assigned_to) || null;
  let assignedUser = null;
  if (assignedTo) {
    assignedUser = await User.findOne({
      where: {
        [Op.or]: [
          { username: assignedTo },
          { full_name: assignedTo },
          { email: assignedTo },
        ],
      },
    });
  }

  const description = [
    `[QA] ${d.defect_type} #${d.defect_number} – projekt testów: ${project?.name || ''}`,
    `Przypadek testowy: ${d.test_case}`,
    `Wykryto na wersjach: PLC A ${vtxt(d.detected_a_id)} / PLC B ${vtxt(d.detected_b_id)} (${d.reported_date || '—'})`,
    '',
    d.description,
    d.comment ? `\nKomentarz: ${d.comment}` : '',
    str(b.note) ? `\nUwagi zgłaszającego: ${str(b.note)}` : '',
  ].filter((x) => x !== null).join('\n');

  const issue = await Issue.create({
    issue_number: await generateIssueNumber(),
    product_id: project?.product_id || null,
    description,
    reported_by: userName(req),
    assigned_to: assignedTo,
    assigned_to_id: assignedUser?.id || null,
    status: 'Nowe zgłoszenie',
    priority: str(b.priority) || (d.defect_type === 'Usterka' ? 'Wysoki' : 'Normalny'),
    marker: 'QA',
  });
  d.issue_id = issue.id;
  await d.save();

  if (assignedTo) {
    const subject = `Nowa usterka z testów QA: ${project?.name || ''} #${d.defect_number}`.trim();
    const text = [
      `Użytkownik ${userName(req)} przekazał defekt z przebiegu testów i przypisał go do Ciebie.`,
      '',
      `Projekt testów: ${project?.name || '—'}`,
      `Defekt: ${d.defect_type} #${d.defect_number} (${d.test_case})`,
      `Numer zgłoszenia: ${issue.issue_number}`,
      '',
      `Opis:`,
      String(d.description || 'Brak opisu'),
    ].join('\n');

    if (assignedUser) {
      sendNotification(assignedUser.id, 'tests', 'qa_issue_created', subject, text, '/issues')
        .catch((e) => logger.error('[QA] Błąd wysyłki powiadomienia: ' + e.message));
    } else {
      const email = assignedTo.includes('@') ? assignedTo : `${assignedTo}@etagliwice.pl`;
      sendDirectEmail(email, subject, text, null, '/issues', 'tests', assignedTo)
        .catch((e) => logger.error('[QA] Błąd wysyłki maila: ' + e.message));
    }
  }
  res.status(201).json(issue);
}));

router.delete('/defects/:id/issue', handle(async (req, res) => {
  const d = await QaDefect.findByPk(req.params.id);
  if (!d) return res.status(404).json({ message: 'Nie znaleziono defektu.' });
  d.issue_id = null;
  await d.save();
  res.json({ ok: true });
}));

// ===================== VERSIONS =====================
router.post('/projects/:projectId/versions', requireProject, handle(async (req, res) => {
  const b = req.body || {};
  const plc = b.plc;
  const vnum = str(b.version_num);
  const label = str(b.label) || (vnum ? `${vnum}_${plc}` : '');
  if (!QA_PLCS.includes(plc) || !vnum) return res.status(400).json({ message: 'PLC (PLCA/PLCB) i numer wersji są wymagane.' });
  const v = await QaSoftwareVersion.create({
    qa_project_id: req.qaProject.id, plc, software_name: str(b.software_name), version_num: vnum, label,
    build_date: str(b.build_date) || null, size_mb: str(b.size_mb) || null, changelog: str(b.changelog),
    software_iteration_id: nullableId(b.software_iteration_id),
    software_file_id: nullableId(b.software_file_id),
  });
  res.status(201).json(v);
}));

router.put('/versions/:id', handle(async (req, res) => {
  const v = await QaSoftwareVersion.findByPk(req.params.id);
  if (!v) return res.status(404).json({ message: 'Nie znaleziono wersji.' });
  const b = req.body || {};
  for (const f of ['software_name', 'version_num', 'label', 'changelog']) if (b[f] !== undefined) v[f] = str(b[f]);
  for (const f of ['build_date', 'size_mb']) if (b[f] !== undefined) v[f] = str(b[f]) || null;
  if (b.plc !== undefined && QA_PLCS.includes(b.plc)) v.plc = b.plc;
  if (b.is_hidden !== undefined) v.is_hidden = Boolean(b.is_hidden);
  if (!v.version_num) return res.status(400).json({ message: 'Numer wersji jest wymagany.' });
  if (!v.label) v.label = `${v.version_num}_${v.plc}`;
  await v.save();
  res.json(v);
}));

router.post('/projects/:projectId/versions/sync-software', requireProject, handle(async (req, res) => {
  const added = await autoSyncLinkedSoftwareFiles(req.qaProject);
  res.json({ ok: true, added });
}));

// Podsumowanie otwartych ticketów QA dla projektów w module Oprogramowanie
router.get('/software-projects/qa-summary', handle(async (req, res) => {
  const projects = await QaProject.findAll({
    where: {
      [Op.or]: [
        { software_project_a_id: { [Op.ne]: null } },
        { software_project_b_id: { [Op.ne]: null } },
      ],
    },
    attributes: ['id', 'software_project_a_id', 'software_project_b_id'],
    raw: true,
  });
  const projIds = projects.map((p) => p.id);
  const openDefects = projIds.length
    ? await QaDefect.findAll({
      where: { qa_project_id: projIds, status: { [Op.notIn]: QA_CLOSED_STATUSES } },
      attributes: ['qa_project_id', 'status'],
      raw: true,
    })
    : [];
  const countsByQaProj = new Map();
  for (const d of openDefects) {
    const cur = countsByQaProj.get(d.qa_project_id) || { open: 0, retest: 0 };
    cur.open += 1;
    if (d.status === 'Do retestu') cur.retest += 1;
    countsByQaProj.set(d.qa_project_id, cur);
  }
  const summary = {};
  for (const p of projects) {
    const c = countsByQaProj.get(p.id) || { open: 0, retest: 0 };
    for (const spId of new Set([p.software_project_a_id, p.software_project_b_id].filter(Boolean))) {
      if (!summary[spId]) summary[spId] = { open: 0, retest: 0 };
      summary[spId].open += c.open;
      summary[spId].retest += c.retest;
    }
  }
  res.json(summary);
}));

router.get('/software-projects/:id/qa-defects', handle(async (req, res) => {
  const spId = Number(req.params.id);
  const qaProjects = await QaProject.findAll({
    where: { [Op.or]: [{ software_project_a_id: spId }, { software_project_b_id: spId }] },
    raw: true,
  });
  if (!qaProjects.length) return res.json({ projects: [], defects: [] });
  const pMap = new Map(qaProjects.map((p) => [p.id, p]));
  const pIds = qaProjects.map((p) => p.id);
  const [defects, versions] = await Promise.all([
    QaDefect.findAll({ where: { qa_project_id: pIds }, order: [['updatedAt', 'DESC']], raw: true }),
    QaSoftwareVersion.findAll({ where: { qa_project_id: pIds }, raw: true }),
  ]);
  const defIds = defects.map((d) => d.id);
  const cRows = defIds.length
    ? await QaDefectComment.findAll({ where: { defect_id: defIds }, attributes: ['defect_id'], raw: true })
    : [];
  const cCounts = new Map();
  for (const cr of cRows) cCounts.set(cr.defect_id, (cCounts.get(cr.defect_id) || 0) + 1);
  const vMap = new Map(versions.map((v) => [v.id, v]));
  const vn = (id) => (id && vMap.get(id) ? vMap.get(id).version_num : null);
  res.json({
    projects: qaProjects.map((p) => ({ id: p.id, name: p.name })),
    defects: defects.map((d) => ({
      ...d,
      qa_project_name: pMap.get(d.qa_project_id)?.name || '',
      det_a_num: vn(d.detected_a_id),
      det_b_num: vn(d.detected_b_id),
      fix_a_num: vn(d.fixed_a_id),
      fix_b_num: vn(d.fixed_b_id),
      comment_count: cCounts.get(d.id) || 0,
    })),
  });
}));

router.post('/defects/:id/mark-retest', handle(async (req, res) => {
  const d = await QaDefect.findByPk(req.params.id);
  if (!d) return res.status(404).json({ message: 'Nie znaleziono defektu.' });
  const b = req.body || {};
  d.status = 'Do retestu';
  if (b.dev_note !== undefined) d.dev_note = str(b.dev_note);
  if (b.fixed_a_id !== undefined) d.fixed_a_id = nullableId(b.fixed_a_id);
  if (b.fixed_b_id !== undefined) d.fixed_b_id = nullableId(b.fixed_b_id);
  await d.save();

  const p = await QaProject.findByPk(d.qa_project_id);
  const tester = d.reporter || p?.default_reporter || '';
  if (tester) {
    await notifyUsersByName(tester, {
      title: `Ticket QA #${d.defect_number} gotowy do retestu`,
      message: `${userName(req)} oznaczył(a) zgłoszenie (${d.test_case}) jako naprawione.${d.dev_note ? ` Notatka: ${d.dev_note.slice(0, 100)}` : ''}`,
      actionType: 'qa_defect_retest',
      link: `/tests?tab=tickets&ticketId=${d.id}&projectId=${d.qa_project_id}`,
      excludeUserId: req.user?.id,
    });
  }
  res.json(d);
}));

router.delete('/versions/:id', handle(async (req, res) => {
  const v = await QaSoftwareVersion.findByPk(req.params.id);
  if (!v) return res.json({ ok: true });
  const id = v.id;
  for (const f of ['version_a_id', 'version_b_id']) await QaTestRun.update({ [f]: null }, { where: { [f]: id } });
  for (const f of ['detected_a_id', 'detected_b_id', 'fixed_a_id', 'fixed_b_id']) {
    await QaDefect.update({ [f]: null }, { where: { [f]: id } });
    await QaDefectHistory.update({ [f]: null }, { where: { [f]: id } });
  }
  for (const f of ['current_version_a_id', 'current_version_b_id']) await QaProject.update({ [f]: null }, { where: { [f]: id } });
  await v.destroy();
  res.json({ ok: true });
}));

// Integracja z modułem Software – pobieranie plików (SoftwareFile) i auto-detekcja PLC A / B
const detectPlcFromFilename = (name) => {
  const s = String(name || '');
  if (/\bPLC[\s_-]*A\b/i.test(s) || /_PLCA\b/i.test(s)) return 'PLCA';
  if (/\bPLC[\s_-]*B\b/i.test(s) || /_PLCB\b/i.test(s)) return 'PLCB';
  return '';
};

const fmtDateTimeSec = (d) => {
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
};

const resolveSoftwareFilePath = (fileRecord) => {
  if (!fileRecord?.file_path) return null;
  const raw = String(fileRecord.file_path).trim();
  const rel = raw.replace(/^\/+/, '').replace(/^api\//i, '').replace(/^uploads\//i, '');
  const candidates = [
    raw,
    path.resolve(UPLOADS_ROOT, rel),
    path.resolve(process.cwd(), 'uploads', rel),
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return findPhysicalFileForDbPath(raw, [SOFTWARE_UPLOADS_DIR]) || null;
};

router.get('/software-files', handle(async (req, res) => {
  const where = { is_deleted: { [Op.not]: true } };
  if (req.query.project_id) where.project_id = Number(req.query.project_id);
  const files = await SoftwareFile.findAll({
    where,
    include: [{ model: SoftwareProject, as: 'project', attributes: ['id', 'name'], required: false }],
    order: [['createdAt', 'DESC']],
  });
  res.json(files.map((f) => {
    const j = f.toJSON();
    return {
      id: j.id,
      project_id: j.project_id,
      project_name: j.project?.name || '',
      original_name: j.original_name,
      size: Number(j.size || 0),
      size_mb: j.size ? `${(Number(j.size) / 1048576).toFixed(1)} MB` : '',
      build_date: fmtDateTimeSec(j.createdAt),
      description: j.description || '',
      detected_plc: detectPlcFromFilename(j.original_name),
    };
  }));
}));

router.post('/projects/:projectId/versions/import-software-files', requireProject, handle(async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!items.length) return res.status(400).json({ message: 'Wybierz co najmniej jeden plik.' });
  const pid = req.qaProject.id;
  const existingVers = await QaSoftwareVersion.findAll({ where: { qa_project_id: pid }, raw: true });
  const existingFileIds = new Set(existingVers.map((v) => v.software_file_id).filter(Boolean));
  const maxByPlc = { PLCA: -1, PLCB: -1 };
  for (const v of existingVers) {
    const n = Number(v.version_num);
    if (!Number.isNaN(n) && maxByPlc[v.plc] !== undefined) maxByPlc[v.plc] = Math.max(maxByPlc[v.plc], n);
  }

  const fileIds = items.map((i) => nullableId(i.software_file_id)).filter(Boolean);
  const dbFiles = await SoftwareFile.findAll({
    where: { id: fileIds },
    include: [{ model: SoftwareProject, as: 'project', attributes: ['id', 'name'], required: false }],
  });
  const fileMap = new Map(dbFiles.map((f) => [f.id, f]));

  // Sort chronologically so version numbering matches build order
  const ordered = [...items].sort((a, b) => {
    const fa = fileMap.get(Number(a.software_file_id));
    const fb = fileMap.get(Number(b.software_file_id));
    return new Date(fa?.createdAt || 0) - new Date(fb?.createdAt || 0);
  });

  let added = 0;
  for (const item of ordered) {
    const fid = nullableId(item.software_file_id);
    const plc = QA_PLCS.includes(item.plc) ? item.plc : detectPlcFromFilename(fileMap.get(fid)?.original_name);
    if (!fid || !QA_PLCS.includes(plc) || existingFileIds.has(fid)) continue;
    const f = fileMap.get(fid);
    if (!f) continue;

    maxByPlc[plc] += 1;
    const vnum = str(item.version_num) || String(maxByPlc[plc]);
    const buildDate = fmtDateTimeSec(f.createdAt);
    const sizeMb = f.size ? `${(Number(f.size) / 1048576).toFixed(1)} MB` : null;
    const cleanName = String(f.original_name || '').replace(/\.[^.]+$/, '');
    await QaSoftwareVersion.create({
      qa_project_id: pid,
      plc,
      software_file_id: fid,
      software_name: cleanName || f.project?.name || '',
      version_num: vnum,
      label: `${vnum}_${plc} (${buildDate}${sizeMb ? ` · ${sizeMb}` : ''})`,
      build_date: buildDate,
      size_mb: sizeMb,
      changelog: str(item.changelog) || f.description || '',
    });
    existingFileIds.add(fid);
    added += 1;
  }
  res.json({ ok: true, added });
}));

router.get('/versions/:id/download', handle(async (req, res) => {
  const v = await QaSoftwareVersion.findByPk(req.params.id);
  if (!v || !v.software_file_id) return res.status(404).json({ message: 'Brak powiązanego pliku oprogramowania dla tej wersji.' });
  const sf = await SoftwareFile.findByPk(v.software_file_id);
  if (!sf) return res.status(404).json({ message: 'Nie znaleziono pliku w module Oprogramowanie.' });
  const phys = resolveSoftwareFilePath(sf);
  if (!phys || !fs.existsSync(phys)) return res.status(404).json({ message: 'Plik nie istnieje na dysku.' });
  const base = sf.original_name || path.basename(phys);
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(base)}`);
  fs.createReadStream(phys).pipe(res);
}));

// Integracja z modułem Software – lista iteracji projektu oprogramowania
router.get('/software-projects/:id/iterations', handle(async (req, res) => {
  const iterations = await SoftwareIteration.findAll({
    where: { project_id: req.params.id, is_deleted: { [Op.not]: true } },
    order: [['createdAt', 'ASC']],
    include: [{ model: SoftwareFile, as: 'files', attributes: ['id', 'original_name', 'size', 'is_deleted'], required: false }],
  });
  res.json(iterations);
}));

router.post('/projects/:projectId/versions/import-software', requireProject, handle(async (req, res) => {
  const b = req.body || {};
  const plc = b.plc;
  if (!QA_PLCS.includes(plc)) return res.status(400).json({ message: 'Wybierz PLC A lub PLC B.' });
  const spId = nullableId(b.software_project_id)
    || (plc === 'PLCA' ? req.qaProject.software_project_a_id : req.qaProject.software_project_b_id);
  if (!spId) return res.status(400).json({ message: 'Wybierz projekt z modułu Software.' });
  const sp = await SoftwareProject.findByPk(spId);
  if (!sp) return res.status(404).json({ message: 'Nie znaleziono projektu Software.' });

  const where = { project_id: spId, is_deleted: { [Op.not]: true } };
  if (Array.isArray(b.iteration_ids) && b.iteration_ids.length) where.id = b.iteration_ids.map(nullableId).filter(Boolean);
  const iterations = await SoftwareIteration.findAll({
    where, order: [['createdAt', 'ASC']],
    include: [{ model: SoftwareFile, as: 'files', attributes: ['size', 'is_deleted'], required: false }],
  });
  const existing = new Set((await QaSoftwareVersion.findAll({
    where: { qa_project_id: req.qaProject.id, plc, software_iteration_id: { [Op.ne]: null } }, attributes: ['software_iteration_id'], raw: true,
  })).map((v) => v.software_iteration_id));

  let added = 0;
  for (const it of iterations) {
    if (existing.has(it.id)) continue;
    const created = new Date(it.createdAt);
    const pad = (n) => String(n).padStart(2, '0');
    const buildDate = `${created.getFullYear()}-${pad(created.getMonth() + 1)}-${pad(created.getDate())} ${pad(created.getHours())}:${pad(created.getMinutes())}:${pad(created.getSeconds())}`;
    const bytes = (it.files || []).filter((f) => !f.is_deleted).reduce((s, f) => s + Number(f.size || 0), 0);
    const sizeMb = bytes ? `${(bytes / 1048576).toFixed(1)} MB` : null;
    await QaSoftwareVersion.create({
      qa_project_id: req.qaProject.id, plc, software_iteration_id: it.id,
      software_name: sp.name, version_num: str(it.version),
      label: `${str(it.version)}_${plc} (${buildDate}${sizeMb ? ` · ${sizeMb}` : ''})`,
      build_date: buildDate, size_mb: sizeMb, changelog: it.changelog || '',
    });
    added += 1;
  }
  res.json({ ok: true, added });
}));

// ===================== LOG SECTIONS =====================
router.post('/test-runs/:id/log-sections', handle(async (req, res) => {
  const run = await QaTestRun.findByPk(req.params.id);
  if (!run) return res.status(404).json({ message: 'Nie znaleziono uruchomienia.' });
  const mx = (await QaLogSection.max('sort_order', { where: { test_run_id: run.id } })) || 0;
  const s = await QaLogSection.create({ test_run_id: run.id, title: str(req.body?.title), sort_order: mx + 1 });
  res.status(201).json({ ...s.toJSON(), log_group: `sec_${s.id}` });
}));

router.put('/log-sections/:id', handle(async (req, res) => {
  const s = await QaLogSection.findByPk(req.params.id);
  if (!s) return res.status(404).json({ message: 'Nie znaleziono sekcji.' });
  s.title = str(req.body?.title);
  await s.save();
  await QaAttachment.update({ caption: s.title }, { where: { entity_type: 'test_run', entity_id: s.test_run_id, log_group: `sec_${s.id}` } });
  res.json({ ok: true });
}));

router.delete('/log-sections/:id', handle(async (req, res) => {
  const s = await QaLogSection.findByPk(req.params.id);
  if (!s) return res.json({ ok: true });
  await deleteAttachmentsWhere({ entity_type: 'test_run', entity_id: s.test_run_id, log_group: `sec_${s.id}` });
  await s.destroy();
  res.json({ ok: true });
}));

// ===================== ATTACHMENTS =====================
const resolveEntity = async (entityType, entityId) => {
  if (entityType === 'test_run') return QaTestRun.findByPk(entityId);
  if (entityType === 'defect') return QaDefect.findByPk(entityId);
  return null;
};

router.get('/attachments', handle(async (req, res) => {
  const { entity_type: et, entity_id: eid } = req.query;
  const rows = await QaAttachment.findAll({ where: { entity_type: et, entity_id: Number(eid) || 0 }, order: [['id', 'ASC']] });
  res.json(rows);
}));

router.post('/attachments', qaUpload.single('file'), handle(async (req, res) => {
  const f = req.file;
  const et = req.body?.entity_type;
  const eid = nullableId(req.body?.entity_id);
  const entity = (et && eid) ? await resolveEntity(et, eid) : null;
  if (!f || !entity) {
    if (f) removeFileSafe(f.path);
    return res.status(400).json({ message: 'Brak pliku lub celu załącznika.' });
  }
  const origName = sanitizeRelPath(req.body?.rel_path || fixLatin1(f.originalname || 'zrzut.png'));
  const ext = path.extname(origName).toLowerCase().slice(0, 20);
  const storedName = `${et}_${eid}_${crypto.randomBytes(5).toString('hex')}${ext}`;
  const qaProj = await loadProject(entity.qa_project_id);
  const destDir = syncQaProjectDir(qaProj || entity.qa_project_id, { create: true });
  const dest = path.join(destDir, storedName);
  fs.renameSync(f.path, dest);
  const att = await QaAttachment.create({
    qa_project_id: entity.qa_project_id, entity_type: et, entity_id: eid, filename: origName, stored_name: storedName,
    mime_type: f.mimetype || 'application/octet-stream', size_bytes: f.size || 0,
    caption: str(req.body?.caption), log_group: str(req.body?.log_group), uploaded_by: userName(req),
  });
  res.status(201).json(att);
}));

router.get('/attachments/download-zip', handle(async (req, res) => {
  const et = req.query.entity_type;
  const eid = Number(req.query.entity_id) || 0;
  const prefix = str(req.query.prefix).replace(/^\/+|\/+$/g, '');
  const logGroup = req.query.log_group;
  if (!['test_run', 'defect'].includes(et) || !eid) return res.status(400).json({ message: 'Nieprawidłowe parametry.' });
  let rows = await QaAttachment.findAll({ where: { entity_type: et, entity_id: eid }, order: [['filename', 'ASC'], ['id', 'ASC']], raw: true });
  if (logGroup !== undefined) rows = rows.filter((r) => (r.log_group || '') === logGroup);
  if (prefix) rows = rows.filter((r) => r.filename.startsWith(`${prefix}/`));
  rows = rows.filter((r) => fs.existsSync(attachmentPath(r)));
  if (!rows.length) return res.status(404).json({ message: 'Brak plików do pobrania.' });

  let label = `logi_${et}_${eid}`;
  if (prefix) label = sanitizeSegment(prefix.split('/').pop()) || label;
  else if (logGroup && rows[0].caption) label = sanitizeSegment(rows[0].caption) || label;
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(label)}.zip`);

  const archive = new ZipArchive({ zlib: { level: 6 } });
  archive.on('error', (err) => { logger.error('[QA zip] ' + err.message); res.end(); });
  archive.pipe(res);
  const used = new Set();
  for (const r of rows) {
    let arc = prefix ? r.filename.slice(prefix.length + 1) : r.filename;
    if (used.has(arc)) {
      const e = path.extname(arc);
      arc = `${arc.slice(0, arc.length - e.length)}_${r.id}${e}`;
    }
    used.add(arc);
    archive.file(attachmentPath(r), { name: arc });
  }
  await archive.finalize();
}));

router.put('/attachments/group', handle(async (req, res) => {
  const { entity_type: et, entity_id: eid } = req.body || {};
  if (!['test_run', 'defect'].includes(et) || !eid) return res.status(400).json({ message: 'Nieprawidłowe parametry.' });
  await QaAttachment.update({ caption: str(req.body.caption) }, { where: { entity_type: et, entity_id: Number(eid), log_group: str(req.body.log_group) } });
  res.json({ ok: true });
}));

router.delete('/attachments/group', handle(async (req, res) => {
  const { entity_type: et, entity_id: eid } = req.body || {};
  if (!['test_run', 'defect'].includes(et) || !eid) return res.status(400).json({ message: 'Nieprawidłowe parametry.' });
  const deleted = await deleteAttachmentsWhere({ entity_type: et, entity_id: Number(eid), log_group: str(req.body.log_group) });
  res.json({ ok: true, deleted });
}));

router.put('/attachments/folder', handle(async (req, res) => {
  const { entity_type: et, entity_id: eid, log_group: lg } = req.body || {};
  const prefix = str(req.body?.prefix).replace(/^\/+|\/+$/g, '');
  const newName = sanitizeSegment(req.body?.new_name);
  if (!['test_run', 'defect'].includes(et) || !eid || !prefix || !newName) return res.status(400).json({ message: 'Podaj poprawną nową nazwę folderu.' });
  const newPrefix = [...prefix.split('/').slice(0, -1), newName].join('/');
  if (newPrefix === prefix) return res.json({ ok: true, updated: 0 });
  const rows = await QaAttachment.findAll({ where: { entity_type: et, entity_id: Number(eid) } });
  let updated = 0;
  for (const r of rows) {
    if (lg !== undefined && lg !== null && (r.log_group || '') !== lg) continue;
    if (r.filename.startsWith(`${prefix}/`)) {
      r.filename = newPrefix + r.filename.slice(prefix.length);
      await r.save();
      updated += 1;
    }
  }
  res.json({ ok: true, updated, prefix: newPrefix });
}));

router.delete('/attachments/folder', handle(async (req, res) => {
  const { entity_type: et, entity_id: eid, log_group: lg } = req.body || {};
  const prefix = str(req.body?.prefix).replace(/^\/+|\/+$/g, '');
  if (!['test_run', 'defect'].includes(et) || !eid || !prefix) return res.status(400).json({ message: 'Nieprawidłowe parametry.' });
  const rows = await QaAttachment.findAll({ where: { entity_type: et, entity_id: Number(eid) } });
  let deleted = 0;
  for (const r of rows) {
    if (lg !== undefined && lg !== null && (r.log_group || '') !== lg) continue;
    if (r.filename.startsWith(`${prefix}/`)) {
      removeFileSafe(attachmentPath(r));
      await r.destroy();
      deleted += 1;
    }
  }
  res.json({ ok: true, deleted });
}));

router.get('/attachments/:id/file', handle(async (req, res) => {
  const att = await QaAttachment.findByPk(req.params.id);
  if (!att) return res.status(404).json({ message: 'Nie znaleziono załącznika.' });
  const p = attachmentPath(att);
  if (!fs.existsSync(p)) return res.status(404).json({ message: 'Plik nie istnieje na dysku.' });
  const base = path.basename(att.filename);
  const inline = req.query.download !== '1' && /^image\//.test(att.mime_type || '') && !/svg/.test(att.mime_type || '');
  res.setHeader('Content-Type', inline ? att.mime_type : 'application/octet-stream');
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(base)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  fs.createReadStream(p).pipe(res);
}));

router.put('/attachments/:id', handle(async (req, res) => {
  const att = await QaAttachment.findByPk(req.params.id);
  if (!att) return res.status(404).json({ message: 'Nie znaleziono załącznika.' });
  const b = req.body || {};
  if (b.name !== undefined) {
    const base = sanitizeSegment(b.name);
    if (!base) return res.status(400).json({ message: 'Podaj poprawną nazwę pliku.' });
    const parts = att.filename.split('/').filter(Boolean);
    att.filename = parts.length > 1 ? [...parts.slice(0, -1), base].join('/') : base;
  }
  if (b.caption !== undefined) att.caption = str(b.caption);
  await att.save();
  res.json(att);
}));

router.delete('/attachments/:id', handle(async (req, res) => {
  await deleteAttachmentsWhere({ id: Number(req.params.id) || 0 });
  res.json({ ok: true });
}));

// ===================== REPORT (.docx) =====================
router.post('/projects/:projectId/report/preview', requireProject, handle(async (req, res) => {
  res.json(await buildPreviewData(req.qaProject.id, req.body?.options || req.body || {}));
}));

router.post('/projects/:projectId/report/docx', requireProject, handle(async (req, res) => {
  const buf = await generateCombinedDocx(req.qaProject.id, req.body?.options || req.body || {});
  const proj = (req.qaProject.project_name || req.qaProject.name || 'Projekt').replace(/\s+/g, '_');
  const fname = `Raport_Testow_${proj}_${today()}.docx`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fname)}`);
  res.send(buf);
}));

export default router;
