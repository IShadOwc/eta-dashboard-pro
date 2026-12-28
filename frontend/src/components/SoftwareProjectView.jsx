import React, { useState, useEffect } from 'react';
import { 
  ArrowLeft, Edit2, Download, Trash2, CheckCircle2, Circle, File, Folder, 
  Clock, User, ChevronRight, XCircle, Archive, Tag, UploadCloud, Plus, 
  Code, GitBranch, AlertCircle, Loader2, Calendar, RotateCcw, RefreshCw
} from 'lucide-react';
import SoftwareIterationModal from './SoftwareIterationModal';
import SoftwareQaTicketsTab from './qa/SoftwareQaTicketsTab';
import SoftwareProjectModal from './SoftwareProjectModal';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import API_URL from '../config';
import useAuthStore from '../store/authStore';
import toast from 'react-hot-toast';
import { formatBytes } from '../utils/chunkedUpload';

const pipelineStages = [
  { id: 'Draft', label: 'Draft' },
  { id: 'Development', label: 'Development' },
  { id: 'Testing', label: 'Testing' },
  { id: 'To verify', label: 'To verify' },
  { id: 'Approved', label: 'Approved' },
  { id: 'Released', label: 'Released' },
];

const terminalStatuses = [
  { id: 'Deprecated', label: 'Deprecated', icon: Archive },
  { id: 'Rejected', label: 'Rejected', icon: XCircle },
];

