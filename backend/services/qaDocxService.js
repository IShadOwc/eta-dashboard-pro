/**
 * Generator raportu Word (.docx) oraz danych do podglądu na żywo
 * dla modułu QA (port report_docx.py w stylistyce ETA Gliwice).
 *
 * Zero dodatkowych zależności (wykorzystuje istniejący 'archiver' -> ZipArchive),
 * dzięki czemu nie wymaga uruchamiania `npm install` na serwerze.
 */
import fs from 'fs';
import path from 'path';
import { PassThrough } from 'stream';
import { fileURLToPath } from 'url';
import { ZipArchive } from 'archiver';
import {
  QaProject, QaDefectHistory, QaAttachment, QaDefinition, QA_CLOSED_STATUSES,
} from '../models/QaModels.js';
import { loadProjectData, runQaAudit } from './qaAuditService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const QA_UPLOADS_DIR = path.resolve(__dirname, '../uploads/qa_tests');

const ETA_GREEN = '385723';
const BORDER_HEX = '404040';
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.bmp']);

const isClosed = (st) => QA_CLOSED_STATUSES.includes(st);

const RESULT_COLORS = {
  Pozytywny: { bg: 'E2EFDA', fg: '274E13' },
  Negatywny: { bg: 'FCE4D6', fg: '9C0006' },
  'Ponowić': { bg: 'FFF2CC', fg: '7F6000' },
  'W trakcie': { bg: 'D9E1F2', fg: '1F4E78' },
  'Nie wykonano': { bg: 'EDEDED', fg: '595959' },
};

const STATUS_COLORS = {
  Nowy: { bg: 'FCE4D6', fg: '9C0006' },
  Przydzielony: { bg: 'FFF2CC', fg: '7F6000' },
  'W naprawie': { bg: 'FDE8D8', fg: '9A3412' },
  'Do retestu': { bg: 'EDE9FE', fg: '5B21B6' },
  'Zamknięty': { bg: 'E2EFDA', fg: '274E13' },
  'Zamknięty (z uwagą)': { bg: 'E8F0FE', fg: '1F4E78' },
};

const buildRequirementsCoverage = (cases, latestByTc, verMap) => {
  const reqMap = new Map();
  for (const c of cases) {
    const raw = String(c.requirement || '').trim();
    if (!raw) continue;
    const reqs = raw.split(/[,;]+/).map((s) => s.trim()).filter(Boolean);
    for (const r of reqs) {
      if (!reqMap.has(r)) reqMap.set(r, []);
      reqMap.get(r).push(c.code);
    }
  }
  const rows = [];
  for (const [req, codes] of reqMap.entries()) {
    const results = [];
    const versionsSet = new Set();
    for (const code of codes) {
      const last = latestByTc.get(code);
      if (!last) {
        results.push('Nie wykonano');
      } else {
        results.push(last.result);
        const va = last.version_a_id ? verMap.get(last.version_a_id) : null;
        const vb = last.version_b_id ? verMap.get(last.version_b_id) : null;
        versionsSet.add(`A:v${va ? va.version_num : '-'} / B:v${vb ? vb.version_num : '-'}`);
      }
    }
    let status = 'Nie wykonano';
    if (results.includes('Negatywny')) status = 'Negatywny';
    else if (results.includes('Ponowić')) status = 'Ponowić';
    else if (results.includes('W trakcie')) status = 'W trakcie';
    else if (results.every((r) => r === 'Pozytywny') && results.length) status = 'Pozytywny';
    else if (results.some((r) => r === 'Pozytywny')) status = 'W trakcie';

    rows.push({
      requirement: req,
      test_cases: codes.join(', '),
      status,
      versions: versionsSet.size ? [...versionsSet].join('; ') : '-',
    });
  }
  return rows;
};

const prepareReportContext = async (projectId) => {
  const project = await QaProject.findByPk(projectId, { raw: true });
  if (!project) throw new Error('Nie znaleziono projektu QA.');

  const data = await loadProjectData(projectId);
  const { versions, cases, runs, defects, links } = data;
  const verMap = new Map(versions.map((v) => [v.id, v]));

  const defectIds = defects.map((d) => d.id);
  const [historyRows, attachments, definitions] = await Promise.all([
    defectIds.length
      ? QaDefectHistory.findAll({ where: { defect_id: defectIds }, order: [['defect_id', 'ASC'], ['iteration', 'ASC']], raw: true })
      : [],
    QaAttachment.findAll({ where: { qa_project_id: projectId }, order: [['entity_type', 'ASC'], ['entity_id', 'ASC'], ['id', 'ASC']], raw: true }),
    QaDefinition.findAll({ where: { qa_project_id: projectId }, order: [['abbr', 'ASC']], raw: true }),
  ]);

  const sortedRuns = [...runs].sort((a, b) => ((a.case_group_id || a.id) - (b.case_group_id || b.id)) || (a.id - b.id));
  const defMap = new Map(defects.map((d) => [d.id, d]));
  const runLinks = new Map();
  for (const l of links) {
    const d = defMap.get(l.defect_id);
    if (!d) continue;
    if (!runLinks.has(l.test_run_id)) runLinks.set(l.test_run_id, []);
    runLinks.get(l.test_run_id).push(d);
  }
  for (const list of runLinks.values()) list.sort((a, b) => a.defect_number - b.defect_number);

  const latestByTc = new Map();
  const runCountByTc = new Map();
  for (const r of sortedRuns) {
    latestByTc.set(r.test_case, r);
    runCountByTc.set(r.test_case, (runCountByTc.get(r.test_case) || 0) + 1);
  }

  const historyMap = new Map();
  for (const h of historyRows) {
    if (!historyMap.has(h.defect_id)) historyMap.set(h.defect_id, []);
    historyMap.get(h.defect_id).push(h);
  }

  return {
    project, data, versions, verMap, cases, runs: sortedRuns, defects,
    runLinks, latestByTc, runCountByTc, historyMap, attachments, definitions,
  };
};

