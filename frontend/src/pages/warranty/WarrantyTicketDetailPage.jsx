import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft, AlertTriangle, CheckCheck, UserCog, Flag, Pencil, Gavel, Lock, RotateCcw, Download, Activity, MapPin, Cpu, Building2, Siren, Target, Package, Printer, ExternalLink, Sparkles, Compass, CheckCircle2, Circle, ChevronDown, ChevronUp, Wrench, BellRing, Trash2
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import { useUIStore } from '../../store/uiStore';
import useAuthStore from '../../store/authStore';
import {
  useWarrantyMeta, PriorityBadge, StatusBadge, FlagChips, card, btnPrimary, btnGhost, fmtDT, fmtD, relTime, errMsg, downloadFile, Empty, formatUserName
} from '../../components/warranty/common';
import {
  StatusModal, AssignModal, FlagsModal, LiabilityModal, CloseModal, ReopenModal, EditModal, LinkProductModal, PrintExportModal,
  RealizationModal, VerificationModal, ComponentSwapModal, NudgeModal
} from '../../components/warranty/TicketModals';
import { HistoryTab, TasksTab, AttachmentsTab, DraftsTab, TimersTab, AuditTab } from '../../components/warranty/TicketTabs';
import { useWarrantyUiMode } from '../../components/warranty/warrantyUiModes';
import { normalizeTicketData, getTicketPeopleLabels, computeTicketWorkflow } from '../../components/warranty/ticketDetailHelpers';
import TicketDetailWorkspace from '../../components/warranty/TicketDetailWorkspace';
import TicketDetailSimple from '../../components/warranty/TicketDetailSimple';
import TicketDetailBoard from '../../components/warranty/TicketDetailBoard';
import TicketDetailCompact from '../../components/warranty/TicketDetailCompact';
import TicketDetailGuided from '../../components/warranty/TicketDetailGuided';

const Row = ({ label, children }) => (
  <div className="flex justify-between gap-3 py-1.5 text-xs border-b border-neutral-100 dark:border-neutral-700/50 last:border-0">
    <span className="text-neutral-400 shrink-0">{label}</span><span className="text-right text-neutral-800 dark:text-neutral-100 font-medium">{children || '-'}</span>
  </div>
);

