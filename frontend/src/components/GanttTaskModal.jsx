import React, { useState, useEffect } from 'react';
import useAuthStore from '../store/authStore';
import { X, Save, Trash2, User as UserIcon, MessageSquare, Clock, Calendar, Hash, FolderTree, FileText, Search, ExternalLink, Link as LinkIcon, Unlink } from 'lucide-react';
import toast from 'react-hot-toast';
import DocumentRelationModal from './DocumentRelationModal';
import DocumentSearchSelect from './DocumentSearchSelect';

const ROLES = [
  { key: 'author_id',       label: 'Autor',                       code: 'M' },
  { key: 'pm_id',           label: 'PM – Project Manager',        code: 'PM' },
  { key: 'reviewer_id',     label: 'Weryfikator',                 code: 'ER' },
  { key: 'approver_id',     label: 'Zatwierdzający',              code: 'M' },
  { key: 'validator_id',    label: 'AL – Validator',              code: 'AL' },
  { key: 'designer_id',     label: 'ES – Designer',               code: 'ES' },
  { key: 'verificator_id',  label: 'ER – Verificator',            code: 'ER' },
  { key: 'rqm_id',          label: 'RQM – Requirements Designer', code: 'RQM' },
  { key: 'implementer_id',  label: 'IMP – Implementer',           code: 'IMP' },
  { key: 'tester_id',       label: 'ST – Tester',                 code: 'ST' },
  { key: 'cm_id',           label: 'CM – Configuration Manager',  code: 'CM' },
];

