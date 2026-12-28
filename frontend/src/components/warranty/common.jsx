import React, { useEffect, useState, useCallback } from 'react';
import { X, Terminal, BookOpen, Sparkles, Headphones } from 'lucide-react';
import api from '../../api/axios';
import { useUIStore } from '../../store/uiStore';

export const wApi = {
  get: (url, cfg) => api.get(`/warranty${url}`, cfg),
  post: (url, data, cfg) => api.post(`/warranty${url}`, data, cfg),
  put: (url, data, cfg) => api.put(`/warranty${url}`, data, cfg),
  delete: (url, cfg) => api.delete(`/warranty${url}`, cfg)
};

// ---------------------------------------------------------------------------
// Meta + uprawnienia użytkownika w module Gwarancji (cache na czas sesji)
// ---------------------------------------------------------------------------
let cache = null;
let inflightLoad = null;
export const resetWarrantyMeta = () => { cache = null; inflightLoad = null; };

const fetchWarrantyMetaBundle = async () => {
  try {
    const [meSettled, metaSettled] = await Promise.allSettled([
      api.get('/warranty/me'),
      api.get('/warranty/meta')
    ]);

    if (meSettled.status !== 'fulfilled') {
      throw meSettled.reason;
    }

    const meData = meSettled.value.data;
    const isBlocked = !meData || meData.blocked || meData.role === 'brak_dostepu' || meData.has_access === false;

    if (isBlocked) {
      cache = {
        me: { ...(meData || {}), blocked: true, role: 'brak_dostepu', has_access: false },
        meta: null
      };
      return cache;
    }

    if (metaSettled.status === 'fulfilled') {
      cache = { me: meData, meta: metaSettled.value.data };
    } else {
      console.warn('Błąd pobierania meta gwarancji:', metaSettled.reason);
      cache = { me: meData, meta: null };
    }
    return cache;
  } catch (e) {
    console.error('Błąd weryfikacji uprawnień gwarancji:', e);
    cache = {
      me: { blocked: true, role: 'brak_dostepu', has_access: false },
      meta: null
    };
    return cache;
  } finally {
    inflightLoad = null;
  }
};

