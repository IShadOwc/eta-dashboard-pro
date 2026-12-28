import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate, Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, AreaChart, Area, CartesianGrid, Legend
} from 'recharts';
import {
  BarChart3, TrendingUp, Package, MapPin, Boxes, Wrench, ShieldAlert,
  Truck, Award, GanttChartSquare, Building2, FileText, CheckCircle2,
  AlertTriangle, Clock, RefreshCw, Calendar, ArrowRight, Star,
  ExternalLink, Filter, Search, Layers, ChevronRight, ChevronDown, CheckSquare,
  MessageSquare, Bell, Zap, Sparkles, Cpu, ShieldCheck, Activity,
  Users, AlertCircle, ShoppingCart, ArrowUpRight, SlidersHorizontal,
  LayoutGrid, LayoutDashboard, Settings2, RotateCcw, X, Check, Eye, EyeOff, FolderTree
} from 'lucide-react';
import api from '../api/axios';
import useAuthStore from '../store/authStore';
import API_URL from '../config';

// Paleta kolorów Power BI / Modern Analytics
const THEME_COLORS = {
  primary: '#3b82f6',
  emerald: '#10b981',
  amber: '#f59e0b',
  rose: '#ef4444',
  purple: '#8b5cf6',
  cyan: '#06b6d4',
  indigo: '#6366f1',
  teal: '#14b8a6',
  orange: '#f97316',
  slate: '#64748b'
};

const PIE_PALETTE = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#ec4899', '#14b8a6', '#f97316'];

const PRIORITY_BADGES = {
  'Krytyczny': 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-400 border-red-300 dark:border-red-800',
  'Wysoki': 'bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-400 border-orange-300 dark:border-orange-800',
  'Normalny': 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400 border-blue-300 dark:border-blue-800',
  'Niski': 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800'
};

const DEFAULT_DASHBOARD_CONFIG = {
  layoutMode: 'tabs', // 'tabs' | 'all'
  defaultTab: 'overview',
  showOnlyObservedTests: false,
  selectedGanttProjects: [], // [] = wszystkie, lub tablica ID projektów
  kpis: {
    products: true,
    orders: true,
    components: true,
    issues: true,
    deliveries: true,
    tests: true,
    gantt: true,
    clients: true,
    myActions: true
  },
  sections: {
    timeline: true,
    production_models: true,
    orders_geo: true,
    upcoming_deadlines: true,
    low_stock: true,
    pending_deliveries: true,
    issues_chart: true,
    quality_tests: true,
    gantt_projects: true,
    my_actions: true,
    document_comments: true,
    quick_shortcuts: true
  }
};

