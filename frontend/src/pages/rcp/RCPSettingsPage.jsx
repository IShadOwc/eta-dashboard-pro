import React, { useState, useEffect, useRef } from 'react';
import { 
  User, Palette, Shield, Settings, Key, Moon, Sun, Save, 
  Upload, Trash2, Check, Sparkles, RefreshCw, Mail, CheckCircle2,
  Sliders, Layout, Eye, EyeOff
} from 'lucide-react';
import axios from 'axios';
import toast from 'react-hot-toast';
import useRCPAuthStore from '../../store/rcpAuthStore';
import useAuthStore from '../../store/authStore';
import { useThemeStore } from '../../store/themeStore';
import rcpApi from '../../api/rcpAxios';
import API_URL from '../../config';
import { confirmSingleFileReplace } from '../../components/SingleFileReplaceModal';
import PasswordRequirementsChecklist from '../../components/PasswordRequirementsChecklist';
import PasswordChangeConfirmModal from '../../components/PasswordChangeConfirmModal';

const AVATAR_COLORS = [
  '#3b82f6', // Niebieski (klasyczny)
  '#6366f1', // Indygo
  '#8b5cf6', // Fiolet
  '#ec4899', // Róż
  '#ef4444', // Czerwień
  '#f59e0b', // Bursztyn
  '#10b981', // Szmaragd
  '#14b8a6', // Turkus
  '#06b6d4', // Cyjan
  '#64748b'  // Łupek
];

const ACCENT_COLORS = [
  { id: 'blue', label: 'Błękit ETA', color: '#2563eb' },
  { id: 'indigo', label: 'Indygo', color: '#4f46e5' },
  { id: 'violet', label: 'Fiolet', color: '#7c3aed' },
  { id: 'emerald', label: 'Szmaragd', color: '#059669' },
  { id: 'amber', label: 'Bursztyn', color: '#d97706' }
];

