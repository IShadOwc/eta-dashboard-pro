import React, { useState, useRef, useEffect } from 'react';
import { Link, useLocation, Outlet } from 'react-router-dom';
import {
  Plus, Search, MessageSquare, StickyNote, Moon, Sun, Type,
  Settings, LogOut, ChevronDown, ShieldAlert, ArrowLeft, Layers, Check,
  Database, MoreHorizontal, Menu, X
} from 'lucide-react';
import AppSwitcher from '../AppSwitcher';
import NotificationBell from './NotificationBell';
import API_URL from '../../config';
import { useWarrantyUiMode } from '../warranty/warrantyUiModes';

const WarrantySimpleShell = ({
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
  handleLogout,
  isFullWidth
}) => {
  const location = useLocation();
  const { uiMode, changeUiMode, modes } = useWarrantyUiMode();
  const [openMenu, setOpenMenu] = useState(null); // 'base' | 'more' | 'user' | null
  const [mobileOpen, setMobileOpen] = useState(false);
  const navRef = useRef(null);

  useEffect(() => {
    const onOutside = (e) => {
      if (navRef.current && !navRef.current.contains(e.target)) setOpenMenu(null);
    };
    if (openMenu) document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [openMenu]);

  useEffect(() => {
    setOpenMenu(null);
    setMobileOpen(false);
  }, [location.pathname]);

  const primaryIds = ['warranty_dashboard', 'warranty_tickets', 'warranty_inbox'];
  const baseIds = ['warranty_contracts', 'warranty_vendors', 'warranty_devices', 'warranty_map'];
  const moreIds = ['warranty_reports', 'warranty_settings', 'warranty_admin', 'global_admin'];

  const primaryLabels = {
    warranty_dashboard: 'Start',
    warranty_tickets: 'Sprawy',
    warranty_inbox: 'Skrzynka'
  };

  const primaryItems = allowedItems.filter((i) => primaryIds.includes(i.pageId));
  const baseItems = allowedItems.filter((i) => baseIds.includes(i.pageId));
  const moreItems = allowedItems.filter((i) => moreIds.includes(i.pageId));

  const isItemActive = (item) =>
    item.exact ? location.pathname === item.to : location.pathname.startsWith(item.to);
  const isBaseActive = baseItems.some(isItemActive);
  const isMoreActive = moreItems.some(isItemActive);

  return (
    <div className="flex flex-col h-screen bg-neutral-50 dark:bg-neutral-950 overflow-hidden text-neutral-900 dark:text-neutral-100 transition-colors duration-200">
      {/* Czysty górny pasek nawigacji — ZERO paska bocznego */}
      <header
        ref={navRef}
        className="h-16 bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 px-4 sm:px-6 flex items-center justify-between gap-4 z-30 shrink-0 shadow-2xs"
      >
        {/* Lewa strona: Logo + proste działy */}
        <div className="flex items-center gap-4 min-w-0">
          <Link to="/warranty" className="flex items-center gap-2.5 shrink-0">
            <img src="/ETA-logo-small.png" alt="ETA" className="h-8 w-auto object-contain rounded-lg" />
            <div className="hidden sm:block leading-tight">
              <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 tracking-wide">
                ETA Gwarancje
              </div>
              <div className="text-[10px] text-neutral-400 font-semibold">Widok prosty</div>
            </div>
          </Link>

          {!isBlocked && (
            <nav className="hidden lg:flex items-center gap-1 ml-2">
              {primaryItems.map((item) => {
                const Icon = item.icon;
                const active = isItemActive(item);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                        : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <Icon size={15} />
                    <span>{primaryLabels[item.pageId] || item.label}</span>
                  </Link>
                );
              })}

              {/* Dropdown: Baza wiedzy */}
              {baseItems.length > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenMenu(openMenu === 'base' ? null : 'base')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                      isBaseActive || openMenu === 'base'
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                        : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <Database size={15} />
                    <span>Baza i mapa</span>
                    <ChevronDown size={13} className={`transition-transform ${openMenu === 'base' ? 'rotate-180' : ''}`} />
                  </button>
                  {openMenu === 'base' && (
                    <div className="absolute left-0 top-full mt-2 w-60 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-xl p-1.5 z-50">
                      {baseItems.map((item) => {
                        const Icon = item.icon;
                        const active = isItemActive(item);
                        return (
                          <Link
                            key={item.to}
                            to={item.to}
                            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                              active
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                : 'text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700/60'
                            }`}
                          >
                            <Icon size={16} className={active ? 'text-emerald-600' : 'text-neutral-400'} />
                            <span>{item.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Dropdown: Więcej */}
              {moreItems.length > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenMenu(openMenu === 'more' ? null : 'more')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                      isMoreActive || openMenu === 'more'
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                        : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <MoreHorizontal size={15} />
                    <span>Więcej</span>
                    <ChevronDown size={13} className={`transition-transform ${openMenu === 'more' ? 'rotate-180' : ''}`} />
                  </button>
                  {openMenu === 'more' && (
                    <div className="absolute left-0 top-full mt-2 w-60 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-xl p-1.5 z-50">
                      {moreItems.map((item) => {
                        const Icon = item.icon;
                        const active = isItemActive(item);
                        return (
                          <Link
                            key={item.to}
                            to={item.to}
                            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                              active
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                : 'text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700/60'
                            }`}
                          >
                            <Icon size={16} className={active ? 'text-emerald-600' : 'text-neutral-400'} />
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

        {/* Prawa strona: główny przycisk akcji + minimum ikon + profil */}
        <div className="flex items-center gap-2 shrink-0">
          {!isBlocked && canWrite && (
            <button
              type="button"
              onClick={onOpenNewTicket}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors"
            >
              <Plus size={15} />
              <span className="hidden sm:inline">Zgłoś sprawę</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSearch}
            className="p-2 rounded-xl text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
            title="Szukaj (Ctrl+K)"
          >
            <Search size={18} />
          </button>

          <AppSwitcher />
          <NotificationBell />

          {/* Menu konta i przełączania widoku */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'user' ? null : 'user')}
              className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
            >
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs text-white bg-emerald-600 shrink-0 overflow-hidden"
                style={user?.preferences?.avatar_color ? { backgroundColor: user.preferences.avatar_color } : {}}
              >
                {user?.preferences?.avatar_url ? (
                  <img src={`${API_URL.replace('/api', '')}${user.preferences.avatar_url}`} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  getInitial()
                )}
              </div>
              <span className="hidden md:inline text-xs font-semibold text-neutral-700 dark:text-neutral-200 max-w-[110px] truncate">
                {user?.full_name?.split(' ')[0] || user?.username}
              </span>
              <ChevronDown size={14} className="text-neutral-400" />
            </button>

            {openMenu === 'user' && (
              <div className="absolute right-0 top-full mt-2 w-72 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-xl z-50 p-2 space-y-2">
                <div className="px-3 py-2 border-b border-neutral-100 dark:border-neutral-700">
                  <div className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                    {user?.full_name || user?.username}
                  </div>
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                    {me?.role_label || (user?.is_admin ? 'Administrator' : 'Koordynator')}
                  </div>
                </div>

                {/* Szybki wybór jednego z 3 układów */}
                <div>
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                    <Layers size={11} /> Zmień układ strony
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

                <div className="border-t border-neutral-100 dark:border-neutral-700 pt-1.5 grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => { setOpenMenu(null); onOpenChat(); }}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                  >
                    <MessageSquare size={14} className={chatUnreadCount > 0 ? 'text-orange-500' : ''} />
                    <span>Czat {chatUnreadCount > 0 ? `(${chatUnreadCount})` : ''}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setOpenMenu(null); onOpenNotes(); }}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                  >
                    <StickyNote size={14} />
                    <span>Notatki</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                  >
                    {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
                    <span>{theme === 'light' ? 'Tryb ciemny' : 'Tryb jasny'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={cycleFontSize}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                  >
                    <Type size={14} />
                    <span>Czcionka ({fontSize === 'small' ? 'S' : fontSize === 'base' ? 'M' : 'L'})</span>
                  </button>
                </div>

                <div className="border-t border-neutral-100 dark:border-neutral-700 pt-1.5 flex items-center gap-1">
                  <Link
                    to="/warranty/settings"
                    onClick={() => setOpenMenu(null)}
                    className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                  >
                    <Settings size={14} /> Ustawienia
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <LogOut size={14} /> Wyloguj
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Menu mobilne */}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="lg:hidden p-2 rounded-xl text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>

      {/* Mobilna lista linków */}
      {mobileOpen && !isBlocked && (
        <div className="lg:hidden bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 px-4 py-3 grid grid-cols-2 gap-1.5 z-20">
          {allowedItems.map((item) => {
            const Icon = item.icon;
            const active = isItemActive(item);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold ${
                  active
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                    : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                }`}
              >
                <Icon size={15} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      )}

      {/* Przestronna treść główna */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
        {isBlocked ? (
          <div className="max-w-lg mx-auto my-12 bg-white dark:bg-neutral-800 rounded-2xl border border-red-200 dark:border-red-900/60 p-8 text-center shadow-lg">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 flex items-center justify-center">
              <ShieldAlert size={36} />
            </div>
            <h2 className="text-xl font-bold text-neutral-900 dark:text-white mb-2">
              Brak dostępu do modułu Gwarancji
            </h2>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-6">
              Twoje konto ma przypisaną rolę <b className="text-red-600">Brak dostępu (zablokowany)</b>.
            </p>
            <Link
              to="/"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-xs font-bold"
            >
              <ArrowLeft size={14} /> Wróć do Dashboardu
            </Link>
          </div>
        ) : (
          <div className={isFullWidth ? 'w-full' : 'max-w-6xl mx-auto'}>
            <Outlet />
          </div>
        )}
      </main>
    </div>
  );
};

export default WarrantySimpleShell;
