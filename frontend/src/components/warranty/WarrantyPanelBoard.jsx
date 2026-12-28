import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Siren, Flame, CalendarClock, ArrowRight, RefreshCw, Plus,
  ShieldAlert, Columns3, CheckCircle2, Factory
} from 'lucide-react';
import {
  PriorityBadge, StatusBadge, FlagChips, Empty, card, fmtDT, relTime
} from './common';

const WarrantyPanelBoard = ({ data, loading, load, go, canWrite, onNewTicket }) => {
  const c = data?.counters;
  const openCount = Number(c?.open || 0);
  const overdueCount = Number(c?.overdue || 0);
  const onTimePct = openCount > 0 ? Math.max(0, Math.round(((openCount - overdueCount) / openCount) * 100)) : 100;

  const { urgentItems, normalItems } = useMemo(() => {
    const today = data?.today || [];
    return {
      urgentItems: today.filter((t) => t.overdue || t.priority === 'P1'),
      normalItems: today.filter((t) => !t.overdue && t.priority !== 'P1')
    };
  }, [data?.today]);

  return (
    <div className="space-y-4">
      {/* Baner Centrum Dowodzenia + SLA Health */}
      <div className="rounded-2xl bg-gradient-to-r from-neutral-900 via-neutral-900 to-emerald-950 text-white p-5 border border-neutral-800 shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-400">
              Centrum Dowodzenia · ETA Gwarancje
            </div>
            <h1 className="text-xl font-extrabold mt-0.5">Przegląd operacyjny i SLA</h1>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold transition-colors"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Odśwież
            </button>
            <Link
              to="/warranty/tickets?open=1"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold transition-colors"
            >
              <Columns3 size={14} /> Otwórz Tablicę Kanban
            </Link>
            {canWrite && (
              <button
                type="button"
                onClick={onNewTicket}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-extrabold transition-colors"
              >
                <Plus size={15} /> Nowa sprawa
              </button>
            )}
          </div>
        </div>

        {/* Pasek wskaźników + pasek terminowości SLA */}
        <div className="mt-4 pt-4 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 items-center">
          <div className="col-span-2">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-neutral-300 font-semibold">Terminowość SLA otwartych spraw</span>
              <span className={`font-extrabold ${onTimePct >= 85 ? 'text-emerald-400' : onTimePct >= 65 ? 'text-amber-400' : 'text-red-400'}`}>
                {onTimePct}%
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${onTimePct >= 85 ? 'bg-emerald-400' : onTimePct >= 65 ? 'bg-amber-400' : 'bg-red-500'}`}
                style={{ width: `${onTimePct}%` }}
              />
            </div>
          </div>

          <button type="button" onClick={() => go('open=1')} className="text-left px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 transition-colors">
            <div className="text-[10px] text-neutral-400 uppercase font-bold">Otwarte</div>
            <div className="text-xl font-extrabold text-white">{c?.open ?? '-'}</div>
          </button>
          <button type="button" onClick={() => go('overdue=1')} className="text-left px-3 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 transition-colors">
            <div className="text-[10px] text-red-300 uppercase font-bold">Po terminie</div>
            <div className="text-xl font-extrabold text-red-400">{c?.overdue ?? '-'}</div>
          </button>
          <button type="button" onClick={() => go('open=1&owner_id=none')} className="text-left px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 transition-colors">
            <div className="text-[10px] text-neutral-400 uppercase font-bold">Bez właściciela</div>
            <div className="text-xl font-extrabold text-amber-400">{c?.unassigned ?? '-'}</div>
          </button>
          <button type="button" onClick={() => go('open=1&flag=Oczekiwanie na producenta')} className="text-left px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 transition-colors">
            <div className="text-[10px] text-neutral-400 uppercase font-bold flex items-center gap-1"><Factory size={10} /> Producent</div>
            <div className="text-xl font-extrabold text-violet-300">{c?.waiting_vendor ?? '-'}</div>
          </button>
        </div>
      </div>

      {/* 3 Kolumny operacyjne (Tablica dnia) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {/* Kolumna 1: Krytyczne i po terminie */}
        <div className="rounded-2xl bg-red-50/70 dark:bg-red-950/20 border border-red-200/80 dark:border-red-900/50 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-red-700 dark:text-red-400">
              <Siren size={15} /> Krytyczne i po terminie
            </div>
            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-600 text-white">{urgentItems.length}</span>
          </div>
          {loading && !data ? (
            <Empty>Ładowanie...</Empty>
          ) : urgentItems.length === 0 ? (
            <div className="p-6 text-center text-xs text-neutral-500 bg-white/80 dark:bg-neutral-900/60 rounded-xl flex flex-col items-center gap-1.5">
              <CheckCircle2 size={22} className="text-emerald-500" />
              Brak spraw krytycznych / po terminie
            </div>
          ) : (
            <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-0.5">
              {urgentItems.map((t) => (
                <Link
                  key={t.id}
                  to={`/warranty/tickets/${t.id}`}
                  className="block p-3.5 rounded-xl bg-white dark:bg-neutral-800 border border-red-200/70 dark:border-red-900/60 hover:border-red-400 shadow-2xs transition-all"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">{t.ticket_number}</span>
                    <div className="flex items-center gap-1">
                      {t.overdue && <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-red-600 text-white inline-flex items-center gap-0.5"><ShieldAlert size={9} /> SLA</span>}
                      <PriorityBadge p={t.priority} />
                    </div>
                  </div>
                  <div className="text-xs font-bold text-neutral-900 dark:text-white mt-1 line-clamp-2">{t.title || 'Bez tytułu'}</div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-neutral-500">
                    <StatusBadge s={t.status} />
                    <span className="truncate max-w-[120px]">{t.owner || 'brak'}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Kolumna 2: Do zrobienia dziś */}
        <div className="rounded-2xl bg-white dark:bg-neutral-900/80 border border-neutral-200 dark:border-neutral-800 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              <Flame size={15} /> Bieżąca kolejka dnia
            </div>
            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
              {normalItems.length}
            </span>
          </div>
          {loading && !data ? (
            <Empty>Ładowanie...</Empty>
          ) : normalItems.length === 0 ? (
            <div className="p-6 text-center text-xs text-neutral-400 rounded-xl border border-dashed border-neutral-200 dark:border-neutral-700">
              Brak pozostałych spraw na dziś
            </div>
          ) : (
            <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-0.5">
              {normalItems.map((t) => (
                <Link
                  key={t.id}
                  to={`/warranty/tickets/${t.id}`}
                  className="block p-3.5 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200/70 dark:border-neutral-700 hover:border-emerald-400 transition-all"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">{t.ticket_number}</span>
                    <PriorityBadge p={t.priority} />
                  </div>
                  <div className="text-xs font-bold text-neutral-900 dark:text-white mt-1 line-clamp-2">{t.title || 'Bez tytułu'}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1"><FlagChips flags={t.aux_flags} /></div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-neutral-500">
                    <StatusBadge s={t.status} />
                    <span className="truncate max-w-[120px]">{t.owner || 'brak'}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Kolumna 3: Oś terminów (7 dni) */}
        <div className="rounded-2xl bg-white dark:bg-neutral-900/80 border border-neutral-200 dark:border-neutral-800 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-amber-700 dark:text-amber-400">
              <CalendarClock size={15} /> Oś terminów (7 dni)
            </div>
            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
              {data?.deadlines?.length ?? 0}
            </span>
          </div>
          {!data?.deadlines?.length ? (
            <div className="p-6 text-center text-xs text-neutral-400 rounded-xl border border-dashed border-neutral-200 dark:border-neutral-700">
              Brak terminów w najbliższych 7 dniach
            </div>
          ) : (
            <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-0.5">
              {data.deadlines.map((d, i) => (
                <Link
                  key={i}
                  to={`/warranty/tickets/${d.ticket_id}`}
                  className="block p-3 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200/70 dark:border-neutral-700 hover:border-amber-400 transition-all"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-neutral-800 dark:text-neutral-100 truncate">{d.label}</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                      d.overdue ? 'bg-red-600 text-white' : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                    }`}>
                      {relTime(d.due_at)}
                    </span>
                  </div>
                  <div className="text-[11px] text-neutral-400 mt-1">
                    <span className="font-mono font-semibold text-neutral-600 dark:text-neutral-300">{d.ticket_number}</span> · {fmtDT(d.due_at)}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Pasek statusów na dole */}
      <div className={`${card} p-3 flex flex-wrap items-center justify-between gap-2`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 px-1">Statusy:</span>
          {Object.entries(data?.by_status || {}).map(([s, n]) => (
            <button
              key={s}
              type="button"
              onClick={() => go(`status=${encodeURIComponent(s)}`)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 hover:border-emerald-400 text-xs transition-colors"
            >
              <StatusBadge s={s} />
              <b className="text-neutral-800 dark:text-neutral-100">{n}</b>
            </button>
          ))}
        </div>
        <Link to="/warranty/tickets?open=1" className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 px-1">
          Przejdź do tablicy <ArrowRight size={13} />
        </Link>
      </div>
    </div>
  );
};

export default WarrantyPanelBoard;
