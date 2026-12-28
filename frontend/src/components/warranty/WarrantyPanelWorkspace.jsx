import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Inbox, UserX, Siren, AlarmClockOff, CalendarClock, Factory, ClipboardCheck,
  RefreshCw, Plus, ShieldAlert, ArrowRight, Clock, CheckCircle2
} from 'lucide-react';
import {
  PriorityBadge, StatusBadge, FlagChips, Empty, card, btnPrimary, btnGhost,
  fmtDT, fmtD, relTime
} from './common';

const WarrantyPanelWorkspace = ({ data, loading, load, go, canWrite, onNewTicket, me, metaLoading }) => {
  const [queueTab, setQueueTab] = useState('all'); // 'all' | 'urgent' | 'mine'
  const c = data?.counters;

  const filteredToday = useMemo(() => {
    const list = data?.today || [];
    if (queueTab === 'urgent') {
      return list.filter((t) => t.overdue || t.priority === 'P1');
    }
    if (queueTab === 'mine') {
      const myName = (me?.full_name || me?.username || '').toLowerCase();
      return list.filter((t) => myName && String(t.owner || '').toLowerCase().includes(myName));
    }
    return list;
  }, [data?.today, queueTab, me]);

  const metrics = [
    { label: 'Otwarte', value: c?.open ?? '-', icon: Inbox, color: 'text-blue-600 dark:text-blue-400', q: 'open=1' },
    { label: 'Nieprzydzielone', value: c?.unassigned ?? '-', icon: UserX, color: 'text-amber-600 dark:text-amber-400', q: 'open=1&owner_id=none' },
    { label: 'Krytyczne P1', value: c?.critical ?? '-', icon: Siren, color: 'text-red-600 dark:text-red-400', q: 'open=1&priority=P1', alert: (c?.critical || 0) > 0 },
    { label: 'Po terminie', value: c?.overdue ?? '-', icon: AlarmClockOff, color: 'text-red-600 dark:text-red-400', q: 'overdue=1', alert: (c?.overdue || 0) > 0 },
    { label: 'Terminy ≤ 3d', value: c?.due_soon ?? '-', icon: CalendarClock, color: 'text-amber-600 dark:text-amber-400', q: 'open=1' },
    { label: 'U producenta', value: c?.waiting_vendor ?? '-', icon: Factory, color: 'text-violet-600 dark:text-violet-400', q: 'open=1&flag=Oczekiwanie na producenta' },
    { label: 'Do zamknięcia', value: c?.to_close ?? '-', icon: ClipboardCheck, color: 'text-emerald-600 dark:text-emerald-400', q: 'status=Do zamknięcia' }
  ];

  const totalByStatus = Object.values(data?.by_status || {}).reduce((acc, v) => acc + Number(v || 0), 0) || 1;

  return (
    <div className="space-y-4">
      {/* Kompaktowy pasek operacyjny dnia */}
      <div className={`${card} p-3 flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex flex-wrap items-center gap-1.5">
          {metrics.map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.label}
                type="button"
                onClick={() => go(m.q)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs transition-all hover:shadow-xs ${
                  m.alert
                    ? 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800/70'
                    : 'bg-neutral-50 dark:bg-neutral-900/60 border-neutral-200/80 dark:border-neutral-700/80 hover:border-emerald-300'
                }`}
              >
                <Icon size={14} className={m.color} />
                <span className="text-neutral-500 dark:text-neutral-400 font-medium">{m.label}</span>
                <span className={`font-extrabold ${m.color}`}>{m.value}</span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" className={btnGhost} onClick={load} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">Odśwież</span>
          </button>
          {canWrite && (
            <button type="button" className={btnPrimary} onClick={onNewTicket}>
              <Plus size={15} /> Nowe zgłoszenie
            </button>
          )}
        </div>
      </div>

      {!metaLoading && me && !me.role && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800/50 p-3 text-xs text-amber-800 dark:text-amber-300">
          Nie masz przypisanej roli w module Gwarancji — masz dostęp tylko do podglądu.
        </div>
      )}

      {/* Główny kokpit 12-kolumnowy */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Lewa kolumna: Kolejka operacyjna */}
        <div className={`${card} xl:col-span-8 flex flex-col overflow-hidden`}>
          <div className="px-4 py-3 border-b border-neutral-100 dark:border-neutral-700/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-neutral-900 dark:text-white">Kolejka do obsługi dziś</h2>
              <div className="inline-flex rounded-xl bg-neutral-100 dark:bg-neutral-900 p-0.5 text-[11px] font-semibold">
                {[
                  ['all', `Wszystkie (${data?.today?.length ?? 0})`],
                  ['urgent', 'Pilne / Po terminie'],
                  ['mine', `Moje (${c?.mine ?? 0})`]
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setQueueTab(id)}
                    className={`px-2.5 py-1 rounded-lg transition-colors ${
                      queueTab === id
                        ? 'bg-white dark:bg-neutral-800 text-emerald-700 dark:text-emerald-400 shadow-2xs'
                        : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <Link to="/warranty/tickets?open=1" className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1">
              Otwórz Split-View <ArrowRight size={13} />
            </Link>
          </div>

          {loading && !data ? (
            <Empty>Ładowanie kolejki...</Empty>
          ) : !filteredToday.length ? (
            <div className="p-10 text-center text-xs text-neutral-400 flex flex-col items-center gap-2">
              <CheckCircle2 size={28} className="text-emerald-500/70" />
              <span>Brak spraw w tej zakładce na dziś</span>
            </div>
          ) : (
            <ul className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
              {filteredToday.map((t) => (
                <li key={t.id}>
                  <Link
                    to={`/warranty/tickets?open=1&selected=${t.id}`}
                    className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-neutral-50 dark:hover:bg-neutral-700/30 transition-colors group"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                          {t.ticket_number}
                        </span>
                        <PriorityBadge p={t.priority} />
                        <StatusBadge s={t.status} />
                        {t.overdue && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-red-600 text-white">
                            <ShieldAlert size={10} /> PO TERMINIE
                          </span>
                        )}
                        <FlagChips flags={t.aux_flags} />
                      </div>
                      <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 mt-1 truncate">
                        {t.title || 'Bez tytułu'}
                        {t.location_text && <span className="font-normal text-neutral-400"> · {t.location_text}</span>}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500">
                        <span>Właściciel: <b className="text-neutral-700 dark:text-neutral-300">{t.owner || 'brak'}</b></span>
                        {t.next_action && (
                          <span className="inline-flex items-center gap-1">
                            <Clock size={11} className="text-neutral-400" />
                            {t.next_action} ({fmtDT(t.next_action_due)})
                          </span>
                        )}
                      </div>
                    </div>
                    <ArrowRight size={15} className="text-neutral-300 group-hover:text-emerald-500 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Prawa kolumna: Terminy + rozkład statusów */}
        <div className="xl:col-span-4 space-y-4">
          <div className={`${card} overflow-hidden`}>
            <div className="px-4 py-3 border-b border-neutral-100 dark:border-neutral-700/80 flex items-center justify-between">
              <h2 className="text-sm font-bold text-neutral-900 dark:text-white">Najbliższe terminy (7 dni)</h2>
              <span className="text-[11px] font-bold text-neutral-400">{data?.deadlines?.length ?? 0}</span>
            </div>
            {!data?.deadlines?.length ? (
              <Empty>Brak zbliżających się terminów</Empty>
            ) : (
              <ul className="max-h-[340px] overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-700/60">
                {data.deadlines.map((d, i) => (
                  <li key={i}>
                    <Link
                      to={`/warranty/tickets?open=1&selected=${d.ticket_id}`}
                      className="block px-4 py-2.5 hover:bg-neutral-50 dark:hover:bg-neutral-700/30 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200 truncate">{d.label}</span>
                        <span className={`text-[10px] font-bold shrink-0 px-1.5 py-0.5 rounded-full ${
                          d.overdue ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300' : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300'
                        }`}>
                          {relTime(d.due_at)}
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-400 mt-0.5">
                        <span className="font-mono">{d.ticket_number}</span> · {fmtDT(d.due_at)}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className={`${card} p-4`}>
            <h2 className="text-sm font-bold text-neutral-900 dark:text-white mb-3">Obciążenie wg statusu</h2>
            <div className="space-y-2">
              {Object.entries(data?.by_status || {}).map(([s, n]) => {
                const pct = Math.min(100, Math.round((Number(n) / totalByStatus) * 100));
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => go(`status=${encodeURIComponent(s)}`)}
                    className="w-full text-left group"
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <StatusBadge s={s} />
                      <span className="font-bold text-neutral-700 dark:text-neutral-200">{n}</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-neutral-100 dark:bg-neutral-700 overflow-hidden">
                      <div className="h-full bg-emerald-500/80 group-hover:bg-emerald-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {!!data?.warranty_ending?.length && (
            <div className={`${card} p-4`}>
              <h2 className="text-sm font-bold text-neutral-900 dark:text-white mb-2">Kończące się gwarancje (60 dni)</h2>
              <ul className="space-y-1.5">
                {data.warranty_ending.map((w) => (
                  <li key={w.id} className="text-xs flex justify-between gap-2">
                    <span className="truncate text-neutral-700 dark:text-neutral-200">{w.contract_number}{w.task_name ? ` · ${w.task_name}` : ''}</span>
                    <span className="font-semibold text-amber-600 shrink-0">{fmtD(w.eta_warranty_end)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default WarrantyPanelWorkspace;
