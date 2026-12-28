import React, { useState, useEffect } from 'react';
import { Search, Plus, Edit2, Trash2, Package, Calendar, Copy, Lock, Layers, Calculator, RefreshCw, ArrowRight, AlertCircle } from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import ProductModal from '../components/ProductModal';
import BOMTemplatesTab from '../components/BOMTemplatesTab';
import BOMDemandCalculatorTab from '../components/BOMDemandCalculatorTab';
import GlobalDeleteConfirmationModal from '../components/GlobalDeleteConfirmationModal';
import DocumentationStatusBadge from '../components/DocumentationStatusBadge';
import ProductStatusDropdown, { getStatusConfig } from '../components/ProductStatusDropdown';
import { useParams, useNavigate } from 'react-router-dom';
import useFeatureBadgeStore, { NEW_FEATURE_IDS } from '../store/featureBadgeStore';

const ProductsPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(null);
  const [isViewOnly, setIsViewOnly] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState('main');
  const [activeTab, setActiveTab] = useState('products'); // 'products', 'templates', 'calculator'
  const [calculatorTemplateId, setCalculatorTemplateId] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);
  const { hasPermission, user, isMaintenanceMode } = useAuthStore();
  const { isNew, markAsViewed } = useFeatureBadgeStore();
  const canWrite = hasPermission('products', 'write');
  const isLocked = isMaintenanceMode && !user?.is_admin;

  const fetchProducts = async () => {
    setLoading(true);
    try {
      const response = await api.get('/products');
      setProducts(response.data);
    } catch (error) {
      toast.error('Błąd pobierania produktów');
    } finally {
      setLoading(false);
    }
  };

  const handleDocStatusUpdate = (productId, newDocStatus) => {
    setProducts(prev => prev.map(p => p.id === productId ? { ...p, documentation_status: newDocStatus } : p));
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  useEffect(() => {
    if (id && products.length > 0) {
      const product = products.find(p => p.id === parseInt(id));
      if (product) {
        setSelectedProduct(product);
        setIsViewOnly(true); // default to view mode for notifications
        setModalInitialTab('main');
        setIsModalOpen(true);
      }
    }
  }, [id, products]);

  const handleAdd = () => {
    setSelectedProduct(null);
    setIsViewOnly(false);
    setModalInitialTab('main');
    setIsModalOpen(true);
  };

  const handleEdit = (e, product) => {
    e?.stopPropagation(); // Zapobiega kliknięciu wiersza
    setSelectedProduct(product);
    setIsViewOnly(false);
    setModalInitialTab('main');
    setIsModalOpen(true);
    setContextMenu(null);
  };

  const handleEditBOM = (e, product) => {
    e?.stopPropagation();
    setSelectedProduct(product);
    setIsViewOnly(false);
    setModalInitialTab('bom');
    setIsModalOpen(true);
    setContextMenu(null);
  };

  const handleContextMenu = (e, product) => {
    e.preventDefault();
    setContextMenu({
      mouseX: e.clientX - 2,
      mouseY: e.clientY - 4,
      product,
    });
  };

  const handleCloseContextMenu = () => {
    setContextMenu(null);
  };

  useEffect(() => {
    window.addEventListener('click', handleCloseContextMenu);
    return () => window.removeEventListener('click', handleCloseContextMenu);
  }, []);

  const handleView = (product) => {
    setSelectedProduct(product);
    setIsViewOnly(true);
    setModalInitialTab('main');
    setIsModalOpen(true);
  };

  const handleDelete = async () => {
    if (!showDeleteModal) return;
    const prodId = typeof showDeleteModal === 'object' ? showDeleteModal.id : showDeleteModal;
    if (!prodId) return;
    try {
      await api.delete(`/products/${prodId}`);
      toast.success('Produkt przeniesiony do kosza');
      fetchProducts();
    } catch (error) {
      toast.error('Błąd usuwania produktu');
    } finally {
      setShowDeleteModal(null);
    }
  };

  const filteredProducts = products.filter(p => {
    const term = search.toLowerCase();
    return (
      (p.name && p.name.toLowerCase().includes(term)) ||
      (p.serial_number && p.serial_number.toLowerCase().includes(term)) ||
      (p.order_number && p.order_number.toLowerCase().includes(term)) ||
      (p.city && p.city.toLowerCase().includes(term))
    );
  });

  const [statusConfirmation, setStatusConfirmation] = useState(null);

  const handleRequestStatusChange = (product, oldStatus, newStatus) => {
    setStatusConfirmation({ product, oldStatus, newStatus });
  };

  const handleConfirmStatusChange = async () => {
    if (!statusConfirmation) return;
    const { product, newStatus } = statusConfirmation;
    try {
      await api.put(`/products/${product.id}`, { status: newStatus });
      setProducts(prev => prev.map(p => p.id === product.id ? { ...p, status: newStatus } : p));
      toast.success(`Zaktualizowano status produktu na "${newStatus}"`);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd aktualizacji statusu');
    } finally {
      setStatusConfirmation(null);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mb-6 sm:mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold text-neutral-900 dark:text-white">Baza Urządzeń (Produkty)</h1>
        <p className="text-neutral-500 dark:text-neutral-400 mt-1 sm:mt-2 text-sm sm:text-base">Zarządzaj produkowanymi urządzeniami i ich strukturą</p>
      </div>

      <div className="flex border-b border-neutral-200 dark:border-neutral-700 mb-6 overflow-x-auto custom-scrollbar gap-2">
        <button
          onClick={() => setActiveTab('products')}
          className={`flex items-center gap-2 px-5 py-3 font-medium text-sm whitespace-nowrap transition-all border-b-2 ${
            activeTab === 'products'
              ? 'border-primary-500 text-primary-600 dark:text-primary-400 font-semibold'
              : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-300'
          }`}
        >
          <Package size={17} />
          Urządzenia (Produkty)
        </button>
        <button
          onClick={() => setActiveTab('templates')}
          className={`flex items-center gap-2 px-5 py-3 font-medium text-sm whitespace-nowrap transition-all border-b-2 ${
            activeTab === 'templates'
              ? 'border-primary-500 text-primary-600 dark:text-primary-400 font-semibold'
              : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-300'
          }`}
        >
          <Layers size={17} />
          Szablony BOM
        </button>
        <button
          onClick={() => {
            markAsViewed(NEW_FEATURE_IDS.TAB_MRP_CALCULATOR);
            setActiveTab('calculator');
          }}
          className={`flex items-center gap-2 px-5 py-3 font-medium text-sm whitespace-nowrap transition-all border-b-2 ${
            activeTab === 'calculator'
              ? 'border-primary-500 text-primary-600 dark:text-primary-400 font-semibold'
              : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-300'
          }`}
        >
          <Calculator size={17} />
          Kalkulator Zapotrzebowania (MRP)
          {isNew(NEW_FEATURE_IDS.TAB_MRP_CALCULATOR) && (
            <span className="text-[10px] font-bold uppercase tracking-wider bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300 px-2 py-0.5 rounded-full">
              Nowość
            </span>
          )}
        </button>
      </div>

      {activeTab === 'templates' && (
        <BOMTemplatesTab onOpenCalculator={(templateId) => {
          setCalculatorTemplateId(templateId);
          markAsViewed(NEW_FEATURE_IDS.TAB_MRP_CALCULATOR);
          setActiveTab('calculator');
        }} />
      )}

      {activeTab === 'calculator' && (
        <BOMDemandCalculatorTab initialTemplateId={calculatorTemplateId} />
      )}

      {activeTab === 'products' && (
        <>
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
            <div className="flex flex-wrap items-center gap-3">
              {canWrite && (
                <button
                  onClick={isLocked ? undefined : handleAdd}
                  disabled={isLocked}
                  title={isLocked ? "Tryb konserwacji: Zablokowane" : ""}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors shadow-sm ${isLocked ? 'bg-neutral-300 text-neutral-500 cursor-not-allowed dark:bg-neutral-800 dark:text-neutral-500' : 'bg-primary-600 hover:bg-primary-700 text-white'}`}
                >
                  {isLocked ? <Lock size={20} /> : <Plus size={20} />}
                  Nowy Produkt
                </button>
              )}

            </div>
          </div>

          <div className="bg-white dark:bg-neutral-800 rounded-xl shadow-sm border border-neutral-200 dark:border-neutral-700 overflow-hidden">
            <div className="p-4 border-b border-neutral-200 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-800/50">
              <div className="relative max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={20} />
                <input
                  type="text"
                  placeholder="Szukaj po nazwie, S/N, zleceniu, mieście..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-neutral-600 dark:text-neutral-400">
                <thead className="text-xs text-neutral-500 dark:text-neutral-400 uppercase bg-neutral-50 dark:bg-neutral-800/80 border-b border-neutral-200 dark:border-neutral-700">
                  <tr>
                    <th className="px-6 py-4 font-semibold">Urządzenie / SN</th>
                    <th className="px-6 py-4 font-semibold">Status</th>
                    <th className="px-6 py-4 font-semibold">Dokumentacja</th>
                    <th className="px-6 py-4 font-semibold">Daty</th>
                    <th className="px-6 py-4 font-semibold">Lokalizacja</th>
                    <th className="px-6 py-4 font-semibold">Zlecenie</th>
                    {canWrite && <th className="px-6 py-4 font-semibold text-right">Akcje</th>}
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan="7" className="px-6 py-8 text-center text-neutral-500">
                        <div className="flex items-center justify-center gap-2 animate-pulse">
                          <div className="w-5 h-5 border-2 border-primary-500 border-t-transparent rounded-full animate-spin"></div>
                          Ładowanie produktów...
                        </div>
                      </td>
                    </tr>
                  ) : filteredProducts.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="px-6 py-12 text-center">
                        <div className="flex flex-col items-center justify-center text-neutral-400">
                          <Package size={48} className="mb-2 opacity-20" />
                          <p>Brak produktów spełniających kryteria</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredProducts.map((p) => (
                      <tr 
                        key={p.id} 
                        onClick={() => handleView(p)}
                        onContextMenu={(e) => handleContextMenu(e, p)}
                        className="border-b border-neutral-100 dark:border-neutral-700/50 hover:bg-neutral-50 dark:hover:bg-neutral-700/50 transition-colors cursor-pointer group"
                      >
                        <td className="px-6 py-4">
                          <div className="font-semibold text-neutral-900 dark:text-neutral-100">{p.name}</div>
                          <div className="text-xs font-mono text-neutral-500 flex items-center gap-1 mt-1">
                            SN: <span className="bg-neutral-100 dark:bg-neutral-800 px-1 rounded">{p.serial_number || '---'}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                          <div className="mb-1">
                            <ProductStatusDropdown
                              product={p}
                              canEdit={canWrite && !isLocked}
                              onSelectStatus={handleRequestStatusChange}
                            />
                          </div>
                        </td>
                        <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                          <DocumentationStatusBadge 
                            type="product" 
                            item={p} 
                            canEdit={canWrite && !isLocked} 
                            onUpdate={(newDoc) => handleDocStatusUpdate(p.id, newDoc)} 
                          />
                        </td>
                        <td className="px-6 py-4">
                          {p.production_date && (
                            <div className="flex items-center gap-1 text-xs text-neutral-500 mb-1" title="Data produkcji">
                              <Calendar size={12} /> Prod: {p.production_date}
                            </div>
                          )}
                          {p.warranty_date && (
                            <div className="flex items-center gap-1 text-xs text-red-500" title="Gwarancja do">
                              <Calendar size={12} /> Gwar: {p.warranty_date}
                            </div>
                          )}
                          {!p.production_date && !p.warranty_date && <span className="text-xs text-neutral-400">-</span>}
                        </td>
                        <td className="px-6 py-4">
                          {p.city ? (
                            <>
                              <div className="font-medium text-neutral-800 dark:text-neutral-200">{p.city}</div>
                              <div className="text-xs text-neutral-500 max-w-[150px] truncate" title={p.address}>{p.address || '-'}</div>
                            </>
                          ) : (
                            <span className="text-neutral-400">-</span>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          {p.order_number ? (
                            <span className="px-2 py-1 bg-neutral-100 dark:bg-neutral-800 rounded text-xs font-medium border border-neutral-200 dark:border-neutral-700">
                              {p.order_number}
                            </span>
                          ) : <span className="text-neutral-400">-</span>}
                        </td>
                        {canWrite && (
                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={(e) => { if(!isLocked) handleEdit(e, p); }}
                                disabled={isLocked}
                                className={`p-2 rounded-lg transition-colors ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'text-neutral-400 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/20'}`}
                                title={isLocked ? "Zablokowane" : "Edytuj"}
                              >
                                {isLocked ? <Lock size={18} /> : <Edit2 size={18} />}
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if(!isLocked) setShowDeleteModal(p);
                                }}
                                disabled={isLocked}
                                className={`p-2 rounded-lg transition-colors ${isLocked ? 'text-red-300 cursor-not-allowed dark:text-red-900/30' : 'text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20'}`}
                                title={isLocked ? "Zablokowane" : "Usuń"}
                              >
                                {isLocked ? <Lock size={18} /> : <Trash2 size={18} />}
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {isModalOpen && (
        <ProductModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            if (id) {
              navigate('/products', { replace: true });
            }
          }}
          product={selectedProduct}
          onSuccess={fetchProducts}
          isReadOnly={isViewOnly || isLocked}
          initialTab={modalInitialTab}
        />
      )}

      {contextMenu !== null && (
        <div 
          className="fixed z-50 bg-white dark:bg-neutral-800 shadow-xl rounded-lg py-1 border border-neutral-200 dark:border-neutral-700 w-56 text-sm"
          style={{ top: contextMenu.mouseY, left: contextMenu.mouseX }}
          onClick={handleCloseContextMenu}
        >
          {canWrite && (
            <>
              <button
                className={`w-full text-left px-4 py-2 flex items-center gap-2 ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300'}`}
                onClick={(e) => { if (!isLocked) handleEdit(e, contextMenu.product); }}
                disabled={isLocked}
              >
                {isLocked ? <Lock size={16} /> : <Edit2 size={16} />} Edytuj produkt
              </button>
              <button
                className={`w-full text-left px-4 py-2 flex items-center gap-2 ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300'}`}
                onClick={(e) => { if (!isLocked) handleEditBOM(e, contextMenu.product); }}
                disabled={isLocked}
              >
                {isLocked ? <Lock size={16} /> : <Package size={16} />} Dodaj komponent
              </button>
            </>
          )}
          <button
            className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
            onClick={() => {
              navigator.clipboard.writeText(contextMenu.product.name);
              toast.success('Skopiowano nazwę produktu');
            }}
          >
            <Copy size={16} /> Kopiuj Nazwę
          </button>
          <button
            className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
            onClick={() => {
              const sn = contextMenu.product.serial_number || '-';
              navigator.clipboard.writeText(sn);
              toast.success('Skopiowano S/N');
            }}
          >
            <Copy size={16} /> Kopiuj S/N
          </button>
          {canWrite && (
            <>
              <div className="h-px bg-neutral-200 dark:bg-neutral-700 my-1"></div>
              <button
                className={`w-full text-left px-4 py-2 flex items-center gap-2 ${isLocked ? 'text-red-300 cursor-not-allowed dark:text-red-900/30' : 'hover:bg-red-50 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400'}`}
                onClick={() => {
                  if (!isLocked) {
                    setShowDeleteModal(contextMenu.product);
                    setContextMenu(null);
                  }
                }}
                disabled={isLocked}
              >
                {isLocked ? <Lock size={16} /> : <Trash2 size={16} />} Usuń
              </button>
            </>
          )}
        </div>
      )}

      <GlobalDeleteConfirmationModal
        isOpen={showDeleteModal !== null}
        onClose={() => setShowDeleteModal(null)}
        onConfirm={handleDelete}
        title="Usuwanie produktu"
        itemName={(typeof showDeleteModal === 'object' ? showDeleteModal?.name : products.find(p => p.id === showDeleteModal)?.name) || "Wybrany produkt"}
        entityType="products"
        entityId={typeof showDeleteModal === 'object' ? showDeleteModal?.id : showDeleteModal}
      />

      {/* Modal potwierdzenia zmiany statusu urządzenia */}
      {statusConfirmation && (
        <div 
          className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => setStatusConfirmation(null)}
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden p-6 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <AlertCircle size={22} />
              </div>
              <div>
                <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                  Potwierdź zmianę statusu
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Operacja natychmiast zaktualizuje stan produktu
                </p>
              </div>
            </div>

            <div className="bg-neutral-50 dark:bg-neutral-800/60 rounded-xl p-3.5 border border-neutral-200 dark:border-neutral-700/80 mb-4 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">Urządzenie:</div>
              <div className="font-semibold text-neutral-900 dark:text-neutral-100 text-sm">
                {statusConfirmation.product.name}
              </div>
              <div className="flex items-center gap-3 text-xs font-mono text-neutral-500">
                <span>SN: <span className="bg-neutral-200/80 dark:bg-neutral-700 px-1.5 py-0.5 rounded text-neutral-800 dark:text-neutral-200">{statusConfirmation.product.serial_number || '---'}</span></span>
                {statusConfirmation.product.order_number && (
                  <span>Zlecenie: <span className="bg-neutral-200/80 dark:bg-neutral-700 px-1.5 py-0.5 rounded text-neutral-800 dark:text-neutral-200">{statusConfirmation.product.order_number}</span></span>
                )}
              </div>
            </div>

            <div className="flex items-center justify-center gap-3 py-3 px-4 bg-neutral-100/70 dark:bg-neutral-800/40 rounded-xl border border-neutral-200/60 dark:border-neutral-700/60 mb-5">
              {(() => {
                const oldCfg = getStatusConfig(statusConfirmation.oldStatus);
                const newCfg = getStatusConfig(statusConfirmation.newStatus);
                return (
                  <>
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${oldCfg.bg} ${oldCfg.color} ${oldCfg.border}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${oldCfg.dot}`} />
                      {oldCfg.label}
                    </span>
                    <ArrowRight size={16} className="text-neutral-400 shrink-0" />
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${newCfg.bg} ${newCfg.color} ${newCfg.border}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${newCfg.dot}`} />
                      {newCfg.label}
                    </span>
                  </>
                );
              })()}
            </div>

            <p className="text-xs text-neutral-600 dark:text-neutral-400 mb-5 text-center">
              Czy na pewno chcesz zmienić status na <strong className="text-neutral-900 dark:text-white">&quot;{statusConfirmation.newStatus}&quot;</strong>?
            </p>

            <div className="flex justify-end items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStatusConfirmation(null)}
                className="px-4 py-2 text-xs font-medium rounded-xl border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                Anuluj
              </button>
              <button
                type="button"
                onClick={handleConfirmStatusChange}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-primary-600 hover:bg-primary-700 text-white transition-colors shadow-sm cursor-pointer"
              >
                Potwierdź zmianę
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProductsPage;
