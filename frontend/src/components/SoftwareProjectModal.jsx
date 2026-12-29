import React, { useState, useEffect } from 'react';

import useAuthStore from '../store/authStore';
import { X, UploadCloud, File, Code, GitBranch, AlignLeft, UserCheck, Link as LinkIcon, Loader, CheckCircle2, AlertCircle, Clock } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import API_URL from '../config';
import toast from 'react-hot-toast';
import { uploadFileChunked, formatBytes, formatSeconds } from '../utils/chunkedUpload';

const SoftwareProjectModal = ({ isOpen, onClose, onSave, initialData }) => {
  const [formData, setFormData] = useState({
    name: '',
    version: 'v1.0',
    type: 'Firmware',
    tech: '',
    description: '',
    verifier: '',
    approver: '',
    repoUrl: '',
    uploaded_at: ''
  });

  const [files, setFiles] = useState([]);
  const [users, setUsers] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [uploadProgress, setUploadProgress] = useState({
    percent: 0,
    loadedBytes: 0,
    totalBytes: 0,
    speed: 0,
    eta: 0,
    currentFile: '',
    currentFileIndex: 0,
    totalFiles: 0
  });
  const [fileStatusMap, setFileStatusMap] = useState({});

  useEffect(() => {
    if (isOpen) {
      if (initialData) {
        setFormData({
          name: initialData.name || '',
          version: initialData.version || 'v1.0',
          type: initialData.type || 'Firmware',
          tech: initialData.tech || '',
          description: initialData.description || '',
          verifier: initialData.verifier_id || '',
          approver: initialData.approver_id || '',
          repoUrl: initialData.repoUrl || '',
          uploaded_at: ''
        });
      } else {
        // Reset
        setFormData({
          name: '', version: 'v1.0', type: 'Firmware', tech: '', description: '',
          verifier: '', approver: '', repoUrl: '', uploaded_at: ''
        });
      }
      setFiles([]);
      setFileStatusMap({});
      setUploadError(null);
      setUploadProgress({
        percent: 0,
        loadedBytes: 0,
        totalBytes: 0,
        speed: 0,
        eta: 0,
        currentFile: '',
        currentFileIndex: 0,
        totalFiles: 0
      });
      setIsSubmitting(false);

      // Fetch users
      const fetchUsers = async () => {
        try {
          const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
          const res = await axios.get(`${API_URL}/auth/users?module=software`, { headers });
          setUsers(res.data);
        } catch (error) {
          console.error('Błąd pobierania użytkowników', error);
        }
      };
      fetchUsers();
    }
  }, [isOpen, initialData]);

  

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleFileDrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const droppedFiles = Array.from(e.dataTransfer.files);
      setFiles(prev => [...prev, ...droppedFiles]);
    }
  };

  const removeFile = (index) => {
    setFiles(prev => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setUploadError(null);

    const headers = { 
      Authorization: `Bearer ${localStorage.getItem('token')}`,
    };

    try {
      if (initialData) {
        // Edit mode (no files upload in edit mode via this form)
        await axios.put(`${API_URL}/software/projects/${initialData.id}`, formData, { headers });
        toast.success('Zapisano zmiany w projekcie');
      } else {
        // Create mode
        const totalBytesAll = files.reduce((acc, f) => acc + (f.size || 0), 0);
        let accumulatedBytes = 0;
        const overallStartTime = Date.now();
        const uploadedRecords = [];

        if (files.length > 0) {
          const initialStatus = {};
          files.forEach((f, idx) => {
            initialStatus[idx] = { status: 'pending', percent: 0, loaded: 0, total: f.size };
          });
          setFileStatusMap(initialStatus);

          for (let i = 0; i < files.length; i++) {
            const file = files[i];

            setFileStatusMap(prev => ({
              ...prev,
              [i]: { status: 'uploading', percent: 0, loaded: 0, total: file.size }
            }));

            setUploadProgress(prev => ({
              ...prev,
              currentFile: file.name,
              currentFileIndex: i,
              totalFiles: files.length
            }));

            const uploadedFileRecord = await uploadFileChunked(file, {
              onProgress: ({ loadedBytes, totalBytes, percent, speed, eta }) => {
                const overallLoaded = accumulatedBytes + loadedBytes;
                const overallPct = totalBytesAll > 0 ? Math.round((overallLoaded / totalBytesAll) * 100) : percent;
                const elapsedSec = Math.max(0.1, (Date.now() - overallStartTime) / 1000);
                const overallSpeed = overallLoaded / elapsedSec;
                const overallEta = overallSpeed > 0 ? Math.max(0, (totalBytesAll - overallLoaded) / overallSpeed) : 0;

                setUploadProgress({
                  percent: Math.min(99, overallPct),
                  loadedBytes: overallLoaded,
                  totalBytes: totalBytesAll,
                  speed: overallSpeed,
                  eta: overallEta,
                  currentFile: file.name,
                  currentFileIndex: i,
                  totalFiles: files.length
                });

                setFileStatusMap(prev => ({
                  ...prev,
                  [i]: { status: 'uploading', percent, loaded: loadedBytes, total: totalBytes }
                }));
              }
            });

            accumulatedBytes += file.size;
            uploadedRecords.push(uploadedFileRecord);

            setFileStatusMap(prev => ({
              ...prev,
              [i]: { status: 'completed', percent: 100, loaded: file.size, total: file.size }
            }));
          }
        }

        const customUploadedAtIso = formData.uploaded_at
          ? new Date(formData.uploaded_at).toISOString()
          : undefined;

        await axios.post(`${API_URL}/software/projects`, {
          name: formData.name,
          version: formData.version,
          type: formData.type,
          tech: formData.tech,
          description: formData.description,
          verifier_id: formData.verifier ? parseInt(formData.verifier) : null,
          approver_id: formData.approver ? parseInt(formData.approver) : null,
          repoUrl: formData.repoUrl,
          uploadedFiles: uploadedRecords,
          ...(customUploadedAtIso ? { uploaded_at: customUploadedAtIso } : {})
        }, {
          headers: { ...headers, 'Content-Type': 'application/json' }
        });

        toast.success(`Utworzono projekt "${formData.name}"`);
      }
      
      if (onSave) onSave();
      onClose();
    } catch (error) {
      console.error('Błąd zapisu projektu', error);
      const msg = error?.response?.data?.message || error.message || 'Wystąpił błąd podczas zapisywania projektu';
      setUploadError(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
      <motion.div 
        key="software-project-modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
        onClick={(e) => { if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) onClose(); }}
      >
        <motion.div onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="bg-white dark:bg-neutral-800 rounded-2xl shadow-xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b border-neutral-100 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-800/50">
            <div>
              <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                <Code className="text-orange-500" />
                {initialData ? 'Edycja Projektu Oprogramowania' : 'Nowy Projekt Oprogramowania'}
              </h2>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
                {initialData ? 'Zaktualizuj dane projektu.' : 'Wypełnij poniższe dane, aby rozpocząć zarządzanie nowym oprogramowaniem.'}
              </p>
            </div>
            <button
              onClick={onClose}
              className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
            <form id="new-software-form" onSubmit={handleSubmit} className="space-y-6">
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Nazwa */}
                <div className="space-y-2 md:col-span-2">
                  <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                    <Code size={16} className="text-neutral-400" />
                    Nazwa projektu <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    name="name"
                    required
                    placeholder="np. Firmware ETA-Controller"
                    value={formData.name}
                    onChange={handleChange}
                    className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 outline-none transition-all text-neutral-900 dark:text-neutral-100"
                  />
                </div>

                {/* Wersja i Typ */}
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                    <GitBranch size={16} className="text-neutral-400" />
                    Wersja początkowa
                  </label>
                  <input
                    type="text"
                    name="version"
                    placeholder="v1.0"
                    value={formData.version}
                    onChange={handleChange}
                    className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 outline-none transition-all text-neutral-900 dark:text-neutral-100"
                  />
                </div>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                    Typ
                  </label>
                  <select
                    name="type"
                    value={formData.type}
                    onChange={handleChange}
                    className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 outline-none transition-all text-neutral-900 dark:text-neutral-100"
                  >
                    <option value="Firmware">Firmware</option>
                    <option value="Oprogramowanie PLC">Oprogramowanie PLC</option>
                    <option value="Web">Web (Frontend/Backend)</option>
                    <option value="Aplikacja Desktopowa">Aplikacja Desktopowa</option>
                    <option value="Inne">Inne</option>
                  </select>
                </div>

                {/* Technologia i Opis */}
                <div className="space-y-2 md:col-span-2">
                  <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                    Język / Technologia
                  </label>
                  <input
                    type="text"
                    name="tech"
                    placeholder="np. C, Python, JavaScript"
                    value={formData.tech}
                    onChange={handleChange}
                    className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 outline-none transition-all text-neutral-900 dark:text-neutral-100"
                  />
                </div>

                <div className="space-y-2 md:col-span-2">
                  <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                    <AlignLeft size={16} className="text-neutral-400" />
                    Opis
                  </label>
                  <textarea
                    name="description"
                    rows={3}
                    placeholder="Krótki opis projektu, cel, zastosowanie..."
                    value={formData.description}
                    onChange={handleChange}
                    className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 outline-none transition-all resize-none text-neutral-900 dark:text-neutral-100"
                  />
                </div>

                {/* Role */}
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                    <UserCheck size={16} className="text-neutral-400" />
                    Weryfikator
                  </label>
                  <select
                    name="verifier"
                    value={formData.verifier}
                    onChange={handleChange}
                    className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 outline-none transition-all text-neutral-900 dark:text-neutral-100"
                  >
                    <option value="">— brak —</option>
                    {users.map(u => (
                      <option key={u.id} value={u.id}>{u.full_name || u.username}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                    <UserCheck size={16} className="text-neutral-400" />
                    Zatwierdzający
                  </label>
                  <select
                    name="approver"
                    value={formData.approver}
                    onChange={handleChange}
                    className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 outline-none transition-all text-neutral-900 dark:text-neutral-100"
                  >
                    <option value="">— brak —</option>
                    {users.map(u => (
                      <option key={u.id} value={u.id}>{u.full_name || u.username}</option>
                    ))}
                  </select>
                </div>

              {/* Upload i URL Repo */}
                <div className="space-y-2 md:col-span-2">
                  <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                    URL Repozytorium (git/svn)
                  </label>
                  <div className="relative">
                    <LinkIcon className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
                    <input
                      type="url"
                      name="repoUrl"
                      placeholder="https://github.com/..."
                      value={formData.repoUrl}
                      onChange={handleChange}
                      className="w-full pl-10 pr-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 outline-none transition-all text-neutral-900 dark:text-neutral-100"
                    />
                  </div>
                </div>

                {!initialData && (
                  <div className="space-y-2 md:col-span-2">
                    <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                      Dodaj Pliki / Folder początkowy (Opcjonalnie)
                    </label>
                    <div 
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={handleFileDrop}
                      className="border-2 border-dashed border-neutral-300 dark:border-neutral-600 rounded-xl p-8 flex flex-col items-center justify-center text-center bg-neutral-50/50 dark:bg-neutral-900/50 hover:bg-orange-50/20 dark:hover:bg-orange-950/20 hover:border-orange-400 dark:hover:border-orange-600 transition-colors cursor-pointer group"
                    >
                      <div className="w-12 h-12 bg-white dark:bg-neutral-800 shadow-sm rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                        <UploadCloud className="text-orange-500" size={24} />
                      </div>
                      <p className="text-neutral-700 dark:text-neutral-300 font-medium mb-1">
                        Przeciągnij i upuść pliki lub foldery tutaj
                      </p>
                      <p className="text-sm text-neutral-500 mb-4">
                        aby dodać je do projektu
                      </p>
                      <div className="flex gap-3">
                        <label className="px-4 py-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-700 cursor-pointer shadow-sm text-sm font-medium transition-colors">
                          Wybierz pliki
                          <input type="file" multiple className="hidden" onChange={(e) => setFiles([...files, ...Array.from(e.target.files)])} />
                        </label>
                      </div>
                    </div>

                    {/* Opcjonalna data wgrania plików */}
                    {files.length > 0 && (
                      <div className="mt-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                            <Clock size={14} className="text-orange-500" />
                            Data i godzina wgrania plików <span className="font-normal text-neutral-400">(opcjonalnie)</span>
                          </label>
                          {formData.uploaded_at && !isSubmitting && (
                            <button
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, uploaded_at: '' }))}
                              className="text-xs text-neutral-400 hover:text-orange-500 transition-colors"
                            >
                              Użyj bieżącej daty
                            </button>
                          )}
                        </div>
                        <input
                          type="datetime-local"
                          name="uploaded_at"
                          disabled={isSubmitting}
                          value={formData.uploaded_at}
                          onChange={handleChange}
                          className="w-full px-3.5 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 outline-none transition-all text-neutral-900 dark:text-neutral-100 text-sm"
                        />
                      </div>
                    )}

                    {/* Lista plików ze statusem */}
                    {files.length > 0 && (
                      <div className="mt-4 space-y-2">
                        {files.map((file, idx) => {
                          const st = fileStatusMap[idx] || { status: 'pending', percent: 0 };
                          return (
                            <div key={idx} className="p-3 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl space-y-2">
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 overflow-hidden min-w-0">
                                  <div className={`p-2 rounded-lg shrink-0 ${
                                    st.status === 'completed'
                                      ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400'
                                      : st.status === 'uploading'
                                      ? 'bg-orange-50 dark:bg-orange-950/30 text-orange-600 dark:text-orange-400'
                                      : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300'
                                  }`}>
                                    {st.status === 'completed' ? (
                                      <CheckCircle2 size={18} />
                                    ) : st.status === 'uploading' ? (
                                      <Loader size={18} className="animate-spin text-orange-500" />
                                    ) : (
                                      <File size={18} />
                                    )}
                                  </div>
                                  <div className="truncate min-w-0">
                                    <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">{file.name}</p>
                                    <p className="text-xs text-neutral-500 font-mono">{formatBytes(file.size)}</p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  {st.status === 'completed' && (
                                    <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                                      Wgrano
                                    </span>
                                  )}
                                  {st.status === 'uploading' && (
                                    <span className="text-xs font-mono font-bold text-orange-600 dark:text-orange-400">
                                      {st.percent}%
                                    </span>
                                  )}
                                  {!isSubmitting && (
                                    <button 
                                      type="button" 
                                      onClick={() => removeFile(idx)}
                                      className="p-1.5 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                                    >
                                      <X size={16} />
                                    </button>
                                  )}
                                </div>
                              </div>
                              {st.status === 'uploading' && (
                                <div className="w-full bg-neutral-100 dark:bg-neutral-700 rounded-full h-1.5 overflow-hidden">
                                  <div 
                                    className="bg-orange-500 h-1.5 rounded-full transition-all duration-200" 
                                    style={{ width: `${st.percent}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

              </div>
            </form>
          </div>

          {/* Footer */}
          <div className="p-6 border-t border-neutral-100 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-800/50 flex flex-col gap-4">
            {uploadError && (
              <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl flex items-center gap-2 text-xs text-red-700 dark:text-red-400">
                <AlertCircle size={16} className="shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}

            {isSubmitting && (
              <div className="p-4 bg-white dark:bg-neutral-900/80 rounded-xl border border-orange-200 dark:border-orange-900/40 shadow-xs space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 truncate pr-2">
                    <Loader size={16} className="animate-spin text-orange-500 shrink-0" />
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200 truncate">
                      Wgrywanie: {uploadProgress.currentFile || 'Przygotowywanie...'} ({uploadProgress.currentFileIndex + 1}/{uploadProgress.totalFiles})
                    </span>
                  </div>
                  <span className="font-mono font-bold text-sm text-orange-600 dark:text-orange-400 shrink-0">
                    {uploadProgress.percent}%
                  </span>
                </div>

                <div className="w-full bg-neutral-200 dark:bg-neutral-700 rounded-full h-3 overflow-hidden shadow-inner">
                  <div 
                    className="h-3 rounded-full bg-orange-500 transition-all duration-300 relative" 
                    style={{ width: `${uploadProgress.percent}%` }}
                  >
                    <div className="absolute inset-0 bg-white/20 animate-pulse" />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between text-[11px] font-mono text-neutral-500 dark:text-neutral-400 pt-0.5">
                  <span>
                    Przesłano: {formatBytes(uploadProgress.loadedBytes)} / {formatBytes(uploadProgress.totalBytes)}
                  </span>
                  <div className="flex items-center gap-3">
                    {uploadProgress.speed > 0 && (
                      <span className="text-orange-600 dark:text-orange-400 font-semibold">
                        {formatBytes(uploadProgress.speed)}/s
                      </span>
                    )}
                    {uploadProgress.eta > 0 && (
                      <span>
                        Pozostało: ~{formatSeconds(uploadProgress.eta)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
            
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2 text-neutral-700 dark:text-neutral-300 font-medium hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg transition-colors disabled:opacity-50 text-sm"
              >
                Anuluj
              </button>
              <button
                type="submit"
                form="new-software-form"
                disabled={isSubmitting}
                className="px-5 py-2.5 bg-orange-500 hover:bg-orange-600 disabled:bg-orange-300 dark:disabled:bg-orange-800 text-white font-medium rounded-xl shadow-sm transition-colors flex items-center gap-2 text-sm"
              >
                {isSubmitting ? <Loader size={18} className="animate-spin" /> : <Code size={18} />}
                {isSubmitting ? `Wgrywanie (${uploadProgress.percent}%)...` : (initialData ? 'Zapisz zmiany' : 'Utwórz projekt')}
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
      )}
    </AnimatePresence>
  );
};

export default SoftwareProjectModal;
