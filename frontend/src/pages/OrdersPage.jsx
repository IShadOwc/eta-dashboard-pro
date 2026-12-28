import React, { useState, useEffect, useMemo } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { 
  Search, Plus, Edit2, Trash2, ShoppingCart, Copy, Printer, FileText, Lock, 
  LayoutList, Columns, ArrowRight, AlertCircle, Filter, RotateCcw, 
  SlidersHorizontal, Calendar, ChevronDown, ChevronUp, Package, Users, 
  CheckCircle2, XCircle, X, Clock, Check
} from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import OrderModal from '../components/OrderModal';
import GlobalDeleteConfirmationModal from '../components/GlobalDeleteConfirmationModal';
import OrderKanban from '../components/OrderKanban';
import DocumentationStatusBadge from '../components/DocumentationStatusBadge';
import OrderStatusDropdown, { getOrderStatusConfig, ORDER_STATUSES } from '../components/OrderStatusDropdown';

const OrdersPage = () => {
  const [orders, setOrders] = useState([]);
  const [clientsList, setClientsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState('list'); // 'list' or 'kanban'
  
  // Basic search & filter states
  const [search, setSearch] = useState('');
  const [clientFilter, setClientFilter] = useState('all');
  const [clientRoleFilter, setClientRoleFilter] = useState('both'); // 'both' | 'client' | 'recipient'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'closed' | specific status
  
  // Advanced filter states
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [productPresenceFilter, setProductPresenceFilter] = useState('all'); // 'all' | 'with' | 'without'
  const [productNameFilter, setProductNameFilter] = useState('all');
  const [productSearch, setProductSearch] = useState('');
  const [dateType, setDateType] = useState('order_date'); // 'order_date' | 'reception_date' | 'warranty_date' | 'created_at'
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [docFilter, setDocFilter] = useState('all'); // 'all' | 'complete' | 'incomplete'

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(null);
  const [isViewMode, setIsViewMode] = useState(false);
  const [contextMenu, setContextMenu] = useState(null);
  
  const { isMaintenanceMode, user } = useAuthStore();
  const isLocked = isMaintenanceMode && !user?.is_admin;
  
  const location = useLocation();
  const navigate = useNavigate();
  const { id: routeOrderId } = useParams();
  const [searchParams] = useSearchParams();
  const queryOrderId = searchParams.get('openOrderId');

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const response = await api.get('/orders');
      setOrders(response.data || []);
    } catch (error) {
      toast.error('Błąd pobierania zamówień');
    } finally {
      setLoading(false);
    }
  };

  const fetchClients = async () => {
    try {
      const response = await api.get('/clients');
      setClientsList(response.data || []);
    } catch {
      // Ignorujemy błąd, fallback z zamówień
    }
  };

  useEffect(() => {
    fetchOrders();
    fetchClients();
  }, []);

  useEffect(() => {
    const rawId = routeOrderId || queryOrderId || location.state?.openOrderId;
    if (!rawId) return;

    const targetId = parseInt(rawId, 10);
    if (isNaN(targetId)) return;

    if (orders.length > 0) {
      const orderToOpen = orders.find(o => o.id === targetId);
      if (orderToOpen) {
        handleView(orderToOpen);
        if (location.state?.openOrderId) {
          navigate(location.pathname, { replace: true, state: {} });
        }
      } else {
        // Fallback: pobranie bezpośrednio z API jeśli brak w lokalnej liście
        api.get(`/orders/${targetId}`).then(res => {
          if (res.data) {
            handleView(res.data);
          }
        }).catch(() => {
          toast.error(`Nie znaleziono zamówienia o ID: ${targetId}`);
        });
      }
    }
  }, [routeOrderId, queryOrderId, location.state, orders]);

  // Unique clients for filter dropdown
  const availableClients = useMemo(() => {
    const map = new Map();
    clientsList.forEach(c => {
      if (c?.id && c?.name) map.set(c.id, c.name);
    });
    orders.forEach(o => {
      if (o.client?.id && o.client?.name) map.set(o.client.id, o.client.name);
      if (o.recipient?.id && o.recipient?.name) map.set(o.recipient.id, o.recipient.name);
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  }, [clientsList, orders]);

  // Unique product names for filter dropdown
  const availableProductNames = useMemo(() => {
    const set = new Set();
    orders.forEach(o => {
      if (Array.isArray(o.products)) {
        o.products.forEach(p => {
          if (p?.name && p.name.trim()) {
            set.add(p.name.trim());
          }
        });
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pl'));
  }, [orders]);

  // Summary statistics for KPI cards
  const stats = useMemo(() => {
    const total = orders.length;
    const active = orders.filter(o => !['Zakończony', 'Anulowany'].includes(o.status)).length;
    const withProducts = orders.filter(o => Array.isArray(o.products) && o.products.length > 0).length;
    const completed = orders.filter(o => o.status === 'Zakończony').length;
    return { total, active, withProducts, completed };
  }, [orders]);

  // Count active filters
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (search.trim()) count++;
    if (clientFilter !== 'all') count++;
    if (statusFilter !== 'all') count++;
    if (productPresenceFilter !== 'all') count++;
    if (productNameFilter !== 'all') count++;
    if (productSearch.trim()) count++;
    if (dateFrom || dateTo) count++;
    if (docFilter !== 'all') count++;
    return count;
  }, [search, clientFilter, statusFilter, productPresenceFilter, productNameFilter, productSearch, dateFrom, dateTo, docFilter]);

  const extraFiltersCount = useMemo(() => {
    let count = 0;
    if (productPresenceFilter !== 'all') count++;
    if (productNameFilter !== 'all') count++;
    if (productSearch.trim()) count++;
    if (dateFrom || dateTo) count++;
    if (docFilter !== 'all') count++;
    if (clientRoleFilter !== 'both') count++;
    return count;
  }, [productPresenceFilter, productNameFilter, productSearch, dateFrom, dateTo, docFilter, clientRoleFilter]);

  const resetFilters = () => {
    setSearch('');
    setClientFilter('all');
    setClientRoleFilter('both');
    setStatusFilter('all');
    setProductPresenceFilter('all');
    setProductNameFilter('all');
    setProductSearch('');
    setDateFrom('');
    setDateTo('');
    setDocFilter('all');
  };

  const setDatePreset = (preset) => {
    const now = new Date();
    if (preset === 'last30') {
      const past = new Date();
      past.setDate(now.getDate() - 30);
      setDateFrom(past.toISOString().slice(0, 10));
      setDateTo(now.toISOString().slice(0, 10));
    } else if (preset === 'thisMonth') {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      setDateFrom(firstDay.toISOString().slice(0, 10));
      setDateTo(lastDay.toISOString().slice(0, 10));
    } else if (preset === 'thisYear') {
      const firstDay = new Date(now.getFullYear(), 0, 1);
      const lastDay = new Date(now.getFullYear(), 11, 31);
      setDateFrom(firstDay.toISOString().slice(0, 10));
      setDateTo(lastDay.toISOString().slice(0, 10));
    } else if (preset === 'clear') {
      setDateFrom('');
      setDateTo('');
    }
  };

  const [statusConfirmation, setStatusConfirmation] = useState(null);

  const handleRequestStatusChange = (order, oldStatus, newStatus) => {
    setStatusConfirmation({ order, oldStatus, newStatus });
  };

  const handleConfirmStatusChange = async () => {
    if (!statusConfirmation) return;
    const { order, newStatus } = statusConfirmation;
    try {
      await api.put(`/orders/${order.id}`, { status: newStatus });
      setOrders(prev => prev.map(o => o.id === order.id ? { ...o, status: newStatus } : o));
      toast.success(`Zaktualizowano status zamówienia na "${newStatus}"`);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd aktualizacji statusu zamówienia');
    } finally {
      setStatusConfirmation(null);
    }
  };

  const handleDocStatusUpdate = (orderId, newDocStatus) => {
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, documentation_status: newDocStatus } : o));
  };

  const handleAdd = () => {
    setSelectedOrder(null);
    setIsViewMode(false);
    setIsModalOpen(true);
  };

  const handleEdit = (order) => {
    setSelectedOrder(order);
    setIsViewMode(false);
    setIsModalOpen(true);
  };

  const handleView = (order) => {
    setSelectedOrder(order);
    setIsViewMode(true);
    setIsModalOpen(true);
  };

  const handleDelete = async () => {
    if (!showDeleteModal) return;
    try {
      await api.delete(`/orders/${showDeleteModal.id}`);
      toast.success('Zamówienie usunięte');
      fetchOrders();
    } catch (error) {
      toast.error('Błąd usuwania zamówienia');
    } finally {
      setShowDeleteModal(null);
    }
  };

  const filteredOrders = useMemo(() => {
    return orders.filter(order => {
      // 1. Text search
      if (search.trim()) {
        const term = search.toLowerCase().trim();
        const matchName = order.name?.toLowerCase().includes(term);
        const matchNum = order.order_number?.toLowerCase().includes(term);
        const matchComm = order.commission_number?.toLowerCase().includes(term);
        const matchClient = order.client?.name?.toLowerCase().includes(term);
        const matchRecipient = order.recipient?.name?.toLowerCase().includes(term);
        const matchCity = order.city?.toLowerCase().includes(term);
        const matchConfig = order.configuration?.toLowerCase().includes(term);
        const matchProducts = Array.isArray(order.products) && order.products.some(p => 
          p.name?.toLowerCase().includes(term) || 
          p.serial_number?.toLowerCase().includes(term) ||
          p.line_number?.toLowerCase().includes(term)
        );
        if (!matchName && !matchNum && !matchComm && !matchClient && !matchRecipient && !matchCity && !matchConfig && !matchProducts) {
          return false;
        }
      }

      // 2. Client filter
      if (clientFilter !== 'all') {
        const targetId = Number(clientFilter);
        const matchClient = order.client_id === targetId || order.client?.id === targetId;
        const matchRecipient = order.recipient_id === targetId || order.recipient?.id === targetId;
        
        if (clientRoleFilter === 'client' && !matchClient) return false;
        if (clientRoleFilter === 'recipient' && !matchRecipient) return false;
        if (clientRoleFilter === 'both' && !matchClient && !matchRecipient) return false;
      }

      // 3. Status filter
      if (statusFilter !== 'all') {
        if (statusFilter === 'active') {
          if (['Zakończony', 'Anulowany'].includes(order.status)) return false;
        } else if (statusFilter === 'closed') {
          if (!['Zakończony', 'Anulowany'].includes(order.status)) return false;
        } else {
          if (order.status?.toLowerCase() !== statusFilter.toLowerCase()) return false;
        }
      }

      // 4. Products presence
      const orderProds = Array.isArray(order.products) ? order.products : [];
      if (productPresenceFilter === 'with' && orderProds.length === 0) return false;
      if (productPresenceFilter === 'without' && orderProds.length > 0) return false;

      // 5. Product name filter
      if (productNameFilter !== 'all') {
        const hasProduct = orderProds.some(p => p.name === productNameFilter);
        if (!hasProduct) return false;
      }

      // 6. Product search filter
      if (productSearch.trim()) {
        const pTerm = productSearch.toLowerCase().trim();
        const matchesP = orderProds.some(p => 
          p.name?.toLowerCase().includes(pTerm) || 
          p.serial_number?.toLowerCase().includes(pTerm) ||
          p.line_number?.toLowerCase().includes(pTerm)
        );
        if (!matchesP) return false;
      }

      // 7. Dates filter
      if (dateFrom || dateTo) {
        let orderDateVal = null;
        if (dateType === 'order_date') orderDateVal = order.order_date;
        else if (dateType === 'reception_date') orderDateVal = order.reception_date;
        else if (dateType === 'warranty_date') orderDateVal = order.warranty_date;
        else if (dateType === 'created_at') orderDateVal = order.created_at ? String(order.created_at).slice(0, 10) : null;

        if (!orderDateVal || orderDateVal === '0000-00-00') {
          return false;
        }
        if (dateFrom && orderDateVal < dateFrom) return false;
        if (dateTo && orderDateVal > dateTo) return false;
      }

      // 8. Documentation status filter
      if (docFilter !== 'all') {
        const doc = order.documentation_status;
        const isComplete = doc 
          ? !!(doc.order_document && doc.handover_protocol && doc.type_declaration)
          : !!(order.document_url && order.handover_protocol_url && order.type_declaration_url);

        if (docFilter === 'complete' && !isComplete) return false;
        if (docFilter === 'incomplete' && isComplete) return false;
      }

      return true;
    });
  }, [orders, search, clientFilter, clientRoleFilter, statusFilter, productPresenceFilter, productNameFilter, productSearch, dateType, dateFrom, dateTo, docFilter]);

  const handleContextMenu = (e, order) => {
    e.preventDefault();
    setContextMenu({
      mouseX: e.clientX - 2,
      mouseY: e.clientY - 4,
      order
    });
  };

  const handleCloseContextMenu = () => {
    setContextMenu(null);
  };

  useEffect(() => {
    window.addEventListener('click', handleCloseContextMenu);
    return () => window.removeEventListener('click', handleCloseContextMenu);
  }, []);

  const handleUpdateOrderOptimistic = (orderId, updates) => {
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, ...updates } : o));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <ShoppingCart className="text-primary-500" />
            Zamówienia
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 mt-1">Zarządzaj zamówieniami i powiązaniami</p>
        </div>
        
        <button
          onClick={isLocked ? undefined : handleAdd}
          disabled={isLocked}
          title={isLocked ? "Tryb konserwacji: Zablokowane" : ""}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors shadow-sm cursor-pointer ${
            isLocked ? 'bg-neutral-300 text-neutral-500 cursor-not-allowed dark:bg-neutral-800 dark:text-neutral-500' : 'bg-primary-600 hover:bg-primary-700 text-white'
          }`}
        >
          {isLocked ? <Lock size={20} /> : <Plus size={20} />}
          Dodaj Zamówienie
        </button>
      </div>

      {/* KPI Cards (Szybkie filtrowanie) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          onClick={() => {
            if (statusFilter === 'all' && productPresenceFilter === 'all') {
              resetFilters();
            } else {
              setStatusFilter('all');
              setProductPresenceFilter('all');
            }
          }}
          className={`p-4 rounded-xl border bg-white dark:bg-neutral-800 shadow-sm cursor-pointer transition-all hover:shadow-md ${
            statusFilter === 'all' && productPresenceFilter === 'all'
              ? 'ring-2 ring-primary-500 border-primary-500'
              : 'border-neutral-200 dark:border-neutral-700'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
              Wszystkie zamówienia
            </span>
            <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400">
              <ShoppingCart size={18} />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            {stats.total}
          </div>
        </div>

        <div
          onClick={() => setStatusFilter(statusFilter === 'active' ? 'all' : 'active')}
          className={`p-4 rounded-xl border bg-white dark:bg-neutral-800 shadow-sm cursor-pointer transition-all hover:shadow-md ${
            statusFilter === 'active'
              ? 'ring-2 ring-amber-500 border-amber-500'
              : 'border-neutral-200 dark:border-neutral-700'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
              W realizacji
            </span>
            <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400">
              <Clock size={18} />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            {stats.active}
          </div>
        </div>

        <div
          onClick={() => setProductPresenceFilter(productPresenceFilter === 'with' ? 'all' : 'with')}
          className={`p-4 rounded-xl border bg-white dark:bg-neutral-800 shadow-sm cursor-pointer transition-all hover:shadow-md ${
            productPresenceFilter === 'with'
              ? 'ring-2 ring-purple-500 border-purple-500'
              : 'border-neutral-200 dark:border-neutral-700'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
              Z przypisanymi produktami
            </span>
            <div className="p-2 rounded-lg bg-purple-50 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400">
              <Package size={18} />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            {stats.withProducts}
          </div>
        </div>

        <div
          onClick={() => setStatusFilter(statusFilter === 'Zakończony' ? 'all' : 'Zakończony')}
          className={`p-4 rounded-xl border bg-white dark:bg-neutral-800 shadow-sm cursor-pointer transition-all hover:shadow-md ${
            statusFilter === 'Zakończony'
              ? 'ring-2 ring-emerald-500 border-emerald-500'
              : 'border-neutral-200 dark:border-neutral-700'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
              Zakończone
            </span>
            <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 size={18} />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            {stats.completed}
          </div>
        </div>
      </div>

      {/* Główna sekcja z tabelą i filtrami */}
      <div className="bg-white dark:bg-neutral-800 rounded-xl shadow-sm border border-neutral-200 dark:border-neutral-700 overflow-hidden flex flex-col min-h-[500px]">
        
        {/* Pasek narzędziowy / Główny pasek filtrów */}
        <div className="p-4 border-b border-neutral-200 dark:border-neutral-700 flex flex-col gap-3">
          <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-3">
            
            {/* Wyszukiwarka */}
            <div className="relative flex-1 max-w-lg">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
              <input
                type="text"
                placeholder="Szukaj po nazwie, nr zamówienia, zlecenia, kliencie, produkcie..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-8 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 cursor-pointer"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            {/* Szybkie filtry: Klient & Status & Przycisk więcej filtrów */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Filtr Klienta */}
              <div className="min-w-[170px] sm:w-auto">
                <select
                  value={clientFilter}
                  onChange={(e) => setClientFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 outline-none focus:ring-2 focus:ring-primary-500 cursor-pointer"
                >
                  <option value="all">Wszyscy klienci</option>
                  {availableClients.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Filtr Statusu */}
              <div className="min-w-[160px] sm:w-auto">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 outline-none focus:ring-2 focus:ring-primary-500 cursor-pointer"
                >
                  <option value="all">Wszystkie statusy</option>
                  <option value="active">W realizacji (aktywne)</option>
                  <option value="closed">Zakończone / Anulowane</option>
                  <optgroup label="Poszczególne statusy">
                    {ORDER_STATUSES.map(s => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              {/* Przełącznik zaawansowanych filtrów */}
              <button
                onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
                className={`flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg border transition-colors cursor-pointer ${
                  showAdvancedFilters || extraFiltersCount > 0
                    ? 'bg-primary-50 dark:bg-primary-950/40 border-primary-300 dark:border-primary-700 text-primary-700 dark:text-primary-300 font-medium'
                    : 'border-neutral-300 dark:border-neutral-600 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300'
                }`}
              >
                <SlidersHorizontal size={16} />
                <span>Więcej filtrów</span>
                {extraFiltersCount > 0 && (
                  <span className="w-5 h-5 rounded-full bg-primary-600 text-white text-[11px] flex items-center justify-center font-bold">
                    {extraFiltersCount}
                  </span>
                )}
                {showAdvancedFilters ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>

              {/* Przełącznik widoku: List / Kanban */}
              <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-900 p-1 rounded-lg">
                <button
                  onClick={() => setViewMode('list')}
                  className={`p-2 rounded flex items-center justify-center transition-colors cursor-pointer ${viewMode === 'list' ? 'bg-white dark:bg-neutral-700 shadow-sm text-primary-600 dark:text-primary-400' : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'}`}
                  title="Widok listy"
                >
                  <LayoutList size={18} />
                </button>
                <button
                  onClick={() => setViewMode('kanban')}
                  className={`p-2 rounded flex items-center justify-center transition-colors cursor-pointer ${viewMode === 'kanban' ? 'bg-white dark:bg-neutral-700 shadow-sm text-primary-600 dark:text-primary-400' : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'}`}
                  title="Widok Kanban"
                >
                  <Columns size={18} />
                </button>
              </div>
            </div>
          </div>

          {/* Rozwijany panel filtrów zaawansowanych */}
          {showAdvancedFilters && (
            <div className="mt-2 p-4 bg-neutral-50 dark:bg-neutral-900/60 rounded-xl border border-neutral-200 dark:border-neutral-700/80 space-y-4 animate-in fade-in duration-150">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                
                {/* 1. Filtry Produktów */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-300 flex items-center gap-1.5">
                    <Package size={14} className="text-primary-500" />
                    Przypisane produkty
                  </label>
                  <select
                    value={productPresenceFilter}
                    onChange={(e) => setProductPresenceFilter(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 outline-none focus:ring-1 focus:ring-primary-500"
                  >
                    <option value="all">Wszystkie zamówienia</option>
                    <option value="with">Tylko z produktami</option>
                    <option value="without">Bez przypisanych produktów</option>
                  </select>
                </div>

                {/* 2. Konkretny model/produkt */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-300 flex items-center gap-1.5">
                    <Package size={14} className="text-primary-500" />
                    Nazwa / model produktu
                  </label>
                  <select
                    value={productNameFilter}
                    onChange={(e) => setProductNameFilter(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 outline-none focus:ring-1 focus:ring-primary-500"
                  >
                    <option value="all">Wszystkie modele</option>
                    {availableProductNames.map(name => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                </div>

                {/* 3. Wyszukiwanie w numerach seryjnych produktów */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-300 flex items-center gap-1.5">
                    <Search size={14} className="text-primary-500" />
                    Nr seryjny / linia produktu
                  </label>
                  <input
                    type="text"
                    placeholder="Np. SN: 1234, linia..."
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 outline-none focus:ring-1 focus:ring-primary-500"
                  />
                </div>

                {/* 4. Dokumentacja */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-300 flex items-center gap-1.5">
                    <FileText size={14} className="text-primary-500" />
                    Status dokumentacji
                  </label>
                  <select
                    value={docFilter}
                    onChange={(e) => setDocFilter(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 outline-none focus:ring-1 focus:ring-primary-500"
                  >
                    <option value="all">Wszystkie stany</option>
                    <option value="complete">Kompletna dokumentacja (3/3)</option>
                    <option value="incomplete">Brakująca dokumentacja (&lt; 3)</option>
                  </select>
                </div>

              </div>

              {/* Sekcja filtrowania po datach */}
              <div className="pt-3 border-t border-neutral-200 dark:border-neutral-700/60 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
                <div className="lg:col-span-3 space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-300 flex items-center gap-1.5">
                    <Calendar size={14} className="text-primary-500" />
                    Typ daty do filtrowania
                  </label>
                  <select
                    value={dateType}
                    onChange={(e) => setDateType(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 outline-none focus:ring-1 focus:ring-primary-500"
                  >
                    <option value="order_date">Data wpłynięcia (Wpł.)</option>
                    <option value="reception_date">Data odbioru (Odb.)</option>
                    <option value="warranty_date">Data gwarancji</option>
                    <option value="created_at">Data utworzenia wpisu</option>
                  </select>
                </div>

                <div className="lg:col-span-3 space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                    Data od
                  </label>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 outline-none focus:ring-1 focus:ring-primary-500"
                  />
                </div>

                <div className="lg:col-span-3 space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                    Data do
                  </label>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 outline-none focus:ring-1 focus:ring-primary-500"
                  />
                </div>

                {/* Szybkie presety dat & Rola klienta */}
                <div className="lg:col-span-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-neutral-400 w-full">Szybki zakres dat:</span>
                  <button
                    type="button"
                    onClick={() => setDatePreset('last30')}
                    className="px-2 py-1 text-[11px] rounded bg-neutral-200/70 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-300 transition-colors cursor-pointer"
                  >
                    30 dni
                  </button>
                  <button
                    type="button"
                    onClick={() => setDatePreset('thisMonth')}
                    className="px-2 py-1 text-[11px] rounded bg-neutral-200/70 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-300 transition-colors cursor-pointer"
                  >
                    Ten miesiąc
                  </button>
                  <button
                    type="button"
                    onClick={() => setDatePreset('thisYear')}
                    className="px-2 py-1 text-[11px] rounded bg-neutral-200/70 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-300 transition-colors cursor-pointer"
                  >
                    Ten rok
                  </button>
                  {(dateFrom || dateTo) && (
                    <button
                      type="button"
                      onClick={() => setDatePreset('clear')}
                      className="px-2 py-1 text-[11px] rounded bg-red-100 hover:bg-red-200 dark:bg-red-900/40 text-red-600 dark:text-red-300 transition-colors cursor-pointer"
                    >
                      Wyczyść
                    </button>
                  )}
                </div>
              </div>

              {/* Rola klienta */}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3">
                  <span className="text-neutral-500 font-medium">Zakres klienta:</span>
                  <label className="flex items-center gap-1.5 cursor-pointer text-neutral-700 dark:text-neutral-300">
                    <input
                      type="radio"
                      name="clientRole"
                      checked={clientRoleFilter === 'both'}
                      onChange={() => setClientRoleFilter('both')}
                      className="text-primary-600 focus:ring-primary-500"
                    />
                    Klient lub Odbiorca
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer text-neutral-700 dark:text-neutral-300">
                    <input
                      type="radio"
                      name="clientRole"
                      checked={clientRoleFilter === 'client'}
                      onChange={() => setClientRoleFilter('client')}
                      className="text-primary-600 focus:ring-primary-500"
                    />
                    Tylko Zamawiający
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer text-neutral-700 dark:text-neutral-300">
                    <input
                      type="radio"
                      name="clientRole"
                      checked={clientRoleFilter === 'recipient'}
                      onChange={() => setClientRoleFilter('recipient')}
                      className="text-primary-600 focus:ring-primary-500"
                    />
                    Tylko Odbiorca
                  </label>
                </div>

                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-lg text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
                >
                  <RotateCcw size={13} />
                  Resetuj wszystkie filtry
                </button>
              </div>

            </div>
          )}

          {/* Plakietki aktywnych filtrów (Filter chips) */}
          {activeFiltersCount > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-700/60 text-xs">
              <span className="text-neutral-400 font-medium text-[11px]">Aktywne filtry:</span>

              {search.trim() && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-600">
                  Szukaj: &quot;{search}&quot;
                  <button onClick={() => setSearch('')} className="hover:text-red-500 cursor-pointer">
                    <X size={12} />
                  </button>
                </span>
              )}

              {clientFilter !== 'all' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                  Klient: {availableClients.find(c => c.id === Number(clientFilter))?.name || clientFilter}
                  <button onClick={() => setClientFilter('all')} className="hover:text-blue-900 dark:hover:text-white cursor-pointer">
                    <X size={12} />
                  </button>
                </span>
              )}

              {statusFilter !== 'all' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                  Status: {statusFilter === 'active' ? 'W realizacji' : statusFilter === 'closed' ? 'Zakończone / Anulowane' : statusFilter}
                  <button onClick={() => setStatusFilter('all')} className="hover:text-indigo-900 dark:hover:text-white cursor-pointer">
                    <X size={12} />
                  </button>
                </span>
              )}

              {productPresenceFilter !== 'all' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                  {productPresenceFilter === 'with' ? 'Z produktami' : 'Bez produktów'}
                  <button onClick={() => setProductPresenceFilter('all')} className="hover:text-purple-900 dark:hover:text-white cursor-pointer">
                    <X size={12} />
                  </button>
                </span>
              )}

              {productNameFilter !== 'all' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                  Produkt: {productNameFilter}
                  <button onClick={() => setProductNameFilter('all')} className="hover:text-purple-900 dark:hover:text-white cursor-pointer">
                    <X size={12} />
                  </button>
                </span>
              )}

              {productSearch.trim() && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                  Szukaj w prod.: &quot;{productSearch}&quot;
                  <button onClick={() => setProductSearch('')} className="hover:text-purple-900 dark:hover:text-white cursor-pointer">
                    <X size={12} />
                  </button>
                </span>
              )}

              {(dateFrom || dateTo) && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  {dateType === 'order_date' ? 'Wpłynięcie' : dateType === 'reception_date' ? 'Odbiór' : dateType === 'warranty_date' ? 'Gwarancja' : 'Utworzenie'}: {dateFrom || '...'} do {dateTo || '...'}
                  <button onClick={() => { setDateFrom(''); setDateTo(''); }} className="hover:text-amber-900 dark:hover:text-white cursor-pointer">
                    <X size={12} />
                  </button>
                </span>
              )}

              {docFilter !== 'all' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                  Dokumentacja: {docFilter === 'complete' ? 'Kompletna' : 'Brakująca'}
                  <button onClick={() => setDocFilter('all')} className="hover:text-teal-900 dark:hover:text-white cursor-pointer">
                    <X size={12} />
                  </button>
                </span>
              )}

              <button
                onClick={resetFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-neutral-200/80 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-200 font-medium transition-colors cursor-pointer ml-auto"
              >
                <RotateCcw size={12} />
                Wyczyść wszystkie
              </button>
            </div>
          )}

          {/* Licznik wyników */}
          <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 pt-1">
            <span>
              Znaleziono: <strong className="text-neutral-800 dark:text-neutral-200">{filteredOrders.length}</strong> z {orders.length} zamówień
            </span>
          </div>
        </div>

        {viewMode === 'kanban' ? (
          <div className="p-4 flex-1 overflow-hidden">
            <OrderKanban 
              orders={filteredOrders} 
              onUpdateOrder={handleUpdateOrderOptimistic} 
              onClickOrder={handleView} 
              isLocked={isLocked}
            />
          </div>
        ) : (
          <div className="overflow-x-auto flex-1">
          <table className="w-full text-left text-sm text-neutral-600 dark:text-neutral-400">
            <thead className="text-xs text-neutral-500 dark:text-neutral-400 uppercase bg-neutral-50 dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700">
              <tr>
                <th className="px-6 py-4 font-semibold">Zamówienie</th>
                <th className="px-6 py-4 font-semibold">Status</th>
                <th className="px-6 py-4 font-semibold">Dokumentacja</th>
                <th className="px-6 py-4 font-semibold">Numer / Zlecenie</th>
                <th className="px-6 py-4 font-semibold">Klient / Odbiorca</th>
                <th className="px-6 py-4 font-semibold">Produkty</th>
                <th className="px-6 py-4 font-semibold">Daty</th>
                <th className="px-6 py-4 font-semibold text-right">Akcje</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="8" className="px-6 py-8 text-center text-neutral-500">
                    Ładowanie danych...
                  </td>
                </tr>
              ) : filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan="8" className="px-6 py-12 text-center text-neutral-500">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <ShoppingCart className="text-neutral-300 dark:text-neutral-600" size={36} />
                      <p className="font-medium text-neutral-700 dark:text-neutral-300">Brak zamówień spełniających kryteria</p>
                      {activeFiltersCount > 0 && (
                        <button
                          onClick={resetFilters}
                          className="mt-2 text-xs font-semibold text-primary-600 hover:text-primary-700 dark:text-primary-400 underline cursor-pointer"
                        >
                          Zresetuj filtry
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order, index) => (
                  <tr 
                    key={`order-${order.id}-${index}`} 
                    onClick={() => handleView(order)} 
                    onContextMenu={(e) => handleContextMenu(e, order)}
                    className="cursor-pointer border-b border-neutral-100 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-700/50 transition-colors"
                  >
                    <td className="px-6 py-4">
                      <div className="font-medium text-neutral-900 dark:text-neutral-100">{order.name}</div>
                      {order.configuration && <div className="text-xs text-neutral-500 line-clamp-1">{order.configuration}</div>}
                    </td>
                    <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                      <OrderStatusDropdown
                        order={order}
                        canEdit={!isLocked}
                        onSelectStatus={handleRequestStatusChange}
                      />
                    </td>
                    <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                      <DocumentationStatusBadge
                        type="order"
                        item={order}
                        canEdit={!isLocked}
                        onUpdate={(newDoc) => handleDocStatusUpdate(order.id, newDoc)}
                      />
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="font-medium text-neutral-900 dark:text-neutral-100">{order.order_number}</div>
                      {order.commission_number && <div className="text-xs text-neutral-500">Zlec: {order.commission_number}</div>}
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-neutral-800 dark:text-neutral-200">{order.client ? order.client.name : '-'}</div>
                      <div className="text-xs text-neutral-500">Odb: {order.recipient ? order.recipient.name : '-'}</div>
                    </td>
                    <td className="px-6 py-4">
                      {Array.isArray(order.products) && order.products.length > 0 ? (
                        <div className="flex flex-col gap-1 max-w-[200px]">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-800 w-fit">
                            <Package size={12} />
                            {order.products.length} {order.products.length === 1 ? 'produkt' : order.products.length < 5 ? 'produkty' : 'produktów'}
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {order.products.slice(0, 2).map((p, pIdx) => (
                              <span 
                                key={pIdx} 
                                title={`${p.name || 'Produkt'}${p.serial_number ? ` (SN: ${p.serial_number})` : ''}`}
                                className="text-[11px] px-1.5 py-0.2 bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded border border-neutral-200 dark:border-neutral-600 truncate max-w-[130px]"
                              >
                                {p.name || 'Produkt'}
                              </span>
                            ))}
                            {order.products.length > 2 && (
                              <span className="text-[10px] text-neutral-400 self-center">
                                +{order.products.length - 2}
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-neutral-400 italic">Brak produktów</span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div>Wpł.: {order.order_date || '-'}</div>
                      <div className="text-xs text-neutral-500">Odb.: {order.reception_date || '-'}</div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={(e) => { e.stopPropagation(); if (!isLocked) handleEdit(order); }}
                          disabled={isLocked}
                          className={`p-1.5 rounded transition-colors cursor-pointer ${isLocked ? 'text-neutral-300 cursor-not-allowed dark:text-neutral-600' : 'text-neutral-500 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/30'}`}
                          title={isLocked ? "Zablokowane" : "Edytuj"}
                        >
                          {isLocked ? <Lock size={18} /> : <Edit2 size={18} />}
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); if (!isLocked) setShowDeleteModal(order); }}
                          disabled={isLocked}
                          className={`p-1.5 rounded transition-colors cursor-pointer ${isLocked ? 'text-red-200 cursor-not-allowed dark:text-red-900/30' : 'text-neutral-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30'}`}
                          title={isLocked ? "Zablokowane" : "Usuń"}
                        >
                          {isLocked ? <Lock size={18} /> : <Trash2 size={18} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        )}
      </div>

      {isModalOpen && (
        <OrderModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            if (routeOrderId) {
              navigate('/orders', { replace: true });
            }
          }}
          order={selectedOrder}
          onSuccess={fetchOrders}
          readOnly={isViewMode}
        />
      )}

      <GlobalDeleteConfirmationModal
        isOpen={showDeleteModal !== null}
        onClose={() => setShowDeleteModal(null)}
        onConfirm={handleDelete}
        title="Usuwanie zamówienia"
        itemName={showDeleteModal?.order_number || "Wybrane zamówienie"}
        entityType="orders"
        entityId={showDeleteModal?.id}
      />
      
      {contextMenu !== null && (
        <div 
          className="fixed z-50 bg-white dark:bg-neutral-800 shadow-xl rounded-lg py-1 border border-neutral-200 dark:border-neutral-700 w-48 text-sm"
          style={{ top: contextMenu.mouseY, left: contextMenu.mouseX }}
          onClick={handleCloseContextMenu}
        >
          <button
            className={`w-full text-left px-4 py-2 flex items-center gap-2 cursor-pointer ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300'}`}
            onClick={() => { if (!isLocked) handleEdit(contextMenu.order); }}
            disabled={isLocked}
          >
            {isLocked ? <Lock size={16} /> : <Edit2 size={16} />} Edytuj
          </button>
          <button
            className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300 cursor-pointer"
            onClick={() => {
              navigator.clipboard.writeText(contextMenu.order.order_number);
              toast.success('Skopiowano numer zamówienia');
            }}
          >
            <Copy size={16} /> Kopiuj Numer
          </button>
          <div className="h-px bg-neutral-200 dark:bg-neutral-700 my-1"></div>
          <button
            className={`w-full text-left px-4 py-2 flex items-center gap-2 cursor-pointer ${isLocked ? 'text-red-300 cursor-not-allowed dark:text-red-900/30' : 'hover:bg-red-50 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400'}`}
            onClick={() => { if (!isLocked) setShowDeleteModal(contextMenu.order); }}
            disabled={isLocked}
          >
            {isLocked ? <Lock size={16} /> : <Trash2 size={16} />} Usuń
          </button>
        </div>
      )}

      {/* Modal potwierdzenia zmiany statusu zamówienia */}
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
                  Operacja zaktualizuje status zamówienia w systemie
                </p>
              </div>
            </div>

            <div className="bg-neutral-50 dark:bg-neutral-800/60 rounded-xl p-3.5 border border-neutral-200 dark:border-neutral-700/80 mb-4 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">Zamówienie:</div>
              <div className="font-semibold text-neutral-900 dark:text-neutral-100 text-sm">
                {statusConfirmation.order.name}
              </div>
              <div className="flex items-center gap-3 text-xs font-mono text-neutral-500">
                <span>Nr: <span className="bg-neutral-200/80 dark:bg-neutral-700 px-1.5 py-0.5 rounded text-neutral-800 dark:text-neutral-200">{statusConfirmation.order.order_number || '---'}</span></span>
                {statusConfirmation.order.commission_number && (
                  <span>Zlec: <span className="bg-neutral-200/80 dark:bg-neutral-700 px-1.5 py-0.5 rounded text-neutral-800 dark:text-neutral-200">{statusConfirmation.order.commission_number}</span></span>
                )}
              </div>
            </div>

            <div className="flex items-center justify-center gap-3 py-3 px-4 bg-neutral-100/70 dark:bg-neutral-800/40 rounded-xl border border-neutral-200/60 dark:border-neutral-700/60 mb-5">
              {(() => {
                const oldCfg = getOrderStatusConfig(statusConfirmation.oldStatus);
                const newCfg = getOrderStatusConfig(statusConfirmation.newStatus);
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

export default OrdersPage;
