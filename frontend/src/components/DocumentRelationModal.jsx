import React, { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Search, FileText, Plus, Check, Layers, Link as LinkIcon, Unlink, CheckCircle2, ChevronRight, FolderTree } from 'lucide-react';

/**
 * DocumentRelationModal
 * Handles searching, filtering, and connecting documents with Parent-Child awareness:
 * - mode === 'parent': Select a parent document (or detach/set as standalone)
 * - mode === 'child': Link one or more child documents
 * - mode === 'gantt': Link an ISO document to a Gantt task
 */
const DocumentRelationModal = ({
  isOpen,
  onClose,
  mode = 'child', // 'parent' | 'child' | 'gantt'
  currentDoc,
  allDocs = [],
  alreadyLinkedChildIds = [],
  alreadyLinkedParentIds = [],
  currentParentId = null,
  onSelectParent,
  onLinkParent,
  onLinkChild,
  title,
  subtitle,
  zIndex = 'z-[250]'
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedType, setSelectedType] = useState('ALL');
  const [relationFilter, setRelationFilter] = useState('ALL'); // 'ALL' | 'PARENTS' | 'CHILDREN'
  const [linkedInSession, setLinkedInSession] = useState(new Set());
  const inputRef = useRef(null);

  const isGanttMode = mode === 'gantt';
  const isParentMode = mode === 'parent' || isGanttMode;

  useEffect(() => {
    if (isOpen) {
      setSearchTerm('');
      setSelectedType('ALL');
      setRelationFilter('ALL');
      setLinkedInSession(new Set());
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [isOpen, mode]);

  // Bez sztucznych restrykcji: wykluczamy tylko dokument z samego siebie
  const excludeIds = useMemo(() => {
    const s = new Set();
    if (!isGanttMode && currentDoc?.id) s.add(String(currentDoc.id));
    return s;
  }, [currentDoc, isGanttMode]);

  // Extract unique document types for filter pills
  const types = useMemo(() => {
    const set = new Set();
    allDocs.forEach(d => {
      if (d.document_type) set.add(d.document_type);
    });
    return Array.from(set).sort();
  }, [allDocs]);

  // Helper to determine parent/child relation
  const getRelationInfo = (doc) => {
    const isChild = !!(doc.parent_document_id || doc.parent);
    const parentDoc = isChild ? (doc.parent || allDocs.find(d => String(d.id) === String(doc.parent_document_id))) : null;
    const isParent = !isChild && ((doc.children && doc.children.length > 0) || !doc.parent_document_id);
    const childCount = doc.children ? doc.children.length : allDocs.filter(d => String(d.parent_document_id) === String(doc.id)).length;
    return { isChild, parentDoc, isParent, childCount };
  };

  // Filtered documents list
  const filteredDocs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return allDocs.filter(d => {
      if (excludeIds.has(String(d.id))) return false;
      
      const { isChild, parentDoc } = getRelationInfo(d);

      // Filter by relation
      if (relationFilter === 'PARENTS' && isChild) return false;
      if (relationFilter === 'CHILDREN' && !isChild) return false;

      // Filter by document type
      if (selectedType !== 'ALL' && d.document_type !== selectedType) return false;

      if (!q) return true;
      const num = (d.document_number || '').toLowerCase();
      const titleText = (d.title || '').toLowerCase();
      const scope = (d.project_scope || '').toLowerCase();
      const type = (d.document_type || '').toLowerCase();
      const parentNum = (parentDoc?.document_number || '').toLowerCase();
      const parentTitle = (parentDoc?.title || '').toLowerCase();

      return num.includes(q) || titleText.includes(q) || scope.includes(q) || type.includes(q) || parentNum.includes(q) || parentTitle.includes(q);
    });
  }, [allDocs, excludeIds, selectedType, relationFilter, searchTerm]);

  const handleSelectParentClick = (doc) => {
    if (onSelectParent) {
      onSelectParent(doc);
    }
    onClose();
  };

  const handleClearParentClick = () => {
    if (onSelectParent) {
      onSelectParent(null);
    }
    onClose();
  };

  const handleLinkParentClick = async (doc) => {
    if (linkedInSession.has(doc.id)) return;
    if (onLinkParent) {
      await onLinkParent(doc);
    } else if (onSelectParent) {
      await onSelectParent(doc);
      onClose();
      return;
    }
    setLinkedInSession(prev => new Set([...prev, doc.id]));
  };

  const handleLinkChildClick = async (doc) => {
    if (linkedInSession.has(doc.id)) return;
    if (onLinkChild) {
      await onLinkChild(doc);
    }
    setLinkedInSession(prev => new Set([...prev, doc.id]));
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div
        className={`fixed inset-0 ${zIndex} flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs`}
        onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      >
        <motion.div
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.96, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 8 }}
          transition={{ duration: 0.15 }}
          className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-700 w-full max-w-2xl flex flex-col max-h-[85vh] overflow-hidden"
        >
          {/* Header */}
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-700/80 flex items-center justify-between bg-neutral-50 dark:bg-neutral-900/60">
            <div className="flex items-center gap-3">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                isParentMode 
                  ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400' 
                  : 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400'
              }`}>
                {isParentMode ? <LinkIcon size={19} /> : <Layers size={19} />}
              </div>
              <div>
                <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                  {title || (isGanttMode ? 'Połącz Dokument ISO z Zadaniem' : (isParentMode ? 'Dołącz Dokumenty Nadrzędne' : 'Dołącz Dokumenty Podrzędne'))}
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {subtitle || (
                    isGanttMode ? (
                      <>Dla zadania: <span className="font-semibold text-neutral-700 dark:text-neutral-300">{currentDoc?.title || currentDoc?.text || 'Bieżące'}</span></>
                    ) : isParentMode ? (
                      <>Dla dokumentu: <span className="font-semibold text-neutral-700 dark:text-neutral-300">{currentDoc?.document_number || currentDoc?.title || 'Bieżący'}</span></>
                    ) : (
                      <>Dokument nadrzędny: <span className="font-semibold text-neutral-700 dark:text-neutral-300">{currentDoc?.document_number || currentDoc?.title || 'Bieżący'}</span></>
                    )
                  )}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-neutral-400 hover:text-neutral-700 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-700/60 transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Quick Clear for Parent / Gantt Mode */}
          {isParentMode && currentParentId && (
            <div className="px-4 py-2.5 bg-amber-50/70 dark:bg-amber-950/20 border-b border-amber-200/60 dark:border-amber-900/40 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
                <span className="font-medium">
                  {isGanttMode ? 'To zadanie ma obecnie przypisany dokument ISO.' : 'Ten dokument ma obecnie przypisany dokument nadrzędny.'}
                </span>
              </div>
              <button
                type="button"
                onClick={handleClearParentClick}
                className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-900/40 dark:hover:bg-amber-900/60 text-amber-900 dark:text-amber-200 flex items-center gap-1.5 transition-colors"
              >
                <Unlink size={13} />
                {isGanttMode ? 'Odłącz dokument od zadania' : 'Odłącz (Ustaw jako samodzielny)'}
              </button>
            </div>
          )}

          {/* Search bar & Filter pills */}
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-2.5">
            <div className="relative">
              <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                ref={inputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={isGanttMode ? "Szukaj po numerze (np. P-01), tytule lub nadrzędnym..." : (isParentMode ? "Szukaj dokumentu nadrzędnego po numerze, tytule..." : "Wyszukaj dokumenty do dołączenia...")}
                className="w-full pl-10 pr-9 py-2.5 bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs text-neutral-900 dark:text-white placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium transition-colors"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Quick Relation Filters: Wszystkie, Nadrzędne, Podrzędne */}
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-neutral-400 text-[10px] uppercase font-bold shrink-0">Relacja:</span>
              <button
                type="button"
                onClick={() => setRelationFilter('ALL')}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                  relationFilter === 'ALL'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                }`}
              >
                Wszystkie ({allDocs.length})
              </button>
              <button
                type="button"
                onClick={() => setRelationFilter(relationFilter === 'PARENTS' ? 'ALL' : 'PARENTS')}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors flex items-center gap-1 ${
                  relationFilter === 'PARENTS'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                }`}
              >
                ★ Nadrzędne (Główne)
              </button>
              <button
                type="button"
                onClick={() => setRelationFilter(relationFilter === 'CHILDREN' ? 'ALL' : 'CHILDREN')}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors flex items-center gap-1 ${
                  relationFilter === 'CHILDREN'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                }`}
              >
                ↳ Podrzędne
              </button>
            </div>

            {/* Quick Type Filter Pills */}
            {types.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs custom-scrollbar">
                <span className="text-neutral-400 text-[10px] uppercase font-bold shrink-0">Typ:</span>
                <button
                  type="button"
                  onClick={() => setSelectedType('ALL')}
                  className={`px-2.5 py-0.5 rounded-full shrink-0 text-[11px] font-medium transition-colors ${
                    selectedType === 'ALL'
                      ? 'bg-neutral-800 text-white dark:bg-neutral-200 dark:text-neutral-900 font-bold'
                      : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                  }`}
                >
                  Wszystkie typy
                </button>
                {types.map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setSelectedType(selectedType === t ? 'ALL' : t)}
                    className={`px-2.5 py-0.5 rounded-full shrink-0 truncate max-w-[150px] text-[11px] font-medium transition-colors ${
                      selectedType === t
                        ? 'bg-neutral-800 text-white dark:bg-neutral-200 dark:text-neutral-900 font-bold'
                        : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                    }`}
                    title={t}
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Document list */}
          <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800/80 custom-scrollbar p-3 space-y-1.5">
            {/* If in parent mode and no parent is set yet, also show option to choose standalone */}
            {isParentMode && !currentParentId && (
              <div
                onClick={handleClearParentClick}
                className="p-3 rounded-xl flex items-center justify-between border border-dashed border-neutral-300 dark:border-neutral-700 hover:border-neutral-400 dark:hover:border-neutral-500 cursor-pointer bg-neutral-50/50 dark:bg-neutral-900/30 hover:bg-neutral-100/60 dark:hover:bg-neutral-800 transition-colors mb-2"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-neutral-200/70 dark:bg-neutral-700/60 text-neutral-500 flex items-center justify-center shrink-0">
                    <Unlink size={16} />
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                      {isGanttMode ? 'Brak (Zadanie bez powiązanego dokumentu ISO)' : 'Brak (Dokument samodzielny)'}
                    </span>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      {isGanttMode ? 'Zadanie nie będzie powiązane z żadnym dokumentem ISO' : 'Dokument nie posiada relacji nadrzędnej'}
                    </p>
                  </div>
                </div>
                <span className="text-xs text-neutral-500 font-medium">Ustaw jako brak</span>
              </div>
            )}

            {filteredDocs.length > 0 ? (
              filteredDocs.slice(0, 80).map(doc => {
                const isLinked = isGanttMode 
                  ? String(doc.id) === String(currentParentId)
                  : isParentMode
                  ? (alreadyLinkedParentIds.map(String).includes(String(doc.id)) || linkedInSession.has(doc.id) || (currentParentId && String(currentParentId) === String(doc.id)))
                  : (alreadyLinkedChildIds.map(String).includes(String(doc.id)) || linkedInSession.has(doc.id));
                const rel = getRelationInfo(doc);

                return (
                  <div
                    key={doc.id}
                    onClick={() => {
                      if (isGanttMode) {
                        handleSelectParentClick(doc);
                      }
                    }}
                    className={`p-3 rounded-xl flex items-center justify-between gap-3 border transition-colors ${
                      isGanttMode ? 'cursor-pointer hover:border-blue-400 dark:hover:border-blue-600' : ''
                    } ${
                      isLinked
                        ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800/60'
                        : 'bg-white dark:bg-neutral-800/80 border-neutral-200 dark:border-neutral-700/60 hover:bg-neutral-50/80 dark:hover:bg-neutral-700/60'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        isLinked
                          ? 'bg-emerald-500 text-white'
                          : rel.isChild
                          ? 'bg-purple-100 dark:bg-purple-900/40 text-purple-600'
                          : 'bg-blue-100 dark:bg-blue-900/40 text-blue-600'
                      }`}>
                        <FileText size={17} />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {doc.document_number && (
                            <span className="font-mono text-xs font-bold px-1.5 py-0.2 rounded bg-neutral-100 dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700">
                              {doc.document_number}
                            </span>
                          )}
                          {doc.document_type && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 truncate max-w-[140px]">
                              {doc.document_type}
                            </span>
                          )}
                          {rel.isChild && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 font-medium border border-purple-200 dark:border-purple-800/60">
                              ↳ Podrzędny{rel.parentDoc?.document_number ? `: ${rel.parentDoc.document_number}` : ''}
                            </span>
                          )}
                          {!rel.isChild && rel.childCount > 0 && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium border border-blue-200 dark:border-blue-800/60">
                              ★ Nadrzędny ({rel.childCount})
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-semibold text-neutral-900 dark:text-white mt-1 truncate" title={doc.title}>
                          {doc.title}
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {isGanttMode ? (
                        isLinked ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                            <Check size={14} /> Wybrany
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 group-hover:underline">
                            Wybierz &rarr;
                          </span>
                        )
                      ) : (
                        isLinked ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                            <Check size={14} /> Dołączono
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isParentMode) {
                                handleLinkParentClick(doc);
                              } else {
                                handleLinkChildClick(doc);
                              }
                            }}
                            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-xs"
                          >
                            <Plus size={14} /> Połącz
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="py-12 text-center text-neutral-400 dark:text-neutral-500">
                <FileText size={32} className="mx-auto mb-2 opacity-40" />
                <p className="text-sm font-medium">Nie znaleziono pasujących dokumentów</p>
                <p className="text-xs mt-1">Zmień frazę wyszukiwania lub filtr relacji / typu</p>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="p-3.5 border-t border-neutral-200 dark:border-neutral-700/80 bg-neutral-50 dark:bg-neutral-900/60 flex items-center justify-between text-xs text-neutral-500">
            <span>
              Znaleziono: <strong className="text-neutral-800 dark:text-neutral-200">{filteredDocs.length}</strong> {filteredDocs.length === 1 ? 'dokument' : 'dokumentów'}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-800 dark:text-neutral-100 font-bold rounded-xl transition-colors"
            >
              {isGanttMode ? 'Anuluj' : 'Gotowe'}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default DocumentRelationModal;
