import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { toast } from 'react-hot-toast';
import * as XLSX from 'xlsx';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, AreaChart, Area, CartesianGrid, Legend
} from 'recharts';
import {
  Calendar, Download, ExternalLink, Filter, BarChart3, PieChart as PieIcon,
  CheckCircle, AlertTriangle, Layers, Building2, MapPin, Wrench, ShieldCheck,
  RefreshCw, FileSpreadsheet, Printer, Globe, Copy, Check, Eye, HelpCircle,
  TrendingUp, Package, Clock, Truck, ShieldAlert, Cpu, CheckSquare,
  AlertOctagon, Boxes, Award, GanttChartSquare, Code2
} from 'lucide-react';
import API_URL from '../config';

const COLORS = {
  primary: '#3b82f6',
  success: '#10b981',
  warning: '#f59e0b',
  danger: '#ef4444',
  purple: '#8b5cf6',
  indigo: '#6366f1',
  teal: '#14b8a6',
  rose: '#f43f5e',
  amber: '#d97706',
  slate: '#64748b'
};

const PIE_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#14b8a6'];
const PRIORITY_COLORS = {
  'Krytyczny': '#ef4444',
  'Wysoki': '#f97316',
  'Normalny': '#3b82f6',
  'Niski': '#10b981'
};

