import React from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, Plus, ShieldAlert, ArrowRight } from 'lucide-react';
import { PriorityBadge, StatusBadge, Empty, fmtDT, fmtD, relTime } from './common';

const WarrantyPanelCompact = ({ data, loading, load, go, canWrite, onNewTicket }) => {
  const c = data?.counters;
  const kpis = [
    { label: 'Otwarte', value: c?.open ?? '-', q: 'open=1', cls: 'text-blue-600 dark:text-blue-400' },
    { label: 'Nowe', value: c?.new ?? '-', q: 'status=Nowe', cls: 'text-sky-600 dark:text-sky-400' },
    { label: 'Moje', value: c?.mine ?? '-', q: 'open=1&mine=1', cls: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'Nieprzydz.', value: c?.unassigned ?? '-', q: 'open=1&owner_id=none', cls: 'text-amber-600 dark:text-amber-400' },
    { label: 'P1', value: c?.critical ?? '-', q: 'open=1&priority=P1', cls: 'text-red-600 dark:text-red-400' },
    { label: 'Po terminie', value: c?.overdue ?? '-', q: 'overdue=1', cls: 'text-red-600 dark:text-red-400' },
    { label: '≤ 3 dni', value: c?.due_soon ?? '-', q: 'open=1', cls: 'text-amber-600 dark:text-amber-400' },
    { label: 'Producent', value: c?.waiting_vendor ?? '-', q: 'open=1&flag=Oczekiwanie na producenta', cls: 'text-violet-600 dark:text-violet-400' },
    { label: 'Do zamk.', value: c?.to_close ?? '-', q: 'status=Do zamknięcia', cls: 'text-emerald-600 dark:text-emerald-400' }
  ];

  return (
    <div className="space-y-2.5">
      {/* Jednoliniowy pasek KPI */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center divide-x divide-neutral-200 dark:divide-neutral-800">
          {kpis.map((k) => (
            <button
              key={k.label}
              type="button"
              onClick={() => go(k.q)}
              className="px-2.5 first:pl-0.5 py-0.5 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors flex items-baseline gap-1.5 text-xs"
            >
              <span className="text-[11px] text-neutral-500">{k.label}:</span>
              <span className={`font-extrabold tabular-nums ${k.cls}`}>{k.value}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="px-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 inline-flex items-center gap-1"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Odśwież
          </button>
          {canWrite && (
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

      {/* Gęsty układ tabelaryczny 1-ekranowy */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5">
        <div className="xl:col-span-8 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
          <div className="px-3 py-2 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between bg-neutral-50 dark:bg-neutral-900/60">
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-200">
              Do zrobienia dziś ({data?.today?.length ?? 0})
            </span>
            <Link to="/warranty/tickets?open=1" className="text-[11px] font-bold text-emerald-600 hover:underline inline-flex items-center gap-1">
              Pełny rejestr Pro <ArrowRight size={12} />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] text-left">
              <thead>
                <tr className="bg-neutral-50/80 dark:bg-neutral-800/60 text-neutral-500 uppercase text-[10px] font-bold border-b border-neutral-200 dark:border-neutral-800">
                  <th className="py-1.5 px-2.5">Nr GW</th>
                  <th className="py-1.5 px-2">Prio</th>
                  <th className="py-1.5 px-2">Status</th>
                  <th className="py-1.5 px-2.5">Tytuł / Obiekt</th>
                  <th className="py-1.5 px-2">Właściciel</th>
                  <th className="py-1.5 px-2.5">Następne działanie</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {loading && !data ? (
                  <tr><td colSpan={6}><Empty>Ładowanie...</Empty></td></tr>
                ) : !data?.today?.length ? (
                  <tr><td colSpan={6}><Empty>Brak spraw na dziś</Empty></td></tr>
                ) : (
                  data.today.map((t) => (
                    <tr key={t.id} className="hover:bg-emerald-50/40 dark:hover:bg-neutral-800/60 transition-colors">
                      <td className="py-1.5 px-2.5 font-mono font-bold whitespace-nowrap">
                        <Link to={`/warranty/tickets/${t.id}`} className="text-emerald-700 dark:text-emerald-400 hover:underline">
                          {t.ticket_number}
                        </Link>
                        {t.overdue && <ShieldAlert size={11} className="inline ml-1 text-red-600" title="Po terminie" />}
                      </td>
                      <td className="py-1.5 px-2 whitespace-nowrap"><PriorityBadge p={t.priority} /></td>
                      <td className="py-1.5 px-2 whitespace-nowrap"><StatusBadge s={t.status} /></td>
                      <td className="py-1.5 px-2.5 max-w-xs truncate">
                        <Link to={`/warranty/tickets/${t.id}`} className="font-semibold text-neutral-900 dark:text-neutral-100 hover:underline">
                          {t.title || 'Bez tytułu'}
                        </Link>
                        {t.location_text && <span className="text-neutral-400"> · {t.location_text}</span>}
                      </td>
                      <td className="py-1.5 px-2 whitespace-nowrap text-neutral-600 dark:text-neutral-300">{t.owner || <span className="text-amber-600">brak</span>}</td>
                      <td className="py-1.5 px-2.5 text-neutral-500 truncate max-w-[200px]">
                        {t.next_action ? `${t.next_action} (${fmtDT(t.next_action_due)})` : (t.reasons || []).join(', ') || '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Prawa kolumna: Kompaktowa tabela terminów + statusy */}
        <div className="xl:col-span-4 space-y-2.5">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
            <div className="px-3 py-2 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60 text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-200">
              Terminy (7 dni) · {data?.deadlines?.length ?? 0}
            </div>
            {!data?.deadlines?.length ? (
              <div className="p-4 text-center text-xs text-neutral-400">Brak terminów</div>
            ) : (
              <div className="max-h-[300px] overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800 text-[11px]">
                {data.deadlines.map((d, i) => (
                  <Link key={i} to={`/warranty/tickets/${d.ticket_id}`} className="flex items-center justify-between gap-2 px-3 py-1.5 hover:bg-neutral-50 dark:hover:bg-neutral-800/60">
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 mr-1.5">{d.ticket_number}</span>
                      <span className="text-neutral-700 dark:text-neutral-200 truncate">{d.label}</span>
                    </div>
                    <span className={`font-bold shrink-0 tabular-nums ${d.overdue ? 'text-red-600' : 'text-neutral-500'}`}>
                      {relTime(d.due_at)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-2">Otwarte wg statusu</div>
            <div className="grid grid-cols-2 gap-1">
              {Object.entries(data?.by_status || {}).map(([s, n]) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => go(`status=${encodeURIComponent(s)}`)}
                  className="flex items-center justify-between px-2 py-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[11px]"
                >
                  <span className="truncate text-neutral-700 dark:text-neutral-200">{s}</span>
                  <span className="font-extrabold tabular-nums text-neutral-900 dark:text-white ml-1">{n}</span>
                </button>
              ))}
            </div>
          </div>

          {!!data?.warranty_ending?.length && (
            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1.5">Kończące się gwarancje (60d)</div>
              <div className="space-y-1 text-[11px]">
                {data.warranty_ending.map((w) => (
                  <div key={w.id} className="flex justify-between gap-2">
                    <span className="truncate text-neutral-700 dark:text-neutral-200">{w.contract_number}</span>
                    <span className="font-bold text-amber-600 shrink-0 tabular-nums">{fmtD(w.eta_warranty_end)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default WarrantyPanelCompact;
