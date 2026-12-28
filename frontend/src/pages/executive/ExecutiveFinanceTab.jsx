import React, { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import {
  Wallet,
  TrendingUp,
  Lock,
  Unlock,
  Save,
  Search,
  CheckCircle2,
  Info,
  Eye
} from 'lucide-react';
import toast from 'react-hot-toast';
import executiveApi from '../../api/executiveAxios';
import { formatPLN } from './executiveExportUtils';
import { getUnifiedStatusBadgeClass } from './ExecutiveDataTable';

const PIE_COLORS = ['#ff7f1f', '#3b82f6', '#10b981', '#f59e0b', '#64748b'];

const ExecutiveFinanceTab = ({ data, onRefresh, onInspectOrder }) => {
  const [valuationEditUnlocked, setValuationEditUnlocked] = useState(false);
  const [orderSearch, setOrderSearch] = useState('');
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState(null);

  const fin = data?.kpis?.financeExecutive || {};
  const trend = data?.charts?.financeMonthlyTrend || [];
  const costStructure = data?.charts?.costStructure || [];
  const allOrders = data?.drilldowns?.allOrdersForValuation || [];

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    if (!q) return allOrders.slice(0, 70);
    return allOrders
      .filter(
        (o) =>
          String(o.order_number || '').toLowerCase().includes(q) ||
          String(o.name || '').toLowerCase().includes(q) ||
          String(o.client_name || '').toLowerCase().includes(q)
      )
      .slice(0, 90);
  }, [allOrders, orderSearch]);

  const getDraft = (order) => {
    if (drafts[order.id]) return drafts[order.id];
    return {
      net_value: order.net_value || '',
      estimated_cost: order.estimated_cost || '',
      notes: order.valuation_notes || ''
    };
  };

  const updateDraft = (order, field, val) => {
    const base = getDraft(order);
    setDrafts((prev) => ({
      ...prev,
      [order.id]: {
        ...base,
        [field]: val
      }
    }));
  };

  const handleSaveValuation = async (order) => {
    const d = getDraft(order);
    setSavingId(order.id);
    try {
      await executiveApi.put(`/finance/order-valuation/${order.id}`, {
        net_value: Number(d.net_value) || 0,
        estimated_cost: Number(d.estimated_cost) || 0,
        currency: 'PLN',
        notes: d.notes || ''
      });
      toast.success(`Zapisano wycenę zarządczą dla ${order.order_number}`);
      onRefresh?.(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd zapisu wyceny');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Info Banner */}
      <div className="p-4 rounded-2xl bg-primary-50/80 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800/60 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3 max-w-3xl">
          <Info size={19} className="text-primary-600 dark:text-primary-400 shrink-0 mt-0.5" />
          <div className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
            <span className="font-bold text-neutral-900 dark:text-white">
              Izolowany Moduł Wycen Zarządczych:
            </span>{' '}
            Koszty paliwa, serwisu floty oraz obsługi gwarancyjnej zliczane są automatycznie z baz operacyjnych.
            Wyceny kontraktowe zleceń zapisywane są wyłącznie w odseparowanej bazie Panelu Zarządu (niewidocznej w standardowym Dashboardzie).
          </div>
        </div>

        <button
          type="button"
          onClick={() => setValuationEditUnlocked((v) => !v)}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer shrink-0 ${
            valuationEditUnlocked
              ? 'bg-primary-500 hover:bg-primary-600 text-white shadow-sm'
              : 'bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:border-primary-500'
          }`}
        >
          {valuationEditUnlocked ? <Unlock size={14} /> : <Lock size={14} />}
          {valuationEditUnlocked ? 'Zablokuj uzupełnianie wycen' : 'Uzupełnij wyceny zleceń'}
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            <span>Wartość wycenionych zleceń</span>
            <Wallet size={17} className="text-primary-500" />
          </div>
          <div className="text-2xl font-bold text-neutral-900 dark:text-white mt-2">
            {formatPLN(fin.revenuePeriod)}
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
            Wyceniono {fin.valuedOrdersCount || 0} z {fin.totalOrdersInPeriod || 0} zleceń w okresie
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            <span>Skonsolidowane koszty w okresie</span>
            <TrendingUp size={17} className="text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-neutral-900 dark:text-white mt-2">
            {formatPLN(fin.recordedCostsPeriod)}
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
            Flota: {formatPLN((fin.fleetFuelCostPeriod || 0) + (fin.fleetMaintCostPeriod || 0))} • Gwarancje: {formatPLN(fin.warrantyCostPeriod)}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            <span>Szacowany wynik / marża</span>
            <CheckCircle2 size={17} className="text-emerald-500" />
          </div>
          <div
            className={`text-2xl font-bold mt-2 ${
              (fin.estimatedMargin || 0) >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatPLN(fin.estimatedMargin)}
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
            {fin.marginPct !== null && fin.marginPct !== undefined
              ? `Rentowność szacunkowa: ${fin.marginPct}%`
              : 'Uzupełnij wyceny zleceń, aby wyliczyć marżę %'}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            <span>Koszty eksploatacji floty</span>
            <Wallet size={17} className="text-blue-500" />
          </div>
          <div className="text-2xl font-bold text-neutral-900 dark:text-white mt-2">
            {formatPLN((fin.fleetFuelCostPeriod || 0) + (fin.fleetMaintCostPeriod || 0))}
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
            Paliwo: {formatPLN(fin.fleetFuelCostPeriod)} • Serwis: {formatPLN(fin.fleetMaintCostPeriod)}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 p-5 sm:p-6 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-sm">
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white mb-1">
            Przychody z wycen vs Zarejestrowane koszty (12 miesięcy)
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">
            Porównanie miesięczne wartości zleceń oraz kosztów operacyjnych w PLN
          </p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip
                  formatter={(val) => formatPLN(val)}
                  cursor={{ fill: 'rgba(255, 127, 31, 0.12)' }}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid rgba(255,127,31,0.3)',
                    backgroundColor: 'rgba(23, 23, 23, 0.96)',
                    color: '#f8fafc',
                    fontSize: '12px'
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="revenue" name="Wycena zleceń (Przychód)" fill="#ff7f1f" radius={[6, 6, 0, 0]} />
                <Bar dataKey="costs" name="Koszty łącznie" fill="#64748b" radius={[6, 6, 0, 0]} />
                <Line
                  type="monotone"
                  dataKey="margin"
                  name="Wynik netto"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-sm">
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white mb-1">
            Struktura kosztów w okresie
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">
            Udział głównych kategorii kosztowych
          </p>
          {costStructure.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-neutral-400 text-center px-4">
              Brak zarejestrowanych pozycji kosztowych w wybranym przedziale dat.
            </div>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={costStructure}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="45%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={3}
                  >
                    {costStructure.map((entry, index) => (
                      <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => formatPLN(val)} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Tabela zleceń i wycen */}
      <div className="rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-sm overflow-hidden">
        <div className="px-6 py-4 bg-neutral-50 dark:bg-neutral-900/50 border-b border-neutral-200 dark:border-neutral-700 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
              Zestawienie wycen zarządczych zleceń
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {valuationEditUnlocked
                ? 'Tryb uzupełniania aktywny — wprowadzone kwoty są widoczne wyłącznie w Panelu Zarządu.'
                : 'Tryb podglądu — kliknij „Uzupełnij wyceny zleceń” powyżej, aby przypisać budżety, lub kliknij zlecenie, aby zobaczyć dokumenty.'}
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Szukaj nr zlecenia lub klienta..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-xs text-neutral-900 dark:text-white"
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-[440px]">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-neutral-100 dark:bg-neutral-900 text-[11px] uppercase text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-700">
              <tr>
                <th className="px-4 py-3">Nr zlecenia</th>
                <th className="px-4 py-3">Nazwa / Klient</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Wartość netto (PLN)</th>
                <th className="px-4 py-3">Koszt szacowany (PLN)</th>
                <th className="px-4 py-3">Notatka zarządcza</th>
                <th className="px-4 py-3 text-right">Akcja</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/70">
              {filteredOrders.map((o) => {
                const d = getDraft(o);
                return (
                  <tr key={o.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/40">
                    <td className="px-4 py-2.5 font-mono font-bold text-neutral-900 dark:text-white whitespace-nowrap">
                      {o.order_number}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-neutral-800 dark:text-neutral-200">{o.name}</div>
                      <div className="text-[11px] text-neutral-500">{o.client_name} • {o.date || '—'}</div>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${getUnifiedStatusBadgeClass(o.status)}`}>
                        {o.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono">
                      {valuationEditUnlocked ? (
                        <input
                          type="number"
                          min="0"
                          step="100"
                          value={d.net_value}
                          onChange={(e) => updateDraft(o, 'net_value', e.target.value)}
                          placeholder="0"
                          className="w-32 px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white"
                        />
                      ) : (
                        <span className="font-semibold">{formatPLN(o.net_value)}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono">
                      {valuationEditUnlocked ? (
                        <input
                          type="number"
                          min="0"
                          step="100"
                          value={d.estimated_cost}
                          onChange={(e) => updateDraft(o, 'estimated_cost', e.target.value)}
                          placeholder="0"
                          className="w-32 px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white"
                        />
                      ) : (
                        <span>{formatPLN(o.estimated_cost)}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      {valuationEditUnlocked ? (
                        <input
                          type="text"
                          value={d.notes}
                          onChange={(e) => updateDraft(o, 'notes', e.target.value)}
                          placeholder="Uwaga..."
                          className="w-44 px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white"
                        />
                      ) : (
                        <span className="text-neutral-500">{o.valuation_notes || '—'}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-1.5">
                      {valuationEditUnlocked && (
                        <button
                          type="button"
                          disabled={savingId === o.id}
                          onClick={() => handleSaveValuation(o)}
                          className="px-3 py-1.5 rounded-lg bg-primary-500 hover:bg-primary-600 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Save size={13} />
                          {savingId === o.id ? '...' : 'Zapisz'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onInspectOrder?.(o)}
                        className="px-2.5 py-1.5 rounded-lg bg-neutral-100 hover:bg-primary-50 dark:bg-neutral-700 dark:hover:bg-primary-900/30 text-neutral-700 hover:text-primary-700 dark:text-neutral-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye size={13} />
                        Szczegóły
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default ExecutiveFinanceTab;
