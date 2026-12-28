import React, { useState, useEffect } from 'react';
import { Link, useLocation, Outlet, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Menu, X, LayoutDashboard, Calendar, Car, CalendarClock, Wrench, Droplets,
  Package, Disc, Map as MapIcon, Settings, Sliders, ShieldAlert, LogOut, ArrowLeft,
  Moon, Sun, Type, Maximize, Minimize, Search, MessageSquare, StickyNote, Truck
} from 'lucide-react';
import { useUIStore } from '../../store/uiStore';
import { useThemeStore } from '../../store/themeStore';
import useAuthStore from '../../store/authStore';
import { useBazaMeta } from '../baza/bazaCommon';
import AppSwitcher from '../AppSwitcher';
import NotificationBell from './NotificationBell';
import GlobalSearch from './GlobalSearch';
import TeamChatPanel from './TeamChatPanel';
import NotesPanel from './NotesPanel';
import axios from 'axios';
import API_URL from '../../config';
import { hasPageAccess, isGlobalAdmin } from '../../utils/accessConfig';

const BazaLayout = () => {
  const { sidebarOpen, toggleSidebar, layoutWidth, setLayoutWidth } = useUIStore();
  const { theme, toggleTheme, fontSize, setFontSize, initTheme } = useThemeStore();
  const { user, logout, socket } = useAuthStore();
  const { me, can, loading } = useBazaMeta();

  const userPrefWidth = user?.preferences?.layout_width;
  const isFullWidth = layoutWidth === 'full' || userPrefWidth === 'full';
  const isAdmin = Boolean(user?.is_admin || user?.username === 'admin' || me?.is_admin || me?.role === 'administrator');
  const isBlocked = !isAdmin && !loading && (me?.blocked || me?.role === 'brak_dostepu' || me?.has_access === false);
  const canAdmin = isAdmin || Boolean(can && can('roles_admin'));

  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    initTheme();
  }, [initTheme]);

  useEffect(() => {
    if (userPrefWidth && userPrefWidth !== layoutWidth) {
      setLayoutWidth(userPrefWidth);
    }
  }, [userPrefWidth, layoutWidth, setLayoutWidth]);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isNotesOpen, setIsNotesOpen] = useState(false);
  const [chatUnreadCount, setChatUnreadCount] = useState(0);

  const fetchUnread = async () => {
    const token = localStorage.getItem('token');
    if (!user || !token || document.hidden || navigator.onLine === false) return;
    try {
      const { data } = await axios.get(`${API_URL}/chat/unread-total`, {
        headers: { Authorization: `Bearer ${token}` },
        silentNetworkError: true
      });
      setChatUnreadCount(data.count);
    } catch {}
  };

  useEffect(() => {
    fetchUnread();
    const interval = setInterval(fetchUnread, 12000);
    return () => clearInterval(interval);
  }, [user, isChatOpen]);

  useEffect(() => {
    if (!socket) return;
    const handleNewMessage = (msg) => {
      if (msg.receiver_id === user?.id) setChatUnreadCount((prev) => prev + 1);
    };
    socket.on('receive_message', handleNewMessage);
    socket.on('read_receipt', fetchUnread);
    return () => {
      socket.off('receive_message', handleNewMessage);
      socket.off('read_receipt', fetchUnread);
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
    const handleFullscreenChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else if (document.exitFullscreen) {
      document.exitFullscreen();
    }
  };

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

  const handleLogout = () => {
    logout();
    navigate('/login?app=baza');
  };

  if (loading && !isAdmin) {
    return (
      <div className="flex h-screen items-center justify-center bg-neutral-50 dark:bg-neutral-900 transition-colors">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-3 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-neutral-500 dark:text-neutral-400 font-medium">
            Weryfikacja uprawnień do modułu ETA Baza...
          </p>
        </div>
      </div>
    );
  }

  const allNavItems = [
    { pageId: 'baza_dashboard', group: 'Przegląd', to: '/baza', label: 'Pulpit Bazy', icon: LayoutDashboard, exact: true },
    { pageId: 'baza_calendar', group: 'Przegląd', to: '/baza/calendar', label: 'Kalendarz floty i magazynu', icon: Calendar },
    { pageId: 'baza_fleet', group: 'Flota i Sprzęt', to: '/baza/fleet', label: 'Pojazdy, koparki i przyczepy', icon: Car },
    { pageId: 'baza_reservations', group: 'Flota i Sprzęt', to: '/baza/reservations', label: 'Rezerwacje i wyjazdy', icon: CalendarClock },
    { pageId: 'baza_parts', group: 'Warsztat', to: '/baza/parts', label: 'Części samochodowe', icon: Wrench },
    { pageId: 'baza_barrels', group: 'Warsztat', to: '/baza/barrels', label: 'Beczki i płyny (Rozlew)', icon: Droplets },
    { pageId: 'baza_warehouse', group: 'Magazyn i Plac', to: '/baza/warehouse', label: 'Magazyn (Szybkie PZ / WZ)', icon: Package },
    { pageId: 'baza_drums', group: 'Magazyn i Plac', to: '/baza/drums', label: 'Bębny i szpule kablowe', icon: Disc },
    { pageId: 'baza_map2d', group: 'Magazyn i Plac', to: '/baza/map', label: 'Mapa 2D Bazy i Magazynu', icon: MapIcon },
    { pageId: 'baza_settings', group: 'System', to: '/baza/settings', label: 'Ustawienia', icon: Sliders },
    { pageId: 'baza_admin', group: 'System', to: '/baza/admin', label: 'Administracja i role', icon: Settings, adminOnly: true },
    { pageId: 'global_admin', group: 'System', to: '/baza/panel-admina', label: 'Panel Admina', icon: ShieldAlert, globalAdminOnly: true }
  ];

  const allowedNavItems = allNavItems.filter((item) => {
    if (item.globalAdminOnly) return isGlobalAdmin(user);
    if (item.adminOnly) return canAdmin && hasPageAccess(user, 'baza', item.pageId, true);
    return hasPageAccess(user, 'baza', item.pageId, true);
  });

  const groups = ['Przegląd', 'Flota i Sprzęt', 'Warsztat', 'Magazyn i Plac', 'System']
    .map((g) => ({ label: g, items: allowedNavItems.filter((i) => i.group === g) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="flex h-screen bg-neutral-50 dark:bg-neutral-900 overflow-hidden transition-colors duration-200 text-neutral-900 dark:text-neutral-100">
      {/* Sidebar */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.aside
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 260, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="bg-white dark:bg-neutral-800 border-r border-neutral-200 dark:border-neutral-700 flex flex-col h-full shadow-xs flex-shrink-0"
          >
            <div className="h-16 flex items-center gap-3 px-4 border-b border-neutral-100 dark:border-neutral-700">
              <img src="/ETA-logo-small.png" alt="ETA Logo" className="h-8 w-auto object-contain rounded-lg" />
              <div className="flex flex-col">
                <span className="text-lg font-extrabold text-amber-600 dark:text-amber-400 whitespace-nowrap tracking-wide leading-tight">
                  ETA BAZA
                </span>
                <span className="text-[10px] text-neutral-400 font-semibold uppercase tracking-wider">
                  Flota • Warsztat • Magazyn
                </span>
              </div>
            </div>

            <nav className="flex-1 overflow-y-auto py-3 space-y-4">
              {isBlocked ? (
                <div className="p-4 mx-3 my-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs">
                  <div className="flex items-center gap-1.5 font-bold mb-1">
                    <ShieldAlert size={16} /> Dostęp zablokowany
                  </div>
                  Twoje konto ma przypisaną rolę braku dostępu do modułu ETA Baza.
                </div>
              ) : (
                groups.map((grp) => (
                  <div key={grp.label}>
                    <div className="px-4 pb-1.5 text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
                      {grp.label}
                    </div>
                    <ul className="space-y-0.5 px-2 text-xs">
                      {grp.items.map((item) => {
                        const Icon = item.icon;
                        const isActive = item.exact
                          ? location.pathname === item.to
                          : location.pathname.startsWith(item.to);
                        return (
                          <li key={item.to}>
                            <Link
                              to={item.to}
                              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-150 font-semibold ${
                                isActive
                                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/50 shadow-2xs'
                                  : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700/60'
                              }`}
                            >
                              <Icon size={17} className={isActive ? 'text-amber-600 dark:text-amber-400' : 'text-neutral-400'} />
                              <span className="whitespace-nowrap truncate">{item.label}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))
              )}
            </nav>

            <div className="p-3 border-t border-neutral-100 dark:border-neutral-700">
              <button
                onClick={handleLogout}
                className="flex items-center gap-3 px-3 py-2 w-full rounded-xl text-neutral-600 dark:text-neutral-400 hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
              >
                <LogOut size={17} />
                <span className="text-xs font-semibold">Wyloguj</span>
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-16 bg-white dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700 flex items-center px-4 justify-between shadow-xs z-30 transition-colors duration-200">
          <div className="flex items-center gap-3">
            <button
              onClick={toggleSidebar}
              className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors cursor-pointer"
              title={sidebarOpen ? 'Zwiń pasek boczny' : 'Rozwiń pasek boczny'}
            >
              {sidebarOpen ? <X size={22} /> : <Menu size={22} />}
            </button>

            <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50">
              <Truck size={14} className="text-amber-500" />
              ETA Baza — Flota i Magazyn
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={() => setIsSearchOpen(true)}
              className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
              title="Szukaj (Ctrl+K)"
            >
              <Search size={16} />
              <span className="text-sm font-medium">Szukaj...</span>
              <kbd className="hidden md:inline-flex items-center gap-1 px-1.5 text-[10px] font-semibold text-neutral-400 bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded">
                Ctrl K
              </kbd>
            </button>

            <button
              onClick={() => setIsChatOpen(true)}
              className="relative p-2 text-neutral-500 hover:text-orange-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors cursor-pointer"
              title="Czat Zespołu"
            >
              <MessageSquare size={19} className={chatUnreadCount > 0 ? 'text-orange-500' : ''} />
              {chatUnreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-orange-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center border-2 border-white dark:border-neutral-900">
                  {chatUnreadCount > 99 ? '99+' : chatUnreadCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setIsNotesOpen(true)}
              className="p-2 text-neutral-500 hover:text-yellow-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors cursor-pointer"
              title="Moje Notatki"
            >
              <StickyNote size={19} />
            </button>

            <div className="h-5 w-px bg-neutral-200 dark:bg-neutral-700 mx-1 hidden sm:block" />

            <button
              onClick={cycleFontSize}
              className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors flex items-center gap-1 cursor-pointer"
              title="Zmień rozmiar czcionki"
            >
              <Type size={18} />
              <span className="text-xs uppercase font-bold">{fontSize === 'small' ? 'S' : fontSize === 'base' ? 'M' : 'L'}</span>
            </button>

            <button
              onClick={toggleFullscreen}
              className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors cursor-pointer"
              title="Pełny ekran"
            >
              {isFullscreen ? <Minimize size={19} /> : <Maximize size={19} />}
            </button>

            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors cursor-pointer"
              title="Zmień motyw"
            >
              {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
            </button>

            <AppSwitcher />
            <NotificationBell />

            <div className="h-6 w-px bg-neutral-200 dark:bg-neutral-600 mx-1" />

            <div className="flex items-center gap-2.5">
              <div className="hidden sm:block text-right">
                <div className="text-sm font-semibold text-neutral-800 dark:text-neutral-100 leading-tight">
                  {user?.full_name || user?.username || 'Użytkownik'}
                </div>
                {isBlocked ? (
                  <div className="text-[11px] text-red-600 dark:text-red-400 font-bold flex items-center gap-1 justify-end">
                    <ShieldAlert size={12} /> Brak dostępu (zablokowany)
                  </div>
                ) : (
                  <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                    {me?.role_label || (user?.is_admin ? 'Administrator' : 'Użytkownik Bazy')}
                  </div>
                )}
              </div>
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center font-bold border-2 border-white dark:border-neutral-800 shadow-xs overflow-hidden text-white bg-amber-600 shrink-0"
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

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 bg-neutral-50 dark:bg-neutral-900 relative transition-colors duration-200">
          {isBlocked ? (
            <div className="max-w-lg mx-auto my-12 bg-white dark:bg-neutral-800 rounded-2xl border border-red-200 dark:border-red-900/60 p-8 text-center shadow-lg">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 flex items-center justify-center">
                <ShieldAlert size={36} />
              </div>
              <h2 className="text-xl font-bold text-neutral-900 dark:text-white mb-2">
                Brak dostępu do modułu ETA Baza
              </h2>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-6">
                Twoje konto ma przypisaną rolę <b className="text-red-600">Brak dostępu (zablokowany)</b>. Administrator zablokował możliwość przeglądania i edycji floty, warsztatu oraz stanów magazynowych.
              </p>
              <div className="flex justify-center gap-3">
                <Link
                  to="/"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-xs font-bold hover:opacity-90 transition-opacity"
                >
                  <ArrowLeft size={14} /> Wróć do Dashboardu
                </Link>
              </div>
            </div>
          ) : (
            <motion.div
              key={location.pathname + location.search}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className={`${isFullWidth ? 'w-full px-1 sm:px-4' : 'max-w-7xl mx-auto'} transition-all duration-300`}
            >
              <Outlet />
            </motion.div>
          )}
        </main>
      </div>

      <GlobalSearch isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
      <TeamChatPanel isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} />
      <NotesPanel isOpen={isNotesOpen} onClose={() => setIsNotesOpen(false)} />
    </div>
  );
};

export default BazaLayout;
