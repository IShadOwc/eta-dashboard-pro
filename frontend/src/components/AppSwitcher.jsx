import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { LayoutGrid } from 'lucide-react';
import useAuthStore from '../store/authStore';
import useRCPAuthStore from '../store/rcpAuthStore';
import api from '../api/axios';
import { hasSystemAccess } from '../utils/accessConfig';

const apps = [
  {
    id: 'dashboard',
    name: 'ETA Dashboard',
    description: 'Zarządzanie projektami',
    icon: '📊',
    path: '/',
    color: '#3b82f6',
    gradient: 'linear-gradient(135deg, #3b82f6, #6366f1)',
  },
  {
    id: 'rcp',
    name: 'RCP',
    description: 'Raport Czasu Pracy',
    icon: '⏱️',
    path: '/rcp',
    color: '#8b5cf6',
    gradient: 'linear-gradient(135deg, #8b5cf6, #a78bfa)',
  },
  {
    id: 'warranty',
    name: 'Moduł Gwarancji',
    description: 'Karty gwarancyjne i serwis',
    icon: '🛡️',
    path: '/warranty',
    color: '#10b981',
    gradient: 'linear-gradient(135deg, #10b981, #059669)',
  },
  {
    id: 'baza',
    name: 'ETA Baza',
    description: 'Flota, warsztat i magazyn',
    icon: '🚛',
    path: '/baza',
    color: '#f59e0b',
    gradient: 'linear-gradient(135deg, #f59e0b, #ea580c)',
  },
];

