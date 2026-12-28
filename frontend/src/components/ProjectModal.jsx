import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Save, FolderPlus, Plus, Trash2, FolderOpen } from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import GlobalDeleteConfirmationModal from './GlobalDeleteConfirmationModal';

const ProjectModal = ({ isOpen, onClose, project, onSuccess }) => {
  const { user } = useAuthStore();
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    create_drafts: true,
  });
  const [folders, setFolders] = useState([]);
  const [newFolder, setNewFolder] = useState('');

  const isNew = !project;

  useEffect(() => {
    if (project) {
      setFormData({
        name: project.name || '',
        description: project.description || '',
        create_drafts: false,
      });
      setFolders(project.folder_structure || []);
    } else {
      setFormData({ name: '', description: '', create_drafts: true });
      setFolders([]);
    }
    setNewFolder('');
  }, [project, isOpen]);

  const handleAddFolder = () => {
    const trimmed = newFolder.trim();
    if (!trimmed) return;
    if (folders.includes(trimmed)) {
      toast.error('Ten folder już istnieje');
      return;
    }
    setFolders(prev => [...prev, trimmed]);
    setNewFolder('');
  };

  const handleRemoveFolder = (name) => {
    setFolders(prev => prev.filter(f => f !== name));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error('Nazwa projektu jest wymagana');
      return;
    }
    setLoading(true);
    try {
      if (isNew) {
        await api.post('/documents/projects', {
          name: formData.name,
          description: formData.description,
          folder_structure: folders,
          create_drafts: formData.create_drafts,
          created_by: user?.full_name || user?.username || 'System',
        });
        toast.success('Projekt utworzony!');
      } else {
        await api.put(`/documents/projects/${project.id}`, {
          name: formData.name,
          description: formData.description,
          folder_structure: folders,
        });
        toast.success('Projekt zaktualizowany!');
      }
      onSuccess();
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd zapisu');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!project || !showDeleteModal) return;
    setDeleting(true);
    try {
      await api.delete(`/documents/projects/${project.id}`);
      toast.success('Projekt usunięty');
      onSuccess();
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd usuwania');
    } finally {
      setDeleting(false);
      setShowDeleteModal(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
      <motion.div key="project-modal-backdrop" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onClick={(e) => { if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) onClose(); }}>
        <motion.div onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="bg-white dark:bg-neutral-800 rounded-2xl shadow-xl w-full max-w-lg max-h-[85vh] flex flex-col"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-5 border-b border-neutral-200 dark:border-neutral-700">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-50 dark:bg-primary-900/20 flex items-center justify-center">
                <FolderPlus size={20} className="text-primary-600" />
              </div>
              <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
                {isNew ? 'Nowy projekt' : 'Edytuj projekt'}
              </h2>
            </div>
            <button onClick={onClose} className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg text-neutral-500 transition-colors">
              <X size={18} />
            </button>
          </div>

          {/* Body */}
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Nazwa projektu *</label>
              <input type="text" value={formData.name} onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                className="w-full px-4 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl text-sm text-neutral-900 dark:text-neutral-100 outline-none focus:ring-2 focus:ring-primary-500/30"
                placeholder="np. Projekt X — Nastawnica..." />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Opis</label>
              <textarea value={formData.description} onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))} rows={2}
                className="w-full px-4 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl text-sm text-neutral-900 dark:text-neutral-100 outline-none focus:ring-2 focus:ring-primary-500/30 resize-none"
                placeholder="Opis projektu..." />
            </div>

            {/* Folder structure */}
            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-2">Struktura folderów</label>
              
              <div className="space-y-1.5 mb-3">
                {folders.length === 0 ? (
                  <p className="text-xs text-neutral-400 italic py-2">Brak zdefiniowanych folderów. Dodaj poniżej.</p>
                ) : (
                  folders.map((folder, idx) => (
                    <div key={idx} className="flex items-center gap-2 bg-neutral-50 dark:bg-neutral-900 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700">
                      <FolderOpen size={14} className="text-primary-500 flex-shrink-0" />
                      <span className="text-sm text-neutral-800 dark:text-neutral-200 flex-1">{folder}</span>
                      <button type="button" onClick={() => handleRemoveFolder(folder)} className="p-1 text-neutral-400 hover:text-red-500 transition-colors">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="flex items-center gap-2">
                <input type="text" value={newFolder} onChange={(e) => setNewFolder(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddFolder(); } }}
                  className="flex-1 px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl text-sm text-neutral-900 dark:text-neutral-100 outline-none"
                  placeholder="Nazwa folderu..." />
                <button type="button" onClick={handleAddFolder}
                  className="px-3 py-2 bg-neutral-800 dark:bg-neutral-700 text-white rounded-xl text-sm font-medium hover:bg-neutral-900 dark:hover:bg-neutral-600 transition-colors flex items-center gap-1">
                  <Plus size={16} /> Dodaj
                </button>
              </div>
            </div>

            {/* Create drafts option */}
            {isNew && folders.length > 0 && (
              <label className="flex items-center gap-3 p-3 bg-primary-50 dark:bg-primary-900/10 rounded-xl border border-primary-100 dark:border-primary-800/30 cursor-pointer">
                <input type="checkbox" checked={formData.create_drafts} onChange={(e) => setFormData(prev => ({ ...prev, create_drafts: e.target.checked }))}
                  className="w-4 h-4 rounded border-primary-300 text-primary-600 focus:ring-primary-500" />
                <div>
                  <p className="text-sm font-medium text-primary-800 dark:text-primary-300">Utwórz dokumenty szkicowe</p>
                  <p className="text-xs text-primary-600 dark:text-primary-400">W każdym folderze zostanie utworzony dokument szkicowy</p>
                </div>
              </label>
            )}
          </form>

          {/* Footer */}
          <div className="flex items-center justify-between p-5 border-t border-neutral-200 dark:border-neutral-700">
            <div>
              {!isNew && (
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(true)}
                  disabled={loading || deleting}
                  className="px-4 py-2.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg font-medium transition-colors dark:bg-red-900/20 dark:hover:bg-red-900/40 dark:text-red-400 flex items-center gap-2"
                >
                  {deleting ? 'Usuwanie...' : 'Usuń projekt'}
                </button>
              )}
            </div>
            <div className="flex gap-3">
              <button type="button" onClick={onClose} className="px-5 py-2.5 text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-xl transition-colors">
                Anuluj
              </button>
              <button onClick={handleSubmit} disabled={loading}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-primary-600 hover:bg-primary-700 rounded-xl transition-colors flex items-center gap-2 disabled:opacity-50 shadow-lg shadow-primary-500/20">
                <Save size={16} />
                {loading ? 'Zapisywanie...' : (isNew ? 'Utwórz projekt' : 'Zapisz')}
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
      )}

      <GlobalDeleteConfirmationModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleDelete}
        title="Usuwanie projektu"
        itemName={project?.name || "Wybrany projekt"}
        entityType="documents-projects"
        entityId={project?.id}
      />
    </AnimatePresence>
  );
};

export default ProjectModal;
