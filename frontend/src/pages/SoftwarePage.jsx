import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, Plus, Code, GitBranch, Clock, User, ChevronRight, Cpu, Tag, Copy, Trash2, Edit2, MessageSquare } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import SoftwareProjectModal from '../components/SoftwareProjectModal';
import SoftwareProjectView from '../components/SoftwareProjectView';
import QaTicketsInbox from '../components/qa/QaTicketsInbox';
import axios from 'axios';
import API_URL from '../config';
import useAuthStore from '../store/authStore';
import toast from 'react-hot-toast';

const statusColors = {
  'Draft': 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  'Development': 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
  'Testing': 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
  'To verify': 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
  'Approved': 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
  'Released': 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  'Deprecated': 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  'Rejected': 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
};

const getStatusColor = (status) => {
  return statusColors[status] || statusColors['Draft'];
};

const SoftwarePage = () => {
  const { hasPermission } = useAuthStore();
  const canWrite = hasPermission('software', 'write');
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('projects');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('All');
  
  const [projects, setProjects] = useState([]);
  const [qaSummary, setQaSummary] = useState({});
  const [loading, setLoading] = useState(true);
  
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState(null);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState(null);

  const handleContextMenu = (e, project) => {
    e.preventDefault();
    setContextMenu({
      mouseX: e.clientX - 2,
      mouseY: e.clientY - 4,
      project
    });
  };

  const handleCloseContextMenu = () => {
    setContextMenu(null);
  };

  useEffect(() => {
    window.addEventListener('click', handleCloseContextMenu);
    return () => window.removeEventListener('click', handleCloseContextMenu);
  }, []);

  const fetchProjects = async () => {
    try {
      setLoading(true);
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      const res = await axios.get(`${API_URL}/software/projects`, { headers });
      setProjects(res.data);
      axios.get(`${API_URL}/tests/qa/software-projects/qa-summary`, { headers })
        .then((r) => setQaSummary(r.data || {}))
        .catch(() => {});
    } catch (error) {
      console.error('Błąd pobierania projektów', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  useEffect(() => {
    const projectId = searchParams.get('projectId');
    if (projectId && projects.length > 0) {
      const project = projects.find(p => String(p.id) === projectId);
      if (project) {
        setSelectedProject(project);
      }
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('projectId');
      setSearchParams(newParams, { replace: true });
    }
  }, [searchParams, projects, setSearchParams]);

  const filteredProjects = projects.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.type && p.type.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesType = filterType === 'All' || p.type === filterType;
    return matchesSearch && matchesType;
  });

  return (
    <div className="space-y-6 relative h-full">
      <AnimatePresence mode="wait">
        {!selectedProject ? (
          <motion.div 
            key="list"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Code className="text-orange-500" />
                  Oprogramowanie
                </h1>
                <p className="text-neutral-500 dark:text-neutral-400 mt-1">Zarządzaj projektami, wersjami i ticketami z testów QA</p>
              </div>
              
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg bg-neutral-100 dark:bg-neutral-800 p-1 border border-neutral-200 dark:border-neutral-700 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setActiveTab('projects')}
                    className={`px-3 py-1.5 rounded-md transition-colors ${activeTab === 'projects' ? 'bg-orange-500 text-white shadow-sm' : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'}`}
                  >
                    Projekty ({projects.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('tickets')}
                    className={`px-3 py-1.5 rounded-md transition-colors flex items-center gap-1.5 ${activeTab === 'tickets' ? 'bg-orange-500 text-white shadow-sm' : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'}`}
                  >
                    <MessageSquare size={13} />
                    Tickety QA
                    {Object.values(qaSummary).reduce((s, v) => s + (v?.open || 0), 0) > 0 && (
                      <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${activeTab === 'tickets' ? 'bg-white/20 text-white' : 'bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300'}`}>
                        {Object.values(qaSummary).reduce((s, v) => s + (v?.open || 0), 0)}
                      </span>
                    )}
                  </button>
                </div>

                {canWrite && activeTab === 'projects' && (
                  <button
                    onClick={() => setIsProjectModalOpen(true)}
                    className="flex items-center gap-2 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-lg font-medium transition-colors shadow-sm"
                  >
                    <Plus size={20} />
                    Nowy Projekt
                  </button>
                )}
              </div>
            </div>

            {activeTab === 'tickets' ? (
              <QaTicketsInbox canWrite={canWrite} showProjectLink={true} onTicketsChanged={fetchProjects} />
            ) : (
            <>
            <div className="bg-white dark:bg-neutral-800 rounded-xl shadow-sm border border-neutral-200 dark:border-neutral-700 p-4">
              <div className="flex items-center gap-4">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 w-5 h-5" />
                  <input
                    type="text"
                    placeholder="Szukaj projektów, wersji..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500 text-neutral-900 dark:text-neutral-100"
                  />
                </div>
                <select
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                  className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500 text-neutral-900 dark:text-neutral-100"
                >
                  <option value="All">Wszystkie typy</option>
                  <option value="Firmware">Firmware</option>
                  <option value="Web App">Aplikacje Webowe</option>
                  <option value="Desktop App">Aplikacje Desktopowe</option>
                  <option value="Mobile App">Aplikacje Mobilne</option>
                  <option value="Skrypty">Skrypty</option>
                </select>
              </div>
            </div>

            {loading ? (
              <div className="flex justify-center p-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-orange-500"></div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredProjects.map(project => (
                  <motion.div 
                    key={project.id}
                    whileHover={{ y: -2, boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)' }}
                    onClick={() => setSelectedProject(project)}
                    onContextMenu={(e) => handleContextMenu(e, project)}
                    className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-6 hover:shadow-lg transition-all cursor-pointer group flex flex-col"
                  >
                    <div className="flex justify-between items-start mb-4">
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                          project.type === 'Firmware' ? 'bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400' :
                          project.type === 'Web App' ? 'bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400' :
                          'bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400'
                        }`}>
                          <Cpu className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="font-semibold text-neutral-900 dark:text-white group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">
                            {project.name}
                          </h3>
                          <p className="text-sm text-neutral-500">{project.type}</p>
                        </div>
                      </div>
                      <span className={`px-2.5 py-1 text-xs rounded-full border ${getStatusColor(project.status)}`}>
                        {project.status}
                      </span>
                    </div>

                    <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-6 line-clamp-2 flex-1">
                      {project.description}
                    </p>

                    <div className="flex justify-between items-center text-sm mt-auto pt-4 border-t border-neutral-100 dark:border-neutral-700">
                      <div className="flex items-center gap-2 text-neutral-500">
                        <Tag className="w-4 h-4" />
                        <span>{project.version}</span>
                        {qaSummary[project.id]?.open > 0 && (
                          <span className="ml-1 px-2 py-0.5 text-[11px] font-semibold rounded-full bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300 border border-orange-200 dark:border-orange-800">
                            QA: {qaSummary[project.id].open} otw.
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-neutral-500">
                        <Clock className="w-4 h-4" />
                        <span>{new Date(project.updatedAt || project.createdAt || project.lastUpdate).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
            
            {!loading && filteredProjects.length === 0 && (
               <div className="text-center py-12 bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700">
                 <Code className="mx-auto h-12 w-12 text-neutral-400 mb-3" />
                 <h3 className="text-lg font-medium text-neutral-900 dark:text-neutral-100">Brak projektów</h3>
                 <p className="text-neutral-500">Nie znaleziono projektów pasujących do kryteriów.</p>
               </div>
            )}
            </>
            )}
          </motion.div>
        ) : (
          <motion.div
            key="details"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.2 }}
            className="h-full"
          >
             <SoftwareProjectView 
               project={selectedProject} 
               onBack={() => {
                 setSelectedProject(null);
                 fetchProjects();
               }} 
               onUpdate={(updatedStatus) => {
                 if (updatedStatus) {
                   setSelectedProject(prev => prev ? { ...prev, status: updatedStatus } : null);
                 }
                 fetchProjects();
               }}
             />
          </motion.div>
        )}
      </AnimatePresence>

      {isProjectModalOpen && (
        <SoftwareProjectModal 
          isOpen={isProjectModalOpen} 
          onClose={() => setIsProjectModalOpen(false)} 
          onSave={() => {
            fetchProjects();
            setIsProjectModalOpen(false);
          }}
        />
      )}

      {contextMenu !== null && (
        <div 
          className="fixed z-[100] bg-white dark:bg-neutral-800 shadow-xl rounded-lg py-1 border border-neutral-200 dark:border-neutral-700 w-56 text-sm"
          style={{ top: contextMenu.mouseY, left: contextMenu.mouseX }}
          onClick={handleCloseContextMenu}
        >
          <button
            className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
            onClick={() => setSelectedProject(contextMenu.project)}
          >
            <Code size={16} /> Otwórz
          </button>
          <button
            className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
            onClick={() => {
              navigator.clipboard.writeText(contextMenu.project.name || '');
              toast.success('Skopiowano nazwę');
            }}
          >
            <Copy size={16} /> Kopiuj nazwę
          </button>
          <button
            className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
            onClick={() => {
              navigator.clipboard.writeText(contextMenu.project.version || '-');
              toast.success('Skopiowano wersję');
            }}
          >
            <Copy size={16} /> Kopiuj wersję
          </button>
        </div>
      )}

    </div>
  );
};

export default SoftwarePage;