// ==============================================================================
// LIVE PREVIEW DATA BUILDER
// ==============================================================================
export const buildPreviewData = async (projectId, options = {}) => {
  const ctx = await prepareReportContext(projectId);
  const { data, versions, verMap, cases, runs, defects, runLinks, latestByTc, runCountByTc } = ctx;

  const sections = [];
  let tblNum = 1;
  const addTable = (title, caption, headers, rows, badgeCol = null) => {
    sections.push({ title, caption: `Tabela ${tblNum} ${caption}`, headers, rows, badge_col: badgeCol });
    tblNum += 1;
  };

  const opt = (k, def = true) => (options[k] !== undefined ? Boolean(options[k]) : def);
  const vNum = (id) => (id && verMap.get(id) ? `v${verMap.get(id).version_num}` : '-');

  if (opt('include_runs_summary', true)) {
    const allCodes = [...new Set([...cases.map((c) => c.code), ...latestByTc.keys()])];
    const totalCases = allCodes.length;
    const executed = allCodes.filter((c) => latestByTc.has(c)).length;
    const latest = [...latestByTc.values()];
    const cnt = (res) => latest.filter((r) => r.result === res).length;
    addTable(
      'Podsumowanie przebiegu testów',
      'Podsumowanie wyników przebiegu testów',
      ['Przypadki', 'Pokrycie', 'Pozytywne', 'Neg. / Ponowić / W tr.'],
      [[`${totalCases} (${runs.length} prób)`, `${executed}/${totalCases}`, String(cnt('Pozytywny')), `${cnt('Negatywny')} / ${cnt('Ponowić')} / ${cnt('W trakcie')}`]],
    );
  }

  if (opt('include_requirements', true)) {
    const cov = buildRequirementsCoverage(cases, latestByTc, verMap);
    if (cov.length) {
      const pos = cov.filter((r) => r.status === 'Pozytywny').length;
      addTable(
        `Pokrycie wymagań (${pos}/${cov.length} pozytywnych)`,
        'Macierz pokrycia wymagań przypadkami testowymi',
        ['Lp.', 'Wymaganie', 'Przypadek testowy', 'Status pokrycia', 'Wersja (PLC A / B)'],
        cov.map((r, i) => [String(i + 1), r.requirement, r.test_cases, r.status, r.versions]),
        3,
      );
    }
  }

  if (opt('include_catalog', true) && cases.length) {
    const catRows = cases.map((tc, i) => {
      const last = latestByTc.get(tc.code);
      const resTxt = last ? last.result : 'Nie wykonano';
      const desc = [tc.title, tc.requirement].filter(Boolean).join(' / ') || '-';
      const meta = last ? `A: ${vNum(last.version_a_id)} / B: ${vNum(last.version_b_id)} (${last.execution_date || '-'})` : '-';
      return [String(i + 1), tc.code, desc, String(runCountByTc.get(tc.code) || 0), resTxt, meta];
    });
    addTable(
      'Zestawienie przypadków testowych',
      'Zestawienie statusów przypadków testowych',
      ['Lp.', 'Przypadek', 'Opis / Wymaganie', 'Próby', 'Ostatni wynik', 'Wersja (A/B) i data'],
      catRows,
      4,
    );
  }

  if (opt('include_runs', true)) {
    const displayRuns = opt('only_latest_runs', false) ? [...latestByTc.values()] : runs;
    const runRows = displayRuns.map((r, i) => {
      const linked = runLinks.get(r.id) || [];
      const ust = linked.filter((x) => x.defect_type === 'Usterka').map((x) => x.defect_number).join(', ') || '-';
      const spo = linked.filter((x) => x.defect_type === 'Spostrzeżenie').map((x) => x.defect_number).join(', ') || '-';
      return [String(i + 1), r.test_case, vNum(r.version_a_id), vNum(r.version_b_id), r.result, r.execution_date || '-', ust, spo];
    });
    addTable(
      `Przebieg testów (${runRows.length} wierszy)`,
      'Szczegółowy przebieg testów',
      ['Lp.', 'Przypadek', 'PLC A', 'PLC B', 'Wynik', 'Data', 'Usterki [ID]', 'Spostrzeżenia [ID]'],
      runRows,
      4,
    );
  }

  if (opt('include_defects_summary', true)) {
    const ustOpen = defects.filter((d) => d.defect_type === 'Usterka' && !isClosed(d.status)).length;
    const ustClosed = defects.filter((d) => d.defect_type === 'Usterka' && isClosed(d.status)).length;
    const spoOpen = defects.filter((d) => d.defect_type === 'Spostrzeżenie' && !isClosed(d.status)).length;
    const spoClosed = defects.filter((d) => d.defect_type === 'Spostrzeżenie' && isClosed(d.status)).length;
    addTable(
      'Podsumowanie rejestru defektów',
      'Podsumowanie rejestru defektów i spostrzeżeń',
      ['Wszystkie', 'Usterki otwarte', 'Usterki zamknięte', 'Spostrz. otwarte', 'Spostrz. zamknięte'],
      [[String(defects.length), String(ustOpen), String(ustClosed), String(spoOpen), String(spoClosed)]],
    );
  }

  if (opt('include_defects', true)) {
    const filtered = opt('only_open_defects', false) ? defects.filter((d) => !isClosed(d.status)) : defects;
    const defRows = filtered.map((d) => {
      const detStr = `A:${vNum(d.detected_a_id)} B:${vNum(d.detected_b_id)} (${d.reported_date || '-'})`;
      const hasClose = isClosed(d.status) || d.closed_date || d.fixed_a_id || d.fixed_b_id;
      const fixStr = hasClose ? `A:${vNum(d.fixed_a_id)} B:${vNum(d.fixed_b_id)} (${d.closed_date || '-'})` : '-';
      const descTxt = d.description + (d.comment ? `\nKomentarz: ${d.comment}` : '');
      return [`#${d.defect_number}`, d.test_case, d.defect_type, d.status, d.assignee || '-', detStr, fixStr, descTxt];
    });
    addTable(
      `Rejestr defektów i spostrzeżeń (${filtered.length})`,
      'Rejestr defektów i spostrzeżeń',
      ['Nr', 'Przyp.', 'Typ', 'Status', 'Osoba', 'Wykryto', 'Zamknięto', 'Opis błędu / Komentarz'],
      defRows,
      3,
    );
  }

  if (opt('include_changelog', true)) {
    for (const [plcCode, plcTitle] of [['PLCA', 'Sterownik PLC A'], ['PLCB', 'Sterownik PLC B']]) {
      const vers = versions
        .filter((v) => v.plc === plcCode && !v.is_hidden)
        .sort((a, b) => ((Number(a.version_num) || 0) - (Number(b.version_num) || 0)) || String(a.label).localeCompare(String(b.label)));
      addTable(
        `Changelog – ${plcTitle}`,
        `Changelog oprogramowania – ${plcTitle}`,
        ['Nazwa oprogramowania', 'Wersja', 'Data', 'Rozmiar', 'Opis zmian'],
        vers.map((v) => [v.software_name || v.label, `v${v.version_num}`, v.build_date || '-', v.size_mb || '-', v.changelog || '-']),
      );
    }
  }

  if (opt('include_audit', false)) {
    const issues = await runQaAudit(projectId, data);
    addTable(
      `Audyt spójności danych (${issues.length})`,
      'Audyt spójności danych',
      ['Poziom', 'Kategoria', 'Element', 'Opis problemu'],
      issues.map((i) => [i.severity === 'error' ? 'BŁĄD' : 'OSTRZEŻENIE', i.category, i.label, i.message]),
    );
  }

  return { sections, table_count: sections.length };
};

