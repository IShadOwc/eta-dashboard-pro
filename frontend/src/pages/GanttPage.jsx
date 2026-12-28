import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Plus, Trash2, Maximize2, Minimize2, Settings, Users, FolderOpen, ChevronDown, ChevronRight, Lock, Upload, X, Eye } from 'lucide-react';
import { Gantt, ViewMode } from 'gantt-task-react';
import 'gantt-task-react/dist/index.css';
import GanttTaskModal from '../components/GanttTaskModal';
import { useThemeStore } from '../store/themeStore';
import useAuthStore from '../store/authStore';
import GlobalDeleteConfirmationModal from '../components/GlobalDeleteConfirmationModal';
import { parsePodOrXmlFile } from '../utils/podParser';
import API_URL from '../config';

const STATUS_META = {
  todo:        { dot: 'bg-slate-400',  title: 'Do zrobienia' },
  in_progress: { dot: 'bg-blue-500',   title: 'W trakcie' },
  done:        { dot: 'bg-green-500',  title: 'Ukończone' },
  blocked:     { dot: 'bg-red-500',    title: 'Zablokowane' },
};

const STATUS_BAR_COLOR = {
  todo:        { bg: '#94a3b880', sel: '#94a3b899', prog: '#64748b', progSel: '#475569' },
  in_progress: { bg: '#3b82f680', sel: '#3b82f699', prog: '#2563eb', progSel: '#1d4ed8' },
  done:        { bg: '#22c55e80', sel: '#22c55e99', prog: '#16a34a', progSel: '#15803d' },
  blocked:     { bg: '#ef444480', sel: '#ef444499', prog: '#dc2626', progSel: '#b91c1c' },
};

const CustomTaskListHeader = ({ headerHeight }) => (
  <div className="flex items-center px-2 font-bold border-b border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200" style={{ height: headerHeight, width: '100%' }}>
    <div className="w-5 shrink-0" />
    <div className="flex-1">Nazwa</div>
    <div className="w-[90px] text-center">Od</div>
    <div className="w-[90px] text-center">Do</div>
  </div>
);

// Rejestr globalny — lista-lewa przekazuje zdarzenie kliknięcia do GanttPage przez CustomEvent
const CustomTaskListTable = ({ rowHeight, tasks, locale }) => {
  return (
    <div className="w-full">
      {tasks.map((t, index) => {
        const isRoot = !t.project || String(t.project) === '0';

        return (
          <div 
            key={t.id} 
            className={`flex items-center px-2 transition-colors group cursor-pointer ${
              isRoot
                ? 'bg-neutral-100 dark:bg-neutral-800 hover:bg-orange-50 dark:hover:bg-orange-900/20'
                : 'bg-white dark:bg-neutral-900 hover:bg-blue-50 dark:hover:bg-blue-900/20'
            }`}
            style={{ 
              height: rowHeight, 
              width: '100%',
              borderBottom: '1px solid var(--border-dark, #404040)',
              borderTop: (isRoot && index > 0) ? '3px solid #f97316' : 'none',
              boxSizing: 'border-box'
            }}
            onClick={() => window.dispatchEvent(new CustomEvent('gantt-open-task', { detail: t }))}
          >
             <div className="flex-1 flex items-center overflow-hidden pr-1">
               {/* Status dot — only for task-type rows */}
               {t._raw.type !== 'project' && (() => {
                 const s = STATUS_META[t._raw.task_status] || STATUS_META.todo;
                 return (
                   <span
                     className={`w-2.5 h-2.5 rounded-full shrink-0 mr-1.5 ${s.dot}`}
                     title={s.title}
                   />
                 );
               })()}
               {t._raw.type === 'project' && (
                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      window.dispatchEvent(new CustomEvent('toggle-gantt-group', { detail: t }));
                    }} 
                    className="mr-1.5 text-neutral-500 hover:text-primary-500 cursor-pointer shrink-0"
                  >
                    {t.hideChildren ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                  </button>
               )}
               {!isRoot && t._raw.type !== 'project' && <span className="mr-1 text-neutral-400 shrink-0">↳</span>}
               <div className={`truncate flex-1 flex items-center gap-1.5 ${isRoot ? 'font-bold text-neutral-900 dark:text-white' : 'text-neutral-700 dark:text-neutral-300'}`}>
                 <span className="truncate">{t.name}</span>
                 {t.document_number && (
                   <span 
                     className="px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200 border border-blue-200 dark:border-blue-800 shrink-0 shadow-2xs"
                     title={`Dokument ISO: ${t.document_number}${t.document_title ? ` - ${t.document_title}` : ''}`}
                   >
                     {t.document_number}
                   </span>
                 )}
               </div>
               {/* Edit icon — appears on hover */}
               <span className="ml-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity text-neutral-400">
                 <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
               </span>
             </div>
             <div className="w-[90px] text-xs text-neutral-600 dark:text-neutral-400 text-center truncate shrink-0">
                {t.start.toLocaleDateString(locale, {day:'2-digit', month:'short', year: '2-digit'})}
             </div>
             <div className="w-[90px] text-xs text-neutral-600 dark:text-neutral-400 text-center truncate shrink-0">
                {t.end.toLocaleDateString(locale, {day:'2-digit', month:'short', year: '2-digit'})}
             </div>
          </div>
        );
      })}
    </div>
  );
};

