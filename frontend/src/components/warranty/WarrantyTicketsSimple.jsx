import React, { useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, Plus, RefreshCw, SlidersHorizontal, X, ShieldAlert,
  LayoutGrid, Columns3, List, MapPin, User, Clock
} from 'lucide-react';
import {
  PriorityBadge, StatusBadge, FlagChips, TimerPill, Empty, card,
  inputCls, btnPrimary, btnGhost, fmtDT
} from './common';

const WarrantyTicketsSimple = ({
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
  onNewTicket,
  activeCount
}) => {
  const navigate = useNavigate();
  const [view, setView] = useState('cards'); // 'cards' | 'kanban' | 'list'
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const list = Array.isArray(rows) ? rows : [];

  const kanbanColumns = useMemo(() => {
    const statusesFromMeta = Array.isArray(meta?.statuses) && meta.statuses.length
      ? meta.statuses
      : Array.from(new Set(list.map((t) => t.status).filter(Boolean)));
    const grouped = new Map();
    statusesFromMeta.forEach((s) => grouped.set(s, []));
    list.forEach((t) => {
      const s = t.status || 'Inne';
      if (!grouped.has(s)) grouped.set(s, []);
      grouped.get(s).push(t);
    });
    // Pokazuj kolumny które mają sprawy lub należą do głównych statusów otwartych
    return Array.from(grouped.entries()).filter(([status, items]) =>
      items.length > 0 || ['Nowe', 'W weryfikacji', 'W trakcie', 'Do zamknięcia'].includes(status)
    );
  }, [list, meta?.statuses]);

  return (
    <div className="space-y-5">
      {/* Prosty, ludzki nagłówek */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-900 dark:text-white tracking-tight">
            Sprawy gwarancyjne
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Znaleziono <b className="text-neutral-800 dark:text-neutral-100">{list.length}</b> spraw spełniających wybrane kryteria.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Przełącznik Karty / Kanban / Lista */}
          <div className="inline-flex rounded-xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 p-1 text-xs font-semibold">
            {[
              ['cards', 'Karty', LayoutGrid],
              ['kanban', 'Tablica', Columns3],
              ['list', 'Lista', List]
            ].map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setView(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
                  view === id
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700'
                }`}
              >
                <Icon size={14} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <button type="button" className={btnGhost} onClick={load} title="Odśwież">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>

          {can('ticket_write') && (
            <button type="button" className={btnPrimary} onClick={onNewTicket}>
              <Plus size={15} /> Zgłoś sprawę
            </button>
          )}
        </div>
      </div>

      {/* Prosty pasek 3 głównych filtrów — zaawansowane schowane domyślnie */}
      <div className={`${card} p-4 space-y-3`}>
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              className={`${inputCls} pl-10 py-2.5 text-sm`}
              placeholder="Wpisz numer sprawy, nazwę stacji, umowy lub urządzenia..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setFilter('open', params.get('open') === '1' ? '' : '1')}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-colors ${
                params.get('open') === '1'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-neutral-50 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100'
              }`}
            >
              Tylko otwarte
            </button>

            <button
              type="button"
              onClick={() => setFilter('mine', params.get('mine') === '1' ? '' : '1')}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-colors ${
                params.get('mine') === '1'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-neutral-50 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100'
              }`}
            >
              Moje sprawy
            </button>

            <button
              type="button"
              onClick={() => setFilter('overdue', params.get('overdue') === '1' ? '' : '1')}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-colors ${
                params.get('overdue') === '1'
                  ? 'bg-red-600 text-white border-red-600'
                  : 'bg-neutral-50 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100'
              }`}
            >
              Po terminie
            </button>

            <button
              type="button"
              onClick={() => setShowMoreFilters((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-colors ${
                showMoreFilters
                  ? 'border-emerald-500 text-emerald-700 dark:text-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/30'
                  : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700'
              }`}
            >
              <SlidersHorizontal size={14} />
              <span>Więcej filtrów</span>
            </button>
          </div>
        </div>

        {/* Dodatkowe filtry (ukryte dopóki użytkownik ich nie rozwinie) */}
        {showMoreFilters && meta && (
          <div className="pt-3 border-t border-neutral-100 dark:border-neutral-700/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <select className={inputCls} value={params.get('status') || ''} onChange={(e) => setFilter('status', e.target.value)}>
              <option value="">Status: dowolny</option>
              {(meta.statuses || []).map((s) => <option key={s}>{s}</option>)}
            </select>
            <select className={inputCls} value={params.get('priority') || ''} onChange={(e) => setFilter('priority', e.target.value)}>
              <option value="">Priorytet: dowolny</option>
              {Object.entries(meta.priorities || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select className={inputCls} value={params.get('owner_id') || ''} onChange={(e) => setFilter('owner_id', e.target.value)}>
              <option value="">Osoba prowadząca: dowolna</option>
              <option value="none">Nieprzydzielone</option>
              {(meta.users || []).map((u) => (
                <option key={u.id} value={u.id}>{u.full_name || u.username}</option>
              ))}
            </select>
            <select className={inputCls} value={params.get('contract_id') || ''} onChange={(e) => setFilter('contract_id', e.target.value)}>
              <option value="">Kontrakt: dowolny</option>
              {(meta.contracts || []).map((c) => <option key={c.id} value={c.id}>{c.contract_number}</option>)}
            </select>
          </div>
        )}

        {(activeCount > 0 || q) && (
          <button
            type="button"
            onClick={() => { setQ(''); setParams({}, { replace: true }); }}
            className="text-xs font-semibold text-neutral-500 hover:text-red-600 inline-flex items-center gap-1"
          >
            <X size={13} /> Wyczyść wszystkie filtry
          </button>
        )}
      </div>

      {/* Treść w wybranym widoku */}
      {loading ? (
        <div className={`${card} p-10`}><Empty>Ładowanie spraw...</Empty></div>
      ) : list.length === 0 ? (
        <div className={`${card} p-10`}><Empty>Brak spraw spełniających wybrane kryteria.</Empty></div>
      ) : view === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {list.map((t) => (
            <Link
              key={t.id}
              to={`/warranty/tickets/${t.id}`}
              className={`${card} p-5 hover:border-emerald-400 dark:hover:border-emerald-600 hover:shadow-md transition-all flex flex-col justify-between gap-3`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                      {t.ticket_number}
                    </span>
                    <StatusBadge s={t.status} />
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {t.overdue && t.is_open && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-600 text-white">
                        <ShieldAlert size={10} /> Po terminie
                      </span>
                    )}
                    <PriorityBadge p={t.priority} />
                  </div>
                </div>

                <h3 className="text-sm font-bold text-neutral-900 dark:text-white leading-snug line-clamp-2">
                  {t.title || t.description || 'Sprawa bez tytułu'}
                </h3>

                <div className="text-xs text-neutral-500 flex items-center gap-1.5 truncate">
                  <MapPin size={13} className="shrink-0 text-neutral-400" />
                  <span className="truncate">
                    {[t.location_text, t.contract?.contract_number].filter(Boolean).join(' · ') || 'Brak lokalizacji'}
                  </span>
                </div>

                {!!(t.aux_flags || []).length && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    <FlagChips flags={t.aux_flags} />
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-neutral-100 dark:border-neutral-700/60 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300 truncate">
                  <User size={13} className="text-neutral-400 shrink-0" />
                  <span className="truncate">
                    {t.owner ? (t.owner.full_name || t.owner.username) : <span className="text-amber-600 font-semibold">Nieprzydzielona</span>}
                  </span>
                </div>
                <div className="shrink-0">
                  {t.is_open ? <TimerPill t={t.next_deadline} /> : <span className="text-[11px] text-neutral-400">Zamknięte</span>}
                </div>
              </div>
            </Link>
          ))}
        </div>
      ) : view === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-3 items-start">
          {kanbanColumns.map(([statusName, items]) => (
            <div
              key={statusName}
              className="w-80 shrink-0 rounded-2xl bg-neutral-100/80 dark:bg-neutral-900/70 border border-neutral-200/80 dark:border-neutral-800 p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between px-1">
                <StatusBadge s={statusName} />
                <span className="text-xs font-bold text-neutral-500 bg-white dark:bg-neutral-800 px-2 py-0.5 rounded-full border border-neutral-200 dark:border-neutral-700">
                  {items.length}
                </span>
              </div>

              <div className="space-y-2 max-h-[68vh] overflow-y-auto pr-0.5">
                {items.length === 0 ? (
                  <div className="p-4 text-center text-[11px] text-neutral-400 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700">
                    Brak spraw
                  </div>
                ) : (
                  items.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => navigate(`/warranty/tickets/${t.id}`)}
                      className="w-full text-left p-3.5 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-200/80 dark:border-neutral-700 hover:border-emerald-400 shadow-2xs transition-all space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                          {t.ticket_number}
                        </span>
                        <div className="flex items-center gap-1">
                          {t.overdue && t.is_open && (
                            <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-red-600 text-white">SLA</span>
                          )}
                          <PriorityBadge p={t.priority} />
                        </div>
                      </div>
                      <div className="text-xs font-bold text-neutral-900 dark:text-white line-clamp-2">
                        {t.title || t.description || 'Bez tytułu'}
                      </div>
                      <div className="text-[11px] text-neutral-500 truncate">
                        {t.location_text || t.contract?.contract_number || '-'}
                      </div>
                      <div className="pt-2 border-t border-neutral-100 dark:border-neutral-700/60 flex items-center justify-between text-[11px] text-neutral-500">
                        <span className="truncate max-w-[140px]">
                          {t.owner ? (t.owner.full_name || t.owner.username) : <span className="text-amber-600">brak</span>}
                        </span>
                        <span className="text-[10px] text-neutral-400 shrink-0">{fmtDT(t.received_at)}</span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className={`${card} divide-y divide-neutral-100 dark:divide-neutral-700/60 overflow-hidden`}>
          {list.map((t) => (
            <Link
              key={t.id}
              to={`/warranty/tickets/${t.id}`}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-3.5 hover:bg-neutral-50 dark:hover:bg-neutral-700/30 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">{t.ticket_number}</span>
                  <PriorityBadge p={t.priority} />
                  <StatusBadge s={t.status} />
                  {t.overdue && t.is_open && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-red-600 text-white">
                      <Clock size={10} /> Po terminie
                    </span>
                  )}
                </div>
                <div className="text-sm font-semibold text-neutral-900 dark:text-white truncate mt-1">
                  {t.title || t.description || 'Bez tytułu'}
                </div>
                <div className="text-xs text-neutral-500 truncate">
                  {[t.location_text, t.contract?.contract_number].filter(Boolean).join(' · ')}
                </div>
              </div>
              <div className="flex sm:flex-col items-end justify-between gap-1 shrink-0 text-xs">
                <span className="text-neutral-600 dark:text-neutral-300 font-medium">
                  {t.owner ? (t.owner.full_name || t.owner.username) : <span className="text-amber-600">Nieprzydzielona</span>}
                </span>
                {t.is_open ? <TimerPill t={t.next_deadline} /> : <span className="text-[11px] text-neutral-400">Zamknięte</span>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};

export default WarrantyTicketsSimple;