// ==============================================================================
// ZERO-DEPENDENCY OOXML (.docx) BUILDER USING ARCHIVER
// ==============================================================================
const escXml = (s) => String(s ?? '')
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const xmlPara = (text, {
  align = 'left', before = 40, after = 40, size = 20, bold = false, italic = false, color = ETA_GREEN, style = null, keepNext = false,
} = {}) => {
  const pStyle = style ? `<w:pStyle w:val="${style}"/>` : '';
  const jc = align !== 'left' ? `<w:jc w:val="${align}"/>` : '';
  const kn = keepNext ? '<w:keepNext/>' : '';
  const rPr = `<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>${bold ? '<w:b/>' : ''}${italic ? '<w:i/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr>`;
  return `<w:p><w:pPr>${pStyle}${kn}${jc}<w:spacing w:before="${before}" w:after="${after}"/></w:pPr><w:r>${rPr}<w:t xml:space="preserve">${escXml(text)}</w:t></w:r></w:p>`;
};

const xmlHeading = (text, level = 1) => xmlPara(text, {
  style: level === 1 ? 'Heading1' : 'Heading2',
  keepNext: true,
  before: level === 1 ? 240 : 140,
  after: 80,
  size: level === 1 ? 26 : 22,
  bold: level === 1,
  color: ETA_GREEN,
});

