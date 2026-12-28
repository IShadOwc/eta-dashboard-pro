import React, { useState, useEffect } from 'react';

import useAuthStore from '../store/authStore';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Save, Plus, Trash2 } from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';

const DeliveryModal = ({ isOpen, onClose, onSuccess }) => {
  const [components, setComponents] = useState([]);
  const [formData, setFormData] = useState({
    supplier_name: '',
    expected_date: new Date().toISOString().split('T')[0],
    notes: '',
    items: []
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      fetchComponents();
      setFormData({
        supplier_name: '',
        expected_date: new Date().toISOString().split('T')[0],
        notes: '',
        items: []
      });
    }
  }, [isOpen]);

  const fetchComponents = async () => {
    try {
      const response = await api.get('/components');
      setComponents(response.data);
    } catch (error) {
      toast.error('Błąd podczas ładowania komponentów');
    }
  };

  const addItem = () => {
    setFormData(prev => ({
      ...prev,
      items: [...prev.items, { component_id: '', quantity: 1 }]
    }));
  };

  const updateItem = (index, field, value) => {
    const newItems = [...formData.items];
    newItems[index][field] = value;
    setFormData({ ...formData, items: newItems });
  };

  const removeItem = (index) => {
    const newItems = formData.items.filter((_, i) => i !== index);
    setFormData({ ...formData, items: newItems });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (formData.items.length === 0) {
      toast.error('Dodaj co najmniej jeden komponent do dostawy!');
      return;
    }
    
    // Walidacja czy wszystkie pozycje mają wybrany komponent
    const invalidItems = formData.items.some(i => !i.component_id || i.quantity < 1);
    if (invalidItems) {
      toast.error('Wszystkie pozycje muszą mieć wybrany komponent i ilość > 0.');
      return;
    }

    setLoading(true);
    try {
      await api.post('/deliveries', formData);
      toast.success('Dostawa została zaplanowana!');
      onSuccess();
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd zapisu dostawy');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
      <motion.div 
        key="delivery-modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm overflow-y-auto" 
        onClick={(e) => { if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) onClose(); }}
      >
        <motion.div onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="bg-white dark:bg-neutral-800 rounded-2xl shadow-xl w-full max-w-3xl my-8 flex flex-col"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b border-neutral-200 dark:border-neutral-700">
            <h2 className="text-xl font-bold text-neutral-800 dark:text-neutral-100">
              Zaplanuj nową dostawę
            </h2>
            <button onClick={onClose} className="p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg">
              <X size={20} />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 flex-1 overflow-y-auto max-h-[70vh]">
            <form id="delivery-form" onSubmit={handleSubmit} className="space-y-6">
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Data planowanej dostawy *</label>
                  <input 
                    type="date" 
                    required 
                    value={formData.expected_date} 
                    onChange={e => setFormData({...formData, expected_date: e.target.value})} 
                    className="w-full px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900/50 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none" 
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Dostawca (Opcjonalnie)</label>
                  <input 
                    type="text" 
                    value={formData.supplier_name} 
                    onChange={e => setFormData({...formData, supplier_name: e.target.value})} 
                    placeholder="np. TME, Farnell, Hurtownia XYZ"
                    className="w-full px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900/50 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none" 
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-4 border-b border-neutral-200 dark:border-neutral-700 pb-2">
                  <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 uppercase tracking-wider">
                    Zawartość paczki
                  </h3>
                  <button
                    type="button"
                    onClick={addItem}
                    className="text-sm font-bold text-primary-600 flex items-center gap-1 hover:bg-primary-50 dark:hover:bg-primary-900/20 px-2 py-1 rounded-lg"
                  >
                    <Plus size={16} /> Dodaj pozycję
                  </button>
                </div>

                {formData.items.length === 0 ? (
                  <div className="text-center py-6 text-neutral-500 text-sm bg-neutral-50 dark:bg-neutral-900/50 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700">
                    Brak dodanych komponentów. Kliknij "Dodaj pozycję".
                  </div>
                ) : (
                  <div className="space-y-3">
                    {formData.items.map((item, index) => (
                      <div key={`del-item-${index}`} className="flex items-center gap-3 bg-neutral-50 dark:bg-neutral-900/30 p-3 rounded-xl border border-neutral-200 dark:border-neutral-700">
                        <div className="flex-1">
                          <select
                            value={item.component_id}
                            onChange={(e) => updateItem(index, 'component_id', e.target.value)}
                            required
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-sm text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500"
                          >
                            <option value="">Wybierz komponent z katalogu...</option>
                            {components.map((c, cIndex) => (
                              <option key={`comp-opt-${c.id}-${cIndex}`} value={c.id}>
                                {c.name} ({c.index_code}) {c.is_serialized ? '[SERIALIZOWANY]' : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="w-24">
                          <input
                            type="number"
                            min="1"
                            required
                            value={item.quantity}
                            onChange={(e) => updateItem(index, 'quantity', parseInt(e.target.value))}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-sm text-center text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500"
                            placeholder="Ilość"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(index)}
                          className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

            </form>
          </div>

          {/* Footer */}
          <div className="p-6 border-t border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/50 flex justify-end gap-3 rounded-b-2xl">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2 rounded-xl text-sm font-medium text-neutral-700 dark:text-neutral-300 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 hover:bg-neutral-50"
            >
              Anuluj
            </button>
            <button
              type="submit"
              form="delivery-form"
              disabled={loading}
              className="px-6 py-2 rounded-xl text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 flex items-center gap-2 shadow-lg shadow-primary-500/30"
            >
              {loading ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Save size={16} />}
              Zapisz dostawę
            </button>
          </div>
        </motion.div>
      </motion.div>
      )}
    </AnimatePresence>
  );
};

export default DeliveryModal;