export const useWarrantyMeta = () => {
  const [state, setState] = useState(cache || { me: null, meta: null });
  const [loading, setLoading] = useState(!cache);

  const load = useCallback(async (force = false) => {
    if (cache && !force) { setState(cache); setLoading(false); return; }
    setLoading(true);
    if (!inflightLoad || force) {
      inflightLoad = fetchWarrantyMetaBundle();
    }
    const result = await inflightLoad;
    setState(result);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);
  return { 
    me: state.me, 
    meta: state.meta, 
    loading, 
    reload: () => load(true), 
    can: (p) => Boolean(
      state.me?.role === 'administrator' || 
      state.me?.is_admin ||
      (state.me?.has_access && !state.me?.blocked && state.me?.perms?.[p])
    )
  };
};

export const errMsg = (e, fallback = 'Wystąpił błąd') => e?.response?.data?.message || e?.message || fallback;

// ---------------------------------------------------------------------------
// Formatowanie
// ---------------------------------------------------------------------------
export const fmtDT = (d) => (d ? new Date(d).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' }) : '-');
export const fmtDate = fmtDT;
export const fmtD = (d) => (d ? new Date(d).toLocaleDateString('pl-PL') : '-');
export const toLocalInput = (d) => {
  if (!d) return '';
  const x = new Date(d);
  const p = (n) => String(n).padStart(2, '0');
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`;
};
export const toDateInput = (d) => (d ? String(d).slice(0, 10) : '');

export const relTime = (d) => {
  if (!d) return '';
  const diff = new Date(d).getTime() - Date.now();
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  let txt;
  if (mins < 60) txt = `${mins} min`;
  else if (mins < 60 * 48) txt = `${Math.round(mins / 60)} godz.`;
  else txt = `${Math.round(mins / 1440)} dni`;
  return diff < 0 ? `${txt} temu` : `za ${txt}`;
};

// ---------------------------------------------------------------------------
// Style
// ---------------------------------------------------------------------------
export const inputCls = 'w-full px-3 py-2 text-xs rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white focus:outline-hidden focus:border-emerald-500 transition-colors';
export const selectCls = inputCls;
export const labelCls = 'block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1';
export const btnPrimary = 'inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white shadow-xs transition-colors';
export const btnGhost = 'inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-50 transition-colors';
export const btnDanger = 'inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white transition-colors';
export const card = 'bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200/80 dark:border-neutral-700/80 shadow-xs';

// Bezpieczne kopiowanie do schowka (działa również po HTTP na adresie LAN np. http://192.168.2.18:8000)
export const copyToClipboard = async (text) => {
  const str = String(text ?? '');
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(str);
      return true;
    }
  } catch (_) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = str;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (_) {
    return false;
  }
};

// Słowniki czytelnych polskich nazw zdarzeń i akcji audytowych
export const EVENT_KIND_LABELS = {
  note: 'Notatka wewnętrzna',
  notatka: 'Notatka wewnętrzna',
  phone: 'Rozmowa telefoniczna',
  email_in: 'E-mail / pismo odebrane',
  email_out: 'E-mail / pismo wysłane',
  letter_sent: 'Wysłano pismo formalne',
  visit: 'Wizyta / czynność serwisowa',
  decision: 'Decyzja / ustalenie',
  status: 'Zmiana statusu sprawy',
  status_change: 'Zmiana statusu sprawy',
  assignment: 'Przypisanie właściciela',
  assignment_change: 'Zmiana przydziału / właściciela',
  owner_assigned: 'Przypisanie właściciela sprawy',
  created: 'Rejestracja zgłoszenia',
  ticket_created: 'Rejestracja zgłoszenia',
  attachment_added: 'Dodano załącznik / dokument',
  flags_change: 'Zmiana statusów pomocniczych',
  flags_updated: 'Zmiana statusów pomocniczych',
  liability_decision: 'Rozstrzygnięcie odpowiedzialności',
  liability: 'Rozstrzygnięcie odpowiedzialności',
  closed: 'Formalne zamknięcie sprawy',
  reopened: 'Ponowne otwarcie sprawy',
  reopen: 'Ponowne otwarcie sprawy',
  sla: 'Termin umowny SLA',
  sla_warning: 'Ostrzeżenie o terminie SLA',
  timer_adjusted: 'Modyfikacja terminu SLA',
  chase: 'Ponaglenie producenta / dostawcy',
  confirmation: 'Potwierdzenie przyjęcia zgłoszenia',
  dashboard_issue_created: 'Utworzono usterkę w Dashboardzie',
  edit: 'Aktualizacja danych sprawy',
  system: 'Zdarzenie systemowe'
};

export const AUDIT_ACTION_LABELS = {
  ticket_created: 'Rejestracja nowego zgłoszenia',
  ticket_created_from_email: 'Utworzono ze skrzynki e-mail',
  email_received: 'Odebrano wiadomość e-mail',
  status_changed: 'Zmiana statusu sprawy',
  owner_assigned: 'Przypisanie właściciela sprawy',
  flags_updated: 'Aktualizacja statusów pomocniczych',
  liability_decided: 'Rozstrzygnięcie odpowiedzialności',
  ticket_closed: 'Zamknięcie sprawy',
  ticket_reopened: 'Ponowne otwarcie sprawy',
  ticket_updated: 'Edycja danych zgłoszenia',
  timer_pause: 'Zawieszenie terminu SLA',
  timer_resume: 'Wznowienie terminu SLA',
  timer_extend: 'Zmiana terminu SLA'
};

export const formatUserName = (u, usersList = []) => {
  if (!u) return 'System';
  if (typeof u === 'number' || (typeof u === 'string' && /^\d+$/.test(u))) {
    const found = (usersList || []).find((x) => String(x.id) === String(u));
    if (found) {
      const fName = (found.full_name && found.full_name.trim()) || found.name;
      const fLogin = found.username;
      if (fName && fLogin && fName !== fLogin) return `${fName} (${fLogin})`;
      return fName || fLogin || `Użytkownik #${u}`;
    }
    return `Użytkownik #${u}`;
  }
  if (typeof u === 'object') {
    let fName = (u.full_name && u.full_name.trim()) || (u.name && u.name.trim() !== u.username ? u.name.trim() : null);
    let fLogin = u.username;

    if (!fName && u.id && Array.isArray(usersList)) {
      const found = usersList.find((x) => String(x.id) === String(u.id));
      if (found) {
        fName = (found.full_name && found.full_name.trim()) || found.name;
        if (!fLogin) fLogin = found.username;
      }
    }

    if (fName && fLogin && fName !== fLogin) return `${fName} (${fLogin})`;
    if (fName) return fName;
    if (fLogin === 'admin') return 'Administrator (admin)';
    return fLogin || 'System';
  }
  return String(u);
};

