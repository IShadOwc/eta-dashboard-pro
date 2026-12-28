import React, { useState, useEffect, useCallback } from 'react';
import {
  Search, MessageSquare, UserCheck, Wrench, CheckCircle2, ExternalLink, Clock,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../../store/authStore';
import {
  QA_DEFECT_STATUSES, STATUS_BADGE, OPT_CLS, isClosedStatus, todayStr,
} from './qaHelpers';
import QaTicketThread from './QaTicketThread';

const fmtShort = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

/**
 * Widok split-screen "Tickety" w stylu Zapytania ofertowe –
 * wspólny dla zakładki Tickety w Testach QA oraz zakładki Tickety QA w Oprogramowaniu.
 */
const QaTicketsInbox = ({
  projectId = null,
  initialTicketId = null,
  canWrite = true,
  onTicketsChanged,
  onOpenInDefects,
  showProjectLink = false,
}) => {
  const { user } = useAuthStore();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(initialTicketId ? Number(initialTicketId) : null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('OPEN'); // OPEN | ALL | Do retestu | W naprawie | ...
  const [onlyMine, setOnlyMine] = useState(false);

  const [showRetestBox, setShowRetestBox] = useState(false);
  const [devNote, setDevNote] = useState('');

  const load = useCallback(async () => {
    try {
      const url = projectId ? `/tests/qa/tickets?project_id=${projectId}` : '/tests/qa/tickets';
      const res = await api.get(url);
      const list = res.data || [];
      setTickets(list);
      setSelectedId((prev) => {
        if (initialTicketId && list.some((t) => t.id === Number(initialTicketId))) return Number(initialTicketId);
        if (prev && list.some((t) => t.id === prev)) return prev;
        const firstOpen = list.find((t) => !isClosedStatus(t.status));
        return (firstOpen || list[0])?.id || null;
      });
    } catch {
      toast.error('Błąd pobierania ticketów QA');
    } finally {
      setLoading(false);
    }
  }, [projectId, initialTicketId]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  useEffect(() => {
    if (initialTicketId) setSelectedId(Number(initialTicketId));
  }, [initialTicketId]);

  const myNames = [user?.full_name, user?.username].filter(Boolean).map((s) => s.toLowerCase());
  const isMine = (t) => myNames.some((n) => String(t.assignee || '').toLowerCase().includes(n));

  const filtered = tickets.filter((t) => {
    if (onlyMine && !isMine(t)) return false;
    if (statusFilter === 'OPEN' && isClosedStatus(t.status)) return false;
    else if (statusFilter !== 'ALL' && statusFilter !== 'OPEN' && t.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (q) {
      const hay = `#${t.defect_number} ${t.test_case} ${t.qa_project_name} ${t.description} ${t.assignee} ${t.last_comment_preview}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const active = tickets.find((t) => t.id === selectedId) || null;

  const updateStatus = async (ticket, nextStatus) => {
    if (!canWrite) return;
    const payload = { status: nextStatus };
    if (isClosedStatus(nextStatus)) payload.closed_date = ticket.closed_date || todayStr();
    else payload.closed_date = null;
    try {
      await api.put(`/tests/qa/defects/${ticket.id}`, payload);
      toast.success(`Ticket #${ticket.defect_number}: ${nextStatus}`);
      await load();
      onTicketsChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd zmiany statusu');
    }
  };

  const submitRetest = async () => {
    if (!active) return;
    try {
      await api.post(`/tests/qa/defects/${active.id}/mark-retest`, { dev_note: devNote });
      toast.success(`Ticket #${active.defect_number} oznaczony jako Do retestu`);
      setShowRetestBox(false);
      setDevNote('');
      await load();
      onTicketsChanged?.();
    } catch {
      toast.error('Błąd zapisu');
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-[#202022] rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12 h-[calc(100vh-230px)] min-h-[560px]">
      {/* LEFT PANE: TICKET LIST */}
      <div className="lg:col-span-4 xl:col-span-4 min-h-0 h-full border-b lg:border-b-0 lg:border-r border-neutral-200 dark:border-neutral-800 flex flex-col overflow-hidden bg-neutral-50/60 dark:bg-[#1a1a1d]">
        <div className="p-3 border-b border-neutral-200 dark:border-neutral-800 space-y-2">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Szukaj ticketu, #ID, przypadku..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-white dark:bg-[#242428] border border-neutral-200 dark:border-neutral-700 focus:border-orange-500 outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOnlyMine(!onlyMine)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg border transition-colors ${
                onlyMine
                  ? 'bg-orange-500 text-white border-orange-500'
                  : 'bg-white dark:bg-[#242428] text-neutral-600 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700'
              }`}
            >
              <UserCheck size={12} /> Moje
            </button>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="flex-1 px-2 py-1 text-[11px] font-medium rounded-lg bg-white dark:bg-[#242428] border border-neutral-200 dark:border-neutral-700"
            >
              <option value="OPEN" className={OPT_CLS}>Otwarte ({tickets.filter((t) => !isClosedStatus(t.status)).length})</option>
              <option value="ALL" className={OPT_CLS}>Wszystkie ({tickets.length})</option>
              {QA_DEFECT_STATUSES.map((st) => (
                <option key={st} value={st} className={OPT_CLS}>{st}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-neutral-200/70 dark:divide-neutral-800">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-neutral-400">
              Brak ticketów spełniających kryteria.
            </div>
          ) : filtered.map((t) => {
            const isSel = t.id === selectedId;
            const closed = isClosedStatus(t.status);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => { setSelectedId(t.id); setShowRetestBox(false); }}
                className={`w-full text-left p-3 transition-colors border-l-[3px] ${
                  isSel
                    ? 'bg-orange-50/90 dark:bg-orange-950/30 border-l-orange-500'
                    : closed
                      ? 'opacity-65 hover:opacity-100 border-l-transparent hover:bg-white dark:hover:bg-[#242428]'
                      : 'border-l-transparent hover:bg-white dark:hover:bg-[#242428]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs font-bold text-neutral-900 dark:text-white">#{t.defect_number}</span>
                    <span className="px-1.5 py-0.2 text-[10px] font-mono font-bold rounded bg-neutral-200/80 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200">
                      {t.test_case}
                    </span>
                    {t.target_plc && (
                      <span className="px-1.5 py-0.2 text-[10px] font-semibold rounded bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300">
                        {t.target_plc}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-neutral-400 tabular-nums shrink-0">{fmtShort(t.last_comment_at)}</span>
                </div>

                <div className="text-xs text-neutral-800 dark:text-neutral-200 line-clamp-2 leading-snug mb-1.5">
                  {t.description}
                </div>

                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className={`px-1.5 py-0.2 rounded-full font-semibold border ${STATUS_BADGE[t.status] || ''}`}>
                    {t.status}
                  </span>
                  <div className="flex items-center gap-2 text-neutral-400 truncate">
                    {!projectId && t.qa_project_name && <span className="truncate max-w-[110px]">{t.qa_project_name}</span>}
                    <span className="inline-flex items-center gap-0.5 font-semibold text-neutral-500 dark:text-neutral-300">
                      <MessageSquare size={10} /> {t.comment_count || 0}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* RIGHT PANE: TICKET DETAILS + CONVERSATION */}
      <div className="lg:col-span-8 xl:col-span-8 min-h-0 h-full flex flex-col overflow-hidden">
        {!active ? (
          <div className="flex-1 flex flex-col items-center justify-center text-neutral-400 text-xs p-8 gap-2">
            <MessageSquare size={32} className="opacity-40" />
            <span>Wybierz ticket z listy po lewej, aby otworzyć konwersację.</span>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* Ticket Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-800">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-neutral-900 dark:text-white">
                    Ticket #{active.defect_number}
                  </span>
                  <span className="px-2 py-0.5 text-xs font-mono font-bold rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700">
                    {active.test_case}
                  </span>
                  <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    {active.defect_type} • {active.qa_project_name}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-500 dark:text-neutral-400">
                  <span>Przypisano: <strong className="text-neutral-800 dark:text-neutral-200">{active.assignee || 'Nieprzypisano'}</strong></span>
                  <span>Wykryto: <strong>{active.det_a_num ? `A v${active.det_a_num}` : '—'} / {active.det_b_num ? `B v${active.det_b_num}` : '—'}</strong> ({active.reported_date || '—'})</span>
                  <span className="inline-flex items-center gap-1"><Clock size={11} /> {fmtShort(active.updatedAt)}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canWrite ? (
                  <select
                    value={active.status}
                    onChange={(e) => updateStatus(active, e.target.value)}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border outline-none cursor-pointer ${STATUS_BADGE[active.status] || ''}`}
                  >
                    {QA_DEFECT_STATUSES.map((st) => (
                      <option key={st} value={st} className={OPT_CLS}>{st}</option>
                    ))}
                  </select>
                ) : (
                  <span className={`px-2.5 py-1 text-xs font-semibold rounded-lg border ${STATUS_BADGE[active.status] || ''}`}>
                    {active.status}
                  </span>
                )}
                {onOpenInDefects && (
                  <button
                    type="button"
                    onClick={() => onOpenInDefects(active.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-orange-50 dark:hover:bg-orange-950/40 text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700"
                  >
                    <ExternalLink size={12} /> Pełna edycja
                  </button>
                )}
                {showProjectLink && (
                  <Link
                    to={`/tests?tab=tickets&ticketId=${active.id}&projectId=${active.qa_project_id}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:text-orange-500 text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700"
                  >
                    <ExternalLink size={12} /> Otwórz w Testach
                  </Link>
                )}
              </div>
            </div>

            {/* Quick workflow buttons */}
            {canWrite && !isClosedStatus(active.status) && (
              <div className="flex flex-wrap items-center gap-2">
                {active.status !== 'W naprawie' && active.status !== 'Do retestu' && (
                  <button
                    type="button"
                    onClick={() => updateStatus(active, 'W naprawie')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-orange-50 text-orange-700 border border-orange-200 hover:bg-orange-100 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800"
                  >
                    <Wrench size={13} /> Rozpocznij naprawę
                  </button>
                )}
                {active.status !== 'Do retestu' && (
                  <button
                    type="button"
                    onClick={() => { setShowRetestBox(!showRetestBox); setDevNote(active.dev_note || ''); }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-orange-500 hover:bg-orange-600 text-white shadow-sm"
                  >
                    <CheckCircle2 size={13} /> Oznacz jako naprawione (Do retestu)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => updateStatus(active, 'Zamknięty')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white"
                >
                  <CheckCircle2 size={13} /> Zamknij ticket
                </button>
              </div>
            )}

            {showRetestBox && (
              <div className="p-3 rounded-xl bg-orange-50/50 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-800/60 flex flex-wrap gap-2">
                <input
                  type="text"
                  value={devNote}
                  onChange={(e) => setDevNote(e.target.value)}
                  placeholder="Co zostało poprawione / w jakiej wersji PLC..."
                  className="flex-1 min-w-[220px] px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-[#1a1a1d] border border-neutral-300 dark:border-neutral-700"
                />
                <button type="button" onClick={submitRetest} className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white">
                  Wyślij do retestu
                </button>
                <button type="button" onClick={() => setShowRetestBox(false)} className="px-2 py-1.5 text-xs text-neutral-500">
                  Anuluj
                </button>
              </div>
            )}

            {/* Description & notes */}
            <div className="p-4 rounded-xl bg-neutral-50 dark:bg-[#1a1a1d] border border-neutral-200 dark:border-neutral-800 space-y-2">
              <div className="text-[11px] font-semibold uppercase text-neutral-400">Opis zgłoszenia</div>
              <div className="text-sm text-neutral-900 dark:text-neutral-100 whitespace-pre-line leading-relaxed">
                {active.description}
              </div>
              {active.comment && (
                <div className="px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200">
                  <strong>Uwaga testera:</strong> {active.comment}
                </div>
              )}
              {active.dev_note && (
                <div className="px-3 py-2 rounded-lg bg-violet-50 dark:bg-violet-950/30 border border-violet-200/80 dark:border-violet-800/60 text-xs text-violet-900 dark:text-violet-200">
                  <strong>Notatka z naprawy:</strong> {active.dev_note}
                </div>
              )}
            </div>

            {/* Live Conversation Thread */}
            <QaTicketThread
              defectId={active.id}
              canWrite={canWrite}
              onChanged={() => { load(); onTicketsChanged?.(); }}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default QaTicketsInbox;
