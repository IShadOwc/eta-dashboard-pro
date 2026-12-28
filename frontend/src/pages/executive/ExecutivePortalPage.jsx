import React, { useState, useEffect, useCallback, useRef } from 'react';
import { io } from 'socket.io-client';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  ComposedChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import {
  LayoutGrid,
  Briefcase,
  Clock,
  Shield,
  Truck,
  Wallet,
  RefreshCw,
  Download,
  FileSpreadsheet,
  FileText,
  Sun,
  Moon,
  LogOut,
  TrendingUp,
  TrendingDown,
  Minus,
  Calendar,
  Settings,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  Package,
  Mail,
  ArrowLeftRight,
  MapPin
} from 'lucide-react';
import API_URL from '../../config';
import executiveApi, { getStoredExecToken } from '../../api/executiveAxios';
import useExecutiveAuthStore from '../../store/executiveAuthStore';
import { useThemeStore } from '../../store/themeStore';
import {
  formatPLN,
  formatNumber
} from './executiveExportUtils';
import { ExecutiveDrilldownModal } from './ExecutiveModals';
import ExecutiveSettingsModal from './ExecutiveSettingsModal';
import ExecutiveExportBuilderModal from './ExecutiveExportBuilderModal';
import ExecutiveDataTable from './ExecutiveDataTable';
import ExecutiveEntityDetailModal from './ExecutiveEntityDetailModal';
import ExecutiveFinanceTab from './ExecutiveFinanceTab';
import ExecutiveMapTab from './ExecutiveMapTab';

const SOCKET_URL = API_URL.startsWith('http')
  ? API_URL.replace(/\/api\/?$/, '')
  : window.location.origin;

// Paleta wykresów spójna z marką ETA (pomarańczowy główny + harmonijne barwy uzupełniające)
const CHART_COLORS = ['#ff7f1f', '#10b981', '#3b82f6', '#f59e0b', '#64748b', '#14b8a6', '#e11d48'];

const PERIOD_PRESETS = [
  { id: 'today', label: 'Dziś' },
  { id: '7d', label: '7 dni' },
  { id: 'month', label: 'Ten miesiąc' },
  { id: 'prev_month', label: 'Ostatni miesiąc' },
  { id: 'specific_month', label: 'Konkretny miesiąc' },
  { id: 'quarter', label: 'Kwartał' },
  { id: 'year', label: 'Ten rok' },
  { id: 'prev_year', label: 'Ostatni rok' },
  { id: 'custom', label: 'Własny zakres' },
  { id: 'all', label: 'Całość' }
];

const COMPARE_OPTIONS = [
  { id: 'prev_period', label: 'Poprzedni analogiczny okres' },
  { id: 'prev_month', label: 'Poprzedni miesiąc' },
  { id: 'yoy', label: 'Ten sam okres rok temu (r/r)' },
  { id: 'prev_year', label: 'Poprzedni rok' },
  { id: 'specific_month', label: 'Wybrany konkretny miesiąc' },
  { id: 'none', label: 'Bez porównania' }
];

const TABS = [
  { id: 'summary', label: 'Przegląd Zarządczy', icon: LayoutGrid },
  { id: 'operations', label: 'Zlecenia i Produkcja', icon: Briefcase },
  { id: 'rcp', label: 'Zespół i Projekty', icon: Clock },
  { id: 'warranty', label: 'Serwis i Gwarancje', icon: Shield },
  { id: 'fleet', label: 'Flota i Mobilność', icon: Truck },
  { id: 'finance', label: 'Finanse i Wyceny', icon: Wallet },
  { id: 'map', label: 'Mapa i Regiony', icon: MapPin }
];

const tooltipStyle = {
  borderRadius: '12px',
  border: '1px solid rgba(255, 127, 31, 0.35)',
  backgroundColor: 'rgba(23, 23, 23, 0.96)',
  color: '#f8fafc',
  fontSize: '12px',
  boxShadow: '0 10px 25px rgba(0,0,0,0.35)'
};

// Wydzielony komponent LIVE — 1-sekundowy licznik odświeża wyłącznie tę małą etykietę,
// dzięki czemu główne wykresy Recharts nigdy się nie zacinają ani nie restartują animacji!
const LiveStatusBadge = React.memo(({ liveEnabled, onToggle, socketConnected, refreshing, lastSyncTimestamp }) => {
  const [secondsAgo, setSecondsAgo] = useState(0);

  useEffect(() => {
    const update = () => {
      setSecondsAgo(Math.max(0, Math.floor((Date.now() - lastSyncTimestamp) / 1000)));
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [lastSyncTimestamp]);

  return (
    <button
      type="button"
      onClick={onToggle}
      className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
        liveEnabled
          ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300'
          : 'bg-neutral-100 dark:bg-neutral-700 border-neutral-200 dark:border-neutral-600 text-neutral-500 dark:text-neutral-400'
      }`}
      title={
        liveEnabled
          ? `Tryb LIVE aktywny (${socketConnected ? 'WebSocket połączony' : 'Synchronizacja w tle'}) • Ostatnia aktualizacja ${secondsAgo}s temu`
          : 'Tryb LIVE wstrzymany — kliknij, aby włączyć aktualizacje na żywo'
      }
    >
      <span className="relative flex h-2.5 w-2.5">
        {liveEnabled && (
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
        )}
        <span
          className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
            liveEnabled ? 'bg-emerald-500' : 'bg-neutral-400'
          }`}
        />
      </span>
      <span className="font-bold tracking-wide">LIVE</span>
      <span className="hidden md:inline text-[11px] font-normal opacity-80">
        {liveEnabled ? (refreshing ? 'synchronizacja...' : `${secondsAgo}s temu`) : 'wstrzymano'}
      </span>
    </button>
  );
});

const getCurrentMonthKey = (offsetMonths = 0) => {
  const d = new Date();
  d.setMonth(d.getMonth() + offsetMonths);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const DeltaBadge = ({ delta, invertColors = false }) => {
  if (delta === null || delta === undefined) return null;
  const num = Number(delta);
  if (num === 0) {
    return (
      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
        <Minus size={11} /> 0%
      </span>
    );
  }
  const isPositive = num > 0;
  const isGood = invertColors ? !isPositive : isPositive;
  return (
    <span
      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
        isGood
          ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
          : 'bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300'
      }`}
      title="Zmiana względem wybranego okresu porównawczego"
    >
      {isPositive ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
      {isPositive ? `+${num}%` : `${num}%`}
    </span>
  );
};

const KpiCard = ({
  title,
  value,
  subtitle,
  delta,
  invertDelta = false,
  icon: Icon,
  accentClass = 'text-primary-600 bg-primary-50 dark:bg-primary-900/30 dark:text-primary-400',
  onClick
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!onClick}
    className={`text-left w-full p-5 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-sm transition-all ${
      onClick
        ? 'hover:border-primary-400 dark:hover:border-primary-500 hover:shadow-md cursor-pointer group'
        : ''
    }`}
  >
    <div className="flex items-start justify-between gap-2">
      <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 leading-snug">
        {title}
      </span>
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${accentClass}`}>
        {Icon && <Icon size={18} />}
      </div>
    </div>

    <div className="mt-3 flex items-baseline gap-2.5 flex-wrap">
      <span className="text-2xl sm:text-[26px] font-bold tracking-tight text-neutral-900 dark:text-white">
        {value}
      </span>
      <DeltaBadge delta={delta} invertColors={invertDelta} />
    </div>

    <div className="mt-2 flex items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
      <span className="truncate">{subtitle}</span>
      {onClick && (
        <ChevronRight
          size={14}
          className="text-neutral-400 group-hover:text-primary-500 group-hover:translate-x-0.5 transition-all shrink-0"
        />
      )}
    </div>
  </button>
);

