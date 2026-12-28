import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check } from 'lucide-react';

export const PRODUCT_STATUSES = [
  { value: 'Otwarty',               label: 'Otwarty',               color: 'text-sky-700 dark:text-sky-300',       bg: 'bg-sky-50 dark:bg-sky-950/40',         border: 'border-sky-300 dark:border-sky-800/60',       dot: 'bg-sky-500' },
  { value: 'Potwierdzony',         label: 'Potwierdzony',         color: 'text-blue-700 dark:text-blue-300',      bg: 'bg-blue-50 dark:bg-blue-950/40',        border: 'border-blue-300 dark:border-blue-800/60',      dot: 'bg-blue-500' },
  { value: 'W trakcie realizacji', label: 'W trakcie realizacji', color: 'text-amber-700 dark:text-amber-300',    bg: 'bg-amber-50 dark:bg-amber-950/40',      border: 'border-amber-300 dark:border-amber-800/60',    dot: 'bg-amber-500' },
  { value: 'Wyprodukowany',        label: 'Wyprodukowany',        color: 'text-indigo-700 dark:text-indigo-300',  bg: 'bg-indigo-50 dark:bg-indigo-950/40',    border: 'border-indigo-300 dark:border-indigo-800/60',  dot: 'bg-indigo-500' },
  { value: 'Wysłano',              label: 'Wysłano',              color: 'text-purple-700 dark:text-purple-300',  bg: 'bg-purple-50 dark:bg-purple-950/40',    border: 'border-purple-300 dark:border-purple-800/60',  dot: 'bg-purple-500' },
  { value: 'Dostarczone',          label: 'Dostarczone',          color: 'text-teal-700 dark:text-teal-300',      bg: 'bg-teal-50 dark:bg-teal-950/40',        border: 'border-teal-300 dark:border-teal-800/60',      dot: 'bg-teal-500' },
  { value: 'Zainstalowane',        label: 'Zainstalowane',        color: 'text-emerald-700 dark:text-emerald-300',bg: 'bg-emerald-50 dark:bg-emerald-950/40',  border: 'border-emerald-300 dark:border-emerald-800/60',dot: 'bg-emerald-500' },
  { value: 'Serwis',               label: 'Serwis',               color: 'text-orange-700 dark:text-orange-300',  bg: 'bg-orange-50 dark:bg-orange-950/40',    border: 'border-orange-300 dark:border-orange-800/60',  dot: 'bg-orange-500' },
  { value: 'Anulowany',            label: 'Anulowany',            color: 'text-rose-700 dark:text-rose-300',      bg: 'bg-rose-50 dark:bg-rose-950/40',        border: 'border-rose-300 dark:border-rose-800/60',      dot: 'bg-rose-500' },
  { value: 'Zakończony',           label: 'Zakończony',           color: 'text-green-700 dark:text-green-300',    bg: 'bg-green-50 dark:bg-green-950/40',       border: 'border-green-300 dark:border-green-800/60',    dot: 'bg-green-500' },
];

export const normalizeProductStatus = (status) => {
  if (status === 1 || status === '1') return 'W trakcie realizacji';
  if (status === 2 || status === '2') return 'Potwierdzony';
  if (status === 3 || status === '3') return 'Wysłano';
  if (status === 4 || status === '4') return 'Zainstalowane';
  if (status === 5 || status === '5') return 'Serwis';
  return status || 'W trakcie realizacji';
};

export const getStatusConfig = (status) => {
  const norm = normalizeProductStatus(status);
  const found = PRODUCT_STATUSES.find(s => s.value.toLowerCase() === norm.toLowerCase());
  if (found) return found;
  return {
    value: norm,
    label: norm,
    color: 'text-neutral-700 dark:text-neutral-300',
    bg: 'bg-neutral-100 dark:bg-neutral-800',
    border: 'border-neutral-300 dark:border-neutral-700',
    dot: 'bg-neutral-400'
  };
};

