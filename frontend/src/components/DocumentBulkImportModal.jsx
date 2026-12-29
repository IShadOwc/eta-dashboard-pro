import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Upload, CheckSquare, Info } from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import { getFoldersWithPaths } from '../utils/folderPaths';

const DocumentBulkImportModal = ({ isOpen, onClose, folderId, folders, onSuccess }) => {
  const foldersWithPaths = useMemo(() => getFoldersWithPaths(folders), [folders]);
  const { user } = useAuthStore();
  const [users, setUsers] = useState([]);
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [fileMetaOverrides, setFileMetaOverrides] = useState({});
  const [expandedFile, setExpandedFile] = useState(null);

  const [formData, setFormData] = useState({
    document_type: 'A - Oprogramowanie',
    project_scope: '',
    language: 'PL',
    classification: 'Niezastrzeżone',
    is_external: false,
    status: 'SZKIC',
    reviewer_id: '',
    approver_id: '',
    folder_id: folderId || '',
  });

  const fileInputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setFormData(prev => ({ ...prev, folder_id: folderId || '' }));
      setFiles([]);
      fetchUsers();
    }
  }, [isOpen, folderId]);

  const fetchUsers = async () => {
    try {
      const res = await api.get('/auth/users?module=documents');
      setUsers(res.data);
    } catch (e) {
      setUsers([]);
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files) {
      setFiles(Array.from(e.target.files));
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (files.length === 0) {
      toast.error('Wybierz przynajmniej jeden plik');
      return;
    }
    
    setLoading(true);
    try {
      const fd = new FormData();
      files.forEach(file => {
        fd.append('files', file);
      });
      
      Object.keys(formData).forEach(key => {
        fd.append(key, formData[key]);
      });
      
      const username = user?.full_name || user?.username || 'System';
      fd.append('created_by', username);
      fd.append('creator_id', user?.id || '');

      // Budowanie metadanych per plik
      const finalMetadata = {};
      files.forEach(f => {
         finalMetadata[f.name] = { ...formData, ...(fileMetaOverrides[f.name] || {}) };
      });
      fd.append('metadata', JSON.stringify(finalMetadata));

      toast.loading(`Wgrywanie ${files.length} plików...`, { id: 'bulk' });
      await api.post('/documents/bulk', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success('Pomyślnie zaimportowano dokumenty', { id: 'bulk' });
      
      onSuccess();
      onClose();
    } catch (error) {
      toast.error('Błąd importu masowego', { id: 'bulk' });
    } finally {
      setLoading(false);
    }
  };

  const documentTypes = [
    "A - Oprogramowanie",
    "B - Dokumentacja HW",
    "C - Kalkulacje / Oferty / Wyceny",
    "D - Rysunki techniczne",
    "G - Dokumenty strategiczne",
    "H - Harmonogramy prac",
    "M - Notatki ze spotkań",
    "P - Dokumenty projektu",
    "Q - Dokumenty związane z jakością",
    "R - Raporty / sprawozdania",
    "S - Dokumenty bezpieczeństwa",
    "T - Dokumenty techniczne",
    "V - Wirtualna maszyna",
    "X - Inne",
    "Z - Archiwum"
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={(e) => { if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) onClose(); }}>
          <motion.div onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="bg-white dark:bg-[#242424] rounded-lg shadow-2xl p-6 w-full max-w-2xl border border-neutral-200 dark:border-neutral-700 max-h-[90vh] overflow-y-auto custom-scrollbar"
          >
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-semibold text-neutral-900 dark:text-white">Masowy Import Dokumentów</h2>
              <button onClick={onClose} className="text-neutral-500 hover:text-neutral-900 dark:hover:text-white transition-colors">
                <X size={20} />
              </button>
            </div>
            
            <form onSubmit={handleSave} className="space-y-5">
              
              <div className="border border-dashed border-neutral-300 dark:border-neutral-600 rounded p-6 text-center hover:border-blue-500 transition-colors cursor-pointer bg-neutral-50 dark:bg-[#1e1e1e]" onClick={() => fileInputRef.current?.click()}>
                <Upload size={32} className="mx-auto text-neutral-400 mb-2" />
                <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">Kliknij tutaj, aby wybrać pliki</p>
                <p className="text-xs text-neutral-500">Wybrano: {files.length} plików</p>
                <input type="file" multiple ref={fileInputRef} className="hidden" onChange={handleFileChange} />
              </div>
              
              {files.length > 0 && (
                <div className="max-h-[30vh] overflow-y-auto bg-neutral-100 dark:bg-[#1a1a1a] p-2 rounded text-xs border border-neutral-200 dark:border-neutral-700 custom-scrollbar space-y-2">
                  <div className="text-neutral-500 font-semibold mb-2 px-1">Pliki do zaimportowania ({files.length}):</div>
                  {files.map((f, i) => {
                    const overrides = fileMetaOverrides[f.name] || {};
                    const isExpanded = expandedFile === f.name;
                    return (
                      <div key={i} className="bg-white dark:bg-[#242424] border border-neutral-200 dark:border-neutral-600 rounded p-2">
                        <div className="flex justify-between items-center cursor-pointer" onClick={() => setExpandedFile(isExpanded ? null : f.name)}>
                          <div className="truncate font-medium text-neutral-800 dark:text-neutral-200">
                            📄 {f.name}
                          </div>
                          <span className="text-blue-600 dark:text-blue-400 hover:underline px-2 py-1 bg-blue-50 dark:bg-blue-900/30 rounded">{isExpanded ? 'Zwiń' : 'Opcje dla pliku'}</span>
                        </div>
                        
                        {isExpanded && (
                          <div className="mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-700 grid grid-cols-2 gap-3">
                             <div>
                                <label className="block mb-1 text-neutral-600 dark:text-neutral-400">Typ dokumentu</label>
                                <select 
                                   value={overrides.document_type || ''} 
                                   onChange={e => setFileMetaOverrides(p => ({...p, [f.name]: {...(p[f.name]||{}), document_type: e.target.value}}))}
                                   className="w-full bg-neutral-50 border p-1.5 rounded dark:bg-[#1e1e1e] dark:border-neutral-600"
                                >
                                   <option value="">-- Domyślny --</option>
                                   {documentTypes.map(t => <option key={t} value={t}>{t}</option>)}
                                </select>
                             </div>
                             <div>
                                <label className="block mb-1 text-neutral-600 dark:text-neutral-400">Katalog</label>
                                <select 
                                   value={overrides.folder_id || ''} 
                                   onChange={e => setFileMetaOverrides(p => ({...p, [f.name]: {...(p[f.name]||{}), folder_id: e.target.value}}))}
                                   className="w-full bg-neutral-50 border p-1.5 rounded dark:bg-[#1e1e1e] dark:border-neutral-600"
                                >
                                   <option value="">-- Domyślny --</option>
                                   <option value="ROOT">Główny katalog</option>
                                   {foldersWithPaths.map(fold => <option key={fold.id} value={fold.id}>{fold.fullPath}</option>)}
                                </select>
                             </div>
                             <div>
                                <label className="block mb-1 text-neutral-600 dark:text-neutral-400">Status</label>
                                <select 
                                   value={overrides.status || ''} 
                                   onChange={e => setFileMetaOverrides(p => ({...p, [f.name]: {...(p[f.name]||{}), status: e.target.value}}))}
                                   className="w-full bg-neutral-50 border p-1.5 rounded dark:bg-[#1e1e1e] dark:border-neutral-600"
                                >
                                   <option value="">-- Domyślny --</option>
                                   <option value="SZKIC">SZKIC</option>
                                   <option value="ZATWIERDZONY">ZATWIERDZONY</option>
                                   <option value="ARCHIWUM">ARCHIWUM</option>
                                </select>
                             </div>
                             <div>
                                <label className="block mb-1 text-neutral-600 dark:text-neutral-400">Projekt</label>
                                <input 
                                   type="text" 
                                   value={overrides.project_scope || ''} 
                                   onChange={e => setFileMetaOverrides(p => ({...p, [f.name]: {...(p[f.name]||{}), project_scope: e.target.value}}))}
                                   placeholder="-- Domyślny --"
                                   className="w-full bg-neutral-50 border p-1.5 rounded dark:bg-[#1e1e1e] dark:border-neutral-600"
                                />
                             </div>
                             <div>
                                <label className="block mb-1 text-neutral-600 dark:text-neutral-400">Weryfikator</label>
                                <select 
                                   value={overrides.reviewer_id || ''} 
                                   onChange={e => setFileMetaOverrides(p => ({...p, [f.name]: {...(p[f.name]||{}), reviewer_id: e.target.value}}))}
                                   className="w-full bg-neutral-50 border p-1.5 rounded dark:bg-[#1e1e1e] dark:border-neutral-600"
                                >
                                   <option value="">-- Domyślny --</option>
                                   {users.map(u => <option key={u.id} value={u.id}>{u.full_name || u.username}</option>)}
                                </select>
                             </div>
                             <div>
                                <label className="block mb-1 text-neutral-600 dark:text-neutral-400">Zatwierdzający</label>
                                <select 
                                   value={overrides.approver_id || ''} 
                                   onChange={e => setFileMetaOverrides(p => ({...p, [f.name]: {...(p[f.name]||{}), approver_id: e.target.value}}))}
                                   className="w-full bg-neutral-50 border p-1.5 rounded dark:bg-[#1e1e1e] dark:border-neutral-600"
                                >
                                   <option value="">-- Domyślny --</option>
                                   {users.map(u => <option key={u.id} value={u.id}>{u.full_name || u.username}</option>)}
                                </select>
                             </div>
                             <div className="col-span-2 pt-2">
                                <label className="flex items-center gap-2 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={overrides.is_external === undefined ? formData.is_external : overrides.is_external}
                                    onChange={(e) => setFileMetaOverrides(p => ({...p, [f.name]: {...(p[f.name]||{}), is_external: e.target.checked}}))}
                                    className="w-4 h-4 text-blue-600 rounded"
                                  />
                                  <span className="font-semibold text-neutral-900 dark:text-white">Dokument Zewnętrzny</span>
                                </label>
                             </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              
              <div className="pt-2 border-t border-neutral-200 dark:border-neutral-700">
                 <h3 className="text-sm font-bold text-neutral-800 dark:text-neutral-200 mb-4">Ustawienia Globalne (dla wszystkich)</h3>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Typ dokumentu</label>
                  <select value={formData.document_type} onChange={e => setFormData({ ...formData, document_type: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none">
                    {documentTypes.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Katalog</label>
                  <select value={formData.folder_id} onChange={e => setFormData({ ...formData, folder_id: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none">
                    <option value="">Główny katalog</option>
                    {foldersWithPaths.map(f => <option key={f.id} value={f.id}>{f.fullPath}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Początkowy status</label>
                  <select value={formData.status} onChange={e => setFormData({ ...formData, status: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none">
                    <option value="SZKIC">SZKIC</option>
                    <option value="ZATWIERDZONY">ZATWIERDZONY</option>
                    <option value="ARCHIWUM">ARCHIWUM</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Projekt / Zakres</label>
                  <input type="text" value={formData.project_scope} onChange={e => setFormData({ ...formData, project_scope: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Weryfikator</label>
                  <select value={formData.reviewer_id} onChange={e => setFormData({ ...formData, reviewer_id: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none">
                    <option value="">Wybierz użytkownika...</option>
                    {users.map(u => <option key={u.id} value={u.id}>{u.full_name || u.username}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Zatwierdzający</label>
                  <select value={formData.approver_id} onChange={e => setFormData({ ...formData, approver_id: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none">
                    <option value="">Wybierz użytkownika...</option>
                    {users.map(u => <option key={u.id} value={u.id}>{u.full_name || u.username}</option>)}
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer border border-neutral-300 dark:border-neutral-600 p-3 rounded bg-neutral-50 dark:bg-[#1e1e1e] hover:bg-neutral-100 dark:hover:bg-[#2d2d2d] transition-colors">
                <input
                  type="checkbox"
                  checked={formData.is_external}
                  onChange={(e) => setFormData({ ...formData, is_external: e.target.checked })}
                  className="w-4 h-4 text-blue-600 rounded"
                />
                <div className="flex flex-col">
                  <span className="text-sm font-semibold text-neutral-900 dark:text-white flex items-center gap-2"><CheckSquare size={16} className="text-blue-500" /> Dokumenty Zewnętrzne</span>
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">Pomiń generowanie numerów i użyj nazw plików dla tych dokumentów.</span>
                </div>
              </label>

              <div className="flex justify-end gap-2 pt-4 border-t border-neutral-200 dark:border-neutral-700">
                <button type="button" onClick={onClose} disabled={loading} className="px-4 py-2 text-sm font-medium text-neutral-500 hover:text-neutral-800 dark:hover:text-white transition-colors">
                  Anuluj
                </button>
                <button type="submit" disabled={loading} className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded text-sm font-semibold disabled:opacity-50 transition-colors">
                  {loading ? 'Wgrywanie...' : 'Rozpocznij Import'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default DocumentBulkImportModal;
