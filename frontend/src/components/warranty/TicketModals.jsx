import React, { useState, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import html2pdf from 'html2pdf.js';
import {
  CheckCircle2, Circle, Printer, Download, Package, Search, ExternalLink,
  Paperclip, Trash2, UploadCloud, FileText, Building2, UserCheck, Wrench, ShieldCheck, Check,
  Users, UserPlus, X, Zap, Cpu, Code, Radio, ShieldAlert, Layers, Tag, AlertCircle, Info,
  User, Mail, Phone, Clock
} from 'lucide-react';
import api from '../../api/axios';
import {
  Modal, Field, inputCls, selectCls, btnPrimary, btnGhost, btnDanger, errMsg, toLocalInput, fmtDT, fmtD,
  EVENT_KIND_LABELS, formatUserName, replaceUserIdsInText
} from './common';

const useSubmit = (fn, onDone) => {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { const r = await fn(); onDone(r); } catch (e) { toast.error(errMsg(e), { duration: 7000 }); } finally { setBusy(false); }
  };
  return [busy, run];
};
const Footer = ({ onClose, busy, run, label, danger, inline }) => (
  <>
    {onClose && <button type="button" className={btnGhost} onClick={onClose}>{inline ? 'Zwiń' : 'Anuluj'}</button>}
    <button type="button" className={danger ? btnDanger : btnPrimary} onClick={run} disabled={busy}>{busy ? 'Zapisywanie...' : label}</button>
  </>
);

