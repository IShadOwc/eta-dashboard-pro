import React, { useEffect, useState, useCallback } from 'react';
import { X, Car as CarIcon, Construction, Caravan } from 'lucide-react';
import api from '../../api/axios';

export const bApi = {
  get: (url, cfg) => api.get(`/baza${url}`, cfg),
  post: (url, data, cfg) => api.post(`/baza${url}`, data, cfg),
  put: (url, data, cfg) => api.put(`/baza${url}`, data, cfg),
  delete: (url, cfg) => api.delete(`/baza${url}`, cfg)
};

let cache = null;
let inflightLoad = null;

export const resetBazaMeta = () => {
  cache = null;
  inflightLoad = null;
};

const fetchBazaMetaBundle = async () => {
  try {
    const [meSettled, metaSettled] = await Promise.allSettled([
      api.get('/baza/me'),
      api.get('/baza/meta')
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

    cache = {
      me: meData,
      meta: metaSettled.status === 'fulfilled' ? metaSettled.value.data : null
    };
    return cache;
  } catch (e) {
    console.error('Błąd weryfikacji uprawnień ETA Baza:', e);
    cache = {
      me: { blocked: true, role: 'brak_dostepu', has_access: false },
      meta: null
    };
    return cache;
  } finally {
    inflightLoad = null;
  }
};

export const useBazaMeta = () => {
  const [state, setState] = useState(cache || { me: null, meta: null });
  const [loading, setLoading] = useState(!cache);

  const load = useCallback(async (force = false) => {
    if (cache && !force) {
      setState(cache);
      setLoading(false);
      return;
    }
    setLoading(true);
    if (!inflightLoad || force) {
      inflightLoad = fetchBazaMetaBundle();
    }
    const result = await inflightLoad;
    setState(result);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return {
    me: state.me,
    meta: state.meta,
    loading,
    reload: () => load(true),
    can: (perm) =>
      Boolean(
        state.me?.role === 'administrator' ||
        state.me?.is_admin ||
        (state.me?.has_access && !state.me?.blocked && state.me?.perms?.[perm])
      )
  };
};

export const errMsg = (e, fallback = 'Wystąpił błąd operacji') =>
  e?.response?.data?.message || e?.message || fallback;

export const fmtD = (d) => {
  if (!d) return '—';
  const s = String(d);
  if (s.startsWith('0000') || s.startsWith('0202') || s.startsWith('3035')) return s.slice(0, 10);
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? s.slice(0, 10) : dt.toLocaleDateString('pl-PL');
};

export const fmtDT = (d) => {
  if (!d) return '—';
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? String(d) : dt.toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' });
};

export const fmtNum = (n, decimals = 2) => {
  const num = Number(n || 0);
  if (Number.isInteger(num)) return num.toLocaleString('pl-PL');
  return num.toLocaleString('pl-PL', { minimumFractionDigits: 0, maximumFractionDigits: decimals });
};

export const cardCls = 'bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200/80 dark:border-neutral-700/80 shadow-xs';
export const inputCls = 'w-full px-3 py-2 text-xs rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white focus:outline-hidden focus:border-amber-500 transition-colors';
export const labelCls = 'block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1';
export const btnPrimary = 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white shadow-xs transition-colors cursor-pointer';
export const btnSecondary = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-50 transition-colors cursor-pointer';
export const btnSuccess = 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white shadow-xs transition-colors cursor-pointer';
export const btnDanger = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white transition-colors cursor-pointer';

export const VehicleTypeBadge = ({ type }) => {
  if (type === 'heavy_machinery' || type === 'excavator') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300 border border-orange-200 dark:border-orange-800/60">
        <Construction size={12} /> Maszyna ciężka
      </span>
    );
  }
  if (type === 'other') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-cyan-100 text-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800/60">
        <Caravan size={12} /> Przyczepa / Inne
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
      <CarIcon size={12} /> Samochód
    </span>
  );
};

export const PolishLicensePlate = ({ plate, size = 'md' }) => {
  if (!plate || !String(plate).trim()) {
    return <span className="text-neutral-400">—</span>;
  }
  const clean = String(plate).trim().toUpperCase().replace(/\s+/g, ' ');
  // Rozdziel kod powiatu (np. SG, SGL, KRA) i numer (np. 4888P) dla autentycznej naklejki legalizacyjnej
  const parts = clean.includes(' ')
    ? [clean.split(' ')[0], clean.split(' ').slice(1).join(' ')]
    : clean.match(/^([A-Z]{2,3})([0-9A-Z]{3,5})$/)
      ? [clean.match(/^([A-Z]{2,3})([0-9A-Z]{3,5})$/)[1], clean.match(/^([A-Z]{2,3})([0-9A-Z]{3,5})$/)[2]]
      : [clean, ''];

  const sizes = {
    sm: { wrap: 'h-[24px] rounded-[4px] border-[1.5px]', band: 'w-[14px] px-[1.5px]', starR: 4.5, pl: 'text-[6.5px]', txt: 'text-[12px] px-1.5 gap-1 tracking-[0.06em]', dot: 'w-[4px] h-[4px]' },
    md: { wrap: 'h-[30px] rounded-[4px] border-[2px]', band: 'w-[18px] px-[2px]', starR: 5.5, pl: 'text-[8px]', txt: 'text-[15px] px-2 gap-1.5 tracking-[0.08em]', dot: 'w-[5px] h-[5px]' },
    lg: { wrap: 'h-[38px] rounded-[5px] border-[2.5px]', band: 'w-[22px] px-[2px]', starR: 6.5, pl: 'text-[9.5px]', txt: 'text-[20px] px-2.5 gap-2 tracking-[0.09em]', dot: 'w-[6px] h-[6px]' }
  };
  const s = sizes[size] || sizes.md;

  // 12 złotych gwiazdek UE w okręgu
  const stars = Array.from({ length: 12 }).map((_, i) => {
    const angle = (i * 30 - 90) * (Math.PI / 180);
    return {
      x: 10 + Math.cos(angle) * s.starR,
      y: 10 + Math.sin(angle) * s.starR
    };
  });

  return (
    <span
      className={`inline-flex items-stretch select-all bg-[#f7f8fa] border-[#111111] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.85),0_1px_3px_rgba(0,0,0,0.35)] overflow-hidden align-middle shrink-0 ${s.wrap}`}
      title={`Tablica rejestracyjna: ${clean}`}
    >
      {/* Niebieski euroband UE (#003399) */}
      <span className={`bg-[#003399] flex flex-col items-center justify-between py-[2px] shrink-0 ${s.band}`}>
        <svg viewBox="0 0 20 20" className="w-full h-auto max-h-[55%]">
          {stars.map((st, idx) => (
            <circle key={idx} cx={st.x} cy={st.y} r="1.15" fill="#FFCC00" />
          ))}
        </svg>
        <span className={`text-white font-black leading-none tracking-tight ${s.pl}`} style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
          PL
        </span>
      </span>

      {/* Białe pole tłoczone z czarnymi znakami */}
      <span
        className={`flex items-center justify-center font-black text-[#111111] leading-none whitespace-nowrap ${s.txt}`}
        style={{ fontFamily: "'DIN Condensed', 'Arial Narrow', 'Bahnschrift', 'Segoe UI', sans-serif" }}
      >
        <span>{parts[0]}</span>
        {parts[1] && (
          <>
            {/* Znak legalizacyjny */}
            <span
              className={`rounded-full bg-gradient-to-br from-sky-300 via-emerald-300 to-amber-300 border border-neutral-400/70 shrink-0 ${s.dot}`}
              title="Znak legalizacyjny"
            />
            <span>{parts[1]}</span>
          </>
        )}
      </span>
    </span>
  );
};

export const BazaModal = ({ open, onClose, title, subtitle, maxWidth = 'max-w-2xl', children }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs overflow-y-auto">
      <div className={`w-full ${maxWidth} bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-2xl my-auto max-h-[92vh] flex flex-col`}>
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-700 flex items-start justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-base font-bold text-neutral-900 dark:text-white">{title}</h3>
            {subtitle && <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
};
