import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, Plus, RefreshCw, Download, SlidersHorizontal, X, ShieldAlert,
  ExternalLink, CheckCheck, UserCog, Flag, Lock, RotateCcw, Pencil,
  MapPin, Building2, FileText, User, Inbox, Package, Gavel, Wrench,
  BellRing, Printer, CheckCircle2, Circle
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

const WarrantyTicketsWorkspace = ({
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
  exportCsv,
  onNewTicket,
  activeCount
}) => {
  const navigate = useNavigate();
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [selectedId, setSelectedId] = useState(() => params.get('selected') || null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState('history');
  const [modal, setModal] = useState(null);

  // Automatyczny wybór pierwszej sprawy na desktopie, jeśli żadna nie jest wybrana
  useEffect(() => {
    const paramSel = params.get('selected');
    if (paramSel && String(paramSel) !== String(selectedId)) {
      setSelectedId(paramSel);
      return;
    }
    if (!selectedId && Array.isArray(rows) && rows.length > 0 && window.innerWidth >= 1024) {
      setSelectedId(String(rows[0].id));
    }
  }, [rows, params, selectedId]);

  const loadDetail = useCallback(async (id) => {
    if (!id) {
      setDetail(null);
      return;
    }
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
    loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  const handleSelect = (id) => {
    setSelectedId(String(id));
    const next = new URLSearchParams(params);
    next.set('selected', String(id));
    setParams(next, { replace: true });
  };

  const applyQueuePreset = (preset) => {
    const next = new URLSearchParams();
    if (q) next.set('q', q);
    if (preset === 'open') next.set('open', '1');
    if (preset === 'mine') { next.set('open', '1'); next.set('mine', '1'); }
    if (preset === 'unassigned') { next.set('open', '1'); next.set('owner_id', 'none'); }
    if (preset === 'overdue') { next.set('overdue', '1'); }
    if (preset === 'p1') { next.set('open', '1'); next.set('priority', 'P1'); }
    setParams(next, { replace: true });
  };

  const currentPreset = (() => {
    if (params.get('overdue') === '1') return 'overdue';
    if (params.get('priority') === 'P1') return 'p1';
    if (params.get('owner_id') === 'none') return 'unassigned';
    if (params.get('mine') === '1') return 'mine';
    if (params.get('open') === '1') return 'open';
    return 'all';
  })();

  const onModalDone = () => {
    setModal(null);
    load();
    loadDetail(selectedId);
  };

  const safeDetail = normalizeTicketData(detail);
  const workflow = computeTicketWorkflow(safeDetail, { setModal, setTab: setDetailTab });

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
      {/* Pasek narzędzi i szybkich kolejek */}
      <div className={`${card} p-3 space-y-2.5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Szybkie kolejki */}
          <div className="flex items-center gap-1 flex-wrap">
            {[
              ['open', 'Otwarte'],
              ['mine', 'Moje'],
              ['unassigned', 'Nieprzydzielone'],
              ['overdue', 'Po terminie'],
              ['p1', 'Krytyczne P1'],
              ['all', 'Wszystkie']
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => applyQueuePreset(id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  currentPreset === id
                    ? id === 'overdue' || id === 'p1'
                      ? 'bg-red-600 text-white'
                      : 'bg-emerald-600 text-white'
                    : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-neutral-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Wyszukiwarka + akcje */}
          <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
            <div className="relative flex-1 sm:w-64">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                className={`${inputCls} pl-8 py-1.5`}
                placeholder="Szukaj nr GW, obiekt, umowa..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className={`${btnGhost} py-1.5 ${showAdvanced ? 'border-emerald-500 text-emerald-600' : ''}`}
              title="Filtry zaawansowane"
            >
              <SlidersHorizontal size={14} />
              <span className="hidden md:inline">Filtry</span>
              {activeCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                  {activeCount}
                </span>
              )}
            </button>
            <button type="button" className={`${btnGhost} py-1.5`} onClick={exportCsv} title="Eksport CSV">
              <Download size={14} />
            </button>
            <button type="button" className={`${btnGhost} py-1.5`} onClick={load} title="Odśwież">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
            {can('ticket_write') && (
              <button type="button" className={`${btnPrimary} py-1.5`} onClick={onNewTicket}>
                <Plus size={14} /> <span className="hidden sm:inline">Nowe</span>
              </button>
            )}
          </div>
        </div>

        {/* Zwinięty panel filtrów zaawansowanych */}
        {showAdvanced && meta && (
          <div className="pt-2.5 border-t border-neutral-100 dark:border-neutral-700/80 grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-2">
            <select className={inputCls} value={params.get('status') || ''} onChange={(e) => setFilter('status', e.target.value)}>
              <option value="">Status: wszystkie</option>
              {(meta.statuses || []).map((s) => <option key={s}>{s}</option>)}
            </select>
            <select className={inputCls} value={params.get('priority') || ''} onChange={(e) => setFilter('priority', e.target.value)}>
              <option value="">Priorytet: wszystkie</option>
              {Object.entries(meta.priorities || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select className={inputCls} value={params.get('contract_id') || ''} onChange={(e) => setFilter('contract_id', e.target.value)}>
              <option value="">Kontrakt: wszystkie</option>
              {(meta.contracts || []).map((c) => <option key={c.id} value={c.id}>{c.contract_number}</option>)}
            </select>
            <select className={inputCls} value={params.get('vendor_id') || ''} onChange={(e) => setFilter('vendor_id', e.target.value)}>
              <option value="">Producent: wszyscy</option>
              {(meta.vendors || []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
            <select className={inputCls} value={params.get('owner_id') || ''} onChange={(e) => setFilter('owner_id', e.target.value)}>
              <option value="">Właściciel: wszyscy</option>
              <option value="none">- nieprzydzielone -</option>
              {(meta.users || []).map((u) => (
                <option key={u.id} value={u.id}>{u.full_name || u.username}</option>
              ))}
            </select>
            <select className={inputCls} value={params.get('flag') || ''} onChange={(e) => setFilter('flag', e.target.value)}>
              <option value="">Status pomocniczy: dowolny</option>
              {(meta.aux_flags || []).map((f) => <option key={f}>{f}</option>)}
            </select>
            <input className={inputCls} placeholder="Jednostka" value={params.get('unit') || ''} onChange={(e) => setFilter('unit', e.target.value)} />
            <input className={inputCls} placeholder="Linia / LK" value={params.get('line') || ''} onChange={(e) => setFilter('line', e.target.value)} />
            <input className={inputCls} placeholder="Kilometraż" value={params.get('km') || ''} onChange={(e) => setFilter('km', e.target.value)} />
            <input className={inputCls} placeholder="Stacja / Zabudowa" value={params.get('location') || ''} onChange={(e) => setFilter('location', e.target.value)} />
            <input type="date" title="Wpływ od" className={inputCls} value={params.get('date_from') || ''} onChange={(e) => setFilter('date_from', e.target.value)} />
            <div className="flex items-center gap-2">
              <input type="date" title="Wpływ do" className={inputCls} value={params.get('date_to') || ''} onChange={(e) => setFilter('date_to', e.target.value)} />
              {(activeCount > 0 || q) && (
                <button
                  type="button"
                  onClick={() => { setQ(''); setParams({}, { replace: true }); }}
                  className="p-2 rounded-xl text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                  title="Wyczyść filtry"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Główny układ Split-View (Lista po lewej + Podgląd i obsługa po prawej) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 lg:h-[calc(100vh-170px)] min-h-[540px]">
        {/* Lewa kolumna: Kolejka spraw */}
        <div className={`${card} lg:col-span-5 xl:col-span-4 flex flex-col overflow-hidden`}>
          <div className="px-3.5 py-2.5 border-b border-neutral-100 dark:border-neutral-700/80 flex items-center justify-between text-xs text-neutral-500 shrink-0">
            <span>Zgłoszeń w kolejce: <b className="text-neutral-900 dark:text-white">{Array.isArray(rows) ? rows.length : 0}</b></span>
            <span className="text-[11px] text-neutral-400">Kliknij sprawę, aby obsłużyć →</span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-700/60">
            {loading ? (
              <Empty>Ładowanie kolejki...</Empty>
            ) : !Array.isArray(rows) || rows.length === 0 ? (
              <Empty>Brak zgłoszeń dla wybranych filtrów</Empty>
            ) : (
              rows.map((t) => {
                const isSelected = String(t.id) === String(selectedId);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelect(t.id)}
                    onDoubleClick={() => navigate(`/warranty/tickets/${t.id}`)}
                    className={`w-full text-left px-3.5 py-3 transition-colors border-l-3 ${
                      isSelected
                        ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-l-emerald-500'
                        : 'border-l-transparent hover:bg-neutral-50 dark:hover:bg-neutral-800/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                          {t.ticket_number}
                        </span>
                        <PriorityBadge p={t.priority} />
                        {t.overdue && t.is_open && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-red-600 text-white">
                            <ShieldAlert size={9} /> SLA
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-neutral-400 shrink-0">{fmtDT(t.received_at)}</span>
                    </div>

                    <div className="text-xs font-bold text-neutral-900 dark:text-white mt-1 truncate">
                      {t.title || t.description || 'Bez tytułu'}
                    </div>
                    <div className="text-[11px] text-neutral-500 truncate mt-0.5">
                      {[t.location_text, t.contract?.contract_number].filter(Boolean).join(' · ') || 'Brak lokalizacji'}
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <StatusBadge s={t.status} />
                      <span className="text-[11px] text-neutral-500 truncate max-w-[140px]">
                        {t.owner ? (t.owner.full_name || t.owner.username) : <span className="text-amber-600 font-semibold">bez właściciela</span>}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Prawa kolumna: Podgląd na żywo i szybkie akcje */}
        <div className={`${card} lg:col-span-7 xl:col-span-8 flex flex-col overflow-hidden`}>
          {!selectedId ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-neutral-400 gap-2">
              <Inbox size={36} className="opacity-40" />
              <div className="text-sm font-bold text-neutral-600 dark:text-neutral-300">Wybierz zgłoszenie z listy po lewej</div>
              <div className="text-xs max-w-sm">Podgląd szczegółów, historii, zadań oraz szybkie akcje pojawią się tutaj bez przeładowywania całej strony.</div>
            </div>
          ) : detailLoading && !detail ? (
            <div className="flex-1 flex items-center justify-center"><Empty>Ładowanie karty sprawy...</Empty></div>
          ) : !detail ? (
            <div className="flex-1 flex items-center justify-center"><Empty>Nie udało się wczytać zgłoszenia</Empty></div>
          ) : (
            <>
              {/* Nagłówek podglądu + szybkie akcje */}
              <div className="p-4 border-b border-neutral-100 dark:border-neutral-700/80 space-y-3 shrink-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-sm font-extrabold text-emerald-700 dark:text-emerald-400">
                        {detail.ticket_number}
                      </span>
                      <StatusBadge s={detail.status} />
                      <PriorityBadge p={detail.priority} />
                      <FlagChips flags={detail.flags || detail.aux_flags} />
                    </div>
                    <h2 className="text-base font-bold text-neutral-900 dark:text-white mt-1 leading-snug">
                      {detail.title || 'Sprawa gwarancyjna'}
                    </h2>
                  </div>

                  <Link
                    to={`/warranty/tickets/${detail.id}`}
                    className={`${btnPrimary} shrink-0`}
                  >
                    Pełna karta <ExternalLink size={13} />
                  </Link>
                </div>

                {/* Pasek pełnych akcji helpdeskowych — 100% możliwości bez wychodzenia ze Split-View */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {isDetailOpen && perms.ticket_write && !detail.confirmed_at && (
                    <button type="button" onClick={handleConfirmReceipt} className={`${btnPrimary} py-1.5 text-[11px]`}>
                      <CheckCheck size={13} /> Potwierdź przyjęcie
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
                        <Package size={13} className="text-emerald-600" /> Produkt ETA
                      </button>
                      {perms.liability_approve && (
                        <button type="button" onClick={() => setModal('liability')} className={`${btnGhost} py-1.5 text-[11px]`}>
                          <Gavel size={13} /> Odpow.
                        </button>
                      )}
                      <button type="button" onClick={() => setModal('realization')} className={`${btnGhost} py-1.5 text-[11px]`}>
                        <Wrench size={13} /> Realizacja
                      </button>
                      <button type="button" onClick={() => setModal('verification')} className={`${btnGhost} py-1.5 text-[11px]`}>
                        <CheckCircle2 size={13} className="text-blue-600" /> Weryfikacja
                      </button>
                      <button type="button" onClick={() => setModal('component_swap')} className={`${btnGhost} py-1.5 text-[11px]`}>
                        <Wrench size={13} className="text-orange-600" /> Wymiana
                      </button>
                      <button type="button" onClick={() => setModal('nudge')} className={`${btnGhost} py-1.5 text-[11px]`}>
                        <BellRing size={13} className="text-amber-600" /> Ponaglenie
                      </button>
                      {perms.close && (
                        <button type="button" onClick={() => setModal('close')} className={`${btnGhost} py-1.5 text-[11px] text-emerald-700 dark:text-emerald-400`}>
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

                {/* Kompaktowy pasek 7 kroków obsługi w Split-View */}
                <div className="grid grid-cols-7 gap-1 pt-0.5">
                  {workflow.steps.map((st) => (
                    <button
                      key={st.num}
                      type="button"
                      onClick={isDetailOpen ? st.onAction : undefined}
                      title={`${st.title}: ${st.desc}`}
                      className={`px-1.5 py-1 rounded-lg border text-[10px] font-bold flex items-center justify-center gap-1 transition-colors ${
                        st.done
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                          : 'bg-neutral-50 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:border-emerald-400'
                      }`}
                    >
                      {st.done ? <CheckCircle2 size={10} className="text-emerald-600 shrink-0" /> : <Circle size={9} className="shrink-0" />}
                      <span className="truncate">{st.num}. {st.shortTitle}</span>
                    </button>
                  ))}
                </div>

                {/* Kompaktowa metryczka 4-kolumnowa */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
                  <div className="p-2 rounded-xl bg-neutral-50 dark:bg-neutral-900/60">
                    <div className="text-neutral-400 flex items-center gap-1"><MapPin size={11} /> Obiekt</div>
                    <div className="font-semibold text-neutral-800 dark:text-neutral-200 truncate mt-0.5">
                      {detail.location_text || detail.station_location || '-'}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-neutral-50 dark:bg-neutral-900/60">
                    <div className="text-neutral-400 flex items-center gap-1"><FileText size={11} /> Kontrakt</div>
                    <div className="font-semibold text-neutral-800 dark:text-neutral-200 truncate mt-0.5">
                      {detail.contract?.contract_number || '-'}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-neutral-50 dark:bg-neutral-900/60">
                    <div className="text-neutral-400 flex items-center gap-1"><User size={11} /> Właściciel</div>
                    <div className="font-semibold text-neutral-800 dark:text-neutral-200 truncate mt-0.5">
                      {detail.owner?.full_name || detail.owner?.username || <span className="text-amber-600">nieprzydzielona</span>}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-neutral-50 dark:bg-neutral-900/60">
                    <div className="text-neutral-400 flex items-center gap-1"><Building2 size={11} /> Producent</div>
                    <div className="font-semibold text-neutral-800 dark:text-neutral-200 truncate mt-0.5">
                      {detail.vendor?.name || '-'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Zakładki robocze wewnątrz prawego panelu */}
              <div className="flex items-center gap-1 px-4 pt-2 border-b border-neutral-100 dark:border-neutral-700/80 shrink-0 overflow-x-auto">
                {[
                  ['history', `Historia (${safeDetail.events.length})`],
                  ['tasks', `Zadania (${safeDetail.tasks.filter((x) => !x.done_at).length})`],
                  ['timers', `Terminy (${safeDetail.timers.filter((x) => ['running', 'breached'].includes(x.state)).length})`],
                  ['attachments', `Załączniki (${safeDetail.attachments.length})`],
                  ['drafts', `Pisma (${safeDetail.drafts.length})`],
                  ['audit', 'Rejestr zmian']
                ].map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setDetailTab(k)}
                    className={`px-3 py-2 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                      detailTab === k
                        ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400'
                        : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              {/* Treść aktywnej zakładki + wbudowany dok edycji kroków w Split-View */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {detail && modal === 'status' && <StatusModal inline ticket={detail} meta={meta} me={me} onClose={() => setModal(null)} onDone={onModalDone} />}
                {detail && modal === 'assign' && <AssignModal inline ticket={detail} meta={meta} onClose={() => setModal(null)} onDone={onModalDone} />}
                {detail && modal === 'flags' && <FlagsModal inline ticket={detail} meta={meta} onClose={() => setModal(null)} onDone={onModalDone} />}
                {detail && modal === 'liability' && <LiabilityModal inline ticket={detail} meta={meta} onClose={() => setModal(null)} onDone={onModalDone} />}
                {detail && modal === 'realization' && <RealizationModal inline ticket={detail} onClose={() => setModal(null)} onDone={onModalDone} onNavigateTab={(k) => { setDetailTab(k); setModal(null); }} />}
                {detail && modal === 'verification' && <VerificationModal inline ticket={safeDetail} meta={meta} onClose={() => setModal(null)} onDone={onModalDone} onRefresh={() => loadDetail(selectedId)} onNavigateTab={(k) => { setDetailTab(k); setModal(null); }} />}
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
                    onNavigateTab={(tabKey) => { setDetailTab(tabKey); setModal(null); }}
                    onOpenModal={(m) => setModal(m)}
                  />
                )}
                {detail && modal === 'reopen' && <ReopenModal inline ticket={detail} onClose={() => setModal(null)} onDone={onModalDone} />}

                {detail.description && detailTab === 'history' && (
                  <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200/70 dark:border-neutral-700/70 text-xs text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap">
                    <div className="text-[10px] font-bold uppercase text-neutral-400 mb-1">Opis zgłoszenia</div>
                    {detail.description}
                  </div>
                )}

                {detailTab === 'history' && <HistoryTab ticket={safeDetail} meta={meta} me={me} reload={() => loadDetail(selectedId)} />}
                {detailTab === 'tasks' && <TasksTab ticket={safeDetail} meta={meta} me={me} reload={() => loadDetail(selectedId)} />}
                {detailTab === 'timers' && <TimersTab ticket={safeDetail} meta={meta} me={me} reload={() => loadDetail(selectedId)} />}
                {detailTab === 'attachments' && <AttachmentsTab ticket={safeDetail} meta={meta} me={me} reload={() => loadDetail(selectedId)} />}
                {detailTab === 'drafts' && <DraftsTab ticket={safeDetail} meta={meta} me={me} reload={() => loadDetail(selectedId)} />}
                {detailTab === 'audit' && <AuditTab ticket={safeDetail} meta={meta} />}
              </div>
            </>
          )}
        </div>
      </div>

      {detail && modal === 'print_export' && <PrintExportModal ticket={safeDetail} meta={meta} onClose={() => setModal(null)} onDone={() => loadDetail(selectedId)} />}
    </div>
  );
};

export default WarrantyTicketsWorkspace;
