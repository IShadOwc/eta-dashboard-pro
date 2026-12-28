import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Plus, UserCheck, AlertTriangle, Mail, ArrowRight, CalendarClock,
  CheckCircle2, ShieldAlert, RefreshCw
} from 'lucide-react';
import useAuthStore from '../../store/authStore';
import {
  PriorityBadge, StatusBadge, Empty, card, btnGhost, fmtDT, relTime
} from './common';

const WarrantyPanelSimple = ({ data, loading, load, go, canWrite, onNewTicket, me, metaLoading }) => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const c = data?.counters;
  const firstName = (user?.full_name || user?.username || 'Użytkowniku').split(' ')[0];
  const urgentCount = (c?.overdue || 0) + (c?.critical || 0);
  const todayList = (data?.today || []).slice(0, 8);

  return (
    <div className="space-y-6">
      {/* Przyjazne powitanie */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-900 dark:text-white tracking-tight">
            Dzień dobry, {firstName}
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Wybierz, czym chcesz się teraz zająć — poniżej znajdziesz najważniejsze sprawy na dziś.
          </p>
        </div>
        <button type="button" onClick={load} disabled={loading} className={btnGhost}>
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Odśwież dane
        </button>
      </div>

      {!metaLoading && me && !me.role && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800/50 p-4 text-xs text-amber-800 dark:text-amber-300">
          Twoje konto nie ma jeszcze przypisanej roli w module Gwarancji — widzisz podgląd tylko do odczytu.
        </div>
      )}

      {/* 4 duże, zrozumiałe kafle "Co chcesz zrobić?" */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {canWrite ? (
          <button
            type="button"
            onClick={onNewTicket}
            className="text-left p-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm hover:shadow-md transition-all flex flex-col justify-between min-h-[132px]"
          >
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
              <Plus size={22} />
            </div>
            <div className="mt-4">
              <div className="text-base font-extrabold">Zgłoś nową sprawę</div>
              <div className="text-xs text-emerald-100 mt-0.5">Utwórz nowe zgłoszenie gwarancyjne</div>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => go('open=1')}
            className="text-left p-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm hover:shadow-md transition-all flex flex-col justify-between min-h-[132px]"
          >
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center font-extrabold text-lg">
              {c?.open ?? '-'}
            </div>
            <div className="mt-4">
              <div className="text-base font-extrabold">Wszystkie otwarte</div>
              <div className="text-xs text-emerald-100 mt-0.5">Przeglądaj aktywne zgłoszenia</div>
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => go('open=1&mine=1')}
          className="text-left p-5 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 hover:border-emerald-400 hover:shadow-md transition-all flex flex-col justify-between min-h-[132px]"
        >
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <UserCheck size={20} />
            </div>
            <span className="text-2xl font-extrabold text-blue-600 dark:text-blue-400">{c?.mine ?? '-'}</span>
          </div>
          <div className="mt-4">
            <div className="text-sm font-bold text-neutral-900 dark:text-white">Moje sprawy</div>
            <div className="text-xs text-neutral-500 mt-0.5">Przypisane bezpośrednio do Ciebie</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => go('overdue=1')}
          className={`text-left p-5 rounded-2xl border hover:shadow-md transition-all flex flex-col justify-between min-h-[132px] ${
            urgentCount > 0
              ? 'bg-red-50/70 dark:bg-red-950/20 border-red-200 dark:border-red-800/60 hover:border-red-400'
              : 'bg-white dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700 hover:border-emerald-400'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
              urgentCount > 0 ? 'bg-red-100 dark:bg-red-950/60 text-red-600' : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-500'
            }`}>
              <AlertTriangle size={20} />
            </div>
            <span className={`text-2xl font-extrabold ${urgentCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-neutral-700 dark:text-neutral-200'}`}>
              {c?.overdue ?? '-'}
            </span>
          </div>
          <div className="mt-4">
            <div className="text-sm font-bold text-neutral-900 dark:text-white">Pilne i po terminie</div>
            <div className="text-xs text-neutral-500 mt-0.5">
              {c?.critical ? `${c.critical} krytycznych (P1)` : 'Sprawy wymagające szybkiej reakcji'}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/warranty/inbox')}
          className="text-left p-5 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 hover:border-emerald-400 hover:shadow-md transition-all flex flex-col justify-between min-h-[132px]"
        >
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 flex items-center justify-center">
              <Mail size={20} />
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
              Poczta
            </span>
          </div>
          <div className="mt-4">
            <div className="text-sm font-bold text-neutral-900 dark:text-white">Skrzynka e-mail</div>
            <div className="text-xs text-neutral-500 mt-0.5">Nowe zgłoszenia i korespondencja</div>
          </div>
        </button>
      </div>

      {/* Spokojny układ 2-kolumnowy */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Najważniejsze sprawy na dziś jako przestronne karty */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-neutral-900 dark:text-white">
              Najważniejsze sprawy na dziś
            </h2>
            <Link to="/warranty/tickets?open=1" className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1">
              Wszystkie sprawy ({c?.open ?? 0}) <ArrowRight size={13} />
            </Link>
          </div>

          {loading && !data ? (
            <div className={`${card} p-8`}><Empty>Ładowanie spraw...</Empty></div>
          ) : !todayList.length ? (
            <div className={`${card} p-10 text-center flex flex-col items-center gap-2`}>
              <CheckCircle2 size={32} className="text-emerald-500" />
              <div className="text-sm font-bold text-neutral-800 dark:text-neutral-100">Wszystko pod kontrolą</div>
              <div className="text-xs text-neutral-500">Nie ma pilnych spraw wymagających działania dzisiaj.</div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {todayList.map((t) => (
                <Link
                  key={t.id}
                  to={`/warranty/tickets/${t.id}`}
                  className={`${card} block p-4 hover:border-emerald-400 dark:hover:border-emerald-600 hover:shadow-sm transition-all`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-neutral-900 dark:text-white truncate">
                        {t.title || 'Sprawa bez tytułu'}
                      </div>
                      <div className="text-xs text-neutral-500 mt-0.5 truncate">
                        <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{t.ticket_number}</span>
                        {t.location_text ? ` · ${t.location_text}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {t.overdue && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-600 text-white">
                          <ShieldAlert size={11} /> Po terminie
                        </span>
                      )}
                      <PriorityBadge p={t.priority} />
                    </div>
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-neutral-100 dark:border-neutral-700/60 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
                    <StatusBadge s={t.status} />
                    <span>Osoba prowadząca: <b className="text-neutral-700 dark:text-neutral-200">{t.owner || 'nieprzydzielona'}</b></span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Prawa kolumna: Terminy + szybki skrót */}
        <div className="lg:col-span-5 space-y-5">
          <div className={`${card} overflow-hidden`}>
            <div className="px-5 py-4 border-b border-neutral-100 dark:border-neutral-700/80 flex items-center gap-2">
              <CalendarClock size={17} className="text-emerald-600" />
              <h2 className="text-sm font-bold text-neutral-900 dark:text-white">Zbliżające się terminy (7 dni)</h2>
            </div>
            {!data?.deadlines?.length ? (
              <Empty>Brak zbliżających się terminów</Empty>
            ) : (
              <ul className="divide-y divide-neutral-100 dark:divide-neutral-700/60 max-h-[340px] overflow-y-auto">
                {data.deadlines.map((d, i) => (
                  <li key={i}>
                    <Link to={`/warranty/tickets/${d.ticket_id}`} className="block px-5 py-3 hover:bg-neutral-50 dark:hover:bg-neutral-700/30">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-neutral-800 dark:text-neutral-100 truncate">{d.label}</span>
                        <span className={`text-[11px] font-bold shrink-0 ${d.overdue ? 'text-red-600' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          {relTime(d.due_at)}
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-400 mt-0.5">
                        {d.ticket_number} · {fmtDT(d.due_at)}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className={`${card} p-5`}>
            <h2 className="text-sm font-bold text-neutral-900 dark:text-white mb-3">Szybki podgląd stanu spraw</h2>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <button type="button" onClick={() => go('open=1&owner_id=none')} className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 hover:bg-neutral-100 dark:hover:bg-neutral-700/60 text-left transition-colors">
                <div className="text-neutral-500">Bez właściciela</div>
                <div className="text-lg font-extrabold text-amber-600 mt-0.5">{c?.unassigned ?? '-'}</div>
              </button>
              <button type="button" onClick={() => go('open=1&flag=Oczekiwanie na producenta')} className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 hover:bg-neutral-100 dark:hover:bg-neutral-700/60 text-left transition-colors">
                <div className="text-neutral-500">U producenta</div>
                <div className="text-lg font-extrabold text-violet-600 mt-0.5">{c?.waiting_vendor ?? '-'}</div>
              </button>
              <button type="button" onClick={() => go('status=Do zamknięcia')} className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 hover:bg-neutral-100 dark:hover:bg-neutral-700/60 text-left transition-colors">
                <div className="text-neutral-500">Do zamknięcia</div>
                <div className="text-lg font-extrabold text-emerald-600 mt-0.5">{c?.to_close ?? '-'}</div>
              </button>
              <button type="button" onClick={() => go('open=1')} className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 hover:bg-neutral-100 dark:hover:bg-neutral-700/60 text-left transition-colors">
                <div className="text-neutral-500">Wszystkie otwarte</div>
                <div className="text-lg font-extrabold text-blue-600 mt-0.5">{c?.open ?? '-'}</div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default WarrantyPanelSimple;
