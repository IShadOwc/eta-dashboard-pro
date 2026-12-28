import React, { useState, useEffect } from 'react';

import useAuthStore from '../store/authStore';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Save, Plus, Trash2, Search, CornerDownRight } from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';

const BOMTemplateModal = ({ isOpen, onClose, templateData, onSuccess }) => {
  const [formData, setFormData] = useState({
    name: '',
    description: ''
  });
  const [items, setItems] = useState([]);
  
  const [components, setComponents] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingData, setLoadingData] = useState(false);

  useEffect(() => {
    if (isOpen) {
      fetchComponents();
      fetchTemplates();
      if (templateData) {
        fetchTemplateDetails(templateData.id);
        setFormData({
          name: templateData.name || '',
          description: templateData.description || ''
        });
      } else {
        setFormData({ name: '', description: '' });
        setItems([]);
      }
    }
  }, [isOpen, templateData]);

  const generateTempId = () => Math.random().toString(36).substr(2, 9);

  const fetchComponents = async () => {
    try {
      const response = await api.get('/components');
      setComponents(response.data);
    } catch (error) {
      toast.error('Błąd pobierania bazy komponentów');
    }
  };

  const fetchTemplates = async () => {
    try {
      const response = await api.get('/bom-templates');
      setTemplates(response.data);
    } catch (error) {
      toast.error('Błąd pobierania szablonów');
    }
  };

  const fetchTemplateDetails = async (id) => {
    setLoadingData(true);
    try {
      const response = await api.get(`/bom-templates/${id}`);
      if (response.data && response.data.items) {
        setItems(response.data.items.map(i => ({
          temp_id: i.id.toString(),
          id: i.id,
          type: i.sub_template_id ? 'template' : 'component',
          component_id: i.component_id || '',
          sub_template_id: i.sub_template_id || '',
          quantity: i.quantity,
          parent_id: i.parent_item_id ? i.parent_item_id.toString() : null
        })));
      }
    } catch (error) {
      toast.error('Błąd pobierania szczegółów szablonu');
    } finally {
      setLoadingData(false);
    }
  };

  const handleAddItem = (parentId = null) => {
    setItems([...items, { 
      temp_id: generateTempId(), 
      type: 'component',
      component_id: '', 
      sub_template_id: '',
      quantity: 1, 
      parent_id: parentId 
    }]);
  };

  const handleItemChange = (tempId, field, value) => {
    setItems(items.map(item => {
      if (item.temp_id === tempId) {
        let updated = { ...item, [field]: value };
        if (field === 'type') {
          updated.component_id = '';
          updated.sub_template_id = '';
        }
        return updated;
      }
      return item;
    }));
  };

  const handleRemoveItem = (tempId) => {
    // Remove the item and all its children recursively
    const idsToRemove = new Set([tempId]);
    let currentSize = 0;
    
    while (idsToRemove.size > currentSize) {
      currentSize = idsToRemove.size;
      items.forEach(item => {
        if (idsToRemove.has(item.parent_id)) {
          idsToRemove.add(item.temp_id);
        }
      });
    }

    setItems(items.filter(item => !idsToRemove.has(item.temp_id)));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!formData.name.trim()) {
      return toast.error('Nazwa szablonu jest wymagana');
    }
    const invalidItems = items.some(item => 
      (item.type === 'component' && !item.component_id) || 
      (item.type === 'template' && !item.sub_template_id) || 
      item.quantity <= 0
    );
    if (invalidItems) {
      return toast.error('Uzupełnij wszystkie dodane pozycje (wybierz komponent/szablon i ustaw ilość > 0)');
    }

    // Ensure parents appear before children to satisfy DB constraints during save
    const sortedItems = [];
    const addedIds = new Set();
    
    const addChildren = (parentId) => {
      const children = items.filter(i => i.parent_id === parentId);
      for (const child of children) {
        sortedItems.push(child);
        addedIds.add(child.temp_id);
        addChildren(child.temp_id);
      }
    };
    addChildren(null);

    setLoading(true);
    try {
      const payload = {
        name: formData.name,
        description: formData.description,
        items: sortedItems
      };

      if (templateData) {
        await api.put(`/bom-templates/${templateData.id}`, payload);
        toast.success('Szablon został zaktualizowany');
      } else {
        await api.post('/bom-templates', payload);
        toast.success('Utworzono nowy szablon');
      }
      onSuccess();
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd podczas zapisywania szablonu');
    } finally {
      setLoading(false);
    }
  };

  const renderItem = (item, depth = 0) => {
    const children = items.filter(i => i.parent_id === item.temp_id);
    
    return (
      <div key={item.temp_id} className="relative mt-4" style={{ paddingLeft: depth > 0 ? '32px' : '0' }}>
        
        {/* Horizontal Line connecting to Parent's Vertical Line */}
        {depth > 0 && <div className="absolute left-[1px] top-[32px] w-[31px] h-[2px] bg-neutral-300 dark:bg-neutral-600"></div>}
        
        {/* Vertical Line for Children */}
        {children.length > 0 && (
          <div className="absolute w-[2px] bg-neutral-300 dark:bg-neutral-600" 
               style={{ 
                 left: depth > 0 ? '32px' : '0px', 
                 top: '40px', // start below the circle
                 bottom: '16px' // end before the last child
               }}>
          </div>
        )}

        {/* Node Circle */}
        <div className={`w-3 h-3 rounded-full bg-white dark:bg-neutral-800 border-2 ${depth > 0 ? 'border-neutral-400 dark:border-neutral-500' : 'border-primary-500'} z-10 absolute top-[27px]`} style={{ left: '-5px' }}></div>

        <div className="flex flex-col gap-3 p-4 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-700 relative shadow-sm hover:border-primary-300 transition-colors">
          
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="w-full sm:w-1/4">
              <label className="block text-xs font-semibold text-neutral-500 mb-1">Typ Pozycji</label>
              <select
                value={item.type || 'component'}
                onChange={(e) => handleItemChange(item.temp_id, 'type', e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-800 text-sm focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
              >
                <option value="component">Komponent</option>
                <option value="template">Pod-Szablon</option>
              </select>
            </div>
            
            <div className="flex-1">
              <label className="block text-xs font-semibold text-neutral-500 mb-1">
                {item.type === 'template' ? 'Wybierz podzłożenie (Szablon)' : 'Wybierz komponent'}
              </label>
              {item.type === 'template' ? (
                <select
                  value={item.sub_template_id}
                  onChange={(e) => handleItemChange(item.temp_id, 'sub_template_id', e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-800 text-sm focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
                  required
                >
                  <option value="">-- Wybierz szablon --</option>
                  {templates.filter(t => t.id !== templateData?.id).map(temp => (
                    <option key={temp.id} value={temp.id}>
                      {temp.name}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  value={item.component_id}
                  onChange={(e) => handleItemChange(item.temp_id, 'component_id', e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-800 text-sm focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
                  required
                >
                  <option value="">-- Wybierz komponent --</option>
                  {components.map(comp => (
                    <option key={comp.id} value={comp.id}>
                      {comp.name} ({comp.index_code})
                    </option>
                  ))}
                </select>
              )}
            </div>
            
            <div className="w-full sm:w-32">
              <label className="block text-xs font-semibold text-neutral-500 mb-1">Ilość sztuk</label>
              <input
                type="number"
                min="1"
                value={item.quantity}
                onChange={(e) => handleItemChange(item.temp_id, 'quantity', parseInt(e.target.value))}
                className="w-full px-3 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-800 text-sm focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
                required
              />
            </div>

            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={() => handleRemoveItem(item.temp_id)}
                className="p-2.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg border border-transparent hover:border-red-200 dark:hover:border-red-800 transition-all flex-shrink-0"
                title="Usuń pozycję"
              >
                <Trash2 size={18} />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 mt-1">
            {item.type !== 'template' ? (
              <button
                type="button"
                onClick={() => handleAddItem(item.temp_id)}
                className="text-xs bg-primary-50 hover:bg-primary-100 dark:bg-primary-900/20 dark:hover:bg-primary-900/40 text-primary-600 dark:text-primary-400 font-medium px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors border border-primary-200 dark:border-primary-800/50"
              >
                <Plus size={14} /> Dodaj pod-komponent (wewnątrz tego)
              </button>
            ) : (
              <span className="text-xs text-neutral-400 italic px-2">Struktura pod-szablonu jest definiowana w jego edytorze.</span>
            )}
          </div>
        </div>
        
        {/* Render children */}
        {children.length > 0 && (
          <div className="relative mt-2">
            {children.map(child => renderItem(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const rootItems = items.filter(i => i.parent_id === null);

  return (
    <AnimatePresence>
      {isOpen && (
      <motion.div 
        key="bom-template-modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/60 backdrop-blur-sm" 
        onClick={(e) => { if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) onClose(); }}
      >
        <motion.div onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-4xl flex flex-col max-h-[90vh] overflow-hidden border border-neutral-200 dark:border-neutral-800"
        >
          <div className="flex items-center justify-between p-4 sm:p-6 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/50">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-neutral-900 dark:text-neutral-100">
                {templateData ? 'Edytuj Szablon BOM' : 'Nowy Szablon BOM'}
              </h2>
              <p className="text-sm text-neutral-500 mt-1">Zdefiniuj podstawową listę części i podzespołów</p>
            </div>
            <button
              onClick={onClose}
              className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors"
            >
              <X size={24} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
            {loadingData ? (
              <div className="p-12 text-center text-neutral-500">Wczytywanie...</div>
            ) : (
              <form id="templateForm" onSubmit={handleSubmit} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="col-span-1 md:col-span-2">
                    <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      Nazwa Szablonu *
                    </label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="np. Baza EDFR-10"
                      className="w-full px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all"
                      required
                    />
                  </div>
                  <div className="col-span-1 md:col-span-2">
                    <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      Opis / Notatki (Opcjonalnie)
                    </label>
                    <textarea
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder="Krótki opis, do czego służy ten szablon..."
                      rows="3"
                      className="w-full px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all resize-none"
                    ></textarea>
                  </div>
                </div>

                <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-neutral-800 dark:text-neutral-200">Lista Komponentów</h3>
                    <button
                      type="button"
                      onClick={() => handleAddItem(null)}
                      className="text-sm bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors"
                    >
                      <Plus size={16} /> Dodaj pozycję (Root)
                    </button>
                  </div>

                  {items.length === 0 ? (
                    <div className="text-center p-8 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 text-neutral-500">
                      Brak komponentów w szablonie. Kliknij "Dodaj pozycję".
                    </div>
                  ) : (
                    <div className="flex flex-col pb-6 relative pt-2">
                      {rootItems.map(item => renderItem(item, 0))}
                    </div>
                  )}
                </div>
              </form>
            )}
          </div>

          <div className="p-4 sm:p-6 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/50 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-xl transition-colors"
            >
              Anuluj
            </button>
            <button
              form="templateForm"
              type="submit"
              disabled={loading || loadingData}
              className="px-6 py-2.5 text-sm font-medium bg-primary-600 hover:bg-primary-700 text-white rounded-xl shadow-lg shadow-primary-500/30 flex items-center gap-2 transition-all disabled:opacity-50"
            >
              <Save size={18} />
              {loading ? 'Zapisywanie...' : 'Zapisz Szablon'}
            </button>
          </div>
        </motion.div>
      </motion.div>
      )}
    </AnimatePresence>
  );
};

export default BOMTemplateModal;
