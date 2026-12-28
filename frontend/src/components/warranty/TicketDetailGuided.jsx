import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Sparkles,
  MapPin,
  UserCog,
  Package,
  Gavel,
  Wrench,
  CheckCheck,
  Lock,
  RotateCcw,
  Printer,
  BellRing,
  Pencil,
  Save,
  X,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  MessageSquare,
  FileText,
  Paperclip,
  ListTodo,
  Clock,
  History,
  Trash2,
  Flag
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import {
  PriorityBadge,
  StatusBadge,
  FlagChips,
  fmtDT,
  fmtD,
  errMsg
} from './common';
import {
  StatusModal,
  AssignModal,
  FlagsModal,
  LiabilityModal,
  RealizationModal,
  VerificationModal,
  ComponentSwapModal,
  CloseModal,
  ReopenModal,
  EditModal,
  LinkProductModal,
  NudgeModal
} from './TicketModals';
import {
  HistoryTab,
  TasksTab,
  AttachmentsTab,
  DraftsTab,
  TimersTab,
  AuditTab
} from './TicketTabs';
import {
  PRODUCT_OUTSIDE_ETA_FLAG,
  hasProductOutsideEtaBypass
} from './ticketDetailHelpers';

// OPCJA 6: ASYSTENT SMART FOCUS (100% USER-FRIENDLY)
// Zaprojektowany specjalnie na problem przeładowania informacjami (Progressive Disclosure):
// 1. Pasek 7 kroków na górze + Inteligentny Asystent ("Co zrobić teraz?"), który rozwija w tym samym miejscu TYLKO ten formularz, którego aktualnie potrzebujesz.
// 2. Trzy czytelne karty podsumowania ("Co i gdzie?", "Kto i jaki sprzęt?", "Diagnoza i naprawa") z edycją w miejscu po kliknięciu.
// 3. Oś rozmowy i plików poniżej oraz zwinięte szuflady na dane techniczne (Terminy SLA i Rejestr audytowy).
const TicketDetailGuided = ({
  t,
  safeTicket,
  meta,
  me,
  p,
  open,
  warnings,
  workflow,
  people,
  setModal,
  load,
  handleConfirmReceipt,
  handleReparseEmail,
  reparsing,
  handleDeleteSwap
}) => {
  const focusRef = useRef(null);
  const workAreaRef = useRef(null);

  // Który formularz jest aktualnie otwarty w strefie Smart Focus (null = zwinięty, pokazuje tylko spokojny baner asystenta)
  const [activeInlineTool, setActiveInlineTool] = useState(null);

  // Edycja w miejscu dla Karty 1 ("Co i gdzie się stało?")
  const [editingCard1, setEditingCard1] = useState(false);
  const [savingCard1, setSavingCard1] = useState(false);
  const [card1Form, setCard1Form] = useState({
    title: t.title || '',
    description: t.description || '',
    location_text: t.location_text || '',
    line_number: t.line_number || '',
    kilometer: t.kilometer || '',
    pkp_unit: t.pkp_unit || '',
    reporter: t.reporter || '',
    contact_person: t.contact_person || ''
  });

  // Edycja w miejscu dla Karty 2 ("Kto odpowiada i jaki to sprzęt?") -> 'assign' | 'product' | 'flags' | null
  const [card2Inline, setCard2Inline] = useState(null);

  // Dolna strefa pracy codziennej: 'history' | 'attachments' | 'drafts' | 'tasks'
  const [activeStreamTab, setActiveStreamTab] = useState('history');

  // Szuflady techniczne (domyślnie zwinięte, aby nie przytłaczać)
  const [showSlaDrawer, setShowSlaDrawer] = useState(false);
  const [showAuditDrawer, setShowAuditDrawer] = useState(false);

  const canWrite = Boolean(open && p.ticket_write);
  const hasBypass = hasProductOutsideEtaBypass(t);

  useEffect(() => {
    setCard1Form({
      title: t.title || '',
      description: t.description || '',
      location_text: t.location_text || '',
      line_number: t.line_number || '',
      kilometer: t.kilometer || '',
      pkp_unit: t.pkp_unit || '',
      reporter: t.reporter || '',
      contact_person: t.contact_person || ''
    });
  }, [t.id, t.updated_at]);

  const openInlineTool = (toolName) => {
    setActiveInlineTool((prev) => (prev === toolName ? null : toolName));
    setTimeout(() => {
      if (focusRef.current) {
        focusRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 60);
  };

  const scrollToWorkTab = (tabKey) => {
    setActiveStreamTab(tabKey);
    setTimeout(() => {
      if (workAreaRef.current) {
        workAreaRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 80);
  };

  // Mapowanie 7 kroków na konkretne narzędzie inline
  const triggerStepAction = (stepNum) => {
    if (stepNum === 1) {
      setEditingCard1(true);
      return;
    }
    if (stepNum === 2) {
      if (!t.owner_id) openInlineTool('assign');
      else openInlineTool('link_product');
      return;
    }
    if (stepNum === 3) {
      if (!t.confirmed_at) {
        handleConfirmReceipt();
      } else {
        scrollToWorkTab('drafts');
      }
      return;
    }
    if (stepNum === 4) {
      openInlineTool('liability');
      return;
    }
    if (stepNum === 5) {
      openInlineTool('realization');
      return;
    }
    if (stepNum === 6) {
      openInlineTool('verification');
      return;
    }
    if (stepNum === 7) {
      openInlineTool(open ? 'close' : 'reopen');
    }
  };

  const saveCard1 = async () => {
    setSavingCard1(true);
    try {
      await api.put(`/warranty/tickets/${t.id}`, card1Form);
      toast.success('Zapisano opis i lokalizację sprawy');
      setEditingCard1(false);
      load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSavingCard1(false);
    }
  };

  const markProductOutsideEta = async () => {
    try {
      await api.post(`/warranty/tickets/${t.id}/flags`, { add: [PRODUCT_OUTSIDE_ETA_FLAG] });
      toast.success('Oznaczono: Produkt spoza bazy ETA (do uzupełnienia później)');
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const nextStep = workflow.nextStep;
  const openTasksCount = safeTicket.tasks.filter((x) => !x.done_at).length;
  const activeTimersCount = safeTicket.timers.filter((x) => ['running', 'breached'].includes(x.state)).length;

  return (
    <div className="space-y-6 pb-12">
      {/* ===================================================================== */}
      {/* 1. SPOKOJNY NAGŁÓWEK SPRAWY + WIZUALNA ŚCIEŻKA 7 KROKÓW               */}
      {/* ===================================================================== */}
      <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-stone-200/90 dark:border-neutral-800 p-5 sm:p-7 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/warranty/tickets"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-xs font-bold text-neutral-700 dark:text-neutral-200 transition-colors"
            >
              <ArrowLeft size={14} /> Wróć do listy
            </Link>
            <span className="font-mono text-sm font-black px-3 py-1 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-200/70 dark:border-teal-800">
              {t.ticket_number}
            </span>
            <StatusBadge s={t.status} />
            <PriorityBadge p={t.priority} />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <button
                type="button"
                onClick={() => openInlineTool('status')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border border-stone-200 dark:border-neutral-700 bg-stone-50 hover:bg-stone-100 dark:bg-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-200 cursor-pointer"
              >
                Zmień status
              </button>
            )}
            <Link
              to={`/warranty/map?ticket=${t.id}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border border-stone-200 dark:border-neutral-700 bg-stone-50 hover:bg-stone-100 dark:bg-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-200"
            >
              <MapPin size={14} className="text-teal-600" /> Mapa
            </Link>
            <button
              type="button"
              onClick={() => setModal('print_export')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border border-stone-200 dark:border-neutral-700 bg-stone-50 hover:bg-stone-100 dark:bg-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-200 cursor-pointer"
            >
              <Printer size={14} /> Karta PDF
            </button>
          </div>
        </div>

        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-neutral-900 dark:text-white tracking-tight">
            {t.title || t.description || 'Zgłoszenie gwarancyjne'}
          </h1>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
            <span>Wpływ zgłoszenia: <b className="text-neutral-700 dark:text-neutral-200">{fmtDT(t.received_at)}</b></span>
            {t.location_text && (
              <span>Miejsce: <b className="text-neutral-700 dark:text-neutral-200">{t.location_text}</b></span>
            )}
            <span>Właściciel: <b className="text-neutral-700 dark:text-neutral-200">{people.ownersLabel}</b></span>
          </div>
        </div>

        {/* Interaktywny pasek 7 kroków — kliknięcie dowolnego kroku otwiera właściwy formularz */}
        <div className="pt-2 border-t border-stone-100 dark:border-neutral-800">
          <div className="flex items-center justify-between text-xs font-bold text-neutral-500 mb-2.5">
            <span>Ścieżka prowadzenia sprawy (kliknij dowolny etap, aby uzupełnić jego dane):</span>
            <span className="text-teal-700 dark:text-teal-300 font-extrabold">
              Ukończono {workflow.doneCount} z 7 etapów
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {workflow.steps.map((s) => {
              const isNext = nextStep && nextStep.num === s.num;
              return (
                <button
                  key={s.num}
                  type="button"
                  onClick={() => triggerStepAction(s.num)}
                  className={`text-left p-3 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                    s.done
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/60 hover:border-emerald-400'
                      : isNext
                      ? 'bg-teal-50 dark:bg-teal-950/50 border-2 border-teal-500 shadow-xs'
                      : 'bg-stone-50/70 dark:bg-neutral-800/50 border-stone-200/80 dark:border-neutral-700 hover:border-teal-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`text-[11px] font-extrabold ${
                      s.done ? 'text-emerald-700 dark:text-emerald-400' : isNext ? 'text-teal-700 dark:text-teal-300' : 'text-neutral-500'
                    }`}>
                      Etap {s.num}
                    </span>
                    {s.done ? (
                      <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                    ) : isNext ? (
                      <span className="w-2 h-2 rounded-full bg-teal-500 animate-pulse" />
                    ) : null}
                  </div>
                  <div className="text-xs font-extrabold text-neutral-900 dark:text-white truncate">
                    {s.shortTitle}
                  </div>
                  <div className="text-[10px] text-neutral-500 dark:text-neutral-400 line-clamp-1">
                    {s.actionLabel}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Ewentualne ostrzeżenia SLA / bezczynności — w spokojnej formie */}
        {warnings.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {warnings.map((w, idx) => (
              <div
                key={idx}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs font-bold border ${
                  w.level === 'red'
                    ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
                    : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200'
                }`}
              >
                <AlertTriangle size={14} />
                <span>{w.text}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* 2. ASYSTENT SMART FOCUS ("CO ZROBIĆ TERAZ?") + WBUDOWANY FORMULARZ    */}
      {/* ===================================================================== */}
      <div
        ref={focusRef}
        className="rounded-3xl bg-gradient-to-br from-teal-50/90 via-emerald-50/50 to-white dark:from-teal-950/40 dark:via-neutral-900 dark:to-neutral-900 border-2 border-teal-300/80 dark:border-teal-800/80 p-5 sm:p-7 shadow-sm space-y-5"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-600 text-white flex items-center justify-center shadow-md shadow-teal-600/20 shrink-0">
              <Sparkles size={22} />
            </div>
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                Asystent kolejnego kroku · Skupienie na jednym zadaniu
              </div>
              {nextStep && open ? (
                <>
                  <h2 className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-white mt-0.5">
                    Teraz kolej na {nextStep.title}: {nextStep.actionLabel}
                  </h2>
                  <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-0.5">
                    {nextStep.desc}. Kliknij przycisk po prawej, aby rozwinąć formularz dokładnie dla tego kroku.
                  </p>
                </>
              ) : (
                <>
                  <h2 className="text-lg sm:text-xl font-extrabold text-emerald-800 dark:text-emerald-300 mt-0.5">
                    Wszystkie etapy sprawy zostały ukończone!
                  </h2>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                    Możesz w każdej chwili poprawić dowolną sekcję poniżej lub wydrukować protokół PDF.
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {nextStep && open && (
              <button
                type="button"
                onClick={() => triggerStepAction(nextStep.num)}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white text-xs sm:text-sm font-extrabold shadow-md shadow-teal-600/20 transition-all cursor-pointer"
              >
                <Sparkles size={16} />
                {nextStep.actionLabel}
              </button>
            )}

            {!open && p.ticket_close && (
              <button
                type="button"
                onClick={() => openInlineTool('reopen')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold cursor-pointer"
              >
                <RotateCcw size={15} /> Otwórz sprawę ponownie
              </button>
            )}
          </div>
        </div>

        {/* Pasek szybkiego wyboru konkretnej czynności (otwiera tylko 1 wybrany formularz naraz!) */}
        {canWrite && (
          <div className="pt-3 border-t border-teal-200/60 dark:border-teal-900/50 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-neutral-500 mr-1">
              Lub wybierz czynność ręcznie:
            </span>
            {[
              ['assign', 'Osoby (Krok 2)', UserCog],
              ['link_product', 'Sprzęt ETA (Krok 2)', Package],
              ['liability', 'Odpowiedzialność (Krok 4)', Gavel],
              ['realization', 'Realizacja naprawy (Krok 5)', Wrench],
              ['verification', 'Weryfikacja i protokół (Krok 6)', CheckCheck],
              ['component_swap', 'Wymiana części (BOM)', Package],
              ['nudge', 'Ponaglenie', BellRing],
              ...(p.ticket_close ? [['close', `Zamknięcie (${workflow.checklistDoneCount}/7)`, Lock]] : [])
            ].map(([id, label, Icon]) => {
              const active = activeInlineTool === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => openInlineTool(id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    active
                      ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                      : 'bg-white/90 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 border-stone-200 dark:border-neutral-700 hover:border-teal-400'
                  }`}
                >
                  <Icon size={13} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* AKTYWNY FORMULARZ INLINE — wyświetla się tylko wtedy, gdy użytkownik kliknie krok lub czynność */}
        {activeInlineTool && (
          <div className="pt-2 animate-fadeIn">
            {activeInlineTool === 'status' && (
              <StatusModal
                inline
                ticket={t}
                meta={meta}
                me={me}
                onClose={() => setActiveInlineTool(null)}
                onDone={() => { setActiveInlineTool(null); load(); }}
              />
            )}
            {activeInlineTool === 'assign' && (
              <AssignModal
                inline
                ticket={t}
                meta={meta}
                onClose={() => setActiveInlineTool(null)}
                onDone={() => { setActiveInlineTool(null); load(); }}
              />
            )}
            {activeInlineTool === 'link_product' && (
              <LinkProductModal
                inline
                ticket={t}
                onClose={() => setActiveInlineTool(null)}
                onDone={() => { setActiveInlineTool(null); load(); }}
              />
            )}
            {activeInlineTool === 'flags' && (
              <FlagsModal
                inline
                ticket={t}
                meta={meta}
                onClose={() => setActiveInlineTool(null)}
                onDone={() => { setActiveInlineTool(null); load(); }}
              />
            )}
            {activeInlineTool === 'liability' && (
              <LiabilityModal
                inline
                ticket={t}
                meta={meta}
                onClose={() => setActiveInlineTool(null)}
                onDone={() => { setActiveInlineTool(null); load(); }}
              />
            )}
            {activeInlineTool === 'realization' && (
              <RealizationModal
                inline
                ticket={t}
                onClose={() => setActiveInlineTool(null)}
                onDone={() => { setActiveInlineTool(null); load(); }}
                onNavigateTab={(tabKey) => {
                  setActiveInlineTool(null);
                  scrollToWorkTab(tabKey);
                }}
              />
            )}
            {activeInlineTool === 'verification' && (
              <VerificationModal
                inline
                ticket={safeTicket}
                meta={meta}
                onClose={() => setActiveInlineTool(null)}
                onDone={() => { setActiveInlineTool(null); load(); }}
                onRefresh={load}
                onNavigateTab={(tabKey) => {
                  setActiveInlineTool(null);
                  scrollToWorkTab(tabKey);
                }}
              />
            )}
            {activeInlineTool === 'component_swap' && (
              <ComponentSwapModal
                inline
                ticket={t}
                onClose={() => setActiveInlineTool(null)}
                onDone={() => { setActiveInlineTool(null); load(); }}
              />
            )}
            {activeInlineTool === 'nudge' && (
              <NudgeModal
                inline
                ticket={t}
                onClose={() => setActiveInlineTool(null)}
                onDone={() => { setActiveInlineTool(null); load(); }}
              />
            )}
            {activeInlineTool === 'close' && (
              <CloseModal
                inline
                ticket={t}
                onClose={() => setActiveInlineTool(null)}
                onDone={() => { setActiveInlineTool(null); load(); }}
                onNavigateTab={(tabKey) => {
                  setActiveInlineTool(null);
                  scrollToWorkTab(tabKey);
                }}
                onOpenModal={(m) => setActiveInlineTool(m)}
              />
            )}
            {activeInlineTool === 'reopen' && (
              <ReopenModal
                inline
                ticket={t}
                onClose={() => setActiveInlineTool(null)}
                onDone={() => { setActiveInlineTool(null); load(); }}
              />
            )}
            {activeInlineTool === 'edit' && (
              <EditModal
                inline
                ticket={t}
                meta={meta}
                me={me}
                onClose={() => setActiveInlineTool(null)}
                onDone={() => { setActiveInlineTool(null); load(); }}
              />
            )}
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* 3. TRZY CZYTELNE KARTY INFORMACYJNE Z EDYCJĄ W MIEJSCU (CLICK-TO-EDIT)*/}
      {/* ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* ----------------------------------------------------------------- */}
        {/* KARTA A: CO I GDZIE SIĘ STAŁO?                                    */}
        {/* ----------------------------------------------------------------- */}
        <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-stone-200/90 dark:border-neutral-800 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 font-extrabold text-xs flex items-center justify-center">
                1
              </span>
              <div>
                <h3 className="text-sm font-extrabold text-neutral-900 dark:text-white">
                  Co i gdzie się stało?
                </h3>
                <p className="text-[11px] text-neutral-400">Opis usterki, lokalizacja i zgłaszający</p>
              </div>
            </div>
            {canWrite && !editingCard1 && (
              <button
                type="button"
                onClick={() => setEditingCard1(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-teal-50 dark:bg-neutral-800 dark:hover:bg-teal-950/50 text-xs font-bold text-neutral-700 hover:text-teal-700 dark:text-neutral-200 transition-colors cursor-pointer"
              >
                <Pencil size={12} /> Edytuj
              </button>
            )}
          </div>

          {!editingCard1 ? (
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-neutral-800/60 border border-stone-200/60 dark:border-neutral-700/60 space-y-1.5">
                <div className="text-[11px] font-bold text-neutral-400">Treść zgłoszenia</div>
                <div className="text-neutral-800 dark:text-neutral-100 font-medium whitespace-pre-wrap leading-relaxed max-h-44 overflow-y-auto">
                  {t.description || t.title || 'Brak opisu zgłoszenia'}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-2xl bg-stone-50/70 dark:bg-neutral-800/40">
                  <div className="text-[10px] font-bold text-neutral-400 uppercase">Stacja / obiekt</div>
                  <div className="font-bold text-neutral-900 dark:text-white mt-0.5">{t.location_text || '-'}</div>
                </div>
                <div className="p-3 rounded-2xl bg-stone-50/70 dark:bg-neutral-800/40">
                  <div className="text-[10px] font-bold text-neutral-400 uppercase">Linia i kilometraż</div>
                  <div className="font-bold text-neutral-900 dark:text-white mt-0.5">
                    {[t.line_number, t.kilometer].filter(Boolean).join(' · ') || '-'}
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-stone-50/70 dark:bg-neutral-800/40">
                  <div className="text-[10px] font-bold text-neutral-400 uppercase">Jednostka PKP PLK</div>
                  <div className="font-bold text-neutral-900 dark:text-white mt-0.5">{t.pkp_unit || '-'}</div>
                </div>
                <div className="p-3 rounded-2xl bg-stone-50/70 dark:bg-neutral-800/40">
                  <div className="text-[10px] font-bold text-neutral-400 uppercase">Zgłaszający</div>
                  <div className="font-bold text-neutral-900 dark:text-white mt-0.5 truncate">{t.reporter || t.contact_person || '-'}</div>
                </div>
              </div>

              {t.source_channel === 'email' && canWrite && (
                <button
                  type="button"
                  onClick={handleReparseEmail}
                  disabled={reparsing}
                  className="w-full py-2 px-3 rounded-xl border border-dashed border-teal-300 dark:border-teal-800 text-teal-700 dark:text-teal-300 text-[11px] font-bold hover:bg-teal-50/50 transition-colors cursor-pointer"
                >
                  {reparsing ? 'Rozpoznawanie treści e-maila...' : '✨ Rozpoznaj ponownie dane z wiadomości e-mail'}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3 pt-1 animate-fadeIn">
              <div>
                <label className="block text-[11px] font-bold text-neutral-500 mb-1">Tytuł sprawy</label>
                <input
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-neutral-800 border border-stone-300 dark:border-neutral-700 text-xs font-semibold"
                  value={card1Form.title}
                  onChange={(e) => setCard1Form({ ...card1Form, title: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-neutral-500 mb-1">Opis usterki</label>
                <textarea
                  rows={4}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-neutral-800 border border-stone-300 dark:border-neutral-700 text-xs"
                  value={card1Form.description}
                  onChange={(e) => setCard1Form({ ...card1Form, description: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-neutral-500 mb-1">Stacja / lokalizacja</label>
                  <input
                    className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-neutral-800 border border-stone-300 dark:border-neutral-700 text-xs"
                    value={card1Form.location_text}
                    onChange={(e) => setCard1Form({ ...card1Form, location_text: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-neutral-500 mb-1">Jednostka PKP PLK</label>
                  <input
                    className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-neutral-800 border border-stone-300 dark:border-neutral-700 text-xs"
                    value={card1Form.pkp_unit}
                    onChange={(e) => setCard1Form({ ...card1Form, pkp_unit: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-neutral-500 mb-1">Linia kolejowa</label>
                  <input
                    className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-neutral-800 border border-stone-300 dark:border-neutral-700 text-xs"
                    value={card1Form.line_number}
                    onChange={(e) => setCard1Form({ ...card1Form, line_number: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-neutral-500 mb-1">Kilometraż</label>
                  <input
                    className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-neutral-800 border border-stone-300 dark:border-neutral-700 text-xs"
                    value={card1Form.kilometer}
                    onChange={(e) => setCard1Form({ ...card1Form, kilometer: e.target.value })}
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingCard1(false)}
                  className="px-3.5 py-2 rounded-xl border border-stone-200 dark:border-neutral-700 text-xs font-bold text-neutral-600 dark:text-neutral-300"
                >
                  Anuluj
                </button>
                <button
                  type="button"
                  onClick={saveCard1}
                  disabled={savingCard1}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-extrabold cursor-pointer"
                >
                  <Save size={13} /> {savingCard1 ? 'Zapisywanie...' : 'Zapisz zmiany'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ----------------------------------------------------------------- */}
        {/* KARTA B: KTO ODPOWIADA I JAKI TO SPRZĘT?                          */}
        {/* ----------------------------------------------------------------- */}
        <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-stone-200/90 dark:border-neutral-800 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 font-extrabold text-xs flex items-center justify-center">
                2
              </span>
              <div>
                <h3 className="text-sm font-extrabold text-neutral-900 dark:text-white">
                  Kto prowadzi i jaki to sprzęt?
                </h3>
                <p className="text-[11px] text-neutral-400">Właściciel, umowa, produkt ETA i flagi</p>
              </div>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            {/* Osoby prowadzące */}
            <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-neutral-800/60 border border-stone-200/60 dark:border-neutral-700/60 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-bold text-neutral-400 uppercase">Właściciel i koordynator</div>
                <div className="font-extrabold text-neutral-900 dark:text-white mt-0.5 truncate">
                  {people.ownersLabel}
                </div>
                <div className="text-[11px] text-neutral-500 truncate">
                  Koordynator: {people.coordinatorsLabel}
                </div>
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => setCard2Inline(card2Inline === 'assign' ? null : 'assign')}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-neutral-900 border border-stone-200 dark:border-neutral-700 hover:border-teal-400 text-xs font-bold text-teal-700 dark:text-teal-300 shrink-0 cursor-pointer"
                >
                  {card2Inline === 'assign' ? 'Zwiń' : 'Zmień osoby'}
                </button>
              )}
            </div>

            {card2Inline === 'assign' && (
              <AssignModal
                inline
                ticket={t}
                meta={meta}
                onClose={() => setCard2Inline(null)}
                onDone={() => { setCard2Inline(null); load(); }}
              />
            )}

            {/* Produkt ETA / Urządzenia */}
            <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-neutral-800/60 border border-stone-200/60 dark:border-neutral-700/60 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold text-neutral-400 uppercase">Powiązany sprzęt / produkt ETA</div>
                  {safeTicket.devices.length > 0 ? (
                    <div className="font-extrabold text-neutral-900 dark:text-white mt-0.5">
                      {safeTicket.devices.map((d) => `${d.name}${d.serial_number ? ` (SN: ${d.serial_number})` : ''}`).join(', ')}
                    </div>
                  ) : hasBypass ? (
                    <div className="font-bold text-amber-700 dark:text-amber-300 mt-0.5">
                      Produkt spoza bazy ETA (do uzupełnienia)
                    </div>
                  ) : (
                    <div className="font-bold text-rose-600 mt-0.5">
                      Nie powiązano jeszcze produktu
                    </div>
                  )}
                </div>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => setCard2Inline(card2Inline === 'product' ? null : 'product')}
                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-neutral-900 border border-stone-200 dark:border-neutral-700 hover:border-teal-400 text-xs font-bold text-teal-700 dark:text-teal-300 shrink-0 cursor-pointer"
                  >
                    {card2Inline === 'product' ? 'Zwiń' : 'Wybierz sprzęt'}
                  </button>
                )}
              </div>

              {canWrite && safeTicket.devices.length === 0 && !hasBypass && (
                <button
                  type="button"
                  onClick={markProductOutsideEta}
                  className="w-full py-1.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[11px] font-bold transition-colors cursor-pointer"
                >
                  Nie ma w bazie? Oznacz jako „Produkt spoza bazy ETA”
                </button>
              )}
            </div>

            {card2Inline === 'product' && (
              <LinkProductModal
                inline
                ticket={t}
                onClose={() => setCard2Inline(null)}
                onDone={() => { setCard2Inline(null); load(); }}
              />
            )}

            {/* Umowa i statusy pomocnicze */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-2xl bg-stone-50/70 dark:bg-neutral-800/40">
                <div className="text-[10px] font-bold text-neutral-400 uppercase">Umowa / Kontrakt</div>
                <div className="font-bold text-neutral-900 dark:text-white mt-0.5 truncate">
                  {t.contract ? `${t.contract.contract_number}` : t.contract_number_raw || 'Nie przypisano'}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-stone-50/70 dark:bg-neutral-800/40">
                <div className="text-[10px] font-bold text-neutral-400 uppercase">Podstawa gwarancji</div>
                <div className="font-bold text-neutral-900 dark:text-white mt-0.5">
                  {t.warranty_basis || 'nieustalone'}
                </div>
              </div>
            </div>

            <div className="pt-1 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <FlagChips flags={t.aux_flags} />
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => setCard2Inline(card2Inline === 'flags' ? null : 'flags')}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-neutral-500 hover:text-teal-600 shrink-0 cursor-pointer"
                >
                  <Flag size={12} /> Flagi
                </button>
              )}
            </div>

            {card2Inline === 'flags' && (
              <FlagsModal
                inline
                ticket={t}
                meta={meta}
                onClose={() => setCard2Inline(null)}
                onDone={() => { setCard2Inline(null); load(); }}
              />
            )}
          </div>
        </div>

        {/* ----------------------------------------------------------------- */}
        {/* KARTA C: DIAGNOZA, NAPRAWA I PROTOKÓŁ (KROKI 4, 5, 6)             */}
        {/* ----------------------------------------------------------------- */}
        <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-stone-200/90 dark:border-neutral-800 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 font-extrabold text-xs flex items-center justify-center">
                3
              </span>
              <div>
                <h3 className="text-sm font-extrabold text-neutral-900 dark:text-white">
                  Diagnoza, naprawa i protokół
                </h3>
                <p className="text-[11px] text-neutral-400">Kroki 4–6 oraz wymienione części</p>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            {/* Krok 4: Odpowiedzialność */}
            <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-neutral-800/60 border border-stone-200/60 dark:border-neutral-700/60 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-bold text-neutral-400 uppercase">Krok 4 · Odpowiedzialność</div>
                <div className="font-extrabold text-neutral-900 dark:text-white mt-0.5">
                  {t.liability || 'Nieustalona'}
                </div>
                {t.vendor?.name && (
                  <div className="text-[11px] text-neutral-500">Producent: {t.vendor.name}</div>
                )}
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => openInlineTool('liability')}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-neutral-900 border border-stone-200 dark:border-neutral-700 hover:border-teal-400 text-xs font-bold text-teal-700 dark:text-teal-300 shrink-0 cursor-pointer"
                >
                  Ustal
                </button>
              )}
            </div>

            {/* Krok 5: Realizacja naprawy */}
            <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-neutral-800/60 border border-stone-200/60 dark:border-neutral-700/60 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-bold text-neutral-400 uppercase">Krok 5 · Realizacja naprawy</div>
                <div className="font-extrabold text-neutral-900 dark:text-white mt-0.5">
                  {t.resolution_type ? `${t.resolution_type} (${fmtD(t.repair_date)})` : 'Nie wpisano jeszcze naprawy'}
                </div>
                {t.resolution_summary && (
                  <div className="text-[11px] text-neutral-500 line-clamp-1">{t.resolution_summary}</div>
                )}
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => openInlineTool('realization')}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-neutral-900 border border-stone-200 dark:border-neutral-700 hover:border-teal-400 text-xs font-bold text-teal-700 dark:text-teal-300 shrink-0 cursor-pointer"
                >
                  Wpisz naprawę
                </button>
              )}
            </div>

            {/* Krok 6: Weryfikacja i protokół */}
            <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-neutral-800/60 border border-stone-200/60 dark:border-neutral-700/60 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-bold text-neutral-400 uppercase">Krok 6 · Weryfikacja i protokół</div>
                <div className="font-extrabold text-neutral-900 dark:text-white mt-0.5">
                  {t.verification_result || 'Oczekuje na weryfikację'}
                </div>
                {t.protocol_number && (
                  <div className="text-[11px] text-neutral-500">Protokół: {t.protocol_number}</div>
                )}
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => openInlineTool('verification')}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-neutral-900 border border-stone-200 dark:border-neutral-700 hover:border-teal-400 text-xs font-bold text-teal-700 dark:text-teal-300 shrink-0 cursor-pointer"
                >
                  Weryfikuj
                </button>
              )}
            </div>

            {/* Wymiany komponentów (BOM) */}
            <div className="p-3.5 rounded-2xl bg-stone-50/70 dark:bg-neutral-800/40 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-neutral-400 uppercase">
                  Wymienione części ({safeTicket.component_swaps.length})
                </span>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => openInlineTool('component_swap')}
                    className="text-[11px] font-extrabold text-teal-600 hover:text-teal-700 cursor-pointer"
                  >
                    + Dodaj wymianę
                  </button>
                )}
              </div>
              {safeTicket.component_swaps.length > 0 && (
                <div className="space-y-1.5">
                  {safeTicket.component_swaps.map((sw) => (
                    <div key={sw.id} className="flex items-center justify-between gap-2 text-[11px] bg-white dark:bg-neutral-900 px-2.5 py-1.5 rounded-xl border border-stone-200/70 dark:border-neutral-700">
                      <span className="truncate font-semibold">
                        {sw.component_name} ({sw.old_serial_number || 'brak'} → {sw.new_serial_number || 'brak'})
                      </span>
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSwap(sw)}
                          className="text-neutral-400 hover:text-rose-600"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 4. CODZIENNA PRACA: ROZMOWA, PLIKI, PISMA I ZADANIA                   */}
      {/* ===================================================================== */}
      <div
        ref={workAreaRef}
        className="rounded-3xl bg-white dark:bg-neutral-900 border border-stone-200/90 dark:border-neutral-800 p-6 shadow-xs space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100 dark:border-neutral-800">
          <div>
            <h2 className="text-base font-extrabold text-neutral-900 dark:text-white">
              Komunikacja, dokumenty i zadania w sprawie
            </h2>
            <p className="text-xs text-neutral-500">
              Dodawaj notatki, załączaj protokoły i generuj gotowe pisma do PKP PLK lub producenta
            </p>
          </div>

          <div className="inline-flex flex-wrap rounded-2xl bg-stone-100 dark:bg-neutral-800 p-1 gap-1">
            {[
              ['history', `Rozmowa i notatki (${safeTicket.events.length})`, MessageSquare],
              ['attachments', `Załączniki i zdjęcia (${safeTicket.attachments.length})`, Paperclip],
              ['drafts', `Pisma formalne (${safeTicket.drafts.length})`, FileText],
              ['tasks', `Zadania (${openTasksCount})`, ListTodo]
            ].map(([key, label, Icon]) => {
              const active = activeStreamTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveStreamTab(key)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-neutral-900 text-teal-700 dark:text-teal-300 shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900'
                  }`}
                >
                  <Icon size={14} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          {activeStreamTab === 'history' && (
            <HistoryTab
              ticket={safeTicket}
              meta={meta}
              me={me}
              reload={load}
            />
          )}
          {activeStreamTab === 'attachments' && (
            <AttachmentsTab
              ticket={safeTicket}
              meta={meta}
              me={me}
              reload={load}
            />
          )}
          {activeStreamTab === 'drafts' && (
            <DraftsTab
              ticket={safeTicket}
              meta={meta}
              me={me}
              reload={load}
            />
          )}
          {activeStreamTab === 'tasks' && (
            <TasksTab
              ticket={safeTicket}
              meta={meta}
              me={me}
              reload={load}
            />
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 5. SZUFLADY TECHNICZNE (DOMYŚLNIE ZWINIĘTE — ZERO PRZEŁADOWANIA)      */}
      {/* ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Szuflada 1: Terminy umowne SLA */}
        <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-stone-200/90 dark:border-neutral-800 overflow-hidden shadow-xs">
          <button
            type="button"
            onClick={() => setShowSlaDrawer((v) => !v)}
            className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-stone-50/80 dark:hover:bg-neutral-800/50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Clock size={18} className="text-teal-600" />
              <div>
                <div className="text-sm font-extrabold text-neutral-900 dark:text-white">
                  Zegary i terminy umowne SLA ({activeTimersCount} aktywne)
                </div>
                <div className="text-[11px] text-neutral-400">
                  Kliknij, aby rozwinąć szczegóły czasu reakcji i naprawy
                </div>
              </div>
            </div>
            {showSlaDrawer ? <ChevronUp size={18} className="text-neutral-400" /> : <ChevronDown size={18} className="text-neutral-400" />}
          </button>
          {showSlaDrawer && (
            <div className="px-6 pb-6 pt-2 border-t border-stone-100 dark:border-neutral-800">
              <TimersTab
                ticket={safeTicket}
                meta={meta}
                me={me}
                reload={load}
              />
            </div>
          )}
        </div>

        {/* Szuflada 2: Pełny rejestr audytowy zmian */}
        <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-stone-200/90 dark:border-neutral-800 overflow-hidden shadow-xs">
          <button
            type="button"
            onClick={() => setShowAuditDrawer((v) => !v)}
            className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-stone-50/80 dark:hover:bg-neutral-800/50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <History size={18} className="text-teal-600" />
              <div>
                <div className="text-sm font-extrabold text-neutral-900 dark:text-white">
                  Techniczny rejestr zmian ({safeTicket.audit.length} wpisów)
                </div>
                <div className="text-[11px] text-neutral-400">
                  Pełny ślad audytowy kto i kiedy zmienił poszczególne pola
                </div>
              </div>
            </div>
            {showAuditDrawer ? <ChevronUp size={18} className="text-neutral-400" /> : <ChevronDown size={18} className="text-neutral-400" />}
          </button>
          {showAuditDrawer && (
            <div className="px-6 pb-6 pt-2 border-t border-stone-100 dark:border-neutral-800">
              <AuditTab ticket={safeTicket} meta={meta} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default TicketDetailGuided;