/**
 * Modern custom status dropdown for Products.
 * Replaces native <select> with a crisp, accessible, high-contrast popover menu.
 */
const ProductStatusDropdown = ({
  product,
  canEdit = true,
  onSelectStatus, // (product, oldStatus, newStatus)
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  const currentStatus = normalizeProductStatus(product?.status);
  const statusConfig = getStatusConfig(currentStatus);

  const updateCoordinates = () => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const menuWidth = 220;
    const menuHeight = 390;

    let left = rect.left;
    if (left + menuWidth > window.innerWidth - 16) {
      left = Math.max(16, rect.right - menuWidth);
    }

    let top = rect.bottom + 6;
    if (top + menuHeight > window.innerHeight - 16) {
      top = Math.max(16, rect.top - menuHeight - 6);
    }

    setCoords({ top, left });
  };

  const handleToggle = (e) => {
    e.stopPropagation();
    if (!canEdit) return;
    if (!isOpen) {
      updateCoordinates();
    }
    setIsOpen(!isOpen);
  };

  const handleSelect = (newStatusVal) => {
    setIsOpen(false);
    if (newStatusVal !== currentStatus) {
      onSelectStatus?.(product, currentStatus, newStatusVal);
    }
  };

  // Close when clicking outside or scrolling page
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e) => {
      if (
        menuRef.current && !menuRef.current.contains(e.target) &&
        buttonRef.current && !buttonRef.current.contains(e.target)
      ) {
        setIsOpen(false);
      }
    };

    const handleScrollOrResize = (e) => {
      // Nie zamykaj menu, jeśli użytkownik przewija listę wewnątrz menu!
      if (e && e.target && menuRef.current && menuRef.current.contains(e.target)) {
        return;
      }
      setIsOpen(false);
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!canEdit) {
    return (
      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${statusConfig.bg} ${statusConfig.color} ${statusConfig.border}`}>
        <span className={`w-2 h-2 rounded-full ${statusConfig.dot} shrink-0`} />
        <span>{statusConfig.label}</span>
      </span>
    );
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggle}
        title="Kliknij, aby zmienić status urządzenia"
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-all cursor-pointer shadow-xs hover:shadow-sm hover:scale-[1.02] active:scale-[0.98] ${statusConfig.bg} ${statusConfig.color} ${statusConfig.border}`}
      >
        <span className={`w-2 h-2 rounded-full ${statusConfig.dot} shrink-0`} />
        <span>{statusConfig.label}</span>
        <ChevronDown size={13} className={`transition-transform duration-200 opacity-70 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[9999] w-56 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-2xl overflow-hidden py-1.5 text-xs animate-in fade-in zoom-in-95 duration-100"
        >
          <div className="px-3 py-1.5 text-[10px] uppercase font-bold text-neutral-400 dark:text-neutral-500 border-b border-neutral-100 dark:border-neutral-800 mb-1">
            Wybierz status urządzenia:
          </div>
          <div className="max-h-[min(400px,calc(100vh-80px))] overflow-y-auto custom-scrollbar space-y-0.5 px-1.5">
            {PRODUCT_STATUSES.map(st => {
              const isCurrent = st.value.toLowerCase() === currentStatus.toLowerCase();
              return (
                <button
                  key={st.value}
                  type="button"
                  onClick={() => handleSelect(st.value)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg font-medium transition-colors text-left ${
                    isCurrent
                      ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-white font-semibold'
                      : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100/80 dark:hover:bg-neutral-800/70'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2 h-2 rounded-full ${st.dot} shrink-0`} />
                    <span className="truncate">{st.label}</span>
                  </div>
                  {isCurrent && (
                    <Check size={14} className="text-primary-600 dark:text-primary-400 shrink-0 ml-1.5" />
                  )}
                </button>
              );
            })}
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export default ProductStatusDropdown;