const xmlCaption = (kind, num, title) => {
  const rPr = `<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:i/><w:color w:val="${ETA_GREEN}"/><w:sz w:val="17"/><w:szCs w:val="17"/></w:rPr>`;
  return `<w:p><w:pPr><w:pStyle w:val="Caption"/><w:jc w:val="center"/><w:spacing w:before="60" w:after="180"/></w:pPr>`
    + `<w:r>${rPr}<w:t xml:space="preserve">${escXml(kind)} </w:t></w:r>`
    + `<w:r><w:fldChar w:fldCharType="begin"/></w:r>`
    + `<w:r><w:instrText xml:space="preserve"> SEQ ${escXml(kind)} \\* ARABIC </w:instrText></w:r>`
    + `<w:r><w:fldChar w:fldCharType="separate"/></w:r>`
    + `<w:r>${rPr}<w:t>${num}</w:t></w:r>`
    + `<w:r><w:fldChar w:fldCharType="end"/></w:r>`
    + `<w:r>${rPr}<w:t xml:space="preserve"> ${escXml(title)}</w:t></w:r></w:p>`;
};

const xmlTocField = (title, instr, previewLines) => {
  const heading = xmlPara(title, { before: 200, after: 100, size: 26, bold: true, color: ETA_GREEN, keepNext: true });
  const rPr = `<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:color w:val="${ETA_GREEN}"/><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr>`;
  const first = `<w:p><w:pPr><w:spacing w:before="30" w:after="30"/></w:pPr>`
    + `<w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r>`
    + `<w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r>`
    + `<w:r><w:fldChar w:fldCharType="separate"/></w:r>`
    + `<w:r>${rPr}<w:t xml:space="preserve">${escXml(previewLines[0] || '')}</w:t></w:r></w:p>`;
  const middle = previewLines.slice(1).map((line) => xmlPara(line, {
    before: 25, after: 25, size: 19, color: ETA_GREEN,
  })).join('');
  const end = '<w:p><w:pPr><w:spacing w:before="0" w:after="120"/></w:pPr><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>';
  return heading + first + middle + end;
};

const xmlPageBreak = () => '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';

const xmlCell = (text, {
  bold = false, size = 16, color = ETA_GREEN, align = 'left', bg = null, widthPct = null,
} = {}) => {
  const tcW = widthPct ? `<w:tcW w:w="${Math.round(widthPct * 50)}" w:type="pct"/>` : '<w:tcW w:w="0" w:type="auto"/>';
  const shd = bg ? `<w:shd w:val="clear" w:color="auto" w:fill="${bg}"/>` : '';
  const lines = String(text ?? '-').split('\n');
  const paras = lines.map((line) => xmlPara(line, { align, before: 20, after: 20, size, bold, color })).join('');
  return `<w:tc><w:tcPr>${tcW}${shd}<w:vAlign w:val="center"/><w:tcMar><w:top w:w="55" w:type="dxa"/><w:bottom w:w="55" w:type="dxa"/><w:left w:w="85" w:type="dxa"/><w:right w:w="85" w:type="dxa"/></w:tcMar></w:tcPr>${paras}</w:tc>`;
};

const xmlTable = (headers, rows, {
  colWidths = null, badgeCol = null, badgePalette = RESULT_COLORS, centerCols = new Set(),
} = {}) => {
  const borders = `<w:tblBorders>${['top', 'bottom', 'left', 'right', 'insideH', 'insideV']
    .map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="${BORDER_HEX}"/>`).join('')}</w:tblBorders>`;
  const hdrCells = headers.map((h, i) => xmlCell(h, {
    bold: true, size: 17, bg: 'F2F5EF', align: 'center', widthPct: colWidths ? colWidths[i] : null,
  })).join('');
  const hdrRow = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${hdrCells}</w:tr>`;
  const bodyRows = rows.map((r) => {
    const cells = r.map((val, ci) => {
      const txt = String(val ?? '-');
      if (ci === badgeCol) {
        const key = Object.keys(badgePalette).find((k) => txt.includes(k));
        const st = key ? badgePalette[key] : null;
        return xmlCell(txt, {
          bold: true, size: 16, color: st ? st.fg : ETA_GREEN, bg: st ? st.bg : null,
          align: 'center', widthPct: colWidths ? colWidths[ci] : null,
        });
      }
      return xmlCell(txt, {
        bold: ci === 0, size: 16, align: centerCols.has(ci) ? 'center' : 'left',
        widthPct: colWidths ? colWidths[ci] : null,
      });
    }).join('');
    const totalLen = r.reduce((s, v) => s + String(v ?? '').length, 0);
    const cantSplit = totalLen < 1400 ? '<w:trPr><w:cantSplit/></w:trPr>' : '';
    return `<w:tr>${cantSplit}${cells}</w:tr>`;
  }).join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:jc w:val="center"/>${borders}</w:tblPr>${hdrRow}${bodyRows}</w:tbl>`;
};

const xmlImagePara = (rId, docPrId, cx = 4800000, cy = 3000000) => `
<w:p>
  <w:pPr><w:jc w:val="center"/><w:spacing w:before="120" w:after="40"/></w:pPr>
  <w:r>
    <w:drawing>
      <wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
        <wp:extent cx="${cx}" cy="${cy}"/>
        <wp:docPr id="${docPrId}" name="Picture ${docPrId}"/>
        <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
          <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:nvPicPr><pic:cNvPr id="${docPrId}" name="img_${docPrId}"/><pic:cNvPicPr/></pic:nvPicPr>
              <pic:blipFill><a:blip r:embed="${rId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
              <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
            </pic:pic>
          </a:graphicData>
        </a:graphic>
      </wp:inline>
    </w:drawing>
  </w:r>