const STATUSES = [
  { value: 'todo',        label: 'Do zrobienia',    color: 'text-neutral-700 dark:text-neutral-300', bg: 'bg-neutral-100 dark:bg-neutral-750/70 dark:bg-neutral-800', dot: 'bg-neutral-400' },
  { value: 'in_progress', label: 'W trakcie',       color: 'text-blue-600 dark:text-blue-400',       bg: 'bg-blue-50 dark:bg-blue-950/40',       dot: 'bg-blue-500' },
  { value: 'done',        label: 'Ukończone',       color: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-950/40', dot: 'bg-emerald-500' },
  { value: 'blocked',     label: 'Zablokowane',     color: 'text-rose-600 dark:text-rose-400',       bg: 'bg-rose-50 dark:bg-rose-950/40',       dot: 'bg-rose-500' },
];

const emptyForm = () => ({
  text: '',
  start_date: new Date().toISOString().slice(0, 10),
  duration: 1,
  progress: 0,
  document_id: '',
  author_id: '', reviewer_id: '', approver_id: '', pm_id: '',
  validator_id: '', designer_id: '', verificator_id: '', rqm_id: '',
  implementer_id: '', tester_id: '', cm_id: '',
  task_status: 'todo',
  status_note: '',
  type: 'task',
  parent: 0,
  color: ''
});

const GanttTaskModal = ({ task, isOpen, onClose, onSave, onDelete, documents, users, allTasks }) => {
  const [formData, setFormData] = useState(emptyForm());
  const [isDocModalOpen, setIsDocModalOpen] = useState(false);

  const selectedDoc = (documents || []).find(d => String(d.id) === String(formData.document_id));

  useEffect(() => {
    setIsDocModalOpen(false);
    if (task) {
      setFormData({
        text: task.text || '',
        start_date: (task.start_date || new Date().toISOString()).slice(0, 10),
        duration: task.duration || 1,
        progress: task.progress || 0,
        document_id: task.document_id || '',
        author_id: task.author_id || '',
        reviewer_id: task.reviewer_id || '',
        approver_id: task.approver_id || '',
        pm_id: task.pm_id || '',
        validator_id: task.validator_id || '',
        designer_id: task.designer_id || '',
        verificator_id: task.verificator_id || '',
        rqm_id: task.rqm_id || '',
        implementer_id: task.implementer_id || '',
        tester_id: task.tester_id || '',
        cm_id: task.cm_id || '',
        task_status: task.task_status || 'todo',
        status_note: task.status_note || '',
        type: task.type || 'task',
        parent: task.parent || 0,
        color: task.color || ''
      });
    } else {
      setFormData(emptyForm());
    }
  }, [task, isOpen]);

  if (!isOpen) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSave = () => {
    if (!formData.text) {
      toast.error('Zadanie/Grupa musi mieć nazwę');
      return;
    }
    onSave({ ...task, ...formData });
  };

  const handleDelete = () => {
    if (window.confirm('Czy na pewno chcesz usunąć to zadanie?')) {
      onDelete(task.id);
    }
  };

  const groupTasks = (allTasks || []).filter(t => t._raw?.type === 'project' && String(t.id) !== String(task?.id));

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) {
          onClose();
        }
      }}
    >
      <div className="bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Nagłówek modalu w spójnej neutralnej kolorystyce */}
        <div className="flex justify-between items-center p-5 border-b border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-primary-50 dark:bg-primary-950/40 text-primary-600 dark:text-primary-400 rounded-xl">
              <FolderTree size={18} />
            </div>
            <div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                {task && task.id ? 'Edytuj Zadanie / Fazę' : 'Utwórz Nowe Zadanie / Fazę'}
              </h3>
              <p className="text-xs text-neutral-500">
                Harmonogram Gantt • Konfiguracja parametrów i przypisań
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-700/60 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Zawartość formularza */}
        <div className="p-6 overflow-y-auto flex flex-col gap-5 custom-scrollbar text-xs">
          {/* Typ oraz Nazwa */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-1.5 uppercase tracking-wider">
                Typ elementu
              </label>
              <select
                name="type"
                value={formData.type}
                onChange={handleChange}
                className="w-full px-3.5 py-2.5 border border-neutral-300 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 font-medium"
              >
                <option value="task">Zadanie pojedyncze</option>
                <option value="project">Grupa / Faza projektu</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-1.5 uppercase tracking-wider">
                Nazwa
              </label>
              <input
                type="text"
                name="text"
                value={formData.text}
                onChange={handleChange}
                placeholder="Wpisz nazwę zadania lub fazy..."
                className="w-full px-3.5 py-2.5 border border-neutral-300 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 font-medium"
              />
            </div>
          </div>

          {/* Daty i czas trwania dla zadań */}
          {formData.type === 'task' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-1.5 uppercase tracking-wider">
                  Data początkowa
                </label>
                <input
                  type="date"
                  name="start_date"
                  value={formData.start_date.slice(0, 10)}
                  onChange={handleChange}
                  className="w-full px-3.5 py-2.5 border border-neutral-300 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 font-medium"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-1.5 uppercase tracking-wider">
                  Czas trwania (dni)
                </label>
                <input
                  type="number"
                  min="1"
                  name="duration"
                  value={formData.duration}
                  onChange={handleChange}
                  className="w-full px-3.5 py-2.5 border border-neutral-300 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 font-medium"
                />
              </div>
            </div>
          ) : (
            <div className="bg-amber-50/70 dark:bg-amber-950/30 p-3.5 rounded-xl border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex gap-2.5 items-start">
              <span className="text-base leading-none">📅</span>
              <div>
                <div className="font-bold mb-0.5">Daty grupy są wyliczane automatycznie</div>
                <div className="text-[11px] opacity-90 leading-relaxed">
                  Zakres czasowy grupy/fazy jest kalkulowany automatycznie na podstawie terminów zadań do niej przypisanych.
                </div>
              </div>
            </div>
          )}

          {/* Status zadania */}
          {formData.type === 'task' && (
            <div>
              <label className="block text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-2 flex items-center gap-1.5 uppercase tracking-wider">
                <Clock size={14} className="text-primary-500" />
                <span>Status zadania</span>
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {STATUSES.map(s => {
                  const isSelected = formData.task_status === s.value;
                  return (
                    <button
                      key={s.value}
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, task_status: s.value }))}
                      className={`flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border transition-all ${
                        isSelected
                          ? `${s.bg} ${s.color} border-current shadow-xs ring-1 ring-current`
                          : 'bg-neutral-50 dark:bg-neutral-900/60 text-neutral-500 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${s.dot}`} />
                      <span>{s.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Kolor paska na wykresie */}
          <div>
            <label className="block text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-1.5 uppercase tracking-wider">
              Kolor paska na wykresie
            </label>
            <div className="flex items-center gap-3">
              <input
                type="color"
                name="color"
                value={formData.color || (formData.type === 'project' ? '#8b5cf6' : '#ff7f1f')}
                onChange={handleChange}
                className="w-10 h-9 p-1 border border-neutral-300 dark:border-neutral-700 rounded-xl bg-white dark:bg-neutral-900 cursor-pointer shadow-xs"
              />
              <span className="text-xs text-neutral-500 dark:text-neutral-400">
                {formData.color ? 'Własny kolor paska' : 'Domyślny kolor systemu'}
              </span>
              {formData.color && (
                <button
                  type="button"
                  onClick={() => setFormData(p => ({ ...p, color: '' }))}
                  className="text-xs text-rose-500 hover:underline font-semibold ml-auto"
                >
                  Przywróć domyślny
                </button>
              )}
            </div>
          </div>

          {/* Szacowany postęp */}
          {formData.type === 'task' ? (
            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider">
                  Szacowany postęp realizacji
                </label>
                <span className="text-xs font-black text-primary-600 dark:text-primary-400">
                  {Math.round(formData.progress * 100)}%
                </span>
              </div>
              <input
                type="range"
                name="progress"
                min="0"
                max="1"
                step="0.05"
                value={formData.progress}
                onChange={handleChange}
                className="w-full accent-primary-600 cursor-pointer"
              />
            </div>
          ) : (
            <div className="bg-primary-50/40 dark:bg-primary-950/20 p-3 rounded-xl border border-primary-200/50 dark:border-primary-800/40 text-xs text-neutral-600 dark:text-neutral-300">
              ℹ️ Postęp całej grupy wyliczany jest automatycznie jako średnia ważona przypisanych do niej zadań.
            </div>
          )}

          {/* Przynależność do grupy (Fazy) */}
          <div>
            <label className="block text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-1.5 uppercase tracking-wider">
              Należy do grupy (Fazy)
            </label>
            <select
              name="parent"
              value={formData.parent || 0}
              onChange={handleChange}
              disabled={formData.type === 'project'}
              className="w-full px-3.5 py-2.5 border border-neutral-300 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-xs disabled:opacity-50 font-medium"
            >
              <option value={0}>-- Główny poziom (Brak grupy) --</option>
              {groupTasks.map(gt => (
                <option key={gt.id} value={gt.id}>{gt.name}</option>
              ))}
            </select>
          </div>

          {/* Powiązany dokument ISO */}
          {formData.type === 'task' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider flex items-center gap-1.5">
                  <FileText size={14} className="text-primary-500" />
                  <span>Powiązany Dokument ISO</span>
                </label>
                <button
                  type="button"
                  onClick={() => setIsDocModalOpen(true)}
                  className="text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline flex items-center gap-1"
                >
                  <Search size={12} /> Przeglądaj dokumenty (Nadrzędne / Podrzędne)
                </button>
              </div>

              <DocumentSearchSelect
                value={formData.document_id}
                onChange={(docId) => {
                  setFormData(prev => ({ ...prev, document_id: docId || null }));
                }}
                documents={documents || []}
                placeholder="Szukaj po numerze (np. P-01), tytule, relacji..."
                emptyLabel="Brak powiązanego dokumentu ISO"
                title="Powiązany dokument ISO"
              />
            </div>
          )}

          {/* Sekcja ról dla zadania */}
          {formData.type === 'task' && (
            <>
              <div className="border border-neutral-200 dark:border-neutral-700 rounded-2xl p-4 bg-neutral-50 dark:bg-neutral-900/40 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-neutral-800 dark:text-neutral-200 uppercase tracking-wider">
                  <UserIcon size={14} className="text-primary-500" />
                  <span>Role i przypisani pracownicy</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {ROLES.map(role => (
                    <div key={role.key}>
                      <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
                        {role.label}
                      </label>
                      <select
                        name={role.key}
                        value={formData[role.key] || ''}
                        onChange={handleChange}
                        className="w-full px-2.5 py-1.5 text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      >
                        <option value="">-- Wybierz pracownika --</option>
                        {(users || []).map(u => (
                          <option key={u.id} value={u.id}>{u.full_name || u.username}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-1 flex items-center gap-1.5 uppercase tracking-wider">
                  <MessageSquare size={14} className="text-amber-500" />
                  <span>Notatka / Komentarz od wykonawcy</span>
                </label>
                <textarea
                  name="status_note"
                  value={formData.status_note}
                  onChange={handleChange}
                  rows="2"
                  className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-xs"
                  placeholder='np. "Czekamy na dostawę komponentów, realizacja w toku"'
                />
              </div>
            </>
          )}
        </div>

        {/* Stopka modalu w neutralnym stylu */}
        <div className="p-4 border-t border-neutral-200 dark:border-neutral-700 flex justify-between items-center bg-neutral-50 dark:bg-neutral-900/60">
          {task && task.id ? (
            <button
              onClick={handleDelete}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-400 rounded-xl text-xs font-bold border border-rose-200 dark:border-rose-800 transition-colors"
            >
              <Trash2 size={14} />
              <span>Usuń</span>
            </button>
          ) : <div />}

          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 border border-neutral-300 dark:border-neutral-700 rounded-xl text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-bold transition-colors"
            >
              Anuluj
            </button>
            <button
              onClick={handleSave}
              className="flex items-center gap-1.5 px-5 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-xs font-bold transition-colors shadow-xs"
            >
              <Save size={14} />
              <span>Zapisz</span>
            </button>
          </div>
        </div>

        {/* Modal wyszukiwania i łączenia dokumentu ISO */}
        <DocumentRelationModal
          isOpen={isDocModalOpen}
          onClose={() => setIsDocModalOpen(false)}
          mode="gantt"
          currentDoc={{ title: formData.text || 'Zadanie Gantt', text: formData.text }}
          allDocs={documents || []}
          currentParentId={formData.document_id}
          onSelectParent={(doc) => {
            setFormData(prev => ({ ...prev, document_id: doc ? doc.id : null }));
          }}
          zIndex="z-[250]"
        />
      </div>
    </div>
  );
};

export default GanttTaskModal;