export const replaceUserIdsInText = (text, usersList = []) => {
  if (!text) return '';
  let out = String(text);
  out = out.replace(/Właściciel ID:\s*(\d+)/gi, (_, idStr) => {
    const found = (usersList || []).find((x) => String(x.id) === String(idStr));
    return `Właściciel sprawy: ${found ? (found.full_name || found.name || found.username) : `#${idStr}`}`;
  });
  return out;
};

// ---------------------------------------------------------------------------
// Odznaki
// ---------------------------------------------------------------------------
const PRIO = {
  P1: 'bg-red-100 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/50',
  P2: 'bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800/50',
  P3: 'bg-neutral-100 text-neutral-600 border-neutral-200 dark:bg-neutral-700/60 dark:text-neutral-300 dark:border-neutral-600'
};
export const PriorityBadge = ({ p, priority }) => {
  const val = p || priority || 'P3';
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${PRIO[val] || PRIO.P3}`}>{val === 'P1' ? 'P1 krytyczny' : val === 'P2' ? 'P2 wysoki' : 'P3 standard'}</span>
  );
};

const STATUS_CLS = {
  'Nowe': 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  'Przyjęte': 'bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
  'W diagnostyce': 'bg-violet-100 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300',
  'W realizacji': 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
  'Do weryfikacji': 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  'Do zamknięcia': 'bg-teal-100 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300',
  'Zamknięte': 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
};
export const StatusBadge = ({ s, status }) => {
  const val = s || status || '-';
  return (
    <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${STATUS_CLS[val] || 'bg-neutral-100 text-neutral-600'}`}>{val}</span>
  );
};

export const FlagChips = ({ flags }) => (
  <>
    {(flags || []).map((f) => (
      <span key={f} className="inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/40">{f}</span>
    ))}
  </>
);

export const TimerPill = ({ t }) => {
  if (!t) return <span className="text-neutral-400 text-[11px]">brak terminów</span>;
  const over = new Date(t.due_at) < new Date();
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${over ? 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'}`}>
      {t.label}: {fmtDT(t.due_at)} <span className="opacity-70">({relTime(t.due_at)})</span>
    </span>
  );
};