// ---------------------------------------------------------------------------
export const StatusModal = ({ ticket, meta, me, onClose, onDone, inline = false }) => {
  const manage = me?.perms?.ticket_manage;
  const statuses = meta?.statuses || [];
  const serviceStatuses = meta?.service_statuses || ['W diagnostyce', 'W realizacji', 'Do weryfikacji'];
  const options = statuses.filter((s) => s !== 'Nowe' && s !== 'Zamknięte' && s !== ticket.status && (manage || serviceStatuses.includes(s)));
  const [f, setF] = useState({
    status: options[0] || '', note: '', next_action: ticket.next_action || '', next_action_due: toLocalInput(ticket.next_action_due),
    owner_id: ticket.owner_id || '', verification_result: ticket.verification_result || '', repair_date: toLocalInput(ticket.repair_date)
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const [busy, run] = useSubmit(async () => {
    const body = { status: f.status, note: f.note, next_action: f.next_action, next_action_due: f.next_action_due || undefined };
    if (manage) body.owner_id = f.owner_id || null;
    if (f.status === 'Do zamknięcia') body.verification_result = f.verification_result;
    if (f.status === 'Do weryfikacji' && f.repair_date) body.repair_date = f.repair_date;
    return (await api.post(`/warranty/tickets/${ticket.id}/status`, body)).data;
  }, (r) => { (r.warnings || []).forEach((w) => toast(w, { icon: '⚠️', duration: 8000 })); toast.success('Zmieniono status'); onDone(); });
  const back = options.length && statuses.indexOf(f.status) < statuses.indexOf(ticket.status);
  return (
    <Modal inline={inline} title={`Zmień status · ${ticket.ticket_number}`} onClose={onClose} footer={<Footer inline={inline} onClose={onClose} busy={busy} run={run} label="Zmień status" />}>
      {!options.length ? <p className="text-xs text-neutral-500">Twoja rola nie pozwala na zmianę statusu tej sprawy.</p> : (
        <div className="space-y-3">
          <Field label="Nowy status">
            <select className={inputCls} value={f.status} onChange={set('status')}>{(options || []).map((s) => <option key={s}>{s}</option>)}</select>
          </Field>
          <p className="text-[11px] text-neutral-500">Każda otwarta sprawa musi mieć właściciela, następne działanie i jego termin (nie dotyczy P1).{ticket.priority === 'P1' ? ' To sprawa P1 - brak danych nie blokuje zmiany statusu.' : ''}</p>
          {manage && (
            <Field label="Właściciel sprawy">
              <select className={inputCls} value={f.owner_id} onChange={set('owner_id')}>
                <option value="">- brak -</option>
                {(meta?.users || []).map((u) => {
                  const label = (u.full_name && u.full_name !== u.username) ? `${u.full_name} (${u.username})` : (u.full_name || u.name || u.username);
                  return <option key={u.id} value={u.id}>{label}</option>;
                })}
              </select>
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Następne wymagane działanie"><input className={inputCls} value={f.next_action} onChange={set('next_action')} /></Field>
            <Field label="Termin działania"><input type="datetime-local" className={inputCls} value={f.next_action_due} onChange={set('next_action_due')} /></Field>
          </div>
          {f.status === 'Do weryfikacji' && <Field label="Data naprawy (domyślnie: teraz)"><input type="datetime-local" className={inputCls} value={f.repair_date} onChange={set('repair_date')} /></Field>}
          {f.status === 'Do zamknięcia' && <Field label="Wynik weryfikacji (efekt naprawy) *"><textarea rows={3} className={inputCls} value={f.verification_result} onChange={set('verification_result')} /></Field>}
          <Field label={back ? 'Uzasadnienie cofnięcia statusu *' : 'Notatka'}><textarea rows={2} className={inputCls} value={f.note} onChange={set('note')} /></Field>
        </div>
      )}
    </Modal>
  );
};

// ---------------------------------------------------------------------------
export const AssignModal = ({ ticket, meta, onClose, onDone, inline = false }) => {
  const initialOwners = Array.isArray(ticket.owner_ids) && ticket.owner_ids.length > 0
    ? ticket.owner_ids.map(Number).filter(Boolean)
    : (ticket.owners?.length ? ticket.owners.map((u) => u.id) : (ticket.owner_id ? [Number(ticket.owner_id)] : []));

  const initialCoordinators = Array.isArray(ticket.coordinator_ids) && ticket.coordinator_ids.length > 0
    ? ticket.coordinator_ids.map(Number).filter(Boolean)
    : (ticket.coordinators?.length ? ticket.coordinators.map((u) => u.id) : (ticket.coordinator_id ? [Number(ticket.coordinator_id)] : []));

  const [ownerIds, setOwnerIds] = useState(initialOwners);
  const [coordinatorIds, setCoordinatorIds] = useState(initialCoordinators);

  const users = meta?.users || [];

  const addOwner = (id) => {
    const numId = Number(id);
    if (!numId || ownerIds.includes(numId)) return;
    setOwnerIds([...ownerIds, numId]);
  };
  const removeOwner = (id) => {
    setOwnerIds(ownerIds.filter((x) => x !== Number(id)));
  };

  const addCoordinator = (id) => {
    const numId = Number(id);
    if (!numId || coordinatorIds.includes(numId)) return;
    setCoordinatorIds([...coordinatorIds, numId]);
  };
  const removeCoordinator = (id) => {
    setCoordinatorIds(coordinatorIds.filter((x) => x !== Number(id)));
  };

  const [busy, run] = useSubmit(() => api.post(`/warranty/tickets/${ticket.id}/assign`, {
    owner_ids: ownerIds,
    owner_id: ownerIds[0] || null,
    coordinator_ids: coordinatorIds,
    coordinator_id: coordinatorIds[0] || null
  }), () => {
    toast.success('Zapisano przydział właścicieli i koordynatorów');
    onDone();
  });

  return (
    <Modal inline={inline} wide title="Właściciele i koordynatorzy sprawy" onClose={onClose} footer={<Footer inline={inline} onClose={onClose} busy={busy} run={run} label="Zapisz przydział" />}>
      <div className="space-y-5">
        <p className="text-[11px] text-neutral-500">
          Możesz przypisać wielu właścicieli (osoby odpowiedzialne za merytoryczne prowadzenie sprawy) oraz osoby koordynujące (nadzór nad terminami i procedurami).
        </p>

        {/* Sekcja 1: Właściciele sprawy */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5">
              <Users size={14} className="text-orange-600" /> Właściciele sprawy (osoby prowadzące):
            </label>
            <span className="text-[11px] text-neutral-400">Przypisanych: {ownerIds.length}</span>
          </div>
          <div className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/60 min-h-[46px] flex flex-wrap items-center gap-1.5">
            {!ownerIds.length ? (
              <span className="text-xs text-neutral-400 italic">Brak przypisanych właścicieli</span>
            ) : (
              ownerIds.map((id) => (
                <span key={id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-orange-100 text-orange-950 dark:bg-orange-950/60 dark:text-orange-200 border border-orange-200 dark:border-orange-800">
                  {formatUserName(id, users)}
                  <button type="button" onClick={() => removeOwner(id)} className="hover:text-red-600 p-0.5" title="Usuń właściciela">
                    <X size={12} />
                  </button>
                </span>
              ))
            )}
          </div>
          <div className="flex items-center gap-2">
            <select className={`${selectCls || inputCls} text-xs flex-1`} value="" onChange={(e) => addOwner(e.target.value)}>
              <option value="">+ Dodaj kolejnego właściciela sprawy...</option>
              {users.filter((u) => !ownerIds.includes(u.id)).map((u) => {
                const label = (u.full_name && u.full_name !== u.username) ? `${u.full_name} (${u.username})` : (u.name || u.full_name || u.username);
                return (
                  <option key={u.id} value={u.id}>
                    {label}{u.role && meta?.roles ? ` (${meta.roles[u.role] || u.role})` : ''}
                  </option>
                );
              })}
            </select>
            {ownerIds.length > 0 && (
              <button type="button" onClick={() => setOwnerIds([])} className="text-[11px] text-neutral-400 hover:text-red-600 px-2">
                Wyczyść
              </button>
            )}
          </div>
        </div>

        {/* Sekcja 2: Osoby koordynujące */}
        <div className="space-y-2 pt-3 border-t border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5">
              <UserCheck size={14} className="text-emerald-600" /> Osoba / osoby koordynujące:
            </label>
            <span className="text-[11px] text-neutral-400">Przypisanych: {coordinatorIds.length}</span>
          </div>
          <div className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/60 min-h-[46px] flex flex-wrap items-center gap-1.5">
            {!coordinatorIds.length ? (
              <span className="text-xs text-neutral-400 italic">Brak przypisanych koordynatorów</span>
            ) : (
              coordinatorIds.map((id) => (
                <span key={id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-100 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800">
                  {formatUserName(id, users)}
                  <button type="button" onClick={() => removeCoordinator(id)} className="hover:text-red-600 p-0.5" title="Usuń koordynatora">
                    <X size={12} />
                  </button>
                </span>
              ))
            )}
          </div>
          <div className="flex items-center gap-2">
            <select className={`${selectCls || inputCls} text-xs flex-1`} value="" onChange={(e) => addCoordinator(e.target.value)}>
              <option value="">+ Dodaj osobę koordynującą...</option>
              {users.filter((u) => !coordinatorIds.includes(u.id)).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name || u.full_name || u.username}{u.role && meta?.roles ? ` (${meta.roles[u.role] || u.role})` : ''}
                </option>
              ))}
            </select>
            {coordinatorIds.length > 0 && (
              <button type="button" onClick={() => setCoordinatorIds([])} className="text-[11px] text-neutral-400 hover:text-red-600 px-2">
                Wyczyść
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
export const FlagsModal = ({ ticket, meta, onClose, onDone, inline = false }) => {
  const [flags, setFlags] = useState(ticket.flags || ticket.aux_flags || []);
  const [reason, setReason] = useState('');
  const toggle = (f) => setFlags(flags.includes(f) ? flags.filter((x) => x !== f) : [...flags, f]);
  const [busy, run] = useSubmit(() => {
    const cur = ticket.flags || ticket.aux_flags || [];
    return api.post(`/warranty/tickets/${ticket.id}/flags`, {
      flags,
      add: flags.filter((f) => !cur.includes(f)),
      remove: cur.filter((f) => !flags.includes(f)),
      reason
    });
  }, () => { toast.success('Zapisano statusy pomocnicze'); onDone(); });
  return (
    <Modal inline={inline} title="Statusy pomocnicze (równoległe oznaczenia)" onClose={onClose} footer={<Footer inline={inline} onClose={onClose} busy={busy} run={run} label="Zapisz" />}>
      <p className="text-[11px] text-neutral-500 mb-3">Statusy pomocnicze działają równolegle ze statusem głównym i <b>nie zatrzymują terminów</b> wobec PKP PLK.</p>
      <div className="space-y-2">
        {(meta?.aux_flags || []).map((f) => (
          <label key={f} className="flex items-center gap-2 text-xs cursor-pointer p-2 rounded-lg border border-neutral-200 dark:border-neutral-700">
            <input type="checkbox" checked={flags.includes(f)} onChange={() => toggle(f)} /> {f}
          </label>
        ))}
      </div>
      <Field label="Uzasadnienie / komentarz" className="mt-3"><textarea rows={2} className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      {flags.includes('Oczekiwanie na producenta') && !ticket.vendor_id && <p className="text-[11px] text-red-600 mt-2">Najpierw wskaż producenta / podwykonawcę w danych zgłoszenia (Edytuj).</p>}
    </Modal>
  );
};

// ---------------------------------------------------------------------------
export const FAILURE_CAUSE_CATEGORIES = [
  {
    id: 'power',
    name: 'Prądowe i Zasilanie',
    items: [
      'Przepięcie atmosferyczne / wyładowanie piorunowe',
      'Zanik lub wahania napięcia zasilania obiektowego PKP',
      'Uszkodzenie zasilacza 24V / 230V AC / przetwornicy DC-DC',
      'Zadziałanie lub uszkodzenie zabezpieczeń nadprądowych / bezpiecznika',
      'Upływ prądu / zwarcie w obwodzie zasilania zewnętrznego'
    ]
  },
  {
    id: 'mechanical',
    name: 'Uszkodzenia mechaniczne i środowiskowe',
    items: [
      'Uszkodzenie mechaniczne / wandalizm / uderzenie',
      'Wpływ warunków środowiskowych (wilgoć / kondensacja / korozja)',
      'Zalanie wodą / nieszczelność dławic lub obudowy IP',
      'Przegrzanie urządzenia / zablokowanie wentylacji',
      'Wibracje / poluzowanie mocowania lub złączy śrubowych'
    ]
  },
  {
    id: 'hardware',
    name: 'Elektronika i moduły sprzętowe',
    items: [
      'Wada fabryczna / materiałowa komponentu',
      'Awaria płyty głównej / modułu procesora (CPU)',
      'Uszkodzenie wyświetlacza LED / modułu matrycy LCD',
      'Awaria czujnika temperatury / oświetlenia / otwarcia',
      'Uszkodzenie interfejsu komunikacyjnego / transiwera RS-485 / CAN'
    ]
  },
  {
    id: 'software',
    name: 'Oprogramowanie i konfiguracja',
    items: [
      'Błąd oprogramowania (software bug) / wyjątek systemowy',
      'Zawieszenie systemu operacyjnego / watchdog timeout',
      'Utrata lub uszkodzenie pliku konfiguracji / pamięci EEPROM/Flash',
      'Błędna konfiguracja parametrów pracy po stronie personelu',
      'Problem po aktualizacji firmware / niezgodność wersji'
    ]
  },
  {
    id: 'network',
    name: 'Łączność i synchronizacja czasu',
    items: [
      'Utrata łączności sieciowej Ethernet / uszkodzenie portu RJ45',
      'Awaria modemu komórkowego GSM/LTE / brak zasięgu / problem SIM',
      'Błąd synchronizacji czasu NTP / brak sygnału GPS/DCF',
      'Uszkodzenie switcha sieciowego / konwertera światłowodowego',
      'Brak odpowiedzi serwera nadrzędnego (timeout CAS / SMW)'
    ]
  },
  {
    id: 'external',
    name: 'Zewnętrzne PKP PLK i eksploatacja',
    items: [
      'Usterka po stronie infrastruktury obcej PKP PLK (brak winy ETA)',
      'Błąd wykonawczy / uszkodzenie kabli przez podmioty trzecie',
      'Naturalne zużycie eksploatacyjne podzespołu',
      'Nieprawidłowa obsługa / eksploatacja niezgodna z DTR',
      'Brak usterki — nie potwierdzono (fałszywy alarm / zgłoszenie niezasadne)'
    ]
  }
];

export const DEFAULT_FAILURE_CAUSES = FAILURE_CAUSE_CATEGORIES.flatMap((c) => c.items);

export const LiabilityModal = ({ ticket, meta, onClose, onDone, inline = false }) => {
  const [liability, setLiability] = useState(ticket.liability || (meta?.liabilities || [])[0] || 'Gwarancja ETA');
  const [failureCause, setFailureCause] = useState(ticket.failure_cause || '');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [vendorId, setVendorId] = useState(ticket.vendor_id || '');
  const [vendorQuery, setVendorQuery] = useState('');
  const [vendorTypeFilter, setVendorTypeFilter] = useState('all');
  const [responseDue, setResponseDue] = useState(toLocalInput(ticket.vendor_declared_response_due));
  const [fixDue, setFixDue] = useState(toLocalInput(ticket.vendor_declared_fix_due));
  const [evidence, setEvidence] = useState(ticket.liability_evidence || '');
  const [files, setFiles] = useState([]);
  const fileInputRef = useRef(null);

  const failureCausesList = Array.isArray(meta?.failure_causes) && meta.failure_causes.length > 0
    ? meta.failure_causes
    : DEFAULT_FAILURE_CAUSES;

  const vendors = meta?.vendors || [];
  const selectedVendor = vendors.find((v) => String(v.id) === String(vendorId));

  // Automatyczne podpowiadanie typu filtra na podstawie wybranego rozstrzygnięcia
  useEffect(() => {
    const low = String(liability || '').toLowerCase();
    if (low.includes('producent')) {
      setVendorTypeFilter('Producent');
    } else if (low.includes('podwykonawc')) {
      setVendorTypeFilter('Podwykonawca');
    } else {
      setVendorTypeFilter('all');
    }
  }, [liability]);

  const filteredVendors = vendors.filter((v) => {
    if (vendorTypeFilter !== 'all' && v.type && v.type !== vendorTypeFilter) return false;
    if (!vendorQuery.trim()) return true;
    const q = vendorQuery.toLowerCase();
    return (
      String(v.name || '').toLowerCase().includes(q) ||
      String(v.contact_person || '').toLowerCase().includes(q) ||
      String(v.email || '').toLowerCase().includes(q) ||
      String(v.phone || '').toLowerCase().includes(q) ||
      String(v.type || '').toLowerCase().includes(q)
    );
  });

  const handleSelectVendor = (v) => {
    setVendorId(v.id);
    if (!responseDue && v.response_due_days) {
      const d = new Date(Date.now() + Number(v.response_due_days) * 86400000);
      setResponseDue(toLocalInput(d.toISOString()));
    }
  };

  const addFiles = (incoming) => {
    if (!incoming || !incoming.length) return;
    const arr = Array.from(incoming);
    setFiles((prev) => [...prev, ...arr]);
    toast.success(`Dodano ${arr.length} plik(ów) dowodowych`);
  };

  const handlePaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].kind === 'file') {
        const blob = items[i].getAsFile();
        if (blob) {
          const ext = (blob.type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '');
          const named = new File(
            [blob],
            blob.name && blob.name !== 'image.png'
              ? blob.name
              : `dowod_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${ext}`,
            { type: blob.type }
          );
          pastedFiles.push(named);
        }
      }
    }
    if (pastedFiles.length > 0) {
      addFiles(pastedFiles);
    }
  };

  const removeFile = (idx) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const needsVendorHighlight = /producent|podwykonawc/i.test(liability);

  const [busy, run] = useSubmit(async () => {
    let finalEvidence = (evidence || '').trim();
    if (files.length > 0) {
      const fd = new FormData();
      files.forEach((f) => {
        fd.append('files', f);
        fd.append('file', f);
      });
      fd.append('kind', 'ekspertyza');
      fd.append('category', 'ekspertyza');
      fd.append('description', `Dowód rozstrzygnięcia odpowiedzialności (${liability})`);
      await api.post(`/warranty/tickets/${ticket.id}/attachments`, fd);
      const fileNames = files.map((f) => f.name).join(', ');
      if (!finalEvidence) {
        finalEvidence = `Załączono pliki dowodowe: ${fileNames}`;
      } else if (!finalEvidence.includes(fileNames)) {
        finalEvidence = `${finalEvidence}\n[Załączone pliki dowodowe: ${fileNames}]`;
      }
    }
    if (!finalEvidence) {
      throw new Error('Wpisz uzasadnienie lub wklej/dodaj plik dowodowy (protokół, pomiar, zdjęcie).');
    }
    return api.post(`/warranty/tickets/${ticket.id}/liability`, {
      liability,
      failure_cause: failureCause || null,
      evidence: finalEvidence,
      vendor_id: vendorId || null,
      vendor_declared_response_due: responseDue || undefined,
      vendor_declared_fix_due: fixDue || undefined
    });
  }, () => {
    toast.success('Zapisano rozstrzygnięcie odpowiedzialności');
    onDone();
  });

  return (
    <Modal inline={inline} wide title="Rozstrzygnięcie odpowiedzialności i przypisanie podmiotu" onClose={onClose} footer={<Footer inline={inline} onClose={onClose} busy={busy} run={run} label="Zatwierdź rozstrzygnięcie" />}>
      <div className="space-y-4" onPaste={handlePaste}>
        <Field label="Kwalifikacja / Rozstrzygnięcie odpowiedzialności *">
          <select className={inputCls} value={liability} onChange={(e) => setLiability(e.target.value)}>
            {(meta?.liabilities || []).map((l) => <option key={l}>{l}</option>)}
          </select>
        </Field>

        {/* Kategoryzacja przyczyny usterki dla diagnosty (kategorie techniczne + wielokrotny wybór + pełna edycja ręczna) */}
        {(() => {
          const selectedCauses = failureCause
            .split(/\s*;\s*/)
            .map((s) => s.trim())
            .filter(Boolean);
          const toggleCause = (cause) => {
            const exists = selectedCauses.includes(cause);
            const next = exists
              ? selectedCauses.filter((c) => c !== cause)
              : [...selectedCauses, cause];
            const nextStr = next.join('; ');
            if (!exists && nextStr.length > 255) {
              toast.error('Osiągnięto limit 255 znaków dla przyczyn usterki.');
              return;
            }
            setFailureCause(nextStr);
            if (!exists && !evidence.trim()) {
              setEvidence(`Zdiagnozowana przyczyna usterki: ${cause}. `);
            }
          };
          return (
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 p-3.5 bg-neutral-50/70 dark:bg-neutral-900/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5">
                  <Wrench size={14} className="text-emerald-600" />
                  Kategoryzacja przyczyny usterki (możesz zaznaczyć kilka lub wpisać własną diagnozę):
                </label>
                <div className="flex items-center gap-3">
                  {selectedCauses.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setFailureCause('')}
                      className="text-[11px] font-semibold text-neutral-500 hover:text-red-600 hover:underline inline-flex items-center gap-1"
                    >
                      <X size={12} />
                      Wyczyść ({selectedCauses.length})
                    </button>
                  )}
                  {failureCause && (
                    <button
                      type="button"
                      onClick={() => {
                        const prefix = `Zdiagnozowana przyczyna usterki: ${failureCause}. `;
                        if (!evidence.includes(failureCause)) {
                          setEvidence((prev) => (prev ? `${prefix}\n${prev}` : prefix));
                          toast.success('Dopisano przyczynę do pola uzasadnienia');
                        }
                      }}
                      className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                    >
                      + Dopisz do uzasadnienia poniżej
                    </button>
                  )}
                </div>
              </div>

              {/* Pole tekstowe diagnosty - zawsze w pełni edytowalne */}
              <div>
                <input
                  type="text"
                  maxLength={255}
                  className={inputCls}
                  value={failureCause}
                  onChange={(e) => setFailureCause(e.target.value)}
                  placeholder="Wpisz własną techniczną diagnozę usterki lub zaznacz jedną bądź kilka przyczyn poniżej..."
                />
                {failureCause.length > 200 && (
                  <div className={`text-[10px] mt-1 text-right ${failureCause.length >= 255 ? 'text-red-500 font-semibold' : 'text-neutral-400'}`}>
                    {failureCause.length}/255 znaków
                  </div>
                )}
              </div>

              {/* Zakładki kategorii przyczyn */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${selectedCategory === 'all'
                      ? 'bg-neutral-800 text-white dark:bg-neutral-100 dark:text-neutral-900'
                      : 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 hover:border-neutral-400'
                    }`}
                >
                  Wszystkie ({DEFAULT_FAILURE_CAUSES.length})
                </button>
                {FAILURE_CAUSE_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${selectedCategory === cat.id
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 hover:border-emerald-400'
                      }`}
                  >
                    {cat.name} ({cat.items.length})
                  </button>
                ))}
              </div>

              {/* Kafelki z przyczynami (wielokrotny wybór) */}
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-1 bg-white dark:bg-neutral-950/40 rounded-xl border border-neutral-200/80 dark:border-neutral-700/80">
                {(selectedCategory === 'all'
                  ? failureCausesList
                  : (FAILURE_CAUSE_CATEGORIES.find((c) => c.id === selectedCategory)?.items || failureCausesList)
                ).map((cause) => {
                  const isSelected = selectedCauses.includes(cause);
                  return (
                    <button
                      key={cause}
                      type="button"
                      onClick={() => toggleCause(cause)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors text-left inline-flex items-center gap-1 ${isSelected
                          ? 'bg-emerald-600 text-white border-emerald-600 font-bold shadow-xs'
                          : 'bg-neutral-50 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:border-emerald-400 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30'
                        }`}
                    >
                      {isSelected && <Check size={12} className="shrink-0" />}
                      <span>{cause}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Sekcja wyboru i wyszukiwania Producenta / Podwykonawcy */}
        <div className={`rounded-xl border p-3.5 space-y-3 transition-colors ${needsVendorHighlight
            ? 'border-orange-300 dark:border-orange-700 bg-orange-50/40 dark:bg-orange-950/20'
            : 'border-neutral-200 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-900/30'
          }`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                <Building2 size={14} className="text-orange-600" />
                Wskaż Producenta lub Podwykonawcę z bazy (zamiast wpisywać ręcznie)
              </div>
              <div className="text-[11px] text-neutral-500">
                Wybierz konkretny podmiot i osobę kontaktową odpowiedzialną za urządzenie lub montaż
              </div>
            </div>
            <div className="flex items-center gap-1">
              {[
                { k: 'all', l: `Wszyscy (${vendors.length})` },
                { k: 'Producent', l: 'Producenci' },
                { k: 'Podwykonawca', l: 'Podwykonawcy' }
              ].map((t) => (
                <button
                  key={t.k}
                  type="button"
                  onClick={() => setVendorTypeFilter(t.k)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-colors ${vendorTypeFilter === t.k
                      ? 'bg-orange-600 text-white'
                      : 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700'
                    }`}
                >
                  {t.l}
                </button>
              ))}
            </div>
          </div>

          {selectedVendor && (
            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 p-2.5 flex items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                  <span>Wybrany podmiot: {selectedVendor.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-200/70 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-200 text-[10px]">
                    {selectedVendor.type || 'Producent'}
                  </span>
                </div>
                <div className="text-[11px] text-emerald-800 dark:text-emerald-300 mt-0.5 flex flex-wrap gap-x-3">
                  {selectedVendor.contact_person && <span>Osoba: <b>{selectedVendor.contact_person}</b></span>}
                  {selectedVendor.email && <span>E-mail: <b>{selectedVendor.email}</b></span>}
                  {selectedVendor.phone && <span>Tel.: <b>{selectedVendor.phone}</b></span>}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setVendorId('')}
                className="text-[11px] text-red-600 hover:underline font-semibold shrink-0"
              >
                Odłącz
              </button>
            </div>
          )}

          <div className="relative">
            <Search size={14} className="absolute left-3 top-2.5 text-neutral-400 pointer-events-none" />
            <input
              className={`${inputCls} pl-8 text-xs`}
              placeholder="Szukaj po nazwie firmy, osobie kontaktowej, adresie e-mail lub telefonie..."
              value={vendorQuery}
              onChange={(e) => setVendorQuery(e.target.value)}
            />
          </div>

          <div className="max-h-44 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-700/60 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800">
            {filteredVendors.length === 0 ? (
              <div className="p-3 text-center text-xs text-neutral-400">
                Brak pasujących producentów / podwykonawców. Możesz dodać nowych w zakładce „Producenci i dostawcy”.
              </div>
            ) : (
              filteredVendors.map((v) => {
                const isSel = String(v.id) === String(vendorId);
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => handleSelectVendor(v)}
                    className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${isSel
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/40 font-semibold'
                        : 'hover:bg-neutral-50 dark:hover:bg-neutral-700/40'
                      }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-neutral-900 dark:text-white font-semibold">
                        <span>{v.name}</span>
                        <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${v.type === 'Podwykonawca'
                            ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300'
                            : 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300'
                          }`}>
                          {v.type || 'Producent'}
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-500 flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
                        {v.contact_person && (
                          <span className="inline-flex items-center gap-1">
                            <User size={12} className="text-neutral-400 shrink-0" />
                            {v.contact_person}
                          </span>
                        )}
                        {v.email && (
                          <span className="inline-flex items-center gap-1">
                            <Mail size={12} className="text-neutral-400 shrink-0" />
                            {v.email}
                          </span>
                        )}
                        {v.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone size={12} className="text-neutral-400 shrink-0" />
                            {v.phone}
                          </span>
                        )}
                        {v.response_due_days && (
                          <span className="inline-flex items-center gap-1">
                            <Clock size={12} className="text-neutral-400 shrink-0" />
                            Czas reakcji: {v.response_due_days} dni
                          </span>
                        )}
                      </div>
                    </div>
                    <span className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold ${isSel
                        ? 'bg-emerald-600 text-white'
                        : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200'
                      }`}>
                      {isSel ? '✓ Wybrano' : 'Wybierz'}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {selectedVendor && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <Field label="Deklarowany termin odpowiedzi producenta/podwykonawcy">
                <input type="datetime-local" className={inputCls} value={responseDue} onChange={(e) => setResponseDue(e.target.value)} />
              </Field>
              <Field label="Deklarowany termin naprawy (opcjonalnie)">
                <input type="datetime-local" className={inputCls} value={fixDue} onChange={(e) => setFixDue(e.target.value)} />
              </Field>
            </div>
          )}
        </div>

        <Field label="Dowód / uzasadnienie * (możesz też wkleić zrzut ekranu lub plik przez Ctrl+V)">
          <textarea
            rows={3}
            className={inputCls}
            value={evidence}
            onChange={(e) => setEvidence(e.target.value)}
            placeholder="Protokół, pomiar, opinia producenta, opis... (lub wklej plik/zdjęcie skrótem Ctrl+V)"
          />
        </Field>

        {/* Sekcja dodawania / wklejania plików dowodowych */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
          }}
          className="rounded-xl border border-dashed border-neutral-300 dark:border-neutral-600 p-3 bg-neutral-50/60 dark:bg-neutral-900/40 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] text-neutral-600 dark:text-neutral-300 flex items-center gap-1.5">
              <UploadCloud size={15} className="text-emerald-600 shrink-0" />
              <span>Przeciągnij pliki tutaj, <b>wklej ze schowka (Ctrl+V)</b> lub wybierz z dysku</span>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`${btnGhost} py-1 px-2.5 text-[11px]`}
            >
              <Paperclip size={13} /> Dodaj pliki dowodowe
            </button>
          </div>

          {files.length > 0 && (
            <ul className="space-y-1 pt-1 border-t border-neutral-200 dark:border-neutral-700">
              {files.map((f, idx) => (
                <li key={idx} className="flex items-center justify-between text-xs bg-white dark:bg-neutral-800 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700">
                  <span className="truncate font-medium text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5">
                    <Paperclip size={12} className="text-emerald-600 shrink-0" />
                    {f.name} <span className="text-[10px] text-neutral-400">({Math.max(1, Math.round(f.size / 1024))} KB)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => removeFile(idx)}
                    className="text-red-500 hover:text-red-700 p-0.5"
                    title="Usuń plik"
                  >
                    <Trash2 size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className="text-[11px] text-neutral-500">
          Zatwierdzającym zostaniesz Ty. Wybrany producent / podwykonawca zostanie automatycznie przypisany do karty zgłoszenia (wraz z danymi kontaktowymi do reklamacji).
        </p>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
export const CloseModal = ({ ticket, onClose, onDone, onNavigateTab, onOpenModal, inline = false }) => {
  const closingDraft = (ticket.drafts || []).find((d) =>
    ['approved', 'zatwierdzony', 'sent', 'wysłany'].includes(d.status) &&
    (
      d.template_key === 'plk_done' ||
      /usuni[eę]ci[ea]\s+wady|zako[nń]czeni|zamkni[eę]ci/i.test(d.subject || '') ||
      /usuni[eę]ci[ea]\s+wady|potwierdzenie\s+zako[nń]czenia/i.test(d.body || d.content || '')
    )
  );
  const closingEvent = (ticket.events || []).find((e) =>
    ['email_out', 'letter_sent'].includes(e.kind) &&
    /usuni[eę]ci[ea]\s+wady|zako[nń]czeni|zamkni[eę]ci/i.test(`${e.title || ''} ${e.details || ''}`)
  );

  const defaultClientComm =
    ticket.client_response_summary ||
    (closingDraft
      ? String(closingDraft.body || closingDraft.content || closingDraft.subject || '')
          .split(/\n\nZ poważaniem/i)[0]
          .trim()
      : '') ||
    (closingEvent
      ? `${closingEvent.title || ''}${closingEvent.details ? ` — ${String(closingEvent.details).split(/\n\nZ poważaniem/i)[0].trim()}` : ''}`.trim()
      : '');

  const [f, setF] = useState({
    resolution_type: ticket.resolution_type || '',
    repair_date: toLocalInput(ticket.repair_date),
    protocol_number: ticket.protocol_number || '',
    verification_result: ticket.verification_result || '',
    client_response_summary: defaultClientComm
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const evidence = (ticket.attachments || []).some((a) => ['protokol', 'pomiar', 'zdjecie', 'potwierdzenie'].includes(a.kind || a.category));
  const flags = ticket.flags || ticket.aux_flags || [];
  const hasFinalComm = Boolean((f.client_response_summary && f.client_response_summary.trim()) || closingDraft || closingEvent);

  const checks = [
    { ok: !!f.resolution_type, label: 'Rodzaj rozwiązania' },
    { ok: !!f.repair_date, label: 'Data naprawy' },
    { ok: !!f.verification_result, label: 'Wynik weryfikacji' },
    {
      ok: evidence,
      label: 'Dowód naprawy (załącznik: protokół / pomiar / zdjęcie / potwierdzenie)',
      action: onNavigateTab ? () => onNavigateTab('attachments') : null,
      actionLabel: 'Przejdź do Załączników i dodaj plik →'
    },
    {
      ok: hasFinalComm,
      label: 'Komunikacja końcowa do klienta / PKP PLK',
      action: onNavigateTab ? () => onNavigateTab('drafts') : null,
      actionLabel: 'Przejdź do Pism i przygotuj treść →'
    },
    {
      ok: !flags.includes('Spór co do odpowiedzialności'),
      label: 'Brak aktywnego sporu co do odpowiedzialności',
      action: onOpenModal ? () => onOpenModal('flags') : null,
      actionLabel: 'Zmień statusy pomocnicze →'
    },
    {
      ok: !flags.includes('Oczekiwanie na dokumenty'),
      label: 'Brak oczekiwania na dokumenty',
      action: onOpenModal ? () => onOpenModal('flags') : null,
      actionLabel: 'Zmień statusy pomocnicze →'
    }
  ];

  const [busy, run] = useSubmit(() => api.post(`/warranty/tickets/${ticket.id}/close`, f), () => { toast.success('Sprawa zamknięta'); onDone(); });

  return (
    <Modal inline={inline} wide title={`Zamknięcie sprawy · ${ticket.ticket_number}`} onClose={onClose} footer={<Footer inline={inline} onClose={onClose} busy={busy} run={run} label="Zamknij sprawę" />}>
      <div className="grid md:grid-cols-5 gap-5">
        <div className="md:col-span-3 space-y-3">
          <Field label="Rodzaj rozwiązania *">
            <input list="resolution-types" className={inputCls} value={f.resolution_type} onChange={set('resolution_type')} placeholder="np. Naprawa, Wymiana urządzenia, Regulacja..." />
            <datalist id="resolution-types">{['Naprawa', 'Wymiana urządzenia', 'Wymiana podzespołu', 'Regulacja / konfiguracja', 'Aktualizacja oprogramowania', 'Brak usterki', 'Usterka zewnętrzna - bez ingerencji'].map((x) => <option key={x} value={x} />)}</datalist>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Data naprawy *"><input type="datetime-local" className={inputCls} value={f.repair_date} onChange={set('repair_date')} /></Field>
            <Field label="Nr protokołu"><input className={inputCls} value={f.protocol_number} onChange={set('protocol_number')} /></Field>
          </div>
          <Field label="Wynik weryfikacji *"><textarea rows={2} className={inputCls} value={f.verification_result} onChange={set('verification_result')} /></Field>
          <Field label="Odpowiedź końcowa do klienta / PKP PLK *"><textarea rows={3} className={inputCls} value={f.client_response_summary} onChange={set('client_response_summary')} placeholder="Treść / streszczenie pisma końcowego (pismo możesz przygotować w zakładce „Pisma”)" /></Field>
        </div>
        <div className="md:col-span-2 space-y-3">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 p-3 space-y-2">
            <div className="text-[11px] font-bold text-neutral-500 uppercase">Lista kontrolna zamknięcia</div>
            {checks.map((c, i) => (
              <div key={i} className="text-xs space-y-0.5">
                <div className={`flex items-start gap-1.5 ${c.ok ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-neutral-500'}`}>
                  {c.ok ? <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-600" /> : <Circle size={14} className="mt-0.5 shrink-0 text-neutral-400" />}
                  <span>{c.label}</span>
                </div>
                {!c.ok && c.action && (
                  <button
                    type="button"
                    onClick={c.action}
                    className="ml-5 text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 font-semibold"
                  >
                    {c.actionLabel}
                  </button>
                )}
              </div>
            ))}
          </div>
          {ticket.contract?.required_documents && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 p-3 text-xs text-amber-900 dark:text-amber-200">
              <div className="font-bold mb-1">Dokumenty wymagane umową:</div><div className="whitespace-pre-wrap">{ticket.contract.required_documents}</div>
            </div>
          )}
          <p className="text-[11px] text-neutral-500">Po zamknięciu sprawę można wznowić z zachowaniem pełnej historii i pierwotnych dat.</p>
        </div>
      </div>
    </Modal>
  );
};

export const ReopenModal = ({ ticket, onClose, onDone, inline = false }) => {
  const [reason, setReason] = useState('');
  const [busy, run] = useSubmit(() => api.post(`/warranty/tickets/${ticket.id}/reopen`, { reason }), () => { toast.success('Sprawa wznowiona'); onDone(); });
  return (
    <Modal inline={inline} title="Wznów sprawę" onClose={onClose} footer={<Footer inline={inline} onClose={onClose} busy={busy} run={run} label="Wznów sprawę" />}>
      <Field label="Powód wznowienia *"><textarea rows={3} className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <p className="text-[11px] text-neutral-500 mt-2">Zachowana zostanie pełna historia i pierwotna data wpływu. Dla wznowienia uruchomią się nowe zegary SLA.</p>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
export const EditModal = ({ ticket, meta, me, onClose, onDone, inline = false }) => {
  const manage = Boolean(me?.perms?.ticket_manage);
  const [f, setF] = useState({
    title: ticket.title || '', description: ticket.description || '', priority: ticket.priority, channel: ticket.channel,
    contract_id: ticket.contract_id || '', vendor_id: ticket.vendor_id || '', reporter: ticket.reporter || '', contact_person: ticket.contact_person || '',
    pkp_unit: ticket.pkp_unit || '', location_text: ticket.location_text || '', line_number: ticket.line_number || '', kilometer: ticket.kilometer || '',
    station: ticket.station || '', branch: ticket.branch || '', traffic_impact: ticket.traffic_impact || '',
    occurred_at: toLocalInput(ticket.occurred_at), next_action: ticket.next_action || '', next_action_due: toLocalInput(ticket.next_action_due),
    vendor_declared_response_due: toLocalInput(ticket.vendor_declared_response_due), vendor_declared_fix_due: toLocalInput(ticket.vendor_declared_fix_due),
    protocol_number: ticket.protocol_number || '', service_cost: ticket.service_cost ?? '', warranty_basis: ticket.warranty_basis || ''
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const [busy, run] = useSubmit(() => {
    const body = { ...f };
    if (!manage) { delete body.priority; delete body.contract_id; delete body.warranty_basis; }
    return api.put(`/warranty/tickets/${ticket.id}`, body);
  }, () => { toast.success('Zapisano zmiany'); onDone(); });
  return (
    <Modal inline={inline} wide title={`Edycja danych · ${ticket.ticket_number}`} onClose={onClose} footer={<Footer inline={inline} onClose={onClose} busy={busy} run={run} label="Zapisz zmiany" />}>
      <p className="text-[11px] text-neutral-500 mb-3">Każda zmiana jest rejestrowana w historii (kto, co, kiedy). Pierwotna data wpływu nie podlega edycji.</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {manage && <Field label="Priorytet"><select className={inputCls} value={f.priority} onChange={set('priority')}>{Object.entries(meta?.priorities || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>}
        <Field label="Kanał"><select className={inputCls} value={f.channel} onChange={set('channel')}>{(meta?.channels || []).map((c) => <option key={c}>{c}</option>)}</select></Field>
        {manage && <Field label="Kontrakt"><select className={inputCls} value={f.contract_id} onChange={set('contract_id')}><option value="">- brak -</option>{(meta?.contracts || []).map((c) => <option key={c.id} value={c.id}>{c.contract_number}</option>)}</select></Field>}
        <Field label="Producent / podwykonawca"><select className={inputCls} value={f.vendor_id} onChange={set('vendor_id')}><option value="">- brak -</option>{(meta?.vendors || []).map((v) => <option key={v.id} value={v.id}>{v.name} ({v.type || 'Producent'}{v.contact_person ? ` · ${v.contact_person}` : ''})</option>)}</select></Field>
        <Field label="Zgłaszający"><input className={inputCls} value={f.reporter} onChange={set('reporter')} /></Field>
        <Field label="Osoba kontaktowa"><input className={inputCls} value={f.contact_person} onChange={set('contact_person')} /></Field>
        <Field label="Jednostka PKP PLK"><input className={inputCls} value={f.pkp_unit} onChange={set('pkp_unit')} /></Field>
        <Field label="Miejsce / obiekt"><input className={inputCls} value={f.location_text} onChange={set('location_text')} /></Field>
        <Field label="Numer stacji"><input className={inputCls} value={f.line_number} onChange={set('line_number')} placeholder="np. LK 131 lub nr stacji" /></Field>
        <Field label="km"><input className={inputCls} value={f.kilometer} onChange={set('kilometer')} /></Field>
        <Field label="Posterunek"><input className={inputCls} value={f.station} onChange={set('station')} /></Field>
        <Field label="Branża"><input className={inputCls} value={f.branch} onChange={set('branch')} /></Field>
        <Field label="Wystąpienie awarii"><input type="datetime-local" className={inputCls} value={f.occurred_at} onChange={set('occurred_at')} /></Field>
        <Field label="Następne działanie"><input className={inputCls} value={f.next_action} onChange={set('next_action')} /></Field>
        <Field label="Termin następnego działania"><input type="datetime-local" className={inputCls} value={f.next_action_due} onChange={set('next_action_due')} /></Field>
        <Field label="Producent: deklarowany termin odpowiedzi"><input type="datetime-local" className={inputCls} value={f.vendor_declared_response_due} onChange={set('vendor_declared_response_due')} /></Field>
        <Field label="Producent: deklarowany termin naprawy"><input type="datetime-local" className={inputCls} value={f.vendor_declared_fix_due} onChange={set('vendor_declared_fix_due')} /></Field>
        <Field label="Nr protokołu"><input className={inputCls} value={f.protocol_number} onChange={set('protocol_number')} /></Field>
        <Field label="Koszt obsługi (PLN)"><input type="number" step="0.01" className={inputCls} value={f.service_cost} onChange={set('service_cost')} /></Field>
        {manage && <Field label="Podstawa gwarancyjna"><select className={inputCls} value={f.warranty_basis} onChange={set('warranty_basis')}><option value="">-</option><option>w gwarancji ETA</option><option>po gwarancji</option><option>nieustalone</option></select></Field>}
      </div>
      <Field label="Tytuł" className="mt-3"><input className={inputCls} value={f.title} onChange={set('title')} /></Field>
      <Field label="Opis" className="mt-3"><textarea rows={3} className={inputCls} value={f.description} onChange={set('description')} /></Field>
      <Field label="Wpływ na ruch" className="mt-3"><input className={inputCls} value={f.traffic_impact} onChange={set('traffic_impact')} /></Field>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
export const TimerActionModal = ({ timer, action, onClose, onDone }) => {
  const [f, setF] = useState({ new_due_at: toLocalInput(timer.due_at), basis: '', justification: '', scope: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const titles = { adjust: 'Zmiana terminu', suspend: 'Zawieszenie terminu', resume: 'Wznowienie biegu terminu' };
  const [busy, run] = useSubmit(() => api.post(`/warranty/timers/${timer.id}/${action}`, f), () => { toast.success('Zapisano'); onDone(); });
  return (
    <Modal title={`${titles[action]} · ${timer.label}`} onClose={onClose} footer={<Footer onClose={onClose} busy={busy} run={run} label="Zapisz" />}>
      <div className="space-y-3">
        <p className="text-[11px] text-neutral-500">Pierwotny termin ({new Date(timer.original_due_at).toLocaleString('pl-PL')}) pozostaje zapisany. Zmiana wymaga podstawy, uzasadnienia, zakresu i jest rejestrowana wraz z autorem.</p>
        {action === 'adjust' && <Field label="Nowy termin"><input type="datetime-local" className={inputCls} value={f.new_due_at} onChange={set('new_due_at')} /></Field>}
        <Field label="Podstawa * (np. aneks, pismo PKP PLK, siła wyższa)"><input className={inputCls} value={f.basis} onChange={set('basis')} /></Field>
        <Field label="Uzasadnienie *"><textarea rows={3} className={inputCls} value={f.justification} onChange={set('justification')} /></Field>
        <Field label="Zakres (czego dotyczy zmiana)"><input className={inputCls} value={f.scope} onChange={set('scope')} /></Field>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// Modal do podłączania istniejącego produktu z bazy ETA do otwartego zgłoszenia
// + zatwierdzenie i edycja automatycznego utworzenia Usterki (UST-...) w głównym Dashboardzie
export const LinkProductModal = ({ ticket, initialProduct = null, onClose, onDone, inline = false }) => {
  const [q, setQ] = useState('');
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [selectedProd, setSelectedProd] = useState(initialProduct);

  const defaultPriority = ticket.priority === 'P1' ? 'Krytyczny' : (ticket.priority === 'P2' ? 'Wysoki' : 'Standardowy');
  const [createIssue, setCreateIssue] = useState(true);
  const cleanTicketDesc = String(ticket.description || '')
    .split(/\r?\n--\s*(?:Email\s*Signature|\r?\n)/i)[0]
    .split(/Informujemy,\s*że\s*administratorem\s*Państwa\s*danych\s*osobowych/i)[0]
    .trim();
  const [issueForm, setIssueForm] = useState({
    priority: defaultPriority,
    status: 'Otwarta',
    reported_by: ticket.reporter || ticket.contact_person || 'Dział Gwarancji ETA',
    location: [initialProduct?.city, initialProduct?.address].filter(Boolean).join(', ') || ticket.location_text || ticket.station_location || '',
    planned_visit_date: '',
    description: `[Zgłoszenie Gwarancyjne ${ticket.ticket_number}] ${ticket.title ? ticket.title + '\n\n' : ''}${cleanTicketDesc}`.trim(),
    diagnosis: '',
    set_product_service_status: true
  });

  const search = async (query = q) => {
    setLoading(true);
    try {
      const { data } = await api.get('/warranty/eta-products', { params: { q: query } });
      setList(data || []);
    } catch (e) {
      toast.error('Błąd pobierania produktów ETA');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialProduct) return;
    const timer = setTimeout(() => {
      search(q);
    }, 220);
    return () => clearTimeout(timer);
  }, [q, initialProduct]);

  const handleSelectProduct = (prod) => {
    setSelectedProd(prod);
    const prodLoc = [prod.city, prod.address].filter(Boolean).join(', ');
    setIssueForm((prev) => ({
      ...prev,
      location: prodLoc || prev.location || ticket.location_text || ticket.station_location || ''
    }));
  };

  const handleSubmit = async (withDashboardIssue) => {
    if (!selectedProd) return;
    setSubmitting(true);
    try {
      const { data } = await api.post(`/warranty/tickets/${ticket.id}/link-product`, {
        product_id: selectedProd.id,
        create_dashboard_issue: Boolean(withDashboardIssue),
        issue_data: withDashboardIssue ? issueForm : null
      });
      if (withDashboardIssue && data?.mainIssue) {
        toast.success(`Podłączono produkt i utworzono usterkę w Dashboardzie: ${data.mainIssue.issue_number}`);
      } else {
        toast.success(`Podłączono produkt ETA: ${selectedProd.name}`);
      }
      onDone();
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal inline={inline} wide title={`Podłącz produkt z bazy ETA do sprawy ${ticket.ticket_number}`} onClose={onClose}>
      {!selectedProd ? (
        <div className="space-y-4">
          <div className="rounded-lg bg-neutral-50 dark:bg-neutral-900/40 p-3 border border-neutral-200 dark:border-neutral-700 text-xs text-neutral-600 dark:text-neutral-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <b>Krok 1 z 2:</b> Wyszukaj i wskaż <b>produkt z głównej bazy ETA</b>, którego dotyczy to zgłoszenie gwarancyjne. Jeśli produktu nie ma jeszcze w bazie, możesz oznaczyć go jako spoza bazy i uzupełnić później.
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={async () => {
                setSubmitting(true);
                try {
                  await api.post(`/warranty/tickets/${ticket.id}/flags`, {
                    add: ['Produkt spoza bazy ETA (do uzupełnienia później)']
                  });
                  toast.success('Oznaczono: Produkt spoza bazy ETA (do uzupełnienia później)');
                  onDone();
                  onClose();
                } catch (e) {
                  toast.error(errMsg(e));
                } finally {
                  setSubmitting(false);
                }
              }}
              className="shrink-0 px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-[11px] font-bold transition-colors"
            >
              Produkt spoza bazy ETA (uzupełnię później)
            </button>
          </div>
          <div className="relative">
            <Search size={15} className="absolute left-3 top-2.5 text-neutral-400 pointer-events-none" />
            <input
              autoFocus
              className={`${inputCls} pl-9 pr-24`}
              placeholder="Szukaj na żywo po numerze seryjnym, nazwie, wyróżniku, zleceniu, mieście..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {loading && (
              <span className="absolute right-3 top-2.5 text-[11px] text-emerald-600 font-semibold animate-pulse">
                Szukanie...
              </span>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-700/60 rounded-xl border border-neutral-200 dark:border-neutral-700">
            {list.length === 0 ? (
              <div className="p-6 text-center text-xs text-neutral-400">
                {loading ? 'Wyszukiwanie pasujących produktów ETA...' : 'Nie znaleziono pasujących produktów. Spróbuj wpisać inną frazę.'}
              </div>
            ) : (
              list.map((p) => (
                <div key={p.id} className="p-3 flex items-center justify-between gap-3 hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors">
                  <div className="min-w-0 flex-1 text-xs">
                    <div className="font-semibold text-neutral-900 dark:text-white truncate flex items-center gap-2">
                      <Package size={14} className="text-emerald-600 shrink-0" />
                      <span>{p.name || 'Produkt ETA'}</span>
                      {p.marker && (
                        <span className="px-1.5 py-0.5 rounded bg-orange-100 dark:bg-orange-950/60 text-orange-800 dark:text-orange-300 text-[10px] font-bold">
                          Wyróżnik: {p.marker}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                      {p.serial_number && <span>Nr seryjny: <b className="font-mono text-neutral-700 dark:text-neutral-200">{p.serial_number}</b></span>}
                      {p.order_number && <span>Zlecenie: <b className="text-neutral-700 dark:text-neutral-200">{p.order_number}</b></span>}
                      {(p.city || p.address) && <span>Lokalizacja: <b className="text-neutral-700 dark:text-neutral-200">{[p.city, p.address].filter(Boolean).join(', ')}</b></span>}
                      {p.line_number && <span>LK: <b>{p.line_number}</b></span>}
                      {p.warranty_date && <span className="text-emerald-600">Gwarancja do: {p.warranty_date}</span>}
                    </div>
                  </div>
                  <button
                    className={`${btnPrimary} shrink-0 text-xs py-1.5 px-3`}
                    onClick={() => handleSelectProduct(p)}
                  >
                    Wybierz produkt →
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Podsumowanie wybranego produktu */}
          <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-3">
            <div className="text-xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Wybrany produkt z bazy ETA
              </div>
              <div className="font-bold text-sm text-neutral-900 dark:text-white mt-0.5 flex items-center gap-2">
                <Package size={15} className="text-emerald-600" />
                {selectedProd.name}
                {selectedProd.marker && (
                  <span className="px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 text-[10px] font-bold">
                    Wyróżnik: {selectedProd.marker}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-neutral-600 dark:text-neutral-300 mt-0.5 flex flex-wrap items-center gap-3">
                <span>ID: <b>#{selectedProd.id}</b></span>
                {selectedProd.serial_number && <span>S/N: <b className="font-mono">{selectedProd.serial_number}</b></span>}
                {selectedProd.order_number && <span>Zlecenie: <b>{selectedProd.order_number}</b></span>}
                <a
                  href={`/products/${selectedProd.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold hover:underline"
                >
                  Otwórz produkt w Dashboardzie <ExternalLink size={11} />
                </a>
              </div>
            </div>
            {!initialProduct && (
              <button
                type="button"
                className={btnGhost}
                onClick={() => setSelectedProd(null)}
              >
                Zmień produkt
              </button>
            )}
          </div>

          {/* Przełącznik automatycznego utworzenia usterki w głównym Dashboardzie */}
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 p-4 space-y-3 bg-neutral-50/50 dark:bg-neutral-900/30">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={createIssue}
                onChange={(e) => setCreateIssue(e.target.checked)}
                className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500"
              />
              <div className="text-xs">
                <span className="font-bold text-neutral-900 dark:text-white block">
                  Utwórz jednocześnie Usterkę (UST-...) w głównym Dashboardzie ETA (po zatwierdzeniu i edycji danych poniżej)
                </span>
                <span className="text-neutral-500 text-[11px]">
                  Usterka zostanie automatycznie powiązana z tym produktem w module „Usterki” głównego Dashboardu oraz z tą kartą gwarancyjną ({ticket.ticket_number}).
                </span>
              </div>
            </label>

            {createIssue && (
              <div className="pt-3 border-t border-neutral-200 dark:border-neutral-700 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <Field label="Priorytet usterki w Dashboardzie">
                      <select
                        className={selectCls}
                        value={issueForm.priority}
                        onChange={(e) => setIssueForm({ ...issueForm, priority: e.target.value })}
                      >
                        <option value="Standardowy">Standardowy</option>
                        <option value="Wysoki">Wysoki</option>
                        <option value="Krytyczny">Krytyczny</option>
                      </select>
                    </Field>
                  </div>
                  <div>
                    <Field label="Status początkowy usterki">
                      <select
                        className={selectCls}
                        value={issueForm.status}
                        onChange={(e) => setIssueForm({ ...issueForm, status: e.target.value })}
                      >
                        <option value="Otwarta">Otwarta</option>
                        <option value="W trakcie">W trakcie</option>
                        <option value="Oczekuje na części">Oczekuje na części</option>
                      </select>
                    </Field>
                  </div>
                  <div>
                    <Field label="Planowana wizyta serwisowa (opcjonalnie)">
                      <input
                        type="date"
                        className={inputCls}
                        value={issueForm.planned_visit_date}
                        onChange={(e) => setIssueForm({ ...issueForm, planned_visit_date: e.target.value })}
                      />
                    </Field>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Zgłaszający (w usterce Dashboardu)">
                    <input
                      className={inputCls}
                      value={issueForm.reported_by}
                      onChange={(e) => setIssueForm({ ...issueForm, reported_by: e.target.value })}
                    />
                  </Field>
                  <Field label="Lokalizacja urządzenia / obiekt">
                    <input
                      className={inputCls}
                      value={issueForm.location}
                      onChange={(e) => setIssueForm({ ...issueForm, location: e.target.value })}
                    />
                  </Field>
                </div>

                <Field label="Opis usterki przekazywany do głównego Dashboardu (możesz edytować przed zatwierdzeniem)">
                  <textarea
                    rows={7}
                    className={`${inputCls} min-h-[150px] resize-y leading-relaxed`}
                    value={issueForm.description}
                    onChange={(e) => setIssueForm({ ...issueForm, description: e.target.value })}
                  />
                </Field>

                <Field label="Wstępna diagnoza / uwagi serwisowe (opcjonalnie)">
                  <input
                    className={inputCls}
                    placeholder="np. Wymagana weryfikacja modułu zasilania na obiekcie..."
                    value={issueForm.diagnosis}
                    onChange={(e) => setIssueForm({ ...issueForm, diagnosis: e.target.value })}
                  />
                </Field>

                <label className="flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={issueForm.set_product_service_status}
                    onChange={(e) => setIssueForm({ ...issueForm, set_product_service_status: e.target.checked })}
                    className="rounded text-emerald-600"
                  />
                  <span>Zmień status tego produktu w bazie głównej ETA na <b>„Serwis”</b></span>
                </label>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button type="button" className={btnGhost} onClick={onClose} disabled={submitting}>
              Anuluj
            </button>
            {createIssue ? (
              <>
                <button
                  type="button"
                  className={btnGhost}
                  disabled={submitting}
                  onClick={() => handleSubmit(false)}
                >
                  Tylko podłącz produkt (bez usterki)
                </button>
                <button
                  type="button"
                  className={btnPrimary}
                  disabled={submitting}
                  onClick={() => handleSubmit(true)}
                >
                  {submitting ? 'Zapisywanie...' : 'Zatwierdź: Podłącz produkt i utwórz Usterkę w Dashboardzie'}
                </button>
              </>
            ) : (
              <button
                type="button"
                className={btnPrimary}
                disabled={submitting}
                onClick={() => handleSubmit(false)}
              >
                {submitting ? 'Podłączanie...' : 'Podłącz wybrany produkt do sprawy'}
              </button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// Wspólny generator HTML i plików PDF (Karta Sprawy / Protokół Serwisowy)
export const buildTicketDocumentHtml = (ticket, meta, docTypeLabel = 'Karta Sprawy Gwarancyjnej i Protokół') => {
  const t = ticket;
  const usersList = meta?.users || [];
  const events = [...(t.events || [])].reverse();
  const attachments = t.attachments || [];
  const devices = t.devices || (t.primaryDevice ? [t.primaryDevice] : []);
  const logoUrl = `${window.location.origin}/ETA-logo.png`;

  const ownersList = (t.owners && t.owners.length > 0)
    ? t.owners
    : (Array.isArray(t.owner_ids) && t.owner_ids.length > 0 ? usersList.filter((u) => t.owner_ids.includes(u.id)) : (t.owner ? [t.owner] : []));
  const ownerDisplay = ownersList.length
    ? ownersList.map((u) => formatUserName(u, usersList)).join(', ')
    : (t.owner_id ? formatUserName(t.owner_id, usersList) : '-');

  const coordsList = (t.coordinators && t.coordinators.length > 0)
    ? t.coordinators
    : (Array.isArray(t.coordinator_ids) && t.coordinator_ids.length > 0 ? usersList.filter((u) => t.coordinator_ids.includes(u.id)) : (t.coordinator ? [t.coordinator] : []));
  const coordDisplay = coordsList.length
    ? coordsList.map((u) => formatUserName(u, usersList)).join(', ')
    : (t.coordinator_id ? formatUserName(t.coordinator_id, usersList) : '-');

  const cleanLoc = [t.station_location || t.location_text, t.line_km].filter(Boolean).join(' · ').replace(/\s*--\s*[\s\S]*$/, '') || '-';
  const cleanDesc = String(t.description || '-')
    .split(/\r?\n--\s*(?:Email\s*Signature|\r?\n)/i)[0]
    .split(/Informujemy,\s*że\s*administratorem\s*Państwa\s*danych\s*osobowych/i)[0]
    .trim();

  return `
  <div style="font-family: 'Segoe UI', Roboto, Arial, sans-serif; color: #1f2937; font-size: 11px; line-height: 1.45; background: #fff; padding: 10mm 12mm;">
    <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #ea580c; padding-bottom: 10px; margin-bottom: 14px;">
      <div style="display: flex; align-items: center; gap: 12px;">
        <img src="${logoUrl}" alt="ETA Logo" style="height: 42px; width: auto; object-fit: contain;" onerror="this.style.display='none'" />
        <div>
          <div style="font-size: 17px; font-weight: 800; color: #ea580c; letter-spacing: 0.02em;">ETA Gliwice Sp. z o.o.</div>
          <div style="font-size: 10px; color: #4b5563; margin-top: 2px;">ul. Jasna 14, 44-100 Gliwice · System Obsługi Zgłoszeń Gwarancyjnych i Serwisu</div>
        </div>
      </div>
      <div style="text-align: right;">
        <div style="font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #ea580c;">${docTypeLabel}</div>
        <div style="font-size: 17px; font-weight: 800; font-family: Consolas, monospace; color: #111827; margin-top: 2px;">${t.ticket_number}</div>
        <div style="font-size: 9.5px; color: #6b7280;">Wygenerowano: ${new Date().toLocaleString('pl-PL')}</div>
      </div>
    </div>

    <div style="font-size: 11.5px; font-weight: 700; text-transform: uppercase; color: #9a3412; background: #fff7ed; border-left: 4px solid #ea580c; padding: 4px 9px; margin-top: 12px; margin-bottom: 6px;">1. Dane Główne Zgłoszenia</div>
    <table style="width: 100%; border-collapse: collapse; margin-bottom: 10px;">
      <tr>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left; width: 22%;">Status sprawy</th>
        <td style="border: 1px solid #d1d5db; padding: 5px 8px;"><b style="color: #c2410c;">${t.status}</b></td>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left; width: 22%;">Priorytet</th>
        <td style="border: 1px solid #d1d5db; padding: 5px 8px;"><b>${t.priority}</b></td>
      </tr>
      <tr>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Data wpływu</th>
        <td style="border: 1px solid #d1d5db; padding: 5px 8px;">${new Date(t.received_at).toLocaleString('pl-PL')}</td>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Kanał zgłoszenia</th>
        <td style="border: 1px solid #d1d5db; padding: 5px 8px;">${t.channel || '-'}</td>
      </tr>
      <tr>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Umowa / Kontrakt</th>
        <td style="border: 1px solid #d1d5db; padding: 5px 8px;">${t.contract?.contract_number || '-'}${t.contract?.task_name ? ` (${t.contract.task_name})` : ''}</td>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Jednostka PKP PLK</th>
        <td style="border: 1px solid #d1d5db; padding: 5px 8px;">${t.pkp_unit || t.contract?.pkp_unit || '-'}</td>
      </tr>
      <tr>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Lokalizacja / Obiekt</th>
        <td colspan="3" style="border: 1px solid #d1d5db; padding: 5px 8px;">${cleanLoc}</td>
      </tr>
      <tr>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Właściciel(e) sprawy</th>
        <td style="border: 1px solid #d1d5db; padding: 5px 8px;"><b>${ownerDisplay}</b></td>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Koordynator(zy)</th>
        <td style="border: 1px solid #d1d5db; padding: 5px 8px;"><b>${coordDisplay}</b></td>
      </tr>
      <tr>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Odpowiedzialność</th>
        <td style="border: 1px solid #d1d5db; padding: 5px 8px;">${t.liability || 'W toku ustaleń'}${t.vendor?.name ? ` (${t.vendor.name})` : ''}</td>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Przyczyna usterki</th>
        <td style="border: 1px solid #d1d5db; padding: 5px 8px;"><b>${t.failure_cause || '-'}</b></td>
      </tr>
      <tr>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Opis zgłoszenia</th>
        <td colspan="3" style="border: 1px solid #d1d5db; padding: 5px 8px; white-space: pre-wrap;">${cleanDesc}</td>
      </tr>
    </table>

    <div style="font-size: 11.5px; font-weight: 700; text-transform: uppercase; color: #9a3412; background: #fff7ed; border-left: 4px solid #ea580c; padding: 4px 9px; margin-top: 12px; margin-bottom: 6px;">2. Realizacja Serwisowa i Weryfikacja (Protokół)</div>
    <table style="width: 100%; border-collapse: collapse; margin-bottom: 10px;">
      <tr>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left; width: 22%;">Rodzaj rozwiązania</th>
        <td style="border: 1px solid #d1d5db; padding: 5px 8px;"><b>${t.resolution_type || 'W trakcie realizacji'}</b></td>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left; width: 22%;">Data naprawy / realizacji</th>
        <td style="border: 1px solid #d1d5db; padding: 5px 8px;">${t.repair_date ? new Date(t.repair_date).toLocaleString('pl-PL') : '-'}</td>
      </tr>
      <tr>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Nr protokołu</th>
        <td style="border: 1px solid #d1d5db; padding: 5px 8px;">${t.protocol_number || `PROT/${t.ticket_number}`}</td>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Podmiot wykonujący</th>
        <td style="border: 1px solid #d1d5db; padding: 5px 8px;">${t.vendor?.name || 'Serwis Gwarancyjny ETA Gliwice Sp. z o.o.'}</td>
      </tr>
      <tr>
        <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Wynik weryfikacji</th>
        <td colspan="3" style="border: 1px solid #d1d5db; padding: 5px 8px; white-space: pre-wrap;">${t.verification_result || 'Przeprowadzono diagnostykę i czynności naprawcze zgodnie ze zgłoszeniem.'}</td>
      </tr>
    </table>

    <div style="font-size: 11.5px; font-weight: 700; text-transform: uppercase; color: #9a3412; background: #fff7ed; border-left: 4px solid #ea580c; padding: 4px 9px; margin-top: 12px; margin-bottom: 6px;">3. Podłączone Urządzenia / Produkty ETA</div>
    <table style="width: 100%; border-collapse: collapse; margin-bottom: 10px;">
      <thead>
        <tr>
          <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left; width: 35%;">Nazwa urządzenia / produktu</th>
          <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left; width: 22%;">Nr seryjny</th>
          <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left; width: 18%;">Zlecenie ETA</th>
          <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left; width: 25%;">Lokalizacja</th>
        </tr>
      </thead>
      <tbody>
        ${devices.length ? devices.map((d) => `<tr><td style="border: 1px solid #d1d5db; padding: 5px 8px;"><b>${d.name || '-'}</b></td><td style="border: 1px solid #d1d5db; padding: 5px 8px; font-family: monospace;">${d.serial_number || '-'}</td><td style="border: 1px solid #d1d5db; padding: 5px 8px;">${d.order_id || d.order_number || '-'}</td><td style="border: 1px solid #d1d5db; padding: 5px 8px;">${d.location || '-'}</td></tr>`).join('') : '<tr><td colspan="4" style="border: 1px solid #d1d5db; padding: 5px 8px; text-align: center; color: #9ca3af;">Brak podłączonych urządzeń</td></tr>'}
      </tbody>
    </table>

    ${(t.component_swaps && t.component_swaps.length > 0) ? `
    <div style="font-size: 11.5px; font-weight: 700; text-transform: uppercase; color: #9a3412; background: #fff7ed; border-left: 4px solid #ea580c; padding: 4px 9px; margin-top: 12px; margin-bottom: 6px;">3a. Ewidencja Wymiany Komponentów / Podzespołów</div>
    <table style="width: 100%; border-collapse: collapse; margin-bottom: 10px;">
      <thead>
        <tr>
          <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Komponent / Podzespół</th>
          <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Zdemontowany S/N (uszkodzony)</th>
          <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Zamontowany S/N (nowy)</th>
          <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #f9fafb; text-align: left;">Status części / Data</th>
        </tr>
      </thead>
      <tbody>
        ${t.component_swaps.map((sw) => `<tr>
          <td style="border: 1px solid #d1d5db; padding: 5px 8px;"><b>${sw.component_name || '-'}</b>${sw.notes ? `<div style="font-size:9.5px;color:#6b7280;">${sw.notes}</div>` : ''}</td>
          <td style="border: 1px solid #d1d5db; padding: 5px 8px; font-family: monospace; color: #b91c1c;">${sw.old_serial_number || 'brak'}</td>
          <td style="border: 1px solid #d1d5db; padding: 5px 8px; font-family: monospace; color: #047857;"><b>${sw.new_serial_number || 'brak'}</b></td>
          <td style="border: 1px solid #d1d5db; padding: 5px 8px; font-size: 9.5px;">${sw.old_part_status || '-'} (${sw.swapped_at ? new Date(sw.swapped_at).toLocaleDateString('pl-PL') : '-'})</td>
        </tr>`).join('')}
      </tbody>
    </table>` : ''}

    <div style="font-size: 11.5px; font-weight: 700; text-transform: uppercase; color: #9a3412; background: #fff7ed; border-left: 4px solid #ea580c; padding: 4px 9px; margin-top: 12px; margin-bottom: 6px;">4. Przebieg Sprawy i Rejestr Działań (Historia)</div>
    <table style="width: 100%; border-collapse: collapse; margin-bottom: 10px;">
      <thead>
        <tr>
          <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #fff7ed; color: #9a3412; text-align: left; width: 120px;">Data i godzina</th>
          <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #fff7ed; color: #9a3412; text-align: left; width: 145px;">Rodzaj zdarzenia</th>
          <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #fff7ed; color: #9a3412; text-align: left;">Tytuł i szczegóły czynności</th>
          <th style="border: 1px solid #d1d5db; padding: 5px 8px; background: #fff7ed; color: #9a3412; text-align: left; width: 125px;">Autor</th>
        </tr>
      </thead>
      <tbody>
        ${events.length ? events.map((e) => {
    const rawKind = e.kind || e.type || 'system';
    const kindLabel = EVENT_KIND_LABELS[rawKind] || rawKind;
    const authorName = formatUserName(e.author, usersList);
    const rawDetails = String(e.details || e.content || '')
      .split(/\r?\n--\s*(?:Email\s*Signature|\r?\n)/i)[0]
      .split(/Informujemy,\s*że\s*administratorem\s*Państwa\s*danych\s*osobowych/i)[0]
      .trim();
    const cleanDetails = replaceUserIdsInText(rawDetails, usersList);
    const cleanTitle = replaceUserIdsInText(e.title || e.subject || '-', usersList);
    return `<tr>
            <td style="border: 1px solid #d1d5db; padding: 5px 8px; font-size: 9.5px; white-space: nowrap;">${new Date(e.created_at || e.createdAt || e.occurred_at).toLocaleString('pl-PL')}</td>
            <td style="border: 1px solid #d1d5db; padding: 5px 8px;"><b>${kindLabel}</b></td>
            <td style="border: 1px solid #d1d5db; padding: 5px 8px;"><b>${cleanTitle}</b>${cleanDetails ? `<div style="color: #4b5563; font-size: 9.5px; margin-top: 2px; white-space: pre-wrap;">${cleanDetails}</div>` : ''}</td>
            <td style="border: 1px solid #d1d5db; padding: 5px 8px;">${authorName}</td>
          </tr>`;
  }).join('') : '<tr><td colspan="4" style="border: 1px solid #d1d5db; padding: 5px 8px; text-align: center; color: #9ca3af;">Brak wpisów w historii</td></tr>'}
      </tbody>
    </table>

    <div style="display: flex; justify-content: space-between; margin-top: 34px; page-break-inside: avoid;">
      <div style="width: 44%; border-top: 1px dashed #9ca3af; text-align: center; padding-top: 6px; font-size: 10px; color: #4b5563;">Sporządził / Koordynator ds. Gwarancji ETA</div>
      <div style="width: 44%; border-top: 1px dashed #9ca3af; text-align: center; padding-top: 6px; font-size: 10px; color: #4b5563;">Przedstawiciel Serwisu / Odbierający</div>
    </div>
  </div>`;
};

// Bezpieczna konfiguracja html2canvas izolująca eksport od reguł oklch z Tailwind v4
// WAŻNE: Pod żadnym pozorem nie usuwamy ani nie odpinamy arkuszy stylów z głównego okna (document.head)!
// Wcześniejsze tymczasowe usuwanie styli z głównego DOM powodowało całkowitą utratę układu aplikacji (unstyled raw HTML / biały ekran).
// Całą izolację wykonujemy na poziomie klonu html2canvas (ignoreElements + onclone) bez ingerencji w live DOM.
const getSafeHtml2CanvasConfig = (scale = 2) => ({
  scale,
  useCORS: true,
  logging: false,
  backgroundColor: '#ffffff',
  ignoreElements: (el) => {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toUpperCase();
    if (tag === 'STYLE' || (tag === 'LINK' && el.rel === 'stylesheet')) {
      return true;
    }
    return false;
  },
  onclone: (clonedDoc) => {
    clonedDoc.querySelectorAll('style, link[rel="stylesheet"]').forEach((el) => {
      try { el.remove(); } catch (_) {}
    });
    if (clonedDoc.documentElement) {
      clonedDoc.documentElement.style.backgroundColor = '#ffffff';
      clonedDoc.documentElement.style.color = '#1f2937';
    }
    if (clonedDoc.body) {
      clonedDoc.body.style.backgroundColor = '#ffffff';
      clonedDoc.body.style.color = '#1f2937';
    }
    const overlay = clonedDoc.querySelector('.html2pdf__overlay');
    if (overlay) {
      overlay.style.opacity = '1';
    }
    const container = clonedDoc.querySelector('.html2pdf__container');
    if (container) {
      container.style.opacity = '1';
      container.style.visibility = 'visible';
    }
    const root = clonedDoc.querySelector('#pdf-root');
    if (root) {
      root.style.opacity = '1';
      root.style.visibility = 'visible';
    }
    const printStyle = clonedDoc.createElement('style');
    printStyle.textContent = `
      * { box-sizing: border-box; }
      body { margin: 0; padding: 0; background: #ffffff; color: #1f2937; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
      table { border-collapse: collapse; }
    `;
    if (clonedDoc.head) {
      clonedDoc.head.appendChild(printStyle);
    }
  }
});

// Pomocnik renderujący dokument PDF w odizolowanym iframe
// Zapobiega manipulowaniu stylami głównego okna aplikacji (document.head),
// a jednocześnie zapewnia poprawne widoczne właściwości DOM (opacity 1) dla html2canvas.
const runWithSafePdfStyles = async (htmlContent, callback) => {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-9999px';
  iframe.style.top = '0';
  iframe.style.width = '820px';
  iframe.style.height = '1160px';
  iframe.style.border = 'none';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow.document;
  doc.open();
  doc.write(`
    <!DOCTYPE html>
    <html lang="pl">
    <head>
      <meta charset="utf-8">
      <style>
        * { box-sizing: border-box; }
        body { margin: 0; padding: 0; background: #ffffff; color: #1f2937; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
        table { border-collapse: collapse; }
      </style>
    </head>
    <body style="background: #ffffff; color: #1f2937;">
      <div id="pdf-root" style="background: #ffffff; color: #1f2937; opacity: 1;">
        ${htmlContent}
      </div>
    </body>
    </html>
  `);
  doc.close();

  // Odczekaj na pełne zainicjalizowanie i wyrenderowanie DOM wewnątrz iframe
  await new Promise((r) => setTimeout(r, 250));

  try {
    const targetEl = iframe.contentDocument.getElementById('pdf-root') || iframe.contentDocument.body;
    return await callback(targetEl);
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
};

export const downloadTicketPdfFile = async (ticket, meta, docTypeLabel = 'Karta Sprawy Gwarancyjnej i Protokół') => {
  const safeNum = String(ticket.ticket_number || 'sprawa').replace(/[\/\\:]/g, '_');
  const filename = `Protokol_Karta_${safeNum}.pdf`;
  const htmlContent = buildTicketDocumentHtml(ticket, meta, docTypeLabel);

  await runWithSafePdfStyles(htmlContent, async (element) => {
    await html2pdf()
      .set({
        margin: [6, 6, 6, 6],
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: getSafeHtml2CanvasConfig(2),
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
      })
      .from(element)
      .save();
  });

  toast.success(`Pobrano gotowy plik PDF: ${filename}`);
};

export const generateAndAttachTicketPdf = async (ticket, meta, docTypeLabel = 'Protokół Odbioru i Karta Sprawy Gwarancyjnej') => {
  const safeNum = String(ticket.ticket_number || 'sprawa').replace(/[\/\\:]/g, '_');
  const filename = `Protokol_Karta_Sprawy_${safeNum}.pdf`;
  const htmlContent = buildTicketDocumentHtml(ticket, meta, docTypeLabel);

  const pdfBlob = await runWithSafePdfStyles(htmlContent, async (element) => {
    return await html2pdf()
      .set({
        margin: [6, 6, 6, 6],
        filename,
        image: { type: 'jpeg', quality: 0.90 },
        html2canvas: getSafeHtml2CanvasConfig(1.5),
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
      })
      .from(element)
      .outputPdf('blob');
  });

  const pdfFile = new File([pdfBlob], filename, { type: 'application/pdf' });
  const fd = new FormData();
  fd.append('file', pdfFile);
  fd.append('category', 'protokol');
  fd.append('kind', 'protokol');
  fd.append('description', `${docTypeLabel} (${ticket.ticket_number})`);

  await api.post(`/warranty/tickets/${ticket.id}/attachments`, fd);
  toast.success(`Utworzono plik PDF (${filename}) — jest widoczny w zakładce „Załączniki” jako Protokół!`);
  return filename;
};

// ---------------------------------------------------------------------------
// Modal Kroku 5: Realizacja (Rodzaj rozwiązania + Data naprawy + Status)
export const RealizationModal = ({ ticket, onClose, onDone, onNavigateTab, inline = false }) => {
  const defaultDate = ticket.repair_date ? toLocalInput(ticket.repair_date) : toLocalInput(new Date().toISOString());
  const [f, setF] = useState({
    resolution_type: ticket.resolution_type || 'Naprawa',
    repair_date: defaultDate,
    service_cost: ticket.service_cost ?? '',
    status: ['Do weryfikacji', 'Do zamknięcia', 'Zamknięte'].includes(ticket.status) ? ticket.status : 'Do weryfikacji',
    note: ''
  });
  const [pendingSwaps, setPendingSwaps] = useState([]);
  const [bomData, setBomData] = useState({ bom_items: [], components: [], serials: [] });
  const [swapForm, setSwapForm] = useState({
    component_id: '',
    component_name: '',
    old_serial_id: '',
    old_serial_number: '',
    new_serial_id: '',
    new_serial_number: '',
    old_part_status: 'Do ekspertyzy / RMA',
    notes: ''
  });
  const [files, setFiles] = useState([]);
  const [fileCategory, setFileCategory] = useState('naprawa');
  const fileInputRef = useRef(null);

  useEffect(() => {
    api.get(`/warranty/tickets/${ticket.id}/bom-components`).then((res) => {
      if (res.data) setBomData(res.data);
    }).catch(() => { });
  }, [ticket.id]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const addPendingSwap = () => {
    if (!swapForm.component_name.trim()) {
      return toast.error('Podaj lub wybierz nazwę wymienianego komponentu / podzespołu.');
    }
    setPendingSwaps((prev) => [...prev, { ...swapForm }]);
    setSwapForm({
      component_id: '',
      component_name: '',
      old_serial_id: '',
      old_serial_number: '',
      new_serial_id: '',
      new_serial_number: '',
      old_part_status: 'Do ekspertyzy / RMA',
      notes: ''
    });
    toast.success('Dodano wymianę komponentu do zapisania');
  };

  const setQuickDate = (hoursOffset) => {
    const d = new Date(Date.now() + hoursOffset * 3600000);
    setF((prev) => ({ ...prev, repair_date: toLocalInput(d.toISOString()) }));
  };

  const removeFile = (idx) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const [busy, run] = useSubmit(async () => {
    if (!f.resolution_type.trim()) throw new Error('Wybierz lub wpisz rodzaj rozwiązania.');
    if (!f.repair_date) throw new Error('Wskaż datę naprawy / realizacji.');

    const swapsToSave = [...pendingSwaps];
    if (swapForm.component_name.trim()) {
      swapsToSave.push({ ...swapForm });
    }

    const res = (await api.post(`/warranty/tickets/${ticket.id}/realization`, {
      ...f,
      component_swaps: swapsToSave
    })).data;

    if (files.length > 0) {
      const fd = new FormData();
      files.forEach((file) => {
        fd.append('files', file);
      });
      fd.append('category', fileCategory);
      fd.append('kind', fileCategory);
      fd.append('description', `Realizacja naprawy: ${f.resolution_type || 'Serwis'} (${files.length} ${files.length === 1 ? 'plik' : 'pliki'})`);
      await api.post(`/warranty/tickets/${ticket.id}/attachments`, fd);
    }

    return res;
  }, () => {
    toast.success('Zapisano dane realizacji sprawy (Krok 5)' + (files.length > 0 ? ` oraz dołączono pliki (${files.length})` : ''));
    onDone();
  });

  const presets = [
    'Naprawa',
    'Wymiana urządzenia',
    'Wymiana podzespołu',
    'Regulacja / konfiguracja',
    'Aktualizacja oprogramowania',
    'Brak usterki',
    'Usterka zewnętrzna - bez ingerencji'
  ];

  return (
    <Modal inline={inline} wide title={`Krok 5: Realizacja naprawy · ${ticket.ticket_number}`} onClose={onClose} footer={<Footer inline={inline} onClose={onClose} busy={busy} run={run} label="Zatwierdź realizację" />}>
      <div className="space-y-4">
        <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 p-3 text-xs text-blue-900 dark:text-blue-200">
          <b>Spójność z Listą Kontrolną Zamknięcia:</b> Wprowadzony tutaj <b>Rodzaj rozwiązania</b> oraz <b>Data naprawy</b> automatycznie odhaczają pierwsze dwie pozycje na Liście Kontrolnej Zamknięcia oraz mogą być wstawione jako termin w pismach do PKP PLK.
        </div>

        <Field label="Rodzaj rozwiązania * (wymagane do zamknięcia sprawy)">
          <input
            className={inputCls}
            value={f.resolution_type}
            onChange={set('resolution_type')}
            placeholder="np. Naprawa, Wymiana modułu zasilania, Regulacja..."
          />
          <div className="flex flex-wrap gap-1.5 mt-2">
            {presets.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setF({ ...f, resolution_type: p })}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${f.resolution_type === p
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-neutral-50 dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100'
                  }`}
              >
                {p}
              </button>
            ))}
          </div>
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Data naprawy / planowany termin realizacji *">
            <input type="datetime-local" className={inputCls} value={f.repair_date} onChange={set('repair_date')} />
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {[
                { l: 'Teraz', h: 0 },
                { l: '+24 godz.', h: 24 },
                { l: '+3 dni', h: 72 },
                { l: '+7 dni', h: 168 }
              ].map((b) => (
                <button
                  key={b.l}
                  type="button"
                  onClick={() => setQuickDate(b.h)}
                  className="px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 text-[10px] font-semibold text-neutral-600 dark:text-neutral-300"
                >
                  {b.l}
                </button>
              ))}
            </div>
          </Field>

          <Field label="Koszt obsługi / naprawy (PLN, opcjonalnie)">
            <input type="number" step="0.01" className={inputCls} value={f.service_cost} onChange={set('service_cost')} placeholder="0.00" />
          </Field>
        </div>

        <Field label="Status sprawy po zapisaniu realizacji">
          <select className={inputCls} value={f.status} onChange={set('status')}>
            <option value="Do weryfikacji">Do weryfikacji — naprawa wykonana (zalicza Krok 5 jako ukończony ✓)</option>
            <option value="Do zamknięcia">Do zamknięcia — gotowe do zamknięcia (zalicza Krok 5 jako ukończony ✓)</option>
            <option value="W realizacji">W realizacji — prace w toku / zaplanowano termin realizacji</option>
          </select>
        </Field>

        <Field label="Opis wykonanych lub zaplanowanych czynności serwisowych (do historii i pism)">
          <textarea
            rows={3}
            className={inputCls}
            value={f.note}
            onChange={set('note')}
            placeholder="np. Wymieniono zasilacz impulsowy 24V DC, sprawdzono poprawność synchronizacji czasu NTP..."
          />
        </Field>

        {/* Ewidencja wymiany komponentów podczas realizacji (Krok 5) */}
        <div className="rounded-xl border border-orange-200 dark:border-orange-800/70 bg-orange-50/40 dark:bg-orange-950/20 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
              <Wrench size={15} className="text-orange-600" />
              Ewidencja wymiany komponentów / podzespołów (zdemontowany S/N ➔ zamontowany S/N)
            </div>
            <span className="text-[11px] text-neutral-500">
              Dotychczas w sprawie: {(ticket.component_swaps?.length || 0) + pendingSwaps.length}
            </span>
          </div>

          {bomData.bom_items?.length > 0 && (
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase text-neutral-500 block">
                Szybki wybór z BOM podłączonego produktu ETA:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {bomData.bom_items.map((item) => (
                  <button
                    key={item.bom_id}
                    type="button"
                    onClick={() =>
                      setSwapForm((prev) => ({
                        ...prev,
                        component_id: item.component_id || '',
                        component_name: item.component_name || '',
                        old_serial_id: item.installed_serial_id || '',
                        old_serial_number: item.installed_serial_number || prev.old_serial_number
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-neutral-800 border border-orange-200 dark:border-orange-800 hover:border-orange-500 text-neutral-800 dark:text-neutral-200"
                  >
                    <span className="inline-flex items-center gap-1">
                      <Package size={12} className="text-orange-600" />
                      <span>{item.component_name}</span>
                      {item.installed_serial_number && <span>(S/N: {item.installed_serial_number})</span>}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <div className="sm:col-span-2">
              <label className="text-[10px] font-bold text-neutral-500 block mb-0.5">Nazwa wymienianego komponentu</label>
              <input
                list="warranty-components-list"
                className={inputCls}
                value={swapForm.component_name}
                onChange={(e) => {
                  const val = e.target.value;
                  const matched = (bomData.components || []).find((c) => c.name === val);
                  setSwapForm({ ...swapForm, component_name: val, component_id: matched ? matched.id : swapForm.component_id });
                }}
                placeholder="np. Zasilacz impulsowy 24V / Moduł CPU..."
              />
              <datalist id="warranty-components-list">
                {(bomData.components || []).map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="text-[10px] font-bold text-red-600 dark:text-red-400 block mb-0.5">Zdemontowany S/N (stary)</label>
              <input
                className={inputCls}
                value={swapForm.old_serial_number}
                onChange={(e) => setSwapForm({ ...swapForm, old_serial_number: e.target.value })}
                placeholder="Nr seryjny uszkodzonego"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 block mb-0.5">Zamontowany S/N (nowy)</label>
              <input
                list="warranty-serials-list"
                className={inputCls}
                value={swapForm.new_serial_number}
                onChange={(e) => {
                  const val = e.target.value;
                  const sObj = (bomData.serials || []).find((s) => s.serial_number === val);
                  setSwapForm({
                    ...swapForm,
                    new_serial_number: val,
                    new_serial_id: sObj ? sObj.id : '',
                    component_name: swapForm.component_name || sObj?.component_name || ''
                  });
                }}
                placeholder="Nr seryjny nowego"
              />
              <datalist id="warranty-serials-list">
                {(bomData.serials || []).map((s) => (
                  <option key={s.id} value={s.serial_number}>{s.component_name}</option>
                ))}
              </datalist>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-1 min-w-[240px]">
              <select
                className="px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs"
                value={swapForm.old_part_status}
                onChange={(e) => setSwapForm({ ...swapForm, old_part_status: e.target.value })}
              >
                <option value="Do ekspertyzy / RMA">Zdemontowany: Do ekspertyzy / RMA</option>
                <option value="Wysłano do producenta">Zdemontowany: Wysłano do producenta</option>
                <option value="Przekazano do naprawy wewn.">Zdemontowany: Naprawa wewnętrzna ETA</option>
                <option value="Złomowany / Utylizacja">Zdemontowany: Złomowany / Utylizacja</option>
              </select>
              <input
                className={`${inputCls} text-xs flex-1`}
                value={swapForm.notes}
                onChange={(e) => setSwapForm({ ...swapForm, notes: e.target.value })}
                placeholder="Uwagi do wymiany (opcjonalnie)..."
              />
            </div>
            <button
              type="button"
              onClick={addPendingSwap}
              className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shrink-0"
            >
              + Dodaj wymianę do listy
            </button>
          </div>

          {pendingSwaps.length > 0 && (
            <div className="space-y-1 pt-1 border-t border-orange-200 dark:border-orange-800/60">
              {pendingSwaps.map((sw, idx) => (
                <div key={idx} className="flex items-center justify-between text-xs bg-white dark:bg-neutral-800 px-3 py-1.5 rounded-lg border border-orange-200 dark:border-neutral-700">
                  <div>
                    <b>{sw.component_name}</b> · Zdemontowano: <span className="font-mono text-red-600">{sw.old_serial_number || 'brak'}</span> ➔ Zamontowano: <span className="font-mono text-emerald-600 font-bold">{sw.new_serial_number || 'brak'}</span> ({sw.old_part_status})
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingSwaps((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-red-500 hover:text-red-700"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sekcja załączników z realizacji naprawy */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50/70 dark:bg-neutral-900/50 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Paperclip size={16} className="text-emerald-600 dark:text-emerald-400" />
              <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
                Pliki i dokumentacja z naprawy (zdjęcia / protokół serwisowy / pomiary)
              </span>
            </div>
            {files.length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                {files.length} {files.length === 1 ? 'plik wybrany' : 'pliki wybrane'}
              </span>
            )}
          </div>

          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            Możesz od razu dołączyć zdjęcia uszkodzonego/wymienionego elementu, pomiary miernikiem lub roboczy protokół serwisowy. Pliki trafią bezpośrednio do zakładki Załączniki tej sprawy jako dowód naprawy.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  setFiles((prev) => [...prev, ...Array.from(e.target.files)]);
                }
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors"
            >
              <Paperclip size={14} />
              Dodaj pliki z dysku (zdjęcia / PDF / DOCX)
            </button>

            <div className="flex items-center gap-1.5 text-[11px] text-neutral-600 dark:text-neutral-300 ml-auto">
              <span>Kategoria:</span>
              <select
                className="px-2 py-1 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-xs font-medium"
                value={fileCategory}
                onChange={(e) => setFileCategory(e.target.value)}
              >
                <option value="naprawa">Naprawa / Serwis</option>
                <option value="zdjecie">Zdjęcie z obiektu</option>
                <option value="pomiar">Pomiary / Raport techniczny</option>
                <option value="protokol">Protokół serwisowy</option>
                <option value="inny">Inny załącznik</option>
              </select>
            </div>
          </div>

          {files.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {files.map((file, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText size={14} className="text-neutral-500 shrink-0" />
                    <span className="font-medium text-neutral-800 dark:text-neutral-200 truncate">{file.name}</span>
                    <span className="text-[10px] text-neutral-400 shrink-0">
                      ({(file.size / 1024).toFixed(1)} KB)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFile(idx)}
                    className="text-neutral-400 hover:text-red-500 p-1"
                    title="Usuń ten plik"
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {onNavigateTab && (
            <div className="pt-0.5">
              <button
                type="button"
                onClick={() => { onClose(); onNavigateTab('attachments'); }}
                className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold hover:underline"
              >
                Przejdź do zakładki Załączniki (wszystkie pliki sprawy) →
              </button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// Modal Kroku 6: Weryfikacja i Protokół (Wynik weryfikacji + Generator PDF Protokołu)
export const VerificationModal = ({ ticket, meta, onClose, onDone, onRefresh, onNavigateTab, inline = false }) => {
  const [f, setF] = useState({
    verification_result: ticket.verification_result || 'Urządzenie sprawne po wykonaniu naprawy, parametry pracy w normie, brak błędów.',
    protocol_number: ticket.protocol_number || `PROT/${ticket.ticket_number}`,
    status: ticket.status === 'Zamknięte' ? 'Zamknięte' : 'Do zamknięcia',
    clear_doc_wait: true
  });
  const [pdfBusy, setPdfBusy] = useState(false);
  const [generatedPdfName, setGeneratedPdfName] = useState(null);
  const [files, setFiles] = useState([]);
  const fileInputRef = useRef(null);

  const hasEvidence = Boolean(generatedPdfName) || (ticket.attachments || []).some((a) =>
    ['protokol', 'pomiar', 'zdjecie', 'potwierdzenie'].includes(a.kind || a.category)
  );

  const handleGenerateAndAttachPdf = async () => {
    setPdfBusy(true);
    try {
      const mergedTicket = {
        ...ticket,
        verification_result: f.verification_result,
        protocol_number: f.protocol_number
      };
      const filename = await generateAndAttachTicketPdf(mergedTicket, meta, 'Protokół Odbioru i Weryfikacji Naprawy Gwarancyjnej');
      setGeneratedPdfName(filename);
      if (onRefresh) onRefresh();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setPdfBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    setPdfBusy(true);
    try {
      const mergedTicket = {
        ...ticket,
        verification_result: f.verification_result,
        protocol_number: f.protocol_number
      };
      await downloadTicketPdfFile(mergedTicket, meta, 'Protokół Odbioru i Weryfikacji Naprawy Gwarancyjnej');
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setPdfBusy(false);
    }
  };

  const [busy, run] = useSubmit(async () => {
    if (!f.verification_result.trim()) throw new Error('Wpisz wynik weryfikacji (efekt naprawy).');
    if (files.length > 0) {
      const fd = new FormData();
      files.forEach((file) => {
        fd.append('files', file);
      });
      fd.append('category', 'protokol');
      fd.append('kind', 'protokol');
      fd.append('description', `Protokół / dowód weryfikacji (${f.protocol_number || ticket.ticket_number})`);
      await api.post(`/warranty/tickets/${ticket.id}/attachments`, fd);
    }
    return (await api.post(`/warranty/tickets/${ticket.id}/verification`, f)).data;
  }, () => {
    toast.success('Zapisano weryfikację naprawy (Krok 6)');
    onDone();
  });

  return (
    <Modal inline={inline} wide title={`Krok 6: Weryfikacja i Protokół odbioru · ${ticket.ticket_number}`} onClose={onClose} footer={<Footer inline={inline} onClose={onClose} busy={busy} run={run} label="Zatwierdź weryfikację" />}>
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Numer protokołu serwisowego / odbioru">
            <input
              className={inputCls}
              value={f.protocol_number}
              onChange={(e) => setF({ ...f, protocol_number: e.target.value })}
              placeholder="np. PROT/GW/2026/0004"
            />
          </Field>
          <Field label="Status sprawy po weryfikacji">
            <select className={inputCls} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              <option value="Do zamknięcia">Do zamknięcia (gotowe do zamknięcia ✓)</option>
              <option value="Do weryfikacji">Pozostaw w „Do weryfikacji”</option>
            </select>
          </Field>
        </div>

        <Field label="Wynik weryfikacji (efekt naprawy) * — wymagane na Liście Kontrolnej Zamknięcia">
          <textarea
            rows={3}
            className={inputCls}
            value={f.verification_result}
            onChange={(e) => setF({ ...f, verification_result: e.target.value })}
            placeholder="Opis wyniku testów po naprawie, pomiarów, potwierdzenia sprawności..."
          />
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            {[
              'Urządzenie sprawne po wykonaniu naprawy, parametry pracy w normie, brak błędów.',
              'Przeprowadzono testy funkcjonalne i pomiary — wynik pozytywny, przywrócono pełną funkcjonalność.',
              'Wymieniono uszkodzony podzespół i zweryfikowano poprawność działania na obiekcie.'
            ].map((tpl, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setF({ ...f, verification_result: tpl })}
                className="px-2 py-1 rounded bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 text-[10px] font-semibold text-neutral-700 dark:text-neutral-300 text-left"
              >
                + Wstaw gotową formułę #{idx + 1}
              </button>
            ))}
          </div>
        </Field>

        {/* Generator PDF Protokołu / Karty Sprawy prosto do Załączników */}
        <div className="rounded-xl border-2 border-orange-300 dark:border-orange-800 bg-orange-50/50 dark:bg-orange-950/20 p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                <FileText size={16} className="text-orange-600 shrink-0" />
                Dowód naprawy (Protokół PDF / Karta Sprawy)
              </div>
              <p className="text-[11px] text-neutral-600 dark:text-neutral-300 mt-0.5">
                Nie masz skanu protokołu pod ręką? Wygeneruj oficjalny plik <b>.pdf</b> Protokołu i Karty Sprawy jednym kliknięciem — możesz go od razu dopiąć do Załączników (zalicza pozycję „Dowód naprawy” na Liście Kontrolnej Zamknięcia) lub pobrać na dysk.
              </p>
            </div>
            <span className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold ${hasEvidence || files.length > 0
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
              }`}>
              {hasEvidence || files.length > 0 ? '✓ Załącznik dowodowy obecny' : 'Brak załącznika dowodowego'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={pdfBusy}
              onClick={handleGenerateAndAttachPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50"
            >
              <FileText size={14} />
              {pdfBusy ? 'Generowanie PDF...' : '📄 Wygeneruj PDF Protokołu / Karty i dołącz automatycznie do Załączników'}
            </button>

            <button
              type="button"
              disabled={pdfBusy}
              onClick={handleDownloadPdf}
              className={`${btnGhost} text-xs py-2`}
            >
              <Download size={14} />
              ⬇️ Pobierz gotowy plik PDF na dysk
            </button>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) setFiles((prev) => [...prev, ...Array.from(e.target.files)]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`${btnGhost} text-xs py-2`}
            >
              <Paperclip size={14} />
              Dodaj własny plik z dysku (PDF / DOCX / Zdjęcie)
            </button>
          </div>

          {generatedPdfName && (
            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Utworzono plik PDF: {generatedPdfName}</div>
                  <div className="text-[11px] text-emerald-800 dark:text-emerald-300">
                    Plik został automatycznie dodany i jest już widoczny w zakładce „Załączniki” jako Protokół. Możesz od razu zatwierdzić Krok 6 poniżej.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={run}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors disabled:opacity-50"
                >
                  <Check size={14} />
                  {busy ? 'Zatwierdzanie...' : 'Zatwierdź weryfikację teraz'}
                </button>
              </div>
            </div>
          )}

          {files.length > 0 && (
            <div className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
              Wybrane własne pliki do załączenia ({files.length}): {files.map((x) => x.name).join(', ')}
            </div>
          )}

          {onNavigateTab && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => { onClose(); onNavigateTab('attachments'); }}
                className="text-[11px] text-orange-700 dark:text-orange-400 font-semibold hover:underline"
              >
                Przejdź do zakładki Załączniki (podgląd plików PDF / DOCX / zdjęć) →
              </button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// Modal do eksportu, pobrania PDF i wydruku Karty Sprawy Gwarancyjnej
export const PrintExportModal = ({ ticket, meta, onClose, onDone, inline = false }) => {
  const [pdfBusy, setPdfBusy] = useState(false);

  const handlePrint = () => {
    const printWin = window.open('', '_blank', 'width=960,height=850');
    if (!printWin) {
      toast.error('Zezwól na wyskakujące okna w przeglądarce, aby wydrukować kartę sprawy.');
      return;
    }
    const bodyHtml = buildTicketDocumentHtml(ticket, meta, 'Karta Sprawy Gwarancyjnej');
    const html = `<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="utf-8">
  <title>Karta Sprawy Gwarancyjnej - ${ticket.ticket_number}</title>
  <style>
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 6mm; background: #fff; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  </style>
</head>
<body>
  ${bodyHtml}
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 250);
    };
  </script>
</body>
</html>`;
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
  };

  const handleDirectPdfDownload = async () => {
    setPdfBusy(true);
    try {
      await downloadTicketPdfFile(ticket, meta, 'Karta Sprawy Gwarancyjnej i Protokół');
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setPdfBusy(false);
    }
  };

  const handleAttachPdfToTicket = async () => {
    setPdfBusy(true);
    try {
      await generateAndAttachTicketPdf(ticket, meta, 'Protokół i Karta Sprawy Gwarancyjnej');
      if (onDone) onDone();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setPdfBusy(false);
    }
  };

  const handleJsonDownload = () => {
    const filename = `${(ticket.ticket_number || 'sprawa').replace(/[\/\\]/g, '_')}_historia.json`;
    const blob = new Blob([JSON.stringify(ticket, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success('Pobrano plik JSON');
  };

  return (
    <Modal inline={inline} wide title={`Eksport / Karta sprawy PDF · ${ticket.ticket_number}`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-xs text-neutral-500">
          Wybierz sposób wygenerowania Karty Sprawy Gwarancyjnej / Protokołu:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            disabled={pdfBusy}
            onClick={handleDirectPdfDownload}
            className="flex flex-col items-center justify-center p-5 rounded-xl border-2 border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20 hover:bg-emerald-100/50 dark:hover:bg-emerald-900/30 transition-all text-center group disabled:opacity-50"
          >
            <Download size={28} className="text-emerald-600 mb-2 group-hover:scale-110 transition-transform" />
            <span className="text-xs font-bold text-neutral-900 dark:text-white">
              {pdfBusy ? 'Generowanie PDF...' : '⬇️ Pobierz gotowy plik PDF'}
            </span>
            <span className="text-[11px] text-neutral-500 mt-1">
              Tworzy i pobiera od razu plik <b>.pdf</b> na dysk (bez otwierania okna drukowania)
            </span>
          </button>

          <button
            disabled={pdfBusy}
            onClick={handleAttachPdfToTicket}
            className="flex flex-col items-center justify-center p-5 rounded-xl border-2 border-orange-500 bg-orange-50/40 dark:bg-orange-950/20 hover:bg-orange-100/50 dark:hover:bg-orange-900/30 transition-all text-center group disabled:opacity-50"
          >
            <FileText size={28} className="text-orange-600 mb-2 group-hover:scale-110 transition-transform" />
            <span className="text-xs font-bold text-neutral-900 dark:text-white">
              {pdfBusy ? 'Tworzenie...' : '📎 Wygeneruj PDF i dodaj do Załączników'}
            </span>
            <span className="text-[11px] text-neutral-500 mt-1">
              Automatycznie zapisuje wygenerowany PDF w zakładce „Załączniki” jako Protokół (zalicza dowód naprawy)
            </span>
          </button>

          <button
            onClick={handlePrint}
            className="flex flex-col items-center justify-center p-5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600 bg-white dark:bg-neutral-800 transition-all text-center group"
          >
            <Printer size={28} className="text-neutral-600 dark:text-neutral-300 mb-2 group-hover:scale-110 transition-transform" />
            <span className="text-xs font-bold text-neutral-900 dark:text-white">🖨️ Drukuj (okno drukarki A4)</span>
            <span className="text-[11px] text-neutral-500 mt-1">
              Otwiera kartę sprawy w nowym oknie gotowym do bezpośredniego wydruku
            </span>
          </button>
        </div>

        <div className="pt-2 border-t border-neutral-200 dark:border-neutral-700 flex justify-end">
          <button onClick={handleJsonDownload} className={`${btnGhost} text-xs`}>
            <Download size={13} /> Pobierz surowy plik techniczny JSON
          </button>
        </div>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// Samodzielny Modal Ewidencji Wymiany Komponentu (zsynchronizowany z magazynem i BOM produktu ETA)
export const ComponentSwapModal = ({ ticket, onClose, onDone, inline = false }) => {
  const [bomData, setBomData] = useState({ bom_items: [], components: [], serials: [] });
  const [compSearch, setCompSearch] = useState('');
  const [showCompList, setShowCompList] = useState(false);
  const [f, setF] = useState({
    component_id: '',
    component_name: '',
    old_serial_id: '',
    old_serial_number: '',
    new_serial_id: '',
    new_serial_number: '',
    old_part_status: 'Do ekspertyzy / RMA',
    swapped_at: toLocalInput(new Date().toISOString()),
    notes: '',
    update_bom: true
  });

  useEffect(() => {
    api.get(`/warranty/tickets/${ticket.id}/bom-components`).then((res) => {
      if (res.data) setBomData(res.data);
    }).catch(() => { });
  }, [ticket.id]);

  const selectedComp = (bomData.components || []).find(
    (c) => String(c.id) === String(f.component_id) || c.name.toLowerCase() === f.component_name.toLowerCase()
  );

  const bomMatch = (bomData.bom_items || []).find(
    (b) => (selectedComp && b.component_id === selectedComp.id) || b.component_name?.toLowerCase() === f.component_name.toLowerCase()
  );

  const isSerialized = selectedComp ? selectedComp.is_serialized !== false : true;

  const filteredComponents = (bomData.components || []).filter((c) => {
    if (!compSearch.trim()) return true;
    const q = compSearch.toLowerCase();
    return (
      (c.name || '').toLowerCase().includes(q) ||
      (c.index_code || '').toLowerCase().includes(q) ||
      (c.category || '').toLowerCase().includes(q) ||
      (c.manufacturer_code || '').toLowerCase().includes(q)
    );
  });

  const availableSerialsForComp = (bomData.serials || []).filter(
    (s) => !selectedComp?.id || s.component_id === selectedComp.id
  );

  const selectComponent = (comp) => {
    const existingInBom = (bomData.bom_items || []).find((b) => b.component_id === comp.id);
    setF((prev) => ({
      ...prev,
      component_id: comp.id,
      component_name: comp.name,
      old_serial_id: existingInBom?.installed_serial_id || prev.old_serial_id,
      old_serial_number: existingInBom?.installed_serial_number || prev.old_serial_number
    }));
    setCompSearch(comp.name);
    setShowCompList(false);
  };

  const [busy, run] = useSubmit(async () => {
    if (!f.component_name.trim()) throw new Error('Podaj lub wybierz nazwę wymienianego komponentu.');
    return (await api.post(`/warranty/tickets/${ticket.id}/component-swaps`, f)).data;
  }, () => {
    toast.success('Zarejestrowano wymianę komponentu i zsynchronizowano z BOM');
    onDone();
  });

  return (
    <Modal inline={inline} wide title={`Ewidencja wymiany komponentu · ${ticket.ticket_number}`} onClose={onClose} footer={<Footer inline={inline} onClose={onClose} busy={busy} run={run} label="Zapisz wymianę komponentu" />}>
      <div className="space-y-4">
        <div className="rounded-xl bg-orange-50/70 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-800 p-3 text-xs text-orange-900 dark:text-orange-200 flex items-start gap-2">
          <Info size={16} className="text-orange-600 shrink-0 mt-0.5" />
          <div>
            <b>Pełna synchronizacja z ETA Dashboard:</b> Wymiana zostanie zapisana na Karcie Sprawy i w Protokole PDF.
            Jeśli komponent był już w strukturze BOM produktu, jego numer seryjny zostanie zaktualizowany. Jeśli nie był pierwotnie wpisany w BOM, zostanie <b>automatycznie dodany do BOM produktu</b> z nowym S/N.
          </div>
        </div>

        {/* 1. Szybki wybór z BOM podłączonego produktu (jeśli produkt jest powiązany) */}
        {bomData.bom_items?.length > 0 && (
          <div className="space-y-1.5 p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-700">
            <label className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
              <Package size={13} className="text-emerald-600" />
              Podzespoły w bieżącym BOM produktu ETA (kliknij, aby wybrać do wymiany):
            </label>
            <div className="flex flex-wrap gap-1.5">
              {bomData.bom_items.map((item) => (
                <button
                  key={item.bom_id}
                  type="button"
                  onClick={() => {
                    const matchedComp = (bomData.components || []).find((c) => c.id === item.component_id);
                    setF((prev) => ({
                      ...prev,
                      component_id: item.component_id || '',
                      component_name: item.component_name || '',
                      old_serial_id: item.installed_serial_id || '',
                      old_serial_number: item.installed_serial_number || ''
                    }));
                    setCompSearch(item.component_name || '');
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${f.component_id === item.component_id || f.component_name === item.component_name
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-white dark:bg-neutral-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 border-neutral-200 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200'
                    }`}
                >
                  <Package size={12} className={f.component_id === item.component_id ? 'text-white' : 'text-emerald-600'} />
                  <span>{item.component_name}</span>
                  {item.installed_serial_number && (
                    <span className="font-mono text-[10px] opacity-80">(S/N: {item.installed_serial_number})</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 2. Fizyczne wyszukiwanie z pełnej bazy komponentów ETA Dashboard */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-neutral-800 dark:text-neutral-200 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Search size={14} className="text-emerald-600" />
              Fizyczny wybór z listy komponentów ETA Dashboard:
            </span>
            {selectedComp && (
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${isSerialized
                  ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-300'
                }`}>
                {isSerialized ? 'Wymaga S/N (serializowany)' : 'Nieserializowany (S/N opcjonalny)'}
              </span>
            )}
          </label>

          <div className="relative">
            <input
              type="text"
              className={inputCls}
              placeholder="Wpisz nazwę, indeks lub kod podzespołu z magazynu ETA..."
              value={f.component_name || compSearch}
              onFocus={() => setShowCompList(true)}
              onChange={(e) => {
                const val = e.target.value;
                setCompSearch(val);
                const matched = (bomData.components || []).find((c) => c.name.toLowerCase() === val.toLowerCase());
                setF({
                  ...f,
                  component_name: val,
                  component_id: matched ? matched.id : ''
                });
                setShowCompList(true);
              }}
            />

            {showCompList && filteredComponents.length > 0 && (
              <div className="absolute top-full left-0 right-0 z-50 mt-1 max-h-56 overflow-y-auto bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-lg divide-y divide-neutral-100 dark:divide-neutral-700">
                {filteredComponents.slice(0, 15).map((comp) => {
                  const inBom = (bomData.bom_items || []).some((b) => b.component_id === comp.id);
                  return (
                    <div
                      key={comp.id}
                      onClick={() => selectComponent(comp)}
                      className="p-2.5 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                          <Package size={13} className="text-emerald-600" />
                          {comp.name}
                          {inBom && (
                            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                              W BOM
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-neutral-500 flex items-center gap-2 mt-0.5">
                          {comp.index_code && <span>Indeks: <b>{comp.index_code}</b></span>}
                          {comp.category && <span>Kat.: {comp.category}</span>}
                          <span>Magazyn: <b>{comp.current_stock ?? 0} szt.</b></span>
                        </div>
                      </div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${comp.is_serialized
                          ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                          : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300'
                        }`}>
                        {comp.is_serialized ? 'Serializowany' : 'Nieserializowany'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Dynamiczny wskaźnik statusu BOM dla wybranego komponentu */}
          {f.component_name && (
            <div className={`p-2.5 rounded-lg text-xs flex items-center gap-2 ${bomMatch
                ? 'bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800'
                : 'bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800'
              }`}>
              <CheckCircle2 size={15} className={bomMatch ? 'text-emerald-600' : 'text-amber-600'} />
              <span>
                {bomMatch
                  ? `Podzespół znajduje się w BOM produktu (obecnie S/N: ${bomMatch.installed_serial_number || 'brak'}). Zostanie zaktualizowany o nowo zamontowany egzemplarz.`
                  : `Podzespół nie był pierwotnie ujęty w BOM produktu. Po zapisie zostanie automatycznie dopisany do struktury BOM produktu w ETA Dashboard z nowym numerem seryjnym.`}
              </span>
            </div>
          )}

          {!isSerialized && selectedComp && (
            <div className="p-2 rounded-lg bg-neutral-100 dark:bg-neutral-800/80 text-[11px] text-neutral-600 dark:text-neutral-300">
              ℹ️ Ten podzespół jest oznaczony jako <b>nieserializowany</b>. Wprowadzenie numeru seryjnego nie jest wymagane.
            </div>
          )}
        </div>

        {/* 3. Numery seryjne: Stary S/N oraz Nowy S/N */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label={`Zdemontowany S/N (uszkodzony) ${isSerialized ? '*' : '(opcjonalnie)'}`}>
            <input
              className={inputCls}
              value={f.old_serial_number}
              onChange={(e) => setF({ ...f, old_serial_number: e.target.value })}
              placeholder={isSerialized ? "np. SN-OLD-2024-0012" : "Brak / nie dotyczy"}
            />
          </Field>

          <Field label={`Zamontowany S/N (nowy / sprawny) ${isSerialized ? '*' : '(opcjonalnie)'}`}>
            <input
              list="modal-serials-list"
              className={inputCls}
              value={f.new_serial_number}
              onChange={(e) => {
                const val = e.target.value;
                const sObj = (bomData.serials || []).find((s) => s.serial_number === val);
                setF({
                  ...f,
                  new_serial_number: val,
                  new_serial_id: sObj ? sObj.id : '',
                  component_name: f.component_name || sObj?.component_name || ''
                });
              }}
              placeholder={isSerialized ? "Wpisz lub wybierz z magazynu..." : "Brak / nie dotyczy"}
            />
            <datalist id="modal-serials-list">
              {availableSerialsForComp.map((s) => (
                <option key={s.id} value={s.serial_number}>
                  {s.component_name} ({s.status})
                </option>
              ))}
            </datalist>

            {/* Szybkie klikalne numery S/N dostępne na stanie magazynu */}
            {availableSerialsForComp.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                <span className="text-[10px] text-neutral-400 self-center mr-1">Z magazynu:</span>
                {availableSerialsForComp.slice(0, 4).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setF({ ...f, new_serial_id: s.id, new_serial_number: s.serial_number })}
                    className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-neutral-100 hover:bg-emerald-100 dark:bg-neutral-800 dark:hover:bg-emerald-950/50 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700"
                  >
                    {s.serial_number}
                  </button>
                ))}
              </div>
            )}
          </Field>
        </div>

        {/* 4. Data, status starej części i uwagi */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Status zdemontowanego (uszkodzonego) komponentu">
            <select
              className={inputCls}
              value={f.old_part_status}
              onChange={(e) => setF({ ...f, old_part_status: e.target.value })}
            >
              <option value="Do ekspertyzy / RMA">Do ekspertyzy / RMA</option>
              <option value="Wysłano do producenta">Wysłano do producenta (reklamacja)</option>
              <option value="Przekazano do naprawy wewn.">Przekazano do naprawy wewnętrznej ETA</option>
              <option value="Złomowany / Utylizacja">Złomowany / Utylizacja</option>
              <option value="Sprawny - powrót na magazyn">Sprawny — powrót na magazyn</option>
            </select>
          </Field>

          <Field label="Data i godzina wymiany">
            <input
              type="datetime-local"
              className={inputCls}
              value={f.swapped_at}
              onChange={(e) => setF({ ...f, swapped_at: e.target.value })}
            />
          </Field>
        </div>

        <Field label="Uwagi serwisowe dot. wymiany">
          <input
            className={inputCls}
            value={f.notes}
            onChange={(e) => setF({ ...f, notes: e.target.value })}
            placeholder="np. Wymiana w szafie peronowej nr 2, pomiary napięcia wyjściowego 24.1V OK..."
          />
        </Field>

        <label className="flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={f.update_bom}
            onChange={(e) => setF({ ...f, update_bom: e.target.checked })}
            className="rounded text-emerald-600"
          />
          <span className="font-semibold">
            Synchronizuj z BOM produktu w ETA Dashboard (zaktualizuj istniejący komponent lub dopisz nowy z nowym S/N)
          </span>
        </label>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// Modal ręcznego wysłania ponaglenia / przypomnienia (Wewnętrzne w dzwoneczku + e-mail lub do podwykonawcy)
export const NudgeModal = ({ ticket, onClose, onDone, inline = false }) => {
  const [target, setTarget] = useState('internal');
  const [sendEmail, setSendEmail] = useState(true);
  const [message, setMessage] = useState(
    `Proszę o pilną aktualizację statusu lub realizację kolejnego kroku w sprawie ${ticket.ticket_number} (${ticket.next_action || 'Weryfikacja zgłoszenia'}).`
  );

  const [busy, run] = useSubmit(async () => {
    return (await api.post(`/warranty/tickets/${ticket.id}/nudge`, {
      target,
      send_email: sendEmail,
      message
    })).data;
  }, () => {
    toast.success('Wysłano ponaglenie / powiadomienie!');
    onDone();
  });

  return (
    <Modal inline={inline} title={`Wyślij ponaglenie · ${ticket.ticket_number}`} onClose={onClose} footer={<Footer inline={inline} onClose={onClose} busy={busy} run={run} label="Wyślij ponaglenie teraz" />}>
      <div className="space-y-3.5">
        <Field label="Odbiorca ponaglenia">
          <select className={inputCls} value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="internal">Wewnętrzne — Właściciele, Koordynatorzy i Wykonawcy sprawy w ETA</option>
            {ticket.vendor?.email && (
              <option value="vendor">Zewnętrzne — Producent / Podwykonawca ({ticket.vendor.name}: {ticket.vendor.email})</option>
            )}
          </select>
        </Field>

        <Field label="Treść ponaglenia / przypomnienia *">
          <textarea
            rows={4}
            className={inputCls}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </Field>

        {target === 'internal' && (
          <label className="flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer">
            <input
              type="checkbox"
              checked={sendEmail}
              onChange={(e) => setSendEmail(e.target.checked)}
              className="rounded text-emerald-600"
            />
            <span>Oprócz powiadomienia w dzwoneczku aplikacji wyślij także wiadomość e-mail do przypisanych osób</span>
          </label>
        )}
      </div>
    </Modal>
  );
};
