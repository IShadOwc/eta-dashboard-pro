import React, { useState, useEffect } from 'react';
import { Link, useLocation, Outlet, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Menu, X, ShieldCheck, PackageCheck, AlertTriangle, FileCheck, 
  Settings, LogOut, ArrowLeft, Moon, Sun, Type, Maximize, Minimize, 
  Search, MessageSquare, StickyNote, Calendar, Shield, ShieldAlert, Mail,
  Sliders, MapPin
} from 'lucide-react';
import { useUIStore } from '../../store/uiStore';
import { useThemeStore } from '../../store/themeStore';
import useAuthStore from '../../store/authStore';
import { useWarrantyMeta } from '../warranty/common';
import { useWarrantyUiMode } from '../warranty/warrantyUiModes';
import WarrantyModeSwitcher from '../warranty/WarrantyModeSwitcher';
import NewTicketModal from '../warranty/NewTicketModal';
import WarrantyWorkspaceShell from './WarrantyWorkspaceShell';
import WarrantySimpleShell from './WarrantySimpleShell';
import WarrantyBoardShell from './WarrantyBoardShell';
import WarrantyCompactShell from './WarrantyCompactShell';
import WarrantyGuidedShell from './WarrantyGuidedShell';
import AppSwitcher from '../AppSwitcher';
import NotificationBell from './NotificationBell';
import GlobalSearch from './GlobalSearch';
import TeamChatPanel from './TeamChatPanel';
import NotesPanel from './NotesPanel';
import axios from 'axios';
import API_URL from '../../config';
import { hasPageAccess, isGlobalAdmin } from '../../utils/accessConfig';