const toDateTimeLocalValue = (dateInput) => {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const SoftwareProjectView = ({ project, onBack, onUpdate }) => {
  const { user, hasPermission } = useAuthStore();
  const canWrite = hasPermission('software', 'write');
  const isAdmin = !!(user?.is_admin || user?.role === 'admin');
  const canManage = canWrite || isAdmin;

  const [activeTab, setActiveTab] = useState('iterations');
  const [qaOpenCount, setQaOpenCount] = useState(0);
  const [currentStatus, setCurrentStatus] = useState(project.status);
  const [statusToConfirm, setStatusToConfirm] = useState(null);
  const [statusComment, setStatusComment] = useState('');
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [isIterationModalOpen, setIsIterationModalOpen] = useState(false);
  const [iterationToEdit, setIterationToEdit] = useState(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [fileToEditDate, setFileToEditDate] = useState(null);
  const [editDateValue, setEditDateValue] = useState('');
  const [isSavingFileDate, setIsSavingFileDate] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState({});
  const [detailedProject, setDetailedProject] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchProjectDetails = async () => {
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      const res = await axios.get(`${API_URL}/software/projects/${project.id}`, { headers });
      setDetailedProject(res.data);
      setCurrentStatus(res.data.status);
    } catch (error) {
      console.error('Błąd pobierania szczegółów projektu', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjectDetails();
  }, [project.id]);

  const handleStatusClick = (newStatus) => {
    if (!canWrite) return;
    if (newStatus === currentStatus) return;
    setStatusToConfirm(newStatus);
    setStatusComment('');
  };

  const handleConfirmStatusChange = async () => {
    if (!statusToConfirm) return;
    try {
      setIsUpdatingStatus(true);
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.put(
        `${API_URL}/software/projects/${project.id}/status`, 
        { status: statusToConfirm, comment: statusComment }, 
        { headers }
      );
      
      const targetStatus = statusToConfirm;
      setCurrentStatus(targetStatus);
      setDetailedProject(prev => prev ? ({ ...prev, status: targetStatus }) : null);
      toast.success(`Zmieniono status projektu na "${targetStatus}"`);
      
      setStatusToConfirm(null);
      setStatusComment('');
      
      if (onUpdate) onUpdate(targetStatus);
      await fetchProjectDetails();
    } catch (error) {
      console.error('Błąd zmiany statusu', error);
      toast.error('Nie udało się zmienić statusu projektu');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const downloadFile = async (fileId, fileName) => {
    try {
      setDownloadProgress(prev => ({ ...prev, [fileId]: 1 }));
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      
      const response = await axios.get(`${API_URL}/software/download/${fileId}`, {
        headers,
        responseType: 'blob',
        onDownloadProgress: (progressEvent) => {
          if (progressEvent.total) {
            const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            setDownloadProgress(prev => ({ ...prev, [fileId]: percentCompleted }));
          }
        }
      });
      
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      
      setTimeout(() => {
        setDownloadProgress(prev => {
          const newProgress = { ...prev };
          delete newProgress[fileId];
          return newProgress;
        });
      }, 2000);
    } catch (error) {
      console.error('Błąd pobierania pliku', error);
      toast.error('Błąd podczas pobierania pliku');
      setDownloadProgress(prev => {
        const newProgress = { ...prev };
        delete newProgress[fileId];
        return newProgress;
      });
    }
  };

  const handleDeleteProject = async () => {
    if (!window.confirm('Czy na pewno chcesz przenieść ten projekt oprogramowania do kosza?')) return;
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.delete(`${API_URL}/software/projects/${project.id}`, { headers });
      toast.success('Projekt przeniesiono do kosza');
      if (onBack) onBack();
      if (onUpdate) onUpdate();
    } catch (error) {
      console.error('Błąd usuwania projektu', error);
      toast.error('Nie udało się przenieść projektu do kosza');
    }
  };

  // Przenoszenie pliku do kosza
  const handleTrashFile = async (file) => {
    if (!canManage) return;
    if (!window.confirm(`Czy na pewno chcesz przenieść plik "${file.original_name}" do kosza?\n\n(Będzie można go w każdej chwili przywrócić w zakładce "Kosz")`)) return;
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.delete(`${API_URL}/software/files/${file.id}`, { headers });
      toast.success(`Plik "${file.original_name}" przeniesiono do kosza`);
      await fetchProjectDetails();
      if (onUpdate) onUpdate();
    } catch (error) {
      console.error('Błąd usuwania pliku', error);
      toast.error(error.response?.data?.message || 'Nie udało się przenieść pliku do kosza');
    }
  };

  // Przywracanie pliku z kosza
  const handleRestoreFile = async (file) => {
    if (!canManage) return;
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.post(`${API_URL}/software/files/${file.id}/restore`, {}, { headers });
      toast.success(`Przywrócono plik "${file.original_name}"`);
      await fetchProjectDetails();
      if (onUpdate) onUpdate();
    } catch (error) {
      console.error('Błąd przywracania pliku', error);
      toast.error(error.response?.data?.message || 'Nie udało się przywrócić pliku');
    }
  };

  // Trwałe usunięcie pliku
  const handlePurgeFile = async (file) => {
    if (!canManage) return;
    if (!window.confirm(`Czy na pewno chcesz TRWALE i BEZPOWROTNIE usunąć plik "${file.original_name}" z serwera i bazy?\n\nTej operacji nie można cofnąć!`)) return;
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.delete(`${API_URL}/software/files/${file.id}/permanent`, { headers });
      toast.success(`Plik "${file.original_name}" został trwale usunięty`);
      await fetchProjectDetails();
      if (onUpdate) onUpdate();
    } catch (error) {
      console.error('Błąd trwałego usuwania pliku', error);
      toast.error(error.response?.data?.message || 'Nie udało się trwale usunąć pliku');
    }
  };

  // Przenoszenie iteracji do kosza
  const handleTrashIteration = async (iteration) => {
    if (!canManage) return;
    if (!window.confirm(`Czy na pewno chcesz przenieść iterację "${iteration.version}" oraz jej pliki do kosza?\n\n(Będzie można ją w każdej chwili przywrócić w zakładce "Kosz")`)) return;
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.delete(`${API_URL}/software/iterations/${iteration.id}`, { headers });
      toast.success(`Iterację "${iteration.version}" przeniesiono do kosza`);
      await fetchProjectDetails();
      if (onUpdate) onUpdate();
    } catch (error) {
      console.error('Błąd usuwania iteracji', error);
      toast.error(error.response?.data?.message || 'Nie udało się przenieść iteracji do kosza');
    }
  };

  // Przywracanie iteracji z kosza
  const handleRestoreIteration = async (iteration) => {
    if (!canManage) return;
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.post(`${API_URL}/software/iterations/${iteration.id}/restore`, {}, { headers });
      toast.success(`Przywrócono iterację "${iteration.version}" oraz jej pliki`);
      await fetchProjectDetails();
      if (onUpdate) onUpdate();
    } catch (error) {
      console.error('Błąd przywracania iteracji', error);
      toast.error(error.response?.data?.message || 'Nie udało się przywrócić iteracji');
    }
  };

  // Trwałe usunięcie iteracji
  const handlePurgeIteration = async (iteration) => {
    if (!canManage) return;
    if (!window.confirm(`Czy na pewno chcesz TRWALE i BEZPOWROTNIE usunąć iterację "${iteration.version}"?\n\nTej operacji nie można cofnąć!`)) return;
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.delete(`${API_URL}/software/iterations/${iteration.id}/permanent`, { headers });
      toast.success(`Iteracja "${iteration.version}" została trwale usunięta`);
      await fetchProjectDetails();
      if (onUpdate) onUpdate();
    } catch (error) {
      console.error('Błąd trwałego usuwania iteracji', error);
      toast.error(error.response?.data?.message || 'Nie udało się trwale usunąć iteracji');
    }
  };

  const handleOpenEditIteration = (iteration) => {
    setIterationToEdit(iteration);
    setIsIterationModalOpen(true);
  };

  const handleOpenNewIteration = () => {
    setIterationToEdit(null);
    setIsIterationModalOpen(true);
  };

  const handleAssignIteration = async (fileId, iterationId) => {
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.put(`${API_URL}/software/files/${fileId}`, { iteration_id: iterationId || null }, { headers });
      toast.success('Zaktualizowano powiązanie pliku');
      fetchProjectDetails();
    } catch (error) {
      console.error('Błąd przypisywania pliku do iteracji', error);
      toast.error('Nie udało się zapisać zmiany iteracji');
    }
  };

  const handleOpenEditFileDate = (file) => {
    if (!canManage) return;
    setFileToEditDate(file);
    setEditDateValue(toDateTimeLocalValue(file.createdAt));
  };

  const handleShiftEditDate = (hoursDelta) => {
    const base = editDateValue ? new Date(editDateValue) : new Date(fileToEditDate?.createdAt || Date.now());
    if (Number.isNaN(base.getTime())) return;
    const shifted = new Date(base.getTime() + hoursDelta * 60 * 60 * 1000);
    setEditDateValue(toDateTimeLocalValue(shifted));
  };

  const handleSaveFileDate = async (e) => {
    e.preventDefault();
    if (!fileToEditDate || !editDateValue) {
      toast.error('Wybierz poprawną datę i godzinę');
      return;
    }
    const parsed = new Date(editDateValue);
    if (Number.isNaN(parsed.getTime())) {
      toast.error('Nieprawidłowy format daty');
      return;
    }
    try {
      setIsSavingFileDate(true);
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.put(
        `${API_URL}/software/files/${fileToEditDate.id}`,
        { uploaded_at: parsed.toISOString() },
        { headers }
      );
      toast.success(`Zaktualizowano czas wgrania pliku "${fileToEditDate.original_name}"`);
      setFileToEditDate(null);
      setEditDateValue('');
      await fetchProjectDetails();
      if (onUpdate) onUpdate();
    } catch (error) {
      console.error('Błąd edycji daty pliku', error);
      toast.error(error.response?.data?.message || 'Nie udało się zapisać daty wgrania');
    } finally {
      setIsSavingFileDate(false);
    }
  };

  const projectFiles = detailedProject?.files || [];
  const projectIterations = detailedProject?.iterations || [];
  const deletedFiles = detailedProject?.deletedFiles || [];
  const deletedIterations = detailedProject?.deletedIterations || [];
  const totalTrashCount = deletedFiles.length + deletedIterations.length;

  const tabs = [
    { id: 'iterations', label: `Iteracje (${projectIterations.length})` },
    { id: 'files', label: `Wszystkie pliki (${projectFiles.length})` },
    { id: 'qa', label: `Zgłoszenia QA${qaOpenCount > 0 ? ` (${qaOpenCount})` : ''}` },
    { id: 'trash', label: `Kosz (${totalTrashCount})` },
    { id: 'pending', label: 'Oczekujące' },
    { id: 'history', label: 'Historia' },
  ];

  if (loading && !detailedProject) {
    return (
      <div className="bg-white dark:bg-neutral-800 rounded-xl shadow-sm border border-neutral-200 dark:border-neutral-700 h-full flex items-center justify-center p-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-orange-500"></div>
      </div>
    );
  }

  const displayProject = detailedProject || project;

  return (
    <div className="bg-white dark:bg-neutral-800 rounded-xl shadow-sm border border-neutral-200 dark:border-neutral-700 h-full flex flex-col">
      {/* Top Navigation */}
      <div className="flex items-center justify-between p-4 border-b border-neutral-100 dark:border-neutral-700">
        <button 
          onClick={onBack}
          className="flex items-center gap-2 text-neutral-500 hover:text-orange-600 dark:hover:text-orange-400 font-medium transition-colors px-2.5 py-1.5 rounded-lg hover:bg-orange-50 dark:hover:bg-orange-950/20"
        >
          <ArrowLeft size={18} />
          Wróć do listy
        </button>
        {canManage && (
          <div className="flex gap-2">
            <button 
              onClick={() => setIsEditModalOpen(true)}
              className="p-2 text-neutral-400 hover:text-orange-600 dark:hover:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-950/20 rounded-lg transition-colors"
              title="Edytuj projekt"
            >
              <Edit2 size={18} />
            </button>
            <button 
              onClick={handleDeleteProject}
              className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg transition-colors"
              title="Przenieś projekt do kosza"
            >
              <Trash2 size={18} />
            </button>
          </div>
        )}
      </div>

      {/* Header Info */}
      <div className="p-6 border-b border-neutral-100 dark:border-neutral-700">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">{displayProject.name}</h1>
              <span className="bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-800/60 px-3 py-1 rounded-full text-sm font-bold font-mono">
                {displayProject.version}
              </span>
            </div>
            <p className="text-neutral-500 dark:text-neutral-400 max-w-2xl">
              {displayProject.description}
            </p>
            <div className="flex items-center gap-4 mt-4 text-sm text-neutral-500 dark:text-neutral-400">
              <div className="flex items-center gap-1.5 bg-neutral-50 dark:bg-neutral-900 px-2 py-1 rounded-md border border-neutral-200 dark:border-neutral-700">
                <Tag size={14} className="text-orange-500" /> {displayProject.type}
              </div>
              <div className="flex items-center gap-1.5 bg-neutral-50 dark:bg-neutral-900 px-2 py-1 rounded-md border border-neutral-200 dark:border-neutral-700">
                <Code size={14} className="text-orange-500" /> {displayProject.tech}
              </div>
            </div>
          </div>
          
          {canManage && (
            <button
              onClick={handleOpenNewIteration}
              className="flex items-center gap-2 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-lg font-medium transition-colors shadow-sm whitespace-nowrap"
            >
              <UploadCloud size={18} />
              Dodaj pliki / Iterację
            </button>
          )}
        </div>

        {/* Status Pipeline */}
        <div className="bg-neutral-50/80 dark:bg-neutral-900/40 rounded-xl p-4 border border-neutral-200/80 dark:border-neutral-700/60 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <h3 className="text-xs uppercase font-bold text-neutral-500 dark:text-neutral-400 tracking-wider">
                Status Projektu
              </h3>
              <span className="text-neutral-300 dark:text-neutral-600">•</span>
              <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                currentStatus === 'Rejected' 
                  ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800'
                  : currentStatus === 'Deprecated'
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800'
                  : currentStatus === 'Approved' || currentStatus === 'Released'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                  : 'bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 border-orange-200 dark:border-orange-800'
              }`}>
                {currentStatus}
              </span>
            </div>
            {canWrite && (
              <span className="text-[11px] text-neutral-400">
                Kliknij etap, aby zmienić status
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Główna ścieżka cyklu życia (Pipeline) */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {pipelineStages.map((stage, index) => {
                const isActive = currentStatus === stage.id;
                const isTerminalActive = terminalStatuses.some(t => t.id === currentStatus);
                const currentStageIndex = pipelineStages.findIndex(s => s.id === currentStatus);
                const isPast = !isTerminalActive && currentStageIndex > index;

                let btnStyles = 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700/70 hover:border-neutral-300 dark:hover:border-neutral-600';

                if (isActive) {
                  if (stage.id === 'Approved' || stage.id === 'Released') {
                    btnStyles = 'bg-emerald-600 text-white border-emerald-500 shadow-sm font-semibold';
                  } else if (stage.id === 'Draft') {
                    btnStyles = 'bg-neutral-800 text-white border-neutral-700 shadow-sm font-semibold';
                  } else {
                    btnStyles = 'bg-orange-500 text-white border-orange-500 shadow-sm font-semibold';
                  }
                } else if (isPast) {
                  btnStyles = 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800/60 hover:bg-emerald-100/60';
                }

                return (
                  <React.Fragment key={stage.id}>
                    <button
                      disabled={!canWrite}
                      onClick={() => handleStatusClick(stage.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium border transition-all flex items-center gap-1.5 ${btnStyles} ${canWrite ? 'cursor-pointer hover:opacity-90' : 'cursor-default'}`}
                      title={canWrite ? `Zmień status na: ${stage.label}` : stage.label}
                    >
                      {(isActive || isPast) ? (
                        <CheckCircle2 size={15} className={`shrink-0 ${isActive ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'}`} />
                      ) : (
                        <Circle size={14} className="opacity-40 shrink-0" />
                      )}
                      <span>{stage.label}</span>
                    </button>

                    {index < pipelineStages.length - 1 && (
                      <ChevronRight size={15} className="text-neutral-300 dark:text-neutral-600 shrink-0" />
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {/* Separator przed statusami specjalnymi */}
            <div className="h-6 w-px bg-neutral-200 dark:bg-neutral-700 mx-2 hidden sm:block shrink-0" />

            {/* Statusy specjalne / wyjątkowe */}
            <div className="flex items-center gap-2">
              {terminalStatuses.map((term) => {
                const isActive = currentStatus === term.id;
                const IconComponent = term.icon;

                let termStyles = 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700/70 hover:border-neutral-300 dark:hover:border-neutral-600';

                if (isActive) {
                  if (term.id === 'Rejected') {
                    termStyles = 'bg-red-600 text-white border-red-500 shadow-sm font-semibold';
                  } else {
                    termStyles = 'bg-amber-600 text-white border-amber-500 shadow-sm font-semibold';
                  }
                } else {
                  if (term.id === 'Rejected') {
                    termStyles = 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700/70 hover:text-red-600 dark:hover:text-red-400 hover:border-red-300 dark:hover:border-red-800/60';
                  } else {
                    termStyles = 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700/70 hover:text-amber-600 dark:hover:text-amber-400 hover:border-amber-300 dark:hover:border-amber-800/60';
                  }
                }

                return (
                  <button
                    key={term.id}
                    disabled={!canWrite}
                    onClick={() => handleStatusClick(term.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium border transition-all flex items-center gap-1.5 ${termStyles} ${canWrite ? 'cursor-pointer hover:opacity-90' : 'cursor-default'}`}
                    title={canWrite ? `Zmień status na: ${term.label}` : term.label}
                  >
                    <IconComponent size={15} className={`shrink-0 ${isActive ? 'text-white' : ''}`} />
                    <span>{term.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex px-6 border-b border-neutral-100 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-800/50 overflow-x-auto custom-scrollbar">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-6 py-4 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === tab.id 
                ? 'border-orange-500 text-orange-600 dark:text-orange-400' 
                : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200 hover:border-neutral-300 dark:hover:border-neutral-600'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="p-6 flex-1 overflow-y-auto custom-scrollbar bg-neutral-50/30 dark:bg-neutral-900/30">
        
        {/* TAB: ITERACJE */}
        {activeTab === 'iterations' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-lg font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-2">
                <GitBranch className="text-orange-500" />
                Historia iteracji i wydań
              </h3>
              {canManage && (
                <button
                  onClick={handleOpenNewIteration}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-orange-500 hover:bg-orange-600 text-white rounded-lg text-xs font-semibold transition-colors shadow-sm"
                >
                  <Plus size={16} />
                  Nowa iteracja
                </button>
              )}
            </div>
            
            {projectIterations.length === 0 ? (
              <div className="text-center py-12 bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-8">
                <UploadCloud className="mx-auto h-12 w-12 text-neutral-400 mb-3" />
                <h3 className="text-lg font-medium text-neutral-900 dark:text-neutral-100">Brak iteracji</h3>
                <p className="text-neutral-500 mb-4">Nie dodano jeszcze żadnych iteracji do tego projektu.</p>
                {canManage && (
                  <button
                    onClick={handleOpenNewIteration}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-lg font-medium transition-colors shadow-sm"
                  >
                    <Plus size={18} />
                    Dodaj pierwszą iterację
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-6 relative before:absolute before:inset-0 before:ml-5 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-neutral-200 dark:before:bg-neutral-700">
                {projectIterations.map((iteration) => {
                  const iterFiles = projectFiles.filter(f => f.iteration_id === iteration.id);

                  return (
                    <div key={iteration.id} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active">
                      <div className="flex items-center justify-center w-10 h-10 rounded-full border-4 border-white dark:border-neutral-800 bg-orange-100 text-orange-600 dark:bg-orange-950/50 dark:text-orange-400 shadow-sm shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 z-10">
                        <GitBranch size={16} />
                      </div>
                      
                      <div className="w-[calc(100%-4rem)] md:w-[calc(50%-2.5rem)] p-5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 shadow-sm transition-all hover:shadow-md">
                        {/* Iteration Header with Admin Controls */}
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300 border border-orange-200 dark:border-orange-800/60 px-2.5 py-0.5 rounded text-xs font-bold font-mono">
                              {iteration.version}
                            </span>
                            <time className="text-xs font-medium text-neutral-500 flex items-center gap-1">
                              <Calendar size={13} className="text-neutral-400" /> 
                              {new Date(iteration.createdAt).toLocaleDateString('pl-PL')}
                            </time>
                          </div>

                          {/* Admin Edit & Move to Trash buttons */}
                          {canManage && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() => handleOpenEditIteration(iteration)}
                                className="p-1.5 text-neutral-400 hover:text-orange-600 dark:hover:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-950/20 rounded-md transition-colors"
                                title="Edytuj wersję / changelog iteracji"
                              >
                                <Edit2 size={14} />
                              </button>
                              <button
                                onClick={() => handleTrashIteration(iteration)}
                                className="p-1.5 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-md transition-colors"
                                title="Przenieś iterację do kosza"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          )}
                        </div>
                        
                        <div className="text-sm text-neutral-600 dark:text-neutral-400 mt-2 p-3 bg-neutral-50 dark:bg-neutral-900 rounded-lg whitespace-pre-wrap font-mono text-xs border border-neutral-100 dark:border-neutral-800">
                          {iteration.changelog || 'Brak opisu zmian.'}
                        </div>

                        <div className="mt-3 flex items-center gap-1.5 text-xs text-neutral-500">
                          <User size={13} className="text-neutral-400" /> Utworzył: <span className="font-medium text-neutral-700 dark:text-neutral-300">{iteration.creator?.username || 'Nieznany'}</span>
                        </div>
                        
                        {/* Lista plików przypisanych do tej iteracji */}
                        <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-neutral-700/60 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <p className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                              Pliki z tej iteracji ({iterFiles.length})
                            </p>
                          </div>

                          {iterFiles.length === 0 ? (
                            <p className="text-xs text-neutral-400 italic py-1">Brak plików powiązanych z tą iteracją.</p>
                          ) : (
                            iterFiles.map(file => (
                              <div 
                                key={file.id} 
                                className="p-2.5 bg-neutral-50 dark:bg-neutral-900/60 rounded-lg border border-neutral-200/70 dark:border-neutral-800 flex flex-col gap-2 relative overflow-hidden"
                              >
                                {downloadProgress[file.id] && (
                                  <div 
                                    className="absolute bottom-0 left-0 h-1 bg-orange-500 transition-all duration-300 z-10" 
                                    style={{ width: `${downloadProgress[file.id]}%` }}
                                  />
                                )}

                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 overflow-hidden flex-1 min-w-0">
                                    <File size={16} className="text-orange-500 shrink-0" />
                                    <span 
                                      className="text-xs font-semibold text-neutral-800 dark:text-neutral-200 truncate" 
                                      title={file.original_name}
                                    >
                                      {file.original_name}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      onClick={() => downloadFile(file.id, file.original_name)}
                                      disabled={!!downloadProgress[file.id]}
                                      className="px-2 py-1 text-orange-600 hover:bg-orange-100/70 dark:text-orange-400 dark:hover:bg-orange-950/30 rounded transition-colors flex items-center gap-1 text-xs font-medium"
                                      title="Pobierz plik"
                                    >
                                      <Download size={13} />
                                      {downloadProgress[file.id] ? `${downloadProgress[file.id]}%` : 'Pobierz'}
                                    </button>

                                    {canManage && (
                                      <button
                                        onClick={() => handleTrashFile(file)}
                                        className="p-1 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/20 rounded transition-colors"
                                        title="Przenieś plik do kosza"
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {/* Data wgrania, rozmiar i autor */}
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                                  <span className="font-mono bg-neutral-200/70 dark:bg-neutral-800 px-1.5 py-0.2 rounded text-[10px] text-neutral-700 dark:text-neutral-300">
                                    {formatBytes(file.size)}
                                  </span>
                                  <span className="flex items-center gap-1 text-orange-600 dark:text-orange-400 font-medium" title="Dokładna data i godzina wgrania">
                                    <Clock size={11} className="shrink-0" />
                                    {new Date(file.createdAt).toLocaleString('pl-PL')}
                                    {canManage && (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenEditFileDate(file)}
                                        className="ml-0.5 p-0.5 text-neutral-400 hover:text-orange-600 dark:hover:text-orange-400 rounded transition-colors"
                                        title="Edytuj datę i godzinę wgrania"
                                      >
                                        <Edit2 size={11} />
                                      </button>
                                    )}
                                  </span>
                                  {file.uploader?.username && (
                                    <span className="flex items-center gap-1">
                                      <User size={11} className="shrink-0" /> {file.uploader.username}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB: WSZYSTKIE PLIKI */}
        {activeTab === 'files' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-lg font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-2">
                <Folder className="text-orange-500" />
                Wszystkie pliki projektu
              </h3>
              {canManage && (
                <button
                  onClick={handleOpenNewIteration}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-orange-500 hover:bg-orange-600 text-white rounded-lg text-xs font-semibold transition-colors shadow-sm"
                >
                  <Plus size={16} />
                  Wgraj nowe pliki
                </button>
              )}
            </div>
            
            <div className="space-y-3">
              {projectFiles.length === 0 ? (
                <div className="text-neutral-500 text-center py-12 bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-8">
                  <Folder className="mx-auto h-12 w-12 text-neutral-400 mb-2 opacity-50" />
                  Projekt nie posiada jeszcze żadnych plików.
                </div>
              ) : projectFiles.map((file) => (
                <div 
                  key={file.id} 
                  className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-4 flex flex-col md:flex-row gap-4 justify-between items-start md:items-center hover:border-orange-300 dark:hover:border-orange-700/60 transition-colors group relative overflow-hidden"
                >
                  {downloadProgress[file.id] && (
                    <div 
                      className="absolute bottom-0 left-0 h-1 bg-orange-500 transition-all duration-300 z-10" 
                      style={{ width: `${downloadProgress[file.id]}%` }}
                    />
                  )}

                  <div className="flex items-start gap-4 flex-1 min-w-0 z-20">
                    <div className="p-3 bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 rounded-xl flex-shrink-0">
                      <File size={24} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="font-semibold text-neutral-900 dark:text-neutral-100 truncate flex items-center gap-2">
                        {file.original_name}
                      </h4>
                      {file.iteration_id && (
                        <p className="text-xs text-orange-600 dark:text-orange-400 font-mono mt-0.5 flex items-center gap-1 font-medium">
                          <GitBranch size={12} /> Powiązane z Iteracją #{file.iteration_id}
                        </p>
                      )}
                      
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-2 text-xs text-neutral-500 dark:text-neutral-400">
                        <span className="flex items-center gap-1 font-mono font-medium bg-neutral-100 dark:bg-neutral-700 px-2 py-0.5 rounded text-neutral-700 dark:text-neutral-300">
                          {formatBytes(file.size)}
                        </span>
                        <span className="flex items-center gap-1">
                          <User size={12} /> {file.uploader?.username || 'Brak'}
                        </span>
                        <span className="flex items-center gap-1 font-medium text-orange-600 dark:text-orange-400" title="Dokładna data i godzina wgrania">
                          <Clock size={12} /> {new Date(file.createdAt).toLocaleString('pl-PL')}
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => handleOpenEditFileDate(file)}
                              className="ml-0.5 p-0.5 text-neutral-400 hover:text-orange-600 dark:hover:text-orange-400 rounded transition-colors"
                              title="Edytuj datę i godzinę wgrania"
                            >
                              <Edit2 size={12} />
                            </button>
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                  
                  <div className="flex gap-2 w-full md:w-auto mt-4 md:mt-0 pt-4 md:pt-0 border-t md:border-t-0 border-neutral-100 dark:border-neutral-700 justify-end items-center z-20">
                    {canManage && (
                      <select
                        value={file.iteration_id || ''}
                        onChange={(e) => handleAssignIteration(file.id, e.target.value)}
                        className="text-xs px-2.5 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-orange-500/50 outline-none text-neutral-900 dark:text-neutral-100 cursor-pointer shadow-sm"
                        title="Przypisz plik do iteracji"
                      >
                        <option value="">Brak iteracji (Główny)</option>
                        {projectIterations.map(it => (
                          <option key={it.id} value={it.id}>Iteracja: {it.version}</option>
                        ))}
                      </select>
                    )}

                    <button 
                      onClick={() => downloadFile(file.id, file.original_name)}
                      disabled={!!downloadProgress[file.id]}
                      className="px-3.5 py-2 text-orange-600 dark:text-orange-400 bg-orange-50 hover:bg-orange-100 dark:bg-orange-950/30 dark:hover:bg-orange-900/50 rounded-lg transition-colors shadow-sm flex items-center gap-2 font-medium disabled:opacity-50 text-xs sm:text-sm" 
                      title="Pobierz plik"
                    >
                      <Download size={16} />
                      {downloadProgress[file.id] ? `${downloadProgress[file.id]}%` : 'Pobierz'}
                    </button>

                    {canManage && (
                      <button
                        onClick={() => handleTrashFile(file)}
                        className="p-2 text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg transition-colors"
                        title="Przenieś plik do kosza"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: KOSZ I ODZYSKIWANIE */}
        {activeTab === 'trash' && (
          <div className="space-y-6">
            <div className="bg-orange-50/60 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-900/50 rounded-xl p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-orange-500 text-white rounded-lg shadow-sm">
                  <RotateCcw size={20} />
                </div>
                <div>
                  <h4 className="font-bold text-neutral-900 dark:text-neutral-100 text-sm">
                    Kosz projektu i odzyskiwanie
                  </h4>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400">
                    Pliki i iteracje przeniesione do kosza nie są usuwane z dysku od razu. Możesz je w każdej chwili przywrócić lub trwale usunąć.
                  </p>
                </div>
              </div>
              <button
                onClick={fetchProjectDetails}
                className="p-2 text-neutral-500 hover:text-orange-600 dark:hover:text-orange-400 rounded-lg hover:bg-white dark:hover:bg-neutral-800 transition-colors"
                title="Odśwież kosz"
              >
                <RefreshCw size={16} />
              </button>
            </div>

            {totalTrashCount === 0 ? (
              <div className="text-center py-12 bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-8">
                <Trash2 className="mx-auto h-12 w-12 text-neutral-400 mb-3 opacity-40" />
                <h4 className="text-base font-semibold text-neutral-800 dark:text-neutral-200">Kosz jest pusty</h4>
                <p className="text-xs text-neutral-500 mt-1">Żaden plik ani iteracja z tego projektu nie znajduje się obecnie w koszu.</p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Usunięte pliki */}
                {deletedFiles.length > 0 && (
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 flex items-center gap-2">
                      <File size={14} className="text-orange-500" />
                      Pliki w koszu ({deletedFiles.length})
                    </h4>
                    
                    <div className="space-y-2">
                      {deletedFiles.map(file => (
                        <div 
                          key={file.id}
                          className="p-4 bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="p-2 bg-neutral-100 dark:bg-neutral-700 text-neutral-500 rounded-lg shrink-0">
                              <File size={20} />
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-sm text-neutral-900 dark:text-neutral-100 truncate">
                                {file.original_name}
                              </p>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 mt-0.5">
                                <span className="font-mono">{formatBytes(file.size)}</span>
                                <span>•</span>
                                <span className="flex items-center gap-1 text-orange-600 dark:text-orange-400">
                                  <Clock size={11} /> Usunięto: {new Date(file.deleted_at || file.updatedAt).toLocaleString('pl-PL')}
                                </span>
                                {file.uploader?.username && (
                                  <>
                                    <span>•</span>
                                    <span>Wgrał: {file.uploader.username}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-neutral-100 dark:border-neutral-700">
                            <button
                              onClick={() => handleRestoreFile(file)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
                              title="Przywróć plik do projektu"
                            >
                              <RotateCcw size={14} />
                              Przywróć
                            </button>
                            <button
                              onClick={() => handlePurgeFile(file)}
                              className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
                              title="Usuń plik trwale z serwera"
                            >
                              <Trash2 size={14} />
                              Usuń trwale
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Usunięte iteracje */}
                {deletedIterations.length > 0 && (
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 flex items-center gap-2">
                      <GitBranch size={14} className="text-orange-500" />
                      Iteracje w koszu ({deletedIterations.length})
                    </h4>

                    <div className="space-y-2">
                      {deletedIterations.map(iteration => (
                        <div 
                          key={iteration.id}
                          className="p-4 bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="p-2 bg-neutral-100 dark:bg-neutral-700 text-neutral-500 rounded-lg shrink-0">
                              <GitBranch size={20} />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 px-2 py-0.5 rounded text-xs font-bold font-mono">
                                  {iteration.version}
                                </span>
                                <span className="text-xs text-neutral-500 flex items-center gap-1">
                                  <Clock size={11} /> Usunięto: {new Date(iteration.deleted_at || iteration.updatedAt).toLocaleString('pl-PL')}
                                </span>
                              </div>
                              {iteration.changelog && (
                                <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1 line-clamp-1 font-mono">
                                  {iteration.changelog}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-neutral-100 dark:border-neutral-700">
                            <button
                              onClick={() => handleRestoreIteration(iteration)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
                              title="Przywróć iterację i jej pliki do projektu"
                            >
                              <RotateCcw size={14} />
                              Przywróć
                            </button>
                            <button
                              onClick={() => handlePurgeIteration(iteration)}
                              className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
                              title="Usuń iterację trwale"
                            >
                              <Trash2 size={14} />
                              Usuń trwale
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB: ZGŁOSZENIA QA */}
        {activeTab === 'qa' && (
          <SoftwareQaTicketsTab softwareProjectId={displayProject?.id} onCountChange={setQaOpenCount} />
        )}

        {/* TAB: OCZEKUJĄCE */}
        {activeTab === 'pending' && (
          <div className="text-neutral-500 text-center py-12 bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-8">
            Brak oczekujących zadań.
          </div>
        )}

        {/* TAB: HISTORIA */}
        {activeTab === 'history' && (
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-neutral-800 dark:text-neutral-200 mb-4 flex items-center gap-2">
              <Clock className="text-orange-500" />
              Historia aktywności
            </h3>
            <div className="space-y-6 relative before:absolute before:inset-0 before:ml-5 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-neutral-200 dark:before:bg-neutral-700">
              {[
                ...(detailedProject?.logs || []).map(log => {
                  const isStatusChange = log.action === 'STATUS_CHANGE';
                  const isApproved = log.new_status === 'Approved' || log.new_status === 'Released';
                  const isRejected = log.new_status === 'Rejected';
                  const isDeprecated = log.new_status === 'Deprecated';
                  const isTrash = log.action?.includes('TRASH') || log.action?.includes('PURGED');
                  const isRestore = log.action?.includes('RESTORE');

                  let icon = <Tag size={16} />;
                  let color = 'bg-orange-100 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400';
                  let border = 'border-orange-200 dark:border-orange-800';

                  if (isApproved) {
                    icon = <CheckCircle2 size={16} />;
                    color = 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400';
                    border = 'border-emerald-200 dark:border-emerald-800';
                  } else if (isRejected) {
                    icon = <XCircle size={16} />;
                    color = 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400';
                    border = 'border-red-200 dark:border-red-800';
                  } else if (isDeprecated) {
                    icon = <Archive size={16} />;
                    color = 'bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400';
                    border = 'border-amber-200 dark:border-amber-800';
                  } else if (isTrash) {
                    icon = <Trash2 size={16} />;
                    color = 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400';
                    border = 'border-red-200 dark:border-red-800';
                  } else if (isRestore) {
                    icon = <RotateCcw size={16} />;
                    color = 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400';
                    border = 'border-emerald-200 dark:border-emerald-800';
                  }

                  return {
                    id: `log-${log.id}`,
                    type: isStatusChange ? 'status' : 'log',
                    title: isStatusChange 
                      ? `Zmiana statusu: ${log.old_status || 'Start'} ➔ ${log.new_status}`
                      : (log.details || 'Aktywność projektu'),
                    desc: log.comment ? `Komentarz: "${log.comment}"` : (isStatusChange ? null : log.details),
                    date: new Date(log.createdAt),
                    user: log.user?.username || log.user?.full_name || log.user_name || 'Użytkownik',
                    icon,
                    color,
                    border
                  };
                }),
                ...projectIterations.map(it => ({
                  id: `it-${it.id}`,
                  type: 'iteration',
                  title: `Utworzono nową iterację: ${it.version}`,
                  desc: it.changelog,
                  date: new Date(it.createdAt),
                  user: it.creator?.username,
                  icon: <GitBranch size={16} />,
                  color: 'bg-orange-100 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400',
                  border: 'border-orange-200 dark:border-orange-800'
                })),
                ...projectFiles.map(f => ({
                  id: `file-${f.id}`,
                  type: 'file',
                  title: f.iteration_id ? `Wgrano plik do iteracji` : `Wgrano nowy plik główny`,
                  desc: f.original_name,
                  date: new Date(f.createdAt),
                  user: f.uploader?.username,
                  icon: <UploadCloud size={16} />,
                  color: 'bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400',
                  border: 'border-blue-200 dark:border-blue-800'
                })),
                {
                  id: `created-${displayProject.id}`,
                  type: 'created',
                  title: `Utworzono projekt ${displayProject.name}`,
                  desc: `Wersja początkowa: ${displayProject.version}`,
                  date: new Date(displayProject.createdAt),
                  user: displayProject.creator?.username,
                  icon: <Code size={16} />,
                  color: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400',
                  border: 'border-emerald-200 dark:border-emerald-800'
                }
              ].sort((a, b) => b.date - a.date).map((event) => (
                <div key={event.id} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active">
                  <div className={`flex items-center justify-center w-10 h-10 rounded-full border-4 border-white dark:border-neutral-800 ${event.color} shadow-sm shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 z-10`}>
                    {event.icon}
                  </div>
                  
                  <div className={`w-[calc(100%-4rem)] md:w-[calc(50%-2.5rem)] p-4 rounded-xl border bg-white dark:bg-neutral-800 shadow-sm transition-all hover:shadow-md ${event.border}`}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-neutral-900 dark:text-neutral-100 text-sm">
                        {event.title}
                      </span>
                      <time className="text-xs font-medium text-neutral-500 flex items-center gap-1 shrink-0 ml-2">
                        {event.date.toLocaleString('pl-PL')}
                      </time>
                    </div>
                    
                    {event.desc && (
                      <div className="text-sm text-neutral-600 dark:text-neutral-400 mt-1 line-clamp-2">
                        {event.desc}
                      </div>
                    )}

                    <div className="mt-2 flex items-center gap-1 text-xs text-neutral-500">
                      <User size={12} /> {event.user || 'Nieznany'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <SoftwareIterationModal 
        isOpen={isIterationModalOpen} 
        iterationToEdit={iterationToEdit}
        onClose={() => {
          setIsIterationModalOpen(false);
          setIterationToEdit(null);
        }} 
        projectId={project.id}
        iterations={detailedProject?.iterations || []}
        onSave={() => {
          fetchProjectDetails();
          if (onUpdate) onUpdate();
          setIsIterationModalOpen(false);
          setIterationToEdit(null);
        }}
      />

      <SoftwareProjectModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        initialData={displayProject}
        onSave={() => {
          fetchProjectDetails();
          if (onUpdate) onUpdate();
          setIsEditModalOpen(false);
        }}
      />

      {/* Modal edycji daty i godziny wgrania pliku */}
      <AnimatePresence>
        {fileToEditDate && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-700 w-full max-w-md overflow-hidden"
            >
              <form onSubmit={handleSaveFileDate} className="p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-xl bg-orange-100 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
                    <Clock size={22} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
                      Edycja czasu wgrania pliku
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate" title={fileToEditDate.original_name}>
                      {fileToEditDate.original_name}
                    </p>
                  </div>
                </div>

                <div className="space-y-3 mb-5">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                      Data i godzina wgrania
                    </label>
                    <input
                      type="datetime-local"
                      required
                      disabled={isSavingFileDate}
                      value={editDateValue}
                      onChange={(e) => setEditDateValue(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-orange-500/50 focus:border-orange-500 outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-neutral-500 dark:text-neutral-400">Szybka korekta:</span>
                    <button
                      type="button"
                      disabled={isSavingFileDate}
                      onClick={() => handleShiftEditDate(-2)}
                      className="px-2.5 py-1 text-xs font-medium rounded-lg bg-neutral-100 hover:bg-orange-50 hover:text-orange-600 dark:bg-neutral-700 dark:hover:bg-orange-950/40 dark:hover:text-orange-400 text-neutral-700 dark:text-neutral-200 transition-colors"
                    >
                      -2h
                    </button>
                    <button
                      type="button"
                      disabled={isSavingFileDate}
                      onClick={() => handleShiftEditDate(-1)}
                      className="px-2.5 py-1 text-xs font-medium rounded-lg bg-neutral-100 hover:bg-orange-50 hover:text-orange-600 dark:bg-neutral-700 dark:hover:bg-orange-950/40 dark:hover:text-orange-400 text-neutral-700 dark:text-neutral-200 transition-colors"
                    >
                      -1h
                    </button>
                    <button
                      type="button"
                      disabled={isSavingFileDate}
                      onClick={() => handleShiftEditDate(1)}
                      className="px-2.5 py-1 text-xs font-medium rounded-lg bg-neutral-100 hover:bg-orange-50 hover:text-orange-600 dark:bg-neutral-700 dark:hover:bg-orange-950/40 dark:hover:text-orange-400 text-neutral-700 dark:text-neutral-200 transition-colors"
                    >
                      +1h
                    </button>
                    <button
                      type="button"
                      disabled={isSavingFileDate}
                      onClick={() => setEditDateValue(toDateTimeLocalValue(new Date()))}
                      className="px-2.5 py-1 text-xs font-medium rounded-lg bg-neutral-100 hover:bg-orange-50 hover:text-orange-600 dark:bg-neutral-700 dark:hover:bg-orange-950/40 dark:hover:text-orange-400 text-neutral-700 dark:text-neutral-200 transition-colors"
                    >
                      Teraz
                    </button>
                  </div>

                  {editDateValue && !Number.isNaN(new Date(editDateValue).getTime()) && (
                    <div className="p-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200/70 dark:border-neutral-700/60 text-xs text-neutral-600 dark:text-neutral-400 flex items-center justify-between">
                      <span>Nowa data:</span>
                      <span className="font-mono font-semibold text-orange-600 dark:text-orange-400">
                        {new Date(editDateValue).toLocaleString('pl-PL')}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-3 pt-2 border-t border-neutral-100 dark:border-neutral-700">
                  <button
                    type="button"
                    disabled={isSavingFileDate}
                    onClick={() => {
                      setFileToEditDate(null);
                      setEditDateValue('');
                    }}
                    className="px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors disabled:opacity-50"
                  >
                    Anuluj
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingFileDate}
                    className="flex items-center gap-2 px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-orange-500 hover:bg-orange-600 text-white shadow-sm transition-all disabled:opacity-50"
                  >
                    {isSavingFileDate ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Zapisywanie...
                      </>
                    ) : (
                      'Zapisz datę'
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal potwierdzenia zmiany statusu */}
      <AnimatePresence>
        {statusToConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-700 w-full max-w-md overflow-hidden"
            >
              <div className="p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-xl bg-orange-100 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
                    <AlertCircle size={22} />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
                      Potwierdzenie zmiany statusu
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Projekt: <span className="font-semibold text-neutral-700 dark:text-neutral-300">{displayProject.name}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-center gap-3 p-3.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200/80 dark:border-neutral-700/60 mb-4">
                  <span className="px-3 py-1 rounded-lg text-xs font-semibold bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200">
                    {currentStatus}
                  </span>
                  <ChevronRight size={18} className="text-neutral-400 shrink-0" />
                  <span className={`px-3 py-1 rounded-lg text-xs font-bold border ${
                    statusToConfirm === 'Rejected'
                      ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800'
                      : statusToConfirm === 'Deprecated'
                      ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800'
                      : statusToConfirm === 'Approved' || statusToConfirm === 'Released'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                      : 'bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 border-orange-200 dark:border-orange-800'
                  }`}>
                    {statusToConfirm}
                  </span>
                </div>

                {(statusToConfirm === 'Deprecated' || statusToConfirm === 'Rejected') && (
                  <div className="p-3 mb-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-700 dark:text-amber-400 flex items-start gap-2">
                    <Archive size={16} className="shrink-0 mt-0.5" />
                    <span>
                      {statusToConfirm === 'Deprecated' 
                        ? 'Uwaga: Oznaczenie projektu jako Deprecated spowoduje wycofanie go z aktywnego użytku.'
                        : 'Uwaga: Oznaczenie projektu jako Rejected oznacza odrzucenie projektu.'}
                    </span>
                  </div>
                )}

                <div className="mb-5">
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                    Komentarz / notatka <span className="font-normal text-neutral-400">(opcjonalnie)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={statusComment}
                    onChange={(e) => setStatusComment(e.target.value)}
                    placeholder="Wpisz opcjonalny komentarz do historii zmian..."
                    className="w-full text-xs sm:text-sm p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:ring-2 focus:ring-orange-500/50 outline-none resize-none transition-shadow shadow-inner"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-2 border-t border-neutral-100 dark:border-neutral-700">
                  <button
                    type="button"
                    disabled={isUpdatingStatus}
                    onClick={() => {
                      setStatusToConfirm(null);
                      setStatusComment('');
                    }}
                    className="px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors disabled:opacity-50"
                  >
                    Anuluj
                  </button>
                  <button
                    type="button"
                    disabled={isUpdatingStatus}
                    onClick={handleConfirmStatusChange}
                    className="flex items-center gap-2 px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-orange-500 hover:bg-orange-600 text-white shadow-sm transition-all disabled:opacity-50"
                  >
                    {isUpdatingStatus ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Zapisywanie...
                      </>
                    ) : (
                      'Potwierdź zmianę'
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default SoftwareProjectView;
