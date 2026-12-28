import React, { useState, useEffect, useRef } from 'react';
import { Bell, Check, ExternalLink, Trash2, CheckCircle2, Settings, X, Search, Filter } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import API_URL from '../../config';
import useAuthStore from '../../store/authStore';

const NotificationBell = () => {
  const { socket, user, checkAuth } = useAuthStore();
  const [notifications, setNotifications] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyFilter, setHistoryFilter] = useState('all'); // all, unread
  const [categoryFilter, setCategoryFilter] = useState('all'); // all, documents, chat, orders, products, etc.
  const [searchQuery, setSearchQuery] = useState('');
  const dropdownRef = useRef(null);
  const navigate = useNavigate();

  const fetchNotifications = async () => {
    const token = localStorage.getItem('token');
    if (!token || !useAuthStore.getState().user) return;
    if (document.hidden || navigator.onLine === false) return;
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const res = await axios.get(`${API_URL}/notifications`, {
        headers,
        silentNetworkError: true,
      });
      setNotifications(res.data);
    } catch (error) {
      if (error.response?.status === 401) {
        checkAuth();
        return;
      }
      if (error?.code === 'ERR_NETWORK' || error?.code === 'ERR_CANCELED') return;
      console.error('Błąd pobierania powiadomień', error);
    }
  };

  useEffect(() => {
    if (!user) return;
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 20000);
    const handleResume = () => {
      if (!document.hidden && navigator.onLine !== false) fetchNotifications();
    };
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('online', handleResume);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('online', handleResume);
    };
  }, [user?.id]);

  useEffect(() => {
    if (socket) {
      const handleNewNotification = (notification) => {
        setNotifications((prev) => [notification, ...prev]);
      };

      const handleReadChatNotifications = () => {
        setNotifications(prev => prev.map(n => n.module_type === 'chat' ? { ...n, is_read: true } : n));
      };

      socket.on('new_notification', handleNewNotification);
      socket.on('read_chat_notifications', handleReadChatNotifications);

      return () => {
        socket.off('new_notification', handleNewNotification);
        socket.off('read_chat_notifications', handleReadChatNotifications);
      };
    }
  }, [socket]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const unreadCount = notifications.filter(n => !n.is_read).length;
  const prevUnreadCount = useRef(unreadCount);

  const playNotificationSound = () => {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();

      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(600, audioCtx.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(1200, audioCtx.currentTime + 0.1);

      gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
      gainNode.gain.linearRampToValueAtTime(0.1, audioCtx.currentTime + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);

      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      oscillator.start(audioCtx.currentTime);
      oscillator.stop(audioCtx.currentTime + 0.15);
    } catch (e) {
      console.log('Audio disabled by browser policy', e);
    }
  };

  useEffect(() => {
    if (unreadCount > prevUnreadCount.current) {
      playNotificationSound();
    }
    prevUnreadCount.current = unreadCount;

    if (unreadCount > 0) {
      document.title = `(${unreadCount}) Dashboard ETA`;
    } else {
      document.title = 'Dashboard ETA';
    }
  }, [unreadCount]);

  const markAsRead = async (id, link) => {
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.put(`${API_URL}/notifications/${id}/read`, {}, { headers });
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n));
      window.dispatchEvent(new Event('notificationsRead'));

      if (link) {
        setIsOpen(false);
        // Fallback dla starych powiadomień
        if (link === '/dashboard/documents') {
          navigate('/documents');
        } else {
          navigate(link);
        }
      }
    } catch (error) {
      console.error('Błąd oznaczania jako przeczytane', error);
    }
  };

  const markAllAsRead = async () => {
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.put(`${API_URL}/notifications/read-all`, {}, { headers });
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
      window.dispatchEvent(new Event('notificationsRead'));
    } catch (error) {
      console.error('Błąd oznaczania wszystkich', error);
    }
  };

  const deleteNotification = async (id, e) => {
    e.stopPropagation();
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.delete(`${API_URL}/notifications/${id}`, { headers });
      setNotifications(prev => prev.filter(n => n.id !== id));
      window.dispatchEvent(new Event('notificationsRead'));
    } catch (error) {
      console.error('Błąd usuwania powiadomienia', error);
    }
  };

  const handleMarkAsRead = (id, e) => {
    e.stopPropagation();
    markAsRead(id, null);
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200 transition-colors rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800"
      >
        <Bell size={20} />
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full ring-2 ring-white dark:ring-neutral-900"></span>
        )}
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="absolute right-0 mt-2 w-80 bg-white dark:bg-neutral-900 rounded-xl shadow-lg border border-neutral-200 dark:border-neutral-700 overflow-hidden z-50"
          >
            <div className="p-4 border-b border-neutral-100 dark:border-neutral-800 flex justify-between items-center">
              <h3 className="font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                Powiadomienia
                <button
                  onClick={() => { setIsOpen(false); navigate('/settings'); }}
                  className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 transition-colors"
                  title="Ustawienia powiadomień"
                >
                  <Settings size={14} />
                </button>
              </h3>
              {unreadCount > 0 && (
                <button
                  onClick={markAllAsRead}
                  className="text-xs text-primary-600 hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300 flex items-center gap-1"
                >
                  <Check size={14} /> Odznacz
                </button>
              )}
            </div>

            <div className="max-h-[400px] overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-neutral-500 dark:text-neutral-400 text-sm">
                  Brak powiadomień.
                </div>
              ) : (
                notifications.map((notif, index) => (
                  <div
                    key={`notif-${notif.id}-${index}`}
                    onClick={() => markAsRead(notif.id, notif.link)}
                    className={`p-4 border-b border-neutral-100 dark:border-neutral-800/50 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors cursor-pointer flex gap-3 group relative ${!notif.is_read ? 'bg-primary-50/30 dark:bg-primary-900/10' : ''}`}
                  >
                    <div className="flex-1 min-w-0 pr-12">
                      <div className="flex justify-between items-start mb-1">
                        <h4 className={`text-sm truncate pr-2 ${!notif.is_read ? 'font-semibold text-neutral-900 dark:text-neutral-100' : 'font-medium text-neutral-700 dark:text-neutral-300'}`}>
                          {notif.title}
                        </h4>
                        {!notif.is_read && <span className="w-2 h-2 rounded-full bg-primary-500 mt-1.5 flex-shrink-0"></span>}
                      </div>
                      <p className="text-xs text-neutral-500 line-clamp-2">
                        {notif.message}
                      </p>
                      <span className="text-[10px] text-neutral-400 mt-2 block">
                        {new Date(notif.createdAt).toLocaleString()}
                      </span>
                    </div>

                    {/* Przyciski akcji */}
                    <div className="absolute right-2 top-2 flex flex-col gap-1 bg-white/80 dark:bg-neutral-800/80 p-1 rounded-lg backdrop-blur-sm">
                      {!notif.is_read && (
                        <button
                          onClick={(e) => handleMarkAsRead(notif.id, e)}
                          className="p-1.5 text-neutral-400 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/30 rounded-md transition-colors"
                          title="Oznacz jako przeczytane"
                        >
                          <CheckCircle2 size={16} />
                        </button>
                      )}
                      <button
                        onClick={(e) => deleteNotification(notif.id, e)}
                        className="p-1.5 text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors"
                        title="Usuń powiadomienie"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {notifications.length > 0 && (
              <div className="p-3 border-t border-neutral-100 dark:border-neutral-800 text-center">
                <button
                  onClick={() => { setIsOpen(false); setShowHistoryModal(true); }}
                  className="text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition-colors"
                >
                  Pełna historia powiadomień
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      {/* History Modal */}
      <AnimatePresence>
        {showHistoryModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowHistoryModal(false)}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-3xl bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl flex flex-col max-h-[85vh] overflow-hidden"
            >
              {/* Header */}
              <div className="flex items-center justify-between p-6 border-b border-neutral-200 dark:border-neutral-800">
                <div>
                  <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                    <Bell className="text-primary-500" />
                    Historia Powiadomień
                  </h2>
                  <p className="text-sm text-neutral-500 mt-1">
                    Przeglądaj, filtruj i zarządzaj wszystkimi swoimi powiadomieniami.
                  </p>
                </div>
                <button
                  onClick={() => setShowHistoryModal(false)}
                  className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Toolbar */}
              <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-[#181818] flex flex-col gap-4">
                <div className="flex flex-col sm:flex-row gap-4 items-center justify-between w-full">
                  <div className="flex bg-neutral-200/50 dark:bg-neutral-800 p-1 rounded-lg">
                    <button
                      onClick={() => setHistoryFilter('all')}
                      className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${historyFilter === 'all' ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-white shadow-sm' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'}`}
                    >
                      Wszystkie
                    </button>
                    <button
                      onClick={() => setHistoryFilter('unread')}
                      className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${historyFilter === 'unread' ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-white shadow-sm' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'}`}
                    >
                      Nieprzeczytane ({unreadCount})
                    </button>
                  </div>

                  <div className="flex items-center gap-3 w-full sm:w-auto">
                    <div className="relative flex-1 sm:w-64">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={16} />
                      <input
                        type="text"
                        placeholder="Szukaj powiadomień..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-9 pr-4 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                      />
                    </div>
                    {unreadCount > 0 && (
                      <button
                        onClick={markAllAsRead}
                        className="flex-shrink-0 px-3 py-2 text-sm font-medium text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/30 rounded-lg transition-colors flex items-center gap-2"
                      >
                        <Check size={16} /> Odznacz
                      </button>
                    )}
                  </div>
                </div>

                {/* Category Filters */}
                <div className="flex flex-wrap items-center gap-2">
                  <Filter size={14} className="text-neutral-400 mr-1" />
                  {[
                    { id: 'all', label: 'Wszystkie moduły' },
                    ...(notifications.some(n => n.module_type === 'warranty') || user?.is_admin ? [{ id: 'warranty', label: 'Gwarancje' }] : []),
                    { id: 'chat', label: 'Czat' },
                    { id: 'documents', label: 'Dokumenty' },
                    { id: 'orders', label: 'Zamówienia' },
                    { id: 'products', label: 'Produkty' },
                    { id: 'software', label: 'Oprogramowanie' },
                    { id: 'issues', label: 'Usterki' }
                  ].map(cat => (
                    <button
                      key={cat.id}
                      onClick={() => setCategoryFilter(cat.id)}
                      className={`px-3 py-1 text-xs rounded-full transition-colors border ${categoryFilter === cat.id
                          ? 'bg-primary-100 border-primary-200 text-primary-700 dark:bg-primary-900/40 dark:border-primary-800 dark:text-primary-400 font-medium'
                          : 'bg-white border-neutral-200 text-neutral-600 hover:bg-neutral-50 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-700'
                        }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* List */}
              <div className="flex-1 overflow-y-auto p-2">
                {(() => {
                  const filtered = notifications.filter(n => {
                    if (historyFilter === 'unread' && n.is_read) return false;

                    if (categoryFilter !== 'all') {
                      if (n.module_type !== categoryFilter) return false;
                    }

                    if (searchQuery) {
                      const q = searchQuery.toLowerCase();
                      return n.title.toLowerCase().includes(q) || n.message.toLowerCase().includes(q);
                    }
                    return true;
                  });

                  if (filtered.length === 0) {
                    return (
                      <div className="h-full flex flex-col items-center justify-center text-neutral-400 p-8 text-center">
                        <Bell size={48} className="mb-4 text-neutral-300 dark:text-neutral-700 opacity-50" />
                        <p className="text-lg font-medium text-neutral-500">Brak powiadomień</p>
                        <p className="text-sm mt-1">Nie znaleziono powiadomień spełniających kryteria.</p>
                      </div>
                    );
                  }

                  return filtered.map(notif => (
                    <div
                      key={`hist-${notif.id}`}
                      onClick={() => {
                        markAsRead(notif.id, notif.link);
                        if (notif.link) setShowHistoryModal(false);
                      }}
                      className={`m-2 p-4 rounded-xl border transition-all cursor-pointer group relative ${!notif.is_read ? 'bg-primary-50/50 dark:bg-primary-900/10 border-primary-100 dark:border-primary-900/30 shadow-sm' : 'bg-white dark:bg-neutral-800/50 border-neutral-100 dark:border-neutral-800 hover:border-neutral-200 dark:hover:border-neutral-700'}`}
                    >
                      <div className="flex gap-4">
                        <div className={`mt-1 flex-shrink-0 w-2 h-2 rounded-full ${!notif.is_read ? 'bg-primary-500 shadow-[0_0_8px_rgba(59,130,246,0.5)]' : 'bg-transparent'}`} />
                        <div className="flex-1">
                          <h4 className={`text-base pr-8 ${!notif.is_read ? 'font-semibold text-neutral-900 dark:text-neutral-100' : 'font-medium text-neutral-700 dark:text-neutral-300'}`}>
                            {notif.title}
                          </h4>
                          <p className={`mt-1 text-sm ${!notif.is_read ? 'text-neutral-600 dark:text-neutral-400' : 'text-neutral-500 dark:text-neutral-500'}`}>
                            {notif.message}
                          </p>
                          <div className="mt-3 flex items-center gap-4 text-xs text-neutral-400">
                            <span>{new Date(notif.createdAt).toLocaleString()}</span>
                            {notif.link && (
                              <span className="flex items-center gap-1 text-primary-500">
                                Przejdź <ExternalLink size={12} />
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Hover Actions */}
                        <div className="absolute right-4 top-4 flex items-center gap-2">
                          {!notif.is_read && (
                            <button
                              onClick={(e) => handleMarkAsRead(notif.id, e)}
                              className="p-2 text-neutral-400 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/30 rounded-lg transition-colors bg-white dark:bg-neutral-800 shadow-sm"
                              title="Oznacz jako przeczytane"
                            >
                              <CheckCircle2 size={16} />
                            </button>
                          )}
                          <button
                            onClick={(e) => deleteNotification(notif.id, e)}
                            className="p-2 text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-colors bg-white dark:bg-neutral-800 shadow-sm"
                            title="Usuń powiadomienie"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ));
                })()}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default NotificationBell;
