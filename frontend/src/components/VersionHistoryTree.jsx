import React, { useState, useMemo } from 'react';

import useAuthStore from '../store/authStore';
import { ChevronDown, ChevronRight, Edit2, Eye, Download, CheckCircle2, Archive, AlertCircle, RefreshCw, XCircle, Trash2, ArrowUpDown, ArrowRight, Minus, Plus } from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion';
import GlobalDeleteConfirmationModal from './GlobalDeleteConfirmationModal';

const getDocStatusBadge = (status) => {
  const s = (status || 'SZKIC').toUpperCase();
  if (s === 'ZATWIERDZONY') {
    return { label: 'Zatwierdzony', color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400' };
  }
  if (s === 'ZWERYFIKOWANY') {
    return { label: 'Zweryfikowany', color: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400' };
  }
  if (s.includes('WERYFIKACJ')) {
    return { label: 'Do Weryfikacji', color: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400' };
  }
  if (s === 'ODRZUCONY') {
    return { label: 'Odrzucony', color: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400' };
  }
  if (s === 'ARCHIWUM') {
    return { label: 'Archiwum', color: 'bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-400' };
  }
  return { label: 'Szkic', color: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400' };
};

const EditVersionModal = ({ isOpen, onClose, version, docId, onUpdate }) => {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    version_string: version?.version_string || '',
    changelog: version?.changelog || ''
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.put(`/documents/${docId}/versions/${version.id}`, formData);
      toast.success('Zaktualizowano wersję');
      onUpdate();
      onClose();
    } catch (error) {
      console.error(error);
      toast.error('Błąd podczas edycji wersji');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {(isOpen && version) && (
      <motion.div 
        key="version-history-tree-modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" 
        onClick={(e) => { if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) onClose(); }}
      >
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }} 
          animate={{ opacity: 1, scale: 1 }} 
          exit={{ opacity: 0, scale: 0.95 }} 
          className="bg-white dark:bg-[#242424] rounded-lg shadow-2xl p-6 w-full max-w-md border border-neutral-200 dark:border-neutral-700"
        >
          <h3 className="text-lg font-semibold text-neutral-900 dark:text-white mb-4">Edytuj parametry wersji</h3>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-neutral-500 mb-1">Numer Wersji</label>
              <input
                type="text"
                value={formData.version_string}
                onChange={(e) => setFormData({ ...formData, version_string: e.target.value })}
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-[#1a1a1a] border border-neutral-300 dark:border-neutral-700 rounded text-sm text-neutral-900 dark:text-white focus:border-blue-500 outline-none transition-colors"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-500 mb-1">Changelog (Opis zmian)</label>
              <textarea
                value={formData.changelog}
                onChange={(e) => setFormData({ ...formData, changelog: e.target.value })}
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-[#1a1a1a] border border-neutral-300 dark:border-neutral-700 rounded text-sm text-neutral-900 dark:text-white focus:border-blue-500 outline-none transition-colors h-24 resize-none"
                placeholder="Co zmieniło się w tej wersji..."
              />
            </div>

            <div className="flex justify-end gap-2 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white font-medium"
              >
                Anuluj
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded transition-colors disabled:opacity-50"
              >
                {loading ? 'Zapisywanie...' : 'Zapisz'}
              </button>
            </div>
          </form>
        </motion.div>
      </motion.div>
      )}
    </AnimatePresence>
  );
};

const parseVerNum = (vStr) => {
  const m = String(vStr || '').trim().match(/^v?(\d{1,3})$/i);
  return m ? parseInt(m[1], 10) : null;
};
const formatVer = (num) => `v${String(Math.max(0, num)).padStart(2, '0')}`;

const RenumberVersionModal = ({ isOpen, onClose, group, groups, docId, onUpdate }) => {
  const fromVersion = group?.fromVersion || '';
  const fromNum = parseVerNum(fromVersion);
  const [targetNum, setTargetNum] = useState(fromNum !== null ? Math.max(0, fromNum - 1) : 1);
  const [loading, setLoading] = useState(false);

  const targetVersion = formatVer(Number.isFinite(targetNum) ? targetNum : 0);
  const existingTarget = groups.find(g => g.fromVersion.toLowerCase() === targetVersion.toLowerCase() && g.fromVersion !== fromVersion);
  const isSame = fromVersion.toLowerCase() === targetVersion.toLowerCase();

  // Podgląd: scalona lista plików posortowana wg daty wgrania (najnowsze na górze)
  const previewFiles = useMemo(() => {
    const own = (group?.files || []).map(f => ({ ...f, __moved: true }));
    const other = (existingTarget?.files || []).map(f => ({ ...f, __moved: false }));
    return [...own, ...other].sort((a, b) => {
      const d = new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      return d !== 0 ? d : (b.id || 0) - (a.id || 0);
    });
  }, [group, existingTarget]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSame) return;
    setLoading(true);
    try {
      const res = await api.post(`/documents/${docId}/versions/renumber`, {
        from_version: fromVersion,
        to_version: targetVersion
      });
      toast.success(res.data?.message || `Przeniesiono do ${targetVersion}`);
      onUpdate();
      onClose();
    } catch (error) {
      console.error(error);
      toast.error(error.response?.data?.message || 'Błąd podczas zmiany numeru wersji');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {(isOpen && group) && (
        <motion.div
          key="renumber-version-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          onClick={(e) => { if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) onClose(); }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="bg-white dark:bg-[#242424] rounded-lg shadow-2xl p-6 w-full max-w-lg border border-neutral-200 dark:border-neutral-700"
          >
            <h3 className="text-lg font-semibold text-neutral-900 dark:text-white mb-1 flex items-center gap-2">
              <ArrowUpDown size={18} className="text-purple-500" /> Zmień numer wersji
            </h3>
            <p className="text-xs text-neutral-500 mb-4">
              Wszystkie pliki ({group.files.length}) z wersji <span className="font-semibold">{fromVersion || '(brak)'}</span> zostaną przeniesione do wybranej wersji.
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="px-3 py-2 rounded bg-neutral-100 dark:bg-neutral-800 text-sm font-mono text-neutral-700 dark:text-neutral-300">
                  {fromVersion || '—'}
                </div>
                <ArrowRight size={16} className="text-neutral-400" />
                <div className="flex items-center border border-neutral-300 dark:border-neutral-700 rounded overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setTargetNum(n => Math.max(0, (n || 0) - 1))}
                    className="px-3 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
                    title="Obniż wersję"
                  >
                    <Minus size={14} />
                  </button>
                  <div className="flex items-center px-2 bg-neutral-50 dark:bg-[#1a1a1a]">
                    <span className="text-sm font-mono text-neutral-500">v</span>
                    <input
                      type="number"
                      min={0}
                      max={999}
                      value={Number.isFinite(targetNum) ? targetNum : ''}
                      onChange={(e) => setTargetNum(e.target.value === '' ? NaN : Math.max(0, parseInt(e.target.value, 10)))}
                      className="w-14 py-2 bg-transparent text-sm font-mono text-neutral-900 dark:text-white outline-none text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setTargetNum(n => Math.min(999, (n || 0) + 1))}
                    className="px-3 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
                    title="Podwyższ wersję"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              {isSame ? (
                <div className="text-xs p-2.5 rounded border border-neutral-200 dark:border-neutral-700 text-neutral-500">
                  Wybierz inną wersję niż obecna.
                </div>
              ) : existingTarget ? (
                <div className="text-xs p-2.5 rounded border border-amber-300 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 flex gap-2">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>
                    Wersja <b>{targetVersion}</b> już istnieje ({existingTarget.files.length} plików). Pliki zostaną scalone w jedną wersję
                    i uporządkowane według daty wgrania – najnowszy plik stanie się plikiem aktualnym tej wersji.
                  </span>
                </div>
              ) : (
                <div className="text-xs p-2.5 rounded border border-blue-200 dark:border-blue-900/40 bg-blue-50 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300">
                  Wersja <b>{fromVersion || '(brak)'}</b> zostanie przemianowana na <b>{targetVersion}</b>.
                </div>
              )}

              {!isSame && (
                <div>
                  <div className="text-xs font-medium text-neutral-500 mb-1">Podgląd wersji {targetVersion} po zmianie (wg daty wgrania):</div>
                  <div className="max-h-48 overflow-y-auto border border-neutral-200 dark:border-neutral-700 rounded divide-y divide-neutral-100 dark:divide-neutral-800">
                    {previewFiles.map((f, i) => (
                      <div key={f.id} className="px-3 py-1.5 flex items-center justify-between text-xs">
                        <span className="text-neutral-700 dark:text-neutral-300 truncate pr-2">
                          {i === 0 ? <b>Najnowszy</b> : 'Poprawka'}
                          {f.changelog ? <span className="italic text-neutral-500"> – "{f.changelog}"</span> : null}
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          {f.__moved && existingTarget && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300 text-[10px]">z {fromVersion}</span>
                          )}
                          <span className="text-neutral-500 font-mono">{new Date(f.createdAt).toLocaleString('pl-PL')}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-[11px] text-neutral-500">
                Aktualna wersja dokumentu oraz numer dokumentu zostaną przeliczone automatycznie na podstawie najnowszego wgranego pliku. Operacja zostanie zapisana w historii akcji.
              </p>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white font-medium"
                >
                  Anuluj
                </button>
                <button
                  type="submit"
                  disabled={loading || isSame || !Number.isFinite(targetNum)}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold rounded transition-colors disabled:opacity-50"
                >
                  {loading ? 'Przenoszenie...' : `Przenieś do ${targetVersion}`}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const VersionHistoryTree = ({ versions = [], onUpdate, docId, handlePreview, handleDownload, docStatus, docVersion }) => {
  const [expandedGroups, setExpandedGroups] = useState({});
  const [editingVersion, setEditingVersion] = useState(null);
  const [renumberGroup, setRenumberGroup] = useState(null);
  const [showRejectModal, setShowRejectModal] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(null);
  const { user } = useAuthStore();

  const handleAcceptCorrection = async (versionId) => {
    try {
      await api.post(`/documents/${docId}/versions/${versionId}/accept-correction`);
      toast.success('Korekta zatwierdzona!');
      onUpdate();
    } catch (err) {
      toast.error('Błąd akceptacji korekty');
    }
  };

  const handleRejectCorrection = async () => {
    if (!showRejectModal) return;
    try {
      await api.post(`/documents/${docId}/versions/${showRejectModal}/reject-correction`);
      toast.success('Korekta odrzucona.');
      onUpdate();
    } catch (err) {
      toast.error('Błąd odrzucania korekty');
    } finally {
      setShowRejectModal(null);
    }
  };

  const handleDeleteVersion = async () => {
    if (!showDeleteModal) return;
    try {
      await api.delete(`/documents/${docId}/versions/${showDeleteModal}`);
      toast.success('Wersja trwale usunięta.');
      onUpdate();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd usuwania wersji');
    } finally {
      setShowDeleteModal(null);
    }
  };

  const groupedVersions = useMemo(() => {
    if (!versions.length) return {};
    
    // Posortuj wszystkie chronologicznie malejąco (z tie-breakerem po ID)
    const sorted = [...versions].sort((a, b) => {
      const timeDiff = new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      if (timeDiff !== 0) return timeDiff;
      return (b.id || 0) - (a.id || 0);
    });
    
    const groups = {};
    sorted.forEach((v, idx) => {
      let vStr = v.version_string || 'Brak_wersji';
      if (idx === 0 && sorted.length === 1 && vStr === 'v00' && docVersion && docVersion !== 'v00') {
        vStr = docVersion;
      }
      if (!groups[vStr]) groups[vStr] = [];
      groups[vStr].push(v);
    });
    
    return groups;
  }, [versions, docVersion]);

  const toggleGroup = (versionStr) => {
    setExpandedGroups(prev => ({ ...prev, [versionStr]: !prev[versionStr] }));
  };

  const groupsForRenumber = useMemo(() => (
    Object.values(groupedVersions).map(files => ({
      fromVersion: (files[0]?.version_string || '').trim(),
      files
    }))
  ), [groupedVersions]);

  if (!versions.length) return <div className="text-sm text-neutral-500">Brak historii wersji.</div>;

  return (
    <div className="space-y-3">
      {Object.entries(groupedVersions).map(([vStr, group], groupIdx) => {
        const latestInGroup = group[0];
        const isExpanded = expandedGroups[vStr] || false;
        
        return (
          <div key={vStr} className="border border-neutral-200 dark:border-neutral-700/60 rounded overflow-hidden">
            <div 
              className="bg-neutral-50 dark:bg-[#252525] p-3 flex items-center justify-between hover:bg-neutral-100 dark:hover:bg-[#2a2a2a] transition-colors cursor-pointer"
              onClick={() => toggleGroup(vStr)}
            >
              <div className="flex items-center gap-2">
                <button className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200">
                  {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>
                <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                  {groupIdx === 0 ? 'Aktualny Dokument' : 'Wersja Zastąpiona'} <span className="text-xs text-neutral-500 font-normal">({vStr})</span>
                </div>
                {groupIdx === 0 ? (
                  <div className={`px-2 py-0.5 text-[10px] uppercase font-bold rounded-full ${getDocStatusBadge(docStatus).color}`}>
                    {getDocStatusBadge(docStatus).label}
                  </div>
                ) : (
                  <div className="px-2 py-0.5 text-[10px] uppercase font-bold rounded-full bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-400">
                    Zastąpiona
                  </div>
                )}
              </div>
              <div className="text-xs text-neutral-500 font-semibold flex items-center gap-2">
                <span>{new Date(latestInGroup.createdAt).toLocaleString('pl-PL')} ({group.length} plików)</span>
                {user?.is_admin && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenumberGroup({ fromVersion: (group[0]?.version_string || '').trim(), files: group });
                    }}
                    className="p-1.5 text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-900/20 rounded"
                    title="Zmień numer wersji (przenieś wszystkie pliki do innej wersji)"
                  >
                    <ArrowUpDown size={14} />
                  </button>
                )}
              </div>
            </div>

            <AnimatePresence>
              {isExpanded && (
                <motion.div 
                  key="version-group-expanded-content"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="bg-white dark:bg-[#1e1e1e] divide-y divide-neutral-100 dark:divide-neutral-800"
                >
                  {group.map((v, idx) => (
                    <div key={v.id} className="p-3 pl-10 flex items-center justify-between hover:bg-neutral-50 dark:hover:bg-[#222]">
                      <div className="flex-1 pr-4">
                        <div className="flex items-center gap-3 mb-1">
                          <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
                            {idx === 0 && groupIdx === 0 ? 'Plik (Aktualny)' : 'Poprawka (Zastąpiony)'}
                          </span>
                          {v.status === 'pending_correction' ? (
                            <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400 border border-orange-300">
                              Oczekuje na akceptację
                            </span>
                          ) : (idx === 0 && groupIdx === 0) ? (
                            <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400">
                              Aktualny
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
                              Zastąpiony
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-neutral-500 mb-1">
                          Wgrał(a): <span className="font-medium text-neutral-700 dark:text-neutral-300">{v.created_by}</span> • <span className="font-semibold">{new Date(v.createdAt).toLocaleString('pl-PL')}</span>
                        </div>
                        {v.changelog && (
                          <div className="text-xs text-neutral-600 dark:text-neutral-400 mt-1 italic border-l-2 border-neutral-300 dark:border-neutral-600 pl-2">
                            "{v.changelog}"
                          </div>
                        )}
                      </div>
                      
                      <div className="flex items-center gap-1 shrink-0">
                        {v.status === 'pending_correction' && user?.is_admin && (
                          <>
                            <button 
                              onClick={(e) => { e.stopPropagation(); handleAcceptCorrection(v.id); }}
                              className="p-1.5 text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 rounded"
                              title="Akceptuj i wdróż poprawkę"
                            >
                              <CheckCircle2 size={14} />
                            </button>
                            <button 
                              onClick={(e) => { e.stopPropagation(); setShowRejectModal(v.id); }}
                              className="p-1.5 text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-900/20 rounded"
                              title="Odrzuć i usuń poprawkę"
                            >
                              <XCircle size={14} />
                            </button>
                            <div className="w-px h-4 bg-neutral-300 dark:bg-neutral-600 mx-1"></div>
                          </>
                        )}
                        {v.status === 'rejected' && user?.is_admin && (
                          <button 
                            onClick={(e) => { e.stopPropagation(); setShowDeleteModal(v.id); }}
                            className="p-1.5 text-red-500 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-900/20 rounded"
                            title="Trwale usuń odrzuconą korektę"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                        <button 
                          onClick={(e) => { e.stopPropagation(); setEditingVersion(v); }}
                          className="p-1.5 text-blue-500 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded"
                          title="Edytuj parametry"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button 
                          onClick={(e) => { e.stopPropagation(); handlePreview(v.id); }} 
                          className="p-1.5 text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded"
                          title="Podgląd"
                        >
                          <Eye size={14} />
                        </button>
                        <button 
                          onClick={(e) => { e.stopPropagation(); handleDownload(v.id); }} 
                          className="p-1.5 text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded"
                          title="Pobierz"
                        >
                          <Download size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}

      {editingVersion && (
        <EditVersionModal 
          isOpen={!!editingVersion} 
          onClose={() => setEditingVersion(null)} 
          version={editingVersion} 
          docId={docId}
          onUpdate={onUpdate}
        />
      )}

      {renumberGroup && (
        <RenumberVersionModal
          isOpen={!!renumberGroup}
          onClose={() => setRenumberGroup(null)}
          group={renumberGroup}
          groups={groupsForRenumber}
          docId={docId}
          onUpdate={onUpdate}
        />
      )}

      <GlobalDeleteConfirmationModal
        isOpen={showRejectModal !== null}
        onClose={() => setShowRejectModal(null)}
        onConfirm={handleRejectCorrection}
        title="Odrzucenie poprawki"
        itemName="Wybrana poprawka (Plik zostanie zachowany w historii jako Odrzucony)"
        entityType="document-corrections"
        entityId={showRejectModal}
      />

      <GlobalDeleteConfirmationModal
        isOpen={showDeleteModal !== null}
        onClose={() => setShowDeleteModal(null)}
        onConfirm={handleDeleteVersion}
        title="Trwałe usunięcie wersji"
        itemName="Ta operacja jest nieodwracalna i całkowicie usunie plik z serwera"
        entityType="document-versions"
        entityId={showDeleteModal}
      />
    </div>
  );
};

export default VersionHistoryTree;
