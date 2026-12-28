import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Plus, Edit2, Trash2, Save, X, Search, Calendar, FolderGit2, Inbox, CheckCircle2, XCircle } from 'lucide-react';
import rcpApi from '../../api/rcpAxios';
import toast from 'react-hot-toast';

const AdminProjectsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = ['projects', 'holidays', 'requests'].includes(searchParams.get('tab'))
    ? searchParams.get('tab')
    : 'projects';
  const [activeTab, setActiveTab] = useState(initialTab); // projects | holidays | requests

  // --- PROJECT REQUESTS STATE ---
  const [projectRequests, setProjectRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [processingRequestId, setProcessingRequestId] = useState(null);

  // --- PROJECTS STATE ---
  const [projects, setProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectSearch, setProjectSearch] = useState('');

  const [editingProject, setEditingProject] = useState(null);
  const [isAddingProject, setIsAddingProject] = useState(false);
  const [projectForm, setProjectForm] = useState({ name: '', code: '', description: '', status: 'aktywny', color: '#3b82f6' });

  // --- HOLIDAYS STATE ---
  const [holidays, setHolidays] = useState([]);
  const [holidaysLoading, setHolidaysLoading] = useState(true);
  const [holidaySearch, setHolidaySearch] = useState('');

  const [editingHoliday, setEditingHoliday] = useState(null);
  const [isAddingHoliday, setIsAddingHoliday] = useState(false);
  const [holidayForm, setHolidayForm] = useState({ name: '', date: '' });

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (['projects', 'holidays', 'requests'].includes(tabParam)) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  useEffect(() => {
    fetchProjects();
    fetchHolidays();
    fetchProjectRequests();
  }, []);

  // --- PROJECT REQUESTS API ---
  const fetchProjectRequests = async () => {
    setRequestsLoading(true);
    try {
      const res = await rcpApi.get('/projects/requests');
      setProjectRequests(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      toast.error('Błąd pobierania próśb o projekty');
    } finally {
      setRequestsLoading(false);
    }
  };

  const approveProjectRequest = async (reqItem) => {
    setProcessingRequestId(reqItem.id);
    try {
      await rcpApi.post(`/projects/requests/${reqItem.id}/approve`, {});
      toast.success(`Utworzono projekt "${reqItem.name}"`);
      fetchProjects();
      fetchProjectRequests();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd zatwierdzania prośby');
    } finally {
      setProcessingRequestId(null);
    }
  };

  const rejectProjectRequest = async (reqItem) => {
    const reason = window.prompt(`Powód odrzucenia prośby o projekt "${reqItem.name}" (opcjonalnie):`, '');
    if (reason === null) return; // cancelled
    setProcessingRequestId(reqItem.id);
    try {
      await rcpApi.post(`/projects/requests/${reqItem.id}/reject`, { reason });
      toast.success('Odrzucono prośbę o projekt');
      fetchProjectRequests();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd odrzucania prośby');
    } finally {
      setProcessingRequestId(null);
    }
  };

  // --- PROJECTS API ---
  const fetchProjects = async () => {
    setProjectsLoading(true);
    try {
      const res = await rcpApi.get('/projects/all');
      setProjects(res.data);
    } catch (err) {
      toast.error('Błąd pobierania projektów');
    } finally {
      setProjectsLoading(false);
    }
  };

  const saveProject = async () => {
    if (!projectForm.name) return toast.error('Nazwa projektu jest wymagana');
    try {
      if (editingProject) {
        await rcpApi.put(`/projects/${editingProject}`, projectForm);
        toast.success(`Zaktualizowano projekt (Status: ${projectForm.status})`);
      } else {
        await rcpApi.post('/projects', projectForm);
        toast.success('Dodano nowy projekt');
      }
      setEditingProject(null);
      setIsAddingProject(false);
      fetchProjects();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd zapisu projektu');
    }
  };

  const deleteProject = async (id) => {
    if (!window.confirm('Czy na pewno chcesz usunąć ten projekt? Powiązane godziny mogą zostać usunięte.')) return;
    try {
      await rcpApi.delete(`/projects/${id}`);
      toast.success('Usunięto projekt');
      fetchProjects();
    } catch (err) {
      toast.error('Błąd usuwania projektu');
    }
  };

  // --- HOLIDAYS API ---
  const fetchHolidays = async () => {
    setHolidaysLoading(true);
    try {
      const res = await rcpApi.get('/holidays');
      setHolidays(res.data);
    } catch (err) {
      toast.error('Błąd pobierania świąt');
    } finally {
      setHolidaysLoading(false);
    }
  };

  const saveHoliday = async () => {
    if (!holidayForm.name || !holidayForm.date) return toast.error('Nazwa i data są wymagane');
    try {
      if (editingHoliday) {
        await rcpApi.put(`/holidays/${editingHoliday}`, holidayForm);
        toast.success('Zapisano święto');
      } else {
        await rcpApi.post('/holidays', holidayForm);
        toast.success('Dodano święto');
      }
      setEditingHoliday(null);
      setIsAddingHoliday(false);
      fetchHolidays();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd zapisu święta');
    }
  };

  const deleteHoliday = async (id) => {
    if (!window.confirm('Czy na pewno chcesz usunąć to święto?')) return;
    try {
      await rcpApi.delete(`/holidays/${id}`);
      toast.success('Usunięto święto');
      fetchHolidays();
    } catch (err) {
      toast.error('Błąd usuwania');
    }
  };

  // --- RENDER HELPERS ---
  const filteredProjects = projects.filter(p => p.name.toLowerCase().includes(projectSearch.toLowerCase()));
  const filteredHolidays = holidays.filter(h => h.name.toLowerCase().includes(holidaySearch.toLowerCase()));

  const cardClasses = "bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-sm";

  const pendingRequestsCount = projectRequests.filter(r => r.status === 'oczekuje').length;
  const switchTab = (tab) => {
    setActiveTab(tab);
    setSearchParams(tab === 'projects' ? {} : { tab });
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white mb-1">Konfiguracja Słowników (RCP)</h1>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm">Zarządzaj projektami, prośbami pracowników i dniami wolnymi w systemie</p>
        </div>
      </div>

      <div className="flex flex-wrap bg-neutral-100 dark:bg-neutral-900 p-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700/50 w-full sm:w-auto self-start gap-1">
        <button
          onClick={() => switchTab('projects')}
          className={`flex-1 sm:flex-none flex items-center justify-center gap-2 py-2.5 px-6 rounded-lg text-sm font-medium transition-all ${activeTab === 'projects' ? 'bg-white dark:bg-neutral-800 text-blue-600 dark:text-blue-400 shadow-sm border border-neutral-200 dark:border-neutral-700' : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
            }`}
        >
          <FolderGit2 size={18} />
          Projekty
        </button>
        <button
          onClick={() => switchTab('requests')}
          className={`flex-1 sm:flex-none flex items-center justify-center gap-2 py-2.5 px-6 rounded-lg text-sm font-medium transition-all ${activeTab === 'requests' ? 'bg-white dark:bg-neutral-800 text-blue-600 dark:text-blue-400 shadow-sm border border-neutral-200 dark:border-neutral-700' : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
            }`}
        >
          <Inbox size={18} />
          Prośby o projekty
          {pendingRequestsCount > 0 && (
            <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-amber-500 text-white">
              {pendingRequestsCount}
            </span>
          )}
        </button>
        <button
          onClick={() => switchTab('holidays')}
          className={`flex-1 sm:flex-none flex items-center justify-center gap-2 py-2.5 px-6 rounded-lg text-sm font-medium transition-all ${activeTab === 'holidays' ? 'bg-white dark:bg-neutral-800 text-blue-600 dark:text-blue-400 shadow-sm border border-neutral-200 dark:border-neutral-700' : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
            }`}
        >
          <Calendar size={18} />
          Święta i Dni Wolne
        </button>
      </div>

      {activeTab === 'projects' && (
        <div className={`${cardClasses} overflow-hidden`}>
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-700 flex flex-col sm:flex-row items-center gap-3 justify-between bg-neutral-50 dark:bg-neutral-900/50">
            <div className="relative w-full max-w-sm">
              <input
                type="text" placeholder="Szukaj projektu..." value={projectSearch} onChange={e => setProjectSearch(e.target.value)}
                className="w-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg pl-9 pr-3 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-blue-500"
              />
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            </div>

            <button
              onClick={() => { setIsAddingProject(true); setEditingProject(null); setProjectForm({ name: '', code: '', description: '', status: 'aktywny', color: '#3b82f6' }); }}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition-colors w-full sm:w-auto justify-center"
            >
              <Plus size={16} /> Dodaj Projekt
            </button>
          </div>

          {(isAddingProject || editingProject) && (
            <div className="p-4 bg-blue-50/50 dark:bg-blue-900/10 border-b border-blue-100 dark:border-blue-900/50">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-500 mb-1">Nazwa Projektu *</label>
                  <input type="text" value={projectForm.name || ''} onChange={e => setProjectForm({ ...projectForm, name: e.target.value })} className="w-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-500 mb-1">Kod (Opcjonalny)</label>
                  <input type="text" value={projectForm.code || ''} onChange={e => setProjectForm({ ...projectForm, code: e.target.value })} className="w-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-500 mb-1">Status</label>
                  <select value={projectForm.status} onChange={e => setProjectForm({ ...projectForm, status: e.target.value })} className="w-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-blue-500">
                    <option value="aktywny">Aktywny</option>
                    <option value="zakończony">Zakończony</option>
                    <option value="wycofany">Wycofany</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-500 mb-1">Kolor HEX</label>
                  <div className="flex gap-2">
                    <input type="color" value={projectForm.color} onChange={e => setProjectForm({ ...projectForm, color: e.target.value })} className="w-10 h-8 rounded border-none cursor-pointer p-0 bg-transparent" />
                    <input type="text" value={projectForm.color} onChange={e => setProjectForm({ ...projectForm, color: e.target.value })} className="flex-1 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-blue-500" />
                  </div>
                </div>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button onClick={() => { setIsAddingProject(false); setEditingProject(null); }} className="px-4 py-1.5 text-sm font-medium text-neutral-600 hover:bg-neutral-200 dark:text-neutral-300 dark:hover:bg-neutral-700 rounded-lg transition-colors">Anuluj</button>
                <button onClick={saveProject} className="px-4 py-1.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors flex items-center gap-2"><Save size={14} /> Zapisz</button>
              </div>
            </div>
          )}

          {projectsLoading ? (
            <div className="flex items-center justify-center h-48"><div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-neutral-50 dark:bg-neutral-900/50 border-b border-neutral-200 dark:border-neutral-700">
                    <th className="px-6 py-3 text-xs font-semibold text-neutral-500 uppercase">Projekt</th>
                    <th className="px-6 py-3 text-xs font-semibold text-neutral-500 uppercase">Kod</th>
                    <th className="px-6 py-3 text-xs font-semibold text-neutral-500 uppercase">Status</th>
                    <th className="px-6 py-3 text-xs font-semibold text-neutral-500 uppercase">Zaraportowane</th>
                    <th className="px-6 py-3 text-xs font-semibold text-neutral-500 uppercase text-right">Akcje</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                  {filteredProjects.map(p => (
                    <tr key={p.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: p.color || '#3b82f6' }} />
                          <span className="font-medium text-neutral-900 dark:text-white">{p.name}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm text-neutral-500">{p.code || '—'}</td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-semibold uppercase ${p.status === 'aktywny' ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' :
                            p.status === 'zakończony' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400' :
                              'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
                          }`}>
                          {p.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 font-semibold text-blue-600 dark:text-blue-400">
                        {p.total_hours ? `${p.total_hours.toFixed(1)}h` : '0.0h'}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex justify-end gap-2">
                          <button onClick={() => { setEditingProject(p.id); setProjectForm(p); setIsAddingProject(false); }} className="p-1.5 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-900/20 rounded transition-colors">
                            <Edit2 size={16} />
                          </button>
                          <button onClick={() => deleteProject(p.id)} className="p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20 rounded transition-colors">
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredProjects.length === 0 && (
                    <tr><td colSpan="5" className="px-6 py-8 text-center text-neutral-500">Brak projektów.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'requests' && (
        <div className={`${cardClasses} overflow-hidden`}>
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-700 flex items-center justify-between bg-neutral-50 dark:bg-neutral-900/50">
            <div>
              <h2 className="text-sm font-bold text-neutral-900 dark:text-white">Prośby pracowników o utworzenie projektu</h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Zatwierdzenie automatycznie tworzy aktywny projekt i powiadamia pracownika</p>
            </div>
          </div>

          {requestsLoading ? (
            <div className="flex items-center justify-center h-48"><div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-neutral-50 dark:bg-neutral-900/50 border-b border-neutral-200 dark:border-neutral-700">
                    <th className="px-6 py-3 text-xs font-semibold text-neutral-500 uppercase">Projekt</th>
                    <th className="px-6 py-3 text-xs font-semibold text-neutral-500 uppercase">Kod / Klient</th>
                    <th className="px-6 py-3 text-xs font-semibold text-neutral-500 uppercase">Zgłaszający</th>
                    <th className="px-6 py-3 text-xs font-semibold text-neutral-500 uppercase">Status</th>
                    <th className="px-6 py-3 text-xs font-semibold text-neutral-500 uppercase text-right">Akcje</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                  {projectRequests.map(reqItem => (
                    <tr key={reqItem.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                      <td className="px-6 py-4">
                        <div className="font-semibold text-neutral-900 dark:text-white">{reqItem.name}</div>
                        {reqItem.description && (
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 max-w-md">{reqItem.description}</p>
                        )}
                        {reqItem.rejection_reason && (
                          <p className="text-xs text-red-500 mt-0.5">Powód odrzucenia: {reqItem.rejection_reason}</p>
                        )}
                      </td>
                      <td className="px-6 py-4 text-sm text-neutral-600 dark:text-neutral-300">
                        <div>{reqItem.code || '—'}</div>
                        {reqItem.client && <div className="text-xs text-neutral-400">{reqItem.client}</div>}
                      </td>
                      <td className="px-6 py-4 text-sm text-neutral-700 dark:text-neutral-300">
                        <div>{reqItem.requester?.full_name || reqItem.requester?.username || 'Pracownik'}</div>
                        <div className="text-xs text-neutral-400">
                          {reqItem.created_at ? new Date(reqItem.created_at).toLocaleDateString('pl-PL') : ''}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-semibold uppercase ${reqItem.status === 'zatwierdzony'
                            ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                            : reqItem.status === 'odrzucony'
                              ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                              : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                          }`}>
                          {reqItem.status === 'oczekuje' ? 'Oczekuje' : reqItem.status === 'zatwierdzony' ? 'Zatwierdzony' : 'Odrzucony'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        {reqItem.status === 'oczekuje' ? (
                          <div className="flex justify-end gap-2">
                            <button
                              onClick={() => approveProjectRequest(reqItem)}
                              disabled={processingRequestId === reqItem.id}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
                            >
                              <CheckCircle2 size={14} /> Zatwierdź
                            </button>
                            <button
                              onClick={() => rejectProjectRequest(reqItem)}
                              disabled={processingRequestId === reqItem.id}
                              className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-900/20 dark:hover:bg-red-900/40 dark:text-red-400 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
                            >
                              <XCircle size={14} /> Odrzuć
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-neutral-400">
                            {reqItem.reviewer?.full_name || reqItem.reviewer?.username || 'Rozpatrzone'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {projectRequests.length === 0 && (
                    <tr><td colSpan="5" className="px-6 py-8 text-center text-neutral-500">Brak próśb o utworzenie projektów.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'holidays' && (
        <div className={`${cardClasses} overflow-hidden`}>
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-700 flex flex-col sm:flex-row items-center gap-3 justify-between bg-neutral-50 dark:bg-neutral-900/50">
            <div className="relative w-full max-w-sm">
              <input
                type="text" placeholder="Szukaj święta..." value={holidaySearch} onChange={e => setHolidaySearch(e.target.value)}
                className="w-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg pl-9 pr-3 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-blue-500"
              />
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            </div>

            <button
              onClick={() => { setIsAddingHoliday(true); setEditingHoliday(null); setHolidayForm({ name: '', date: '' }); }}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition-colors w-full sm:w-auto justify-center"
            >
              <Plus size={16} /> Dodaj Święto
            </button>
          </div>

          {(isAddingHoliday || editingHoliday) && (
            <div className="p-4 bg-blue-50/50 dark:bg-blue-900/10 border-b border-blue-100 dark:border-blue-900/50">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
                <div>
                  <label className="block text-xs font-medium text-neutral-500 mb-1">Nazwa (np. Boże Ciało) *</label>
                  <input type="text" value={holidayForm.name} onChange={e => setHolidayForm({ ...holidayForm, name: e.target.value })} className="w-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-500 mb-1">Data *</label>
                  <input type="date" value={holidayForm.date} onChange={e => setHolidayForm({ ...holidayForm, date: e.target.value })} className="w-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-blue-500" />
                </div>
              </div>
              <div className="mt-4 flex justify-end gap-2 max-w-xl">
                <button onClick={() => { setIsAddingHoliday(false); setEditingHoliday(null); }} className="px-4 py-1.5 text-sm font-medium text-neutral-600 hover:bg-neutral-200 dark:text-neutral-300 dark:hover:bg-neutral-700 rounded-lg transition-colors">Anuluj</button>
                <button onClick={saveHoliday} className="px-4 py-1.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors flex items-center gap-2"><Save size={14} /> Zapisz</button>
              </div>
            </div>
          )}

          {holidaysLoading ? (
            <div className="flex items-center justify-center h-48"><div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-neutral-50 dark:bg-neutral-900/50 border-b border-neutral-200 dark:border-neutral-700">
                    <th className="px-6 py-3 text-xs font-semibold text-neutral-500 uppercase">Data</th>
                    <th className="px-6 py-3 text-xs font-semibold text-neutral-500 uppercase">Nazwa Święta</th>
                    <th className="px-6 py-3 text-xs font-semibold text-neutral-500 uppercase text-right">Akcje</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                  {filteredHolidays.map(h => (
                    <tr key={h.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                      <td className="px-6 py-4 font-medium text-neutral-900 dark:text-white w-48">{h.date}</td>
                      <td className="px-6 py-4 text-sm text-neutral-700 dark:text-neutral-200">{h.name}</td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex justify-end gap-2">
                          <button onClick={() => { setEditingHoliday(h.id); setHolidayForm(h); setIsAddingHoliday(false); }} className="p-1.5 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-900/20 rounded transition-colors">
                            <Edit2 size={16} />
                          </button>
                          <button onClick={() => deleteHoliday(h.id)} className="p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20 rounded transition-colors">
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredHolidays.length === 0 && (
                    <tr><td colSpan="3" className="px-6 py-8 text-center text-neutral-500">Brak dni wolnych.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default AdminProjectsPage;
