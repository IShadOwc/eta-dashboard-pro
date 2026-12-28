import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { RefreshCw, X, Sparkles, ShieldCheck } from 'lucide-react';
import axios from 'axios';
import API_URL from '../config';
import useAuthStore from '../store/authStore';
import useRCPAuthStore from '../store/rcpAuthStore';

// Mapowanie ścieżek URL na czytelne, przyjazne nazwy stron
export const getPageName = (pathname) => {
  if (!pathname || pathname === '/' || pathname === '/dashboard') return 'Pulpit ETA';
  if (pathname.startsWith('/clients')) return 'Klienci';
  if (pathname.startsWith('/orders')) return 'Zamówienia';
  if (pathname.startsWith('/products')) return 'Produkty';
  if (pathname.startsWith('/documents')) return 'Dokumenty';
  if (pathname.startsWith('/tests')) return 'Testy';
  if (pathname.startsWith('/issues')) return 'Usterki';
  if (pathname.startsWith('/components')) return 'Komponenty';
  if (pathname.startsWith('/calendar')) return 'Kalendarz';
  if (pathname.startsWith('/global-calendar')) return 'Globalny Kalendarz';
  if (pathname.startsWith('/gantt')) return 'Schematy Gantt';
  if (pathname.startsWith('/software')) return 'Oprogramowanie';
  if (pathname.startsWith('/server')) return 'Serwer';
  if (pathname.startsWith('/admin')) return 'Panel Administratora';
  if (pathname.startsWith('/settings')) return 'Ustawienia';
  if (pathname.startsWith('/map')) return 'Mapa';
  if (pathname === '/rcp') return 'Pulpit RCP';
  if (pathname.startsWith('/rcp/entries')) return 'Moje godziny (RCP)';
  if (pathname.startsWith('/rcp/calendar')) return 'Kalendarz (RCP)';
  if (pathname.startsWith('/rcp/reports')) return 'Raporty (RCP)';
  if (pathname.startsWith('/rcp/admin/users')) return 'Użytkownicy (RCP)';
  if (pathname.startsWith('/rcp/admin/projects')) return 'Projekty i Święta (RCP)';
  if (pathname.startsWith('/rcp/schedules')) return 'Harmonogramy (RCP)';
  if (pathname.startsWith('/rcp/settings')) return 'Ustawienia (RCP)';
  if (pathname.startsWith('/rcp/worker')) return 'Raport pracownika (RCP)';
  return 'Bieżąca strona';
};