const RCPSettingsPage = () => {
  const { user, checkAuth, updateUserPreferences } = useRCPAuthStore();
  const dashUpdatePreferences = useAuthStore((s) => s.updateUserPreferences);
  const { theme, toggleTheme } = useThemeStore();
  const [activeTab, setActiveTab] = useState('profile');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [isPasswordConfirmOpen, setIsPasswordConfirmOpen] = useState(false);

  const fileInputRef = useRef(null);

  // Profile Form State
  const [profileData, setProfileData] = useState({
    full_name: user?.full_name || '',
    email: user?.email || '',
    preferences: user?.preferences || {
      avatar_url: null,
      avatar_color: '#3b82f6',
      ui_scale: 'standard',
      layout_width: 'standard',
      default_export_period: 'current_month'
    },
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
        preferences: {
          avatar_url: null,
          avatar_color: '#3b82f6',
          ui_scale: 'standard',
          layout_width: 'standard',
          default_export_period: 'current_month',
          ...(user.preferences || {})
        },
        current_password: prev.current_password || '',
        new_password: prev.new_password || '',
        confirm_password: prev.confirm_password || ''
      }));
    }
  }, [user]);

  const handleProfileChange = (e) => {
    setProfileData(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleThemeChange = (newTheme) => {
    if (newTheme !== theme) {
      toggleTheme();
    }
  };

  // Zmiana pojedynczej opcji wyglądu z natychmiastowym zapisem i synchronizacją
  const handleAppearanceChange = async (key, value) => {
    const newPreferences = {
      ...profileData.preferences,
      [key]: value
    };
    
    // Optymistycznie zaktualizuj stan lokalny i oba store'y (RCP + Dashboard)
    setProfileData(prev => ({ ...prev, preferences: newPreferences }));
    updateUserPreferences(newPreferences);
    try {
      dashUpdatePreferences(newPreferences);
    } catch (e) {}

    try {
      await rcpApi.put('/auth/me', { preferences: newPreferences });
      toast.success('Zaktualizowano preferencje');
    } catch (error) {
      console.error('Błąd zapisu ustawień wyglądu', error);
      toast.error('Nie udało się zapisać ustawień na serwerze');
    }
  };

  // Upload zdjęcia awatara
  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (profileData.preferences?.avatar_url) {
      const confirmed = await confirmSingleFileReplace({
        existingFile: profileData.preferences.avatar_url,
        newFile: file,
        fieldLabel: 'Zdjęcie profilowe (Awatar)'
      });
      if (!confirmed) {
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Plik jest za duży (maksymalny rozmiar to 5MB)');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const formData = new FormData();
    formData.append('file', file);

    setIsUploadingAvatar(true);
    try {
      let uploadRes;
      try {
        // Próba przez rcpApi
        uploadRes = await rcpApi.post('/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
      } catch (err) {
        // Fallback do Dashboard upload
        const dashToken = localStorage.getItem('token');
        uploadRes = await axios.post(`${API_URL}/upload`, formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
            ...(dashToken ? { Authorization: `Bearer ${dashToken}` } : {})
          }
        });
      }

      const filePath = uploadRes.data?.filePath;
      if (!filePath) throw new Error('Brak ścieżki wgrania');

      const newPreferences = {
        ...profileData.preferences,
        avatar_url: filePath,
        avatar_color: null
      };

      setProfileData(prev => ({
        ...prev,
        preferences: newPreferences
      }));

      // Zapisz od razu preferencje z awatarem
      updateUserPreferences(newPreferences);
      try { dashUpdatePreferences(newPreferences); } catch (e) {}
      await rcpApi.put('/auth/me', { preferences: newPreferences });

      toast.success('Zdjęcie profilowe wgrane i zsynchronizowane!');
    } catch (error) {
      console.error('Błąd wgrywania zdjęcia', error);
      toast.error('Nie udało się wgrać zdjęcia');
    } finally {
      setIsUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Usunięcie zdjęcia awatara
  const handleRemoveAvatar = async () => {
    const newPreferences = {
      ...profileData.preferences,
      avatar_url: null,
      avatar_color: profileData.preferences?.avatar_color || '#3b82f6'
    };

    setProfileData(prev => ({
      ...prev,
      preferences: newPreferences
    }));

    updateUserPreferences(newPreferences);
    try { dashUpdatePreferences(newPreferences); } catch (e) {}

    try {
      await rcpApi.put('/auth/me', { preferences: newPreferences });
      toast.success('Zdjęcie usunięte. Przywrócono kolorowy awatar.');
    } catch (error) {
      console.error('Błąd usuwania zdjęcia', error);
      toast.error('Błąd zapisu na serwerze');
    }
  };

  // Zmiana koloru awatara
  const handleColorChange = async (color) => {
    const newPreferences = {
      ...profileData.preferences,
      avatar_color: color,
      avatar_url: null
    };

    setProfileData(prev => ({
      ...prev,
      preferences: newPreferences
    }));

    updateUserPreferences(newPreferences);
    try { dashUpdatePreferences(newPreferences); } catch (e) {}

    try {
      await rcpApi.put('/auth/me', { preferences: newPreferences });
      toast.success('Zmieniono kolor awatara');
    } catch (error) {
      console.error('Błąd zapisu koloru', error);
    }
  };

  const executeProfileSave = async (totpCode = undefined) => {
    setIsSubmitting(true);
    try {
      const payload = { 
        full_name: profileData.full_name,
        email: profileData.email,
        preferences: profileData.preferences
      };

      if (profileData.new_password) {
        payload.current_password = profileData.current_password;
        payload.new_password = profileData.new_password;
        if (totpCode) {
          payload.totp_code = totpCode;
        }
      }

      const { data: updatedRes } = await rcpApi.put('/auth/me', payload);
      if (updatedRes?.token) {
        localStorage.setItem('rcp_token', updatedRes.token);
      }
      if (profileData.new_password) {
        try { sessionStorage.removeItem('eta_pw_warn'); } catch {}
      }
      
      toast.success('Profil zaktualizowany! Zmiany zostały zsynchronizowane (RCP = Dashboard).');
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
        const dashCheck = useAuthStore.getState().checkAuth;
        if (dashCheck) dashCheck();
      } catch (e) {}

    } catch (error) {
      console.error('Błąd aktualizacji profilu:', error);
      toast.error(error.response?.data?.message || 'Nie udało się zaktualizować profilu');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Zapis formularza profilu
  const saveProfile = async (e) => {
    e.preventDefault();
    if (profileData.new_password) {
      const isRcpAdmin = user?.role === 'admin' || user?.is_admin;
      const minLen = isRcpAdmin ? 10 : 8;
      if (profileData.new_password.length < minLen) {
        return toast.error(
          isRcpAdmin
            ? 'Hasło administratora musi mieć co najmniej 10 znaków (małe i wielkie litery, cyfrę oraz znak specjalny)'
            : 'Nowe hasło musi mieć co najmniej 8 znaków (przynajmniej 1 literę i 1 cyfrę)'
        );
      }
      if (profileData.new_password !== profileData.confirm_password) {
        return toast.error('Nowe hasła nie są identyczne');
      }
      if (!profileData.current_password) {
        return toast.error('Podaj obecne hasło, aby je zmienić');
      }
      setIsPasswordConfirmOpen(true);
      return;
    }

    await executeProfileSave();
  };

  // Pomocniczy URL do zdjęcia awatara
  const getAvatarSrc = (path) => {
    if (!path) return null;
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    const base = API_URL.replace(/\/api\/?$/, '');
    return `${base}${path}`;
  };

  const tabs = [
    { id: 'profile', icon: <User size={20} />, label: 'Mój Profil', description: 'Awatar, dane osobowe i hasło' },
    { id: 'appearance', icon: <Palette size={20} />, label: 'Personalizacja', description: 'Motyw, układ i styl' },
  ];

  return (
    <div className="flex flex-col md:flex-row gap-6 h-full min-h-[80vh]">
      {/* Settings Sidebar */}
      <div className="w-full md:w-64 flex-shrink-0">
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mb-6 flex items-center gap-2">
          <Settings className="text-blue-500" /> Ustawienia
        </h1>
        <nav className="space-y-2">
          {tabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`w-full flex items-start gap-3 p-3 rounded-xl transition-all duration-200 text-left ${
                activeTab === tab.id
                  ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 shadow-sm border border-blue-100 dark:border-blue-800'
                  : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-transparent'
              }`}
            >
              <div className={`mt-0.5 ${activeTab === tab.id ? 'text-blue-600 dark:text-blue-400' : 'text-neutral-400'}`}>
                {tab.icon}
              </div>
              <div>
                <p className="font-medium text-sm">{tab.label}</p>
                <p className="text-xs opacity-70 mt-0.5 hidden md:block">{tab.description}</p>
              </div>
            </button>
          ))}
        </nav>

        {/* Informacja o synchronizacji */}
        <div className="mt-8 p-4 bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-neutral-800/80 dark:to-blue-950/20 border border-blue-100 dark:border-blue-900/40 rounded-2xl">
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-semibold text-xs mb-1.5">
            <RefreshCw size={14} className="animate-spin-slow" /> Pełna Synchronizacja
          </div>
          <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
            Zmiana hasła, awatara, koloru i danych w tym miejscu automatycznie aktualizuje Twoje konto w Dashboardzie.
          </p>
        </div>
      </div>

      {/* Settings Content */}
      <div className="flex-1 bg-white dark:bg-neutral-800 rounded-2xl shadow-sm border border-neutral-200 dark:border-neutral-700 overflow-hidden">
        
        {/* PROFILE TAB */}
        {activeTab === 'profile' && (
          <div className="p-6 md:p-8">
            <div className="mb-8 border-b border-neutral-100 dark:border-neutral-700 pb-6 flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">Informacje o profilu</h2>
                <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
                  Zarządzaj swoim awatarem, kolorem profilu, danymi osobowymi i hasłem.
                </p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 rounded-full border border-blue-200 dark:border-blue-800">
                Wspólne konto ETA
              </span>
            </div>

            <form onSubmit={saveProfile} className="max-w-2xl space-y-8">
              
              {/* Sekcja AWATARA */}
              <div className="p-5 rounded-2xl bg-neutral-50 dark:bg-neutral-900/50 border border-neutral-200 dark:border-neutral-700/80 space-y-5">
                <label className="block text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  Zdjęcie profilowe i awatar
                </label>

                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">
                  {/* Duży podgląd awatara */}
                  <div className="relative group">
                    <div 
                      className="w-24 h-24 rounded-full flex items-center justify-center text-white text-3xl font-extrabold border-4 border-white dark:border-neutral-800 shadow-md overflow-hidden transition-all duration-300"
                      style={{ 
                        backgroundColor: profileData.preferences?.avatar_color || '#3b82f6' 
                      }}
                    >
                      {profileData.preferences?.avatar_url ? (
                        <img 
                          src={getAvatarSrc(profileData.preferences.avatar_url)} 
                          alt="Avatar" 
                          className="w-full h-full object-cover" 
                        />
                      ) : (
                        profileData.full_name 
                          ? profileData.full_name.charAt(0).toUpperCase() 
                          : (user?.username ? user.username.charAt(0).toUpperCase() : 'U')
                      )}
                    </div>
                    {profileData.preferences?.avatar_url && (
                      <span className="absolute bottom-0 right-0 p-1 bg-emerald-500 text-white rounded-full border-2 border-white dark:border-neutral-800 shadow-sm" title="Własne zdjęcie wgrane">
                        <Check size={12} />
                      </span>
                    )}
                  </div>

                  {/* Przyciski i akcje awatara */}
                  <div className="flex-1 space-y-3 text-center sm:text-left">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                      <input 
                        type="file" 
                        accept="image/*" 
                        className="hidden" 
                        ref={fileInputRef} 
                        onChange={handleAvatarUpload} 
                      />
                      <button 
                        type="button" 
                        disabled={isUploadingAvatar}
                        onClick={() => fileInputRef.current?.click()}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg shadow-sm shadow-blue-500/20 transition-all flex items-center gap-2"
                      >
                        <Upload size={14} />
                        {isUploadingAvatar ? 'Wgrywanie...' : 'Wgraj nowe zdjęcie'}
                      </button>

                      {profileData.preferences?.avatar_url && (
                        <button 
                          type="button" 
                          onClick={handleRemoveAvatar}
                          className="px-3.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors border border-red-200 dark:border-red-800/40 flex items-center gap-1.5"
                        >
                          <Trash2 size={14} />
                          Usuń zdjęcie
                        </button>
                      )}
                    </div>

                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Rekomendowany format kwadratowy (PNG, JPG, WEBP). Maks. 5 MB.
                    </p>

                    {/* Paleta kolorów awatara */}
                    <div className="pt-2">
                      <span className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-2">
                        Lub wybierz kolor tła awatara:
                      </span>
                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                        {AVATAR_COLORS.map(color => {
                          const isSelected = !profileData.preferences?.avatar_url && profileData.preferences?.avatar_color === color;
                          return (
                            <button
                              key={color}
                              type="button"
                              onClick={() => handleColorChange(color)}
                              className={`w-7 h-7 rounded-full transition-transform hover:scale-110 flex items-center justify-center relative ${
                                isSelected ? 'ring-2 ring-offset-2 ring-blue-500 scale-110' : ''
                              }`}
                              style={{ backgroundColor: color }}
                              title={`Wybierz kolor ${color}`}
                            >
                              {isSelected && <Check size={14} className="text-white drop-shadow-sm" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Sekcja DANYCH OSOBOWYCH */}
              <div className="space-y-4">
                <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <User size={18} className="text-blue-500" /> Dane osobowe
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1.5">
                      Nazwa użytkownika (Login)
                    </label>
                    <input
                      type="text"
                      name="username"
                      value={user?.username || ''}
                      disabled
                      readOnly
                      className="w-full px-4 py-2.5 bg-neutral-100 dark:bg-neutral-900/80 border border-neutral-200 dark:border-neutral-700 rounded-xl text-neutral-500 dark:text-neutral-400 text-sm font-medium cursor-not-allowed"
                    />
                    <p className="text-[11px] text-neutral-400 mt-1">Login jest unikalny i wspólny dla RCP oraz Dashboardu.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1.5">
                      Rola w systemie
                    </label>
                    <input
                      type="text"
                      value={user?.role === 'admin' ? 'Administrator' : 'Użytkownik / Pracownik'}
                      disabled
                      readOnly
                      className="w-full px-4 py-2.5 bg-neutral-100 dark:bg-neutral-900/80 border border-neutral-200 dark:border-neutral-700 rounded-xl text-neutral-500 dark:text-neutral-400 text-sm font-medium cursor-not-allowed"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider mb-1.5">
                      Imię i Nazwisko
                    </label>
                    <input
                      type="text"
                      name="full_name"
                      value={profileData.full_name}
                      onChange={handleProfileChange}
                      className="w-full px-4 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 outline-none text-neutral-900 dark:text-neutral-100 text-sm transition-all"
                      placeholder="Wpisz imię i nazwisko"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider mb-1.5">
                      Adres E-mail
                    </label>
                    <div className="relative">
                      <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                      <input
                        type="email"
                        name="email"
                        value={profileData.email}
                        onChange={handleProfileChange}
                        className="w-full pl-10 pr-4 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 outline-none text-neutral-900 dark:text-neutral-100 text-sm transition-all"
                        placeholder="adres@firma.pl"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Sekcja BEZPIECZEŃSTWA (ZMIANA HASŁA) */}
              <div className="space-y-4 pt-6 border-t border-neutral-100 dark:border-neutral-700">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                    <Key size={18} className="text-amber-500" /> Bezpieczeństwo i zmiana hasła
                  </h3>
                  <span className="text-xs text-neutral-400">Opcjonalnie</span>
                </div>

                <div className="p-4 bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-800/40 rounded-xl">
                  <p className="text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                    <CheckCircle2 size={15} className="shrink-0" />
                    Nowe hasło będzie obowiązywać od razu zarówno przy logowaniu do RCP, jak i do Dashboardu ETA.
                  </p>
                </div>
                
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider mb-1.5">
                    Obecne hasło
                  </label>
                  <div className="relative">
                    <input
                      type={showCurrentPass ? 'text' : 'password'}
                      name="current_password"
                      value={profileData.current_password}
                      onChange={handleProfileChange}
                      autoComplete="new-password"
                      readOnly
                      onFocus={(e) => e.target.removeAttribute('readonly')}
                      className="w-full px-4 py-2.5 pr-10 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 outline-none text-neutral-900 dark:text-neutral-100 text-sm transition-all"
                      placeholder="Wymagane tylko jeśli zmieniasz hasło"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPass(!showCurrentPass)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                    >
                      {showCurrentPass ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider mb-1.5">
                      Nowe hasło
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPass ? 'text' : 'password'}
                        name="new_password"
                        value={profileData.new_password}
                        onChange={handleProfileChange}
                        autoComplete="new-password"
                        className="w-full px-4 py-2.5 pr-10 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 outline-none text-neutral-900 dark:text-neutral-100 text-sm transition-all"
                        placeholder={user?.role === 'admin' || user?.is_admin ? 'Min. 10 znaków (wymóg Admina)' : 'Min. 8 znaków (litera + cyfra)'}
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPass(!showNewPass)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                      >
                        {showNewPass ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    
                    <PasswordRequirementsChecklist
                      password={profileData.new_password}
                      confirmPassword={profileData.confirm_password}
                      isAdmin={user?.role === 'admin' || user?.is_admin}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider mb-1.5">
                      Powtórz nowe hasło
                    </label>
                    <input
                      type="password"
                      name="confirm_password"
                      value={profileData.confirm_password}
                      onChange={handleProfileChange}
                      autoComplete="new-password"
                      className="w-full px-4 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 outline-none text-neutral-900 dark:text-neutral-100 text-sm transition-all"
                      placeholder="Wpisz ponownie nowe hasło"
                    />
                    {profileData.confirm_password && (
                      <p className={`text-[11px] mt-1 font-medium ${
                        profileData.new_password === profileData.confirm_password ? 'text-emerald-500' : 'text-red-500'
                      }`}>
                        {profileData.new_password === profileData.confirm_password ? '✓ Hasła są identyczne' : '✗ Hasła różnią się'}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Przycisk Zapisz Zmiany */}
              <div className="pt-6 border-t border-neutral-100 dark:border-neutral-700 flex items-center justify-between">
                <span className="text-xs text-neutral-500">
                  Wszystkie zmiany zostaną natychmiast zapisane w bazie danych.
                </span>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm rounded-xl shadow-md shadow-blue-500/20 transition-all flex items-center gap-2 disabled:opacity-50"
                >
                  <Save size={18} />
                  {isSubmitting ? 'Zapisywanie...' : 'Zapisz profil'}
                </button>
              </div>
            </form>

            <PasswordChangeConfirmModal
              isOpen={isPasswordConfirmOpen}
              onClose={() => setIsPasswordConfirmOpen(false)}
              onConfirm={(code) => executeProfileSave(code)}
              isAdmin={user?.role === 'admin' || !!user?.is_admin}
              twoFactorEnabled={!!user?.two_factor_enabled}
              isSubmitting={isSubmitting}
              onGoTo2faSetup={() => {
                window.location.href = '/settings';
              }}
            />
          </div>
        )}

        {/* APPEARANCE (PERSONALIZACJA) TAB */}
        {activeTab === 'appearance' && (
          <div className="p-6 md:p-8">
            <div className="mb-8 border-b border-neutral-100 dark:border-neutral-700 pb-6 flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">Personalizacja interfejsu</h2>
                <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
                  Dostosuj motyw, skalowanie czcionek, szerokość widoku oraz preferencje pracy.
                </p>
              </div>
              <Sparkles size={24} className="text-blue-500 opacity-80" />
            </div>

            <div className="max-w-2xl space-y-6">
              
              {/* Motyw jasny / ciemny */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="font-semibold text-neutral-900 dark:text-neutral-100">Motyw kolorystyczny</h3>
                    <p className="text-xs text-neutral-500 mt-0.5">Wybierz tryb wyświetlania dopasowany do Twoich oczu.</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => handleThemeChange('light')}
                    className={`py-3.5 px-4 rounded-xl flex flex-col items-center gap-2.5 border-2 transition-all ${
                      theme === 'light' 
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 font-semibold shadow-sm' 
                        : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <Sun size={26} className={theme === 'light' ? 'text-amber-500' : ''} />
                    <span className="text-sm">Jasny motyw</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleThemeChange('dark')}
                    className={`py-3.5 px-4 rounded-xl flex flex-col items-center gap-2.5 border-2 transition-all ${
                      theme === 'dark' 
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 font-semibold shadow-sm' 
                        : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <Moon size={26} className={theme === 'dark' ? 'text-blue-400' : ''} />
                    <span className="text-sm">Ciemny motyw</span>
                  </button>
                </div>
              </div>

              {/* Szerokość zawartości */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="font-semibold text-neutral-900 dark:text-neutral-100">Szerokość zawartości widoku</h3>
                    <p className="text-xs text-neutral-500 mt-0.5">Dostosuj szerokość układu na monitorach panoramicznych.</p>
                  </div>
                  <Layout size={18} className="text-neutral-400" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => handleAppearanceChange('layout_width', 'standard')}
                    className={`py-3 px-4 rounded-xl flex items-center gap-3 border-2 transition-all ${
                      (!profileData.preferences?.layout_width || profileData.preferences?.layout_width === 'standard') 
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 font-semibold' 
                        : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <div className="w-10 h-7 border-x-4 border-neutral-300 dark:border-neutral-600 flex justify-center items-center rounded-sm">
                      <div className="h-full bg-neutral-300 dark:bg-neutral-600 w-4"></div>
                    </div>
                    <div className="text-left">
                      <span className="text-sm block">Standardowa</span>
                      <span className="text-[11px] opacity-70">Wyśrodkowana (max-w-7xl)</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleAppearanceChange('layout_width', 'full')}
                    className={`py-3 px-4 rounded-xl flex items-center gap-3 border-2 transition-all ${
                      profileData.preferences?.layout_width === 'full' 
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 font-semibold' 
                        : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <div className="w-10 h-7 bg-neutral-300 dark:bg-neutral-600 rounded-sm"></div>
                    <div className="text-left">
                      <span className="text-sm block">Pełna szerokość</span>
                      <span className="text-[11px] opacity-70">100% ekranu roboczego</span>
                    </div>
                  </button>
                </div>
              </div>

              {/* Rozmiar interfejsu (UI Scale) */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="font-semibold text-neutral-900 dark:text-neutral-100">Rozmiar interfejsu (Skalowanie)</h3>
                    <p className="text-xs text-neutral-500 mt-0.5">Dostosuj wielkość czcionek i przycisków w całym systemie.</p>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => handleAppearanceChange('ui_scale', 'small')}
                    className={`py-3 px-3 rounded-xl flex flex-col items-center gap-1 border-2 transition-all ${
                      profileData.preferences?.ui_scale === 'small' 
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 font-semibold' 
                        : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <span className="font-bold text-xs">Aa</span>
                    <span className="text-xs">Mały (14px)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleAppearanceChange('ui_scale', 'standard')}
                    className={`py-3 px-3 rounded-xl flex flex-col items-center gap-1 border-2 transition-all ${
                      (!profileData.preferences?.ui_scale || profileData.preferences?.ui_scale === 'standard') 
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 font-semibold' 
                        : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <span className="font-bold text-base">Aa</span>
                    <span className="text-xs">Średni (16px)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleAppearanceChange('ui_scale', 'large')}
                    className={`py-3 px-3 rounded-xl flex flex-col items-center gap-1 border-2 transition-all ${
                      profileData.preferences?.ui_scale === 'large' 
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 font-semibold' 
                        : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <span className="font-bold text-lg">Aa</span>
                    <span className="text-xs">Duży (18px)</span>
                  </button>
                </div>
              </div>

              {/* Domyślny okres eksportu raportów */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="font-semibold text-neutral-900 dark:text-neutral-100">Domyślny okres raportowania</h3>
                    <p className="text-xs text-neutral-500 mt-0.5">Określa, który okres jest zaznaczony domyślnie przy generowaniu raportów Excel.</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => handleAppearanceChange('default_export_period', 'current_month')}
                    className={`py-3 px-4 rounded-xl flex items-center justify-center gap-2 border-2 transition-all ${
                      (!profileData.preferences?.default_export_period || profileData.preferences?.default_export_period === 'current_month') 
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 font-semibold' 
                        : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <CheckCircle2 size={16} />
                    <span className="text-sm font-medium">Bieżący miesiąc</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleAppearanceChange('default_export_period', 'all_year')}
                    className={`py-3 px-4 rounded-xl flex items-center justify-center gap-2 border-2 transition-all ${
                      profileData.preferences?.default_export_period === 'all_year' 
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 font-semibold' 
                        : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <CheckCircle2 size={16} />
                    <span className="text-sm font-medium">Cały rok</span>
                  </button>
                </div>
              </div>

            </div>
          </div>
        )}

      </div>
    </div>
  );
};

export default RCPSettingsPage;
