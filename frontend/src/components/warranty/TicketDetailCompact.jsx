import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft, Save, CheckCheck, UserCog, Flag, Gavel, Lock, RotateCcw,
  Activity, MapPin, Package, Printer, Sparkles, Wrench, BellRing,
  CheckCircle2, AlertTriangle
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import {
  PriorityBadge, StatusBadge, inputCls, fmtDT, toLocalInput, errMsg
} from './common';
import { HistoryTab, TasksTab, AttachmentsTab, DraftsTab, TimersTab, AuditTab } from './TicketTabs';
import {
  StatusModal, AssignModal, FlagsModal, LiabilityModal, CloseModal, ReopenModal,
  LinkProductModal, RealizationModal, VerificationModal, ComponentSwapModal, NudgeModal
} from './TicketModals';
import { PRODUCT_OUTSIDE_ETA_FLAG, hasProductOutsideEtaBypass } from './ticketDetailHelpers';

// OPCJA 5: KONSOLA ERP / ARKUSZ PRO (BEZ KROKÓW I BEZ POP-UPÓW EDYCJI)
// Wszystkie pola sprawy (w tym Realizacja, Weryfikacja, Odpowiedzialność, Przyczyna usterki)
// są od razu aktywnymi komórkami w gęstym arkuszu ERP (Ctrl+S zapisuje całość),
// a operacje zaawansowane otwierają się jako wbudowany panel konsoli ERP!
const TicketDetailCompact = ({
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
  reparsing
}) => {
  const manage = Boolean(me?.perms?.ticket_manage);
  const canWrite = Boolean(open && p.ticket_write);
  const hasBypass = hasProductOutsideEtaBypass(t);
  const [rightTab, setRightTab] = useState('tasks'); // 'tasks' | 'timers' | 'attachments' | 'drafts' | 'audit'
  const [erpTool, setErpTool] = useState(null); // 'status' | 'assign' | 'flags' | 'link_product' | 'liability' | 'realization' | 'verification' | 'component_swap' | 'nudge' | 'close' | 'reopen' | null
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const toggleErpTool = (tool) => setErpTool((prev) => (prev === tool ? null : tool));

  const [f, setF] = useState({
    title: t.title || '',
    description: t.description || '',
    priority: t.priority || 'P3',
    channel: t.channel || '',
    contract_id: t.contract_id || '',
    vendor_id: t.vendor_id || '',
    warranty_basis: t.warranty_basis || '',
    reporter: t.reporter || '',
    contact_person: t.contact_person || '',
    pkp_unit: t.pkp_unit || '',
    location_text: t.location_text || '',
    line_number: t.line_number || '',
    kilometer: t.kilometer || '',
    station: t.station || '',
    branch: t.branch || '',
    next_action: t.next_action || '',
    next_action_due: toLocalInput(t.next_action_due),
    protocol_number: t.protocol_number || '',
    service_cost: t.service_cost ?? '',
    liability: t.liability || '',
    failure_cause: t.failure_cause || '',
    resolution_type: t.resolution_type || '',
    repair_date: toLocalInput(t.repair_date),
    verification_result: t.verification_result || ''
  });

  useEffect(() => {
    setF({
      title: t.title || '',
      description: t.description || '',
      priority: t.priority || 'P3',
      channel: t.channel || '',
      contract_id: t.contract_id || '',
      vendor_id: t.vendor_id || '',
      warranty_basis: t.warranty_basis || '',
      reporter: t.reporter || '',
      contact_person: t.contact_person || '',
      pkp_unit: t.pkp_unit || '',
      location_text: t.location_text || '',
      line_number: t.line_number || '',
      kilometer: t.kilometer || '',
      station: t.station || '',
      branch: t.branch || '',
      next_action: t.next_action || '',
      next_action_due: toLocalInput(t.next_action_due),
      protocol_number: t.protocol_number || '',
      service_cost: t.service_cost ?? '',
      liability: t.liability || '',
      failure_cause: t.failure_cause || '',
      resolution_type: t.resolution_type || '',
      repair_date: toLocalInput(t.repair_date),
      verification_result: t.verification_result || ''
    });
    setDirty(false);
  }, [t.id, t.updated_at]);

  const setField = (k) => (e) => {
    setF((prev) => ({ ...prev, [k]: e.target.value }));
    setDirty(true);
  };

  const handleSaveSheet = async () => {
    if (!canWrite) return;
    setSaving(true);
    try {
      const body = { ...f };
      if (!manage) {
        delete body.priority;
        delete body.contract_id;
        delete body.warranty_basis;
      }
      await api.put(`/warranty/tickets/${t.id}`, body);
      toast.success('Zapisano arkusz sprawy');
      setDirty(false);
      load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && dirty && canWrite) {
        e.preventDefault();
        handleSaveSheet();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const markOutsideEta = async () => {
    try {
      await api.post(`/warranty/tickets/${t.id}/flags`, { add: [PRODUCT_OUTSIDE_ETA_FLAG] });
      toast.success('Oznaczono: Produkt spoza bazy ETA (uzupełnię później)');
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const cellInput = `${inputCls} py-1 px-2 text-[11px] rounded-lg`;

  return (
    <div className="space-y-2.5">
      {/* Górny pasek konsoli z zapisem Ctrl+S i akcjami specjalnymi */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link to="/warranty/tickets" className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500">
            <ArrowLeft size={14} />
          </Link>
          <span className="font-mono text-xs font-extrabold text-emerald-700 dark:text-emerald-400">{t.ticket_number}</span>
          <StatusBadge s={t.status} />
          <PriorityBadge p={t.priority} />
          <span className="text-[11px] text-neutral-400 hidden sm:inline">Wpływ: {fmtDT(t.received_at)}</span>
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          {canWrite && (
            <button
              type="button"
              onClick={handleSaveSheet}
              disabled={saving || !dirty}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                dirty
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-400 cursor-default'
              }`}
            >
              <Save size={12} /> {saving ? 'Zapis...' : dirty ? 'Zapisz arkusz (Ctrl+S)' : 'Zapisano'}
            </button>
          )}
          {canWrite && !t.confirmed_at && (
            <button type="button" onClick={handleConfirmReceipt} className="px-2 py-1 rounded-md bg-emerald-600 text-white text-[10px] font-bold inline-flex items-center gap-1">
              <CheckCheck size={11} /> Potwierdź
            </button>
          )}
          {canWrite && (
            <>
              <button type="button" onClick={() => toggleErpTool('status')} className={`px-2 py-1 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 ${erpTool === 'status' ? 'bg-emerald-600 text-white border-emerald-600' : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}><Activity size={11} /> Status</button>
              {p.ticket_manage && <button type="button" onClick={() => toggleErpTool('assign')} className={`px-2 py-1 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 ${erpTool === 'assign' ? 'bg-emerald-600 text-white border-emerald-600' : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}><UserCog size={11} /> Osoby ({people.ownersLabel})</button>}
              <button type="button" onClick={() => toggleErpTool('flags')} className={`px-2 py-1 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 ${erpTool === 'flags' ? 'bg-emerald-600 text-white border-emerald-600' : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}><Flag size={11} /> Flagi</button>
              <button type="button" onClick={() => toggleErpTool('link_product')} className={`px-2 py-1 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 ${erpTool === 'link_product' ? 'bg-emerald-600 text-white border-emerald-600' : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}><Package size={11} /> Produkt ({safeTicket.devices.length})</button>
              {!hasBypass && safeTicket.devices.length === 0 && (
                <button type="button" onClick={markOutsideEta} className="px-2 py-1 rounded-md border border-amber-300 dark:border-amber-800 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                  Spoza bazy ETA
                </button>
              )}
              {p.liability_approve && <button type="button" onClick={() => toggleErpTool('liability')} className={`px-2 py-1 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 ${erpTool === 'liability' ? 'bg-emerald-600 text-white border-emerald-600' : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}><Gavel size={11} /> Odpow.</button>}
              <button type="button" onClick={() => toggleErpTool('realization')} className={`px-2 py-1 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 ${erpTool === 'realization' ? 'bg-emerald-600 text-white border-emerald-600' : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}><Wrench size={11} /> Realiz.+BOM</button>
              <button type="button" onClick={() => toggleErpTool('verification')} className={`px-2 py-1 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 ${erpTool === 'verification' ? 'bg-emerald-600 text-white border-emerald-600' : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}><CheckCircle2 size={11} /> Weryf.+PDF</button>
              <button type="button" onClick={() => toggleErpTool('component_swap')} className={`px-2 py-1 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 ${erpTool === 'component_swap' ? 'bg-orange-600 text-white border-orange-600' : 'border-neutral-200 dark:border-neutral-700 text-orange-600 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}><Wrench size={11} /> Wymiana</button>
              <button type="button" onClick={() => toggleErpTool('nudge')} className={`px-2 py-1 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 ${erpTool === 'nudge' ? 'bg-amber-600 text-white border-amber-600' : 'border-neutral-200 dark:border-neutral-700 text-amber-600 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}><BellRing size={11} /> Ponagl.</button>
              {t.channel === 'email' && <button type="button" disabled={reparsing} onClick={handleReparseEmail} className="px-2 py-1 rounded-md border border-neutral-200 dark:border-neutral-700 text-[10px] font-semibold text-amber-500"><Sparkles size={11} className="inline" /> Mail</button>}
            </>
          )}
          <Link to={`/warranty/map?ticket=${t.id}`} className="px-2 py-1 rounded-md border border-neutral-200 dark:border-neutral-700 text-[10px] font-semibold text-emerald-600"><MapPin size={11} className="inline" /> Mapa</Link>
          <button type="button" onClick={() => setModal('print_export')} className="px-2 py-1 rounded-md border border-neutral-200 dark:border-neutral-700 text-[10px] font-semibold"><Printer size={11} className="inline" /> Druk</button>
          {open && p.close && <button type="button" onClick={() => toggleErpTool('close')} className={`px-2 py-1 rounded-md border text-[10px] font-bold ${erpTool === 'close' ? 'bg-red-600 text-white border-red-600' : 'border-red-200 dark:border-red-900 text-red-600'}`}><Lock size={11} className="inline" /> Zamknij ({workflow.checklistDoneCount}/7)</button>}
          {!open && p.close && <button type="button" onClick={() => toggleErpTool('reopen')} className="px-2 py-1 rounded-md bg-emerald-600 text-white text-[10px] font-bold"><RotateCcw size={11} className="inline" /> Wznów</button>}
        </div>
      </div>

      {/* Wbudowany panel konsoli ERP (otwierany bezpośrednio pod paskiem narzędzi zamiast pop-upu) */}
      {erpTool === 'status' && <StatusModal inline ticket={t} meta={meta} me={me} onClose={() => setErpTool(null)} onDone={() => { setErpTool(null); load(); }} />}
      {erpTool === 'assign' && <AssignModal inline ticket={t} meta={meta} onClose={() => setErpTool(null)} onDone={() => { setErpTool(null); load(); }} />}
      {erpTool === 'flags' && <FlagsModal inline ticket={t} meta={meta} onClose={() => setErpTool(null)} onDone={() => { setErpTool(null); load(); }} />}
      {erpTool === 'link_product' && <LinkProductModal inline ticket={t} onClose={() => setErpTool(null)} onDone={() => { setErpTool(null); load(); }} />}
      {erpTool === 'liability' && <LiabilityModal inline ticket={t} meta={meta} onClose={() => setErpTool(null)} onDone={() => { setErpTool(null); load(); }} />}
      {erpTool === 'realization' && <RealizationModal inline ticket={t} onClose={() => setErpTool(null)} onDone={() => { setErpTool(null); load(); }} onNavigateTab={(k) => { setRightTab(k); setErpTool(null); }} />}
      {erpTool === 'verification' && <VerificationModal inline ticket={safeTicket} meta={meta} onClose={() => setErpTool(null)} onDone={() => { setErpTool(null); load(); }} onRefresh={load} onNavigateTab={(k) => { setRightTab(k); setErpTool(null); }} />}
      {erpTool === 'component_swap' && <ComponentSwapModal inline ticket={t} onClose={() => setErpTool(null)} onDone={() => { setErpTool(null); load(); }} />}
      {erpTool === 'nudge' && <NudgeModal inline ticket={t} onClose={() => setErpTool(null)} onDone={() => { setErpTool(null); load(); }} />}
      {erpTool === 'close' && <CloseModal inline ticket={t} onClose={() => setErpTool(null)} onDone={() => { setErpTool(null); load(); }} onNavigateTab={(k) => { setRightTab(k); setErpTool(null); }} onOpenModal={(m) => setErpTool(m)} />}
      {erpTool === 'reopen' && <ReopenModal inline ticket={t} onClose={() => setErpTool(null)} onDone={() => { setErpTool(null); load(); }} />}

      {warnings.length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-1.5 flex flex-wrap gap-x-4 gap-y-1">
          {warnings.map((w, i) => (
            <span key={i} className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1">
              <AlertTriangle size={11} /> {w.text}
            </span>
          ))}
        </div>
      )}

      {/* EDYTOWALNY ARKUSZ FORMULARZOWY ERP (wszystkie pola od razu aktywne!) */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 space-y-2">
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-6 gap-2">
          <div className="col-span-2">
            <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">Tytuł sprawy</label>
            <input disabled={!canWrite} className={cellInput} value={f.title} onChange={setField('title')} />
          </div>
          {manage && (
            <div>
              <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">Priorytet</label>
              <select disabled={!canWrite} className={cellInput} value={f.priority} onChange={setField('priority')}>
                {Object.entries(meta?.priorities || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          )}
          {manage && (
            <div>
              <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">Kontrakt</label>
              <select disabled={!canWrite} className={cellInput} value={f.contract_id} onChange={setField('contract_id')}>
                <option value="">- brak -</option>
                {(meta?.contracts || []).map((c) => <option key={c.id} value={c.id}>{c.contract_number}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">Producent</label>
            <select disabled={!canWrite} className={cellInput} value={f.vendor_id} onChange={setField('vendor_id')}>
              <option value="">- brak -</option>
              {(meta?.vendors || []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
          {manage && (
            <div>
              <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">Podstawa gwar.</label>
              <select disabled={!canWrite} className={cellInput} value={f.warranty_basis} onChange={setField('warranty_basis')}>
                <option value="">-</option>
                <option>w gwarancji ETA</option>
                <option>po gwarancji</option>
                <option>nieustalone</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">Obiekt / Lokalizacja</label>
            <input disabled={!canWrite} className={cellInput} value={f.location_text} onChange={setField('location_text')} />
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">Linia / Stacja</label>
            <input disabled={!canWrite} className={cellInput} value={f.line_number} onChange={setField('line_number')} />
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">km</label>
            <input disabled={!canWrite} className={cellInput} value={f.kilometer} onChange={setField('kilometer')} />
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">Jednostka</label>
            <input disabled={!canWrite} className={cellInput} value={f.pkp_unit} onChange={setField('pkp_unit')} />
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">Zgłaszający</label>
            <input disabled={!canWrite} className={cellInput} value={f.reporter} onChange={setField('reporter')} />
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">Branża</label>
            <input disabled={!canWrite} className={cellInput} value={f.branch} onChange={setField('branch')} />
          </div>

          <div className="col-span-2">
            <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">Następne działanie</label>
            <input disabled={!canWrite} className={cellInput} value={f.next_action} onChange={setField('next_action')} />
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">Termin działania</label>
            <input disabled={!canWrite} type="datetime-local" className={cellInput} value={f.next_action_due} onChange={setField('next_action_due')} />
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">Nr protokołu</label>
            <input disabled={!canWrite} className={cellInput} value={f.protocol_number} onChange={setField('protocol_number')} />
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">Koszt (PLN)</label>
            <input disabled={!canWrite} type="number" step="0.01" className={cellInput} value={f.service_cost} onChange={setField('service_cost')} />
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">Kanał</label>
            <select disabled={!canWrite} className={cellInput} value={f.channel} onChange={setField('channel')}>
              {(meta?.channels || []).map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>

        {/* Sekcja Realizacji, Diagnostyki i Weryfikacji bezpośrednio jako wiersz komórek ERP (bez otwierania okienka!) */}
        <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-6 gap-2">
          <div>
            <label className="block text-[9px] font-bold uppercase text-emerald-600 mb-0.5">Odpowiedzialność (Krok 4)</label>
            <select disabled={!canWrite} className={cellInput} value={f.liability} onChange={setField('liability')}>
              <option value="">- nieustalona -</option>
              {(meta?.liabilities || []).map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>
          <div className="col-span-2">
            <label className="block text-[9px] font-bold uppercase text-emerald-600 mb-0.5">Przyczyna usterki (Krok 4)</label>
            <input disabled={!canWrite} className={cellInput} placeholder="Diagnoza techniczna..." value={f.failure_cause} onChange={setField('failure_cause')} />
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-blue-600 mb-0.5">Rodzaj rozwiązania (Krok 5)</label>
            <input
              disabled={!canWrite}
              list="erp-resolution-types"
              className={cellInput}
              placeholder="np. Naprawa, Wymiana..."
              value={f.resolution_type}
              onChange={setField('resolution_type')}
            />
            <datalist id="erp-resolution-types">
              {['Naprawa', 'Wymiana urządzenia', 'Wymiana podzespołu', 'Regulacja / konfiguracja', 'Aktualizacja oprogramowania', 'Brak usterki', 'Usterka zewnętrzna - bez ingerencji'].map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-blue-600 mb-0.5">Data naprawy (Krok 5)</label>
            <input disabled={!canWrite} type="datetime-local" className={cellInput} value={f.repair_date} onChange={setField('repair_date')} />
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-teal-600 mb-0.5">Wynik weryfikacji (Krok 6)</label>
            <input disabled={!canWrite} className={cellInput} placeholder="Efekt testów po naprawie..." value={f.verification_result} onChange={setField('verification_result')} />
          </div>
        </div>

        <div>
          <label className="block text-[9px] font-bold uppercase text-neutral-400 mb-0.5">Opis usterki</label>
          <textarea disabled={!canWrite} rows={2} className={cellInput} value={f.description} onChange={setField('description')} />
        </div>
      </div>

      {/* Dolna 2-kolumnowa konsola: Lewa = Historia na stałe | Prawa = Zadania / Terminy / Pliki / Pisma / Audyt */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5 items-start">
        <div className="xl:col-span-7 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-500 mb-2">
            Dziennik zdarzeń i wpisy ({safeTicket.events.length})
          </div>
          <HistoryTab ticket={safeTicket} meta={meta} me={me} reload={load} />
        </div>

        <div className="xl:col-span-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
          <div className="flex gap-1 px-2 pt-1.5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/60 overflow-x-auto">
            {[
              ['tasks', `Zadania (${safeTicket.tasks.filter((x) => !x.done_at).length})`],
              ['timers', `Terminy (${safeTicket.timers.filter((x) => ['running', 'breached'].includes(x.state)).length})`],
              ['attachments', `Pliki (${safeTicket.attachments.length})`],
              ['drafts', `Pisma (${safeTicket.drafts.length})`],
              ['audit', 'Audyt']
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setRightTab(k)}
                className={`px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap border-b-2 transition-colors ${
                  rightTab === k
                    ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400'
                    : 'border-transparent text-neutral-500 hover:text-neutral-800'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className="p-3.5">
            {rightTab === 'tasks' && <TasksTab ticket={safeTicket} meta={meta} me={me} reload={load} />}
            {rightTab === 'timers' && <TimersTab ticket={safeTicket} meta={meta} me={me} reload={load} />}
            {rightTab === 'attachments' && <AttachmentsTab ticket={safeTicket} meta={meta} me={me} reload={load} />}
            {rightTab === 'drafts' && <DraftsTab ticket={safeTicket} meta={meta} me={me} reload={load} />}
            {rightTab === 'audit' && <AuditTab ticket={safeTicket} meta={meta} />}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TicketDetailCompact;
