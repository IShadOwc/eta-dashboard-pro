import React, { useState, useEffect, useRef } from 'react';
import { User, Palette, Shield, Settings, Key, Moon, Sun, Save, Bell, Mail, Clock } from 'lucide-react';
import axios from 'axios';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import useRCPAuthStore from '../store/rcpAuthStore';
import { useThemeStore } from '../store/themeStore';
import API_URL from '../config';
import { confirmSingleFileReplace } from '../components/SingleFileReplaceModal';
import { generateQrSvgDataUrl } from '../utils/qrCodeSvg';
import PasswordRequirementsChecklist from '../components/PasswordRequirementsChecklist';
import PasswordChangeConfirmModal from '../components/PasswordChangeConfirmModal';

const SettingsPage = () => {
  const { user, checkAuth, updateUserPreferences } = useAuthStore();
  const { theme, toggleTheme } = useThemeStore();
  const [activeTab, setActiveTab] = useState('profile');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isTestingEmail, setIsTestingEmail] = useState(false);
  const [isPasswordConfirmOpen, setIsPasswordConfirmOpen] = useState(false);
  const twoFactorSectionRef = useRef(null);

  // Stan 2FA (Microsoft / Google Authenticator)
  const [twoFactorSetupData, setTwoFactorSetupData] = useState(null);
  const [twoFactorCodeInput, setTwoFactorCodeInput] = useState('');
  const [twoFactorDisablePassword, setTwoFactorDisablePassword] = useState('');
  const [isTwoFactorLoading, setIsTwoFactorLoading] = useState(false);
  const [trustedRemainingSec, setTrustedRemainingSec] = useState(0);

  useEffect(() => {
    const updateRemaining = () => {
      if (!user?.two_factor_enabled || !user?.two_factor_trusted_until) {
        setTrustedRemainingSec(0);
        return;
      }
      const diff = Math.max(0, Math.floor((user.two_factor_trusted_until - Date.now()) / 1000));
      setTrustedRemainingSec(diff);
    };
    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [user?.two_factor_enabled, user?.two_factor_trusted_until]);

  const formatTrustedCountdown = (totalSec) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleStart2faSetup = async () => {
    setIsTwoFactorLoading(true);
    try {
      const { data } = await axios.post(`${API_URL}/auth/2fa/setup`);
      const qrDataUrl = generateQrSvgDataUrl(data.otpauth_url);
      setTwoFactorSetupData({
        secret: data.secret,
        otpauth_url: data.otpauth_url,
        qrDataUrl
      });
      setTwoFactorCodeInput('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Nie udało się wygenerować klucza 2FA');
    } finally {
      setIsTwoFactorLoading(false);
    }
  };

  const handleEnable2fa = async () => {
    if (!twoFactorSetupData?.secret || twoFactorCodeInput.length < 6) {
      return toast.error('Wpisz 6-cyfrowy kod z aplikacji Authenticator');
    }
    setIsTwoFactorLoading(true);
    try {
      const { data } = await axios.post(`${API_URL}/auth/2fa/enable`, {
        secret: twoFactorSetupData.secret,
        code: twoFactorCodeInput
      });
      toast.success(data.message || 'Aktywowano 2FA!');
      setTwoFactorSetupData(null);
      setTwoFactorCodeInput('');
      checkAuth();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd weryfikacji kodu 2FA');
    } finally {
      setIsTwoFactorLoading(false);
    }
  };

  const handleDisable2fa = async () => {
    if (!twoFactorDisablePassword) {
      return toast.error('Podaj obecne hasło lub kod 2FA, aby wyłączyć weryfikację dwuskładnikową');
    }
    setIsTwoFactorLoading(true);
    try {
      const { data } = await axios.post(`${API_URL}/auth/2fa/disable`, {
        current_password: twoFactorDisablePassword,
        code: twoFactorDisablePassword
      });
      toast.success(data.message || 'Wyłączono 2FA');
      setTwoFactorDisablePassword('');
      checkAuth();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Nie udało się wyłączyć 2FA');
    } finally {
      setIsTwoFactorLoading(false);
    }
  };

  const handleSendTestEmail = async () => {
    if (!profileData.email) return toast.error('Podaj najpierw adres e-mail');
    setIsTestingEmail(true);
    try {
      const res = await axios.post(`${API_URL}/admin/test-email`, { email: profileData.email }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      toast.success(res.data?.message || `Wysłano testowy e-mail na adres ${profileData.email}!`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd wysyłki testowego maila');
    } finally {
      setIsTestingEmail(false);
    }
  };

  // Profile Form State
  const [profileData, setProfileData] = useState({
    full_name: user?.full_name || '',
    email: user?.email || '',
    preferences: user?.preferences || { email_notifications: true, app_notifications: true },
    current_password: '',
    new_password: '',
    confirm_password: ''
  });

  useEffect(() => {
    if (user) {
      setProfileData(prev => ({
        ...prev,
        full_name: user.full_name || '',
        email: user.email || '',
        preferences: user.preferences || { email_notifications: true, app_notifications: true },
        current_password: '',
        new_password: '',
        confirm_password: ''
      }));
    }
  }, [user?.id, user?.full_name, user?.email]);

  const handleProfileChange = (e) => {
    setProfileData({ ...profileData, [e.target.name]: e.target.value });
  };

  const handlePreferenceChange = (key, value) => {
    setProfileData(prev => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        [key]: value !== undefined ? value : !prev.preferences[key]
      }
    }));
  };

  const getNotifPref = (module, action, channel) => {
    const p = profileData.preferences?.notifications;
    if (p && p[module]) {
      if (action && p[module][action]) return p[module][action][channel] ?? true;
      else if (!action) return p[module][channel] ?? true;
    }
    // Fallbacks to legacy
    if (channel === 'email' && profileData.preferences?.email_notifications === false) return false;
    if (channel === 'inApp' && profileData.preferences?.app_notifications === false) return false;

    if (module === 'issues') return profileData.preferences?.notify_issues !== false;
    if (module === 'software') return profileData.preferences?.notify_software !== false;
    if (module === 'documents') return profileData.preferences?.notify_documents !== false;
    return true;
  };

  const toggleNotifPref = (module, action, channel) => {
    const currentVal = getNotifPref(module, action, channel);

    setProfileData(prev => {
      const notifs = prev.preferences?.notifications ? JSON.parse(JSON.stringify(prev.preferences.notifications)) : {};

      if (action) {
        if (!notifs[module]) notifs[module] = {};
        if (!notifs[module][action]) notifs[module][action] = { email: true, inApp: true };
        notifs[module][action][channel] = !currentVal;
      } else {
        if (!notifs[module]) notifs[module] = { email: true, inApp: true };
        notifs[module][channel] = !currentVal;
      }

      return {
        ...prev,
        preferences: {
          ...prev.preferences,
          email_notifications: true,
          notifications: notifs
        }
      };
    });
  };

  const handleThemeChange = (newTheme) => {
    if (newTheme !== theme) {
      toggleTheme();
    }
  };

  const handleAppearanceChange = async (key, value) => {
    const newPreferences = {
      ...profileData.preferences,
      [key]: value
    };

    // Optymistycznie zaktualizuj stan lokalny i oba store'y
    setProfileData(prev => ({ ...prev, preferences: newPreferences }));
    updateUserPreferences(newPreferences);
    try {
      useRCPAuthStore.getState().updateUserPreferences(newPreferences);
    } catch (e) { }

    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.put(`${API_URL}/auth/me`, { preferences: newPreferences }, { headers });
    } catch (error) {
      console.error('Błąd zapisu ustawień wyglądu', error);
      toast.error('Nie udało się zapisać ustawień');
    }
  };

  const executeProfileSave = async (totpCode = undefined) => {
    setIsSubmitting(true);
    try {
      const payload = {
        full_name: profileData.full_name,
        email: profileData.email,
        preferences: {
          ...profileData.preferences,
          email_notifications: profileData.preferences?.email_notifications !== false
        }
      };
      if (profileData.new_password) {
        payload.current_password = profileData.current_password;
        payload.new_password = profileData.new_password;
        if (totpCode) {
          payload.totp_code = totpCode;
        }
      }

      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      const { data: updatedRes } = await axios.put(`${API_URL}/auth/me`, payload, { headers });
      if (updatedRes?.token) {
        localStorage.setItem('token', updatedRes.token);
      }
      if (profileData.new_password) {
        try { sessionStorage.removeItem('eta_pw_warn'); } catch { }
      }

      toast.success('Profil zaktualizowany pomyślnie (zsynchronizowano z RCP)');
      setIsPasswordConfirmOpen(false);

      // Wyczyść pola haseł
      setProfileData(prev => ({
        ...prev,
        current_password: '',
        new_password: '',
        confirm_password: ''
      }));

      // Odśwież dane użytkownika w obu store'ach
      checkAuth();
      try {
        const rcpCheck = useRCPAuthStore.getState().checkAuth;
        if (rcpCheck) rcpCheck();
      } catch (e) { }
    } catch (error) {
      console.error('Błąd aktualizacji', error);
      toast.error(error.response?.data?.message || 'Nie udało się zaktualizować profilu');
    } finally {
      setIsSubmitting(false);
    }
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    if (profileData.new_password) {
      if (!profileData.current_password) {
        return toast.error('Podaj obecne hasło, aby je zmienić');
      }
      const minLen = user?.is_admin ? 10 : 8;
      if (profileData.new_password.length < minLen) {
        return toast.error(
          user?.is_admin
            ? 'Hasło administratora musi mieć co najmniej 10 znaków (małe i wielkie litery, cyfrę oraz znak specjalny)'
            : 'Nowe hasło musi mieć co najmniej 8 znaków (przynajmniej 1 literę i 1 cyfrę)'
        );
      }
      if (profileData.new_password !== profileData.confirm_password) {
        return toast.error('Nowe hasła nie są identyczne');
      }
      setIsPasswordConfirmOpen(true);
      return;
    }

    await executeProfileSave();
  };

  const fileInputRef = useRef(null);

  const handleAvatarUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (profileData.preferences?.avatar_url) {
      const confirmed = await confirmSingleFileReplace({
        existingFile: profileData.preferences.avatar_url,
        newFile: file,
        fieldLabel: 'Zdjęcie profilowe (Awatar)'
      });
      if (!confirmed) {
        e.target.value = '';
        return;
      }
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Plik jest za duży (max 5MB)');
      e.target.value = '';
      return;
    }

    const formData = new FormData();
    formData.append('file', file);

    try {
      const { data } = await axios.post(`${API_URL}/upload`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });

      const newPreferences = {
        ...profileData.preferences,
        avatar_url: data.filePath,
        avatar_color: null
      };

      setProfileData(prev => ({
        ...prev,
        preferences: newPreferences
      }));

      toast.success('Zdjęcie wgrane. Zapisz profil, aby zachować zmiany.');
    } catch (error) {
      toast.error('Błąd podczas wgrywania zdjęcia');
    }
  };

  const handleColorChange = (color) => {
    setProfileData(prev => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        avatar_color: color,
        avatar_url: null
      }
    }));
  };

  const AVATAR_COLORS = [
    '#3b82f6', '#ef4444', '#10b981', '#f59e0b',
    '#8b5cf6', '#ec4899', '#14b8a6', '#64748b'
  ];

  const tabs = [
    { id: 'profile', icon: <User size={20} />, label: 'Mój Profil', description: 'Zarządzaj swoimi danymi personalnymi' },
    { id: 'appearance', icon: <Palette size={20} />, label: 'Personalizacja', description: 'Dostosuj wygląd interfejsu' },
    { id: 'notifications', icon: <Bell size={20} />, label: 'Powiadomienia', description: 'Zarządzaj preferencjami alertów' },
  ];

  return (
    <div className="flex flex-col md:flex-row gap-6 h-full min-h-[80vh]">
      {/* Settings Sidebar */}
      <div className="w-full md:w-64 flex-shrink-0">
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mb-6 flex items-center gap-2">
          <Settings className="text-indigo-500" /> Ustawienia
        </h1>
        <nav className="space-y-2">
          {tabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`w-full flex items-start gap-3 p-3 rounded-xl transition-all duration-200 text-left ${activeTab === tab.id
                ? 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-400 shadow-sm border border-indigo-100 dark:border-indigo-800'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-transparent'
                }`}
            >
              <div className={`mt-0.5 ${activeTab === tab.id ? 'text-indigo-600 dark:text-indigo-400' : 'text-neutral-400'}`}>
                {tab.icon}
              </div>
              <div>
                <p className="font-medium text-sm">{tab.label}</p>
                <p className="text-xs opacity-70 mt-0.5 hidden md:block">{tab.description}</p>
              </div>
            </button>
          ))}
        </nav>
      </div>

      {/* Settings Content */}
      <div className="flex-1 bg-white dark:bg-neutral-800 rounded-2xl shadow-sm border border-neutral-200 dark:border-neutral-700 overflow-hidden">

        {/* PROFILE TAB */}
        {activeTab === 'profile' && (
          <div className="p-6 md:p-8">
            <div className="mb-8 border-b border-neutral-100 dark:border-neutral-700 pb-6">
              <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">Informacje o profilu</h2>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
                Zaktualizuj swoje imię, nazwisko oraz zmień hasło.
              </p>
            </div>

            <form onSubmit={saveProfile} className="max-w-xl space-y-8">
              {/* Sekcja Podstawowa */}
              <div className="space-y-4">
                <div className="flex flex-col gap-4 mb-4">
                  <div className="flex items-center gap-4">
                    <div
                      className="w-16 h-16 rounded-full flex items-center justify-center text-white text-xl font-bold border-2 border-white dark:border-neutral-800 shadow-sm overflow-hidden bg-indigo-500"
                      style={profileData.preferences?.avatar_color ? { backgroundColor: profileData.preferences.avatar_color } : {}}
                    >
                      {profileData.preferences?.avatar_url ? (
                        <img src={`${API_URL.replace('/api', '')}${profileData.preferences.avatar_url}`} alt="Avatar" className="w-full h-full object-cover" />
                      ) : (
                        user?.full_name ? user.full_name.charAt(0).toUpperCase() : (user?.username ? user.username.charAt(0).toUpperCase() : 'U')
                      )}
                    </div>
                    <div>
                      <h3 className="font-medium text-neutral-900 dark:text-neutral-100">{user?.username || 'Użytkownik'}</h3>
                      <p className="text-sm text-neutral-500 mb-2">{user?.is_admin ? 'Administrator' : 'Użytkownik'}</p>

                      <div className="flex items-center gap-2">
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          ref={fileInputRef}
                          onChange={handleAvatarUpload}
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="text-xs px-3 py-1.5 bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 rounded-md font-medium transition-colors"
                        >
                          Wgraj zdjęcie
                        </button>
                        {profileData.preferences?.avatar_url && (
                          <button
                            type="button"
                            onClick={() => {
                              setProfileData(prev => ({
                                ...prev,
                                preferences: { ...prev.preferences, avatar_url: null, avatar_color: '#3b82f6' }
                              }));
                            }}
                            className="text-xs px-3 py-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md font-medium transition-colors"
                          >
                            Usuń
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {!profileData.preferences?.avatar_url && (
                    <div className="mt-2">
                      <label className="block text-xs font-medium text-neutral-500 mb-2">Kolor awatara</label>
                      <div className="flex gap-2">
                        {AVATAR_COLORS.map(color => (
                          <button
                            key={color}
                            type="button"
                            onClick={() => handleColorChange(color)}
                            className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${profileData.preferences?.avatar_color === color || (!profileData.preferences?.avatar_color && color === '#3b82f6') ? 'ring-2 ring-offset-2 ring-neutral-400 dark:ring-neutral-500 scale-110' : 'hover:scale-110'}`}
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    Imię i Nazwisko
                  </label>
                  <input
                    type="text"
                    name="full_name"
                    autoComplete="name"
                    value={profileData.full_name}
                    onChange={handleProfileChange}
                    className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500/50 outline-none text-neutral-900 dark:text-neutral-100"
                    placeholder="Wpisz imię i nazwisko"
                  />
                </div>
              </div>

              {/* Sekcja Bezpieczeństwo */}
              <div className="space-y-4 pt-6 border-t border-neutral-100 dark:border-neutral-700">
                <h3 className="text-lg font-medium text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Key className="text-neutral-400" size={18} /> Zmiana hasła
                </h3>

                <div>
                  <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    Obecne hasło
                  </label>
                  <input
                    type="password"
                    name="current_password"
                    value={profileData.current_password}
                    onChange={handleProfileChange}
                    autoComplete="new-password"
                    readOnly
                    onFocus={(e) => e.target.removeAttribute('readonly')}
                    className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500/50 outline-none text-neutral-900 dark:text-neutral-100"
                    placeholder="Wymagane tylko, jeśli chcesz ustawić nowe hasło"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      Nowe hasło
                    </label>
                    <input
                      type="password"
                      name="new_password"
                      value={profileData.new_password}
                      onChange={handleProfileChange}
                      autoComplete="new-password"
                      readOnly
                      onFocus={(e) => e.target.removeAttribute('readonly')}
                      className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500/50 outline-none text-neutral-900 dark:text-neutral-100"
                      placeholder={user?.is_admin ? 'Min. 10 znaków (wymóg Admina)' : 'Min. 8 znaków (litera + cyfra)'}
                    />

                    <PasswordRequirementsChecklist
                      password={profileData.new_password}
                      confirmPassword={profileData.confirm_password}
                      isAdmin={!!user?.is_admin}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      Potwierdź nowe hasło
                    </label>
                    <input
                      type="password"
                      name="confirm_password"
                      value={profileData.confirm_password}
                      onChange={handleProfileChange}
                      autoComplete="new-password"
                      readOnly
                      onFocus={(e) => e.target.removeAttribute('readonly')}
                      className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500/50 outline-none text-neutral-900 dark:text-neutral-100"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-6 border-t border-neutral-100 dark:border-neutral-700 flex justify-end">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg shadow-sm shadow-indigo-600/20 transition-all flex items-center gap-2 disabled:opacity-50"
                >
                  <Save size={18} />
                  {isSubmitting ? 'Zapisywanie...' : 'Zapisz zmiany profilu'}
                </button>
              </div>
            </form>

            {/* Sekcja Weryfikacji Dwuskładnikowej (2FA) WYDZIELONA POZA FORMULARZ HASŁA, aby przeglądarka nigdy nie nadpisywała hasła kodem 2FA */}
            <div ref={twoFactorSectionRef} className="max-w-xl mt-8 pt-6 border-t border-neutral-200 dark:border-neutral-700 space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <h3 className="text-lg font-medium text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                    <Shield className="text-indigo-500" size={18} /> Weryfikacja dwuskładnikowa (2FA Authenticator)
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Zabezpiecz konto kodami jednorazowymi z aplikacji Microsoft Authenticator lub Google Authenticator.{' '}
                    <strong className="text-neutral-700 dark:text-neutral-200">
                      {user?.is_admin
                        ? '(Wymagane dla kont Administratora zgodnie z ISO 27001)'
                        : '(Opcjonalne — zwykli użytkownicy nie muszą włączać 2FA)'}
                    </strong>
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold ${user?.two_factor_enabled
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                      : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                      }`}
                  >
                    {user?.two_factor_enabled ? 'Aktywna (Chronione)' : 'Nieaktywna'}
                  </span>
                  {user?.two_factor_enabled && trustedRemainingSec > 0 && (
                    <span
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 font-mono"
                      title="Przez ten czas ponowne logowanie na tej przeglądarce nie wymaga wpisywania kodu 2FA"
                    >
                      <Clock size={13} />
                      Zapamiętane 2FA: {formatTrustedCountdown(trustedRemainingSec)}
                    </span>
                  )}
                </div>
              </div>

              {user?.two_factor_enabled ? (
                <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-700 space-y-3">
                  {trustedRemainingSec > 0 ? (
                    <p className="text-xs text-indigo-600 dark:text-indigo-400 font-medium flex items-center gap-1.5">
                      <Clock size={14} />
                      Ta przeglądarka jest zapamiętana jako zaufana jeszcze przez{' '}
                      <strong className="font-mono">{formatTrustedCountdown(trustedRemainingSec)}</strong>{' '}
                      (przy kolejnym logowaniu nie trzeba wpisywać kodu z Authenticatora).
                    </p>
                  ) : (
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Okres zapamiętania przeglądarki wygasł — przy kolejnym logowaniu system poprosi o kod 2FA.
                    </p>
                  )}
                  <p className="text-xs text-neutral-600 dark:text-neutral-300">
                    Twoje konto jest chronione weryfikacją dwuskładnikową. Aby wyłączyć 2FA, wpisz aktualny 6-cyfrowy kod z aplikacji Authenticator (lub swoje obecne hasło):
                  </p>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      name="totp_disable_verification"
                      autoComplete="one-time-code"
                      value={twoFactorDisablePassword}
                      onChange={(e) => setTwoFactorDisablePassword(e.target.value)}
                      placeholder="Kod 6-cyfrowy 2FA lub obecne hasło"
                      className="flex-1 px-3.5 py-2 text-sm bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg outline-none text-neutral-900 dark:text-neutral-100"
                    />
                    <button
                      type="button"
                      onClick={handleDisable2fa}
                      disabled={isTwoFactorLoading}
                      className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-50"
                    >
                      Wyłącz 2FA
                    </button>
                  </div>
                </div>
              ) : !twoFactorSetupData ? (
                <div>
                  <button
                    type="button"
                    onClick={handleStart2faSetup}
                    disabled={isTwoFactorLoading}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-2 disabled:opacity-50"
                  >
                    <Shield size={15} />
                    {isTwoFactorLoading ? 'Generowanie klucza...' : 'Skonfiguruj aplikację Authenticator (QR)'}
                  </button>
                </div>
              ) : (
                <div className="p-5 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-indigo-200 dark:border-indigo-900/50 space-y-4">
                  <div className="flex flex-col sm:flex-row items-center gap-5">
                    <div className="p-2 bg-white rounded-xl border border-neutral-200 shadow-sm shrink-0">
                      <img
                        src={twoFactorSetupData.qrDataUrl}
                        alt="Kod QR 2FA"
                        className="w-40 h-40 block"
                      />
                    </div>
                    <div className="space-y-2 text-xs text-neutral-600 dark:text-neutral-300">
                      <p className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                        1. Zeskanuj kod QR w aplikacji Microsoft Authenticator lub Google Authenticator
                      </p>
                      <p>
                        Jeśli nie możesz zeskanować kodu QR, wpisz ten klucz ręcznie w aplikacji:
                      </p>
                      <div className="font-mono text-xs bg-white dark:bg-neutral-800 px-3 py-2 rounded border border-neutral-200 dark:border-neutral-700 select-all text-indigo-600 dark:text-indigo-400 font-bold tracking-wider">
                        {twoFactorSetupData.secret}
                      </div>
                      <p className="font-semibold text-sm text-neutral-900 dark:text-neutral-100 pt-1">
                        2. Wpisz 6-cyfrowy kod wygenerowany przez aplikację:
                      </p>
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="text"
                          name="totp_setup_code"
                          autoComplete="one-time-code"
                          inputMode="numeric"
                          maxLength={6}
                          value={twoFactorCodeInput}
                          onChange={(e) => setTwoFactorCodeInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleEnable2fa();
                            }
                          }}
                          placeholder="000000"
                          className="w-36 px-3 py-2 font-mono text-center tracking-[0.25em] text-sm bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 rounded-lg outline-none text-neutral-900 dark:text-neutral-100"
                        />
                        <button
                          type="button"
                          onClick={handleEnable2fa}
                          disabled={isTwoFactorLoading || twoFactorCodeInput.length < 6}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-50"
                        >
                          Potwierdź i włącz 2FA
                        </button>
                        <button
                          type="button"
                          onClick={() => setTwoFactorSetupData(null)}
                          className="px-3 py-2 text-xs text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300"
                        >
                          Anuluj
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <PasswordChangeConfirmModal
              isOpen={isPasswordConfirmOpen}
              onClose={() => setIsPasswordConfirmOpen(false)}
              onConfirm={(code) => executeProfileSave(code)}
              isAdmin={!!user?.is_admin}
              twoFactorEnabled={!!user?.two_factor_enabled}
              isSubmitting={isSubmitting}
              onGoTo2faSetup={() => {
                twoFactorSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
            />
          </div>
        )}

        {/* APPEARANCE TAB */}
        {activeTab === 'appearance' && (
          <div className="p-6 md:p-8">
            <div className="mb-8 border-b border-neutral-100 dark:border-neutral-700 pb-6">
              <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">Personalizacja</h2>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
                Dostosuj sposób, w jaki wyświetla się aplikacja.
              </p>
            </div>

            <div className="max-w-xl space-y-6">
              {/* Motyw */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-xl border border-neutral-200 dark:border-neutral-700">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="font-medium text-neutral-900 dark:text-neutral-100">Motyw kolorystyczny</h3>
                    <p className="text-sm text-neutral-500">Wybierz, jak ma wyglądać aplikacja.</p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => handleThemeChange('light')}
                    className={`flex-1 py-3 px-4 rounded-lg flex flex-col items-center gap-2 border-2 transition-all ${theme === 'light' ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-400' : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                      }`}
                  >
                    <Sun size={24} />
                    <span className="font-medium text-sm">Jasny</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleThemeChange('dark')}
                    className={`flex-1 py-3 px-4 rounded-lg flex flex-col items-center gap-2 border-2 transition-all ${theme === 'dark' ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-400' : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                      }`}
                  >
                    <Moon size={24} />
                    <span className="font-medium text-sm">Ciemny</span>
                  </button>
                </div>
              </div>

              {/* Szerokość zawartości */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-xl border border-neutral-200 dark:border-neutral-700">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="font-medium text-neutral-900 dark:text-neutral-100">Szerokość zawartości</h3>
                    <p className="text-sm text-neutral-500">Dostosuj szerokość układu na dużych ekranach.</p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => handleAppearanceChange('layout_width', 'standard')}
                    className={`flex-1 py-3 px-4 rounded-lg flex flex-col items-center gap-2 border-2 transition-all ${(!profileData.preferences?.layout_width || profileData.preferences?.layout_width === 'standard') ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-400' : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                      }`}
                  >
                    <div className="w-16 h-8 border-x-4 border-neutral-300 dark:border-neutral-600 flex justify-center items-center"><div className="h-full bg-neutral-300 dark:bg-neutral-600 w-8"></div></div>
                    <span className="font-medium text-sm">Standardowa (Wyśrodkowana)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAppearanceChange('layout_width', 'full')}
                    className={`flex-1 py-3 px-4 rounded-lg flex flex-col items-center gap-2 border-2 transition-all ${profileData.preferences?.layout_width === 'full' ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-400' : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                      }`}
                  >
                    <div className="w-16 h-8 bg-neutral-300 dark:bg-neutral-600 rounded-sm"></div>
                    <span className="font-medium text-sm">Pełna szerokość ekranu</span>
                  </button>
                </div>
              </div>

              {/* Rozmiar interfejsu */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-xl border border-neutral-200 dark:border-neutral-700">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="font-medium text-neutral-900 dark:text-neutral-100">Rozmiar interfejsu</h3>
                    <p className="text-sm text-neutral-500">Dostosuj ogólną wielkość czcionek i elementów na ekranie.</p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => handleAppearanceChange('ui_scale', 'small')}
                    className={`flex-1 py-3 px-4 rounded-lg flex flex-col items-center gap-2 border-2 transition-all ${profileData.preferences?.ui_scale === 'small' ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-400' : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                      }`}
                  >
                    <span className="font-bold text-xs">Aa</span>
                    <span className="font-medium text-sm">Mały</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAppearanceChange('ui_scale', 'standard')}
                    className={`flex-1 py-3 px-4 rounded-lg flex flex-col items-center gap-2 border-2 transition-all ${(!profileData.preferences?.ui_scale || profileData.preferences?.ui_scale === 'standard') ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-400' : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                      }`}
                  >
                    <span className="font-bold text-base">Aa</span>
                    <span className="font-medium text-sm">Średni</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAppearanceChange('ui_scale', 'large')}
                    className={`flex-1 py-3 px-4 rounded-lg flex flex-col items-center gap-2 border-2 transition-all ${profileData.preferences?.ui_scale === 'large' ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-400' : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                      }`}
                  >
                    <span className="font-bold text-xl">Aa</span>
                    <span className="font-medium text-sm">Duży</span>
                  </button>
                </div>
              </div>

              {/* Zachowanie okien */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-xl border border-neutral-200 dark:border-neutral-700">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="font-medium text-neutral-900 dark:text-neutral-100">Zachowanie okien (Modale)</h3>
                    <p className="text-sm text-neutral-500">Dostosuj zachowanie okien dialogowych.</p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={profileData.preferences?.close_modals_on_click_outside ?? false}
                      onChange={(e) => handleAppearanceChange('close_modals_on_click_outside', e.target.checked)}
                      className="w-5 h-5 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500"
                    />
                    <div className="flex flex-col">
                      <span className="font-medium text-neutral-900 dark:text-neutral-100">Zamykaj po kliknięciu w tło</span>
                      <span className="text-sm text-neutral-500">Pozwala zamknąć okno klikając poza jego obszarem.</span>
                    </div>
                  </label>
                </div>
              </div>

              {/* Widok Dokumentów */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-xl border border-neutral-200 dark:border-neutral-700">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="font-medium text-neutral-900 dark:text-neutral-100">Widok Dokumentów</h3>
                    <p className="text-sm text-neutral-500">Dostosuj wyświetlanie powiadomień w module dokumentów.</p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={profileData.preferences?.show_all_document_warnings ?? false}
                      onChange={(e) => handleAppearanceChange('show_all_document_warnings', e.target.checked)}
                      className="w-5 h-5 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500"
                    />
                    <div className="flex flex-col">
                      <span className="font-medium text-neutral-900 dark:text-neutral-100">Pokaż powiadomienia obcych plików</span>
                      <span className="text-sm text-neutral-500">Wyświetla alerty o zmianie nadrzędnego pliku dla wszystkich dokumentów, nawet tych, w które nie jesteś zaangażowany.</span>
                    </div>
                  </label>
                </div>
              </div>
            </div>

            <PasswordChangeConfirmModal
              isOpen={isPasswordConfirmOpen}
              onClose={() => setIsPasswordConfirmOpen(false)}
              onConfirm={(code) => executeProfileSave(code)}
              isAdmin={!!user?.is_admin}
              twoFactorEnabled={!!user?.two_factor_enabled}
              isSubmitting={isSubmitting}
              onGoTo2faSetup={() => {
                twoFactorSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
            />
          </div>
        )}

        {/* NOTIFICATIONS TAB */}
        {activeTab === 'notifications' && (
          <div className="p-6 md:p-8">
            <div className="mb-8 border-b border-neutral-100 dark:border-neutral-700 pb-6">
              <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">Preferencje powiadomień</h2>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
                Zarządzaj w jaki sposób i o czym chcesz być informowany.
              </p>
            </div>

            <form onSubmit={saveProfile} className="max-w-xl space-y-8">
              {/* Adres Email */}
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    Adres e-mail do powiadomień
                  </label>
                  <input
                    type="email"
                    name="email"
                    value={profileData.email}
                    onChange={handleProfileChange}
                    className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500/50 outline-none text-neutral-900 dark:text-neutral-100"
                    placeholder="Wpisz swój adres e-mail"
                  />
                  <div className="flex items-center justify-between mt-2 gap-2">
                    {!profileData.email ? (
                      <p className="text-sm text-amber-600 dark:text-amber-500">
                        Musisz podać adres e-mail, aby otrzymywać powiadomienia.
                      </p>
                    ) : (
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        Wszystkie powiadomienia będą wysyłane na powyższy adres.
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={!profileData.email || isTestingEmail}
                      onClick={handleSendTestEmail}
                      className="px-3 py-1.5 text-xs font-semibold bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-lg border border-neutral-300 dark:border-neutral-600 transition-colors disabled:opacity-50 flex items-center gap-1.5 shrink-0"
                    >
                      <Mail size={13} />
                      {isTestingEmail ? 'Wysyłanie...' : 'Wyślij testowy e-mail'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Matrix Ustawień Powiadomień */}
              <div className="space-y-4 pt-6 border-t border-neutral-100 dark:border-neutral-700">
                <h3 className="text-lg font-medium text-neutral-900 dark:text-neutral-100">Kategorie i Role</h3>
                <p className="text-sm text-neutral-500 dark:text-neutral-400">
                  Wybierz, którymi kanałami chcesz otrzymywać informacje z poszczególnych modułów.
                </p>

                <div className="bg-neutral-50 dark:bg-neutral-900/50 rounded-xl border border-neutral-200 dark:border-neutral-700 overflow-hidden">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-700">
                      <tr>
                        <th className="px-4 py-3 font-medium">Kategoria</th>
                        <th className="px-4 py-3 font-medium text-center w-24">W Aplikacji</th>
                        <th className="px-4 py-3 font-medium text-center w-24">Email</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">

                      {/* Czat */}
                      <tr>
                        <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100">Czat (Oznaczenia @)</td>
                        <td className="px-4 py-3 text-center">
                          <input type="checkbox" checked={getNotifPref('chat', null, 'inApp')} onChange={() => toggleNotifPref('chat', null, 'inApp')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <input type="checkbox" checked={getNotifPref('chat', null, 'email')} onChange={() => toggleNotifPref('chat', null, 'email')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                      </tr>

                      {/* Usterki */}
                      <tr>
                        <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100">Usterki</td>
                        <td className="px-4 py-3 text-center">
                          <input type="checkbox" checked={getNotifPref('issues', null, 'inApp')} onChange={() => toggleNotifPref('issues', null, 'inApp')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <input type="checkbox" checked={getNotifPref('issues', null, 'email')} onChange={() => toggleNotifPref('issues', null, 'email')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                      </tr>

                      {/* Oprogramowanie */}
                      <tr>
                        <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100">Oprogramowanie</td>
                        <td className="px-4 py-3 text-center">
                          <input type="checkbox" checked={getNotifPref('software', null, 'inApp')} onChange={() => toggleNotifPref('software', null, 'inApp')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <input type="checkbox" checked={getNotifPref('software', null, 'email')} onChange={() => toggleNotifPref('software', null, 'email')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                      </tr>

                      {/* Zamówienia */}
                      <tr>
                        <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100">Zamówienia</td>
                        <td className="px-4 py-3 text-center">
                          <input type="checkbox" checked={getNotifPref('orders', null, 'inApp')} onChange={() => toggleNotifPref('orders', null, 'inApp')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <input type="checkbox" checked={getNotifPref('orders', null, 'email')} onChange={() => toggleNotifPref('orders', null, 'email')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                      </tr>

                      {/* Produkty */}
                      <tr>
                        <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100">Produkty</td>
                        <td className="px-4 py-3 text-center">
                          <input type="checkbox" checked={getNotifPref('products', null, 'inApp')} onChange={() => toggleNotifPref('products', null, 'inApp')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <input type="checkbox" checked={getNotifPref('products', null, 'email')} onChange={() => toggleNotifPref('products', null, 'email')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                      </tr>

                      {/* Testy (QA) */}
                      <tr>
                        <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100">Testy (QA)</td>
                        <td className="px-4 py-3 text-center">
                          <input type="checkbox" checked={getNotifPref('tests', null, 'inApp')} onChange={() => toggleNotifPref('tests', null, 'inApp')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <input type="checkbox" checked={getNotifPref('tests', null, 'email')} onChange={() => toggleNotifPref('tests', null, 'email')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                      </tr>

                      {/* Dokumenty - Autor */}
                      <tr>
                        <td className="px-4 py-3 pl-8 text-neutral-700 dark:text-neutral-300">
                          <span className="font-semibold text-neutral-900 dark:text-neutral-100 block -ml-4 mb-2 mt-2">Dokumenty</span>
                          Jako Autor (Odrzucenie/Zatwierdzenie)
                        </td>
                        <td className="px-4 py-3 text-center align-bottom">
                          <input type="checkbox" checked={getNotifPref('documents', 'author', 'inApp')} onChange={() => toggleNotifPref('documents', 'author', 'inApp')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                        <td className="px-4 py-3 text-center align-bottom">
                          <input type="checkbox" checked={getNotifPref('documents', 'author', 'email')} onChange={() => toggleNotifPref('documents', 'author', 'email')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                      </tr>

                      {/* Dokumenty - Weryfikator */}
                      <tr>
                        <td className="px-4 py-3 pl-8 text-neutral-700 dark:text-neutral-300">Jako Weryfikator (Nowe do sprawdzenia)</td>
                        <td className="px-4 py-3 text-center">
                          <input type="checkbox" checked={getNotifPref('documents', 'verifier', 'inApp')} onChange={() => toggleNotifPref('documents', 'verifier', 'inApp')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <input type="checkbox" checked={getNotifPref('documents', 'verifier', 'email')} onChange={() => toggleNotifPref('documents', 'verifier', 'email')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                      </tr>

                      {/* Dokumenty - Zatwierdzający */}
                      <tr>
                        <td className="px-4 py-3 pl-8 text-neutral-700 dark:text-neutral-300">Jako Zatwierdzający (Nowe do akceptacji)</td>
                        <td className="px-4 py-3 text-center">
                          <input type="checkbox" checked={getNotifPref('documents', 'approver', 'inApp')} onChange={() => toggleNotifPref('documents', 'approver', 'inApp')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <input type="checkbox" checked={getNotifPref('documents', 'approver', 'email')} onChange={() => toggleNotifPref('documents', 'approver', 'email')} className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500" />
                        </td>
                      </tr>

                    </tbody>
                  </table>
                </div>
              </div>

              <div className="pt-6 border-t border-neutral-100 dark:border-neutral-700 flex justify-end">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg shadow-sm shadow-indigo-600/20 transition-all flex items-center gap-2 disabled:opacity-50"
                >
                  <Save size={18} />
                  {isSubmitting ? 'Zapisywanie...' : 'Zapisz preferencje'}
                </button>
              </div>
            </form>
          </div>
        )}

      </div>
    </div>
  );
};

export default SettingsPage;
