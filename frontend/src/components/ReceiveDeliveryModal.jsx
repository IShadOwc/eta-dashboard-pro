import React, { useState, useEffect } from 'react';

import useAuthStore from '../store/authStore';
import { motion, AnimatePresence } from 'framer-motion';
import { X, CheckCircle, Package } from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';

const ReceiveDeliveryModal = ({ isOpen, onClose, delivery, onSuccess }) => {
  const [loading, setLoading] = useState(false);
  const [serialInputs, setSerialInputs] = useState({}); 
  // np. { 'deliveryItemId_1': ['SN1', 'SN2'], 'deliveryItemId_2': ['SN3'] }

  const hasSerializedItems = delivery?.items?.some(item => item.component?.is_serialized) || false;

  useEffect(() => {
    if (isOpen && delivery) {
      // Inicjalizuj puste pola na numery seryjne dla serializowanych komponentów
      const initials = {};
      delivery.items.forEach(item => {
        if (item.component?.is_serialized) {
          initials[item.id] = Array(item.quantity).fill('');
        }
      });
      setSerialInputs(initials);
    }
  }, [isOpen, delivery]);

  const handleSerialChange = (itemId, index, value) => {
    setSerialInputs(prev => {
      const newArr = [...prev[itemId]];
      newArr[index] = value;
      return { ...prev, [itemId]: newArr };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    // Walidacja czy wszystkie wymagane numery seryjne zostały podane i czy nie są puste
    const itemsWithSerials = [];
    
    for (const item of delivery.items) {
      if (item.component?.is_serialized) {
        const serials = serialInputs[item.id] || [];
        const hasEmpty = serials.some(s => s.trim() === '');
        if (hasEmpty || serials.length !== item.quantity) {
          toast.error(`Wypełnij wszystkie numery seryjne dla ${item.component.name}!`);
          return;
        }
        
        // Sprawdź duplikaty w ramach jednego komponentu
        const uniqueSerials = new Set(serials.map(s => s.trim()));
        if (uniqueSerials.size !== serials.length) {
          toast.error(`Wykryto zduplikowane numery seryjne dla ${item.component.name}!`);
          return;
        }

        itemsWithSerials.push({
          deliveryItemId: item.id,
          serial_numbers: serials.map(s => s.trim())
        });
      }
    }

    setLoading(true);
    try {
      await api.post(`/deliveries/${delivery.id}/receive`, { itemsWithSerials });
      toast.success('Dostawa przyjęta pomyślnie!');
      onSuccess();
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd przyjmowania dostawy');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <AnimatePresence>
        {(isOpen && delivery) && (
          <motion.div 
            key="receive-delivery-modal-backdrop"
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
              className="bg-white dark:bg-neutral-800 rounded-2xl shadow-xl w-full max-w-2xl my-8 flex flex-col"
            >
          <div className="flex items-center justify-between p-6 border-b border-neutral-200 dark:border-neutral-700">
            <h2 className="text-xl font-bold text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
              <Package className="text-primary-500" />
              Przyjmowanie Dostawy
            </h2>
            <button onClick={onClose} className="p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg">
              <X size={20} />
            </button>
          </div>

          <div className="p-6 flex-1 overflow-y-auto max-h-[70vh]">
            <div className="mb-6 bg-neutral-50 dark:bg-neutral-900/50 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700">
              <div className="text-sm text-neutral-500 dark:text-neutral-400">Data z harmonogramu:</div>
              <div className="font-bold text-neutral-900 dark:text-neutral-100 mb-2">
                {new Date(delivery.expected_date).toLocaleDateString()}
              </div>
              <div className="text-sm text-neutral-500 dark:text-neutral-400">Dostawca:</div>
              <div className="font-medium text-neutral-800 dark:text-neutral-200">
                {delivery.supplier_name || 'Brak wpisanego dostawcy'}
              </div>
            </div>

            <form id="receive-form" onSubmit={handleSubmit} className="space-y-6">
              
              {!hasSerializedItems && (
                <div className="bg-green-50 dark:bg-green-900/20 text-green-800 dark:text-green-400 p-4 rounded-xl text-sm font-medium">
                  Ta dostawa zawiera wyłącznie komponenty masowe. Ich stany magazynowe zostaną zaktualizowane automatycznie (np. kable).
                </div>
              )}

              {delivery.items.map((item, index) => {
                const isSerialized = item.component?.is_serialized;
                
                return (
                  <div key={`rec-item-${item.id}-${index}`} className="border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden">
                    <div className="bg-neutral-50 dark:bg-neutral-800 p-3 flex items-center justify-between">
                      <div className="font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                        {item.component?.name} 
                        {isSerialized && <span className="text-[10px] bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full uppercase">Serializowany</span>}
                      </div>
                      <div className="text-sm font-medium bg-white dark:bg-neutral-700 px-3 py-1 rounded-lg border border-neutral-200 dark:border-neutral-600">
                        {item.quantity} {item.component?.unit_of_measure}
                      </div>
                    </div>
                    
                    {isSerialized && (
                      <div className="p-4 bg-white dark:bg-neutral-900/50">
                        <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4">
                          Podaj {item.quantity} kodów seryjnych dla tych urządzeń (zeskanuj z naklejek lub wpisz ręcznie):
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {serialInputs[item.id]?.map((serialVal, sIndex) => (
                            <div key={`serial-${item.id}-${sIndex}`} className="flex items-center gap-2">
                              <span className="text-xs font-bold text-neutral-400 w-6 text-right">#{sIndex + 1}</span>
                              <input
                                type="text"
                                required
                                placeholder="Wpisz lub zeskanuj S/N..."
                                value={serialVal}
                                onChange={(e) => handleSerialChange(item.id, sIndex, e.target.value)}
                                className="flex-1 px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 font-mono"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </form>
          </div>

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
              form="receive-form"
              disabled={loading}
              className="px-6 py-2 rounded-xl text-sm font-medium text-white bg-green-600 hover:bg-green-700 flex items-center gap-2 shadow-lg shadow-green-500/30 transition-all"
            >
              {loading ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <CheckCircle size={16} />}
              Zatwierdź Przyjęcie
            </button>
          </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default ReceiveDeliveryModal;