const GanttPage = () => {
  const location = useLocation();
  const [projects, setProjects] = useState([]);
  const [currentProjectId, setCurrentProjectId] = useState(location.state?.projectId || null);
  const [ganttData, setGanttData] = useState([]);
  const [undoStack, setUndoStack] = useState([]); // [{taskId, prevRaw}]
  const [rawGanttData, setRawGanttData] = useState([]);
  const [ganttLinks, setGanttLinks] = useState([]);
  
  const { isMaintenanceMode, user } = useAuthStore();
  const isLocked = isMaintenanceMode && !user?.is_admin;
  const [documents, setDocuments] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState(ViewMode.Month);
  const [isFullscreen, setIsFullscreen] = useState(false);
  
  const [newProjectName, setNewProjectName] = useState('');
  const [showNewProject, setShowNewProject] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState(null);
  
  const [showDeleteProjectModal, setShowDeleteProjectModal] = useState(null);
  const [showDeleteTaskModal, setShowDeleteTaskModal] = useState(null);
  
  // Stan przechowujący ID zwiniętych projektów
  const [collapsedProjects, setCollapsedProjects] = useState([]);

  // Tryb podglądu (Dry Test) pliku .pod / .xml bez zapisu w bazie
  const [previewImport, setPreviewImport] = useState(null);
  const fileInputRef = useRef(null);

  const theme = useThemeStore(state => state.theme);
  const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  const getColumnWidth = () => {
    switch(viewMode) {
      case ViewMode.Day: return 65;
      case ViewMode.Week: return 150;
      case ViewMode.Month: return 220;
      case ViewMode.Year: return 300;
      default: return 65;
    }
  };

  useEffect(() => {
    fetchInitialData();
  }, []);

  useEffect(() => {
    if (previewImport) return;
    if (currentProjectId) {
      fetchGanttData(currentProjectId);
    } else {
      setGanttData([]);
      setRawGanttData([]);
      setGanttLinks([]);
    }
  }, [currentProjectId, previewImport]);

  const fetchInitialData = async () => {
    try {
      setLoading(true);
      const [projRes, docRes, userRes] = await Promise.all([
        axios.get(`${API_URL}/gantt/projects`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        }),
        axios.get(`${API_URL}/gantt/documents`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        }),
        axios.get(`${API_URL}/gantt/users`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        })
      ]);
      setProjects(projRes.data);
      setDocuments(docRes.data);
      setUsers(userRes.data);
      
      if (projRes.data.length > 0) {
        if (location.state?.projectId && projRes.data.some(p => p.id === location.state.projectId)) {
          setCurrentProjectId(location.state.projectId);
        } else if (!currentProjectId) {
          setCurrentProjectId(projRes.data[0].id);
        }
      }
    } catch (error) {
      toast.error('Błąd pobierania danych inicjalnych');
    } finally {
      setLoading(false);
    }
  };

  const fetchGanttData = async (projectId) => {
    try {
      const res = await axios.get(`${API_URL}/gantt/data/${projectId}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      
      const { data, links } = res.data;
      setGanttLinks(links);
      setRawGanttData(data);
    } catch (error) {
      toast.error('Błąd pobierania danych wykresu');
    }
  };

  // Kiedy zmienią się zwinięte projekty, surowe dane, lub linki, przelicz widok WYKRESU lokalnie (brak zapytań do API)
  useEffect(() => {
    if (!rawGanttData || rawGanttData.length === 0) {
      setGanttData([]);
      return;
    }

    const parsedTasks = rawGanttData.map(d => {
      const start = new Date(d.start_date);
      const end = new Date(start);
      end.setDate(end.getDate() + (d.duration || 1));
      
      const deps = ganttLinks.filter(l => l.target === d.id).map(l => String(l.source));
      const parentTask = rawGanttData.find(pt => String(pt.id) === String(d.parent));
      
      const statusColors = STATUS_BAR_COLOR[d.task_status] || STATUS_BAR_COLOR.todo;
      const isProject = d.type === 'project';
      const linkedDoc = d.document_id ? (documents || []).find(doc => String(doc.id) === String(d.document_id)) : null;
      return {
        id: String(d.id),
        name: d.text ? d.text.replace(/^[↳\s]+/, '') : '',
        document_number: linkedDoc ? linkedDoc.document_number : null,
        document_title: linkedDoc ? linkedDoc.title : null,
        start: start,
        end: end,
        progress: Math.round((d.progress || 0) * 100),
        dependencies: deps,
        type: 'task', 
        project: parentTask ? String(parentTask.id) : undefined,
        styles: d.color ? {
          backgroundColor: d.color + '80',
          backgroundSelectedColor: d.color + '99',
          progressColor: d.color,
          progressSelectedColor: d.color
        } : isProject ? {
          backgroundColor: '#3b82f680',
          backgroundSelectedColor: '#3b82f699',
          progressColor: '#3b82f6',
          progressSelectedColor: '#2563eb'
        } : {
          backgroundColor: statusColors.bg,
          backgroundSelectedColor: statusColors.sel,
          progressColor: statusColors.prog,
          progressSelectedColor: statusColors.progSel
        },
        _raw: d
      };
    });

    parsedTasks.forEach(task => {
      if (task._raw.type === 'project') {
        const children = parsedTasks.filter(child => String(child._raw.parent) === task.id);
        if (children.length > 0) {
          const sumProgress = children.reduce((acc, curr) => acc + curr.progress, 0);
          task.progress = Math.round(sumProgress / children.length);
          const minStart = Math.min(...children.map(c => c.start.getTime()));
          const maxEnd = Math.max(...children.map(c => c.end.getTime()));
          task.start = new Date(minStart);
          task.end = new Date(maxEnd);
          task.isDisabled = true;
        } else {
          task.progress = 0;
        }
      }
    });

    const topLevelTasks = parsedTasks.filter(t => !t._raw.parent || String(t._raw.parent) === '0');
    let sortedTasks = [];
    
    topLevelTasks.forEach(parent => {
      parent.hideChildren = collapsedProjects.includes(parent.id);
      sortedTasks.push(parent);
      
      const children = parsedTasks.filter(child => String(child._raw.parent) === parent.id);
      children.sort((a, b) => a.start.getTime() - b.start.getTime());
      
      children.forEach(child => {
         sortedTasks.push(child);
      });
    });
    
    parsedTasks.forEach(t => {
       if(!sortedTasks.find(s => s.id === t.id)) {
           sortedTasks.push(t);
       }
    });

    sortedTasks = sortedTasks.filter(t => {
       if (!t._raw.parent || String(t._raw.parent) === '0') return true;
       return !collapsedProjects.includes(String(t._raw.parent));
    });

    setGanttData(sortedTasks);
  }, [rawGanttData, collapsedProjects, ganttLinks, documents]);

  const handleExpanderClick = (task) => {
    setCollapsedProjects(prev => {
      if (prev.includes(task.id)) {
        return prev.filter(id => id !== task.id);
      } else {
        return [...prev, task.id];
      }
    });
  };

  // Kiedy zmienią się zwinięte projekty, przelicz dane (pomijamy w trybie podglądu Dry Test)
  useEffect(() => {
    if (currentProjectId && !previewImport) {
      fetchGanttData(currentProjectId);
    }
  }, [collapsedProjects]);

  const handleDryTestFileUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const parsed = await parsePodOrXmlFile(file);
      if (!parsed.data || parsed.data.length === 0) {
        toast.error('Plik nie zawiera żadnych zadań do wyświetlenia.');
        return;
      }
      setPreviewImport(parsed);
      setCollapsedProjects([]);
      setRawGanttData(parsed.data);
      setGanttLinks(parsed.links);
      toast.success(
        `Dry Test: wczytano "${parsed.projectName}" (${parsed.stats.phasesCount} faz, ${parsed.stats.tasksCount} zadań, ${parsed.stats.linksCount} powiązań)`
      );
    } catch (err) {
      toast.error(err.message || 'Nie udało się odczytać pliku .pod / .xml');
    }
  };

  const handleExitPreview = () => {
    setPreviewImport(null);
    setCollapsedProjects([]);
  };

  const handleToggleAllPreviewPhases = () => {
    const phaseIds = rawGanttData.filter(t => t.type === 'project').map(t => String(t.id));
    if (collapsedProjects.length >= phaseIds.length) {
      setCollapsedProjects([]);
    } else {
      setCollapsedProjects(phaseIds);
    }
  };

  useEffect(() => {
    const handleToggle = (e) => handleExpanderClick(e.detail);
    window.addEventListener('toggle-gantt-group', handleToggle);
    return () => window.removeEventListener('toggle-gantt-group', handleToggle);
  }, []);

  // Listen for left-list row click to open task modal
  useEffect(() => {
    const handleOpenTask = (e) => openTaskModal(e.detail);
    window.addEventListener('gantt-open-task', handleOpenTask);
    return () => window.removeEventListener('gantt-open-task', handleOpenTask);
  }, [ganttData, previewImport]);

  const handleCreateProject = async (e) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    try {
      const res = await axios.post(`${API_URL}/gantt/projects`, { name: newProjectName }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setProjects([res.data, ...projects]);
      setCurrentProjectId(res.data.id);
      setNewProjectName('');
      setShowNewProject(false);
      toast.success('Projekt utworzony');
    } catch (error) {
      toast.error('Błąd tworzenia projektu');
    }
  };

  const triggerDeleteProject = () => {
    if (!currentProjectId) return;
    const project = projects.find(p => p.id === currentProjectId);
    setShowDeleteProjectModal(project || { id: currentProjectId, name: 'Ten projekt' });
  };

  const handleDeleteProject = async () => {
    if (!showDeleteProjectModal) return;
    try {
      await axios.delete(`${API_URL}/gantt/projects/${currentProjectId}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setProjects(projects.filter(p => p.id !== currentProjectId));
      setCurrentProjectId(projects.length > 1 ? projects.find(p => p.id !== currentProjectId).id : null);
      toast.success('Projekt usunięty');
      setShowDeleteProjectModal(null);
    } catch (error) {
      toast.error('Błąd usuwania projektu');
      setShowDeleteProjectModal(null);
    }
  };

  const toggleFullscreen = () => {
    setIsFullscreen(!isFullscreen);
  };

  const handleTaskChange = async (task) => {
    if (previewImport) {
      toast('Tryb podglądu (Dry Test) — edycja nie jest zapisywana w bazie.', { id: 'dry-test-ro', icon: '👁️' });
      setRawGanttData([...previewImport.data]);
      return;
    }

    const { isMaintenanceMode, user } = useAuthStore.getState();
    if (isMaintenanceMode && !user?.is_admin) {
      toast.error('Trwa przerwa techniczna. Edycja zadań zablokowana.', { id: 'maint-drag' });
      fetchGanttData(currentProjectId); // Przywróć wizualnie
      return;
    }

    const raw = task._raw;

    // Grupy (fazy) mają daty auto-wyliczane z zadań podrzednych — blokujemy modyfikacje przez drag
    if (raw.type === 'project') {
      toast('Daty grupy/fazy są wyliczane automatycznie z zadań podrzednych. Użyj modalu aby edytować.', {
        icon: 'ℹ️',
        duration: 3000
      });
      fetchGanttData(currentProjectId); // Przywróć wizualnie
      return;
    }

    const newStart = task.start;
    const newEnd = task.end;
    const duration = Math.round((newEnd - newStart) / (1000 * 60 * 60 * 24));
    const progress = task.progress / 100;

    // Save previous state to undo stack
    setUndoStack(prev => [
      ...prev.slice(-19), // max 20 steps
      { taskId: task.id, prevRaw: { ...raw } }
    ]);

    const updatedRaw = {
      ...raw,
      text: task.name ? task.name.replace(/^[↳\s]+/, '') : '',
      start_date: newStart.toISOString(),
      duration,
      progress
    };

    try {
      await axios.put(`${API_URL}/gantt/task/${task.id}`, updatedRaw, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      fetchGanttData(currentProjectId);
    } catch(err) {
      toast.error("Błąd aktualizacji zadania");
      fetchGanttData(currentProjectId);
    }
  };

  const handleUndo = async () => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack(prev => prev.slice(0, -1));
    try {
      await axios.put(`${API_URL}/gantt/task/${last.taskId}`, last.prevRaw, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      fetchGanttData(currentProjectId);
      toast.success('Cofnięto zmianę');
    } catch {
      toast.error('Błąd cofania zmiany');
    }
  };

  const handleTaskProgressChange = handleTaskChange;
  const handleTaskDateChange = handleTaskChange;

  const handleTaskDelete = async () => {
    if (!showDeleteTaskModal) return;
    try {
      await axios.delete(`${API_URL}/gantt/task/${showDeleteTaskModal.id}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      toast.success('Zadanie usunięte');
      setShowDeleteTaskModal(null);
      setIsModalOpen(false); // Close task modal if open
      fetchGanttData(currentProjectId);
    } catch(err) {
      toast.error("Błąd usuwania zadania");
      setShowDeleteTaskModal(null);
    }
  };

  const openTaskModal = (task = null) => {
    if (previewImport) {
      if (task) {
        const startStr = task.start ? task.start.toLocaleDateString('pl-PL') : '—';
        const endStr = task.end ? task.end.toLocaleDateString('pl-PL') : '—';
        toast(`Podgląd: ${task.name} (${startStr} – ${endStr}, postęp: ${task.progress}%)`, {
          id: 'dry-test-info',
          icon: '👁️',
          duration: 3500,
        });
      }
      return;
    }

    const { isMaintenanceMode, user } = useAuthStore.getState();
    if (isMaintenanceMode && !user?.is_admin) {
      toast.error('Trwa przerwa techniczna. Edycja i dodawanie zadań zablokowane.', { id: 'maint-add-edit' });
      return;
    }

    if (task) {
      setSelectedTask(task._raw);
    } else {
      setSelectedTask(null);
    }
    setIsModalOpen(true);
  };

  const saveTaskFromModal = async (taskData) => {
    try {
      if (taskData.id) {
        await axios.put(`${API_URL}/gantt/task/${taskData.id}`, taskData, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
        toast.success("Zadanie zaktualizowane");
      } else {
        await axios.post(`${API_URL}/gantt/task`, {
          ...taskData,
          project_id: currentProjectId
        }, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
        toast.success("Zadanie dodane");
      }
      setIsModalOpen(false);
      fetchGanttData(currentProjectId);
    } catch(err) {
      toast.error("Błąd zapisywania zadania");
    }
  };

  const triggerDeleteTask = (task) => {
    setShowDeleteTaskModal(task);
  };

  if (loading) return <div className="p-8 text-center dark:text-white">Ładowanie...</div>;

  return (
    <div className={`flex flex-col gap-4 p-6 ${isFullscreen ? 'fixed inset-0 z-[100] bg-white dark:bg-neutral-900 p-0 m-0 w-full h-full' : ''}`}>
      {!isFullscreen && (
        <div className="bg-white dark:bg-neutral-800 rounded-xl shadow-sm border border-neutral-100 dark:border-neutral-700 p-5">
          <div className="flex justify-between items-center mb-4 flex-wrap gap-2">
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <FolderOpen className="text-primary-600" /> Harmonogramy Projektów
            </h1>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pod,.xml"
                onChange={handleDryTestFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Wczytaj plik ProjectLibre (.pod) lub MS Project (.xml) w trybie podglądu bez zapisywania w bazie"
                className="flex items-center gap-2 px-4 py-2 rounded-lg transition-colors bg-amber-100 text-amber-800 border border-amber-300 hover:bg-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-700 dark:hover:bg-amber-900/50 font-medium"
              >
                <Upload size={18} /> Podgląd .pod / .xml (Dry Test)
              </button>
              <button
                onClick={isLocked ? undefined : () => setShowNewProject(!showNewProject)}
                disabled={isLocked}
                title={isLocked ? "Zablokowane" : ""}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${isLocked ? 'bg-neutral-300 text-neutral-500 cursor-not-allowed dark:bg-neutral-800 dark:text-neutral-500' : 'bg-primary-600 text-white hover:bg-primary-700'}`}
              >
                {isLocked ? <Lock size={18} /> : <Plus size={18} />} Nowy Projekt
              </button>
            </div>
          </div>

          {showNewProject && (
            <form onSubmit={handleCreateProject} className="flex gap-4 mb-4 p-4 bg-neutral-50 dark:bg-neutral-700 rounded-lg shadow-inner">
              <input
                type="text"
                placeholder="Wpisz nazwę nowego schematu Gantta"
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                className="flex-1 px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 dark:bg-neutral-800 dark:text-white focus:ring-2 focus:ring-primary-500 outline-none"
                required
              />
              <button type="submit" className="px-6 py-2 bg-green-600 text-white font-medium rounded-lg hover:bg-green-700 transition">
                Utwórz
              </button>
            </form>
          )}

          <div className="flex flex-wrap gap-2">
            {projects.map(p => (
              <button
                key={p.id}
                onClick={() => {
                  if (previewImport) setPreviewImport(null);
                  setCurrentProjectId(p.id);
                }}
                className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                  !previewImport && currentProjectId === p.id 
                    ? 'bg-primary-100 text-primary-800 border border-primary-200 shadow-sm dark:bg-primary-900/40 dark:text-primary-300 dark:border-primary-800' 
                    : 'bg-neutral-100 text-neutral-600 border border-neutral-200 hover:bg-neutral-200 dark:bg-neutral-700 dark:text-neutral-300 dark:border-neutral-600 dark:hover:bg-neutral-600'
                }`}
              >
                {p.name}
              </button>
            ))}
            {projects.length === 0 && !previewImport && <p className="text-neutral-500 dark:text-neutral-400">Brak projektów. Zbuduj nowy lub wczytaj podgląd .pod / .xml.</p>}
          </div>
        </div>
      )}

      {(currentProjectId || previewImport) && (
        <div className={`bg-white dark:bg-neutral-800 rounded-xl shadow-sm border border-neutral-100 dark:border-neutral-700 flex flex-col overflow-hidden ${isFullscreen ? 'h-full rounded-none border-0' : 'h-[700px]'}`}>
          {previewImport && (
            <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 flex-wrap text-sm text-amber-900 dark:text-amber-200">
                <Eye size={16} className="text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="font-bold">Tryb podglądu (Dry Test)</span>
                <span className="opacity-60">•</span>
                <span className="font-semibold">{previewImport.projectName}</span>
                <span className="text-xs px-2 py-0.5 rounded bg-amber-200/70 dark:bg-amber-900/60 font-mono">
                  {previewImport.fileName}
                </span>
                <span className="text-xs px-2 py-0.5 rounded bg-white/80 dark:bg-neutral-800 border border-amber-200 dark:border-amber-800">
                  Fazy: <strong>{previewImport.stats.phasesCount}</strong>
                </span>
                <span className="text-xs px-2 py-0.5 rounded bg-white/80 dark:bg-neutral-800 border border-amber-200 dark:border-amber-800">
                  Zadania: <strong>{previewImport.stats.tasksCount}</strong>
                </span>
                <span className="text-xs px-2 py-0.5 rounded bg-white/80 dark:bg-neutral-800 border border-amber-200 dark:border-amber-800">
                  Powiązania: <strong>{previewImport.stats.linksCount}</strong>
                </span>
                {previewImport.stats.resourcesCount > 0 && (
                  <span className="text-xs px-2 py-0.5 rounded bg-white/80 dark:bg-neutral-800 border border-amber-200 dark:border-amber-800" title="Zasoby wykryte w pliku — w trybie Dry Test nie są przypisywane do użytkowników">
                    Zasoby w pliku: <strong>{previewImport.stats.resourcesCount}</strong> (niepołączone)
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleAllPreviewPhases}
                  className="px-2.5 py-1 text-xs font-medium rounded bg-white dark:bg-neutral-800 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition"
                >
                  {collapsedProjects.length > 0 ? 'Rozwiń fazy' : 'Zwiń fazy'}
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2.5 py-1 text-xs font-medium rounded bg-white dark:bg-neutral-800 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition"
                >
                  Inny plik
                </button>
                <button
                  type="button"
                  onClick={handleExitPreview}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-amber-600 text-white hover:bg-amber-700 transition"
                >
                  <X size={13} /> Zamknij podgląd
                </button>
              </div>
            </div>
          )}
          <div className="p-3 border-b border-neutral-100 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 flex justify-between items-center flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-gray-700 dark:text-gray-200 mr-2 flex items-center gap-1">
                <Settings size={16}/> Widok:
              </span>
              {[
                { label: 'Dni', value: ViewMode.Day },
                { label: 'Tygodnie', value: ViewMode.Week },
                { label: 'Miesiące', value: ViewMode.Month },
                { label: 'Lata', value: ViewMode.Year }
              ].map(lvl => (
                <button 
                  key={lvl.label} 
                  onClick={() => setViewMode(lvl.value)}
                  className={`px-3 py-1 text-sm rounded transition-colors ${viewMode === lvl.value ? 'bg-primary-600 text-white shadow-sm' : 'bg-neutral-200 text-neutral-700 hover:bg-neutral-300 dark:bg-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-600'}`}
                >
                  {lvl.label}
                </button>
              ))}
              {!previewImport && (
                <>
                  <div className="w-px h-6 bg-neutral-300 dark:bg-neutral-600 mx-2"></div>
                  <button 
                    onClick={isLocked ? undefined : () => openTaskModal(null)}
                    disabled={isLocked}
                    title={isLocked ? "Zablokowane" : ""}
                    className={`flex items-center gap-1 px-3 py-1 text-sm rounded transition ${isLocked ? 'bg-neutral-300 text-neutral-500 cursor-not-allowed dark:bg-neutral-800 dark:text-neutral-500' : 'bg-blue-100 text-blue-700 hover:bg-blue-200 dark:bg-blue-900/30 dark:text-blue-400'}`}
                  >
                    {isLocked ? <Lock size={16} /> : <Plus size={16} />} Dodaj zadanie
                  </button>
                  <button
                    onClick={handleUndo}
                    disabled={undoStack.length === 0}
                    title={undoStack.length > 0 ? `Cofnij ostatnią zmianę (${undoStack.length})` : 'Brak zmian do cofnięcia'}
                    className={`flex items-center gap-1 px-3 py-1 text-sm rounded transition ${
                      undoStack.length > 0
                        ? 'bg-amber-100 text-amber-700 hover:bg-amber-200 dark:bg-amber-900/30 dark:text-amber-400'
                        : 'bg-neutral-100 text-neutral-400 cursor-not-allowed dark:bg-neutral-800 dark:text-neutral-600'
                    }`}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>
                    Cofnij {undoStack.length > 0 && <span className="ml-0.5 text-xs font-bold opacity-70">({undoStack.length})</span>}
                  </button>
                </>
              )}
            </div>
            
            <div className="flex items-center gap-2">
              {!isFullscreen && !previewImport && (
                <button onClick={triggerDeleteProject} className="flex items-center gap-1 px-3 py-1 text-sm bg-red-100 text-red-600 rounded hover:bg-red-200 dark:bg-red-900/30 dark:text-red-400 transition">
                  <Trash2 size={14} /> Usuń schemat
                </button>
              )}
              <button onClick={toggleFullscreen} className="flex items-center gap-1 px-3 py-1 text-sm bg-neutral-200 text-neutral-700 rounded hover:bg-neutral-300 dark:bg-neutral-700 dark:text-neutral-200 transition">
                {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />} {isFullscreen ? 'Zwiń' : 'Pełny ekran'}
              </button>
            </div>
          </div>
          
          <div className={`flex-1 overflow-auto bg-white dark:bg-neutral-900 custom-scrollbar relative gantt-task-react-wrapper ${isDark ? 'dark-gantt' : ''}`}>
            {ganttData.length > 0 ? (
              <Gantt
                tasks={ganttData}
                viewMode={viewMode}
                onDateChange={handleTaskDateChange}
                onProgressChange={handleTaskProgressChange}
                onDoubleClick={handleTaskChange}
                onClick={openTaskModal}
                onExpanderClick={handleExpanderClick}
                listCellWidth="300px"
                ganttHeight={isFullscreen ? 800 : 500}
                columnWidth={getColumnWidth()}
                locale="pl"
                TaskListHeader={CustomTaskListHeader}
                TaskListTable={CustomTaskListTable}
              />
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-neutral-400 dark:text-neutral-500">
                <p className="text-lg">Ten harmonogram jest pusty.</p>
                <button onClick={() => openTaskModal(null)} className="mt-4 px-4 py-2 bg-primary-100 text-primary-700 rounded-lg dark:bg-primary-900/30 dark:text-primary-400">
                  Dodaj pierwsze zadanie
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <GanttTaskModal 
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        task={selectedTask}
        onSave={saveTaskFromModal}
        onDelete={(taskId) => {
          const task = rawGanttData.find(t => t.id === taskId) || { id: taskId, name: "Zadanie" };
          triggerDeleteTask(task);
        }}
        documents={documents}
        users={users}
        allTasks={ganttData}
      />

      <GlobalDeleteConfirmationModal
        isOpen={showDeleteProjectModal !== null}
        onClose={() => setShowDeleteProjectModal(null)}
        onConfirm={handleDeleteProject}
        title="Usuwanie projektu Gantt"
        itemName={showDeleteProjectModal?.name || "Wybrany projekt"}
        entityType="gantt-projects"
        entityId={showDeleteProjectModal?.id}
      />

      <GlobalDeleteConfirmationModal
        isOpen={showDeleteTaskModal !== null}
        onClose={() => setShowDeleteTaskModal(null)}
        onConfirm={handleTaskDelete}
        title="Usuwanie zadania"
        itemName={showDeleteTaskModal?.name || "Wybrane zadanie"}
        entityType="gantt-tasks"
        entityId={showDeleteTaskModal?.id}
      />
      
      <style dangerouslySetInnerHTML={{__html: `
        /* Pancerne nadpisanie kolorów biblioteki gantt-task-react dla trybu ciemnego */
        .dark-gantt {
          --bg-dark: #171717;
          --bg-dark-alt: #262626;
          --border-dark: #404040;
          --text-dark: #f5f5f5;
          --text-muted: #a3a3a3;
        }

        /* Lewy panel z tabelą - uniwersalnie każdy div */
        .dark-gantt div[style*="display: table"] {
          background-color: var(--bg-dark) !important;
          border-color: var(--border-dark) !important;
          color: var(--text-dark) !important;
        }

        .dark-gantt div {
          border-color: var(--border-dark) !important;
        }

        /* Wymuszamy ciemne tło na wierszach i nagłówkach tabeli po lewej stronie */
        .dark-gantt ._3T42e,
        .dark-gantt ._3_ygE,
        .dark-gantt ._3ZbQT,
        .dark-gantt ._2eZzQ {
          background-color: var(--bg-dark) !important;
          color: var(--text-dark) !important;
          border-color: var(--border-dark) !important;
        }
        
        .dark-gantt ._34SS0:nth-of-type(even) {
          background-color: var(--bg-dark-alt) !important;
        }
        
        /* Część z wykresem (SVG) */
        .dark-gantt svg {
          background-color: var(--bg-dark) !important;
        }

        /* Pancerne wyłapanie wszystkich prostych białych prostokątów z SVG (tło, nagłówki kalendarza) */
        .dark-gantt svg rect:not([rx]):not([ry]) {
          fill: var(--bg-dark) !important;
        }
        
        /* Podmiana kolorów wprost pod fill (jako fallback) */
        .dark-gantt svg rect[fill="#fff"],
        .dark-gantt svg rect[fill="#ffffff"] {
          fill: var(--bg-dark) !important;
        }
        
        .dark-gantt svg rect[fill="#f5f5f5"] {
          fill: var(--bg-dark-alt) !important;
        }
        
        /* Today / Dziś */
        .dark-gantt svg rect[fill="rgba(252, 248, 227, 0.5)"] {
          fill: rgba(64, 64, 64, 0.5) !important;
        }

        .dark-gantt svg text {
          fill: var(--text-dark) !important;
        }
        
        .dark-gantt svg text._2q1Kt,
        .dark-gantt svg text._3KcaM,
        .dark-gantt svg text[fill="#555"] {
          fill: var(--text-muted) !important;
        }

        .dark-gantt svg line,
        .dark-gantt svg path {
          stroke: var(--border-dark) !important;
        }

        .dark-gantt ._29NTg {
          color: var(--text-muted) !important;
        }

        /* Animacja w postaci ukośnych pasów przesuwających się poziomo */
        @keyframes slide-stripes {
          from { -webkit-mask-position: 0 0; mask-position: 0 0; }
          to { -webkit-mask-position: 40px 0; mask-position: 40px 0; }
        }

        .gantt-task-react-wrapper svg g > rect:nth-of-type(2) {
          -webkit-mask-image: linear-gradient(
            -45deg,
            rgba(0,0,0,1) 25%,
            rgba(0,0,0,0.35) 25%,
            rgba(0,0,0,0.35) 50%,
            rgba(0,0,0,1) 50%,
            rgba(0,0,0,1) 75%,
            rgba(0,0,0,0.35) 75%,
            rgba(0,0,0,0.35) 100%
          );
          mask-image: linear-gradient(
            -45deg,
            rgba(0,0,0,1) 25%,
            rgba(0,0,0,0.35) 25%,
            rgba(0,0,0,0.35) 50%,
            rgba(0,0,0,1) 50%,
            rgba(0,0,0,1) 75%,
            rgba(0,0,0,0.35) 75%,
            rgba(0,0,0,0.35) 100%
          );
          -webkit-mask-size: 40px 40px;
          mask-size: 40px 40px;
          animation: slide-stripes 1s linear infinite;
        }
      `}} />
    </div>
  );
};

export default GanttPage;
