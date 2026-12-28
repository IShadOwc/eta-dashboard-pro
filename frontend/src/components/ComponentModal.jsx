import React, { useState, useEffect } from 'react';

import useAuthStore from '../store/authStore';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Save, AlertCircle, Hash, Box, Package, Calendar, Plus, Trash2, Layers, Minus, Clock, MapPin, Truck, CheckCircle2, ShieldAlert, ChevronDown, ChevronUp } from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import GlobalDeleteConfirmationModal from './GlobalDeleteConfirmationModal';

const ComponentModal = ({ isOpen, onClose, componentData, onSuccess, isReadOnly = false }) => {
  const [formData, setFormData] = useState({
    name: '',
    index_code: '',
    category: '',
    unit_of_measure: 'szt.',
    manufacturer_code: '',
    is_serialized: false,
    min_stock: 0,
    current_stock: 0,
    default_warranty_months: 24
  });
  const [loading, setLoading] = useState(false);
  const [serials, setSerials] = useState([]);
  const [loadingSerials, setLoadingSerials] = useState(false);
  const [activeTab, setActiveTab] = useState('general');
  
  // State for manual SN addition
  const [newSerial, setNewSerial] = useState('');
  const [newWarranty, setNewWarranty] = useState('');
  const [addingSerial, setAddingSerial] = useState(false);
  
  const [showDeleteModal, setShowDeleteModal] = useState(null);

  // State for raw stock adjustment (komponenty masowe bez partii i bez SN)
  const [rawAdjustAmount, setRawAdjustAmount] = useState('');
  const [rawAdjustOp, setRawAdjustOp] = useState('add'); // 'add' | 'subtract' | 'set'
  const [rawAdjustReason, setRawAdjustReason] = useState('');
  const [adjustingRawStock, setAdjustingRawStock] = useState(false);
  const [showBatchSection, setShowBatchSection] = useState(false);

  // State for Batch (LOT) management
  const [batches, setBatches] = useState([]);
  const [loadingBatches, setLoadingBatches] = useState(false);
  const [newBatch, setNewBatch] = useState({
    batch_number: '',
    quantity: '',
    received_date: new Date().toISOString().split('T')[0],
    expiry_date: '',
    supplier: '',
    notes: ''
  });
  const [addingBatch, setAddingBatch] = useState(false);

  // State for adjusting batch quantity
  const [adjustModalBatch, setAdjustModalBatch] = useState(null);
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustType, setAdjustType] = useState('consume'); // 'consume' | 'add'
  const [adjusting, setAdjusting] = useState(false);

  // State for batch delete confirmation
  const [showDeleteBatchModal, setShowDeleteBatchModal] = useState(null);

  useEffect(() => {
    if (isOpen) {
      if (componentData) {
        setFormData({
          name: componentData.name || '',
          index_code: componentData.index_code || '',
          category: componentData.category || '',
          unit_of_measure: componentData.unit_of_measure || 'szt.',
          manufacturer_code: componentData.manufacturer_code || '',
          is_serialized: componentData.is_serialized || false,
          min_stock: componentData.min_stock || 0,
          current_stock: componentData.current_stock || 0,
          default_warranty_months: componentData.default_warranty_months || 24
        });
      } else {
        setFormData({
          name: '',
          index_code: '',
          category: '',
          unit_of_measure: 'szt.',
          manufacturer_code: '',
          is_serialized: false,
          min_stock: 0,
          current_stock: 0,
          default_warranty_months: 24
        });
      }
      setSerials([]);
      setActiveTab('general');
    }
  }, [isOpen, componentData]);

  useEffect(() => {
    if (componentData?.id) {
      if (activeTab === 'stock') {
        if (formData.is_serialized) {
          fetchSerials();
        } else {
          api.get(`/components/${componentData.id}`).then(res => {
            setFormData(prev => ({ ...prev, current_stock: res.data.current_stock }));
          }).catch(() => {});
        }
      } else if (activeTab === 'batches') {
        fetchBatches();
      }
    }
  }, [activeTab, formData.is_serialized, componentData]);

  useEffect(() => {
    if (isOpen && componentData?.id && !formData.is_serialized) {
      fetchBatches();
    }
  }, [isOpen, componentData?.id, formData.is_serialized]);

  const fetchSerials = async () => {
    setLoadingSerials(true);
    try {
      const response = await api.get(`/components/${componentData.id}`);
      setSerials(response.data.serials || []);
      // Aktualizacja stanu
      setFormData(prev => ({ ...prev, current_stock: response.data.current_stock }));
    } catch (error) {
      toast.error('Błąd podczas pobierania numerów seryjnych');
    } finally {
      setLoadingSerials(false);
    }
  };

  const fetchBatches = async () => {
    setLoadingBatches(true);
    try {
      const response = await api.get(`/components/${componentData.id}`);
      const fetchedBatches = response.data.batches || [];
      setBatches(fetchedBatches);
      if (fetchedBatches.length > 0) {
        setShowBatchSection(true);
      }
      setFormData(prev => ({ ...prev, current_stock: response.data.current_stock }));
    } catch (error) {
      toast.error('Błąd podczas pobierania partii komponentu');
    } finally {
      setLoadingBatches(false);
    }
  };

  const handleAdjustRawStock = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const amount = parseInt(rawAdjustAmount, 10);
    if (isNaN(amount) || amount < 0) {
      toast.error('Wprowadź prawidłową ilość (liczbę >= 0)');
      return;
    }
    if (rawAdjustOp !== 'set' && amount === 0) {
      toast.error('Wartość korekty musi być większa od zera');
      return;
    }

    setAdjustingRawStock(true);
    try {
      const response = await api.post(`/components/${componentData.id}/adjust-stock`, {
        operation: rawAdjustOp,
        amount,
        reason: rawAdjustReason
      });
      const updatedStock = response.data.current_stock;
      setFormData(prev => ({ ...prev, current_stock: updatedStock }));
      toast.success(
        rawAdjustOp === 'add' ? `Zwiększono stan o +${amount} ${formData.unit_of_measure}` :
        rawAdjustOp === 'subtract' ? `Zmniejszono stan o -${amount} ${formData.unit_of_measure}` :
        `Ustawiono nowy stan: ${updatedStock} ${formData.unit_of_measure}`
      );
      setRawAdjustAmount('');
      setRawAdjustReason('');
      if (onSuccess) onSuccess();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd podczas korekty stanu');
    } finally {
      setAdjustingRawStock(false);
    }
  };

  const handleAddBatch = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!newBatch.batch_number.trim()) {
      toast.error('Wprowadź numer partii (LOT)');
      return;
    }
    const qty = parseInt(newBatch.quantity, 10);
    if (isNaN(qty) || qty < 0) {
      toast.error('Wprowadź poprawną ilość');
      return;
    }

    setAddingBatch(true);
    try {
      await api.post(`/components/${componentData.id}/batches`, {
        ...newBatch,
        quantity: qty
      });
      toast.success('Pomyślnie zarejestrowano partię');
      setNewBatch({
        batch_number: '',
        quantity: '',
        received_date: new Date().toISOString().split('T')[0],
        expiry_date: '',
        supplier: '',
        notes: ''
      });
      fetchBatches();
      if (onSuccess) onSuccess();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd podczas dodawania partii');
    } finally {
      setAddingBatch(false);
    }
  };

  const handleAdjustBatch = async () => {
    if (!adjustModalBatch) return;
    const amount = parseInt(adjustAmount, 10);
    if (isNaN(amount) || amount <= 0) {
      toast.error('Wprowadź poprawną ilość (większą od zera)');
      return;
    }

    setAdjusting(true);
    try {
      await api.post(`/components/${componentData.id}/batches/${adjustModalBatch.id}/adjust`, {
        amount,
        type: adjustType
      });
      toast.success(adjustType === 'consume' ? 'Odpisano zużycie z partii' : 'Zwiększono stan partii');
      setAdjustModalBatch(null);
      setAdjustAmount('');
      fetchBatches();
      if (onSuccess) onSuccess();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd podczas korekty partii');
    } finally {
      setAdjusting(false);
    }
  };

  const handleDeleteBatch = async () => {
    if (!showDeleteBatchModal) return;
    try {
      await api.delete(`/components/${componentData.id}/batches/${showDeleteBatchModal}`);
      toast.success('Partia została usunięta');
      fetchBatches();
      if (onSuccess) onSuccess();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd podczas usuwania partii');
    } finally {
      setShowDeleteBatchModal(null);
    }
  };

  const handleAddManualSerial = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!newSerial.trim()) {
      toast.error('Wprowadź numer seryjny');
      return;
    }
    setAddingSerial(true);
    try {
      await api.post(`/components/${componentData.id}/serials`, {
        serial_number: newSerial,
        warranty_end_date: newWarranty || null
      });
      toast.success('Pomyślnie dodano numer seryjny');
      setNewSerial('');
      setNewWarranty('');
      fetchSerials();
      onSuccess(); // odświeża główną listę
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd podczas dodawania numeru');
    } finally {
      setAddingSerial(false);
    }
  };

  const handleDeleteSerial = async () => {
    if (!showDeleteModal) return;
    try {
      await api.delete(`/components/${componentData.id}/serials/${showDeleteModal}`);
      toast.success('Numer seryjny został pomyślnie usunięty');
      fetchSerials();
      onSuccess();
    } catch (error) {
      toast.error(error.response?.data?.message || error.response?.data?.error || 'Błąd podczas usuwania numeru seryjnego');
    } finally {
      setShowDeleteModal(null);
    }
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({ 
      ...prev, 
      [name]: type === 'checkbox' ? checked : value 
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (componentData) {
        await api.put(`/components/${componentData.id}`, formData);
        toast.success('Komponent zaktualizowany!');
      } else {
        await api.post('/components', formData);
        toast.success('Komponent dodany!');
      }
      onSuccess();
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd zapisu');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div 
            key="component-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" 
            onClick={(e) => { if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) onClose(); }}
          >
            <motion.div onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white dark:bg-neutral-800 rounded-2xl shadow-xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]"
            >
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b border-neutral-200 dark:border-neutral-700">
            <h2 className="text-xl font-bold text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
              {isReadOnly ? 'Szczegóły Komponentu' : componentData ? 'Edytuj Komponent' : 'Nowy Komponent'}
            </h2>
            <button
              onClick={onClose}
              className="p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          {/* Tabs */}
          <div className="px-6 py-3 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-[#1e2024] flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('general')}
              className={`px-4 py-2 rounded font-medium text-sm transition-all ${
                activeTab === 'general'
                  ? 'bg-primary-500 text-white shadow'
                  : 'bg-white dark:bg-[#15171a] text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800'
              }`}
            >
              Informacje ogólne
            </button>
            {componentData && !formData.is_serialized && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('stock')}
                  className={`px-4 py-2 rounded font-medium text-sm transition-all flex items-center gap-1.5 ${
                    activeTab === 'stock'
                      ? 'bg-primary-500 text-white shadow'
                      : 'bg-white dark:bg-[#15171a] text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800'
                  }`}
                >
                  <Box size={15} />
                  Stan magazynowy ({formData.current_stock} {formData.unit_of_measure})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('batches')}
                  className={`px-4 py-2 rounded font-medium text-sm transition-all flex items-center gap-1.5 ${
                    activeTab === 'batches'
                      ? 'bg-primary-500 text-white shadow'
                      : 'bg-white dark:bg-[#15171a] text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800'
                  }`}
                >
                  <Layers size={15} />
                  Ewidencja partii (LOT) ({batches.length})
                </button>
              </>
            )}
            {componentData && formData.is_serialized && (
              <button
                type="button"
                onClick={() => setActiveTab('stock')}
                className={`px-4 py-2 rounded font-medium text-sm transition-all flex items-center gap-1.5 ${
                  activeTab === 'stock'
                    ? 'bg-primary-500 text-white shadow'
                    : 'bg-white dark:bg-[#15171a] text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800'
                }`}
              >
                <Hash size={15} />
                Numery Seryjne ({serials.length})
              </button>
            )}
          </div>

          {/* Body */}
          <div className="p-6 overflow-y-auto flex-1">
            <form id="component-form" onSubmit={handleSubmit} className="space-y-6">
              
              {activeTab === 'general' && (
                <div className="space-y-8">
                  {/* Sekcja: Podstawowe informacje */}
                  <div>
                    <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 uppercase tracking-wider mb-4 border-b border-neutral-200 dark:border-neutral-700 pb-2">
                      Podstawowe informacje
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1 md:col-span-2">
                        <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Nazwa komponentu *</label>
                        <input 
                          type="text" 
                          name="name" 
                          required 
                          value={formData.name} 
                          onChange={handleChange} 
                          disabled={isReadOnly}
                          placeholder="np. Przekaźnik bezpieczeństwa"
                          className="w-full px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900/50 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-all shadow-sm disabled:opacity-70" 
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Indeks (SKU) *</label>
                        <input 
                          type="text" 
                          name="index_code" 
                          required 
                          value={formData.index_code} 
                          onChange={handleChange} 
                          disabled={isReadOnly}
                          placeholder="np. C-10293"
                          className="w-full px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900/50 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-all shadow-sm font-mono disabled:opacity-70" 
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Kod Producenta (PN)</label>
                        <input 
                          type="text" 
                          name="manufacturer_code" 
                          value={formData.manufacturer_code} 
                          onChange={handleChange} 
                          disabled={isReadOnly}
                          placeholder="np. R2M-12V"
                          className="w-full px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900/50 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-all shadow-sm font-mono disabled:opacity-70" 
                        />
                      </div>

                      <div className="space-y-1 md:col-span-2">
                        <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Kategoria</label>
                        <select 
                          name="category" 
                          value={formData.category} 
                          onChange={handleChange} 
                          disabled={isReadOnly}
                          className="w-full px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900/50 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-all shadow-sm disabled:opacity-70"
                        >
                          <option value="">-- wybierz --</option>
                          <option value="Elektronika">Elektronika</option>
                          <option value="Mechanika">Mechanika</option>
                          <option value="Obudowy">Obudowy</option>
                          <option value="Kable">Kable</option>
                          <option value="Inne">Inne</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Sekcja: Parametry magazynowe */}
                  <div>
                    <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 uppercase tracking-wider mb-4 border-b border-neutral-200 dark:border-neutral-700 pb-2">
                      Parametry logistyczne
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                      <div className="space-y-1">
                        <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Jednostka miary</label>
                        <select 
                          name="unit_of_measure" 
                          value={formData.unit_of_measure} 
                          onChange={handleChange} 
                          disabled={isReadOnly}
                          className="w-full px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900/50 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-all shadow-sm disabled:opacity-70"
                        >
                          <option value="szt.">szt. (sztuki)</option>
                          <option value="kg">kg (kilogramy)</option>
                          <option value="m">m (metry)</option>
                          <option value="l">l (litry)</option>
                          <option value="kpl">komplet</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                          {formData.is_serialized ? 'Stan (z S/N)' : componentData ? 'Stan magazynowy' : 'Stan początkowy'}
                        </label>
                        <input 
                          type="number" 
                          name="current_stock" 
                          min="0"
                          value={formData.current_stock} 
                          onChange={handleChange} 
                          disabled={formData.is_serialized || isReadOnly}
                          placeholder="np. 100"
                          className="w-full px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900/50 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-all shadow-sm disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800" 
                        />
                        {formData.is_serialized && (
                          <span className="text-[10px] text-indigo-500 dark:text-indigo-400">Wyliczany z numerów S/N</span>
                        )}
                      </div>

                      <div className="space-y-1">
                        <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Sugerowany stan min.</label>
                        <input 
                          type="number" 
                          name="min_stock" 
                          min="0"
                          value={formData.min_stock} 
                          onChange={handleChange} 
                          disabled={isReadOnly}
                          className="w-full px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900/50 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-all shadow-sm disabled:opacity-70" 
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Domyślna gwarancja (m-c)</label>
                        <input 
                          type="number" 
                          name="default_warranty_months" 
                          min="0"
                          value={formData.default_warranty_months} 
                          onChange={handleChange} 
                          disabled={isReadOnly}
                          className="w-full px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900/50 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-all shadow-sm disabled:opacity-70" 
                        />
                      </div>
                    </div>
                  </div>

                  {/* Sekcja: Serializacja */}
                  <div>
                    <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 uppercase tracking-wider mb-4 border-b border-neutral-200 dark:border-neutral-700 pb-2">
                      Tryb śledzenia magazynu
                    </h3>
                    
                    <label className={`
                      relative flex items-start gap-4 p-5 rounded-2xl cursor-pointer border-2 transition-all
                      ${formData.is_serialized 
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/10' 
                        : 'border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/30 hover:border-neutral-300 dark:hover:border-neutral-600'
                      }
                    `}>
                      <div className="pt-0.5">
                        <div className={`
                          w-6 h-6 rounded-md flex items-center justify-center border-2 transition-colors
                          ${formData.is_serialized 
                            ? 'border-indigo-500 bg-indigo-500' 
                            : 'border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900'
                          }
                        `}>
                          {formData.is_serialized && (
                            <motion.svg initial={{ scale: 0 }} animate={{ scale: 1 }} className="w-4 h-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="20 6 9 17 4 12"></polyline>
                            </motion.svg>
                          )}
                        </div>
                        <input 
                          type="checkbox" 
                          name="is_serialized" 
                          checked={formData.is_serialized}
                          onChange={handleChange}
                          disabled={!!componentData || isReadOnly}
                          className="hidden"
                        />
                      </div>
                      
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`text-base font-bold ${formData.is_serialized ? 'text-indigo-900 dark:text-indigo-300' : 'text-neutral-900 dark:text-neutral-100'}`}>
                            Komponent śledzony wg numerów seryjnych
                          </span>
                          {!!componentData && (
                            <span className="text-[10px] uppercase font-bold bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-400 px-2 py-0.5 rounded-full">
                              Zablokowane po utworzeniu
                            </span>
                          )}
                        </div>
                        <p className={`text-sm leading-relaxed ${formData.is_serialized ? 'text-indigo-700/80 dark:text-indigo-400/80' : 'text-neutral-500 dark:text-neutral-400'}`}>
                          Zaznacz to dla drogich podzespołów (np. sterowniki, przekaźniki główne). System przypisze każdej pojedynczej sztuce na magazynie unikalny identyfikator, by śledzić jej dokładną datę gwarancji i ruch w logistyce. Nie zaznaczaj dla komponentów masowych typu kable czy śrubki.
                        </p>
                      </div>
                    </label>
                  </div>

                </div>
              )}

              {activeTab === 'stock' && (
                <div className="space-y-4">
                  {formData.is_serialized ? (
                    <div>
                      <div className="bg-indigo-50 dark:bg-indigo-900/20 text-indigo-800 dark:text-indigo-400 p-4 rounded-xl flex gap-3 text-sm mb-6">
                        <Hash className="flex-shrink-0" size={20} />
                        <p>Ten komponent jest serializowany. Jego stan magazynowy (<b>{formData.current_stock} {formData.unit_of_measure}</b>) wynika z ilości poszczególnych numerów seryjnych w systemie.</p>
                      </div>
                      
                      {componentData && !isReadOnly && (
                        <div 
                          className="mb-6 p-4 border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-800/30 flex flex-col sm:flex-row gap-3 items-end"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddManualSerial(e);
                            }
                          }}
                        >
                          <div className="flex-1 w-full">
                            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Ręczne wprowadzenie S/N</label>
                            <input 
                              type="text" 
                              value={newSerial}
                              onChange={(e) => setNewSerial(e.target.value)}
                              placeholder="Wpisz numer seryjny..."
                              className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-sm outline-none"
                            />
                          </div>
                          <div className="w-full sm:w-48">
                            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Koniec gwarancji (Opcjonalnie)</label>
                            <input 
                              type="date" 
                              value={newWarranty}
                              onChange={(e) => setNewWarranty(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-sm outline-none"
                            />
                          </div>
                          <button 
                            type="button"
                            onClick={handleAddManualSerial}
                            disabled={addingSerial}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 w-full sm:w-auto flex items-center justify-center gap-2"
                          >
                            {addingSerial ? 'Dodawanie...' : <><Plus size={16} /> Dodaj S/N</>}
                          </button>
                        </div>
                      )}

                      <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-neutral-500 dark:text-neutral-400">
                            <tr>
                              <th className="p-3 font-medium">S/N</th>
                              <th className="p-3 font-medium">Status</th>
                              <th className="p-3 font-medium">Gwarancja</th>
                              {!isReadOnly && <th className="p-3 font-medium text-right">Akcje</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                            {loadingSerials ? (
                              <tr>
                                <td colSpan={isReadOnly ? "3" : "4"} className="p-6 text-center text-neutral-500">Ładowanie danych...</td>
                              </tr>
                            ) : serials.length === 0 ? (
                              <tr>
                                <td colSpan={isReadOnly ? "3" : "4"} className="p-6 text-center text-neutral-500">Brak zarejestrowanych numerów seryjnych na stanie.</td>
                              </tr>
                            ) : (
                              serials.map((serial, index) => (
                                <tr key={`serial-${serial.id}-${index}`} className="bg-white dark:bg-neutral-900/50 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                                  <td className="p-3 font-mono font-medium text-neutral-900 dark:text-neutral-100">
                                    {serial.serial_number}
                                  </td>
                                  <td className="p-3">
                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                                      serial.status === 'w magazynie' ? 'bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400' :
                                      serial.status?.startsWith('w produkcie ID:') ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/20 dark:text-indigo-400' :
                                      serial.status === 'zużyty' ? 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-400' :
                                      'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400'
                                    }`}>
                                      {serial.location ? `w szafce: ${serial.location?.cabinet?.name || ''}` : (
                                        serial.status?.startsWith('w produkcie ID:') ? (
                                          (() => {
                                            const parts = serial.status.replace('w produkcie ID:', '').split('|');
                                            const pId = parts[0];
                                            const pName = parts[1];
                                            const pSN = parts[2];
                                            return (
                                              <span className="flex items-center gap-1">
                                                Zainstalowano w: 
                                                <a href={`/products/${pId}`} target="_blank" rel="noopener noreferrer" className="underline hover:text-indigo-900 dark:hover:text-indigo-200">
                                                  {pName} {pSN && pSN !== 'Brak' ? `(${pSN})` : ''}
                                                </a>
                                              </span>
                                            );
                                          })()
                                        ) : serial.status
                                      )}
                                    </span>
                                  </td>
                                  <td className="p-3 text-neutral-500 dark:text-neutral-400">
                                    <div className="flex items-center gap-1.5">
                                      <Calendar size={14} />
                                      {serial.warranty_end_date && serial.warranty_end_date !== '0000-00-00'
                                        ? new Date(serial.warranty_end_date).toLocaleDateString()
                                        : 'Brak'}
                                    </div>
                                  </td>
                                  {!isReadOnly && (
                                    <td className="p-3 text-right">
                                      <button
                                        type="button"
                                        onClick={() => setShowDeleteModal(serial.id)}
                                        className="p-1.5 rounded-lg text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors"
                                        title="Usuń numer seryjny"
                                      >
                                        <Trash2 size={16} />
                                      </button>
                                    </td>
                                  )}
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-6">
                      {/* KPI Summary Cards dla surowego stanu */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="p-4 rounded-xl border border-primary-200 dark:border-primary-800/40 bg-primary-50/70 dark:bg-primary-950/20 flex flex-col justify-between">
                          <div className="text-xs font-semibold text-primary-800 dark:text-primary-300 uppercase tracking-wider flex items-center justify-between">
                            <span>Aktualny stan</span>
                            <Package size={15} className="text-primary-600 dark:text-primary-400" />
                          </div>
                          <div className="mt-2 flex items-baseline gap-2">
                            <span className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
                              {formData.current_stock}
                            </span>
                            <span className="text-xs font-semibold text-neutral-500">
                              {formData.unit_of_measure}
                            </span>
                          </div>
                          <div className="text-[11px] text-neutral-500 mt-1">
                            {formData.min_stock > 0 ? (
                              Number(formData.current_stock) <= Number(formData.min_stock) ? (
                                <span className="text-rose-600 dark:text-rose-400 font-medium flex items-center gap-1">
                                  <AlertCircle size={12} />
                                  Poniżej minimum ({formData.min_stock} {formData.unit_of_measure})
                                </span>
                              ) : (
                                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                  Bezpieczny zapas
                                </span>
                              )
                            ) : (
                              'Brak ustalonego minimum'
                            )}
                          </div>
                        </div>

                        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/40 flex flex-col justify-between">
                          <div className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider flex items-center justify-between">
                            <span>Sugerowane minimum</span>
                            <AlertCircle size={15} className="text-neutral-500" />
                          </div>
                          <div className="mt-2 flex items-baseline gap-2">
                            <span className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
                              {formData.min_stock || 0}
                            </span>
                            <span className="text-xs text-neutral-500">
                              {formData.unit_of_measure}
                            </span>
                          </div>
                          <div className="text-[11px] text-neutral-500 mt-1">
                            Próg powiadomień o brakach
                          </div>
                        </div>

                        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/40 flex flex-col justify-between">
                          <div className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider flex items-center justify-between">
                            <span>Status magazynowy</span>
                            <Box size={15} className="text-neutral-500" />
                          </div>
                          <div className="mt-2">
                            {Number(formData.current_stock) <= 0 ? (
                              <div className="text-sm font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                                <ShieldAlert size={16} />
                                Brak na stanie
                              </div>
                            ) : formData.min_stock > 0 && Number(formData.current_stock) <= Number(formData.min_stock) ? (
                              <div className="text-sm font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                                <AlertCircle size={16} />
                                Niski stan magazynowy
                              </div>
                            ) : (
                              <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                                <CheckCircle2 size={16} />
                                Stan optymalny
                              </div>
                            )}
                          </div>
                          <div className="text-[11px] text-neutral-500 mt-1">
                            Ewidencja surowej ilości
                          </div>
                        </div>
                      </div>

                      {/* Moduł szybkiej korekty stanu */}
                      {componentData && !isReadOnly && (
                        <div className="p-4 sm:p-5 border-2 border-primary-500/30 dark:border-primary-500/20 rounded-2xl bg-gradient-to-br from-primary-50/50 via-white to-neutral-50 dark:from-primary-950/20 dark:via-neutral-900/50 dark:to-neutral-900/30 shadow-sm space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-200/80 dark:border-neutral-800 pb-3">
                            <div>
                              <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                                <Box size={17} className="text-primary-600 dark:text-primary-400" />
                                Wprowadzenie / Szybka korekta stanu
                              </h4>
                              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                                Bezpośrednie zarządzanie ogólną ilością bez konieczności tworzenia partii czy numerów seryjnych.
                              </p>
                            </div>

                            {/* Tryb korekty: Dodaj / Odejmij / Ustaw stan */}
                            <div className="flex items-center gap-1 bg-neutral-200/70 dark:bg-neutral-800 p-1 rounded-xl self-start sm:self-auto flex-shrink-0">
                              <button
                                type="button"
                                onClick={() => setRawAdjustOp('add')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 ${
                                  rawAdjustOp === 'add'
                                    ? 'bg-emerald-600 text-white shadow'
                                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                                }`}
                              >
                                <Plus size={13} />
                                Dodaj (+)
                              </button>
                              <button
                                type="button"
                                onClick={() => setRawAdjustOp('subtract')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 ${
                                  rawAdjustOp === 'subtract'
                                    ? 'bg-amber-600 text-white shadow'
                                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                                }`}
                              >
                                <Minus size={13} />
                                Odejmij (-)
                              </button>
                              <button
                                type="button"
                                onClick={() => setRawAdjustOp('set')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 ${
                                  rawAdjustOp === 'set'
                                    ? 'bg-primary-600 text-white shadow'
                                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                                }`}
                              >
                                = Ustaw stan
                              </button>
                            </div>
                          </div>

                          <div 
                            className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAdjustRawStock(e);
                              }
                            }}
                          >
                            <div className="sm:col-span-4">
                              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                                {rawAdjustOp === 'add' ? `Ilość do dodania (${formData.unit_of_measure}) *` :
                                 rawAdjustOp === 'subtract' ? `Ilość do odpisania (${formData.unit_of_measure}) *` :
                                 `Nowy stan z natury (${formData.unit_of_measure}) *`}
                              </label>
                              <input
                                type="number"
                                min="0"
                                value={rawAdjustAmount}
                                onChange={(e) => setRawAdjustAmount(e.target.value)}
                                placeholder={rawAdjustOp === 'set' ? `np. ${formData.current_stock}` : "np. 50"}
                                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-sm font-semibold outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100"
                              />
                            </div>

                            <div className="sm:col-span-5">
                              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                                Powód / Notatka (opcjonalnie)
                              </label>
                              <input
                                type="text"
                                value={rawAdjustReason}
                                onChange={(e) => setRawAdjustReason(e.target.value)}
                                placeholder={
                                  rawAdjustOp === 'add' ? "np. Dostawa podręczna, zwrot ze stanowiska" :
                                  rawAdjustOp === 'subtract' ? "np. Zużycie na warsztacie, uszkodzone" :
                                  "np. Inwentaryzacja okresowa, spis z natury"
                                }
                                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-sm outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100"
                              />
                            </div>

                            <div className="sm:col-span-3">
                              <button
                                type="button"
                                onClick={handleAdjustRawStock}
                                disabled={adjustingRawStock || rawAdjustAmount === ''}
                                className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold text-white transition-all shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                                  rawAdjustOp === 'add' ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20' :
                                  rawAdjustOp === 'subtract' ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-600/20' :
                                  'bg-primary-600 hover:bg-primary-700 shadow-primary-600/20'
                                }`}
                              >
                                {adjustingRawStock ? (
                                  'Zapisywanie...'
                                ) : (
                                  <>
                                    <Save size={15} />
                                    {rawAdjustOp === 'add' ? 'Zwiększ stan' :
                                     rawAdjustOp === 'subtract' ? 'Zmniejsz stan' :
                                     'Zatwierdź nowy stan'}
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Notatka z odnośnikiem do partii */}
                      <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2 text-neutral-600 dark:text-neutral-400">
                          <Layers size={16} className="text-primary-500 flex-shrink-0" />
                          <span>
                            Potrzebujesz ewidencji numerów partii z datami ważności i dostawcami? Przejdź do zakładki <b>Ewidencja partii (LOT)</b>.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('batches')}
                          className="px-3 py-1.5 rounded-lg font-semibold text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/40 transition-colors flex items-center gap-1 self-start sm:self-auto whitespace-nowrap"
                        >
                          Przejdź do partii ({batches.length}) →
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* OSOBNA ZAKŁADKA: Ewidencja partii (LOT) */}
              {activeTab === 'batches' && !formData.is_serialized && (
                <div className="space-y-6">
                  {/* KPI Summary Cards dla partii */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/40 flex flex-col justify-between">
                      <div className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider flex items-center justify-between">
                        <span>Aktywne partie (LOT)</span>
                        <Layers size={15} className="text-primary-600 dark:text-primary-400" />
                      </div>
                      <div className="mt-2 flex items-baseline gap-2">
                        <span className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
                          {batches.filter(b => b.status === 'aktywna').length}
                        </span>
                        <span className="text-xs text-neutral-500">
                          z {batches.length} ogółem
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-1">
                        Wyczerpanych: {batches.filter(b => b.status === 'wyczerpana').length}
                      </div>
                    </div>

                    <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/40 flex flex-col justify-between">
                      <div className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider flex items-center justify-between">
                        <span>Suma z partii</span>
                        <Package size={15} className="text-neutral-500" />
                      </div>
                      <div className="mt-2 flex items-baseline gap-2">
                        <span className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
                          {batches.reduce((sum, b) => sum + (b.quantity || 0), 0)}
                        </span>
                        <span className="text-xs text-neutral-500 font-semibold">
                          {formData.unit_of_measure}
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-1">
                        Ogólny stan w systemie: {formData.current_stock} {formData.unit_of_measure}
                      </div>
                    </div>

                    <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/40 flex flex-col justify-between">
                      <div className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider flex items-center justify-between">
                        <span>Ważność i status</span>
                        <Clock size={15} className="text-neutral-500" />
                      </div>
                      <div className="mt-2">
                        {(() => {
                          const today = new Date().toISOString().split('T')[0];
                          const expired = batches.filter(b => b.expiry_date && b.expiry_date < today && b.quantity > 0);
                          if (expired.length > 0) {
                            return (
                              <div className="text-sm font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                                <ShieldAlert size={16} />
                                {expired.length} przeterminowane
                              </div>
                            );
                          }
                          return (
                            <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                              <CheckCircle2 size={16} />
                              Wszystkie w normie
                            </div>
                          );
                        })()}
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-1">
                        Monitor terminów ważności partii
                      </div>
                    </div>
                  </div>

                  {/* Formularz nowej partii */}
                  {!isReadOnly && (
                    <div className="p-4 border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50/70 dark:bg-neutral-800/30 space-y-3">
                      <h6 className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                        <Plus size={14} className="text-primary-600" />
                        Zarejestruj nową partię (LOT)
                      </h6>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                            Numer partii / LOT *
                          </label>
                          <input 
                            type="text" 
                            value={newBatch.batch_number}
                            onChange={(e) => setNewBatch(prev => ({ ...prev, batch_number: e.target.value }))}
                            placeholder="np. LOT-2026-01"
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-xs font-mono outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                            Ilość ({formData.unit_of_measure}) *
                          </label>
                          <input 
                            type="number" 
                            min="1"
                            value={newBatch.quantity}
                            onChange={(e) => setNewBatch(prev => ({ ...prev, quantity: e.target.value }))}
                            placeholder="np. 50"
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-xs outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                            Data przyjęcia
                          </label>
                          <input 
                            type="date" 
                            value={newBatch.received_date}
                            onChange={(e) => setNewBatch(prev => ({ ...prev, received_date: e.target.value }))}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-xs outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                            Ważność (Opcjonalnie)
                          </label>
                          <input 
                            type="date" 
                            value={newBatch.expiry_date}
                            onChange={(e) => setNewBatch(prev => ({ ...prev, expiry_date: e.target.value }))}
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-xs outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                            Dostawca (Opcjonalnie)
                          </label>
                          <input 
                            type="text" 
                            value={newBatch.supplier}
                            onChange={(e) => setNewBatch(prev => ({ ...prev, supplier: e.target.value }))}
                            placeholder="np. TME, Farnell"
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-xs outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                            Notatka / Nr dokumentu / faktury
                          </label>
                          <input 
                            type="text" 
                            value={newBatch.notes}
                            onChange={(e) => setNewBatch(prev => ({ ...prev, notes: e.target.value }))}
                            placeholder="np. FV 123/2026, atest jakościowy"
                            className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-xs outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end pt-1">
                        <button 
                          type="button"
                          onClick={handleAddBatch}
                          disabled={addingBatch || !newBatch.batch_number.trim() || !newBatch.quantity}
                          className="bg-primary-600 hover:bg-primary-700 text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 flex items-center gap-1.5 shadow-sm"
                        >
                          {addingBatch ? (
                            'Zapisywanie...'
                          ) : (
                            <>
                              <Plus size={15} />
                              Zarejestruj partię
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Tabela partii */}
                  <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden shadow-sm">
                    <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-700 flex justify-between items-center">
                      <span className="text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-300">
                        Zarejestrowane partie ({batches.length})
                      </span>
                      <span className="text-[11px] text-neutral-500">
                        Łącznie w partiach: {batches.reduce((sum, b) => sum + (b.quantity || 0), 0)} {formData.unit_of_measure}
                      </span>
                    </div>

                    <table className="w-full text-left text-xs">
                      <thead className="bg-neutral-100/60 dark:bg-neutral-800/30 text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-700">
                        <tr>
                          <th className="p-3 font-semibold">Nr Partii (LOT)</th>
                          <th className="p-3 font-semibold">Stan / Zużycie</th>
                          <th className="p-3 font-semibold">Data przyjęcia</th>
                          <th className="p-3 font-semibold">Ważność</th>
                          <th className="p-3 font-semibold">Dostawca</th>
                          <th className="p-3 font-semibold">Status</th>
                          {!isReadOnly && <th className="p-3 font-semibold text-right">Akcje</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                        {loadingBatches ? (
                          <tr>
                            <td colSpan={isReadOnly ? "6" : "7"} className="p-8 text-center text-neutral-400">
                              Ładowanie partii...
                            </td>
                          </tr>
                        ) : batches.length === 0 ? (
                          <tr>
                            <td colSpan={isReadOnly ? "6" : "7"} className="p-8 text-center text-neutral-400">
                              <div className="flex flex-col items-center justify-center gap-1.5">
                                <Layers size={26} className="text-neutral-300 dark:text-neutral-600" />
                                <p className="text-xs font-medium text-neutral-600 dark:text-neutral-300">Brak zarejestrowanych partii dla tego komponentu.</p>
                                <p className="text-[11px] text-neutral-500 max-w-sm text-center">
                                  Możesz dodać nową partię w formularzu powyżej lub powrócić do zakładki <b>Stan magazynowy</b>, aby zarządzać surową ilością.
                                </p>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          batches.map((b) => {
                            const today = new Date().toISOString().split('T')[0];
                            const isExpired = b.expiry_date && b.expiry_date < today && b.quantity > 0;
                            const isExhausted = b.quantity === 0;
                            const remainingPercent = b.initial_quantity > 0 ? Math.round((b.quantity / b.initial_quantity) * 100) : 100;

                            return (
                              <tr
                                key={`batch-${b.id}`}
                                className="bg-white dark:bg-neutral-900/50 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
                              >
                                <td className="p-3">
                                  <div className="font-mono font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
                                    <Layers size={13} className="text-primary-600" />
                                    {b.batch_number}
                                  </div>
                                  {b.notes && (
                                    <div className="text-[11px] text-neutral-500 mt-0.5 truncate max-w-xs" title={b.notes}>
                                      {b.notes}
                                    </div>
                                  )}
                                </td>

                                <td className="p-3">
                                  <div className="flex items-center gap-1.5 font-semibold text-neutral-800 dark:text-neutral-200">
                                    <span>{b.quantity}</span>
                                    <span className="text-[10px] text-neutral-400 font-normal">/ {b.initial_quantity || b.quantity} {formData.unit_of_measure}</span>
                                  </div>
                                  {b.initial_quantity > 0 && (
                                    <div className="w-24 h-1.5 bg-neutral-200 dark:bg-neutral-700 rounded-full mt-1 overflow-hidden">
                                      <div 
                                        className={`h-full rounded-full ${
                                          remainingPercent > 50 ? 'bg-emerald-500' :
                                          remainingPercent > 20 ? 'bg-amber-500' :
                                          'bg-rose-500'
                                        }`}
                                        style={{ width: `${Math.min(100, Math.max(0, remainingPercent))}%` }}
                                      />
                                    </div>
                                  )}
                                </td>

                                <td className="p-3 text-neutral-600 dark:text-neutral-400 font-mono">
                                  {b.received_date || '-'}
                                </td>

                                <td className="p-3">
                                  {b.expiry_date ? (
                                    <span className={`font-mono text-xs ${
                                      isExpired
                                        ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                        : 'text-neutral-600 dark:text-neutral-400'
                                    }`}>
                                      {b.expiry_date}
                                      {isExpired && <span className="ml-1 text-[10px] font-bold uppercase">(Po terminie)</span>}
                                    </span>
                                  ) : (
                                    <span className="text-neutral-400 text-[11px]">Bez terminu</span>
                                  )}
                                </td>

                                <td className="p-3 text-neutral-600 dark:text-neutral-400">
                                  {b.supplier ? (
                                    <div className="flex items-center gap-1 text-[11px]">
                                      <Truck size={12} className="text-neutral-400" />
                                      <span className="font-medium text-neutral-700 dark:text-neutral-300">{b.supplier}</span>
                                    </div>
                                  ) : (
                                    <span className="text-neutral-400">-</span>
                                  )}
                                </td>

                                <td className="p-3">
                                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                    isExhausted ? 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400' :
                                    isExpired ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 border border-rose-200 dark:border-rose-800' :
                                    'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                                  }`}>
                                    {isExhausted ? 'Wyczerpana' : isExpired ? 'Przeterminowana' : 'Aktywna'}
                                  </span>
                                </td>

                                {!isReadOnly && (
                                  <td className="p-3 text-right">
                                    <div className="flex items-center justify-end gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setAdjustModalBatch(b);
                                          setAdjustAmount('');
                                          setAdjustType('consume');
                                        }}
                                        className="px-2 py-1 rounded-md text-[11px] font-medium text-primary-700 dark:text-primary-300 hover:bg-primary-50 dark:hover:bg-primary-950/40 transition-colors flex items-center gap-1 border border-primary-200 dark:border-primary-800/60"
                                        title="Korekta ilości / odpisanie zużycia"
                                      >
                                        <Minus size={11} />
                                        Korekta
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setShowDeleteBatchModal(b.id)}
                                        className="p-1 rounded-md text-neutral-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 transition-colors"
                                        title="Usuń partię"
                                      >
                                        <Trash2 size={15} />
                                      </button>
                                    </div>
                                  </td>
                                )}
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

            </form>
          </div>

          {/* Footer */}
          <div className="p-6 border-t border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/50 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2 rounded-xl text-sm font-medium text-neutral-700 dark:text-neutral-300 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors"
            >
              {isReadOnly ? 'Zamknij' : 'Anuluj'}
            </button>
            {!isReadOnly && (
              <button
                type="submit"
                form="component-form"
                disabled={loading}
                className="px-6 py-2 rounded-xl text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 transition-colors flex items-center gap-2 disabled:opacity-70 shadow-lg shadow-primary-500/30"
              >
                {loading ? (
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <Save size={16} />
                )}
                {componentData ? 'Zapisz zmiany' : 'Dodaj komponent'}
              </button>
            )}
          </div>
          </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      
      <GlobalDeleteConfirmationModal
        isOpen={showDeleteModal !== null}
        onClose={() => setShowDeleteModal(null)}
        onConfirm={handleDeleteSerial}
        title="Usuwanie numeru seryjnego"
        itemName={showDeleteModal || "Wybrany numer seryjny"}
        entityType="component-serials"
        entityId={showDeleteModal}
      />

      <GlobalDeleteConfirmationModal
        isOpen={showDeleteBatchModal !== null}
        onClose={() => setShowDeleteBatchModal(null)}
        onConfirm={handleDeleteBatch}
        title="Usuwanie partii magazynowej"
        itemName={batches.find(b => b.id === showDeleteBatchModal)?.batch_number || "Wybrana partia"}
        entityType="component-batches"
        entityId={showDeleteBatchModal}
      />

      {/* Modal szybkiej korekty ilości w partii */}
      <AnimatePresence>
        {adjustModalBatch && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white dark:bg-neutral-800 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-neutral-200 dark:border-neutral-700 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-base font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Layers className="text-primary-600" size={18} />
                  Korekta ilości w partii
                </h4>
                <button
                  type="button"
                  onClick={() => setAdjustModalBatch(null)}
                  className="p-1 rounded-lg text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-3 bg-neutral-50 dark:bg-neutral-900/50 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs space-y-1">
                <div>Partia (LOT): <span className="font-mono font-bold text-neutral-800 dark:text-neutral-200">{adjustModalBatch.batch_number}</span></div>
                <div>Obecny stan w partii: <span className="font-semibold text-primary-600">{adjustModalBatch.quantity} {formData.unit_of_measure}</span></div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase mb-1.5">
                    Rodzaj operacji
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAdjustType('consume')}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                        adjustType === 'consume'
                          ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                          : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-700/50'
                      }`}
                    >
                      <Minus size={14} />
                      Odpisz zużycie (-)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdjustType('add')}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                        adjustType === 'add'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-700/50'
                      }`}
                    >
                      <Plus size={14} />
                      Dopisz sztuki (+)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase mb-1">
                    Ilość ({formData.unit_of_measure})
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={adjustAmount}
                    onChange={(e) => setAdjustAmount(e.target.value)}
                    placeholder="Wpisz ilość do korekty..."
                    className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-sm outline-none font-medium focus:ring-2 focus:ring-primary-500"
                    autoFocus
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustModalBatch(null)}
                  className="px-4 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg"
                >
                  Anuluj
                </button>
                <button
                  type="button"
                  onClick={handleAdjustBatch}
                  disabled={adjusting || !adjustAmount || Number(adjustAmount) <= 0}
                  className="px-4 py-2 text-xs font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors disabled:opacity-50 shadow-sm"
                >
                  {adjusting ? 'Zapisywanie...' : 'Zatwierdź korektę'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default ComponentModal;
