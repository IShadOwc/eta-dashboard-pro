import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Search, Plus, Filter, Wrench, AlertTriangle, Clock, CheckCircle2, 
  Calendar, LayoutGrid, List, User, MapPin, ChevronRight, Edit2, Trash2, ArrowUpDown, Copy, Lock, Eye
} from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import IssueModal from '../components/IssueModal';
import GlobalDeleteConfirmationModal from '../components/GlobalDeleteConfirmationModal';

const STATUS_BADGES = {
  'Nowe zgłoszenie': 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800',
  'Przyjęte': 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-300 dark:border-indigo-800',
  'Oczekuje na części': 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800',
  'W trakcie naprawy': 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-900/30 dark:text-orange-300 dark:border-orange-800',
  'Zakończone': 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800',
  'Zamknięte': 'bg-neutral-100 text-neutral-700 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700'
};

const PRIORITY_BADGES = {
  'Krytyczny': 'bg-red-50 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800 font-bold',
  'Wysoki': 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-800',
  'Normalny': 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700',
  'Niski': 'bg-neutral-50 text-neutral-500 border-neutral-200 dark:bg-neutral-800/60 dark:text-neutral-400 dark:border-neutral-700'
};

const IssuesPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [issues, setIssues] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, critical: 0, inRepair: 0, planned: 0, closed: 0 });
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [markerFilter, setMarkerFilter] = useState('all');
  const [viewMode, setViewMode] = useState('table'); // 'table' or 'kanban'
  const [kanbanGroupBy, setKanbanGroupBy] = useState('status'); // 'status' or 'marker'

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedIssueId, setSelectedIssueId] = useState(null);
  const [modalMode, setModalMode] = useState('view'); // 'view' or 'edit'
  const [showDeleteModal, setShowDeleteModal] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);

  const handleContextMenu = (e, issue) => {
    e.preventDefault();
    setContextMenu({
      mouseX: e.clientX - 2,
      mouseY: e.clientY - 4,
      issue
    });
  };

  const handleCloseContextMenu = () => {
    setContextMenu(null);
  };

  useEffect(() => {
    window.addEventListener('click', handleCloseContextMenu);
    return () => window.removeEventListener('click', handleCloseContextMenu);
  }, []);

  const { hasPermission, user, isMaintenanceMode } = useAuthStore();
  const canWrite = hasPermission('issues', 'write');
  const isLocked = isMaintenanceMode && !user?.is_admin;

  const fetchIssues = async () => {
    setLoading(true);
    try {
      const [issuesRes, statsRes] = await Promise.all([
        api.get('/issues'),
        api.get('/issues/stats')
      ]);
      setIssues(issuesRes.data || []);
      setStats(statsRes.data || { total: 0, active: 0, critical: 0, inRepair: 0, planned: 0, closed: 0 });
    } catch (err) {
      toast.error('Błąd pobierania listy zgłoszeń');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchIssues();
  }, []);

  useEffect(() => {
    const issueId = searchParams.get('issueId');
    if (issueId && issues.length > 0) {
      const issue = issues.find(i => String(i.id) === issueId);
      if (issue) {
        setSelectedIssueId(issue.id);
        setModalMode('view');
        setIsModalOpen(true);
      }
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('issueId');
      setSearchParams(newParams, { replace: true });
    }
  }, [searchParams, issues, setSearchParams]);

  const handleOpenAdd = () => {
    setSelectedIssueId(null);
    setModalMode('edit');
    setIsModalOpen(true);
  };

  const handleOpenPreview = (id) => {
    setSelectedIssueId(id);
    setModalMode('view');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (id) => {
    setSelectedIssueId(id);
    setModalMode('edit');
    setIsModalOpen(true);
  };

  const handleDelete = async () => {
    if (!showDeleteModal) return;
    try {
      await api.delete(`/issues/${showDeleteModal.id}`);
      toast.success('Zgłoszenie usunięte');
      fetchIssues();
    } catch (err) {
      toast.error('Błąd usuwania zgłoszenia');
    } finally {
      setShowDeleteModal(null);
    }
  };

  const uniqueMarkers = Array.from(
    new Set(issues.map(i => i.marker || i.product?.name).filter(Boolean))
  );

  // Filtering
  const filteredIssues = issues.filter(issue => {
    const matchesSearch = 
      (issue.issue_number && issue.issue_number.toLowerCase().includes(search.toLowerCase())) ||
      (issue.product?.name && issue.product.name.toLowerCase().includes(search.toLowerCase())) ||
      (issue.product?.serial_number && issue.product.serial_number.toLowerCase().includes(search.toLowerCase())) ||
      (issue.client?.company_name && issue.client.company_name.toLowerCase().includes(search.toLowerCase())) ||
      (issue.client?.name && issue.client.name.toLowerCase().includes(search.toLowerCase())) ||
      (issue.reported_by && issue.reported_by.toLowerCase().includes(search.toLowerCase())) ||
      (issue.assigned_to && issue.assigned_to.toLowerCase().includes(search.toLowerCase())) ||
      (issue.location && issue.location.toLowerCase().includes(search.toLowerCase())) ||
      (issue.marker && issue.marker.toLowerCase().includes(search.toLowerCase()));

    let matchesStatus = true;
    if (statusFilter === 'active') {
      matchesStatus = !['Zakończone', 'Zamknięte'].includes(issue.status);
    } else if (statusFilter === 'planned') {
      matchesStatus = issue.planned_visit_date && !['Zakończone', 'Zamknięte'].includes(issue.status);
    } else if (statusFilter !== 'all') {
      matchesStatus = issue.status === statusFilter;
    }

    const matchesPriority = priorityFilter === 'all' || issue.priority === priorityFilter;
    const currentMarker = issue.marker || issue.product?.name;
    const matchesMarker = markerFilter === 'all' || currentMarker === markerFilter;

    return matchesSearch && matchesStatus && matchesPriority && matchesMarker;
  });

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-3">
            <span className="p-2 rounded-xl bg-primary-100 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400">
              <Wrench size={24} />
            </span>
            Usterki i Serwis
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 mt-1">
            Zgłoszenia awarii, protokoły serwisowe i wymiana podzespołów
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Przełącznik widoku: Tabela vs Kanban */}
          <div className="flex items-center bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-1 shadow-sm">
            <button
              onClick={() => setViewMode('table')}
              className={`p-2 rounded-lg text-sm font-medium transition-colors ${
                viewMode === 'table'
                  ? 'bg-neutral-100 dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-sm'
                  : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400'
              }`}
              title="Widok tabeli"
            >
              <List size={18} />
            </button>
            <button
              onClick={() => setViewMode('kanban')}
              className={`p-2 rounded-lg text-sm font-medium transition-colors ${
                viewMode === 'kanban'
                  ? 'bg-neutral-100 dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-sm'
                  : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400'
              }`}
              title="Tablica Kanban"
            >
              <LayoutGrid size={18} />
            </button>
          </div>

          {canWrite && (
            <button
              onClick={isLocked ? undefined : handleOpenAdd}
              disabled={isLocked}
              title={isLocked ? "Tryb konserwacji: Zablokowane" : ""}
              className={`flex items-center gap-2 px-4 py-2.5 text-white text-sm font-medium rounded-xl shadow-sm transition-all duration-200 ${
                isLocked ? 'bg-neutral-300 text-neutral-500 cursor-not-allowed dark:bg-neutral-800 dark:text-neutral-500' : 'bg-primary-600 hover:bg-primary-700'
              }`}
            >
              {isLocked ? <Lock size={18} /> : <Plus size={18} />}
              <span>Nowe zgłoszenie</span>
            </button>
          )}
        </div>
      </header>

      {/* KPI Cards (Zamiast dziesiątek kafelków wyróżników - 4 czytelne metryki z filtrem) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Aktywne zgłoszenia',
            value: stats.active,
            icon: <Clock size={20} />,
            color: 'text-blue-600 bg-blue-50 border-blue-100 dark:bg-blue-900/20 dark:border-blue-800/40 dark:text-blue-400',
            activeState: statusFilter === 'active',
            onClick: () => {
              setStatusFilter(statusFilter === 'active' ? 'all' : 'active');
            }
          },
          {
            label: 'W trakcie naprawy',
            value: stats.inRepair,
            icon: <Wrench size={20} />,
            color: 'text-amber-600 bg-amber-50 border-amber-100 dark:bg-amber-900/20 dark:border-amber-800/40 dark:text-amber-400',
            activeState: statusFilter === 'W trakcie naprawy',
            onClick: () => {
              setStatusFilter(statusFilter === 'W trakcie naprawy' ? 'all' : 'W trakcie naprawy');
            }
          },
          {
            label: 'Zaplanowane wyjazdy',
            value: stats.planned,
            icon: <Calendar size={20} />,
            color: 'text-purple-600 bg-purple-50 border-purple-100 dark:bg-purple-900/20 dark:border-purple-800/40 dark:text-purple-400',
            activeState: statusFilter === 'planned',
            onClick: () => {
              setStatusFilter(statusFilter === 'planned' ? 'all' : 'planned');
            }
          },
          {
            label: 'Zgłoszenia krytyczne',
            value: stats.critical,
            icon: <AlertTriangle size={20} />,
            color: 'text-red-600 bg-red-50 border-red-100 dark:bg-red-900/20 dark:border-red-800/40 dark:text-red-400',
            activeState: priorityFilter === 'Krytyczny',
            onClick: () => {
              setPriorityFilter(priorityFilter === 'Krytyczny' ? 'all' : 'Krytyczny');
            }
          }
        ].map((card, idx) => (
          <motion.div
            key={idx}
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.05 }}
            onClick={card.onClick}
            className={`p-4 rounded-xl border bg-white dark:bg-neutral-800 shadow-sm cursor-pointer transition-all hover:shadow-md ${
              card.activeState ? 'ring-2 ring-primary-500 border-primary-500' : 'border-neutral-200 dark:border-neutral-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                {card.label}
              </span>
              <div className={`p-2 rounded-lg ${card.color}`}>
                {card.icon}
              </div>
            </div>
            <div className="mt-2 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
              {card.value}
            </div>
          </motion.div>
        ))}
      </div>

      {/* Action Toolbar & Filters */}
      <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
          <input
            type="text"
            placeholder="Szukaj (nr, produkt, klient, miasto)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:ring-2 focus:ring-primary-500 outline-none"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto">
          {/* Status filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 outline-none"
          >
            <option value="all">Wszystkie statusy</option>
            <option value="active">Aktywne (niezakończone)</option>
            <option value="planned">Z zaplanowaną wizytą</option>
            <option value="Nowe zgłoszenie">Nowe zgłoszenie</option>
            <option value="Przyjęte">Przyjęte</option>
            <option value="Oczekuje na części">Oczekuje na części</option>
            <option value="W trakcie naprawy">W trakcie naprawy</option>
            <option value="Zakończone">Zakończone</option>
            <option value="Zamknięte">Zamknięte</option>
          </select>

          {/* Priority filter */}
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 outline-none"
          >
            <option value="all">Wszystkie priorytety</option>
            <option value="Krytyczny">Krytyczny</option>
            <option value="Wysoki">Wysoki</option>
            <option value="Normalny">Normalny</option>
            <option value="Niski">Niski</option>
          </select>

          {/* Marker filter */}
          {uniqueMarkers.length > 0 && (
            <select
              value={markerFilter}
              onChange={(e) => setMarkerFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 outline-none"
            >
              <option value="all">Wszystkie wyróżniki</option>
              {uniqueMarkers.map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          )}

          {(search || statusFilter !== 'all' || priorityFilter !== 'all' || markerFilter !== 'all') && (
            <button
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
                setPriorityFilter('all');
                setMarkerFilter('all');
              }}
              className="px-3 py-2 text-xs font-medium text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
            >
              Wyczyść
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area: Table vs Kanban */}
      {loading ? (
        <div className="py-16 text-center text-neutral-500 bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700">
          Wczytywanie listy zgłoszeń...
        </div>
      ) : filteredIssues.length === 0 ? (
        <div className="py-16 text-center bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 space-y-3">
          <div className="w-12 h-12 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-400 flex items-center justify-center mx-auto">
            <CheckCircle2 size={24} />
          </div>
          <p className="text-neutral-500 font-medium">Brak zgłoszeń spełniających wybrane kryteria.</p>
        </div>
      ) : viewMode === 'table' ? (
        /* TABLE VIEW */
        <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-neutral-50 dark:bg-neutral-900/50 border-b border-neutral-200 dark:border-neutral-700 text-xs text-neutral-500 uppercase tracking-wider">
                <tr>
                  <th className="px-5 py-3.5">Nr zgłoszenia</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Priorytet</th>
                  <th className="px-5 py-3.5">Produkt / S/N</th>
                  <th className="px-5 py-3.5">Klient</th>
                  <th className="px-5 py-3.5">Lokalizacja / Obiekt</th>
                  <th className="px-5 py-3.5">Zgłoszono</th>
                  <th className="px-5 py-3.5">Technik</th>
                  <th className="px-5 py-3.5 text-right">Akcje</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                {filteredIssues.map((issue) => {
                  const statusBadgeClass = STATUS_BADGES[issue.status] || 'bg-neutral-100 text-neutral-700';
                  const priorityBadgeClass = PRIORITY_BADGES[issue.priority] || 'bg-neutral-100 text-neutral-700';

                  return (
                    <tr
                      key={issue.id}
                      onClick={() => handleOpenPreview(issue.id)}
                      onContextMenu={(e) => handleContextMenu(e, issue)}
                      className="hover:bg-neutral-50 dark:hover:bg-neutral-700/50 cursor-pointer transition-colors"
                    >
                      <td className="px-5 py-3.5 font-bold font-mono text-primary-600 dark:text-primary-400 whitespace-nowrap">
                        {issue.issue_number || `#${issue.id}`}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-medium border ${statusBadgeClass}`}>
                          {issue.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span className={`px-2.5 py-0.5 rounded-md text-xs border ${priorityBadgeClass}`}>
                          {issue.priority}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-neutral-900 dark:text-neutral-100">
                          {issue.product?.name || 'Brak powiązania'}
                        </div>
                        {issue.product?.serial_number && (
                          <div className="text-xs font-mono text-neutral-500">
                            SN: {issue.product.serial_number}
                          </div>
                        )}
                        {issue.component && (
                          <div className="text-xs font-medium text-red-600 dark:text-red-400 mt-1 flex items-center gap-1">
                            <AlertTriangle size={10} /> Zepsute: {issue.component.name}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="text-neutral-800 dark:text-neutral-200 font-medium">
                          {issue.client?.company_name || issue.client?.name || '-'}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-neutral-600 dark:text-neutral-400">
                        {issue.marker && (
                          <span className="inline-block px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-semibold mr-1.5">
                            {issue.marker}
                          </span>
                        )}
                        {issue.location || '-'}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-neutral-500 whitespace-nowrap">
                        {issue.reported_at ? issue.reported_at.split('T')[0] : '-'}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                        {issue.assigned_to || <span className="text-neutral-400 italic">Nieprzypisany</span>}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenPreview(issue.id);
                            }}
                            className="p-1.5 rounded-lg text-neutral-400 hover:text-primary-600 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                            title="Podgląd zgłoszenia"
                          >
                            <Eye size={15} />
                          </button>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (!isLocked) handleOpenEdit(issue.id);
                              }}
                              disabled={isLocked}
                              className={`p-1.5 rounded-lg transition-colors ${isLocked ? 'text-neutral-300 dark:text-neutral-700 cursor-not-allowed' : 'text-neutral-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/20'}`}
                              title={isLocked ? "Zablokowane" : "Edycja zgłoszenia"}
                            >
                              {isLocked ? <Lock size={15} /> : <Edit2 size={15} />}
                            </button>
                          )}
                          {canWrite && (
                            <button 
                              onClick={(e) => { e.stopPropagation(); if (!isLocked) setShowDeleteModal(issue); }}
                              disabled={isLocked}
                              className={`p-1.5 rounded-lg transition-colors ${isLocked ? 'text-red-300 cursor-not-allowed dark:text-red-900/30' : 'text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20'}`}
                              title={isLocked ? "Zablokowane" : "Usuń"}
                            >
                              {isLocked ? <Lock size={15} /> : <Trash2 size={15} />}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* KANBAN VIEW */
        <div className="space-y-4">
          <div className="flex justify-end">
            <div className="flex items-center bg-neutral-100 dark:bg-neutral-800 rounded-lg p-1 text-sm border border-neutral-200 dark:border-neutral-700">
              <span className="px-3 text-neutral-500 font-medium text-xs uppercase tracking-wider">Grupuj po:</span>
              <button
                onClick={() => setKanbanGroupBy('status')}
                className={`px-3 py-1.5 rounded-md transition-colors text-xs font-semibold ${kanbanGroupBy === 'status' ? 'bg-white dark:bg-neutral-700 shadow-sm text-neutral-900 dark:text-neutral-100' : 'text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200'}`}
              >
                Status
              </button>
              <button
                onClick={() => setKanbanGroupBy('marker')}
                className={`px-3 py-1.5 rounded-md transition-colors text-xs font-semibold ${kanbanGroupBy === 'marker' ? 'bg-white dark:bg-neutral-700 shadow-sm text-neutral-900 dark:text-neutral-100' : 'text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200'}`}
              >
                Wyróżnik
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-4 gap-4 items-start pb-4">
            {(() => {
              let columns = [];
              if (kanbanGroupBy === 'status') {
                columns = [
                  { title: 'Nowe i Przyjęte', issues: filteredIssues.filter(i => ['Nowe zgłoszenie', 'Przyjęte'].includes(i.status)), badgeColor: 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' },
                  { title: 'W trakcie realizacji', issues: filteredIssues.filter(i => ['W trakcie naprawy', 'Oczekuje na części'].includes(i.status)), badgeColor: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' },
                  { title: 'Zakończone / Zamknięte', issues: filteredIssues.filter(i => ['Zakończone', 'Zamknięte'].includes(i.status)), badgeColor: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' }
                ];
              } else {
                const markers = [...uniqueMarkers];
                if (filteredIssues.some(i => !(i.marker || i.product?.marker))) markers.push('Brak wyróżnika');
                
                columns = markers.map(marker => {
                  const issuesForMarker = filteredIssues.filter(i => {
                    const m = i.marker || i.product?.name;
                    if (marker === 'Brak wyróżnika') return !m;
                    return m === marker;
                  });
                  return {
                    title: marker,
                    issues: issuesForMarker,
                    badgeColor: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300'
                  };
                });
              }

              return columns.map(col => (
                <div key={col.title} className="bg-neutral-100/60 dark:bg-neutral-900/40 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 flex flex-col max-h-[70vh]">
                  <div className="flex items-center justify-between pb-3 mb-3 border-b border-neutral-200 dark:border-neutral-700 shrink-0">
                    <span className="font-bold text-sm text-neutral-800 dark:text-neutral-200">{col.title}</span>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${col.badgeColor}`}>
                      {col.issues.length}
                    </span>
                  </div>

                  <div className="space-y-3 flex-1 overflow-y-auto custom-scrollbar pr-1">
                    {col.issues.map(issue => (
                      <motion.div
                        key={issue.id}
                        onClick={() => handleOpenPreview(issue.id)}
                        whileHover={{ y: -2 }}
                        className="p-3.5 bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm hover:shadow cursor-pointer transition-all space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-xs text-primary-600 dark:text-primary-400">
                            {issue.issue_number || `#${issue.id}`}
                          </span>
                          <span className={`px-2 py-0.5 rounded text-[10px] border ${PRIORITY_BADGES[issue.priority]}`}>
                            {issue.priority}
                          </span>
                        </div>

                        <div className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                          {issue.product?.name || 'Urządzenie'}
                        </div>
                        {issue.component && (
                          <div className="text-[11px] font-medium text-red-600 dark:text-red-400 flex items-center gap-1 mt-0.5">
                            <AlertTriangle size={10} /> Zepsute: {issue.component.name}
                          </div>
                        )}

                        {kanbanGroupBy === 'marker' && (
                           <div className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
                             Status: {issue.status}
                           </div>
                        )}

                        {issue.client && (
                          <div className="text-xs text-neutral-500 truncate">
                            {issue.client.company_name || issue.client.name}
                          </div>
                        )}

                        <div className="pt-2 border-t border-neutral-100 dark:border-neutral-700 flex items-center justify-between text-[11px] text-neutral-400">
                          <span>{issue.reported_at ? issue.reported_at.split('T')[0] : ''}</span>
                          <span>{issue.assigned_to || 'Brak technika'}</span>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </div>
              ));
            })()}
          </div>
        </div>
      )}

      <IssueModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        issueId={selectedIssueId}
        onSuccess={fetchIssues}
        isReadOnly={!canWrite || isLocked}
        initialMode={modalMode}
      />

      <GlobalDeleteConfirmationModal
        isOpen={showDeleteModal !== null}
        onClose={() => setShowDeleteModal(null)}
        onConfirm={handleDelete}
        title="Usuwanie zgłoszenia"
        itemName={showDeleteModal?.issue_number || "Wybrane zgłoszenie"}
        entityType="issues"
        entityId={showDeleteModal?.id}
      />

      {contextMenu !== null && (
        <div 
          className="fixed z-[100] bg-white dark:bg-neutral-800 shadow-xl rounded-lg py-1 border border-neutral-200 dark:border-neutral-700 w-56 text-sm"
          style={{ top: contextMenu.mouseY, left: contextMenu.mouseX }}
          onClick={handleCloseContextMenu}
        >
          <button
            className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
            onClick={() => handleOpenPreview(contextMenu.issue.id)}
          >
            <Eye size={16} /> Podgląd zgłoszenia
          </button>
          {canWrite && (
            <button
              className={`w-full text-left px-4 py-2 flex items-center gap-2 ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300'}`}
              onClick={() => { if (!isLocked) handleOpenEdit(contextMenu.issue.id); }}
              disabled={isLocked}
            >
              {isLocked ? <Lock size={16} /> : <Edit2 size={16} />} Edytuj
            </button>
          )}
          <button
            className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
            onClick={() => {
              navigator.clipboard.writeText(contextMenu.issue.title || '');
              toast.success('Skopiowano tytuł usterki');
            }}
          >
            <Copy size={16} /> Kopiuj tytuł
          </button>
          <button
            className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
            onClick={() => {
              const sn = contextMenu.issue.product?.serial_number || '-';
              navigator.clipboard.writeText(sn);
              toast.success('Skopiowano S/N produktu');
            }}
          >
            <Copy size={16} /> Kopiuj S/N
          </button>
          {canWrite && (
            <>
              <div className="h-px bg-neutral-200 dark:bg-neutral-700 my-1"></div>
              <button
                className={`w-full text-left px-4 py-2 flex items-center gap-2 ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'hover:bg-red-50 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400'}`}
                onClick={() => { if (!isLocked) { setShowDeleteModal(contextMenu.issue); setContextMenu(null); } }}
                disabled={isLocked}
              >
                {isLocked ? <Lock size={16} /> : <Trash2 size={16} />} Usuń
              </button>
            </>
          )}
        </div>
      )}

    </div>
  );
};

export default IssuesPage;
