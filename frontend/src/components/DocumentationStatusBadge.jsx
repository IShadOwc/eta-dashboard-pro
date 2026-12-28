import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, FileText, ExternalLink, Check, Clock, ShieldCheck, ShieldAlert, AlertCircle } from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import { useThemeStore } from '../store/themeStore';
import API_URL from '../config';

const API_BASE = API_URL.startsWith('http') ? API_URL.replace(/\/api\/?$/, '') : '';

export const PRODUCT_DOC_ITEMS = [
  { key: 'fat_protocol', label: 'Protokół FAT', fileField: 'pdf_path' },
  { key: 'config_files', label: 'Pliki konfiguracyjne', fileField: 'soft_path' },
  { key: 'conformity_declaration', label: 'Deklaracja zgodności', fileField: 'conformity_declaration_path' },
  { key: 'handover_protocol', label: 'Protokół zdawczo-odbiorczy', fileField: 'handover_protocol' },
];

export const ORDER_DOC_ITEMS = [
  { key: 'order_document', label: 'Dokument zamówienia', fileField: 'document_url' },
  { key: 'handover_protocol', label: 'Protokół przekazania', fileField: 'handover_protocol_url' },
  { key: 'type_declaration', label: 'Deklaracja typu', fileField: 'type_declaration_url' },
];

