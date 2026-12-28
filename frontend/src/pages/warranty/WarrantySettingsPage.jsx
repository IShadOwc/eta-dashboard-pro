import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Settings, Palette, Bell, Clock, User, Save, Moon, Sun, Type,
  Check, Mail, Send, AlertTriangle, CheckCircle2, ExternalLink, Shield,
  Sliders, Eye, Key, RefreshCw, Layout, Layers
} from 'lucide-react';
import axios from 'axios';
import toast from 'react-hot-toast';
import useAuthStore from '../../store/authStore';
import { useUIStore } from '../../store/uiStore';
import { useThemeStore } from '../../store/themeStore';
import { useWarrantyMeta, card, inputCls, btnPrimary, btnGhost, fmtDT, relTime } from '../../components/warranty/common';
import { WARRANTY_UI_MODES } from '../../components/warranty/warrantyUiModes';
import api from '../../api/axios';
import API_URL from '../../config';

const WarrantySettingsPage = () => {
  const { user, updateUserPreferences } = useAuthStore();
  const { layoutWidth, setLayoutWidth, warrantyUiMode, setWarrantyUiMode } = useUIStore();
  const { theme, toggleTheme, fontSize, setFontSize } = useThemeStore();
  const { me, meta, reload: reloadMeta } = useWarrantyMeta();

  const [activeTab, setActiveTab] = useState('appearance');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isTestingEmail, setIsTestingEmail] = useState(false);
  const [testEmail, setTestEmail] = useState('');

  // Sprawy bez aktywności (podgląd na żywo)
  const [staleTickets, setStaleTickets] = useState([]);
  const [loadingStale, setLoadingStale] = useState(false);

  // Formularz preferencji
  const [formData, setFormData] = useState({
    full_name: user?.full_name || '',
    email: user?.email || '',
    phone: user?.phone || '',
    current_password: '',
    new_password: '',
    confirm_password: '',
    preferences: {
      layout_width: layoutWidth || 'standard',
      warranty_ui_mode: warrantyUiMode || 'classic',
      // Powiadomienia
      warranty_email_notifications: true,
      warranty_app_notifications: true,
      warranty_notify_new_ticket: true,
      warranty_notify_assigned: true,
      warranty_notify_sla_warning: true,
      warranty_notify_sla_breach: true,
      warranty_notify_status_change: true,
      warranty_notify_comment: true,
      // Przypomnienia o braku aktywności w sprawach
      warranty_inactivity_enabled: true,
      warranty_inactivity_days: 3,
      warranty_inactivity_badge: true,
      warranty_inactivity_card_warning: true,
      warranty_inactivity_email_alert: true,
      warranty_inactivity_exclude_paused: true,
      // Filtry domyślne
      warranty_default_filter_open: true,
      warranty_default_filter_mine: false,
      // Podpis w pismach
      warranty_signature: 'Zespół Obsługi Gwarancji ETA Sp. z o.o.\nul. Jasna 14, 44-100 Gliwice\ne-mail: serwis@etagliwice.pl'
    }
  });

  useEffect(() => {
    if (user) {
      const prefs = user.preferences || {};
      const userEmail = user.email || '';
      setFormData((prev) => ({
        ...prev,
        full_name: user.full_name || '',
        email: userEmail,
        phone: user.phone || '',
        preferences: {
          ...prev.preferences,
          ...prefs,
          layout_width: prefs.layout_width || layoutWidth || 'standard',
          warranty_ui_mode: prefs.warranty_ui_mode || warrantyUiMode || 'classic'
        }
      }));
      setTestEmail((prev) => prev || userEmail);
    }
  }, [user?.id]);

  // Załadowanie otwartych spraw do podglądu spraw bez aktywności
  const loadStaleTickets = async () => {
    setLoadingStale(true);
    try {
      const res = await api.get('/warranty/tickets', { params: { open: '1' } });
      const tickets = Array.isArray(res.data) ? res.data : (res.data?.tickets || []);
      const thresholdDays = Number(formData.preferences.warranty_inactivity_days) || 3;
      const excludePaused = Boolean(formData.preferences.warranty_inactivity_exclude_paused);
      const now = Date.now();

      const filtered = tickets.filter((t) => {
        const isPaused = (t.aux_flags || []).some((f) => f.includes('Oczekiwanie na producenta') || f.includes('Oczekiwanie na dokumenty'));
        if (excludePaused && isPaused) return false;
        const lastDate = t.last_event_at ? new Date(t.last_event_at) : (t.updated_at ? new Date(t.updated_at) : new Date(t.received_at));
        const diffDays = Math.floor((now - lastDate.getTime()) / (1000 * 60 * 60 * 24));
        t._daysInactive = diffDays;
        t._lastActiveDate = lastDate;
        return diffDays >= thresholdDays;
      }).sort((a, b) => b._daysInactive - a._daysInactive);

      setStaleTickets(filtered);
    } catch (e) {
      console.warn('Nie udało się pobrać spraw do weryfikacji bezczynności:', e);
    } finally {
      setLoadingStale(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'reminders') {
      loadStaleTickets();
    }
  }, [activeTab, formData.preferences.warranty_inactivity_days, formData.preferences.warranty_inactivity_exclude_paused]);

  // Zmiana pojedynczej opcji z natychmiastowym zapisem na żywo (live auto-save)
  const handlePrefChange = async (key, value) => {
    const newPreferences = {
      ...formData.preferences,
      [key]: value
    };

    setFormData((prev) => ({
      ...prev,
      preferences: newPreferences
    }));

    if (key === 'layout_width') {
      setLayoutWidth(value);
    }
    if (key === 'warranty_ui_mode') {
      setWarrantyUiMode(value);
    }

    updateUserPreferences(newPreferences);

    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.put(`${API_URL}/auth/me`, { preferences: newPreferences }, { headers });
      if (reloadMeta) reloadMeta();
    } catch (err) {
      console.error('Błąd zapisu preferencji na serwerze:', err);
      toast.error('Błąd podczas zapisywania ustawień');
    }
  };

  const handleThemeChange = async (newTheme) => {
    if (theme !== newTheme) {
      toggleTheme();
    }
    handlePrefChange('theme', newTheme);
  };

  const handleFontSizeChange = async (sz) => {
    setFontSize(sz);
    handlePrefChange('ui_scale', sz);
  };

  const handleSaveProfile = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (formData.new_password && formData.new_password !== formData.confirm_password) {
      toast.error('Nowe hasła nie są identyczne');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        full_name: formData.full_name,
        email: formData.email,
        phone: formData.phone,
        preferences: formData.preferences
      };

      if (formData.new_password) {
        payload.current_password = formData.current_password;
        payload.new_password = formData.new_password;
      }

      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.put(`${API_URL}/auth/me`, payload, { headers });

      updateUserPreferences(formData.preferences);
      if (reloadMeta) reloadMeta();

      toast.success('Dane profilu zostały pomyślnie zaktualizowane!');
      setFormData((prev) => ({
        ...prev,
        current_password: '',
        new_password: '',
        confirm_password: ''
      }));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd podczas zapisywania profilu');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendTestNotification = async () => {
    const targetEmail = (testEmail || formData.email || user?.email || '').trim();
    if (!targetEmail) {
      toast.error('Wpisz adres e-mail, na który ma zostać wysłana wiadomość testowa');
      return;
    }

    setIsTestingEmail(true);
    try {
      await api.post('/warranty/email/test-send', {
        to: targetEmail,
        mode: 'test',
        subject: '[TEST] Testowe powiadomienie z Modułu Gwarancji ETA',
        body: [
          `Szanowni Państwo,`,
          ``,
          `To jest wiadomość testowa wysłana z Modułu Gwarancji ETA Gliwice.`,
          `Otrzymanie tego e-maila potwierdza prawidłowe działanie powiadomień systemowych dla wskazanego adresu.`,
          ``,
          `Data wygenerowania: ${new Date().toLocaleString('pl-PL')}`,
          ``,
          `Z poważaniem,`,
          `Zespół Obsługi Gwarancji ETA Sp. z o.o.`
        ].join('\n')
      });
      toast.success(`Wysłano testowe powiadomienie e-mail na adres ${targetEmail}`);
      if (!formData.email) {
        setFormData((prev) => ({ ...prev, email: targetEmail }));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd wysyłki testowego maila');
    } finally {
      setIsTestingEmail(false);
    }
  };

  const tabs = [
    {
      id: 'appearance',
      icon: <Palette size={19} />,
      label: 'Wygląd i układ',
      description: 'Szerokość interfejsu (zwarty / pełny), motyw, rozmiar czcionki'
    },
    {
      id: 'notifications',
      icon: <Bell size={19} />,
      label: 'Powiadomienia',
      description: 'Zarządzaj alertami e-mail i powiadomieniami w aplikacji'
    },
    {
      id: 'reminders',
      icon: <Clock size={19} />,
      label: 'Przypomnienia i bezczynność',
      description: 'Automatyczne alerty o braku aktywności w otwartych sprawach'
    },
    {
      id: 'profile',
      icon: <User size={19} />,
      label: 'Mój profil i podpis',
      description: 'Dane użytkownika, oficjalny podpis w pismach ETA'
    }
  ];

  return (
    <div className="space-y-6">
      {/* Nagłówek */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2.5">
            <Settings className="text-emerald-600 dark:text-emerald-400" />
            <span>Ustawienia Modułu Gwarancji</span>
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
            Dostosuj szerokość widoku, reguły powiadomień oraz przypomnienia o braku aktywności w sprawach.
          </p>
        </div>
        <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shadow-2xs">
          <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400" />
          <span>Wszystkie zmiany zapisywane automatycznie</span>
        </div>
      </div>

      {/* Główna sekcja z menu zakładek po lewej stronie */}
      <div className="flex flex-col md:flex-row gap-6 min-h-[70vh]">
        {/* Lewy panel zakładek */}
        <div className="w-full md:w-72 shrink-0">
          <nav className="space-y-2">
            {tabs.map((tb) => {
              const active = activeTab === tb.id;
              return (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => setActiveTab(tb.id)}
                  className={`w-full flex items-start gap-3 p-3.5 rounded-xl transition-all duration-200 text-left border ${
                    active
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 shadow-xs font-semibold'
                      : 'bg-white dark:bg-neutral-800/80 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-800 border-neutral-200 dark:border-neutral-700/80'
                  }`}
                >
                  <div className={`mt-0.5 ${active ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-400'}`}>
                    {tb.icon}
                  </div>
                  <div>
                    <div className="text-sm font-bold leading-tight">{tb.label}</div>
                    <div className="text-[11px] opacity-75 mt-1 leading-snug">{tb.description}</div>
                  </div>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Prawy panel treści aktywnej zakładki */}
        <div className="flex-1 bg-white dark:bg-neutral-800 rounded-2xl shadow-xs border border-neutral-200 dark:border-neutral-700 p-6 md:p-8">
          {/* ========================================================================= */}
          {/* ZAKŁADKA 1: WYGLĄD I UKŁAD                                                */}
          {/* ========================================================================= */}
          {activeTab === 'appearance' && (
            <div className="space-y-8">
              <div>
                <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">Tryb interfejsu i układ widoku</h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                  Wybierz sposób organizacji nawigacji, pulpitu i rejestru zgłoszeń w module ETA Gwarancje. Zmiana działa natychmiast i zapisuje się dla Twojego konta.
                </p>
              </div>

              {/* Wybór jednego z 3 trybów interfejsu (układ i rozłożenie funkcji) */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700/80 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                    <Layers size={16} className="text-emerald-600" />
                    Tryb pracy i rozmieszczenie funkcji (6 wariantów)
                  </h3>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Opcja 1 zachowuje dotychczasowy układ. Opcje 2–6 oferują różne sposoby nawigacji, ekranu startowego i obsługi spraw (w tym Opcja 6: 100% User-Friendly Smart Focus).
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-1">
                  {WARRANTY_UI_MODES.map((m) => {
                    const active = (formData.preferences?.warranty_ui_mode || warrantyUiMode || 'classic') === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handlePrefChange('warranty_ui_mode', m.id)}
                        className={`p-4 rounded-2xl flex flex-col items-stretch gap-3 border-2 transition-all text-left ${
                          active
                            ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 shadow-sm'
                            : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800/60 hover:border-emerald-300 dark:hover:border-emerald-700'
                        }`}
                      >
                        {/* Mini-makieta układu */}
                        <div className="w-full h-24 rounded-xl bg-neutral-900 border border-neutral-700/80 p-2 flex flex-col justify-between overflow-hidden shadow-inner">
                          {m.id === 'classic' && (
                            <div className="flex-1 flex gap-1.5 h-full">
                              <div className="w-1/4 bg-neutral-800 rounded p-1 flex flex-col gap-1">
                                <div className="h-1.5 w-3/4 bg-emerald-500/70 rounded" />
                                <div className="h-1 w-full bg-neutral-600 rounded" />
                                <div className="h-1 w-full bg-neutral-700 rounded" />
                                <div className="h-1 w-5/6 bg-neutral-700 rounded" />
                                <div className="h-1 w-4/5 bg-neutral-700 rounded" />
                              </div>
                              <div className="flex-1 flex flex-col gap-1">
                                <div className="h-3 bg-neutral-800 rounded flex items-center justify-end gap-0.5 px-1">
                                  <div className="w-1.5 h-1.5 rounded-full bg-neutral-600" />
                                  <div className="w-1.5 h-1.5 rounded-full bg-neutral-600" />
                                  <div className="w-1.5 h-1.5 rounded-full bg-emerald-500/70" />
                                </div>
                                <div className="grid grid-cols-4 gap-1">
                                  <div className="h-3 bg-emerald-500/25 rounded" />
                                  <div className="h-3 bg-amber-500/25 rounded" />
                                  <div className="h-3 bg-red-500/25 rounded" />
                                  <div className="h-3 bg-blue-500/25 rounded" />
                                </div>
                                <div className="flex-1 bg-neutral-800/80 rounded p-1 flex flex-col gap-1">
                                  <div className="h-1.5 w-full bg-neutral-700 rounded" />
                                  <div className="h-1.5 w-5/6 bg-neutral-700/70 rounded" />
                                </div>
                              </div>
                            </div>
                          )}
                          {m.id === 'workspace' && (
                            <div className="flex-1 flex gap-1.5 h-full">
                              <div className="w-5 bg-neutral-800 rounded p-0.5 flex flex-col items-center gap-1">
                                <div className="w-3 h-3 rounded bg-emerald-500" />
                                <div className="w-2.5 h-1.5 rounded bg-emerald-400/60" />
                                <div className="w-2.5 h-1.5 rounded bg-neutral-600" />
                                <div className="w-2.5 h-px bg-neutral-700 my-0.5" />
                                <div className="w-2.5 h-1.5 rounded bg-neutral-600" />
                              </div>
                              <div className="w-5/12 bg-neutral-800/90 rounded p-1 flex flex-col gap-1">
                                <div className="h-2.5 bg-emerald-500/30 border border-emerald-500/50 rounded" />
                                <div className="h-2.5 bg-neutral-700/70 rounded" />
                                <div className="h-2.5 bg-neutral-700/50 rounded" />
                                <div className="h-2.5 bg-neutral-700/40 rounded" />
                              </div>
                              <div className="flex-1 bg-emerald-950/40 border border-emerald-500/30 rounded p-1 flex flex-col gap-1">
                                <div className="h-2 w-2/3 bg-emerald-400/50 rounded" />
                                <div className="h-1.5 w-full bg-neutral-700 rounded" />
                                <div className="flex-1 bg-neutral-800/80 rounded" />
                              </div>
                            </div>
                          )}
                          {m.id === 'simple' && (
                            <div className="flex-1 flex flex-col gap-1.5 h-full">
                              <div className="h-3.5 bg-neutral-800 rounded px-1.5 flex items-center justify-between">
                                <div className="flex items-center gap-1">
                                  <div className="w-4 h-1.5 bg-emerald-500 rounded" />
                                  <div className="w-4 h-1.5 bg-neutral-600 rounded" />
                                  <div className="w-4 h-1.5 bg-neutral-600 rounded" />
                                </div>
                                <div className="w-5 h-2 bg-emerald-500 rounded" />
                              </div>
                              <div className="grid grid-cols-3 gap-1">
                                <div className="h-5 bg-emerald-500/25 border border-emerald-500/40 rounded" />
                                <div className="h-5 bg-blue-500/20 border border-blue-500/30 rounded" />
                                <div className="h-5 bg-amber-500/20 border border-amber-500/30 rounded" />
                              </div>
                              <div className="flex-1 grid grid-cols-2 gap-1">
                                <div className="bg-neutral-800/90 rounded p-1" />
                                <div className="bg-neutral-800/70 rounded p-1" />
                              </div>
                            </div>
                          )}
                          {m.id === 'board' && (
                            <div className="flex-1 flex flex-col gap-1 h-full justify-between">
                              <div className="h-2.5 bg-neutral-800 rounded px-1 flex items-center justify-between">
                                <div className="w-8 h-1 bg-emerald-400 rounded" />
                                <div className="w-4 h-1.5 bg-emerald-500 rounded" />
                              </div>
                              <div className="flex-1 grid grid-cols-3 gap-1">
                                <div className="bg-red-500/15 border border-red-500/30 rounded p-0.5 flex flex-col gap-0.5">
                                  <div className="h-2 bg-neutral-800 rounded" />
                                  <div className="h-2 bg-neutral-800 rounded" />
                                </div>
                                <div className="bg-neutral-800/80 rounded p-0.5 flex flex-col gap-0.5">
                                  <div className="h-2 bg-emerald-500/30 rounded" />
                                  <div className="h-2 bg-neutral-700 rounded" />
                                </div>
                                <div className="bg-neutral-800/80 rounded p-0.5 flex flex-col gap-0.5">
                                  <div className="h-2 bg-amber-500/30 rounded" />
                                  <div className="h-2 bg-neutral-700 rounded" />
                                </div>
                              </div>
                              <div className="mx-auto w-2/3 h-2.5 bg-neutral-800 border border-emerald-500/50 rounded-full flex items-center justify-center gap-1 px-1">
                                <div className="w-2.5 h-1 bg-emerald-400 rounded-full" />
                                <div className="w-2 h-1 bg-neutral-500 rounded-full" />
                                <div className="w-2 h-1 bg-neutral-500 rounded-full" />
                              </div>
                            </div>
                          )}
                          {m.id === 'compact' && (
                            <div className="flex-1 flex flex-col gap-1 h-full">
                              <div className="h-2 bg-neutral-800 rounded flex items-center gap-1 px-1">
                                <div className="w-4 h-1 bg-emerald-500 rounded" />
                                <div className="w-3 h-1 bg-neutral-600 rounded" />
                                <div className="w-3 h-1 bg-neutral-600 rounded" />
                                <div className="w-3 h-1 bg-neutral-600 rounded" />
                              </div>
                              <div className="flex-1 flex gap-1">
                                <div className="w-1/4 bg-neutral-800 rounded p-0.5 flex flex-col gap-0.5">
                                  <div className="h-1.5 bg-neutral-700 rounded" />
                                  <div className="h-1.5 bg-neutral-700 rounded" />
                                  <div className="h-1.5 bg-neutral-700 rounded" />
                                  <div className="h-1.5 bg-emerald-500/40 rounded" />
                                </div>
                                <div className="flex-1 bg-neutral-800/80 rounded p-0.5 flex flex-col gap-0.5">
                                  <div className="h-1.5 bg-emerald-500/30 rounded" />
                                  <div className="h-1 bg-neutral-700 rounded" />
                                  <div className="h-1 bg-neutral-700/80 rounded" />
                                  <div className="h-1 bg-neutral-700 rounded" />
                                  <div className="h-1 bg-neutral-700/80 rounded" />
                                  <div className="h-1 bg-neutral-700 rounded" />
                                </div>
                              </div>
                            </div>
                          )}
                          {m.id === 'guided' && (
                            <div className="flex-1 flex flex-col gap-1.5 h-full">
                              <div className="h-3 bg-neutral-800 rounded-full px-1.5 flex items-center justify-between">
                                <div className="flex items-center gap-1">
                                  <div className="w-3 h-1.5 bg-teal-400 rounded-full" />
                                  <div className="w-3 h-1.5 bg-neutral-600 rounded-full" />
                                  <div className="w-3 h-1.5 bg-neutral-600 rounded-full" />
                                </div>
                                <div className="w-4 h-1.5 bg-emerald-500 rounded-full" />
                              </div>
                              <div className="h-5 bg-teal-500/25 border border-teal-400/60 rounded-lg px-1.5 flex items-center justify-between">
                                <div className="w-1/2 h-1.5 bg-teal-300/80 rounded" />
                                <div className="w-6 h-2.5 bg-teal-400 rounded" />
                              </div>
                              <div className="flex-1 grid grid-cols-3 gap-1">
                                <div className="bg-neutral-800/90 rounded-lg p-1 flex flex-col justify-between">
                                  <div className="w-1/2 h-1 bg-teal-400/70 rounded" />
                                  <div className="w-full h-1.5 bg-neutral-700 rounded" />
                                </div>
                                <div className="bg-neutral-800/90 rounded-lg p-1 flex flex-col justify-between">
                                  <div className="w-1/2 h-1 bg-teal-400/70 rounded" />
                                  <div className="w-full h-1.5 bg-neutral-700 rounded" />
                                </div>
                                <div className="bg-neutral-800/90 rounded-lg p-1 flex flex-col justify-between">
                                  <div className="w-1/2 h-1 bg-teal-400/70 rounded" />
                                  <div className="w-full h-1.5 bg-neutral-700 rounded" />
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex-1 flex flex-col">
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                              {m.badge}
                            </span>
                            {active && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/60 px-2 py-0.5 rounded-full">
                                <Check size={11} /> Aktywny
                              </span>
                            )}
                          </div>
                          <div className="font-bold text-sm text-neutral-900 dark:text-white">{m.name}</div>
                          <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 leading-snug">
                            {m.description}
                          </p>
                          <ul className="mt-2.5 space-y-1 text-[11px] text-neutral-600 dark:text-neutral-300">
                            {m.highlights.map((h) => (
                              <li key={h} className="flex items-start gap-1.5">
                                <span className="text-emerald-500 font-bold mt-0.5">•</span>
                                <span>{h}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Wybór szerokości układu (zwarty / pełna szerokość) */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700/80 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                      <Layout size={16} className="text-emerald-600" />
                      Szerokość zawartości rejestru i karty sprawy
                    </h3>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      Przełączaj pomiędzy wyśrodkowanym, zwartym widokiem a pełnym rozciągnięciem na 100% monitora.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  {/* Karta 1: Zwarty / standardowy */}
                  <button
                    type="button"
                    onClick={() => handlePrefChange('layout_width', 'standard')}
                    className={`p-4 rounded-2xl flex flex-col items-stretch gap-3 border-2 transition-all text-left ${
                      (!formData.preferences?.layout_width || formData.preferences?.layout_width === 'standard')
                        ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-300 shadow-sm'
                        : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100/60 dark:hover:bg-neutral-800'
                    }`}
                  >
                    {/* Makieta okna - widok zwarty z marginesami */}
                    <div className="w-full h-24 rounded-xl bg-neutral-900 border border-neutral-700/80 p-2 flex flex-col justify-between overflow-hidden shadow-inner">
                      <div className="flex items-center gap-1.5 pb-1 border-b border-neutral-800">
                        <div className="w-1.5 h-1.5 rounded-full bg-red-500/70" />
                        <div className="w-1.5 h-1.5 rounded-full bg-amber-500/70" />
                        <div className="w-1.5 h-1.5 rounded-full bg-emerald-500/70" />
                        <div className="h-1.5 w-16 bg-neutral-800 rounded mx-auto" />
                      </div>
                      <div className="flex-1 flex items-stretch justify-center py-1 gap-1.5">
                        <div className="w-3 h-full rounded bg-neutral-800/40 border border-dashed border-neutral-700/40" />
                        <div className="flex-1 max-w-[70%] h-full bg-emerald-950/50 border border-emerald-500/40 rounded flex items-stretch p-1 gap-1">
                          <div className="w-2/3 h-full bg-emerald-500/20 rounded flex flex-col justify-around p-1">
                            <div className="h-1.5 w-full bg-emerald-400/40 rounded" />
                            <div className="h-1.5 w-3/4 bg-emerald-400/20 rounded" />
                          </div>
                          <div className="w-1/3 h-full bg-neutral-800 rounded flex flex-col justify-around p-1">
                            <div className="h-1.5 w-full bg-neutral-600 rounded" />
                            <div className="h-1.5 w-2/3 bg-neutral-600/60 rounded" />
                          </div>
                        </div>
                        <div className="w-3 h-full rounded bg-neutral-800/40 border border-dashed border-neutral-700/40" />
                      </div>
                    </div>

                    <div>
                      <div className="font-bold text-sm text-neutral-900 dark:text-white flex items-center justify-between">
                        <span>Układ standardowy (zwarty)</span>
                        {(!formData.preferences?.layout_width || formData.preferences?.layout_width === 'standard') && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-900/50 px-2 py-0.5 rounded-full">
                            <Check size={12} /> Aktywny
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-neutral-500 mt-1 leading-snug">
                        Klasyczny, wyśrodkowany układ z marginesami po bokach. Optymalny do komfortowej pracy na standardowych monitorach i laptopach.
                      </p>
                    </div>
                  </button>

                  {/* Karta 2: Pełna szerokość / rozwinięty */}
                  <button
                    type="button"
                    onClick={() => handlePrefChange('layout_width', 'full')}
                    className={`p-4 rounded-2xl flex flex-col items-stretch gap-3 border-2 transition-all text-left ${
                      formData.preferences?.layout_width === 'full'
                        ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-300 shadow-sm'
                        : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100/60 dark:hover:bg-neutral-800'
                    }`}
                  >
                    {/* Makieta okna - widok pełny (100% szerokości) */}
                    <div className="w-full h-24 rounded-xl bg-neutral-900 border border-neutral-700/80 p-2 flex flex-col justify-between overflow-hidden shadow-inner">
                      <div className="flex items-center gap-1.5 pb-1 border-b border-neutral-800">
                        <div className="w-1.5 h-1.5 rounded-full bg-red-500/70" />
                        <div className="w-1.5 h-1.5 rounded-full bg-amber-500/70" />
                        <div className="w-1.5 h-1.5 rounded-full bg-emerald-500/70" />
                        <div className="h-1.5 w-16 bg-neutral-800 rounded mx-auto" />
                      </div>
                      <div className="flex-1 flex items-stretch py-1 gap-1">
                        <div className="w-8/12 h-full bg-emerald-950/50 border border-emerald-500/40 rounded flex items-stretch p-1 gap-1">
                          <div className="w-1/2 h-full bg-emerald-500/20 rounded flex flex-col justify-around p-1">
                            <div className="h-1.5 w-full bg-emerald-400/40 rounded" />
                            <div className="h-1.5 w-4/5 bg-emerald-400/20 rounded" />
                          </div>
                          <div className="w-1/2 h-full bg-emerald-500/30 rounded flex flex-col justify-around p-1">
                            <div className="h-1.5 w-full bg-emerald-400/40 rounded" />
                            <div className="h-1.5 w-3/4 bg-emerald-400/20 rounded" />
                          </div>
                        </div>
                        <div className="w-4/12 h-full bg-neutral-800 border border-neutral-700 rounded flex flex-col justify-around p-1">
                          <div className="h-1.5 w-full bg-neutral-600 rounded" />
                          <div className="h-1.5 w-2/3 bg-neutral-600/60 rounded" />
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className="font-bold text-sm text-neutral-900 dark:text-white flex items-center justify-between">
                        <span>Układ rozwinięty (Pełna szerokość)</span>
                        {formData.preferences?.layout_width === 'full' && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-900/50 px-2 py-0.5 rounded-full">
                            <Check size={12} /> Aktywny
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-neutral-500 mt-1 leading-snug">
                        Rozciąga interfejs na 100% monitora bez bocznych marginesów. Więcej przestrzeni na pisma i tabele obok siebie.
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Motyw kolorystyczny */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700/80 space-y-3">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">Motyw kolorystyczny</h3>
                <p className="text-xs text-neutral-500">Wybierz tryb jasny lub ciemny interfejsu.</p>
                <div className="flex gap-4 pt-1 max-w-sm">
                  <button
                    type="button"
                    onClick={() => handleThemeChange('light')}
                    className={`flex-1 py-3 px-4 rounded-xl flex items-center justify-center gap-2 border-2 font-bold text-xs transition-all ${
                      theme === 'light'
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700 shadow-xs'
                        : 'border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <Sun size={17} /> Jasny
                  </button>
                  <button
                    type="button"
                    onClick={() => handleThemeChange('dark')}
                    className={`flex-1 py-3 px-4 rounded-xl flex items-center justify-center gap-2 border-2 font-bold text-xs transition-all ${
                      theme === 'dark'
                        ? 'border-emerald-500 bg-emerald-950/40 text-emerald-400 shadow-xs'
                        : 'border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <Moon size={17} /> Ciemny
                  </button>
                </div>
              </div>

              {/* Rozmiar czcionki */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700/80 space-y-3">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Type size={16} className="text-emerald-600" />
                  Rozmiar czcionki i elementów
                </h3>
                <p className="text-xs text-neutral-500">Dostosuj wielkość tekstu i ikon.</p>
                <div className="flex gap-3 pt-1 max-w-md">
                  {[
                    ['small', 'Mała (S)'],
                    ['base', 'Standardowa (M)'],
                    ['large', 'Duża (L)']
                  ].map(([sz, lbl]) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => handleFontSizeChange(sz)}
                      className={`flex-1 py-2.5 px-3 rounded-xl border-2 font-bold text-xs transition-all ${
                        fontSize === sz
                          ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 shadow-xs'
                          : 'border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Domyślne filtry tabeli */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700/80 space-y-3">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">Domyślne filtry w Rejestrze zgłoszeń</h3>
                <p className="text-xs text-neutral-500">Zaznacz opcje, które mają być automatycznie aktywne po otwarciu rejestru spraw.</p>
                <div className="space-y-2 pt-1">
                  <label className="flex items-center gap-2.5 text-xs text-neutral-700 dark:text-neutral-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(formData.preferences?.warranty_default_filter_open)}
                      onChange={(e) => handlePrefChange('warranty_default_filter_open', e.target.checked)}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Domyślnie zaznaczaj filtr <b>„Tylko otwarte”</b> (ukryj zamknięte sprawy)</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-neutral-700 dark:text-neutral-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(formData.preferences?.warranty_default_filter_mine)}
                      onChange={(e) => handlePrefChange('warranty_default_filter_mine', e.target.checked)}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Domyślnie zaznaczaj filtr <b>„Moje”</b> (tylko sprawy przypisane do mnie)</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* ZAKŁADKA 2: POWIADOMIENIA                                                 */}
          {/* ========================================================================= */}
          {activeTab === 'notifications' && (
            <div className="space-y-8">
              <div>
                <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">Powiadomienia i alerty</h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                  Zarządzaj powiadomieniami o zdarzeniach w sprawach gwarancyjnych i terminach SLA.
                </p>
              </div>

              {/* Główne kanały */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/40 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-xs text-neutral-800 dark:text-neutral-100">Powiadomienia e-mail</div>
                    <div className="text-[11px] text-neutral-500">Wysyłane na: <b>{formData.email || 'brak adresu'}</b></div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(formData.preferences?.warranty_email_notifications)}
                    onChange={(e) => handlePrefChange('warranty_email_notifications', e.target.checked)}
                    className="w-5 h-5 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                </div>
                <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/40 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-xs text-neutral-800 dark:text-neutral-100">Powiadomienia w aplikacji</div>
                    <div className="text-[11px] text-neutral-500">Ikona dzwonka w prawym górnym rogu</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(formData.preferences?.warranty_app_notifications)}
                    onChange={(e) => handlePrefChange('warranty_app_notifications', e.target.checked)}
                    className="w-5 h-5 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                </div>
              </div>

              {/* Szczegółowe zdarzenia */}
              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-700 overflow-hidden">
                <div className="px-5 py-3.5 bg-neutral-100/70 dark:bg-neutral-800/80 font-bold text-xs text-neutral-800 dark:text-neutral-200 border-b border-neutral-200 dark:border-neutral-700">
                  Zdarzenia wyzwalające powiadomienia
                </div>
                <div className="divide-y divide-neutral-100 dark:divide-neutral-700/60 p-2">
                  {[
                    ['warranty_notify_new_ticket', 'Nowe zgłoszenie wpłynęło do systemu', 'Powiadomienie, gdy ze skrzynki e-mail zostanie utworzona nowa sprawa'],
                    ['warranty_notify_assigned', 'Przypisano mnie jako właściciela lub koordynatora', 'Powiadomienie, gdy kolega z zespołu wyznaczy Cię do prowadzenia sprawy'],
                    ['warranty_notify_sla_warning', 'Zbliża się termin SLA (< 24h)', 'Ostrzeżenie przed upływem gwarancyjnego terminu odpowiedzi lub naprawy'],
                    ['warranty_notify_sla_breach', 'Przekroczenie terminu SLA (eskalacja)', 'Alert krytyczny w przypadku przekroczenia wyznaczonego terminu'],
                    ['warranty_notify_status_change', 'Zmiana statusu sprawy', 'Np. przejście do diagnostyki, do weryfikacji, realizacja lub zamknięcie'],
                    ['warranty_notify_comment', 'Nowy wpis w historii lub załącznik', 'Powiadomienie o dodaniu notatki, protokołu lub pliku w Twojej sprawie']
                  ].map(([k, title, desc]) => (
                    <label key={k} className="flex items-start gap-3 p-3 hover:bg-neutral-50 dark:hover:bg-neutral-700/30 rounded-xl cursor-pointer transition-colors">
                      <input
                        type="checkbox"
                        checked={Boolean(formData.preferences?.[k])}
                        onChange={(e) => handlePrefChange(k, e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                      />
                      <div>
                        <div className="text-xs font-bold text-neutral-800 dark:text-neutral-100">{title}</div>
                        <div className="text-[11px] text-neutral-500 leading-snug mt-0.5">{desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Sekcja testowa z możliwością wpisania dowolnego adresu */}
              <div className="p-5 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold text-emerald-950 dark:text-emerald-100 flex items-center gap-2">
                    <Send size={15} className="text-emerald-600" /> Test dostarczalności powiadomień e-mail
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    Wysyłka z: <b>serwis@etagliwice.pl</b>
                  </span>
                </div>
                <p className="text-xs text-emerald-800/80 dark:text-emerald-300 leading-relaxed">
                  Wyślij oficjalne powiadomienie testowe, aby upewnić się, że wiadomości z systemu ETA dochodzą bez przeszkód na wybraną skrzynkę.
                </p>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                  <div className="relative flex-1">
                    <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                    <input
                      type="email"
                      value={testEmail}
                      onChange={(e) => setTestEmail(e.target.value)}
                      placeholder="Wpisz adres e-mail do testu (np. twoj.adres@etagliwice.pl)..."
                      className={`${inputCls} pl-9 font-medium`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSendTestNotification}
                    disabled={isTestingEmail}
                    className={`${btnPrimary} shrink-0 py-2.5 px-4 shadow-xs`}
                  >
                    <Send size={14} className={isTestingEmail ? 'animate-spin' : ''} />
                    {isTestingEmail ? 'Wysyłanie testu...' : 'Wyślij testowy e-mail'}
                  </button>
                </div>
                {testEmail && testEmail !== formData.email && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-500 pt-0.5">
                    <span>Adres testowy różni się od zapisanego w profilu ({formData.email || 'brak'}).</span>
                    <button
                      type="button"
                      onClick={() => setFormData((prev) => ({ ...prev, email: testEmail }))}
                      className="text-emerald-600 dark:text-emerald-400 font-bold hover:underline"
                    >
                      Ustaw ten adres również jako główny e-mail profilu
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* ZAKŁADKA 3: PRZYPOMNIENIA O BRAKU AKTYWNOŚCI W SPRAWACH (ANTI-STAGNATION)   */}
          {/* ========================================================================= */}
          {activeTab === 'reminders' && (
            <div className="space-y-8">
              <div>
                <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Clock className="text-amber-500" />
                  Przypomnienia o braku aktywności w sprawach
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                  Automatycznie wykrywaj otwarte sprawy, w których od dłuższego czasu nie podjęto żadnego działania (brak wpisów, pism, zmiany statusu).
                </p>
              </div>

              {/* Główny przełącznik */}
              <div className="p-5 rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/20 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold text-amber-900 dark:text-amber-200">
                      Monitorowanie bezczynności w sprawach (Anti-stagnation)
                    </div>
                    <div className="text-xs text-amber-700 dark:text-amber-300 mt-0.5">
                      Gdy w otwartej sprawie nie zarejestrowano żadnego zdarzenia ani aktualizacji przez wyznaczoną liczbę dni, system wyświetli przypomnienie.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(formData.preferences?.warranty_inactivity_enabled)}
                    onChange={(e) => handlePrefChange('warranty_inactivity_enabled', e.target.checked)}
                    className="w-5 h-5 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                  />
                </div>
              </div>

              {/* Wybór progu dni */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700/80 space-y-3">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                  Próg braku aktywności (liczba dni bez ruchu)
                </h3>
                <p className="text-xs text-neutral-500">
                  Po ilu dniach braku jakiejkolwiek czynności sprawa powinna zostać oznaczona jako wymagająca uwagi:
                </p>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  {[
                    [2, '2 dni (sprawy pilne)'],
                    [3, '3 dni (zalecane)'],
                    [5, '5 dni (standard)'],
                    [7, '7 dni (tydzień)'],
                    [14, '14 dni (dwa tygodnie)']
                  ].map(([days, label]) => {
                    const sel = Number(formData.preferences?.warranty_inactivity_days) === days;
                    return (
                      <button
                        key={days}
                        type="button"
                        onClick={() => handlePrefChange('warranty_inactivity_days', days)}
                        className={`py-2 px-3.5 rounded-xl border-2 font-bold text-xs transition-all ${
                          sel
                            ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 shadow-xs'
                            : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sposoby powiadamiania */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700/80 space-y-3">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                  Sposób prezentacji przypomnień o bezczynności
                </h3>
                <div className="space-y-2.5 pt-1">
                  <label className="flex items-center gap-2.5 text-xs text-neutral-700 dark:text-neutral-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(formData.preferences?.warranty_inactivity_badge)}
                      onChange={(e) => handlePrefChange('warranty_inactivity_badge', e.target.checked)}
                      className="rounded text-amber-600 focus:ring-amber-500"
                    />
                    <span>Wyświetlaj żółtą odznakę <b>„Brak ruchu: X dni”</b> w Rejestrze zgłoszeń</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-neutral-700 dark:text-neutral-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(formData.preferences?.warranty_inactivity_card_warning)}
                      onChange={(e) => handlePrefChange('warranty_inactivity_card_warning', e.target.checked)}
                      className="rounded text-amber-600 focus:ring-amber-500"
                    />
                    <span>Wyświetlaj komunikat ostrzegawczy w boksie <b>„Wyświetlane ostrzeżenie”</b> na karcie zgłoszenia</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-neutral-700 dark:text-neutral-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(formData.preferences?.warranty_inactivity_email_alert)}
                      onChange={(e) => handlePrefChange('warranty_inactivity_email_alert', e.target.checked)}
                      className="rounded text-amber-600 focus:ring-amber-500"
                    />
                    <span>Wysyłaj przypomnienie e-mail do właściciela i koordynatorów sprawy</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-neutral-700 dark:text-neutral-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(formData.preferences?.warranty_inactivity_exclude_paused)}
                      onChange={(e) => handlePrefChange('warranty_inactivity_exclude_paused', e.target.checked)}
                      className="rounded text-amber-600 focus:ring-amber-500"
                    />
                    <span><b>Nie alarmuj</b>, jeśli sprawa ma status pomocniczy „Oczekiwanie na producenta” lub „Oczekiwanie na dokumenty”</span>
                  </label>
                </div>
              </div>

              {/* Podgląd spraw aktualnie bezczynnych */}
              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-700 overflow-hidden space-y-3 p-5 bg-white dark:bg-neutral-800">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-xs text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
                    <AlertTriangle size={15} className="text-amber-500" />
                    Sprawy aktualnie wymagające uwagi z powodu braku aktywności ({staleTickets.length})
                  </div>
                  <button
                    type="button"
                    onClick={loadStaleTickets}
                    className="text-[11px] font-semibold text-emerald-600 hover:underline flex items-center gap-1"
                  >
                    <RefreshCw size={12} className={loadingStale ? 'animate-spin' : ''} /> Odśwież listę
                  </button>
                </div>

                {loadingStale ? (
                  <div className="text-xs text-neutral-400 py-4 text-center">Sprawdzanie otwartych zgłoszeń...</div>
                ) : !staleTickets.length ? (
                  <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2 font-medium">
                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                    Świetnie! Żadna otwarta sprawa nie przekracza wyznaczonego progu bezczynności ({formData.preferences?.warranty_inactivity_days || 3} dni).
                  </div>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {staleTickets.map((tk) => (
                      <div
                        key={tk.id}
                        className="p-3 rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50/30 dark:bg-amber-950/20 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{tk.ticket_number}</span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                              Brak ruchu: {tk._daysInactive} dni
                            </span>
                            <span className="text-[11px] text-neutral-500 font-medium">{tk.status}</span>
                          </div>
                          <div className="text-[11px] text-neutral-700 dark:text-neutral-300 font-semibold truncate max-w-md mt-0.5">
                            {tk.title || tk.location_text || 'Bez tytułu'}
                          </div>
                          <div className="text-[10px] text-neutral-400 mt-0.5">
                            Ostatnia aktywność: {fmtDT(tk._lastActiveDate)} ({relTime(tk._lastActiveDate)}) · Właściciel: {tk.owner?.full_name || tk.owner?.username || 'brak'}
                          </div>
                        </div>
                        <Link
                          to={`/warranty/tickets/${tk.id}`}
                          className="px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 font-bold text-xs hover:border-emerald-500 hover:text-emerald-600 transition-colors flex items-center gap-1 shadow-2xs"
                        >
                          Otwórz sprawę <ExternalLink size={12} />
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* ZAKŁADKA 4: MÓJ PROFIL I PODPIS                                           */}
          {/* ========================================================================= */}
          {activeTab === 'profile' && (
            <div className="space-y-8">
              <div>
                <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">Mój profil i podpis w pismach</h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                  Zarządzaj swoimi danymi kontaktowymi oraz oficjalnym podpisem dołączanym do generowanych pism gwarancyjnych.
                </p>
              </div>

              {/* Dane kontaktowe */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700/80 space-y-4">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">Dane podstawowe</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[11px] font-bold uppercase text-neutral-500 block mb-1">Imię i nazwisko</label>
                    <input
                      className={inputCls}
                      value={formData.full_name}
                      onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                      placeholder="np. Jakub Kuchorz"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold uppercase text-neutral-500 block mb-1">Adres e-mail</label>
                    <input
                      type="email"
                      className={inputCls}
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="np. jakub.kuchorz@etagliwice.pl"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold uppercase text-neutral-500 block mb-1">Telefon kontaktowy</label>
                    <input
                      className={inputCls}
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      placeholder="np. +48 123 456 789"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold uppercase text-neutral-500 block mb-1">Rola w systemie</label>
                    <div className="py-2.5 px-3 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                      {me?.role_label || 'Koordynator spraw'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Oficjalny podpis pod pismami */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                      Domyślny podpis dołączany do pism wychodzących ETA
                    </h3>
                    <p className="text-xs text-neutral-500">
                      Ten podpis będzie automatycznie doklejany na końcu generowanych projektów wiadomości e-mail do klienta i producentów.
                    </p>
                  </div>
                </div>
                <textarea
                  rows={4}
                  className={`${inputCls} font-mono text-xs`}
                  value={formData.preferences?.warranty_signature || ''}
                  onChange={(e) => handlePrefChange('warranty_signature', e.target.value)}
                  placeholder="Z poważaniem,&#10;Zespół Obsługi Gwarancji ETA Sp. z o.o.&#10;ul. Jasna 14, 44-100 Gliwice"
                />
              </div>

              {/* Zmiana hasła */}
              <div className="bg-neutral-50 dark:bg-neutral-900/50 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-700/80 space-y-4">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
                  <Key size={16} className="text-emerald-600" /> Zmiana hasła (opcjonalnie)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[10px] font-bold uppercase text-neutral-500 block mb-1">Obecne hasło</label>
                    <input
                      type="password"
                      className={inputCls}
                      value={formData.current_password}
                      onChange={(e) => setFormData({ ...formData, current_password: e.target.value })}
                      placeholder="••••••••"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-neutral-500 block mb-1">Nowe hasło</label>
                    <input
                      type="password"
                      className={inputCls}
                      value={formData.new_password}
                      onChange={(e) => setFormData({ ...formData, new_password: e.target.value })}
                      placeholder="••••••••"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-neutral-500 block mb-1">Potwierdź nowe hasło</label>
                    <input
                      type="password"
                      className={inputCls}
                      value={formData.confirm_password}
                      onChange={(e) => setFormData({ ...formData, confirm_password: e.target.value })}
                      placeholder="••••••••"
                    />
                  </div>
                </div>
              </div>

              {/* Przycisk zapisu danych profilu i hasła */}
              <div className="flex items-center justify-between pt-4 border-t border-neutral-100 dark:border-neutral-700">
                <span className="text-xs text-neutral-500">
                  Zmiana hasła i danych profilu zostanie natychmiast zapisana na Twoim koncie.
                </span>
                <button
                  type="button"
                  onClick={handleSaveProfile}
                  disabled={isSubmitting}
                  className={`${btnPrimary} px-6 py-2.5 shadow-sm`}
                >
                  <Save size={16} />
                  {isSubmitting ? 'Zapisywanie profilu...' : 'Zapisz dane profilu i hasło'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default WarrantySettingsPage;

