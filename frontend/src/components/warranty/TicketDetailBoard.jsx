import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft, AlertTriangle, CheckCheck, UserCog, Flag, Pencil, Gavel, Lock,
  RotateCcw, Activity, MapPin, Package, Printer, ExternalLink, Sparkles,
  Wrench, BellRing, Trash2, CheckCircle2, BookOpen
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import {
  PriorityBadge, StatusBadge, FlagChips, card, btnPrimary, btnGhost,
  fmtDT, fmtD, errMsg
} from './common';
import { HistoryTab, TasksTab, AttachmentsTab, DraftsTab, TimersTab, AuditTab } from './TicketTabs';
import {
  StatusModal, AssignModal, FlagsModal, LiabilityModal, CloseModal, ReopenModal,
  EditModal, LinkProductModal, RealizationModal, VerificationModal,
  ComponentSwapModal, NudgeModal
} from './TicketModals';
import { PRODUCT_OUTSIDE_ETA_FLAG, hasProductOutsideEtaBypass } from './ticketDetailHelpers';

// OPCJA 4: TECZKA / DOKUMENT SPRAWY (STYL NOTION)
// Zero zakładek, zero paska "Krok 1..7" i zero wyskakujących okienek (formularze otwierają się jako arkusze robocze wewnątrz odpowiednich paragrafów §1..§6):
// - Po lewej: przyklejony spis treści (§1..§6) — kliknięcie przewija płynnie do sekcji
// - W środku: jeden czytelny, kompletny dokument teczki sprawy (wszystkie dane, sprzęt,
//   diagnostyka, realizacja, weryfikacja, dziennik, zadania, terminy, dokumenty w jednym ciągłym widoku)
const SectionBlock = ({ id, num, title, action, children }) => (
  <section id={id} className={`${card} p-6 scroll-mt-4 space-y-4`}>
    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-100 dark:border-neutral-800">
      <h2 className="text-base font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
        <span className="text-xs font-mono px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
          §{num}
        </span>
        <span>{title}</span>
      </h2>
      {action}
    </div>
    {children}
  </section>
);

