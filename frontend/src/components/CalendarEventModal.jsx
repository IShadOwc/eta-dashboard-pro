import React, { useState, useEffect } from 'react';
import { X, Lock, Users, Trash2 } from 'lucide-react';
import axiosInstance from '../api/axios';
import toast from 'react-hot-toast';

const formatDateForInput = (dateVal) => {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return '';
  const tzOffset = d.getTimezoneOffset() * 60000;
  const localD = new Date(d.getTime() - tzOffset);
  return localD.toISOString().slice(0, 16);
};

const CalendarEventModal = ({ isOpen, onClose, onAdd, defaultDate, users = [], eventToEdit = null, currentUser = null }) => {
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    start_time: '',
    end_time: '',
    is_private: true,
    recipients: [],
    reminder_minutes: 15
  });
  const [loading, setLoading] = useState(false);

  const isEditing = Boolean(eventToEdit);
  const canManage = !eventToEdit || eventToEdit.created_by === currentUser?.id || currentUser?.is_admin;

  useEffect(() => {
    if (isOpen) {
      if (eventToEdit) {
        setFormData({
          title: eventToEdit.title || '',
          description: eventToEdit.description || '',
          start_time: formatDateForInput(eventToEdit.start_time),
          end_time: formatDateForInput(eventToEdit.end_time),
          is_private: Boolean(eventToEdit.is_private),
          recipients: eventToEdit.recipients ? eventToEdit.recipients.map(r => r.user_id || r.id) : [],
          reminder_minutes: eventToEdit.reminder_minutes ?? 15
        });
      } else {
        const now = new Date();
        const tzOffset = now.getTimezoneOffset() * 60000;
        const localNow = new Date(now.getTime() - tzOffset);
        let defaultTime = localNow.toISOString().slice(0, 16);

        if (defaultDate) {
          const timePart = defaultTime.split('T')[1];
          defaultTime = `${defaultDate}T${timePart}`;
        }

        setFormData({
          title: '',
          description: '',
          start_time: defaultTime,
          end_time: '',
          is_private: true,
          recipients: [],
          reminder_minutes: 15
        });
      }
    }
  }, [isOpen, defaultDate, eventToEdit]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    if (type === 'checkbox') {
      setFormData({ ...formData, [name]: checked });
    } else {
      setFormData({ ...formData, [name]: value });
    }
  };

  const handleRecipientChange = (userId) => {
    setFormData(prev => {
      const isSelected = prev.recipients.includes(userId);
      return {
        ...prev,
        recipients: isSelected 
          ? prev.recipients.filter(id => id !== userId)
          : [...prev.recipients, userId]
      };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.title || !formData.start_time) {
      return toast.error('Podaj tytuł i czas rozpoczęcia');
    }

    const payload = {
      ...formData,
      end_time: (formData.end_time && formData.end_time !== 'Invalid date') ? formData.end_time : null
    };

    try {
      setLoading(true);
      if (isEditing) {
        const res = await axiosInstance.put(`/calendar/${eventToEdit.id}`, payload);
        toast.success('Wydarzenie zaktualizowane');
        onAdd(res.data);
      } else {
        const res = await axiosInstance.post('/calendar', payload);
        toast.success('Wydarzenie dodane');
        onAdd(res.data);
      }
      onClose();
    } catch (error) {
      console.error(error);
      toast.error(error.response?.data?.message || 'Błąd zapisu wydarzenia');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!eventToEdit) return;
    if (window.confirm('Czy na pewno chcesz bezpowrotnie usunąć to wydarzenie?')) {
      try {
        setLoading(true);
        await axiosInstance.delete(`/calendar/${eventToEdit.id}`);
        toast.success('Wydarzenie usunięte');
        onAdd();
        onClose();
      } catch (error) {
        console.error(error);
        toast.error(error.response?.data?.message || 'Błąd usuwania wydarzenia');
      } finally {
        setLoading(false);
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-neutral-800 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center p-6 border-b border-neutral-200 dark:border-neutral-700">
          <div>
            <h2 className="text-xl font-bold text-neutral-900 dark:text-white">
              {isEditing ? 'Edytuj Wydarzenie' : 'Nowe Wydarzenie'}
            </h2>
            {isEditing && eventToEdit.author && (
              <span className="text-xs text-neutral-500">
                Utworzone przez: {eventToEdit.author.full_name || eventToEdit.author.username}
              </span>
            )}
          </div>
          <button onClick={onClose} className="text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300">
            <X size={24} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">Tytuł wydarzenia *</label>
            <input 
              type="text" 
              name="title" 
              required
              disabled={!canManage}
              value={formData.title} 
              onChange={handleChange} 
              className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-neutral-900 dark:text-neutral-100 disabled:opacity-60"
              placeholder="Wprowadź tytuł..."
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">Początek *</label>
              <input 
                type="datetime-local" 
                name="start_time" 
                required
                disabled={!canManage}
                value={formData.start_time} 
                onChange={handleChange} 
                className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-neutral-900 dark:text-neutral-100 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">Koniec (opcjonalnie)</label>
              <input 
                type="datetime-local" 
                name="end_time" 
                disabled={!canManage}
                value={formData.end_time} 
                onChange={handleChange} 
                className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-neutral-900 dark:text-neutral-100 disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">Opis / Informacje</label>
            <textarea 
              name="description" 
              disabled={!canManage}
              value={formData.description} 
              onChange={handleChange} 
              className="w-full h-24 px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none text-neutral-900 dark:text-neutral-100 disabled:opacity-60"
              placeholder="Szczegóły wydarzenia..."
            ></textarea>
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">Przypomnienie przed</label>
            <select 
              name="reminder_minutes" 
              disabled={!canManage}
              value={formData.reminder_minutes} 
              onChange={handleChange} 
              className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-neutral-900 dark:text-neutral-100 disabled:opacity-60"
            >
              <option value="0">Brak</option>
              <option value="5">5 minut</option>
              <option value="15">15 minut</option>
              <option value="30">30 minut</option>
              <option value="60">1 godzina</option>
              <option value="1440">1 dzień</option>
            </select>
          </div>

          <div className="flex items-center space-x-6 p-4 bg-neutral-50 dark:bg-neutral-900 rounded-lg border border-neutral-200 dark:border-neutral-700">
            <label className="flex items-center space-x-3 cursor-pointer">
              <input 
                type="radio" 
                name="is_private" 
                disabled={!canManage}
                checked={formData.is_private === true} 
                onChange={() => setFormData({ ...formData, is_private: true, recipients: [] })} 
                className="w-4 h-4 text-blue-600"
              />
              <Lock size={18} className="text-neutral-500" />
              <span className="font-medium text-neutral-700 dark:text-neutral-200">Prywatne</span>
            </label>

            <label className="flex items-center space-x-3 cursor-pointer">
              <input 
                type="radio" 
                name="is_private" 
                disabled={!canManage}
                checked={formData.is_private === false} 
                onChange={() => setFormData({ ...formData, is_private: false })} 
                className="w-4 h-4 text-blue-600"
              />
              <Users size={18} className="text-neutral-500" />
              <span className="font-medium text-neutral-700 dark:text-neutral-200">Publiczne (Dla wybranych)</span>
            </label>
          </div>

          {!formData.is_private && (
            <div className="border border-neutral-200 dark:border-neutral-700 rounded-lg p-4 max-h-48 overflow-y-auto">
              <h3 className="text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">Wybierz uczestników (dostaną powiadomienie)</h3>
              <div className="grid grid-cols-2 gap-2">
                {users.map(u => (
                  <label key={u.id} className="flex items-center space-x-2 cursor-pointer p-1.5 hover:bg-neutral-50 dark:hover:bg-neutral-800 rounded">
                    <input 
                      type="checkbox" 
                      disabled={!canManage}
                      checked={formData.recipients.includes(u.id)} 
                      onChange={() => handleRecipientChange(u.id)} 
                      className="rounded text-blue-600"
                    />
                    <span className="text-sm text-neutral-800 dark:text-neutral-200">{u.full_name || u.username}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-between items-center pt-4 border-t border-neutral-200 dark:border-neutral-700">
            <div>
              {isEditing && canManage && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleDelete}
                  className="px-4 py-2 bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/50 rounded-lg font-medium transition-colors flex items-center gap-2 border border-red-200 dark:border-red-800 text-sm"
                >
                  <Trash2 size={16} />
                  Usuń
                </button>
              )}
            </div>
            <div className="flex space-x-3">
              <button 
                type="button" 
                onClick={onClose} 
                className="px-5 py-2 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg font-medium transition-colors text-sm"
              >
                Anuluj
              </button>
              {canManage && (
                <button 
                  type="submit" 
                  disabled={loading}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium shadow-sm transition-colors text-sm disabled:opacity-50"
                >
                  {loading ? 'Zapisywanie...' : (isEditing ? 'Zapisz Zmiany' : 'Utwórz Wydarzenie')}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CalendarEventModal;
