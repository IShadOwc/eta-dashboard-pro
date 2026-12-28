import React, { useState, useRef, useEffect } from 'react';
import { Link, useLocation, Outlet } from 'react-router-dom';
import {
  ShieldCheck, Plus, Search, MessageSquare, StickyNote, Moon, Sun,
  Type, Maximize, Minimize, Settings, LogOut, ChevronDown, PanelLeftClose,
  PanelLeftOpen, ShieldAlert, ArrowLeft, Layers, Check
} from 'lucide-react';
import AppSwitcher from '../AppSwitcher';
import NotificationBell from './NotificationBell';
import API_URL from '../../config';
import { useWarrantyUiMode } from '../warranty/warrantyUiModes';

const WarrantyWorkspaceShell = ({
  navGroups,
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
  isFullscreen,
  toggleFullscreen,
  user,
  me,
  getInitial,
  handleLogout,
  isFullWidth
}) => {
  const location = useLocation();
  const { uiMode, changeUiMode, modes } = useWarrantyUiMode();
  const [railExpanded, setRailExpanded] = useState(true);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef(null);

  useEffect(() => {
    const onOutside = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) setUserMenuOpen(false);
    };
    if (userMenuOpen) document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [userMenuOpen]);

  const allItems = navGroups.flatMap((g) => g.items);
  const activeItem = allItems.find((item) =>
    item.exact ? location.pathname === item.to : location.pathname.startsWith(item.to)
  );
  const isTicketsSplit = location.pathname === '/warranty/tickets';

  return (
    <div className="flex h-screen bg-neutral-100/80 dark:bg-neutral-950 overflow-hidden text-neutral-900 dark:text-neutral-100 transition-colors duration-200">
      {/* Pogrupowany pasek boczny (rail / rozkładany) */}
      <aside
        className={`${
          railExpanded ? 'w-60' : 'w-[70px]'
        } bg-white dark:bg-neutral-900 border-r border-neutral-200 dark:border-neutral-800 flex flex-col h-full shrink-0 transition-all duration-200 z-30`}
      >
        {/* Górna część: logo + zwijanie */}
        <div className={`border-b border-neutral-100 dark:border-neutral-800 flex items-center transition-all ${
          railExpanded ? 'h-14 justify-between px-3' : 'flex-col justify-center gap-1.5 py-2.5 px-2'
        }`}>
          <Link to="/warranty" className="flex items-center gap-2.5 min-w-0">
            <img
              src="/ETA-logo-small.png"
              alt="ETA"
              className={`${railExpanded ? 'h-8' : 'h-10 w-10'} object-contain rounded-lg shrink-0 transition-all`}
            />
            {railExpanded && (
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 tracking-wide truncate leading-tight">
                  ETA GWARANCJE
                </div>
                <div className="text-[10px] text-neutral-400 font-semibold uppercase tracking-wider truncate">
                  Stanowisko pracy
                </div>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setRailExpanded((v) => !v)}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors shrink-0"
            title={railExpanded ? 'Zwiń do paska ikon' : 'Rozwiń nawigację'}
          >
            {railExpanded ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
          </button>
        </div>

        {/* Stały przycisk + Nowe zgłoszenie */}
        {!isBlocked && canWrite && (
          <div className="p-2.5 border-b border-neutral-100 dark:border-neutral-800">
            <button
              type="button"
              onClick={onOpenNewTicket}
              title="Nowe zgłoszenie gwarancyjne"
              className={`w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs transition-colors ${
                railExpanded ? 'px-3 py-2.5 text-xs' : 'p-2.5'
              }`}
            >
              <Plus size={16} className="shrink-0" />
              {railExpanded && <span className="whitespace-nowrap">Nowe zgłoszenie</span>}
            </button>
          </div>
        )}

        {/* Pogrupowana nawigacja */}
        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-4">
          {isBlocked ? (
            <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs">
              <ShieldAlert size={16} className="mx-auto mb-1" />
              {railExpanded && <p className="text-center font-semibold">Brak dostępu</p>}
            </div>
          ) : (
            navGroups
              .filter((g) => g.items.length > 0)
              .map((group) => (
                <div key={group.id}>
                  {railExpanded ? (
                    <div className="px-2.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                      {group.label}
                    </div>
                  ) : (
                    <div className="h-px bg-neutral-200 dark:bg-neutral-800 mx-2 my-2" />
                  )}
                  <ul className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = item.exact
                        ? location.pathname === item.to
                        : location.pathname.startsWith(item.to);
                      return (
                        <li key={item.to}>
                          <Link
                            to={item.to}
                            title={item.label}
                            className={`flex items-center gap-2.5 rounded-xl transition-all text-xs font-semibold ${
                              railExpanded ? 'px-2.5 py-2' : 'justify-center py-2.5'
                            } ${
                              isActive
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-neutral-100'
                            }`}
                          >
                            <Icon size={17} className="shrink-0" />
                            {railExpanded && <span className="truncate">{item.shortLabel || item.label}</span>}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))
          )}
        </nav>

        {/* Stopka raila */}
        <div className="p-2 border-t border-neutral-100 dark:border-neutral-800">
          <button
            type="button"
            onClick={handleLogout}
            title="Wyloguj"
            className={`w-full flex items-center gap-2.5 rounded-xl text-neutral-500 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-600 dark:hover:text-red-400 transition-colors text-xs font-semibold ${
              railExpanded ? 'px-2.5 py-2' : 'justify-center py-2.5'
            }`}
          >
            <LogOut size={16} className="shrink-0" />
            {railExpanded && <span>Wyloguj</span>}
          </button>
        </div>
      </aside>

      {/* Główny obszar */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Czysty, uporządkowany Topbar */}
        <header className="h-14 bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between px-4 gap-3 z-20 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-800 dark:text-neutral-100 truncate">
              {activeItem?.icon && <activeItem.icon size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />}
              <span className="truncate">{activeItem?.label || 'Moduł Gwarancji'}</span>
            </span>
            <span className="hidden lg:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50">
              Tryb Helpdesk
            </span>
          </div>

          {/* Centralna wyszukiwarka */}
          <button
            type="button"
            onClick={onOpenSearch}
            className="hidden sm:flex items-center gap-2.5 w-full max-w-sm px-3 py-1.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-neutral-200/80 dark:border-neutral-700 text-neutral-500 hover:border-emerald-400 transition-colors text-xs"
            title="Szybkie wyszukiwanie (Ctrl+K)"
          >
            <Search size={14} className="shrink-0" />
            <span className="flex-1 text-left truncate">Szukaj sprawy, umowy, obiektu...</span>
            <kbd className="px-1.5 py-0.5 text-[10px] font-semibold bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded">
              Ctrl K
            </kbd>
          </button>

          {/* Prawa strona: tylko najpotrzebniejsze ikony + menu użytkownika */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenChat}
              className="relative p-2 text-neutral-500 hover:text-orange-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
              title="Czat Zespołu"
            >
              <MessageSquare size={18} className={chatUnreadCount > 0 ? 'text-orange-500' : ''} />
              {chatUnreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 bg-orange-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                  {chatUnreadCount > 99 ? '99+' : chatUnreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenNotes}
              className="p-2 text-neutral-500 hover:text-yellow-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
              title="Moje Notatki"
            >
              <StickyNote size={18} />
            </button>

            <AppSwitcher />
            <NotificationBell />

            {/* Menu użytkownika (tu schowane narzędzia pomocnicze + przełącznik trybów) */}
            <div className="relative pl-1" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen((v) => !v)}
                className="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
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
                <ChevronDown size={14} className="text-neutral-400 hidden sm:block" />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-72 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-xl z-50 p-2 space-y-2">
                  <div className="px-3 py-2 border-b border-neutral-100 dark:border-neutral-700">
                    <div className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                      {user?.full_name || user?.username}
                    </div>
                    <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                      {me?.role_label || (user?.is_admin ? 'Administrator' : 'Koordynator')}
                    </div>
                  </div>

                  {/* Szybkie przełączanie 3 trybów */}
                  <div>
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                      <Layers size={11} /> Układ interfejsu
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

                  {/* Narzędzia widoku */}
                  <div className="border-t border-neutral-100 dark:border-neutral-700 pt-1.5 grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="flex flex-col items-center gap-1 p-2 rounded-xl text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                    >
                      {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
                      <span>{theme === 'light' ? 'Ciemny' : 'Jasny'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={cycleFontSize}
                      className="flex flex-col items-center gap-1 p-2 rounded-xl text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                    >
                      <Type size={15} />
                      <span>Tekst: {fontSize === 'small' ? 'S' : fontSize === 'base' ? 'M' : 'L'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={toggleFullscreen}
                      className="flex flex-col items-center gap-1 p-2 rounded-xl text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                    >
                      {isFullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
                      <span>Ekran</span>
                    </button>
                  </div>

                  <div className="border-t border-neutral-100 dark:border-neutral-700 pt-1.5 flex items-center gap-1">
                    <Link
                      to="/warranty/settings"
                      onClick={() => setUserMenuOpen(false)}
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
          </div>
        </header>

        {/* Treść główna */}
        <main className={`flex-1 overflow-y-auto ${isTicketsSplit ? 'p-3 sm:p-4' : 'p-4 sm:p-5'}`}>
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
            <div className={isTicketsSplit || isFullWidth ? 'w-full' : 'max-w-[1440px] mx-auto'}>
              <Outlet />
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default WarrantyWorkspaceShell;
