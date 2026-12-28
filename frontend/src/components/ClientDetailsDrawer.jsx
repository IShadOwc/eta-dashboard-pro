import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Loader2, Users, Mail, Phone, MapPin, Building, Hash, Edit2, Trash2, ShoppingCart, Calendar } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../api/axios';

const ClientDetailsDrawer = ({ isOpen, onClose, client, onEdit, onDelete }) => {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  useEffect(() => {
    if (!isOpen || !client?.id) {
      setOrders([]);
      return;
    }

    const fetchClientOrders = async () => {
      setLoadingOrders(true);
      try {
        const res = await api.get(`/clients/${client.id}/orders`);
        setOrders(res.data || []);
      } catch (err) {
        console.error('Błąd pobierania historii zamówień klienta:', err);
        setOrders([]);
      } finally {
        setLoadingOrders(false);
      }
    };

    fetchClientOrders();
  }, [client?.id, isOpen]);

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const getStatusBadge = (status) => {
    const s = status || 'Otwarty';
    let colorClasses = 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:border-blue-800 dark:text-blue-300';

    switch (s) {
      case 'Potwierdzony':
        colorClasses = 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-900/30 dark:border-indigo-800 dark:text-indigo-300';
        break;
      case 'W trakcie realizacji':
      case 'W realizacji':
        colorClasses = 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:border-amber-800 dark:text-amber-300';
        break;
      case 'Wyprodukowany':
        colorClasses = 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-900/30 dark:border-purple-800 dark:text-purple-300';
        break;
      case 'Wysłano':
        colorClasses = 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-900/30 dark:border-teal-800 dark:text-teal-300';
        break;
      case 'Dostarczone':
        colorClasses = 'bg-green-50 text-green-700 border-green-200 dark:bg-green-900/30 dark:border-green-800 dark:text-green-300';
        break;
      case 'Anulowany':
        colorClasses = 'bg-red-50 text-red-700 border-red-200 dark:bg-red-900/30 dark:border-red-800 dark:text-red-300';
        break;
      case 'Zakończony':
      case 'Zrealizowany':
        colorClasses = 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:border-emerald-800 dark:text-emerald-300';
        break;
      default:
        colorClasses = 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:border-blue-800 dark:text-blue-300';
    }

    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${colorClasses}`}>
        {s}
      </span>
    );
  };

  const formatDate = (order) => {
    if (order.order_date) {
      return order.order_date.substring(0, 10);
    }
    if (order.reception_date) {
      return order.reception_date.substring(0, 10);
    }
    if (order.created_at) {
      return new Date(order.created_at).toISOString().split('T')[0];
    }
    return '-';
  };

  const title = client?.company_name || client?.name || 'Szczegóły klienta';
  const isRecipient = client?.type === 'odbiorca';

  return (
    <AnimatePresence>
      {isOpen && client && (
        <div className="fixed inset-0 z-50 overflow-hidden flex justify-end">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-neutral-900/60 backdrop-blur-xs transition-opacity"
          />

          {/* Slide-over panel */}
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            className="relative w-full max-w-md bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 shadow-2xl border-l border-neutral-200 dark:border-neutral-700 flex flex-col h-full z-10 overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-700/80 bg-neutral-50/80 dark:bg-neutral-900/50 flex items-center justify-between shadow-xs">
              <div className="flex items-center gap-3 min-w-0 pr-2">
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                  isRecipient
                    ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400'
                    : 'bg-primary-100 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400'
                }`}>
                  <Users size={19} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100 tracking-tight truncate" title={title}>
                    {title}
                  </h2>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className={`inline-flex items-center px-2 py-0.2 rounded-full text-[11px] font-semibold border ${
                      isRecipient
                        ? 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-900/30 dark:border-purple-800 dark:text-purple-300'
                        : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:border-blue-800 dark:text-blue-300'
                    }`}>
                      {isRecipient ? 'Odbiorca' : 'Klient'}
                    </span>
                    {client.nip && (
                      <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                        NIP: {client.nip}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-neutral-700 transition-colors shrink-0"
                title="Zamknij"
              >
                <X size={20} />
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">
              {/* Informacje kontaktowe */}
              <div className="space-y-3.5">
                <h3 className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                  Dane teleadresowe
                </h3>

                <div className="space-y-3 bg-neutral-50/70 dark:bg-neutral-900/40 p-4 rounded-xl border border-neutral-200/80 dark:border-neutral-700/60 text-sm">
                  {/* Imię i nazwisko */}
                  <div>
                    <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-0.5">
                      Imię i nazwisko
                    </div>
                    <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                      {client.name || '-'}
                    </div>
                  </div>

                  {/* Pełna nazwa firmy */}
                  {client.company_name && (
                    <div className="pt-2 border-t border-neutral-200/60 dark:border-neutral-800">
                      <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-0.5 flex items-center gap-1.5">
                        <Building size={13} className="text-neutral-400" />
                        Firma
                      </div>
                      <div className="font-medium text-neutral-800 dark:text-neutral-200">
                        {client.company_name}
                      </div>
                    </div>
                  )}

                  {/* Email */}
                  <div className="pt-2 border-t border-neutral-200/60 dark:border-neutral-800">
                    <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-0.5 flex items-center gap-1.5">
                      <Mail size={13} className="text-neutral-400" />
                      Adres e-mail
                    </div>
                    {client.email ? (
                      <a
                        href={`mailto:${client.email}`}
                        className="font-medium text-primary-600 dark:text-primary-400 hover:underline break-all block"
                      >
                        {client.email}
                      </a>
                    ) : (
                      <span className="text-neutral-500 dark:text-neutral-400">-</span>
                    )}
                  </div>

                  {/* Telefon */}
                  <div className="pt-2 border-t border-neutral-200/60 dark:border-neutral-800">
                    <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-0.5 flex items-center gap-1.5">
                      <Phone size={13} className="text-neutral-400" />
                      Telefon
                    </div>
                    {client.phone ? (
                      <a
                        href={`tel:${client.phone}`}
                        className="font-medium text-primary-600 dark:text-primary-400 hover:underline block"
                      >
                        {client.phone}
                      </a>
                    ) : (
                      <span className="text-neutral-500 dark:text-neutral-400">-</span>
                    )}
                  </div>

                  {/* Adres */}
                  <div className="pt-2 border-t border-neutral-200/60 dark:border-neutral-800">
                    <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-0.5 flex items-center gap-1.5">
                      <MapPin size={13} className="text-neutral-400" />
                      Adres i lokalizacja
                    </div>
                    <div className="font-medium text-neutral-800 dark:text-neutral-200">
                      {[client.city, client.address].filter(Boolean).join(', ') || '-'}
                    </div>
                    {client.coordinate_x != null && client.coordinate_y != null ? (
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                          {client.coordinate_x}, {client.coordinate_y}
                        </span>
                        <button
                          onClick={() => {
                            onClose();
                            navigate('/map', { state: { focusClientId: client.id } });
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:hover:bg-emerald-900/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition-colors cursor-pointer"
                        >
                          <MapPin size={12} />
                          Pokaż na mapie
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          onClose();
                          navigate('/map', { state: { placeClientId: client.id } });
                        }}
                        className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-neutral-100 hover:bg-emerald-50 text-neutral-600 hover:text-emerald-700 dark:bg-neutral-800 dark:hover:bg-emerald-900/30 dark:text-neutral-300 dark:hover:text-emerald-300 border border-neutral-200 dark:border-neutral-700 transition-colors cursor-pointer"
                      >
                        <MapPin size={12} />
                        Ustaw lokalizację na mapie
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Historia zamówień */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
                    <ShoppingCart size={14} className="text-primary-500" />
                    Historia zamówień ({orders.length})
                  </h3>
                </div>

                {loadingOrders ? (
                  <div className="flex items-center justify-center py-8 text-neutral-500 dark:text-neutral-400 gap-2 bg-neutral-50/50 dark:bg-neutral-900/30 rounded-xl border border-neutral-200/60 dark:border-neutral-800">
                    <Loader2 size={18} className="animate-spin text-primary-500" />
                    <span className="text-sm">Ładowanie zamówień...</span>
                  </div>
                ) : orders.length === 0 ? (
                  <div className="text-neutral-500 dark:text-neutral-400 text-xs py-6 text-center bg-neutral-50/70 dark:bg-neutral-900/30 rounded-xl border border-neutral-200/80 dark:border-neutral-800">
                    Brak zamówień przypisanych do tego klienta.
                  </div>
                ) : (
                  <div className="bg-neutral-50/50 dark:bg-neutral-900/30 rounded-xl border border-neutral-200/80 dark:border-neutral-700/60 overflow-hidden">
                    {/* Nagłówki */}
                    <div className="grid grid-cols-12 gap-2 text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase px-3 py-2 bg-neutral-100/60 dark:bg-neutral-900/70 border-b border-neutral-200 dark:border-neutral-700/60">
                      <div className="col-span-6">Zamówienie</div>
                      <div className="col-span-3">Data</div>
                      <div className="col-span-3 text-right">Status</div>
                    </div>

                    {/* Wiersze */}
                    <div className="divide-y divide-neutral-200/60 dark:divide-neutral-700/50">
                      {orders.map((order) => (
                        <div
                          key={order.id}
                          onClick={() => navigate(`/orders?search=${encodeURIComponent(order.order_number || order.name)}`)}
                          className="grid grid-cols-12 gap-2 p-3 items-center hover:bg-neutral-100/70 dark:hover:bg-neutral-700/40 transition-colors cursor-pointer group"
                          title="Kliknij, aby otworzyć zamówienie"
                        >
                          <div className="col-span-6 font-medium text-neutral-900 dark:text-neutral-100 text-xs group-hover:text-primary-600 dark:group-hover:text-primary-400 transition-colors line-clamp-2">
                            {order.name}
                          </div>
                          <div className="col-span-3 text-neutral-500 dark:text-neutral-400 text-xs flex items-center gap-1">
                            <Calendar size={12} className="opacity-60 shrink-0" />
                            <span>{formatDate(order)}</span>
                          </div>
                          <div className="col-span-3 text-right">
                            {getStatusBadge(order.status)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Footer Actions */}
            <div className="p-4 bg-neutral-50 dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-700 flex gap-3">
              <button
                onClick={() => {
                  onClose();
                  onEdit(client);
                }}
                className="flex-1 py-2 px-4 bg-primary-600 hover:bg-primary-700 text-white font-medium rounded-lg transition-all shadow-xs active:scale-[0.98] text-center text-sm flex items-center justify-center gap-2"
              >
                <Edit2 size={15} />
                Edytuj
              </button>
              <button
                onClick={() => {
                  onClose();
                  onDelete(client.id);
                }}
                className="flex-1 py-2 px-4 bg-red-600 hover:bg-red-700 text-white font-medium rounded-lg transition-all shadow-xs active:scale-[0.98] text-center text-sm flex items-center justify-center gap-2"
              >
                <Trash2 size={15} />
                Usuń
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default ClientDetailsDrawer;
