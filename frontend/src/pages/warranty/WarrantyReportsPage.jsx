import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import {
  BarChart3, Download, RefreshCw, Calendar, Building2, FileText, Repeat,
  Layers, Package, Gavel, TrendingUp, MapPin, ShieldCheck, Clock, AlertTriangle, Printer,
  ExternalLink, Search, X, Eye, ArrowRight
} from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  PieChart as RePieChart, Pie, Cell
} from 'recharts';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import {
  useWarrantyMeta, PageHeader, Empty, card, inputCls, btnGhost, btnPrimary, fmtDT, errMsg, downloadFile,
  Modal, PriorityBadge, StatusBadge
} from '../../components/warranty/common';

const DONUT_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316'];

const PL_SHORT_MONTHS = ['Sty', 'Lut', 'Mar', 'Kwi', 'Maj', 'Cze', 'Lip', 'Sie', 'Wrz', 'Paź', 'Lis', 'Gru'];
const formatMonthLabel = (ym) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
  const [y, m] = ym.split('-').map(Number);
  return `${PL_SHORT_MONTHS[(m - 1) % 12] || m} ${y}`;
};

// Okno modalne podglądu i rejestru spraw wyfiltrowanych z raportu / lokalizacji / wyrobu
const ReportTicketsDrilldownModal = ({ modalData, onClose }) => {
  const navigate = useNavigate();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!modalData?.filterParams) return;
    let cancelled = false;
    setLoading(true);
    api.get('/warranty/tickets', { params: modalData.filterParams })
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res.data) ? res.data : (res.data?.tickets || []);
        setTickets(list);
      })
      .catch((e) => {
        if (!cancelled) toast.error(errMsg(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [modalData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tickets;
    return tickets.filter((t) => {
      const devStr = (t.devices || []).flatMap((d) => [d?.name, d?.serial_number, d?.model, d?.marker]).filter(Boolean).join(' ');
      const searchStr = [
        t.ticket_number,
        t.title,
        t.description,
        t.location_text,
        t.station_location,
        t.station,
        t.line_km,
        t.kilometer,
        t.contract?.contract_number,
        t.contract?.task_name,
        t.owner?.full_name,
        devStr
      ].filter(Boolean).join(' ').toLowerCase();
      return searchStr.includes(q);
    });
  }, [tickets, search]);

  const handleOpenRegistry = () => {
    onClose();
    const qParams = new URLSearchParams();
    Object.entries(modalData.filterParams || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qParams.set(k, String(v));
    });
    navigate(`/warranty/tickets?${qParams.toString()}`);
  };

  return (
    <Modal
      wide
      title={modalData.title || 'Rejestr zgłoszeń'}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-between w-full gap-2">
          <div className="text-xs text-neutral-500">
            Liczba spraw: <b>{tickets.length}</b> {filtered.length !== tickets.length && `(po filtrze: ${filtered.length})`}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className={btnGhost} onClick={onClose}>
              Zamknij
            </button>
            <button type="button" className={btnPrimary} onClick={handleOpenRegistry}>
              <ExternalLink size={14} /> Otwórz w pełnym rejestrze spraw
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {modalData.subtitle && (
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {modalData.subtitle}
          </p>
        )}

        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
          <input
            type="text"
            className={`${inputCls} pl-9`}
            placeholder="Szukaj na tej liście: nr sprawy, urządzenie, S/N, kilometraż, opis..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {loading ? (
          <div className="py-8"><Empty>Wczytywanie listy zgłoszeń z bazy...</Empty></div>
        ) : !tickets.length ? (
          <div className="py-8"><Empty>Brak zarejestrowanych zgłoszeń powiązanych z tym kryterium.</Empty></div>
        ) : (
          <div className="overflow-x-auto max-h-[440px] rounded-xl border border-neutral-200 dark:border-neutral-700">
            <table className="w-full text-xs text-left">
              <thead className="bg-neutral-50 dark:bg-neutral-900/60 text-neutral-500 text-[10px] uppercase font-bold sticky top-0 z-10 border-b border-neutral-200 dark:border-neutral-700">
                <tr>
                  <th className="py-2.5 px-3 whitespace-nowrap">Nr sprawy</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Priorytet</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Lokalizacja / km</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Urządzenie &amp; S/N</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Prowadzący</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Tytuł / Usterka</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Akcja</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60 bg-white dark:bg-neutral-800">
                {filtered.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => {
                      onClose();
                      navigate(`/warranty/tickets/${t.id}`);
                    }}
                    className="hover:bg-neutral-50 dark:hover:bg-neutral-700/40 cursor-pointer transition-colors group"
                  >
                    <td className="py-2.5 px-3 font-mono font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap group-hover:underline">
                      {t.ticket_number}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <PriorityBadge p={t.priority} />
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <StatusBadge s={t.status} />
                    </td>
                    <td className="py-2.5 px-3 max-w-xs truncate text-neutral-600 dark:text-neutral-300">
                      {[t.location_text || t.station_location || t.station, t.line_km && `km ${t.line_km}`, t.kilometer && `km ${t.kilometer}`].filter(Boolean).join(' · ') || '-'}
                    </td>
                    <td className="py-2.5 px-3 max-w-xs truncate text-neutral-700 dark:text-neutral-200">
                      {(t.devices || []).map((d) => d.name + (d.serial_number ? ` [${d.serial_number}]` : '')).join(', ') || '-'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-neutral-500">
                      {t.owner?.full_name || t.owner?.username || '-'}
                    </td>
                    <td className="py-2.5 px-3 max-w-md truncate text-neutral-800 dark:text-neutral-100">
                      {t.title || t.description || '-'}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 group-hover:underline">
                        Szczegóły <ArrowRight size={12} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
};

const WarrantyReportsPage = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { meta } = useWarrantyMeta();
  const [currentTab, setCurrentTab] = useState(() => params.get('type') || 'weekly');

  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [contractId, setContractId] = useState(params.get('contract_id') || '');
  const [minRepeat, setMinRepeat] = useState(2);

  const [reportData, setReportData] = useState(null);
  const [charts, setCharts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [drilldownModal, setDrilldownModal] = useState(null);

  const loadCharts = useCallback(async () => {
    try {
      const { data } = await api.get('/warranty/reports/charts');
      setCharts(data);
    } catch (_) {}
  }, []);

  useEffect(() => {
    loadCharts();
  }, [loadCharts]);

  const changeTab = (tab) => {
    setCurrentTab(tab);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('type', tab);
      window.history.replaceState({}, '', url.toString());
    } catch (_) {}
  };

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      let endpoint = '';
      const q = {};

      if (currentTab === 'weekly') {
        endpoint = '/warranty/reports/weekly';
        if (date) q.date = date;
      } else if (currentTab === 'monthly') {
        endpoint = '/warranty/reports/monthly';
        if (month) {
          q.month = month;
          q.date = month;
        }
      } else if (currentTab === 'vendors') {
        endpoint = '/warranty/reports/vendors';
      } else if (currentTab === 'contract') {
        if (!contractId && meta?.contracts?.length) {
          setContractId(String(meta.contracts[0].id));
          return;
        }
        if (!contractId) {
          setReportData(null);
          setLoading(false);
          return;
        }
        endpoint = `/warranty/reports/contract/${contractId}`;
      } else if (currentTab === 'repeat') {
        endpoint = '/warranty/analytics/repeat';
        q.min = minRepeat;
      }

      if (endpoint) {
        const { data } = await api.get(endpoint, { params: q });
        setReportData(data);
      }
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [currentTab, date, month, contractId, minRepeat, meta]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleDownloadCsv = () => {
    let url = '';
    const q = new URLSearchParams();
    q.set('format', 'csv');

    if (currentTab === 'weekly') {
      url = '/warranty/reports/weekly';
      if (date) q.set('date', date);
    } else if (currentTab === 'monthly') {
      url = '/warranty/reports/monthly';
      if (month) q.set('month', month);
    } else if (currentTab === 'vendors') {
      url = '/warranty/reports/vendors';
    } else if (currentTab === 'contract') {
      url = `/warranty/reports/contract/${contractId}`;
    } else if (currentTab === 'repeat') {
      url = '/warranty/analytics/repeat';
      q.set('min', String(minRepeat));
    }

    const filename = `${currentTab}-raport.csv`;
    downloadFile(`${url}?${q.toString()}`, filename).catch((e) => toast.error(errMsg(e)));
  };

  const productSlices = (charts?.byProductOrMarker || []).slice(0, 6).map((item, idx) => ({
    ...item,
    color: DONUT_COLORS[idx % DONUT_COLORS.length]
  }));

  const timelineData = (charts?.timeline || []).map((item) => ({
    ...item,
    month: item.month || formatMonthLabel(item.period) || item.period || '-',
    zgloszenia: Number(item.zgloszenia || 0),
    zamkniete: Number(item.zamkniete || 0),
    p1: Number(item.p1 || 0)
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        icon={BarChart3}
        title="Raporty kierownicze i analityka BI"
        subtitle="Dynamika zgłoszeń w czasie, rozkład usterek wg wyrobów ETA, geografia stacji kolejowych, terminowość SLA i ocena producentów"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button className={btnGhost} onClick={() => { loadCharts(); loadReport(); }}>
              <RefreshCw size={14} /> Odśwież dane BI
            </button>
            <button className={btnGhost} onClick={() => window.print()} title="Drukuj lub zapisz jako PDF z wykresami BI">
              <Printer size={14} /> Drukuj / PDF (z wykresami)
            </button>
            <button className={btnPrimary} onClick={handleDownloadCsv} disabled={!reportData}>
              <Download size={14} /> Eksportuj CSV (Excel)
            </button>
          </div>
        }
      />

      {charts && (
        <div className="space-y-4">
          {/* Pasek głównych wskaźników KPI */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className={`${card} p-3.5 border-l-4 border-l-blue-500`}>
              <div className="text-[11px] text-neutral-400 font-semibold">Wszystkie zgłoszenia GW</div>
              <div className="text-2xl font-extrabold text-neutral-900 dark:text-white mt-1">{charts.total || 0}</div>
              <div className="text-[10px] text-neutral-500 mt-0.5">Otwarte: <b className="text-blue-500">{charts.open || 0}</b> · Zamknięte: <b>{charts.closed || 0}</b></div>
            </div>
            <div className={`${card} p-3.5 border-l-4 border-l-red-500`}>
              <div className="text-[11px] text-neutral-400 font-semibold">Aktywne P1 (Krytyczne)</div>
              <div className="text-2xl font-extrabold text-red-600 dark:text-red-400 mt-1">{charts.p1Open || 0}</div>
              <div className="text-[10px] text-neutral-500 mt-0.5">Spory: <b className="text-amber-500">{charts.disputesCount || 0}</b></div>
            </div>
            <div className={`${card} p-3.5 border-l-4 border-l-emerald-500`}>
              <div className="text-[11px] text-neutral-400 font-semibold">Terminowość SLA</div>
              <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">{charts.slaCompliancePct ?? 100}%</div>
              <div className="text-[10px] text-neutral-500 mt-0.5">Przekroczone zegary: <b className="text-red-500">{charts.slaBreachedCount || 0}</b></div>
            </div>
            <div className={`${card} p-3.5 border-l-4 border-l-violet-500`}>
              <div className="text-[11px] text-neutral-400 font-semibold">Śr. czas realizacji</div>
              <div className="text-2xl font-extrabold text-neutral-900 dark:text-white mt-1">
                {charts.avgResolutionHours ? `${charts.avgResolutionHours} h` : '—'}
              </div>
              <div className="text-[10px] text-neutral-500 mt-0.5">Od wpływu do naprawy</div>
            </div>
            <div className={`${card} p-3.5 border-l-4 border-l-orange-500`}>
              <div className="text-[11px] text-neutral-400 font-semibold">Powiązane z bazą ETA</div>
              <div className="text-2xl font-extrabold text-orange-600 dark:text-orange-400 mt-1">{charts.linkedToEta || 0}</div>
              <div className="text-[10px] text-neutral-500 mt-0.5">Z usterką w Dashboardzie: <b>{charts.withDashboardIssue || 0}</b></div>
            </div>
            <div className={`${card} p-3.5 border-l-4 border-l-teal-500`}>
              <div className="text-[11px] text-neutral-400 font-semibold">Łączny koszt serwisu</div>
              <div className="text-2xl font-extrabold text-neutral-900 dark:text-white mt-1">
                {Number(charts.totalServiceCost || 0).toLocaleString('pl-PL', { minimumFractionDigits: 0, maximumFractionDigits: 0 })} zł
              </div>
              <div className="text-[10px] text-neutral-500 mt-0.5">Suma kosztów obsługi</div>
            </div>
          </div>

          {/* GŁÓWNY WYKRES FALOWY BI (jak na zdj2 w głównym Dashboardzie): Dynamika Zgłoszeń & Zamknięć Gwarancyjnych w Czasie */}
          <div className={`${card} p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                  <TrendingUp size={16} className="text-orange-500" />
                  Dynamika Zgłoszeń &amp; Napraw Gwarancyjnych w Czasie
                </h3>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Miesięczny wolumen zarejestrowanych zgłoszeń gwarancyjnych oraz spraw naprawionych / zamkniętych
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs font-semibold">
                <span className="flex items-center gap-1.5 text-blue-500">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />
                  Nowe zgłoszenia
                </span>
                <span className="flex items-center gap-1.5 text-emerald-500">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                  Wykonane naprawy / zamknięte
                </span>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timelineData} margin={{ top: 10, right: 16, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="warrantyGradReceived" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.42} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="warrantyGradResolved" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.18} vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#18181b',
                      borderColor: '#27272a',
                      borderRadius: '12px',
                      color: '#fff',
                      fontSize: '12px'
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="zgloszenia"
                    name="Nowe zgłoszenia"
                    stroke="#3b82f6"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#3b82f6', strokeWidth: 2, stroke: '#1e293b' }}
                    activeDot={{ r: 6 }}
                    fillOpacity={1}
                    fill="url(#warrantyGradReceived)"
                  />
                  <Area
                    type="monotone"
                    dataKey="zamkniete"
                    name="Naprawione / zamknięte"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#10b981', strokeWidth: 2, stroke: '#1e293b' }}
                    activeDot={{ r: 6 }}
                    fillOpacity={1}
                    fill="url(#warrantyGradResolved)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* DRUGI WIERSZ BI (wzorowany na zdj2): Rozkład Modeli Wyrobów (Donut + Paski) & Geografia Usterek / Stacje */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Karta lewa: Rozkład Modeli / Urządzeń z Usterką (Donut + paski postępu jak na zdj2) */}
            <div className={`${card} p-5 flex flex-col justify-between`}>
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                      <Package size={16} className="text-blue-500" />
                      Rozkład Modeli &amp; Wyrobów w Zgłoszeniach
                    </h3>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      Struktura wyrobów ETA i urządzeń objętych obsługą gwarancyjną
                    </p>
                  </div>
                  <Link to="/warranty/tickets" className="text-xs font-bold text-orange-500 hover:underline">
                    Wszystkie zgłoszenia →
                  </Link>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center pt-2">
                  <div className="sm:col-span-5 h-48 flex items-center justify-center">
                    <ResponsiveContainer width="100%" height="100%">
                      <RePieChart>
                        <Pie
                          data={productSlices}
                          dataKey="count"
                          nameKey="label"
                          cx="50%"
                          cy="50%"
                          innerRadius={44}
                          outerRadius={68}
                          paddingAngle={3}
                        >
                          {productSlices.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} stroke="transparent" />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#18181b',
                            borderColor: '#27272a',
                            borderRadius: '10px',
                            color: '#fff',
                            fontSize: '11px'
                          }}
                        />
                      </RePieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="sm:col-span-7 space-y-2.5">
                    {productSlices.map((item, idx) => {
                      const pct = charts.total > 0 ? Math.round((item.count / charts.total) * 100) : 0;
                      return (
                        <div
                          key={idx}
                          onClick={() => {
                            const rawLabel = item.label.split(' [')[0].trim();
                            setDrilldownModal({
                              title: `Wyrób / Urządzenie: ${item.label}`,
                              subtitle: `Lista zarejestrowanych zgłoszeń gwarancyjnych dotyczących wyrobu lub urządzenia ${rawLabel}`,
                              filterParams: item.ticket_ids?.length ? { ids: item.ticket_ids.join(',') } : { q: rawLabel }
                            });
                          }}
                          className="space-y-1 p-2 rounded-xl hover:bg-blue-50/50 dark:hover:bg-blue-950/20 border border-transparent hover:border-blue-300 dark:hover:border-blue-800 cursor-pointer transition-all group"
                          title="Kliknij, aby otworzyć listę spraw dla tego wyrobu"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-semibold text-neutral-800 dark:text-neutral-200 group-hover:text-blue-500" title={item.label}>
                              {item.label}
                            </span>
                            <span className="font-bold text-neutral-900 dark:text-white shrink-0 group-hover:text-blue-500 flex items-center gap-1.5">
                              {item.count} szt. ({pct}%)
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 font-bold group-hover:bg-blue-600 group-hover:text-white transition-colors">
                                Pokaż →
                              </span>
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{ width: `${Math.max(pct, 6)}%`, backgroundColor: item.color }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Karta prawa: Geografia Zgłoszeń & Stacje Kolejowe (jak na zdj2) */}
            <div className={`${card} p-5 flex flex-col justify-between`}>
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                      <MapPin size={16} className="text-emerald-500" />
                      Geografia Usterek &amp; Stacje Kolejowe
                    </h3>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      Lokalizacje nastawni, stacji i linii kolejowych (kliknij stację lub przycisk, aby natychmiast zobaczyć zgłoszenia)
                    </p>
                  </div>
                  <Link to="/warranty/tickets" className="text-xs font-bold text-orange-500 hover:underline">
                    Rejestr spraw →
                  </Link>
                </div>

                <div className="space-y-2 pt-1 max-h-56 overflow-y-auto pr-1">
                  {(charts.byStation || []).map((st, idx) => (
                    <div
                      key={idx}
                      onClick={() => {
                        const cleanStation = st.label.replace(/\s*\([^)]*\)$/, '').trim();
                        setDrilldownModal({
                          title: `Lokalizacja: ${st.label}`,
                          subtitle: `Zarejestrowane zgłoszenia gwarancyjne powiązane ze stacją lub lokalizacją (${st.count} ${st.count === 1 ? 'zgłoszenie' : 'zgłoszeń'})`,
                          filterParams: st.ticket_ids?.length ? { ids: st.ticket_ids.join(',') } : { line: cleanStation }
                        });
                      }}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200/80 dark:border-neutral-700/80 hover:border-emerald-500 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30 cursor-pointer transition-all group shadow-xs"
                      title="Kliknij, aby otworzyć listę spraw dla tej lokalizacji"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold flex items-center justify-center shrink-0 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                          {idx + 1}
                        </span>
                        <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-100 truncate group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                          {st.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const cleanStation = st.label.replace(/\s*\([^)]*\)$/, '').trim();
                            setDrilldownModal({
                              title: `Lokalizacja: ${st.label}`,
                              subtitle: `Zarejestrowane zgłoszenia gwarancyjne powiązane ze stacją lub lokalizacją (${st.count} ${st.count === 1 ? 'zgłoszenie' : 'zgłoszeń'})`,
                              filterParams: st.ticket_ids?.length ? { ids: st.ticket_ids.join(',') } : { line: cleanStation }
                            });
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-all"
                          title="Otwórz okienko z pełną listą zgłoszeń dla tej lokalizacji"
                        >
                          <Eye size={13} />
                          <span>Pokaż ({st.count})</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (st.ticket_ids?.length) {
                              navigate(`/warranty/tickets?ids=${st.ticket_ids.join(',')}`);
                            } else {
                              const cleanStation = st.label.replace(/\s*\([^)]*\)$/, '').trim();
                              navigate(`/warranty/tickets?line=${encodeURIComponent(cleanStation)}`);
                            }
                          }}
                          className="p-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                          title="Przejdź od razu do pełnego rejestru spraw z tym filtrem"
                        >
                          <ExternalLink size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* TRZECI WIERSZ BI: Poziomy Priorytetów P1-P3 | Statusy | Odpowiedzialność i Producenci */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Poziomy P1-P3 */}
            <div className={`${card} p-4`}>
              <h3 className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5 mb-3">
                <AlertTriangle size={14} className="text-orange-500" /> Usterki wg poziomu (P1–P3)
              </h3>
              <div className="space-y-2.5">
                {(charts.byPriority || []).map((item) => {
                  const pct = charts.total > 0 ? Math.round((item.count / charts.total) * 100) : 0;
                  return (
                    <div
                      key={item.key}
                      onClick={() => {
                        setDrilldownModal({
                          title: `Priorytet: ${item.label}`,
                          subtitle: `Zgłoszenia gwarancyjne o priorytecie ${item.key}`,
                          filterParams: item.ticket_ids?.length ? { ids: item.ticket_ids.join(',') } : { priority: item.key }
                        });
                      }}
                      className="space-y-1 p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700/40 cursor-pointer transition-colors group"
                      title="Kliknij, aby wyświetlić listę spraw o tym priorytecie"
                    >
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-neutral-700 dark:text-neutral-200 group-hover:text-orange-500">{item.label}</span>
                        <span className="font-bold text-neutral-900 dark:text-white group-hover:text-orange-500 flex items-center gap-1">{item.count} ({pct}%) <ExternalLink size={11} className="text-neutral-400" /></span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.max(pct, item.count > 0 ? 6 : 0)}%`, backgroundColor: item.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Statusy realizacji */}
            <div className={`${card} p-4`}>
              <h3 className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5 mb-3">
                <Layers size={14} className="text-blue-500" /> Etapy i statusy spraw
              </h3>
              <div className="space-y-2">
                {(charts.byStatus || []).map((item, idx) => {
                  const pct = charts.total > 0 ? Math.round((item.count / charts.total) * 100) : 0;
                  return (
                    <div
                      key={idx}
                      onClick={() => {
                        setDrilldownModal({
                          title: `Status: ${item.label}`,
                          subtitle: `Zgłoszenia gwarancyjne w statusie "${item.label}"`,
                          filterParams: item.ticket_ids?.length ? { ids: item.ticket_ids.join(',') } : { status: item.label }
                        });
                      }}
                      className="space-y-0.5 p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700/40 cursor-pointer transition-colors group"
                      title="Kliknij, aby wyświetlić sprawy w tym statusie"
                    >
                      <div className="flex justify-between text-[11px]">
                        <span className="font-medium text-neutral-700 dark:text-neutral-200 group-hover:text-blue-500">{item.label}</span>
                        <span className="font-bold text-blue-600 dark:text-blue-400 flex items-center gap-1">{item.count} ({pct}%) <ExternalLink size={10} className="text-neutral-400" /></span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                        <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.max(pct, 6)}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Odpowiedzialność i Producenci / Podwykonawcy */}
            <div className={`${card} p-4`}>
              <h3 className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5 mb-3">
                <Gavel size={14} className="text-violet-500" /> Odpowiedzialność i Dostawcy
              </h3>
              <div className="space-y-2">
                {(charts.byLiability || []).slice(0, 4).map((item, idx) => {
                  const pct = charts.total > 0 ? Math.round((item.count / charts.total) * 100) : 0;
                  return (
                    <div
                      key={`l-${idx}`}
                      onClick={() => {
                        setDrilldownModal({
                          title: `Odpowiedzialność: ${item.label}`,
                          subtitle: `Zgłoszenia z rozstrzygnięciem: ${item.label}`,
                          filterParams: item.ticket_ids?.length ? { ids: item.ticket_ids.join(',') } : { liability: item.label }
                        });
                      }}
                      className="space-y-0.5 p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700/40 cursor-pointer transition-colors group"
                      title="Kliknij, aby wyświetlić sprawy o tej odpowiedzialności"
                    >
                      <div className="flex justify-between text-[11px]">
                        <span className="truncate font-medium text-neutral-700 dark:text-neutral-200 group-hover:text-violet-500">{item.label}</span>
                        <span className="font-bold text-violet-600 dark:text-violet-400 flex items-center gap-1">{item.count} ({pct}%) <ExternalLink size={10} className="text-neutral-400" /></span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                        <div className="h-full rounded-full bg-violet-500" style={{ width: `${Math.max(pct, 6)}%` }} />
                      </div>
                    </div>
                  );
                })}
                {(charts.byVendor || []).slice(0, 4).map((v, idx) => (
                  <div
                    key={`v-${idx}`}
                    onClick={() => {
                      const cleanVendor = v.label.split(' (')[0].trim();
                      setDrilldownModal({
                        title: `Podmiot: ${v.label}`,
                        subtitle: `Sprawy przekazane do podmiotu lub producenta: ${cleanVendor}`,
                        filterParams: v.ticket_ids?.length ? { ids: v.ticket_ids.join(',') } : { q: cleanVendor }
                      });
                    }}
                    className="flex justify-between items-center text-[11px] pt-1.5 p-1 rounded-lg border-t border-neutral-100 dark:border-neutral-800/60 hover:bg-neutral-100 dark:hover:bg-neutral-700/40 cursor-pointer transition-colors group"
                    title="Kliknij, aby wyświetlić sprawy tego podmiotu"
                  >
                    <span className="truncate text-neutral-500">Podmiot: <b className="text-neutral-700 dark:text-neutral-200 group-hover:text-violet-500">{v.label}</b></span>
                    <span className="px-1.5 py-0.5 rounded bg-orange-100 dark:bg-orange-950/50 text-orange-800 dark:text-orange-300 font-bold text-[10px] flex items-center gap-1">
                      {v.count} <ExternalLink size={10} />
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 border-b border-neutral-200 dark:border-neutral-700 pb-2 overflow-x-auto">
        {[
          ['weekly', 'Raport tygodniowy', Calendar],
          ['monthly', 'Raport miesięczny', Calendar],
          ['vendors', 'Raport producentów / jakość', Building2],
          ['contract', 'Raport kontraktowy', FileText],
          ['repeat', 'Awarie powtarzalne', Repeat]
        ].map(([key, label, Icon]) => (
          <button
            key={key}
            onClick={() => changeTab(key)}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl transition-colors whitespace-nowrap ${
              currentTab === key
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {/* Parametry / Filtry */}
      <div className={`${card} p-4 flex flex-wrap gap-3 items-center text-xs`}>
        {currentTab === 'weekly' && (
          <div className="flex items-center gap-2">
            <span className="font-semibold text-neutral-500">Tydzień zawierający dzień:</span>
            <input
              type="date"
              className={inputCls}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        )}

        {currentTab === 'monthly' && (
          <div className="flex items-center gap-2">
            <span className="font-semibold text-neutral-500">Miesiąc:</span>
            <input
              type="month"
              className={inputCls}
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
          </div>
        )}

        {currentTab === 'contract' && (
          <div className="flex items-center gap-2">
            <span className="font-semibold text-neutral-500">Wybierz kontrakt:</span>
            <select
              className={inputCls}
              value={contractId}
              onChange={(e) => {
                setContractId(e.target.value);
                try {
                  const url = new URL(window.location.href);
                  url.searchParams.set('contract_id', e.target.value);
                  window.history.replaceState({}, '', url.toString());
                } catch (_) {}
              }}
            >
              {meta?.contracts?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.contract_number} {c.task_name ? `(${c.task_name})` : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {currentTab === 'repeat' && (
          <div className="flex items-center gap-2">
            <span className="font-semibold text-neutral-500">Minimalna liczba awarii urządzenia:</span>
            <input
              type="number"
              min="2"
              max="20"
              className={`${inputCls} w-20`}
              value={minRepeat}
              onChange={(e) => setMinRepeat(Number(e.target.value))}
            />
          </div>
        )}

        <button className={btnGhost} onClick={loadReport} disabled={loading}>
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Odśwież raport
        </button>
      </div>

      {/* Wyniki raportu (bez skakania strony przy zmianie karty!) */}
      {!reportData && loading ? (
        <div className={`${card} p-10`}><Empty>Generowanie raportu...</Empty></div>
      ) : !reportData ? (
        <div className={`${card} p-10`}><Empty>Brak danych do wygenerowania raportu.</Empty></div>
      ) : (
        <div className={`space-y-4 transition-opacity duration-150 ${loading ? 'opacity-60 pointer-events-none' : 'opacity-100'}`}>
          {/* Podsumowanie */}
          {reportData.summary && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {reportData.summary.map((s, idx) => (
                <div key={idx} className={`${card} p-3 text-center`}>
                  <div className="text-[11px] text-neutral-400 font-medium truncate" title={s.label}>{s.label}</div>
                  <div className="text-lg font-bold text-neutral-800 dark:text-neutral-100 mt-1">{s.value}</div>
                </div>
              ))}
            </div>
          )}

          {/* Tabela danych */}
          <div className={`${card} overflow-x-auto`}>
            <div className="px-5 py-3 border-b border-neutral-100 dark:border-neutral-700 font-bold text-xs">
              {reportData.title} ({reportData.rows?.length || 0})
            </div>
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-neutral-50/70 dark:bg-neutral-900/40 text-neutral-500 uppercase text-[10px] font-bold">
                  {reportData.columns?.map((c) => (
                    <th key={c.key} className="py-2.5 px-4 whitespace-nowrap">{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
                {!reportData.rows?.length ? (
                  <tr>
                    <td colSpan={reportData.columns?.length || 1}><Empty>Brak pozycji w tym okresie</Empty></td>
                  </tr>
                ) : (
                  reportData.rows.map((r, rIdx) => (
                    <tr
                      key={rIdx}
                      onClick={() => {
                        if (r.id || r.ticket_id) {
                          navigate(`/warranty/tickets/${r.id || r.ticket_id}`);
                        } else if (r.location && r.location !== '-') {
                          setDrilldownModal({
                            title: `Lokalizacja: ${r.location}`,
                            subtitle: `Zgłoszenia gwarancyjne powiązane z pozycją raportu: ${r.location}`,
                            filterParams: { line: r.location }
                          });
                        }
                      }}
                      className="hover:bg-neutral-50/80 dark:hover:bg-neutral-700/30 cursor-pointer transition-colors group"
                      title={r.id || r.ticket_id ? 'Kliknij, aby otworzyć szczegóły sprawy' : (r.location && r.location !== '-' ? 'Kliknij, aby otworzyć sprawy dla tej lokalizacji' : undefined)}
                    >
                      {reportData.columns?.map((c) => (
                        <td key={c.key} className="py-2.5 px-4 whitespace-nowrap">
                          {c.key === 'ticket_number' ? (
                            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 group-hover:underline inline-flex items-center gap-1.5">
                              {r[c.key] ?? '-'}
                              <ExternalLink size={11} className="opacity-0 group-hover:opacity-100 text-neutral-400 transition-opacity" />
                            </span>
                          ) : c.key === 'location' ? (
                            <span className="group-hover:text-emerald-600 dark:group-hover:text-emerald-400 font-medium inline-flex items-center gap-1">
                              <MapPin size={12} className="text-neutral-400 shrink-0" />
                              {r[c.key] ?? '-'}
                            </span>
                          ) : (
                            r[c.key] ?? '-'
                          )}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Okno modalne podglądu spraw z raportu */}
      {drilldownModal && (
        <ReportTicketsDrilldownModal
          modalData={drilldownModal}
          onClose={() => setDrilldownModal(null)}
        />
      )}
    </div>
  );
};

export default WarrantyReportsPage;