const AppSwitcher = () => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const isRCP = location.pathname.startsWith('/rcp');
  const isWarranty = location.pathname.startsWith('/warranty') || location.pathname.startsWith('/gwarancje');
  const isBaza = location.pathname.startsWith('/baza');
  const currentAppId = isBaza ? 'baza' : (isWarranty ? 'warranty' : (isRCP ? 'rcp' : 'dashboard'));

  const dashAuth = useAuthStore((s) => s.isAuthenticated);
  const dashUser = useAuthStore((s) => s.user);
  const rcpAuth = useRCPAuthStore((s) => s.isAuthenticated);
  const rcpUser = useRCPAuthStore((s) => s.user);

  const [hasWarrantyAccess, setHasWarrantyAccess] = useState(() => {
    if (!dashAuth) return false;
    if (dashUser?.is_admin || dashUser?.username === 'admin') return true;
    const cached = sessionStorage.getItem(`warranty_access_${dashUser?.id}`);
    return cached === 'true';
  });

  const [hasBazaAccess, setHasBazaAccess] = useState(() => {
    if (!dashAuth) return false;
    if (dashUser?.is_admin || dashUser?.username === 'admin') return true;
    const cached = sessionStorage.getItem(`baza_access_${dashUser?.id}`);
    return cached === 'true';
  });

  const checkWarrantyAccess = useCallback(async () => {
    if (!dashAuth || !dashUser) {
      setHasWarrantyAccess(false);
      return;
    }
    if (dashUser.is_admin || dashUser.username === 'admin') {
      setHasWarrantyAccess(true);
      return;
    }

    try {
      const res = await api.get('/warranty/me');
      const allowed = Boolean(res.data && !res.data.blocked && res.data.role !== 'brak_dostepu' && res.data.has_access !== false);
      setHasWarrantyAccess(allowed);
      sessionStorage.setItem(`warranty_access_${dashUser.id}`, String(allowed));
    } catch {
      setHasWarrantyAccess(false);
      sessionStorage.setItem(`warranty_access_${dashUser.id}`, 'false');
    }
  }, [dashAuth, dashUser]);

  const checkBazaAccess = useCallback(async () => {
    if (!dashAuth || !dashUser) {
      setHasBazaAccess(false);
      return;
    }
    if (dashUser.is_admin || dashUser.username === 'admin') {
      setHasBazaAccess(true);
      return;
    }

    try {
      const res = await api.get('/baza/me');
      const allowed = Boolean(res.data && !res.data.blocked && res.data.role !== 'brak_dostepu' && res.data.has_access !== false);
      setHasBazaAccess(allowed);
      sessionStorage.setItem(`baza_access_${dashUser.id}`, String(allowed));
    } catch {
      setHasBazaAccess(false);
      sessionStorage.setItem(`baza_access_${dashUser.id}`, 'false');
    }
  }, [dashAuth, dashUser]);

  useEffect(() => {
    checkWarrantyAccess();
    checkBazaAccess();

    const handleAccessChange = () => {
      checkWarrantyAccess();
      checkBazaAccess();
    };
    window.addEventListener('warranty_access_changed', handleAccessChange);
    window.addEventListener('baza_access_changed', handleAccessChange);

    return () => {
      window.removeEventListener('warranty_access_changed', handleAccessChange);
      window.removeEventListener('baza_access_changed', handleAccessChange);
    };
  }, [checkWarrantyAccess, checkBazaAccess]);

  const handleToggleOpen = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen && dashAuth && !dashUser?.is_admin) {
      checkWarrantyAccess();
      checkBazaAccess();
    }
  };

  const visibleApps = apps.filter((app) => {
    if (app.id === 'dashboard') {
      return !dashAuth || hasSystemAccess(dashUser, 'dashboard');
    }
    if (app.id === 'rcp') {
      const targetUser = rcpAuth ? rcpUser : dashUser;
      return !targetUser || hasSystemAccess(targetUser, 'rcp');
    }
    if (app.id === 'warranty') {
      return hasWarrantyAccess && (!dashAuth || hasSystemAccess(dashUser, 'warranty'));
    }
    if (app.id === 'baza') {
      return hasBazaAccess && (!dashAuth || hasSystemAccess(dashUser, 'baza'));
    }
    return true;
  });

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleSwitch = (app) => {
    setOpen(false);
    if (app.id === 'rcp') {
      if (rcpAuth) navigate('/rcp');
      else navigate('/login?app=rcp');
    } else if (app.id === 'warranty') {
      if (dashAuth) navigate('/warranty');
      else navigate('/login?app=warranty');
    } else if (app.id === 'baza') {
      if (dashAuth) navigate('/baza');
      else navigate('/login?app=baza');
    } else {
      if (dashAuth) navigate('/');
      else navigate('/login?app=dashboard');
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={handleToggleOpen}
        className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
        title="Przełącz aplikację"
        id="app-switcher-btn"
      >
        <LayoutGrid size={20} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -10 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 top-12 w-76 bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-700 overflow-hidden z-50"
          >
            <div className="px-3.5 py-2.5 border-b border-neutral-100 dark:border-neutral-700 flex items-center justify-between">
              <p className="text-xs font-semibold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider">
                Aplikacje ETA
              </p>
              {dashAuth && rcpAuth && (
                <span className="text-[10px] bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 font-medium px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800/40">
                  Połączono sesje
                </span>
              )}
            </div>
            <div className="p-2 space-y-1">
              {visibleApps.map((app) => {
                const isActive = app.id === currentAppId;
                const isLoggedIn = app.id === 'rcp' ? rcpAuth : dashAuth;
                const userObj = app.id === 'rcp' ? rcpUser : dashUser;
                const userName = userObj?.full_name || (userObj?.first_name ? `${userObj.first_name} ${userObj.last_name || ''}`.trim() : userObj?.username);

                return (
                  <button
                    key={app.id}
                    onClick={() => handleSwitch(app)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-150 text-left group border ${
                      isActive
                        ? 'bg-blue-50/70 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800/50 shadow-xs'
                        : 'hover:bg-neutral-50 dark:hover:bg-neutral-700/60 border-transparent'
                    }`}
                    id={`app-switcher-${app.id}`}
                  >
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0 shadow-sm relative"
                      style={{ background: app.gradient }}
                    >
                      {app.icon}
                      {isLoggedIn && !isActive && (
                        <span
                          className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-500 border-2 border-white dark:border-neutral-800 rounded-full shadow-xs"
                          title="Aktywna sesja - przejście bez logowania"
                        />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-100 truncate">
                          {app.name}
                        </span>
                        {isActive ? (
                          <span className="text-[11px] bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-full font-medium shrink-0">
                            Bieżąca
                          </span>
                        ) : isLoggedIn ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded-full font-medium shrink-0 border border-emerald-200 dark:border-emerald-800/40">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Zalogowano
                          </span>
                        ) : (
                          <span className="text-[11px] bg-neutral-100 dark:bg-neutral-700 text-neutral-500 px-2 py-0.5 rounded-full font-medium shrink-0">
                            Zaloguj
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between mt-0.5">
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                          {isLoggedIn && !isActive && userName
                            ? `Konto: ${userName}`
                            : app.description}
                        </p>
                        {!isActive && (
                          <span className={`text-[11px] font-medium shrink-0 ml-1 transition-all group-hover:translate-x-0.5 ${
                            isLoggedIn
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-neutral-400 group-hover:text-blue-600 dark:group-hover:text-blue-400'
                          }`}>
                            {isLoggedIn ? 'Przejdź →' : 'Logowanie →'}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default AppSwitcher;