</w:p>`;

const zipFilesToBuffer = (entries) => new Promise((resolve, reject) => {
  const chunks = [];
  const pass = new PassThrough();
  pass.on('data', (c) => chunks.push(c));
  pass.on('end', () => resolve(Buffer.concat(chunks)));
  pass.on('error', reject);

  const archive = new ZipArchive({ zlib: { level: 6 } });
  archive.on('error', reject);
  archive.pipe(pass);
  for (const { name, data } of entries) {
    archive.append(data, { name });
  }
  archive.finalize();
});

export const generateCombinedDocx = async (projectId, options = {}) => {
  const ctx = await prepareReportContext(projectId);
  const {
    project, data, versions, verMap, cases, runs, defects,
    runLinks, latestByTc, runCountByTc, historyMap, attachments, definitions,
  } = ctx;

  const opt = (k, def = true) => (options[k] !== undefined ? Boolean(options[k]) : def);
  const vNum = (id) => (id && verMap.get(id) ? `v${verMap.get(id).version_num}` : '-');
  const vLabel = (id) => (id && verMap.get(id) ? verMap.get(id).label : '-');

  const coverBody = [];
  const mainBody = [];
  const tocHeadings = [];
  const tocTables = [];
  const mediaEntries = [];
  const docRels = [];
  let tblNum = 1;
  let figNum = 1;
  let relIdx = 1;
  let secNum = 0;

  const pushHeading = (target, text, level = 1) => {
    let label = text;
    if (level === 1 && target === mainBody) {
      secNum += 1;
      label = `${secNum}. ${text}`;
    }
    tocHeadings.push(level === 1 ? label : `    ${label}`);
    target.push(xmlHeading(label, level));
  };

  const pushCaption = (target, kind, title) => {
    const n = kind === 'Tabela' ? tblNum++ : figNum++;
    if (kind === 'Tabela') tocTables.push(`Tabela ${n} ${title}`);
    target.push(xmlCaption(kind, n, title));
  };

  // --- STRONA TYTUŁOWA ---
  const todayStr = new Date().toISOString().slice(0, 10);
  if (project.classification) {
    coverBody.push(xmlPara(project.classification.toUpperCase(), { align: 'right', after: 300, size: 20, bold: true, color: '888888' }));
  }
  coverBody.push(xmlPara(project.project_system_name || project.project_name || project.name, { align: 'center', before: 800, after: 120, size: 40, bold: true }));
  if (project.system_subtitle) {
    for (const line of String(project.system_subtitle).split('\n')) {
      coverBody.push(xmlPara(line, { align: 'center', before: 20, after: 60, size: 24 }));
    }
  }
  coverBody.push(xmlPara(`${project.project_name || project.name} – Raport Testów Oprogramowania PLC`, { align: 'center', before: 400, after: 120, size: 32, bold: true }));
  coverBody.push(xmlPara(`${project.document_number || ''} ${project.doc_version ? `(${project.doc_version})` : ''}   •   Data wygenerowania: ${todayStr}`.trim(), { align: 'center', after: 500, size: 20, color: '555555' }));

  coverBody.push(xmlTable(['Pole', 'Wartość'], [
    ['Projekt / Iteracja', project.name || '-'],
    ['Numer dokumentu', project.document_number || '-'],
    ['Wersja dokumentu', project.doc_version || '-'],
    ['Klasyfikacja', project.classification || '-'],
    ['Opracował / Właściciel', project.default_reporter || '-'],
    ['Zweryfikował', project.doc_reviewer || '-'],
    ['Zatwierdził', project.doc_approver || '-'],
    ['Specyfikacja testów', project.default_spec || '-'],
    ['Dokument powiązany', project.related_report || '-'],
  ], { colWidths: [32, 68] }));
  pushCaption(coverBody, 'Tabela', 'Metryka dokumentu');

  const distLines = String(project.distribution_list || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (distLines.length) {
    pushHeading(coverBody, 'Lista dystrybucji', 2);
    coverBody.push(xmlTable(['Odbiorca', 'Typ'], distLines.map((l) => {
      const [who, kind] = l.split('|').map((s) => s.trim());
      return [who || '-', kind || 'Wewnętrzny'];
    }), { colWidths: [65, 35] }));
    pushCaption(coverBody, 'Tabela', 'Lista dystrybucji');
  }

  if (definitions.length) {
    pushHeading(coverBody, 'Definicje i skróty', 2);
    coverBody.push(xmlTable(['Skrót', 'Objaśnienie'], definitions.map((d) => [d.abbr, d.explanation]), { colWidths: [22, 78] }));
    pushCaption(coverBody, 'Tabela', 'Wykaz skrótów i definicji');
  }

  // --- PRZEBIEG I POKRYCIE ---
  if (opt('include_runs_summary', true)) {
    pushHeading(mainBody, 'Podsumowanie przebiegu testów', 1);
    const allCodes = [...new Set([...cases.map((c) => c.code), ...latestByTc.keys()])];
    const totalCases = allCodes.length;
    const executed = allCodes.filter((c) => latestByTc.has(c)).length;
    const latest = [...latestByTc.values()];
    const cnt = (res) => latest.filter((r) => r.result === res).length;
    mainBody.push(xmlTable(
      ['Przypadki', 'Pokrycie', 'Pozytywne', 'Negatywne / Ponowić / W trakcie'],
      [[`${totalCases} (${runs.length} prób)`, `${executed}/${totalCases}`, String(cnt('Pozytywny')), `${cnt('Negatywny')} / ${cnt('Ponowić')} / ${cnt('W trakcie')}`]],
      { centerCols: new Set([0, 1, 2, 3]) },
    ));
    pushCaption(mainBody, 'Tabela', 'Podsumowanie wyników przebiegu testów');
  }

  if (opt('include_requirements', true)) {
    const cov = buildRequirementsCoverage(cases, latestByTc, verMap);
    if (cov.length) {
      const pos = cov.filter((r) => r.status === 'Pozytywny').length;
      pushHeading(mainBody, `Macierz pokrycia wymagań (${pos}/${cov.length} pozytywnych)`, 1);
      mainBody.push(xmlTable(
        ['Lp.', 'Wymaganie', 'Przypadek testowy', 'Status pokrycia', 'Wersja (PLC A / B)'],
        cov.map((r, i) => [String(i + 1), r.requirement, r.test_cases, r.status, r.versions]),
        { colWidths: [7, 25, 22, 18, 28], badgeCol: 3, badgePalette: RESULT_COLORS, centerCols: new Set([0, 3]) },
      ));
      pushCaption(mainBody, 'Tabela', 'Macierz pokrycia wymagań przypadkami testowymi');
    }
  }

  if (opt('include_catalog', true) && cases.length) {
    pushHeading(mainBody, 'Zestawienie przypadków testowych', 1);
    const catRows = cases.map((tc, i) => {
      const last = latestByTc.get(tc.code);
      const resTxt = last ? last.result : 'Nie wykonano';
      const desc = [tc.title, tc.requirement].filter(Boolean).join(' / ') || '-';
      const meta = last ? `A: ${vNum(last.version_a_id)} / B: ${vNum(last.version_b_id)} (${last.execution_date || '-'})` : '-';
      return [String(i + 1), tc.code, desc, String(runCountByTc.get(tc.code) || 0), resTxt, meta];
    });
    mainBody.push(xmlTable(
      ['Lp.', 'Przypadek', 'Opis / Wymaganie', 'Próby', 'Ostatni wynik', 'Wersja (A/B) i data'],
      catRows,
      { colWidths: [6, 13, 33, 8, 16, 24], badgeCol: 4, badgePalette: RESULT_COLORS, centerCols: new Set([0, 1, 3, 4]) },
    ));
    pushCaption(mainBody, 'Tabela', 'Zestawienie statusów przypadków testowych');
  }

  if (opt('include_runs', true)) {
    const displayRuns = opt('only_latest_runs', false) ? [...latestByTc.values()] : runs;
    pushHeading(mainBody, `Przebieg testów (${displayRuns.length})`, 1);
    const runRows = displayRuns.map((r, i) => {
      const linked = runLinks.get(r.id) || [];
      const ust = linked.filter((x) => x.defect_type === 'Usterka').map((x) => `#${x.defect_number}`).join(', ') || '-';
      const spo = linked.filter((x) => x.defect_type === 'Spostrzeżenie').map((x) => `#${x.defect_number}`).join(', ') || '-';
      return [String(i + 1), r.test_case, vNum(r.version_a_id), vNum(r.version_b_id), r.result, r.execution_date || '-', ust, spo];
    });
    mainBody.push(xmlTable(
      ['Lp.', 'Przypadek', 'PLC A', 'PLC B', 'Wynik', 'Data', 'Usterki', 'Spostrzeżenia'],
      runRows,
      { colWidths: [6, 13, 9, 9, 16, 13, 17, 17], badgeCol: 4, badgePalette: RESULT_COLORS, centerCols: new Set([0, 1, 2, 3, 4, 5]) },
    ));
    pushCaption(mainBody, 'Tabela', 'Szczegółowy przebieg testów');
  }

  // --- REJESTR DEFEKTÓW ---
  if (opt('include_defects_summary', true)) {
    pushHeading(mainBody, 'Podsumowanie rejestru defektów', 1);
    const ustOpen = defects.filter((d) => d.defect_type === 'Usterka' && !isClosed(d.status)).length;
    const ustClosed = defects.filter((d) => d.defect_type === 'Usterka' && isClosed(d.status)).length;
    const spoOpen = defects.filter((d) => d.defect_type === 'Spostrzeżenie' && !isClosed(d.status)).length;
    const spoClosed = defects.filter((d) => d.defect_type === 'Spostrzeżenie' && isClosed(d.status)).length;
    mainBody.push(xmlTable(
      ['Wszystkie', 'Usterki otwarte', 'Usterki zamknięte', 'Spostrz. otwarte', 'Spostrz. zamknięte'],
      [[String(defects.length), String(ustOpen), String(ustClosed), String(spoOpen), String(spoClosed)]],
      { centerCols: new Set([0, 1, 2, 3, 4]) },
    ));
    pushCaption(mainBody, 'Tabela', 'Podsumowanie rejestru defektów i spostrzeżeń');
  }

  if (opt('include_defects', true)) {
    const filtered = opt('only_open_defects', false) ? defects.filter((d) => !isClosed(d.status)) : defects;
    pushHeading(mainBody, `Rejestr defektów i spostrzeżeń (${filtered.length})`, 1);
    const defRows = filtered.map((d) => {
      const detStr = `A:${vNum(d.detected_a_id)} B:${vNum(d.detected_b_id)}\n${d.reported_date || '-'}`;
      const hasClose = isClosed(d.status) || d.closed_date || d.fixed_a_id || d.fixed_b_id;
      const fixStr = hasClose ? `A:${vNum(d.fixed_a_id)} B:${vNum(d.fixed_b_id)}\n${d.closed_date || '-'}` : '-';
      let descTxt = d.description || '';
      if (d.comment) descTxt += `\nKomentarz: ${d.comment}`;
      const hist = historyMap.get(d.id);
      if (hist?.length) descTxt += `\n[Historia: ${hist.length} iter.]`;
      return [`#${d.defect_number}`, d.test_case, `${d.defect_type}\n(${d.status})`, d.assignee || '-', detStr, fixStr, descTxt];
    });
    mainBody.push(xmlTable(
      ['Nr', 'Przyp.', 'Typ / Status', 'Osoba', 'Wykryto', 'Zamknięto', 'Opis błędu / Komentarz'],
      defRows,
      { colWidths: [6, 9, 14, 12, 12, 12, 35], badgeCol: 2, badgePalette: STATUS_COLORS, centerCols: new Set([0, 1, 2, 4, 5]) },
    ));
    pushCaption(mainBody, 'Tabela', 'Rejestr defektów i spostrzeżeń');

    if (opt('include_history', true)) {
      const withHist = filtered.filter((d) => (historyMap.get(d.id) || []).length > 0);
      if (withHist.length) {
        pushHeading(mainBody, 'Historia ponownych prób naprawy (Re-openy)', 1);
        for (const d of withHist) {
          pushHeading(mainBody, `Defekt #${d.defect_number} (${d.test_case})`, 2);
          const hRows = historyMap.get(d.id).map((h) => [
            `#${h.iteration}`,
            `${h.reported_date || '-'}\n→ ${h.closed_date || 'otw.'}`,
            h.assignee || '-',
            `Wyk.: ${vLabel(h.detected_a_id)} / ${vLabel(h.detected_b_id)}\nNap.: ${vLabel(h.fixed_a_id)} / ${vLabel(h.fixed_b_id)}`,
            h.comment || '-',
          ]);
          mainBody.push(xmlTable(['Iter.', 'Daty', 'Osoba', 'Wykryto / Naprawiono', 'Komentarz'], hRows, { colWidths: [8, 16, 17, 35, 24], centerCols: new Set([0]) }));
          pushCaption(mainBody, 'Tabela', `Historia iteracji dla defektu #${d.defect_number}`);
        }
      }
    }
  }

  // --- ZAŁĄCZNIKI DOWODOWE ---
  if (opt('include_attachments', true) && attachments.length) {
    pushHeading(mainBody, 'Załączniki dowodowe', 1);
    const projFolder = path.join(QA_UPLOADS_DIR, `project_${projectId}`);
    for (const att of attachments) {
      const ext = path.extname(att.filename || '').toLowerCase();
      const fpath = path.join(projFolder, att.stored_name);
      const label = att.caption ? `${att.caption} (${att.filename})` : att.filename;
      if (IMAGE_EXTS.has(ext) && fs.existsSync(fpath)) {
        try {
          const imgBuf = fs.readFileSync(fpath);
          const safeExt = ext === '.jpg' ? '.jpeg' : ext;
          const mediaName = `image${relIdx}${safeExt}`;
          const rId = `rId${relIdx + 20}`;
          mediaEntries.push({ name: `word/media/${mediaName}`, data: imgBuf });
          docRels.push(`<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${mediaName}"/>`);
          mainBody.push(xmlImagePara(rId, relIdx));
          pushCaption(mainBody, 'Rysunek', label);
          relIdx += 1;
        } catch {
          mainBody.push(xmlPara(`• [Plik graficzny] ${label}`, { size: 18 }));
        }
      } else {
        mainBody.push(xmlPara(`• [${att.entity_type === 'defect' ? 'Defekt' : 'Przebieg'} #${att.entity_id}] ${label}`, { size: 18 }));
      }
    }
  }

  // --- CHANGELOG PLC A / B ---
  if (opt('include_changelog', true)) {
    pushHeading(mainBody, 'Wersje oprogramowania i Changelog', 1);
    for (const [plcCode, plcTitle] of [['PLCA', 'Sterownik PLC A'], ['PLCB', 'Sterownik PLC B']]) {
      pushHeading(mainBody, plcTitle, 2);
      const vers = versions
        .filter((v) => v.plc === plcCode && !v.is_hidden)
        .sort((a, b) => ((Number(a.version_num) || 0) - (Number(b.version_num) || 0)) || String(a.label).localeCompare(String(b.label)));
      mainBody.push(xmlTable(
        ['Nazwa oprogramowania', 'Wersja', 'Data', 'Rozmiar', 'Opis zmian'],
        vers.map((v) => [v.software_name || v.label, `v${v.version_num}`, v.build_date || '-', v.size_mb || '-', v.changelog || '-']),
        { colWidths: [24, 10, 16, 10, 40], centerCols: new Set([1, 2, 3]) },
      ));
      pushCaption(mainBody, 'Tabela', `Changelog oprogramowania – ${plcTitle}`);
    }
  }

  // --- AUDYT ---
  if (opt('include_audit', false)) {
    const issues = await runQaAudit(projectId, data);
    pushHeading(mainBody, `Audyt spójności danych (${issues.length})`, 1);
    mainBody.push(xmlTable(
      ['Poziom', 'Kategoria', 'Element', 'Opis problemu'],
      issues.map((i) => [i.severity === 'error' ? 'BŁĄD' : 'OSTRZEŻENIE', i.category, i.label, i.message]),
      { colWidths: [14, 16, 22, 48], centerCols: new Set([0]) },
    ));
    pushCaption(mainBody, 'Tabela', 'Audyt spójności danych');
  }

  // --- SPIS TREŚCI I SPIS TABEL (automatyczne pola Word + podgląd wstępny) ---
  const tocSection = [
    xmlPageBreak(),
    xmlTocField('Spis treści', 'TOC \\o "1-2" \\h \\z \\u', tocHeadings),
    tocTables.length ? xmlTocField('Spis tabel', 'TOC \\c "Tabela" \\h \\z \\u', tocTables) : '',
    xmlPageBreak(),
  ].filter(Boolean);

  const body = [...coverBody, ...tocSection, ...mainBody];

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="jpeg" ContentType="image/jpeg"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Default Extension="gif" ContentType="image/gif"/>
  <Default Extension="bmp" ContentType="image/bmp"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
  ${docRels.join('\n  ')}
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:color w:val="${ETA_GREEN}"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="0"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="${ETA_GREEN}"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:pPr><w:keepNext/><w:spacing w:before="140" w:after="60"/><w:outlineLvl w:val="1"/></w:pPr>
    <w:rPr><w:color w:val="${ETA_GREEN}"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Caption">
    <w:name w:val="caption"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:jc w:val="center"/><w:spacing w:before="60" w:after="180"/></w:pPr>
    <w:rPr><w:i/><w:color w:val="${ETA_GREEN}"/><w:sz w:val="17"/><w:szCs w:val="17"/></w:rPr>
  </w:style>
