import React, { useState, useEffect, useRef } from 'react';
import useAuthStore from '../store/authStore';
import { 
  X, UploadCloud, File, Plus, Loader, CheckCircle2, AlertCircle, 
  Layers, GitBranch, HardDrive, ArrowUpCircle, Edit3, Clock
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import API_URL from '../config';
import toast from 'react-hot-toast';
import { uploadFileChunked, formatBytes, formatSeconds } from '../utils/chunkedUpload';

const SoftwareIterationModal = ({ 
  isOpen, 
  onClose, 
  projectId, 
  iterations = [], 
  iterationToEdit = null, 
  onSave 
}) => {
  const [mode, setMode] = useState('new_iteration'); // 'new_iteration' | 'files_only'
  const [formData, setFormData] = useState({
    version: '',
    changelog: '',
    iteration_id: '',
    uploaded_at: ''
  });

  const [files, setFiles] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const abortControllerRef = useRef(null);

  // Postęp wysyłania (ogólny i per plik)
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
      if (iterationToEdit) {
        setMode('new_iteration');
        setFormData({
          version: iterationToEdit.version || '',
          changelog: iterationToEdit.changelog || '',
          iteration_id: String(iterationToEdit.id),
          uploaded_at: ''
        });
      } else {
        setMode('new_iteration');
        setFormData({ version: '', changelog: '', iteration_id: '', uploaded_at: '' });
      }
      setFiles([]);
      setIsSubmitting(false);
      setUploadError(null);
      setFileStatusMap({});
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
    }
  }, [isOpen, iterationToEdit]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleFileDrop = (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const droppedFiles = Array.from(e.dataTransfer.files);
      setFiles(prev => [...prev, ...droppedFiles]);
    }
  };

  const removeFile = (index) => {
    if (isSubmitting) return;
    setFiles(prev => prev.filter((_, i) => i !== index));
    setFileStatusMap(prev => {
      const next = { ...prev };
      delete next[index];
      return next;
    });
  };

  const totalFilesSize = files.reduce((acc, f) => acc + (f.size || 0), 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const headers = { 
      Authorization: `Bearer ${localStorage.getItem('token')}`,
      'Content-Type': 'application/json'
    };

    // Tryb edycji istniejącej iteracji
    if (iterationToEdit) {
      if (!formData.version.trim()) {
        toast.error('Wersja iteracji jest wymagana');
        return;
      }
      setIsSubmitting(true);
      try {
        await axios.put(`${API_URL}/software/iterations/${iterationToEdit.id}`, {
          version: formData.version,
          changelog: formData.changelog
        }, { headers });

        toast.success(`Zaktualizowano iterację "${formData.version}"`);
        if (onSave) onSave();
        onClose();
      } catch (err) {
        console.error('Błąd aktualizacji iteracji:', err);
        const msg = err?.response?.data?.message || err.message || 'Błąd zapisu zmian';
        toast.error(msg);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (mode === 'new_iteration' && !formData.version.trim()) {
      toast.error('Podaj numer lub nazwę wersji');
      return;
    }

    if (files.length === 0 && mode === 'files_only') {
      toast.error('Wybierz co najmniej jeden plik do wgrania');
      return;
    }

    setIsSubmitting(true);
    setUploadError(null);
    abortControllerRef.current = new AbortController();

    const totalBytesAll = totalFilesSize;
    let accumulatedBytes = 0;
    const overallStartTime = Date.now();
    const uploadedRecords = [];

    // Inicjalizacja statusu plików
    const initialStatus = {};
    files.forEach((f, idx) => {
      initialStatus[idx] = { status: 'pending', percent: 0, loaded: 0, total: f.size };
    });
    setFileStatusMap(initialStatus);

    try {
      // 1. Wgrywanie plików za pomocą Chunked Upload (obsługa dużych repo / zip > 100MB)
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
          signal: abortControllerRef.current?.signal,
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

      setUploadProgress(prev => ({
        ...prev,
        percent: 100,
        loadedBytes: totalBytesAll,
        eta: 0
      }));

      // 2. Utworzenie iteracji lub przypisanie plików do projektu
      const customUploadedAtIso = formData.uploaded_at
        ? new Date(formData.uploaded_at).toISOString()
        : undefined;

      if (mode === 'new_iteration') {
        await axios.post(`${API_URL}/software/projects/${projectId}/iterations`, {
          version: formData.version,
          changelog: formData.changelog,
          uploadedFiles: uploadedRecords,
          ...(customUploadedAtIso ? { uploaded_at: customUploadedAtIso } : {})
        }, { headers });

        toast.success(`Utworzono iterację ${formData.version} (${uploadedRecords.length} plików)`);
      } else {
        await axios.post(`${API_URL}/software/projects/${projectId}/files`, {
          iteration_id: formData.iteration_id || null,
          uploadedFiles: uploadedRecords,
          ...(customUploadedAtIso ? { uploaded_at: customUploadedAtIso } : {})
        }, { headers });

        toast.success(`Wgrano ${uploadedRecords.length} plik(ów) do projektu`);
      }

      if (onSave) onSave();
      onClose();
    } catch (error) {
      console.error('Błąd podczas zapisywania iteracji/plików:', error);
      const msg = error?.response?.data?.message || error.message || 'Wystąpił błąd podczas wgrywania plików';
      setUploadError(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    if (isSubmitting) {
      if (window.confirm('Czy na pewno chcesz przerwać trwające przesyłanie plików?')) {
        if (abortControllerRef.current) {
          abortControllerRef.current.abort();
        }
        setIsSubmitting(false);
        onClose();
      }
    } else {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
      <motion.div 
        key="software-iteration-modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
        onClick={(e) => { 
          if (e.target === e.currentTarget && !isSubmitting && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) {
            onClose();
          }
        }}
      >
        <motion.div 
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[92vh] border border-neutral-200 dark:border-neutral-700"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b border-neutral-100 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-800/50">
            <div>
              <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                {iterationToEdit ? (
                  <>
                    <Edit3 className="text-orange-500" size={24} />
                    Edytuj Iterację: {iterationToEdit.version}
                  </>
                ) : (
                  <>
                    <UploadCloud className="text-orange-500" size={24} />
                    Dodaj pliki / Iterację
                  </>
                )}
              </h2>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
                {iterationToEdit 
                  ? 'Zmień numer wersji lub opis zmian (changelog) dla tej iteracji.' 
                  : 'Wgrywaj pliki oprogramowania, archiwa repozytorium oraz paczki ZIP bez ograniczeń rozmiaru.'}
              </p>
            </div>
            <button
              onClick={handleCancel}
              className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors"
              title="Zamknij"
            >
              <X size={20} />
            </button>
          </div>

          {/* Tryb: Nowa iteracja vs Tylko pliki (widoczny tylko gdy nie edytujemy istniejącej) */}
          {!iterationToEdit && (
            <div className="px-6 pt-4 pb-0 bg-neutral-50/30 dark:bg-neutral-900/20 border-b border-neutral-100 dark:border-neutral-700">
              <div className="flex gap-2 p-1 bg-neutral-100 dark:bg-neutral-900/60 rounded-xl max-w-md">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setMode('new_iteration')}
                  className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                    mode === 'new_iteration'
                      ? 'bg-white dark:bg-neutral-800 text-orange-600 dark:text-orange-400 shadow-sm'
                      : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
                  }`}
                >
                  <Layers size={14} />
                  Nowa Iteracja
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setMode('files_only')}
                  className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                    mode === 'files_only'
                      ? 'bg-white dark:bg-neutral-800 text-orange-600 dark:text-orange-400 shadow-sm'
                      : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
                  }`}
                >
                  <HardDrive size={14} />
                  Tylko Pliki (do projektu)
                </button>
              </div>
            </div>
          )}

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
            <form id="iteration-form" onSubmit={handleSubmit} className="space-y-6">

              {uploadError && (
                <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl flex items-start gap-3 text-red-700 dark:text-red-400">
                  <AlertCircle size={20} className="shrink-0 mt-0.5" />
                  <div className="text-sm">
                    <p className="font-semibold">Błąd podczas wysyłania</p>
                    <p className="mt-0.5 text-xs opacity-90">{uploadError}</p>
                  </div>
                </div>
              )}
              
              {mode === 'new_iteration' ? (
                <>
                  {/* Wersja */}
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                      Wersja iteracji <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      name="version"
                      required
                      disabled={isSubmitting}
                      placeholder="np. v1.2.0, build-405, release-2026.1"
                      value={formData.version}
                      onChange={handleChange}
                      className="w-full px-4 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 outline-none transition-all text-neutral-900 dark:text-neutral-100 font-mono text-sm"
                    />
                  </div>

                  {/* Changelog */}
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                      Opis zmian / Changelog
                    </label>
                    <textarea
                      name="changelog"
                      rows={iterationToEdit ? 6 : 3}
                      disabled={isSubmitting}
                      placeholder="Opisz co zostało dodane, zmienione lub naprawione w tej iteracji..."
                      value={formData.changelog}
                      onChange={handleChange}
                      className="w-full px-4 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 outline-none transition-all resize-none text-neutral-900 dark:text-neutral-100 text-sm"
                    />
                  </div>
                </>
              ) : (
                /* Wybór iteracji przy wgrywaniu samych plików */
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                    <GitBranch size={16} className="text-orange-500" />
                    Przypisz pliki do iteracji (opcjonalnie)
                  </label>
                  <select
                    name="iteration_id"
                    disabled={isSubmitting}
                    value={formData.iteration_id}
                    onChange={handleChange}
                    className="w-full px-4 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 outline-none transition-all text-neutral-900 dark:text-neutral-100 text-sm"
                  >
                    <option value="">— Główne pliki projektu (bez przypisanej iteracji) —</option>
                    {iterations.map(it => (
                      <option key={it.id} value={it.id}>
                        Iteracja: {it.version || `#${it.id}`} {it.changelog ? `- ${it.changelog.slice(0, 40)}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Opcjonalna własna data i godzina wgrania plików */}
              {!iterationToEdit && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                      <Clock size={16} className="text-orange-500" />
                      Data i godzina wgrania plików <span className="text-xs font-normal text-neutral-400">(opcjonalnie)</span>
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
                    className="w-full px-4 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 outline-none transition-all text-neutral-900 dark:text-neutral-100 text-sm"
                  />
                  <p className="text-[11px] text-neutral-400">
                    Pozostaw puste, aby zapisać bieżącą datę i godzinę wgrania.
                  </p>
                </div>
              )}

              {/* Pliki dropzone (tylko przy dodawaniu, nie przy samej edycji metadanych) */}
              {!iterationToEdit && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                      Pliki oprogramowania {mode === 'files_only' && <span className="text-red-500">*</span>}
                    </label>
                    {files.length > 0 && (
                      <span className="text-xs font-mono font-medium text-orange-700 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800/60 px-2.5 py-0.5 rounded-full">
                        Łącznie: {formatBytes(totalFilesSize)} ({files.length} {files.length === 1 ? 'plik' : 'pliki'})
                      </span>
                    )}
                  </div>

                  <div 
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={handleFileDrop}
                    className={`border-2 border-dashed rounded-2xl p-6 sm:p-8 flex flex-col items-center justify-center text-center transition-all ${
                      isSubmitting 
                        ? 'opacity-60 pointer-events-none border-neutral-300 dark:border-neutral-700' 
                        : 'border-neutral-300 dark:border-neutral-600 hover:border-orange-400 dark:hover:border-orange-500 bg-neutral-50/50 dark:bg-neutral-900/30 hover:bg-orange-50/20 dark:hover:bg-orange-950/10 cursor-pointer group'
                    }`}
                  >
                    <div className="w-14 h-14 bg-white dark:bg-neutral-800 shadow-sm rounded-2xl flex items-center justify-center mb-3 group-hover:scale-105 transition-transform border border-neutral-200/80 dark:border-neutral-700">
                      <ArrowUpCircle className="text-orange-500" size={28} />
                    </div>
                    <p className="text-neutral-800 dark:text-neutral-200 font-semibold mb-1">
                      Przeciągnij i upuść pliki, foldery lub archiwum ZIP / repozytorium
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4 max-w-sm">
                      Obsługa dużych plików powyżej 100MB (upload fragmentami po 5MB ze wznawianiem)
                    </p>
                    <div className="flex gap-3">
                      <label className="px-4 py-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-700 cursor-pointer shadow-sm text-sm font-medium transition-colors inline-flex items-center gap-2">
                        <Plus size={16} />
                        Wybierz pliki
                        <input 
                          type="file" 
                          multiple 
                          disabled={isSubmitting}
                          className="hidden" 
                          onChange={(e) => {
                            if (e.target.files) {
                              setFiles([...files, ...Array.from(e.target.files)]);
                            }
                          }} 
                        />
                      </label>
                    </div>
                  </div>

                  {/* Lista wybranych plików */}
                  {files.length > 0 && (
                    <div className="mt-4 space-y-2">
                      <div className="text-xs font-semibold uppercase tracking-wider text-neutral-400 px-1">
                        Kolejka plików do wgrania:
                      </div>
                      {files.map((file, idx) => {
                        const st = fileStatusMap[idx] || { status: 'pending', percent: 0 };
                        return (
                          <div 
                            key={idx} 
                            className="p-3 bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-xs space-y-2"
                          >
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
                                  <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                                    {file.name}
                                  </p>
                                  <p className="text-xs text-neutral-500 font-mono">
                                    {formatBytes(file.size)}
                                  </p>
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
                                {st.status === 'pending' && (
                                  <span className="text-xs text-neutral-400">
                                    Oczekuje
                                  </span>
                                )}
                                {!isSubmitting && (
                                  <button 
                                    type="button" 
                                    onClick={() => removeFile(idx)}
                                    className="p-1.5 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                                    title="Usuń z kolejki"
                                  >
                                    <X size={16} />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Mikro pasek postępu per plik */}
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

            </form>
          </div>

          {/* Główny pasek postępu (Progress Bar) oraz Footer */}
          <div className="p-6 border-t border-neutral-100 dark:border-neutral-700 bg-neutral-50/80 dark:bg-neutral-800/80 flex flex-col gap-4">
            
            {/* Pełny wskaźnik i pomarańczowy pasek postępu podczas przesyłania */}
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

                {/* Firmowy pomarańczowy pasek postępu */}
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
            
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs text-neutral-400 dark:text-neutral-500">
                {isSubmitting ? (
                  <span className="text-orange-600 dark:text-orange-400 font-medium animate-pulse">
                    Trwa przesyłanie fragmentów (nie zamykaj okna)...
                  </span>
                ) : (
                  <span>Obsługiwany każdy format i rozmiar pliku</span>
                )}
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-4 py-2 text-neutral-700 dark:text-neutral-300 font-medium hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl transition-colors text-sm"
                >
                  {isSubmitting ? 'Przerwij' : 'Anuluj'}
                </button>
                <button
                  type="submit"
                  form="iteration-form"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 bg-orange-500 hover:bg-orange-600 disabled:bg-orange-300 dark:disabled:bg-orange-800 text-white font-medium rounded-xl shadow-sm transition-colors flex items-center gap-2 text-sm"
                >
                  {isSubmitting ? (
                    <>
                      <Loader size={18} className="animate-spin" />
                      <span>Wgrywanie ({uploadProgress.percent}%)...</span>
                    </>
                  ) : iterationToEdit ? (
                    <>
                      <CheckCircle2 size={18} />
                      <span>Zapisz zmiany</span>
                    </>
                  ) : (
                    <>
                      <UploadCloud size={18} />
                      <span>{mode === 'new_iteration' ? 'Wrzuć jako nową iterację' : 'Wgraj pliki do projektu'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>
      )}
    </AnimatePresence>
  );
};

export default SoftwareIterationModal;
