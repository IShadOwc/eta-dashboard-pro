import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ClipboardList, Plus, Search, ShieldAlert, FileText, ChevronDown,
  ChevronUp, ListChecks, User, Calendar, CheckCircle2, Pencil, UserCheck, Trash2,
} from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import { fmtPairKey, todayStr, nowDateTimeStr, isClosedStatus, OPT_CLS } from '../components/qa/qaHelpers';
import QaTestRunsTab from '../components/qa/QaTestRunsTab';
import QaCaseDrawer from '../components/qa/QaCaseDrawer';
import QaDefectsTab from '../components/qa/QaDefectsTab';
import QaDefectDrawer from '../components/qa/QaDefectDrawer';
import QaVersionsTab from '../components/qa/QaVersionsTab';
import QaTicketsInbox from '../components/qa/QaTicketsInbox';
import QaExportModal from '../components/qa/QaExportModal';
import {
  NewProjectModal, NewRunModal, NewDefectModal, LinkDefectsModal,
  ReopenModal, AuditModal, CatalogModal, ImportSoftwareModal,
} from '../components/qa/QaModals';

const getDeadlineBadge = (dateStr) => {
  if (!dateStr) return null;
  const target = new Date(`${dateStr.slice(0, 10)}T23:59:59`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const diffDays = Math.ceil((target.getTime() - now.getTime()) / 86400000);
  if (diffDays < 0) {
    return { text: `Po terminie (${Math.abs(diffDays)}d)`, cls: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300' };
  }
  if (diffDays === 0) {
    return { text: 'Dziś', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' };
  }
  if (diffDays <= 3) {
    return { text: `za ${diffDays}d`, cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' };
  }
  return { text: `za ${diffDays}d`, cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' };
};

const TestsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { hasPermission, user, isMaintenanceMode } = useAuthStore();
  const isLocked = isMaintenanceMode && !user?.is_admin;
  const canWrite = hasPermission('tests', 'write') && !isLocked;

  const [projects, setProjects] = useState([]);
  const [activeProjectId, setActiveProjectId] = useState(null);
  const [bundle, setBundle] = useState(null);
  const [lookups, setLookups] = useState({ products: [], softwareProjects: [], users: [] });
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || 'runs'); // runs | defects | tickets | versions
  const [deepLinkTicketId, setDeepLinkTicketId] = useState(() => searchParams.get('ticketId') || null);
  const [search, setSearch] = useState('');
  const [runFilters, setRunFilters] = useState({ verA: '', verB: '', result: '' });
  const [defFilters, setDefFilters] = useState({ type: '', tc: '', status: '', det: '', fix: '' });
  const [onlyMyDefects, setOnlyMyDefects] = useState(false);
  const [runSort, setRunSort] = useState({ key: null, dir: 1 });
  const [defSort, setDefSort] = useState({ key: 'defect_number', dir: 1 });

  // Compact info bar expand / inline edit
  const [infoExpanded, setInfoExpanded] = useState(false);

  // Drawers
  const [selectedCaseCode, setSelectedCaseCode] = useState(null);
  const [selectedDefectId, setSelectedDefectId] = useState(null);

  // Modals & menus
  const [toolsOpen, setToolsOpen] = useState(false);
  const [showNewProject, setShowNewProject] = useState(false);
  const [showNewRun, setShowNewRun] = useState(false);
  const [newDefectPrefill, setNewDefectPrefill] = useState(null);
  const [linkingRunId, setLinkingRunId] = useState(null);
  const [reopenDefect, setReopenDefect] = useState(null);
  const [showAudit, setShowAudit] = useState(false);
  const [showCatalog, setShowCatalog] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [importSwPlc, setImportSwPlc] = useState(null);

  const toolsRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target)) setToolsOpen(false);
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  const loadProjectsAndLookups = useCallback(async (preferredId = null) => {
    try {
      const [projRes, lkRes, docRes] = await Promise.all([
        api.get('/tests/qa/projects'),
        api.get('/tests/qa/lookups').catch(() => ({ data: { products: [], softwareProjects: [], users: [] } })),
        api.get('/documents').catch(() => ({ data: [] })),
      ]);
      const list = projRes.data || [];
      setProjects(list);
      setLookups(lkRes.data || { products: [], softwareProjects: [], users: [] });
      setDocuments(Array.isArray(docRes.data) ? docRes.data : []);

      const savedId = Number(preferredId || localStorage.getItem('qa_active_project_id') || 0);
      const chosen = list.find((p) => p.id === savedId) || list[0] || null;
      if (chosen) {
        setActiveProjectId(chosen.id);
        localStorage.setItem('qa_active_project_id', String(chosen.id));
      } else {
        setActiveProjectId(null);
        setBundle(null);
        setLoading(false);
      }
    } catch {
      toast.error('Błąd pobierania projektów QA');
      setLoading(false);
    }
  }, []);

  const loadBundle = useCallback(async (pid) => {
    if (!pid) return;
    try {
      const res = await api.get(`/tests/qa/projects/${pid}`);
      setBundle(res.data);
    } catch {
      toast.error('Błąd pobierania danych projektu QA');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const urlProjId = searchParams.get('projectId');
    loadProjectsAndLookups(urlProjId ? Number(urlProjId) : null);
  }, [loadProjectsAndLookups]);

  useEffect(() => {
    const urlTab = searchParams.get('tab');
    const urlTicket = searchParams.get('ticketId');
    const urlProj = searchParams.get('projectId');
    if (urlTab && ['runs', 'defects', 'tickets', 'versions'].includes(urlTab)) {
      setActiveTab(urlTab);
    }
    if (urlTicket) setDeepLinkTicketId(urlTicket);
    if (urlProj && Number(urlProj) !== activeProjectId && projects.some((p) => p.id === Number(urlProj))) {
      handleSelectProject(Number(urlProj));
    }
    if (urlTab || urlTicket || urlProj) {
      const next = new URLSearchParams(searchParams);
      next.delete('tab'); next.delete('ticketId'); next.delete('projectId');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, projects, activeProjectId, setSearchParams]);

  useEffect(() => {
    if (activeProjectId) {
      setLoading(true);
      setSelectedCaseCode(null);
      setSelectedDefectId(null);
      loadBundle(activeProjectId);
    }
  }, [activeProjectId, loadBundle]);

  const reloadCurrent = useCallback(() => {
    if (activeProjectId) loadBundle(activeProjectId);
  }, [activeProjectId, loadBundle]);

  const handleSelectProject = (id) => {
    setActiveProjectId(id);
    localStorage.setItem('qa_active_project_id', String(id));
  };

  const project = bundle?.project || null;
  const catalog = bundle?.catalog || [];
  const runs = bundle?.runs || [];
  const defects = bundle?.defects || [];
  const versions = bundle?.versions || [];
  const definitions = bundle?.definitions || [];
  const kpi = bundle?.dashboard?.kpi || null;
  const auditIssues = bundle?.dashboard?.issues || [];

  const versA = versions.filter((v) => v.plc === 'PLCA');
  const versB = versions.filter((v) => v.plc === 'PLCB');
  const currentVerAId = project?.current_version_a_id || (versA.length ? versA[versA.length - 1].id : null);
  const currentVerBId = project?.current_version_b_id || (versB.length ? versB[versB.length - 1].id : null);

  const curVerObjA = versA.find((v) => v.id === currentVerAId);
  const curVerObjB = versB.find((v) => v.id === currentVerBId);
  const currentVerLabel = `${curVerObjA ? `A v${curVerObjA.version_num}` : 'A —'} / ${curVerObjB ? `B v${curVerObjB.version_num}` : 'B —'}`;

  const saveProjectField = async (patch) => {
    if (!canWrite || !project) return;
    try {
      await api.put(`/tests/qa/projects/${project.id}`, patch);
      reloadCurrent();
    } catch {
      toast.error('Błąd zapisu danych projektu');
    }
  };

  const quickAddRunForCase = async (code) => {
    if (!canWrite || !project) return;
    try {
      await api.post(`/tests/qa/projects/${project.id}/test-runs`, {
        test_case: code,
        version_a_id: currentVerAId,
        version_b_id: currentVerBId,
        result: 'W trakcie',
        execution_date: nowDateTimeStr(),
      });
      toast.success(`Dodano nowe podejście dla ${code}`);
      reloadCurrent();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd dodawania podejścia');
    }
  };

  const handleQuickDefectStatus = async (defect, newStatus) => {
    if (!canWrite) return;
    const payload = { status: newStatus };
    if (isClosedStatus(newStatus)) {
      payload.closed_date = defect.closed_date || todayStr();
      if (!defect.fixed_a_id && currentVerAId) payload.fixed_a_id = currentVerAId;
      if (!defect.fixed_b_id && currentVerBId) payload.fixed_b_id = currentVerBId;
    } else {
      payload.closed_date = null;
    }
    try {
      await api.put(`/tests/qa/defects/${defect.id}`, payload);
      toast.success(`Defekt #${defect.defect_number}: ${newStatus}`);
      reloadCurrent();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd zmiany statusu');
    }
  };

  const handleApplyAuditSuggestion = async (defectId, suggestion) => {
    try {
      await api.put(`/tests/qa/defects/${defectId}`, suggestion);
      toast.success('Zastosowano sugerowane wersje naprawy');
      reloadCurrent();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd zapisu sugestii');
    }
  };

  const handleJumpFromAudit = (type, id) => {
    setShowAudit(false);
    if (type === 'defect') {
      setActiveTab('defects');
      setSelectedCaseCode(null);
      setSelectedDefectId(id);
    } else if (type === 'test_run') {
      const r = runs.find((x) => x.id === id);
      if (r) {
        setActiveTab('runs');
        setSelectedDefectId(null);
        setSelectedCaseCode(r.test_case);
      }
    } else if (type === 'test_case') {
      const c = catalog.find((x) => x.id === id);
      if (c) {
        setActiveTab('runs');
        setSelectedDefectId(null);
        setSelectedCaseCode(c.code);
      }
    } else if (type === 'version') {
      setActiveTab('versions');
      setSelectedCaseCode(null);
      setSelectedDefectId(null);
    }
  };

  const handleDeleteProject = async () => {
    if (!project || !window.confirm(`Usunąć cały projekt QA "${project.name}" wraz z testami, defektami i załącznikami?`)) return;
    try {
      await api.delete(`/tests/qa/projects/${project.id}`);
      toast.success('Usunięto projekt QA');
      setInfoExpanded(false);
      localStorage.removeItem('qa_active_project_id');
      await loadProjectsAndLookups();
    } catch {
      toast.error('Błąd usuwania projektu');
    }
  };

  // Filter options
  const runVerAOpts = [...new Set(runs.map((r) => (r.va_num ? `v${r.va_num}` : '')).filter(Boolean))];
  const runVerBOpts = [...new Set(runs.map((r) => (r.vb_num ? `v${r.vb_num}` : '')).filter(Boolean))];
  const defTcOpts = [...new Set(defects.map((d) => d.test_case).filter(Boolean))].sort();
  const defDetOpts = [...new Set(defects.map((d) => fmtPairKey(d.det_a_num, d.det_b_num)).filter(Boolean))];
  const defFixOpts = [...new Set(defects.map((d) => fmtPairKey(d.fix_a_num, d.fix_b_num)).filter(Boolean))];

  const hasActiveFilters = Boolean(
    search.trim()
    || (activeTab === 'runs' && (runFilters.verA || runFilters.verB || runFilters.result))
    || (activeTab === 'defects' && (onlyMyDefects || defFilters.type || defFilters.tc || defFilters.status || defFilters.det || defFilters.fix)),
  );

  const clearFilters = () => {
    setSearch('');
    setOnlyMyDefects(false);
    setRunFilters({ verA: '', verB: '', result: '' });
    setDefFilters({ type: '', tc: '', status: '', det: '', fix: '' });
  };

  const toggleSort = (setter) => (key) => {
    setter((prev) => (prev.key === key ? { key, dir: -prev.dir } : { key, dir: 1 }));
  };

  const totalAudit = (kpi?.audit_errors || 0) + (kpi?.audit_warnings || 0);
  const selectedDefect = defects.find((d) => d.id === selectedDefectId) || null;
  const selectedCatalogItem = catalog.find((c) => c.code === selectedCaseCode) || null;
  const linkingRun = runs.find((r) => r.id === linkingRunId) || null;
  const deadlineBadge = getDeadlineBadge(project?.estimated_end_date);

  const totalC = kpi?.total_cases || 0;
  const pctPass = totalC ? (kpi.passed / totalC) * 100 : 0;
  const pctWip = totalC ? (kpi.in_progress / totalC) * 100 : 0;
  const pctRetry = totalC ? (kpi.retry / totalC) * 100 : 0;
  const pctFail = totalC ? (kpi.failed / totalC) * 100 : 0;

  return (
    <div className="bg-neutral-50 dark:bg-[#161618] min-h-screen flex flex-col">
      {/* TOP HEADER (Sowa QA style) */}
      <div className="bg-white dark:bg-[#1e1e21] border-b border-neutral-200 dark:border-neutral-800 px-5 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
          {/* Left: Brand + Project Switcher */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="bg-orange-500 p-1.5 rounded-lg shadow-sm">
              <ClipboardList size={18} className="text-white" />
            </div>
            <h1 className="text-base font-bold text-neutral-900 dark:text-white tracking-tight">
              {project?.project_name || 'Testy QA'}
            </h1>
            {projects.length > 0 && (
              <>
                <span className="text-neutral-300 dark:text-neutral-600">/</span>
                <select
                  value={activeProjectId || ''}
                  onChange={(e) => handleSelectProject(Number(e.target.value))}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-neutral-100 dark:bg-[#27272a] border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white outline-none"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </>
            )}
            {canWrite && (
              <button
                type="button"
                onClick={() => setShowNewProject(true)}
                title="Utwórz nowy projekt / iterację QA"
                className="p-1.5 rounded-lg bg-neutral-100 dark:bg-[#27272a] hover:bg-orange-50 dark:hover:bg-orange-950/50 text-neutral-600 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700"
              >
                <Plus size={14} />
              </button>
            )}
          </div>

          {/* Middle: Current PLC A/B Version */}
          {project && (
            <div className="flex items-center gap-2 px-3 py-1 rounded-lg bg-neutral-50 dark:bg-[#252529] border border-neutral-200/90 dark:border-neutral-700/80 text-xs">
              <span className="text-neutral-400 font-medium hidden sm:inline">Bieżąca wersja:</span>
              <select
                disabled={!canWrite}
                value={currentVerAId || ''}
                onChange={(e) => saveProjectField({ current_version_a_id: e.target.value ? Number(e.target.value) : null })}
                className="px-2 py-0.5 font-semibold rounded-md bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-200 border border-blue-200/80 dark:border-blue-800"
              >
                <option value="" className={OPT_CLS}>A —</option>
                {versA.map((v) => <option key={v.id} value={v.id} className={OPT_CLS}>A v{v.version_num}</option>)}
              </select>
              <select
                disabled={!canWrite}
                value={currentVerBId || ''}
                onChange={(e) => saveProjectField({ current_version_b_id: e.target.value ? Number(e.target.value) : null })}
                className="px-2 py-0.5 font-semibold rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200 border border-emerald-200/80 dark:border-emerald-800"
              >
                <option value="" className={OPT_CLS}>B —</option>
                {versB.map((v) => <option key={v.id} value={v.id} className={OPT_CLS}>B v{v.version_num}</option>)}
              </select>
            </div>
          )}

          {/* Right: Audit, Tools, Export .docx */}
          {project && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAudit(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-[#252529] hover:bg-neutral-50 dark:hover:bg-[#2d2d32] text-neutral-800 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700"
              >
                <ShieldAlert size={14} className={kpi?.audit_errors > 0 ? 'text-red-500' : 'text-amber-500'} />
                Audyt
                {totalAudit > 0 && (
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${kpi?.audit_errors > 0 ? 'bg-red-100 text-red-700 dark:bg-red-900/60 dark:text-red-200' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'}`}>
                    {totalAudit}
                  </span>
                )}
              </button>

              <div className="relative" ref={toolsRef}>
                <button
                  type="button"
                  onClick={() => setToolsOpen(!toolsOpen)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-[#252529] hover:bg-neutral-50 dark:hover:bg-[#2d2d32] text-neutral-800 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700"
                >
                  Narzędzia <ChevronDown size={13} />
                </button>
                {toolsOpen && (
                  <div className="absolute right-0 mt-1.5 w-56 rounded-xl bg-white dark:bg-[#27272a] border border-neutral-200 dark:border-neutral-700 shadow-xl py-1 z-30 text-xs">
                    <button
                      type="button"
                      onClick={() => { setToolsOpen(false); setShowCatalog(true); }}
                      className="w-full text-left px-3.5 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-800 dark:text-neutral-100"
                    >
                      <ListChecks size={14} className="text-orange-500" /> Lista przypadków testowych
                    </button>
                    {canWrite && !projects.some((p) => p.name === 'Sowa – Iteracja 6') && (
                      <button
                        type="button"
                        onClick={async () => {
                          setToolsOpen(false);
                          try {
                            const res = await api.post('/tests/qa/seed-sowa');
                            if (res.data?.imported) {
                              toast.success('Zaimportowano bazę Sowa – Iteracja 6');
                              loadProjectsAndLookups(res.data.projectId);
                            } else {
                              toast(res.data?.reason || 'Projekt już istnieje');
                            }
                          } catch {
                            toast.error('Błąd importu bazy Sowa QA');
                          }
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-orange-600 dark:text-orange-400 font-semibold border-t border-neutral-100 dark:border-neutral-700"
                      >
                        <Plus size={14} /> Importuj bazę Sowa QA
                      </button>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowExport(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-orange-500 hover:bg-orange-600 text-white shadow-sm"
              >
                <FileText size={14} /> Eksport .docx
              </button>
            </div>
          )}
        </div>

        {/* UNDERLINE NAVIGATION TABS (Sowa QA style) */}
        {project && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 dark:border-neutral-800/80">
            <nav className="flex items-center gap-1 -mb-px">
              {[
                ['runs', 'Przebieg testów', catalog.length],
                ['defects', 'Rejestr defektów', defects.length],
                ['tickets', 'Tickety', defects.filter((d) => !isClosedStatus(d.status)).length],
                ['versions', 'Wersje PLC', versions.length],
              ].map(([id, label, count]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => { setActiveTab(id); setSelectedCaseCode(null); setSelectedDefectId(null); }}
                  className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                    activeTab === id
                      ? 'border-orange-500 text-orange-600 dark:border-orange-500 dark:text-orange-400'
                      : 'border-transparent text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  {label}
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                    activeTab === id
                      ? 'bg-orange-100 text-orange-700 dark:bg-orange-950/70 dark:text-orange-300'
                      : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400'
                  }`}>
                    {count}
                  </span>
                </button>
              ))}
            </nav>

            {/* Compact Progress Bar */}
            {kpi && (
              <div className="flex items-center gap-3 py-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                <div className="flex items-center gap-2">
                  <div className="w-28 h-2 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden flex" title={`Pozytywne: ${kpi.passed}, W trakcie: ${kpi.in_progress}, Ponowić: ${kpi.retry}, Negatywne: ${kpi.failed}`}>
                    <div className="bg-emerald-500 h-full transition-all" style={{ width: `${pctPass}%` }} />
                    <div className="bg-blue-500 h-full transition-all" style={{ width: `${pctWip}%` }} />
                    <div className="bg-amber-500 h-full transition-all" style={{ width: `${pctRetry}%` }} />
                    <div className="bg-red-500 h-full transition-all" style={{ width: `${pctFail}%` }} />
                  </div>
                  <span className="font-semibold text-neutral-700 dark:text-neutral-200 tabular-nums">
                    {kpi.passed}/{kpi.total_cases} ({kpi.pass_rate}%)
                  </span>
                </div>
                <span className="hidden md:inline">Usterki otw.: <strong className="text-red-600 dark:text-red-400">{kpi.usterki_open}</strong>/{kpi.usterki_open + kpi.usterki_closed}</span>
                <span className="hidden md:inline">Spostrz.: <strong className="text-sky-600 dark:text-sky-400">{kpi.spostrzezenia_open}</strong>/{kpi.spostrzezenia_open + kpi.spostrzezenia_closed}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* COMPACT COLLAPSIBLE PROJECT INFO BAR (Wykonuje / Weryfikuje / Zatwierdza / Szacowany koniec) */}
      {project && (
        <div className="bg-neutral-100/70 dark:bg-[#1a1a1d] border-b border-neutral-200 dark:border-neutral-800 px-5 py-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-neutral-600 dark:text-neutral-300">
              <span className="inline-flex items-center gap-1.5">
                <User size={12} className="text-neutral-400" />
                <span className="text-neutral-400">Wykonuje:</span>
                <strong className="text-neutral-800 dark:text-neutral-100">{project.default_reporter || '—'}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={12} className="text-neutral-400" />
                <span className="text-neutral-400">Weryfikuje:</span>
                <strong className="text-neutral-800 dark:text-neutral-100">{project.doc_reviewer || '—'}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 hidden sm:inline-flex">
                <span className="text-neutral-400">Zatwierdza:</span>
                <strong className="text-neutral-800 dark:text-neutral-100">{project.doc_approver || '—'}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar size={12} className="text-neutral-400" />
                <span className="text-neutral-400">Szacowany koniec:</span>
                <strong className="tabular-nums text-neutral-800 dark:text-neutral-100">{project.estimated_end_date || '—'}</strong>
                {deadlineBadge && (
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${deadlineBadge.cls}`}>
                    {deadlineBadge.text}
                  </span>
                )}
              </span>
              {project.document_number && (
                <span className="hidden lg:inline-flex items-center gap-1 text-neutral-400 font-mono text-[11px]">
                  <FileText size={12} /> {project.document_number} {project.doc_version || ''}
                </span>
              )}
            </div>

            {canWrite && (
              <button
                type="button"
                onClick={() => setInfoExpanded(!infoExpanded)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-neutral-500 hover:text-orange-500 dark:hover:text-orange-400 hover:bg-white dark:hover:bg-[#252529]"
              >
                <Pencil size={11} /> {infoExpanded ? 'Zwiń' : 'Szybka edycja'} {infoExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
            )}
          </div>

          {infoExpanded && canWrite && (
            <div className="mt-2.5 pt-2.5 border-t border-neutral-200 dark:border-neutral-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-400 mb-0.5">Wykonuje / Opracował</label>
                <input
                  list="qaUsersInlineList"
                  defaultValue={project.default_reporter || ''}
                  onBlur={(e) => { if (e.target.value !== (project.default_reporter || '')) saveProjectField({ default_reporter: e.target.value }); }}
                  className="w-full px-2 py-1 text-xs rounded-md bg-white dark:bg-[#242428] border border-neutral-300 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-400 mb-0.5">Weryfikuje</label>
                <input
                  list="qaUsersInlineList"
                  defaultValue={project.doc_reviewer || ''}
                  onBlur={(e) => { if (e.target.value !== (project.doc_reviewer || '')) saveProjectField({ doc_reviewer: e.target.value }); }}
                  className="w-full px-2 py-1 text-xs rounded-md bg-white dark:bg-[#242428] border border-neutral-300 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-400 mb-0.5">Zatwierdza</label>
                <input
                  list="qaUsersInlineList"
                  defaultValue={project.doc_approver || ''}
                  onBlur={(e) => { if (e.target.value !== (project.doc_approver || '')) saveProjectField({ doc_approver: e.target.value }); }}
                  className="w-full px-2 py-1 text-xs rounded-md bg-white dark:bg-[#242428] border border-neutral-300 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-400 mb-0.5">Szacowany koniec testów</label>
                <input
                  type="date"
                  defaultValue={project.estimated_end_date || ''}
                  onChange={(e) => saveProjectField({ estimated_end_date: e.target.value || null })}
                  className="w-full px-2 py-1 text-xs rounded-md bg-white dark:bg-[#242428] border border-neutral-300 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-400 mb-0.5">Nr dokumentu</label>
                <input
                  defaultValue={project.document_number || ''}
                  onBlur={(e) => { if (e.target.value !== (project.document_number || '')) saveProjectField({ document_number: e.target.value }); }}
                  className="w-full px-2 py-1 text-xs rounded-md bg-white dark:bg-[#242428] border border-neutral-300 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-400 mb-0.5">Oprogramowanie PLC A</label>
                <select
                  value={project.software_project_a_id || ''}
                  onChange={(e) => saveProjectField({ software_project_a_id: e.target.value ? Number(e.target.value) : null })}
                  className="w-full px-2 py-1 text-xs rounded-md bg-white dark:bg-[#242428] border border-neutral-300 dark:border-neutral-700"
                >
                  <option value="" className={OPT_CLS}>Brak powiązania</option>
                  {(lookups.softwareProjects || []).map((s) => <option key={s.id} value={s.id} className={OPT_CLS}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-400 mb-0.5">Oprogramowanie PLC B</label>
                <select
                  value={project.software_project_b_id || ''}
                  onChange={(e) => saveProjectField({ software_project_b_id: e.target.value ? Number(e.target.value) : null })}
                  className="w-full px-2 py-1 text-xs rounded-md bg-white dark:bg-[#242428] border border-neutral-300 dark:border-neutral-700"
                >
                  <option value="" className={OPT_CLS}>Brak powiązania</option>
                  {(lookups.softwareProjects || []).map((s) => <option key={s.id} value={s.id} className={OPT_CLS}>{s.name}</option>)}
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={handleDeleteProject}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 border border-red-200 dark:border-red-900/60"
                >
                  <Trash2 size={12} /> Usuń ten projekt QA
                </button>
              </div>
              <datalist id="qaUsersInlineList">
                {(lookups.users || []).map((u) => <option key={u.id} value={u.full_name || u.username} />)}
              </datalist>
            </div>
          )}
        </div>
      )}

      {/* TOOLBAR */}
      {project && activeTab !== 'tickets' && (
        <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 max-w-[1600px] w-full mx-auto">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative w-64">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Szukaj przypadku, #ID, opisu..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-white dark:bg-[#222225] border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white outline-none focus:border-orange-500"
              />
            </div>

            {activeTab === 'runs' && (
              <>
                <select value={runFilters.verA} onChange={(e) => setRunFilters({ ...runFilters, verA: e.target.value })} className="px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#222225] border border-neutral-200 dark:border-neutral-700">
                  <option value="">PLC A: wszystkie</option>
                  {runVerAOpts.map((v) => <option key={v} value={v}>PLC A {v}</option>)}
                </select>
                <select value={runFilters.verB} onChange={(e) => setRunFilters({ ...runFilters, verB: e.target.value })} className="px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#222225] border border-neutral-200 dark:border-neutral-700">
                  <option value="">PLC B: wszystkie</option>
                  {runVerBOpts.map((v) => <option key={v} value={v}>PLC B {v}</option>)}
                </select>
                <select value={runFilters.result} onChange={(e) => setRunFilters({ ...runFilters, result: e.target.value })} className="px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#222225] border border-neutral-200 dark:border-neutral-700">
                  <option value="">Wynik: wszystkie</option>
                  <option>Pozytywny</option>
                  <option>Negatywny</option>
                  <option>Ponowić</option>
                  <option>W trakcie</option>
                  <option>Nie wykonano</option>
                </select>
              </>
            )}

            {activeTab === 'defects' && (
              <>
                <button
                  type="button"
                  onClick={() => setOnlyMyDefects(!onlyMyDefects)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                    onlyMyDefects
                      ? 'bg-orange-500 text-white border-orange-500'
                      : 'bg-white dark:bg-[#222225] text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-neutral-700 hover:border-orange-400'
                  }`}
                >
                  <UserCheck size={13} /> Moje zadania
                </button>
                <select value={defFilters.type} onChange={(e) => setDefFilters({ ...defFilters, type: e.target.value })} className="px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#222225] border border-neutral-200 dark:border-neutral-700">
                  <option value="" className={OPT_CLS}>Typ: wszystkie</option>
                  <option value="Usterka" className={OPT_CLS}>Usterki</option>
                  <option value="Spostrzeżenie" className={OPT_CLS}>Spostrzeżenia</option>
                </select>
                <select value={defFilters.tc} onChange={(e) => setDefFilters({ ...defFilters, tc: e.target.value })} className="px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#222225] border border-neutral-200 dark:border-neutral-700">
                  <option value="" className={OPT_CLS}>Przypadek: wszystkie</option>
                  {defTcOpts.map((c) => <option key={c} value={c} className={OPT_CLS}>{c}</option>)}
                </select>
                <select value={defFilters.status} onChange={(e) => setDefFilters({ ...defFilters, status: e.target.value })} className="px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#222225] border border-neutral-200 dark:border-neutral-700">
                  <option value="" className={OPT_CLS}>Status: wszystkie</option>
                  <option value="OPEN" className={OPT_CLS}>Tylko otwarte</option>
                  <option value="Nowy" className={OPT_CLS}>Nowy</option>
                  <option value="Przydzielony" className={OPT_CLS}>Przydzielony</option>
                  <option value="W naprawie" className={OPT_CLS}>W naprawie</option>
                  <option value="Do retestu" className={OPT_CLS}>Do retestu</option>
                  <option value="Zamknięty" className={OPT_CLS}>Zamknięty</option>
                  <option value="Zamknięty (z uwagą)" className={OPT_CLS}>Zamknięty (z uwagą)</option>
                </select>
                <select value={defFilters.det} onChange={(e) => setDefFilters({ ...defFilters, det: e.target.value })} className="px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#222225] border border-neutral-200 dark:border-neutral-700">
                  <option value="" className={OPT_CLS}>Wykryto: wszystkie</option>
                  {defDetOpts.map((v) => <option key={v} value={v} className={OPT_CLS}>{v}</option>)}
                </select>
                <select value={defFilters.fix} onChange={(e) => setDefFilters({ ...defFilters, fix: e.target.value })} className="px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#222225] border border-neutral-200 dark:border-neutral-700">
                  <option value="" className={OPT_CLS}>Zamknięto: wszystkie</option>
                  {defFixOpts.map((v) => <option key={v} value={v} className={OPT_CLS}>{v}</option>)}
                </select>
              </>
            )}

            {hasActiveFilters && (
              <button type="button" onClick={clearFilters} className="text-xs text-orange-500 hover:underline font-medium px-1">
                Wyczyść filtry
              </button>
            )}
          </div>

          {canWrite && activeTab !== 'versions' && (
            <button
              type="button"
              onClick={() => (activeTab === 'runs' ? setShowNewRun(true) : setNewDefectPrefill({}))}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-orange-500 hover:bg-orange-600 text-white shadow-sm"
            >
              <Plus size={14} /> {activeTab === 'runs' ? 'Nowy test' : 'Nowy defekt'}
            </button>
          )}
        </div>
      )}

      {/* MAIN CONTENT */}
      <div className="px-5 pb-6 flex-1 max-w-[1600px] w-full mx-auto">
        {loading ? (
          <div className="flex justify-center py-16">
            <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : !project ? (
          <div className="max-w-md mx-auto mt-16 p-8 text-center rounded-2xl bg-white dark:bg-[#202022] border border-neutral-200 dark:border-neutral-800 shadow-sm space-y-3">
            <ClipboardList size={36} className="mx-auto text-orange-500" />
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">Brak projektów QA</h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Utwórz pierwszy projekt/iterację testową lub zaimportuj istniejącą bazę Sowa QA.
            </p>
            {canWrite && (
              <button
                type="button"
                onClick={() => setShowNewProject(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-orange-500 hover:bg-orange-600 text-white"
              >
                <Plus size={14} /> Utwórz projekt QA
              </button>
            )}
          </div>
        ) : activeTab === 'runs' ? (
          <QaTestRunsTab
            catalog={catalog}
            runs={runs}
            search={search}
            filters={runFilters}
            sort={runSort}
            onSort={toggleSort(setRunSort)}
            selectedCaseCode={selectedCaseCode}
            canWrite={canWrite}
            onSelectCase={(code) => {
              setSelectedDefectId(null);
              setSelectedCaseCode((prev) => (prev === code ? null : code));
            }}
            onOpenDefect={(id) => {
              setActiveTab('defects');
              setSelectedCaseCode(null);
              setSelectedDefectId(id);
            }}
            onQuickAddRun={quickAddRunForCase}
          />
        ) : activeTab === 'defects' ? (
          <QaDefectsTab
            defects={defects}
            search={search}
            filters={defFilters}
            onlyMine={onlyMyDefects}
            currentUser={user}
            sort={defSort}
            onSort={toggleSort(setDefSort)}
            selectedDefectId={selectedDefectId}
            canWrite={canWrite}
            onSelectDefect={(id) => {
              setSelectedCaseCode(null);
              setSelectedDefectId((prev) => (prev === id ? null : id));
            }}
            onOpenCase={(code) => {
              setActiveTab('runs');
              setSelectedDefectId(null);
              setSelectedCaseCode(code);
            }}
            onQuickStatusChange={handleQuickDefectStatus}
          />
        ) : activeTab === 'tickets' ? (
          <div className="pt-3">
            <QaTicketsInbox
              projectId={project.id}
              initialTicketId={deepLinkTicketId}
              canWrite={canWrite}
              onTicketsChanged={reloadCurrent}
              onOpenInDefects={(id) => {
                setActiveTab('defects');
                setSelectedDefectId(id);
              }}
            />
          </div>
        ) : (
          <QaVersionsTab
            project={project}
            versions={versions}
            search={search}
            canWrite={canWrite}
            onReload={reloadCurrent}
            onOpenImportSoftware={(plc) => setImportSwPlc(plc)}
          />
        )}
      </div>

      {/* DRAWERS */}
      {selectedCaseCode && project && (
        <QaCaseDrawer
          code={selectedCaseCode}
          catalogItem={selectedCatalogItem}
          runs={runs}
          versions={versions}
          currentVerLabel={currentVerLabel}
          canWrite={canWrite}
          onClose={() => setSelectedCaseCode(null)}
          onReload={reloadCurrent}
          onQuickAddRun={quickAddRunForCase}
          onOpenLinkModal={(rid) => setLinkingRunId(rid)}
          onOpenNewDefect={(prefill) => setNewDefectPrefill(prefill)}
          onOpenDefect={(id) => {
            setSelectedCaseCode(null);
            setActiveTab('defects');
            setSelectedDefectId(id);
          }}
        />
      )}

      {selectedDefect && project && (
        <QaDefectDrawer
          defect={selectedDefect}
          project={project}
          catalog={catalog}
          versions={versions}
          users={lookups.users}
          documents={documents}
          canWrite={canWrite}
          onClose={() => setSelectedDefectId(null)}
          onReload={reloadCurrent}
          onOpenReopen={(d) => setReopenDefect(d)}
        />
      )}

      {/* MODALS */}
      {showNewProject && (
        <NewProjectModal
          projects={projects}
          lookups={lookups}
          onClose={() => setShowNewProject(false)}
          onCreated={(newId) => {
            setShowNewProject(false);
            loadProjectsAndLookups(newId);
          }}
        />
      )}

      {showNewRun && project && (
        <NewRunModal
          projectId={project.id}
          catalog={catalog}
          versions={versions}
          defaultVerA={currentVerAId}
          defaultVerB={currentVerBId}
          onClose={() => setShowNewRun(false)}
          onSaved={(close) => {
            if (close) setShowNewRun(false);
            reloadCurrent();
          }}
        />
      )}

      {newDefectPrefill && project && (
        <NewDefectModal
          project={project}
          catalog={catalog}
          versions={versions}
          users={lookups.users}
          prefill={newDefectPrefill}
          defaultVerA={currentVerAId}
          defaultVerB={currentVerBId}
          onClose={() => setNewDefectPrefill(null)}
          onSaved={() => {
            setNewDefectPrefill(null);
            reloadCurrent();
          }}
        />
      )}

      {linkingRun && (
        <LinkDefectsModal
          run={linkingRun}
          defects={defects}
          onClose={() => setLinkingRunId(null)}
          onSaved={() => {
            setLinkingRunId(null);
            reloadCurrent();
          }}
          onCreateNew={() => {
            const r = linkingRun;
            setLinkingRunId(null);
            setNewDefectPrefill({
              test_case: r.test_case,
              detected_a_id: r.version_a_id,
              detected_b_id: r.version_b_id,
              link_test_run_id: r.id,
            });
          }}
        />
      )}

      {reopenDefect && (
        <ReopenModal
          defect={reopenDefect}
          versions={versions}
          defaultVerA={currentVerAId}
          defaultVerB={currentVerBId}
          onClose={() => setReopenDefect(null)}
          onSaved={() => {
            setReopenDefect(null);
            reloadCurrent();
          }}
        />
      )}

      {showAudit && (
        <AuditModal
          issues={auditIssues}
          canWrite={canWrite}
          onClose={() => setShowAudit(false)}
          onJump={handleJumpFromAudit}
          onApplySuggestion={handleApplyAuditSuggestion}
        />
      )}

      {showCatalog && project && (
        <CatalogModal
          projectId={project.id}
          catalog={catalog}
          canWrite={canWrite}
          onClose={() => setShowCatalog(false)}
          onReload={reloadCurrent}
        />
      )}

      {importSwPlc && project && (
        <ImportSoftwareModal
          project={project}
          existingVersions={versions}
          softwareProjects={lookups.softwareProjects}
          onClose={() => setImportSwPlc(null)}
          onImported={() => {
            setImportSwPlc(null);
            reloadCurrent();
          }}
        />
      )}

      {showExport && project && (
        <QaExportModal
          project={project}
          onClose={() => setShowExport(false)}
        />
      )}
    </div>
  );
};

export default TestsPage;