const AdminBIReportHub = () => {
  // Tryb widoku: 'native' (wbudowany kokpit analityczny) lub 'embed' (osadzony Power BI iframe)
  const [viewMode, setViewMode] = useState('native');

  // Filtry dat
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activePreset, setActivePreset] = useState('all');

  // Konfiguracja widoczności modułów
  const [modules, setModules] = useState({
    production: true,
    orders: true,
    clients: true,
    issues: true,
    documentation: true,
    warehouse: true,
    deliveries: true,
    warranties: true,
    quality: true,
    projects: true
  });

  // Stan danych
  const [analyticsData, setAnalyticsData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Ustawienia Power BI Embed
  const [embedUrl, setEmbedUrl] = useState('');
  const [embedInput, setEmbedInput] = useState('');
  const [isSavingEmbed, setIsSavingEmbed] = useState(false);

  // Modal Direct Feed (Web API)
  const [isFeedModalOpen, setIsFeedModalOpen] = useState(false);
  const [copiedFeedUrl, setCopiedFeedUrl] = useState(false);

  const getHeaders = () => ({
    headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
  });

  // Pobranie danych analitycznych
  const fetchAnalytics = async (isManualRefresh = false) => {
    try {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);

      const params = {};
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;

      const res = await axios.get(`${API_URL}/admin/reports/analytics`, {
        ...getHeaders(),
        params
      });

      setAnalyticsData(res.data);
    } catch (err) {
      console.error('Błąd pobierania danych analitycznych BI:', err);
      toast.error('Nie udało się załadować danych analitycznych');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const fetchSettings = async () => {
    try {
      const res = await axios.get(`${API_URL}/admin/settings`, getHeaders());
      if (res.data && res.data.powerbi_embed_url) {
        setEmbedUrl(res.data.powerbi_embed_url);
        setEmbedInput(res.data.powerbi_embed_url);
      }
    } catch (err) {
      console.error('Błąd pobierania ustawień Power BI:', err);
    }
  };

  useEffect(() => {
    fetchAnalytics();
    fetchSettings();
  }, []);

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

  const handleApplyFilters = () => {
    fetchAnalytics(true);
  };

  const handleResetFilters = () => {
    setStartDate('');
    setEndDate('');
    setActivePreset('all');
    setTimeout(() => {
      fetchAnalytics(true);
    }, 50);
  };

  const toggleModule = (modKey) => {
    setModules(prev => ({ ...prev, [modKey]: !prev[modKey] }));
  };

  const handleSaveEmbedUrl = async () => {
    if (!embedInput.trim()) {
      return toast.error('Podaj poprawny adres URL raportu Power BI');
    }
    try {
      setIsSavingEmbed(true);
      await axios.put(`${API_URL}/admin/settings/powerbi_embed_url`, { value: embedInput.trim() }, getHeaders());
      setEmbedUrl(embedInput.trim());
      toast.success('Zapisano adres raportu Power BI!');
    } catch (err) {
      toast.error('Błąd zapisu adresu raportu Power BI');
    } finally {
      setIsSavingEmbed(false);
    }
  };

  // Eksport wieloarkuszowy Excel dla Power BI Desktop
  const handleExportPowerBIExcel = async () => {
    const toastId = toast.loading('Przygotowywanie pełnego zestawu danych dla Power BI...');
    try {
      const params = {};
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;

      const res = await axios.get(`${API_URL}/admin/reports/powerbi-feed`, {
        ...getHeaders(),
        params
      });

      const {
        tabela_kpis, tabela_produkty, tabela_zamowienia, tabela_usterki,
        tabela_klienci, tabela_magazyn_komponenty, tabela_dostawy,
        tabela_testy_jakosci, tabela_gwarancje, tabela_projekty_gantt,
        tabela_harmonogramy_projekty, tabela_oprogramowanie
      } = res.data;

      const wb = XLSX.utils.book_new();

      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tabela_kpis || []), 'Podsumowanie_KPI');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tabela_produkty || []), 'Wymiar_Produkty');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tabela_zamowienia || []), 'Wymiar_Zamowienia');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tabela_usterki || []), 'Fakty_Usterki');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tabela_klienci || []), 'Wymiar_Klienci');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tabela_magazyn_komponenty || []), 'Magazyn_Komponenty');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tabela_dostawy || []), 'Fakty_Dostawy');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tabela_testy_jakosci || []), 'Kontrola_Jakosci');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tabela_gwarancje || []), 'Wymiar_Gwarancje');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tabela_projekty_gantt || []), 'Harmonogramy_Gantt_Zadania');
      if (tabela_harmonogramy_projekty && tabela_harmonogramy_projekty.length > 0) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tabela_harmonogramy_projekty), 'Harmonogramy_Projekty');
      }
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tabela_oprogramowanie || []), 'Wersje_Software');

      const rangeTag = startDate || endDate ? `_${startDate || 'start'}_do_${endDate || 'teraz'}` : '_Pelna_Baza';
      const fileName = `PowerBI_Dataset_ETA_Kompletny${rangeTag}.xlsx`;

      XLSX.writeFile(wb, fileName);
      toast.success('Pobrano kompletny zestaw danych Power BI (Excel)!', { id: toastId });
    } catch (err) {
      console.error('Błąd eksportu Excel:', err);
      toast.error('Błąd podczas generowania pliku Excel', { id: toastId });
    }
  };

  const directFeedUrl = `${API_URL}/admin/reports/powerbi-feed${startDate || endDate ? `?startDate=${startDate}&endDate=${endDate}` : ''}`;
  const handleCopyFeedUrl = () => {
    navigator.clipboard.writeText(directFeedUrl);
    setCopiedFeedUrl(true);
    toast.success('Skopiowano URL głównego feedu do schowka!');
    setTimeout(() => setCopiedFeedUrl(false), 3000);
  };

  const handlePrint = () => {
    window.print();
  };

  const summary = analyticsData?.summary || {};
  const production = analyticsData?.production || { byModel: [], byStatus: [] };
  const orders = analyticsData?.orders || { byCity: [], byLine: [], byStatus: [] };
  const clients = analyticsData?.clients || { topClients: [], topRecipients: [] };
  const issues = analyticsData?.issues || { byPriority: [], byStatus: [], topAffectedProducts: [] };
  const warehouse = analyticsData?.warehouse || { componentsComparison: [], criticalStockList: [] };
  const deliveries = analyticsData?.deliveries || { byStatus: [], topSuppliers: [], upcomingDeliveries: [] };
  const warranties = analyticsData?.warranties || { expiringSoonList: [] };
  const quality = analyticsData?.quality || { byStatus: [] };
  const projects = analyticsData?.projects || { byStatus: [] };
  const software = analyticsData?.software || { list: [] };
  const timeline = analyticsData?.timeline || [];

  return (
    <div className="space-y-6">
      {/* NAGŁÓWEK MODUŁU I PRZEŁĄCZNIK HYBRYDOWY */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm print:hidden">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-gradient-to-br from-amber-500 to-primary-600 text-white rounded-xl shadow-md">
              <BarChart3 size={24} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                Centrum Raportów & Power BI
                <span className="text-xs px-2.5 py-0.5 rounded-full font-medium bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  Tryb Rozszerzony (Pełna Baza ETA)
                </span>
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Wielowymiarowy kokpit BI: Produkcja, Zamówienia, Magazyn, Dostawy, Jakość, Gwarancje, Serwis i Gantt
              </p>
            </div>
          </div>
        </div>

        {/* PRZEŁĄCZNIK TRYBÓW I AKCJE */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="bg-neutral-100 dark:bg-neutral-900/80 p-1 rounded-xl flex items-center border border-neutral-200 dark:border-neutral-700">
            <button
              onClick={() => setViewMode('native')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                viewMode === 'native'
                  ? 'bg-white dark:bg-neutral-800 text-primary-600 dark:text-primary-400 shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              <BarChart3 size={15} />
              Kokpit Analityczny (BI)
            </button>
            <button
              onClick={() => setViewMode('embed')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                viewMode === 'embed'
                  ? 'bg-white dark:bg-neutral-800 text-amber-600 dark:text-amber-400 shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              <Globe size={15} />
              Osadzony Power BI (Embed)
            </button>
          </div>

          <button
            onClick={handleExportPowerBIExcel}
            className="flex items-center gap-2 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold transition-colors shadow-sm"
            title="Eksportuj 10 arkuszy z pełnym modelem danych dla Power BI Desktop"
          >
            <FileSpreadsheet size={16} />
            Pobierz dla Power BI (.xlsx)
          </button>

          <button
            onClick={() => setIsFeedModalOpen(true)}
            className="flex items-center gap-2 px-3 py-2 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-200 rounded-xl text-xs font-medium transition-colors border border-neutral-200 dark:border-neutral-600"
            title="Linki API do automatycznego odświeżania tabel w Power BI"
          >
            <ExternalLink size={15} />
            Katalog Źródeł Power BI (API)
          </button>

          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-3 py-2 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-200 rounded-xl text-xs font-medium transition-colors border border-neutral-200 dark:border-neutral-600"
          >
            <Printer size={15} />
            Drukuj / PDF
          </button>

          <button
            onClick={() => fetchAnalytics(true)}
            disabled={refreshing}
            className="p-2 text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-200 bg-neutral-100 dark:bg-neutral-700 rounded-xl transition-colors border border-neutral-200 dark:border-neutral-600"
          >
            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* PANEL KONTROLNY: TERMIN ORAZ ROZSZERZONE MODUŁY */}
      {viewMode === 'native' && (
        <div className="bg-white dark:bg-neutral-800 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4 print:hidden">
          {/* Zakres dat */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-neutral-100 dark:border-neutral-700/60 pb-4">
            <div className="flex items-center gap-2">
              <Calendar size={18} className="text-primary-600 dark:text-primary-400" />
              <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                Zakres Raportowania:
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => handlePresetChange('30days')}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                  activePreset === '30days'
                    ? 'bg-primary-50 text-primary-700 dark:bg-primary-950/70 dark:text-primary-300 border border-primary-300 dark:border-primary-700'
                    : 'bg-neutral-100 dark:bg-neutral-700/60 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200'
                }`}
              >
                Ostatnie 30 dni
              </button>
              <button
                onClick={() => handlePresetChange('quarter')}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                  activePreset === 'quarter'
                    ? 'bg-primary-50 text-primary-700 dark:bg-primary-950/70 dark:text-primary-300 border border-primary-300 dark:border-primary-700'
                    : 'bg-neutral-100 dark:bg-neutral-700/60 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200'
                }`}
              >
                Bieżący kwartał (90 dni)
              </button>
              <button
                onClick={() => handlePresetChange('year')}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                  activePreset === 'year'
                    ? 'bg-primary-50 text-primary-700 dark:bg-primary-950/70 dark:text-primary-300 border border-primary-300 dark:border-primary-700'
                    : 'bg-neutral-100 dark:bg-neutral-700/60 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200'
                }`}
              >
                Bieżący rok
              </button>
              <button
                onClick={() => handlePresetChange('all')}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                  activePreset === 'all'
                    ? 'bg-primary-50 text-primary-700 dark:bg-primary-950/70 dark:text-primary-300 border border-primary-300 dark:border-primary-700'
                    : 'bg-neutral-100 dark:bg-neutral-700/60 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200'
                }`}
              >
                Pełna historia (Wszystko)
              </button>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 bg-neutral-50 dark:bg-neutral-900 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs">
                <span className="text-neutral-400 font-medium">Od:</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => { setStartDate(e.target.value); setActivePreset('custom'); }}
                  className="bg-transparent border-none text-neutral-800 dark:text-neutral-200 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5 bg-neutral-50 dark:bg-neutral-900 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs">
                <span className="text-neutral-400 font-medium">Do:</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => { setEndDate(e.target.value); setActivePreset('custom'); }}
                  className="bg-transparent border-none text-neutral-800 dark:text-neutral-200 focus:outline-none"
                />
              </div>
              <button
                onClick={handleApplyFilters}
                className="px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-xs font-semibold transition-colors shadow-sm"
              >
                Zastosuj
              </button>
              {(startDate || endDate) && (
                <button
                  onClick={handleResetFilters}
                  className="px-2.5 py-1.5 bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-300 rounded-lg text-xs"
                >
                  Wyczyść
                </button>
              )}
            </div>
          </div>

          {/* Konfigurator modułów analitycznych */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
              Wybierz moduły do prezentacji w raporcie:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {[
                { key: 'production', label: 'Produkcja & Wyroby', icon: Package, color: 'blue' },
                { key: 'orders', label: 'Zamówienia & Geografia', icon: MapPin, color: 'emerald' },
                { key: 'clients', label: 'Klienci & Odbiorcy', icon: Building2, color: 'purple' },
                { key: 'issues', label: 'Serwis & Usterki', icon: Wrench, color: 'rose' },
                { key: 'documentation', label: 'Dokumentacja Techniczna', icon: ShieldCheck, color: 'amber' },
                { key: 'warehouse', label: 'Magazyn & Podzespoły', icon: Boxes, color: 'cyan' },
                { key: 'deliveries', label: 'Zaopatrzenie & Dostawy', icon: Truck, color: 'indigo' },
                { key: 'warranties', label: 'Cykl Życia & Gwarancje', icon: ShieldAlert, color: 'orange' },
                { key: 'quality', label: 'Kontrola Jakości & Testy', icon: Award, color: 'teal' },
                { key: 'projects', label: 'Harmonogramy Gantta', icon: GanttChartSquare, color: 'slate' },
              ].map(m => {
                const IconComponent = m.icon;
                const isChecked = modules[m.key];
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => toggleModule(m.key)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-all ${
                      isChecked
                        ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 border-transparent shadow-sm'
                        : 'bg-neutral-100 text-neutral-400 border-neutral-200 dark:bg-neutral-800 dark:border-neutral-700'
                    }`}
                  >
                    <IconComponent size={13} />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* TRYB 1: ROZSZERZONY KOKPIT ANALITYCZNY (NATIVE BI)       */}
      {/* ======================================================== */}
      {viewMode === 'native' && (
        <div className="space-y-6">
          {/* PASEK ZBIORCZYCH WSKAŹNIKÓW KPI (10 KAFELKÓW) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
            {/* KPI 1: Wyroby */}
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
              <div className="flex items-center justify-between text-neutral-500">
                <span className="text-[11px] font-bold uppercase tracking-wider">Wyroby</span>
                <Package size={16} className="text-blue-500" />
              </div>
              <div className="mt-1 text-2xl font-black text-neutral-900 dark:text-white">
                {summary.totalProducts ?? 0} <span className="text-xs font-normal text-neutral-500">szt.</span>
              </div>
              <div className="text-[11px] text-neutral-400 mt-1">{production.byModel?.length || 0} modeli</div>
            </div>

            {/* KPI 2: Zamówienia */}
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
              <div className="flex items-center justify-between text-neutral-500">
                <span className="text-[11px] font-bold uppercase tracking-wider">Zamówienia</span>
                <MapPin size={16} className="text-emerald-500" />
              </div>
              <div className="mt-1 text-2xl font-black text-neutral-900 dark:text-white">
                {summary.totalOrders ?? 0} <span className="text-xs font-normal text-neutral-500">zleceń</span>
              </div>
              <div className="text-[11px] text-neutral-400 mt-1">{orders.byCity?.length || 0} stacji/miast</div>
            </div>

            {/* KPI 3: Magazyn i Alerty */}
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
              <div className="flex items-center justify-between text-neutral-500">
                <span className="text-[11px] font-bold uppercase tracking-wider">Magazyn</span>
                <Boxes size={16} className="text-cyan-500" />
              </div>
              <div className="mt-1 text-2xl font-black text-neutral-900 dark:text-white">
                {summary.totalComponents ?? 0} <span className="text-xs font-normal text-neutral-500">indeksów</span>
              </div>
              <div className={`text-[11px] mt-1 font-semibold ${summary.lowStockCount > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                {summary.lowStockCount > 0 ? `⚠️ ${summary.lowStockCount} poniżej minimum` : 'Stany w normie'}
              </div>
            </div>

            {/* KPI 4: Usterki i Serwis */}
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
              <div className="flex items-center justify-between text-neutral-500">
                <span className="text-[11px] font-bold uppercase tracking-wider">Serwis</span>
                <Wrench size={16} className="text-rose-500" />
              </div>
              <div className="mt-1 text-2xl font-black text-neutral-900 dark:text-white">
                {summary.totalIssues ?? 0} <span className="text-xs font-normal text-neutral-500">zgłoszeń</span>
              </div>
              <div className="text-[11px] text-emerald-500 font-semibold mt-1">
                {summary.issueResolutionRate ?? 100}% rozwiązanych
              </div>
            </div>

            {/* KPI 5: Gwarancje */}
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
              <div className="flex items-center justify-between text-neutral-500">
                <span className="text-[11px] font-bold uppercase tracking-wider">Gwarancje</span>
                <ShieldAlert size={16} className="text-orange-500" />
              </div>
              <div className="mt-1 text-2xl font-black text-neutral-900 dark:text-white">
                {summary.activeWarrantiesCount ?? 0} <span className="text-xs font-normal text-neutral-500">aktywnych</span>
              </div>
              <div className="text-[11px] text-amber-500 font-medium mt-1">
                {summary.expiringSoonCount > 0 ? `${summary.expiringSoonCount} wygasa w 90 dni` : 'Brak wygasających'}
              </div>
            </div>

            {/* KPI 6: Dostawy */}
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
              <div className="flex items-center justify-between text-neutral-500">
                <span className="text-[11px] font-bold uppercase tracking-wider">Dostawy</span>
                <Truck size={16} className="text-indigo-500" />
              </div>
              <div className="mt-1 text-2xl font-black text-neutral-900 dark:text-white">
                {summary.totalDeliveries ?? 0} <span className="text-xs font-normal text-neutral-500">pozycji</span>
              </div>
              <div className="text-[11px] text-indigo-400 mt-1">
                {summary.pendingDeliveriesCount ?? 0} oczekujących
              </div>
            </div>

            {/* KPI 7: Kontrola Jakości */}
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
              <div className="flex items-center justify-between text-neutral-500">
                <span className="text-[11px] font-bold uppercase tracking-wider">Jakość / Testy</span>
                <Award size={16} className="text-teal-500" />
              </div>
              <div className="mt-1 text-2xl font-black text-neutral-900 dark:text-white">
                {summary.testPassRate ?? 100}%
              </div>
              <div className="text-[11px] text-neutral-400 mt-1">
                {summary.totalTestsCount ?? 0} testów technicznych
              </div>
            </div>

            {/* KPI 8: Harmonogramy Gantta */}
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
              <div className="flex items-center justify-between text-neutral-500">
                <span className="text-[11px] font-bold uppercase tracking-wider">Harmonogram</span>
                <GanttChartSquare size={16} className="text-purple-500" />
              </div>
              <div className="mt-1 text-2xl font-black text-neutral-900 dark:text-white">
                {summary.avgTaskProgress ?? 0}%
              </div>
              <div className="text-[11px] text-neutral-400 mt-1">
                {summary.totalGanttTasks ?? 0} zadań projektowych
              </div>
            </div>

            {/* KPI 9: Klienci */}
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
              <div className="flex items-center justify-between text-neutral-500">
                <span className="text-[11px] font-bold uppercase tracking-wider">Kontrahenci</span>
                <Building2 size={16} className="text-amber-500" />
              </div>
              <div className="mt-1 text-2xl font-black text-neutral-900 dark:text-white">
                {summary.activeClientsCount ?? 0} <span className="text-xs font-normal text-neutral-500">firm</span>
              </div>
              <div className="text-[11px] text-neutral-400 mt-1">Top: {clients.topClients?.[0]?.name || '-'}</div>
            </div>

            {/* KPI 10: Dokumentacja */}
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
              <div className="flex items-center justify-between text-neutral-500">
                <span className="text-[11px] font-bold uppercase tracking-wider">Zgodność Dok.</span>
                <ShieldCheck size={16} className="text-emerald-500" />
              </div>
              <div className="mt-1 text-2xl font-black text-neutral-900 dark:text-white">
                {summary.overallDocCompliance ?? 100}%
              </div>
              <div className="text-[11px] text-neutral-400 mt-1">Prod: {summary.productDocRate}% | Zam: {summary.orderDocRate}%</div>
            </div>
          </div>

          {/* DYNAMIKA CZASOWA */}
          {timeline.length > 0 && (
            <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                    <TrendingUp size={16} className="text-primary-600 dark:text-primary-400" />
                    Miesięczna Dynamika Produkcji i Zamówień
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Wolumen produkcji urządzeń oraz zlecenia w podziale na miesiące
                  </p>
                </div>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timeline} margin={{ top: 10, right: 20, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorProd" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={COLORS.primary} stopOpacity={0.8}/>
                        <stop offset="95%" stopColor={COLORS.primary} stopOpacity={0}/>
                      </linearGradient>
                      <linearGradient id="colorOrd" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={COLORS.success} stopOpacity={0.8}/>
                        <stop offset="95%" stopColor={COLORS.success} stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip cursor={{ stroke: 'rgba(150, 150, 150, 0.25)', strokeWidth: 1 }} contentStyle={{ backgroundColor: 'rgba(23, 23, 23, 0.9)', borderColor: '#404040', borderRadius: '0.75rem', color: '#fff', fontSize: '12px' }} />
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                    <Area type="monotone" dataKey="produkty" name="Wyroby (szt.)" stroke={COLORS.primary} fillOpacity={1} fill="url(#colorProd)" />
                    <Area type="monotone" dataKey="zamowienia" name="Zamówienia (zleceń)" stroke={COLORS.success} fillOpacity={1} fill="url(#colorOrd)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* RZĄD 1: PRODUKCJA I GEOGRAFIA ZAMÓWIEŃ */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {modules.production && (
              <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-700/60 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                      <Package size={16} className="text-blue-600 dark:text-blue-400" />
                      Produkcja: Ilość wyrobów wg modeli
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Zestawienie wyprodukowanych urządzeń (EDFR-10, EZP, szafy)
                    </p>
                  </div>
                  <span className="text-xs px-2.5 py-1 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 rounded-lg font-semibold">
                    Razem: {summary.totalProducts ?? 0} szt.
                  </span>
                </div>

                {production.byModel?.length > 0 ? (
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={production.byModel.slice(0, 8)} layout="vertical" margin={{ top: 5, right: 30, left: 30, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
                        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                        <YAxis type="category" dataKey="model" tick={{ fontSize: 11 }} width={90} />
                        <Tooltip cursor={{ fill: 'rgba(150, 150, 150, 0.08)' }} contentStyle={{ backgroundColor: 'rgba(23, 23, 23, 0.9)', borderColor: '#404040', borderRadius: '0.75rem', color: '#fff', fontSize: '12px' }} />
                        <Bar dataKey="count" name="Liczba sztuk" fill={COLORS.primary} radius={[0, 6, 6, 0]}>
                          {production.byModel.slice(0, 8).map((_, index) => (
                            <Cell key={`prod-cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="py-12 text-center text-xs text-neutral-400">Brak danych produkcyjnych</div>
                )}
              </div>
            )}

            {modules.orders && (
              <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-700/60 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                      <MapPin size={16} className="text-emerald-600 dark:text-emerald-400" />
                      Geografia: Gdzie było najwięcej zamówień
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Rozkład zamówień wg stacji, miast i posterunków
                    </p>
                  </div>
                  <span className="text-xs px-2.5 py-1 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 rounded-lg font-semibold">
                    Razem: {summary.totalOrders ?? 0} zleceń
                  </span>
                </div>

                {orders.byCity?.length > 0 ? (
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={orders.byCity.slice(0, 8)} layout="vertical" margin={{ top: 5, right: 30, left: 30, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
                        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                        <YAxis type="category" dataKey="city" tick={{ fontSize: 11 }} width={90} />
                        <Tooltip cursor={{ fill: 'rgba(150, 150, 150, 0.08)' }} contentStyle={{ backgroundColor: 'rgba(23, 23, 23, 0.9)', borderColor: '#404040', borderRadius: '0.75rem', color: '#fff', fontSize: '12px' }} />
                        <Bar dataKey="count" name="Liczba zleceń" fill={COLORS.success} radius={[0, 6, 6, 0]}>
                          {orders.byCity.slice(0, 8).map((_, index) => (
                            <Cell key={`city-cell-${index}`} fill={PIE_COLORS[(index + 2) % PIE_COLORS.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="py-12 text-center text-xs text-neutral-400">Brak danych lokalizacji zamówień</div>
                )}
              </div>
            )}
          </div>

          {/* RZĄD 2: MAGAZYN & KOMPONENTY ORAZ DOSTAWY */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {modules.warehouse && (
              <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-700/60 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                      <Boxes size={16} className="text-cyan-600 dark:text-cyan-400" />
                      Magazyn: Stany podzespołów vs Poziom minimalny
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Monitorowanie dostępności części do produkcji urządzeń
                    </p>
                  </div>
                  <span className={`text-xs px-2.5 py-1 rounded-lg font-semibold ${
                    summary.lowStockCount > 0 
                      ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' 
                      : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  }`}>
                    {summary.lowStockCount > 0 ? `Alert: ${summary.lowStockCount} braków` : 'Stany bezpieczne'}
                  </span>
                </div>

                {warehouse.componentsComparison?.length > 0 ? (
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={warehouse.componentsComparison} margin={{ top: 10, right: 20, left: -20, bottom: 25 }}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
                        <XAxis dataKey="name" angle={-20} textAnchor="end" interval={0} tick={{ fontSize: 10 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip cursor={{ fill: 'rgba(150, 150, 150, 0.08)' }} contentStyle={{ backgroundColor: 'rgba(23, 23, 23, 0.9)', borderColor: '#404040', borderRadius: '0.75rem', color: '#fff', fontSize: '12px' }} />
                        <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                        <Bar dataKey="current_stock" name="Stan bieżący" fill={COLORS.teal} radius={[4, 4, 0, 0]} />
                        <Bar dataKey="min_stock" name="Stan minimalny" fill={COLORS.rose} radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="py-12 text-center text-xs text-neutral-400">Brak zarejestrowanych komponentów</div>
                )}
              </div>
            )}

            {modules.deliveries && (
              <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-700/60 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                      <Truck size={16} className="text-indigo-600 dark:text-indigo-400" />
                      Zaopatrzenie: Nadchodzące dostawy i dostawcy
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Planowane przychody podzespołów i statusy zamówień materiałowych
                    </p>
                  </div>
                  <span className="text-xs px-2.5 py-1 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 rounded-lg font-semibold">
                    Dostaw: {summary.totalDeliveries ?? 0}
                  </span>
                </div>

                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                    Ostatnie / Nadchodzące dostawy:
                  </h4>
                  {deliveries.upcomingDeliveries?.length > 0 ? (
                    <div className="space-y-2">
                      {deliveries.upcomingDeliveries.map((del, idx) => (
                        <div key={idx} className="p-3 bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800 flex items-center justify-between text-xs">
                          <div>
                            <span className="font-bold text-neutral-900 dark:text-white">{del.supplier || 'Dostawca'}</span>
                            <div className="text-[11px] text-neutral-400">Termin: {del.expected_date || 'Brak'} {del.notes ? `• ${del.notes}` : ''}</div>
                          </div>
                          <span className="px-2.5 py-1 bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold rounded-lg text-[11px]">
                            Oczekująca
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-6 text-center text-xs text-neutral-400 bg-neutral-50 dark:bg-neutral-900 rounded-xl">
                      Brak oczekujących dostaw w wybranym horyzoncie czasowym
                    </div>
                  )}

                  {deliveries.topSuppliers?.length > 0 && (
                    <div className="pt-2 text-xs flex flex-wrap gap-2 text-neutral-500">
                      <span className="font-semibold text-neutral-700 dark:text-neutral-300">Główni dostawcy:</span>
                      {deliveries.topSuppliers.slice(0, 4).map((s, i) => (
                        <span key={i} className="px-2 py-0.5 bg-neutral-100 dark:bg-neutral-750 rounded font-medium">
                          {s.supplier} ({s.count})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* RZĄD 3: KLIENCI I CYKL ŻYCIA GWARANCJI */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {modules.clients && (
              <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-700/60 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                      <Building2 size={16} className="text-purple-600 dark:text-purple-400" />
                      Klienci: Ranking odbiorców i zamawiających
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Kto generował największy wolumen zamówień i wyrobów
                    </p>
                  </div>
                  <span className="text-xs px-2.5 py-1 bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 rounded-lg font-semibold">
                    Aktywnych: {clients.topClients?.length || 0}
                  </span>
                </div>

                {clients.topClients?.length > 0 ? (
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={clients.topClients.slice(0, 8)} margin={{ top: 10, right: 20, left: -20, bottom: 25 }}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
                        <XAxis dataKey="name" angle={-20} textAnchor="end" interval={0} tick={{ fontSize: 10 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip cursor={{ fill: 'rgba(150, 150, 150, 0.08)' }} contentStyle={{ backgroundColor: 'rgba(23, 23, 23, 0.9)', borderColor: '#404040', borderRadius: '0.75rem', color: '#fff', fontSize: '12px' }} />
                        <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                        <Bar dataKey="ordersCount" name="Zamówienia" fill={COLORS.purple} radius={[4, 4, 0, 0]} />
                        <Bar dataKey="productsCount" name="Urządzenia (szt.)" fill={COLORS.teal} radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="py-12 text-center text-xs text-neutral-400">Brak aktywnych klientów</div>
                )}
              </div>
            )}

            {modules.warranties && (
              <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-700/60 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                      <ShieldAlert size={16} className="text-orange-600 dark:text-orange-400" />
                      Gwarancje i Cykl Życia Wyrobów
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Monitorowanie ważności ochrony gwarancyjnej zainstalowanych urządzeń
                    </p>
                  </div>
                  <span className="text-xs px-2.5 py-1 bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300 rounded-lg font-semibold">
                    Aktywnych: {summary.activeWarrantiesCount ?? 0}
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-800 text-center">
                      <span className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">Na gwarancji</span>
                      <div className="text-xl font-black text-emerald-800 dark:text-emerald-200 mt-1">{summary.activeWarrantiesCount ?? 0} szt.</div>
                    </div>
                    <div className="p-3 bg-neutral-100 dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-750 text-center">
                      <span className="text-xs text-neutral-500 font-medium">Po gwarancji</span>
                      <div className="text-xl font-black text-neutral-800 dark:text-neutral-200 mt-1">{summary.expiredWarrantiesCount ?? 0} szt.</div>
                    </div>
                  </div>

                  <h4 className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 mt-2">
                    Urządzenia z gwarancją wygasającą w najbliższych 90 dniach:
                  </h4>
                  {warranties.expiringSoonList?.length > 0 ? (
                    <div className="space-y-2 max-h-40 overflow-y-auto">
                      {warranties.expiringSoonList.map((item, idx) => (
                        <div key={idx} className="p-2.5 bg-amber-50 dark:bg-amber-950/30 rounded-xl border border-amber-200 dark:border-amber-800 flex items-center justify-between text-xs">
                          <div>
                            <span className="font-bold text-neutral-900 dark:text-white">{item.name}</span>
                            <span className="text-neutral-500 ml-1.5">(SN: {item.serial})</span>
                            <div className="text-[11px] text-neutral-500">{item.client}</div>
                          </div>
                          <span className="font-bold text-amber-700 dark:text-amber-400">{item.warranty_date}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl border border-emerald-200 dark:border-emerald-800/40 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
                      <CheckCircle size={16} />
                      Wszystkie gwarancje są bezpieczne i długoterminowe.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* RZĄD 4: JAKOŚĆ / TESTY ORAZ HARMONOGRAMY GANTTA */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {modules.quality && (
              <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-700/60 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                      <Award size={16} className="text-teal-600 dark:text-teal-400" />
                      Kontrola Jakości & Testy Techniczne
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Wyniki walidacji laboratoryjnej, testów FAT i procedur odbiorczych
                    </p>
                  </div>
                  <span className="text-xs px-2.5 py-1 bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300 rounded-lg font-semibold">
                    Zdawalność procedur: {summary.testPassRate ?? 100}%
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="p-3 bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800">
                    <span className="text-[11px] text-neutral-500 font-medium">Procedury testowe</span>
                    <div className="text-lg font-black text-neutral-900 dark:text-white mt-1">
                      {quality.casesSummary?.totalCases || summary.totalTestsCount || 0}
                    </div>
                  </div>
                  <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-800">
                    <span className="text-[11px] text-emerald-700 font-medium">Zaliczone kroki (PASSED)</span>
                    <div className="text-lg font-black text-emerald-600 mt-1">
                      {quality.casesSummary?.passedCases || quality.byStatus?.find(s => s.status.includes('ZAKOŃCZ'))?.count || 0}
                    </div>
                  </div>
                  <div className="p-3 bg-blue-50 dark:bg-blue-950/40 rounded-xl border border-blue-200 dark:border-blue-800">
                    <span className="text-[11px] text-blue-700 font-medium">W trakcie walidacji</span>
                    <div className="text-lg font-black text-blue-600 mt-1">
                      {quality.casesSummary?.pendingCases || quality.byStatus?.find(s => s.status.includes('TRAKCIE'))?.count || 0}
                    </div>
                  </div>
                </div>

                {/* Aktywne protokoły walidacyjne */}
                {quality.executions?.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-neutral-100 dark:border-neutral-700/60">
                    <div className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                      Protokoły i zlecenia testowe w realizacji:
                    </div>
                    <div className="space-y-2 max-h-40 overflow-y-auto">
                      {quality.executions.map((te) => (
                        <div key={te.id} className="p-2.5 bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-750 flex items-center justify-between text-xs">
                          <div>
                            <span className="font-bold text-neutral-900 dark:text-white">{te.name}</span>
                            <span className="text-neutral-500 ml-1.5 font-normal">({te.productName})</span>
                            <div className="text-[11px] text-neutral-400 mt-0.5">
                              Status: <span className="font-medium text-amber-500">{te.status}</span> • Zaliczono {te.passedCases} z {te.totalCases} kroków
                            </div>
                          </div>
                          <div className="text-right">
                            <span className="font-bold text-teal-600 dark:text-teal-400">{te.progress}%</span>
                            <div className="w-16 bg-neutral-200 dark:bg-neutral-700 rounded-full h-1.5 mt-1 overflow-hidden">
                              <div className="bg-teal-500 h-1.5 rounded-full" style={{ width: `${te.progress}%` }}></div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {modules.projects && (
              <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-700/60 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                      <GanttChartSquare size={16} className="text-purple-600 dark:text-purple-400" />
                      Harmonogramy Projektowe (Zadania Gantta)
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Postęp realizacji zadań inżynieryjnych i dokumentacyjnych w podziale na projekty
                    </p>
                  </div>
                  <span className="text-xs px-2.5 py-1 bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 rounded-lg font-semibold">
                    Zadań: {summary.totalGanttTasks ?? 0}
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-neutral-500">Średni postęp realizacji zadań:</span>
                    <span className="font-bold text-primary-600 dark:text-primary-400">{summary.avgTaskProgress ?? 0}%</span>
                  </div>
                  <div className="w-full bg-neutral-200 dark:bg-neutral-700 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="bg-primary-600 h-2.5 rounded-full transition-all"
                      style={{ width: `${summary.avgTaskProgress ?? 0}%` }}
                    ></div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 text-xs text-neutral-600 dark:text-neutral-400 text-center">
                    {projects.byStatus?.map((s, i) => (
                      <div key={i} className="p-2 bg-neutral-50 dark:bg-neutral-900 rounded-lg border border-neutral-100 dark:border-neutral-800">
                        <span className="text-[11px] text-neutral-400">{s.status}:</span>
                        <div className="font-bold text-neutral-800 dark:text-neutral-200 mt-0.5">{s.count}</div>
                      </div>
                    ))}
                  </div>

                  {/* Rozdzielenie wg projektów */}
                  {projects.byProject?.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-neutral-100 dark:border-neutral-700/60">
                      <div className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                        Podział harmonogramów wg projektów:
                      </div>
                      <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                        {projects.byProject.map((proj) => (
                          <div key={proj.id} className="p-3 bg-neutral-50 dark:bg-neutral-900/60 rounded-xl border border-neutral-200/60 dark:border-neutral-700/50 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-neutral-900 dark:text-white text-xs flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-primary-500 inline-block"></span>
                                {proj.name}
                                <span className="text-[11px] font-normal text-neutral-400">({proj.totalTasks} zadań)</span>
                              </span>
                              <span className="text-xs font-bold text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-950/60 px-2 py-0.5 rounded-md">
                                {proj.avgProgress}%
                              </span>
                            </div>

                            <div className="w-full bg-neutral-200 dark:bg-neutral-700 rounded-full h-1.5 overflow-hidden">
                              <div
                                className="bg-primary-500 h-1.5 rounded-full"
                                style={{ width: `${proj.avgProgress}%` }}
                              ></div>
                            </div>

                            {/* Zadania w projekcie */}
                            {proj.tasks?.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                                {proj.tasks.map((task) => (
                                  <div key={task.id} className="p-1.5 bg-white dark:bg-neutral-800 rounded-lg border border-neutral-200/60 dark:border-neutral-700/50 flex items-center justify-between text-[11px]">
                                    <span className="truncate max-w-[150px] font-medium text-neutral-800 dark:text-neutral-200" title={task.text}>
                                      {task.text}
                                    </span>
                                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      task.progress === 100 
                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
                                        : task.progress > 0
                                        ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/80 dark:text-blue-300'
                                        : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300'
                                    }`}>
                                      {task.progress}%
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-[11px] text-neutral-400 italic">Brak zadań w tym projekcie</div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* TRYB 2: OSADZONY RAPORT MICROSOFT POWER BI (EMBED)      */}
      {/* ======================================================== */}
      {viewMode === 'embed' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-neutral-800 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                  <Globe size={18} className="text-amber-500" />
                  Konfiguracja Raportu Power BI Service / Embed
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Wklej wygenerowany link z usługi Power BI (Plik → Osadź raport → Witryna internetowa lub portal).
                </p>
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto">
                <input
                  type="text"
                  placeholder="https://app.powerbi.com/reportEmbed?reportId=..."
                  value={embedInput}
                  onChange={(e) => setEmbedInput(e.target.value)}
                  className="flex-1 md:w-96 px-3.5 py-2 text-xs bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl text-neutral-800 dark:text-neutral-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <button
                  onClick={handleSaveEmbedUrl}
                  disabled={isSavingEmbed}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl transition-colors shadow-sm whitespace-nowrap"
                >
                  {isSavingEmbed ? 'Zapisywanie...' : 'Zapisz link'}
                </button>
              </div>
            </div>
          </div>

          {embedUrl ? (
            <div className="bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm overflow-hidden">
              <div className="p-3 bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-700 flex items-center justify-between text-xs">
                <span className="font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  Raport Power BI (Aktywny podgląd iframe)
                </span>
                <a
                  href={embedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary-600 dark:text-primary-400 hover:underline flex items-center gap-1 font-medium"
                >
                  Otwórz w nowej karcie <ExternalLink size={13} />
                </a>
              </div>
              <div className="w-full h-[750px] bg-neutral-100 dark:bg-neutral-900">
                <iframe
                  title="Power BI Executive Report"
                  src={embedUrl}
                  className="w-full h-full border-0"
                  allowFullScreen
                ></iframe>
              </div>
            </div>
          ) : (
            <div className="p-12 text-center bg-white dark:bg-neutral-800 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-700 space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 flex items-center justify-center">
                <Globe size={24} />
              </div>
              <h4 className="text-sm font-bold text-neutral-800 dark:text-neutral-200">
                Brak skonfigurowanego adresu raportu Power BI
              </h4>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
                Aby osadzić interaktywny raport Microsoft Power BI wewnątrz systemu ETA, wklej powyżej link embed z usługi Power BI Service.
              </p>
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: DIRECT WEB FEED API DLA POWER BI DESKTOP         */}
      {/* ======================================================== */}
      {isFeedModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-2xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-700 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-400 rounded-xl">
                  <ExternalLink size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                    Katalog Źródeł Danych dla Power BI Desktop
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Wybierz gotową tabelę lub pobierz cały model danych do raportu
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsFeedModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {/* Główny link ze wszystkimi tabelami */}
              <div className="space-y-1.5">
                <label className="font-semibold text-neutral-700 dark:text-neutral-300">
                  Główny punkt API (Wszystkie tabele w jednym modelu):
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={directFeedUrl}
                    className="flex-1 px-3 py-2 bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl font-mono text-xs text-neutral-800 dark:text-neutral-200 select-all outline-none focus:outline-none focus:border-primary-500"
                  />
                  <button
                    onClick={handleCopyFeedUrl}
                    className="px-3.5 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-xl font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    {copiedFeedUrl ? <Check size={14} /> : <Copy size={14} />}
                    {copiedFeedUrl ? 'Skopiowano' : 'Kopiuj'}
                  </button>
                </div>
              </div>

              {/* Bezpośrednie linki do poszczególnych tabel */}
              <div className="space-y-2 pt-2 border-t border-neutral-100 dark:border-neutral-700">
                <label className="font-semibold text-neutral-700 dark:text-neutral-300">
                  Bezpośrednie adresy pojedynczych tabel (wczytują się od razu bez przekształceń w Power Query):
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    { name: 'Produkty (Wyroby)', url: `${API_URL}/admin/reports/powerbi-feed/produkty` },
                    { name: 'Zamówienia & Stacje', url: `${API_URL}/admin/reports/powerbi-feed/zamowienia` },
                    { name: 'Usterki & Zgłoszenia', url: `${API_URL}/admin/reports/powerbi-feed/usterki` },
                    { name: 'Klienci & Kontrahenci', url: `${API_URL}/admin/reports/powerbi-feed/klienci` },
                    { name: 'Magazyn & Części', url: `${API_URL}/admin/reports/powerbi-feed/magazyn` },
                    { name: 'Dostawy & Zaopatrzenie', url: `${API_URL}/admin/reports/powerbi-feed/dostawy` },
                    { name: 'Kontrola Jakości / Testy', url: `${API_URL}/admin/reports/powerbi-feed/testy` },
                    { name: 'Ważność Gwarancji', url: `${API_URL}/admin/reports/powerbi-feed/gwarancje` },
                    { name: 'Harmonogramy Gantta (Zadania)', url: `${API_URL}/admin/reports/powerbi-feed/gantt` },
                    { name: 'Harmonogramy Projektów (Zbiorczo)', url: `${API_URL}/admin/reports/powerbi-feed/projekty` },
                  ].map((tbl, i) => (
                    <div key={i} className="flex items-center justify-between p-2 bg-neutral-50 dark:bg-neutral-900 rounded-lg border border-neutral-200 dark:border-neutral-700">
                      <span className="font-semibold text-neutral-700 dark:text-neutral-300">{tbl.name}:</span>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(tbl.url);
                          toast.success(`Skopiowano link do tabeli ${tbl.name}!`);
                        }}
                        className="px-2 py-1 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 text-primary-600 dark:text-primary-400 font-medium rounded text-[11px] flex items-center gap-1 transition-colors"
                      >
                        <Copy size={12} /> Kopiuj URL
                      </button>
                    </div>
                  ))}
                </div>
              </div>


              {/* Gdzie znajduje się automatyczne tworzenie raportu */}
              <div className="p-3.5 bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-700 space-y-2">
                <h4 className="font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-2">
                  <HelpCircle size={15} className="text-primary-600" />
                  Gdzie znajduje się automatyczne tworzenie raportu w Power BI?
                </h4>
                <div className="space-y-2 text-neutral-600 dark:text-neutral-400 text-[11px]">
                  <div className="p-2.5 bg-white dark:bg-neutral-800 rounded-lg border border-neutral-200 dark:border-neutral-700">
                    <span className="font-bold text-neutral-800 dark:text-neutral-200 block mb-0.5">1. W Power BI Desktop:</span>
                    W edytorze Power Query kliknij w lewym górnym rogu żółto-zielony przycisk <b>Zamknij i zastosuj (Close & Apply)</b>. Dopiero wtedy dane trafiają na kanwę raportu! Na kanwie raportu po prawej stronie w panelu <b>Dane (Data)</b> zaznacz dowolne pole (np. model urządzenia), a Power BI sam wstawi dopasowany wykres. Możesz też wybrać na wstążce <b>Wstawianie → Wizualizacja z pytaniami i odpowiedziami (Q&A)</b> lub <b>Kopilot</b>.
                  </div>
                  <div className="p-2.5 bg-white dark:bg-neutral-800 rounded-lg border border-neutral-200 dark:border-neutral-700">
                    <span className="font-bold text-neutral-800 dark:text-neutral-200 block mb-0.5">2. W usłudze chmurowej Power BI Service (app.powerbi.com):</span>
                    Zaloguj się na app.powerbi.com, wybierz <b>+ Utwórz (+ Create)</b> i wgraj plik Excel lub wklej dane. Na samej górze pojawi się przycisk <b>"Utwórz raport automatycznie" (Auto-create report)</b>, który w kilka sekund generuje gotowy pulpit analityczny.
                  </div>
                  <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 rounded-lg border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
                    <span className="font-bold block mb-0.5">3. Najszybsza metoda – pobranie pliku Excel:</span>
                    Kliknij u góry zielony przycisk <b>"Pobierz dla Power BI (.xlsx)"</b>. W Power BI Desktop wybierz <b>Pobierz dane → Excel</b>, zaznacz wszystkie arkusze i kliknij <b>Załaduj</b>. Otrzymasz 11 gotowych, połączonych tabel z nazwami bez żadnego konfigurowania w Power Query!
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  onClick={() => setIsFeedModalOpen(false)}
                  className="px-4 py-2 bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-800 dark:text-neutral-200 rounded-xl font-semibold transition-colors"
                >
                  Zamknij
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminBIReportHub;