</w:styles>`;

  const settingsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:updateFields w:val="true"/>
</w:settings>`;

  const footerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>
    <w:pPr><w:jc w:val="right"/></w:pPr>
    <w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="666666"/><w:sz w:val="17"/></w:rPr><w:t xml:space="preserve">${escXml(project.document_number || project.name)}   |   Strona </w:t></w:r>
    <w:r><w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
    <w:r><w:fldChar w:fldCharType="separate"/></w:r>
    <w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="666666"/><w:sz w:val="17"/></w:rPr><w:t>1</w:t></w:r>
    <w:r><w:fldChar w:fldCharType="end"/></w:r>
    <w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="666666"/><w:sz w:val="17"/></w:rPr><w:t xml:space="preserve"> z </w:t></w:r>
    <w:r><w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r>
    <w:r><w:fldChar w:fldCharType="separate"/></w:r>
    <w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="666666"/><w:sz w:val="17"/></w:rPr><w:t>1</w:t></w:r>
    <w:r><w:fldChar w:fldCharType="end"/></w:r>
  </w:p>
</w:ftr>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${body.join('\n    ')}
    <w:sectPr>
      <w:footerReference w:type="default" r:id="rId3"/>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="1020" w:bottom="1134" w:left="1020" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return zipFilesToBuffer([
    { name: '[Content_Types].xml', data: Buffer.from(contentTypesXml, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rootRelsXml, 'utf8') },
    { name: 'word/_rels/document.xml.rels', data: Buffer.from(docRelsXml, 'utf8') },
    { name: 'word/styles.xml', data: Buffer.from(stylesXml, 'utf8') },
    { name: 'word/settings.xml', data: Buffer.from(settingsXml, 'utf8') },
    { name: 'word/footer1.xml', data: Buffer.from(footerXml, 'utf8') },
    { name: 'word/document.xml', data: Buffer.from(documentXml, 'utf8') },
    ...mediaEntries,
  ]);
};