const TicketDetailBoard = ({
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
  const canWrite = Boolean(open && p.ticket_write);
  const hasBypass = hasProductOutsideEtaBypass(t);
  const [sec1Editor, setSec1Editor] = useState(null); // 'status' | 'assign' | 'flags' | 'edit' | 'nudge' | 'close' | 'reopen' | null
  const [sec2Editor, setSec2Editor] = useState(null); // 'link_product' | 'component_swap' | null
  const [sec3Editor, setSec3Editor] = useState(null); // 'liability' | 'realization' | 'verification' | null

  const toggleSec1 = (k) => setSec1Editor((prev) => (prev === k ? null : k));
  const toggleSec2 = (k) => setSec2Editor((prev) => (prev === k ? null : k));
  const toggleSec3 = (k) => setSec3Editor((prev) => (prev === k ? null : k));

  const scrollTo = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const markOutsideEta = async () => {
    try {
      await api.post(`/warranty/tickets/${t.id}/flags`, { add: [PRODUCT_OUTSIDE_ETA_FLAG] });
      toast.success('Oznaczono: Produkt spoza bazy ETA (uzupełnię później)');
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const toc = [
    ['sec-summary', '§1 Podsumowanie i opis'],
    ['sec-hardware', `§2 Sprzęt i wymiany (${safeTicket.devices.length + safeTicket.component_swaps.length})`],
    ['sec-diagnosis', '§3 Odpowiedzialność i naprawa'],
    ['sec-log', `§4 Dziennik aktywności (${safeTicket.events.length})`],
    ['sec-tasks', `§5 Zadania i terminy (${safeTicket.tasks.filter((x) => !x.done_at).length})`],
    ['sec-docs', `§6 Załączniki, pisma i audyt (${safeTicket.attachments.length + safeTicket.drafts.length})`]
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start max-w-6xl mx-auto">
      {/* LEWY SPIS TREŚCI TECZKI (sticky) */}
      <aside className="lg:col-span-3 lg:sticky lg:top-4 space-y-3">
        <div className={`${card} p-4 space-y-3`}>
          <Link to="/warranty/tickets?open=1" className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-500 hover:text-emerald-600">
            <ArrowLeft size={14} /> Wróć do Tablicy
          </Link>

          <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5 mb-2">
              <BookOpen size={12} /> Spis treści teczki
            </div>
            <nav className="space-y-1">
              {toc.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => scrollTo(id)}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors"
                >
                  {label}
                </button>
              ))}
            </nav>
          </div>

          <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-1.5">
            {canWrite && !t.confirmed_at && (
              <button type="button" onClick={handleConfirmReceipt} className={`${btnPrimary} w-full justify-center text-xs`}>
                <CheckCheck size={14} /> Potwierdź przyjęcie
              </button>
            )}
            <Link to={`/warranty/map?ticket=${t.id}`} className={`${btnGhost} w-full justify-center text-xs`}>
              <MapPin size={14} className="text-emerald-600" /> Pokaż na mapie
            </Link>
            <button type="button" onClick={() => setModal('print_export')} className={`${btnGhost} w-full justify-center text-xs`}>
              <Printer size={14} /> Eksport / Drukuj PDF
            </button>
            {open && p.close && (
              <button
                type="button"
                onClick={() => { setSec1Editor('close'); scrollTo('sec-summary'); }}
                className={`${btnGhost} w-full justify-center text-xs text-red-600`}
              >
                <Lock size={14} /> Zamknij ({workflow.checklistDoneCount}/7)
              </button>
            )}
            {!open && p.close && (
              <button
                type="button"
                onClick={() => { setSec1Editor('reopen'); scrollTo('sec-summary'); }}
                className={`${btnPrimary} w-full justify-center text-xs`}
              >
                <RotateCcw size={14} /> Wznów sprawę
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* PRAWY GŁÓWNY DOKUMENT TECZKI (ciągły widok bez zakładek i z wbudowanymi arkuszami edycji) */}
      <article className="lg:col-span-9 space-y-5">
        {/* §1 PODSUMOWANIE I OPIS */}
        <SectionBlock
          id="sec-summary"
          num="1"
          title="Podsumowanie i treść zgłoszenia"
          action={
            canWrite && (
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => toggleSec1('status')} className={`${sec1Editor === 'status' ? btnPrimary : btnGhost} py-1 text-[11px]`}><Activity size={12} /> Status</button>
                {p.ticket_manage && <button type="button" onClick={() => toggleSec1('assign')} className={`${sec1Editor === 'assign' ? btnPrimary : btnGhost} py-1 text-[11px]`}><UserCog size={12} /> Osoby</button>}
                <button type="button" onClick={() => toggleSec1('flags')} className={`${sec1Editor === 'flags' ? btnPrimary : btnGhost} py-1 text-[11px]`}><Flag size={12} /> Flagi</button>
                <button type="button" onClick={() => toggleSec1('edit')} className={`${sec1Editor === 'edit' ? btnPrimary : btnGhost} py-1 text-[11px]`}><Pencil size={12} /> Edytuj</button>
                <button type="button" onClick={() => toggleSec1('nudge')} className={`${sec1Editor === 'nudge' ? btnPrimary : btnGhost} py-1 text-[11px] text-amber-600`}><BellRing size={12} /> Ponaglenie</button>
              </div>
            )
          }
        >
          <div className="space-y-3">
            {sec1Editor === 'status' && (
              <StatusModal inline ticket={t} meta={meta} me={me} onClose={() => setSec1Editor(null)} onDone={() => { setSec1Editor(null); load(); }} />
            )}
            {sec1Editor === 'assign' && (
              <AssignModal inline ticket={t} meta={meta} onClose={() => setSec1Editor(null)} onDone={() => { setSec1Editor(null); load(); }} />
            )}
            {sec1Editor === 'flags' && (
              <FlagsModal inline ticket={t} meta={meta} onClose={() => setSec1Editor(null)} onDone={() => { setSec1Editor(null); load(); }} />
            )}
            {sec1Editor === 'edit' && (
              <EditModal inline ticket={t} meta={meta} me={me} onClose={() => setSec1Editor(null)} onDone={() => { setSec1Editor(null); load(); }} />
            )}
            {sec1Editor === 'nudge' && (
              <NudgeModal inline ticket={t} onClose={() => setSec1Editor(null)} onDone={() => { setSec1Editor(null); load(); }} />
            )}
            {sec1Editor === 'close' && (
              <CloseModal
                inline
                ticket={t}
                onClose={() => setSec1Editor(null)}
                onDone={() => { setSec1Editor(null); load(); }}
                onNavigateTab={() => scrollTo('sec-docs')}
                onOpenModal={(m) => setSec1Editor(m)}
              />
            )}
            {sec1Editor === 'reopen' && (
              <ReopenModal inline ticket={t} onClose={() => setSec1Editor(null)} onDone={() => { setSec1Editor(null); load(); }} />
            )}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-lg font-extrabold text-emerald-700 dark:text-emerald-400">{t.ticket_number}</span>
              <StatusBadge s={t.status} />
              <PriorityBadge p={t.priority} />
              <FlagChips flags={t.flags || t.aux_flags} />
            </div>
            <h1 className="text-2xl font-extrabold text-neutral-900 dark:text-white leading-tight">
              {t.title || 'Sprawa gwarancyjna'}
            </h1>

            {warnings.length > 0 && (
              <div className="space-y-1.5">
                {warnings.map((w, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs font-semibold rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 px-3 py-2">
                    <AlertTriangle size={14} className="shrink-0" /> {w.text}
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-neutral-50 dark:bg-neutral-900/60 text-xs">
              <div><div className="text-[10px] text-neutral-400 uppercase font-bold">Obiekt</div><div className="font-semibold mt-0.5">{t.location_text || t.station_location || '—'}</div></div>
              <div><div className="text-[10px] text-neutral-400 uppercase font-bold">Umowa</div><div className="font-semibold mt-0.5">{t.contract?.contract_number || '—'}</div></div>
              <div><div className="text-[10px] text-neutral-400 uppercase font-bold">Właściciele</div><div className="font-semibold mt-0.5">{people.ownersLabel}</div></div>
              <div><div className="text-[10px] text-neutral-400 uppercase font-bold">Wpływ</div><div className="font-semibold mt-0.5">{fmtDT(t.received_at)}</div></div>
              <div><div className="text-[10px] text-neutral-400 uppercase font-bold">Zgłaszający</div><div className="font-semibold mt-0.5">{[t.reporter, t.contact_person].filter(Boolean).join(' / ') || '—'}</div></div>
              <div><div className="text-[10px] text-neutral-400 uppercase font-bold">Jednostka</div><div className="font-semibold mt-0.5">{t.pkp_unit || '—'}</div></div>
              <div><div className="text-[10px] text-neutral-400 uppercase font-bold">Gwarancja ETA</div><div className="font-semibold mt-0.5">{t.contract ? `${fmtD(t.contract.eta_warranty_start)} – ${fmtD(t.contract.eta_warranty_end)}` : (t.warranty_basis || '—')}</div></div>
              <div><div className="text-[10px] text-neutral-400 uppercase font-bold">Następne działanie</div><div className="font-semibold mt-0.5">{open ? (t.next_action || '—') : 'Zamknięta'}</div></div>
            </div>

            <div className="prose prose-sm dark:prose-invert max-w-none text-xs text-neutral-700 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed bg-white dark:bg-neutral-900/40 p-4 rounded-xl border border-neutral-200/70 dark:border-neutral-800">
              {t.description || 'Brak opisu tekstowego.'}
            </div>

            {canWrite && t.channel === 'email' && (
              <button type="button" disabled={reparsing} onClick={handleReparseEmail} className={btnGhost}>
                <Sparkles size={14} className="text-amber-500" /> {reparsing ? 'Analizuję...' : 'Auto-uzupełnij dane z maila'}
              </button>
            )}
          </div>
        </SectionBlock>

        {/* §2 SPRZĘT I WYMIANY */}
        <SectionBlock
          id="sec-hardware"
          num="2"
          title="Sprzęt z bazy ETA i ewidencja wymian"
          action={
            canWrite && (
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => toggleSec2('link_product')} className={`${sec2Editor === 'link_product' ? btnPrimary : btnGhost} py-1 text-[11px]`}><Package size={12} /> Podłącz z bazy ETA</button>
                {!hasBypass && safeTicket.devices.length === 0 && (
                  <button type="button" onClick={markOutsideEta} className={`${btnGhost} py-1 text-[11px] text-amber-700 dark:text-amber-300`}>
                    Spoza bazy ETA (później)
                  </button>
                )}
                <button type="button" onClick={() => toggleSec2('component_swap')} className={`${sec2Editor === 'component_swap' ? btnPrimary : btnGhost} py-1 text-[11px] text-orange-600`}><Wrench size={12} /> + Wymiana</button>
              </div>
            )
          }
        >
          {sec2Editor === 'link_product' && (
            <LinkProductModal inline ticket={t} onClose={() => setSec2Editor(null)} onDone={() => { setSec2Editor(null); load(); }} />
          )}
          {sec2Editor === 'component_swap' && (
            <ComponentSwapModal inline ticket={t} onClose={() => setSec2Editor(null)} onDone={() => { setSec2Editor(null); load(); }} />
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-xs font-bold text-neutral-500 uppercase">Powiązane urządzenia</div>
              {safeTicket.devices.length > 0 ? (
                safeTicket.devices.map((d) => {
                  const pid = d?.product_id || t.product_id;
                  return (
                    <div key={d?.id} className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-bold">{d?.name}</div>
                        <div className="text-[11px] text-neutral-500">{d?.serial_number ? `S/N: ${d.serial_number}` : ''}</div>
                      </div>
                      {pid && <Link to={`/products/${pid}`} className="text-emerald-600 font-bold hover:underline inline-flex items-center gap-1">#{pid} <ExternalLink size={11} /></Link>}
                    </div>
                  );
                })
              ) : hasBypass ? (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 font-semibold">
                  Produkt spoza bazy ETA — do uzupełnienia w późniejszym terminie.
                </div>
              ) : (
                <div className="text-xs text-neutral-400">Brak przypisanego urządzenia z bazy ETA.</div>
              )}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-neutral-500 uppercase">Wymienione podzespoły ({safeTicket.component_swaps.length})</div>
              {safeTicket.component_swaps.length === 0 ? (
                <div className="text-xs text-neutral-400">Brak zarejestrowanych wymian.</div>
              ) : (
                safeTicket.component_swaps.map((sw) => (
                  <div key={sw.id} className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 text-xs flex justify-between items-center">
                    <div>
                      <div className="font-bold">{sw.component_name}</div>
                      <div className="text-[11px] text-neutral-500 font-mono">{sw.old_serial_number || 'brak'} → {sw.new_serial_number || 'brak'}</div>
                    </div>
                    {canWrite && <button type="button" onClick={() => handleDeleteSwap(sw)} className="text-neutral-400 hover:text-red-500"><Trash2 size={13} /></button>}
                  </div>
                ))
              )}
            </div>
          </div>
        </SectionBlock>

        {/* §3 ODPOWIEDZIALNOŚĆ I NAPRAWA */}
        <SectionBlock
          id="sec-diagnosis"
          num="3"
          title="Diagnostyka, odpowiedzialność i realizacja"
          action={
            canWrite && (
              <div className="flex flex-wrap gap-1.5">
                {p.liability_approve && <button type="button" onClick={() => toggleSec3('liability')} className={`${sec3Editor === 'liability' ? btnPrimary : btnGhost} py-1 text-[11px]`}><Gavel size={12} /> Odpowiedzialność</button>}
                <button type="button" onClick={() => toggleSec3('realization')} className={`${sec3Editor === 'realization' ? btnPrimary : btnGhost} py-1 text-[11px]`}><Wrench size={12} /> Realizacja</button>
                <button type="button" onClick={() => toggleSec3('verification')} className={`${sec3Editor === 'verification' ? btnPrimary : btnGhost} py-1 text-[11px]`}><CheckCircle2 size={12} className={sec3Editor === 'verification' ? 'text-white' : 'text-blue-600'} /> Weryfikacja / PDF</button>
              </div>
            )
          }
        >
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60"><div className="text-[10px] text-neutral-400 uppercase font-bold">Producent</div><div className="font-semibold mt-0.5">{t.vendor?.name || '—'}</div></div>
            <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60"><div className="text-[10px] text-neutral-400 uppercase font-bold">Odpowiedzialność</div><div className="font-semibold mt-0.5">{t.liability || '—'}</div></div>
            <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60"><div className="text-[10px] text-neutral-400 uppercase font-bold">Rozwiązanie</div><div className="font-semibold mt-0.5">{t.resolution_type || '—'}</div></div>
            <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60"><div className="text-[10px] text-neutral-400 uppercase font-bold">Weryfikacja / Protokół</div><div className="font-semibold mt-0.5">{[t.verification_result, t.protocol_number].filter(Boolean).join(' · ') || '—'}</div></div>
          </div>

          {sec3Editor === 'liability' && (
            <LiabilityModal inline ticket={t} meta={meta} onClose={() => setSec3Editor(null)} onDone={() => { setSec3Editor(null); load(); }} />
          )}
          {sec3Editor === 'realization' && (
            <RealizationModal
              inline
              ticket={t}
              onClose={() => setSec3Editor(null)}
              onDone={() => { setSec3Editor(null); load(); }}
              onNavigateTab={() => scrollTo('sec-docs')}
            />
          )}
          {sec3Editor === 'verification' && (
            <VerificationModal
              inline
              ticket={safeTicket}
              meta={meta}
              onClose={() => setSec3Editor(null)}
              onDone={() => { setSec3Editor(null); load(); }}
              onRefresh={load}
              onNavigateTab={() => scrollTo('sec-docs')}
            />
          )}
        </SectionBlock>

        {/* §4 DZIENNIK AKTYWNOŚCI */}
        <SectionBlock id="sec-log" num="4" title={`Dziennik aktywności i korespondencji (${safeTicket.events.length})`}>
          <HistoryTab ticket={safeTicket} meta={meta} me={me} reload={load} />
        </SectionBlock>

        {/* §5 ZADANIA I TERMINY */}
        <SectionBlock id="sec-tasks" num="5" title="Zadania i terminy SLA">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div>
              <h3 className="text-xs font-bold uppercase text-neutral-400 mb-3">Zadania ({safeTicket.tasks.filter((x) => !x.done_at).length} otwartych)</h3>
              <TasksTab ticket={safeTicket} meta={meta} me={me} reload={load} />
            </div>
            <div>
              <h3 className="text-xs font-bold uppercase text-neutral-400 mb-3">Terminy SLA</h3>
              <TimersTab ticket={safeTicket} meta={meta} me={me} reload={load} />
            </div>
          </div>
        </SectionBlock>

        {/* §6 DOKUMENTY, PISMA I AUDYT */}
        <SectionBlock id="sec-docs" num="6" title="Załączniki, pisma i rejestr zmian">
          <div className="space-y-6">
            <div>
              <h3 className="text-xs font-bold uppercase text-neutral-400 mb-3">Pisma ({safeTicket.drafts.length})</h3>
              <DraftsTab ticket={safeTicket} meta={meta} me={me} reload={load} />
            </div>
            <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800">
              <h3 className="text-xs font-bold uppercase text-neutral-400 mb-3">Załączniki ({safeTicket.attachments.length})</h3>
              <AttachmentsTab ticket={safeTicket} meta={meta} me={me} reload={load} />
            </div>
            <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800">
              <h3 className="text-xs font-bold uppercase text-neutral-400 mb-3">Rejestr zmian</h3>
              <AuditTab ticket={safeTicket} meta={meta} />
            </div>
          </div>
        </SectionBlock>
      </article>
    </div>
  );
};

export default TicketDetailBoard;
