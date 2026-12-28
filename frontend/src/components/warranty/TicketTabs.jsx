import React, { useState, useMemo, useRef, useEffect } from 'react';
import toast from 'react-hot-toast';
import { renderAsync } from 'docx-preview';
import {
  StickyNote, Phone, MailOpen, Send, Wrench, Gavel, Activity, Timer, UserCheck, RotateCcw, Siren, Paperclip, Download,
  Copy, Check, Plus, FileText, ShieldCheck, Pause, Play, CalendarClock, Mail, Eye, ChevronDown, ChevronUp, Clock,
  Folder, Archive, Trash2, Sparkles, X, UploadCloud, FolderArchive
} from 'lucide-react';
import api from '../../api/axios';
import {
  Modal, Field, inputCls, btnPrimary, btnGhost, card, errMsg, fmtDT, toLocalInput, Empty, downloadFile, relTime,
  copyToClipboard, AUDIT_ACTION_LABELS, formatUserName, replaceUserIdsInText
} from './common';
import { TimerActionModal, downloadTicketPdfFile, generateAndAttachTicketPdf } from './TicketModals';

const EV = {
  note: { icon: StickyNote, label: 'Notatka', cls: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300' },
  notatka: { icon: StickyNote, label: 'Notatka', cls: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300' },
  phone: { icon: Phone, label: 'Rozmowa telefoniczna', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300' },
  email_in: { icon: MailOpen, label: 'E-mail / pismo odebrane', cls: 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300' },
  email_out: { icon: Send, label: 'E-mail / pismo wysłane', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' },
  letter_sent: { icon: Send, label: 'Wysłano pismo', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' },
  visit: { icon: Wrench, label: 'Wizyta / serwis', cls: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300' },
  decision: { icon: Gavel, label: 'Decyzja / ustalenie', cls: 'bg-violet-100 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300' },
  status: { icon: Activity, label: 'Zmiana statusu', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300' },
  status_change: { icon: Activity, label: 'Zmiana statusu', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300' },
  assignment: { icon: UserCheck, label: 'Przypisanie', cls: 'bg-teal-100 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300' },
  assignment_change: { icon: UserCheck, label: 'Zmiana przydziału', cls: 'bg-teal-100 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300' },
  owner_assigned: { icon: UserCheck, label: 'Właściciel sprawy', cls: 'bg-teal-100 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300' },
  created: { icon: Plus, label: 'Rejestracja sprawy', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' },
  ticket_created: { icon: Plus, label: 'Rejestracja sprawy', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' },
  attachment_added: { icon: Paperclip, label: 'Dodano załącznik', cls: 'bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300' },
  flags_change: { icon: Activity, label: 'Statusy pomocnicze', cls: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-950/50 dark:text-yellow-300' },
  flags_updated: { icon: Activity, label: 'Statusy pomocnicze', cls: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-950/50 dark:text-yellow-300' },
  liability_decision: { icon: Gavel, label: 'Odpowiedzialność', cls: 'bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-950/50 dark:text-fuchsia-300' },
  liability: { icon: Gavel, label: 'Odpowiedzialność', cls: 'bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-950/50 dark:text-fuchsia-300' },
  closed: { icon: ShieldCheck, label: 'Zamknięcie zgłoszenia', cls: 'bg-neutral-200 text-neutral-800 dark:bg-neutral-700 dark:text-neutral-200' },
  reopened: { icon: RotateCcw, label: 'Wznowienie sprawy', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300' },
  reopen: { icon: RotateCcw, label: 'Wznowienie sprawy', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300' },
  sla: { icon: Timer, label: 'Termin SLA', cls: 'bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300' },
  sla_warning: { icon: Timer, label: 'Ostrzeżenie SLA', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300' },
  timer_adjusted: { icon: Timer, label: 'Modyfikacja SLA', cls: 'bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300' },
  task_done: { icon: Check, label: 'Wykonanie zadania', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' },
  product_linked: { icon: Wrench, label: 'Podłączono produkt ETA', cls: 'bg-teal-100 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300' },
  chase: { icon: Siren, label: 'Ponaglenie', cls: 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300' },
  system: { icon: Activity, label: 'System', cls: 'bg-neutral-100 text-neutral-500 dark:bg-neutral-700 dark:text-neutral-400' }
};
const PARTY = { client: 'klient / PKP PLK', vendor: 'producent / podwykonawca', internal: 'wewnętrzne' };
const uname = (u, usersList = []) => formatUserName(u, usersList);

// ---------------------------------------------------------------------------
export const HistoryTab = ({ ticket, meta, me, reload }) => {
  const [f, setF] = useState({ type: 'note', party: 'internal', subject: '', content: '', counterparty: '', occurred_at: toLocalInput(new Date()), complete_timer_id: '' });
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const open = ticket.status !== 'Zamknięte';
  const runTimers = (ticket.timers || []).filter((t) => ['running', 'breached'].includes(t.status || t.state));
  const usersList = meta?.users || [];

  const submit = async () => {
    if (!f.content.trim() && !f.subject.trim()) return toast.error('Wpisz treść zdarzenia');
    setBusy(true);
    try {
      await api.post(`/warranty/tickets/${ticket.id}/events`, {
        kind: f.type || 'notatka',
        type: f.type || 'notatka',
        title: f.subject || EV[f.type]?.label || 'Notatka',
        subject: f.subject || EV[f.type]?.label || 'Notatka',
        details: f.content,
        content: f.content,
        audience: f.party || 'internal',
        party: f.party || 'internal',
        counterparty: f.counterparty,
        occurred_at: f.occurred_at,
        complete_timer_id: f.complete_timer_id || undefined
      });
      setF({ ...f, subject: '', content: '', counterparty: '', complete_timer_id: '', occurred_at: toLocalInput(new Date()) });
      toast.success('Dodano wpis do historii');
      reload();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  const events = useMemo(() => {
    const list = [...(ticket?.events || [])].reverse();
    if (filter === 'corr') return list.filter((e) => ['email_in', 'email_out', 'phone', 'letter_sent'].includes(e.kind || e.type));
    if (filter === 'vendor') return list.filter((e) => (e.audience || e.party) === 'vendor');
    if (filter === 'sys') return list.filter((e) => !['email_in', 'email_out', 'phone', 'note', 'notatka', 'visit'].includes(e.kind || e.type));
    return list;
  }, [ticket?.events, filter]);

  return (
    <div className="space-y-4">
      {open && me?.perms?.ticket_write && (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 p-4 space-y-3 bg-neutral-50/50 dark:bg-neutral-900/30">
          <div className="text-xs font-bold text-neutral-700 dark:text-neutral-200">Dodaj wpis (historia jest tylko dopisywana - nie można jej edytować ani usuwać)</div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <select className={inputCls} value={f.type} onChange={set('type')}>
              {['note', 'phone', 'email_in', 'email_out', 'visit', 'decision'].map((t) => <option key={t} value={t}>{EV[t]?.label || t}</option>)}
            </select>
            <select className={inputCls} value={f.party} onChange={set('party')}>{Object.entries(PARTY).map(([k, v]) => <option key={k} value={k}>Strona: {v}</option>)}</select>
            <input type="datetime-local" className={inputCls} value={f.occurred_at} onChange={set('occurred_at')} />
            <input className={inputCls} placeholder="Nadawca / adresaci" value={f.counterparty} onChange={set('counterparty')} />
          </div>
          {['email_in', 'email_out'].includes(f.type) && <input className={inputCls} placeholder="Temat wiadomości" value={f.subject} onChange={set('subject')} />}
          <textarea rows={3} className={inputCls} placeholder="Treść / ustalenia / opis czynności..." value={f.content} onChange={set('content')} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select className={`${inputCls} md:w-80`} value={f.complete_timer_id} onChange={set('complete_timer_id')}>
              <option value="">Nie zamykaj żadnego terminu</option>
              {runTimers.map((t) => <option key={t.id} value={t.id}>Zamknij termin: {t.label} ({t.party === 'vendor' ? 'producent' : 'klient'})</option>)}
            </select>
            <button className={btnPrimary} onClick={submit} disabled={busy}><Plus size={14} /> Dodaj wpis</button>
          </div>
        </div>
      )}

      <div className="flex items-center gap-1.5 text-[11px] font-semibold">
        {[['all', 'Wszystko'], ['corr', 'Korespondencja i rozmowy'], ['vendor', 'Producent / podwykonawca'], ['sys', 'Terminy i system']].map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} className={`px-2.5 py-1 rounded-lg ${filter === k ? 'bg-emerald-600 text-white' : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300'}`}>{l}</button>
        ))}
        <span className="ml-auto text-neutral-400">{events.length} wpisów</span>
      </div>

      {events.length === 0 ? <Empty>Brak wpisów</Empty> : (
        <ol className="relative border-l-2 border-neutral-200 dark:border-neutral-700 ml-3 space-y-4">
          {events.map((e) => {
            const kindKey = e.kind || e.type || 'system';
            const evMeta = EV[kindKey] || EV.system;
            const Icon = evMeta.icon;
            const title = replaceUserIdsInText(e.title || e.subject, usersList);
            const details = replaceUserIdsInText(e.details || e.content, usersList);
            const date = e.created_at || e.createdAt || e.occurred_at;
            const author = uname(e.author, usersList);
            const party = e.audience || e.party || 'internal';
            const counterparty = e.metadata?.counterparty || e.counterparty;
            return (
              <li key={e.id} className="ml-5 relative">
                <span className={`absolute -left-[33px] top-0 w-7 h-7 rounded-full flex items-center justify-center ${evMeta.cls} border-2 border-white dark:border-neutral-800`}><Icon size={13} /></span>
                <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-neutral-500">
                  <b className="text-neutral-700 dark:text-neutral-200">{evMeta.label}</b>
                  {party !== 'internal' && <span className="px-1.5 rounded bg-neutral-100 dark:bg-neutral-700">{PARTY[party] || party}{e.direction ? (e.direction === 'in' ? ' ← odebrano' : ' → wysłano') : ''}</span>}
                  <span>{fmtDT(date)}</span>
                  <span>· {author}</span>
                </div>
                {title && <div className="text-xs font-semibold text-neutral-900 dark:text-white mt-0.5">{title}</div>}
                {counterparty && <div className="text-[11px] text-neutral-400">{counterparty}</div>}
                {details && <div className="text-xs text-neutral-700 dark:text-neutral-300 mt-0.5 whitespace-pre-wrap">{details}</div>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
export const TasksTab = ({ ticket, meta, me, reload }) => {
  const [f, setF] = useState({ title: '', scope: 'internal', due_at: '', assignee_id: ticket.owner_id || '' });
  const [timePickerTaskId, setTimePickerTaskId] = useState(null);
  const [customDoneAt, setCustomDoneAt] = useState(() => toLocalInput(new Date()));
  const [localTasks, setLocalTasks] = useState(ticket?.tasks || []);

  useEffect(() => {
    setLocalTasks(ticket?.tasks || []);
  }, [ticket?.tasks]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const open = ticket.status !== 'Zamknięte';
  const usersList = meta?.users || [];

  const add = async () => {
    if (!f.title.trim()) return toast.error('Podaj tytuł zadania');
    const optTask = {
      id: `temp-${Date.now()}`,
      title: f.title,
      scope: f.scope,
      due_at: f.due_at || null,
      assignee_id: f.assignee_id ? Number(f.assignee_id) : null,
      done_at: null,
      created_at: new Date().toISOString()
    };
    setLocalTasks((prev) => [...prev, optTask]);
    const toSend = { ...f, assignee_id: f.assignee_id || undefined, due_at: f.due_at || undefined };
    setF({ ...f, title: '', due_at: '' });
    try {
      await api.post(`/warranty/tickets/${ticket.id}/tasks`, toSend);
      reload();
    } catch (e) {
      toast.error(errMsg(e));
      setLocalTasks(ticket?.tasks || []);
    }
  };

  const toggle = async (t, explicitTime = null) => {
    const newDoneAt = explicitTime || (t.done_at ? null : new Date().toISOString());
    setLocalTasks((prev) =>
      prev.map((item) => (item.id === t.id ? { ...item, done_at: newDoneAt } : item))
    );
    setTimePickerTaskId(null);
    if (explicitTime) toast.success('Zapisano wykonanie zadania ze wskazaną godziną');

    try {
      const payload = explicitTime
        ? { done: true, completed_at: explicitTime }
        : { done: !t.done_at };
      await api.put(`/warranty/tasks/${t.id}`, payload);
      reload();
    } catch (e) {
      toast.error(errMsg(e));
      setLocalTasks(ticket?.tasks || []);
    }
  };

  const resched = async (t) => {
    const nd = window.prompt('Nowy termin (RRRR-MM-DD GG:MM):', toLocalInput(t.due_at).replace('T', ' '));
    if (!nd) return;
    const reason = window.prompt('Uzasadnienie zmiany terminu (wymagane):');
    if (!reason) return;
    try {
      await api.put(`/warranty/tasks/${t.id}`, { due_at: nd.replace(' ', 'T'), reason });
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const groups = [['vendor', 'Producent / podwykonawca'], ['internal', 'Wewnętrzne ETA']];
  return (
    <div className="space-y-4">
      {open && me?.perms?.ticket_write && (
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2 items-end">
          <input className={`${inputCls} col-span-2`} placeholder="Nowe zadanie..." value={f.title} onChange={set('title')} />
          <select className={inputCls} value={f.scope} onChange={set('scope')}><option value="internal">Wewnętrzne</option><option value="vendor">Producent / podwykonawca</option></select>
          <input type="datetime-local" className={inputCls} value={f.due_at} onChange={set('due_at')} />
          <select className={inputCls} value={f.assignee_id} onChange={set('assignee_id')}><option value="">- nikt -</option>{usersList.map((u) => <option key={u.id} value={u.id}>{u.name || u.full_name || u.username}</option>)}</select>
          <button className={btnPrimary} onClick={add}><Plus size={14} /> Dodaj</button>
        </div>
      )}
      {groups.map(([scope, label]) => {
        const list = (localTasks || []).filter((t) => t.scope === scope).sort((a, b) => !!a.done_at - !!b.done_at || new Date(a.due_at || 8.64e15) - new Date(b.due_at || 8.64e15));
        return (
          <div key={scope}>
            <div className="text-[11px] font-bold uppercase text-neutral-400 mb-1.5">{label} ({list.length})</div>
            {!list.length ? <div className="text-xs text-neutral-400 px-1">Brak zadań</div> : (
              <ul className="divide-y divide-neutral-100 dark:divide-neutral-700/60 rounded-xl border border-neutral-200 dark:border-neutral-700">
                {list.map((t) => {
                  const over = !t.done_at && t.due_at && new Date(t.due_at) < new Date();
                  const isEditingTime = timePickerTaskId === t.id;
                  return (
                    <li key={t.id} className="px-3 py-2.5 space-y-2">
                      <div className="flex flex-wrap items-center gap-3">
                        <input
                          type="checkbox"
                          checked={!!t.done_at}
                          disabled={!me?.perms?.ticket_write}
                          onChange={() => toggle(t)}
                          title="Zaznacz wykonanie w tej chwili"
                        />
                        <div className="min-w-0 flex-1">
                          <div className={`text-xs font-semibold ${t.done_at ? 'line-through text-neutral-400' : 'text-neutral-800 dark:text-neutral-100'}`}>{t.title}</div>
                          <div className="text-[11px] text-neutral-400">
                            {t.assignee ? uname(t.assignee, usersList) : 'bez przypisania'}
                            {t.vendor ? ` · ${t.vendor.name}` : ''}
                            {t.done_at ? <span className="text-emerald-600 dark:text-emerald-400 font-medium"> · wykonano {fmtDT(t.done_at)}</span> : ''}
                          </div>
                        </div>
                        {t.due_at && <span className={`text-[11px] font-semibold ${over ? 'text-red-600' : 'text-neutral-500'}`}>{fmtDT(t.due_at)} {!t.done_at && <span className="opacity-70">({relTime(t.due_at)})</span>}</span>}
                        {me?.perms?.ticket_write && (
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditingTime) {
                                setTimePickerTaskId(null);
                              } else {
                                setCustomDoneAt(toLocalInput(t.done_at || new Date()));
                                setTimePickerTaskId(t.id);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-emerald-500 hover:text-emerald-600 transition-colors"
                            title="Wprowadź dokładną datę i godzinę wykonania (np. zgłoszoną telefonicznie z terenu)"
                          >
                            <Clock size={12} />
                            {t.done_at ? 'Zmień godz. wykonania' : 'Podaj godz. wykonania'}
                          </button>
                        )}
                        {!t.done_at && me?.perms?.ticket_write && t.due_at && <button className="text-[11px] text-neutral-400 hover:text-emerald-600" onClick={() => resched(t)} title="Zmień planowany termin"><CalendarClock size={14} /></button>}
                      </div>

                      {isEditingTime && (
                        <div className="ml-6 p-2.5 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex flex-wrap items-center gap-2 text-xs">
                          <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                            Faktyczna data i godzina zakończenia (np. w terenie):
                          </span>
                          <input
                            type="datetime-local"
                            className={`${inputCls} w-auto py-1 text-xs`}
                            value={customDoneAt}
                            onChange={(e) => setCustomDoneAt(e.target.value)}
                          />
                          <button
                            type="button"
                            className={`${btnPrimary} py-1 px-2.5 text-xs`}
                            onClick={() => toggle(t, customDoneAt)}
                          >
                            <Check size={13} /> Zatwierdź wykonanie
                          </button>
                          <button
                            type="button"
                            className={`${btnGhost} py-1 px-2 text-xs`}
                            onClick={() => setTimePickerTaskId(null)}
                          >
                            Anuluj
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
};

// ---------------------------------------------------------------------------
const KINDS = {
  protokol: 'Protokół serwisowy',
  pomiar: 'Pomiar / raport techniczny',
  zdjecie: 'Zdjęcie / dokumentacja fotograficzna',
  potwierdzenie: 'Potwierdzenie odbioru',
  korespondencja: 'Korespondencja',
  ekspertyza: 'Ekspertyza / opinia',
  faktura: 'Faktura / kosztorys',
  inny: 'Inny dokument'
};
const size = (b) => {
  if (!b) return '0 KB';
  return b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
};

// ---------------------------------------------------------------------------
// Modal podglądu załącznika (PDF / DOCX / Zdjęcia / Tekst)
const AttachmentPreviewModal = ({ attachment, onClose }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [blobUrl, setBlobUrl] = useState(null);
  const [textContent, setTextContent] = useState('');
  const [previewKind, setPreviewKind] = useState('unknown');
  const docxContainerRef = useRef(null);

  const fileName = attachment?.original_name || attachment?.file_name || 'plik';
  const ext = (fileName.split('.').pop() || '').toLowerCase();

  useEffect(() => {
    let active = true;
    let createdUrl = null;

    const loadPreview = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await api.get(`/warranty/attachments/${attachment.id}/download`, { responseType: 'blob' });
        if (!active) return;

        const mime = res.data?.type || attachment.mime_type || '';
        if (ext === 'pdf' || mime.includes('pdf')) {
          const pdfBlob = new Blob([res.data], { type: 'application/pdf' });
          createdUrl = URL.createObjectURL(pdfBlob);
          setBlobUrl(createdUrl);
          setPreviewKind('pdf');
        } else if (ext === 'docx' || mime.includes('wordprocessingml')) {
          setPreviewKind('docx');
          setTimeout(async () => {
            if (docxContainerRef.current) {
              docxContainerRef.current.innerHTML = '';
              await renderAsync(res.data, docxContainerRef.current);
            }
          }, 60);
        } else if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].includes(ext) || mime.startsWith('image/')) {
          createdUrl = URL.createObjectURL(res.data);
          setBlobUrl(createdUrl);
          setPreviewKind('image');
        } else if (['txt', 'csv', 'json', 'log', 'md', 'xml'].includes(ext) || mime.startsWith('text/')) {
          const txt = await res.data.text();
          setTextContent(txt);
          setPreviewKind('text');
        } else {
          setPreviewKind('unsupported');
        }
      } catch (e) {
        if (active) setError(errMsg(e));
      } finally {
        if (active) setLoading(false);
      }
    };

    loadPreview();
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [attachment.id, ext]);

  return (
    <Modal
      wide
      title={`Podgląd załącznika · ${fileName}`}
      onClose={onClose}
      footer={
        <>
          <button
            className={btnGhost}
            onClick={() => downloadFile(`/warranty/attachments/${attachment.id}/download`, fileName).catch((e) => toast.error(errMsg(e)))}
          >
            <Download size={14} /> Pobierz plik
          </button>
          <button className={btnPrimary} onClick={onClose}>Zamknij podgląd</button>
        </>
      }
    >
      <div className="min-h-[380px]">
        {loading && (
          <div className="p-12 text-center text-xs text-neutral-500 animate-pulse">
            Wczytywanie podglądu dokumentu ({fileName})...
          </div>
        )}
        {error && (
          <div className="p-6 rounded-xl bg-red-50 text-red-700 text-xs">
            Błąd wczytywania podglądu: {error}
          </div>
        )}
        {!loading && !error && previewKind === 'pdf' && blobUrl && (
          <iframe
            src={blobUrl}
            title={fileName}
            className="w-full h-[72vh] rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white"
          />
        )}
        {!loading && !error && previewKind === 'docx' && (
          <div
            ref={docxContainerRef}
            className="max-h-[72vh] overflow-y-auto rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white p-4 text-neutral-900"
          />
        )}
        {!loading && !error && previewKind === 'image' && blobUrl && (
          <div className="flex items-center justify-center bg-neutral-100 dark:bg-neutral-900 rounded-xl p-4 max-h-[72vh] overflow-auto">
            <img src={blobUrl} alt={fileName} className="max-h-[68vh] w-auto rounded-lg shadow" />
          </div>
        )}
        {!loading && !error && previewKind === 'text' && (
          <pre className="p-4 rounded-xl bg-neutral-900 text-neutral-100 text-xs font-mono whitespace-pre-wrap max-h-[70vh] overflow-auto">
            {textContent}
          </pre>
        )}
        {!loading && !error && previewKind === 'unsupported' && (
          <div className="p-10 text-center space-y-3">
            <FileText size={36} className="mx-auto text-neutral-400" />
            <div className="text-xs text-neutral-600 dark:text-neutral-300">
              Format pliku <b>.{ext || 'bin'}</b> nie obsługuje podglądu bezpośredniego w przeglądarce.
            </div>
            <button
              className={btnPrimary}
              onClick={() => downloadFile(`/warranty/attachments/${attachment.id}/download`, fileName).catch((e) => toast.error(errMsg(e)))}
            >
              <Download size={14} /> Pobierz plik na dysk
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
};

export const AttachmentsTab = ({ ticket, meta, me, reload }) => {
  const [kind, setKind] = useState('protokol');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState(null);
  const input = useRef();

  const upload = async (files) => {
    if (!files?.length) return;
    const fd = new FormData();
    [...files].forEach((x) => {
      fd.append('files', x);
    });
    fd.append('kind', kind);
    fd.append('category', kind);
    fd.append('description', description);
    setBusy(true);
    try {
      await api.post(`/warranty/tickets/${ticket.id}/attachments`, fd);
      toast.success('Przesłano załączniki do dedykowanego folderu zgłoszenia');
      setDescription('');
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const handleGenerateAndAttachPdf = async () => {
    setPdfBusy(true);
    try {
      await generateAndAttachTicketPdf(ticket, meta, 'Protokół Odbioru i Karta Sprawy Gwarancyjnej');
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setPdfBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    setPdfBusy(true);
    try {
      await downloadTicketPdfFile(ticket, meta, 'Protokół Odbioru i Karta Sprawy Gwarancyjnej');
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setPdfBusy(false);
    }
  };

  const archiveAttachment = async (att) => {
    const reason = window.prompt(
      `Przenieść plik "${att.original_name || att.file_name}" do bezpiecznego archiwum?\n\nPlik NIE zostanie skasowany z serwera — trafi do folderu _ARCHIWUM_USUNIETE i będzie można go w każdej chwili pobrać lub przywrócić.\n\nPowód wycofania (opcjonalnie):`,
      'Wycofano omyłkowo dodany załącznik'
    );
    if (reason === null) return;
    try {
      await api.delete(`/warranty/attachments/${att.id}`, { data: { reason } });
      toast.success('Plik przeniesiony do bezpiecznego archiwum (zachowany na dysku)');
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const restoreAttachment = async (att) => {
    try {
      await api.post(`/warranty/attachments/${att.id}/restore`);
      toast.success('Przywrócono załącznik do aktywnych plików sprawy');
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const attList = ticket.attachments || [];
  const activeList = attList.filter((a) => !a.is_archived);
  const archivedList = attList.filter((a) => a.is_archived);
  const folderName = (ticket.ticket_number || `TICKET_${ticket.id}`).replace(/[^A-Za-z0-9_-]/g, '_');

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
          <Folder size={15} className="text-emerald-600 shrink-0" />
          <span>
            Dedykowany folder zgłoszenia na serwerze: <b className="font-mono bg-white/80 dark:bg-neutral-900 px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">uploads/{folderName}/</b>
          </span>
        </div>
        <span className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
          <ShieldCheck size={13} /> Ochrona przed utratą: usunięte pliki trafiają do bezpiecznego archiwum
        </span>
      </div>

      {/* Kreator PDF Protokołu / Karty Sprawy (bez konieczności okna drukowania) */}
      <div className="rounded-xl border border-orange-200 dark:border-orange-800/60 bg-orange-50/40 dark:bg-orange-950/20 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs">
          <div className="font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
            <FileText size={15} className="text-orange-600 shrink-0" />
            Kreator Protokołu Serwisowego / Karty Sprawy PDF (dowód naprawy do Weryfikacji i Zamknięcia)
          </div>
          <div className="text-[11px] text-neutral-600 dark:text-neutral-300 mt-0.5">
            Wygeneruj gotowy dokument <b>.pdf</b> (z danymi zgłoszenia, rodzajem rozwiązania, wynikiem weryfikacji i historią) — możesz go od razu dołączyć do Załączników lub pobrać na dysk bez otwierania okna drukowania.
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {ticket.status !== 'Zamknięte' && me?.perms?.ticket_write && (
            <button
              type="button"
              disabled={pdfBusy}
              onClick={handleGenerateAndAttachPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50"
            >
              <FileText size={14} />
              {pdfBusy ? 'Generowanie PDF...' : '📄 Wygeneruj PDF i dołącz do Załączników (jako Protokół)'}
            </button>
          )}
          <button
            type="button"
            disabled={pdfBusy}
            onClick={handleDownloadPdf}
            className={`${btnGhost} text-xs py-1.5`}
          >
            <Download size={13} />
            ⬇️ Pobierz plik PDF
          </button>
        </div>
      </div>

      {ticket.status !== 'Zamknięte' && me?.perms?.ticket_write && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-end bg-neutral-50/50 dark:bg-neutral-900/30 p-3 rounded-xl border border-neutral-200 dark:border-neutral-700">
          <Field label="Rodzaj dokumentu">
            <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value)}>
              {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Opis załącznika" className="md:col-span-2">
            <input className={inputCls} placeholder="np. Protokół z wymiany modułu, pomiary napięć..." value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <div>
            <input ref={input} type="file" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
            <button className={`${btnPrimary} w-full justify-center`} disabled={busy} onClick={() => input.current?.click()}>
              <Paperclip size={14} /> {busy ? 'Przesyłanie...' : 'Dodaj pliki z dysku'}
            </button>
          </div>
        </div>
      )}

      {!activeList.length ? (
        <Empty>Brak aktywnych załączników w tej sprawie. Kliknij powyżej „Wygeneruj PDF i dołącz do Załączników” lub wgraj plik z dysku.</Empty>
      ) : (
        <ul className="divide-y divide-neutral-100 dark:divide-neutral-700/60 rounded-xl border border-neutral-200 dark:border-neutral-700">
          {activeList.map((a) => {
            const cat = a.category || a.kind || 'inny';
            const catLabel = KINDS[cat] || cat;
            const sz = a.file_size || a.size_bytes || 0;
            const hash = a.sha256_hash || a.sha256;
            const date = a.created_at || a.createdAt;
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                <FileText size={18} className="text-neutral-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-neutral-800 dark:text-neutral-100 truncate flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewAttachment(a)}
                      className="hover:underline text-left truncate"
                      title="Kliknij, aby otworzyć podgląd pliku"
                    >
                      {a.original_name || a.file_name}
                    </button>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-500">
                      📁 {a.folder_name || folderName}
                    </span>
                  </div>
                  <div className="text-[11px] text-neutral-400">
                    <span className="font-medium text-emerald-600 dark:text-emerald-400">{catLabel}</span> · {size(sz)} · {fmtDT(date)} · {uname(a.uploader)}
                    {a.description ? ` · ${a.description}` : ''}
                  </div>
                  {hash && <div className="text-[10px] font-mono text-neutral-400 dark:text-neutral-500" title={hash}>SHA-256: {hash.slice(0, 16)}…</div>}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    className={btnGhost}
                    onClick={() => setPreviewAttachment(a)}
                    title="Podgląd pliku PDF / DOCX / Zdjęcia w oknie"
                  >
                    <Eye size={13} className="text-emerald-600" /> Podgląd
                  </button>
                  <button className={btnGhost} onClick={() => downloadFile(`/warranty/attachments/${a.id}/download`, a.original_name || a.file_name).catch((e) => toast.error(errMsg(e)))}>
                    <Download size={13} /> Pobierz
                  </button>
                  {me?.perms?.ticket_write && (
                    <button
                      className={`${btnGhost} text-amber-600 hover:text-amber-700`}
                      title="Wycofaj z widoku do bezpiecznego archiwum (plik nie zostanie usunięty z dysku)"
                      onClick={() => archiveAttachment(a)}
                    >
                      <Archive size={13} /> Archiwizuj
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {archivedList.length > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/10 p-3">
          <button
            type="button"
            onClick={() => setShowArchived(!showArchived)}
            className="w-full flex items-center justify-between text-xs font-semibold text-amber-800 dark:text-amber-300"
          >
            <span className="flex items-center gap-2">
              <Archive size={14} /> Bezpieczne archiwum wycofanych / usuniętych plików ({archivedList.length}) — pliki chronione przed utratą
            </span>
            {showArchived ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          {showArchived && (
            <ul className="mt-3 divide-y divide-amber-200/60 dark:divide-amber-900/40 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-neutral-900">
              {archivedList.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-neutral-700 dark:text-neutral-200 line-through">{a.original_name || a.file_name}</div>
                    <div className="text-[11px] text-neutral-400">
                      Zarchiwizowano: {fmtDT(a.archived_at)} · Powód: {a.archive_reason || 'Wycofano'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button className={btnGhost} onClick={() => setPreviewAttachment(a)}>
                      <Eye size={13} /> Podgląd
                    </button>
                    <button className={btnGhost} onClick={() => downloadFile(`/warranty/attachments/${a.id}/download`, a.original_name || a.file_name).catch((e) => toast.error(errMsg(e)))}>
                      <Download size={13} /> Pobierz
                    </button>
                    {me?.perms?.ticket_write && (
                      <button className={btnPrimary} onClick={() => restoreAttachment(a)}>
                        <RotateCcw size={13} /> Przywróć do sprawy
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {previewAttachment && (
        <AttachmentPreviewModal
          attachment={previewAttachment}
          onClose={() => setPreviewAttachment(null)}
        />
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
const SIGN_DEFAULT = '\n\nZ poważaniem,\nZespół Obsługi Gwarancji ETA Sp. z o.o.\nul. Jasna 14, 44-100 Gliwice';

export const FALLBACK_TEMPLATES = [
  {
    key: 'plk_ack', audience: 'plk', name: 'Potwierdzenie przyjęcia zgłoszenia',
    subject: 'Potwierdzenie przyjęcia zgłoszenia {{ticket_number}}',
    body: 'Szanowni Państwo,\n\npotwierdzamy przyjęcie zgłoszenia przesłanego drogą elektroniczną dnia {{received_at}} dotyczącego: {{device}} ({{location}}).\nZgłoszeniu nadano numer sprawy: {{ticket_number}} (umowa {{contract_number}}, {{task_name}}).\n\nSprawa została skierowana do weryfikacji i diagnostyki. Osobą prowadzącą sprawę jest {{owner}}. O dalszych krokach poinformujemy w kolejnej wiadomości.' + SIGN_DEFAULT + '\n\n--- Zarejestrowana treść zgłoszenia ---\n{{description}}'
  },
  {
    key: 'plk_plan', audience: 'plk', name: 'Informacja o planowanych działaniach i terminie (z Kroku 5: Realizacja)',
    subject: 'Planowane działania i termin realizacji - {{ticket_number}}',
    body: 'Szanowni Państwo,\n\nw związku ze zgłoszeniem {{ticket_number}} ({{device}}, {{location}}) informujemy o zaplanowanym sposobie realizacji: {{resolution_or_action}}.\nPlanowany termin realizacji / usunięcia usterki (Krok 5 - Realizacja): {{realization_due}}.' + SIGN_DEFAULT
  },
  {
    key: 'plk_diag', audience: 'plk', name: 'Informacja o diagnostyce lub przyczynie zewnętrznej',
    subject: 'Wynik diagnostyki - {{ticket_number}}',
    body: 'Szanowni Państwo,\n\nw sprawie {{ticket_number}} ({{device}}, {{location}}) przeprowadzono diagnostykę techniczną.\nUstalenia dotyczące odpowiedzialności i przyczyny: {{liability}}.\nUzasadnienie / dowody: {{liability_evidence}}\nPlanowany sposób i termin realizacji (Krok 5 - Realizacja): {{resolution_or_action}} — do dnia {{realization_due}}.' + SIGN_DEFAULT
  },
  {
    key: 'plk_done', audience: 'plk', name: 'Informacja o usunięciu wady / zakończeniu',
    subject: 'Usunięcie wady / zakończenie sprawy {{ticket_number}}',
    body: 'Szanowni Państwo,\n\ninformujemy o usunięciu wady zgłoszonej w sprawie {{ticket_number}} ({{device}}, {{location}}).\nZastosowane rozwiązanie: {{resolution_type}}.\nData naprawy: {{repair_date}}. Protokół: {{protocol_number}}.\nWynik weryfikacji: {{verification_result}}\n\nProsimy o potwierdzenie zakończenia sprawy.' + SIGN_DEFAULT
  },
  {
    key: 'vendor_claim', audience: 'vendor', name: 'Przekazanie reklamacji do producenta / podwykonawcy',
    subject: 'Reklamacja urządzenia - {{ticket_number}} - {{device}}',
    body: 'Szanowni Państwo,\n\nprzekazujemy reklamację urządzenia: {{device}}, nr seryjny: {{serial}}, lokalizacja: {{location}}.\nData zgłoszenia przez klienta: {{received_at}}.\n\nW załączeniu przesyłamy dokumentację techniczną, zdjęcia i pomiary. Prosimy o potwierdzenie przyjęcia reklamacji oraz podanie terminu odpowiedzi i usunięcia wady.\nNumer sprawy ETA: {{ticket_number}}.' + SIGN_DEFAULT + '\n\n--- Zarejestrowana treść zgłoszenia ---\n{{description}}'
  },
  {
    key: 'vendor_chase', audience: 'vendor', name: 'Ponaglenie producenta w sprawie braku odpowiedzi',
    subject: 'PONAGLENIE - {{ticket_number}} - {{device}}',
    body: 'Szanowni Państwo,\n\nw nawiązaniu do reklamacji {{ticket_number}} ({{device}}, nr seryjny: {{serial}}) z dnia {{received_at}} uprzejmie ponaglamy o odpowiedź.\nDeklarowany przez Państwa termin odpowiedzi: {{vendor_declared_response_due}}.\n\nZobowiązania ETA wobec klienta biegną niezależnie, dlatego prosimy o pilne stanowisko.' + SIGN_DEFAULT
  },
  {
    key: 'vendor_report', audience: 'vendor', name: 'Żądanie raportu z czynności serwisowych',
    subject: 'Prośba o raport serwisowy - {{ticket_number}}',
    body: 'Szanowni Państwo,\n\nprosimy o przekazanie raportu z czynności serwisowych wykonanych w sprawie {{ticket_number}} ({{device}}, nr seryjny: {{serial}}), zawierającego: przyczynę usterki, zakres wykonanych prac, wykorzystane części oraz pomiary po naprawie.' + SIGN_DEFAULT
  },
  {
    key: 'vendor_confirm', audience: 'vendor', name: 'Potwierdzenie wykonania i wyniku naprawy',
    subject: 'Potwierdzenie wykonania naprawy - {{ticket_number}}',
    body: 'Szanowni Państwo,\n\npotwierdzamy wykonanie naprawy w sprawie {{ticket_number}} ({{device}}, {{location}}). Data naprawy: {{repair_date}}.\nWynik weryfikacji: {{verification_result}}\n\nDziękujemy za współpracę.' + SIGN_DEFAULT
  }
];

const stripEmailFooterFromDesc = (raw) => {
  return String(raw || '')
    .split(/\r?\n--\s*(?:Email\s*Signature|\r?\n)/i)[0]
    .split(/Informujemy,\s*że\s*administratorem\s*Państwa\s*danych\s*osobowych/i)[0]
    .trim();
};

export const buildClientStyledEmailHtml = ({ subject, body, ticket, attachments = [] }) => {
  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const raw = String(body || '');
  let mainPart = raw;
  let quotedPart = '';

  const locationParts = [
    ticket?.station_location || ticket?.station || ticket?.location,
    ticket?.line_km || (ticket?.line_number ? `LK ${ticket.line_number}` : '')
  ].filter(Boolean);
  const locationStr = locationParts.join(' · ');
  const ticketNum = ticket?.ticket_number || '';

  const sepIdx = raw.indexOf('--- Zarejestrowana treść zgłoszenia ---');
  if (sepIdx !== -1) {
    mainPart = raw.slice(0, sepIdx).trim();
    quotedPart = stripEmailFooterFromDesc(raw.slice(sepIdx + '--- Zarejestrowana treść zgłoszenia ---'.length));
  } else {
    const legacyMatch = raw.match(/([\s\S]*?)\nOpis zgłoszenia:\s*\r?\n([\s\S]*)/i);
    if (legacyMatch) {
      const head = legacyMatch[1].trim();
      const rest = legacyMatch[2];
      const tailMatch = rest.match(/([\s\S]*?)(\n(?:Sprawa została skierowana|Osobą prowadzącą sprawę)[\s\S]*)/i);
      if (tailMatch) {
        mainPart = `${head}\n\n${tailMatch[2].trim()}`;
        quotedPart = stripEmailFooterFromDesc(tailMatch[1]);
      } else {
        mainPart = head;
        quotedPart = stripEmailFooterFromDesc(rest);
      }
    }
  }

  return `<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <style type="text/css">
    :root {
      color-scheme: light dark;
      supported-color-schemes: light dark;
    }
    body {
      margin: 0;
      padding: 0;
      background-color: #f1f5f9;
      color: #1e293b;
      font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .eta-card {
      background-color: #ffffff;
      border: 1px solid #e2e8f0;
    }
    .eta-header {
      background-color: #ea580c !important;
      background-image: linear-gradient(135deg, #ea580c 0%, #c2410c 100%) !important;
      color: #ffffff !important;
    }
    .eta-header * {
      color: #ffffff !important;
    }
    .eta-sub-header {
      background-color: #fff7ed;
      border-bottom: 1px solid #fed7aa;
      color: #9a3412;
    }
    .eta-body-cell {
      background-color: #ffffff;
    }
    .eta-section-label {
      color: #059669;
    }
    .eta-main-text {
      color: #1e293b;
    }
    .eta-quote-box {
      background-color: #f8fafc;
      border: 1px solid #cbd5e1;
      border-left: 4px solid #ea580c;
    }
    .eta-quote-title {
      color: #64748b;
      border-bottom: 1px solid #e2e8f0;
    }
    .eta-quote-text {
      color: #475569;
    }
    .eta-footer {
      background-color: #f8fafc;
      border-top: 1px solid #e2e8f0;
      color: #64748b;
    }
    .eta-footer-strong {
      color: #334155;
    }
    .eta-attachments-box {
      border-top: 1px solid #e2e8f0;
    }
    .eta-attachments-label {
      color: #334155;
    }
    .eta-attachments-num {
      color: #64748b;
    }
    .eta-attachments-item {
      color: #1e293b;
    }

    @media (prefers-color-scheme: dark) {
      body, .eta-bg {
        background-color: #0b1120 !important;
      }
      .eta-card {
        background-color: #1e293b !important;
        border-color: #334155 !important;
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45) !important;
      }
      .eta-header {
        background-color: #ea580c !important;
        background-image: none !important;
        color: #ffffff !important;
      }
      .eta-header * {
        color: #ffffff !important;
      }
      .eta-sub-header {
        background-color: #2c1a11 !important;
        border-color: #7c2d12 !important;
        color: #fdba74 !important;
      }
      .eta-sub-header * {
        color: #fdba74 !important;
      }
      .eta-body-cell {
        background-color: #1e293b !important;
      }
      .eta-section-label {
        color: #34d399 !important;
      }
      .eta-main-text {
        color: #f1f5f9 !important;
      }
      .eta-quote-box {
        background-color: #0f172a !important;
        border-color: #334155 !important;
        border-left: 4px solid #ea580c !important;
      }
      .eta-quote-title {
        color: #94a3b8 !important;
        border-color: #1e293b !important;
      }
      .eta-quote-text {
        color: #cbd5e1 !important;
      }
      .eta-attachments-box {
        border-color: #334155 !important;
      }
      .eta-attachments-label {
        color: #cbd5e1 !important;
      }
      .eta-attachments-num {
        color: #94a3b8 !important;
      }
      .eta-attachments-item {
        color: #f1f5f9 !important;
      }
      .eta-footer {
        background-color: #0f172a !important;
        border-color: #334155 !important;
        color: #94a3b8 !important;
      }
      .eta-footer * {
        color: #94a3b8 !important;
      }
      .eta-footer-strong {
        color: #f1f5f9 !important;
      }
      .eta-footer a {
        color: #fb923c !important;
      }
    }

    [data-system-color-scheme="dark"] body, [data-system-color-scheme="dark"] .eta-bg { background-color: #0b1120 !important; }
    [data-system-color-scheme="dark"] .eta-card { background-color: #1e293b !important; border-color: #334155 !important; }
    [data-system-color-scheme="dark"] .eta-header { background-color: #ea580c !important; background-image: none !important; color: #ffffff !important; }
    [data-system-color-scheme="dark"] .eta-header * { color: #ffffff !important; }
    [data-system-color-scheme="dark"] .eta-sub-header { background-color: #2c1a11 !important; border-color: #7c2d12 !important; color: #fdba74 !important; }
    [data-system-color-scheme="dark"] .eta-sub-header * { color: #fdba74 !important; }
    [data-system-color-scheme="dark"] .eta-body-cell { background-color: #1e293b !important; }
    [data-system-color-scheme="dark"] .eta-section-label { color: #34d399 !important; }
    [data-system-color-scheme="dark"] .eta-main-text { color: #f1f5f9 !important; }
    [data-system-color-scheme="dark"] .eta-quote-box { background-color: #0f172a !important; border-color: #334155 !important; border-left-color: #ea580c !important; }
    [data-system-color-scheme="dark"] .eta-quote-title { color: #94a3b8 !important; border-color: #1e293b !important; }
    [data-system-color-scheme="dark"] .eta-quote-text { color: #cbd5e1 !important; }
    [data-system-color-scheme="dark"] .eta-attachments-box { border-color: #334155 !important; }
    [data-system-color-scheme="dark"] .eta-attachments-label { color: #cbd5e1 !important; }
    [data-system-color-scheme="dark"] .eta-attachments-num { color: #94a3b8 !important; }
    [data-system-color-scheme="dark"] .eta-attachments-item { color: #f1f5f9 !important; }
    [data-system-color-scheme="dark"] .eta-footer { background-color: #0f172a !important; color: #94a3b8 !important; }
  </style>
</head>
<body class="eta-bg" style="margin:0;padding:12px 6px;background-color:#f1f5f9;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="eta-bg" style="background-color:#f1f5f9;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="eta-card" style="max-width:680px;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 14px rgba(15,23,42,0.06);">
          <!-- Pasek nagłówkowy ETA -->
          <tr>
            <td class="eta-header" style="background-color:#ea580c;background-image:linear-gradient(135deg,#ea580c 0%,#c2410c 100%);padding:16px 22px;color:#ffffff;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#ffffff;opacity:0.92;">
                      ETA Gliwice Sp. z o.o. · Dział Gwarancji i Serwisu
                    </div>
                    <div style="font-size:17px;font-weight:800;margin-top:3px;letter-spacing:0.01em;color:#ffffff;">
                      ${esc(subject || `Korespondencja w sprawie ${ticketNum}`)}
                    </div>
                  </td>
                  ${ticketNum ? `
                  <td align="right" valign="top">
                    <span style="display:inline-block;background-color:rgba(255,255,255,0.22);border:1px solid rgba(255,255,255,0.45);color:#ffffff !important;font-family:Consolas,monospace;font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px;white-space:nowrap;">
                      ${esc(ticketNum)}
                    </span>
                  </td>` : ''}
                </tr>
              </table>
            </td>
          </tr>

          ${locationStr ? `
          <tr>
            <td class="eta-sub-header" style="background-color:#fff7ed;border-bottom:1px solid #fed7aa;padding:9px 22px;font-size:12px;color:#9a3412;">
              <strong>Obiekt / Lokalizacja:</strong> <span>${esc(locationStr)}</span>
              ${ticket?.priority ? ` &nbsp;·&nbsp; <strong>Priorytet:</strong> <span>${esc(ticket.priority)}</span>` : ''}
              ${ticket?.contract?.contract_number ? ` &nbsp;·&nbsp; <strong>Umowa:</strong> <span>${esc(ticket.contract.contract_number)}</span>` : ''}
            </td>
          </tr>` : ''}

          <!-- Część 1: Oficjalne stanowisko / Wiadomość z Zespołu Gwarancji ETA -->
          <tr>
            <td class="eta-body-cell" style="padding:22px 24px 18px 24px;background-color:#ffffff;">
              <div class="eta-section-label" style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#059669;margin-bottom:10px;">
                ● Oficjalne stanowisko / Wiadomość z Zespołu Gwarancji ETA
              </div>
              <div class="eta-main-text" style="font-size:13.5px;line-height:1.65;color:#1e293b;white-space:pre-wrap;">${esc(mainPart)}</div>
            </td>
          </tr>

          <!-- Część 2: Zamknięta w ramce treść zgłoszenia / wiadomość źródłowa -->
          ${quotedPart ? `
          <tr>
            <td class="eta-body-cell" style="padding:0 24px 22px 24px;background-color:#ffffff;">
              <div class="eta-quote-box" style="background-color:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #ea580c;border-radius:10px;padding:14px 16px;">
                <div class="eta-quote-title" style="font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;margin-bottom:8px;border-bottom:1px solid #e2e8f0;padding-bottom:6px;">
                  📩 Załączona treść zgłoszenia / wiadomość źródłowa ${ticketNum ? `(Sprawa ${esc(ticketNum)})` : ''}
                </div>
                <div class="eta-quote-text" style="font-size:12px;line-height:1.55;color:#475569;white-space:pre-wrap;font-family:'Segoe UI',Roboto,sans-serif;">${esc(quotedPart)}</div>
              </div>
            </td>
          </tr>` : ''}

          <!-- Załączniki pisma / korespondencji (oficjalny, tradycyjny format biurowy) -->
          ${attachments && attachments.length > 0 ? `
          <tr>
            <td class="eta-body-cell" style="padding:0 24px 20px 24px;background-color:#ffffff;">
              <div class="eta-attachments-box" style="border-top:1px solid #e2e8f0;padding-top:14px;margin-top:4px;">
                <div class="eta-attachments-label" style="font-size:12px;font-weight:700;color:#334155;margin-bottom:6px;letter-spacing:0.01em;">
                  Załączniki:
                </div>
                <table role="presentation" cellspacing="0" cellpadding="0" style="font-size:13px;line-height:1.6;color:#1e293b;">
                  ${attachments.map((a, idx) => {
                    const name = a.name || a.filename || a.original_name || 'Dokument';
                    return `<tr>
                      <td valign="top" class="eta-attachments-num" style="padding:2px 8px 2px 0;color:#64748b;font-size:12px;font-weight:600;">${idx + 1}.</td>
                      <td valign="top" class="eta-attachments-item" style="padding:2px 0;color:#1e293b;">${esc(name)}</td>
                    </tr>`;
                  }).join('')}
                </table>
              </div>
            </td>
          </tr>` : ''}

          <!-- Stopka korporacyjna -->
          <tr>
            <td class="eta-footer" style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:12px 24px;font-size:11px;color:#64748b;line-height:1.5;">
              <strong class="eta-footer-strong" style="color:#334155;">ETA Gliwice Sp. z o.o.</strong> · ul. Jasna 14, 44-100 Gliwice · Konto obsługi zgłoszeń: <a href="mailto:dashboard@etagliwice.pl" style="color:#ea580c;text-decoration:none;font-weight:600;">dashboard@etagliwice.pl</a><br/>
              ${ticketNum ? `Prosimy o zachowanie numeru sprawy <strong class="eta-footer-strong" style="color:#334155;">${esc(ticketNum)}</strong> w temacie wiadomości przy dalszej korespondencji.` : ''}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

const getDefaultRealizationDate = (ticket) => {
  if (ticket?.repair_date) return ticket.repair_date;
  const repairTimer = (ticket?.timers || []).find((tm) =>
    /napraw|usuni[eę]c|realizacj/i.test(tm.label || '')
  );
  if (repairTimer?.due_at) return repairTimer.due_at;
  return ticket?.next_action_due || '';
};

const fillTemplate = (text, ticket, customRealizationDueInput = '') => {
  if (!text) return '';
  const devName = ticket.primaryDevice?.name || ticket.devices?.[0]?.name || ticket.device?.name || 'Urządzenie';
  const serial = ticket.primaryDevice?.serial_number || ticket.devices?.[0]?.serial_number || ticket.device?.serial_number || '-';
  const loc = [ticket.station_location || ticket.station, ticket.line_km || (ticket.line_number ? `LK ${ticket.line_number}` : '')].filter(Boolean).join(' · ') || '-';
  const rawRealizationDue = customRealizationDueInput || getDefaultRealizationDate(ticket);
  const formattedRealizationDue = rawRealizationDue ? fmtDT(rawRealizationDue) : fmtDT(ticket.next_action_due);
  const resolutionOrAction = ticket.resolution_type || ticket.next_action || 'Diagnostyka i naprawa serwisowa';

  const ctx = {
    ticket_number: ticket.ticket_number || '',
    contract_number: ticket.contract?.contract_number || '-',
    task_name: ticket.contract?.task_name || '-',
    device: devName,
    serial,
    location: loc,
    received_at: fmtDT(ticket.received_at),
    description: stripEmailFooterFromDesc(ticket.description || ''),
    owner: ticket.owner ? ((ticket.owner.full_name && ticket.owner.full_name !== ticket.owner.username) ? `${ticket.owner.full_name} (${ticket.owner.username})` : (ticket.owner.full_name || ticket.owner.username)) : 'zespół ETA',
    next_action: resolutionOrAction,
    resolution_or_action: resolutionOrAction,
    next_action_due: formattedRealizationDue,
    realization_due: formattedRealizationDue,
    liability: ticket.liability || 'W toku ustaleń',
    liability_evidence: ticket.liability_evidence || ticket.liability_justification || '-',
    resolution_type: ticket.resolution_type || 'Naprawa serwisowa',
    repair_date: formattedRealizationDue,
    protocol_number: ticket.protocol_number || `PROT/${ticket.ticket_number}`,
    verification_result: ticket.verification_result || 'Pozytywny — urządzenie sprawne',
    vendor_declared_response_due: fmtDT(ticket.vendor_declared_response_due)
  };
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (ctx[k] !== undefined && ctx[k] !== null && ctx[k] !== '' ? ctx[k] : `[brak: ${k}]`));
};

export const DraftsTab = ({ ticket, meta, me, reload }) => {
  const [tpl, setTpl] = useState('plk_ack');
  const [previewKey, setPreviewKey] = useState('plk_ack');
  const [showPreview, setShowPreview] = useState(true);
  const [showHtmlEmailPreview, setShowHtmlEmailPreview] = useState(true);
  const [customRealizationDate, setCustomRealizationDate] = useState(() => toLocalInput(getDefaultRealizationDate(ticket)));
  const [edit, setEdit] = useState({});
  const [copied, setCopied] = useState(null);

  useEffect(() => {
    setCustomRealizationDate(toLocalInput(getDefaultRealizationDate(ticket)));
  }, [ticket.repair_date, ticket.next_action_due]);

  // Scalamy szablony z bazy i fallback (preferując zaktualizowane szablony z wyraźnym oddzieleniem treści)
  const templates = useMemo(() => {
    const list = [...FALLBACK_TEMPLATES];
    (meta?.templates || []).forEach((dbTpl) => {
      if (!list.some((x) => x.key === dbTpl.key)) list.push(dbTpl);
    });
    return list;
  }, [meta?.templates]);

  const activePreview = useMemo(() => {
    return templates.find((t) => t.key === previewKey) || templates[0] || null;
  }, [templates, previewKey]);

  const renderedSubject = useMemo(() => {
    return activePreview ? fillTemplate(activePreview.subject, ticket, customRealizationDate) : '';
  }, [activePreview, ticket, customRealizationDate]);

  const renderedBody = useMemo(() => {
    return activePreview ? fillTemplate(activePreview.body, ticket, customRealizationDate) : '';
  }, [activePreview, ticket, customRealizationDate]);

  // Podręczna, tymczasowa edycja szablonu (resetuje się po zmianie szablonu lub ponownym wejściu)
  const [tempSubject, setTempSubject] = useState('');
  const [tempBody, setTempBody] = useState('');

  React.useEffect(() => {
    setTempSubject(renderedSubject);
    setTempBody(renderedBody);
  }, [previewKey, renderedSubject, renderedBody]);

  const isModified = tempSubject !== renderedSubject || tempBody !== renderedBody;

  const resetToProposed = () => {
    setTempSubject(renderedSubject);
    setTempBody(renderedBody);
    toast.success('Przywrócono domyślną treść wzoru');
  };

  const create = async (key = previewKey) => {
    if (!key) return toast.error('Wybierz szablon');
    try {
      await api.post(`/warranty/tickets/${ticket.id}/drafts`, {
        template_key: key,
        custom_subject: tempSubject || undefined,
        custom_body: tempBody || undefined
      });
      toast.success('Utworzono szkic pisma');
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const chase = async () => {
    try {
      await api.post(`/warranty/tickets/${ticket.id}/vendor-chase`);
      toast.success('Utworzono szkic ponaglenia');
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const [draftAttachments, setDraftAttachments] = useState({});
  const [pickerDraftId, setPickerDraftId] = useState(null);
  const [sendingSmtpId, setSendingSmtpId] = useState(null);
  const fileInputRefs = useRef({});

  const getDraftAttState = (d) => {
    if (draftAttachments[d.id]) return draftAttachments[d.id];
    let initialExistingIds = [];
    if (d.attachment_ids) {
      try {
        const parsed = JSON.parse(d.attachment_ids);
        if (Array.isArray(parsed)) initialExistingIds = parsed.map(Number).filter(Boolean);
      } catch (_) {}
    }
    return { existingIds: initialExistingIds, newFiles: [] };
  };

  const updateDraftAttState = (dId, updater) => {
    setDraftAttachments((prev) => {
      const cur = prev[dId] || { existingIds: [], newFiles: [] };
      return { ...prev, [dId]: updater(cur) };
    });
  };

  const toggleExistingAttachment = (d, attId) => {
    const cur = getDraftAttState(d);
    const exists = cur.existingIds.includes(attId);
    const nextIds = exists
      ? cur.existingIds.filter((id) => id !== attId)
      : [...cur.existingIds, attId];
    updateDraftAttState(d.id, (state) => ({ ...state, existingIds: nextIds }));
  };

  const addNewFilesToDraft = (d, fileList) => {
    if (!fileList || !fileList.length) return;
    const added = Array.from(fileList);
    updateDraftAttState(d.id, (state) => ({ ...state, newFiles: [...state.newFiles, ...added] }));
  };

  const removeNewFileFromDraft = (d, fileIndex) => {
    updateDraftAttState(d.id, (state) => ({
      ...state,
      newFiles: state.newFiles.filter((_, idx) => idx !== fileIndex)
    }));
  };

  const save = async (d) => {
    const v = edit[d.id];
    const attState = getDraftAttState(d);
    try {
      await api.put(`/warranty/drafts/${d.id}`, {
        ...(v || {}),
        to_address: v?.to_address !== undefined ? v.to_address : get(d, 'to_address'),
        recipient_email: v?.to_address !== undefined ? v.to_address : get(d, 'to_address'),
        subject: v?.subject !== undefined ? v.subject : get(d, 'subject'),
        body: v?.body !== undefined ? v.body : get(d, 'body'),
        content: v?.body !== undefined ? v.body : get(d, 'body'),
        attachment_ids: JSON.stringify(attState.existingIds)
      });
      setEdit((x) => {
        const n = { ...x };
        delete n[d.id];
        return n;
      });
      toast.success('Zapisano szkic pisma');
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const act = async (d, what, msg) => {
    try {
      await api.post(`/warranty/drafts/${d.id}/${what}`, {
        to_address: get(d, 'to_address'),
        recipient_email: get(d, 'to_address')
      });
      toast.success(msg);
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const sendSmtp = async (d) => {
    const to = get(d, 'to_address');
    const subject = get(d, 'subject');
    const body = get(d, 'body');
    if (!to || !to.trim()) return toast.error('Wpisz adres e-mail odbiorcy w polu „Adresat e-mail”');
    setSendingSmtpId(d.id);
    try {
      const attState = getDraftAttState(d);
      let res;
      if (attState.newFiles && attState.newFiles.length > 0) {
        const fd = new FormData();
        fd.append('to_address', to);
        fd.append('subject', subject);
        fd.append('body', body);
        fd.append('attachment_ids', JSON.stringify(attState.existingIds));
        attState.newFiles.forEach((file) => {
          fd.append('files', file);
        });
        res = await api.post(`/warranty/drafts/${d.id}/send-email`, fd);
      } else {
        res = await api.post(`/warranty/drafts/${d.id}/send-email`, {
          to_address: to,
          subject,
          body,
          attachment_ids: attState.existingIds
        });
      }
      const data = res.data;
      toast.success(
        `Wysłano e-mail z konta dashboard@etagliwice.pl do ${to}` +
        (data?.attachedCount > 0 ? ` (załączono ${data.attachedCount} ${data.attachedCount === 1 ? 'plik' : 'pliki'})` : '')
      );
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSendingSmtpId(null);
    }
  };

  const copy = async (text, id) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(id);
      toast.success('Skopiowano treść pisma do schowka');
      setTimeout(() => setCopied(null), 1500);
    } else {
      toast.error('Nie udało się skopiować do schowka');
    }
  };

  const get = (d, k) => {
    if (edit[d.id]?.[k] !== undefined) return edit[d.id][k];
    if (k === 'to_address') return d.to_address || d.recipient_email || '';
    if (k === 'body') return d.body || d.content || '';
    return d[k] ?? '';
  };

  const upd = (d, k, v) => setEdit({
    ...edit,
    [d.id]: {
      to_address: get(d, 'to_address'),
      subject: get(d, 'subject'),
      body: get(d, 'body'),
      ...edit[d.id],
      [k]: v
    }
  });

  const badge = {
    draft: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
    roboczy: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
    approved: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
    zatwierdzony: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
    sent: 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
    wysłany: 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
  };
  const label = {
    draft: 'Szkic roboczy',
    roboczy: 'Szkic roboczy',
    approved: 'Zaakceptowane',
    zatwierdzony: 'Zaakceptowane',
    sent: 'Zarejestrowane jako wysłane',
    wysłany: 'Zarejestrowane jako wysłane'
  };

  return (
    <div className="space-y-4">
      {/* Sekcja informacyjna */}
      <div className="rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 p-3 text-[11px] text-amber-900 dark:text-amber-200">
        System <b>nie wysyła automatycznie</b> formalnych pism. Poniżej możesz przeglądać gotowe szablony, dostosować ich treść doraźnie na daną chwilę, kopiować lub utworzyć oficjalny szkic do procedury akceptacji.
      </div>

      {/* MODUŁ: Przeglądanie i doraźna edycja szablonów pism bez konieczności wysyłania */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 p-4 bg-neutral-50/40 dark:bg-neutral-900/40 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Eye size={16} className="text-emerald-600 dark:text-emerald-400" />
            <span className="text-xs font-bold text-neutral-800 dark:text-neutral-100">Podgląd i podręczna edycja pisma</span>
            <span className="text-[11px] text-neutral-400">({templates.length} dostępnych wzorów)</span>
            {isModified && (
              <span className="text-[10px] bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 px-2 py-0.5 rounded-full font-medium">
                Zmodyfikowano doraźnie (nie zapisuje trwale we wzorcu)
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            {isModified && (
              <button className="text-xs text-amber-600 hover:underline flex items-center gap-1 font-semibold" onClick={resetToProposed}>
                <RotateCcw size={13} /> Przywróć propozycję
              </button>
            )}
            <button className="text-xs text-neutral-500 hover:text-neutral-800 dark:hover:text-white flex items-center gap-1" onClick={() => setShowPreview(!showPreview)}>
              {showPreview ? <ChevronUp size={14} /> : <ChevronDown size={14} />} {showPreview ? 'Zwiń podgląd' : 'Rozwiń podgląd'}
            </button>
          </div>
        </div>

        {showPreview && (
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-5">
                <label className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 block mb-1">Wybierz wzór pisma do wyświetlenia:</label>
                <select className={inputCls} value={previewKey} onChange={(e) => { setPreviewKey(e.target.value); setTpl(e.target.value); }}>
                  <optgroup label="Do PKP PLK / Klienta">
                    {templates.filter((t) => t.audience === 'plk').map((t) => (
                      <option key={t.key} value={t.key}>{t.name}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Do Producenta / Podwykonawcy">
                    {templates.filter((t) => t.audience === 'vendor').map((t) => (
                      <option key={t.key} value={t.key}>{t.name}</option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div className="md:col-span-4">
                <label className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 block mb-1">
                  Planowany termin realizacji (z Kroku 5: Realizacja):
                </label>
                <input
                  type="datetime-local"
                  className={inputCls}
                  value={customRealizationDate}
                  onChange={(e) => setCustomRealizationDate(e.target.value)}
                  title="Ten termin zostanie wstawiony w pismach o planowanych działaniach i diagnostyce zamiast krótkiego terminu następnego działania"
                />
              </div>

              <div className="md:col-span-3 flex gap-2">
                <button className={`${btnGhost} flex-1 justify-center`} onClick={() => copy(`${tempSubject}\n\n${tempBody}`, 'preview')}>
                  {copied === 'preview' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                  {copied === 'preview' ? 'Skopiowano!' : 'Kopiuj'}
                </button>
                {ticket.status !== 'Zamknięte' && me?.perms?.ticket_write && (
                  <button className={`${btnPrimary} flex-1 justify-center`} onClick={() => create(previewKey)}>
                    <Plus size={14} /> Utwórz szkic
                  </button>
                )}
              </div>
            </div>

            {/* Karta z edytowalną na daną chwilę treścią szablonu */}
            <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pb-1 border-b border-neutral-100 dark:border-neutral-700">
                <span className="font-semibold text-neutral-600 dark:text-neutral-300">
                  Adresat: <span className="font-normal text-neutral-800 dark:text-neutral-200">{activePreview?.audience === 'vendor' ? 'Producent / Podwykonawca' : 'PKP Polskie Linie Kolejowe S.A. / Klient'}</span>
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowHtmlEmailPreview(!showHtmlEmailPreview)}
                    className="text-orange-600 dark:text-orange-400 hover:underline flex items-center gap-1 font-semibold"
                  >
                    <Eye size={12} /> {showHtmlEmailPreview ? 'Ukryj podgląd wyglądu e-maila' : 'Pokaż jak wygląda e-mail (HTML)'}
                  </button>
                  <a className="text-emerald-600 hover:underline flex items-center gap-1 font-semibold" href={`mailto:?subject=${encodeURIComponent(tempSubject)}&body=${encodeURIComponent(tempBody)}`}>
                    <Mail size={12} /> Otwórz w poczcie z tą treścią
                  </a>
                </div>
              </div>
              <div>
                <label className="text-[10px] uppercase font-bold text-neutral-400 block mb-1">Temat wiadomości (możesz edytować doraźnie):</label>
                <input
                  className={inputCls}
                  value={tempSubject}
                  onChange={(e) => setTempSubject(e.target.value)}
                  placeholder="Temat pisma..."
                />
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] uppercase font-bold text-neutral-400 block mb-1">
                    Edycja tekstu (odpowiedź u góry, cytowane zgłoszenie po separatorze na dole):
                  </label>
                  <textarea
                    rows={18}
                    className={`${inputCls} font-mono text-xs h-[460px] xl:h-[520px] resize-y`}
                    value={tempBody}
                    onChange={(e) => setTempBody(e.target.value)}
                    placeholder="Treść pisma..."
                  />
                </div>
                {showHtmlEmailPreview && (
                  <div>
                    <label className="text-[10px] uppercase font-bold text-orange-600 dark:text-orange-400 block mb-1">
                      ✉️ Podgląd 1:1 sformatowanego e-maila wychodzącego:
                    </label>
                    <iframe
                      title="Podgląd wiadomości e-mail"
                      srcDoc={buildClientStyledEmailHtml({ subject: tempSubject, body: tempBody, ticket })}
                      className="w-full h-[460px] xl:h-[520px] rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900 shadow-inner"
                    />
                  </div>
                )}
              </div>
              <div className="text-[11px] text-neutral-400 italic">
                Nasza oficjalna odpowiedź wraz z podpisem ETA znajduje się na górze wiadomości w białej karcie, natomiast pierwotna treść zgłoszenia (po separatorze <code className="font-mono">--- Zarejestrowana treść zgłoszenia ---</code>) jest automatycznie zamykana w osobnym boksie cytatu na dole i oczyszczana ze stopki RODO.
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Szybkie ponaglenie producenta (szkic lub natychmiastowe skopiowanie do schowka) */}
      {ticket.status !== 'Zamknięte' && me?.perms?.ticket_write && (
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className={btnGhost}
            onClick={() => {
              const chaseTpl = templates.find((t) => t.key === 'vendor_chase') || activePreview;
              if (chaseTpl) {
                const s = fillTemplate(chaseTpl.subject, ticket, customRealizationDate);
                const b = fillTemplate(chaseTpl.body, ticket, customRealizationDate);
                copy(`Temat: ${s}\n\n${b}`, 'chase-copy');
              }
            }}
          >
            {copied === 'chase-copy' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
            Kopiuj treść i temat ponaglenia do schowka
          </button>
          <button className={btnGhost} onClick={chase}>
            <Siren size={14} /> Szybkie ponaglenie producenta (utwórz szkic)
          </button>
        </div>
      )}

      {/* Lista utworzonych szkiców i pism w sprawie */}
      <div className="text-xs font-bold text-neutral-700 dark:text-neutral-200 pt-2">Utworzone pisma w sprawie ({(ticket?.drafts || []).length})</div>
      {!(ticket?.drafts || []).length ? (
        <Empty>Brak zapisanych projektów pism w tej sprawie. Możesz wybrać powyższy szablon i kliknąć „Utwórz szkic”.</Empty>
      ) : (
        [...(ticket.drafts || [])].reverse().map((d) => {
          const st = d.status || 'roboczy';
          const isSent = st === 'sent' || st === 'wysłany';
          const isApproved = st === 'approved' || st === 'zatwierdzony';
          const isDraft = st === 'draft' || st === 'roboczy';
          const curTo = get(d, 'to_address');
          const curSub = get(d, 'subject');
          const curBody = get(d, 'body');

          const attState = getDraftAttState(d);
          const selectedTicketAtts = (ticket?.attachments || []).filter((a) => attState.existingIds.includes(a.id));
          const combinedPreviewAtts = [
            ...selectedTicketAtts.map((a) => ({
              id: a.id,
              name: a.original_name,
              size: a.file_size,
              isTicketAtt: true,
              category: a.category || a.kind
            })),
            ...attState.newFiles.map((f, idx) => ({
              id: `new-${idx}`,
              name: f.name,
              size: f.size,
              isTicketAtt: false,
              fileIndex: idx
            }))
          ];

          return (
            <div key={d.id} className={`${card} p-4 space-y-3`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badge[st] || badge.draft}`}>{label[st] || st}</span>
                  {(d.smtp_status === 'sent' || isSent) && !d.smtp_error && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-300/60">
                      <Check size={11} /> Wysłano poprawnie (SMTP)
                    </span>
                  )}
                  {(d.smtp_status === 'error' || d.smtp_error) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300 border border-red-300/60" title={d.smtp_error || 'Błąd wysyłki SMTP'}>
                      <AlertTriangle size={11} /> Błąd wysyłki SMTP
                    </span>
                  )}
                  <span className="text-[11px] text-neutral-400">
                    {(d.recipient_type || d.audience) === 'vendor' ? 'Do producenta / podwykonawcy' : 'Do PKP PLK'} · {fmtDT(d.sent_at || d.created_at || d.createdAt)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button className={btnGhost} onClick={() => copy(`Temat: ${curSub}\n\n${curBody}`, `full-${d.id}`)} title="Kopiuje zarówno temat, jak i pełną treść pisma">
                    {copied === `full-${d.id}` ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />} Kopiuj temat i treść
                  </button>
                  <button className={btnGhost} onClick={() => copy(curBody, `body-${d.id}`)} title="Kopiuje samą treść pisma bez nagłówka tematu">
                    {copied === `body-${d.id}` ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />} Kopiuj samą treść
                  </button>
                  <a className={btnGhost} href={`mailto:${curTo}?subject=${encodeURIComponent(curSub)}&body=${encodeURIComponent(curBody)}`}>
                    <Mail size={13} /> Otwórz w poczcie
                  </a>
                </div>
              </div>
              {d.smtp_error && (
                <div className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/50 px-3 py-2 rounded-lg">
                  <b>Ostatnia próba wysyłki SMTP nie powiodła się:</b> {d.smtp_error}
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <input className={inputCls} placeholder="Adresat e-mail (np. klient lub producent)" disabled={isSent} value={curTo} onChange={(e) => upd(d, 'to_address', e.target.value)} />
                <input className={inputCls} placeholder="Temat wiadomości" disabled={isSent} value={curSub} onChange={(e) => upd(d, 'subject', e.target.value)} />
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] uppercase font-bold text-neutral-400 block mb-1">Treść robocza:</label>
                  <textarea rows={18} className={`${inputCls} font-mono text-xs h-[460px] xl:h-[500px] resize-y`} disabled={isSent} value={curBody} onChange={(e) => upd(d, 'body', e.target.value)} />
                </div>
                <div>
                  <label className="text-[10px] uppercase font-bold text-orange-600 dark:text-orange-400 block mb-1">
                    ✉️ Wygląd wysyłanego e-maila (HTML):
                  </label>
                  <iframe
                    title={`Podgląd szkicu #${d.id}`}
                    srcDoc={buildClientStyledEmailHtml({ subject: curSub, body: curBody, ticket, attachments: combinedPreviewAtts })}
                    className="w-full h-[460px] xl:h-[500px] rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900 shadow-inner"
                  />
                </div>
              </div>

              {/* Sekcja załączników do wiadomości e-mail */}
              <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50/70 dark:bg-neutral-900/40 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Paperclip size={15} className="text-orange-600 dark:text-orange-400" />
                    <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
                      Załączniki do korespondencji ({combinedPreviewAtts.length})
                    </span>
                    {combinedPreviewAtts.length > 0 && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-neutral-200 dark:bg-neutral-700 text-neutral-800 dark:text-neutral-200">
                        Dołączone do pisma
                      </span>
                    )}
                  </div>

                  {!isSent && (
                    <div className="flex items-center gap-2">
                      {/* Przycisk wyboru z załączników sprawy */}
                      <button
                        type="button"
                        onClick={() => setPickerDraftId(pickerDraftId === d.id ? null : d.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          pickerDraftId === d.id
                            ? 'bg-orange-100 dark:bg-orange-950/60 border-orange-400 text-orange-800 dark:text-orange-200'
                            : 'bg-white dark:bg-neutral-800 border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100'
                        }`}
                      >
                        <FolderArchive size={13} />
                        {pickerDraftId === d.id ? 'Ukryj listę dokumentów sprawy' : 'Wybierz z dokumentów sprawy'}
                        {(ticket?.attachments || []).length > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full bg-neutral-200 dark:bg-neutral-700 text-[10px]">
                            {(ticket?.attachments || []).length}
                          </span>
                        )}
                      </button>

                      {/* Przycisk wgrania własnego pliku z dysku */}
                      <input
                        ref={(el) => (fileInputRefs.current[d.id] = el)}
                        type="file"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          addNewFilesToDraft(d, e.target.files);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRefs.current[d.id]?.click()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100"
                      >
                        <UploadCloud size={13} />
                        Dodaj plik z dysku
                      </button>
                    </div>
                  )}
                </div>

                {/* Panel wyboru z załączników sprawy (gdy otwarty) */}
                {pickerDraftId === d.id && !isSent && (
                  <div className="rounded-lg border border-orange-200 dark:border-orange-800/60 bg-orange-50/40 dark:bg-orange-950/20 p-3 space-y-2 mt-2">
                    <div className="text-[11px] font-bold text-orange-900 dark:text-orange-200">
                      Wybierz dokumenty zarejestrowane w sprawie, które mają zostać dołączone do tego pisma:
                    </div>
                    {!(ticket?.attachments || []).length ? (
                      <div className="text-xs text-neutral-500 italic py-1">
                        Brak plików w zakładce Załączniki tej sprawy. Możesz użyć przycisku „Dodaj plik z dysku”.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pt-1">
                        {(ticket.attachments || []).map((att) => {
                          const isChecked = attState.existingIds.includes(att.id);
                          return (
                            <label
                              key={att.id}
                              className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                                isChecked
                                  ? 'bg-white dark:bg-neutral-800 border-emerald-500 shadow-xs'
                                  : 'bg-white/60 dark:bg-neutral-800/60 border-neutral-200 dark:border-neutral-700 hover:bg-white'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleExistingAttachment(d, att.id)}
                                className="rounded text-emerald-600 focus:ring-emerald-500"
                              />
                              <FileText size={14} className={isChecked ? 'text-emerald-600' : 'text-neutral-400'} />
                              <div className="min-w-0 flex-1">
                                <div className="font-semibold truncate text-neutral-800 dark:text-neutral-200">{att.original_name}</div>
                                <div className="text-[10px] text-neutral-400 flex items-center gap-1.5">
                                  <span className="capitalize">{att.category || att.kind || 'załącznik'}</span>
                                  {att.file_size && <span>• {(att.file_size / 1024).toFixed(1)} KB</span>}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Lista wybranych załączników do wysłania */}
                {combinedPreviewAtts.length > 0 ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {combinedPreviewAtts.map((att, idx) => (
                      <div
                        key={att.id || idx}
                        className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs shadow-2xs"
                      >
                        <FileText size={13} className="text-neutral-500 shrink-0" />
                        <span className="font-medium text-neutral-800 dark:text-neutral-200 max-w-[200px] truncate" title={att.name}>
                          {att.name}
                        </span>
                        {att.size && (
                          <span className="text-[10px] text-neutral-400">
                            ({(att.size / 1024).toFixed(1)} KB)
                          </span>
                        )}
                        <span className={`text-[9px] px-1.5 py-0.2 rounded font-bold ${
                          att.isTicketAtt
                            ? 'bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300'
                            : 'bg-orange-100 dark:bg-orange-950 text-orange-700 dark:text-orange-300'
                        }`}>
                          {att.isTicketAtt ? 'Ze sprawy' : 'Nowy plik'}
                        </span>
                        {!isSent && (
                          <button
                            type="button"
                            onClick={() => {
                              if (att.isTicketAtt) {
                                toggleExistingAttachment(d, att.id);
                              } else {
                                removeNewFileFromDraft(d, att.fileIndex);
                              }
                            }}
                            className="text-neutral-400 hover:text-red-500 p-0.5 ml-1"
                            title="Odłącz ten plik"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-neutral-400 italic">
                    Brak dołączonych załączników. Możesz wybrać dokumenty ze sprawy lub dodać plik z dysku.
                  </div>
                )}
              </div>

              {/\[brak: /.test(curBody) && (
                <div className="text-[11px] text-amber-600 dark:text-amber-400">
                  W treści występują znaczniki „[brak: …]” - uzupełnij brakujące dane w sprawie lub wpisz je ręcznie przed wysłaniem.
                </div>
              )}
              <div className="flex flex-wrap gap-2 justify-end">
                {(edit[d.id] || attState.newFiles.length > 0) && (
                  <button className={btnGhost} onClick={() => save(d)}>Zapisz zmiany</button>
                )}
                {isDraft && !edit[d.id] && me?.perms?.draft_approve && (
                  <button className={btnPrimary} onClick={() => act(d, 'approve', 'Zaakceptowano szkic')}>
                    <ShieldCheck size={14} /> Zaakceptuj
                  </button>
                )}
                {isApproved && me?.perms?.ticket_write && (
                  <>
                    <button className={btnGhost} onClick={() => act(d, 'sent', 'Zarejestrowano wysłanie ręczne')}>
                      <Check size={14} /> Oznacz jako wysłane
                    </button>
                    <button className={btnPrimary} onClick={() => sendSmtp(d)} disabled={sendingSmtpId === d.id}>
                      <Send size={14} /> {sendingSmtpId === d.id ? 'Wysyłanie e-maila...' : 'Wyślij e-mail (SMTP: dashboard@etagliwice.pl)'}
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
const TSTATE = {
  running: ['W toku', 'bg-emerald-100 text-emerald-700'], breached: ['PRZEKROCZONY', 'bg-red-600 text-white'], met: ['Dotrzymany', 'bg-blue-100 text-blue-700'],
  met_late: ['Zakończony po terminie', 'bg-orange-100 text-orange-700'], suspended: ['Zawieszony', 'bg-neutral-200 text-neutral-700']
};
export const TimersTab = ({ ticket, meta, me, reload }) => {
  const [modal, setModal] = useState(null);
  const [f, setF] = useState({ label: '', notes: '', due_at: '', party: 'internal', notify_target: 'all' });
  const [localTimers, setLocalTimers] = useState(ticket?.timers || []);

  useEffect(() => {
    setLocalTimers(ticket?.timers || []);
  }, [ticket?.timers]);

  const usersList = meta?.users || [];

  const addTimer = async () => {
    if (!f.label.trim() || !f.due_at) return toast.error('Podaj nazwę i termin');

    const optTimer = {
      id: `temp-${Date.now()}`,
      label: f.label,
      notes: f.notes,
      due_at: f.due_at,
      started_at: new Date().toISOString(),
      original_due_at: f.due_at,
      party: f.party,
      state: 'running',
      status: 'running'
    };
    setLocalTimers((prev) => [...prev, optTimer]);
    const payload = { ...f };
    setF({ label: '', notes: '', due_at: '', party: f.party, notify_target: f.notify_target });
    toast.success('Dodano termin');

    try {
      await api.post(`/warranty/tickets/${ticket.id}/timers`, payload);
      reload();
    } catch (e) {
      toast.error(errMsg(e));
      setLocalTimers(ticket?.timers || []);
    }
  };

  const complete = async (t) => {
    const nowIso = new Date().toISOString();
    setLocalTimers((prev) =>
      prev.map((item) =>
        item.id === t.id ? { ...item, state: 'met', status: 'completed', completed_at: nowIso } : item
      )
    );
    toast.success('Zatwierdzono realizację terminu');

    try {
      await api.post(`/warranty/timers/${t.id}/complete`);
      reload();
    } catch (e) {
      toast.error(errMsg(e));
      setLocalTimers(ticket?.timers || []);
    }
  };

  const groups = [
    ['internal', 'Wewnętrzne terminy i przypomnienia (dla mnie / właściciela / koordynatora)'],
    ['vendor', 'Terminy odpowiedzi / naprawy deklarowane przez producenta lub podwykonawcę'],
    ['client', 'Terminy obsługi wobec klienta / PKP PLK (umowne)']
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-neutral-50 dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-700 p-3 text-[11px] text-neutral-600 dark:text-neutral-300">
        Możesz ustawiać zarówno <b>wewnętrzne przypomnienia dla zespołu ETA</b> (z powiadomieniami w dzwonku i e-mail), jak i deklaracje producentów oraz umowne zegary SLA PKP PLK. Wszystkie zmiany i historia pozostają utrwalone w audycie.
      </div>
      {groups.map(([party, title]) => {
        const list = (localTimers || []).filter((t) => t.party === party);
        return (
          <div key={party}>
            <div className="text-[11px] font-bold uppercase text-neutral-400 mb-1.5">{title} ({list.length})</div>
            {!list.length ? (
              <div className="text-xs text-neutral-400 px-1">
                {party === 'client'
                  ? (ticket.contract_id ? 'Brak zegarów - w konfiguracji kontraktu nie zdefiniowano terminów dla tego priorytetu.' : 'Przypisz kontrakt, aby uruchomić terminy umowne.')
                  : (party === 'internal' ? 'Brak wewnętrznych przypomnień' : 'Brak terminów producenta')}
              </div>
            ) : (
              <div className="space-y-2">
                {list.map((t) => (
                  <div key={t.id} className="rounded-xl border border-neutral-200 dark:border-neutral-700 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-neutral-900 dark:text-white">{t.label}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${(TSTATE[t.state] || TSTATE.running)[1]}`}>{(TSTATE[t.state] || TSTATE.running)[0]}</span>
                        </div>
                        {t.notes && (
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 whitespace-pre-wrap">
                            {t.notes}
                          </div>
                        )}
                      </div>
                      <div className="flex gap-1.5">
                        {['running', 'breached'].includes(t.state) && me?.perms?.ticket_write && <button className={btnGhost} onClick={() => complete(t)}><Check size={13} /> Wykonano</button>}
                        {['running', 'breached'].includes(t.state) && me?.perms?.ticket_manage && <><button className={btnGhost} onClick={() => setModal({ t, a: 'adjust' })}>Zmień termin</button><button className={btnGhost} onClick={() => setModal({ t, a: 'suspend' })}><Pause size={13} /> Zawieś</button></>}
                        {t.state === 'suspended' && me?.perms?.ticket_manage && <button className={btnGhost} onClick={() => setModal({ t, a: 'resume' })}><Play size={13} /> Wznów</button>}
                      </div>
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px] text-neutral-500">
                      <div>Start<br /><b className="text-neutral-700 dark:text-neutral-200">{fmtDT(t.started_at)}</b></div>
                      <div>Termin pierwotny<br /><b className="text-neutral-700 dark:text-neutral-200">{fmtDT(t.original_due_at)}</b></div>
                      <div>Termin aktualny<br /><b className={new Date(t.due_at) < new Date() && ['running', 'breached'].includes(t.state) ? 'text-red-600' : 'text-neutral-700 dark:text-neutral-200'}>{fmtDT(t.due_at)}</b></div>
                      <div>{t.completed_at ? 'Zakończono' : 'Pozostało'}<br /><b className="text-neutral-700 dark:text-neutral-200">{t.completed_at ? fmtDT(t.completed_at) : relTime(t.due_at)}</b>{t.delay_minutes ? <span className="text-orange-600"> (opóźnienie {t.delay_minutes} min)</span> : ''}</div>
                    </div>
                    {!!t.changes?.length && (
                      <div className="mt-2 border-t border-neutral-100 dark:border-neutral-700 pt-2 space-y-1">
                        {t.changes.map((c) => <div key={c.id} className="text-[11px] text-neutral-500"><b>{{ adjust: 'Zmiana', suspend: 'Zawieszenie', resume: 'Wznowienie' }[c.action]}</b> {fmtDT(c.created_at)} · {uname(c.author, usersList)} · podstawa: {c.basis} · {c.justification}{c.scope ? ` · zakres: ${c.scope}` : ''}{c.new_due_at ? ` · ${fmtDT(c.old_due_at)} → ${fmtDT(c.new_due_at)}` : ''}</div>)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {ticket.status !== 'Zamknięte' && me?.perms?.ticket_write && (
        <div className="rounded-xl border border-dashed border-neutral-300 dark:border-neutral-600 p-3.5 space-y-2.5 bg-neutral-50/30 dark:bg-neutral-900/20">
          <div className="grid grid-cols-1 md:grid-cols-6 gap-2 items-end">
            <Field label="Nazwa / tytuł terminu *" className="md:col-span-2">
              <input className={inputCls} placeholder="np. Sprawdzenie w terenie / Weryfikacja pomiarów" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} />
            </Field>
            <Field label="Termin *">
              <input type="datetime-local" className={inputCls} value={f.due_at} onChange={(e) => setF({ ...f, due_at: e.target.value })} />
            </Field>
            <Field label="Dotyczy">
              <select className={inputCls} value={f.party} onChange={(e) => setF({ ...f, party: e.target.value })}>
                <option value="internal">Wewnętrzny ETA (ja / zespół)</option>
                <option value="vendor">Producent / podwykonawca</option>
                {me?.perms?.ticket_manage && <option value="client">Klient / PKP PLK</option>}
              </select>
            </Field>
            <Field label="Powiadomienie">
              <select className={inputCls} value={f.notify_target} onChange={(e) => setF({ ...f, notify_target: e.target.value })}>
                <option value="all">Wszyscy (ja + koordynator + właściciel)</option>
                <option value="me">Tylko mnie</option>
                <option value="owner">Właściciela sprawy</option>
                <option value="coordinator">Koordynatora sprawy</option>
                <option value="none">Bez powiadomień</option>
              </select>
            </Field>
            <button className={btnPrimary} onClick={addTimer}><Plus size={14} /> Dodaj termin</button>
          </div>
          <Field label="Opis / dodatkowe ustalenia do terminu (opcjonalnie)">
            <input
              className={inputCls}
              placeholder="np. Przypomnienie o zabraniu zapasowego zasilacza i miernika napięcia..."
              value={f.notes}
              onChange={(e) => setF({ ...f, notes: e.target.value })}
            />
          </Field>
        </div>
      )}
      {modal && <TimerActionModal timer={modal.t} action={modal.a} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />}
    </div>
  );
};

// ---------------------------------------------------------------------------
const AUDIT_FIELD_LABELS = {
  owner_id: 'Właściciel sprawy',
  assignee_id: 'Przypisany wykonawca',
  status: 'Status',
  priority: 'Priorytet',
  next_action: 'Następne działanie',
  next_action_due: 'Termin działania',
  liability: 'Odpowiedzialność',
  liability_evidence: 'Dowód odpowiedzialności',
  aux_flags: 'Statusy pomocnicze',
  flags: 'Statusy pomocnicze',
  title: 'Tytuł',
  description: 'Opis',
  contract_id: 'Kontrakt ID',
  vendor_id: 'Producent ID',
  repair_date: 'Data naprawy',
  verification_result: 'Wynik weryfikacji',
  protocol_number: 'Nr protokołu',
  resolution_type: 'Rodzaj rozwiązania'
};

export const AuditTab = ({ ticket, meta }) => {
  const usersList = meta?.users || [];
  const formatChangeVal = (key, val) => {
    if (val === null || val === undefined || val === '') return 'brak';
    if (['owner_id', 'assignee_id', 'user_id', 'author_id'].includes(key)) {
      return formatUserName(val, usersList);
    }
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  };

  return !(ticket?.audit || []).length ? <Empty>Brak zmian</Empty> : (
    <div className="overflow-x-auto">
      <table className="w-full text-[11px] text-left">
        <thead>
          <tr className="text-neutral-400 uppercase text-[10px]">
            <th className="py-2 pr-3">Kiedy</th>
            <th className="pr-3">Kto (Imię i Nazwisko)</th>
            <th className="pr-3">Obiekt</th>
            <th className="pr-3">Akcja</th>
            <th>Szczegóły zmian</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
          {(ticket.audit || []).map((a) => (
            <tr key={a.id} className="align-top">
              <td className="py-1.5 pr-3 whitespace-nowrap text-neutral-500">{fmtDT(a.created_at)}</td>
              <td className="pr-3 font-medium text-neutral-800 dark:text-neutral-200">{a.user ? uname(a.user, usersList) : 'system'}</td>
              <td className="pr-3">{a.entity}{a.entity_id ? ` #${a.entity_id}` : ''}</td>
              <td className="pr-3 font-semibold text-emerald-700 dark:text-emerald-400">{AUDIT_ACTION_LABELS[a.action] || a.action}</td>
              <td className="text-neutral-600 dark:text-neutral-300 break-words">
                {Object.entries(a.changes || {}).map(([k, v]) => {
                  const label = AUDIT_FIELD_LABELS[k] || k;
                  if (v && typeof v === 'object' && ('to' in v || 'from' in v)) {
                    return `${label}: ${formatChangeVal(k, v.from)} → ${formatChangeVal(k, v.to)}`;
                  }
                  return `${label}: ${formatChangeVal(k, v)}`;
                }).join(' | ')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
