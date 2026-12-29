import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  X, 
  Layers, 
  CheckSquare, 
  Square,
  FolderPlus, 
  Info, 
  Save, 
  ChevronDown, 
  ChevronUp,
  CheckCheck,
  Filter
} from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import { useThemeStore } from '../store/themeStore';

const ProjectGeneratorModal = ({ isOpen, onClose, onSuccess, currentFolderId }) => {
  const { user } = useAuthStore();
  const { theme } = useThemeStore();
  const isDark = theme === 'dark' || (typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));
  const [loading, setLoading] = useState(false);
  const [templates, setTemplates] = useState([]);
  
  // Enabled standards to generate in the project (e.g. ['EN50126', 'EN50716'])
  const [enabledStandards, setEnabledStandards] = useState([]);
  // View tab filter: 'ALL' or specific standard code like 'EN50126', 'EN50716'
  const [viewTab, setViewTab] = useState('ALL');
  
  const [projectName, setProjectName] = useState('');
  const [users, setUsers] = useState([]);
  
  // assignments key: `${templateCode}||${phaseName}||${docName}`
  // val: { template_code, template_label, phase_name, doc_name, type, doc_type, selected, creator_id, verifier_id, approver_id, conditional }
  const [assignments, setAssignments] = useState({});
  
  // Mass assignment defaults
  const [defaultCreator, setDefaultCreator] = useState('');
  const [defaultVerifier, setDefaultVerifier] = useState('');
  const [defaultApprover, setDefaultApprover] = useState('');

  // Collapsed phases state: key -> bool
  const [collapsedPhases, setCollapsedPhases] = useState({});

  useEffect(() => {
    if (isOpen) {
      fetchData();
      setProjectName('');
      setDefaultCreator('');
      setDefaultVerifier('');
      setDefaultApprover('');
      setCollapsedPhases({});
    }
  }, [isOpen]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [tplRes, userRes] = await Promise.all([
        api.get('/documents/generator/templates'),
        api.get('/auth/users?module=documents').catch(() => ({ data: [] }))
      ]);
      const tpls = tplRes.data || [];
      setTemplates(tpls);
      setUsers(userRes.data || []);
      
      // Initialize assignments for ALL standards and documents
      const newAssig = {};
      tpls.forEach(tpl => {
        tpl.phases?.forEach(phase => {
          phase.docs?.forEach(doc => {
            const key = `${tpl.code}||${phase.folder_name}||${doc.name}`;
            newAssig[key] = {
              template_code: tpl.code,
              template_label: tpl.label,
              phase_name: phase.folder_name,
              doc_name: doc.name,
              type: doc.type || 'Specyfikacja',
              doc_type: doc.type || 'Specyfikacja',
              selected: true,
              creator_id: '',
              verifier_id: '',
              approver_id: '',
              conditional: !!doc.conditional
            };
          });
        });
      });
      setAssignments(newAssig);
      // Default to enabling ALL available standards so the user has the complete list of both!
      const allCodes = tpls.map(t => t.code);
      setEnabledStandards(allCodes);
      setViewTab('ALL');
    } catch (e) {
      toast.error('Błąd pobierania danych generatora');
    } finally {
      setLoading(false);
    }
  };

  // Standard toggling and helpers
  const toggleStandardEnabled = (code) => {
    setEnabledStandards(prev => {
      if (prev.includes(code)) {
        if (prev.length === 1) {
          toast.error('Przynajmniej jeden standard musi pozostać aktywny');
          return prev;
        }
        const next = prev.filter(c => c !== code);
        if (viewTab === code) setViewTab('ALL');
        return next;
      } else {
        return [...prev, code];
      }
    });
  };

  const enableBothStandards = () => {
    const allCodes = templates.map(t => t.code);
    setEnabledStandards(allCodes);
    setViewTab('ALL');
  };

  const setOnlyStandard = (code) => {
    setEnabledStandards([code]);
    setViewTab(code);
  };

  const handleDropdownChange = (val) => {
    if (val === 'ALL') {
      enableBothStandards();
    } else if (val) {
      setOnlyStandard(val);
    }
  };

  // Phase collapse toggling
  const toggleCollapsePhase = (phaseKey) => {
    setCollapsedPhases(prev => ({
      ...prev,
      [phaseKey]: !prev[phaseKey]
    }));
  };

  const setAllPhasesCollapsed = (isCollapsed) => {
    const next = {};
    displayedPhases.forEach(p => {
      const k = `${p.templateCode}||${p.folder_name}`;
      next[k] = isCollapsed;
    });
    setCollapsedPhases(next);
  };

  // Mass assignment
  const applyDefaults = () => {
    if (!defaultCreator && !defaultVerifier && !defaultApprover) {
      toast.error('Wybierz przynajmniej jedną osobę (autora, weryfikatora lub zatwierdzającego)');
      return;
    }

    let affectedCount = 0;
    setAssignments(prev => {
      const updated = { ...prev };
      Object.keys(updated).forEach(k => {
        const item = updated[k];
        if (!enabledStandards.includes(item.template_code)) return;
        if (viewTab !== 'ALL' && item.template_code !== viewTab) return;

        if (item.selected) {
          affectedCount++;
          updated[k] = {
            ...item,
            ...(defaultCreator ? { creator_id: defaultCreator } : {}),
            ...(defaultVerifier ? { verifier_id: defaultVerifier } : {}),
            ...(defaultApprover ? { approver_id: defaultApprover } : {})
          };
        }
      });
      return updated;
    });

    toast.success(`Zastosowano przypisanie osób dla ${affectedCount} zaznaczonych dokumentów`);
  };

  // Document assignment update
  const updateAssignment = (key, field, value) => {
    setAssignments(prev => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: value
      }
    }));
  };

  // Toggle selection for a specific phase
  const toggleSelectAllPhase = (phaseName, templateCode, isSelected) => {
    setAssignments(prev => {
      const updated = { ...prev };
      Object.keys(updated).forEach(k => {
        if (updated[k].phase_name === phaseName && (!templateCode || updated[k].template_code === templateCode)) {
          updated[k] = { ...updated[k], selected: isSelected };
        }
      });
      return updated;
    });
  };

  // Toggle selection for an entire standard
  const toggleSelectStandardAll = (standardCode, isSelected) => {
    setAssignments(prev => {
      const updated = { ...prev };
      Object.keys(updated).forEach(k => {
        if (updated[k].template_code === standardCode) {
          updated[k] = { ...updated[k], selected: isSelected };
        }
      });
      return updated;
    });
  };

  // Toggle selection in the current visible view
  const toggleSelectVisible = (isSelected) => {
    setAssignments(prev => {
      const updated = { ...prev };
      Object.keys(updated).forEach(k => {
        const item = updated[k];
        if (!enabledStandards.includes(item.template_code)) return;
        if (viewTab !== 'ALL' && item.template_code !== viewTab) return;
        updated[k] = { ...item, selected: isSelected };
      });
      return updated;
    });
  };

  // Compute displayed phases according to enabled standards and viewTab
  const displayedPhases = useMemo(() => {
    const list = [];
    templates.forEach(tpl => {
      if (enabledStandards.includes(tpl.code)) {
        if (viewTab === 'ALL' || viewTab === tpl.code) {
          tpl.phases?.forEach(phase => {
            list.push({
              ...phase,
              templateCode: tpl.code,
              templateLabel: tpl.label
            });
          });
        }
      }
    });
    return list;
  }, [templates, enabledStandards, viewTab]);

  // Statistics
  const allAssignmentsList = useMemo(() => Object.values(assignments), [assignments]);
  
  const enabledAssignmentsList = useMemo(() => {
    return allAssignmentsList.filter(a => enabledStandards.includes(a.template_code));
  }, [allAssignmentsList, enabledStandards]);

  const visibleAssignmentsList = useMemo(() => {
    return enabledAssignmentsList.filter(a => viewTab === 'ALL' || a.template_code === viewTab);
  }, [enabledAssignmentsList, viewTab]);

  const totalEnabledSelected = enabledAssignmentsList.filter(a => a.selected).length;
  const totalEnabledCount = enabledAssignmentsList.length;

  const visibleSelectedCount = visibleAssignmentsList.filter(a => a.selected).length;
  const visibleTotalCount = visibleAssignmentsList.length;

  const handleGenerate = async () => {
    if (!projectName.trim() && !currentFolderId) {
      toast.error('Podaj nazwę projektu lub wejdź do folderu');
      return;
    }
    
    // Collect all documents selected within enabled standards
    const docsToGenerate = Object.values(assignments)
      .filter(a => enabledStandards.includes(a.template_code) && a.selected)
      .map(a => ({
        phase_name: a.phase_name,
        doc_name: a.doc_name,
        doc_type: a.doc_type || a.type || 'Specyfikacja',
        type: a.doc_type || a.type || 'Specyfikacja',
        creator_id: a.creator_id ? parseInt(a.creator_id, 10) || a.creator_id : null,
        verifier_id: a.verifier_id ? parseInt(a.verifier_id, 10) || a.verifier_id : null,
        approver_id: a.approver_id ? parseInt(a.approver_id, 10) || a.approver_id : null
      }));

    if (docsToGenerate.length === 0) {
      toast.error('Zaznacz przynajmniej jeden dokument do wygenerowania');
      return;
    }

    try {
      setLoading(true);
      await api.post('/documents/generator/generate', {
        project_name: projectName.trim(),
        folder_id: currentFolderId || null,
        documents: docsToGenerate,
        created_by: user?.full_name || user?.username || 'System'
      });
      toast.success(`Struktura wygenerowana pomyślnie (${docsToGenerate.length} dokumentów)!`);
      if (onSuccess) onSuccess();
      onClose();
    } catch (e) {
      toast.error(e.response?.data?.message || 'Błąd generowania');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const areBothEnabled = enabledStandards.length > 1;
  const selectValue = areBothEnabled ? 'ALL' : enabledStandards[0] || '';

  const renderUserOptions = (emptyLabel = '—', bgClass = 'bg-white dark:bg-[#262626]') => (
    <>
      <option value="" className={`${bgClass} text-neutral-900 dark:text-neutral-100`}>
        {emptyLabel}
      </option>
      {users.map(u => (
        <option 
          key={u.id} 
          value={u.id} 
          className={`${bgClass} text-neutral-900 dark:text-neutral-100`}
        >
          {u.full_name || u.username}
        </option>
      ))}
    </>
  );

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" 
      onClick={(e) => { 
        if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) onClose(); 
      }}
    >
      <motion.div 
        onClick={(e) => e.stopPropagation()} 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        style={{ colorScheme: isDark ? 'dark' : 'light' }}
        className="bg-white dark:bg-[#242424] rounded-lg shadow-2xl w-full max-w-5xl flex flex-col max-h-[92vh] overflow-hidden border border-neutral-200 dark:border-neutral-700 [color-scheme:light] dark:[color-scheme:dark]"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#2d2d2d]">
          <h2 className="text-lg font-semibold text-neutral-900 dark:text-white flex items-center gap-2">
            <FolderPlus size={20} className="text-purple-500" /> Kreator Projektu / Generator Dokumentów
          </h2>
          <button 
            onClick={onClose} 
            className="text-neutral-500 hover:text-neutral-900 dark:hover:text-white transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-5">
          {/* Info Banner */}
          <div className="bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-900/30 p-3.5 rounded-lg flex gap-3 text-sm text-neutral-800 dark:text-neutral-200">
            <Info className="text-blue-500 shrink-0 mt-0.5" size={18} />
            <div>
              <p>
                Kreator pozwala na automatyczne wygenerowanie struktury folderów fazowych oraz dokumentów wg standardów <strong>EN 50126</strong> (RAMS system) i <strong>EN 50716</strong> (Oprogramowanie). Możesz wybrać oba standardy jednocześnie, aby mieć pełną listę wszystkich dokumentów bez konieczności przełączania i utraty zmian.
              </p>
            </div>
          </div>

          {/* Project Name and Standard Selection */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Nazwa projektu
              </label>
              <input 
                type="text" 
                value={projectName}
                onChange={e => setProjectName(e.target.value)}
                placeholder={currentFolderId ? "Użyje aktualnego folderu..." : "Np. Modernizacja Trasy X"}
                className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-purple-500 outline-none"
                disabled={!!currentFolderId}
              />
              {currentFolderId && (
                <span className="text-xs text-purple-500 mt-1 block">Zostanie utworzony wewnątrz obecnego katalogu</span>
              )}
            </div>

            <div>
              <label className="block text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Standard / Szablon (Szybki wybór)
              </label>
              <select 
                value={selectValue}
                onChange={e => handleDropdownChange(e.target.value)}
                style={{ colorScheme: isDark ? 'dark' : 'light' }}
                className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-neutral-100 rounded p-2 text-sm focus:border-purple-500 outline-none font-medium [color-scheme:light] dark:[color-scheme:dark]"
              >
                <option value="ALL" className="bg-white dark:bg-[#1e1e1e] text-neutral-900 dark:text-neutral-100">
                  Oba standardy (EN 50126 + EN 50716) — pełna lista obu
                </option>
                {templates.map(t => (
                  <option key={t.code} value={t.code} className="bg-white dark:bg-[#1e1e1e] text-neutral-900 dark:text-neutral-100">
                    {t.code === 'EN50126' ? 'EN 50126 - RAMS (system)' : t.code === 'EN50716' ? 'EN 50716 - oprogramowanie' : t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Interactive Standard Checkboxes & Badges */}
          <div className="bg-neutral-50 dark:bg-neutral-800/40 p-3.5 rounded-lg border border-neutral-200 dark:border-neutral-700/60">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2.5">
              <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider">
                Standardy w projekcie (zaznacz/odznacz standard):
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={enableBothStandards}
                  className={`text-xs font-semibold px-2.5 py-1 rounded transition-colors ${
                    areBothEnabled 
                      ? 'bg-purple-600 text-white shadow-xs' 
                      : 'bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-300 dark:hover:bg-neutral-600'
                  }`}
                >
                  Oba standardy
                </button>
                <button
                  type="button"
                  onClick={() => setOnlyStandard('EN50126')}
                  className={`text-xs font-semibold px-2.5 py-1 rounded transition-colors ${
                    !areBothEnabled && enabledStandards.includes('EN50126')
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-300 dark:hover:bg-neutral-600'
                  }`}
                >
                  Tylko EN 50126
                </button>
                <button
                  type="button"
                  onClick={() => setOnlyStandard('EN50716')}
                  className={`text-xs font-semibold px-2.5 py-1 rounded transition-colors ${
                    !areBothEnabled && enabledStandards.includes('EN50716')
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-300 dark:hover:bg-neutral-600'
                  }`}
                >
                  Tylko EN 50716
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {templates.map(t => {
                const isEnabled = enabledStandards.includes(t.code);
                const isEn50126 = t.code === 'EN50126';
                const standardDocs = allAssignmentsList.filter(a => a.template_code === t.code);
                const selCount = standardDocs.filter(a => a.selected).length;
                const totCount = standardDocs.length;

                return (
                  <div
                    key={t.code}
                    onClick={() => toggleStandardEnabled(t.code)}
                    className={`cursor-pointer flex items-center justify-between p-2.5 rounded-lg border transition-all ${
                      isEnabled
                        ? isEn50126
                          ? 'bg-emerald-50/80 dark:bg-emerald-950/25 border-emerald-300 dark:border-emerald-700/70 text-emerald-900 dark:text-emerald-200 shadow-xs'
                          : 'bg-indigo-50/80 dark:bg-indigo-950/25 border-indigo-300 dark:border-indigo-700/70 text-indigo-900 dark:text-indigo-200 shadow-xs'
                        : 'bg-neutral-100/70 dark:bg-neutral-800/20 border-neutral-300 dark:border-neutral-700 text-neutral-400 dark:text-neutral-500 opacity-60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <input 
                        type="checkbox" 
                        checked={isEnabled} 
                        onChange={() => {}} // handled by parent onClick
                        className={`w-4 h-4 rounded ${isEn50126 ? 'text-emerald-600' : 'text-indigo-600'} pointer-events-none`}
                      />
                      <div>
                        <span className="font-semibold text-sm block">
                          {t.label}
                        </span>
                        <span className="text-[11px] opacity-80">
                          {t.phases?.length || 0} faz, {totCount} pozycji
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs px-2 py-0.5 rounded-full font-bold bg-white/80 dark:bg-black/40 border border-neutral-200 dark:border-neutral-700">
                        {selCount}/{totCount} dok.
                      </span>
                      {isEnabled && (
                        <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                          <button
                            type="button"
                            title="Zaznacz wszystkie w tym standardzie"
                            onClick={() => toggleSelectStandardAll(t.code, true)}
                            className="text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-200 transition-colors"
                          >
                            Wszystkie
                          </button>
                          <button
                            type="button"
                            title="Odznacz wszystkie w tym standardzie"
                            onClick={() => toggleSelectStandardAll(t.code, false)}
                            className="text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-200 transition-colors"
                          >
                            Żadne
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mass User Assignment */}
          <div className="bg-neutral-100/50 dark:bg-neutral-800/30 p-4 rounded-lg border border-neutral-200 dark:border-neutral-700/50">
            <h4 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2.5">
              Masowe przypisywanie osób do zaznaczonych dokumentów
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Autor</label>
                <select 
                  value={defaultCreator} 
                  onChange={e => setDefaultCreator(e.target.value)} 
                  style={{ colorScheme: isDark ? 'dark' : 'light' }}
                  className="w-full bg-white dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-neutral-100 rounded px-2 py-1.5 text-xs outline-none focus:border-purple-500 [color-scheme:light] dark:[color-scheme:dark]"
                >
                  {renderUserOptions('— brak zmian —', 'bg-white dark:bg-[#1e1e1e]')}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Weryfikator</label>
                <select 
                  value={defaultVerifier} 
                  onChange={e => setDefaultVerifier(e.target.value)} 
                  style={{ colorScheme: isDark ? 'dark' : 'light' }}
                  className="w-full bg-white dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-neutral-100 rounded px-2 py-1.5 text-xs outline-none focus:border-purple-500 [color-scheme:light] dark:[color-scheme:dark]"
                >
                  {renderUserOptions('— brak zmian —', 'bg-white dark:bg-[#1e1e1e]')}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Zatwierdzający</label>
                <select 
                  value={defaultApprover} 
                  onChange={e => setDefaultApprover(e.target.value)} 
                  style={{ colorScheme: isDark ? 'dark' : 'light' }}
                  className="w-full bg-white dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-neutral-100 rounded px-2 py-1.5 text-xs outline-none focus:border-purple-500 [color-scheme:light] dark:[color-scheme:dark]"
                >
                  {renderUserOptions('— brak zmian —', 'bg-white dark:bg-[#1e1e1e]')}
                </select>
              </div>
              <button 
                type="button"
                onClick={applyDefaults} 
                className="bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-800 dark:text-white px-3 py-1.5 rounded text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 h-[34px]"
              >
                <CheckCheck size={14} />
                Zastosuj do zaznaczonych
              </button>
            </div>
          </div>

          {/* View Filter Tabs & Summary Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-neutral-200 dark:border-neutral-700">
            {/* View tabs */}
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mr-1">
                Widok listy:
              </span>
              <button
                type="button"
                onClick={() => setViewTab('ALL')}
                className={`px-3 py-1 rounded text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                  viewTab === 'ALL'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-300 dark:hover:bg-neutral-700'
                }`}
              >
                <Layers size={13} />
                Pełna lista obu ({totalEnabledSelected}/{totalEnabledCount})
              </button>
              {templates.filter(t => enabledStandards.includes(t.code)).map(t => {
                const isEn50126 = t.code === 'EN50126';
                const sDocs = allAssignmentsList.filter(a => a.template_code === t.code);
                const sSel = sDocs.filter(a => a.selected).length;
                const sTot = sDocs.length;
                return (
                  <button
                    key={t.code}
                    type="button"
                    onClick={() => setViewTab(t.code)}
                    className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                      viewTab === t.code
                        ? isEn50126 ? 'bg-emerald-600 text-white shadow-xs' : 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-300 dark:hover:bg-neutral-700'
                    }`}
                  >
                    {isEn50126 ? 'EN 50126' : 'EN 50716'} ({sSel}/{sTot})
                  </button>
                );
              })}
            </div>

            {/* Selection actions & Collapse all */}
            <div className="flex items-center gap-2 self-end sm:self-auto">
              <button 
                type="button"
                onClick={() => setAllPhasesCollapsed(false)} 
                className="text-xs text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200"
              >
                Rozwiń fazy
              </button>
              <span className="text-neutral-300 dark:text-neutral-600">|</span>
              <button 
                type="button"
                onClick={() => setAllPhasesCollapsed(true)} 
                className="text-xs text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200"
              >
                Zwiń fazy
              </button>
              <span className="text-neutral-300 dark:text-neutral-600">|</span>
              <button 
                type="button"
                onClick={() => toggleSelectVisible(true)} 
                className="text-xs font-semibold text-purple-600 hover:text-purple-700 dark:text-purple-400 dark:hover:text-purple-300"
              >
                Zaznacz widoczne
              </button>
              <span className="text-neutral-300 dark:text-neutral-600">|</span>
              <button 
                type="button"
                onClick={() => toggleSelectVisible(false)} 
                className="text-xs font-semibold text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200"
              >
                Odznacz widoczne
              </button>
            </div>
          </div>

          {/* Phase and Document List */}
          <div className="space-y-3.5">
            {displayedPhases.map(phase => {
              const phaseKey = `${phase.templateCode}||${phase.folder_name}`;
              const isCollapsed = !!collapsedPhases[phaseKey];
              const isEn50126 = phase.templateCode === 'EN50126';

              const phaseDocKeys = phase.docs.map(d => `${phase.templateCode}||${phase.folder_name}||${d.name}`);
              const phaseSelectedCount = phaseDocKeys.filter(k => assignments[k]?.selected).length;
              const phaseTotalCount = phaseDocKeys.length;
              const isAllChecked = phaseSelectedCount === phaseTotalCount && phaseTotalCount > 0;

              return (
                <div 
                  key={phaseKey} 
                  className="border border-neutral-200 dark:border-neutral-700 rounded-lg overflow-hidden bg-white dark:bg-[#1e1e1e] shadow-xs"
                >
                  {/* Phase Header */}
                  <div 
                    onClick={() => toggleCollapsePhase(phaseKey)}
                    className="bg-neutral-50 hover:bg-neutral-100/70 dark:bg-[#2d2d2d] dark:hover:bg-[#333333] px-4 py-2.5 border-b border-neutral-200 dark:border-neutral-700 flex items-center justify-between cursor-pointer transition-colors select-none"
                  >
                    <div className="flex items-center gap-2.5">
                      <input 
                        type="checkbox" 
                        checked={isAllChecked} 
                        onClick={e => e.stopPropagation()}
                        onChange={e => toggleSelectAllPhase(phase.folder_name, phase.templateCode, e.target.checked)} 
                        className={`w-4 h-4 rounded ${isEn50126 ? 'text-emerald-600' : 'text-indigo-600'} cursor-pointer`}
                      />
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        isEn50126 
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800' 
                          : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-800'
                      }`}>
                        {isEn50126 ? 'EN 50126' : 'EN 50716'}
                      </span>
                      <span className="font-semibold text-sm text-neutral-800 dark:text-neutral-200">
                        {phase.folder_name}
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 bg-neutral-200 dark:bg-neutral-700/60 px-2 py-0.5 rounded">
                        {phaseSelectedCount}/{phaseTotalCount} dok.
                      </span>
                      {isCollapsed ? (
                        <ChevronDown size={17} className="text-neutral-400" />
                      ) : (
                        <ChevronUp size={17} className="text-neutral-400" />
                      )}
                    </div>
                  </div>

                  {/* Phase Documents Table */}
                  {!isCollapsed && (
                    <div className="divide-y divide-neutral-100 dark:divide-neutral-800/50">
                      <div className="grid grid-cols-[30px_1fr_125px_125px_125px] gap-3 px-4 py-1.5 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider bg-neutral-50/50 dark:bg-neutral-800/20">
                        <div></div>
                        <div>Dokument</div>
                        <div>Autor</div>
                        <div>Weryfikator</div>
                        <div>Zatwierdzający</div>
                      </div>

                      {phase.docs.map(doc => {
                        const k = `${phase.templateCode}||${phase.folder_name}||${doc.name}`;
                        const a = assignments[k];
                        if (!a) return null;

                        return (
                          <div 
                            key={k} 
                            className={`grid grid-cols-[30px_1fr_125px_125px_125px] gap-3 px-4 py-2 items-center text-sm transition-colors ${
                              a.selected 
                                ? 'hover:bg-neutral-50 dark:hover:bg-neutral-800/40' 
                                : 'opacity-40 hover:opacity-70 bg-neutral-50/40 dark:bg-neutral-900/30'
                            }`}
                          >
                            <input 
                              type="checkbox" 
                              checked={a.selected} 
                              onChange={e => updateAssignment(k, 'selected', e.target.checked)} 
                              className={`w-4 h-4 rounded ${isEn50126 ? 'text-emerald-600' : 'text-indigo-600'} cursor-pointer`}
                            />

                            <div className="text-neutral-700 dark:text-neutral-300 font-medium text-xs sm:text-sm">
                              {doc.name}
                              {doc.conditional && (
                                <span className="ml-1.5 text-[10px] text-amber-600 dark:text-amber-400 font-normal">
                                  (jeśli dotyczy)
                                </span>
                              )}
                              <span className="ml-2 text-[10px] text-neutral-400 font-normal hidden lg:inline">
                                [{doc.type || 'Specyfikacja'}]
                              </span>
                            </div>

                            <select 
                              disabled={!a.selected} 
                              value={a.creator_id || ''} 
                              onChange={e => updateAssignment(k, 'creator_id', e.target.value)} 
                              style={{ colorScheme: isDark ? 'dark' : 'light' }}
                              className="w-full bg-white dark:bg-[#262626] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-neutral-100 rounded px-1.5 py-1 text-xs outline-none focus:border-purple-500 disabled:bg-neutral-100 disabled:dark:bg-neutral-800/40 disabled:text-neutral-400 disabled:dark:text-neutral-600 disabled:border-neutral-200 disabled:dark:border-neutral-700/60 [color-scheme:light] dark:[color-scheme:dark]"
                            >
                              {renderUserOptions('—', 'bg-white dark:bg-[#262626]')}
                            </select>

                            <select 
                              disabled={!a.selected} 
                              value={a.verifier_id || ''} 
                              onChange={e => updateAssignment(k, 'verifier_id', e.target.value)} 
                              style={{ colorScheme: isDark ? 'dark' : 'light' }}
                              className="w-full bg-white dark:bg-[#262626] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-neutral-100 rounded px-1.5 py-1 text-xs outline-none focus:border-purple-500 disabled:bg-neutral-100 disabled:dark:bg-neutral-800/40 disabled:text-neutral-400 disabled:dark:text-neutral-600 disabled:border-neutral-200 disabled:dark:border-neutral-700/60 [color-scheme:light] dark:[color-scheme:dark]"
                            >
                              {renderUserOptions('—', 'bg-white dark:bg-[#262626]')}
                            </select>

                            <select 
                              disabled={!a.selected} 
                              value={a.approver_id || ''} 
                              onChange={e => updateAssignment(k, 'approver_id', e.target.value)} 
                              style={{ colorScheme: isDark ? 'dark' : 'light' }}
                              className="w-full bg-white dark:bg-[#262626] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-neutral-100 rounded px-1.5 py-1 text-xs outline-none focus:border-purple-500 disabled:bg-neutral-100 disabled:dark:bg-neutral-800/40 disabled:text-neutral-400 disabled:dark:text-neutral-600 disabled:border-neutral-200 disabled:dark:border-neutral-700/60 [color-scheme:light] dark:[color-scheme:dark]"
                            >
                              {renderUserOptions('—', 'bg-white dark:bg-[#262626]')}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="border-t border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#2d2d2d] px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400">
            Do wygenerowania: <strong className="text-purple-600 dark:text-purple-400 font-bold">{totalEnabledSelected}</strong> z {totalEnabledCount} dokumentów
            {areBothEnabled && (
              <span className="hidden md:inline ml-2 text-xs text-neutral-500">
                (EN 50126: {allAssignmentsList.filter(a => a.template_code === 'EN50126' && a.selected).length}/{allAssignmentsList.filter(a => a.template_code === 'EN50126').length}, EN 50716: {allAssignmentsList.filter(a => a.template_code === 'EN50716' && a.selected).length}/{allAssignmentsList.filter(a => a.template_code === 'EN50716').length})
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
            <button 
              type="button"
              onClick={onClose} 
              className="px-4 py-2 text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition-colors"
            >
              Anuluj
            </button>
            <button 
              type="button"
              disabled={loading || totalEnabledSelected === 0} 
              onClick={handleGenerate} 
              className="bg-purple-600 hover:bg-purple-500 disabled:bg-purple-600/50 disabled:cursor-not-allowed text-white px-6 py-2 rounded font-semibold flex items-center gap-2 transition-colors shadow-sm"
            >
              {loading ? (
                <span className="animate-spin rounded-full border-2 border-white border-t-transparent w-4 h-4"></span>
              ) : (
                <Save size={16} />
              )}
              Wygeneruj dokumenty ({totalEnabledSelected})
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default ProjectGeneratorModal;