const DashboardPage = () => {
  const { user, updateUserPreferences } = useAuthStore();
  const navigate = useNavigate();

  // Stan konfiguracji pulpitu (zapisywany w preferencjach użytkownika i localStorage)
  const [dashConfig, setDashConfig] = useState(() => {
    try {
      const userPref = user?.preferences?.dashboard_config;
      if (userPref && typeof userPref === 'object') {
        return {
          ...DEFAULT_DASHBOARD_CONFIG,
          ...userPref,
          kpis: { ...DEFAULT_DASHBOARD_CONFIG.kpis, ...(userPref.kpis || {}) },
          sections: { ...DEFAULT_DASHBOARD_CONFIG.sections, ...(userPref.sections || {}) },
          selectedGanttProjects: userPref.selectedGanttProjects || []
        };
      }
      const cached = localStorage.getItem('eta_dashboard_config');
      if (cached) {
        const parsed = JSON.parse(cached);
        return {
          ...DEFAULT_DASHBOARD_CONFIG,
          ...parsed,
          kpis: { ...DEFAULT_DASHBOARD_CONFIG.kpis, ...(parsed.kpis || {}) },
          sections: { ...DEFAULT_DASHBOARD_CONFIG.sections, ...(parsed.sections || {}) },
          selectedGanttProjects: parsed.selectedGanttProjects || []
        };
      }
    } catch (e) {
      console.error('Błąd wczytywania preferencji pulpitu:', e);
    }
    return DEFAULT_DASHBOARD_CONFIG;
  });

  // Modal konfiguratora
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [tempConfig, setTempConfig] = useState(dashConfig);
  const [configModalTab, setConfigModalTab] = useState('layout'); // 'layout' | 'kpis' | 'sections' | 'gantt_tests'

  // Stan danych
  const [analyticsData, setAnalyticsData] = useState(null);
  const [summaryData, setSummaryData] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSync, setLastSync] = useState(null);

  // Zakładka aktywna: 'overview' | 'operations' | 'quality_service' | 'projects' | 'personal'
  const [activeTab, setActiveTab] = useState(dashConfig.defaultTab || 'overview');

  // Filtry dat (Power BI style)
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activePreset, setActivePreset] = useState('all');

  // Obserwowane testy
  const [observedTests, setObservedTests] = useState(user?.preferences?.observed_tests || []);
  const [showOnlyObservedTests, setShowOnlyObservedTests] = useState(dashConfig.showOnlyObservedTests || false);

  // Rozwinięcia grup projektów Gantt na kartach
  const [expandedProjectGroups, setExpandedProjectGroups] = useState({});
  const toggleProjectGroups = (projectId) => {
    setExpandedProjectGroups(prev => ({
      ...prev,
      [projectId]: !prev[projectId]
    }));
  };

  // Pobieranie kompletnego zestawu danych (Analityka BI + Zadania użytkownika)
  const fetchAllDashboardData = async (isManualRefresh = false) => {
    try {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);

      const params = {};
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;

      const [analyticsRes, summaryRes, notifRes] = await Promise.allSettled([
        api.get('/reports/analytics', { params }).catch(() => api.get('/admin/reports/analytics', { params })),
        api.get('/dashboard/summary'),
        api.get('/notifications')
      ]);

      if (analyticsRes.status === 'fulfilled' && analyticsRes.value?.data) {
        setAnalyticsData(analyticsRes.value.data);
      }
      if (summaryRes.status === 'fulfilled' && summaryRes.value?.data) {
        setSummaryData(summaryRes.value.data);
      }
      if (notifRes.status === 'fulfilled' && Array.isArray(notifRes.value?.data)) {
        setNotifications(notifRes.value.data.slice(0, 6));
      }

      setLastSync(new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }));
    } catch (err) {
      console.error('Błąd pobierania danych dashboardu:', err);
      toast.error('Błąd odświeżania danych operacyjnych');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchAllDashboardData();

    const handleNotificationsRead = () => {
      api.get('/notifications').then(res => {
        setNotifications(res.data.slice(0, 6));
      }).catch(console.error);
    };
    window.addEventListener('notificationsRead', handleNotificationsRead);
    return () => window.removeEventListener('notificationsRead', handleNotificationsRead);
  }, []);

  // Otwarcie konfiguratora - klonujemy stan
  const handleOpenConfigModal = () => {
    setTempConfig(JSON.parse(JSON.stringify(dashConfig)));
    setIsConfigModalOpen(true);
  };

  // Zapis konfiguracji
  const handleSaveConfig = async (configToSave = tempConfig) => {
    setDashConfig(configToSave);
    setShowOnlyObservedTests(configToSave.showOnlyObservedTests || false);
    localStorage.setItem('eta_dashboard_config', JSON.stringify(configToSave));
    setIsConfigModalOpen(false);

    try {
      const updatedPrefs = {
        ...(user?.preferences || {}),
        dashboard_config: configToSave
      };
      updateUserPreferences(updatedPrefs);
      await api.put('/auth/me', { preferences: updatedPrefs });
      toast.success('Konfiguracja pulpitu zapisana!');
    } catch (err) {
      console.error('Błąd zapisu w profilu:', err);
      toast.success('Zapisano w pamięci przeglądarki');
    }
  };

  // Szybki przełącznik układu (Zakładki / Pełny pulpit)
  const handleToggleLayoutMode = (mode) => {
    const updated = { ...dashConfig, layoutMode: mode };
    handleSaveConfig(updated);
  };

  // Przywrócenie domyślnych ustawień
  const handleResetToDefaultConfig = () => {
    setTempConfig(DEFAULT_DASHBOARD_CONFIG);
  };

  // Obsługa presetów czasowych
  const handlePresetChange = (preset) => {
    setActivePreset(preset);
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];

    if (preset === '30days') {
      const past = new Date();
      past.setDate(today.getDate() - 30);
      setStartDate(past.toISOString().split('T')[0]);
      setEndDate(todayStr);
    } else if (preset === 'quarter') {
      const past = new Date();
      past.setDate(today.getDate() - 90);
      setStartDate(past.toISOString().split('T')[0]);
      setEndDate(todayStr);
    } else if (preset === 'year') {
      const startOfYear = `${today.getFullYear()}-01-01`;
      setStartDate(startOfYear);
      setEndDate(todayStr);
    } else if (preset === 'all') {
      setStartDate('');
      setEndDate('');
    }
  };

  const handleApplyCustomDates = () => {
    fetchAllDashboardData(true);
  };

  const handleResetDates = () => {
    setStartDate('');
    setEndDate('');
    setActivePreset('all');
    setTimeout(() => {
      fetchAllDashboardData(true);
    }, 50);
  };

  // Obsługa gwiazdki obserwowanych testów
  const toggleObservedTest = async (testId) => {
    const newObserved = observedTests.includes(testId)
      ? observedTests.filter(id => id !== testId)
      : [...observedTests, testId];

    setObservedTests(newObserved);
    try {
      const prefs = { ...(user?.preferences || {}), observed_tests: newObserved };
      updateUserPreferences(prefs);
      await api.put('/auth/me', { preferences: prefs });
    } catch (err) {
      console.error('Błąd zapisu obserwowanych testów:', err);
    }
  };

  // Obsługa szybkiej zmiany statusu komentarza
  const handleCommentStatusChange = async (docId, commentId, newStatus) => {
    try {
      await api.patch(`/documents/${docId}/comments/${commentId}/status`, {
        status: newStatus,
        user_id: user?.id,
        action_user: user?.full_name
      });
      toast.success('Status komentarza zaktualizowany');
      fetchAllDashboardData(true);
    } catch (err) {
      toast.error('Błąd aktualizacji statusu');
      console.error(err);
    }
  };

  // Zestawienie skonsolidowanych danych
  const summary = analyticsData?.summary || {
    totalProducts: summaryData?.products?.active || 0,
    totalOrders: summaryData?.orders?.active || 0,
    totalComponents: summaryData?.inventory?.totalItems || 0,
    lowStockCount: summaryData?.inventory?.lowStock || 0,
    totalIssues: summaryData?.issues?.active || 0,
    issueResolutionRate: 100,
    activeWarrantiesCount: 0,
    expiringSoonCount: 0,
    totalDeliveries: summaryData?.inventory?.pendingDeliveries?.length || 0,
    pendingDeliveriesCount: summaryData?.inventory?.pendingDeliveries?.length || 0,
    testPassRate: 100,
    totalTestsCount: summaryData?.tests?.active?.length || 0,
    avgTaskProgress: 0,
    totalGanttTasks: 0,
    activeClientsCount: summaryData?.clients?.total || 0,
    overallDocCompliance: 100
  };

  const production = analyticsData?.production || { byModel: [], byStatus: [] };
  const orders = analyticsData?.orders || { byCity: [], byLine: [], byStatus: [], upcomingDeadlines: [] };
  const issues = analyticsData?.issues || { byPriority: [], byStatus: [], topAffectedProducts: [] };
  const warehouse = analyticsData?.warehouse || { componentsComparison: [], criticalStockList: [] };
  const deliveries = analyticsData?.deliveries || { upcomingDeliveries: [] };
  const quality = analyticsData?.quality || { executions: [] };
  const projects = analyticsData?.projects || { byProject: [] };
  const timeline = analyticsData?.timeline || [];

  // Obliczenie dni do terminu
  const getDaysDiffText = (dateStr) => {
    if (!dateStr) return null;
    const target = new Date(dateStr);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    target.setHours(0, 0, 0, 0);
    const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return { text: `Termin minął (${Math.abs(diffDays)} d)`, color: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800' };
    }
    if (diffDays === 0) {
      return { text: 'Dzisiaj!', color: 'text-amber-700 bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 font-bold' };
    }
    if (diffDays === 1) {
      return { text: 'Jutro', color: 'text-orange-700 bg-orange-50 dark:bg-orange-950/40 border-orange-300 dark:border-orange-800' };
    }
    if (diffDays <= 7) {
      return { text: `Za ${diffDays} dni`, color: 'text-blue-700 bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800' };
    }
    return { text: `Za ${diffDays} dni`, color: 'text-neutral-600 bg-neutral-100 dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700' };
  };

  const myActionsCount = summaryData?.documents?.myActions?.length || 0;

  // Definicje kart KPI do łatwej konfiguracji
  const KPI_ITEMS = useMemo(() => [
    {
      id: 'products',
      title: 'Wyroby',
      to: '/products',
      icon: Package,
      color: 'text-blue-500',
      hoverBorder: 'hover:border-blue-400 dark:hover:border-blue-500',
      value: summary.totalProducts ?? 0,
      unit: 'szt.',
      subtext: `${production.byModel?.length || 0} modeli`
    },
    {
      id: 'orders',
      title: 'Zamówienia',
      to: '/orders',
      icon: MapPin,
      color: 'text-emerald-500',
      hoverBorder: 'hover:border-emerald-400 dark:hover:border-emerald-500',
      value: summary.totalOrders ?? 0,
      unit: 'zleceń',
      subtext: `${orders.byCity?.length || 0} stacji/miast`
    },
    {
      id: 'components',
      title: 'Magazyn',
      to: '/components',
      icon: Boxes,
      color: 'text-cyan-500',
      hoverBorder: 'hover:border-cyan-400 dark:hover:border-cyan-500',
      value: summary.totalComponents ?? 0,
      unit: 'indeksów',
      subtext: summary.lowStockCount > 0 ? `⚠️ ${summary.lowStockCount} poniżej min.` : 'Stany w normie',
      subtextColor: summary.lowStockCount > 0 ? 'text-rose-500' : 'text-emerald-500'
    },
    {
      id: 'issues',
      title: 'Serwis',
      to: '/issues',
      icon: Wrench,
      color: 'text-rose-500',
      hoverBorder: 'hover:border-rose-400 dark:hover:border-rose-500',
      value: summary.totalIssues ?? 0,
      unit: 'usterek',
      subtext: `Naprawiono: ${summary.issueResolutionRate ?? 100}%`
    },
    {
      id: 'deliveries',
      title: 'Dostawy',
      to: '/components',
      icon: Truck,
      color: 'text-indigo-500',
      hoverBorder: 'hover:border-indigo-400 dark:hover:border-indigo-500',
      value: summary.totalDeliveries ?? 0,
      unit: 'dostaw',
      subtext: `${summary.pendingDeliveriesCount ?? 0} oczekujących`
    },
    {
      id: 'tests',
      title: 'Jakość',
      to: '/tests',
      icon: Award,
      color: 'text-teal-500',
      hoverBorder: 'hover:border-teal-400 dark:hover:border-teal-500',
      value: `${summary.testPassRate ?? 100}%`,
      unit: '',
      subtext: `${summary.totalTestsCount ?? 0} protokołów`
    },
    {
      id: 'gantt',
      title: 'Harmonogram',
      to: '/gantt',
      icon: GanttChartSquare,
      color: 'text-purple-500',
      hoverBorder: 'hover:border-purple-400 dark:hover:border-purple-500',
      value: `${summary.avgTaskProgress ?? 0}%`,
      unit: '',
      subtext: `${summary.totalGanttTasks ?? 0} zadań w toku`
    },
    {
      id: 'clients',
      title: 'Kontrahenci',
      to: '/clients',
      icon: Building2,
      color: 'text-amber-500',
      hoverBorder: 'hover:border-amber-400 dark:hover:border-amber-500',
      value: summary.activeClientsCount ?? 0,
      unit: 'firm',
      subtext: `Top: ${analyticsData?.clients?.topClients?.[0]?.name || 'Aktywni'}`
    },
    {
      id: 'myActions',
      title: 'Twoje Akcje (ISO)',
      to: '/documents',
      icon: FileText,
      color: 'text-violet-600 dark:text-violet-400',
      customCardClass: myActionsCount > 0
        ? 'bg-violet-50/70 dark:bg-violet-950/30 border-violet-300 dark:border-violet-700 ring-1 ring-violet-500/20'
        : 'bg-white dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700',
      value: myActionsCount,
      unit: 'do podpisu',
      subtext: myActionsCount > 0 ? 'Wymaga Twojej uwagi!' : 'Wszystko zrobione',
      subtextColor: 'text-violet-600 dark:text-violet-400 font-semibold'
    }
  ], [summary, production, orders, analyticsData, myActionsCount]);

  if (loading && !analyticsData && !summaryData) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <div className="w-12 h-12 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
        <span className="text-sm font-semibold text-neutral-600 dark:text-neutral-400">
          Ładowanie centrum danych operacyjnych & Power BI...
        </span>
      </div>
    );
  }

  // ==========================================
  // RENDERERY POSZCZEGÓLNYCH SEKCJI MODUŁOWYCH
  // ==========================================

  // Sekcja 1: Wykres trendu osi czasu (Dynamika Zleceń & Produkcji)
  const renderTimelineSection = () => {
    if (!dashConfig.sections.timeline) return null;
    return (
      <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <TrendingUp size={18} className="text-primary-500" />
              Dynamika Zleceń & Produkcji w Czasie
            </h3>
            <p className="text-xs text-neutral-500">Miesięczny wolumen zarejestrowanych zamówień oraz wyrobów</p>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-blue-500" />
              <span className="text-neutral-600 dark:text-neutral-300">Zamówienia</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-emerald-500" />
              <span className="text-neutral-600 dark:text-neutral-300">Wyroby gotowe</span>
            </div>
          </div>
        </div>

        <div className="h-[280px] w-full">
          {timeline.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeline} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradZamowienia" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={THEME_COLORS.primary} stopOpacity={0.4} />
                    <stop offset="95%" stopColor={THEME_COLORS.primary} stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="gradProdukty" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={THEME_COLORS.emerald} stopOpacity={0.4} />
                    <stop offset="95%" stopColor={THEME_COLORS.emerald} stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#333" opacity={0.15} />
                <XAxis dataKey="month" stroke="#888" fontSize={11} tickLine={false} />
                <YAxis stroke="#888" fontSize={11} tickLine={false} allowDecimals={false} />
                <Tooltip
                  cursor={{ stroke: 'rgba(150, 150, 150, 0.25)', strokeWidth: 1 }}
                  contentStyle={{
                    backgroundColor: 'rgba(23, 23, 23, 0.95)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '12px',
                    color: '#fff',
                    fontSize: '12px'
                  }}
                />
                <Area type="monotone" dataKey="zamowienia" stroke={THEME_COLORS.primary} strokeWidth={2.5} fillOpacity={1} fill="url(#gradZamowienia)" name="Zamówienia" />
                <Area type="monotone" dataKey="produkty" stroke={THEME_COLORS.emerald} strokeWidth={2.5} fillOpacity={1} fill="url(#gradProdukty)" name="Wyroby" />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-neutral-400">
              Brak danych osi czasu dla wybranego zakresu.
            </div>
          )}
        </div>
      </div>
    );
  };

  // Sekcja 2 & 3: Modele wyrobów + Geografia zleceń
  const renderProductionAndGeoSection = () => {
    const showModels = dashConfig.sections.production_models;
    const showGeo = dashConfig.sections.orders_geo;
    if (!showModels && !showGeo) return null;

    const gridClass = showModels && showGeo ? 'grid grid-cols-1 lg:grid-cols-2 gap-6' : 'grid grid-cols-1 gap-6';

    return (
      <div className={gridClass}>
        {/* Karta 1: Modele Wyrobów */}
        {showModels && (
          <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                  <Package size={18} className="text-blue-500" />
                  Rozkład Modeli Wyrobów
                </h3>
                <p className="text-xs text-neutral-500">Struktura wyrobów w bieżącej produkcji</p>
              </div>
              <Link to="/products" className="text-xs text-primary-600 font-bold hover:underline">
                Wszystkie wyroby →
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4">
              <div className="h-[200px]">
                {production.byModel?.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={production.byModel.slice(0, 6)}
                        dataKey="count"
                        nameKey="model"
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={78}
                        paddingAngle={3}
                      >
                        {production.byModel.slice(0, 6).map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={PIE_PALETTE[index % PIE_PALETTE.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'rgba(23, 23, 23, 0.95)',
                          borderRadius: '8px',
                          border: 'none',
                          color: '#fff',
                          fontSize: '11px'
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-neutral-400">Brak modeli</div>
                )}
              </div>

              <div className="space-y-2 text-xs">
                {production.byModel?.slice(0, 5).map((m, idx) => (
                  <div key={idx} className="space-y-1">
                    <div className="flex justify-between font-medium">
                      <span className="truncate text-neutral-700 dark:text-neutral-300 max-w-[150px]">{m.model}</span>
                      <span className="font-bold text-neutral-900 dark:text-white">{m.count} szt. ({m.percentage}%)</span>
                    </div>
                    <div className="w-full bg-neutral-100 dark:bg-neutral-700 rounded-full h-1.5">
                      <div
                        className="h-1.5 rounded-full"
                        style={{
                          width: `${m.percentage}%`,
                          backgroundColor: PIE_PALETTE[idx % PIE_PALETTE.length]
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Karta 2: Geografia i Stacje Kolejowe */}
        {showGeo && (
          <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                  <MapPin size={18} className="text-emerald-500" />
                  Geografia Zleceń & Stacje Docelowe
                </h3>
                <p className="text-xs text-neutral-500">Lokalizacje nastawni i posterunków z zamówieniami</p>
              </div>
              <Link to="/orders" className="text-xs text-primary-600 font-bold hover:underline">
                Mapa zleceń →
              </Link>
            </div>

            <div className="space-y-2.5 max-h-[220px] overflow-y-auto custom-scrollbar pr-1">
              {orders.byCity?.slice(0, 6).map((c, idx) => (
                <div key={idx} className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200/60 dark:border-neutral-700/60 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 flex items-center justify-center font-bold text-[11px] shrink-0">
                      {idx + 1}
                    </div>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200 truncate">
                      {c.city}
                    </span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-bold border border-neutral-200 dark:border-neutral-700 shrink-0">
                    {c.count} zleceń
                  </span>
                </div>
              ))}
              {!orders.byCity?.length && (
                <p className="text-xs text-neutral-400 py-6 text-center">Brak danych geograficznych dla tego filtru.</p>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  // Sekcja 4, 5, 6: Operacje - Terminy zleceń, Magazyn braki, Dostawy
  const renderOperationsSection = () => {
    const showDeadlines = dashConfig.sections.upcoming_deadlines;
    const showLowStock = dashConfig.sections.low_stock;
    const showDeliveries = dashConfig.sections.pending_deliveries;
    if (!showDeadlines && !showLowStock && !showDeliveries) return null;

    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Zbliżające się terminy zleceń */}
        {showDeadlines && (
          <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                  <Clock size={18} className="text-amber-500" />
                  Najbliższe Terminy Zleceń (Odbiory)
                </h3>
                <p className="text-xs text-neutral-500">Harmonogram realizacji i wysyłek zamówień</p>
              </div>
              <Link to="/orders" className="text-xs text-primary-600 font-bold hover:underline">
                Wszystkie zamówienia →
              </Link>
            </div>

            <div className="space-y-2.5 max-h-[360px] overflow-y-auto custom-scrollbar pr-1">
              {orders.upcomingDeadlines?.map((order) => {
                const badge = getDaysDiffText(order.reception_date);
                return (
                  <div
                    key={order.id}
                    onClick={() => navigate('/orders')}
                    className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200/60 dark:border-neutral-700/60 flex items-center justify-between gap-3 text-xs hover:border-primary-400 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-neutral-900 dark:text-white truncate">
                        {order.name}
                      </div>
                      <div className="text-[11px] text-neutral-500 flex items-center gap-2 mt-0.5">
                        {order.order_number && <span>Nr: {order.order_number}</span>}
                        {order.city && <span>• {order.city}</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {badge && (
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.color}`}>
                          {badge.text}
                        </span>
                      )}
                      <span className="text-neutral-400 text-[11px]">
                        {new Date(order.reception_date).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                );
              })}
              {!orders.upcomingDeadlines?.length && (
                <div className="py-12 text-center text-xs text-neutral-400">
                  Brak zaplanowanych odbiorów w wybranym okresie.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Magazyn: Krytyczne braki & Oczekujące dostawy */}
        {(showLowStock || showDeliveries) && (
          <div className="space-y-6">
            {/* Alerty braków magazynowych */}
            {showLowStock && (
              <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                      <Boxes size={18} className="text-rose-500" />
                      Komponenty Poniżej Stanu Minimalnego
                    </h3>
                    <p className="text-xs text-neutral-500">Indeksy wymagające pilnego domówienia</p>
                  </div>
                  <Link to="/components" className="text-xs text-primary-600 font-bold hover:underline">
                    Do magazynu →
                  </Link>
                </div>

                <div className="space-y-2 max-h-[180px] overflow-y-auto custom-scrollbar pr-1">
                  {warehouse.criticalStockList?.map((comp) => {
                    const diff = comp.min_stock - comp.current_stock;
                    return (
                      <div
                        key={comp.id}
                        className="p-2.5 rounded-xl bg-red-50/60 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/40 flex items-center justify-between text-xs"
                      >
                        <div className="min-w-0 pr-2">
                          <div className="font-bold text-neutral-900 dark:text-white truncate">
                            {comp.name}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            Indeks: {comp.index_code || '-'}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="font-bold text-rose-600 dark:text-rose-400">
                            {comp.current_stock} / min. {comp.min_stock} {comp.unit}
                          </span>
                          <span className="block text-[10px] text-rose-500 font-semibold">
                            Brak: -{diff > 0 ? diff : 0} {comp.unit}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                  {!warehouse.criticalStockList?.length && (
                    <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 text-center font-medium">
                      ✓ Wszystkie stany magazynowe powyżej minimum.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Oczekujące dostawy */}
            {showDeliveries && (
              <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                      <Truck size={18} className="text-indigo-500" />
                      Oczekujące Dostawy Zaopatrzenia
                    </h3>
                    <p className="text-xs text-neutral-500">Planowane przyjęcia na magazyn</p>
                  </div>
                  <Link to="/components" className="text-xs text-primary-600 font-bold hover:underline">
                    Dostawy →
                  </Link>
                </div>

                <div className="space-y-2 max-h-[160px] overflow-y-auto custom-scrollbar pr-1">
                  {deliveries.upcomingDeliveries?.map((d) => (
                    <div
                      key={d.id}
                      className="p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200/60 dark:border-neutral-700/60 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-semibold text-neutral-800 dark:text-neutral-200">
                          {d.supplier}
                        </div>
                        {d.notes && <div className="text-[10px] text-neutral-400 truncate max-w-[200px]">{d.notes}</div>}
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-bold text-[11px] border border-indigo-200 dark:border-indigo-800">
                        {d.expected_date ? new Date(d.expected_date).toLocaleDateString() : 'Termin nieustalony'}
                      </span>
                    </div>
                  ))}
                  {!deliveries.upcomingDeliveries?.length && (
                    <div className="text-xs text-neutral-400 py-4 text-center">Brak oczekujących dostaw.</div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  // Sekcja 7 & 8: Serwis & Jakość (z filtrem pokazywania tylko ulubionych testów)
  const renderQualityAndServiceSection = () => {
    const showIssues = dashConfig.sections.issues_chart;
    const showTests = dashConfig.sections.quality_tests;
    if (!showIssues && !showTests) return null;

    const gridClass = showIssues && showTests ? 'grid grid-cols-1 lg:grid-cols-2 gap-6' : 'grid grid-cols-1 gap-6';

    return (
      <div className={gridClass}>
        {/* Usterki serwisowe */}
        {showIssues && (
          <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                  <Wrench size={18} className="text-rose-500" />
                  Zgłoszenia Serwisowe wg Priorytetu
                </h3>
                <p className="text-xs text-neutral-500">Skuteczność napraw: {summary.issueResolutionRate}%</p>
              </div>
              <Link to="/issues" className="text-xs text-primary-600 font-bold hover:underline">
                Serwis i usterki →
              </Link>
            </div>

            <div className="h-[200px]">
              {issues.byPriority?.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={issues.byPriority} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#333" opacity={0.15} />
                    <XAxis dataKey="priority" stroke="#888" fontSize={11} tickLine={false} />
                    <YAxis stroke="#888" fontSize={11} tickLine={false} allowDecimals={false} />
                    {/* Tooltip z ciemnym, subtelnym kursorem, aby uniknąć jasnego tła w dark mode */}
                    <Tooltip
                      cursor={{ fill: 'rgba(150, 150, 150, 0.08)' }}
                      contentStyle={{
                        backgroundColor: 'rgba(23, 23, 23, 0.95)',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#fff',
                        fontSize: '11px'
                      }}
                    />
                    <Bar dataKey="count" fill={THEME_COLORS.rose} radius={[6, 6, 0, 0]} name="Zgłoszenia" />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-neutral-400">Brak zgłoszeń</div>
              )}
            </div>

            {/* Ostatnie zgłoszenia */}
            <div className="space-y-2 pt-2 border-t border-neutral-100 dark:border-neutral-700/60">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                Ostatnio zgłoszone usterki:
              </span>
              <div className="space-y-1.5 max-h-[140px] overflow-y-auto custom-scrollbar">
                {summaryData?.issues?.recent?.map((issue) => (
                  <div key={issue.id} className="flex items-center justify-between p-2 rounded-lg bg-neutral-50 dark:bg-neutral-900/60 text-xs">
                    <span className="font-medium text-neutral-800 dark:text-neutral-200 truncate max-w-[200px]">
                      {issue.issue_number || issue.description || `Zgłoszenie #${issue.id}`}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${PRIORITY_BADGES[issue.priority] || ''}`}>
                      {issue.priority}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Kontrola Jakości & Sesje Testowe z przełącznikiem 'Tylko ulubione' */}
        {showTests && (() => {
          const allActiveTests = summaryData?.tests?.active || [];
          const observedTestsCount = allActiveTests.filter(t => observedTests.includes(t.id)).length;
          const displayedTests = showOnlyObservedTests
            ? allActiveTests.filter(t => observedTests.includes(t.id))
            : allActiveTests;

          return (
            <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                    <Award size={18} className="text-teal-500" />
                    Protokoły Jakości & Testy Techniczne
                  </h3>
                  <p className="text-xs text-neutral-500">Średnia zdawalność testów: {summary.testPassRate}%</p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {/* Przełącznik: Pokazuj tylko ulubione testy */}
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showOnlyObservedTests;
                      setShowOnlyObservedTests(next);
                      const updated = { ...dashConfig, showOnlyObservedTests: next };
                      setDashConfig(updated);
                      localStorage.setItem('eta_dashboard_config', JSON.stringify(updated));
                      api.put('/auth/me', { preferences: { ...(user?.preferences || {}), dashboard_config: updated } }).catch(console.error);
                    }}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold transition-all ${
                      showOnlyObservedTests
                        ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-700 shadow-xs'
                        : 'bg-neutral-100 text-neutral-600 hover:text-neutral-900 dark:bg-neutral-700 dark:text-neutral-300 dark:hover:text-white border border-neutral-200 dark:border-neutral-600'
                    }`}
                    title="Przełącz wyświetlanie: Tylko ulubione testy / Wszystkie"
                  >
                    <Star size={13} className={showOnlyObservedTests ? 'fill-amber-500 text-amber-500' : 'text-neutral-400'} />
                    <span>{showOnlyObservedTests ? `Tylko Ulubione (${observedTestsCount})` : `Wszystkie (${allActiveTests.length})`}</span>
                  </button>

                  <Link to="/tests" className="text-xs text-primary-600 font-bold hover:underline">
                    Wszystkie testy →
                  </Link>
                </div>
              </div>

              <div className="space-y-3 max-h-[340px] overflow-y-auto custom-scrollbar pr-1">
                {displayedTests.map((test) => {
                  const isObserved = observedTests.includes(test.id);
                  return (
                    <div
                      key={test.id}
                      className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200/60 dark:border-neutral-700/60 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => toggleObservedTest(test.id)}
                            className={`text-lg leading-none transition-colors ${
                              isObserved ? 'text-amber-400' : 'text-neutral-300 dark:text-neutral-600 hover:text-amber-300'
                            }`}
                            title={isObserved ? 'Usuń z ulubionych / obserwowanych' : 'Dodaj do ulubionych / obserwowanych'}
                          >
                            ★
                          </button>
                          <span className="font-bold text-neutral-900 dark:text-white truncate">
                            {test.product?.name || `Protokół testu #${test.id}`}
                          </span>
                        </div>
                        <span className="text-[11px] text-teal-600 dark:text-teal-400 font-semibold">
                          {test.status}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="w-full bg-neutral-200 dark:bg-neutral-700 rounded-full h-2">
                          <div
                            className="bg-teal-500 h-2 rounded-full transition-all duration-500"
                            style={{ width: `${test.progress || 0}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[11px] text-neutral-400">
                          <span>Postęp punktów testowych</span>
                          <span className="font-bold text-neutral-700 dark:text-neutral-300">{test.progress || 0}%</span>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {displayedTests.length === 0 && (
                  <div className="py-12 text-center text-xs text-neutral-400 space-y-2">
                    <div className="text-amber-400 text-lg">★</div>
                    <div className="font-bold text-neutral-700 dark:text-neutral-300">
                      {showOnlyObservedTests ? 'Brak obserwowanych testów' : 'Brak otwartych sesji testowych w toku.'}
                    </div>
                    {showOnlyObservedTests && (
                      <p className="max-w-xs mx-auto text-neutral-500 text-[11px]">
                        Kliknij gwiazdkę ★ przy dowolnym teście, aby dodać go do ulubionych i monitorować tutaj.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </div>
    );
  };

  // Sekcja 9: Harmonogramy Gantta (nowy profesjonalny UI, grupy/fazy oraz wybór projektów)
  const renderGanttSection = () => {
    if (!dashConfig.sections.gantt_projects) return null;

    const allProjects = projects.byProject || [];
    const visibleProjects = (dashConfig.selectedGanttProjects && dashConfig.selectedGanttProjects.length > 0)
      ? allProjects.filter(p => dashConfig.selectedGanttProjects.includes(p.id))
      : allProjects;

    return (
      <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                <GanttChartSquare size={18} className="text-purple-500" />
                Postęp Harmonogramów Projektowych (Gantt)
              </h3>
              {dashConfig.selectedGanttProjects?.length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                  Wybrane ({visibleProjects.length}/{allProjects.length})
                </span>
              )}
            </div>
            <p className="text-xs text-neutral-500 mt-0.5">
              Średni wskaźnik realizacji: <strong>{summary.avgTaskProgress}%</strong> w {summary.totalGanttTasks} zadaniach
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Szybki selektor filtrowania projektów bezpośrednio w sekcji */}
            {allProjects.length > 1 && (
              <div className="flex items-center gap-1.5">
                <select
                  value={
                    dashConfig.selectedGanttProjects?.length === 1
                      ? String(dashConfig.selectedGanttProjects[0])
                      : (dashConfig.selectedGanttProjects?.length > 1 ? 'custom' : 'all')
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    let nextSelected = [];
                    if (val === 'all') nextSelected = [];
                    else if (val === 'custom') {
                      setIsConfigModalOpen(true);
                      setConfigModalTab('gantt_tests');
                      return;
                    } else {
                      nextSelected = [Number(val)];
                    }
                    const updated = { ...dashConfig, selectedGanttProjects: nextSelected };
                    setDashConfig(updated);
                    localStorage.setItem('eta_dashboard_config', JSON.stringify(updated));
                    api.put('/auth/me', { preferences: { ...(user?.preferences || {}), dashboard_config: updated } }).catch(console.error);
                  }}
                  className="px-2.5 py-1 rounded-xl text-xs font-semibold bg-neutral-100 dark:bg-neutral-700/80 text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-600 focus:ring-1 focus:ring-primary-500"
                >
                  <option value="all">Wszystkie projekty ({allProjects.length})</option>
                  {allProjects.map(p => (
                    <option key={p.id} value={String(p.id)}>{p.name}</option>
                  ))}
                  {dashConfig.selectedGanttProjects?.length > 1 && (
                    <option value="custom">Wybrane {dashConfig.selectedGanttProjects.length} projekty...</option>
                  )}
                </select>

                <button
                  type="button"
                  onClick={() => {
                    setIsConfigModalOpen(true);
                    setConfigModalTab('gantt_tests');
                  }}
                  className="p-1.5 text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                  title="Wybierz które projekty mają być wyświetlane"
                >
                  <Filter size={14} />
                </button>
              </div>
            )}

            <Link to="/gantt" className="text-xs text-primary-600 font-bold hover:underline flex items-center gap-1">
              Otwórz Gantta <ArrowRight size={13} />
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleProjects.map((p) => {
            const hasGroups = Array.isArray(p.groups) && p.groups.length > 0;
            const isExpanded = expandedProjectGroups[p.id] !== false; // domyślnie rozwinięte grupy

            return (
              <div
                key={p.id}
                className="p-5 rounded-2xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200/80 dark:border-neutral-700/80 space-y-4 shadow-xs hover:border-purple-300 dark:hover:border-purple-800 transition-all"
              >
                {/* Tytuł i procent ogólny */}
                <div className="flex justify-between items-start gap-2">
                  <div className="min-w-0">
                    <h4 className="font-bold text-sm text-neutral-900 dark:text-white truncate">
                      {p.name}
                    </h4>
                    {p.description && (
                      <p className="text-[11px] text-neutral-500 truncate mt-0.5">{p.description}</p>
                    )}
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 shrink-0">
                    {p.avgProgress}%
                  </span>
                </div>

                {/* Główny pasek postępu projektu */}
                <div className="w-full bg-neutral-200 dark:bg-neutral-700 rounded-full h-2.5 overflow-hidden">
                  <div
                    className="bg-purple-600 h-2.5 rounded-full transition-all duration-500"
                    style={{ width: `${p.avgProgress}%` }}
                  />
                </div>

                {/* Nowoczesne, estetyczne pigułki statusów (zastępujące emotki) */}
                <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-neutral-200/60 dark:border-neutral-800">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 font-semibold text-[10px]">
                    Zadań: {p.totalTasks}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                    <CheckCircle2 size={11} className="text-emerald-500" />
                    {p.completed} gotowe
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-bold text-[10px]">
                    <Activity size={11} className="text-blue-500" />
                    {p.inProgress} w toku
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 font-semibold text-[10px]">
                    <Clock size={11} className="text-neutral-400" />
                    {p.planned} plan
                  </span>
                </div>

                {/* Sekcja Progresu Grup / Faz Projektu */}
                {hasGroups && (
                  <div className="pt-2 border-t border-neutral-200/60 dark:border-neutral-800 space-y-2">
                    <button
                      type="button"
                      onClick={() => toggleProjectGroups(p.id)}
                      className="w-full flex items-center justify-between text-[11px] font-bold text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition-colors"
                    >
                      <span className="flex items-center gap-1.5">
                        <FolderTree size={13} className="text-purple-500" />
                        <span>Fazy i Grupy ({p.groups.length})</span>
                      </span>
                      <ChevronDown
                        size={14}
                        className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                      />
                    </button>

                    {isExpanded && (
                      <div className="space-y-2 pt-1 max-h-[180px] overflow-y-auto custom-scrollbar pr-1">
                        {p.groups.map(grp => (
                          <div
                            key={grp.id}
                            className="p-2.5 rounded-xl bg-white dark:bg-neutral-800/80 border border-neutral-200/60 dark:border-neutral-700/60 space-y-1.5 text-xs shadow-xs"
                          >
                            <div className="flex justify-between items-center gap-2">
                              <span className="font-bold text-neutral-800 dark:text-neutral-200 truncate flex items-center gap-1.5">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: grp.color || '#8b5cf6' }}
                                />
                                <span className="truncate">{grp.name}</span>
                              </span>
                              <span className="font-black text-neutral-900 dark:text-white shrink-0">
                                {grp.avgProgress}%
                              </span>
                            </div>

                            <div className="w-full bg-neutral-100 dark:bg-neutral-700 rounded-full h-1.5 overflow-hidden">
                              <div
                                className="h-1.5 rounded-full transition-all duration-300"
                                style={{
                                  width: `${grp.avgProgress}%`,
                                  backgroundColor: grp.color || '#8b5cf6'
                                }}
                              />
                            </div>

                            <div className="flex justify-between items-center text-[10px] text-neutral-400">
                              <span>Zadań: {grp.childrenCount}</span>
                              <div className="flex items-center gap-2 font-medium">
                                <span className="text-emerald-600 dark:text-emerald-400 font-bold">✓ {grp.completed}</span>
                                <span className="text-blue-600 dark:text-blue-400 font-bold">▶ {grp.inProgress}</span>
                                <span>⏳ {grp.planned}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {!visibleProjects.length && (
            <div className="col-span-full py-12 text-center text-xs text-neutral-400 space-y-2">
              <p>Brak projektów spełniających wybrane kryteria.</p>
              {dashConfig.selectedGanttProjects?.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const updated = { ...dashConfig, selectedGanttProjects: [] };
                    setDashConfig(updated);
                    localStorage.setItem('eta_dashboard_config', JSON.stringify(updated));
                    api.put('/auth/me', { preferences: { ...(user?.preferences || {}), dashboard_config: updated } }).catch(console.error);
                  }}
                  className="px-3 py-1 text-xs font-bold text-primary-600 hover:underline"
                >
                  Pokaż wszystkie projekty ({allProjects.length})
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  // Sekcja 10 & 11: Moje Zadania & Dokumenty (Personal Center)
  const renderPersonalSection = () => {
    const showMyActions = dashConfig.sections.my_actions;
    const showComments = dashConfig.sections.document_comments;
    if (!showMyActions && !showComments) return null;

    return (
      <div className="space-y-6">
        {/* Dokumenty wymagające akcji */}
        {showMyActions && (
          <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                  <FileText size={18} className="text-violet-600" />
                  Dokumenty Wymagające Twojej Akcji (Do Weryfikacji / Zatwierdzenia)
                </h3>
                <p className="text-xs text-neutral-500">Kliknij pozycję, aby natychmiast otworzyć dokument i go zatwierdzić</p>
              </div>
              <Link to="/documents" className="text-xs text-primary-600 font-bold hover:underline">
                Repozytorium ISO →
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {summaryData?.documents?.myActions?.map((doc) => (
                <div
                  key={doc.id}
                  onClick={() => navigate(`/documents?openDoc=${doc.id}`)}
                  className={`p-4 rounded-xl border text-xs cursor-pointer transition-all hover:scale-[1.01] ${
                    doc.is_correction
                      ? 'bg-orange-50/80 dark:bg-orange-950/30 border-orange-300 dark:border-orange-800 text-orange-900 dark:text-orange-200 hover:bg-orange-100'
                      : 'bg-violet-50/80 dark:bg-violet-950/30 border-violet-300 dark:border-violet-800 text-violet-900 dark:text-violet-200 hover:bg-violet-100'
                  }`}
                >
                  <div className="flex justify-between items-start">
                    <span className="font-extrabold text-[11px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/70 dark:bg-black/30">
                      {doc.status}
                    </span>
                    <span className="text-[11px] font-bold">Ver {doc.current_version || '1.0'}</span>
                  </div>
                  <h4 className="font-bold text-sm mt-2 line-clamp-2">{doc.title}</h4>
                  <div className="mt-3 flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                    <span>{new Date(doc.createdAt).toLocaleDateString()}</span>
                    <span className="font-semibold text-primary-600 dark:text-primary-400 flex items-center gap-1">
                      Otwórz <ArrowRight size={12} />
                    </span>
                  </div>
                </div>
              ))}
              {!summaryData?.documents?.myActions?.length && (
                <div className="col-span-full p-6 text-center text-xs text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/20 rounded-xl border border-emerald-200 dark:border-emerald-800 font-semibold">
                  ✓ Brak dokumentów oczekujących na Twoją weryfikację lub podpis. Masz czystą skrzynkę!
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tabela komentarzy w Twoich dokumentach */}
        {showComments && (
          <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                  <MessageSquare size={18} className="text-amber-500" />
                  Komentarze w Twoich Dokumentach (Interaktywny rejestr zadań)
                </h3>
                <p className="text-xs text-neutral-500">Możesz bezpośrednio z tego miejsca zmieniać statusy zgłoszonych uwag</p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[11px] text-neutral-500 uppercase bg-neutral-50 dark:bg-neutral-900/60 border-b border-neutral-200 dark:border-neutral-700">
                  <tr>
                    <th className="px-4 py-3 font-bold">Dokument</th>
                    <th className="px-4 py-3 font-bold">Autor</th>
                    <th className="px-4 py-3 font-bold">Treść Uwagi</th>
                    <th className="px-4 py-3 font-bold">Status Zadania</th>
                    <th className="px-4 py-3 font-bold">Data</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {summaryData?.documentComments?.recent?.length > 0 ? (
                    summaryData.documentComments.recent.map((comment) => (
                      <tr key={comment.id} className="hover:bg-neutral-50/80 dark:hover:bg-neutral-800/60 transition-colors">
                        <td className="px-4 py-3 font-bold text-neutral-900 dark:text-white">
                          {comment.document?.document_number || `Dokument #${comment.document_id}`}
                        </td>
                        <td className="px-4 py-3 text-neutral-600 dark:text-neutral-400 font-medium">
                          {comment.user_name || 'Użytkownik'}
                        </td>
                        <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300 max-w-[280px] truncate">
                          {comment.comment}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={comment.status || 'DO ZROBIENIA'}
                            onChange={(e) => handleCommentStatusChange(comment.document_id, comment.id, e.target.value)}
                            className={`text-xs font-bold rounded-lg border-0 py-1 px-2.5 cursor-pointer shadow-xs focus:ring-2 ${
                              comment.status === 'DO ZROBIENIA' ? 'bg-red-500 text-white' :
                              comment.status === 'W TOKU' ? 'bg-amber-500 text-white' :
                              comment.status === 'ZAKOŃCZONE' ? 'bg-emerald-600 text-white' :
                              'bg-neutral-200 text-neutral-800 dark:bg-neutral-700 dark:text-neutral-200'
                            }`}
                          >
                            <option value="DO ZROBIENIA" className="bg-white text-black">DO ZROBIENIA</option>
                            <option value="W TOKU" className="bg-white text-black">W TOKU</option>
                            <option value="ZAKOŃCZONE" className="bg-white text-black">ZAKOŃCZONE</option>
                            <option value="ODRZUCONE" className="bg-white text-black">ODRZUCONE</option>
                          </select>
                        </td>
                        <td className="px-4 py-3 text-neutral-400">
                          {new Date(comment.created_at).toLocaleString('pl-PL')}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="5" className="px-4 py-8 text-center text-neutral-400">
                        Brak aktywnych uwag do Twoich dokumentów.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  };

  // Sekcja 12: Szybkie skróty
  const renderQuickShortcutsSection = () => {
    if (!dashConfig.sections.quick_shortcuts) return null;
    return (
      <div className="bg-white dark:bg-neutral-800 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">
            Szybka Nawigacja do Modułów Systemu:
          </span>
          <span className="text-[11px] text-neutral-400">Dostęp bezpośredni</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {[
            { label: 'Zlecenia', to: '/orders', icon: ShoppingCart, color: 'text-emerald-500' },
            { label: 'Wyroby', to: '/products', icon: Package, color: 'text-blue-500' },
            { label: 'Magazyn', to: '/components', icon: Boxes, color: 'text-cyan-500' },
            { label: 'Serwis', to: '/issues', icon: Wrench, color: 'text-rose-500' },
            { label: 'Dokumenty', to: '/documents', icon: FileText, color: 'text-violet-500' },
            { label: 'Gantt', to: '/gantt', icon: GanttChartSquare, color: 'text-purple-500' },
            { label: 'Kalendarz', to: '/calendar', icon: Calendar, color: 'text-amber-500' },
            { label: 'Co nowego', to: '/changelog', icon: Sparkles, color: 'text-orange-500' }
          ].map((item, idx) => {
            const Icon = item.icon;
            return (
              <Link
                key={idx}
                to={item.to}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 hover:bg-neutral-100 dark:hover:bg-neutral-700/60 border border-neutral-200/60 dark:border-neutral-700/60 text-xs font-semibold text-neutral-700 dark:text-neutral-300 transition-colors group"
              >
                <Icon size={16} className={`${item.color} group-hover:scale-110 transition-transform`} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    );
  };

  // Widoczne karty KPI
  const visibleKPIs = KPI_ITEMS.filter(item => dashConfig.kpis[item.id] !== false);

  return (
    <div className="space-y-6 pb-12">
      {/* 1. EXECUTIVE OPERATIONAL HEADER */}
      <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {/* Czysta ikona w spójnym kolorze podstawowym */}
            <div className="p-3 bg-primary-600 text-white rounded-2xl shadow-sm flex-shrink-0">
              <BarChart3 size={28} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-2xl font-black text-neutral-900 dark:text-white tracking-tight">
                  Główny Kokpit ETA • Live Operations & BI
                </h1>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  Live Sync (100% Czas Rzeczywisty)
                </span>
                <span className="text-xs px-2.5 py-0.5 rounded-full font-medium bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
                  Wersja v2.0
                </span>
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                Zintegrowany wielowymiarowy kokpit fabryczny: Produkcja, Zlecenia, Magazyn, Jakość, Serwis, Harmonogramy Gantt i Zadania Pracownicze.
              </p>
            </div>
          </div>

          {/* Szybkie akcje, konfigurator i status synchronizacji */}
          <div className="flex items-center gap-2 self-start lg:self-center flex-wrap">
            {lastSync && (
              <span className="text-xs text-neutral-400 dark:text-neutral-500 font-medium hidden sm:inline mr-1">
                Aktualizacja: {lastSync}
              </span>
            )}

            {/* Szybki przełącznik trybu układu (Zakładki vs Pełny pulpit) */}
            <div className="flex items-center bg-neutral-100 dark:bg-neutral-700/80 p-0.5 rounded-xl border border-neutral-200 dark:border-neutral-600">
              <button
                onClick={() => handleToggleLayoutMode('tabs')}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  dashConfig.layoutMode === 'tabs'
                    ? 'bg-white dark:bg-neutral-800 text-primary-600 dark:text-primary-400 shadow-xs'
                    : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                }`}
                title="Widok uporządkowany w zakładkach"
              >
                <Layers size={13} />
                <span className="hidden sm:inline">Zakładki</span>
              </button>
              <button
                onClick={() => handleToggleLayoutMode('all')}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  dashConfig.layoutMode === 'all'
                    ? 'bg-white dark:bg-neutral-800 text-primary-600 dark:text-primary-400 shadow-xs'
                    : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                }`}
                title="Wszystkie wybrane sekcje na jednym ekranie"
              >
                <LayoutDashboard size={13} />
                <span className="hidden sm:inline">Wszystko</span>
              </button>
            </div>

            {/* Przycisk Konfiguratora Pulpitu */}
            <button
              onClick={handleOpenConfigModal}
              className="flex items-center gap-1.5 px-3 py-2 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-200 rounded-xl text-xs font-semibold transition-colors border border-neutral-200 dark:border-neutral-600"
              title="Dostosuj widok i wskaźniki pulpitu"
            >
              <SlidersHorizontal size={14} className="text-primary-500" />
              <span>Dostosuj</span>
            </button>

            {/* Odśwież */}
            <button
              onClick={() => fetchAllDashboardData(true)}
              disabled={refreshing}
              className="flex items-center gap-2 px-3 py-2 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-200 rounded-xl text-xs font-semibold transition-colors border border-neutral-200 dark:border-neutral-600"
              title="Wymuś odświeżenie danych"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin text-primary-500' : ''} />
              <span>{refreshing ? '...' : 'Odśwież'}</span>
            </button>

            <Link
              to="/changelog"
              className="flex items-center gap-1.5 px-3 py-2 bg-primary-50 hover:bg-primary-100 dark:bg-primary-950/50 dark:hover:bg-primary-900/60 text-primary-700 dark:text-primary-300 rounded-xl text-xs font-bold transition-colors border border-primary-200 dark:border-primary-800"
            >
              <Sparkles size={14} />
              <span>Co nowego</span>
            </Link>
          </div>
        </div>

        {/* PASEK ZAKRESU CZASOWEGO */}
        <div className="pt-4 border-t border-neutral-100 dark:border-neutral-700/60 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Calendar size={16} className="text-primary-600 dark:text-primary-400" />
            <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider">
              Okres Analizy:
            </span>
            <div className="flex flex-wrap items-center gap-1.5 ml-2">
              {[
                { id: '30days', label: 'Ostatnie 30 dni' },
                { id: 'quarter', label: 'Bieżący kwartał' },
                { id: 'year', label: 'Bieżący rok' },
                { id: 'all', label: 'Pełna baza (Wszystko)' }
              ].map(p => (
                <button
                  key={p.id}
                  onClick={() => handlePresetChange(p.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    activePreset === p.id
                      ? 'bg-primary-500 text-white shadow-xs font-bold'
                      : 'bg-neutral-100 dark:bg-neutral-700/60 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 bg-neutral-50 dark:bg-neutral-900 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs">
              <span className="text-neutral-400 font-medium">Od:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setActivePreset('custom');
                }}
                className="bg-transparent border-0 p-0 text-xs text-neutral-800 dark:text-neutral-200 focus:ring-0"
              />
            </div>
            <div className="flex items-center gap-1 bg-neutral-50 dark:bg-neutral-900 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs">
              <span className="text-neutral-400 font-medium">Do:</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setActivePreset('custom');
                }}
                className="bg-transparent border-0 p-0 text-xs text-neutral-800 dark:text-neutral-200 focus:ring-0"
              />
            </div>
            <button
              onClick={handleApplyCustomDates}
              className="px-3 py-1 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-xs font-bold transition-colors shadow-xs"
            >
              Filtruj
            </button>
            {(startDate || endDate) && (
              <button
                onClick={handleResetDates}
                className="px-2 py-1 bg-neutral-200 dark:bg-neutral-700 hover:bg-neutral-300 text-neutral-700 dark:text-neutral-300 rounded-lg text-xs"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 2. PASEK ZBIORCZYCH WSKAŹNIKÓW KPI (KONFIGUROWALNE KAFELKI) */}
      {visibleKPIs.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
          {visibleKPIs.map((kpi) => {
            const Icon = kpi.icon;
            const cardClass = kpi.customCardClass || `bg-white dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700 ${kpi.hoverBorder}`;

            return (
              <Link
                key={kpi.id}
                to={kpi.to}
                className={`p-4 rounded-2xl border shadow-sm transition-all group ${cardClass}`}
              >
                <div className="flex items-center justify-between text-neutral-500">
                  <span className="text-[11px] font-bold uppercase tracking-wider">{kpi.title}</span>
                  <Icon size={16} className={`${kpi.color} group-hover:scale-110 transition-transform`} />
                </div>
                <div className="mt-1 text-2xl font-black text-neutral-900 dark:text-white">
                  {kpi.value} {kpi.unit && <span className="text-xs font-normal text-neutral-500">{kpi.unit}</span>}
                </div>
                <div className={`text-[11px] mt-1 flex items-center justify-between ${kpi.subtextColor || 'text-neutral-400'}`}>
                  <span className="truncate">{kpi.subtext}</span>
                  <ArrowUpRight size={13} className="opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* 3. WIDOK: ZAKŁADKI VS PEŁNY JEDNOLITY PULPIT */}
      {dashConfig.layoutMode === 'tabs' ? (
        <>
          {/* NAWIGACJA ZAKŁADEK MODUŁOWYCH */}
          <div className="bg-white dark:bg-neutral-800 p-2 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex items-center justify-between gap-2 overflow-x-auto custom-scrollbar">
            <div className="flex items-center gap-1">
              {[
                { id: 'overview', label: 'Główny Przegląd & BI', icon: BarChart3 },
                { id: 'operations', label: 'Zlecenia & Magazyn', icon: MapPin },
                { id: 'quality_service', label: 'Serwis & Jakość', icon: Wrench },
                { id: 'projects', label: 'Harmonogramy Gantta', icon: GanttChartSquare },
                { id: 'personal', label: 'Moje Zadania & ISO', icon: CheckSquare, badge: myActionsCount }
              ].map(tab => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                      isActive
                        ? 'bg-primary-600 text-white shadow-sm'
                        : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700/60'
                    }`}
                  >
                    <Icon size={15} />
                    <span>{tab.label}</span>
                    {Boolean(tab.badge) && (
                      <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                        isActive ? 'bg-white text-primary-600' : 'bg-violet-100 text-violet-700 dark:bg-violet-900/60 dark:text-violet-300'
                      }`}>
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* TREŚĆ AKTYWNEJ ZAKŁADKI */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {renderTimelineSection()}
              {renderProductionAndGeoSection()}
            </div>
          )}

          {activeTab === 'operations' && (
            <div className="space-y-6">
              {renderOperationsSection()}
            </div>
          )}

          {activeTab === 'quality_service' && (
            <div className="space-y-6">
              {renderQualityAndServiceSection()}
            </div>
          )}

          {activeTab === 'projects' && (
            <div className="space-y-6">
              {renderGanttSection()}
            </div>
          )}

          {activeTab === 'personal' && (
            <div className="space-y-6">
              {renderPersonalSection()}
            </div>
          )}
        </>
      ) : (
        /* PEŁNY PULPIT: WSZYSTKIE MODUŁY NA JEDNYM EKRANIE */
        <div className="space-y-8">
          <div className="space-y-6">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-400">
              <TrendingUp size={14} className="text-primary-500" />
              <span>1. Dynamika & Struktura Produkcji</span>
            </div>
            {renderTimelineSection()}
            {renderProductionAndGeoSection()}
          </div>

          <div className="space-y-6">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-400">
              <MapPin size={14} className="text-emerald-500" />
              <span>2. Zlecenia & Gospodarka Magazynowa</span>
            </div>
            {renderOperationsSection()}
          </div>

          <div className="space-y-6">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-400">
              <Wrench size={14} className="text-rose-500" />
              <span>3. Serwis & Kontrola Jakości</span>
            </div>
            {renderQualityAndServiceSection()}
          </div>

          <div className="space-y-6">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-400">
              <GanttChartSquare size={14} className="text-purple-500" />
              <span>4. Projekty & Harmonogramy Gantt</span>
            </div>
            {renderGanttSection()}
          </div>

          <div className="space-y-6">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-400">
              <CheckSquare size={14} className="text-violet-500" />
              <span>5. Zadania Pracownika & Obieg ISO</span>
            </div>
            {renderPersonalSection()}
          </div>
        </div>
      )}

      {/* 4. SZYBKIE SKRÓTY DO GŁÓWNYCH MODUŁÓW (BOTTOM TOOLBAR) */}
      {renderQuickShortcutsSection()}

      {/* ======================================================== */}
      {/* MODAL KONFIGURATORA PULPITU                              */}
      {/* ======================================================== */}
      <AnimatePresence>
        {isConfigModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-white dark:bg-neutral-800 rounded-3xl border border-neutral-200 dark:border-neutral-700 shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden"
            >
              {/* Header modalu */}
              <div className="p-6 border-b border-neutral-200 dark:border-neutral-700 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-primary-50 dark:bg-primary-950/50 text-primary-600 dark:text-primary-400 rounded-xl">
                    <SlidersHorizontal size={20} />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-neutral-900 dark:text-white">
                      Konfiguracja Pulpitu ETA
                    </h3>
                    <p className="text-xs text-neutral-500">
                      Dostosuj widok, włącz/wyłącz wskaźniki i moduły według własnych preferencji.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setIsConfigModalOpen(false)}
                  className="p-2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Nawigacja w modalu */}
              <div className="px-6 pt-4 border-b border-neutral-200 dark:border-neutral-700 flex gap-2 overflow-x-auto custom-scrollbar">
                {[
                  { id: 'layout', label: 'Układ & Widok' },
                  { id: 'kpis', label: 'Karty KPI' },
                  { id: 'sections', label: 'Sekcje i Wykresy' },
                  { id: 'gantt_tests', label: 'Gantt & Testy' }
                ].map(t => (
                  <button
                    key={t.id}
                    onClick={() => setConfigModalTab(t.id)}
                    className={`pb-3 px-3 text-xs font-bold border-b-2 whitespace-nowrap transition-all ${
                      configModalTab === t.id
                        ? 'border-primary-600 text-primary-600 dark:text-primary-400'
                        : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-300'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Zawartość wybranej zakładki */}
              <div className="p-6 overflow-y-auto custom-scrollbar flex-1 space-y-6">
                {/* 1. UKŁAD & WIDOK */}
                {configModalTab === 'layout' && (
                  <div className="space-y-6">
                    <div>
                      <label className="text-xs font-bold text-neutral-800 dark:text-neutral-200 block mb-2">
                        Tryb prezentacji danych:
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setTempConfig(prev => ({ ...prev, layoutMode: 'tabs' }))}
                          className={`p-4 rounded-2xl border text-left transition-all ${
                            tempConfig.layoutMode === 'tabs'
                              ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-950/30 ring-2 ring-primary-500/20'
                              : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-700/50'
                          }`}
                        >
                          <div className="flex items-center gap-2 font-bold text-sm text-neutral-900 dark:text-white">
                            <Layers size={16} className="text-primary-500" />
                            <span>Tryb Zakładek (Kompaktowy)</span>
                          </div>
                          <p className="text-xs text-neutral-500 mt-1">
                            Podział na 5 zakładek tematycznych: Główny Przegląd, Operacje, Serwis, Harmonogramy i Moje Zadania.
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => setTempConfig(prev => ({ ...prev, layoutMode: 'all' }))}
                          className={`p-4 rounded-2xl border text-left transition-all ${
                            tempConfig.layoutMode === 'all'
                              ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-950/30 ring-2 ring-primary-500/20'
                              : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-700/50'
                          }`}
                        >
                          <div className="flex items-center gap-2 font-bold text-sm text-neutral-900 dark:text-white">
                            <LayoutDashboard size={16} className="text-primary-500" />
                            <span>Pełny Pulpit (Wszystko na raz)</span>
                          </div>
                          <p className="text-xs text-neutral-500 mt-1">
                            Wszystkie wybrane sekcje i wykresy widoczne pionowo w jednym ciągłym widoku.
                          </p>
                        </button>
                      </div>
                    </div>

                    {tempConfig.layoutMode === 'tabs' && (
                      <div>
                        <label className="text-xs font-bold text-neutral-800 dark:text-neutral-200 block mb-2">
                          Domyślna zakładka startowa:
                        </label>
                        <select
                          value={tempConfig.defaultTab || 'overview'}
                          onChange={(e) => setTempConfig(prev => ({ ...prev, defaultTab: e.target.value }))}
                          className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 text-xs font-semibold text-neutral-800 dark:text-neutral-200 focus:ring-2 focus:ring-primary-500"
                        >
                          <option value="overview">Główny Przegląd & Wykresy BI</option>
                          <option value="operations">Zlecenia & Magazyn</option>
                          <option value="quality_service">Serwis & Jakość</option>
                          <option value="projects">Harmonogramy Gantta</option>
                          <option value="personal">Moje Zadania & Obieg ISO</option>
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {/* 2. KARTY KPI */}
                {configModalTab === 'kpis' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-neutral-500">
                        Wybierz, które wskaźniki podsumowujące mają być widoczne na górnym pasku:
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const allTrue = {};
                            Object.keys(DEFAULT_DASHBOARD_CONFIG.kpis).forEach(k => allTrue[k] = true);
                            setTempConfig(prev => ({ ...prev, kpis: allTrue }));
                          }}
                          className="text-[11px] font-bold text-primary-600 hover:underline"
                        >
                          Wszystkie
                        </button>
                        <span>•</span>
                        <button
                          type="button"
                          onClick={() => {
                            const allFalse = {};
                            Object.keys(DEFAULT_DASHBOARD_CONFIG.kpis).forEach(k => allFalse[k] = false);
                            setTempConfig(prev => ({ ...prev, kpis: allFalse }));
                          }}
                          className="text-[11px] font-bold text-neutral-500 hover:underline"
                        >
                          Ukryj wszystkie
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {KPI_ITEMS.map(kpi => {
                        const Icon = kpi.icon;
                        const isChecked = tempConfig.kpis[kpi.id] !== false;
                        return (
                          <label
                            key={kpi.id}
                            className={`flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                              isChecked
                                ? 'bg-primary-50/30 dark:bg-primary-950/20 border-primary-300 dark:border-primary-800 text-neutral-900 dark:text-white'
                                : 'bg-neutral-50 dark:bg-neutral-900/40 border-neutral-200 dark:border-neutral-700 text-neutral-400'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <Icon size={16} className={kpi.color} />
                              <span className="font-bold">{kpi.title}</span>
                            </div>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setTempConfig(prev => ({
                                  ...prev,
                                  kpis: { ...prev.kpis, [kpi.id]: checked }
                                }));
                              }}
                              className="w-4 h-4 text-primary-600 rounded-sm focus:ring-primary-500"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 3. SEKCJE I WYKRESY */}
                {configModalTab === 'sections' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-neutral-500">
                        Włącz lub wyłącz moduły prezentowane w kokpicie:
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const allTrue = {};
                            Object.keys(DEFAULT_DASHBOARD_CONFIG.sections).forEach(k => allTrue[k] = true);
                            setTempConfig(prev => ({ ...prev, sections: allTrue }));
                          }}
                          className="text-[11px] font-bold text-primary-600 hover:underline"
                        >
                          Wszystkie
                        </button>
                        <span>•</span>
                        <button
                          type="button"
                          onClick={() => {
                            const allFalse = {};
                            Object.keys(DEFAULT_DASHBOARD_CONFIG.sections).forEach(k => allFalse[k] = false);
                            setTempConfig(prev => ({ ...prev, sections: allFalse }));
                          }}
                          className="text-[11px] font-bold text-neutral-500 hover:underline"
                        >
                          Ukryj wszystkie
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {[
                        { id: 'timeline', label: 'Dynamika Zleceń & Produkcji w Czasie', desc: 'Wykres powierzchniowy (AreaChart) trendów miesięcznych' },
                        { id: 'production_models', label: 'Rozkład Modeli Wyrobów', desc: 'Wykres kołowy i lista najpopularniejszych modeli w produkcji' },
                        { id: 'orders_geo', label: 'Geografia Zleceń & Stacje Kolejowe', desc: 'Rozmieszczenie zamówień wg miast i posterunków' },
                        { id: 'upcoming_deadlines', label: 'Najbliższe Terminy Zleceń (Odbiory)', desc: 'Kalendarium odbiorów i dni do terminu' },
                        { id: 'low_stock', label: 'Komponenty Poniżej Stanu Minimalnego', desc: 'Alerty braków w magazynie' },
                        { id: 'pending_deliveries', label: 'Oczekujące Dostawy Zaopatrzenia', desc: 'Harmonogram planowanych dostaw części' },
                        { id: 'issues_chart', label: 'Zgłoszenia Serwisowe wg Priorytetu', desc: 'Wykres słupkowy usterek oraz ostatnie zgłoszenia' },
                        { id: 'quality_tests', label: 'Protokoły Jakości & Testy Techniczne', desc: 'Wskaźnik zdawalności i obserwowane procedury testowe' },
                        { id: 'gantt_projects', label: 'Postęp Harmonogramów Projektowych (Gantt)', desc: 'Paski realizacji poszczególnych projektów fabrycznych i faz' },
                        { id: 'my_actions', label: 'Dokumenty Wymagające Twojej Akcji', desc: 'Szybkie przejście do weryfikacji i akceptacji ISO' },
                        { id: 'document_comments', label: 'Komentarze i Uwagi w Twoich Dokumentach', desc: 'Interaktywny rejestr z bezpośrednią zmianą statusu' },
                        { id: 'quick_shortcuts', label: 'Dolny Pasek Szybkich Skrótów', desc: 'Kafelki bezpośredniego przejścia do podstron systemu' }
                      ].map(sec => {
                        const isChecked = tempConfig.sections[sec.id] !== false;
                        return (
                          <label
                            key={sec.id}
                            className={`flex items-start justify-between p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                              isChecked
                                ? 'bg-primary-50/20 dark:bg-primary-950/20 border-primary-200 dark:border-primary-800'
                                : 'bg-neutral-50 dark:bg-neutral-900/40 border-neutral-200 dark:border-neutral-700 opacity-60'
                            }`}
                          >
                            <div className="pr-4">
                              <div className="font-bold text-neutral-900 dark:text-white">{sec.label}</div>
                              <div className="text-[11px] text-neutral-500 mt-0.5">{sec.desc}</div>
                            </div>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setTempConfig(prev => ({
                                  ...prev,
                                  sections: { ...prev.sections, [sec.id]: checked }
                                }));
                              }}
                              className="w-4 h-4 text-primary-600 rounded-sm focus:ring-primary-500 mt-0.5"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 4. GANTT & TESTY (Personalizacja widoku Gantta i testów technicznych) */}
                {configModalTab === 'gantt_tests' && (
                  <div className="space-y-6">
                    {/* Preferencja testów ulubionych */}
                    <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-700 space-y-2">
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                            <Star size={14} className="text-amber-500 fill-amber-500" />
                            <span>Filtrowanie testów technicznych</span>
                          </h4>
                          <p className="text-[11px] text-neutral-500 mt-0.5">
                            Domyślnie pokazuj w sekcji jakości tylko sesje testowe oznaczone gwiazdką ★
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={tempConfig.showOnlyObservedTests || false}
                          onChange={(e) => {
                            setTempConfig(prev => ({
                              ...prev,
                              showOnlyObservedTests: e.target.checked
                            }));
                          }}
                          className="w-4 h-4 text-primary-600 rounded-sm focus:ring-primary-500"
                        />
                      </div>
                    </div>

                    {/* Wybór projektów Gantta */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                            <GanttChartSquare size={14} className="text-purple-500" />
                            <span>Wybór projektów Gantta do wyświetlania na pulpicie</span>
                          </h4>
                          <p className="text-[11px] text-neutral-500 mt-0.5">
                            Zaznacz projekty, które chcesz stale monitorować na głównym pulpicie (jeśli żaden nie jest zaznaczony, widoczne są wszystkie):
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const allIds = (projects.byProject || []).map(p => p.id);
                              setTempConfig(prev => ({ ...prev, selectedGanttProjects: allIds }));
                            }}
                            className="text-[11px] font-bold text-primary-600 hover:underline"
                          >
                            Zaznacz wszystkie
                          </button>
                          <span>•</span>
                          <button
                            type="button"
                            onClick={() => {
                              setTempConfig(prev => ({ ...prev, selectedGanttProjects: [] }));
                            }}
                            className="text-[11px] font-bold text-neutral-500 hover:underline"
                          >
                            Pokaż wszystkie
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2">
                        {(projects.byProject || []).map(p => {
                          const isSelected = !tempConfig.selectedGanttProjects?.length || tempConfig.selectedGanttProjects.includes(p.id);
                          return (
                            <label
                              key={p.id}
                              className={`flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-purple-50/30 dark:bg-purple-950/20 border-purple-300 dark:border-purple-800 text-neutral-900 dark:text-white'
                                  : 'bg-neutral-50 dark:bg-neutral-900/40 border-neutral-200 dark:border-neutral-700 text-neutral-400'
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-bold">{p.name}</span>
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-semibold">
                                  {p.totalTasks} zadań • {p.avgProgress}%
                                </span>
                              </div>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  let currentSelected = tempConfig.selectedGanttProjects?.length
                                    ? [...tempConfig.selectedGanttProjects]
                                    : (projects.byProject || []).map(item => item.id);

                                  if (checked) {
                                    if (!currentSelected.includes(p.id)) currentSelected.push(p.id);
                                  } else {
                                    currentSelected = currentSelected.filter(id => id !== p.id);
                                  }

                                  // Jeśli odznaczono wszystkie, traktujemy jako [] (wszystkie widoczne)
                                  setTempConfig(prev => ({
                                    ...prev,
                                    selectedGanttProjects: currentSelected
                                  }));
                                }}
                                className="w-4 h-4 text-purple-600 rounded-sm focus:ring-purple-500"
                              />
                            </label>
                          );
                        })}

                        {!projects.byProject?.length && (
                          <div className="py-6 text-center text-xs text-neutral-400">
                            Brak aktywnych projektów w bazie Gantta.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Stopka modalu */}
              <div className="p-4 border-t border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/50 flex items-center justify-between">
                <button
                  type="button"
                  onClick={handleResetToDefaultConfig}
                  className="flex items-center gap-1.5 px-3 py-2 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white text-xs font-semibold"
                >
                  <RotateCcw size={14} />
                  <span>Domyślne</span>
                </button>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setIsConfigModalOpen(false)}
                    className="px-4 py-2 bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-800 dark:text-neutral-200 rounded-xl text-xs font-bold transition-colors"
                  >
                    Anuluj
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveConfig(tempConfig)}
                    className="flex items-center gap-1.5 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-xs font-bold transition-colors shadow-xs"
                  >
                    <Check size={14} />
                    <span>Zapisz ustawienia</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default DashboardPage;