const UpdateNotificationBanner = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const socket = useAuthStore((s) => s.socket);
  const dashUser = useAuthStore((s) => s.user);
  const rcpUser = useRCPAuthStore((s) => s.user);
  const activeUser = dashUser || rcpUser;

  const [hasUpdate, setHasUpdate] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [is2faBannerDismissed, setIs2faBannerDismissed] = useState(() => {
    try {
      return localStorage.getItem('eta_2fa_info_dismissed') === 'true';
    } catch {
      return false;
    }
  });
  const [isAdmin2faSessionDismissed, setIsAdmin2faSessionDismissed] = useState(false);
  const initialServerTimeRef = useRef(null);

  const currentPageName = getPageName(location.pathname);

  // Funkcja sprawdzająca czy na serwerze zmieniła się wersja / czas startu
  const checkVersion = async () => {
    try {
      const res = await axios.get(`${API_URL}/system/version`);
      const serverTime = res.data?.serverStartTime;
      if (serverTime) {
        if (!initialServerTimeRef.current) {
          // Pierwsza inicjalizacja – zapamiętujemy czas wdrożenia, z którym klient wystartował
          initialServerTimeRef.current = serverTime;
        } else if (initialServerTimeRef.current !== serverTime) {
          // Wykryto nowszą wersję na serwerze!
          setHasUpdate(true);
        }
      }
    } catch {
      // Błąd sieci – ignorujemy cicho, sprawdzimy ponownie w kolejnym cyklu
    }
  };

  useEffect(() => {
    // 1. Sprawdzenie na starcie
    checkVersion();

    // 2. Cykliczne sprawdzanie co 45 sekund w tle
    const interval = setInterval(checkVersion, 45000);

    // 3. Nasłuchiwacz błędu dynamicznego importu (Vite Preload Error)
    const handlePreloadError = () => {
      setHasUpdate(true);
    };
    window.addEventListener('vite:preloadError', handlePreloadError);

    return () => {
      clearInterval(interval);
      window.removeEventListener('vite:preloadError', handlePreloadError);
    };
  }, []);

  // 4. Sprawdzenie przy przechodzeniu między podstronami
  useEffect(() => {
    if (!hasUpdate) {
      checkVersion();
    }
  }, [location.pathname]);

  // 5. Nasłuchiwanie zdarzenia WebSocket (np. gdy serwer lub admin wyśle powiadomienie)
  useEffect(() => {
    if (!socket) return;

    const handleSystemUpdate = () => {
      setHasUpdate(true);
      setIsDismissed(false); // Przy nowym evencie pokazujemy ponownie
    };

    socket.on('system_update', handleSystemUpdate);

    return () => {
      socket.off('system_update', handleSystemUpdate);
    };
  }, [socket]);

  const handleReload = () => {
    window.location.reload();
  };

  const isLoginOrSettings =
    location.pathname.startsWith('/login') ||
    location.pathname.startsWith('/settings') ||
    location.pathname.startsWith('/rcp/settings');

  const isAdmin = !!(activeUser && (activeUser.is_admin || activeUser.role === 'admin'));

  const hasWeakPasswordWarning = (() => {
    if (activeUser?.password_policy_warning) return true;
    try {
      return sessionStorage.getItem('eta_pw_warn') === 'true';
    } catch {
      return false;
    }
  })();

  const isAdminWithout2faOrWeakPass =
    activeUser &&
    isAdmin &&
    (!activeUser.two_factor_enabled || hasWeakPasswordWarning) &&
    !isAdmin2faSessionDismissed &&
    !isLoginOrSettings;

  const isUserWithSecurityNotice =
    activeUser &&
    !isAdmin &&
    (hasWeakPasswordWarning || !activeUser.two_factor_enabled) &&
    !is2faBannerDismissed &&
    !isLoginOrSettings;

  const show2faBanner = !hasUpdate && (isAdminWithout2faOrWeakPass || isUserWithSecurityNotice);

  if ((!hasUpdate || isDismissed) && !show2faBanner) {
    return null;
  }

  if (show2faBanner) {
    const isUrgent = isAdminWithout2faOrWeakPass || hasWeakPasswordWarning;

    let titleText = 'Nowe standardy bezpieczeństwa konta (Hasło i 2FA)';
    let badgeText = 'Ważna informacja';
    let bodyText = '';

    if (isAdmin) {
      titleText = 'Wymóg bezpieczeństwa dla Administratora (Hasło min. 10 znaków + 2FA)';
      badgeText = 'Obowiązkowe dla Admina (ISO 27001)';
      bodyText =
        'Zgodnie z polityką bezpieczeństwa ISO 27001 konta Administratora wymagają hasła o długości min. 10 znaków (małe i wielkie litery, cyfra, znak specjalny) oraz aktywacji weryfikacji dwuskładnikowej 2FA (Microsoft / Google Authenticator) w Ustawieniach.';
    } else if (hasWeakPasswordWarning) {
      titleText = 'Zalecana aktualizacja hasła (Nowy wymóg: min. 8 znaków)';
      badgeText = 'Polityka haseł';
      bodyText =
        'Twoje obecne hasło jest krótsze niż nowy standard bezpieczeństwa (wymagane min. 8 znaków, w tym litera i cyfra). Zmień hasło w Ustawieniach profilu — możesz tam również opcjonalnie włączyć ochronę 2FA.';
    } else {
      titleText = 'Nowość: Ochrona konta 2FA oraz nowy standard haseł';
      badgeText = 'Bezpieczeństwo konta';
      bodyText =
        'Wprowadziliśmy nowy standard haseł (min. 8 znaków dla pracowników, min. 10 znaków dla administratorów) oraz opcjonalną weryfikację dwuskładnikową 2FA (Microsoft / Google Authenticator) dostępną w Ustawieniach profilu.';
    }

    return (
      <AnimatePresence>
        <motion.div
          initial={{ opacity: 0, y: 40, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 40, scale: 0.96 }}
          transition={{ type: 'spring', damping: 25, stiffness: 320 }}
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[9998] w-[94%] max-w-2xl"
        >
          <div className="bg-white/95 dark:bg-neutral-900/95 backdrop-blur-md text-neutral-900 dark:text-neutral-100 border border-indigo-200 dark:border-indigo-800/60 shadow-2xl rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800/40 flex items-center justify-center shrink-0">
                <ShieldCheck size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-sm text-neutral-900 dark:text-white">
                    {titleText}
                  </span>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                      isUrgent
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                        : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    }`}
                  >
                    {badgeText}
                  </span>
                </div>
                <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-1 leading-relaxed">
                  {bodyText}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 justify-end shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-neutral-100 dark:border-neutral-800 flex-wrap">
              <button
                onClick={() => navigate('/settings')}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs sm:text-sm shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck size={15} />
                Ustawienia (Hasło / 2FA)
              </button>
              {!isUrgent && (
                <button
                  onClick={() => {
                    try {
                      localStorage.setItem('eta_2fa_info_dismissed', 'true');
                    } catch {}
                    setIs2faBannerDismissed(true);
                  }}
                  className="px-3 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-medium text-xs transition-colors cursor-pointer"
                >
                  Nie pokazuj ponownie
                </button>
              )}
              <button
                onClick={() => {
                  if (isAdminWithout2faOrWeakPass || hasWeakPasswordWarning) {
                    setIsAdmin2faSessionDismissed(true);
                    setIs2faBannerDismissed(true);
                  } else {
                    try {
                      localStorage.setItem('eta_2fa_info_dismissed', 'true');
                    } catch {}
                    setIs2faBannerDismissed(true);
                  }
                }}
                className="p-1.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors cursor-pointer"
                title={isUrgent ? 'Przypomnij przy kolejnym logowaniu' : 'Nie pokazuj ponownie'}
              >
                <X size={18} />
              </button>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    );
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 40, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 40, scale: 0.96 }}
        transition={{ type: 'spring', damping: 25, stiffness: 320 }}
        className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[9999] w-[94%] max-w-2xl"
        id="system-update-banner"
      >
        <div className="bg-white/95 dark:bg-neutral-900/95 backdrop-blur-md text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-750 shadow-2xl shadow-neutral-900/15 dark:shadow-black/50 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 transition-colors">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-orange-100 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-800/40 flex items-center justify-center shrink-0 shadow-xs">
              <RefreshCw className="animate-spin" size={20} style={{ animationDuration: '3.5s' }} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold text-sm text-neutral-900 dark:text-white flex items-center gap-1.5">
                  <Sparkles size={15} className="text-orange-500 dark:text-orange-400" />
                  Wykryto aktualizację aplikacji!
                </span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border border-orange-200/80 dark:border-orange-800/50">
                  Nowa wersja
                </span>
              </div>
              <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-1 leading-relaxed">
                Wprowadzono zmiany na stronie:{' '}
                <span className="font-semibold text-neutral-900 dark:text-white underline decoration-orange-400 underline-offset-2">
                  {currentPageName}
                </span>
                . Naciśnij <kbd className="px-1.5 py-0.5 text-[11px] font-bold font-mono bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 border border-neutral-300 dark:border-neutral-700 rounded shadow-2xs">F5</kbd> lub kliknij przycisk obok, aby odświeżyć.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 justify-end shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-neutral-100 dark:border-neutral-800">
            <button
              onClick={handleReload}
              className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 active:scale-95 text-white font-medium text-xs sm:text-sm shadow-sm hover:shadow-md transition-all flex items-center gap-2 cursor-pointer"
              id="reload-page-btn"
            >
              <RefreshCw size={15} />
              Odśwież stronę (F5)
            </button>
            <button
              onClick={() => setIsDismissed(true)}
              className="p-1.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors cursor-pointer"
              title="Odłóż na później"
              id="dismiss-update-btn"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
};

export default UpdateNotificationBanner;
