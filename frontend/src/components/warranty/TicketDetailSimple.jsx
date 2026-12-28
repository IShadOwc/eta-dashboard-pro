import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, CheckCircle2, Circle, Save, Package, UserCog,
  CheckCheck, Gavel, Wrench, Lock, RotateCcw, Printer, MapPin, BellRing,
  Sparkles, Trash2, ExternalLink, AlertTriangle
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import {
  PriorityBadge, StatusBadge, card, inputCls, btnPrimary, btnGhost,
  fmtDT, errMsg
} from './common';
import { HistoryTab, TasksTab, AttachmentsTab, DraftsTab, TimersTab, AuditTab } from './TicketTabs';
import {
  AssignModal, LinkProductModal, LiabilityModal, RealizationModal,
  VerificationModal, ComponentSwapModal, CloseModal, ReopenModal, NudgeModal
} from './TicketModals';
import { PRODUCT_OUTSIDE_ETA_FLAG, hasProductOutsideEtaBypass } from './ticketDetailHelpers';

// OPCJA 3: PROSTY KREATOR (1 ETAP NA EKRANIE NARAZ — FORMULARZE WBUDOWANE BEZPOŚREDNIO W ETAPY!)
// Prawdziwy asystent liniowy: 5 prostych etapów po lewej, w środku aktywny etap
// z pełnymi formularzami (Realizacja, Weryfikacja, Odpowiedzialność, Zamknięcie itd.) wprost na ekranie bez wyskakujących pop-upów!
const TicketDetailSimple = ({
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
  const [stage, setStage] = useState(1); // 1..5
  const [stage2Panel, setStage2Panel] = useState('assign'); // 'assign' | 'product' | null
  const [stage3Nudge, setStage3Nudge] = useState(false);
  const [stage4Panel, setStage4Panel] = useState('realization'); // 'liability' | 'realization' | 'verification' | 'swap'
  const [saving, setSaving] = useState(false);
  const manage = Boolean(me?.perms?.ticket_manage);
  const canWrite = Boolean(open && p.ticket_write);
  const hasBypass = hasProductOutsideEtaBypass(t);

  const [basicForm, setBasicForm] = useState({
    title: t.title || '',
    description: t.description || '',
    location_text: t.location_text || '',
    line_number: t.line_number || '',
    kilometer: t.kilometer || '',
    pkp_unit: t.pkp_unit || '',
    contract_id: t.contract_id || '',
    reporter: t.reporter || '',
    contact_person: t.contact_person || ''
  });

  useEffect(() => {
    setBasicForm({
      title: t.title || '',
      description: t.description || '',
      location_text: t.location_text || '',
      line_number: t.line_number || '',
      kilometer: t.kilometer || '',
      pkp_unit: t.pkp_unit || '',
      contract_id: t.contract_id || '',
      reporter: t.reporter || '',
      contact_person: t.contact_person || ''
    });
  }, [t.id, t.updated_at]);

  const saveBasic = async () => {
    setSaving(true);
    try {
      const body = { ...basicForm };
      if (!manage) delete body.contract_id;
      await api.put(`/warranty/tickets/${t.id}`, body);
      toast.success('Zapisano podstawowe dane sprawy');
      load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const markProductOutsideEta = async () => {
    try {
      await api.post(`/warranty/tickets/${t.id}/flags`, { add: [PRODUCT_OUTSIDE_ETA_FLAG] });
      toast.success('Oznaczono: Produkt spoza bazy ETA (uzupełnię później)');
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const stages = [
    { num: 1, title: 'Opis i miejsce', subtitle: 'Co się stało i gdzie', done: Boolean(t.title || t.description) },
    { num: 2, title: 'Osoby i sprzęt', subtitle: 'Kto prowadzi i jaki produkt', done: Boolean(t.owner_id && (safeTicket.devices.length > 0 || hasBypass)) },
    { num: 3, title: 'Kontakt i notatki', subtitle: 'Potwierdzenie, pisma, zadania', done: Boolean(t.confirmed_at || safeTicket.events.length > 1) },
    { num: 4, title: 'Naprawa i dokumenty', subtitle: 'Realizacja, protokół, pliki', done: Boolean(t.resolution_type && t.verification_result) },
    { num: 5, title: 'Zakończenie sprawy', subtitle: `Lista kontrolna ${workflow.checklistDoneCount}/7`, done: t.status === 'Zamknięte' }
  ];

  return (
    <div className="space-y-5">
      {/* Górny pasek kreatora */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/warranty/tickets" className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-500 hover:text-emerald-600">
            <ArrowLeft size={15} /> Lista spraw
          </Link>
          <span className="text-neutral-300">|</span>
          <span className="font-mono text-sm font-extrabold text-emerald-700 dark:text-emerald-400">{t.ticket_number}</span>
          <StatusBadge s={t.status} />
          <PriorityBadge p={t.priority} />
        </div>
        <div className="flex items-center gap-2">
          <Link to={`/warranty/map?ticket=${t.id}`} className={btnGhost}><MapPin size={14} className="text-emerald-600" /> Mapa</Link>
          <button type="button" onClick={() => setModal('print_export')} className={btnGhost}><Printer size={14} /> Drukuj</button>
        </div>
      </div>

      {/* Główny układ kreatora: Lewa pionowa ścieżka 5 etapów | Prawa: JEDEN aktywny etap */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-4 xl:col-span-3 space-y-2">
          {stages.map((s) => {
            const active = stage === s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => setStage(s.num)}
                className={`w-full text-left p-4 rounded-2xl border-2 transition-all flex items-start gap-3 ${
                  active
                    ? 'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/30 shadow-sm'
                    : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-emerald-300'
                }`}
              >
                <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 ${
                  s.done
                    ? 'bg-emerald-600 text-white'
                    : active
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500'
                }`}>
                  {s.done ? <CheckCircle2 size={15} /> : s.num}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-neutral-900 dark:text-white">{s.title}</div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">{s.subtitle}</div>
                </div>
              </button>
            );
          })}

          {warnings.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-1.5">
              <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <AlertTriangle size={13} /> Uwagi do sprawy
              </div>
              {warnings.map((w, i) => (
                <div key={i} className="text-[11px] text-amber-700 dark:text-amber-200">• {w.text}</div>
              ))}
            </div>
          )}
        </aside>

        {/* Prawa strona: WYŁĄCZNIE aktualny etap kreatora */}
        <section className="lg:col-span-8 xl:col-span-9">
          <div className={`${card} p-6 space-y-6`}>
            {stage === 1 && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-100 dark:border-neutral-800">
                  <div>
                    <div className="text-xs font-bold uppercase text-emerald-600">Etap 1 z 5</div>
                    <h2 className="text-lg font-extrabold text-neutral-900 dark:text-white">Opis zgłoszenia i lokalizacja</h2>
                  </div>
                  {canWrite && t.channel === 'email' && (
                    <button type="button" disabled={reparsing} onClick={handleReparseEmail} className={btnGhost}>
                      <Sparkles size={14} className="text-amber-500" /> {reparsing ? 'Analizuję...' : 'Uzupełnij z maila'}
                    </button>
                  )}
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-300 mb-1">Tytuł sprawy</label>
                    <input disabled={!canWrite} className={`${inputCls} py-2.5 text-sm`} value={basicForm.title} onChange={(e) => setBasicForm({ ...basicForm, title: e.target.value })} />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-300 mb-1">Szczegółowy opis usterki</label>
                    <textarea disabled={!canWrite} rows={4} className={`${inputCls} text-sm`} value={basicForm.description} onChange={(e) => setBasicForm({ ...basicForm, description: e.target.value })} />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-300 mb-1">Miejsce / Obiekt</label>
                      <input disabled={!canWrite} className={inputCls} value={basicForm.location_text} onChange={(e) => setBasicForm({ ...basicForm, location_text: e.target.value })} />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-300 mb-1">Linia / Stacja</label>
                      <input disabled={!canWrite} className={inputCls} value={basicForm.line_number} onChange={(e) => setBasicForm({ ...basicForm, line_number: e.target.value })} />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-300 mb-1">Kilometraż (km)</label>
                      <input disabled={!canWrite} className={inputCls} value={basicForm.kilometer} onChange={(e) => setBasicForm({ ...basicForm, kilometer: e.target.value })} />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-300 mb-1">Jednostka</label>
                      <input disabled={!canWrite} className={inputCls} value={basicForm.pkp_unit} onChange={(e) => setBasicForm({ ...basicForm, pkp_unit: e.target.value })} />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-300 mb-1">Zgłaszający</label>
                      <input disabled={!canWrite} className={inputCls} value={basicForm.reporter} onChange={(e) => setBasicForm({ ...basicForm, reporter: e.target.value })} />
                    </div>
                    {manage && (
                      <div>
                        <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-300 mb-1">Umowa / Kontrakt</label>
                        <select disabled={!canWrite} className={inputCls} value={basicForm.contract_id} onChange={(e) => setBasicForm({ ...basicForm, contract_id: e.target.value })}>
                          <option value="">- brak -</option>
                          {(meta?.contracts || []).map((c) => <option key={c.id} value={c.id}>{c.contract_number}</option>)}
                        </select>
                      </div>
                    )}
                  </div>
                  {canWrite && (
                    <div className="pt-2">
                      <button type="button" onClick={saveBasic} disabled={saving} className={btnPrimary}>
                        <Save size={14} /> {saving ? 'Zapisywanie...' : 'Zapisz ten etap'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {stage === 2 && (
              <div className="space-y-5">
                <div className="pb-3 border-b border-neutral-100 dark:border-neutral-800">
                  <div className="text-xs font-bold uppercase text-emerald-600">Etap 2 z 5</div>
                  <h2 className="text-lg font-extrabold text-neutral-900 dark:text-white">Kto prowadzi sprawę i jakiego sprzętu dotyczy?</h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className={`p-4 rounded-2xl border-2 transition-colors space-y-3 ${stage2Panel === 'assign' ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20' : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60'}`}>
                    <div className="text-sm font-bold">1. Osoby odpowiedzialne</div>
                    <div className="text-xs space-y-1">
                      <div>Właściciele: <b className="text-neutral-900 dark:text-white">{people.ownersLabel}</b></div>
                      <div>Koordynatorzy: <b className="text-neutral-900 dark:text-white">{people.coordinatorsLabel}</b></div>
                    </div>
                    {open && p.ticket_manage && (
                      <button
                        type="button"
                        onClick={() => setStage2Panel(stage2Panel === 'assign' ? null : 'assign')}
                        className={stage2Panel === 'assign' ? btnGhost : btnPrimary}
                      >
                        <UserCog size={14} /> {stage2Panel === 'assign' ? 'Ukryj formularz osób' : 'Wybierz osoby prowadzące tutaj ↓'}
                      </button>
                    )}
                  </div>

                  <div className={`p-4 rounded-2xl border-2 transition-colors space-y-3 ${stage2Panel === 'product' ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20' : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60'}`}>
                    <div className="text-sm font-bold">2. Produkt z bazy ETA</div>
                    {safeTicket.devices.length > 0 ? (
                      <div className="space-y-1.5">
                        {safeTicket.devices.map((d) => (
                          <div key={d?.id} className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
                            <span>📦 {d?.name}{d?.serial_number ? ` (S/N: ${d.serial_number})` : ''}</span>
                            {(d?.product_id || t.product_id) && (
                              <Link to={`/products/${d?.product_id || t.product_id}`} className="inline-flex items-center gap-1 underline">
                                Otwórz <ExternalLink size={11} />
                              </Link>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : hasBypass ? (
                      <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 font-semibold">
                        ✓ Oznaczono: Produkt spoza bazy ETA (uzupełnię później)
                      </div>
                    ) : (
                      <div className="text-xs text-neutral-500">Nie wskazano jeszcze produktu.</div>
                    )}
                    {canWrite && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setStage2Panel(stage2Panel === 'product' ? null : 'product')}
                          className={stage2Panel === 'product' ? btnGhost : btnPrimary}
                        >
                          <Package size={14} /> {stage2Panel === 'product' ? 'Ukryj wyszukiwarkę produktu' : 'Wybierz z bazy ETA tutaj ↓'}
                        </button>
                        {!hasBypass && safeTicket.devices.length === 0 && (
                          <button type="button" onClick={markProductOutsideEta} className={btnGhost}>
                            Produkt spoza bazy (uzupełnię później)
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Wbudowany formularz przydziału osób wprost w Etapie 2 */}
                {open && p.ticket_manage && stage2Panel === 'assign' && (
                  <AssignModal
                    inline
                    ticket={t}
                    meta={meta}
                    onClose={() => setStage2Panel(null)}
                    onDone={() => { load(); setStage2Panel('product'); }}
                  />
                )}

                {/* Wbudowana wyszukiwarka produktu ETA wprost w Etapie 2 */}
                {canWrite && stage2Panel === 'product' && (
                  <LinkProductModal
                    inline
                    ticket={t}
                    onClose={() => setStage2Panel(null)}
                    onDone={() => { load(); setStage2Panel(null); }}
                  />
                )}
              </div>
            )}

            {stage === 3 && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-100 dark:border-neutral-800">
                  <div>
                    <div className="text-xs font-bold uppercase text-emerald-600">Etap 3 z 5</div>
                    <h2 className="text-lg font-extrabold text-neutral-900 dark:text-white">Kontakt z klientem, notatki i zadania</h2>
                  </div>
                  {canWrite && (
                    <div className="flex flex-wrap gap-2">
                      {!t.confirmed_at && (
                        <button type="button" onClick={handleConfirmReceipt} className={btnPrimary}>
                          <CheckCheck size={14} /> Potwierdź przyjęcie
                        </button>
                      )}
                      <button type="button" onClick={() => setStage3Nudge((v) => !v)} className={btnGhost}>
                        <BellRing size={14} className="text-amber-600" /> {stage3Nudge ? 'Zwiń ponaglenie' : 'Wyślij ponaglenie tutaj ↓'}
                      </button>
                    </div>
                  )}
                </div>

                {canWrite && stage3Nudge && (
                  <NudgeModal
                    inline
                    ticket={t}
                    onClose={() => setStage3Nudge(false)}
                    onDone={() => { setStage3Nudge(false); load(); }}
                  />
                )}

                <HistoryTab ticket={safeTicket} meta={meta} me={me} reload={load} />
                <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800">
                  <h3 className="text-sm font-bold mb-3">Zadania do wykonania</h3>
                  <TasksTab ticket={safeTicket} meta={meta} me={me} reload={load} />
                </div>
                <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800">
                  <h3 className="text-sm font-bold mb-3">Pisma i potwierdzenia</h3>
                  <DraftsTab ticket={safeTicket} meta={meta} me={me} reload={load} />
                </div>
              </div>
            )}

            {stage === 4 && (
              <div className="space-y-5">
                <div className="pb-3 border-b border-neutral-100 dark:border-neutral-800">
                  <div className="text-xs font-bold uppercase text-emerald-600">Etap 4 z 5 · Wbudowany Kreator Naprawy</div>
                  <h2 className="text-lg font-extrabold text-neutral-900 dark:text-white">Diagnostyka, realizacja naprawy, wymiany i protokół (bez wyskakujących okienek)</h2>
                </div>

                {/* Przełącznik 4 pod-kroków Etapu 4 wyświetlanych bezpośrednio na stronie */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {[
                    {
                      id: 'liability',
                      icon: Gavel,
                      color: 'text-emerald-600',
                      title: 'A. Odpowiedzialność',
                      sub: t.liability || 'Nie ustalono',
                      done: Boolean(t.liability && t.liability !== 'Nieustalona')
                    },
                    {
                      id: 'realization',
                      icon: Wrench,
                      color: 'text-blue-600',
                      title: 'B. Realizacja naprawy',
                      sub: t.resolution_type || 'Wpisz rozwiązanie i datę',
                      done: Boolean(t.resolution_type && t.repair_date)
                    },
                    {
                      id: 'swap',
                      icon: Package,
                      color: 'text-orange-600',
                      title: `C. Wymiana części (${safeTicket.component_swaps.length})`,
                      sub: 'Synchronizacja z BOM ETA',
                      done: safeTicket.component_swaps.length > 0
                    },
                    {
                      id: 'verification',
                      icon: CheckCircle2,
                      color: 'text-teal-600',
                      title: 'D. Weryfikacja i PDF',
                      sub: t.verification_result ? 'Zweryfikowano' : 'Wynik i Protokół PDF',
                      done: Boolean(t.verification_result)
                    }
                  ].map((item) => {
                    const Icon = item.icon;
                    const active = stage4Panel === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setStage4Panel(item.id)}
                        className={`p-3.5 rounded-2xl border-2 text-left transition-all space-y-1 ${
                          active
                            ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 shadow-xs'
                            : 'border-neutral-200 dark:border-neutral-700 hover:border-emerald-300 bg-white dark:bg-neutral-900'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <Icon size={17} className={item.color} />
                          {item.done ? (
                            <CheckCircle2 size={14} className="text-emerald-600" />
                          ) : (
                            <Circle size={13} className="text-neutral-300" />
                          )}
                        </div>
                        <div className="text-xs font-extrabold text-neutral-900 dark:text-white">{item.title}</div>
                        <div className="text-[11px] text-neutral-500 truncate">{item.sub}</div>
                      </button>
                    );
                  })}
                </div>

                {/* Bezpośrednio wbudowany formularz wybranego pod-kroku (zero modal pop-upów!) */}
                {stage4Panel === 'liability' && open && p.liability_approve && (
                  <LiabilityModal
                    inline
                    ticket={t}
                    meta={meta}
                    onClose={null}
                    onDone={() => { load(); setStage4Panel('realization'); }}
                  />
                )}

                {stage4Panel === 'realization' && canWrite && (
                  <RealizationModal
                    inline
                    ticket={t}
                    onClose={null}
                    onDone={() => { load(); setStage4Panel('verification'); }}
                  />
                )}

                {stage4Panel === 'swap' && canWrite && (
                  <div className="space-y-3">
                    <ComponentSwapModal
                      inline
                      ticket={t}
                      onClose={null}
                      onDone={load}
                    />
                    {safeTicket.component_swaps.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-xs font-bold text-neutral-500 uppercase">Zarejestrowane wymiany w tej sprawie:</div>
                        {safeTicket.component_swaps.map((sw) => (
                          <div key={sw.id} className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 flex justify-between items-center text-xs">
                            <span><b>{sw.component_name}</b> · {sw.old_serial_number || 'brak'} → {sw.new_serial_number || 'brak'}</span>
                            {canWrite && <button type="button" onClick={() => handleDeleteSwap(sw)} className="text-neutral-400 hover:text-red-500"><Trash2 size={13} /></button>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {stage4Panel === 'verification' && canWrite && (
                  <VerificationModal
                    inline
                    ticket={safeTicket}
                    meta={meta}
                    onClose={null}
                    onDone={() => { load(); setStage(5); }}
                    onRefresh={load}
                  />
                )}

                <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800">
                  <h3 className="text-sm font-bold mb-3">Załączniki i protokoły sprawy</h3>
                  <AttachmentsTab ticket={safeTicket} meta={meta} me={me} reload={load} />
                </div>
              </div>
            )}

            {stage === 5 && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-100 dark:border-neutral-800">
                  <div>
                    <div className="text-xs font-bold uppercase text-emerald-600">Etap 5 z 5</div>
                    <h2 className="text-lg font-extrabold text-neutral-900 dark:text-white">Lista kontrolna i zamknięcie sprawy (wprost na ekranie)</h2>
                  </div>
                </div>

                {/* Wbudowany formularz zamknięcia lub wznowienia sprawy bezpośrednio w Etapie 5 */}
                {open && p.close && (
                  <CloseModal
                    inline
                    ticket={t}
                    onClose={null}
                    onDone={load}
                    onNavigateTab={(tabKey) => {
                      if (tabKey === 'attachments') { setStage(4); }
                      if (tabKey === 'drafts') { setStage(3); }
                    }}
                    onOpenModal={(m) => setModal(m)}
                  />
                )}

                {!open && p.close && (
                  <ReopenModal
                    inline
                    ticket={t}
                    onClose={null}
                    onDone={load}
                  />
                )}

                <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800">
                  <h3 className="text-sm font-bold mb-3">Terminy SLA</h3>
                  <TimersTab ticket={safeTicket} meta={meta} me={me} reload={load} />
                </div>
                <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800">
                  <h3 className="text-sm font-bold mb-3">Rejestr zmian</h3>
                  <AuditTab ticket={safeTicket} meta={meta} />
                </div>
              </div>
            )}

            {/* Dolna nawigacja kreatora Poprzedni / Następny */}
            <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
              <button
                type="button"
                disabled={stage === 1}
                onClick={() => setStage((s) => Math.max(1, s - 1))}
                className={btnGhost}
              >
                <ArrowLeft size={14} /> Poprzedni etap
              </button>
              <span className="text-xs font-semibold text-neutral-400">Etap {stage} z 5</span>
              <button
                type="button"
                disabled={stage === 5}
                onClick={() => setStage((s) => Math.min(5, s + 1))}
                className={btnPrimary}
              >
                Następny etap <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

export default TicketDetailSimple;
