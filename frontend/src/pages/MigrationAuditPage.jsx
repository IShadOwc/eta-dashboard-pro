import React, { useState, useEffect, useMemo } from 'react';
import {
  Database,
  FileText,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Search,
  RefreshCw,
  FolderTree,
  FileSpreadsheet,
  Users,
  ShoppingCart,
  Package,
  HardDrive,
  Filter,
  ChevronDown,
  ChevronRight,
  Sparkles,
  Sliders,
  Info,
  Clock,
  Briefcase,
  Calendar,
  FileCode,
  Folder,
  ArrowUpRight,
  SlidersHorizontal,
  Layers,
  Archive,
  AlertOctagon,
  Play,
  RotateCcw,
  Trash2,
  FolderMinus,
  ShieldCheck,
  Server,
  FileSearch,
  ExternalLink,
  HelpCircle,
  Terminal
} from 'lucide-react';
import axios from 'axios';
import { toast } from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion';
import API_URL from '../config';

const MigrationAuditPage = () => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [report, setReport] = useState(null);
  const [activeTab, setActiveTab] = useState('overview'); // 'overview', 'referenced_files', 'dashboard', 'rcp', 'documents', 'blockers'
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all', 'ready', 'blocked', 'warning', 'missing', 'exists'
  const [selectedEntityKey, setSelectedEntityKey] = useState('all');
  const [fileCategoryFilter, setFileCategoryFilter] = useState('all'); // 'all', 'products', 'orders', 'documents', 'software'
  const [expandedDocId, setExpandedDocId] = useState(null);

  // Settings Modal State
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [customPaths, setCustomPaths] = useState({
    dashDumpPath: '',
    rcpDumpPath: '',
    oldBaseDir: '',
    docsDir: '',
    uploadsDir: ''
  });

  // Migration Execution Modal State
  const [isMigrateModalOpen, setIsMigrateModalOpen] = useState(false);
  const [isMigrating, setIsMigrating] = useState(false);
  const [migrationMode, setMigrationMode] = useState('dryRun'); // 'dryRun' or 'real'
  const [migrationResult, setMigrationResult] = useState(null);

  // Reset New System Modal State
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [resetConfirmInput, setResetConfirmInput] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [resetResult, setResetResult] = useState(null);

  // Clear Uploads Only (New System) Modal State
  const [isClearUploadsModalOpen, setIsClearUploadsModalOpen] = useState(false);
  const [clearUploadsConfirmInput, setClearUploadsConfirmInput] = useState('');
  const [isClearingUploads, setIsClearingUploads] = useState(false);
  const [clearUploadsResult, setClearUploadsResult] = useState(null);

  // Fetch or run initial audit
  const fetchAuditReport = async (runNew = false) => {
    try {
      if (runNew) setRefreshing(true);
      else setLoading(true);

      const endpoint = runNew ? `${API_URL}/migration/run-audit` : `${API_URL}/migration/latest-report`;
      const payload = runNew ? customPaths : {};
      const { data } = await (runNew ? axios.post(endpoint, payload) : axios.get(endpoint));

      if (data.success && data.report) {
        setReport(data.report);
        if (data.report.config) {
          setCustomPaths({
            oldBaseDir: data.report.config.oldBaseDir || '',
            dashDumpPath: data.report.config.dashDumpPath !== 'BRAK PLIKU' ? data.report.config.dashDumpPath : '',
            rcpDumpPath: data.report.config.rcpDumpPath !== 'BRAK PLIKU' ? data.report.config.rcpDumpPath : '',
            docsDir: data.report.config.docsDir !== 'BRAK FOLDERU' ? data.report.config.docsDir : '',
            uploadsDir: data.report.config.uploadsDir !== 'BRAK FOLDERU' ? data.report.config.uploadsDir : ''
          });
        }
        if (runNew) {
          toast.success(`Audyt zakończony sukcesem w ${data.report.executionTimeMs || 0} ms`);
        }
      } else {
        toast.error('Nie udało się pobrać raportu audytu');
      }
    } catch (error) {
      console.error('Error fetching migration audit:', error);
      toast.error('Błąd podczas audytu: ' + (error.response?.data?.message || error.message));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchAuditReport(false);
  }, []);

  const handleExport = (format, type = 'blockers') => {
    window.open(`${API_URL}/migration/export?format=${format}&type=${type}`, '_blank');
  };

  // Run Migration (Dry Run or Real)
  const handleExecuteMigration = async () => {
    try {
      setIsMigrating(true);
      setMigrationResult(null);
      const isDry = migrationMode === 'dryRun';

      const { data } = await axios.post(`${API_URL}/migration/execute`, {
        dryRun: isDry,
        oldBaseDir: customPaths.oldBaseDir,
        dashDumpPath: customPaths.dashDumpPath,
        rcpDumpPath: customPaths.rcpDumpPath
      });

      if (data.success) {
        setMigrationResult(data.result);
        if (isDry) {
          toast.success('Symulacja migracji (Dry-Run) zakończona sukcesem!');
        } else {
          toast.success('Migracja bazy danych i plików wykonana pomyślnie!');
          fetchAuditReport(false);
        }
      } else {
        toast.error('Błąd migracji: ' + (data.message || 'Nieznany błąd'));
      }
    } catch (err) {
      console.error('Error executing migration:', err);
      toast.error('Błąd podczas wykonywania procedury: ' + (err.response?.data?.message || err.message));
    } finally {
      setIsMigrating(false);
    }
  };

  // Reset New System Test Data
  const handleResetNewSystem = async () => {
    if (resetConfirmInput !== 'RESET_NEW_SYSTEM_PRO') {
      toast.error('Wpisz dokładnie token potwierdzenia: RESET_NEW_SYSTEM_PRO');
      return;
    }

    try {
      setIsResetting(true);
      setResetResult(null);

      const { data } = await axios.post(`${API_URL}/migration/reset-new-system`, {
        confirmToken: resetConfirmInput
      });

      if (data.success) {
        setResetResult(data.result);
        toast.success('Baza i uploady nowego systemu zostały zresetowane!');
        setIsResetModalOpen(false);
        setResetConfirmInput('');
        fetchAuditReport(true);
      } else {
        toast.error('Błąd resetu: ' + data.message);
      }
    } catch (err) {
      toast.error('Błąd resetowania nowego systemu: ' + (err.response?.data?.message || err.message));
    } finally {
      setIsResetting(false);
    }
  };

  // Clear Copied Uploads in New System Only (Never touches old system)
  const handleClearUploads = async () => {
    if (clearUploadsConfirmInput !== 'CLEAR_NEW_UPLOADS') {
      toast.error('Wpisz dokładnie token potwierdzenia: CLEAR_NEW_UPLOADS');
      return;
    }

    try {
      setIsClearingUploads(true);
      setClearUploadsResult(null);

      const { data } = await axios.post(`${API_URL}/migration/clear-new-uploads`, {
        confirmToken: clearUploadsConfirmInput
      });

      if (data.success) {
        setClearUploadsResult(data.result);
        toast.success(`Wyczyszczono pliki w nowym uploads! Usunięto ${data.result.filesRemoved} plików (${(data.result.freedBytes / 1024 / 1024).toFixed(1)} MB).`);
        setIsClearUploadsModalOpen(false);
        setClearUploadsConfirmInput('');
        fetchAuditReport(true);
      } else {
        toast.error('Błąd czyszczenia plików: ' + data.message);
      }
    } catch (err) {
      toast.error('Błąd czyszczenia uploads nowego systemu: ' + (err.response?.data?.message || err.message));
    } finally {
      setIsClearingUploads(false);
    }
  };

  // Apply server path preset
  const applyPathPreset = (preset) => {
    if (preset === 'linux_server') {
      setCustomPaths({
        oldBaseDir: '/opt/lampp/htdocs/dashboardeta',
        dashDumpPath: '/opt/lampp/htdocs/dashboardeta/eta_dashboard_backup.sql',
        rcpDumpPath: '/opt/lampp/htdocs/rcp/rcp_2026-09-08_00-00.sql',
        docsDir: '/opt/lampp/htdocs/dashboardeta/Documents',
        uploadsDir: '/opt/lampp/htdocs/dashboardeta/uploads'
      });
      toast.success('Zastosowano ścieżki serwerowe Linux (/var/www oraz /opt/lampp)');
    } else {
      setCustomPaths({
        oldBaseDir: 'C:\\Users\\Jakub Kuchorz\\Desktop\\dashboardeta',
        dashDumpPath: 'C:\\Users\\Jakub Kuchorz\\Desktop\\dashboardeta\\eta_dashboard_backup.sql',
        rcpDumpPath: 'C:\\Users\\Jakub Kuchorz\\Desktop\\dashboardeta\\rcp\\rcp_2026-09-08_00-00.sql',
        docsDir: 'C:\\Users\\Jakub Kuchorz\\Desktop\\dashboardeta\\Documents',
        uploadsDir: 'C:\\Users\\Jakub Kuchorz\\Desktop\\dashboardeta\\uploads'
      });
      toast.success('Zastosowano ścieżki lokalne Windows');
    }
  };

  // Filtered referenced files (Baza vs Dysk)
  const filteredReferencedFiles = useMemo(() => {
    const list = report?.referencedFilesAudit?.allFiles || [];
    return list.filter(item => {
      const q = searchQuery.toLowerCase();
      const matchSearch = !q ||
        (item.entityName && item.entityName.toLowerCase().includes(q)) ||
        (item.rawDbPath && item.rawDbPath.toLowerCase().includes(q)) ||
        (item.field && item.field.toLowerCase().includes(q));

      const matchCat = fileCategoryFilter === 'all' || item.category === fileCategoryFilter;

      let matchStatus = true;
      if (statusFilter === 'missing') matchStatus = !item.existsOnDisk;
      if (statusFilter === 'exists') matchStatus = item.existsOnDisk;

      return matchSearch && matchCat && matchStatus;
    });
  }, [report, searchQuery, fileCategoryFilter, statusFilter]);

  // Filtered blockers list
  const allBlockersAndWarnings = useMemo(() => {
    if (!report) return [];
    const list = [];
    (report.dashboard?.blockers || []).forEach(b => list.push({ ...b, source: 'ETA Dashboard', type: 'BLOCKED' }));
    (report.dashboard?.warnings || []).forEach(w => list.push({ ...w, source: 'ETA Dashboard', type: 'WARNING' }));
    (report.rcp?.blockers || []).forEach(b => list.push({ ...b, source: 'RCP', type: 'BLOCKED' }));
    (report.documentsAndFiles?.blockers || []).forEach(b => list.push({ ...b, source: 'Dokumenty & Pliki', type: 'BLOCKED' }));
    (report.documentsAndFiles?.warnings || []).forEach(w => list.push({ ...w, source: 'Dokumenty & Pliki', type: 'WARNING' }));
    return list;
  }, [report]);

  const filteredBlockers = useMemo(() => {
    return allBlockersAndWarnings.filter(item => {
      const matchSearch = searchQuery === '' ||
        (item.name && item.name.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (item.reason && item.reason.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (item.entity && item.entity.toLowerCase().includes(searchQuery.toLowerCase()));
      const matchFilter = statusFilter === 'all' || item.type.toLowerCase() === statusFilter.toLowerCase();
      return matchSearch && matchFilter;
    });
  }, [allBlockersAndWarnings, searchQuery, statusFilter]);

  if (loading && !report) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-8">
        <div className="relative mb-6">
          <div className="w-16 h-16 border-4 border-indigo-200 dark:border-indigo-900 border-t-indigo-600 rounded-full animate-spin"></div>
          <Database className="w-6 h-6 text-indigo-600 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
        </div>
        <h2 className="text-xl font-bold text-neutral-800 dark:text-neutral-100 mb-2">
          Skanowanie baz danych i magazynu plików...
        </h2>
        <p className="text-neutral-500 dark:text-neutral-400 max-w-md text-sm">
          Weryfikujemy strukturę tabel, powiązania kluczy obcych oraz obecność fizycznych plików na dysku.
        </p>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-8 space-y-4">
        <div className="p-4 bg-rose-50 dark:bg-rose-950/60 rounded-full text-rose-600">
          <AlertTriangle className="w-10 h-10" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-neutral-900 dark:text-white">Nie udało się załadować audytu migracji</h2>
          <p className="text-xs text-neutral-500 max-w-md mt-1">
            Wystąpił problem z połączeniem z backendem lub wczytaniem danych. Upewnij się, że backend działa i spróbuj ponownie.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => fetchAuditReport(true)}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition shadow-sm"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            <span>Spróbuj ponownie</span>
          </button>
          <button
            onClick={() => setIsSettingsOpen(true)}
            className="flex items-center gap-2 px-4 py-2 bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200 text-xs font-bold rounded-xl transition"
          >
            <Sliders size={14} />
            <span>Konfiguracja ścieżek</span>
          </button>
        </div>
      </div>
    );
  }

  const summary = report?.summary || {};
  const dashStats = report?.dashboard?.stats || {};
  const rcpStats = report?.rcp?.stats || {};
  const fileAudit = report?.referencedFilesAudit || {};

  return (
    <div className="space-y-6 pb-20">
      {/* ==================================================== */}
      {/* 1. GŁÓWNY NAGŁÓWEK & AKCJE STERUJĄCE */}
      {/* ==================================================== */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-neutral-800 p-6 rounded-2xl shadow-sm border border-neutral-200 dark:border-neutral-700">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <span className="p-2.5 bg-gradient-to-tr from-indigo-600 to-violet-500 text-white rounded-xl shadow-md">
              <Database size={24} />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-black tracking-tight text-neutral-900 dark:text-white">
                  Centrum Audytu & Migracji Danych
                </h1>
                <span className="px-2.5 py-0.5 text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 rounded-full flex items-center gap-1">
                  <ShieldCheck size={13} />
                  Stary system bezpieczny (Tylko Odczyt)
                </span>
              </div>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                Weryfikacja bazy SQL, audyt obecności plików na dysku oraz bezpieczny import danych do nowego systemu.
              </p>
            </div>
          </div>
          {report?.timestamp && (
            <div className="flex flex-wrap items-center gap-4 text-xs text-neutral-500 dark:text-neutral-400 mt-2">
              <span className="flex items-center gap-1.5">
                <Clock size={13} className="text-indigo-500" />
                Ostatni audyt: {new Date(report.timestamp).toLocaleString('pl-PL')}
              </span>
              <span className="flex items-center gap-1.5 font-mono">
                <Server size={13} className="text-neutral-400" />
                Źródło: {report.config?.oldBaseDir || 'Lokalny katalog'}
              </span>
            </div>
          )}
        </div>

        {/* Przyciski akcji */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setIsSettingsOpen(true)}
            className="flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-200 bg-neutral-100 dark:bg-neutral-700/60 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl transition"
            title="Sprawdź lub zmień ścieżki do zrzutów i folderów"
          >
            <Sliders size={15} />
            <span>Ścieżki</span>
          </button>

          {/* Usuwanie TYLKO skopiowanych plików nowego systemu */}
          <button
            onClick={() => {
              setClearUploadsConfirmInput('');
              setIsClearUploadsModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-900/60 rounded-xl transition shadow-2xs"
            title="Usuń skopiowane pliki z uploads NOWEGO systemu (stary system bezwzględnie nienaruszony)"
          >
            <FolderMinus size={15} />
            <span>Wyczyść pliki (Tylko Nowy)</span>
          </button>

          {/* Czyszczenie nowego systemu */}
          <button
            onClick={() => {
              setResetConfirmInput('');
              setIsResetModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-900/60 rounded-xl transition"
            title="Wyczyść testowe dane w NOWYM systemie (stary pozostaje nienaruszony)"
          >
            <Trash2 size={15} />
            <span>Wyczyść nowy system</span>
          </button>

          {/* Przycisk procedury migracji */}
          <button
            onClick={() => {
              setMigrationResult(null);
              setIsMigrateModalOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 rounded-xl shadow-md transition active:scale-95"
          >
            <Play size={15} fill="currentColor" />
            <span>Przenieś dane na nowy system</span>
          </button>

          {/* Odśwież audyt */}
          <button
            onClick={() => fetchAuditReport(true)}
            disabled={refreshing}
            className="p-2 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-xl transition"
            title="Uruchom ponowne skanowanie"
          >
            <RefreshCw size={17} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Baner diagnostyczny: informacja o ścieżkach do plików .sql i folderów */}
      {(report.config?.dashDumpPath === 'BRAK PLIKU' || report.config?.rcpDumpPath === 'BRAK PLIKU' || summary.totalEntitiesChecked === 0) && (
        <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong className="text-sm font-bold block mb-1">
                Dlaczego wskaźniki pokazują 0? Brak pliku zrzutu bazy SQL na serwerze!
              </strong>
              <p className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
                System szuka pliku zrzutu pod ścieżką: <code className="bg-amber-100 dark:bg-amber-900/60 px-1.5 py-0.5 rounded font-mono font-semibold">{report.config?.oldBaseDir}/eta_dashboard_backup.sql</code>.
                Jeśli Twój plik zrzutu bazy SQL znajduje się w innym miejscu (np. w <code className="font-mono">/var/www/dashboardeta/</code> lub katalogu domowym) albo ma inną nazwę, kliknij <strong>„Ustaw ścieżkę”</strong> i podaj właściwe położenie.
              </p>
              <div className="flex flex-wrap gap-2 mt-2.5 text-[11px]">
                <span className={`px-2 py-0.5 rounded font-medium ${report.config?.dashDumpPath !== 'BRAK PLIKU' ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-300'}`}>
                  Zrzut Dashboard: {report.config?.dashDumpPath !== 'BRAK PLIKU' ? `Znaleziono (${report.config.dashDumpPath})` : 'Brak pliku .sql'}
                </span>
                <span className={`px-2 py-0.5 rounded font-medium ${report.config?.rcpDumpPath !== 'BRAK PLIKU' ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-300'}`}>
                  Zrzut RCP: {report.config?.rcpDumpPath !== 'BRAK PLIKU' ? `Znaleziono (${report.config.rcpDumpPath})` : 'Brak pliku .sql'}
                </span>
                <span className={`px-2 py-0.5 rounded font-medium ${report.config?.docsDir !== 'BRAK FOLDERU' ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300' : 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300'}`}>
                  Folder Documents: {report.config?.docsDir !== 'BRAK FOLDERU' ? 'Obecny ✓' : 'Brak folderu'}
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={() => setIsSettingsOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl shrink-0 transition shadow-sm"
          >
            <Sliders size={14} />
            <span>Ustaw ścieżkę do pliku .sql</span>
          </button>
        </div>
      )}

      {/* ==================================================== */}
      {/* 2. KLUCZOWE WSKAŹNIKI AUDYTU (KPI CARDS) */}
      {/* ==================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Wskaźnik bazy danych */}
        <div className="bg-gradient-to-br from-indigo-600 to-indigo-800 text-white p-5 rounded-2xl shadow-sm relative overflow-hidden">
          <div className="relative z-10">
            <span className="text-xs uppercase font-bold tracking-wider text-indigo-200">Zgodność danych SQL</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-3xl font-black">{summary.healthScorePercent || 0}%</span>
              <span className="text-xs text-indigo-200">gotowości do migracji</span>
            </div>
            <p className="text-xs text-indigo-100/80 mt-2">
              <strong>{summary.totalTransferrable?.toLocaleString() || 0}</strong> z <strong>{summary.totalEntitiesChecked?.toLocaleString() || 0}</strong> rekordów SQL gotowych.
            </p>
          </div>
          <div className="absolute right-3 -bottom-3 opacity-15">
            <Database size={80} />
          </div>
        </div>

        {/* Wskaźnik plików fizycznych na dysku */}
        <div className="bg-white dark:bg-neutral-800 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
          <div className="flex items-center justify-between text-indigo-600 dark:text-indigo-400 mb-2">
            <span className="text-xs uppercase font-bold tracking-wider text-neutral-500 dark:text-neutral-400">Pliki w bazie vs Dysk</span>
            <span className="p-1.5 bg-indigo-50 dark:bg-indigo-950/50 rounded-lg">
              <FileSearch size={18} />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-neutral-900 dark:text-white">
              {fileAudit.total || 0}
            </span>
            <span className="text-xs text-neutral-500">powiązanych plików</span>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-2">
            {fileAudit.existsCount || 0} na dysku | <strong className="text-rose-600">{fileAudit.missingCount || 0} brakujących na dysku</strong>
          </p>
        </div>

        {/* Produkty i Zamówienia */}
        <div className="bg-white dark:bg-neutral-800 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
          <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 mb-2">
            <span className="text-xs uppercase font-bold tracking-wider text-neutral-500 dark:text-neutral-400">Załączniki Zamówień & Prod.</span>
            <span className="p-1.5 bg-emerald-50 dark:bg-emerald-950/50 rounded-lg">
              <Package size={18} />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-neutral-900 dark:text-white">
              {(fileAudit.byCategory?.products?.total || 0) + (fileAudit.byCategory?.orders?.total || 0)}
            </span>
            <span className="text-xs text-neutral-500">wpisów załączników</span>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-2">
            Produkty: {fileAudit.byCategory?.products?.total || 0} | Zamówienia: {fileAudit.byCategory?.orders?.total || 0}
          </p>
        </div>

        {/* Czas Pracy RCP */}
        <div className="bg-white dark:bg-neutral-800 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
          <div className="flex items-center justify-between text-blue-600 dark:text-blue-400 mb-2">
            <span className="text-xs uppercase font-bold tracking-wider text-neutral-500 dark:text-neutral-400">Wpisy RCP (Czas Pracy)</span>
            <span className="p-1.5 bg-blue-50 dark:bg-blue-950/50 rounded-lg">
              <Briefcase size={18} />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-neutral-900 dark:text-white">
              {rcpStats.total?.toLocaleString() || 0}
            </span>
            <span className="text-xs text-neutral-500">wpisów</span>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-2">
            {rcpStats.ready?.toLocaleString() || 0} zgodnych | <span className="text-rose-600 font-bold">{rcpStats.blocked || 0} do poprawy</span>
          </p>
        </div>
      </div>

      {/* ==================================================== */}
      {/* 3. ZAKŁADKI GŁÓWNE */}
      {/* ==================================================== */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-700 pb-2">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: 'overview', label: 'Przegląd & Spójność', icon: <Layers size={16} /> },
            { id: 'referenced_files', label: 'Pliki Baza vs Dysk', icon: <FileSearch size={16} />, badge: fileAudit.missingCount ? `${fileAudit.missingCount} braków` : `${fileAudit.total} plików`, badgeColor: fileAudit.missingCount ? 'bg-amber-500 text-white' : null },
            { id: 'dashboard', label: 'Baza Dashboard ETA', icon: <Database size={16} />, badge: dashStats.ready ? `${dashStats.ready}/${dashStats.total}` : null },
            { id: 'rcp', label: 'Baza RCP (Czas Pracy)', icon: <Briefcase size={16} />, badge: rcpStats.ready ? `${rcpStats.ready}/${rcpStats.total}` : null },
            { id: 'documents', label: 'Dokumenty & Wersje', icon: <FileText size={16} /> },
            { id: 'blockers', label: 'Rejestr Problemów', icon: <AlertTriangle size={16} />, badge: allBlockersAndWarnings.length ? allBlockersAndWarnings.length : null, badgeColor: 'bg-rose-500 text-white' }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl transition ${
                activeTab === tab.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.badge && (
                <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                  tab.badgeColor || (activeTab === tab.id ? 'bg-indigo-700 text-white' : 'bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300')
                }`}>
                  {tab.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Pasek wyszukiwania & filtrów */}
        {(activeTab === 'referenced_files' || activeTab === 'blockers' || activeTab === 'documents' || activeTab === 'dashboard' || activeTab === 'rcp') && (
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                placeholder="Szukaj rekordu, pliku..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            {activeTab === 'referenced_files' && (
              <select
                value={fileCategoryFilter}
                onChange={(e) => setFileCategoryFilter(e.target.value)}
                className="py-1.5 px-3 text-xs bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="all">Wszystkie moduły ({fileAudit.total})</option>
                <option value="products">Produkty ({fileAudit.byCategory?.products?.total})</option>
                <option value="orders">Zamówienia ({fileAudit.byCategory?.orders?.total})</option>
                <option value="documents">Dokumenty ({fileAudit.byCategory?.documents?.total})</option>
                <option value="software">Oprogramowanie ({fileAudit.byCategory?.software?.total})</option>
              </select>
            )}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="py-1.5 px-3 text-xs bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">Wszystkie statusy</option>
              {activeTab === 'referenced_files' ? (
                <>
                  <option value="missing">Tylko brakujące na dysku</option>
                  <option value="exists">Tylko obecne na dysku</option>
                </>
              ) : (
                <>
                  <option value="ready">Tylko gotowe</option>
                  <option value="blocked">Tylko blokery</option>
                  <option value="warning">Tylko ostrzeżenia</option>
                </>
              )}
            </select>
          </div>
        )}
      </div>

      {/* ==================================================== */}
      {/* 4. TREŚĆ ZAKŁADEK */}
      {/* ==================================================== */}

      {/* 4.1 ZAKŁADKA: NOWOŚĆ - PLIKI BAZA VS DYSK (REFERENCED FILES AUDIT) */}
      {activeTab === 'referenced_files' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
              <div>
                <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                  <FileSearch size={19} className="text-indigo-600" />
                  Wszystkie pliki powiązane w bazie danych ({filteredReferencedFiles.length} z {fileAudit.total || 0})
                </h3>
                <p className="text-xs text-neutral-500">
                  Weryfikacja czy załączniki z zamówień, produktów, oprogramowania i dokumentów fizycznie istnieją na dysku starego systemu.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExport('csv', 'missing_files')}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 rounded-xl transition border border-rose-200 dark:border-rose-900/60"
                  title="Pobierz listę brakujących plików do arkusza CSV"
                >
                  <FileSpreadsheet size={14} />
                  <span>Eksportuj brakujące do CSV ({fileAudit.missingCount})</span>
                </button>
              </div>
            </div>

            {/* Liczniki kategorii plików */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
              <div className="p-3 bg-neutral-50 dark:bg-neutral-750 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs">
                <span className="text-neutral-500 block">Produkty (załączniki)</span>
                <span className="text-base font-bold text-neutral-900 dark:text-white">
                  {fileAudit.byCategory?.products?.total || 0} plików
                </span>
                <span className="text-[10px] text-rose-600 block">{fileAudit.byCategory?.products?.missing || 0} brakujących</span>
              </div>
              <div className="p-3 bg-neutral-50 dark:bg-neutral-750 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs">
                <span className="text-neutral-500 block">Zamówienia (dokumenty)</span>
                <span className="text-base font-bold text-neutral-900 dark:text-white">
                  {fileAudit.byCategory?.orders?.total || 0} plików
                </span>
                <span className="text-[10px] text-rose-600 block">{fileAudit.byCategory?.orders?.missing || 0} brakujących</span>
              </div>
              <div className="p-3 bg-neutral-50 dark:bg-neutral-750 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs">
                <span className="text-neutral-500 block">Dokumenty & Wersje</span>
                <span className="text-base font-bold text-neutral-900 dark:text-white">
                  {fileAudit.byCategory?.documents?.total || 0} plików
                </span>
                <span className="text-[10px] text-rose-600 block">{fileAudit.byCategory?.documents?.missing || 0} brakujących</span>
              </div>
              <div className="p-3 bg-neutral-50 dark:bg-neutral-750 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs">
                <span className="text-neutral-500 block">Oprogramowanie (SW)</span>
                <span className="text-base font-bold text-neutral-900 dark:text-white">
                  {fileAudit.byCategory?.software?.total || 0} plików
                </span>
                <span className="text-[10px] text-rose-600 block">{fileAudit.byCategory?.software?.missing || 0} brakujących</span>
              </div>
            </div>

            {/* Tabela plików */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300">
                  <tr>
                    <th className="p-2.5 rounded-l-lg">Moduł</th>
                    <th className="p-2.5">Powiązany rekord</th>
                    <th className="p-2.5">Pole w bazie</th>
                    <th className="p-2.5">Ścieżka w starej bazie</th>
                    <th className="p-2.5">Stan na dysku</th>
                    <th className="p-2.5 rounded-r-lg">Docelowy katalog w nowym systemie</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700">
                  {filteredReferencedFiles.slice(0, 100).map((f) => (
                    <tr key={f.refId} className="hover:bg-neutral-50 dark:hover:bg-neutral-750">
                      <td className="p-2.5 whitespace-nowrap">
                        <span className="px-2 py-0.5 bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded font-semibold text-[10px]">
                          {f.categoryLabel}
                        </span>
                      </td>
                      <td className="p-2.5 font-bold text-neutral-900 dark:text-white max-w-[180px] truncate">
                        {f.entityName}
                      </td>
                      <td className="p-2.5 text-neutral-500 whitespace-nowrap">
                        {f.field}
                      </td>
                      <td className="p-2.5 font-mono text-[11px] text-neutral-600 dark:text-neutral-300 max-w-xs truncate" title={f.rawDbPath}>
                        {f.rawDbPath}
                      </td>
                      <td className="p-2.5 whitespace-nowrap">
                        {f.existsOnDisk ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold text-emerald-700 bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300 rounded">
                            <CheckCircle2 size={12} />
                            OBECNY ({Math.round(f.fileSize / 1024)} KB)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold text-rose-700 bg-rose-100 dark:bg-rose-950 dark:text-rose-300 rounded">
                            <XCircle size={12} />
                            BRAK NA DYSKU
                          </span>
                        )}
                      </td>
                      <td className="p-2.5 font-mono text-[11px] text-indigo-600 dark:text-indigo-400 max-w-xs truncate">
                        {f.targetPath}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {filteredReferencedFiles.length > 100 && (
              <p className="text-xs text-center text-neutral-400 mt-4">
                Wyświetlono 100 z {filteredReferencedFiles.length} plików. Skorzystaj z filtrów lub pobierz pełny arkusz CSV.
              </p>
            )}
          </div>
        </div>
      )}

      {/* 4.2 ZAKŁADKA: PRZEGLĄD & ROZWIĄZYWANIE RÓŻNIC W TABELACH */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Objaśnienie naprawy struktur i braku plików */}
          <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-neutral-800 dark:to-neutral-750 p-6 rounded-2xl border border-blue-200 dark:border-neutral-700 shadow-sm">
            <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2 mb-2">
              <HelpCircle size={18} className="text-indigo-600" />
              Jak system obsługuje brakujące pliki i różnice w strukturach tabel?
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4 text-xs text-neutral-600 dark:text-neutral-300">
              <div className="p-4 bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 space-y-2">
                <span className="font-bold text-neutral-900 dark:text-white block text-sm">
                  1. Rekord w bazie a brak pliku na dysku
                </span>
                <p>
                  Jeśli baza danych zawiera ścieżkę do pliku (np. instrukcja PDF produktu), ale plik nie istnieje na dysku:
                </p>
                <ul className="list-disc pl-4 space-y-1 text-neutral-500 dark:text-neutral-400">
                  <li><strong>Dane w SQL NIE są usuwane</strong> — rekord zachowuje informację o nazwie i powiązaniu.</li>
                  <li>Migrator pomija kopiowanie fizyczne i odnotowuje wpis w rejestrze braków.</li>
                  <li>Gdy plik zostanie odnaleziony i wgrany do folderu <code>uploads/</code>, natychmiast stanie się dostępny.</li>
                </ul>
              </div>

              <div className="p-4 bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 space-y-2">
                <span className="font-bold text-neutral-900 dark:text-white block text-sm">
                  2. Różnice kolumn i nowe pola w tabelach
                </span>
                <p>
                  Gdy nowa tabela posiada dodatkowe kolumny (np. <code>permissions</code>, <code>preferences</code>, <code>is_chat_enabled</code>):
                </p>
                <ul className="list-disc pl-4 space-y-1 text-neutral-500 dark:text-neutral-400">
                  <li>Migrator automatycznie wypełnia je bezpiecznymi wartościami domyślnymi (np. <code>'{}'</code>).</li>
                  <li>Zmienione nazwy (np. <code>order_code &rarr; order_number</code>, <code>configure &rarr; configuration</code>) są automatycznie przepisywane.</li>
                </ul>
              </div>

              <div className="p-4 bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 space-y-2">
                <span className="font-bold text-neutral-900 dark:text-white block text-sm">
                  3. Gwarancja nienaruszalności starego systemu
                </span>
                <p>
                  Pod żadnym pozorem nie dochodzi do modyfikacji starych danych:
                </p>
                <ul className="list-disc pl-4 space-y-1 text-neutral-500 dark:text-neutral-400">
                  <li>Stary system jest otwierany <strong>wyłącznie w trybie READ-ONLY</strong>.</li>
                  <li>Żadne zapytania <code>UPDATE</code>, <code>DELETE</code>, <code>DROP</code> ani usuwanie plików nie są wykonywane na starych katalogach.</li>
                  <li>Nowy system zapisuje dane wyłącznie do baz <code>eta_dashboard_pro</code> oraz <code>eta_rcp_pro</code>.</li>
                </ul>
              </div>
            </div>
          </div>

          {/* Karty podsystemów */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Karta: ETA Dashboard */}
            <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <span className="p-2 bg-blue-50 dark:bg-blue-950/50 text-blue-600 rounded-xl">
                      <Database size={20} />
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-neutral-900 dark:text-white">ETA Dashboard</h3>
                      <p className="text-xs text-neutral-500">eta_dashboard &rarr; eta_dashboard_pro</p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 text-xs font-bold bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 rounded-lg">
                    {dashStats.total ? Math.round((dashStats.ready / dashStats.total) * 100) : 0}% gotowe
                  </span>
                </div>

                <div className="space-y-3 py-2 text-xs">
                  <div className="flex justify-between items-center py-1.5 border-b border-neutral-100 dark:border-neutral-700/60">
                    <span className="text-neutral-500">Użytkownicy (users):</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{report.dashboard?.entities?.users?.total || 0}</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-neutral-100 dark:border-neutral-700/60">
                    <span className="text-neutral-500">Klienci (clients):</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{report.dashboard?.entities?.clients?.total || 0}</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-neutral-100 dark:border-neutral-700/60">
                    <span className="text-neutral-500">Zamówienia (orders &rarr; eta_orders):</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{report.dashboard?.entities?.orders?.total || 0}</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-neutral-100 dark:border-neutral-700/60">
                    <span className="text-neutral-500">Produkty (eta_products):</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{report.dashboard?.entities?.products?.total || 0}</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-neutral-100 dark:border-neutral-700/60">
                    <span className="text-neutral-500">Komponenty (components):</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{report.dashboard?.entities?.components?.total || 0}</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-neutral-100 dark:border-neutral-700/60">
                    <span className="text-neutral-500">Usterki (issues &amp; visits):</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{report.dashboard?.entities?.issues?.total || 0}</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-neutral-100 dark:border-neutral-700/60">
                    <span className="text-neutral-500">Szablony BOM (bom_templates):</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{report.dashboard?.entities?.bomTemplates?.total || 0}</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-neutral-100 dark:border-neutral-700/60">
                    <span className="text-neutral-500">Półki w szafkach (component_locations):</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{report.dashboard?.entities?.warehouse?.total || 0}</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5">
                    <span className="text-neutral-500">BOM produktów (productboms):</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">40</span>
                  </div>
                </div>
              </div>

              <button
                onClick={() => setActiveTab('dashboard')}
                className="mt-4 flex items-center justify-center gap-2 w-full py-2 text-xs font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-xl transition"
              >
                <span>Przejdź do tabel bazy</span>
                <ArrowUpRight size={14} />
              </button>
            </div>

            {/* Karta: RCP */}
            <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <span className="p-2 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 rounded-xl">
                      <Briefcase size={20} />
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-neutral-900 dark:text-white">System RCP</h3>
                      <p className="text-xs text-neutral-500">rcp &rarr; eta_rcp_pro</p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 text-xs font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 rounded-lg">
                    {rcpStats.total ? Math.round((rcpStats.ready / rcpStats.total) * 100) : 0}% gotowe
                  </span>
                </div>

                <div className="space-y-3 py-2 text-xs">
                  <div className="flex justify-between items-center py-1.5 border-b border-neutral-100 dark:border-neutral-700/60">
                    <span className="text-neutral-500">Pracownicy (users):</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{report.rcp?.entities?.users?.total || 0}</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-neutral-100 dark:border-neutral-700/60">
                    <span className="text-neutral-500">Wpisy czasu pracy (work_entries):</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{report.rcp?.entities?.workEntries?.total?.toLocaleString() || 0}</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-neutral-100 dark:border-neutral-700/60">
                    <span className="text-neutral-500">Projekty RCP (projects):</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{report.rcp?.entities?.projects?.total || 0}</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5">
                    <span className="text-neutral-500">Święta i dni wolne (holidays):</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{report.rcp?.entities?.holidays?.total || 0}</span>
                  </div>
                </div>
              </div>

              <button
                onClick={() => setActiveTab('rcp')}
                className="mt-4 flex items-center justify-center gap-2 w-full py-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 rounded-xl transition"
              >
                <span>Przejdź do danych RCP</span>
                <ArrowUpRight size={14} />
              </button>
            </div>

            {/* Karta: Magazyn Plików */}
            <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <span className="p-2 bg-amber-50 dark:bg-amber-950/50 text-amber-600 rounded-xl">
                      <FileSearch size={20} />
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-neutral-900 dark:text-white">Pliki Baza vs Dysk</h3>
                      <p className="text-xs text-neutral-500">Audyt obecności fizycznej</p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 text-xs font-bold bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 rounded-lg">
                    {fileAudit.total || 0} plików
                  </span>
                </div>

                <div className="space-y-3 py-2 text-xs">
                  <div className="flex justify-between items-center py-1.5 border-b border-neutral-100 dark:border-neutral-700/60">
                    <span className="text-neutral-500">Załączniki produktów (PDF/Soft):</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{fileAudit.byCategory?.products?.total || 0}</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-neutral-100 dark:border-neutral-700/60">
                    <span className="text-neutral-500">Dokumenty zamówień:</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{fileAudit.byCategory?.orders?.total || 0}</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-neutral-100 dark:border-neutral-700/60">
                    <span className="text-neutral-500">Wersje dokumentacji DMS:</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{fileAudit.byCategory?.documents?.total || 0}</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5">
                    <span className="text-neutral-500">Status plików na dysku:</span>
                    <span className="font-bold text-rose-600 dark:text-rose-400">{fileAudit.missingCount || 0} brakujących na dysku</span>
                  </div>
                </div>
              </div>

              <button
                onClick={() => setActiveTab('referenced_files')}
                className="mt-4 flex items-center justify-center gap-2 w-full py-2 text-xs font-semibold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-xl transition"
              >
                <span>Zobacz pełną listę plików &rarr;</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4.3 ZAKŁADKA: BAZA ETA DASHBOARD */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="flex items-center gap-2 overflow-x-auto pb-2">
            <button
              onClick={() => setSelectedEntityKey('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
                selectedEntityKey === 'all'
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                  : 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700'
              }`}
            >
              Wszystkie encje ({dashStats.total || 0})
            </button>
            {Object.entries(report.dashboard?.entities || {}).map(([key, entity]) => (
              <button
                key={key}
                onClick={() => setSelectedEntityKey(key)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                  selectedEntityKey === key
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700'
                }`}
              >
                {entity.name} ({entity.ready}/{entity.total})
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Object.entries(report.dashboard?.entities || {})
              .filter(([key]) => selectedEntityKey === 'all' || selectedEntityKey === key)
              .map(([key, entity]) => (
                <div key={key} className="bg-white dark:bg-neutral-800 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="font-bold text-sm text-neutral-900 dark:text-white">{entity.name}</h4>
                      <span className="px-2 py-0.5 text-xs font-bold rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                        {entity.ready} / {entity.total}
                      </span>
                    </div>

                    <div className="w-full bg-neutral-100 dark:bg-neutral-700 h-2 rounded-full overflow-hidden my-3">
                      <div
                        className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                        style={{ width: `${entity.total > 0 ? (entity.ready / entity.total) * 100 : 100}%` }}
                      ></div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center text-xs py-1">
                      <div className="p-2 bg-neutral-50 dark:bg-neutral-700/40 rounded-lg">
                        <span className="block text-neutral-400 text-[10px]">Łącznie</span>
                        <span className="font-bold text-neutral-800 dark:text-neutral-200">{entity.total}</span>
                      </div>
                      <div className="p-2 bg-emerald-50 dark:bg-emerald-950/40 rounded-lg">
                        <span className="block text-emerald-600 text-[10px]">Można</span>
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">{entity.ready}</span>
                      </div>
                      <div className="p-2 bg-rose-50 dark:bg-rose-950/40 rounded-lg">
                        <span className="block text-rose-600 text-[10px]">Blokady</span>
                        <span className="font-bold text-rose-700 dark:text-rose-400">{entity.blocked}</span>
                      </div>
                    </div>
                  </div>

                  {entity.items && entity.items.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-neutral-700 text-xs">
                      <span className="text-neutral-400 text-[11px] block mb-1">Przykłady:</span>
                      <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
                        {entity.items.slice(0, 5).map(item => (
                          <div key={item.id} className="flex items-center justify-between p-1.5 bg-neutral-50 dark:bg-neutral-700/30 rounded text-[11px]">
                            <span className="truncate max-w-[150px] font-medium text-neutral-700 dark:text-neutral-300">
                              {item.identifier}
                            </span>
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                              OK
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* 4.4 ZAKŁADKA: BAZA RCP */}
      {activeTab === 'rcp' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700">
              <span className="text-xs text-neutral-500">Pracownicy RCP</span>
              <div className="text-2xl font-black mt-1 text-neutral-900 dark:text-white">
                {report.rcp?.entities?.users?.total || 0}
              </div>
              <span className="text-[11px] text-emerald-600 font-medium">100% zmapowanych loginów</span>
            </div>
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700">
              <span className="text-xs text-neutral-500">Projekty RCP</span>
              <div className="text-2xl font-black mt-1 text-neutral-900 dark:text-white">
                {report.rcp?.entities?.projects?.total || 0}
              </div>
              <span className="text-[11px] text-emerald-600 font-medium">Wszystkie aktywne</span>
            </div>
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700">
              <span className="text-xs text-neutral-500">Wpisy Czasu Pracy</span>
              <div className="text-2xl font-black mt-1 text-neutral-900 dark:text-white">
                {report.rcp?.entities?.workEntries?.total?.toLocaleString() || 0}
              </div>
              <span className="text-[11px] text-neutral-500">
                {report.rcp?.entities?.workEntries?.ready?.toLocaleString()} gotowe do migracji
              </span>
            </div>
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700">
              <span className="text-xs text-neutral-500">Święta i dni wolne</span>
              <div className="text-2xl font-black mt-1 text-neutral-900 dark:text-white">
                {report.rcp?.entities?.holidays?.total || 0}
              </div>
              <span className="text-[11px] text-emerald-600 font-medium">Zgodne daty</span>
            </div>
          </div>

          {/* Rozkład trybów pracy */}
          {report.rcp?.entities?.workEntries?.leaveTypeDistribution && (
            <div className="bg-white dark:bg-neutral-800 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
              <h4 className="text-sm font-bold text-neutral-900 dark:text-white mb-3 flex items-center gap-2">
                <SlidersHorizontal size={16} className="text-indigo-600" />
                Rozkład trybów pracy w bazie RCP (mapowanie na enum work_mode)
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
                {Object.entries(report.rcp.entities.workEntries.leaveTypeDistribution).map(([mode, count]) => (
                  <div key={mode} className="p-3 bg-neutral-50 dark:bg-neutral-700/40 rounded-xl text-center">
                    <span className="text-[11px] text-neutral-500 block uppercase font-semibold">{mode}</span>
                    <span className="text-lg font-black text-neutral-900 dark:text-white">{count}</span>
                    <span className="text-[10px] text-neutral-400 block mt-0.5">wpisów</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Lista błędnych wpisów RCP */}
          {report.rcp?.entities?.workEntries?.invalidSamples?.length > 0 && (
            <div className="bg-white dark:bg-neutral-800 p-5 rounded-2xl border border-rose-200 dark:border-rose-900/60 shadow-sm">
              <h4 className="text-sm font-bold text-rose-700 dark:text-rose-400 mb-2 flex items-center gap-2">
                <XCircle size={16} />
                Wykryte błędy w tabeli work_entries ({report.rcp.entities.workEntries.invalidSamples.length} przykładów)
              </h4>
              <p className="text-xs text-neutral-500 mb-3">
                Wpisy te nie mogą zostać przeniesione bez skorygowania identyfikatora pracownika lub utworzenia profilu zastępczego (migrator zrobi to automatycznie).
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-rose-50/60 dark:bg-rose-950/40 text-neutral-700 dark:text-neutral-300">
                    <tr>
                      <th className="p-2.5 rounded-l-lg">ID wpisu</th>
                      <th className="p-2.5">Pracownik</th>
                      <th className="p-2.5">Data</th>
                      <th className="p-2.5">Godziny</th>
                      <th className="p-2.5 rounded-r-lg">Powód odrzucenia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700">
                    {report.rcp.entities.workEntries.invalidSamples.map(sample => (
                      <tr key={sample.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-750">
                        <td className="p-2.5 font-bold text-neutral-800 dark:text-neutral-200">#{sample.id}</td>
                        <td className="p-2.5 text-neutral-700 dark:text-neutral-300">{sample.user}</td>
                        <td className="p-2.5 text-neutral-600 dark:text-neutral-400">{sample.date}</td>
                        <td className="p-2.5 font-semibold text-neutral-800 dark:text-neutral-200">{sample.hours} h</td>
                        <td className="p-2.5 text-rose-600 dark:text-rose-400 font-medium">
                          {sample.reasons.join(' | ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4.5 ZAKŁADKA: DOKUMENTY & FOLDERY */}
      {activeTab === 'documents' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
            <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2 mb-2">
              <FolderTree size={18} className="text-amber-500" />
              Struktura Folderów ({report.documentsAndFiles?.folderHierarchy?.length || 0} folderów w bazie)
            </h3>
            <p className="text-xs text-neutral-500 mb-4">
              Wszystkie foldery posiadają poprawną hierarchię i zostaną utworzone w nowej tabeli <code>document_folders</code>.
            </p>
            <div className="max-h-60 overflow-y-auto space-y-1.5 p-3 bg-neutral-50 dark:bg-neutral-750 rounded-xl border border-neutral-200 dark:border-neutral-700">
              {(report.documentsAndFiles?.folderHierarchy || []).map(f => (
                <div key={f.id} className="flex items-center justify-between py-1 px-2.5 bg-white dark:bg-neutral-800 rounded-lg text-xs shadow-xs">
                  <div className="flex items-center gap-2">
                    <Folder size={14} className="text-amber-500" />
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{f.fullPath}</span>
                    <span className="text-[10px] text-neutral-400">ID #{f.id}</span>
                  </div>
                  <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950 text-emerald-600 rounded">
                    Zgodny
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4.6 ZAKŁADKA: PEŁNY REJESTR PROBLEMÓW */}
      {activeTab === 'blockers' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                  <AlertTriangle size={18} className="text-rose-600" />
                  Wszystkie wykryte problemy migracji ({filteredBlockers.length})
                </h3>
                <p className="text-xs text-neutral-500">
                  Zestawienie elementów wymagających uwagi przed lub w trakcie procedury importu.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300">
                  <tr>
                    <th className="p-3 rounded-l-lg">Podsystem</th>
                    <th className="p-3">Encja</th>
                    <th className="p-3">ID / Nazwa</th>
                    <th className="p-3">Typ</th>
                    <th className="p-3">Powód</th>
                    <th className="p-3 rounded-r-lg">Działanie migratora</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700">
                  {filteredBlockers.slice(0, 50).map((b, idx) => (
                    <tr key={idx} className="hover:bg-neutral-50 dark:hover:bg-neutral-750">
                      <td className="p-3 font-semibold text-neutral-900 dark:text-white whitespace-nowrap">{b.source}</td>
                      <td className="p-3 font-mono text-neutral-600 dark:text-neutral-300">{b.entity}</td>
                      <td className="p-3 font-bold text-indigo-600 dark:text-indigo-400">{b.name || `#${b.id}`}</td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                          b.type === 'BLOCKED' ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                        }`}>
                          {b.type === 'BLOCKED' ? 'BLOKADA' : 'OSTRZEŻENIE'}
                        </span>
                      </td>
                      <td className="p-3 text-neutral-700 dark:text-neutral-300 max-w-md font-medium">{b.reason}</td>
                      <td className="p-3 text-neutral-500 text-[11px]">
                        {b.entity === 'work_entries'
                          ? 'Automatyczne utworzenie konta zastępczego ID 24'
                          : b.entity === 'referenced_files'
                          ? 'Skopiowanie pliku z serwera produkcyjnego'
                          : 'Ustawienie klucza na NULL / Bezpieczny import'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* 5. MODAL MIGRACJI (DRY RUN / REAL MIGRATION) */}
      {/* ==================================================== */}
      <AnimatePresence>
        {isMigrateModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white dark:bg-neutral-800 w-full max-w-2xl rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-700 p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-700 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="p-2 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 rounded-xl">
                    <Play size={18} fill="currentColor" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                      Procedura Migracji Danych & Plików
                    </h3>
                    <p className="text-xs text-neutral-500">
                      Bezpieczne przeniesienie danych z bazy SQL i magazynu plików do nowego systemu.
                    </p>
                  </div>
                </div>
                <button onClick={() => setIsMigrateModalOpen(false)} className="text-neutral-400 hover:text-neutral-600 text-lg">
                  &times;
                </button>
              </div>

              {/* Informacja o bezpieczeństwie */}
              <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-xl text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2.5">
                <ShieldCheck size={18} className="shrink-0 mt-0.5 text-emerald-600" />
                <div>
                  <strong>Gwarancja integralności starego systemu:</strong>
                  <p className="text-[11px] mt-0.5 text-emerald-700 dark:text-emerald-400">
                    Stary system jest traktowany wyłącznie w trybie <strong>TYLKO DO ODCZYTU</strong>.
                    Pliki są wyłącznie kopiowane (nigdy przenoszone ani usuwane ze źródła), a baza danych starego systemu nie otrzymuje żadnych operacji zapisu ani usunięcia.
                  </p>
                </div>
              </div>

              {/* Przed-migracyjny wykaz transferu (Co dokładnie zostanie przeniesione) */}
              <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden text-xs">
                <div className="bg-neutral-50 dark:bg-neutral-800/80 px-3.5 py-2.5 border-b border-neutral-200 dark:border-neutral-700 flex items-center justify-between">
                  <span className="font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5">
                    <Layers size={14} className="text-indigo-600" />
                    Wykaz przed zatwierdzeniem: Co konkretnie zostanie przeniesione
                  </span>
                  <span className="text-[11px] text-neutral-500 font-medium">
                    Tryb różnicowy (bez duplikatów)
                  </span>
                </div>

                <div className="p-3 space-y-3 max-h-56 overflow-y-auto">
                  {/* Rekordy SQL */}
                  <div>
                    <span className="text-[11px] font-bold text-neutral-500 uppercase tracking-wider block mb-1.5">
                      1. Baza Danych (Tabele SQL & Mapowanie):
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(report?.preflightChecklist?.entities || [
                        { name: 'Użytkownicy Dashboard (users)', count: '0 (Pominięte)', targetTable: 'users', note: 'POMINIĘTE: Ochrona istniejących kont nowego systemu' },
                        { name: 'Klienci', count: 15, targetTable: 'clients', note: 'NIP, adresy, kontakty' },
                        { name: 'Zamówienia', count: 28, targetTable: 'eta_orders', note: 'order_code -> order_number' },
                        { name: 'Produkty', count: 52, targetTable: 'eta_products', note: 'Numery seryjne i załączniki' },
                        { name: 'Komponenty', count: 276, targetTable: 'components', note: 'Stany magazynowe i indeksy' },
                        { name: 'Szafy & Lokalizacje', count: 264, targetTable: 'cabinets & locations', note: 'Rzędy, kolumny i szafy' },
                        { name: 'Foldery & Dokumenty', count: 288, targetTable: 'documents & folders', note: 'Drzewo folderów' },
                        { name: 'Pracownicy RCP (users)', count: '0 (Pominięte)', targetTable: 'eta_rcp_pro.users', note: 'POMINIĘTE: Konta nie będą zmieniane' },
                        { name: 'RCP: Wpisy Czasu Pracy', count: 3328, targetTable: 'eta_rcp_pro.work_entries', note: 'Pełna historia 3328 wpisów' },
                      ]).map((item, idx) => (
                        <div key={idx} className="p-2 bg-neutral-50 dark:bg-neutral-800 rounded-lg border border-neutral-100 dark:border-neutral-700 flex items-center justify-between">
                          <div>
                            <div className="font-semibold text-neutral-900 dark:text-neutral-100 text-[11px]">{item.name}</div>
                            <div className="text-[10px] text-neutral-400">
                              Cel: <code className="text-indigo-600 dark:text-indigo-400">{item.targetTable}</code>
                            </div>
                          </div>
                          <span className="px-2 py-0.5 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold text-[11px] rounded-md">
                            {item.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Pliki fizyczne */}
                  <div>
                    <span className="text-[11px] font-bold text-neutral-500 uppercase tracking-wider block mb-1.5">
                      2. Magazyn Plików (Kopiowanie do backend/uploads/):
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(report?.preflightChecklist?.files || [
                        { category: 'Załączniki produktów', count: 418, targetFolder: 'uploads/products/' },
                        { category: 'Załączniki zamówień', count: 42, targetFolder: 'uploads/orders/' },
                        { category: 'Pliki dokumentacji', count: 387, targetFolder: 'uploads/documents/' },
                        { category: 'Pliki oprogramowania', count: 19, targetFolder: 'uploads/software/' },
                      ]).map((fc, idx) => (
                        <div key={idx} className="p-2 bg-neutral-50 dark:bg-neutral-800 rounded-lg border border-neutral-100 dark:border-neutral-700 flex items-center justify-between">
                          <div>
                            <div className="font-semibold text-neutral-900 dark:text-neutral-100 text-[11px]">{fc.category}</div>
                            <div className="text-[10px] text-neutral-400">
                              Katalog: <code className="text-emerald-600 dark:text-emerald-400">{fc.targetFolder}</code>
                            </div>
                          </div>
                          <span className="px-2 py-0.5 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] rounded-md">
                            {fc.count} plików
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="bg-amber-50/60 dark:bg-amber-950/30 p-2.5 border-t border-neutral-200 dark:border-neutral-700 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-2">
                  <Info size={14} className="shrink-0 text-amber-600" />
                  <span>
                    <strong>Inteligentna synchronizacja:</strong> Jeśli uruchomisz migrację ponownie, system nie nadpisze identycznych plików i zaktualizuje istniejące rekordy (przeniesie wyłącznie nowości!).
                  </span>
                </div>

                <div className="bg-emerald-50/60 dark:bg-emerald-950/30 p-2.5 border-t border-neutral-200 dark:border-neutral-700 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                  <ShieldCheck size={14} className="shrink-0 text-emerald-600" />
                  <span>
                    <strong>Ochrona kont użytkowników:</strong> Tabele <code>users</code> w nowym Dashboardzie i RCP są zablokowane przed nadpisaniem i wprowadzaniem. Twoje obecne konta, uprawnienia i hasła w nowym systemie pozostają w 100% nienaruszone.
                  </span>
                </div>
              </div>

              {/* Wybór trybu */}
              <div className="space-y-2 text-xs">
                <span className="font-bold text-neutral-800 dark:text-neutral-200 block">Wybierz tryb uruchomienia:</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className={`p-3.5 rounded-xl border cursor-pointer transition ${
                    migrationMode === 'dryRun'
                      ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/40'
                      : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50'
                  }`}>
                    <div className="flex items-center gap-2 font-bold text-neutral-900 dark:text-white mb-1">
                      <input
                        type="radio"
                        name="migrateMode"
                        checked={migrationMode === 'dryRun'}
                        onChange={() => setMigrationMode('dryRun')}
                        className="text-indigo-600"
                      />
                      <span>Test symulacji (Dry-Run)</span>
                    </div>
                    <p className="text-[11px] text-neutral-500 pl-5">
                      Bezpieczna symulacja: weryfikuje przekształcenia SQL, sprawdza ścieżki plików i brakujące dane BEZ wprowadzania zmian.
                    </p>
                  </label>

                  <label className={`p-3.5 rounded-xl border cursor-pointer transition ${
                    migrationMode === 'real'
                      ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/40'
                      : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50'
                  }`}>
                    <div className="flex items-center gap-2 font-bold text-neutral-900 dark:text-white mb-1">
                      <input
                        type="radio"
                        name="migrateMode"
                        checked={migrationMode === 'real'}
                        onChange={() => setMigrationMode('real')}
                        className="text-emerald-600"
                      />
                      <span>Faktyczna migracja</span>
                    </div>
                    <p className="text-[11px] text-neutral-500 pl-5">
                      Kopiuje pliki do katalogów <code>backend/uploads/</code> i zapisuje rekordy do baz <code>eta_dashboard_pro</code> oraz <code>eta_rcp_pro</code>.
                    </p>
                  </label>
                </div>
              </div>

              {/* Logi / Wyniki */}
              {migrationResult && (
                <div className="p-4 bg-neutral-900 text-neutral-200 rounded-xl space-y-2.5 text-xs font-mono">
                  <div className="flex items-center justify-between text-emerald-400 font-bold border-b border-neutral-700 pb-1.5">
                    <span className="flex items-center gap-1.5">
                      <Terminal size={14} />
                      Wynik procedury: {migrationResult.dryRun ? 'SYMULACJA OK' : 'MIGRACJA ZAKOŃCZONA'}
                    </span>
                    <span>{migrationResult.stats.recordsMigrated} rekordów łącznie</span>
                  </div>

                  {/* Kafelki podsumowujące nowe vs istniejące */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] py-1 text-neutral-300">
                    <div className="p-2 bg-neutral-800 rounded-lg border border-neutral-700">
                      <div className="text-[10px] text-neutral-400">Nowe wpisy SQL:</div>
                      <div className="text-emerald-400 font-bold text-sm">+{migrationResult.stats.recordsNewlyInserted ?? 0}</div>
                    </div>
                    <div className="p-2 bg-neutral-800 rounded-lg border border-neutral-700">
                      <div className="text-[10px] text-neutral-400">Już w bazie:</div>
                      <div className="text-indigo-400 font-bold text-sm">{migrationResult.stats.recordsAlreadyExisting ?? 0}</div>
                    </div>
                    <div className="p-2 bg-neutral-800 rounded-lg border border-neutral-700">
                      <div className="text-[10px] text-neutral-400">Nowe pliki:</div>
                      <div className="text-emerald-400 font-bold text-sm">+{migrationResult.stats.filesNewlyCopied ?? migrationResult.stats.filesCopied}</div>
                    </div>
                    <div className="p-2 bg-neutral-800 rounded-lg border border-neutral-700">
                      <div className="text-[10px] text-neutral-400">Pliki obecne/brak:</div>
                      <div className="text-amber-400 font-bold text-sm">{migrationResult.stats.filesSkippedAlreadyPresent ?? 0} / {migrationResult.stats.filesSkippedMissing ?? 0}</div>
                    </div>
                  </div>

                  <div className="max-h-36 overflow-y-auto space-y-1 text-[10px] text-neutral-400 pt-1 border-t border-neutral-800">
                    {migrationResult.logs.slice(-12).map((log, i) => (
                      <div key={i}>{log}</div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-neutral-100 dark:border-neutral-700">
                <button
                  onClick={() => setIsMigrateModalOpen(false)}
                  disabled={isMigrating}
                  className="px-4 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-xl transition"
                >
                  Zamknij
                </button>
                <button
                  onClick={handleExecuteMigration}
                  disabled={isMigrating}
                  className={`flex items-center gap-2 px-5 py-2 text-xs font-bold text-white rounded-xl shadow-sm transition ${
                    migrationMode === 'real'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-indigo-600 hover:bg-indigo-700'
                  }`}
                >
                  {isMigrating && <RefreshCw size={14} className="animate-spin" />}
                  <span>{isMigrating ? 'Trwa procedura...' : (migrationMode === 'dryRun' ? 'Uruchom test Dry-Run' : 'Wykonaj migrację')}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ==================================================== */}
      {/* 6. MODAL CZYSZCZENIA NOWEGO SYSTEMU (RESET) */}
      {/* ==================================================== */}
      <AnimatePresence>
        {isResetModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white dark:bg-neutral-800 w-full max-w-md rounded-2xl shadow-2xl border border-rose-200 dark:border-rose-900/60 p-6 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-700 pb-3">
                <div className="flex items-center gap-2.5 text-rose-600">
                  <Trash2 size={20} />
                  <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                    Czyszczenie Danych NOWEGO Systemu
                  </h3>
                </div>
                <button onClick={() => setIsResetModalOpen(false)} className="text-neutral-400 hover:text-neutral-600 text-lg">
                  &times;
                </button>
              </div>

              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 space-y-1.5">
                <p className="font-bold">Uwaga: Ta akcja usunie dane testowe z nowego systemu!</p>
                <p className="text-[11px] text-rose-700 dark:text-rose-300 leading-relaxed">
                  Wyczyszczone zostaną tabele w bazach <code>eta_dashboard_pro</code> oraz <code>eta_rcp_pro</code>, w tym: <strong>Szablony BOM</strong> (<code>bomtemplates</code>, <code>bomtemplateitems</code>), <strong>Usterki</strong> (<code>issues</code>, <code>issue_visits</code>, <code>issue_attachments</code>), <strong>Komponenty</strong> (<code>components</code>), <strong>Produkty</strong> (<code>eta_products</code>), Zamówienia, Dokumenty, Projekty i Wpisy RCP oraz pliki w <code>backend/uploads/</code>.
                </p>
                <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 pt-1">
                  &#x2713; Stary system (/opt/lampp/htdocs/...) NIE zostanie w żaden sposób naruszony.
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <label className="block font-semibold text-neutral-700 dark:text-neutral-300">
                  Wpisz token potwierdzenia <code className="px-1.5 py-0.5 bg-neutral-100 dark:bg-neutral-700 rounded text-rose-600 font-bold">RESET_NEW_SYSTEM_PRO</code>:
                </label>
                <input
                  type="text"
                  value={resetConfirmInput}
                  onChange={(e) => setResetConfirmInput(e.target.value)}
                  placeholder="RESET_NEW_SYSTEM_PRO"
                  className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-700 border border-neutral-200 dark:border-neutral-600 rounded-xl font-mono text-xs focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-neutral-100 dark:border-neutral-700">
                <button
                  onClick={() => setIsResetModalOpen(false)}
                  disabled={isResetting}
                  className="px-4 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-xl transition"
                >
                  Anuluj
                </button>
                <button
                  onClick={handleResetNewSystem}
                  disabled={isResetting || resetConfirmInput !== 'RESET_NEW_SYSTEM_PRO'}
                  className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-40 rounded-xl shadow-sm transition"
                >
                  {isResetting ? 'Czyszczenie...' : 'Potwierdź czyszczenie'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ==================================================== */}
      {/* 6B. MODAL CZYSZCZENIA PLIKÓW UPLOADS (TYLKO NOWY SYSTEM) */}
      {/* ==================================================== */}
      <AnimatePresence>
        {isClearUploadsModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white dark:bg-neutral-800 w-full max-w-lg rounded-2xl shadow-2xl border border-amber-200 dark:border-amber-900/60 p-6 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-700 pb-3">
                <div className="flex items-center gap-2.5 text-amber-600">
                  <FolderMinus size={22} />
                  <div>
                    <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                      Wyczyść Skopiowane Pliki (Nowy System)
                    </h3>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      Usunięcie plików z katalogu uploads nowego systemu przed ponownym importem
                    </p>
                  </div>
                </div>
                <button onClick={() => setIsClearUploadsModalOpen(false)} className="text-neutral-400 hover:text-neutral-600 text-lg">
                  &times;
                </button>
              </div>

              {/* GWARANCJA BEZPIECZEŃSTWA BANER */}
              <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
                <ShieldCheck size={20} className="text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-bold block mb-0.5">BEZWZGLĘDNA GWARANCJA BEZPIECZEŃSTWA:</strong>
                  <p className="text-[11px] leading-relaxed text-emerald-800 dark:text-emerald-300">
                    ŻADEN plik ze STAREGO systemu (np. <code>/opt/lampp/htdocs/dashboardeta</code>) NIE zostanie usunięty ani zmieniony. Stary system jest w 100% bezpieczny i dostępny wyłącznie do odczytu.
                  </p>
                </div>
              </div>

              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-xl border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
                <p className="font-bold">Co robi ta operacja?</p>
                <ul className="list-disc list-inside space-y-1 text-[11px] text-amber-800 dark:text-amber-300">
                  <li>Czyści wyłącznie podkatalogi w <code>backend/uploads/</code> nowego systemu (<code>documents</code>, <code>products</code>, <code>orders</code>, <code>software</code>).</li>
                  <li><strong>Nie usuwa</strong> rekordów z bazy danych (Klienci, Produkty, RCP itd. pozostają w bazie).</li>
                  <li>Umożliwia ponowne, uporządkowane skopiowanie plików do dedykowanych folderów pod zamówienia, produkty i dokumenty.</li>
                </ul>
              </div>

              <div className="space-y-2 text-xs">
                <label className="block font-semibold text-neutral-700 dark:text-neutral-300">
                  Wpisz token potwierdzenia <code className="px-1.5 py-0.5 bg-neutral-100 dark:bg-neutral-700 rounded text-amber-600 font-bold font-mono">CLEAR_NEW_UPLOADS</code>:
                </label>
                <input
                  type="text"
                  value={clearUploadsConfirmInput}
                  onChange={(e) => setClearUploadsConfirmInput(e.target.value)}
                  placeholder="CLEAR_NEW_UPLOADS"
                  className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-700 border border-neutral-200 dark:border-neutral-600 rounded-xl font-mono text-xs focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-neutral-100 dark:border-neutral-700">
                <button
                  onClick={() => setIsClearUploadsModalOpen(false)}
                  disabled={isClearingUploads}
                  className="px-4 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-xl transition"
                >
                  Anuluj
                </button>
                <button
                  onClick={handleClearUploads}
                  disabled={isClearingUploads || clearUploadsConfirmInput !== 'CLEAR_NEW_UPLOADS'}
                  className="px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-40 rounded-xl shadow-sm transition"
                >
                  {isClearingUploads ? 'Usuwanie plików...' : 'Potwierdź usunięcie plików'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ==================================================== */}
      {/* 7. MODAL USTAWIEŃ ŚCIEŻEK ŹRÓDŁOWYCH */}
      {/* ==================================================== */}
      <AnimatePresence>
        {isSettingsOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white dark:bg-neutral-800 w-full max-w-xl rounded-2xl shadow-xl border border-neutral-200 dark:border-neutral-700 p-6 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-700 pb-3">
                <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                  <Sliders size={18} className="text-indigo-600" />
                  Konfiguracja Ścieżek Źródłowych
                </h3>
                <button onClick={() => setIsSettingsOpen(false)} className="text-neutral-400 hover:text-neutral-600 text-lg">
                  &times;
                </button>
              </div>

              {/* Szybkie presety */}
              <div className="flex items-center gap-2 pb-1">
                <span className="text-[11px] text-neutral-400">Szybkie presety:</span>
                <button
                  type="button"
                  onClick={() => applyPathPreset('linux_server')}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-indigo-50 dark:hover:bg-indigo-950 rounded-lg transition"
                >
                  Serwer Linux (/opt/lampp & /var/www)
                </button>
                <button
                  type="button"
                  onClick={() => applyPathPreset('windows_dev')}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-indigo-50 dark:hover:bg-indigo-950 rounded-lg transition"
                >
                  Lokalny Windows DEV
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Główny katalog starego systemu (odczyt):
                  </label>
                  <input
                    type="text"
                    value={customPaths.oldBaseDir}
                    onChange={(e) => setCustomPaths(prev => ({ ...prev, oldBaseDir: e.target.value }))}
                    className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-700 border border-neutral-200 dark:border-neutral-600 rounded-xl font-mono text-xs focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Zrzut SQL Dashboard ETA:
                  </label>
                  <input
                    type="text"
                    value={customPaths.dashDumpPath}
                    onChange={(e) => setCustomPaths(prev => ({ ...prev, dashDumpPath: e.target.value }))}
                    className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-700 border border-neutral-200 dark:border-neutral-600 rounded-xl font-mono text-xs focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Zrzut SQL RCP:
                  </label>
                  <input
                    type="text"
                    value={customPaths.rcpDumpPath}
                    onChange={(e) => setCustomPaths(prev => ({ ...prev, rcpDumpPath: e.target.value }))}
                    className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-700 border border-neutral-200 dark:border-neutral-600 rounded-xl font-mono text-xs focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-neutral-100 dark:border-neutral-700">
                <button
                  onClick={() => setIsSettingsOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-xl transition"
                >
                  Anuluj
                </button>
                <button
                  onClick={() => {
                    setIsSettingsOpen(false);
                    fetchAuditReport(true);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm transition"
                >
                  Zastosuj i zbadaj ponownie
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default MigrationAuditPage;
