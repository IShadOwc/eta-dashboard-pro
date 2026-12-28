import React, { useState, useEffect } from 'react';
import {
  X,
  Settings,
  Palette,
  ShieldCheck,
  KeyRound,
  Users,
  Sun,
  Moon,
  Copy,
  Check,
  Search,
  Lock,
  Radio,
  UserCheck
} from 'lucide-react';
import toast from 'react-hot-toast';
import executiveApi, { setStoredExecToken } from '../../api/executiveAxios';
import { useThemeStore } from '../../store/themeStore';
import { generateQrSvgDataUrl } from '../../utils/qrCodeSvg';

const ExecutiveSettingsModal = ({
  isOpen,
  onClose,
  user,
  onUserRefresh,
  liveEnabled,
  setLiveEnabled,
  liveIntervalSec,
  setLiveIntervalSec
}) => {
  const { theme, toggleTheme, fontSize, setFontSize } = useThemeStore();
  const isSuperAdmin = Number(user?.id) === 1 || Boolean(user?.is_super_admin);

  const [activeTab, setActiveTab] = useState('general');

  // 2FA states
  const [setupData, setSetupData] = useState(null);
  const [totpCode, setTotpCode] = useState('');
  const [disableConfirm, setDisableConfirm] = useState('');
  const [secLoading, setSecLoading] = useState(false);

  // Password states
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdLoading, setPwdLoading] = useState(false);

  // Access management (only ID 1)
  const [usersList, setUsersList] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setSetupData(null);
      setTotpCode('');
      setDisableConfirm('');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    }
  }, [isOpen]);

  const fetchAccessUsers = async () => {
    if (!isSuperAdmin) return;
    setUsersLoading(true);
    try {
      const { data } = await executiveApi.get('/access/users');
      setUsersList(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd pobierania listy kont');
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && activeTab === 'access' && isSuperAdmin) {
      fetchAccessUsers();
    }
  }, [isOpen, activeTab, isSuperAdmin]);

  if (!isOpen) return null;

  const start2faSetup = async () => {
    setSecLoading(true);
    try {
      const { data } = await executiveApi.post('/auth/2fa/setup');
      setSetupData({
        secret: data.secret,
        qrDataUrl: generateQrSvgDataUrl(data.otpauth_url)
      });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd generowania klucza 2FA');
    } finally {
      setSecLoading(false);
    }
  };

  const handleEnable2fa = async (e) => {
    e.preventDefault();
    if (!setupData?.secret || totpCode.replace(/\s+/g, '').length < 6) return;
    setSecLoading(true);
    try {
      await executiveApi.post('/auth/2fa/enable', {
        secret: setupData.secret,
        code: totpCode.replace(/\s+/g, '')
      });
      toast.success('Weryfikacja dwuskładnikowa (2FA) została włączona');
      setSetupData(null);
      setTotpCode('');
      onUserRefresh?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Nieprawidłowy kod 2FA');
    } finally {
      setSecLoading(false);
    }
  };

  const handleDisable2fa = async (e) => {
    e.preventDefault();
    if (!disableConfirm.trim()) return;
    setSecLoading(true);
    try {
      await executiveApi.post('/auth/2fa/disable', {
        current_password: disableConfirm,
        code: disableConfirm
      });
      toast.success('Wyłączono weryfikację dwuskładnikową 2FA');
      setDisableConfirm('');
      onUserRefresh?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Nieprawidłowe hasło lub kod 2FA');
    } finally {
      setSecLoading(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      return toast.error('Nowe hasła nie są identyczne');
    }
    setPwdLoading(true);
    try {
      const { data } = await executiveApi.put('/auth/password', {
        current_password: currentPassword,
        new_password: newPassword
      });
      if (data?.token) setStoredExecToken(data.token);
      toast.success('Hasło zostało zmienione');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Nie udało się zmienić hasła');
    } finally {
      setPwdLoading(false);
    }
  };

  const toggleUserAccess = async (targetUser) => {
    if (Number(targetUser.id) === 1) return;
    const nextState = !targetUser.is_executive;
    try {
      const { data } = await executiveApi.put(`/access/users/${targetUser.id}`, {
        is_executive: nextState
      });
      toast.success(data.message || 'Zaktualizowano dostęp');
      setUsersList((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, is_executive: nextState } : u))
      );
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd zmiany uprawnień');
    }
  };

  const loginUrl = `${window.location.origin}/zarzad/login`;
  const filteredUsers = usersList.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(u.full_name || '').toLowerCase().includes(q) ||
      String(u.username || '').toLowerCase().includes(q) ||
      String(u.email || '').toLowerCase().includes(q)
    );
  });

  const navItems = [
    { id: 'general', label: 'Wygląd i Live', desc: 'Motyw, skala, odświeżanie', icon: Palette },
    {
      id: 'security',
      label: 'Bezpieczeństwo',
      desc: user?.two_factor_enabled ? '2FA aktywne • Hasło' : 'Konfiguracja 2FA i hasła',
      icon: KeyRound
    },
    ...(isSuperAdmin
      ? [{ id: 'access', label: 'Dostęp Zarządu', desc: 'Uprawnienia kont (ID 1)', icon: Users }]
      : [])
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-2xl w-full max-w-3xl max-h-[86vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 w-full bg-gradient-to-r from-primary-500 via-primary-600 to-amber-500 shrink-0" />

        {/* Nagłówek */}
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-700 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary-50 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400 flex items-center justify-center">
              <Settings size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-neutral-900 dark:text-white leading-tight">
                Ustawienia Panelu Zarządu
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {user?.full_name || user?.username} (@{user?.username})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Dwukolumnowy, czysty układ ustawień bez brzydkich poziomych scrollbarów */}
        <div className="flex-1 flex flex-col sm:flex-row min-h-0 overflow-hidden">
          {/* Lewy panel nawigacyjny */}
          <aside className="sm:w-56 shrink-0 bg-neutral-50/80 dark:bg-neutral-900/50 border-b sm:border-b-0 sm:border-r border-neutral-200 dark:border-neutral-700 p-3 flex sm:flex-col gap-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex-1 sm:flex-none text-left px-3 py-2.5 rounded-xl flex items-center gap-3 transition-all cursor-pointer ${
                    active
                      ? 'bg-primary-500 text-white shadow-sm shadow-primary-500/25'
                      : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/60 dark:hover:bg-neutral-800'
                  }`}
                >
                  <Icon size={17} className="shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold leading-tight truncate">{item.label}</div>
                    <div
                      className={`text-[10px] truncate mt-0.5 hidden sm:block ${
                        active ? 'text-white/80' : 'text-neutral-400 dark:text-neutral-500'
                      }`}
                    >
                      {item.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Prawa treść ustawień */}
          <div className="flex-1 p-5 sm:p-6 overflow-y-auto space-y-5">
            {activeTab === 'general' && (
              <>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Wygląd interfejsu</h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Dostosuj kolorystykę oraz czytelność danych do swojego urządzenia.
                  </p>
                </div>

                {/* Motyw */}
                <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200 dark:border-neutral-700 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center text-primary-500">
                      {theme === 'dark' ? <Moon size={17} /> : <Sun size={17} />}
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-semibold text-neutral-900 dark:text-white">
                        Motyw kolorystyczny
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        Aktualnie: {theme === 'dark' ? 'Ciemny (Dark Mode)' : 'Jasny (Light Mode)'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="px-3.5 py-2 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 hover:border-primary-500 text-xs font-semibold text-neutral-800 dark:text-neutral-100 cursor-pointer"
                  >
                    Zmień na {theme === 'dark' ? 'jasny' : 'ciemny'}
                  </button>
                </div>

                {/* Skala */}
                <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200 dark:border-neutral-700 space-y-3">
                  <div>
                    <div className="text-xs sm:text-sm font-semibold text-neutral-900 dark:text-white">
                      Skala tekstu i wykresów
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      Wybierz komfortowy rozmiar czcionki na monitorze lub tablecie
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'small', label: 'Kompaktowa' },
                      { id: 'base', label: 'Standardowa' },
                      { id: 'large', label: 'Powiększona' }
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFontSize(opt.id)}
                        className={`py-2 px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                          fontSize === opt.id
                            ? 'bg-primary-500 text-white shadow-xs'
                            : 'bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-primary-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Tryb LIVE */}
                <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200 dark:border-neutral-700 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center">
                        <Radio size={17} className={liveEnabled ? 'text-emerald-500' : 'text-neutral-400'} />
                      </div>
                      <div>
                        <div className="text-xs sm:text-sm font-semibold text-neutral-900 dark:text-white">
                          Synchronizacja danych LIVE
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          Odświeżanie wskaźników w tle bez przeładowywania strony
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLiveEnabled(!liveEnabled)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        liveEnabled
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                          : 'bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300'
                      }`}
                    >
                      {liveEnabled ? 'Aktywny' : 'Wstrzymany'}
                    </button>
                  </div>

                  {liveEnabled && (
                    <div className="pt-2.5 border-t border-neutral-200 dark:border-neutral-700/70 flex items-center justify-between gap-2 text-xs">
                      <span className="text-neutral-500 dark:text-neutral-400">Interwał odświeżania tła:</span>
                      <div className="flex items-center gap-1.5">
                        {[15, 30, 60].map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => setLiveIntervalSec(sec)}
                            className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                              liveIntervalSec === sec
                                ? 'bg-primary-500 text-white'
                                : 'bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300'
                            }`}
                          >
                            {sec}s
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {activeTab === 'security' && (
              <>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Bezpieczeństwo konta</h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Zarządzaj ochroną dwuskładnikową (2FA) oraz hasłem logowania.
                  </p>
                </div>

                {/* Karta 2FA */}
                <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200 dark:border-neutral-700 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center text-primary-500 shrink-0">
                        <ShieldCheck size={18} />
                      </div>
                      <div>
                        <div className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-white">
                          Weryfikacja dwuskładnikowa (2FA)
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          Microsoft Authenticator / Google Authenticator
                        </div>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                        user?.two_factor_enabled
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {user?.two_factor_enabled ? 'Aktywna' : 'Wyłączona'}
                    </span>
                  </div>

                  {user?.two_factor_enabled ? (
                    <form onSubmit={handleDisable2fa} className="pt-3 border-t border-neutral-200 dark:border-neutral-700/70 flex flex-col sm:flex-row gap-2">
                      <input
                        type="password"
                        value={disableConfirm}
                        onChange={(e) => setDisableConfirm(e.target.value)}
                        placeholder="Obecne hasło lub kod 2FA (aby wyłączyć)"
                        className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={secLoading || !disableConfirm}
                        className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer shrink-0"
                      >
                        Wyłącz 2FA
                      </button>
                    </form>
                  ) : !setupData ? (
                    <button
                      type="button"
                      disabled={secLoading}
                      onClick={start2faSetup}
                      className="px-4 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      {secLoading ? 'Generowanie klucza...' : 'Włącz ochronę 2FA (Kod QR)'}
                    </button>
                  ) : (
                    <form onSubmit={handleEnable2fa} className="pt-3 border-t border-neutral-200 dark:border-neutral-700/70 flex flex-col sm:flex-row items-center gap-4">
                      <img
                        src={setupData.qrDataUrl}
                        alt="Kod QR 2FA"
                        className="w-32 h-32 bg-white p-2 rounded-xl border border-neutral-200 shrink-0"
                      />
                      <div className="space-y-2 flex-1 w-full">
                        <div className="text-[11px] text-neutral-500">Klucz ręczny:</div>
                        <code className="block px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 font-mono text-xs font-bold break-all">
                          {setupData.secret}
                        </code>
                        <div className="flex items-center gap-2 pt-1">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={7}
                            required
                            value={totpCode}
                            onChange={(e) => setTotpCode(e.target.value.replace(/[^\d\s]/g, ''))}
                            placeholder="6 cyfr"
                            className="w-28 px-3 py-2 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 font-mono text-center font-bold text-xs"
                          />
                          <button
                            type="submit"
                            disabled={secLoading}
                            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            Potwierdź
                          </button>
                        </div>
                      </div>
                    </form>
                  )}
                </div>

                {/* Zmiana hasła */}
                <form onSubmit={handleChangePassword} className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200 dark:border-neutral-700 space-y-3">
                  <div className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-white">
                    Zmiana hasła
                  </div>
                  <div className="space-y-2">
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Obecne hasło"
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-xs"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="password"
                        required
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Nowe hasło"
                        className="px-3 py-2 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-xs"
                      />
                      <input
                        type="password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Powtórz nowe hasło"
                        className="px-3 py-2 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={pwdLoading}
                      className="px-4 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      {pwdLoading ? 'Zapisywanie...' : 'Zmień hasło'}
                    </button>
                  </div>
                </form>
              </>
            )}

            {activeTab === 'access' && isSuperAdmin && (
              <>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
                    Autoryzowane konta Zarządu
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Widoczne i zarządzalne wyłącznie przez Głównego Administratora (ID 1).
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/80 border border-primary-300/60 dark:border-primary-700/50 flex flex-wrap items-center justify-between gap-2">
                  <code className="text-xs font-mono text-neutral-800 dark:text-neutral-200 break-all">
                    {loginUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(loginUrl);
                      setCopiedUrl(true);
                      toast.success('Skopiowano link logowania Zarządu');
                      setTimeout(() => setCopiedUrl(false), 2000);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-primary-500 hover:bg-primary-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copiedUrl ? <Check size={13} /> : <Copy size={13} />}
                    {copiedUrl ? 'Skopiowano' : 'Kopiuj link'}
                  </button>
                </div>

                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Filtruj użytkowników..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-xs"
                  />
                </div>

                <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl divide-y divide-neutral-100 dark:divide-neutral-700/70 max-h-64 overflow-y-auto">
                  {usersLoading ? (
                    <div className="py-8 text-center text-xs text-neutral-500">Ładowanie...</div>
                  ) : (
                    filteredUsers.map((u) => {
                      const isRoot = Number(u.id) === 1;
                      return (
                        <div key={u.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-neutral-50 dark:hover:bg-neutral-900/40">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                                {u.full_name || u.username}
                              </span>
                              <span className="text-[11px] text-neutral-400">@{u.username}</span>
                            </div>
                            <div className="text-[11px] text-neutral-500 truncate">{u.email || 'Brak e-maila'}</div>
                          </div>

                          {isRoot ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-primary-500/15 text-primary-600 dark:text-primary-400 shrink-0">
                              <Lock size={11} /> ID 1
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => toggleUserAccess(u)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 transition-colors ${
                                u.is_executive
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                                  : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300'
                              }`}
                            >
                              <UserCheck size={13} />
                              {u.is_executive ? 'Aktywny' : 'Nadaj dostęp'}
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ExecutiveSettingsModal;
