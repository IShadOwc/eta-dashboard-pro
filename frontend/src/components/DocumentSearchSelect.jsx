import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Search, X, Check, FileText, ChevronDown, Link, Unlink, Layers, ExternalLink } from 'lucide-react';

/**
 * Modern searchable document selector component with Parent-Child hierarchy support.
 * Replaces heavy/clunky full <select> lists with an interactive, filterable picker.
 */
const DocumentSearchSelect = ({
  value,
  onChange,
  documents = [],
  excludeIds = [],
  placeholder = 'Wyszukaj dokument po numerze lub tytule...',
  emptyLabel = 'Brak (Dokument samodzielny)',
  disabled = false,
  className = '',
  title = 'Dokument ISO'
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState('ALL');
  const [relationFilter, setRelationFilter] = useState('ALL'); // 'ALL' | 'PARENTS' | 'CHILDREN'
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  // Normalize selected value
  const selectedDocId = value ? String(value) : '';
  const selectedDoc = useMemo(() => {
    if (!selectedDocId) return null;
    return documents.find(d => String(d.id) === selectedDocId) || null;
  }, [selectedDocId, documents]);

  // Normalize exclude list
  const excludeSet = useMemo(() => {
    return new Set(excludeIds.map(id => String(id)));
  }, [excludeIds]);

  // Available documents filtered by exclude list
  const availableDocs = useMemo(() => {
    return documents.filter(d => !excludeSet.has(String(d.id)));
  }, [documents, excludeSet]);

  // Extract unique types for quick filter pills
  const availableTypes = useMemo(() => {
    const types = new Set();
    availableDocs.forEach(d => {
      if (d.document_type) types.add(d.document_type);
    });
    return Array.from(types).sort();
  }, [availableDocs]);

  // Helper to determine parent/child relation
  const getRelationInfo = (doc) => {
    const isChild = !!(doc.parent_document_id || doc.parent);
    const parentDoc = isChild ? (doc.parent || documents.find(d => String(d.id) === String(doc.parent_document_id))) : null;
    const isParent = !isChild && ((doc.children && doc.children.length > 0) || !doc.parent_document_id);
    const childCount = doc.children ? doc.children.length : documents.filter(d => String(d.parent_document_id) === String(doc.id)).length;
    return { isChild, parentDoc, isParent, childCount };
  };

  // Filtered documents based on search term, type filter, and relation filter
  const filteredDocs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return availableDocs.filter(doc => {
      const { isChild, parentDoc } = getRelationInfo(doc);

      // Hierarchy filter
      if (relationFilter === 'PARENTS' && isChild) return false;
      if (relationFilter === 'CHILDREN' && !isChild) return false;

      // Type filter
      if (selectedTypeFilter !== 'ALL' && doc.document_type !== selectedTypeFilter) {
        return false;
      }

      if (!q) return true;
      const num = (doc.document_number || '').toLowerCase();
      const titleText = (doc.title || '').toLowerCase();
      const scope = (doc.project_scope || '').toLowerCase();
      const type = (doc.document_type || '').toLowerCase();
      const parentNum = (parentDoc?.document_number || '').toLowerCase();
      const parentTitle = (parentDoc?.title || '').toLowerCase();

      return num.includes(q) || titleText.includes(q) || scope.includes(q) || type.includes(q) || parentNum.includes(q) || parentTitle.includes(q);
    });
  }, [availableDocs, searchTerm, selectedTypeFilter, relationFilter]);

  // Handle outside click to close dropdown
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      // Auto-focus search input when opened
      setTimeout(() => inputRef.current?.focus(), 50);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Handle ESC key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const handleSelect = (docId) => {
    const docObj = documents.find(d => String(d.id) === String(docId)) || null;
    onChange(docId ? (typeof value === 'number' ? Number(docId) : docId) : '', docObj);
    setIsOpen(false);
    setSearchTerm('');
  };

  const handleClear = (e) => {
    e.stopPropagation();
    onChange('', null);
    setSearchTerm('');
  };

  const selectedRelation = selectedDoc ? getRelationInfo(selectedDoc) : null;

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      {/* Trigger Button / Display */}
      {selectedDoc ? (
        <div
          onClick={() => { if (!disabled) setIsOpen(!isOpen); }}
          className={`flex items-center justify-between p-2.5 rounded-xl border transition-all cursor-pointer bg-blue-50/60 dark:bg-blue-950/20 border-blue-300 dark:border-blue-700/60 hover:border-blue-500 dark:hover:border-blue-400 group shadow-xs ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
        >
          <div className="flex items-center gap-2.5 min-w-0 pr-2">
            <div className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <FileText size={18} />
            </div>
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                {selectedDoc.document_number && (
                  <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800">
                    {selectedDoc.document_number}
                  </span>
                )}
                {selectedDoc.document_type && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 truncate max-w-[130px]">
                    {selectedDoc.document_type}
                  </span>
                )}
                {selectedRelation?.isChild && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 font-medium">
                    ↳ Podrzędny{selectedRelation.parentDoc?.document_number ? `: ${selectedRelation.parentDoc.document_number}` : ''}
                  </span>
                )}
                {selectedRelation && !selectedRelation.isChild && selectedRelation.childCount > 0 && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 font-medium">
                    ★ Nadrzędny ({selectedRelation.childCount})
                  </span>
                )}
              </div>
              <span className="text-xs font-semibold text-neutral-900 dark:text-white truncate mt-0.5" title={selectedDoc.title}>
                {selectedDoc.title}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                window.open(`/documents?openDoc=${selectedDoc.id}`, '_blank');
              }}
              title="Otwórz dokument w nowej karcie"
              className="p-1.5 rounded-lg text-neutral-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-white dark:hover:bg-neutral-800 transition-colors"
            >
              <ExternalLink size={14} />
            </button>
            {!disabled && (
              <button
                type="button"
                onClick={handleClear}
                title="Odłącz dokument"
                className="p-1.5 rounded-lg text-neutral-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-white dark:hover:bg-neutral-800 transition-colors"
              >
                <X size={15} />
              </button>
            )}
            <ChevronDown size={16} className={`text-neutral-400 transition-transform ${isOpen ? 'rotate-180 text-blue-500' : ''}`} />
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setIsOpen(!isOpen)}
          className={`w-full flex items-center justify-between p-2.5 bg-neutral-50 dark:bg-neutral-900/80 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white rounded-xl text-xs hover:border-blue-500 dark:hover:border-blue-400 focus:border-blue-500 transition-colors text-left shadow-xs ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
        >
          <div className="flex items-center gap-2 text-neutral-500 dark:text-neutral-400">
            <Search size={15} className="text-primary-500 shrink-0" />
            <span className="font-semibold text-neutral-700 dark:text-neutral-300">{emptyLabel}</span>
            <span className="text-[11px] text-neutral-400 hidden sm:inline">(Kliknij, aby wyszukać dokument...)</span>
          </div>
          <ChevronDown size={16} className={`text-neutral-400 transition-transform ${isOpen ? 'rotate-180 text-blue-500' : ''}`} />
        </button>
      )}

      {/* Dropdown Menu / Popover */}
      {isOpen && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[420px] animate-in fade-in zoom-in-95 duration-100">
          {/* Header & Search Input */}
          <div className="p-3 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 space-y-2.5">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                ref={inputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={placeholder}
                className="w-full pl-9 pr-8 py-2 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-xs text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 dark:placeholder-neutral-500 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400 focus:border-blue-500 font-medium"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Quick Relation Pills: Wszystkie, Nadrzędne, Podrzędne */}
            <div className="flex items-center gap-1.5 text-[11px]">
              <span className="text-neutral-400 dark:text-neutral-500 text-[10px] uppercase font-bold shrink-0">Relacja:</span>
              <button
                type="button"
                onClick={() => setRelationFilter('ALL')}
                className={`px-2.5 py-0.5 rounded-full font-semibold transition-colors ${
                  relationFilter === 'ALL'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-neutral-200/80 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-300 dark:hover:bg-neutral-700 border border-transparent dark:border-neutral-700/60'
                }`}
              >
                Wszystkie
              </button>
              <button
                type="button"
                onClick={() => setRelationFilter(relationFilter === 'PARENTS' ? 'ALL' : 'PARENTS')}
                className={`px-2.5 py-0.5 rounded-full font-semibold transition-colors flex items-center gap-1 ${
                  relationFilter === 'PARENTS'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-neutral-200/80 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-300 dark:hover:bg-neutral-700 border border-transparent dark:border-neutral-700/60'
                }`}
              >
                ★ Nadrzędne
              </button>
              <button
                type="button"
                onClick={() => setRelationFilter(relationFilter === 'CHILDREN' ? 'ALL' : 'CHILDREN')}
                className={`px-2.5 py-0.5 rounded-full font-semibold transition-colors flex items-center gap-1 ${
                  relationFilter === 'CHILDREN'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-neutral-200/80 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-300 dark:hover:bg-neutral-700 border border-transparent dark:border-neutral-700/60'
                }`}
              >
                ↳ Podrzędne
              </button>
            </div>

            {/* Quick Type Filter Pills if available */}
            {availableTypes.length > 1 && (
              <div className="flex items-center gap-1 overflow-x-auto pt-0.5 no-scrollbar text-[10px]">
                <span className="text-neutral-400 dark:text-neutral-500 uppercase font-bold shrink-0">Typ:</span>
                <button
                  type="button"
                  onClick={() => setSelectedTypeFilter('ALL')}
                  className={`px-2 py-0.5 rounded-full shrink-0 font-medium transition-colors ${
                    selectedTypeFilter === 'ALL'
                      ? 'bg-neutral-800 text-white dark:bg-neutral-200 dark:text-neutral-900 font-bold shadow-xs'
                      : 'bg-neutral-200/80 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-300 dark:hover:bg-neutral-700 border border-transparent dark:border-neutral-700/60'
                  }`}
                >
                  Wszystkie typy
                </button>
                {availableTypes.slice(0, 6).map(type => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setSelectedTypeFilter(selectedTypeFilter === type ? 'ALL' : type)}
                    className={`px-2 py-0.5 rounded-full shrink-0 truncate max-w-[130px] font-medium transition-colors ${
                      selectedTypeFilter === type
                        ? 'bg-neutral-800 text-white dark:bg-neutral-200 dark:text-neutral-900 font-bold shadow-xs'
                        : 'bg-neutral-200/80 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-300 dark:hover:bg-neutral-700 border border-transparent dark:border-neutral-700/60'
                    }`}
                    title={type}
                  >
                    {type}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Results Summary & "Brak" Option */}
          <div className="overflow-y-auto custom-scrollbar flex-1 divide-y divide-neutral-100 dark:divide-neutral-800/80 bg-white dark:bg-neutral-900">
            {/* Clear / Standalone Option */}
            <div
              onClick={() => handleSelect('')}
              className={`p-2.5 px-3 flex items-center justify-between cursor-pointer hover:bg-neutral-100/80 dark:hover:bg-neutral-800/60 transition-colors ${!selectedDocId ? 'bg-blue-50/80 dark:bg-blue-950/40 font-semibold' : ''}`}
            >
              <div className="flex items-center gap-2.5 text-neutral-600 dark:text-neutral-300">
                <div className="w-6 h-6 rounded bg-neutral-200/70 dark:bg-neutral-800 flex items-center justify-center text-neutral-500 dark:text-neutral-400">
                  <Unlink size={13} />
                </div>
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">{emptyLabel}</span>
                  <span className="text-[10px] text-neutral-400 dark:text-neutral-500">Zadanie nie będzie powiązane z żadnym dokumentem</span>
                </div>
              </div>
              {!selectedDocId && <Check size={15} className="text-blue-600 dark:text-blue-400" />}
            </div>

            {/* Document list */}
            {filteredDocs.length > 0 ? (
              filteredDocs.slice(0, 60).map(doc => {
                const isSelected = String(doc.id) === selectedDocId;
                const rel = getRelationInfo(doc);

                return (
                  <div
                    key={doc.id}
                    onClick={() => handleSelect(doc.id)}
                    className={`p-2.5 px-3 flex items-center justify-between cursor-pointer hover:bg-neutral-100/80 dark:hover:bg-neutral-800/60 transition-colors group ${isSelected ? 'bg-blue-50/80 dark:bg-blue-950/40' : ''}`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 pr-2">
                      <FileText size={16} className={`shrink-0 mt-0.5 ${rel.isChild ? 'text-purple-500 dark:text-purple-400' : 'text-blue-500 dark:text-blue-400'}`} />
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {doc.document_number && (
                            <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700">
                              {doc.document_number}
                            </span>
                          )}
                          {doc.document_type && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-200/80 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-transparent dark:border-neutral-700/60 truncate max-w-[140px]">
                              {doc.document_type}
                            </span>
                          )}
                          {rel.isChild && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-medium border border-purple-200 dark:border-purple-800/80">
                              ↳ Podrzędny{rel.parentDoc?.document_number ? `: ${rel.parentDoc.document_number}` : ''}
                            </span>
                          )}
                          {!rel.isChild && rel.childCount > 0 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-medium border border-blue-200 dark:border-blue-800/80">
                              ★ Nadrzędny ({rel.childCount})
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 mt-1 truncate" title={doc.title}>
                          {doc.title}
                        </span>
                      </div>
                    </div>
                    {isSelected && <Check size={15} className="text-blue-600 dark:text-blue-400 shrink-0" />}
                  </div>
                );
              })
            ) : (
              <div className="p-8 text-center text-neutral-400 dark:text-neutral-500 text-xs">
                Nie znaleziono dokumentów pasujących do frazy &quot;{searchTerm}&quot;
              </div>
            )}
          </div>

          {/* Footer note */}
          <div className="p-2 px-3 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50/90 dark:bg-neutral-900/90 text-[11px] text-neutral-500 dark:text-neutral-400 flex justify-between items-center">
            <span>Dostępnych: {filteredDocs.length} z {availableDocs.length}</span>
            <span className="text-neutral-400 dark:text-neutral-500 text-[10px]">Naciśnij ESC, aby zamknąć</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default DocumentSearchSelect;
