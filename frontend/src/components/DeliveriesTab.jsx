import React, { useState, useEffect } from 'react';
import { Plus, Search, Truck, Calendar, CheckCircle, Clock, Trash2, Lock } from 'lucide-react';
import { motion } from 'framer-motion';
import api from '../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import DeliveryModal from '../components/DeliveryModal';
import ReceiveDeliveryModal from '../components/ReceiveDeliveryModal';
import GlobalDeleteConfirmationModal from '../components/GlobalDeleteConfirmationModal';

const DeliveriesTab = ({ onStockChange }) => {
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  
  const [isDeliveryModalOpen, setIsDeliveryModalOpen] = useState(false);
  
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [selectedDeliveryToReceive, setSelectedDeliveryToReceive] = useState(null);
  
  const [showDeleteModal, setShowDeleteModal] = useState(null);

  const { hasPermission, user, isMaintenanceMode } = useAuthStore();
  const canWrite = hasPermission('deliveries', 'write');
  const isLocked = isMaintenanceMode && !user?.is_admin;

  useEffect(() => {
    fetchDeliveries();
  }, []);

  const fetchDeliveries = async () => {
    setLoading(true);
    try {
      const response = await api.get('/deliveries');
      setDeliveries(response.data);
    } catch (error) {
      toast.error('Błąd podczas pobierania dostaw');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenReceiveModal = (delivery) => {
    setSelectedDeliveryToReceive(delivery);
    setIsReceiveModalOpen(true);
  };

  const handleDelete = async () => {
    if (!showDeleteModal) return;
    try {
      await api.delete(`/deliveries/${showDeleteModal.id}`);
      toast.success('Dostawa została pomyślnie usunięta');
      fetchDeliveries();
      onStockChange?.();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd usuwania dostawy');
    } finally {
      setShowDeleteModal(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-lg font-bold text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
            Zarządzanie harmonogramem dostaw
          </h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">Dodawaj nowe i przyjmuj oczekujące dostawy na magazyn</p>
        </div>
        {canWrite && (
          <button
            onClick={() => { if(!isLocked) setIsDeliveryModalOpen(true) }}
            disabled={isLocked}
            title={isLocked ? "Zablokowane" : "Zaplanuj Dostawę"}
            className={`px-4 py-2 rounded-xl flex items-center gap-2 transition-all ${isLocked ? 'bg-neutral-300 text-neutral-500 cursor-not-allowed dark:bg-neutral-800 dark:text-neutral-500' : 'bg-primary-600 hover:bg-primary-700 text-white shadow-lg shadow-primary-500/30'}`}
          >
            {isLocked ? <Lock size={20} /> : <Plus size={20} />}
            <span>Zaplanuj Dostawę</span>
          </button>
        )}
      </div>

      <div className="bg-white dark:bg-neutral-800 rounded-2xl shadow-sm border border-neutral-200 dark:border-neutral-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-neutral-50 dark:bg-neutral-900/50 border-b border-neutral-200 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400 text-sm">
                <th className="p-4 font-medium rounded-tl-xl">Data / Dostawca</th>
                <th className="p-4 font-medium">Zawartość</th>
                <th className="p-4 font-medium">Status</th>
                {canWrite && <th className="p-4 font-medium text-right rounded-tr-xl">Akcje</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
              {loading ? (
                <tr>
                  <td colSpan="4" className="p-8 text-center text-neutral-500">
                    <div className="flex items-center justify-center gap-3">
                      <div className="w-5 h-5 border-2 border-primary-500 border-t-transparent rounded-full animate-spin"></div>
                      Ładowanie dostaw...
                    </div>
                  </td>
                </tr>
              ) : deliveries.length === 0 ? (
                <tr>
                  <td colSpan="4" className="p-8 text-center text-neutral-500">
                    Brak zaplanowanych dostaw.
                  </td>
                </tr>
              ) : (
                deliveries.map((delivery, index) => (
                  <motion.tr 
                    key={`delivery-${delivery.id}-${index}`}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
                  >
                    <td className="p-4">
                      <div className="flex flex-col gap-1">
                        <div className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                          <Calendar size={14} className="text-neutral-400" />
                          {new Date(delivery.expected_date).toLocaleDateString()}
                        </div>
                        <div className="text-sm text-neutral-500">
                          {delivery.supplier_name || 'Brak nazwy dostawcy'}
                        </div>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex flex-col gap-1">
                        {delivery.items?.map((item, iIndex) => (
                          <div key={`del-item-${item.id}-${iIndex}`} className="text-sm text-neutral-700 dark:text-neutral-300 flex items-center justify-between max-w-xs">
                            <span className="truncate">{item.component?.name}</span>
                            <span className="font-bold bg-neutral-100 dark:bg-neutral-700 px-2 rounded-full text-xs ml-2">
                              {item.quantity} {item.component?.unit_of_measure}
                            </span>
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="p-4">
                      {delivery.status === 'Przyjęta' ? (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400">
                          <CheckCircle size={14} /> Przyjęta
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400">
                          <Clock size={14} /> Oczekująca
                        </div>
                      )}
                    </td>
                    {canWrite && (
                      <td className="p-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {delivery.status !== 'Przyjęta' && (
                            <button
                              onClick={() => { if(!isLocked) handleOpenReceiveModal(delivery) }}
                              disabled={isLocked}
                              title={isLocked ? "Zablokowane" : ""}
                              className={`text-xs font-bold px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1 ${isLocked ? 'bg-neutral-200 text-neutral-400 cursor-not-allowed dark:bg-neutral-800' : 'bg-primary-50 dark:bg-primary-900/20 text-primary-600 dark:text-primary-400 hover:bg-primary-100 dark:hover:bg-primary-900/40'}`}
                            >
                              {isLocked ? <Lock size={14} /> : null}Przyjmij na stan
                            </button>
                          )}
                          <button
                            onClick={() => { if(!isLocked) setShowDeleteModal(delivery) }}
                            disabled={isLocked}
                            className={`text-xs font-medium px-2.5 py-1.5 rounded-lg transition-colors inline-flex items-center gap-1.5 ${isLocked ? 'text-neutral-300 cursor-not-allowed dark:text-neutral-600' : 'text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20'}`}
                            title={isLocked ? "Zablokowane" : "Usuń dostawę"}
                          >
                            {isLocked ? <Lock size={14} /> : <Trash2 size={14} />}
                            <span>Usuń</span>
                          </button>
                        </div>
                      </td>
                    )}
                  </motion.tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isDeliveryModalOpen && (
        <DeliveryModal
          isOpen={isDeliveryModalOpen}
          onClose={() => setIsDeliveryModalOpen(false)}
          onSuccess={() => {
            fetchDeliveries();
            onStockChange?.();
          }}
        />
      )}

      {isReceiveModalOpen && selectedDeliveryToReceive && (
        <ReceiveDeliveryModal
          isOpen={isReceiveModalOpen}
          onClose={() => setIsReceiveModalOpen(false)}
          delivery={selectedDeliveryToReceive}
          onSuccess={() => {
            fetchDeliveries();
            onStockChange?.();
          }}
        />
      )}

      <GlobalDeleteConfirmationModal
        isOpen={showDeleteModal !== null}
        onClose={() => setShowDeleteModal(null)}
        onConfirm={handleDelete}
        title="Usuwanie dostawy"
        itemName={showDeleteModal ? `Dostawa: ${showDeleteModal.supplier_name || 'bez nazwy'}, ${new Date(showDeleteModal.expected_date).toLocaleDateString()}` : "Wybrana dostawa"}
        entityType="deliveries"
        entityId={showDeleteModal?.id}
      />
    </div>
  );
};

export default DeliveriesTab;
