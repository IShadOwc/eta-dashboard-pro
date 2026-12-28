import React, { useState, useEffect, useRef } from 'react';
import { AlertTriangle, HardDrive, PackageX } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import useAuthStore from '../../store/authStore';

const LowStockNotification = () => {
  const { user, checkAuth } = useAuthStore();
  const [lowStockItems, setLowStockItems] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);
  const navigate = useNavigate();

  const fetchLowStock = async () => {
    const token = localStorage.getItem('token');
    if (!token || !useAuthStore.getState().user) return;
    try {
      const res = await api.get(`/components/low-stock`);
      setLowStockItems(res.data || []);
    } catch (error) {
      if (error.response?.status === 401) {
        checkAuth();
        return;
      }
      console.error('Błąd pobierania stanów magazynowych', error);
    }
  };

  useEffect(() => {
    if (!user) return;
    fetchLowStock();
    const interval = setInterval(fetchLowStock, 60000); // Check every minute
    return () => clearInterval(interval);
  }, [user?.id]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (lowStockItems.length === 0) return null;

  return (
    <div className="relative" ref={dropdownRef}>
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 text-orange-500 hover:text-orange-600 dark:text-orange-400 dark:hover:text-orange-300 transition-colors rounded-full hover:bg-orange-50 dark:hover:bg-orange-900/20"
        title="Niski stan magazynowy"
      >
        <AlertTriangle size={20} />
        <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] flex items-center justify-center bg-red-500 text-white text-[10px] font-bold rounded-full px-1 shadow-sm">
          {lowStockItems.length}
        </span>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="absolute right-0 mt-2 w-80 bg-white dark:bg-neutral-900 rounded-xl shadow-xl border border-neutral-200 dark:border-neutral-700 overflow-hidden z-50"
          >
            <div className="p-3 border-b border-neutral-100 dark:border-neutral-800 bg-orange-50 dark:bg-orange-900/10 flex items-center gap-2">
              <PackageX className="text-orange-500" size={18} />
              <h3 className="font-semibold text-orange-700 dark:text-orange-400">Braki magazynowe</h3>
            </div>

            <div className="max-h-80 overflow-y-auto custom-scrollbar">
              {lowStockItems.map((item, index) => (
                <div 
                  key={`low-stock-${item.id}-${index}`} 
                  className="p-3 border-b border-neutral-100 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer transition-colors"
                  onClick={() => {
                    setIsOpen(false);
                    navigate('/components', { state: { openComponentId: item.id } });
                  }}
                >
                  <div className="flex gap-3">
                    <div className="mt-1 p-1.5 bg-neutral-100 dark:bg-neutral-800 rounded-lg text-neutral-500 shrink-0">
                      <HardDrive size={16} />
                    </div>
                    <div>
                      <h4 className="text-sm font-medium text-neutral-900 dark:text-neutral-100 line-clamp-2 leading-tight">
                        {item.name}
                      </h4>
                      <p className="text-xs text-neutral-500 mt-1 mb-2">
                        {item.index_code}
                      </p>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 px-1.5 py-0.5 rounded">
                          Stan: {item.current_stock}
                        </span>
                        <span className="text-neutral-500">
                          Min: {item.min_stock}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            
            <div className="p-2 border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/50 text-center">
              <button 
                onClick={() => {
                  setIsOpen(false);
                  navigate('/components');
                }}
                className="text-xs font-medium text-primary-600 hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300"
              >
                Przejdź do komponentów
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default LowStockNotification;