const ChartCard = ({ title, subtitle, actionLabel, onAction, children, className = '' }) => (
  <div
    className={`p-5 sm:p-6 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-sm flex flex-col ${className}`}
  >
    <div className="flex items-start justify-between gap-3 mb-4">
      <div>
        <h3 className="text-sm sm:text-base font-bold text-neutral-900 dark:text-white">
          {title}
        </h3>
        {subtitle && (
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{subtitle}</p>
        )}
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-700 hover:bg-primary-50 dark:hover:bg-primary-900/30 text-xs font-semibold text-neutral-600 dark:text-neutral-200 hover:text-primary-600 dark:hover:text-primary-300 flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
        >
          <span>{actionLabel}</span>
          <ChevronRight size={13} />
        </button>
      )}
    </div>
    <div className="flex-1 min-h-[260px]">{children}</div>
  </div>
);

const ExecutivePortalPage = () => {
  const { user, logout, checkAuth } = useExecutiveAuthStore();
  const { theme, toggleTheme, initTheme } = useThemeStore();

  const [activeTab, setActiveTab] = useState('summary');

  // Rozbudowane filtry okresu oraz porównania (m/m, r/r, konkretny miesiąc)
  const [preset, setPreset] = useState('month');
  const [monthKey, setMonthKey] = useState(() => getCurrentMonthKey(0));
  const [customStart, setCustomStart] = useState(() => `${new Date().getFullYear()}-01-01`);
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));

  const [compareMode, setCompareMode] = useState('prev_period');
  const [compareMonthKey, setCompareMonthKey] = useState(() => getCurrentMonthKey(-1));

  // Tryb LIVE (WebSocket + automatyczna synchronizacja w tle)
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [liveIntervalSec, setLiveIntervalSec] = useState(30);
  const [socketConnected, setSocketConnected] = useState(false);
  const [lastSyncTimestamp, setLastSyncTimestamp] = useState(() => Date.now());

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Modale: lista drill-down, pełna karta szczegółów + weryfikacja, ustawienia, kreator eksportu
  const [drilldownModal, setDrilldownModal] = useState(null);
  const [detailTarget, setDetailTarget] = useState(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isExportBuilderOpen, setIsExportBuilderOpen] = useState(false);

  // Przełącznik tabeli w zakładce Zlecenia i Produkcja
  const [opsTableType, setOpsTableType] = useState('orders'); // 'orders' | 'products' | 'inquiries' | 'issues'

  const barHoverCursor = {
    fill: theme === 'dark' ? 'rgba(255, 127, 31, 0.14)' : 'rgba(255, 127, 31, 0.08)'
  };
  const lineHoverCursor = {
    stroke: '#ff7f1f',
    strokeWidth: 1,
    strokeDasharray: '4 4'
  };

  useEffect(() => {
    initTheme();
    document.title = 'ETA — Panel Zarządu';
  }, [initTheme]);

  const fetchOverview = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);

      try {
        const params = {
          preset,
          compareMode: preset === 'all' ? 'none' : compareMode
        };
        if (preset === 'specific_month') params.monthKey = monthKey;
        if (preset === 'custom') {
          params.startDate = customStart;
          params.endDate = customEnd;
        }
        if (compareMode === 'specific_month') {
          params.compareMonthKey = compareMonthKey;
        }

        const res = await executiveApi.get('/overview', { params });
        setData(res.data);
        setLastSyncTimestamp(Date.now());
      } catch (err) {
        if (err.response?.status === 401 || err.response?.status === 403) {
          checkAuth();
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [preset, monthKey, customStart, customEnd, compareMode, compareMonthKey, checkAuth]
  );

  useEffect(() => {
    fetchOverview(Boolean(data));
  }, [fetchOverview]);

  // Prawdziwa synchronizacja LIVE: Socket.IO + odświeżenie po powrocie do karty + heartbeat
  useEffect(() => {
    if (!liveEnabled) {
      setSocketConnected(false);
      return undefined;
    }

    const token = getStoredExecToken();
    const sock = io(SOCKET_URL, {
      auth: token && token !== 'cookie' ? { token } : {},
      withCredentials: true,
      transports: ['websocket', 'polling']
    });

    sock.on('connect', () => setSocketConnected(true));
    sock.on('disconnect', () => setSocketConnected(false));

    // Reaguj na zdarzenia aktualizacyjne z platformy ETA
    const triggerLiveRefresh = () => {
      if (!document.hidden) fetchOverview(true);
    };
    sock.on('system_update', triggerLiveRefresh);
    sock.on('new_notification', triggerLiveRefresh);

    const intervalId = setInterval(() => {
      if (!document.hidden && navigator.onLine !== false) {
        fetchOverview(true);
      }
    }, liveIntervalSec * 1000);

    const onVisibility = () => {
      if (!document.hidden && navigator.onLine !== false) {
        fetchOverview(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onVisibility);

    return () => {
      sock.disconnect();
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onVisibility);
    };
  }, [liveEnabled, liveIntervalSec, fetchOverview]);

  // Otwieranie karty szczegółów dowolnego wiersza
  const handleInspectRow = (row, fallbackType) => {
    const type = row?.entity_type || fallbackType;
    const id = row?.entity_id_override ?? row?.id;
    if (!type || id === undefined || id === null) return;
    setDetailTarget({ type, id, openVerifyImmediately: false });
  };

  const handleVerifyRow = (row, fallbackType) => {
    const type = row?.entity_type || fallbackType;
    const id = row?.entity_id_override ?? row?.id;
    if (!type || id === undefined || id === null) return;
    setDetailTarget({ type, id, openVerifyImmediately: true });
  };

  // Definicje kolumn tabel dla wszystkich modułów
  const orderColumns = [
    {
      key: 'order_number',
      label: 'Nr zlecenia',
      render: (r) => <span className="font-mono font-bold text-neutral-900 dark:text-white">{r.order_number}</span>
    },
    { key: 'name', label: 'Nazwa zadania / obiektu' },
    { key: 'client_name', label: 'Klient' },
    { key: 'city', label: 'Lokalizacja' },
    { key: 'status', label: 'Status' },
    { key: 'date', label: 'Data' }
  ];

  const productColumns = [
    {
      key: 'name',
      label: 'Model / Urządzenie',
      render: (r) => <span className="font-semibold text-neutral-900 dark:text-white">{r.name}</span>
    },
    {
      key: 'serial_number',
      label: 'Nr seryjny',
      render: (r) => <span className="font-mono">{r.serial_number}</span>
    },
    { key: 'order_number', label: 'Zlecenie' },
    { key: 'client_name', label: 'Klient' },
    { key: 'status', label: 'Status' },
    {
      key: 'doc_ready',
      label: 'Dokumentacja',
      exportValue: (r) => (r.doc_ready ? 'Kompletna' : 'W toku'),
      render: (r) => (
        <span
          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
            r.doc_ready
              ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
              : 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'
          }`}
        >
          {r.doc_ready ? 'Kompletna' : 'W uzupełnieniu'}
        </span>
      )
    },
    { key: 'date', label: 'Data' }
  ];

  const inquiryColumns = [
    {
      key: 'ticket_number',
      label: 'Numer',
      render: (r) => <span className="font-mono font-bold">{r.ticket_number}</span>
    },
    { key: 'subject', label: 'Temat zapytania' },
    { key: 'sender_name', label: 'Kontrahent' },
    { key: 'status', label: 'Etap' },
    { key: 'priority', label: 'Priorytet' },
    { key: 'date', label: 'Data wpływu' }
  ];

  const issueColumns = [
    {
      key: 'issue_number',
      label: 'Nr usterki',
      render: (r) => <span className="font-mono font-bold">{r.issue_number}</span>
    },
    { key: 'priority', label: 'Priorytet' },
    { key: 'status', label: 'Status' },
    { key: 'location', label: 'Lokalizacja' },
    { key: 'assigned_to', label: 'Serwisant' },
    { key: 'date', label: 'Data zgłoszenia' }
  ];

  const rcpProjectColumns = [
    {
      key: 'name',
      label: 'Projekt / Zadanie',
      render: (r) => <span className="font-semibold text-neutral-900 dark:text-white">{r.name}</span>
    },
    { key: 'client', label: 'Klient / Obszar' },
    {
      key: 'hours',
      label: 'Roboczogodziny',
      render: (r) => <span className="font-bold text-primary-600 dark:text-primary-400">{r.hours} h</span>
    },
    { key: 'workers', label: 'Liczba osób' },
    {
      key: 'sharePct',
      label: 'Udział %',
      exportValue: (r) => `${r.sharePct}%`,
      render: (r) => <span className="font-semibold">{r.sharePct}%</span>
    },
    { key: 'status', label: 'Status' }
  ];

  const warrantyColumns = [
    {
      key: 'ticket_number',
      label: 'Nr zgłoszenia',
      render: (r) => <span className="font-mono font-bold text-neutral-900 dark:text-white">{r.ticket_number}</span>
    },
    { key: 'title', label: 'Przedmiot zgłoszenia' },
    { key: 'contract_number', label: 'Kontrakt' },
    { key: 'vendor_name', label: 'Producent' },
    { key: 'priority', label: 'Priorytet' },
    { key: 'status', label: 'Status' },
    {
      key: 'sla_breached',
      label: 'SLA',
      exportValue: (r) => (r.sla_breached ? 'Przekroczone' : 'W normie'),
      render: (r) => (
        <span
          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
            r.sla_breached
              ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {r.sla_breached ? 'Przekroczone' : 'W normie'}
        </span>
      )
    },
    { key: 'date', label: 'Data wpływu' }
  ];

  const fleetColumns = [
    {
      key: 'name',
      label: 'Pojazd / Maszyna',
      render: (r) => <span className="font-semibold text-neutral-900 dark:text-white">{r.name}</span>
    },
    {
      key: 'plate_number',
      label: 'Nr rej.',
      render: (r) => <span className="font-mono font-bold">{r.plate_number}</span>
    },
    { key: 'type_label', label: 'Kategoria' },
    { key: 'status', label: 'Status' },
    { key: 'current_site', label: 'Bieżąca lokalizacja' },
    { key: 'next_inspection_date', label: 'Badanie tech.' },
    { key: 'insurance_expiry', label: 'Polisa OC/AC' }
  ];

  // Szybkie otwieranie modali list z poziomu kart KPI na zakładce głównej
  const openOrdersModal = () =>
    setDrilldownModal({
      title: 'Zlecenia w analizowanym okresie',
      subtitle: `Zakres: ${data?.range?.label || ''}`,
      rows: data?.drilldowns?.orders || [],
      columns: orderColumns,
      defaultSortKey: 'status_rank'
    });

  const openProductsModal = () =>
    setDrilldownModal({
      title: 'Wyprodukowane i realizowane urządzenia',
      subtitle: `Kompletność dokumentacji: ${data?.kpis?.productsPeriod?.docReadyPct || 0}%`,
      rows: data?.drilldowns?.products || [],
      columns: productColumns,
      defaultSortKey: 'status_rank'
    });

  const openInquiriesModal = () =>
    setDrilldownModal({
      title: 'Zapytania ofertowe i konwersja',
      subtitle: `Skuteczność konwersji: ${data?.kpis?.inquiriesPeriod?.conversionPct || 0}%`,
      rows: data?.drilldowns?.inquiries || [],
      columns: inquiryColumns,
      defaultSortKey: 'status_rank'
    });

  const openIssuesModal = () =>
    setDrilldownModal({
      title: 'Zgłoszenia jakościowe i usterki',
      subtitle: `Średni czas rozwiązania: ${data?.kpis?.qualityIssues?.avgResolutionDays || 0} dni`,
      rows: data?.drilldowns?.issues || [],
      columns: issueColumns,
      defaultSortKey: 'status_rank'
    });

  const openRcpModal = () =>
    setDrilldownModal({
      title: 'Zaangażowanie zespołu w projektach (RCP)',
      subtitle: `Łącznie przepracowano: ${formatNumber(data?.kpis?.workforceRcp?.hoursPeriod, 1)} h`,
      rows: data?.drilldowns?.rcpProjects || [],
      columns: rcpProjectColumns,
      defaultSortKey: 'hours',
      defaultSortDir: 'desc'
    });

  const openWarrantyModal = () =>
    setDrilldownModal({
      title: 'Zgłoszenia gwarancyjne i serwisowe',
      subtitle: `Terminowość SLA: ${data?.kpis?.warrantySla?.slaCompliancePct || 0}%`,
      rows: data?.drilldowns?.warrantyTickets || [],
      columns: warrantyColumns,
      defaultSortKey: 'status_rank'
    });

  const openFleetModal = () =>
    setDrilldownModal({
      title: 'Wykaz floty i sprzętu (ETA Baza)',
      subtitle: `Gotowość operacyjna: ${data?.kpis?.fleetMobility?.readinessPct || 0}%`,
      rows: data?.drilldowns?.fleetVehicles || [],
      columns: fleetColumns,
      defaultSortKey: 'status_rank'
    });

  const kpis = data?.kpis;
  const charts = data?.charts;
  const isSuperAdmin = Number(user?.id) === 1 || Boolean(user?.is_super_admin);

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 transition-colors flex flex-col">
      {/* =================================================================== */}
      {/* NAGŁÓWEK W SZACIE GRAFICZNEJ ETA (LOGO FIRMY + POMARAŃCZOWY AKCENT) */}
      {/* =================================================================== */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-neutral-800/95 backdrop-blur-xl border-b border-neutral-200 dark:border-neutral-700 shadow-xs">
        <div className="h-1 w-full bg-gradient-to-r from-primary-500 via-primary-600 to-amber-500" />
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="min-h-16 py-2.5 flex flex-wrap items-center justify-between gap-3">
            {/* Logo firmy ETA + Tytuł */}
            <div className="flex items-center gap-3.5">
              <div className="h-10 px-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center shrink-0">
                <img
                  src="/ETA-logo-small.png"
                  alt="ETA Logo"
                  className="h-7 w-auto object-contain"
                />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base sm:text-lg font-extrabold tracking-tight text-neutral-900 dark:text-white">
                    PANEL <span className="text-primary-600 dark:text-primary-400">ZARZĄDU</span>
                  </span>
                  <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300 border border-primary-200 dark:border-primary-800">
                    ETA Executive
                  </span>
                </div>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 hidden sm:block">
                  Zlecenia i Produkcja • Zespół RCP • Serwis Gwarancyjny • Flota ETA Baza
                </p>
              </div>
            </div>

            {/* Prawa strona: Prawdziwy wskaźnik LIVE, Odśwież, Eksport PDF/Excel, Ustawienia, Motyw, Wyloguj */}
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              {/* Prawdziwy przełącznik LIVE (odizolowany komponent bez wpływu na animacje wykresów) */}
              <LiveStatusBadge
                liveEnabled={liveEnabled}
                onToggle={() => setLiveEnabled((v) => !v)}
                socketConnected={socketConnected}
                refreshing={refreshing}
                lastSyncTimestamp={lastSyncTimestamp}
              />

              {/* Ręczne odświeżenie */}
              <button
                type="button"
                onClick={() => fetchOverview(true)}
                disabled={refreshing}
                className="p-2 rounded-xl bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-200 transition-colors cursor-pointer"
                title="Wymuś natychmiastowe odświeżenie danych"
              >
                <RefreshCw size={16} className={refreshing ? 'animate-spin text-primary-500' : ''} />
              </button>

              {/* Kreator sprawozdania PDF / Excel */}
              <button
                type="button"
                onClick={() => setIsExportBuilderOpen(true)}
                disabled={!data}
                className="px-3.5 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm shadow-primary-500/20 transition-colors cursor-pointer"
              >
                <Download size={14} />
                <span>Sprawozdanie (PDF / Excel)</span>
              </button>

              {/* Motyw Jasny / Ciemny */}
              <button
                type="button"
                onClick={toggleTheme}
                className="p-2 rounded-xl bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 text-neutral-600 dark:text-neutral-300 transition-colors cursor-pointer"
                title="Przełącz motyw jasny / ciemny"
              >
                {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
              </button>

              {/* Normalny przycisk Ustawienia (obejmujący Wygląd, 2FA, Hasło oraz Dostęp Zarządu dla ID 1) */}
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                className="px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Ustawienia konta, wyglądu, 2FA oraz uprawnień"
              >
                <Settings size={15} />
                <span className="hidden sm:inline">Ustawienia</span>
              </button>

              {/* Użytkownik + Wyloguj */}
              <div className="pl-2 ml-0.5 border-l border-neutral-200 dark:border-neutral-700 flex items-center gap-2">
                <div className="hidden xl:block text-right">
                  <div className="text-xs font-bold text-neutral-900 dark:text-white leading-tight">
                    {user?.full_name || user?.username}
                  </div>
                  <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
                    {isSuperAdmin ? 'Główny Administrator' : 'Zarząd ETA'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={logout}
                  className="p-2 rounded-xl bg-red-50 dark:bg-red-900/25 hover:bg-red-100 dark:hover:bg-red-900/40 text-red-600 dark:text-red-400 transition-colors cursor-pointer"
                  title="Wyloguj z Panelu Zarządu"
                >
                  <LogOut size={16} />
                </button>
              </div>
            </div>
          </div>

          {/* =================================================================== */}
          {/* ZAKŁADKI SYSTEMOWE                                                  */}
          {/* =================================================================== */}
          <div className="py-2 border-t border-neutral-100 dark:border-neutral-700/70 flex items-center gap-1 overflow-x-auto no-scrollbar">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
                    active
                      ? 'bg-primary-500 text-white shadow-sm shadow-primary-500/25'
                      : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  <Icon size={15} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* =================================================================== */}
      {/* PASEK OKRESU I PORÓWNANIA (KONKRETNY MIESIĄC, OSTATNI MIESIĄC/ROK)  */}
      {/* =================================================================== */}
      <div className="bg-white/70 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-700/80">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
          {/* Wybór okresu głównego */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-500 dark:text-neutral-400 mr-1">
              <Calendar size={14} className="text-primary-500" />
              Okres:
            </span>
            {PERIOD_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  preset === p.id
                    ? 'bg-primary-500 text-white shadow-xs'
                    : 'bg-neutral-100 dark:bg-neutral-700/80 text-neutral-600 dark:text-neutral-300 hover:bg-primary-50 dark:hover:bg-neutral-700 hover:text-primary-600'
                }`}
              >
                {p.label}
              </button>
            ))}

            {preset === 'specific_month' && (
              <input
                type="month"
                value={monthKey}
                onChange={(e) => setMonthKey(e.target.value)}
                className="ml-1 px-2.5 py-1 rounded-lg bg-white dark:bg-neutral-800 border border-primary-300 dark:border-primary-700 text-xs font-semibold text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            )}

            {preset === 'custom' && (
              <div className="flex items-center gap-1.5 ml-1">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 text-xs"
                />
                <span className="text-xs text-neutral-400">—</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 text-xs"
                />
              </div>
            )}
          </div>

          {/* Wybór okresu porównawczego */}
          {preset !== 'all' && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1 font-semibold text-neutral-500 dark:text-neutral-400">
                <ArrowLeftRight size={13} className="text-primary-500" />
                Porównaj z:
              </span>
              <select
                value={compareMode}
                onChange={(e) => setCompareMode(e.target.value)}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 text-xs font-semibold text-neutral-800 dark:text-neutral-200 focus:outline-none focus:ring-2 focus:ring-primary-500 cursor-pointer"
              >
                {COMPARE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {compareMode === 'specific_month' && (
                <input
                  type="month"
                  value={compareMonthKey}
                  onChange={(e) => setCompareMonthKey(e.target.value)}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-neutral-800 border border-primary-300 dark:border-primary-700 text-xs font-semibold text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* =================================================================== */}
      {/* ZAWARTOŚĆ ANALITYCZNA                                               */}
      {/* =================================================================== */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {loading && !data ? (
          <div className="py-28 flex flex-col items-center justify-center gap-3 text-neutral-400">
            <RefreshCw size={26} className="animate-spin text-primary-500" />
            <span className="text-sm font-medium">
              Agregowanie wskaźników zarządczych ze wszystkich systemów ETA...
            </span>
          </div>
        ) : !data ? (
          <div className="py-20 text-center text-sm text-neutral-500">
            Nie udało się pobrać danych raportowych. Kliknij ikonę odświeżania na górze ekranu.
          </div>
        ) : (
          <>
            {/* Pasek podsumowania wybranego zakresu i bazy porównania */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-neutral-800 dark:text-neutral-100">
                  Analizowany okres: {data.range?.label}
                </span>
                {data.range?.prevLabel && (
                  <span className="px-2.5 py-0.5 rounded-full bg-primary-50 dark:bg-primary-900/25 text-primary-700 dark:text-primary-300 border border-primary-200/70 dark:border-primary-800/60 text-[11px] font-medium">
                    Wskaźniki % względem: {data.range.prevLabel}
                  </span>
                )}
              </div>
              <span>
                Synchronizacja:{' '}
                {new Date(data.generatedAt).toLocaleTimeString('pl-PL', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit'
                })}
              </span>
            </div>

            {/* =============================================================== */}
            {/* ZAKŁADKA 1: PRZEGLĄD ZARZĄDCZY                                  */}
            {/* =============================================================== */}
            {activeTab === 'summary' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <KpiCard
                    title="Zlecenia w okresie (Dashboard)"
                    value={formatNumber(kpis.ordersPeriod.value)}
                    delta={kpis.ordersPeriod.deltaPct}
                    subtitle={`Aktywne w realizacji: ${kpis.ordersPeriod.activeTotal} • Zakończone: ${kpis.ordersPeriod.completedPeriod}`}
                    icon={Briefcase}
                    accentClass="text-primary-600 bg-primary-50 dark:bg-primary-900/30 dark:text-primary-400"
                    onClick={openOrdersModal}
                  />

                  <KpiCard
                    title="Wyprodukowane urządzenia"
                    value={formatNumber(kpis.productsPeriod.value)}
                    delta={kpis.productsPeriod.deltaPct}
                    subtitle={`Gotowość dokumentacji: ${kpis.productsPeriod.docReadyPct}%`}
                    icon={Package}
                    accentClass="text-blue-600 bg-blue-50 dark:bg-blue-900/30 dark:text-blue-400"
                    onClick={openProductsModal}
                  />

                  <KpiCard
                    title="Zapytania ofertowe i konwersja"
                    value={formatNumber(kpis.inquiriesPeriod.value)}
                    delta={kpis.inquiriesPeriod.deltaPct}
                    subtitle={`Konwersja w zamówienia: ${kpis.inquiriesPeriod.conversionPct}% (${kpis.inquiriesPeriod.wonCount} wygr.)`}
                    icon={Mail}
                    accentClass="text-amber-600 bg-amber-50 dark:bg-amber-900/30 dark:text-amber-400"
                    onClick={openInquiriesModal}
                  />

                  <KpiCard
                    title="Jakość i usterki produkcyjne"
                    value={`${kpis.qualityIssues.openNow} otw.`}
                    delta={kpis.qualityIssues.deltaPct}
                    invertDelta
                    subtitle={`W okresie: ${kpis.qualityIssues.value} • Rozwiązane: ${kpis.qualityIssues.resolutionRatePct}%`}
                    icon={AlertTriangle}
                    accentClass="text-rose-600 bg-rose-50 dark:bg-rose-900/30 dark:text-rose-400"
                    onClick={openIssuesModal}
                  />

                  <KpiCard
                    title="Zaangażowanie zespołu (RCP)"
                    value={`${formatNumber(kpis.workforceRcp.hoursPeriod, 0)} h`}
                    delta={kpis.workforceRcp.deltaPct}
                    subtitle={`Aktywni dziś: ${kpis.workforceRcp.activeToday} os. • Śr. ${kpis.workforceRcp.avgHoursPerWorker} h/os.`}
                    icon={Clock}
                    accentClass="text-primary-600 bg-primary-50 dark:bg-primary-900/30 dark:text-primary-400"
                    onClick={openRcpModal}
                  />

                  <KpiCard
                    title="Serwis gwarancyjny i SLA"
                    value={`${kpis.warrantySla.slaCompliancePct}% SLA`}
                    delta={kpis.warrantySla.deltaPct}
                    invertDelta
                    subtitle={`Zgłoszenia: ${kpis.warrantySla.ticketsPeriod} (otwarte: ${kpis.warrantySla.openNow}) • Kontrakty: ${kpis.warrantySla.activeContracts}`}
                    icon={Shield}
                    accentClass="text-emerald-600 bg-emerald-50 dark:bg-emerald-900/30 dark:text-emerald-400"
                    onClick={openWarrantyModal}
                  />

                  <KpiCard
                    title="Gotowość floty (ETA Baza)"
                    value={`${kpis.fleetMobility.readinessPct}%`}
                    delta={kpis.fleetMobility.tripsDeltaPct}
                    subtitle={`Sprawne: ${kpis.fleetMobility.operationalCount}/${kpis.fleetMobility.totalFleet} • Wyjazdy: ${kpis.fleetMobility.tripsPeriod}`}
                    icon={Truck}
                    accentClass="text-cyan-600 bg-cyan-50 dark:bg-cyan-900/30 dark:text-cyan-400"
                    onClick={openFleetModal}
                  />

                  <KpiCard
                    title="Finanse i wyceny zarządcze"
                    value={formatPLN(kpis.financeExecutive.revenuePeriod)}
                    delta={kpis.financeExecutive.revenueDeltaPct}
                    subtitle={`Koszty zarej.: ${formatPLN(kpis.financeExecutive.recordedCostsPeriod)}`}
                    icon={Wallet}
                    accentClass="text-emerald-700 bg-emerald-50 dark:bg-emerald-900/30 dark:text-emerald-300"
                    onClick={() => setActiveTab('finance')}
                  />
                </div>

                {/* Wykresy przekrojowe */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <ChartCard
                    title="Dynamika Zleceń i Produkcji (12 miesięcy)"
                    subtitle="Miesięczny wolumen nowych zleceń oraz wytworzonych urządzeń"
                    actionLabel="Pełna lista zleceń"
                    onAction={openOrdersModal}
                  >
                    <ResponsiveContainer width="100%" height={280}>
                      <AreaChart data={charts.dashboardMonthlyTrend}>
                        <defs>
                          <linearGradient id="etaGradOrders" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#ff7f1f" stopOpacity={0.38} />
                            <stop offset="95%" stopColor="#ff7f1f" stopOpacity={0} />
                          </linearGradient>
                          <linearGradient id="etaGradProducts" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10b981" stopOpacity={0.32} />
                            <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip contentStyle={tooltipStyle} cursor={lineHoverCursor} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Area
                          type="monotone"
                          dataKey="orders"
                          name="Zlecenia"
                          stroke="#ff7f1f"
                          strokeWidth={2.5}
                          fill="url(#etaGradOrders)"
                        />
                        <Area
                          type="monotone"
                          dataKey="products"
                          name="Urządzenia / Produkty"
                          stroke="#10b981"
                          strokeWidth={2.5}
                          fill="url(#etaGradProducts)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </ChartCard>

                  <ChartCard
                    title="Alokacja roboczogodzin zespołu w projektach (RCP)"
                    subtitle="Top projekty wg przepracowanych godzin w wybranym okresie"
                    actionLabel="Szczegóły projektów"
                    onAction={openRcpModal}
                  >
                    {charts.topRcpProjects.length === 0 ? (
                      <div className="h-64 flex items-center justify-center text-xs text-neutral-400">
                        Brak zaraportowanych godzin projektowych w wybranym okresie.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={280}>
                        <BarChart
                          data={charts.topRcpProjects.slice(0, 6)}
                          layout="vertical"
                          margin={{ left: 12, right: 20 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                          <XAxis type="number" tick={{ fontSize: 11 }} />
                          <YAxis type="category" dataKey="name" width={160} tick={{ fontSize: 11 }} />
                          <Tooltip contentStyle={tooltipStyle} cursor={barHoverCursor} formatter={(v) => [`${v} godz.`, 'Zaangażowanie']} />
                          <Bar dataKey="hours" name="Roboczogodziny" fill="#ff7f1f" radius={[0, 6, 6, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </ChartCard>

                  <ChartCard
                    title="Obsługa Gwarancyjna — Napływ vs Zamknięcia (12 miesięcy)"
                    subtitle="Skuteczność zamykania zgłoszeń serwisowych i dotrzymanie SLA"
                    actionLabel="Rejestr gwarancji"
                    onAction={openWarrantyModal}
                  >
                    <ResponsiveContainer width="100%" height={270}>
                      <ComposedChart data={charts.warrantyMonthlyTrend}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip contentStyle={tooltipStyle} cursor={barHoverCursor} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="received" name="Przyjęte zgłoszenia" fill="#ff7f1f" radius={[5, 5, 0, 0]} />
                        <Bar dataKey="closed" name="Zamknięte" fill="#10b981" radius={[5, 5, 0, 0]} />
                        <Line
                          type="monotone"
                          dataKey="breached"
                          name="Przekroczone SLA"
                          stroke="#e11d48"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </ChartCard>

                  <ChartCard
                    title="Struktura Floty i Sprzętu (ETA Baza)"
                    subtitle="Podział zasobów transportowo-sprzętowych wg kategorii"
                    actionLabel="Wykaz floty"
                    onAction={openFleetModal}
                  >
                    {charts.fleetByType.length === 0 ? (
                      <div className="h-64 flex items-center justify-center text-xs text-neutral-400">
                        Brak zarejestrowanych pojazdów w bazie floty.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={270}>
                        <PieChart>
                          <Pie
                            data={charts.fleetByType}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="48%"
                            innerRadius={55}
                            outerRadius={88}
                            paddingAngle={3}
                          >
                            {charts.fleetByType.map((entry, idx) => (
                              <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={tooltipStyle} />
                          <Legend wrapperStyle={{ fontSize: 12 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                  </ChartCard>
                </div>

                {/* Szybka, ujednolicona lista zleceń bezpośrednio na przeglądzie głównym */}
                <ExecutiveDataTable
                  title="Zlecenia w wybranym okresie — Szybki Podgląd i Weryfikacja"
                  subtitle="Jednolita kolejność od zleceń otwartych do zakończonych. Kliknij dowolny wiersz, aby otworzyć pełną kartę szczegółów, pliki PDF oraz wysłać prośbę o weryfikację."
                  rows={data.drilldowns.orders}
                  columns={orderColumns}
                  onInspectRow={(r) => handleInspectRow(r, 'order')}
                  onVerifyRow={(r) => handleVerifyRow(r, 'order')}
                />
              </div>
            )}

            {/* =============================================================== */}
            {/* ZAKŁADKA 2: ZLECENIA I PRODUKCJA                                */}
            {/* =============================================================== */}
            {activeTab === 'operations' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <KpiCard
                    title="Wszystkie zlecenia w okresie"
                    value={formatNumber(kpis.ordersPeriod.value)}
                    delta={kpis.ordersPeriod.deltaPct}
                    subtitle={`Zrealizowane w okresie: ${kpis.ordersPeriod.completedPeriod}`}
                    icon={Briefcase}
                    onClick={() => setOpsTableType('orders')}
                  />
                  <KpiCard
                    title="Urządzenia / Produkty"
                    value={formatNumber(kpis.productsPeriod.value)}
                    delta={kpis.productsPeriod.deltaPct}
                    subtitle={`Kompletna dokumentacja: ${kpis.productsPeriod.docReadyPct}%`}
                    icon={Package}
                    accentClass="text-blue-600 bg-blue-50 dark:bg-blue-900/30 dark:text-blue-400"
                    onClick={() => setOpsTableType('products')}
                  />
                  <KpiCard
                    title="Skuteczność ofertowania"
                    value={`${kpis.inquiriesPeriod.conversionPct}%`}
                    delta={kpis.inquiriesPeriod.deltaPct}
                    subtitle={`Zapytania: ${kpis.inquiriesPeriod.value} • Zamówienia: ${kpis.inquiriesPeriod.wonCount}`}
                    icon={Mail}
                    accentClass="text-amber-600 bg-amber-50 dark:bg-amber-900/30 dark:text-amber-400"
                    onClick={() => setOpsTableType('inquiries')}
                  />
                  <KpiCard
                    title="Wskaźnik rozwiązania usterek"
                    value={`${kpis.qualityIssues.resolutionRatePct}%`}
                    subtitle={`Otwarte: ${kpis.qualityIssues.openNow} • Śr. czas: ${kpis.qualityIssues.avgResolutionDays} dni`}
                    icon={CheckCircle2}
                    accentClass="text-emerald-600 bg-emerald-50 dark:bg-emerald-900/30 dark:text-emerald-400"
                    onClick={() => setOpsTableType('issues')}
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <ChartCard
                    title="Status realizacji zleceń"
                    subtitle="Uporządkowane od otwartych do zakończonych"
                  >
                    <ResponsiveContainer width="100%" height={270}>
                      <PieChart>
                        <Pie
                          data={charts.ordersByStatus}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="46%"
                          innerRadius={52}
                          outerRadius={84}
                          paddingAngle={3}
                        >
                          {charts.ordersByStatus.map((e, i) => (
                            <Cell key={e.name} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={tooltipStyle} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </ChartCard>

                  <ChartCard
                    title="Top Klienci wg liczby zleceń"
                    subtitle="Najważniejsi odbiorcy w analizowanym okresie"
                    className="lg:col-span-2"
                  >
                    {charts.topClients.length === 0 ? (
                      <div className="h-64 flex items-center justify-center text-xs text-neutral-400">
                        Brak przypisanych klientów w wybranym okresie.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={270}>
                        <BarChart data={charts.topClients} layout="vertical" margin={{ left: 16, right: 20 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                          <YAxis type="category" dataKey="name" width={170} tick={{ fontSize: 11 }} />
                          <Tooltip contentStyle={tooltipStyle} cursor={barHoverCursor} />
                          <Bar dataKey="orders" name="Liczba zleceń" fill="#ff7f1f" radius={[0, 6, 6, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </ChartCard>
                </div>

                {/* Przełącznik szczegółowych rejestrów Dashboardu */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { id: 'orders', label: `Zlecenia (${data.drilldowns.orders.length})` },
                      { id: 'products', label: `Urządzenia / Produkty (${data.drilldowns.products.length})` },
                      { id: 'inquiries', label: `Zapytania ofertowe (${data.drilldowns.inquiries.length})` },
                      { id: 'issues', label: `Jakość i Usterki (${data.drilldowns.issues.length})` }
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setOpsTableType(t.id)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                          opsTableType === t.id
                            ? 'bg-primary-500 text-white shadow-xs'
                            : 'bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-primary-400'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {opsTableType === 'orders' && (
                    <ExecutiveDataTable
                      title="Rejestr Zleceń"
                      subtitle="Kliknij wybrane zlecenie, aby zobaczyć dokumenty zamówienia, protokoły odbioru, powiązane urządzenia lub wysłać prośbę o weryfikację."
                      rows={data.drilldowns.orders}
                      columns={orderColumns}
                      onInspectRow={(r) => handleInspectRow(r, 'order')}
                      onVerifyRow={(r) => handleVerifyRow(r, 'order')}
                    />
                  )}
                  {opsTableType === 'products' && (
                    <ExecutiveDataTable
                      title="Rejestr Urządzeń i Produktów"
                      subtitle="Kliknij wybrane urządzenie, aby podejrzeć protokół FAT, deklarację zgodności, numery seryjne lub zgłosić uwagę do pracownika."
                      rows={data.drilldowns.products}
                      columns={productColumns}
                      onInspectRow={(r) => handleInspectRow(r, 'product')}
                      onVerifyRow={(r) => handleVerifyRow(r, 'product')}
                    />
                  )}
                  {opsTableType === 'inquiries' && (
                    <ExecutiveDataTable
                      title="Rejestr Zapytań Ofertowych"
                      subtitle="Podgląd wątków sprzedażowych z możliwością wysłania pytania weryfikacyjnego do opiekuna."
                      rows={data.drilldowns.inquiries}
                      columns={inquiryColumns}
                      onInspectRow={(r) => handleInspectRow(r, 'inquiry')}
                      onVerifyRow={(r) => handleVerifyRow(r, 'inquiry')}
                    />
                  )}
                  {opsTableType === 'issues' && (
                    <ExecutiveDataTable
                      title="Rejestr Usterek i Zgłoszeń Jakościowych"
                      subtitle="Pełny podgląd diagnozy, wizyt serwisowych oraz załączonych zdjęć usterek."
                      rows={data.drilldowns.issues}
                      columns={issueColumns}
                      onInspectRow={(r) => handleInspectRow(r, 'issue')}
                      onVerifyRow={(r) => handleVerifyRow(r, 'issue')}
                    />
                  )}
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* ZAKŁADKA 3: ZESPÓŁ I PROJEKTY (RCP)                             */}
            {/* =============================================================== */}
            {activeTab === 'rcp' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <KpiCard
                    title="Suma przepracowanych godzin"
                    value={`${formatNumber(kpis.workforceRcp.hoursPeriod, 1)} h`}
                    delta={kpis.workforceRcp.deltaPct}
                    subtitle="Godziny produktywne w okresie"
                    icon={Clock}
                  />
                  <KpiCard
                    title="Aktywny zespół dziś"
                    value={`${kpis.workforceRcp.activeToday} os.`}
                    subtitle={`Wielkość aktywnej kadry RCP: ${kpis.workforceRcp.activeStaffTotal} os.`}
                    icon={CheckCircle2}
                    accentClass="text-emerald-600 bg-emerald-50 dark:bg-emerald-900/30 dark:text-emerald-400"
                  />
                  <KpiCard
                    title="Osoby zaangażowane w okresie"
                    value={`${kpis.workforceRcp.engagedInPeriod} os.`}
                    subtitle="Pracownicy z zaraportowanym czasem"
                    icon={Briefcase}
                    accentClass="text-blue-600 bg-blue-50 dark:bg-blue-900/30 dark:text-blue-400"
                  />
                  <KpiCard
                    title="Średnia godzin na pracownika"
                    value={`${formatNumber(kpis.workforceRcp.avgHoursPerWorker, 1)} h`}
                    subtitle="Średnie obciążenie w wybranym okresie"
                    icon={Clock}
                    accentClass="text-amber-600 bg-amber-50 dark:bg-amber-900/30 dark:text-amber-400"
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <ChartCard
                    title="Potencjał wykonawczy w ujęciu 12-miesięcznym"
                    subtitle="Suma roboczogodzin oraz liczba aktywnych pracowników w miesiącu"
                  >
                    <ResponsiveContainer width="100%" height={290}>
                      <ComposedChart data={charts.rcpMonthlyTrend}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                        <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                        <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                        <Tooltip contentStyle={tooltipStyle} cursor={barHoverCursor} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar
                          yAxisId="left"
                          dataKey="hours"
                          name="Roboczogodziny (h)"
                          fill="#ff7f1f"
                          radius={[6, 6, 0, 0]}
                        />
                        <Line
                          yAxisId="right"
                          type="monotone"
                          dataKey="staff"
                          name="Liczba pracowników"
                          stroke="#10b981"
                          strokeWidth={2.5}
                          dot={{ r: 3 }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </ChartCard>

                  <ChartCard
                    title="Zaangażowanie godzinowe wg lokalizacji prac"
                    subtitle="Podział czasu między siedzibą a realizacjami obiektowymi"
                  >
                    <ResponsiveContainer width="100%" height={290}>
                      <BarChart data={charts.rcpByLocation}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip contentStyle={tooltipStyle} cursor={barHoverCursor} formatter={(v) => `${v} h`} />
                        <Bar dataKey="hours" name="Godziny" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartCard>
                </div>

                <ExecutiveDataTable
                  title="Projekty i Zadania wg Zaangażowania Zespołu (RCP)"
                  subtitle="Kliknij wybrany projekt, aby zobaczyć imienny wykaz pracowników i godzin przypisanych do projektu lub wysłać prośbę o weryfikację."
                  rows={data.drilldowns.rcpProjects}
                  columns={rcpProjectColumns}
                  defaultSortKey="hours"
                  defaultSortDir="desc"
                  onInspectRow={(r) => handleInspectRow(r, 'rcp_project')}
                  onVerifyRow={(r) => handleVerifyRow(r, 'rcp_project')}
                />
              </div>
            )}

            {/* =============================================================== */}
            {/* ZAKŁADKA 4: SERWIS I GWARANCJE                                  */}
            {/* =============================================================== */}
            {activeTab === 'warranty' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <KpiCard
                    title="Terminowość SLA"
                    value={`${kpis.warrantySla.slaCompliancePct}%`}
                    subtitle={`Średni czas obsługi: ${kpis.warrantySla.avgHandlingDays} dni`}
                    icon={Shield}
                    accentClass="text-emerald-600 bg-emerald-50 dark:bg-emerald-900/30 dark:text-emerald-400"
                  />
                  <KpiCard
                    title="Zgłoszenia w okresie"
                    value={formatNumber(kpis.warrantySla.ticketsPeriod)}
                    delta={kpis.warrantySla.deltaPct}
                    invertDelta
                    subtitle={`Otwarte obecnie: ${kpis.warrantySla.openNow}`}
                    icon={AlertTriangle}
                    accentClass="text-primary-600 bg-primary-50 dark:bg-primary-900/30 dark:text-primary-400"
                  />
                  <KpiCard
                    title="Aktywne kontrakty gwarancyjne"
                    value={formatNumber(kpis.warrantySla.activeContracts)}
                    subtitle={`Wygasające < 180 dni: ${kpis.warrantySla.expiringSoonCount}`}
                    icon={Briefcase}
                    accentClass="text-blue-600 bg-blue-50 dark:bg-blue-900/30 dark:text-blue-400"
                  />
                  <KpiCard
                    title="Koszty obsługi gwarancyjnej"
                    value={formatPLN(kpis.financeExecutive.warrantyCostPeriod)}
                    delta={kpis.financeExecutive.warrantyCostDeltaPct}
                    invertDelta
                    subtitle="Zarejestrowane koszty serwisowe"
                    icon={Wallet}
                    accentClass="text-amber-600 bg-amber-50 dark:bg-amber-900/30 dark:text-amber-400"
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <ChartCard
                    title="Struktura zgłoszeń wg statusu"
                    subtitle="Aktualny stan spraw z wybranego okresu"
                  >
                    <ResponsiveContainer width="100%" height={270}>
                      <PieChart>
                        <Pie
                          data={charts.warrantyByStatus}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="46%"
                          innerRadius={50}
                          outerRadius={82}
                          paddingAngle={3}
                        >
                          {charts.warrantyByStatus.map((e, i) => (
                            <Cell key={e.name} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={tooltipStyle} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </ChartCard>

                  <ChartCard
                    title="Rozbicie zgłoszeń wg producentów / podwykonawców"
                    subtitle="Obszary generujące najwięcej interwencji gwarancyjnych"
                    className="lg:col-span-2"
                  >
                    <ResponsiveContainer width="100%" height={270}>
                      <BarChart data={charts.warrantyByVendor} layout="vertical" margin={{ left: 16, right: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                        <YAxis type="category" dataKey="name" width={160} tick={{ fontSize: 11 }} />
                        <Tooltip contentStyle={tooltipStyle} cursor={barHoverCursor} />
                        <Bar dataKey="count" name="Zgłoszenia" fill="#ff7f1f" radius={[0, 6, 6, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartCard>
                </div>

                <ExecutiveDataTable
                  title="Rejestr Zgłoszeń Gwarancyjnych"
                  subtitle="Kliknij zgłoszenie, aby zobaczyć oś czasu, protokoły i załączniki gwarancyjne lub wysłać zapytanie do koordynatora."
                  rows={data.drilldowns.warrantyTickets}
                  columns={warrantyColumns}
                  onInspectRow={(r) => handleInspectRow(r, 'warranty_ticket')}
                  onVerifyRow={(r) => handleVerifyRow(r, 'warranty_ticket')}
                />
              </div>
            )}

            {/* =============================================================== */}
            {/* ZAKŁADKA 5: FLOTA I MOBILNOŚĆ                                   */}
            {/* =============================================================== */}
            {activeTab === 'fleet' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <KpiCard
                    title="Gotowość operacyjna floty"
                    value={`${kpis.fleetMobility.readinessPct}%`}
                    subtitle={`Aktywne: ${kpis.fleetMobility.operationalCount} z ${kpis.fleetMobility.totalFleet} jednostek`}
                    icon={Truck}
                  />
                  <KpiCard
                    title="Zgodność badań i polis"
                    value={`${kpis.fleetMobility.compliancePct}%`}
                    subtitle="Aktualne przeglądy techniczne, OC/AC i UDT"
                    icon={CheckCircle2}
                    accentClass="text-emerald-600 bg-emerald-50 dark:bg-emerald-900/30 dark:text-emerald-400"
                  />
                  <KpiCard
                    title="Wyjazdy i delegacje floty"
                    value={formatNumber(kpis.fleetMobility.tripsPeriod)}
                    delta={kpis.fleetMobility.tripsDeltaPct}
                    subtitle={`W trasie dzisiaj: ${kpis.fleetMobility.activeTripsToday}`}
                    icon={Calendar}
                    accentClass="text-blue-600 bg-blue-50 dark:bg-blue-900/30 dark:text-blue-400"
                  />
                  <KpiCard
                    title="Koszt utrzymania floty (TCO)"
                    value={formatPLN(kpis.fleetMobility.fleetCostPeriod)}
                    delta={kpis.fleetMobility.fleetCostDeltaPct}
                    invertDelta
                    subtitle="Paliwo + przeglądy i naprawy w okresie"
                    icon={Wallet}
                    accentClass="text-amber-600 bg-amber-50 dark:bg-amber-900/30 dark:text-amber-400"
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <ChartCard
                    title="Struktura parku maszynowego i pojazdów"
                    subtitle="Podział zasobów wg kategorii"
                  >
                    <ResponsiveContainer width="100%" height={280}>
                      <PieChart>
                        <Pie
                          data={charts.fleetByType}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="48%"
                          innerRadius={55}
                          outerRadius={88}
                          paddingAngle={3}
                        >
                          {charts.fleetByType.map((e, i) => (
                            <Cell key={e.name} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={tooltipStyle} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </ChartCard>

                  <ChartCard
                    title="Główne kierunki wyjazdów / lokalizacje budów"
                    subtitle="Najczęściej obsługiwane lokalizacje w wybranym okresie"
                  >
                    {charts.topFleetSites.length === 0 ? (
                      <div className="h-64 flex items-center justify-center text-xs text-neutral-400">
                        Brak zarejestrowanych wyjazdów w wybranym przedziale czasu.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={280}>
                        <BarChart data={charts.topFleetSites} layout="vertical" margin={{ left: 16, right: 20 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                          <YAxis type="category" dataKey="name" width={160} tick={{ fontSize: 11 }} />
                          <Tooltip contentStyle={tooltipStyle} cursor={barHoverCursor} />
                          <Bar dataKey="trips" name="Liczba wyjazdów" fill="#ff7f1f" radius={[0, 6, 6, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </ChartCard>
                </div>

                <ExecutiveDataTable
                  title="Wykaz Floty Pojazdów i Maszyn (ETA Baza)"
                  subtitle="Kliknij pojazd, aby zobaczyć kartę pojazdu, historię wyjazdów, koszty napraw oraz zdjęcia lub wysłać prośbę o weryfikację."
                  rows={data.drilldowns.fleetVehicles}
                  columns={fleetColumns}
                  onInspectRow={(r) => handleInspectRow(r, 'fleet_vehicle')}
                  onVerifyRow={(r) => handleVerifyRow(r, 'fleet_vehicle')}
                />
              </div>
            )}

            {/* =============================================================== */}
            {/* ZAKŁADKA 6: FINANSE I WYCENY ZARZĄDCZE                          */}
            {/* =============================================================== */}
            {activeTab === 'finance' && (
              <ExecutiveFinanceTab
                data={data}
                onRefresh={fetchOverview}
                onInspectOrder={(o) => handleInspectRow(o, 'order')}
              />
            )}

            {/* =============================================================== */}
            {/* ZAKŁADKA 7: MAPA I REGIONY (TYLKO ODCZYT)                       */}
            {/* =============================================================== */}
            {activeTab === 'map' && (
              <ExecutiveMapTab
                onOpenEntity={(type, id) => handleInspectRow({ id }, type)}
              />
            )}
          </>
        )}
      </main>

      {/* Modal listy Drill-Down */}
      <ExecutiveDrilldownModal
        modalData={drilldownModal}
        onClose={() => setDrilldownModal(null)}
        onInspectRow={(row) => handleInspectRow(row)}
        onVerifyRow={(row) => handleVerifyRow(row)}
      />

      {/* Pełna Karta Szczegółów Rekordu + Pliki + Weryfikacja do pracownika */}
      <ExecutiveEntityDetailModal
        target={detailTarget}
        activeRange={data?.range}
        onClose={() => setDetailTarget(null)}
        onNavigateEntity={(nextTarget) => setDetailTarget(nextTarget)}
      />

      {/* Kreator Sprawozdania PDF / Excel */}
      <ExecutiveExportBuilderModal
        isOpen={isExportBuilderOpen}
        onClose={() => setIsExportBuilderOpen(false)}
        data={data}
        user={user}
      />

      {/* Normalny modal Ustawień (Wygląd, Tryb Live, 2FA, Hasło, Dostęp Zarządu dla ID 1) */}
      <ExecutiveSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        user={user}
        onUserRefresh={checkAuth}
        liveEnabled={liveEnabled}
        setLiveEnabled={setLiveEnabled}
        liveIntervalSec={liveIntervalSec}
        setLiveIntervalSec={setLiveIntervalSec}
      />
    </div>
  );
};

export default ExecutivePortalPage;
