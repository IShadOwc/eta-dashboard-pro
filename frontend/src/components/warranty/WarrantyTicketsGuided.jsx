import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  X,
  ArrowRight,
  MapPin,
  User,
  Clock,
  CheckCircle2,
  Sparkles,
  Download
} from 'lucide-react';
import { PriorityBadge, StatusBadge, FlagChips, TimerPill, Empty, fmtDT } from './common';

// Pomocnicza funkcja obliczająca przybliżony postęp 7 kroków na liście
const estimateStepProgress = (t) => {
  if (!t) return { step: 1, label: 'Krok 1: Rejestracja' };
  if (t.status === 'Zamknięte') return { step: 7, label: 'Krok 7: Sprawa zamknięta' };
  if (t.status === 'Do zamknięcia') return { step: 7, label: 'Krok 7: Gotowe do zamknięcia' };
  if (t.status === 'Do weryfikacji') return { step: 6, label: 'Krok 6: Weryfikacja i protokół' };
  if (['W realizacji', 'W trakcie', 'Naprawa w toku'].includes(t.status)) return { step: 5, label: 'Krok 5: Realizacja naprawy' };
  if (t.liability && t.liability !== 'Nieustalona') return { step: 5, label: 'Krok 5: Realizacja naprawy' };
  if (t.confirmed_at) return { step: 4, label: 'Krok 4: Diagnostyka i odpowiedzialność' };
  if (t.owner_id) return { step: 3, label: 'Krok 3: Potwierdzenie przyjęcia' };
  return { step: 2, label: 'Krok 2: Przypisz właściciela i sprzęt' };
};

