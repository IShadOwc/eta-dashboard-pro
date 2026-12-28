import React, { useState, useEffect } from 'react';
import { Link, useLocation, Outlet, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Menu, X, Home, Clock, Calendar, BarChart2, Users, Settings,
  LogOut, ChevronRight, Moon, Sun, FolderGit2, Maximize, Minimize, Type,
  CalendarClock, Shield
} from 'lucide-react';
import { useUIStore } from '../../store/uiStore';
import { useThemeStore } from '../../store/themeStore';
import useRCPAuthStore from '../../store/rcpAuthStore';
import AppSwitcher from '../AppSwitcher';
import NotificationBell from './NotificationBell';
import API_URL from '../../config';
import { hasPageAccess } from '../../utils/accessConfig';

const RCPLayout = () => {
  const { sidebarOpen, toggleSidebar } = useUIStore();
  const { theme, toggleTheme, fontSize, setFontSize, initTheme } = useThemeStore();
  const { user, logout } = useRCPAuthStore();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    initTheme();
  }, [initTheme]);

  const [isFullscreen, setIsFullscreen] = useState(false);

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

  const isAdmin = !!(user?.is_admin || user?.role === 'admin');
  const hasReportsAccess = isAdmin || 
    user?.role === 'manager' || 
    user?.role === 'kadry' || 
    user?.role === 'kierownik' || 
    !!user?.permissions?.rcp_reports?.read;

  const navItems = [];
  if (hasPageAccess(user, 'rcp', 'rcp_dashboard', true)) {
    navItems.push({ name: 'Dashboard', path: '/rcp', icon: <Home size={20} />, exact: true });
  }
  if (hasPageAccess(user, 'rcp', 'rcp_entries', true)) {
    navItems.push({ name: 'Moje godziny', path: '/rcp/entries', icon: <Clock size={20} /> });
  }
  if (hasPageAccess(user, 'rcp', 'rcp_schedules', true)) {
    navItems.push({
      name: isAdmin ? 'Harmonogramy' : 'Mój Harmonogram',
      path: '/rcp/schedules',
      icon: <CalendarClock size={20} />
    });
  }
  if (hasPageAccess(user, 'rcp', 'rcp_calendar', true)) {
    navItems.push({ name: 'Kalendarz', path: '/rcp/calendar', icon: <Calendar size={20} /> });
  }

  if (hasPageAccess(user, 'rcp', 'rcp_reports', hasReportsAccess)) {
    navItems.push({ name: 'Raporty', path: '/rcp/reports', icon: <BarChart2 size={20} /> });
  } else if (user?.id && hasPageAccess(user, 'rcp', 'rcp_reports', true)) {
    navItems.push({ name: 'Mój Raport', path: `/rcp/worker/${user.id}`, icon: <BarChart2 size={20} /> });
  }

  if (hasPageAccess(user, 'rcp', 'rcp_users', isAdmin)) {
    navItems.push({ name: 'Użytkownicy', path: '/rcp/admin/users', icon: <Users size={20} /> });
  }
  if (hasPageAccess(user, 'rcp', 'rcp_projects', isAdmin)) {
    navItems.push({ name: 'Projekty i Święta', path: '/rcp/admin/projects', icon: <FolderGit2 size={20} /> });
  }
  if (hasPageAccess(user, 'rcp', 'rcp_settings', true)) {
    navItems.push({ name: 'Ustawienia', path: '/rcp/settings', icon: <Settings size={20} /> });
  }

  if (isAdmin) {
    navItems.push({ name: 'Panel Admina', path: '/rcp/admin', icon: <Shield size={20} /> });
  }

  const isActive = (item) => {
    if (item.exact) return location.pathname === item.path;
    return location.pathname.startsWith(item.path);
  };

  const getInitial = () => {
    if (user?.full_name) return user.full_name.charAt(0).toUpperCase();
    if (user?.username) return user.username.charAt(0).toUpperCase();
    return 'U';
  };

  const handleLogout = () => {
    logout();
    navigate('/login?app=rcp');
  };

  return (
    <div className="flex h-screen bg-neutral-50 dark:bg-neutral-900 overflow-hidden transition-colors duration-200 text-neutral-900 dark:text-neutral-100">
      {/* Sidebar RCP */}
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
              <span className="text-xl font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap tracking-wide">RCP SYSTEM</span>
            </div>

            {/* Navigation */}
            <nav className="flex-1 overflow-y-auto py-4">
              <ul className="space-y-1 px-2">
                {navItems.map((item) => {
                  const active = isActive(item);
                  return (
                    <li key={item.path}>
                      <Link
                        to={item.path}
                        className={`flex items-center gap-3 px-3 py-2 rounded-lg transition-colors duration-200 ${
                          active
                            ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-medium'
                            : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-neutral-100'
                        }`}
                      >
                        <span className={active ? 'text-blue-600 dark:text-blue-400' : ''}>
                          {item.icon}
                        </span>
                        <span className="text-sm whitespace-nowrap">{item.name}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>

            {/* Footer */}
            <div className="p-4 border-t border-neutral-100 dark:border-neutral-700">
              <button
                onClick={handleLogout}
                className="flex items-center gap-3 px-3 py-2 w-full rounded-lg text-neutral-600 dark:text-neutral-400 hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-600 dark:hover:text-red-400 transition-colors duration-200"
              >
                <LogOut size={18} />
                <span className="text-sm font-medium">Wyloguj z RCP</span>
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Main content */}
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
              <span className="text-xs font-medium px-2 py-1 rounded-full bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800">
                Moduł RCP
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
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

            {/* App Switcher */}
            <AppSwitcher />

            <NotificationBell />

            <div className="h-6 w-px bg-neutral-200 dark:bg-neutral-600 mx-2" />

            {/* User info */}
            <div className="flex items-center gap-3">
              <div className="hidden sm:block text-right">
                <div className="text-sm font-semibold text-neutral-800 dark:text-neutral-100">
                  {user?.full_name || user?.username}
                </div>
                <div className="text-xs text-blue-600 dark:text-blue-400">
                  {user?.role === 'admin' ? '🛡 Admin RCP' : '👤 Pracownik'}
                </div>
              </div>
              <div 
                className="w-10 h-10 rounded-full flex items-center justify-center font-bold border-2 border-white dark:border-neutral-800 shadow-sm overflow-hidden text-white bg-blue-600 transition-all shrink-0"
                style={user?.preferences?.avatar_color ? { backgroundColor: user.preferences.avatar_color } : {}}
              >
                {user?.preferences?.avatar_url ? (
                  <img 
                    src={user.preferences.avatar_url.startsWith('http') ? user.preferences.avatar_url : `${API_URL.replace(/\/api\/?$/, '')}${user.preferences.avatar_url}`} 
                    alt="Avatar" 
                    className="w-full h-full object-cover" 
                  />
                ) : (
                  getInitial()
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto p-6 relative">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.25 }}
            className={`${user?.preferences?.layout_width === 'full' ? 'w-full px-4' : 'max-w-[1680px] w-full mx-auto px-1 sm:px-2'} transition-all duration-500 ease-in-out`}
          >
            <Outlet />
          </motion.div>
        </main>
      </div>
    </div>
  );
};

export default RCPLayout;
