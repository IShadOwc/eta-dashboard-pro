import React from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  Plus,
  RefreshCw,
  ArrowRight,
  CheckCircle2,
  Clock,
  AlertTriangle,
  UserCheck,
  Wrench,
  MapPin,
  Inbox,
  ShieldCheck
} from 'lucide-react';
import { PriorityBadge, StatusBadge, fmtDT, relTime, Empty } from './common';

const WarrantyPanelGuided = ({ data, loading, load, go, canWrite, onNewTicket, me }) => {
  const c = data?.counters || {};
  const lists = data?.lists || {};

  const myName =
    (me?.user?.full_name && me.user.full_name.split(' ')[0]) ||
    me?.user?.username ||
    'Użytkowniku';

  // Wybór najważniejszej rekomendowanej sprawy na teraz
  const urgentList = [
    ...(lists.sla_breached || []),
    ...(lists.p1_open || []),
    ...(lists.unassigned || []),
    ...(lists.sla_risk || [])
  ];
  const topPriorityTicket = urgentList[0] || (lists.recent || [])[0] || null;

  const urgentCount = (c.sla_breached || 0) + (c.p1_open || 0) + (c.unassigned || 0);
  const inProgressCount = (c.open_total || 0);
  const waitingVendorCount = (c.waiting_vendor || 0) + (c.waiting_docs || 0);

  return (
    <div className="space-y-6 pb-8">
      {/* 1. Przyjazne powitanie + szybkie akcje */}
      <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-stone-200/90 dark:border-neutral-800 p-6 sm:p-8 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 text-xs font-bold">
            <Sparkles size={14} /> Asystent Smart Focus · Twój spokojny przegląd dnia
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-neutral-900 dark:text-white tracking-tight">
            Dzień dobry, {myName}!
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
            Zamiast kilkunastu tabel zebraliśmy dla Ciebie tylko to, co wymaga decyzji dzisiaj. Kliknij wybraną kartę lub przejdź od razu do najważniejszej sprawy.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl border border-stone-200 dark:border-neutral-700 bg-stone-50 hover:bg-stone-100 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-xs font-bold text-neutral-700 dark:text-neutral-200 transition-colors"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin text-teal-600' : ''} />
            Odśwież stan
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={onNewTicket}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white text-sm font-extrabold shadow-md shadow-teal-600/15 transition-all cursor-pointer"
            >
              <Plus size={18} /> Zgłoś nową sprawę
            </button>
          )}
        </div>
      </div>

      {/* 2. Asystent podpowiada: "Co warto zrobić w pierwszej kolejności?" */}
      {topPriorityTicket && (
        <div className="rounded-3xl bg-gradient-to-r from-teal-900 via-emerald-900 to-teal-950 text-white p-6 sm:p-7 shadow-lg border border-teal-700/40 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-teal-300">
              <Sparkles size={15} /> Rekomendowany pierwszy krok na teraz
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-sm font-extrabold px-2.5 py-1 rounded-xl bg-white/15 text-white">
                {topPriorityTicket.ticket_number}
              </span>
              <PriorityBadge p={topPriorityTicket.priority} />
              <StatusBadge s={topPriorityTicket.status} />
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-white truncate">
              {topPriorityTicket.title || topPriorityTicket.description || 'Zgłoszenie gwarancyjne'}
            </h2>
            <p className="text-xs text-teal-100/90 flex flex-wrap items-center gap-3">
              {topPriorityTicket.location_text && (
                <span className="inline-flex items-center gap-1">
                  <MapPin size={13} /> {topPriorityTicket.location_text}
                </span>
              )}
              {!topPriorityTicket.owner_id && (
                <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
                  • Brak przypisanego właściciela sprawy
                </span>
              )}
              {topPriorityTicket.next_deadline && (
                <span className="inline-flex items-center gap-1 text-teal-200">
                  • Termin: {topPriorityTicket.next_deadline.label} ({relTime(topPriorityTicket.next_deadline.due_at)})
                </span>
              )}
            </p>
          </div>

          <Link
            to={`/warranty/tickets/${topPriorityTicket.id}`}
            className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-white text-teal-950 hover:bg-teal-50 text-sm font-extrabold shadow-md shrink-0 transition-transform hover:-translate-y-0.5"
          >
            Otwórz i wykonaj kolejny krok <ArrowRight size={17} />
          </Link>
        </div>
      )}

      {/* 3. Trzy przejrzyste karty sytuacyjne (zamiast 8 gęstych liczników) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => go('open=1&overdue=1')}
          className="text-left rounded-3xl bg-white dark:bg-neutral-900 border-2 border-rose-200/80 dark:border-rose-900/50 hover:border-rose-400 p-6 shadow-xs transition-all group cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="w-11 h-11 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <AlertTriangle size={22} />
            </span>
            <span className="text-3xl font-black text-rose-600 dark:text-rose-400">{urgentCount}</span>
          </div>
          <h3 className="text-base font-extrabold text-neutral-900 dark:text-white mt-4 group-hover:text-rose-600 transition-colors">
            1. Pilne i wymagające uwagi
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 leading-relaxed">
            Przekroczone SLA ({c.sla_breached || 0}), awarie krytyczne P1 ({c.p1_open || 0}) oraz nowe sprawy bez właściciela ({c.unassigned || 0}).
          </p>
        </button>

        <button
          type="button"
          onClick={() => go('open=1')}
          className="text-left rounded-3xl bg-white dark:bg-neutral-900 border-2 border-teal-200/80 dark:border-teal-900/50 hover:border-teal-400 p-6 shadow-xs transition-all group cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="w-11 h-11 rounded-2xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 flex items-center justify-center">
              <Wrench size={22} />
            </span>
            <span className="text-3xl font-black text-teal-600 dark:text-teal-400">{inProgressCount}</span>
          </div>
          <h3 className="text-base font-extrabold text-neutral-900 dark:text-white mt-4 group-hover:text-teal-600 transition-colors">
            2. Wszystkie otwarte sprawy
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 leading-relaxed">
            Sprawy w trakcie diagnostyki, naprawy oraz gotowe do weryfikacji ({c.ready_to_close || 0} czeka na weryfikację).
          </p>
        </button>

        <button
          type="button"
          onClick={() => go('open=1&flag=Oczekiwanie%20na%20producenta')}
          className="text-left rounded-3xl bg-white dark:bg-neutral-900 border-2 border-amber-200/80 dark:border-amber-900/50 hover:border-amber-400 p-6 shadow-xs transition-all group cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Clock size={22} />
            </span>
            <span className="text-3xl font-black text-amber-600 dark:text-amber-400">{waitingVendorCount}</span>
          </div>
          <h3 className="text-base font-extrabold text-neutral-900 dark:text-white mt-4 group-hover:text-amber-600 transition-colors">
            3. Oczekujące na zewnętrzny ruch
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 leading-relaxed">
            Wstrzymane na odpowiedź producenta ({c.waiting_vendor || 0}) lub dosłanie dokumentacji ({c.waiting_docs || 0}).
          </p>
        </button>
      </div>

      {/* 4. Dwie przejrzyste kolumny: "Do podjęcia teraz" oraz "Ostatnio zgłoszone" */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Kolumna lewa */}
        <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-stone-200/90 dark:border-neutral-800 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
                <UserCheck size={18} className="text-teal-600" />
                Sprawy wymagające działania
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Sprawy bez właściciela lub z pilnym terminem umownym
              </p>
            </div>
            <Link
              to="/warranty/tickets?open=1"
              className="text-xs font-bold text-teal-600 hover:text-teal-700 inline-flex items-center gap-1"
            >
              Wszystkie <ArrowRight size={13} />
            </Link>
          </div>

          {urgentList.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 mx-auto flex items-center justify-center">
                <CheckCircle2 size={24} />
              </div>
              <div className="text-sm font-bold text-neutral-800 dark:text-neutral-200">
                Wszystko pod kontrolą!
              </div>
              <p className="text-xs text-neutral-400">
                Brak zaległych spraw i zgłoszeń bez właściciela.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {urgentList.slice(0, 6).map((t) => (
                <Link
                  key={t.id}
                  to={`/warranty/tickets/${t.id}`}
                  className="block p-4 rounded-2xl border border-stone-200/80 dark:border-neutral-800 hover:border-teal-400 dark:hover:border-teal-700 bg-stone-50/50 dark:bg-neutral-800/40 hover:bg-teal-50/30 transition-all group"
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-teal-700 dark:text-teal-400">
                        {t.ticket_number}
                      </span>
                      <PriorityBadge p={t.priority} />
                      <StatusBadge s={t.status} />
                    </div>
                    <span className="text-[11px] font-bold text-teal-600 group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-1">
                      Otwórz <ArrowRight size={12} />
                    </span>
                  </div>
                  <div className="text-sm font-bold text-neutral-900 dark:text-white line-clamp-1">
                    {t.title || t.description || 'Zgłoszenie gwarancyjne'}
                  </div>
                  <div className="text-xs text-neutral-500 mt-1 flex flex-wrap items-center justify-between gap-2">
                    <span>{t.location_text || 'Brak lokalizacji'}</span>
                    <span className="font-semibold text-amber-600 dark:text-amber-400">
                      {!t.owner_id ? 'Przypisz właściciela' : t.next_deadline ? `${t.next_deadline.label}: ${relTime(t.next_deadline.due_at)}` : 'Wymaga weryfikacji'}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Kolumna prawa */}
        <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-stone-200/90 dark:border-neutral-800 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
                <Inbox size={18} className="text-teal-600" />
                Ostatnio zarejestrowane zgłoszenia
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Najnowsze sprawy, które wpłynęły do systemu
              </p>
            </div>
            <Link
              to="/warranty/tickets"
              className="text-xs font-bold text-teal-600 hover:text-teal-700 inline-flex items-center gap-1"
            >
              Pełna lista <ArrowRight size={13} />
            </Link>
          </div>

          {!(lists.recent || []).length ? (
            <Empty>Brak ostatnich zgłoszeń</Empty>
          ) : (
            <div className="space-y-2.5">
              {(lists.recent || []).slice(0, 6).map((t) => (
                <Link
                  key={t.id}
                  to={`/warranty/tickets/${t.id}`}
                  className="block p-4 rounded-2xl border border-stone-200/80 dark:border-neutral-800 hover:border-teal-400 dark:hover:border-teal-700 bg-stone-50/50 dark:bg-neutral-800/40 hover:bg-teal-50/30 transition-all group"
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-neutral-800 dark:text-neutral-200">
                        {t.ticket_number}
                      </span>
                      <StatusBadge s={t.status} />
                    </div>
                    <span className="text-[11px] text-neutral-400">{fmtDT(t.received_at)}</span>
                  </div>
                  <div className="text-sm font-bold text-neutral-900 dark:text-white line-clamp-1">
                    {t.title || t.description || 'Zgłoszenie gwarancyjne'}
                  </div>
                  <div className="text-xs text-neutral-500 mt-1 flex items-center justify-between gap-2">
                    <span className="truncate">{t.location_text || '-'}</span>
                    <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 shrink-0">
                      {t.owner?.full_name || t.owner?.username || 'Nieprzypisane'}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default WarrantyPanelGuided;