const WarrantyTicketsGuided = ({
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
  const [showAdvanced, setShowAdvanced] = useState(false);
  const list = Array.isArray(rows) ? rows : [];

  const quickChips = [
    {
      id: 'open',
      label: 'Tylko otwarte sprawy',
      active: params.get('open') === '1',
      onClick: () => setFilter('open', params.get('open') === '1' ? '' : '1')
    },
    {
      id: 'mine',
      label: 'Przypisane do mnie',
      active: params.get('mine') === '1',
      onClick: () => setFilter('mine', params.get('mine') === '1' ? '' : '1')
    },
    {
      id: 'overdue',
      label: 'Pilne / Po terminie SLA',
      active: params.get('overdue') === '1',
      onClick: () => setFilter('overdue', params.get('overdue') === '1' ? '' : '1')
    },
    {
      id: 'unassigned',
      label: 'Bez właściciela',
      active: params.get('owner_id') === 'none',
      onClick: () => setFilter('owner_id', params.get('owner_id') === 'none' ? '' : 'none')
    }
  ];

  return (
    <div className="space-y-5 pb-10">
      {/* 1. Nagłówek z przyjaznym podsumowaniem */}
      <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-stone-200/90 dark:border-neutral-800 p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-600 dark:text-teal-400 mb-1">
            <Sparkles size={14} /> Przejrzysty rejestr spraw
          </div>
          <h1 className="text-2xl font-extrabold text-neutral-900 dark:text-white tracking-tight">
            Wszystkie sprawy gwarancyjne ({list.length})
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            Każda sprawa pokazuje na jakim etapie z 7 kroków się znajduje i co należy w niej teraz zrobić.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl border border-stone-200 dark:border-neutral-700 bg-stone-50 hover:bg-stone-100 dark:bg-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-200 transition-colors"
          >
            <Download size={14} /> Eksport CSV
          </button>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl border border-stone-200 dark:border-neutral-700 bg-stone-50 hover:bg-stone-100 dark:bg-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-200 transition-colors"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin text-teal-600' : ''} /> Odśwież
          </button>
          {can('ticket_write') && (
            <button
              type="button"
              onClick={onNewTicket}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white text-xs font-extrabold shadow-sm cursor-pointer"
            >
              <Plus size={16} /> Zgłoś nową sprawę
            </button>
          )}
        </div>
      </div>

      {/* 2. Wyszukiwarka + 4 proste filtry + rozwijane dokładne filtry (Progressive Disclosure) */}
      <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-stone-200/90 dark:border-neutral-800 p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Szukaj po numerze sprawy, stacji, urządzeniu lub opisie usterki..."
              className="w-full pl-11 pr-10 py-3 rounded-2xl bg-stone-50 dark:bg-neutral-800 border border-stone-200 dark:border-neutral-700 text-sm text-neutral-900 dark:text-white focus:outline-hidden focus:border-teal-500 focus:bg-white dark:focus:bg-neutral-900 transition-all"
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-neutral-400 hover:text-neutral-700"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {quickChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={chip.onClick}
                className={`px-3.5 py-2.5 rounded-2xl text-xs font-bold border transition-all cursor-pointer ${
                  chip.active
                    ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                    : 'bg-stone-50 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 border-stone-200 dark:border-neutral-700 hover:border-teal-400'
                }`}
              >
                {chip.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl text-xs font-bold border transition-all cursor-pointer ${
                showAdvanced || activeCount > 0
                  ? 'border-teal-500 text-teal-700 dark:text-teal-300 bg-teal-50/70 dark:bg-teal-950/40'
                  : 'border-stone-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 bg-white dark:bg-neutral-800'
              }`}
            >
              <SlidersHorizontal size={14} />
              Dokładniejsze filtry {activeCount > 0 ? `(${activeCount})` : ''}
            </button>

            {activeCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setQ('');
                  setParams(new URLSearchParams(), { replace: true });
                }}
                className="inline-flex items-center gap-1 px-3 py-2.5 rounded-2xl text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
              >
                <X size={14} /> Wyczyść
              </button>
            )}
          </div>
        </div>

        {/* Szuflada z dodatkowymi filtrami — pokazuje się tylko gdy użytkownik jej potrzebuje */}
        {showAdvanced && (
          <div className="pt-4 border-t border-stone-200/80 dark:border-neutral-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-neutral-500 mb-1">Status sprawy</label>
              <select
                className="w-full px-3 py-2.5 rounded-xl bg-stone-50 dark:bg-neutral-800 border border-stone-200 dark:border-neutral-700 text-xs font-semibold"
                value={params.get('status') || ''}
                onChange={(e) => setFilter('status', e.target.value)}
              >
                <option value="">Wszystkie statusy</option>
                {(meta?.statuses || []).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-neutral-500 mb-1">Priorytet</label>
              <select
                className="w-full px-3 py-2.5 rounded-xl bg-stone-50 dark:bg-neutral-800 border border-stone-200 dark:border-neutral-700 text-xs font-semibold"
                value={params.get('priority') || ''}
                onChange={(e) => setFilter('priority', e.target.value)}
              >
                <option value="">Wszystkie priorytety</option>
                {(meta?.priorities || []).map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-neutral-500 mb-1">Właściciel sprawy</label>
              <select
                className="w-full px-3 py-2.5 rounded-xl bg-stone-50 dark:bg-neutral-800 border border-stone-200 dark:border-neutral-700 text-xs font-semibold"
                value={params.get('owner_id') || ''}
                onChange={(e) => setFilter('owner_id', e.target.value)}
              >
                <option value="">Wszyscy właściciele</option>
                <option value="none">— Bez właściciela —</option>
                {(meta?.users || []).map((u) => (
                  <option key={u.id} value={u.id}>{u.full_name || u.username}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-neutral-500 mb-1">Umowa</label>
              <select
                className="w-full px-3 py-2.5 rounded-xl bg-stone-50 dark:bg-neutral-800 border border-stone-200 dark:border-neutral-700 text-xs font-semibold"
                value={params.get('contract_id') || ''}
                onChange={(e) => setFilter('contract_id', e.target.value)}
              >
                <option value="">Wszystkie umowy</option>
                {(meta?.contracts || []).map((c) => (
                  <option key={c.id} value={c.id}>{c.contract_number} — {c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-neutral-500 mb-1">Producent / Dostawca</label>
              <select
                className="w-full px-3 py-2.5 rounded-xl bg-stone-50 dark:bg-neutral-800 border border-stone-200 dark:border-neutral-700 text-xs font-semibold"
                value={params.get('vendor_id') || ''}
                onChange={(e) => setFilter('vendor_id', e.target.value)}
              >
                <option value="">Wszyscy producenci</option>
                {(meta?.vendors || []).map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* 3. Czytelne karty spraw z paskiem postępu 7 kroków i podpowiedzią co dalej */}
      {loading ? (
        <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-stone-200 dark:border-neutral-800 p-12">
          <Empty>Wczytywanie spraw gwarancyjnych...</Empty>
        </div>
      ) : list.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-stone-200 dark:border-neutral-800 p-12">
          <Empty>Brak spraw spełniających wybrane kryteria.</Empty>
        </div>
      ) : (
        <div className="space-y-3">
          {list.map((t) => {
            const prog = estimateStepProgress(t);
            const isClosed = t.status === 'Zamknięte';
            return (
              <Link
                key={t.id}
                to={`/warranty/tickets/${t.id}`}
                className="block rounded-3xl bg-white dark:bg-neutral-900 border border-stone-200/90 dark:border-neutral-800 hover:border-teal-400 dark:hover:border-teal-600 p-5 sm:p-6 shadow-xs hover:shadow-md transition-all group"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Lewa część: numer, tytuł, lokalizacja */}
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold px-2.5 py-1 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200/60 dark:border-teal-800/60">
                        {t.ticket_number}
                      </span>
                      <PriorityBadge p={t.priority} />
                      <StatusBadge s={t.status} />
                      <TimerPill timer={t.next_deadline} />
                    </div>

                    <h3 className="text-base sm:text-lg font-extrabold text-neutral-900 dark:text-white group-hover:text-teal-700 dark:group-hover:text-teal-400 transition-colors">
                      {t.title || t.description || 'Zgłoszenie gwarancyjne'}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin size={13} className="text-neutral-400" />
                        <b className="text-neutral-700 dark:text-neutral-200">{t.location_text || 'Brak lokalizacji'}</b>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <User size={13} className="text-neutral-400" />
                        {t.owner?.full_name || t.owner?.username ? (
                          <span>Właściciel: <b className="text-neutral-700 dark:text-neutral-200">{t.owner.full_name || t.owner.username}</b></span>
                        ) : (
                          <span className="text-amber-600 font-bold">Brak przypisanego właściciela</span>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock size={13} className="text-neutral-400" />
                        Wpływ: {fmtDT(t.received_at)}
                      </span>
                    </div>

                    {(t.aux_flags || []).length > 0 && (
                      <div className="pt-1">
                        <FlagChips flags={t.aux_flags} />
                      </div>
                    )}
                  </div>

                  {/* Prawa część: Wizualny postęp 7 kroków + sugestia następnego kroku */}
                  <div className="lg:w-72 shrink-0 rounded-2xl bg-stone-50 dark:bg-neutral-800/70 border border-stone-200/70 dark:border-neutral-700/70 p-3.5 flex flex-col justify-between gap-2.5">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-neutral-500 dark:text-neutral-400">
                        Postęp obsługi
                      </span>
                      <span className={isClosed ? 'text-emerald-600' : 'text-teal-700 dark:text-teal-300'}>
                        Etap {prog.step} z 7
                      </span>
                    </div>

                    {/* 7 kropek postępu */}
                    <div className="grid grid-cols-7 gap-1">
                      {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                        <div
                          key={n}
                          className={`h-2 rounded-full transition-colors ${
                            n < prog.step || isClosed
                              ? 'bg-emerald-500'
                              : n === prog.step
                              ? 'bg-teal-600 ring-2 ring-teal-300 dark:ring-teal-800'
                              : 'bg-stone-200 dark:bg-neutral-700'
                          }`}
                        />
                      ))}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-xs font-extrabold text-neutral-800 dark:text-neutral-100 truncate">
                        {isClosed ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600">
                            <CheckCircle2 size={13} /> Zakończona
                          </span>
                        ) : (
                          prog.label
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-extrabold text-teal-600 dark:text-teal-400 shrink-0 group-hover:translate-x-0.5 transition-transform">
                        Otwórz <ArrowRight size={14} />
                      </span>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default WarrantyTicketsGuided;
