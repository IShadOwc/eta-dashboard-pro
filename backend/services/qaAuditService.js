/**
 * Audyt spójności danych projektu QA (port funkcji run_audit() z narzędzia Sowa QA).
 */
import {
  QaSoftwareVersion, QaTestCase, QaTestRun, QaDefect, QaTestRunDefect, QA_CLOSED_STATUSES,
} from '../models/QaModels.js';

const day = (v) => (v ? String(v).slice(0, 10) : '');

export const findActiveVersion = (versions, plc, targetDate) => {
  if (!targetDate) return null;
  const d = day(targetDate);
  const candidates = versions
    .filter((v) => v.plc === plc && v.build_date && day(v.build_date) <= d)
    .sort((a, b) => {
      const da = String(a.build_date);
      const db = String(b.build_date);
      if (day(da) !== day(db)) return day(da) < day(db) ? -1 : 1;
      if (da !== db) return da < db ? -1 : 1;
      return a.id - b.id;
    });
  return candidates.length ? candidates[candidates.length - 1] : null;
};

export const loadProjectData = async (projectId) => {
  const [versions, cases, runs, defects] = await Promise.all([
    QaSoftwareVersion.findAll({ where: { qa_project_id: projectId }, raw: true }),
    QaTestCase.findAll({ where: { qa_project_id: projectId }, order: [['sort_order', 'ASC'], ['code', 'ASC']], raw: true }),
    QaTestRun.findAll({ where: { qa_project_id: projectId }, order: [['id', 'ASC']], raw: true }),
    QaDefect.findAll({ where: { qa_project_id: projectId }, order: [['defect_number', 'ASC']], raw: true }),
  ]);
  const runIds = runs.map((r) => r.id);
  const links = runIds.length
    ? await QaTestRunDefect.findAll({ where: { test_run_id: runIds }, raw: true })
    : [];
  return { versions, cases, runs, defects, links };
};

