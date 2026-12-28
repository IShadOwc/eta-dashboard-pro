import React, { useState, useRef, useEffect } from 'react';
import { Link, useLocation, Outlet } from 'react-router-dom';
import {
  Plus, Search, MessageSquare, StickyNote, Moon, Sun, Type,
  Settings, LogOut, ChevronDown, ShieldAlert, ArrowLeft, Layers, Check,
  MoreHorizontal
} from 'lucide-react';
import AppSwitcher from '../AppSwitcher';
import NotificationBell from './NotificationBell';
import API_URL from '../../config';
import { useWarrantyUiMode } from '../warranty/warrantyUiModes';

const WarrantyCompactShell = ({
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
  const [openMenu, setOpenMenu] = useState(null); // 'more' | 'user' | null
  const headerRef = useRef(null);

  useEffect(() => {
    const onOutside = (e) => {
      if (headerRef.current && !headerRef.current.contains(e.target)) setOpenMenu(null);
    };
    if (openMenu) document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [openMenu]);

  useEffect(() => {
    setOpenMenu(null);
  }, [location.pathname]);

  const inlineItems = allowedItems.slice(0, 7);
  const overflowItems = allowedItems.slice(7);

  const isActive = (item) =>
    item.exact ? location.pathname === item.to : location.pathname.startsWith(item.to);

  return (
    <div className="flex flex-col h-screen bg-neutral-100 dark:bg-neutral-950 overflow-hidden text-neutral-900 dark:text-neutral-100">
      {/* Ultracienki pasek 44px — maksimum przestrzeni roboczej */}
      <header
        ref={headerRef}
        className="h-11 bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 px-3 flex items-center justify-between gap-2 z-30 shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0 overflow-x-auto no-scrollbar">
          <Link to="/warranty" className="flex items-center gap-1.5 shrink-0 pr-2 border-r border-neutral-200 dark:border-neutral-700">
            <img src="/ETA-logo-small.png" alt="ETA" className="h-6 w-auto object-contain rounded" />
            <span className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400 tracking-tight whitespace-nowrap">
              ETA GWARANCJE
            </span>
          </Link>

          {!isBlocked && (
            <nav className="flex items-center gap-0.5">
              {inlineItems.map((item) => {
                const active = isActive(item);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-emerald-600 text-white'
                        : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    {item.shortLabel || item.label}
                  </Link>
                );
              })}

              {overflowItems.length > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenMenu(openMenu === 'more' ? null : 'more')}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold transition-colors ${
                      openMenu === 'more' || overflowItems.some(isActive)
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                        : 'text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <MoreHorizontal size={14} />
                  </button>
                  {openMenu === 'more' && (
                    <div className="absolute left-0 top-full mt-1.5 w-52 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-xl p-1 z-50">
                      {overflowItems.map((item) => {
                        const Icon = item.icon;
                        const active = isActive(item);
                        return (
                          <Link
                            key={item.to}
                            to={item.to}
                            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
                              active
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                : 'text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700/60'
                            }`}
                          >
                            <Icon size={14} />
                            <span>{item.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </nav>
          )}
        </div>

        {/* Prawa strona: kompaktowe narzędzia */}
        <div className="flex items-center gap-1 shrink-0">
          {!isBlocked && canWrite && (
            <button
              type="button"
              onClick={onOpenNewTicket}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors"
            >
              <Plus size={13} />
              <span className="hidden sm:inline">Nowa</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSearch}
            className="p-1.5 rounded-md text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            title="Szukaj (Ctrl+K)"
          >
            <Search size={15} />
          </button>

          <button
            type="button"
            onClick={onOpenChat}
            className="relative p-1.5 rounded-md text-neutral-500 hover:text-orange-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            title="Czat"
          >
            <MessageSquare size={15} />
            {chatUnreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 bg-orange-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                {chatUnreadCount > 9 ? '9+' : chatUnreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenNotes}
            className="p-1.5 rounded-md text-neutral-500 hover:text-yellow-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            title="Notatki"
          >
            <StickyNote size={15} />
          </button>

          <AppSwitcher />
          <NotificationBell />

          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'user' ? null : 'user')}
              className="flex items-center gap-1 pl-1 pr-1 py-0.5 rounded-md hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <div
                className="w-6 h-6 rounded-full flex items-center justify-center font-bold text-[10px] text-white bg-emerald-600 shrink-0 overflow-hidden"
                style={user?.preferences?.avatar_color ? { backgroundColor: user.preferences.avatar_color } : {}}
              >
                {user?.preferences?.avatar_url ? (
                  <img src={`${API_URL.replace('/api', '')}${user.preferences.avatar_url}`} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  getInitial()
                )}
              </div>
              <ChevronDown size={12} className="text-neutral-400" />
            </button>

            {openMenu === 'user' && (
              <div className="absolute right-0 top-full mt-1.5 w-72 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-xl z-50 p-2 space-y-2">
                <div className="px-2.5 py-1.5 border-b border-neutral-100 dark:border-neutral-700">
                  <div className="text-xs font-bold truncate">{user?.full_name || user?.username}</div>
                  <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                    {me?.role_label || (user?.is_admin ? 'Administrator' : 'Koordynator')}
                  </div>
                </div>

                <div>
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1">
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
                            setOpenMenu(null);
                            if (!active) changeUiMode(m.id);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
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

                <div className="border-t border-neutral-100 dark:border-neutral-700 pt-1.5 flex items-center gap-1">
                  <button type="button" onClick={toggleTheme} className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-700">
                    {theme === 'light' ? <Moon size={13} /> : <Sun size={13} />} Motyw
                  </button>
                  <button type="button" onClick={cycleFontSize} className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-700">
                    <Type size={13} /> {fontSize === 'small' ? 'S' : fontSize === 'base' ? 'M' : 'L'}
                  </button>
                  <Link to="/warranty/settings" onClick={() => setOpenMenu(null)} className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-700">
                    <Settings size={13} /> Opcje
                  </Link>
                  <button type="button" onClick={handleLogout} className="px-2 py-1.5 rounded-lg text-[11px] font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30">
                    <LogOut size={13} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Maksymalnie gęsta, pełnoszerokościowa treść */}
      <main className="flex-1 overflow-y-auto p-2.5 sm:p-3">
        {isBlocked ? (
          <div className="max-w-lg mx-auto my-12 bg-white dark:bg-neutral-800 rounded-2xl border border-red-200 p-8 text-center shadow-lg">
            <ShieldAlert size={36} className="mx-auto mb-3 text-red-600" />
            <h2 className="text-lg font-bold mb-2">Brak dostępu do modułu Gwarancji</h2>
            <Link to="/" className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-neutral-900 text-white text-xs font-bold mt-3">
              <ArrowLeft size={14} /> Wróć do Dashboardu
            </Link>
          </div>
        ) : (
          <div className="w-full">
            <Outlet />
          </div>
        )}
      </main>
    </div>
  );
};

export default WarrantyCompactShell;
