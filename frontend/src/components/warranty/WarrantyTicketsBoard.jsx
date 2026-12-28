import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Search, Plus, RefreshCw, X, ShieldAlert, ExternalLink,
  CheckCheck, UserCog, Flag, Lock, RotateCcw, Layers, Users, Flame,
  Pencil, Package, Gavel, Wrench, BellRing, Printer, CheckCircle2, Circle
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import {
  PriorityBadge, StatusBadge, FlagChips, TimerPill, Empty, card,
  inputCls, btnPrimary, btnGhost, fmtDT, errMsg
} from './common';
import {
  StatusModal, AssignModal, FlagsModal, LiabilityModal, CloseModal, ReopenModal,
  EditModal, LinkProductModal, PrintExportModal, RealizationModal, VerificationModal,
  ComponentSwapModal, NudgeModal
} from './TicketModals';
import { HistoryTab, TasksTab, TimersTab, AttachmentsTab, DraftsTab, AuditTab } from './TicketTabs';
import { normalizeTicketData, computeTicketWorkflow } from './ticketDetailHelpers';

const WarrantyTicketsBoard = ({
  rows,
  loading,
  load,
  params,
  setParams,
  setFilter,
  q,
  setQ,
  meta,
  me,
  can,
  onNewTicket,
  activeCount
}) => {
  const [groupBy, setGroupBy] = useState('status'); // 'status' | 'priority' | 'owner'
  const [drawerId, setDrawerId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [drawerTab, setDrawerTab] = useState('history');
  const [modal, setModal] = useState(null);

  const list = Array.isArray(rows) ? rows : [];

  const columns = useMemo(() => {
    const map = new Map();
    if (groupBy === 'status') {
      const statuses = Array.isArray(meta?.statuses) && meta.statuses.length
        ? meta.statuses
        : Array.from(new Set(list.map((t) => t.status).filter(Boolean)));
      statuses.forEach((s) => map.set(s, { id: s, title: s, items: [] }));
      list.forEach((t) => {
        const key = t.status || 'Inne';
        if (!map.has(key)) map.set(key, { id: key, title: key, items: [] });
        map.get(key).items.push(t);
      });
      return Array.from(map.values()).filter(
        (col) => col.items.length > 0 || ['Nowe', 'W weryfikacji', 'W trakcie', 'Do zamknięcia'].includes(col.id)
      );
    }

    if (groupBy === 'priority') {
      const order = ['P1', 'P2', 'P3', 'P4'];
      const labels = meta?.priorities || { P1: 'P1 · Krytyczny', P2: 'P2 · Wysoki', P3: 'P3 · Normalny', P4: 'P4 · Niski' };
      order.forEach((p) => map.set(p, { id: p, title: labels[p] || p, items: [] }));
      list.forEach((t) => {
        const key = t.priority || 'P3';
        if (!map.has(key)) map.set(key, { id: key, title: key, items: [] });
        map.get(key).items.push(t);
      });
      return Array.from(map.values());
    }

    // groupBy === 'owner'
    map.set('__none__', { id: '__none__', title: 'Nieprzydzielone', items: [] });
    list.forEach((t) => {
      const key = t.owner ? String(t.owner.id || t.owner.username) : '__none__';
      const title = t.owner ? (t.owner.full_name || t.owner.username) : 'Nieprzydzielone';
      if (!map.has(key)) map.set(key, { id: key, title, items: [] });
      map.get(key).items.push(t);
    });
    return Array.from(map.values()).filter((c) => c.items.length > 0 || c.id === '__none__');
  }, [list, groupBy, meta]);

  const loadDetail = useCallback(async (id) => {
    if (!id) { setDetail(null); return; }
    setDetailLoading(true);
    try {
      const res = await api.get(`/warranty/tickets/${id}`);
      setDetail(res.data);
    } catch (e) {
      toast.error(errMsg(e));
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDetail(drawerId);
  }, [drawerId, loadDetail]);

  const onModalDone = () => {
    setModal(null);
    load();
    loadDetail(drawerId);
  };

  const safeDetail = normalizeTicketData(detail);
  const workflow = computeTicketWorkflow(safeDetail, { setModal, setTab: setDrawerTab });

  const handleConfirmReceipt = async () => {
    if (!detail) return;
    try {
      await api.post(`/warranty/tickets/${detail.id}/confirm`, {});
      toast.success('Zarejestrowano potwierdzenie przyjęcia');
      onModalDone();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const isDetailOpen = detail && detail.status !== 'Zamknięte';
  const perms = me?.perms || {};

  return (
    <div className="space-y-3">
      {/* Pasek sterowania tablicą Kanban */}
      <div className={`${card} p-3 flex flex-wrap items-center justify-between gap-2.5`}>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-xl bg-neutral-100 dark:bg-neutral-900 p-1 text-xs font-bold">
            {[
              ['status', 'Wg statusu', Layers],
              ['priority', 'Wg priorytetu', Flame],
              ['owner', 'Wg właściciela', Users]
            ].map(([id, lbl, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setGroupBy(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
                  groupBy === id
                    ? 'bg-neutral-900 dark:bg-emerald-600 text-white shadow-2xs'
                    : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900'
                }`}
              >
                <Icon size={13} />
                <span>{lbl}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {[
              ['open', 'Otwarte', 'bg-emerald-600 text-white border-emerald-600'],
              ['mine', 'Moje', 'bg-blue-600 text-white border-blue-600'],
              ['overdue', 'Po terminie', 'bg-red-600 text-white border-red-600']
            ].map(([k, lbl, activeCls]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k, params.get(k) === '1' ? '' : '1')}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                  params.get(k) === '1'
                    ? activeCls
                    : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
          <div className="relative flex-1 sm:w-60">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              className={`${inputCls} pl-8 py-1.5`}
              placeholder="Filtruj karty na tablicy..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          {(activeCount > 0 || q) && (
            <button
              type="button"
              onClick={() => { setQ(''); setParams({}, { replace: true }); }}
              className="p-2 rounded-xl text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
              title="Wyczyść filtry"
            >
              <X size={15} />
            </button>
          )}
          <button type="button" className={`${btnGhost} py-1.5`} onClick={load} title="Odśwież">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
          {can('ticket_write') && (
            <button type="button" className={`${btnPrimary} py-1.5`} onClick={onNewTicket}>
              <Plus size={14} /> <span className="hidden sm:inline">Nowa</span>
            </button>
          )}
        </div>
      </div>

      {/* Pełnoszerokościowe kolumny Kanban */}
      {loading ? (
        <div className={`${card} p-12`}><Empty>Ładowanie tablicy...</Empty></div>
      ) : list.length === 0 ? (
        <div className={`${card} p-12`}><Empty>Brak zgłoszeń do wyświetlenia na tablicy.</Empty></div>
      ) : (
        <div className="flex gap-3.5 overflow-x-auto pb-4 items-start">
          {columns.map((col) => (
            <div
              key={col.id}
              className="w-80 shrink-0 rounded-2xl bg-white/80 dark:bg-neutral-900/80 border border-neutral-200/90 dark:border-neutral-800 p-3 space-y-2.5 shadow-2xs"
            >
              <div className="flex items-center justify-between px-1 pb-1.5 border-b border-neutral-100 dark:border-neutral-800">
                <div className="font-extrabold text-xs text-neutral-800 dark:text-neutral-100 truncate">
                  {groupBy === 'status' ? <StatusBadge s={col.title} /> : col.title}
                </div>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
                  {col.items.length}
                </span>
              </div>

              <div className="space-y-2 max-h-[calc(100vh-280px)] overflow-y-auto pr-0.5">
                {col.items.length === 0 ? (
                  <div className="p-4 text-center text-[11px] text-neutral-400 rounded-xl border border-dashed border-neutral-200 dark:border-neutral-700">
                    Pusto
                  </div>
                ) : (
                  col.items.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDrawerId(t.id)}
                      className={`w-full text-left p-3 rounded-xl border transition-all space-y-2 ${
                        String(drawerId) === String(t.id)
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-500 shadow-sm'
                          : 'bg-neutral-50/70 dark:bg-neutral-800/80 border-neutral-200/70 dark:border-neutral-700/80 hover:border-emerald-400 hover:bg-white dark:hover:bg-neutral-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                          {t.ticket_number}
                        </span>
                        <div className="flex items-center gap-1">
                          {t.overdue && t.is_open && (
                            <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-red-600 text-white inline-flex items-center gap-0.5">
                              <ShieldAlert size={9} /> SLA
                            </span>
                          )}
                          <PriorityBadge p={t.priority} />
                        </div>
                      </div>
                      <div className="text-xs font-bold text-neutral-900 dark:text-white line-clamp-2 leading-snug">
                        {t.title || t.description || 'Bez tytułu'}
                      </div>
                      <div className="text-[11px] text-neutral-500 truncate">
                        {[t.location_text, t.contract?.contract_number].filter(Boolean).join(' · ') || '-'}
                      </div>
                      {groupBy !== 'status' && (
                        <div><StatusBadge s={t.status} /></div>
                      )}
                      <div className="pt-2 border-t border-neutral-200/60 dark:border-neutral-700/60 flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-neutral-600 dark:text-neutral-300 truncate max-w-[130px]">
                          {t.owner ? (t.owner.full_name || t.owner.username) : <span className="text-amber-600 font-semibold">brak</span>}
                        </span>
                        <div className="shrink-0">
                          {t.is_open ? <TimerPill t={t.next_deadline} /> : <span className="text-[10px] text-neutral-400">zamknięte</span>}
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Wysuwany panel boczny (Slide-Over Drawer) nad tablicą */}
      {drawerId && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]" onClick={() => setDrawerId(null)}>
          <div
            className="w-full max-w-2xl bg-white dark:bg-neutral-900 h-full shadow-2xl border-l border-neutral-200 dark:border-neutral-800 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-sm font-extrabold text-emerald-700 dark:text-emerald-400">
                    {detail?.ticket_number || '...'}
                  </span>
                  {detail && <StatusBadge s={detail.status} />}
                  {detail && <PriorityBadge p={detail.priority} />}
                </div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-white mt-1">
                  {detail?.title || 'Ładowanie sprawy...'}
                </h2>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {detail && (
                  <Link to={`/warranty/tickets/${detail.id}`} className={`${btnPrimary} py-1.5 text-xs`}>
                    Pełna karta <ExternalLink size={12} />
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setDrawerId(null)}
                  className="p-2 rounded-xl text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {detailLoading && !detail ? (
              <div className="flex-1 flex items-center justify-center"><Empty>Ładowanie...</Empty></div>
            ) : !detail ? (
              <div className="flex-1 flex items-center justify-center"><Empty>Nie udało się wczytać sprawy</Empty></div>
            ) : (
              <>
                <div className="px-4 py-2.5 border-b border-neutral-100 dark:border-neutral-800 space-y-2 shrink-0 bg-neutral-50/70 dark:bg-neutral-950/40">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isDetailOpen && perms.ticket_write && !detail.confirmed_at && (
                      <button type="button" onClick={handleConfirmReceipt} className={`${btnPrimary} py-1.5 text-[11px]`}>
                        <CheckCheck size={13} /> Potwierdź
                      </button>
                    )}
                    {isDetailOpen && perms.ticket_write && (
                      <>
                        <button type="button" onClick={() => setModal('status')} className={`${btnGhost} py-1.5 text-[11px]`}>
                          <CheckCheck size={13} className="text-emerald-600" /> Status
                        </button>
                        {perms.ticket_manage && (
                          <button type="button" onClick={() => setModal('assign')} className={`${btnGhost} py-1.5 text-[11px]`}>
                            <UserCog size={13} className="text-blue-600" /> Przypisz
                          </button>
                        )}
                        <button type="button" onClick={() => setModal('flags')} className={`${btnGhost} py-1.5 text-[11px]`}>
                          <Flag size={13} className="text-amber-600" /> Flagi
                        </button>
                        <button type="button" onClick={() => setModal('edit')} className={`${btnGhost} py-1.5 text-[11px]`}>
                          <Pencil size={13} /> Edytuj
                        </button>
                        <button type="button" onClick={() => setModal('link_product')} className={`${btnGhost} py-1.5 text-[11px]`}>
                          <Package size={13} className="text-emerald-600" /> Produkt
                        </button>
                        {perms.liability_approve && (
                          <button type="button" onClick={() => setModal('liability')} className={`${btnGhost} py-1.5 text-[11px]`}>
                            <Gavel size={13} /> Odpow.
                          </button>
                        )}
                        <button type="button" onClick={() => setModal('realization')} className={`${btnGhost} py-1.5 text-[11px]`}>
                          <Wrench size={13} /> Realiz.
                        </button>
                        <button type="button" onClick={() => setModal('verification')} className={`${btnGhost} py-1.5 text-[11px]`}>
                          <CheckCircle2 size={13} className="text-blue-600" /> Weryf.
                        </button>
                        <button type="button" onClick={() => setModal('component_swap')} className={`${btnGhost} py-1.5 text-[11px]`}>
                          <Wrench size={13} className="text-orange-600" /> Wymiana
                        </button>
                        <button type="button" onClick={() => setModal('nudge')} className={`${btnGhost} py-1.5 text-[11px]`}>
                          <BellRing size={13} className="text-amber-600" /> Ponagl.
                        </button>
                        {perms.close && (
                          <button type="button" onClick={() => setModal('close')} className={`${btnGhost} py-1.5 text-[11px] text-emerald-700`}>
                            <Lock size={13} /> Zamknij ({workflow.checklistDoneCount}/7)
                          </button>
                        )}
                      </>
                    )}
                    {!isDetailOpen && perms.close && (
                      <button type="button" onClick={() => setModal('reopen')} className={`${btnGhost} py-1.5 text-[11px]`}>
                        <RotateCcw size={13} /> Wznów
                      </button>
                    )}
                    <button type="button" onClick={() => setModal('print_export')} className={`${btnGhost} py-1.5 text-[11px]`}>
                      <Printer size={13} /> Druk
                    </button>
                  </div>

                  <div className="grid grid-cols-7 gap-1">
                    {workflow.steps.map((st) => (
                      <button
                        key={st.num}
                        type="button"
                        onClick={isDetailOpen ? st.onAction : undefined}
                        title={`${st.title}: ${st.desc}`}
                        className={`px-1 py-1 rounded-lg border text-[10px] font-bold flex items-center justify-center gap-0.5 ${
                          st.done
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                            : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:border-emerald-400'
                        }`}
                      >
                        {st.done ? <CheckCircle2 size={10} className="text-emerald-600 shrink-0" /> : <Circle size={9} className="shrink-0" />}
                        <span className="truncate">{st.num}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-1 px-4 pt-2 border-b border-neutral-100 dark:border-neutral-800 shrink-0 overflow-x-auto">
                  {[
                    ['history', `Historia (${safeDetail.events.length})`],
                    ['tasks', `Zadania (${safeDetail.tasks.filter((x) => !x.done_at).length})`],
                    ['timers', `Terminy (${safeDetail.timers.filter((x) => ['running', 'breached'].includes(x.state)).length})`],
                    ['attachments', `Załączniki (${safeDetail.attachments.length})`],
                    ['drafts', `Pisma (${safeDetail.drafts.length})`],
                    ['audit', 'Audyt']
                  ].map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setDrawerTab(k)}
                      className={`px-3 py-2 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                        drawerTab === k
                          ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400'
                          : 'border-transparent text-neutral-500 hover:text-neutral-800'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  {detail && modal === 'status' && <StatusModal inline ticket={detail} meta={meta} me={me} onClose={() => setModal(null)} onDone={onModalDone} />}
                  {detail && modal === 'assign' && <AssignModal inline ticket={detail} meta={meta} onClose={() => setModal(null)} onDone={onModalDone} />}
                  {detail && modal === 'flags' && <FlagsModal inline ticket={detail} meta={meta} onClose={() => setModal(null)} onDone={onModalDone} />}
                  {detail && modal === 'liability' && <LiabilityModal inline ticket={detail} meta={meta} onClose={() => setModal(null)} onDone={onModalDone} />}
                  {detail && modal === 'realization' && <RealizationModal inline ticket={detail} onClose={() => setModal(null)} onDone={onModalDone} onNavigateTab={(k) => { setDrawerTab(k); setModal(null); }} />}
                  {detail && modal === 'verification' && <VerificationModal inline ticket={safeDetail} meta={meta} onClose={() => setModal(null)} onDone={onModalDone} onRefresh={() => loadDetail(drawerId)} onNavigateTab={(k) => { setDrawerTab(k); setModal(null); }} />}
                  {detail && modal === 'edit' && <EditModal inline ticket={detail} meta={meta} me={me} onClose={() => setModal(null)} onDone={onModalDone} />}
                  {detail && modal === 'link_product' && <LinkProductModal inline ticket={detail} onClose={() => setModal(null)} onDone={onModalDone} />}
                  {detail && modal === 'component_swap' && <ComponentSwapModal inline ticket={detail} onClose={() => setModal(null)} onDone={onModalDone} />}
                  {detail && modal === 'nudge' && <NudgeModal inline ticket={detail} onClose={() => setModal(null)} onDone={onModalDone} />}
                  {detail && modal === 'close' && (
                    <CloseModal
                      inline
                      ticket={detail}
                      onClose={() => setModal(null)}
                      onDone={onModalDone}
                      onNavigateTab={(tabKey) => { setDrawerTab(tabKey); setModal(null); }}
                      onOpenModal={(m) => setModal(m)}
                    />
                  )}
                  {detail && modal === 'reopen' && <ReopenModal inline ticket={detail} onClose={() => setModal(null)} onDone={onModalDone} />}

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800/70">
                      <div className="text-[10px] text-neutral-400 uppercase font-bold">Obiekt / Kontrakt</div>
                      <div className="font-semibold mt-0.5 truncate">{detail.location_text || '-'}</div>
                      <div className="text-[11px] text-neutral-500 truncate">{detail.contract?.contract_number || 'bez kontraktu'}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800/70">
                      <div className="text-[10px] text-neutral-400 uppercase font-bold">Właściciel / Wpływ</div>
                      <div className="font-semibold mt-0.5 truncate">{detail.owner?.full_name || detail.owner?.username || 'nieprzydzielona'}</div>
                      <div className="text-[11px] text-neutral-500">{fmtDT(detail.received_at)}</div>
                    </div>
                  </div>
                  <FlagChips flags={detail.flags || detail.aux_flags} />
                  {drawerTab === 'history' && <HistoryTab ticket={safeDetail} meta={meta} me={me} reload={() => loadDetail(drawerId)} />}
                  {drawerTab === 'tasks' && <TasksTab ticket={safeDetail} meta={meta} me={me} reload={() => loadDetail(drawerId)} />}
                  {drawerTab === 'timers' && <TimersTab ticket={safeDetail} meta={meta} me={me} reload={() => loadDetail(drawerId)} />}
                  {drawerTab === 'attachments' && <AttachmentsTab ticket={safeDetail} meta={meta} me={me} reload={() => loadDetail(drawerId)} />}
                  {drawerTab === 'drafts' && <DraftsTab ticket={safeDetail} meta={meta} me={me} reload={() => loadDetail(drawerId)} />}
                  {drawerTab === 'audit' && <AuditTab ticket={safeDetail} meta={meta} />}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {detail && modal === 'print_export' && <PrintExportModal ticket={safeDetail} meta={meta} onClose={() => setModal(null)} onDone={() => loadDetail(drawerId)} />}
    </div>
  );
};

export default WarrantyTicketsBoard;