// ---------------------------------------------------------------------------
// Modal & Inline Panel (5 kompletnie odrębnych paradygmatów wizualnych + obsługa osadzenia inline)
// ---------------------------------------------------------------------------
export const Modal = ({ title, onClose, children, wide = false, footer, inline = false }) => {
  const uiMode = useUIStore((s) => s.warrantyUiMode) || 'classic';

  // Tryb INLINE (osadzony bezpośrednio na stronie zamiast wyskakującego okienka)
  if (inline) {
    if (uiMode === 'workspace') {
      return (
        <div className="warranty-modal-theme-workspace rounded-xl border border-emerald-500/40 bg-white dark:bg-neutral-900 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 bg-emerald-600/10 dark:bg-emerald-950/50 border-b border-emerald-500/20">
            <div className="flex items-center gap-2">
              <Headphones size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-900 dark:text-emerald-200">{title}</h3>
            </div>
            {onClose && (
              <button type="button" onClick={onClose} className="p-1 rounded-lg text-neutral-500 hover:bg-emerald-500/20 hover:text-neutral-900 dark:hover:text-white">
                <X size={14} />
              </button>
            )}
          </div>
          <div className="p-4">{children}</div>
          {footer && (
            <div className="px-4 py-2.5 bg-neutral-50 dark:bg-neutral-950/60 border-t border-neutral-200 dark:border-neutral-800 flex justify-end gap-2">
              {footer}
            </div>
          )}
        </div>
      );
    }

    if (uiMode === 'guided') {
      return (
        <div className="warranty-modal-theme-guided rounded-3xl border-2 border-teal-300/90 dark:border-teal-800 bg-white dark:bg-neutral-900 p-6 shadow-md space-y-5">
          <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-stone-200/80 dark:border-neutral-800">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
                <Sparkles size={17} />
              </div>
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-teal-600 dark:text-teal-400">
                  Formularz w miejscu · Smart Focus
                </div>
                <h3 className="text-base font-extrabold text-neutral-900 dark:text-white">{title}</h3>
              </div>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-xs font-bold text-neutral-600 dark:text-neutral-300 transition-colors cursor-pointer"
              >
                Zwiń formularz
              </button>
            )}
          </div>
          <div>{children}</div>
          {footer && (
            <div className="pt-4 border-t border-stone-200/80 dark:border-neutral-800 flex flex-wrap justify-end gap-3">
              {footer}
            </div>
          )}
        </div>
      );
    }

    if (uiMode === 'simple') {
      return (
        <div className="warranty-modal-theme-simple rounded-3xl border-2 border-emerald-200 dark:border-emerald-900/70 bg-gradient-to-b from-emerald-50/40 via-white to-white dark:from-emerald-950/20 dark:via-neutral-900 dark:to-neutral-900 p-5 sm:p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-emerald-100 dark:border-emerald-900/50">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
                <Sparkles size={16} />
              </div>
              <h3 className="text-base font-extrabold text-neutral-900 dark:text-white">{title}</h3>
            </div>
            {onClose && (
              <button type="button" onClick={onClose} className="px-2.5 py-1 rounded-xl text-xs font-bold text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800">
                Zwiń
              </button>
            )}
          </div>
          <div>{children}</div>
          {footer && (
            <div className="pt-4 border-t border-emerald-100 dark:border-emerald-900/50 flex flex-wrap justify-end gap-2.5">
              {footer}
            </div>
          )}
        </div>
      );
    }

    if (uiMode === 'board') {
      return (
        <div className="warranty-modal-theme-board rounded-2xl border-l-4 border-l-amber-500 border border-stone-200 dark:border-neutral-700 bg-amber-50/20 dark:bg-neutral-900/90 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-stone-200/80 dark:border-neutral-800">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 font-mono text-[10px] font-extrabold uppercase">
                Arkusz roboczy teczki
              </span>
              <h3 className="text-sm font-extrabold text-neutral-900 dark:text-white">{title}</h3>
            </div>
            {onClose && (
              <button type="button" onClick={onClose} className="text-xs font-bold text-neutral-500 hover:text-neutral-900 dark:hover:text-white inline-flex items-center gap-1">
                <X size={14} /> Zamknij arkusz
              </button>
            )}
          </div>
          <div>{children}</div>
          {footer && (
            <div className="pt-3 border-t border-stone-200/80 dark:border-neutral-800 flex justify-end gap-2">
              {footer}
            </div>
          )}
        </div>
      );
    }

    if (uiMode === 'compact') {
      return (
        <div className="warranty-modal-theme-compact rounded-md border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 overflow-hidden">
          <div className="flex items-center justify-between px-3 py-1.5 bg-neutral-900 text-white border-b border-neutral-800">
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-emerald-400">
              <Terminal size={12} />
              <span>[MODUŁ ERP] {title}</span>
            </div>
            {onClose && (
              <button type="button" onClick={onClose} className="text-[10px] font-mono text-neutral-400 hover:text-white px-1.5 py-0.5 rounded bg-neutral-800">
                [ESC / ZAMKNIJ]
              </button>
            )}
          </div>
          <div className="p-3">{children}</div>
          {footer && (
            <div className="px-3 py-2 bg-neutral-100 dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800 flex justify-end gap-1.5">
              {footer}
            </div>
          )}
        </div>
      );
    }

    // Domyślny inline (classic)
    return (
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-100 dark:border-neutral-700">
          <h3 className="text-xs font-bold text-neutral-900 dark:text-white">{title}</h3>
          {onClose && (
            <button type="button" onClick={onClose} className="p-1 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700">
              <X size={15} />
            </button>
          )}
        </div>
        <div className="p-4">{children}</div>
        {footer && <div className="px-4 py-2.5 border-t border-neutral-100 dark:border-neutral-700 flex justify-end gap-2">{footer}</div>}
      </div>
    );
  }

  // =========================================================================
  // OPCJA 2: HELPDESK (WORKSPACE) -> Wysuwany prawy dok operacyjny (Slide-Over Drawer)
  // =========================================================================
  if (uiMode === 'workspace') {
    return (
      <div
        className="fixed inset-0 z-50 flex justify-end bg-neutral-950/45 backdrop-blur-[2px] animate-fadeIn"
        onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      >
        <div
          className={`warranty-modal-theme-workspace ${
            wide ? 'max-w-3xl' : 'max-w-xl'
          } w-full h-full bg-white dark:bg-neutral-900 border-l-4 border-l-emerald-600 shadow-2xl flex flex-col overflow-hidden`}
        >
          <div className="px-5 py-3.5 bg-neutral-900 text-white flex items-center justify-between gap-3 shrink-0 border-b border-neutral-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-extrabold uppercase tracking-wider shrink-0 flex items-center gap-1">
                <Headphones size={11} /> Dok Helpdesk
              </span>
              <h3 className="text-sm font-bold text-white truncate">{title}</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors shrink-0"
              title="Zamknij panel boczny"
            >
              <X size={18} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-5 bg-neutral-50/40 dark:bg-neutral-900">{children}</div>
          {footer && (
            <div className="px-5 py-3.5 bg-white dark:bg-neutral-950 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-end gap-2.5 shrink-0">
              {footer}
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // OPCJA 6: ASYSTENT SMART FOCUS (GUIDED) -> Spokojny, czytelny arkusz z dużymi odstępami
  // =========================================================================
  if (uiMode === 'guided') {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto bg-stone-950/50 backdrop-blur-sm"
        onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      >
        <div
          className={`warranty-modal-theme-guided ${
            wide ? 'max-w-4xl' : 'max-w-2xl'
          } w-full my-auto bg-white dark:bg-neutral-900 rounded-3xl border-2 border-teal-400/80 dark:border-teal-700 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]`}
        >
          <div className="px-6 py-5 bg-gradient-to-r from-teal-700 via-teal-600 to-emerald-600 text-white flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-xs flex items-center justify-center text-white shrink-0">
                <Sparkles size={21} />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-extrabold uppercase tracking-widest text-teal-100">
                  Asystent Smart Focus · Krok po kroku
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-white truncate">{title}</h3>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-2xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-colors shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <X size={15} /> Zamknij
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-5">{children}</div>
          {footer && (
            <div className="px-6 py-4 bg-stone-50 dark:bg-neutral-950 border-t border-stone-200 dark:border-neutral-800 flex items-center justify-end gap-3 shrink-0">
              {footer}
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // OPCJA 3: PROSTY I ZADANIOWY (SIMPLE) -> Przyjazny pełny arkusz kreatora (Wizard Stage Sheet)
  // =========================================================================
  if (uiMode === 'simple') {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto bg-emerald-950/40 backdrop-blur-sm"
        onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      >
        <div
          className={`warranty-modal-theme-simple ${
            wide ? 'max-w-4xl' : 'max-w-2xl'
          } w-full my-auto bg-white dark:bg-neutral-900 rounded-3xl border-2 border-emerald-300 dark:border-emerald-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]`}
        >
          <div className="px-6 py-5 bg-gradient-to-r from-emerald-600 to-teal-600 text-white flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-xs flex items-center justify-center text-white shrink-0">
                <Sparkles size={20} />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-100">
                  Asystent zadania krok po kroku
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-white truncate">{title}</h3>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-colors shrink-0 inline-flex items-center gap-1"
            >
              <X size={15} /> Zamknij
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-6 sm:p-7 space-y-4">{children}</div>
          {footer && (
            <div className="px-6 py-4 bg-emerald-50/60 dark:bg-neutral-950 border-t border-emerald-100 dark:border-neutral-800 flex items-center justify-end gap-3 shrink-0">
              {footer}
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // OPCJA 4: TABLICA I TECZKA SPRAWY (BOARD) -> Dokument Akt / Teczki z dolnego docka (Document Sheet)
  // =========================================================================
  if (uiMode === 'board') {
    return (
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto bg-slate-950/65 backdrop-blur-md"
        onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      >
        <div
          className={`warranty-modal-theme-board ${
            wide ? 'max-w-5xl' : 'max-w-2xl'
          } w-full bg-[#fcfbf9] dark:bg-neutral-900 rounded-t-3xl sm:rounded-2xl border-t-4 border-t-amber-500 border-x border-b border-stone-300 dark:border-neutral-700 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]`}
        >
          <div className="px-6 py-4 bg-stone-100/90 dark:bg-neutral-950 border-b border-stone-200 dark:border-neutral-800 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-neutral-900 dark:bg-amber-500 text-amber-400 dark:text-neutral-950 font-mono text-[10px] font-extrabold uppercase tracking-wider shrink-0">
                <BookOpen size={11} /> Załącznik Teczki §
              </span>
              <h3 className="text-base font-extrabold text-neutral-900 dark:text-white truncate">{title}</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-stone-200/80 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white transition-colors"
            >
              <X size={16} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-6">{children}</div>
          {footer && (
            <div className="px-6 py-3.5 bg-stone-100/80 dark:bg-neutral-950 border-t border-stone-200 dark:border-neutral-800 flex items-center justify-between gap-3 shrink-0">
              <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 hidden sm:inline">
                ETA GWARANCJE · KARTA CZYNNOŚCI TECZKI
              </span>
              <div className="flex items-center gap-2 ml-auto">{footer}</div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // OPCJA 5: KOMPAKTOWY / TABELA PRO (COMPACT) -> Surowa konsola inżynieryjna ERP / Arkusz techniczny
  // =========================================================================
  if (uiMode === 'compact') {
    return (
      <div
        className="fixed inset-0 z-50 flex items-start justify-center p-2 sm:p-3 overflow-y-auto bg-black/65"
        onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      >
        <div
          className={`warranty-modal-theme-compact ${
            wide ? 'max-w-5xl' : 'max-w-2xl'
          } w-full my-3 bg-white dark:bg-neutral-950 rounded-md border-2 border-neutral-800 dark:border-neutral-600 shadow-2xl overflow-hidden`}
        >
          <div className="px-3.5 py-2 bg-neutral-900 dark:bg-neutral-900 text-white border-b border-neutral-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Terminal size={13} className="text-emerald-400 shrink-0" />
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                ERP-FORM
              </span>
              <h3 className="font-mono text-xs font-extrabold text-white truncate">{title}</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-2 py-0.5 rounded bg-neutral-800 hover:bg-red-600 text-neutral-300 hover:text-white font-mono text-[10px] font-bold transition-colors"
            >
              [X] ZAMKNIJ
            </button>
          </div>
          <div className="p-3.5 bg-neutral-50/60 dark:bg-neutral-950">{children}</div>
          {footer && (
            <div className="px-3.5 py-2 bg-neutral-100 dark:bg-neutral-900 border-t border-neutral-300 dark:border-neutral-800 flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] text-neutral-400 hidden sm:inline">
                TRYB TABELA PRO · ZAPIS BEZPOŚREDNI DO BAZY
              </span>
              <div className="flex items-center gap-1.5 ml-auto">{footer}</div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // OPCJA 1: KLASYCZNY (CLASSIC) -> Oryginalny wyśrodkowany modal
  // =========================================================================
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 overflow-y-auto bg-black/50 backdrop-blur-xs" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`${wide ? 'max-w-4xl' : 'max-w-xl'} w-full my-6 bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-2xl`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100 dark:border-neutral-700">
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white">{title}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700"><X size={16} /></button>
        </div>
        <div className="p-5">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-neutral-100 dark:border-neutral-700 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
};

export const Field = ({ label, children, className = '' }) => (
  <div className={className}>
    <label className={labelCls}>{label}</label>
    {children}
  </div>
);

export const PageHeader = ({ icon: Icon, title, subtitle, actions }) => (
  <div className={`${card} p-5 flex flex-col md:flex-row md:items-center justify-between gap-3`}>
    <div className="flex items-center gap-3">
      <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shadow-xs">
        {Icon && <Icon size={22} />}
      </div>
      <div>
        <h1 className="text-xl font-bold text-neutral-900 dark:text-white tracking-tight">{title}</h1>
        {subtitle && <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{subtitle}</p>}
      </div>
    </div>
    {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
  </div>
);

export const Empty = ({ children }) => <div className="py-10 text-center text-xs text-neutral-400">{children}</div>;

// Pobranie pliku z autoryzacją (np. eksport CSV / JSON)
export const downloadFile = async (url, filename) => {
  const res = await api.get(url, { responseType: 'blob' });
  const href = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = href; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(href);
};
