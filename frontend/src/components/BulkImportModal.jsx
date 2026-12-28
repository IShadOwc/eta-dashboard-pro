import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Upload, File, FileText, CheckCircle2, AlertCircle, XCircle } from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';

const BulkImportModal = ({ isOpen, onClose, projects, onSuccess }) => {
  const { user } = useAuthStore();
  const [files, setFiles] = useState([]);
  const [projectId, setProjectId] = useState('');
  const [subfolder, setSubfolder] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState(null); // null, 'success', 'error'
  const fileInputRef = useRef(null);

  const selectedProjectObj = projects?.find(p => p.id == projectId);

  useEffect(() => {
    if (!isOpen) {
      setFiles([]);
      setProjectId('');
      setSubfolder('');
      setUploadProgress(0);
      setUploadStatus(null);
    }
  }, [isOpen]);

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  const handleDrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFilesSelected(e.dataTransfer.files);
    }
  };

  const handleFilesSelected = (selectedFiles) => {
    const newFiles = Array.from(selectedFiles).filter(file => {
      // Zapobieganie duplikatom
      return !files.some(f => f.name === file.name && f.size === file.size);
    });
    setFiles(prev => [...prev, ...newFiles]);
  };

  const removeFile = (indexToRemove) => {
    setFiles(files.filter((_, index) => index !== indexToRemove));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (files.length === 0) {
      toast.error('Wybierz co najmniej jeden plik');
      return;
    }

    setUploading(true);
    setUploadProgress(10);
    
    try {
      const formData = new FormData();
      files.forEach(file => formData.append('files', file));
      if (projectId) formData.append('project_id', projectId);
      if (subfolder) formData.append('subfolder', subfolder);
      formData.append('created_by', user?.full_name || user?.username || 'System');

      await api.post('/documents/bulk', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        },
        onUploadProgress: (progressEvent) => {
          const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          // Ograniczamy do 90%, reszta to przetwarzanie na serwerze
          setUploadProgress(Math.min(percentCompleted, 90));
        }
      });
      
      setUploadProgress(100);
      setUploadStatus('success');
      toast.success(`Pomyślnie zaimportowano ${files.length} plików`);
      onSuccess();
      
      // Auto close after success
      setTimeout(() => {
        onClose();
      }, 2000);
      
    } catch (error) {
      console.error('Bulk upload error:', error);
      setUploadStatus('error');
      toast.error(error.response?.data?.message || 'Błąd podczas importu');
    } finally {
      setUploading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
      <motion.div 
        key="bulk-import-modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" 
        onClick={(e) => { if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) onClose(); }}
      >
        <motion.div onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="bg-white dark:bg-neutral-800 rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-5 border-b border-neutral-200 dark:border-neutral-700">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-50 dark:bg-primary-900/20 flex items-center justify-center">
                <Upload size={20} className="text-primary-600" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">Import masowy</h2>
                <p className="text-xs text-neutral-500">Wgraj wiele dokumentów jednocześnie</p>
              </div>
            </div>
            <button onClick={onClose} disabled={uploading} className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg text-neutral-500 transition-colors disabled:opacity-50">
              <X size={18} />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            
            {/* Upload Status Banner */}
            {uploadStatus === 'success' && (
              <div className="bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 p-4 rounded-xl flex items-center gap-3 border border-emerald-200 dark:border-emerald-800">
                <CheckCircle2 size={24} className="flex-shrink-0" />
                <div>
                  <p className="font-semibold">Import zakończony sukcesem</p>
                  <p className="text-sm">Zaimportowano {files.length} plików.</p>
                </div>
              </div>
            )}
            
            {uploadStatus === 'error' && (
              <div className="bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 p-4 rounded-xl flex items-center gap-3 border border-red-200 dark:border-red-800">
                <XCircle size={24} className="flex-shrink-0" />
                <div>
                  <p className="font-semibold">Błąd importu</p>
                  <p className="text-sm">Wystąpił problem podczas przesyłania plików.</p>
                </div>
              </div>
            )}

            {/* Target selection */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Projekt docelowy</label>
                <select 
                  value={projectId} 
                  onChange={(e) => {
                    setProjectId(e.target.value);
                    setSubfolder('');
                  }}
                  disabled={uploading || uploadStatus === 'success'}
                  className="w-full px-4 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl text-sm text-neutral-900 dark:text-neutral-100 outline-none focus:ring-2 focus:ring-primary-500/30 disabled:opacity-60"
                >
                  <option value="">— Brak (luźne dokumenty) —</option>
                  {projects?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Podfolder</label>
                {selectedProjectObj?.folder_structure?.length > 0 ? (
                  <select 
                    value={subfolder} 
                    onChange={(e) => setSubfolder(e.target.value)}
                    disabled={!projectId || uploading || uploadStatus === 'success'}
                    className="w-full px-4 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl text-sm text-neutral-900 dark:text-neutral-100 outline-none disabled:opacity-60"
                  >
                    <option value="">— Brak —</option>
                    {selectedProjectObj.folder_structure.map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                ) : (
                  <input 
                    type="text" 
                    value={subfolder} 
                    onChange={(e) => setSubfolder(e.target.value)}
                    disabled={!projectId || uploading || uploadStatus === 'success'}
                    className="w-full px-4 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl text-sm text-neutral-900 dark:text-neutral-100 outline-none disabled:opacity-60"
                    placeholder="Opcjonalny podfolder..." 
                  />
                )}
              </div>
            </div>

            {/* Dropzone */}
            {uploadStatus !== 'success' && (
              <div
                onDragOver={handleDragOver}
                onDrop={handleDrop}
                onClick={() => !uploading && fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-8 text-center transition-all cursor-pointer ${
                  uploading 
                    ? 'border-neutral-200 bg-neutral-50 cursor-not-allowed opacity-60' 
                    : 'border-neutral-300 dark:border-neutral-600 hover:border-primary-400 hover:bg-primary-50/50 dark:hover:bg-primary-900/10'
                }`}
              >
                <Upload size={36} className="mx-auto text-neutral-400 mb-3" />
                <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Kliknij lub przeciągnij pliki tutaj</p>
                <p className="text-xs text-neutral-500 mt-1">Możesz zaznaczyć wiele plików naraz</p>
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  multiple
                  onChange={(e) => handleFilesSelected(e.target.files)} 
                  className="hidden" 
                  disabled={uploading}
                />
              </div>
            )}

            {/* Upload Progress */}
            {uploading && (
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-primary-600 dark:text-primary-400">Przesyłanie plików...</span>
                  <span className="text-neutral-500">{uploadProgress}%</span>
                </div>
                <div className="h-2 bg-neutral-100 dark:bg-neutral-700 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-primary-500 transition-all duration-300 ease-out" 
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Selected Files List */}
            {files.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Wybrane pliki ({files.length})</h3>
                  {!uploading && uploadStatus !== 'success' && (
                    <button onClick={() => setFiles([])} className="text-xs text-red-500 hover:text-red-600 font-medium">Usuń wszystkie</button>
                  )}
                </div>
                
                <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                  {files.map((file, idx) => (
                    <div key={idx} className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-900/50 rounded-lg border border-neutral-200 dark:border-neutral-700/50">
                      <div className="flex items-center gap-3 min-w-0">
                        <FileText size={16} className="text-neutral-400 flex-shrink-0" />
                        <div className="truncate">
                          <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200 truncate">{file.name}</p>
                          <p className="text-[11px] text-neutral-500">{(file.size / (1024 * 1024)).toFixed(2)} MB</p>
                        </div>
                      </div>
                      {!uploading && uploadStatus !== 'success' && (
                        <button onClick={() => removeFile(idx)} className="p-1.5 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md transition-colors flex-shrink-0">
                          <X size={14} />
                        </button>
                      )}
                      {uploadStatus === 'success' && (
                         <CheckCircle2 size={16} className="text-emerald-500 flex-shrink-0" />
                      )}
                    </div>
                  ))}
                </div>
                
                {/* Notice about initial status */}
                <div className="mt-3 p-3 bg-blue-50 dark:bg-blue-900/20 text-blue-800 dark:text-blue-300 rounded-lg text-xs flex gap-2">
                  <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
                  <p>Wszystkie zaimportowane pliki automatycznie otrzymają status <strong>Szkic</strong>.</p>
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex justify-end gap-3 p-5 border-t border-neutral-200 dark:border-neutral-700">
            <button 
              type="button" 
              onClick={onClose} 
              disabled={uploading}
              className="px-5 py-2.5 text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-xl transition-colors disabled:opacity-50"
            >
              {uploadStatus === 'success' ? 'Zamknij' : 'Anuluj'}
            </button>
            {uploadStatus !== 'success' && (
              <button 
                onClick={handleSubmit} 
                disabled={uploading || files.length === 0}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-primary-600 hover:bg-primary-700 rounded-xl transition-colors flex items-center gap-2 disabled:opacity-50 shadow-lg shadow-primary-500/20"
              >
                <Upload size={16} />
                {uploading ? 'Importowanie...' : `Importuj ${files.length ? files.length : ''} pliki`}
              </button>
            )}
          </div>
        </motion.div>
      </motion.div>
      )}
    </AnimatePresence>
  );
};

export default BulkImportModal;
