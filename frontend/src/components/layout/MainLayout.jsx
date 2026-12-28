import React, { useState, useEffect } from 'react';
import { useUIStore } from '../../store/uiStore';
import { useThemeStore } from '../../store/themeStore';
import useAuthStore from '../../store/authStore';
import { motion, AnimatePresence } from 'framer-motion';
import { Menu, X, Home, FileText, Settings, LogOut, Moon, Sun, Type, Users, Package, ShoppingCart, Map, HardDrive, Wrench, ClipboardCheck, Server, Shield, Code, Maximize, Minimize, Search, CalendarDays, Calendar, MessageSquare, StickyNote, Sparkles, Database, Mail } from 'lucide-react';
import { Link, useLocation, Outlet } from 'react-router-dom';
import AppSwitcher from '../AppSwitcher';
import NotificationBell from './NotificationBell';
import LowStockNotification from './LowStockNotification';
import GlobalSearch from './GlobalSearch';
import TeamChatPanel from './TeamChatPanel';
import NotesPanel from './NotesPanel';
import useFeatureBadgeStore, { NEW_FEATURE_IDS } from '../../store/featureBadgeStore';
import axios from 'axios';
import API_URL from '../../config';
import { hasPageAccess } from '../../utils/accessConfig';

const MainLayout = () => {
  const { sidebarOpen, toggleSidebar } = useUIStore();
  const { theme, toggleTheme, fontSize, setFontSize, initTheme } = useThemeStore();
  const { user, logout, isMaintenanceMode, socket } = useAuthStore();
  const { isNew, markAsViewed } = useFeatureBadgeStore();
  const location = useLocation();

  useEffect(() => {
    initTheme();
  }, [initTheme]);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isNotesOpen, setIsNotesOpen] = useState(false);
  const [chatUnreadCount, setChatUnreadCount] = useState(0);

  const fetchUnread = async () => {
    const token = localStorage.getItem('token');
    if (!user || !token) return;
    if (document.hidden || navigator.onLine === false) return;
    try {
      const { data } = await axios.get(`${API_URL}/chat/unread-total`, {
        headers: { Authorization: `Bearer ${token}` },
        silentNetworkError: true,
      });
      setChatUnreadCount(data.count);
    } catch (error) {
      if (error.response?.status === 401) {
        useAuthStore.getState().checkAuth();
        return;
      }
      if (error?.code === 'ERR_NETWORK' || error?.code === 'ERR_CANCELED') return;
      console.error('Failed to fetch unread chat count:', error);
    }
  };

  useEffect(() => {
    fetchUnread();
    const interval = setInterval(fetchUnread, 10000); // Check every 10 seconds
    const handleResume = () => {
      if (!document.hidden && navigator.onLine !== false) fetchUnread();
    };
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('online', handleResume);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('online', handleResume);
    };
  }, [user, isChatOpen]); // Refetch when chat closes/opens

  useEffect(() => {
    if (!socket) return;
    const handleNewMessage = (msg) => {
      if (msg.receiver_id === user?.id) {
        setChatUnreadCount(prev => prev + 1);
      }
    };
    const handleReadReceipt = () => {
      fetchUnread();
    };

    socket.on('receive_message', handleNewMessage);
    socket.on('read_receipt', handleReadReceipt);
    return () => {
      socket.off('receive_message', handleNewMessage);
      socket.off('read_receipt', handleReadReceipt);
    };
  }, [socket, user]);

  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setIsSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => {
        console.error(`Error attempting to enable fullscreen: ${err.message}`);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  const navItems = [
    { pageId: 'dashboard', name: 'Dashboard', path: '/', icon: <Home size={20} /> },
    { pageId: 'clients', name: 'Klienci', path: '/clients', icon: <Users size={20} />, resource: 'clients' },
    { pageId: 'inquiries', name: 'Zapytania ofertowe', path: '/inquiries', icon: <Mail size={20} />, adminOnlyDefault: true },
    { pageId: 'orders', name: 'Zamówienia', path: '/orders', icon: <ShoppingCart size={20} />, resource: 'orders' },
    { pageId: 'map', name: 'Mapa', path: '/map', icon: <Map size={20} />, resource: 'map' },
    { pageId: 'components', name: 'Komponenty', path: '/components', icon: <HardDrive size={20} />, resource: 'components' },
    { pageId: 'products', name: 'Produkty', path: '/products', icon: <Package size={20} />, resource: 'products', badgeId: NEW_FEATURE_IDS.NAV_PRODUCTS },
    { pageId: 'issues', name: 'Usterki', path: '/issues', icon: <Wrench size={20} />, resource: 'issues' },
    { pageId: 'documents', name: 'Dokumenty', path: '/documents', icon: <FileText size={20} />, resource: 'documents' },
    { pageId: 'tests', name: 'Testy', path: '/tests', icon: <ClipboardCheck size={20} />, resource: 'tests' },
    { pageId: 'software', name: 'Oprogramowanie', path: '/software', icon: <Code size={20} />, resource: 'software' },
    { pageId: 'gantt', name: 'Schematy Gantt', path: '/gantt', icon: <CalendarDays size={20} /> },
    { pageId: 'calendar', name: 'Kalendarz', path: '/calendar', icon: <Calendar size={20} /> },
    { pageId: 'server', name: 'Serwer', path: '/server', icon: <Server size={20} />, resource: 'server' },
    { pageId: 'changelog', name: 'Co nowego', path: '/changelog', icon: <Sparkles size={20} />, badgeId: NEW_FEATURE_IDS.NAV_CHANGELOG },
    { pageId: 'settings', name: 'Ustawienia', path: '/settings', icon: <Settings size={20} /> },
  ].filter(item => {
    const resourceAllowed = !item.resource || useAuthStore.getState().hasPermission(item.resource, 'read');
    const fallbackAllowed = item.adminOnlyDefault ? false : resourceAllowed;
    return hasPageAccess(user, 'dashboard', item.pageId, fallbackAllowed);
  });

  if (user && user.is_admin) {
    // Strona Audyt Migracji tymczasowo ukryta z paska bocznego
    navItems.push({ name: 'Panel Admina', path: '/admin', icon: <Shield size={20} />, badgeId: NEW_FEATURE_IDS.NAV_ADMIN });
  }

  const cycleFontSize = () => {
    if (fontSize === 'small') setFontSize('base');
    else if (fontSize === 'base') setFontSize('large');
    else setFontSize('small');
  };

  const getInitial = () => {
    if (user?.full_name) return user.full_name.charAt(0).toUpperCase();
    if (user?.username) return user.username.charAt(0).toUpperCase();
    return 'U';
  };

  return (
    <div className="flex h-screen bg-neutral-50 dark:bg-neutral-900 overflow-hidden transition-colors duration-200 text-neutral-900 dark:text-neutral-100">
      {/* Sidebar */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.aside
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 250, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            className="bg-white dark:bg-neutral-800 border-r border-neutral-200 dark:border-neutral-700 flex flex-col h-full shadow-sm"
          >
            <div className="h-16 flex items-center gap-3 px-4 border-b border-neutral-100 dark:border-neutral-700">
              <img src="/ETA-logo-small.png" alt="ETA Logo" className="h-8 w-auto object-contain rounded-lg" />
              <span className="text-xl font-bold text-primary-600 dark:text-primary-400 whitespace-nowrap tracking-wide">DASHBOARD</span>
            </div>
            
            <nav className="flex-1 overflow-y-auto py-4 no-scrollbar">
              <ul className="space-y-1 px-2">
                {navItems.map((item) => {
                  const isActive = location.pathname === item.path;
                  return (
                    <li key={item.path}>
                      <Link
                        to={item.path}
                        onClick={() => {
                          if (item.badgeId) {
                            markAsViewed(item.badgeId);
                          }
                        }}
                        className={`flex items-center gap-3 px-3 py-2 rounded-lg transition-colors duration-200 ${
                          isActive 
                            ? 'bg-primary-50 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400 font-medium' 
                            : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-neutral-100'
                        }`}
                      >
                        {item.icon}
                        <span className="whitespace-nowrap flex-1">{item.name}</span>
                        {item.badgeId && isNew(item.badgeId) && (
                          <span className="text-[9px] font-extrabold uppercase tracking-wider bg-primary-100 text-primary-700 dark:bg-primary-900/50 dark:text-primary-300 px-1.5 py-0.5 rounded-full shrink-0">
                            Nowość
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <div className="p-4 border-t border-neutral-100 dark:border-neutral-700">
              <button 
                onClick={logout}
                className="flex items-center gap-3 px-3 py-2 w-full rounded-lg text-neutral-600 dark:text-neutral-400 hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-600 dark:hover:text-red-400 transition-colors duration-200"
              >
                <LogOut size={20} />
                <span>Wyloguj</span>
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Topbar */}
        <header className="h-16 bg-white dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700 flex items-center px-4 justify-between shadow-sm z-30 transition-colors duration-200">
          <div className="flex items-center gap-3">
            <button 
              onClick={toggleSidebar}
              className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
            >
              {sidebarOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
            <div className="hidden sm:flex items-center gap-2">
              <span className="text-xs font-medium px-2 py-1 rounded-full bg-orange-50 dark:bg-orange-900/20 text-orange-600 dark:text-orange-400 border border-orange-100 dark:border-orange-800">
                Moduł Dashboard
              </span>
            </div>
          </div>
          
          <div className="flex items-center gap-3">
            {/* Dashboard-specific tools */}
            <button
              onClick={() => setIsSearchOpen(true)}
              className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
              title="Szukaj (Ctrl+K)"
            >
              <Search size={16} />
              <span className="text-sm font-medium">Szukaj...</span>
              <kbd className="hidden md:inline-flex items-center gap-1 px-1.5 text-[10px] font-semibold text-neutral-400 bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded">
                <span className="text-xs">Ctrl</span> K
              </kbd>
            </button>
            
            <LowStockNotification />
            
            <button
              onClick={() => setIsChatOpen(true)}
              className="relative p-2 text-neutral-500 hover:text-orange-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
              title={chatUnreadCount > 0 ? `Czat Zespołu (${chatUnreadCount} nieprzeczytanych)` : 'Czat Zespołu'}
            >
              <MessageSquare size={20} className={chatUnreadCount > 0 ? 'text-orange-500' : ''} />
              {chatUnreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-orange-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center border-2 border-white dark:border-neutral-900 shadow-sm">
                  {chatUnreadCount > 99 ? '99+' : chatUnreadCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setIsNotesOpen(true)}
              className="p-2 text-neutral-500 hover:text-yellow-500 transition-colors"
              title="Moje Notatki"
            >
              <StickyNote size={20} />
            </button>

            <div className="h-5 w-px bg-neutral-200 dark:bg-neutral-700 mx-1 hidden sm:block" />

            {/* Common system controls (identical order as RCPLayout) */}
            <button
              onClick={cycleFontSize}
              className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors flex items-center gap-1"
              title="Zmień rozmiar czcionki"
            >
              <Type size={18} />
              <span className="text-xs uppercase font-bold">{fontSize === 'small' ? 'S' : fontSize === 'base' ? 'M' : 'L'}</span>
            </button>

            <button
              onClick={toggleFullscreen}
              className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
              title="Pełny ekran"
            >
              {isFullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
            </button>

            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
              title="Zmień motyw"
            >
              {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
            </button>

            <AppSwitcher />

            <NotificationBell />

            <div className="h-6 w-px bg-neutral-200 dark:bg-neutral-600 mx-2" />

            <div className="flex items-center gap-3">
              <div className="hidden sm:block text-right">
                <div className="text-sm font-semibold text-neutral-800 dark:text-neutral-100">{user?.full_name || 'Użytkownik'}</div>
                <div className="text-xs text-neutral-500 dark:text-neutral-400">@{user?.username}</div>
              </div>
              <div 
                className="w-10 h-10 rounded-full flex items-center justify-center font-bold border-2 border-white dark:border-neutral-800 shadow-sm overflow-hidden text-white bg-primary-600"
                style={user?.preferences?.avatar_color ? { backgroundColor: user.preferences.avatar_color } : {}}
              >
                {user?.preferences?.avatar_url ? (
                  <img src={`${API_URL.replace('/api', '')}${user.preferences.avatar_url}`} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  getInitial()
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Maintenance Banner */}
        {isMaintenanceMode && !user?.is_admin && (
          <div className="bg-yellow-50 dark:bg-yellow-900/20 border-b border-yellow-200 dark:border-yellow-800 px-4 py-3 flex items-center justify-center gap-3">
            <Wrench size={18} className="text-yellow-600 dark:text-yellow-500" />
            <p className="text-sm font-medium text-yellow-800 dark:text-yellow-400">
              Tryb Konserwacji włączony. Możesz przeglądać informacje, ale funkcja dodawania i edycji została zablokowana.
            </p>
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto p-6 bg-neutral-50 dark:bg-neutral-900 relative transition-colors duration-200">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3 }}
            className={`${user?.preferences?.layout_width === 'full' ? 'w-full px-4' : 'max-w-7xl mx-auto'} transition-all duration-500 ease-in-out`}
          >
            <Outlet />
          </motion.div>
        </main>
      </div>

      <GlobalSearch isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
      <TeamChatPanel isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} />
      <NotesPanel isOpen={isNotesOpen} onClose={() => setIsNotesOpen(false)} />
    </div>
  );
};

export default MainLayout;
