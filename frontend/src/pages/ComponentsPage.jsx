import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search, Box, Settings, Edit, Trash2, Hash, Truck, HardDrive, Lock } from 'lucide-react';
import { motion } from 'framer-motion';
import api from '../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import ComponentModal from '../components/ComponentModal';
import DeliveriesTab from '../components/DeliveriesTab';
import CabinetsTab from '../components/CabinetsTab';
import GlobalDeleteConfirmationModal from '../components/GlobalDeleteConfirmationModal';

const ComponentsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [components, setComponents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState('components');
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [selectedComponent, setSelectedComponent] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);
  
  const { hasPermission, user, isMaintenanceMode } = useAuthStore();
  const canWrite = hasPermission('components', 'write');
  const isLocked = isMaintenanceMode && !user?.is_admin;

  useEffect(() => {
    if (activeTab === 'components') {
      fetchComponents();
    }
  }, [activeTab]);

  const fetchComponents = async () => {
    setLoading(true);
    try {
      const response = await api.get('/components');
      setComponents(response.data);
    } catch (error) {
      toast.error('Błąd podczas pobierania komponentów');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const componentId = searchParams.get('componentId');
    if (componentId && components.length > 0) {
      setActiveTab('components');
      const comp = components.find(c => String(c.id) === componentId);
      if (comp) {
        setSelectedComponent(comp);
        setIsReadOnly(true);
        setIsModalOpen(true);
      }
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('componentId');
      setSearchParams(newParams, { replace: true });
    }
  }, [searchParams, components, setSearchParams]);

  useEffect(() => {
    const deliveryId = searchParams.get('deliveryId');
    if (deliveryId) {
      setActiveTab('deliveries');
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('deliveryId');
      setSearchParams(newParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const cabinetSearch = searchParams.get('cabinetSearch');
    if (cabinetSearch) {
      setActiveTab('cabinets');
      // Nie usuwamy z URL tutaj, bo robi to sam komponent CabinetsTab po zamontowaniu!
    }
  }, [searchParams]);

  const handleOpenModal = (component = null, readOnly = false) => {
    setSelectedComponent(component);
    setIsReadOnly(readOnly);
    setIsModalOpen(true);
    setContextMenu(null);
  };

  const handleContextMenu = (e, component) => {
    e.preventDefault();
    setContextMenu({ mouseX: e.clientX, mouseY: e.clientY, component });
  };

  const handleCloseContextMenu = () => {
    setContextMenu(null);
  };

  const handleDelete = async () => {
    if (!showDeleteModal) return;
    try {
      await api.delete(`/components/${showDeleteModal.id}`);
      toast.success('Komponent został usunięty');
      fetchComponents();
    } catch (error) {
      toast.error('Błąd podczas usuwania komponentu');
    } finally {
      setShowDeleteModal(null);
    }
  };

  const filteredComponents = components.filter(c => 
    c.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    c.index_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (c.manufacturer_code && c.manufacturer_code.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
            <Settings className="text-primary-500" /> Katalog Komponentów
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 mt-1">Zarządzaj częściami, zapasami i BOM</p>
        </div>
      </div>

      <div className="flex border-b border-neutral-200 dark:border-neutral-700 mb-6">
        <button
          onClick={() => setActiveTab('components')}
          className={`flex items-center gap-2 px-6 py-3 font-medium text-sm transition-colors relative ${
            activeTab === 'components' 
              ? 'text-primary-600 dark:text-primary-400' 
              : 'text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200'
          }`}
        >
          <HardDrive size={18} /> Katalog
          {activeTab === 'components' && (
            <motion.div layoutId="componentsTab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary-600 dark:bg-primary-400" />
          )}
        </button>
        <button
          onClick={() => setActiveTab('deliveries')}
          className={`flex items-center gap-2 px-6 py-3 font-medium text-sm transition-colors relative ${
            activeTab === 'deliveries' 
              ? 'text-primary-600 dark:text-primary-400' 
              : 'text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200'
          }`}
        >
          <Truck size={18} /> Dostawy
          {activeTab === 'deliveries' && (
            <motion.div layoutId="componentsTab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary-600 dark:bg-primary-400" />
          )}
        </button>
        <button
          onClick={() => setActiveTab('cabinets')}
          className={`flex items-center gap-2 px-6 py-3 font-medium text-sm transition-colors relative ${
            activeTab === 'cabinets' 
              ? 'text-primary-600 dark:text-primary-400' 
              : 'text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200'
          }`}
        >
          <Box size={18} /> Szafki
          {activeTab === 'cabinets' && (
            <motion.div layoutId="componentsTab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary-600 dark:bg-primary-400" />
          )}
        </button>
      </div>

      {activeTab === 'components' ? (
        <>
          <div className="bg-white dark:bg-neutral-800 p-4 rounded-2xl shadow-sm border border-neutral-200 dark:border-neutral-700 mb-6 flex flex-col sm:flex-row justify-between gap-4">
            <div className="relative w-full sm:max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={20} />
              <input
                type="text"
                placeholder="Szukaj po nazwie, indeksie, kodzie..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-neutral-100 dark:bg-neutral-900 border-none rounded-xl focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100 outline-none transition-shadow"
              />
            </div>
            {canWrite && (
              <button
                onClick={isLocked ? undefined : () => handleOpenModal()}
                disabled={isLocked}
                title={isLocked ? "Tryb konserwacji: Zablokowane" : ""}
                className={`px-4 py-2 rounded-xl flex items-center justify-center gap-2 transition-all shadow-sm ${isLocked ? 'bg-neutral-300 text-neutral-500 cursor-not-allowed dark:bg-neutral-800 dark:text-neutral-500' : 'bg-primary-600 hover:bg-primary-700 text-white shadow-primary-500/30'}`}
              >
                {isLocked ? <Lock size={20} /> : <Plus size={20} />}
                <span className="whitespace-nowrap">Nowy Komponent</span>
              </button>
            )}
          </div>

      <div className="bg-white dark:bg-neutral-800 rounded-2xl shadow-sm border border-neutral-200 dark:border-neutral-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-neutral-50 dark:bg-neutral-900/50 border-b border-neutral-200 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400 text-sm">
                <th className="p-4 font-medium rounded-tl-xl">Indeks</th>
                <th className="p-4 font-medium">Nazwa</th>
                <th className="p-4 font-medium">Kategoria</th>
                <th className="p-4 font-medium">Stan magazynowy</th>
                {canWrite && <th className="p-4 font-medium text-right rounded-tr-xl">Akcje</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
              {loading ? (
                <tr>
                  <td colSpan="6" className="p-8 text-center text-neutral-500">
                    <div className="flex items-center justify-center gap-3">
                      <div className="w-5 h-5 border-2 border-primary-500 border-t-transparent rounded-full animate-spin"></div>
                      Ładowanie komponentów...
                    </div>
                  </td>
                </tr>
              ) : filteredComponents.length === 0 ? (
                <tr>
                  <td colSpan="5" className="p-8 text-center text-neutral-500">
                    Brak komponentów do wyświetlenia.
                  </td>
                </tr>
              ) : (
                filteredComponents.map((component, index) => {
                  const isLowStock = component.current_stock < component.min_stock;
                  
                  return (
                    <motion.tr 
                      key={`comp-${component.id}-${index}`}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      onClick={() => handleOpenModal(component, true)}
                      onContextMenu={(e) => handleContextMenu(e, component)}
                      className="hover:bg-neutral-50 dark:hover:bg-neutral-700/50 transition-colors cursor-pointer"
                    >
                      <td className="p-4 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                        {component.index_code}
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{component.name}</span>
                          {component.is_serialized && (
                            <div className="flex items-center gap-1 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider" title="Ten komponent posiada numery seryjne">
                              <Hash size={12} />
                              S/N
                            </div>
                          )}
                        </div>
                        {component.manufacturer_code && (
                          <div className="text-xs text-neutral-500 mt-1 font-mono">PN: {component.manufacturer_code}</div>
                        )}
                      </td>
                      <td className="p-4 text-sm font-medium text-neutral-600 dark:text-neutral-400">
                        {component.category || '-'}
                      </td>
                      <td className="p-4">
                        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
                          isLowStock 
                            ? 'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400' 
                            : 'bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400'
                        }`}>
                          <Box size={14} />
                          {component.current_stock} / {component.min_stock} {component.unit_of_measure}
                        </div>
                      </td>
                      {canWrite && (
                        <td className="p-4" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={(e) => { if(!isLocked) handleOpenModal(component, false); }}
                              disabled={isLocked}
                              className={`p-2 rounded-lg transition-colors ${isLocked ? 'text-neutral-300 cursor-not-allowed dark:text-neutral-600' : 'text-neutral-400 hover:text-primary-500 hover:bg-primary-50 dark:hover:bg-primary-900/20'}`}
                              title={isLocked ? "Zablokowane" : "Edytuj"}
                            >
                              {isLocked ? <Lock size={18} /> : <Edit size={18} />}
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); if(!isLocked) setShowDeleteModal(component); }}
                              disabled={isLocked}
                              className={`p-1.5 rounded transition-colors ${isLocked ? 'text-neutral-300 cursor-not-allowed dark:text-neutral-600' : 'text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30'}`}
                              title={isLocked ? "Zablokowane" : "Usuń"}
                            >
                              {isLocked ? <Lock size={18} /> : <Trash2 size={18} />}
                            </button>
                          </div>
                        </td>
                      )}
                    </motion.tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

          <ComponentModal
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            componentData={selectedComponent}
            onSuccess={fetchComponents}
            isReadOnly={isReadOnly}
          />
        </>
      ) : activeTab === 'deliveries' ? (
        <DeliveriesTab onStockChange={fetchComponents} />
      ) : (
        <CabinetsTab components={components} canWrite={canWrite} isLocked={isLocked} />
      )}

      <GlobalDeleteConfirmationModal
        isOpen={showDeleteModal !== null}
        onClose={() => setShowDeleteModal(null)}
        onConfirm={handleDelete}
        title="Usuwanie komponentu"
        itemName={showDeleteModal?.name || "Wybrany komponent"}
        entityType="components"
        entityId={showDeleteModal?.id}
      />

      {contextMenu !== null && (
        <div 
          className="fixed z-[100] bg-white dark:bg-neutral-800 shadow-xl rounded-lg py-1 border border-neutral-200 dark:border-neutral-700 w-48 text-sm"
          style={{ top: contextMenu.mouseY, left: contextMenu.mouseX }}
          onClick={handleCloseContextMenu}
        >
          {canWrite && (
            <button
              className={`w-full text-left px-4 py-2 flex items-center gap-2 ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300'}`}
              onClick={() => { if (!isLocked) handleOpenModal(contextMenu.component, false); }}
              disabled={isLocked}
            >
              {isLocked ? <Lock size={16} /> : <Edit size={16} />} Edytuj
            </button>
          )}
          {canWrite && (
            <>
              <div className="h-px bg-neutral-200 dark:bg-neutral-700 my-1"></div>
              <button
                className={`w-full text-left px-4 py-2 flex items-center gap-2 ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'hover:bg-red-50 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400'}`}
                onClick={() => { if (!isLocked) setShowDeleteModal(contextMenu.component); }}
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

export default ComponentsPage;