export const runQaAudit = async (projectId, preloaded = null) => {
  const { versions, cases, runs, defects, links } = preloaded || await loadProjectData(projectId);
  const issues = [];
  const add = (severity, category, entity_type, entity_id, label, message, suggestion = null) => {
    const item = { severity, category, entity_type, entity_id, label, message };
    if (suggestion) item.suggestion = suggestion;
    issues.push(item);
  };

  // 1. Defekty
  for (const d of defects) {
    const lbl = `Defekt #${d.defect_number} (${d.test_case})`;
    const isClosed = QA_CLOSED_STATUSES.includes(d.status);
    if (d.reported_date && d.closed_date && day(d.closed_date) < day(d.reported_date)) {
      add('error', 'Daty', 'defect', d.id, lbl, `Data zamknięcia (${day(d.closed_date)}) jest wcześniejsza niż data zgłoszenia (${day(d.reported_date)}).`);
    }
    if (isClosed && !d.closed_date) add('error', 'Status/Data', 'defect', d.id, lbl, `Status to '${d.status}', ale brakuje daty zamknięcia.`);
    if (!isClosed && d.closed_date) add('error', 'Status/Data', 'defect', d.id, lbl, `Status to '${d.status}', ale wpisano datę zamknięcia (${day(d.closed_date)}).`);
    if (d.status === 'Zamknięty (z uwagą)' && !String(d.comment || '').trim()) {
      add('warning', 'Komentarz', 'defect', d.id, lbl, "Status to 'Zamknięty (z uwagą)', ale pole komentarza/uwagi jest puste.");
    }
    if (d.status === 'Przydzielony' && !String(d.assignee || '').trim()) {
      add('warning', 'Przypisanie', 'defect', d.id, lbl, "Status to 'Przydzielony', ale nie wskazano przypisanej osoby.");
    }
    if (isClosed && (!d.fixed_a_id || !d.fixed_b_id)) {
      const missing = [];
      if (!d.fixed_a_id) missing.push('PLCA');
      if (!d.fixed_b_id) missing.push('PLCB');
      let msg = `Defekt jest zamknięty, ale brakuje wersji naprawy (${missing.join('/')}).`;
      let sugg = null;
      if (d.closed_date) {
        const va = findActiveVersion(versions, 'PLCA', d.closed_date);
        const vb = findActiveVersion(versions, 'PLCB', d.closed_date);
        const parts = [];
        if (!d.fixed_a_id && va) parts.push(`PLCA v${va.version_num} (${day(va.build_date)})`);
        if (!d.fixed_b_id && vb) parts.push(`PLCB v${vb.version_num} (${day(vb.build_date)})`);
        if (parts.length) {
          msg += ` Propozycja na dzień ${day(d.closed_date)}: ${parts.join(' / ')}.`;
          sugg = {
            fixed_a_id: d.fixed_a_id || (va ? va.id : null),
            fixed_b_id: d.fixed_b_id || (vb ? vb.id : null),
          };
        }
      }
      add('warning', 'Wersja naprawy', 'defect', d.id, lbl, msg, sugg);
    }
  }

  // 2. Defekty niepowiązane
  const linkedDefectIds = new Set(links.map((l) => l.defect_id));
  for (const d of defects) {
    if (!linkedDefectIds.has(d.id)) {
      add('warning', 'Powiązania', 'defect', d.id, `Defekt #${d.defect_number} (${d.test_case})`, 'Defekt nie jest powiązany z żadnym uruchomieniem w przebiegu testów.');
    }
  }

  // 3. Niezgodności powiązań
  const runById = new Map(runs.map((r) => [r.id, r]));
  const defById = new Map(defects.map((d) => [d.id, d]));
  for (const l of links) {
    const r = runById.get(l.test_run_id);
    const d = defById.get(l.defect_id);
    if (!r || !d) continue;
    const lbl = `Przebieg #${r.id} (${r.test_case})`;
    if (l.link_type && l.link_type !== d.defect_type) {
      add('error', 'Typ powiązania', 'test_run', r.id, lbl, `Defekt #${d.defect_number} powiązano jako '${l.link_type}', ale w rejestrze ma typ '${d.defect_type}'.`);
    }
    if (r.test_case !== d.test_case) {
      add('warning', 'Przypadek testowy', 'test_run', r.id, lbl, `Powiązany defekt #${d.defect_number} ma inny przypadek testowy (${d.test_case}).`);
    }
  }

  // 4. Uruchomienia
  for (const r of runs) {
    const lbl = `Przebieg #${r.id} (${r.test_case})`;
    if (r.result === 'W trakcie' || !r.execution_date) {
      add('warning', 'Niekompletny test', 'test_run', r.id, lbl, `Uruchomienie testu nie ma uzupełnionego wyniku ('${r.result}') lub daty wykonania.`);
    }
    if (r.result === 'Ponowić') {
      const later = runs.some((x) => x.test_case === r.test_case && x.id > r.id);
      if (!later) add('warning', 'Do ponowienia', 'test_run', r.id, lbl, "Przypadek testowy ma wynik 'Ponowić' i nie został jeszcze ponownie uruchomiony.");
    }
  }

  // 5. Nieprzetestowane przypadki katalogu
  const testedCodes = new Set(runs.map((r) => r.test_case));
  for (const c of cases) {
    if (!testedCodes.has(c.code)) {
      add('warning', 'Pokrycie katalogu', 'test_case', c.id, `Przypadek ${c.code}`, 'Przypadek testowy z katalogu nie został jeszcze ani razu uruchomiony.');
    }
  }

  // 6. Brak changelogów (pomijamy ukryte wersje)
  const sortedVers = versions.filter((v) => !v.is_hidden).sort((a, b) => (a.plc === b.plc ? (Number(a.version_num) || 0) - (Number(b.version_num) || 0) : a.plc.localeCompare(b.plc)));
  for (const v of sortedVers) {
    if (!String(v.changelog || '').trim()) {
      add('warning', 'Changelog', 'version', v.id, `${v.plc} v${v.version_num} (${v.label})`, 'Brak opisu zmian (changelogu) dla tej wersji oprogramowania.');
    }
  }

  return issues;
};

export const buildDashboard = async (projectId) => {
  const data = await loadProjectData(projectId);
  const { cases, runs, defects } = data;
  const issues = await runQaAudit(projectId, data);
  const latestByTc = new Map();
  runs.forEach((r) => latestByTc.set(r.test_case, r));
  const allCodes = [...new Set([...cases.map((c) => c.code), ...latestByTc.keys()])];
  const total = allCodes.length;
  const executed = allCodes.filter((c) => latestByTc.has(c)).length;
  const latest = [...latestByTc.values()];
  const cnt = (res) => latest.filter((r) => r.result === res).length;
  const isClosed = (d) => QA_CLOSED_STATUSES.includes(d.status);
  const passed = cnt('Pozytywny');
  return {
    kpi: {
      total_cases: total,
      executed_cases: executed,
      untested_cases: total - executed,
      coverage_pct: total ? Math.round((executed / total) * 1000) / 10 : 0,
      total_runs: runs.length,
      passed,
      failed: cnt('Negatywny'),
      retry: cnt('Ponowić'),
      in_progress: cnt('W trakcie'),
      pass_rate: total ? Math.round((passed / total) * 1000) / 10 : 0,
      defects_total: defects.length,
      usterki_open: defects.filter((d) => d.defect_type === 'Usterka' && !isClosed(d)).length,
      usterki_closed: defects.filter((d) => d.defect_type === 'Usterka' && isClosed(d)).length,
      spostrzezenia_open: defects.filter((d) => d.defect_type === 'Spostrzeżenie' && !isClosed(d)).length,
      spostrzezenia_closed: defects.filter((d) => d.defect_type === 'Spostrzeżenie' && isClosed(d)).length,
      audit_errors: issues.filter((i) => i.severity === 'error').length,
      audit_warnings: issues.filter((i) => i.severity === 'warning').length,
    },
    issues,
  };
};