const WarrantyLayout = () => {
  const { sidebarOpen, toggleSidebar, layoutWidth, setLayoutWidth } = useUIStore();
  const { theme, toggleTheme, fontSize, setFontSize, initTheme } = useThemeStore();
  const { user, logout, socket } = useAuthStore();
  const { me, meta, can, loading } = useWarrantyMeta();
  const { uiMode } = useWarrantyUiMode();
  const userPrefWidth = user?.preferences?.layout_width || me?.user?.preferences?.layout_width;
  const isFullWidth = layoutWidth === 'full' || userPrefWidth === 'full';
  const isAdmin = Boolean(user?.is_admin || user?.username === 'admin' || me?.is_admin || me?.role === 'administrator');
  const isBlocked = !isAdmin && !loading && (me?.blocked || me?.role === 'brak_dostepu' || me?.has_access === false);
  const canAdmin = isAdmin || (can && can('roles_admin'));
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
  const [showQuickNewTicket, setShowQuickNewTicket] = useState(false);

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
      if (error?.code === 'ERR_NETWORK' || error?.code === 'ERR_CANCELED') return;
      console.error('Failed to fetch unread chat count:', error);
    }
  };

  useEffect(() => {
    fetchUnread();
    const interval = setInterval(fetchUnread, 10000);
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
  }, [user, isChatOpen]);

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
    navigate('/login?app=warranty');
  };

  if (loading && !isAdmin) {
    return (
      <div className="flex h-screen items-center justify-center bg-neutral-50 dark:bg-neutral-900 transition-colors">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-neutral-500 dark:text-neutral-400 font-medium">Weryfikacja uprawnień do modułu Gwarancji...</p>
        </div>
      </div>
    );
  }

  const allNavItems = [
    { pageId: 'warranty_dashboard', group: 'ops', to: '/warranty', label: 'Pulpit gwarancji', shortLabel: 'Pulpit', icon: ShieldCheck, exact: true },
    { pageId: 'warranty_tickets', group: 'ops', to: '/warranty/tickets', label: 'Rejestr zgłoszeń', shortLabel: 'Zgłoszenia', icon: AlertTriangle },
    { pageId: 'warranty_inbox', group: 'ops', to: '/warranty/inbox', label: 'Skrzynka e-mail', shortLabel: 'Skrzynka', icon: Mail },
    { pageId: 'warranty_map', group: 'ops', to: '/warranty/map', label: 'Mapa obiektów i zgłoszeń', shortLabel: 'Mapa', icon: MapPin },
    { pageId: 'warranty_contracts', group: 'base', to: '/warranty/contracts', label: 'Kontrakty i SLA', shortLabel: 'Kontrakty', icon: FileCheck },
    { pageId: 'warranty_vendors', group: 'base', to: '/warranty/vendors', label: 'Producenci i dostawcy', shortLabel: 'Producenci', icon: Shield },
    { pageId: 'warranty_devices', group: 'base', to: '/warranty/devices', label: 'Karty produktów ETA', shortLabel: 'Produkty ETA', icon: PackageCheck },
    { pageId: 'warranty_reports', group: 'sys', to: '/warranty/reports', label: 'Raporty i analityka', shortLabel: 'Raporty', icon: Calendar },
    { pageId: 'warranty_settings', group: 'sys', to: '/warranty/settings', label: 'Ustawienia', shortLabel: 'Ustawienia', icon: Sliders },
    { pageId: 'warranty_admin', group: 'sys', to: '/warranty/admin', label: 'Administracja i role', shortLabel: 'Administracja', icon: Settings, adminOnly: true },
    { pageId: 'global_admin', group: 'sys', to: '/warranty/panel-admina', label: 'Panel Admina', shortLabel: 'Panel Admina', icon: ShieldAlert, globalAdminOnly: true }
  ];

  const allowedNavItems = allNavItems.filter((item) => {
    if (item.globalAdminOnly) return isGlobalAdmin(user);
    return hasPageAccess(user, 'warranty', item.pageId, !item.adminOnly || canAdmin);
  });

  const navGroups = [
    { id: 'ops', label: 'Operacje', items: allowedNavItems.filter((i) => i.group === 'ops') },
    { id: 'base', label: 'Baza i rejestry', items: allowedNavItems.filter((i) => i.group === 'base') },
    { id: 'sys', label: 'Analiza i system', items: allowedNavItems.filter((i) => i.group === 'sys') }
  ];

  const sharedShellProps = {
    navGroups,
    allowedItems: allowedNavItems,
    isBlocked,
    canWrite: Boolean(can && can('ticket_write')),
    onOpenNewTicket: () => setShowQuickNewTicket(true),
    onOpenSearch: () => setIsSearchOpen(true),
    onOpenChat: () => setIsChatOpen(true),
    onOpenNotes: () => setIsNotesOpen(true),
    chatUnreadCount,
    theme,
    toggleTheme,
    fontSize,
    cycleFontSize,
    isFullscreen,
    toggleFullscreen,
    user,
    me,
    getInitial,
    handleLogout,
    isFullWidth
  };

  if (uiMode === 'workspace') {
    return (
      <>
        <WarrantyWorkspaceShell {...sharedShellProps} />
        <GlobalSearch isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
        <TeamChatPanel isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} />
        <NotesPanel isOpen={isNotesOpen} onClose={() => setIsNotesOpen(false)} />
        {showQuickNewTicket && meta && (
          <NewTicketModal
            meta={meta}
            canManage={can('ticket_manage')}
            onClose={() => setShowQuickNewTicket(false)}
            onCreated={(t) => {
              setShowQuickNewTicket(false);
              navigate(`/warranty/tickets/${t.id}`);
            }}
          />
        )}
      </>
    );
  }

  if (uiMode === 'simple') {
    return (
      <>
        <WarrantySimpleShell {...sharedShellProps} />
        <GlobalSearch isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
        <TeamChatPanel isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} />
        <NotesPanel isOpen={isNotesOpen} onClose={() => setIsNotesOpen(false)} />
        {showQuickNewTicket && meta && (
          <NewTicketModal
            meta={meta}
            canManage={can('ticket_manage')}
            onClose={() => setShowQuickNewTicket(false)}
            onCreated={(t) => {
              setShowQuickNewTicket(false);
              navigate(`/warranty/tickets/${t.id}`);
            }}
          />
        )}
      </>
    );
  }

  if (uiMode === 'board') {
    return (
      <>
        <WarrantyBoardShell {...sharedShellProps} />
        <GlobalSearch isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
        <TeamChatPanel isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} />
        <NotesPanel isOpen={isNotesOpen} onClose={() => setIsNotesOpen(false)} />
        {showQuickNewTicket && meta && (
          <NewTicketModal
            meta={meta}
            canManage={can('ticket_manage')}
            onClose={() => setShowQuickNewTicket(false)}
            onCreated={(t) => {
              setShowQuickNewTicket(false);
              navigate(`/warranty/tickets/${t.id}`);
            }}
          />
        )}
      </>
    );
  }

  if (uiMode === 'compact') {
    return (
      <>
        <WarrantyCompactShell {...sharedShellProps} />
        <GlobalSearch isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
        <TeamChatPanel isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} />
        <NotesPanel isOpen={isNotesOpen} onClose={() => setIsNotesOpen(false)} />
        {showQuickNewTicket && meta && (
          <NewTicketModal
            meta={meta}
            canManage={can('ticket_manage')}
            onClose={() => setShowQuickNewTicket(false)}
            onCreated={(t) => {
              setShowQuickNewTicket(false);
              navigate(`/warranty/tickets/${t.id}`);
            }}
          />
        )}
      </>
    );
  }

  if (uiMode === 'guided') {
    return (
      <>
        <WarrantyGuidedShell {...sharedShellProps} />
        <GlobalSearch isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
        <TeamChatPanel isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} />
        <NotesPanel isOpen={isNotesOpen} onClose={() => setIsNotesOpen(false)} />
        {showQuickNewTicket && meta && (
          <NewTicketModal
            meta={meta}
            canManage={can('ticket_manage')}
            onClose={() => setShowQuickNewTicket(false)}
            onCreated={(t) => {
              setShowQuickNewTicket(false);
              navigate(`/warranty/tickets/${t.id}`);
            }}
          />
        )}
      </>
    );
  }

  // Opcja 1: Klasyczny (oryginalny wygląd bez zmian)
  return (
    <div className="flex h-screen bg-neutral-50 dark:bg-neutral-900 overflow-hidden transition-colors duration-200 text-neutral-900 dark:text-neutral-100">
      {/* Sidebar Modułu Gwarancji */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.aside
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 250, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="bg-white dark:bg-neutral-800 border-r border-neutral-200 dark:border-neutral-700 flex flex-col h-full shadow-sm flex-shrink-0"
          >
            {/* Logo */}
            <div className="h-16 flex items-center gap-3 px-4 border-b border-neutral-100 dark:border-neutral-700">
              <img src="/ETA-logo-small.png" alt="ETA Logo" className="h-8 w-auto object-contain rounded-lg" />
              <div className="flex flex-col">
                <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap tracking-wide leading-tight">
                  GWARANCJE
                </span>
                <span className="text-[10px] text-neutral-400 font-semibold uppercase tracking-wider">
                  ETA System
                </span>
              </div>
            </div>

            {/* Nawigacja modułu Gwarancji */}
            <nav className="flex-1 overflow-y-auto py-4">
              <div className="px-3 pb-2 text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
                Moduł Gwarancji
              </div>
              {isBlocked ? (
                <div className="p-4 mx-3 my-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs">
                  <div className="flex items-center gap-1.5 font-bold mb-1">
                    <ShieldAlert size={16} /> Dostęp zablokowany
                  </div>
                  Twoje konto ma przypisaną rolę braku dostępu do modułu Gwarancji.
                </div>
              ) : (
                <ul className="space-y-1 px-2 text-xs">
                  {allowedNavItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = item.exact 
                      ? location.pathname === item.to
                      : location.pathname.startsWith(item.to);
                    return (
                      <li key={item.to}>
                        <Link
                          to={item.to}
                          className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-150 font-semibold shadow-xs ${
                            isActive
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/40'
                              : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700/60'
                          }`}
                        >
                          <Icon size={18} className={isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-400'} />
                          <span className="whitespace-nowrap">{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </nav>

            {/* Footer */}
            <div className="p-3 border-t border-neutral-100 dark:border-neutral-700">
              <button
                onClick={handleLogout}
                className="flex items-center gap-3 px-3 py-2 w-full rounded-xl text-neutral-600 dark:text-neutral-400 hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-600 dark:hover:text-red-400 transition-colors"
              >
                <LogOut size={17} />
                <span className="text-xs font-semibold">Wyloguj</span>
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Navbar */}
        <header className="h-16 bg-white dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700 flex items-center px-4 justify-between shadow-xs z-30 transition-colors duration-200">
          <div className="flex items-center gap-3">
            <button
              onClick={toggleSidebar}
              className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
              title={sidebarOpen ? "Zwiń pasek boczny" : "Rozwiń pasek boczny"}
            >
              {sidebarOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
            
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
                <ShieldCheck size={14} className="text-emerald-500" />
                Moduł Gwarancji
              </span>
            </div>
          </div>

          {/* Narzędzia Navbaru */}
          <div className="flex items-center gap-2 sm:gap-3">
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

            <button
              onClick={() => setIsChatOpen(true)}
              className="relative p-2 text-neutral-500 hover:text-orange-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
              title={chatUnreadCount > 0 ? `Czat Zespołu (${chatUnreadCount} nieprzeczytanych)` : 'Czat Zespołu'}
            >
              <MessageSquare size={19} className={chatUnreadCount > 0 ? 'text-orange-500' : ''} />
              {chatUnreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-orange-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center border-2 border-white dark:border-neutral-900 shadow-sm">
                  {chatUnreadCount > 99 ? '99+' : chatUnreadCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setIsNotesOpen(true)}
              className="p-2 text-neutral-500 hover:text-yellow-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
              title="Moje Notatki"
            >
              <StickyNote size={19} />
            </button>

            <div className="h-5 w-px bg-neutral-200 dark:bg-neutral-700 mx-1 hidden sm:block" />

            {/* Przełącznik 3 trybów układu Gwarancji */}
            <WarrantyModeSwitcher compact />

            <button
              onClick={cycleFontSize}
              className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors flex items-center gap-1"
              title="Zmień rozmiar czcionki"
            >
              <Type size={18} />
              <span className="text-xs uppercase font-bold">{fontSize === 'small' ? 'S' : fontSize === 'base' ? 'M' : 'L'}</span>
            </button>

            <Link
              to="/warranty/settings"
              className="p-2 rounded-lg text-neutral-500 hover:text-emerald-600 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
              title="Ustawienia Gwarancji (układ, powiadomienia, przypomnienia)"
            >
              <Settings size={19} />
            </Link>

            <button
              onClick={toggleFullscreen}
              className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
              title="Pełny ekran"
            >
              {isFullscreen ? <Minimize size={19} /> : <Maximize size={19} />}
            </button>

            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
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
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                    {me?.role_label || (user?.is_admin ? 'Administrator' : 'Koordynator')}
                  </div>
                )}
              </div>
              <div 
                className="w-9 h-9 rounded-full flex items-center justify-center font-bold border-2 border-white dark:border-neutral-800 shadow-xs overflow-hidden text-white bg-emerald-600 shrink-0"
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

        {/* Treść strony */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 bg-neutral-50 dark:bg-neutral-900 relative transition-colors duration-200">
          {isBlocked ? (
            <div className="max-w-lg mx-auto my-12 bg-white dark:bg-neutral-800 rounded-2xl border border-red-200 dark:border-red-900/60 p-8 text-center shadow-lg">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 flex items-center justify-center">
                <ShieldAlert size={36} />
              </div>
              <h2 className="text-xl font-bold text-neutral-900 dark:text-white mb-2">
                Brak dostępu do modułu Gwarancji
              </h2>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-6">
                Twoje konto ma przypisaną rolę <b className="text-red-600">Brak dostępu (zablokowany)</b>. Administrator zablokował możliwość wglądu i edycji zgłoszeń, kontraktów oraz raportów gwarancyjnych.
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
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.25 }}
              className={`${isFullWidth ? 'w-full px-1 sm:px-4' : 'max-w-7xl mx-auto'} transition-all duration-300`}
            >
              <Outlet />
            </motion.div>
          )}
        </main>
      </div>

      {/* Panele pomocnicze */}
      <GlobalSearch isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
      <TeamChatPanel isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} />
      <NotesPanel isOpen={isNotesOpen} onClose={() => setIsNotesOpen(false)} />
    </div>
  );
};

export default WarrantyLayout;
