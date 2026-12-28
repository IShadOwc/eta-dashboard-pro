import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, Plus, RefreshCw, Download, X, ShieldAlert, Filter,
  PanelLeftClose, PanelLeftOpen, ExternalLink
} from 'lucide-react';
import {
  PriorityBadge, StatusBadge, FlagChips, TimerPill, Empty,
  inputCls, fmtDT
} from './common';

const WarrantyTicketsCompact = ({
  rows,
  loading,
  load,
  params,
  setParams,
  setFilter,
  q,
  setQ,
  meta,
  can,
  exportCsv,
  onNewTicket,
  activeCount
}) => {
  const navigate = useNavigate();
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [dense, setDense] = useState(true);

  const list = Array.isArray(rows) ? rows : [];
  const rowPad = dense ? 'py-1.5 px-2.5' : 'py-2.5 px-3';

  return (
    <div className="flex flex-col lg:flex-row gap-2.5 items-start">
      {/* Lewy pionowy panel filtrów (zamiast zabierać wysokość nad tabelą) */}
      {filtersOpen && (
        <aside className="w-full lg:w-60 shrink-0 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 space-y-2.5 lg:sticky lg:top-0 lg:max-h-[calc(100vh-70px)] lg:overflow-y-auto">
          <div className="flex items-center justify-between pb-1.5 border-b border-neutral-100 dark:border-neutral-800">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-600 dark:text-neutral-300 flex items-center gap-1.5">
              <Filter size={12} className="text-emerald-600" /> Filtry ({activeCount})
            </span>
            <div className="flex items-center gap-1">
              {(activeCount > 0 || q) && (
                <button
                  type="button"
                  onClick={() => { setQ(''); setParams({}, { replace: true }); }}
                  className="text-[10px] font-bold text-red-500 hover:underline px-1"
                >
                  Reset
                </button>
              )}
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="p-1 rounded text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                title="Ukryj panel filtrów"
              >
                <PanelLeftClose size={14} />
              </button>
            </div>
          </div>

          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              className={`${inputCls} pl-7 py-1.5 text-[11px]`}
              placeholder="Nr GW, umowa, obiekt, S/N..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>

          {/* Szybkie checkboxy */}
          <div className="space-y-1 text-[11px] text-neutral-700 dark:text-neutral-300 bg-neutral-50 dark:bg-neutral-800/60 p-2 rounded-lg">
            {[
              ['open', 'Tylko otwarte'],
              ['mine', 'Przypisane do mnie'],
              ['overdue', 'Po terminie SLA']
            ].map(([k, lbl]) => (
              <label key={k} className="flex items-center gap-2 cursor-pointer py-0.5">
                <input
                  type="checkbox"
                  checked={params.get(k) === '1'}
                  onChange={(e) => setFilter(k, e.target.checked ? '1' : '')}
                  className="accent-emerald-600"
                />
                <span className="font-medium">{lbl}</span>
              </label>
            ))}
          </div>

          {meta && (
            <div className="space-y-2">
              <div>
                <div className="text-[10px] font-bold uppercase text-neutral-400 mb-0.5">Status</div>
                <select className={`${inputCls} py-1.5 text-[11px]`} value={params.get('status') || ''} onChange={(e) => setFilter('status', e.target.value)}>
                  <option value="">Wszystkie</option>
                  {(meta.statuses || []).map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-neutral-400 mb-0.5">Priorytet</div>
                <select className={`${inputCls} py-1.5 text-[11px]`} value={params.get('priority') || ''} onChange={(e) => setFilter('priority', e.target.value)}>
                  <option value="">Wszystkie</option>
                  {Object.entries(meta.priorities || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-neutral-400 mb-0.5">Właściciel</div>
                <select className={`${inputCls} py-1.5 text-[11px]`} value={params.get('owner_id') || ''} onChange={(e) => setFilter('owner_id', e.target.value)}>
                  <option value="">Wszyscy</option>
                  <option value="none">- nieprzydzielone -</option>
                  {(meta.users || []).map((u) => (
                    <option key={u.id} value={u.id}>{u.full_name || u.username}</option>
                  ))}
                </select>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-neutral-400 mb-0.5">Kontrakt</div>
                <select className={`${inputCls} py-1.5 text-[11px]`} value={params.get('contract_id') || ''} onChange={(e) => setFilter('contract_id', e.target.value)}>
                  <option value="">Wszystkie</option>
                  {(meta.contracts || []).map((c) => <option key={c.id} value={c.id}>{c.contract_number}</option>)}
                </select>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-neutral-400 mb-0.5">Producent</div>
                <select className={`${inputCls} py-1.5 text-[11px]`} value={params.get('vendor_id') || ''} onChange={(e) => setFilter('vendor_id', e.target.value)}>
                  <option value="">Wszyscy</option>
                  {(meta.vendors || []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-neutral-400 mb-0.5">Status pomocniczy</div>
                <select className={`${inputCls} py-1.5 text-[11px]`} value={params.get('flag') || ''} onChange={(e) => setFilter('flag', e.target.value)}>
                  <option value="">Dowolny</option>
                  {(meta.aux_flags || []).map((f) => <option key={f}>{f}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <input className={`${inputCls} py-1.5 text-[11px]`} placeholder="LK / Linia" value={params.get('line') || ''} onChange={(e) => setFilter('line', e.target.value)} />
                <input className={`${inputCls} py-1.5 text-[11px]`} placeholder="km" value={params.get('km') || ''} onChange={(e) => setFilter('km', e.target.value)} />
              </div>
              <input className={`${inputCls} py-1.5 text-[11px]`} placeholder="Stacja / Zabudowa" value={params.get('location') || ''} onChange={(e) => setFilter('location', e.target.value)} />
              <div className="grid grid-cols-2 gap-1.5">
                <input type="date" title="Od" className={`${inputCls} py-1 text-[10px]`} value={params.get('date_from') || ''} onChange={(e) => setFilter('date_from', e.target.value)} />
                <input type="date" title="Do" className={`${inputCls} py-1 text-[10px]`} value={params.get('date_to') || ''} onChange={(e) => setFilter('date_to', e.target.value)} />
              </div>
            </div>
          )}
        </aside>
      )}

      {/* Prawa część: Gęsta Tabela Pro */}
      <div className="flex-1 min-w-0 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
        {/* Kompaktowy toolbar nad tabelą */}
        <div className="px-3 py-2 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {!filtersOpen && (
              <button
                type="button"
                onClick={() => setFiltersOpen(true)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-[11px] font-bold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <PanelLeftOpen size={13} /> Filtry {activeCount > 0 ? `(${activeCount})` : ''}
              </button>
            )}
            <span className="text-xs font-bold text-neutral-800 dark:text-neutral-100">
              Rejestr Pro
            </span>
            <span className="text-[11px] text-neutral-500">
              Wyników: <b className="text-neutral-900 dark:text-white tabular-nums">{list.length}</b>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDense((v) => !v)}
              className="px-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              Gęstość: {dense ? 'Zwarta' : 'Komfort'}
            </button>
            <button
              type="button"
              onClick={exportCsv}
              className="px-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 inline-flex items-center gap-1"
            >
              <Download size={12} /> CSV
            </button>
            <button
              type="button"
              onClick={load}
              className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              title="Odśwież"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            </button>
            {can('ticket_write') && (
              <button
                type="button"
                onClick={onNewTicket}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
              >
                <Plus size={12} /> Nowe
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[11px] text-left">
            <thead>
              <tr className="bg-neutral-50 dark:bg-neutral-800/70 text-neutral-500 uppercase text-[10px] font-bold border-b border-neutral-200 dark:border-neutral-800">
                <th className="py-2 px-2.5">Nr GW</th>
                <th className="py-2 px-2">Prio</th>
                <th className="py-2 px-2.5">Tytuł / Opis</th>
                <th className="py-2 px-2">Lokalizacja / Kontrakt</th>
                <th className="py-2 px-2">Status</th>
                <th className="py-2 px-2">Właściciel</th>
                <th className="py-2 px-2">Termin SLA</th>
                <th className="py-2 px-2">Producent</th>
                <th className="py-2 px-2 text-right">Wpływ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {loading ? (
                <tr><td colSpan={9}><Empty>Ładowanie...</Empty></td></tr>
              ) : list.length === 0 ? (
                <tr><td colSpan={9}><Empty>Brak zgłoszeń spełniających kryteria.</Empty></td></tr>
              ) : (
                list.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => navigate(`/warranty/tickets/${t.id}`)}
                    className="hover:bg-emerald-50/50 dark:hover:bg-neutral-800/70 cursor-pointer transition-colors group"
                  >
                    <td className={`${rowPad} font-mono font-bold whitespace-nowrap`}>
                      <Link
                        onClick={(e) => e.stopPropagation()}
                        to={`/warranty/tickets/${t.id}`}
                        className="text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                      >
                        {t.ticket_number}
                        <ExternalLink size={10} className="opacity-0 group-hover:opacity-100 transition-opacity" />
                      </Link>
                      {t.overdue && t.is_open && <ShieldAlert size={11} className="inline ml-1 text-red-600" title="Po terminie" />}
                    </td>
                    <td className={`${rowPad} whitespace-nowrap`}><PriorityBadge p={t.priority} /></td>
                    <td className={`${rowPad} max-w-[260px] truncate font-semibold text-neutral-900 dark:text-neutral-100`}>
                      {t.title || t.description || 'Bez tytułu'}
                    </td>
                    <td className={`${rowPad} max-w-[180px] truncate text-neutral-500`}>
                      {[t.location_text, t.contract?.contract_number].filter(Boolean).join(' · ') || '-'}
                    </td>
                    <td className={`${rowPad} whitespace-nowrap`}>
                      <div className="flex items-center gap-1">
                        <StatusBadge s={t.status} />
                        {!!(t.aux_flags || []).length && <FlagChips flags={t.aux_flags.slice(0, 1)} />}
                      </div>
                    </td>
                    <td className={`${rowPad} whitespace-nowrap text-neutral-700 dark:text-neutral-300`}>
                      {t.owner ? (t.owner.full_name || t.owner.username) : <span className="text-amber-600 font-semibold">brak</span>}
                    </td>
                    <td className={`${rowPad} whitespace-nowrap`}>
                      {t.is_open ? <TimerPill t={t.next_deadline} /> : <span className="text-neutral-400">zamknięte</span>}
                    </td>
                    <td className={`${rowPad} whitespace-nowrap text-neutral-500 max-w-[120px] truncate`}>
                      {t.vendor?.name || '-'}
                    </td>
                    <td className={`${rowPad} whitespace-nowrap text-right text-neutral-400 tabular-nums`}>
                      {fmtDT(t.received_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default WarrantyTicketsCompact;