const DocumentationStatusBadge = ({
  type = 'product', // 'product' | 'order'
  item,
  canEdit = true,
  onUpdate = null,
  compact = false
}) => {
  const { user } = useAuthStore();
  const { theme } = useThemeStore();
  const isDark = theme === 'dark' || (typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));
  const isAdmin = !!user?.is_admin;

  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const [localStatus, setLocalStatus] = useState(item?.documentation_status || {});
  const [isUpdating, setIsUpdating] = useState(false);
  const badgeRef = useRef(null);
  const popoverRef = useRef(null);
  const hoverTimeoutRef = useRef(null);

  const docItems = type === 'product' ? PRODUCT_DOC_ITEMS : ORDER_DOC_ITEMS;

  useEffect(() => {
    if (item?.documentation_status) {
      setLocalStatus(item.documentation_status);
    }
  }, [item?.documentation_status]);

  const getFileUrl = (docItem) => {
    return docItem.fileField ? item?.[docItem.fileField] : null;
  };

  // Czy dany dokument ma faktycznie wgrany plik fizyczny
  const hasUploadedFile = (docItem) => {
    return !!getFileUrl(docItem);
  };

  // Czy dany dokument został ręcznie pominięty/zignorowany przez admina
  const isOverriddenByAdmin = (docItem) => {
    if (hasUploadedFile(docItem)) return false;
    if (localStatus?._overrides?.[docItem.key]) return true;
    if (localStatus?.[docItem.key] === true && !hasUploadedFile(docItem)) return true;
    return false;
  };

  // Czy dokument jest zaliczony (plik LUB pominięcie przez admina)
  const isDocSatisfied = (docItem) => {
    return hasUploadedFile(docItem) || isOverriddenByAdmin(docItem);
  };

  const completedCount = docItems.filter(isDocSatisfied).length;
  const totalCount = docItems.length;
  const isAllCompleted = completedCount === totalCount;
  const isPartiallyCompleted = completedCount > 0 && !isAllCompleted;
  const percent = Math.round((completedCount / totalCount) * 100);
  const hasAnyOverride = docItems.some(isOverriddenByAdmin);

  const updateCoordinates = () => {
    if (!badgeRef.current) return;
    const rect = badgeRef.current.getBoundingClientRect();
    const popoverWidth = 280;
    
    let left = rect.left;
    if (left + popoverWidth > window.innerWidth - 16) {
      left = Math.max(16, rect.right - popoverWidth);
    }

    let top = rect.bottom + 6;
    if (top + 300 > window.innerHeight) {
      top = rect.top - 300;
    }

    setCoords({ top, left });
  };

  const handleMouseEnter = () => {
    if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    updateCoordinates();
    setIsOpen(true);
  };

  const handleMouseLeave = () => {
    hoverTimeoutRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 220);
  };

  const handlePopoverMouseEnter = () => {
    if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
  };

  const handlePopoverMouseLeave = () => {
    hoverTimeoutRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 220);
  };

  const handleBadgeClick = (e) => {
    e.stopPropagation();
    updateCoordinates();
    setIsOpen(prev => !prev);
  };

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        popoverRef.current && 
        !popoverRef.current.contains(e.target) && 
        badgeRef.current && 
        !badgeRef.current.contains(e.target)
      ) {
        setIsOpen(false);
      }
    };

    const handleScroll = () => {
      if (isOpen) updateCoordinates();
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      window.addEventListener('scroll', handleScroll, true);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('scroll', handleScroll, true);
      if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    };
  }, [isOpen]);

  // Akcja dla administratora: pominięcie/zignorowanie lub przywrócenie wymogu
  const handleAdminToggleOverride = async (key, e) => {
    e.stopPropagation();
    if (!isAdmin || isUpdating || !item?.id) return;

    const doc = docItems.find(d => d.key === key);
    if (!doc || hasUploadedFile(doc)) return; // jeśli ma plik, nie ma czego pomijać

    const currentOverridden = isOverriddenByAdmin(doc);
    const nextOverridden = !currentOverridden;

    const updatedOverrides = {
      ...(localStatus?._overrides || {}),
      [key]: nextOverridden
    };

    const updatedStatus = {
      ...localStatus,
      [key]: nextOverridden,
      _overrides: updatedOverrides
    };

    // Optymistyczna zmiana
    setLocalStatus(updatedStatus);
    if (onUpdate) onUpdate(updatedStatus);

    setIsUpdating(true);
    try {
      const endpoint = type === 'product'
        ? `/products/${item.id}/documentation`
        : `/orders/${item.id}/documentation`;

      const response = await api.patch(endpoint, { [key]: nextOverridden });
      if (response.data?.documentation_status) {
        setLocalStatus(response.data.documentation_status);
        if (onUpdate) onUpdate(response.data.documentation_status);
      }
      toast.success(nextOverridden ? `Pominięto wymóg: ${doc.label}` : `Przywrócono wymóg: ${doc.label}`);
    } catch (error) {
      setLocalStatus(localStatus);
      if (onUpdate) onUpdate(localStatus);
      toast.error('Błąd zapisu statusu (wymagane uprawnienia administratora)');
    } finally {
      setIsUpdating(false);
    }
  };

  // Akcja zbiorcza dla administratora
  const handleAdminToggleAllMissing = async (targetOverride, e) => {
    e.stopPropagation();
    if (!isAdmin || isUpdating || !item?.id) return;

    const patchPayload = {};
    docItems.forEach(doc => {
      if (!hasUploadedFile(doc)) {
        patchPayload[doc.key] = targetOverride;
      }
    });

    if (Object.keys(patchPayload).length === 0) {
      toast('Wszystkie pozycje posiadają już wgrane pliki');
      return;
    }

    const updatedOverrides = {
      ...(localStatus?._overrides || {}),
      ...patchPayload
    };

    const updatedStatus = {
      ...localStatus,
      ...patchPayload,
      _overrides: updatedOverrides
    };

    setLocalStatus(updatedStatus);
    if (onUpdate) onUpdate(updatedStatus);

    setIsUpdating(true);
    try {
      const endpoint = type === 'product'
        ? `/products/${item.id}/documentation`
        : `/orders/${item.id}/documentation`;

      const response = await api.patch(endpoint, patchPayload);
      if (response.data?.documentation_status) {
        setLocalStatus(response.data.documentation_status);
        if (onUpdate) onUpdate(response.data.documentation_status);
      }
      toast.success(targetOverride ? 'Pominięto brakujące dokumenty' : 'Przywrócono wymagania dokumentów');
    } catch (error) {
      setLocalStatus(localStatus);
      if (onUpdate) onUpdate(localStatus);
      toast.error('Błąd zapisu (tylko administrator)');
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <>
      <div
        ref={badgeRef}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={handleBadgeClick}
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border cursor-pointer select-none transition-all ${
          isAllCompleted
            ? hasAnyOverride
              ? 'bg-purple-50 text-purple-700 border-purple-300 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800 hover:bg-purple-100'
              : 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 hover:bg-emerald-100'
            : isPartiallyCompleted
            ? 'bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800 hover:bg-amber-100'
            : 'bg-neutral-100 text-neutral-600 border-neutral-300 dark:bg-neutral-800/80 dark:text-neutral-400 dark:border-neutral-700 hover:bg-neutral-200'
        } ${compact ? 'text-[11px] py-0 px-1.5' : ''}`}
        title="Kliknij lub najedź, aby podejrzeć dokumentację"
      >
        {isAllCompleted ? (
          hasAnyOverride ? (
            <ShieldCheck size={13} className="text-purple-600 dark:text-purple-400 shrink-0" />
          ) : (
            <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
          )
        ) : isPartiallyCompleted ? (
          <Clock size={13} className="text-amber-600 dark:text-amber-400 shrink-0" />
        ) : (
          <FileText size={13} className="text-neutral-400 shrink-0" />
        )}
        
        <span className="font-semibold">
          {completedCount}/{totalCount}
        </span>
        
        {!compact && (
          <span className="text-[10px] opacity-80 hidden sm:inline">
            {isAllCompleted 
              ? (hasAnyOverride ? 'Pominięta' : 'Kompletna') 
              : isPartiallyCompleted ? 'Częściowa' : 'Brak'}
          </span>
        )}
      </div>

      {/* Popover z listą dokumentacji */}
      {isOpen && createPortal(
        <div
          ref={popoverRef}
          onMouseEnter={handlePopoverMouseEnter}
          onMouseLeave={handlePopoverMouseLeave}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: `${coords.top}px`,
            left: `${coords.left}px`,
            zIndex: 9999,
          }}
          className={`w-80 rounded-xl shadow-2xl p-3.5 border animate-in fade-in zoom-in-95 duration-150 ${
            isDark 
              ? 'dark bg-neutral-900 border-neutral-700 text-neutral-100' 
              : 'bg-white border-neutral-200 text-neutral-800'
          }`}
        >
          {/* Nagłówek Popovera */}
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-neutral-100 dark:border-neutral-800">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                {type === 'product' ? 'Dokumentacja produktu' : 'Dokumentacja zamówienia'}
              </div>
              <div className="text-[11px] text-neutral-600 dark:text-neutral-300 flex items-center gap-1 mt-0.5">
                <span className="font-semibold">{completedCount}</span> z <span>{totalCount}</span> wprowadzono ({percent}%)
              </div>
            </div>

            <div className={`px-2 py-0.5 rounded text-[10px] font-bold ${
              isAllCompleted 
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800' 
                : isPartiallyCompleted
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700'
            }`}>
              {percent}%
            </div>
          </div>

          {/* Mini Pasek Postępu */}
          <div className="w-full h-1.5 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden mb-3">
            <div
              className={`h-full transition-all duration-300 ${
                isAllCompleted 
                  ? 'bg-emerald-500' 
                  : isPartiallyCompleted 
                  ? 'bg-amber-500' 
                  : 'bg-neutral-300 dark:bg-neutral-600'
              }`}
              style={{ width: `${percent}%` }}
            />
          </div>

          {/* Lista pozycji z automatycznym stanem pliku */}
          <div className="space-y-1.5">
            {docItems.map((doc) => {
              const fileUrl = getFileUrl(doc);
              const fileUrls = (fileUrl || '')
                .split(',')
                .map(s => s.trim())
                .filter(Boolean);
              const hasFile = fileUrls.length > 0;
              const isOverridden = isOverriddenByAdmin(doc);
              const isSatisfied = hasFile || isOverridden;

              return (
                <div
                  key={doc.key}
                  className={`flex items-center justify-between p-2 rounded-lg transition-colors border ${
                    hasFile
                      ? 'bg-emerald-50/70 border-emerald-200/80 dark:bg-emerald-950/30 dark:border-emerald-800/50'
                      : isOverridden
                      ? 'bg-purple-50/70 border-purple-200/80 dark:bg-purple-950/30 dark:border-purple-800/50'
                      : 'bg-neutral-50/80 border-neutral-200/60 dark:bg-neutral-800/60 dark:border-neutral-700/60'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 pr-1">
                    {/* Ikona statusu */}
                    <div
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                        hasFile
                          ? 'bg-emerald-600 text-white'
                          : isOverridden
                          ? 'bg-purple-600 text-white'
                          : 'border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-transparent'
                      }`}
                      title={hasFile ? 'Plik wgrany' : isOverridden ? 'Pominięto przez admina' : 'Brak pliku'}
                    >
                      {isSatisfied && <Check size={12} strokeWidth={3} />}
                    </div>

                    <div className="flex flex-col min-w-0">
                      <span className={`text-xs select-none truncate ${
                        isSatisfied 
                          ? 'font-medium text-neutral-900 dark:text-neutral-100' 
                          : 'text-neutral-600 dark:text-neutral-300'
                      }`}>
                        {doc.label}
                      </span>
                      
                      {isOverridden && (
                        <span className="text-[9px] font-semibold text-purple-600 dark:text-purple-400 flex items-center gap-0.5">
                          <ShieldCheck size={9} /> Pominięto (Admin)
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Prawa strona: Akcje / Linki */}
                  <div className="flex flex-wrap items-center justify-end gap-1 shrink-0 max-w-[140px]" onClick={(e) => e.stopPropagation()}>
                    {hasFile ? (
                      fileUrls.map((fUrl, fIdx) => {
                        const resolvedHref = fUrl.startsWith('http') ? fUrl : `${API_BASE}${fUrl.startsWith('/') ? '' : '/'}${fUrl}`;
                        return (
                          <a
                            key={fIdx}
                            href={resolvedHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-primary-50 text-primary-600 hover:bg-primary-100 dark:bg-primary-950/40 dark:text-primary-400 dark:hover:bg-primary-900/50 transition-colors"
                            title={fUrl.split('/').pop()}
                          >
                            <ExternalLink size={10} />
                            {fileUrls.length > 1 ? `Plik ${fIdx + 1}` : 'Plik'}
                          </a>
                        );
                      })
                    ) : (
                      <>
                        {isAdmin ? (
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={(e) => handleAdminToggleOverride(doc.key, e)}
                            className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors border ${
                              isOverridden
                                ? 'bg-purple-100 border-purple-200 text-purple-700 hover:bg-purple-200 dark:bg-purple-900/40 dark:border-purple-700 dark:text-purple-300 dark:hover:bg-purple-900/60'
                                : 'bg-neutral-100 border-neutral-200 hover:bg-purple-100 text-neutral-700 hover:text-purple-700 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-purple-900/40 dark:hover:text-purple-200'
                            }`}
                            title={isOverridden ? 'Cofnij pominięcie przez administratora' : 'Administrator: Pomiń brak pliku'}
                          >
                            {isOverridden ? 'Cofnij pominięcie' : 'Pomiń (Admin)'}
                          </button>
                        ) : (
                          <span className="text-[10px] text-neutral-400 dark:text-neutral-500 italic">
                            Brak pliku
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Informacja na dole / Opcje administracyjne */}
          {isAdmin ? (
            <div className="pt-2.5 mt-2.5 border-t border-neutral-100 dark:border-neutral-800 text-[11px]">
              <div className="text-[10px] text-neutral-500 dark:text-neutral-400 mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1 font-medium text-purple-700 dark:text-purple-400">
                  <ShieldCheck size={12} /> Opcje Administratora
                </span>
              </div>
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={(e) => handleAdminToggleAllMissing(true, e)}
                  disabled={isAllCompleted || isUpdating}
                  className="text-purple-600 hover:text-purple-700 dark:text-purple-400 dark:hover:text-purple-300 font-medium disabled:opacity-40"
                >
                  Pomiń wszystkie brakujące
                </button>
                <button
                  type="button"
                  onClick={(e) => handleAdminToggleAllMissing(false, e)}
                  disabled={!hasAnyOverride || isUpdating}
                  className="text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200 font-medium disabled:opacity-40"
                >
                  Przywróć wymogi
                </button>
              </div>
            </div>
          ) : (
            <div className="pt-2 mt-2 border-t border-neutral-100 dark:border-neutral-800 text-[10px] text-neutral-400 dark:text-neutral-500 flex items-center gap-1">
              <AlertCircle size={11} className="shrink-0" />
              <span>Status zalicza się automatycznie po wgraniu pliku w edycji.</span>
            </div>
          )}
        </div>,
        document.body
      )}
    </>
  );
};

export default DocumentationStatusBadge;
