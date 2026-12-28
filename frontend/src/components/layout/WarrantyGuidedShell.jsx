import React, { useState, useRef, useEffect } from 'react';
import { Link, useLocation, Outlet } from 'react-router-dom';
import {
  Plus, Search, MessageSquare, StickyNote, Moon, Sun, Type,
  Settings, LogOut, ChevronDown, ShieldAlert, ArrowLeft, Layers, Check,
  Sparkles, Compass, FolderKanban, Menu, X
} from 'lucide-react';
import AppSwitcher from '../AppSwitcher';
import NotificationBell from './NotificationBell';
import API_URL from '../../config';
import { useWarrantyUiMode } from '../warranty/warrantyUiModes';

const WarrantyGuidedShell = ({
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
  const [openMenu, setOpenMenu] = useState(null); // 'catalog' | 'user' | null
  const [mobileOpen, setMobileOpen] = useState(false);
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
    setMobileOpen(false);
  }, [location.pathname]);

  const mainIds = ['warranty_dashboard', 'warranty_tickets', 'warranty_inbox', 'warranty_map'];
  const mainLabels = {
    warranty_dashboard: 'Mój Dzień',
    warranty_tickets: 'Sprawy',
    warranty_inbox: 'Poczta',
    warranty_map: 'Mapa'
  };

  const mainItems = allowedItems.filter((i) => mainIds.includes(i.pageId));
  const catalogItems = allowedItems.filter((i) => !mainIds.includes(i.pageId));

  const isActive = (item) =>
    item.exact ? location.pathname === item.to : location.pathname.startsWith(item.to);
  const isCatalogActive = catalogItems.some(isActive);

  return (
    <div className="flex flex-col h-screen bg-[#f6f8f7] dark:bg-neutral-950 overflow-hidden text-neutral-900 dark:text-neutral-100 transition-colors duration-200">
      {/* Przyjazny, przestronny górny pasek z wyśrodkowaną pigułką nawigacji */}
      <header
        ref={headerRef}
        className="h-[68px] bg-white/90 dark:bg-neutral-900/90 backdrop-blur-md border-b border-emerald-100/80 dark:border-neutral-800 px-4 sm:px-8 flex items-center justify-between gap-4 z-30 shrink-0"
      >
        {/* Lewa strona: marka + odznaka Smart Focus */}
        <div className="flex items-center gap-3 shrink-0">
          <Link to="/warranty" className="flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 p-1.5 flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
              <img src="/ETA-logo-small.png" alt="ETA" className="h-full w-auto object-contain rounded-lg bg-white p-0.5" />
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-extrabold text-neutral-900 dark:text-white tracking-tight">
                  ETA Gwarancje
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300">
                  <Sparkles size={10} /> Smart Focus
                </span>
              </div>
              <div className="text-[11px] text-neutral-400 font-medium hidden sm:block">
                Asystent prowadzenia spraw bez chaosu
              </div>
            </div>
          </Link>
        </div>

        {/* Środek: Główna pigułka nawigacyjna (tylko 4 najważniejsze miejsca + Baza i narzędzia) */}
        {!isBlocked && (
          <nav className="hidden lg:flex items-center gap-1 p-1.5 rounded-2xl bg-neutral-100/90 dark:bg-neutral-800/80 border border-neutral-200/70 dark:border-neutral-700/70">
            {mainItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition-all ${
                    active
                      ? 'bg-white dark:bg-neutral-900 text-emerald-700 dark:text-emerald-300 shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  <Icon size={15} className={active ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-400'} />
                  <span>{mainLabels[item.pageId] || item.shortLabel || item.label}</span>
                </Link>
              );
            })}

            {catalogItems.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === 'catalog' ? null : 'catalog')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition-all ${
                    isCatalogActive || openMenu === 'catalog'
                      ? 'bg-white dark:bg-neutral-900 text-emerald-700 dark:text-emerald-300 shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  <FolderKanban size={15} className={isCatalogActive ? 'text-emerald-600' : 'text-neutral-400'} />
                  <span>Katalogi i raporty</span>
                  <ChevronDown size={13} className={`transition-transform ${openMenu === 'catalog' ? 'rotate-180' : ''}`} />
                </button>

                {openMenu === 'catalog' && (
                  <div className="absolute left-1/2 -translate-x-1/2 top-full mt-2.5 w-72 rounded-3xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-2xl p-2 z-50 space-y-1">
                    <div className="px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-neutral-400">
                      Baza danych, analizy i ustawienia
                    </div>
                    {catalogItems.map((item) => {
                      const Icon = item.icon;
                      const active = isActive(item);
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs font-bold transition-colors ${
                            active
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                              : 'text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700/60'
                          }`}
                        >
                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                            active ? 'bg-emerald-600 text-white' : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-500'
                          }`}>
                            <Icon size={15} />
                          </div>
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

        {/* Prawa strona: Szukaj + Nowe zgłoszenie + Profil */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            className="hidden md:inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200/70 dark:hover:bg-neutral-700 text-neutral-500 dark:text-neutral-300 text-xs font-semibold transition-colors"
            title="Szukaj w całym systemie (Ctrl+K)"
          >
            <Search size={15} />
            <span>Szukaj...</span>
          </button>

          {!isBlocked && canWrite && (
            <button
              type="button"
              onClick={onOpenNewTicket}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-extrabold shadow-sm hover:shadow transition-all"
            >
              <Plus size={16} />
              <span className="hidden sm:inline">Nowa sprawa</span>
            </button>
          )}

          <AppSwitcher />
          <NotificationBell />

          {/* Menu użytkownika + szybki przełącznik 6 motywów */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'user' ? null : 'user')}
              className="flex items-center gap-2 pl-1.5 pr-2.5 py-1.5 rounded-2xl bg-neutral-100/80 dark:bg-neutral-800 hover:bg-neutral-200/70 dark:hover:bg-neutral-700 transition-colors"
            >
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center font-extrabold text-xs text-white bg-emerald-600 shrink-0 overflow-hidden shadow-2xs"
                style={user?.preferences?.avatar_color ? { backgroundColor: user.preferences.avatar_color } : {}}
              >
                {user?.preferences?.avatar_url ? (
                  <img src={`${API_URL.replace('/api', '')}${user.preferences.avatar_url}`} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  getInitial()
                )}
              </div>
              <ChevronDown size={14} className="text-neutral-400" />
            </button>

            {openMenu === 'user' && (
              <div className="absolute right-0 top-full mt-2.5 w-80 rounded-3xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-2xl z-50 p-3 space-y-2.5">
                <div className="px-3 py-2 border-b border-neutral-100 dark:border-neutral-700">
                  <div className="text-xs font-extrabold text-neutral-900 dark:text-white truncate">
                    {user?.full_name || user?.username}
                  </div>
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                    {me?.role_label || (user?.is_admin ? 'Administrator' : 'Koordynator')}
                  </div>
                </div>

                <div>
                  <div className="px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                    <Layers size={11} /> Wybierz motyw / wygląd (6 opcji)
                  </div>
                  <div className="space-y-1 mt-1">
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
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-2xl text-xs font-bold transition-colors ${
                            active
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                              : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700/60'
                          }`}
                        >
                          <span className="truncate">{m.name}</span>
                          {active && <Check size={14} className="text-emerald-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-neutral-100 dark:border-neutral-700 pt-2 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => { setOpenMenu(null); onOpenChat(); }}
                    className="flex items-center gap-2 px-3 py-2 rounded-2xl text-xs font-bold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                  >
                    <MessageSquare size={14} className={chatUnreadCount > 0 ? 'text-orange-500' : ''} />
                    <span>Czat {chatUnreadCount > 0 ? `(${chatUnreadCount})` : ''}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setOpenMenu(null); onOpenNotes(); }}
                    className="flex items-center gap-2 px-3 py-2 rounded-2xl text-xs font-bold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                  >
                    <StickyNote size={14} />
                    <span>Notatki</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="flex items-center gap-2 px-3 py-2 rounded-2xl text-xs font-bold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                  >
                    {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
                    <span>{theme === 'light' ? 'Tryb ciemny' : 'Tryb jasny'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={cycleFontSize}
                    className="flex items-center gap-2 px-3 py-2 rounded-2xl text-xs font-bold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                  >
                    <Type size={14} />
                    <span>Tekst ({fontSize === 'small' ? 'S' : fontSize === 'base' ? 'M' : 'L'})</span>
                  </button>
                </div>

                <div className="border-t border-neutral-100 dark:border-neutral-700 pt-2 flex items-center gap-1.5">
                  <Link
                    to="/warranty/settings"
                    onClick={() => setOpenMenu(null)}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-bold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                  >
                    <Settings size={14} /> Ustawienia
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <LogOut size={14} /> Wyloguj
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="lg:hidden p-2 rounded-2xl text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>

      {mobileOpen && !isBlocked && (
        <div className="lg:hidden bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 px-4 py-3 grid grid-cols-2 gap-1.5 z-20">
          {allowedItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-2xl text-xs font-bold ${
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

      {/* Główny obszar z przyjemnym oddechem wokół kart */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
        {isBlocked ? (
          <div className="max-w-lg mx-auto my-12 bg-white dark:bg-neutral-800 rounded-3xl border border-red-200 dark:border-red-900/60 p-8 text-center shadow-lg">
            <ShieldAlert size={36} className="mx-auto mb-3 text-red-600" />
            <h2 className="text-xl font-bold mb-2">Brak dostępu do modułu Gwarancji</h2>
            <Link to="/" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-neutral-900 text-white text-xs font-bold mt-4">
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

export default WarrantyGuidedShell;