const WarrantyTicketDetailPage = () => {
  const { id } = useParams();
  const { user } = useAuthStore();
  const { me, meta, loading: metaLoading } = useWarrantyMeta();
  const { uiMode } = useWarrantyUiMode();
  const { layoutWidth, toggleLayoutWidth } = useUIStore();
  const isFullWidth = layoutWidth === 'full' || user?.preferences?.layout_width === 'full' || me?.user?.preferences?.layout_width === 'full';
  const [t, setT] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('history');
  const [modal, setModal] = useState(null);
  const [showGuide, setShowGuide] = useState(true);
  const [reparsing, setReparsing] = useState(false);

  const load = useCallback(async () => {
    try { setT((await api.get(`/warranty/tickets/${id}`)).data); setError(null); } catch (e) { setError(errMsg(e)); }
  }, [id]);
  useEffect(() => { setT(null); load(); }, [load]);

  const handleReparseEmail = async () => {
    if (!t) return;
    setReparsing(true);
    try {
      await api.post(`/warranty/tickets/${t.id}/reparse-email`);
      toast.success('Rozpoznano i uzupełniono dane z treści wiadomości e-mail oraz uporządkowano folder załączników!');
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setReparsing(false);
    }
  };

  const warnings = useMemo(() => {
    if (!t || t.status === 'Zamknięte') return [];
    const w = [];
    const now = Date.now();
    (t.timers || []).filter((x) => ['running', 'breached'].includes(x.state)).forEach((x) => {
      const rem = new Date(x.due_at).getTime() - now;
      const total = new Date(x.due_at) - new Date(x.started_at);
      if (rem < 0) w.push({ level: 'red', text: `Przekroczono termin: ${x.label} (${relTime(x.due_at)})` });
      else if (rem <= Math.max(3600000 * 4, total * 0.25)) w.push({ level: 'amber', text: `Zbliża się termin: ${x.label} (${relTime(x.due_at)})` });
    });
    if (!t.owner_id && !(t.owner_ids || []).length) w.push({ level: 'amber', text: 'Sprawa nie ma właściciela' });
    if ((t.aux_flags || []).includes('Oczekiwanie na producenta')) w.push({ level: 'blue', text: 'Oczekiwanie na producenta - terminy wobec PKP PLK biegną nadal' });
    if (t.warranty_basis === 'po gwarancji') w.push({ level: 'amber', text: 'Zgłoszenie po okresie gwarancji ETA' });

    // Przypomnienie o braku aktywności w sprawie (inactivity reminder)
    const inactivityEnabled = me?.preferences?.warranty_inactivity_enabled !== false;
    const inactivityDays = Number(me?.preferences?.warranty_inactivity_days) || 3;
    const excludePaused = Boolean(me?.preferences?.warranty_inactivity_exclude_paused);
    const isPaused = (t.aux_flags || []).some((f) => f.includes('Oczekiwanie na producenta') || f.includes('Oczekiwanie na dokumenty'));
    if (inactivityEnabled && (!isPaused || !excludePaused)) {
      const lastEvent = (t.events && t.events.length) ? t.events[t.events.length - 1] : null;
      const lastDate = lastEvent?.created_at ? new Date(lastEvent.created_at) : (t.updated_at ? new Date(t.updated_at) : new Date(t.received_at));
      const daysInactive = Math.floor((now - lastDate.getTime()) / (1000 * 60 * 60 * 24));
      if (daysInactive >= inactivityDays) {
        w.push({ level: 'amber', text: `Brak aktywności w sprawie od ${daysInactive} dni (brak nowych działań/wpisów)` });
      }
    }

    return w;
  }, [t, me]);

  if (error) return <div className={`${card} p-8 text-center text-sm text-red-600`}>{error}<div className="mt-3"><Link to="/warranty/tickets" className={btnGhost}><ArrowLeft size={14} /> Wróć do rejestru</Link></div></div>;
  if (!t || metaLoading || !me || !meta) return <div className={`${card} p-10`}><Empty>Ładowanie karty sprawy...</Empty></div>;

  const open = t.status !== 'Zamknięte';
  const p = me.perms || {};
  const done = () => { setModal(null); load(); };
  const lvl = { red: 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/30 dark:border-red-800/50 dark:text-red-300', amber: 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/30 dark:border-amber-800/50 dark:text-amber-300', blue: 'bg-blue-50 border-blue-200 text-blue-800 dark:bg-blue-950/30 dark:border-blue-800/50 dark:text-blue-300' };

  // Bezpieczna normalizacja tablic
  const rawDevices = t.devices || (t.ticketDevices ? t.ticketDevices.map(td => td?.device).filter(Boolean) : []) || (t.primaryDevice ? [t.primaryDevice] : []);
  const devices = Array.isArray(rawDevices) ? rawDevices : [];
  const events = Array.isArray(t.events) ? t.events : [];
  const tasks = Array.isArray(t.tasks) ? t.tasks : [];
  const timers = Array.isArray(t.timers) ? t.timers : [];
  const attachments = Array.isArray(t.attachments) ? t.attachments : [];
  const drafts = Array.isArray(t.drafts) ? t.drafts : [];
  const audit = Array.isArray(t.audit) ? t.audit : [];

  const safeTicket = {
    ...t,
    devices,
    events,
    tasks,
    timers,
    attachments,
    drafts,
    audit
  };

  const tabs = [
    ['history', `Historia (${events.length})`],
    ['tasks', `Zadania (${tasks.filter((x) => !x.done_at).length})`],
    ['timers', `Terminy (${timers.filter((x) => ['running', 'breached'].includes(x.state)).length})`],
    ['attachments', `Załączniki (${attachments.length})`],
    ['drafts', `Pisma (${drafts.length})`],
    ['audit', 'Rejestr zmian']
  ];

  const handleExport = async () => {
    const filename = `${(t.ticket_number || 'sprawa').replace(/[\/\\]/g, '_')}_historia.json`;
    try {
      await downloadFile(`/warranty/tickets/${t.id}/export`, filename);
      toast.success('Pobrano eksport historii');
    } catch (e) {
      console.warn('Backend export failed, falling back to local JSON snapshot:', e);
      try {
        const payload = {
          exported_at: new Date().toISOString(),
          ticket_number: t.ticket_number,
          ticket_id: t.id,
          ticket: t,
          events: t.events || [],
          tasks: t.tasks || [],
          attachments: t.attachments || [],
          drafts: t.drafts || [],
          timers: t.timers || []
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        toast.success('Pobrano eksport historii sprawy');
      } catch (err) {
        toast.error('Błąd podczas eksportu historii');
      }
    }
  };

  const handleConfirmReceipt = async () => {
    try {
      await api.post(`/warranty/tickets/${t.id}/confirm`, {});
      toast.success('Zarejestrowano potwierdzenie przyjęcia');
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const handleDeleteSwap = async (sw) => {
    if (!window.confirm(`Usunąć wpis wymiany komponentu "${sw.component_name}"?`)) return;
    try {
      await api.delete(`/warranty/component-swaps/${sw.id}`);
      toast.success('Usunięto wpis wymiany komponentu');
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const renderModals = () => (
    <>
      {modal === 'status' && <StatusModal ticket={t} meta={meta} me={me} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'assign' && <AssignModal ticket={t} meta={meta} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'flags' && <FlagsModal ticket={t} meta={meta} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'liability' && <LiabilityModal ticket={t} meta={meta} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'realization' && (
        <RealizationModal
          ticket={t}
          onClose={() => setModal(null)}
          onDone={done}
          onNavigateTab={(tabKey) => {
            setTab(tabKey);
            setModal(null);
          }}
        />
      )}
      {modal === 'verification' && (
        <VerificationModal
          ticket={safeTicket}
          meta={meta}
          onClose={() => setModal(null)}
          onDone={done}
          onRefresh={load}
          onNavigateTab={(tabKey) => {
            setTab(tabKey);
            setModal(null);
          }}
        />
      )}
      {modal === 'close' && (
        <CloseModal
          ticket={t}
          onClose={() => setModal(null)}
          onDone={done}
          onNavigateTab={(tabKey) => {
            setTab(tabKey);
            setModal(null);
          }}
          onOpenModal={(m) => setModal(m)}
        />
      )}
      {modal === 'reopen' && <ReopenModal ticket={t} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'edit' && <EditModal ticket={t} meta={meta} me={me} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'link_product' && <LinkProductModal ticket={t} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'create_dashboard_issue' && <LinkProductModal ticket={t} initialProduct={t.linked_product} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'component_swap' && <ComponentSwapModal ticket={t} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'nudge' && <NudgeModal ticket={t} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'print_export' && <PrintExportModal ticket={safeTicket} meta={meta} onClose={() => setModal(null)} onDone={load} />}
    </>
  );

  if (uiMode !== 'classic') {
    const normalized = normalizeTicketData(t);
    const sharedDetailProps = {
      t,
      safeTicket: normalized,
      meta,
      me,
      p,
      open,
      warnings,
      workflow: computeTicketWorkflow(normalized, { setModal, setTab }),
      people: getTicketPeopleLabels(t, meta),
      tabs,
      tab,
      setTab,
      setModal,
      load,
      handleConfirmReceipt,
      handleReparseEmail,
      reparsing,
      handleDeleteSwap
    };

    return (
      <>
        {uiMode === 'workspace' && <TicketDetailWorkspace {...sharedDetailProps} />}
        {uiMode === 'simple' && <TicketDetailSimple {...sharedDetailProps} />}
        {uiMode === 'board' && <TicketDetailBoard {...sharedDetailProps} />}
        {uiMode === 'compact' && <TicketDetailCompact {...sharedDetailProps} />}
        {uiMode === 'guided' && <TicketDetailGuided {...sharedDetailProps} />}
        {renderModals()}
      </>
    );
  }

  return (
    <div className="space-y-4">
      <Link to="/warranty/tickets" className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-500 hover:text-emerald-600 transition-colors">
        <ArrowLeft size={14} /> Rejestr zgłoszeń
      </Link>

      {/* Karta sprawy: ID i status | Obiekt | Najbliższe działanie | Ostrzeżenie */}
      <div className={`${card} p-5`}>
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
          <div>
            <div className="text-[10px] font-bold uppercase text-neutral-400">ID i status</div>
            <div className="font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">{t.ticket_number}</div>
            <div className="flex flex-wrap gap-1.5 mt-1.5"><StatusBadge s={t.status} /><PriorityBadge p={t.priority} /></div>
            <div className="flex flex-wrap gap-1 mt-1.5"><FlagChips flags={t.flags || t.aux_flags} /></div>
          </div>
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase text-neutral-400">Obiekt i Urządzenie ETA</span>
              {open && p.ticket_write && (
                <button
                  type="button"
                  onClick={() => setModal('link_product')}
                  className="text-[10px] text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-0.5 font-semibold"
                >
                  <Package size={11} /> Podłącz produkt
                </button>
              )}
            </div>
            <div className="text-sm font-semibold text-neutral-900 dark:text-white mt-0.5">{t.title || [t.station_location, t.line_km].filter(Boolean).join(' · ') || 'Obiekt kolejowy'}</div>
            <div className="text-[11px] text-neutral-500 mt-0.5">
              {[
                (t.location_text || t.station_location || '').replace(/\s*--\s*[\s\S]*$/, '').trim(),
                t.line_km || [t.line_number && `LK ${t.line_number}`, t.kilometer && `km ${t.kilometer}`].filter(Boolean).join(' ')
              ].filter(Boolean).join(' · ') || 'lokalizacja nieznana'}
            </div>
            <div className="text-[11px] text-neutral-400 mt-1 space-y-1">
              {devices.length ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {devices.map((d) => {
                    const pid = d?.product_id || t.product_id;
                    return (
                      <span key={d?.id} className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-medium">
                        <span>📦 {d?.name || `Urządzenie #${d?.id}`}{d?.serial_number ? ` (S/N: ${d.serial_number})` : ''}</span>
                        {pid && (
                          <Link
                            to={`/products/${pid}`}
                            title="Przejdź do tego produktu w głównym Dashboardzie"
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-emerald-600 text-white hover:bg-emerald-700 text-[10px] font-bold transition-colors"
                          >
                            Produkt #{pid} <ExternalLink size={10} />
                          </Link>
                        )}
                      </span>
                    );
                  })}
                </div>
              ) : (
                <span className="text-amber-600 dark:text-amber-400 font-medium">Brak podłączonego produktu z bazy ETA</span>
              )}
              {(t.main_issue || t.main_issue_number) && (
                <div className="pt-0.5">
                  <Link
                    to="/issues"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-semibold text-[11px] hover:underline"
                  >
                    🔧 Usterka w Dashboardzie: <b>{t.main_issue?.issue_number || t.main_issue_number}</b>
                    {t.main_issue?.status ? ` (${t.main_issue.status})` : ''}
                  </Link>
                </div>
              )}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase text-neutral-400">Najbliższe działanie</div>
            <div className="text-sm font-semibold text-neutral-900 dark:text-white mt-0.5">{open ? (t.next_action || 'Nie określono') : 'Sprawa zamknięta'}</div>
            {open && t.next_action_due && <div className={`text-[11px] mt-0.5 ${new Date(t.next_action_due) < new Date() ? 'text-red-600 font-semibold' : 'text-neutral-500'}`}>{fmtDT(t.next_action_due)} ({relTime(t.next_action_due)})</div>}
            <div className="text-[11px] text-neutral-400 mt-1">
              Właściciele: <b className="text-neutral-700 dark:text-neutral-200">
                {(() => {
                  const ownersList = (t.owners && t.owners.length > 0)
                    ? t.owners
                    : (Array.isArray(t.owner_ids) && t.owner_ids.length > 0 ? (meta?.users || []).filter((u) => t.owner_ids.includes(u.id)) : (t.owner ? [t.owner] : []));
                  return ownersList.length
                    ? ownersList.map((u) => formatUserName(u, meta?.users)).join(', ')
                    : (t.owner_id ? formatUserName(t.owner_id, meta?.users) : 'brak');
                })()}
              </b>
            </div>
            <div className="text-[11px] text-neutral-400 mt-0.5">
              Koordynatorzy: <b className="text-neutral-700 dark:text-neutral-200">
                {(() => {
                  const coordsList = (t.coordinators && t.coordinators.length > 0)
                    ? t.coordinators
                    : (Array.isArray(t.coordinator_ids) && t.coordinator_ids.length > 0 ? (meta?.users || []).filter((u) => t.coordinator_ids.includes(u.id)) : (t.coordinator ? [t.coordinator] : []));
                  return coordsList.length
                    ? coordsList.map((u) => formatUserName(u, meta?.users)).join(', ')
                    : (t.coordinator_id ? formatUserName(t.coordinator_id, meta?.users) : 'brak');
                })()}
              </b>
            </div>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase text-neutral-400">Wyświetlane ostrzeżenie</div>
            {!warnings.length ? <div className="text-xs text-emerald-600 mt-1">Brak ostrzeżeń</div> : (
              <div className="space-y-1.5 mt-1">{warnings.map((w, i) => <div key={i} className={`flex items-start gap-1.5 text-[11px] font-semibold rounded-lg border px-2 py-1 ${lvl[w.level]}`}><AlertTriangle size={12} className="mt-0.5 shrink-0" />{w.text}</div>)}</div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mt-5 pt-4 border-t border-neutral-100 dark:border-neutral-700">
          {open && p.ticket_write && !t.confirmed_at && <button className={btnPrimary} onClick={async () => { try { await api.post(`/warranty/tickets/${t.id}/confirm`, {}); toast.success('Zarejestrowano potwierdzenie przyjęcia'); load(); } catch (e) { toast.error(errMsg(e)); } }}><CheckCheck size={14} /> Potwierdź przyjęcie klientowi</button>}
          {open && p.ticket_write && <button className={btnGhost} onClick={() => setModal('link_product')}><Package size={14} /> Podłącz produkt ETA</button>}
          {open && p.ticket_write && <button className={btnGhost} onClick={() => setModal('status')}><Activity size={14} /> Zmień status</button>}
          {open && p.ticket_manage && <button className={btnGhost} onClick={() => setModal('assign')} title="Przypisz właścicieli i koordynatorów sprawy"><UserCog size={14} /> Przypisz</button>}
          {open && p.ticket_write && <button className={btnGhost} onClick={() => setModal('flags')}><Flag size={14} /> Statusy pomocnicze</button>}
          {open && p.ticket_write && <button className={btnGhost} onClick={() => setModal('edit')}><Pencil size={14} /> Edytuj dane</button>}
          {open && p.liability_approve && <button className={btnGhost} onClick={() => setModal('liability')}><Gavel size={14} /> Odpowiedzialność</button>}
          {open && p.ticket_write && <button className={btnGhost} onClick={() => setModal('component_swap')}><Wrench size={14} className="text-orange-600" /> Wymiana komponentu</button>}
          {open && p.ticket_write && <button className={btnGhost} onClick={() => setModal('nudge')} title="Wyślij przypomnienie / ponaglenie do właścicieli lub podwykonawcy"><BellRing size={14} className="text-amber-600" /> Wyślij ponaglenie</button>}
          <Link to={`/warranty/map?ticket=${t.id}`} className={btnGhost} title="Zobacz lokalizację i historię obiektu na mapie kolejowej"><MapPin size={14} className="text-emerald-600" /> Mapa</Link>
          {open && p.ticket_write && t.channel === 'email' && (
            <button className={btnGhost} disabled={reparsing} onClick={handleReparseEmail} title="Ponownie przeanalizuj treść wiadomości e-mail i uzupełnij brakujące pola umowy, lokalizacji, branży i urządzenia">
              <Sparkles size={14} className="text-amber-500" /> {reparsing ? 'Analizowanie...' : 'Auto-uzupełnij z maila'}
            </button>
          )}
          {open && p.close && <button className={btnGhost} onClick={() => setModal('close')}><Lock size={14} /> Zamknij sprawę</button>}
          {!open && p.close && <button className={btnPrimary} onClick={() => setModal('reopen')}><RotateCcw size={14} /> Wznów sprawę</button>}
          <button className={`${btnGhost} ml-auto`} onClick={() => setModal('print_export')}><Printer size={14} /> Eksport / Karta sprawy</button>
        </div>
      </div>

      {/* Przewodnik prowadzenia sprawy krok po kroku (7 kroków zsynchronizowanych 1:1 z Listą Kontrolną Zamknięcia) */}
      {(() => {
        const flags = t.flags || t.aux_flags || [];
        const hasOwnerAndContract = Boolean(t.owner_id && (t.contract_id || t.warranty_basis !== 'nieustalone'));
        const hasConfirmOrSentPlk = Boolean(
          t.confirmed_at ||
          drafts.some((d) => ['sent', 'wysłany'].includes(d.status) && (d.recipient_type === 'plk' || d.audience === 'plk')) ||
          events.some((e) => e.kind === 'email_out' || e.kind === 'letter_sent')
        );
        const hasNoDispute = !flags.includes('Spór co do odpowiedzialności');
        const hasDiagnosisAndLiability = Boolean(
          t.liability &&
          t.liability !== 'Nieustalona' &&
          t.liability !== 'Przyczyna nieustalona / sporna' &&
          hasNoDispute
        );
        // Krok 5: Realizacja — wymaga Rodzaju rozwiązania + Daty naprawy + przekazania do weryfikacji / do zamknięcia
        const hasRealizationDone = Boolean(
          t.resolution_type &&
          t.repair_date &&
          ['Do weryfikacji', 'Do zamknięcia', 'Zamknięte'].includes(t.status)
        );
        // Krok 6: Weryfikacja — wymaga Wyniku weryfikacji + Załącznika dowodowego (protokół/pomiar/zdjęcie/potwierdzenie) + braku oczekiwania na dokumenty
        const hasEvidenceAttachment = attachments.some(
          (a) => !a.is_archived && ['protokol', 'pomiar', 'zdjecie', 'potwierdzenie'].includes(a.category || a.kind)
        );
        const hasNoDocWait = !flags.includes('Oczekiwanie na dokumenty');
        const hasVerificationAndProtocol = Boolean(
          t.verification_result &&
          hasEvidenceAttachment &&
          hasNoDocWait &&
          ['Do zamknięcia', 'Zamknięte'].includes(t.status)
        );
        const hasFinalClientComm = Boolean(
          t.client_response_summary ||
          drafts.some((d) =>
            ['approved', 'zatwierdzony', 'sent', 'wysłany'].includes(d.status) &&
            (
              d.template_key === 'plk_done' ||
              /usuni[eę]ci[ea]\s+wady|zako[nń]czeni|zamkni[eę]ci/i.test(d.subject || '') ||
              /usuni[eę]ci[ea]\s+wady|potwierdzenie\s+zako[nń]czenia/i.test(d.body || d.content || '')
            )
          ) ||
          events.some((e) =>
            ['email_out', 'letter_sent'].includes(e.kind) &&
            /usuni[eę]ci[ea]\s+wady|zako[nń]czeni|zamkni[eę]ci/i.test(`${e.title || ''} ${e.details || ''}`)
          )
        );
        const isClosed = t.status === 'Zamknięte';

        // 7 warunków Listy Kontrolnej Zamknięcia
        const closeChecklistItems = [
          Boolean(t.resolution_type),
          Boolean(t.repair_date),
          Boolean(t.verification_result),
          hasEvidenceAttachment,
          hasFinalClientComm,
          hasNoDispute,
          hasNoDocWait
        ];
        const checklistDoneCount = closeChecklistItems.filter(Boolean).length;

        const steps = [
          {
            num: 1,
            title: '1. Rejestracja',
            desc: 'Wpływ zgłoszenia, lokalizacja, załączniki',
            done: true,
            actionLabel: 'Edytuj dane',
            onAction: () => setModal('edit')
          },
          {
            num: 2,
            title: '2. Kwalifikacja',
            desc: 'Właściciel, umowa, produkt ETA',
            done: hasOwnerAndContract && devices.length > 0,
            actionLabel: !t.owner_id ? 'Przypisz właściciela' : (!devices.length ? 'Podłącz produkt ETA' : 'Edytuj kwalifikację'),
            onAction: () => setModal(!t.owner_id ? 'assign' : (!devices.length ? 'link_product' : 'edit'))
          },
          {
            num: 3,
            title: '3. Potwierdzenie',
            desc: 'Potwierdzenie przyjęcia do PKP PLK',
            done: hasConfirmOrSentPlk,
            actionLabel: 'Pisma / Potwierdź',
            onAction: () => setTab('drafts')
          },
          {
            num: 4,
            title: '4. Diagnostyka',
            desc: t.vendor?.name ? `Odpowiedzialność (${t.vendor.name})` : 'Odpowiedzialność i wybór dostawcy',
            done: hasDiagnosisAndLiability,
            actionLabel: 'Odpowiedzialność / Dostawca',
            onAction: () => setModal('liability')
          },
          {
            num: 5,
            title: '5. Realizacja',
            desc: t.resolution_type && t.repair_date
              ? `${t.resolution_type} (${fmtD(t.repair_date)})`
              : 'Rodzaj rozwiązania + Data naprawy + Do zamknięcia',
            done: hasRealizationDone,
            actionLabel: hasRealizationDone ? 'Edytuj realizację' : 'Wpisz realizację',
            onAction: () => setModal('realization')
          },
          {
            num: 6,
            title: '6. Weryfikacja',
            desc: hasEvidenceAttachment && t.verification_result
              ? 'Wynik weryfikacji + Protokół PDF załączony'
              : 'Wynik weryfikacji + Kreator Protokołu PDF',
            done: hasVerificationAndProtocol,
            actionLabel: 'Weryfikacja i Protokół PDF',
            onAction: () => setModal('verification')
          },
          {
            num: 7,
            title: '7. Zamknięcie',
            desc: `Lista kontrolna zamknięcia: ${checklistDoneCount}/7 spełnionych`,
            done: isClosed,
            actionLabel: `Zamknij (${checklistDoneCount}/7)`,
            onAction: () => setModal('close')
          }
        ];
        const doneCount = steps.filter((s) => s.done).length;

        return (
          <div className={`${card} px-4 py-3 border-l-4 border-l-emerald-500`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowGuide(!showGuide)}
                className="flex items-center gap-2 text-xs font-bold text-neutral-900 dark:text-white hover:text-emerald-600 transition-colors"
              >
                <Compass size={15} className="text-emerald-600" />
                <span>Przewodnik obsługi sprawy krok po kroku (Etapy: {doneCount}/7 · Lista kontrolna zamknięcia: {checklistDoneCount}/7)</span>
                {showGuide ? <ChevronUp size={14} className="text-neutral-400" /> : <ChevronDown size={14} className="text-neutral-400" />}
              </button>
              <span className="text-[11px] text-neutral-400 hidden sm:inline">
                Kroki 4–7 są w 100% powiązane z pozycjami Listy Kontrolnej Zamknięcia
              </span>
            </div>

            {showGuide && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2 mt-3">
                {steps.map((st) => (
                  <div
                    key={st.num}
                    className={`rounded-xl p-2.5 border text-xs flex flex-col justify-between transition-all ${st.done
                      ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/50'
                      : 'bg-neutral-50/70 dark:bg-neutral-900/40 border-neutral-200 dark:border-neutral-700'
                      }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1 font-bold text-neutral-900 dark:text-white">
                        <span className="truncate">{st.title}</span>
                        {st.done ? (
                          <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                        ) : (
                          <Circle size={14} className="text-amber-500 shrink-0" />
                        )}
                      </div>
                      <p className="text-[10px] text-neutral-500 mt-1 leading-snug">{st.desc}</p>
                    </div>
                    {open && (
                      <button
                        type="button"
                        onClick={st.onAction}
                        className={`mt-2 w-full text-center py-1 px-2 rounded-lg text-[10px] font-semibold transition-colors ${st.done
                          ? 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 hover:border-emerald-400'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700'
                          }`}
                      >
                        {st.actionLabel} →
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      <div className={`grid grid-cols-1 ${isFullWidth ? 'xl:grid-cols-12 2xl:grid-cols-12 gap-5' : 'xl:grid-cols-3 gap-4'}`}>
        <div className={`${card} ${isFullWidth ? 'xl:col-span-8 2xl:col-span-8' : 'xl:col-span-2'} overflow-hidden`}>
          <div className="flex gap-1 px-3 pt-3 border-b border-neutral-100 dark:border-neutral-700 overflow-x-auto">
            {tabs.map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className={`px-3.5 py-2 text-xs font-semibold whitespace-nowrap rounded-t-lg border-b-2 transition-colors ${tab === k ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400' : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'}`}>{l}</button>
            ))}
          </div>
          <div className="p-5">
            {tab === 'history' && <HistoryTab ticket={safeTicket} meta={meta} me={me} reload={load} />}
            {tab === 'tasks' && <TasksTab ticket={safeTicket} meta={meta} me={me} reload={load} />}
            {tab === 'timers' && <TimersTab ticket={safeTicket} meta={meta} me={me} reload={load} />}
            {tab === 'attachments' && <AttachmentsTab ticket={safeTicket} meta={meta} me={me} reload={load} />}
            {tab === 'drafts' && <DraftsTab ticket={safeTicket} meta={meta} me={me} reload={load} />}
            {tab === 'audit' && <AuditTab ticket={safeTicket} meta={meta} />}
          </div>
        </div>

        <div className={`${isFullWidth ? 'xl:col-span-4 2xl:col-span-4' : ''} space-y-4`}>
          <div className={`${card} p-5`}>
            <h3 className="text-xs font-bold text-neutral-900 dark:text-white mb-2 flex items-center gap-1.5"><Target size={14} className="text-emerald-600" /> Identyfikacja i umowa</h3>
            <div className={isFullWidth ? 'grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-0.5' : ''}>
              <Row label="Kanał">{t.channel}</Row>
              <Row label="Wpływ">{fmtDT(t.received_at)}</Row>
              <Row label="Wystąpienie">{t.occurred_at ? fmtDT(t.occurred_at) : null}</Row>
              <Row label="Zgłaszający">{[t.reporter, t.contact_person].filter(Boolean).join(' / ')}</Row>
              <Row label="Jednostka">{t.pkp_unit}</Row>
              <Row label="Umowa">{t.contract?.contract_number}</Row>
              <Row label="Zadanie">{t.contract?.task_name}</Row>
              <Row label="Gwarancja ETA">{t.contract ? `${fmtD(t.contract.eta_warranty_start)} – ${fmtD(t.contract.eta_warranty_end)}` : null}</Row>
              <Row label="Podstawa">{t.warranty_basis}</Row>
              <Row label="Branża">{t.branch}</Row>
              <Row label="Wpływ na ruch">{t.traffic_impact}</Row>
              {t.reopened_count > 0 && <Row label="Wznowienia">{t.reopened_count}</Row>}
            </div>
          </div>

          <div className={`${card} p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5"><Cpu size={14} className="text-emerald-600" /> Produkt ETA i Usterka w Dashboardzie</h3>
              {open && p.ticket_write && (
                <button
                  type="button"
                  onClick={() => setModal('link_product')}
                  className="text-[11px] font-semibold text-emerald-600 hover:underline"
                >
                  {devices.length ? 'Zmień / Utwórz usterkę' : '+ Podłącz produkt'}
                </button>
              )}
            </div>
            {!devices.length ? (
              <div className="text-xs text-neutral-400">
                Brak podłączonego produktu z bazy głównej ETA. Kliknij <b>„Podłącz produkt ETA”</b>, aby przypisać produkt i opcjonalnie utworzyć usterkę w głównym Dashboardzie.
              </div>
            ) : (
              devices.map((d) => {
                const pid = d.product_id || t.product_id;
                return (
                  <div key={d.id} className="py-2 border-b border-neutral-100 dark:border-neutral-700/50 last:border-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Link to={`/warranty/tickets?device_id=${d.id}`} className="text-xs font-semibold text-neutral-800 dark:text-neutral-100 hover:text-emerald-600">{d.name}</Link>
                      {pid && (
                        <Link
                          to={`/products/${pid}`}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline shrink-0"
                        >
                          Przejdź do produktu w Dashboardzie <ExternalLink size={11} />
                        </Link>
                      )}
                    </div>
                    <div className="text-[11px] text-neutral-400">{[d.serial_number && `SN ${d.serial_number}`, d.location, pid && `Produkt ETA #${pid}`].filter(Boolean).join(' · ')}</div>
                  </div>
                );
              })
            )}

            {t.main_issue || t.main_issue_number ? (
              <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-xs space-y-1">
                <div className="text-[10px] font-bold uppercase text-blue-700 dark:text-blue-300">
                  Powiązana Usterka w głównym Dashboardzie
                </div>
                <div className="font-bold text-neutral-900 dark:text-white flex items-center justify-between">
                  <span className="font-mono">{t.main_issue?.issue_number || t.main_issue_number}</span>
                  {t.main_issue?.status && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200">
                      {t.main_issue.status}
                    </span>
                  )}
                </div>
                <Link to="/issues" className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-block pt-0.5">
                  Otwórz w module Usterki Dashboardu →
                </Link>
              </div>
            ) : (
              open && p.ticket_write && t.linked_product && (
                <button
                  type="button"
                  onClick={() => setModal('create_dashboard_issue')}
                  className="w-full py-2 px-3 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition-colors"
                >
                  + Zatwierdź i utwórz Usterkę w głównym Dashboardzie
                </button>
              )
            )}
          </div>

          <div className={`${card} p-5`}>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5"><Building2 size={14} className="text-emerald-600" /> Producent / podwykonawca</h3>
              {open && p.liability_approve && (
                <button
                  type="button"
                  onClick={() => setModal('liability')}
                  className="text-[11px] font-semibold text-emerald-600 hover:underline"
                >
                  {t.vendor ? 'Zmień podmiot' : '+ Wyszukaj i wybierz'}
                </button>
              )}
            </div>
            <Row label="Nazwa firmy">{t.vendor ? `${t.vendor.name} (${t.vendor.type || 'Producent'})` : null}</Row>
            <Row label="Osoba kontaktowa">{t.vendor?.contact_person}</Row>
            <Row label="Kontakt">{[t.vendor?.email, t.vendor?.phone].filter(Boolean).join(' · ')}</Row>
            <Row label="Deklaracja: odpowiedź">{t.vendor_declared_response_due ? fmtDT(t.vendor_declared_response_due) : null}</Row>
            <Row label="Deklaracja: naprawa">{t.vendor_declared_fix_due ? fmtDT(t.vendor_declared_fix_due) : null}</Row>
          </div>

          {/* Ewidencja wymiany komponentów / podzespołów (Component Swap Log) */}
          <div className={`${card} p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                <Wrench size={14} className="text-orange-600" /> Ewidencja wymiany komponentów ({(t.component_swaps || []).length})
              </h3>
              {open && p.ticket_write && (
                <button
                  type="button"
                  onClick={() => setModal('component_swap')}
                  className="text-[11px] font-semibold text-orange-600 hover:underline"
                >
                  + Zarejestruj wymianę
                </button>
              )}
            </div>
            {!(t.component_swaps && t.component_swaps.length > 0) ? (
              <div className="text-xs text-neutral-400">
                Brak zarejestrowanych wymian podzespołów w tej sprawie. Kliknij <b>„+ Zarejestruj wymianę”</b> lub uzupełnij podczas Kroku 5 (Realizacja).
              </div>
            ) : (
              <div className="space-y-2">
                {t.component_swaps.map((sw) => (
                  <div
                    key={sw.id}
                    className="p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-700 text-xs space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-neutral-900 dark:text-white">{sw.component_name}</span>
                      {open && p.ticket_write && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (!window.confirm(`Usunąć wpis wymiany komponentu "${sw.component_name}"?`)) return;
                            try {
                              await api.delete(`/warranty/component-swaps/${sw.id}`);
                              toast.success('Usunięto wpis wymiany komponentu');
                              load();
                            } catch (e) {
                              toast.error(errMsg(e));
                            }
                          }}
                          className="text-neutral-400 hover:text-red-500 p-0.5"
                          title="Usuń wpis"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px]">
                      <div>
                        <span className="text-neutral-400">Zdemontowany S/N: </span>
                        <b className="font-mono text-red-600 dark:text-red-400">{sw.old_serial_number || 'brak'}</b>
                      </div>
                      <div>
                        <span className="text-neutral-400">Zamontowany S/N: </span>
                        <b className="font-mono text-emerald-600 dark:text-emerald-400">{sw.new_serial_number || 'brak'}</b>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-neutral-500 pt-0.5">
                      <span className="px-1.5 py-0.5 rounded bg-orange-100/70 dark:bg-orange-950/60 text-orange-800 dark:text-orange-300 font-semibold">
                        {sw.old_part_status || 'Do ekspertyzy / RMA'}
                      </span>
                      <span>{sw.swapped_at ? fmtDT(sw.swapped_at) : ''}</span>
                    </div>
                    {sw.notes && <div className="text-[11px] text-neutral-500 italic">{sw.notes}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={`${card} p-5`}>
            <h3 className="text-xs font-bold text-neutral-900 dark:text-white mb-2 flex items-center gap-1.5"><Gavel size={14} className="text-emerald-600" /> Odpowiedzialność i zakończenie</h3>
            <div className={isFullWidth ? 'grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-0.5' : ''}>
              <Row label="Rozstrzygnięcie">{t.liability}</Row>
              <Row label="Przyczyna usterki">{t.failure_cause}</Row>
              <Row label="Zatwierdzono">{t.liability_approved_at ? fmtDT(t.liability_approved_at) : null}</Row>
              <Row label="Rozwiązanie">{t.resolution_type}</Row>
              <Row label="Data naprawy">{t.repair_date ? fmtDT(t.repair_date) : null}</Row>
              <Row label="Protokół">{t.protocol_number}</Row>
              <Row label="Weryfikacja">{t.verification_result}</Row>
              <Row label="Koszt obsługi">{t.service_cost ? `${Number(t.service_cost).toFixed(2)} PLN` : null}</Row>
              <Row label="Zamknięto">{t.closed_at ? fmtDT(t.closed_at) : null}</Row>
            </div>
            {t.liability_evidence && <div className="text-[11px] text-neutral-500 py-1.5 whitespace-pre-wrap border-t border-neutral-100 dark:border-neutral-700/50 mt-1.5">Dowód: {t.liability_evidence}</div>}
          </div>
        </div>
      </div>

      {modal === 'status' && <StatusModal ticket={t} meta={meta} me={me} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'assign' && <AssignModal ticket={t} meta={meta} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'flags' && <FlagsModal ticket={t} meta={meta} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'liability' && <LiabilityModal ticket={t} meta={meta} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'realization' && (
        <RealizationModal
          ticket={t}
          onClose={() => setModal(null)}
          onDone={done}
          onNavigateTab={(tabKey) => {
            setTab(tabKey);
            setModal(null);
          }}
        />
      )}
      {modal === 'verification' && (
        <VerificationModal
          ticket={safeTicket}
          meta={meta}
          onClose={() => setModal(null)}
          onDone={done}
          onRefresh={load}
          onNavigateTab={(tabKey) => {
            setTab(tabKey);
            setModal(null);
          }}
        />
      )}
      {modal === 'close' && (
        <CloseModal
          ticket={t}
          onClose={() => setModal(null)}
          onDone={done}
          onNavigateTab={(tabKey) => {
            setTab(tabKey);
            setModal(null);
          }}
          onOpenModal={(m) => setModal(m)}
        />
      )}
      {modal === 'reopen' && <ReopenModal ticket={t} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'edit' && <EditModal ticket={t} meta={meta} me={me} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'link_product' && <LinkProductModal ticket={t} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'create_dashboard_issue' && <LinkProductModal ticket={t} initialProduct={t.linked_product} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'component_swap' && <ComponentSwapModal ticket={t} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'nudge' && <NudgeModal ticket={t} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'print_export' && <PrintExportModal ticket={safeTicket} meta={meta} onClose={() => setModal(null)} onDone={load} />}
    </div>
  );
};

export default WarrantyTicketDetailPage;
