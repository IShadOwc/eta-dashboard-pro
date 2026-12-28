import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { EyeOff, Eye, Filter } from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import DocumentationStatusBadge from './DocumentationStatusBadge';

const statuses = [
  'Otwarty',
  'Potwierdzony',
  'W trakcie realizacji',
  'Wyprodukowany',
  'Wysłano',
  'Dostarczone',
  'Zakończony',
  'Anulowany'
];

const OrderKanban = ({ orders, onUpdateOrder, onClickOrder, isLocked }) => {
  const [draggedOrder, setDraggedOrder] = useState(null);
  const [dragOverColumn, setDragOverColumn] = useState(null);
  const [hideEmpty, setHideEmpty] = useState(false);
  const [hideCompleted, setHideCompleted] = useState(true);

  const handleDragStart = (e, order) => {
    if (isLocked) {
      e.preventDefault();
      return;
    }
    setDraggedOrder(order);
    e.dataTransfer.effectAllowed = 'move';
    // Firefox requires setting data
    e.dataTransfer.setData('text/plain', order.id);
  };

  const handleDragOver = (e, status) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverColumn !== status) {
      setDragOverColumn(status);
    }
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setDragOverColumn(null);
  };

  const handleDrop = async (e, status) => {
    e.preventDefault();
    setDragOverColumn(null);
    if (isLocked) return;
    if (!draggedOrder || draggedOrder.status === status) {
      setDraggedOrder(null);
      return;
    }

    const previousStatus = draggedOrder.status;
    const orderId = draggedOrder.id;

    // Optimistic update
    onUpdateOrder(orderId, { status });

    try {
      await api.put(`/orders/${orderId}`, { status });
      toast.success('Zmieniono status zamówienia');
    } catch (error) {
      // Revert on error
      onUpdateOrder(orderId, { status: previousStatus });
      toast.error('Błąd zmiany statusu');
    }
    
    setDraggedOrder(null);
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-3 mb-4 px-2">
        <div className="flex items-center gap-2 text-sm text-neutral-500">
          <Filter size={16} />
          <span>Filtry Kanban:</span>
        </div>
        <button
          onClick={() => setHideCompleted(!hideCompleted)}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${hideCompleted ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300' : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700'}`}
        >
          {hideCompleted ? <EyeOff size={14} /> : <Eye size={14} />}
          Ukryj Zakończone / Anulowane
        </button>
        <button
          onClick={() => setHideEmpty(!hideEmpty)}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${hideEmpty ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300' : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700'}`}
        >
          {hideEmpty ? <EyeOff size={14} /> : <Eye size={14} />}
          Ukryj puste kolumny
        </button>
      </div>

      <div className="flex h-full w-full overflow-x-auto custom-scrollbar pb-4 gap-3 items-start px-2">
        <AnimatePresence mode="popLayout">
          {statuses.map(status => {
            const colOrders = orders.filter(o => (o.status || 'Otwarty') === status);
            
            // Filters
            if (hideCompleted && (status === 'Zakończony' || status === 'Anulowany')) return null;
            if (hideEmpty && colOrders.length === 0) return null;
            
            let headerColor = 'bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200';
            if (status === 'Potwierdzony') headerColor = 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-300';
            else if (status === 'W trakcie realizacji') headerColor = 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300';
            else if (status === 'Wyprodukowany') headerColor = 'bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-300';
            else if (status === 'Wysłano') headerColor = 'bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-300';
            else if (status === 'Dostarczone') headerColor = 'bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-300';
            else if (status === 'Zakończony') headerColor = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300';
            else if (status === 'Anulowany') headerColor = 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-300';

            return (
              <motion.div 
                layout
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.2 }}
                key={status}
                onDragOver={(e) => handleDragOver(e, status)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, status)}
                className={`flex flex-col flex-shrink-0 w-64 max-h-[75vh] rounded-xl border-2 transition-colors ${dragOverColumn === status ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-900/20' : 'border-transparent bg-neutral-100/50 dark:bg-neutral-800/50'}`}
              >
                <div className={`px-3 py-2 m-1.5 rounded-lg font-semibold flex justify-between items-center ${headerColor}`}>
                  <span className="text-xs uppercase tracking-wider truncate">{status}</span>
                  <span className="bg-white/50 dark:bg-black/20 px-1.5 py-0.5 rounded-full text-[10px]">{colOrders.length}</span>
                </div>

                <div className="flex-1 overflow-y-auto p-1.5 space-y-2 custom-scrollbar">
                  {colOrders.map((order, index) => (
                    <motion.div
                      key={`kanban-order-${order.id}-${index}`}
                      layoutId={`order-${order.id}-${index}`}
                      draggable={!isLocked}
                      onDragStart={(e) => handleDragStart(e, order)}
                      onClick={() => onClickOrder(order)}
                      className={`bg-white dark:bg-neutral-800 p-2.5 rounded-lg shadow-sm border border-neutral-200 dark:border-neutral-700 transition-colors ${isLocked ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing hover:border-primary-400 dark:hover:border-primary-500'}`}
                    >
                      <div className="font-medium text-neutral-900 dark:text-neutral-100 text-xs leading-tight mb-1">{order.name}</div>
                      <div className="text-[10px] text-neutral-500 dark:text-neutral-400 mb-2">{order.order_number}</div>
                      
                      <div className="flex flex-col gap-1 mt-1">
                        {order.client && (
                          <div className="text-[10px] bg-neutral-100 dark:bg-neutral-700 px-1.5 py-0.5 rounded truncate">
                            <span className="text-neutral-500 mr-1">Kl:</span> 
                            <span className="font-medium text-neutral-700 dark:text-neutral-300">{order.client.name}</span>
                          </div>
                        )}
                        <div className="flex justify-between items-center mt-1.5 pt-1 border-t border-neutral-100 dark:border-neutral-700/50">
                          <div onClick={(e) => e.stopPropagation()}>
                            <DocumentationStatusBadge
                              type="order"
                              item={order}
                              canEdit={!isLocked}
                              compact={true}
                              onUpdate={(newDoc) => onUpdateOrder(order.id, { documentation_status: newDoc })}
                            />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[9px] text-neutral-400">{order.order_date || '-'}</span>
                            {order.products && order.products.length > 0 && (
                              <span className="text-[9px] bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300 px-1 py-0.5 rounded font-medium">
                                {order.products.length} szt.
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                  
                  {colOrders.length === 0 && (
                    <div className="text-center p-3 text-[10px] uppercase tracking-wider text-neutral-400 border-2 border-dashed border-neutral-200 dark:border-neutral-700 rounded-lg m-1">
                      Przeciągnij tutaj
                    </div>
                  )}
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default OrderKanban;
