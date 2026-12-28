import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft, AlertTriangle, CheckCheck, UserCog, Gavel, Lock, RotateCcw,
  MapPin, Package, Printer, ExternalLink, Sparkles, Wrench, BellRing,
  Trash2, Save, Check, MessageSquare, CheckCircle2
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import {
  PriorityBadge, StatusBadge, card, inputCls, btnPrimary, btnGhost,
  fmtDT, toLocalInput, errMsg
} from './common';
import { HistoryTab, TasksTab, AttachmentsTab, DraftsTab, TimersTab, AuditTab } from './TicketTabs';
import {
  StatusModal, AssignModal, LiabilityModal, RealizationModal,
  VerificationModal, ComponentSwapModal, CloseModal, ReopenModal,
  LinkProductModal, NudgeModal
} from './TicketModals';
import { PRODUCT_OUTSIDE_ETA_FLAG, hasProductOutsideEtaBypass } from './ticketDetailHelpers';

// OPCJA 2: HELPDESK (ZENDESK-STYLE)
// Bez paska "Krok 1..7" i bez tradycyjnych wyskakujących okienek (pop-upów):
// - Centrum: rozmowa / dziennik aktywności + rozkładany dok operacyjny INLINE (Realizacja, Weryfikacja, Odpowiedzialność, Zamknięcie)
// - Prawy panel: bezpośrednia edycja pól INLINE (Status, Priorytet, Kontrakt, Producent,
//   Lokalizacja, Następne działanie, klikalne chipy flag, produkt spoza bazy ETA)
const TicketDetailWorkspace = ({
  t,
  safeTicket,
  meta,
  me,
  p,
  open,
  warnings,
  people,
  tabs,
  tab,
  setTab,
  setModal,
  load,
  handleConfirmReceipt,
  handleReparseEmail,
  reparsing,
  handleDeleteSwap
}) => {
  const manage = Boolean(me?.perms?.ticket_manage);
  const canWrite = Boolean(open && p.ticket_write);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [activeTool, setActiveTool] = useState(null); // 'status' | 'assign' | 'liability' | 'realization' | 'verification' | 'component_swap' | 'link_product' | 'nudge' | 'close' | 'reopen' | null
  const toggleTool = (tool) => setActiveTool((prev) => (prev === tool ? null : tool));
  const [form, setForm] = useState({
    priority: t.priority || 'P3',
    contract_id: t.contract_id || '',
    vendor_id: t.vendor_id || '',
    warranty_basis: t.warranty_basis || '',
    location_text: t.location_text || '',
    line_number: t.line_number || '',
    kilometer: t.kilometer || '',
    next_action: t.next_action || '',
    next_action_due: toLocalInput(t.next_action_due),
    reporter: t.reporter || '',
    contact_person: t.contact_person || '',
    pkp_unit: t.pkp_unit || ''
  });

  useEffect(() => {
    setForm({
      priority: t.priority || 'P3',
      contract_id: t.contract_id || '',
      vendor_id: t.vendor_id || '',
      warranty_basis: t.warranty_basis || '',
      location_text: t.location_text || '',
      line_number: t.line_number || '',
      kilometer: t.kilometer || '',
      next_action: t.next_action || '',
      next_action_due: toLocalInput(t.next_action_due),
      reporter: t.reporter || '',
      contact_person: t.contact_person || '',
      pkp_unit: t.pkp_unit || ''
    });
    setDirty(false);
  }, [t.id, t.updated_at]);

  const setField = (k, v) => {
    setForm((prev) => ({ ...prev, [k]: v }));
    setDirty(true);
  };

  const saveInline = async () => {
    setSaving(true);
    try {
      const body = { ...form };
      if (!manage) {
        delete body.priority;
        delete body.contract_id;
        delete body.warranty_basis;
      }
      await api.put(`/warranty/tickets/${t.id}`, body);
      toast.success('Zapisano właściwości sprawy');
      setDirty(false);
      load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const toggleFlag = async (flagName) => {
    if (!canWrite) return;
    const currentFlags = t.flags || t.aux_flags || [];
    const has = currentFlags.includes(flagName);
    try {
      await api.post(`/warranty/tickets/${t.id}/flags`, has ? { remove: [flagName] } : { add: [flagName] });
      toast.success(has ? `Zdjęto flagę: ${flagName}` : `Dodano flagę: ${flagName}`);
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const currentFlags = t.flags || t.aux_flags || [];
  const allFlagOptions = Array.from(new Set([...(meta?.aux_flags || []), PRODUCT_OUTSIDE_ETA_FLAG]));
  const hasBypass = hasProductOutsideEtaBypass(t);

  return (
    <div className="space-y-3">
      {/* Smukły nagłówek rozmowy Helpdesk */}
      <div className={`${card} px-4 py-3 flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/warranty/tickets?open=1"
            className="p-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-emerald-600"
            title="Wróć do kolejki"
          >
            <ArrowLeft size={16} />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-sm font-extrabold text-emerald-700 dark:text-emerald-400">{t.ticket_number}</span>
              <StatusBadge s={t.status} />
              <PriorityBadge p={t.priority} />
              <span className="text-[11px] text-neutral-400">Wpływ: {fmtDT(t.received_at)}</span>
            </div>
            <h1 className="text-base font-bold text-neutral-900 dark:text-white truncate mt-0.5">
              {t.title || 'Sprawa gwarancyjna'}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {canWrite && !t.confirmed_at && (
            <button type="button" onClick={handleConfirmReceipt} className={btnPrimary}>
              <CheckCheck size={14} /> Potwierdź przyjęcie
            </button>
          )}
          {canWrite && (
            <>
              <button
                type="button"
                onClick={() => toggleTool('realization')}
                className={activeTool === 'realization' ? btnPrimary : btnGhost}
              >
                <Wrench size={14} /> Realizacja
              </button>
              <button
                type="button"
                onClick={() => toggleTool('verification')}
                className={activeTool === 'verification' ? btnPrimary : btnGhost}
              >
                <CheckCircle2 size={14} className={activeTool === 'verification' ? 'text-white' : 'text-blue-600'} /> Weryfikacja / PDF
              </button>
              <button
                type="button"
                onClick={() => toggleTool('nudge')}
                className={activeTool === 'nudge' ? btnPrimary : btnGhost}
              >
                <BellRing size={14} className={activeTool === 'nudge' ? 'text-white' : 'text-amber-600'} /> Ponaglenie
              </button>
            </>
          )}
          <Link to={`/warranty/map?ticket=${t.id}`} className={btnGhost}>
            <MapPin size={14} className="text-emerald-600" /> Mapa
          </Link>
          <button type="button" onClick={() => setModal('print_export')} className={btnGhost}>
            <Printer size={14} /> Druk
          </button>
          {open && p.close && (
            <button
              type="button"
              onClick={() => toggleTool('close')}
              className={activeTool === 'close' ? btnPrimary : btnGhost}
            >
              <Lock size={14} /> Zamknij
            </button>
          )}
          {!open && p.close && (
            <button
              type="button"
              onClick={() => toggleTool('reopen')}
              className={btnPrimary}
            >
              <RotateCcw size={14} /> Wznów
            </button>
          )}
        </div>
      </div>

      {/* Główny układ 2-panelowy Helpdesk: Lewa/Centrum = Konwersacja, Dok Roboczy Inline i Praca | Prawa = Edytowalne Właściwości Inline */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* CENTRUM (8 kolumn): Ostrzeżenia, Dok Roboczy Inline, Treść zgłoszenia, Konwersacja / Zakładki */}
        <div className="xl:col-span-8 space-y-3">
          {warnings.length > 0 && (
            <div className="space-y-1.5">
              {warnings.map((w, i) => (
                <div key={i} className="flex items-center gap-2 text-xs font-semibold rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 px-3.5 py-2">
                  <AlertTriangle size={14} className="shrink-0" /> {w.text}
                </div>
              ))}
            </div>
          )}

          {/* Rozkładany dok operacyjny Helpdesk bezpośrednio w kolumnie rozmowy (bez wyskakujących okienek!) */}
          {activeTool === 'realization' && (
            <RealizationModal
              inline
              ticket={t}
              onClose={() => setActiveTool(null)}
              onDone={() => { setActiveTool(null); load(); }}
              onNavigateTab={(k) => { setTab(k); setActiveTool(null); }}
            />
          )}
          {activeTool === 'verification' && (
            <VerificationModal
              inline
              ticket={safeTicket}
              meta={meta}
              onClose={() => setActiveTool(null)}
              onDone={() => { setActiveTool(null); load(); }}
              onRefresh={load}
              onNavigateTab={(k) => { setTab(k); setActiveTool(null); }}
            />
          )}
          {activeTool === 'liability' && (
            <LiabilityModal
              inline
              ticket={t}
              meta={meta}
              onClose={() => setActiveTool(null)}
              onDone={() => { setActiveTool(null); load(); }}
            />
          )}
          {activeTool === 'component_swap' && (
            <ComponentSwapModal
              inline
              ticket={t}
              onClose={() => setActiveTool(null)}
              onDone={() => { setActiveTool(null); load(); }}
            />
          )}
          {activeTool === 'link_product' && (
            <LinkProductModal
              inline
              ticket={t}
              onClose={() => setActiveTool(null)}
              onDone={() => { setActiveTool(null); load(); }}
            />
          )}
          {activeTool === 'assign' && (
            <AssignModal
              inline
              ticket={t}
              meta={meta}
              onClose={() => setActiveTool(null)}
              onDone={() => { setActiveTool(null); load(); }}
            />
          )}
          {activeTool === 'status' && (
            <StatusModal
              inline
              ticket={t}
              meta={meta}
              me={me}
              onClose={() => setActiveTool(null)}
              onDone={() => { setActiveTool(null); load(); }}
            />
          )}
          {activeTool === 'nudge' && (
            <NudgeModal
              inline
              ticket={t}
              onClose={() => setActiveTool(null)}
              onDone={() => { setActiveTool(null); load(); }}
            />
          )}
          {activeTool === 'close' && (
            <CloseModal
              inline
              ticket={t}
              onClose={() => setActiveTool(null)}
              onDone={() => { setActiveTool(null); load(); }}
              onNavigateTab={(k) => { setTab(k); setActiveTool(null); }}
              onOpenModal={(m) => setActiveTool(m)}
            />
          )}
          {activeTool === 'reopen' && (
            <ReopenModal
              inline
              ticket={t}
              onClose={() => setActiveTool(null)}
              onDone={() => { setActiveTool(null); load(); }}
            />
          )}

          {/* Pierwszy "dymek" — oryginalna treść zgłoszenia */}
          <div className={`${card} p-4 border-l-4 border-l-emerald-500`}>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                <MessageSquare size={14} className="text-emerald-600" />
                Zgłoszenie pierwotne ({t.reporter || t.contact_person || 'Klient'})
              </span>
              {canWrite && t.channel === 'email' && (
                <button type="button" disabled={reparsing} onClick={handleReparseEmail} className="text-[11px] font-bold text-amber-600 hover:underline inline-flex items-center gap-1">
                  <Sparkles size={12} /> {reparsing ? 'Analizuję...' : 'Auto-uzupełnij z maila'}
                </button>
              )}
            </div>
            <div className="text-xs text-neutral-700 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed">
              {t.description || 'Brak opisu zgłoszenia.'}
            </div>
          </div>

          {/* Strumień aktywności i zakładek roboczych */}
          <div className={`${card} overflow-hidden`}>
            <div className="flex gap-1 px-3 pt-2.5 border-b border-neutral-100 dark:border-neutral-800 overflow-x-auto">
              {tabs.map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTab(k)}
                  className={`px-3.5 py-2 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                    tab === k
                      ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400'
                      : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
            <div className="p-4">
              {tab === 'history' && <HistoryTab ticket={safeTicket} meta={meta} me={me} reload={load} />}
              {tab === 'tasks' && <TasksTab ticket={safeTicket} meta={meta} me={me} reload={load} />}
              {tab === 'timers' && <TimersTab ticket={safeTicket} meta={meta} me={me} reload={load} />}
              {tab === 'attachments' && <AttachmentsTab ticket={safeTicket} meta={meta} me={me} reload={load} />}
              {tab === 'drafts' && <DraftsTab ticket={safeTicket} meta={meta} me={me} reload={load} />}
              {tab === 'audit' && <AuditTab ticket={safeTicket} meta={meta} />}
            </div>
          </div>
        </div>

        {/* PRAWY PANEL (4 kolumny): Bezpośrednia edycja właściwości INLINE (jak Zendesk) */}
        <aside className="xl:col-span-4 space-y-3">
          <div className={`${card} p-4 space-y-3`}>
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100 dark:border-neutral-800">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-neutral-500">
                Właściwości (edycja na żywo)
              </h2>
              {dirty && canWrite && (
                <button
                  type="button"
                  onClick={saveInline}
                  disabled={saving}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                >
                  <Save size={12} /> {saving ? 'Zapis...' : 'Zapisz'}
                </button>
              )}
            </div>

            {/* Status i Osoby */}
            <div className="grid grid-cols-2 gap-2">
              <div className="p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200/70 dark:border-neutral-800">
                <div className="text-[10px] font-bold uppercase text-neutral-400">Status</div>
                <div className="mt-1 flex items-center justify-between gap-1">
                  <StatusBadge s={t.status} />
                  {canWrite && (
                    <button type="button" onClick={() => toggleTool('status')} className="text-[10px] font-bold text-emerald-600 hover:underline">
                      {activeTool === 'status' ? 'Zwiń' : 'Zmień'}
                    </button>
                  )}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200/70 dark:border-neutral-800">
                <div className="text-[10px] font-bold uppercase text-neutral-400">Właściciel</div>
                <div className="mt-1 flex items-center justify-between gap-1 text-xs font-semibold truncate">
                  <span className="truncate">{people.ownersLabel}</span>
                  {open && p.ticket_manage && (
                    <button type="button" onClick={() => toggleTool('assign')} className="text-[10px] font-bold text-blue-600 hover:underline shrink-0">
                      <UserCog size={13} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Pola edytowalne bezpośrednio na stronie (bez okienek!) */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              {manage && (
                <div>
                  <label className="block text-[10px] font-bold uppercase text-neutral-400 mb-1">Priorytet</label>
                  <select disabled={!canWrite} className={inputCls} value={form.priority} onChange={(e) => setField('priority', e.target.value)}>
                    {Object.entries(meta?.priorities || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
              )}
              {manage && (
                <div>
                  <label className="block text-[10px] font-bold uppercase text-neutral-400 mb-1">Kontrakt</label>
                  <select disabled={!canWrite} className={inputCls} value={form.contract_id} onChange={(e) => setField('contract_id', e.target.value)}>
                    <option value="">- brak -</option>
                    {(meta?.contracts || []).map((c) => <option key={c.id} value={c.id}>{c.contract_number}</option>)}
                  </select>
                </div>
              )}
              <div className="col-span-2">
                <label className="block text-[10px] font-bold uppercase text-neutral-400 mb-1">Producent / podwykonawca</label>
                <select disabled={!canWrite} className={inputCls} value={form.vendor_id} onChange={(e) => setField('vendor_id', e.target.value)}>
                  <option value="">- brak -</option>
                  {(meta?.vendors || []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-[10px] font-bold uppercase text-neutral-400 mb-1">Obiekt / lokalizacja</label>
                <input disabled={!canWrite} className={inputCls} value={form.location_text} onChange={(e) => setField('location_text', e.target.value)} />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-neutral-400 mb-1">Linia / stacja</label>
                <input disabled={!canWrite} className={inputCls} value={form.line_number} onChange={(e) => setField('line_number', e.target.value)} />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-neutral-400 mb-1">km</label>
                <input disabled={!canWrite} className={inputCls} value={form.kilometer} onChange={(e) => setField('kilometer', e.target.value)} />
              </div>
              <div className="col-span-2">
                <label className="block text-[10px] font-bold uppercase text-neutral-400 mb-1">Następne działanie</label>
                <input disabled={!canWrite} className={inputCls} value={form.next_action} onChange={(e) => setField('next_action', e.target.value)} />
              </div>
              <div className="col-span-2">
                <label className="block text-[10px] font-bold uppercase text-neutral-400 mb-1">Termin działania</label>
                <input disabled={!canWrite} type="datetime-local" className={inputCls} value={form.next_action_due} onChange={(e) => setField('next_action_due', e.target.value)} />
              </div>
            </div>

            {dirty && canWrite && (
              <button type="button" onClick={saveInline} disabled={saving} className={`${btnPrimary} w-full justify-center`}>
                <Save size={14} /> {saving ? 'Zapisywanie...' : 'Zapisz zmiany w panelu'}
              </button>
            )}

            {/* Klikalne tagi / flagi bez otwierania modala */}
            <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800">
              <div className="text-[10px] font-bold uppercase text-neutral-400 mb-1.5">Tagi / statusy pomocnicze (kliknij aby przełączyć)</div>
              <div className="flex flex-wrap gap-1.5">
                {allFlagOptions.map((fl) => {
                  const active = currentFlags.includes(fl);
                  return (
                    <button
                      key={fl}
                      type="button"
                      disabled={!canWrite}
                      onClick={() => toggleFlag(fl)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-neutral-50 dark:bg-neutral-900 text-neutral-500 border-neutral-200 dark:border-neutral-700 hover:border-emerald-400'
                      }`}
                    >
                      {active && <Check size={10} />}
                      <span>{fl}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Karta Produkt ETA + obejście "spoza bazy" + Wymiany + Odpowiedzialność */}
          <div className={`${card} p-4 space-y-3`}>
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
                <Package size={13} className="text-emerald-600" /> Produkt ETA i Komponenty
              </h3>
              {canWrite && (
                <button type="button" onClick={() => toggleTool('link_product')} className="text-[11px] font-bold text-emerald-600 hover:underline">
                  {activeTool === 'link_product' ? 'Zwiń' : '+ Z bazy ETA'}
                </button>
              )}
            </div>

            {safeTicket.devices.length > 0 ? (
              <div className="space-y-1.5">
                {safeTicket.devices.map((d) => {
                  const pid = d?.product_id || t.product_id;
                  return (
                    <div key={d?.id} className="p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-700 text-xs flex items-center justify-between gap-2">
                      <div className="truncate">
                        <div className="font-bold truncate">{d?.name}</div>
                        {d?.serial_number && <div className="text-[10px] text-neutral-500 font-mono">S/N: {d.serial_number}</div>}
                      </div>
                      {pid && <Link to={`/products/${pid}`} className="text-emerald-600 font-bold shrink-0 inline-flex items-center gap-0.5 text-[11px]">#{pid} <ExternalLink size={10} /></Link>}
                    </div>
                  );
                })}
              </div>
            ) : hasBypass ? (
              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300 font-semibold">
                Oznaczono: Produkt spoza bazy ETA (do uzupełnienia później)
              </div>
            ) : (
              <div className="space-y-2">
                <div className="text-xs text-neutral-500">Brak podłączonego produktu z bazy ETA.</div>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => toggleFlag(PRODUCT_OUTSIDE_ETA_FLAG)}
                    className="w-full py-1.5 px-2.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-[11px] font-bold hover:bg-amber-100"
                  >
                    Produkt spoza bazy ETA (uzupełnię później)
                  </button>
                )}
              </div>
            )}

            <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
              <span className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300">Wymiany komponentów ({safeTicket.component_swaps.length})</span>
              {canWrite && (
                <button type="button" onClick={() => toggleTool('component_swap')} className="text-[11px] font-bold text-orange-600 hover:underline">
                  {activeTool === 'component_swap' ? 'Zwiń' : '+ Dodaj'}
                </button>
              )}
            </div>
            {safeTicket.component_swaps.map((sw) => (
              <div key={sw.id} className="p-2 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 text-[11px] flex items-center justify-between gap-2">
                <span className="truncate"><b>{sw.component_name}</b> ({sw.old_serial_number || '-'} → {sw.new_serial_number || '-'})</span>
                {canWrite && <button type="button" onClick={() => handleDeleteSwap(sw)} className="text-neutral-400 hover:text-red-500"><Trash2 size={12} /></button>}
              </div>
            ))}

            {open && p.liability_approve && (
              <button
                type="button"
                onClick={() => toggleTool('liability')}
                className={`${activeTool === 'liability' ? btnPrimary : btnGhost} w-full justify-center text-xs`}
              >
                <Gavel size={13} /> Odpowiedzialność: {t.liability || 'Nieustalona'}
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};

export default TicketDetailWorkspace;
