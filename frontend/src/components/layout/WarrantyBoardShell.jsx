import React, { useState, useRef, useEffect } from 'react';
import { Link, useLocation, Outlet } from 'react-router-dom';
import {
  Plus, Search, MessageSquare, StickyNote, Moon, Sun, Type,
  Settings, LogOut, ChevronDown, ShieldAlert, ArrowLeft, Layers, Check,
  Grid, X
} from 'lucide-react';
import AppSwitcher from '../AppSwitcher';
import NotificationBell from './NotificationBell';
import API_URL from '../../config';
import { useWarrantyUiMode } from '../warranty/warrantyUiModes';

const WarrantyBoardShell = ({
  allowedItems,
  isBlocked,
  canWrite,
  onOpenNewTicket,
  onOpenSearch,
  onOpenChat,
  onOpenNotes,
  chatUnreadCount,
  theme,
  toggleTheme,
  fontSize,
  cycleFontSize,
  user,
  me,
  getInitial,
  handleLogout
}) => {
  const location = useLocation();
  const { uiMode, changeUiMode, modes } = useWarrantyUiMode();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [dockMoreOpen, setDockMoreOpen] = useState(false);
  const userMenuRef = useRef(null);
  const dockRef = useRef(null);

  useEffect(() => {
    const onOutside = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) setUserMenuOpen(false);
      if (dockRef.current && !dockRef.current.contains(e.target)) setDockMoreOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  useEffect(() => {
    setDockMoreOpen(false);
    setUserMenuOpen(false);
  }, [location.pathname]);

  const dockPrimaryIds = ['warranty_dashboard', 'warranty_tickets', 'warranty_inbox', 'warranty_map'];
  const dockPrimary = allowedItems.filter((i) => dockPrimaryIds.includes(i.pageId));
  const dockSecondary = allowedItems.filter((i) => !dockPrimaryIds.includes(i.pageId));

  const isActive = (item) =>
    item.exact ? location.pathname === item.to : location.pathname.startsWith(item.to);
  const activeItem = allowedItems.find(isActive);
  const isSecondaryActive = dockSecondary.some(isActive);

  return (
    <div className="flex flex-col h-screen bg-slate-100/90 dark:bg-neutral-950 overflow-hidden text-neutral-900 dark:text-neutral-100 transition-colors duration-200 relative">
      {/* Smukły górny pasek dowodzenia */}
      <header className="h-14 bg-neutral-900 dark:bg-black text-white border-b border-neutral-800 px-4 flex items-center justify-between gap-3 z-30 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Link to="/warranty" className="flex items-center gap-2.5 shrink-0">
            <img src="/ETA-logo-small.png" alt="ETA" className="h-7 w-auto object-contain rounded-lg bg-white/95 p-0.5" />
            <span className="text-sm font-extrabold tracking-wide text-emerald-400 whitespace-nowrap">
              ETA GWARANCJE
            </span>
          </Link>
          <span className="text-neutral-600 hidden sm:inline">/</span>
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-200 truncate">
            {activeItem?.icon && <activeItem.icon size={14} className="text-emerald-400 shrink-0" />}
            <span className="truncate">{activeItem?.label || 'Centrum Dowodzenia'}</span>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-300 text-xs transition-colors"
            title="Szukaj (Ctrl+K)"
          >
            <Search size={14} />
            <span>Szukaj...</span>
            <kbd className="px-1.5 py-0.5 text-[10px] bg-neutral-900 border border-neutral-700 rounded text-neutral-400">
              Ctrl K
            </kbd>
          </button>

          {!isBlocked && canWrite && (
            <button
              type="button"
              onClick={onOpenNewTicket}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-extrabold transition-colors shadow-xs"
            >
              <Plus size={15} />
              <span className="hidden sm:inline">Nowa sprawa</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenChat}
            className="relative p-2 rounded-lg text-neutral-300 hover:text-orange-400 hover:bg-neutral-800 transition-colors"
            title="Czat Zespołu"
          >
            <MessageSquare size={17} />
            {chatUnreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 bg-orange-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                {chatUnreadCount > 99 ? '99+' : chatUnreadCount}
              </span>
            )}
          </button>

          <div className="text-neutral-200 flex items-center gap-1">
            <AppSwitcher />
            <NotificationBell />
          </div>

          {/* Menu użytkownika */}
          <div className="relative" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => setUserMenuOpen((v) => !v)}
              className="flex items-center gap-1.5 pl-1 pr-1.5 py-1 rounded-xl hover:bg-neutral-800 transition-colors"
            >
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs text-white bg-emerald-600 shrink-0 overflow-hidden"
                style={user?.preferences?.avatar_color ? { backgroundColor: user.preferences.avatar_color } : {}}
              >
                {user?.preferences?.avatar_url ? (
                  <img src={`${API_URL.replace('/api', '')}${user.preferences.avatar_url}`} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  getInitial()
                )}
              </div>
              <ChevronDown size={13} className="text-neutral-400" />
            </button>

            {userMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-72 rounded-2xl bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700 shadow-2xl z-50 p-2 space-y-2">
                <div className="px-3 py-2 border-b border-neutral-100 dark:border-neutral-700">
                  <div className="text-xs font-bold truncate">{user?.full_name || user?.username}</div>
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                    {me?.role_label || (user?.is_admin ? 'Administrator' : 'Koordynator')}
                  </div>
                </div>

                <div>
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                    <Layers size={11} /> Układ interfejsu (5 opcji)
                  </div>
                  <div className="space-y-0.5">
                    {modes.map((m) => {
                      const active = m.id === uiMode;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setUserMenuOpen(false);
                            if (!active) changeUiMode(m.id);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                              : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700/60'
                          }`}
                        >
                          <span>{m.name}</span>
                          {active && <Check size={13} />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-neutral-100 dark:border-neutral-700 pt-1.5 grid grid-cols-3 gap-1">
                  <button type="button" onClick={toggleTheme} className="flex flex-col items-center gap-1 p-2 rounded-xl text-[11px] font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-700">
                    {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
                    <span>{theme === 'light' ? 'Ciemny' : 'Jasny'}</span>
                  </button>
                  <button type="button" onClick={cycleFontSize} className="flex flex-col items-center gap-1 p-2 rounded-xl text-[11px] font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-700">
                    <Type size={14} />
                    <span>Tekst: {fontSize === 'small' ? 'S' : fontSize === 'base' ? 'M' : 'L'}</span>
                  </button>
                  <button type="button" onClick={() => { setUserMenuOpen(false); onOpenNotes(); }} className="flex flex-col items-center gap-1 p-2 rounded-xl text-[11px] font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-700">
                    <StickyNote size={14} />
                    <span>Notatki</span>
                  </button>
                </div>

                <div className="border-t border-neutral-100 dark:border-neutral-700 pt-1.5 flex items-center gap-1">
                  <Link to="/warranty/settings" onClick={() => setUserMenuOpen(false)} className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-700">
                    <Settings size={14} /> Ustawienia
                  </Link>
                  <button type="button" onClick={handleLogout} className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30">
                    <LogOut size={14} /> Wyloguj
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Pełnoszerokościowa przestrzeń robocza */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-5 pb-24">
        {isBlocked ? (
          <div className="max-w-lg mx-auto my-12 bg-white dark:bg-neutral-800 rounded-2xl border border-red-200 dark:border-red-900/60 p-8 text-center shadow-lg">
            <ShieldAlert size={36} className="mx-auto mb-3 text-red-600" />
            <h2 className="text-xl font-bold mb-2">Brak dostępu do modułu Gwarancji</h2>
            <Link to="/" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-neutral-900 text-white text-xs font-bold mt-4">
              <ArrowLeft size={14} /> Wróć do Dashboardu
            </Link>
          </div>
        ) : (
          <div className="w-full max-w-[1800px] mx-auto">
            <Outlet />
          </div>
        )}
      </main>

      {/* Pływający dolny Dock nawigacyjny */}
      {!isBlocked && (
        <div ref={dockRef} className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[95vw]">
          {dockMoreOpen && dockSecondary.length > 0 && (
            <div className="mb-2.5 mx-auto w-80 sm:w-96 rounded-2xl bg-white/95 dark:bg-neutral-900/95 backdrop-blur-md border border-neutral-200 dark:border-neutral-700 shadow-2xl p-3">
              <div className="flex items-center justify-between px-1 pb-2 mb-2 border-b border-neutral-100 dark:border-neutral-800">
                <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  Baza, raporty i system
                </span>
                <button type="button" onClick={() => setDockMoreOpen(false)} className="text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200">
                  <X size={14} />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {dockSecondary.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                      }`}
                    >
                      <Icon size={15} className="shrink-0" />
                      <span className="truncate">{item.shortLabel || item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          <nav className="flex items-center gap-1 px-2 py-1.5 rounded-2xl bg-neutral-900/95 dark:bg-neutral-900/95 backdrop-blur-md border border-neutral-700/80 shadow-2xl">
            {dockPrimary.map((item) => {
              const Icon = item.icon;
              const active = isActive(item);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                    active
                      ? 'bg-emerald-500 text-neutral-950 shadow-sm'
                      : 'text-neutral-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Icon size={16} className="shrink-0" />
                  <span className="hidden sm:inline">{item.shortLabel || item.label}</span>
                </Link>
              );
            })}

            {dockSecondary.length > 0 && (
              <>
                <div className="w-px h-6 bg-neutral-700 mx-1" />
                <button
                  type="button"
                  onClick={() => setDockMoreOpen((v) => !v)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                    dockMoreOpen || isSecondaryActive
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'text-neutral-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Grid size={16} />
                  <span className="hidden sm:inline">Moduły</span>
                </button>
              </>
            )}
          </nav>
        </div>
      )}
    </div>
  );
};

export default WarrantyBoardShell;
