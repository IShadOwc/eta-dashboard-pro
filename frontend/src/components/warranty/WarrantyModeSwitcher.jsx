import React, { useState, useRef, useEffect } from 'react';
import { Layers, Check, ChevronDown } from 'lucide-react';
import { useWarrantyUiMode } from './warrantyUiModes';

const WarrantyModeSwitcher = ({ compact = false, align = 'right' }) => {
  const { uiMode, changeUiMode, modes } = useWarrantyUiMode();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const onOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    if (open) document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const current = modes.find((m) => m.id === uiMode) || modes[0];

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700/70 transition-colors ${
          compact ? 'px-2 py-1.5 text-xs font-semibold' : 'px-2.5 py-1.5 text-xs font-semibold'
        }`}
        title="Zmień układ interfejsu modułu Gwarancji"
      >
        <Layers size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
        <span className="hidden md:inline whitespace-nowrap">{current.shortName}</span>
        <ChevronDown size={13} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          className={`absolute top-full mt-2 w-72 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-xl z-50 p-2 ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
            Układ interfejsu Gwarancji
          </div>
          <div className="space-y-1">
            {modes.map((m) => {
              const isActive = m.id === uiMode;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    if (!isActive) changeUiMode(m.id);
                  }}
                  className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors border ${
                    isActive
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60'
                      : 'border-transparent hover:bg-neutral-100 dark:hover:bg-neutral-700/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs font-bold ${isActive ? 'text-emerald-700 dark:text-emerald-300' : 'text-neutral-800 dark:text-neutral-100'}`}>
                      {m.name}
                    </span>
                    {isActive && <Check size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />}
                  </div>
                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 leading-snug">
                    {m.audience}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default WarrantyModeSwitcher;
