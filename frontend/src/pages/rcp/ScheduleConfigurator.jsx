import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Save, CalendarDays, CalendarClock, User, RefreshCw, Clock, 
  Search, Check, Sparkles, Plus, Minus, 
  Info, Briefcase, Calendar
} from 'lucide-react';
import rcpApi from '../../api/rcpAxios';
import useRCPAuthStore from '../../store/rcpAuthStore';
import API_URL from '../../config';
import toast from 'react-hot-toast';

const DAYS = [
  { id: 1, name: 'Poniedziałek', short: 'Pn', isWeekend: false },
  { id: 2, name: 'Wtorek', short: 'Wt', isWeekend: false },
  { id: 3, name: 'Środa', short: 'Śr', isWeekend: false },
  { id: 4, name: 'Czwartek', short: 'Czw', isWeekend: false },
  { id: 5, name: 'Piątek', short: 'Pt', isWeekend: false },
  { id: 6, name: 'Sobota', short: 'Sob', isWeekend: true },
  { id: 7, name: 'Niedziela', short: 'Nd', isWeekend: true }
];

const formatLocalDate = (d) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getMonday = (d = new Date()) => {
  const date = new Date(d);
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(date.setDate(diff));
  monday.setHours(0, 0, 0, 0);
  return monday;
};

const getWeekStart = (date = new Date()) => {
  return formatLocalDate(getMonday(date));
};

const formatWeekDisplay = (mondayIsoString) => {
  if (!mondayIsoString) return '';
  const [year, month, day] = mondayIsoString.split('-').map(Number);
  const monday = new Date(year, month - 1, day);
  const sunday = new Date(monday);
  sunday.setDate(sunday.getDate() + 6);

  const startFormatted = `${String(monday.getDate()).padStart(2, '0')}.${String(monday.getMonth() + 1).padStart(2, '0')}`;
  const endFormatted = `${String(sunday.getDate()).padStart(2, '0')}.${String(sunday.getMonth() + 1).padStart(2, '0')}.${sunday.getFullYear()}`;
  return `${startFormatted} – ${endFormatted}`;
};

const ScheduleConfigurator = () => {
  const { user: authUser } = useRCPAuthStore();
  const isAdmin = !!(authUser?.is_admin || authUser?.role === 'admin');

  const [users, setUsers] = useState([]);
  const [searchUser, setSearchUser] = useState('');
  const [selectedUser, setSelectedUser] = useState(null);
  const [selectedUserDetails, setSelectedUserDetails] = useState(null);

  const [mode, setMode] = useState('base'); // 'base' | 'override'
  const [weekPreset, setWeekPreset] = useState('current'); // 'current' | 'next' | 'custom'
  const [selectedWeekStart, setSelectedWeekStart] = useState(getWeekStart());

  const [scheduleData, setScheduleData] = useState([]);
  const [originalData, setOriginalData] = useState([]);
  const [hasActiveOverride, setHasActiveOverride] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Initialize selectedUser
  useEffect(() => {
    if (!isAdmin) {
      setSelectedUser(authUser?.id);
      setSelectedUserDetails(authUser);
    } else {
      fetchUsers();
    }
  }, [isAdmin, authUser]);

  const fetchUsers = async () => {
    try {
      const res = await rcpApi.get('/users');
      setUsers(res.data);
      if (!selectedUser && res.data.length > 0) {
        const defaultU = res.data.find(u => u.id === authUser?.id) || res.data[0];
        setSelectedUser(defaultU.id);
        setSelectedUserDetails(defaultU);
      }
    } catch (error) {
      toast.error('Błąd pobierania listy pracowników');
    }
  };

  useEffect(() => {
    if (isAdmin && selectedUser && users.length > 0) {
      const found = users.find(u => u.id === selectedUser);
      if (found) setSelectedUserDetails(found);
    }
  }, [selectedUser, users, isAdmin]);

  useEffect(() => {
    if (selectedUser) {
      fetchSchedule();
    }
  }, [selectedUser, mode, selectedWeekStart]);

  const fetchSchedule = async () => {
    setLoading(true);
    try {
      const url = `/schedules/${selectedUser}${mode === 'override' ? `?week_start=${selectedWeekStart}` : ''}`;
      const res = await rcpApi.get(url);

      if (res.data.user) {
        setSelectedUserDetails(prev => ({ ...prev, ...res.data.user }));
      }
      setHasActiveOverride(!!res.data.hasOverride);

      let initialData = [];
      if (mode === 'base') {
        initialData = DAYS.map(d => {
          const s = res.data.baseSchedule?.find(b => b.day_of_week === d.id);
          const defaultH = res.data.user?.max_hours_per_day ? parseFloat(res.data.user.max_hours_per_day) : 8;
          return {
            day_of_week: d.id,
            hours: s ? parseFloat(s.hours) : (d.isWeekend ? 0 : defaultH)
          };
        });
      } else {
        initialData = DAYS.map(d => {
          const s = res.data.overrides?.find(b => b.day_of_week === d.id);
          const b = res.data.baseSchedule?.find(base => base.day_of_week === d.id);
          const defaultH = res.data.user?.max_hours_per_day ? parseFloat(res.data.user.max_hours_per_day) : 8;
          const fallbackHours = b ? parseFloat(b.hours) : (d.isWeekend ? 0 : defaultH);
          return {
            day_of_week: d.id,
            hours: s ? parseFloat(s.hours) : fallbackHours
          };
        });
      }

      setScheduleData(initialData);
      setOriginalData(JSON.parse(JSON.stringify(initialData)));
    } catch (error) {
      console.error(error);
      toast.error('Nie udało się pobrać harmonogramu');
    } finally {
      setLoading(false);
    }
  };

  const handleWeekPresetChange = (preset) => {
    setWeekPreset(preset);
    const now = new Date();
    if (preset === 'current') {
      setSelectedWeekStart(getWeekStart(now));
    } else if (preset === 'next') {
      now.setDate(now.getDate() + 7);
      setSelectedWeekStart(getWeekStart(now));
    }
  };

  const handleCustomDateChange = (dateVal) => {
    if (!dateVal) return;
    setSelectedWeekStart(getWeekStart(new Date(dateVal)));
  };

  const handleHourChange = (dayIndex, hours) => {
    const val = Math.max(0, Math.min(24, parseFloat(hours) || 0));
    setScheduleData(prev => prev.map((s, i) => i === dayIndex ? { ...s, hours: Math.round(val * 10) / 10 } : s));
  };

  const adjustHours = (dayIndex, delta) => {
    const current = scheduleData[dayIndex]?.hours || 0;
    const nextVal = Math.max(0, Math.min(24, Math.round((current + delta) * 10) / 10));
    handleHourChange(dayIndex, nextVal);
  };

  const employeeDailyNorm = useMemo(() => {
    return selectedUserDetails?.max_hours_per_day ? parseFloat(selectedUserDetails.max_hours_per_day) : 8.0;
  }, [selectedUserDetails]);

  const quickPills = useMemo(() => {
    const base = [0, 4, employeeDailyNorm, 10];
    return Array.from(new Set(base)).sort((a, b) => a - b);
  }, [employeeDailyNorm]);

  const applyPreset = (presetType) => {
    const norm = employeeDailyNorm;
    let newHours = [0, 0, 0, 0, 0, 0, 0];
    if (presetType === 'full') {
      newHours = [norm, norm, norm, norm, norm, 0, 0];
    } else if (presetType === '7h') {
      newHours = [7, 7, 7, 7, 7, 0, 0];
    } else if (presetType === '4x10') {
      newHours = [10, 10, 10, 10, 0, 0, 0];
    } else if (presetType === 'half') {
      const halfNorm = Math.round((norm / 2) * 10) / 10;
      newHours = [halfNorm, halfNorm, halfNorm, halfNorm, halfNorm, 0, 0];
    } else if (presetType === 'clear') {
      newHours = [0, 0, 0, 0, 0, 0, 0];
    }

    setScheduleData(DAYS.map((d, i) => ({
      day_of_week: d.id,
      hours: newHours[i]
    })));
  };

  const resetChanges = () => {
    setScheduleData(JSON.parse(JSON.stringify(originalData)));
    toast('Przywrócono załadowane godziny', { icon: '↩️' });
  };

  const saveSchedule = async () => {
    setSaving(true);
    try {
      if (mode === 'base') {
        await rcpApi.post(`/schedules/${selectedUser}/base`, { schedule: scheduleData });
        toast.success('Zapisano harmonogram podstawowy!');
      } else {
        await rcpApi.post(`/schedules/${selectedUser}/override`, { 
          week_start: selectedWeekStart, 
          schedule: scheduleData 
        });
        toast.success(`Zapisano harmonogram na tydzień ${formatWeekDisplay(selectedWeekStart)}!`);
      }
      fetchSchedule();
    } catch (error) {
      toast.error('Błąd podczas zapisywania harmonogramu');
    } finally {
      setSaving(false);
    }
  };

  const clearOverride = async () => {
    if (!window.confirm(`Czy na pewno chcesz usunąć nadpisanie i przywrócić harmonogram podstawowy na tydzień ${formatWeekDisplay(selectedWeekStart)}?`)) {
      return;
    }

    setSaving(true);
    try {
      await rcpApi.delete(`/schedules/${selectedUser}/override?week_start=${selectedWeekStart}`);
      toast.success('Nadpisanie usunięte. Przywrócono harmonogram podstawowy.');
      fetchSchedule();
    } catch (error) {
      toast.error('Błąd usuwania nadpisania');
    } finally {
      setSaving(false);
    }
  };

  // Calculations
  const totalWeeklyHours = useMemo(() => {
    return scheduleData.reduce((acc, curr) => acc + (parseFloat(curr.hours) || 0), 0);
  }, [scheduleData]);

  const workingDaysCount = useMemo(() => {
    return scheduleData.filter(d => (parseFloat(d.hours) || 0) > 0).length;
  }, [scheduleData]);

  const avgHoursPerWorkDay = useMemo(() => {
    if (workingDaysCount === 0) return 0;
    return (totalWeeklyHours / workingDaysCount).toFixed(1);
  }, [totalWeeklyHours, workingDaysCount]);

  const weekendHours = useMemo(() => {
    const sat = scheduleData.find(d => d.day_of_week === 6)?.hours || 0;
    const sun = scheduleData.find(d => d.day_of_week === 7)?.hours || 0;
    return sat + sun;
  }, [scheduleData]);

  const isDirty = useMemo(() => {
    return JSON.stringify(scheduleData) !== JSON.stringify(originalData);
  }, [scheduleData, originalData]);

  const filteredUsers = useMemo(() => {
    if (!searchUser.trim()) return users;
    const q = searchUser.toLowerCase();
    return users.filter(u => 
      (u.full_name && u.full_name.toLowerCase().includes(q)) ||
      (u.username && u.username.toLowerCase().includes(q)) ||
      (u.email && u.email.toLowerCase().includes(q))
    );
  }, [users, searchUser]);

  const getUserInitial = (u) => {
    if (u?.full_name) return u.full_name.charAt(0).toUpperCase();
    if (u?.username) return u.username.charAt(0).toUpperCase();
    return 'U';
  };

  return (
    <div className={`space-y-6 ${isAdmin ? 'max-w-[1550px]' : 'max-w-6xl'} mx-auto pb-12 transition-all px-2 sm:px-4`}>
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
              {isAdmin ? 'Konfigurator Harmonogramów' : 'Mój Harmonogram Pracy'}
            </h1>
            {!isAdmin ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800 shadow-sm">
                <Check size={12} />
                Edycja Twojego harmonogramu
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800 shadow-sm">
                <Briefcase size={12} />
                Panel Zarządzania Pracownikami
              </span>
            )}
          </div>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm mt-1">
            {isAdmin 
              ? 'Definiuj wymiar czasu pracy, stałe grafiki oraz tygodniowe nadpisania godzin pracowników'
              : 'Dostosuj swój wymiar czasu pracy i zaplanuj standardowy harmonogram tygodniowy'}
          </p>
        </div>

        {/* Quick status pill */}
        <div className="flex items-center gap-2">
          {isDirty && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 animate-pulse">
              ● Niezapisane zmiany
            </span>
          )}
        </div>
      </div>

      <div className={`grid grid-cols-1 ${isAdmin ? 'lg:grid-cols-12' : ''} gap-6 items-start`}>
        {/* Left Column: Employee Selector (ADMIN ONLY - HIDDEN FOR REGULAR USER) */}
        {isAdmin && (
          <div className="lg:col-span-4 xl:col-span-3 space-y-4">
            <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl shadow-sm p-4 space-y-3">
              <div className="flex items-center justify-between pb-1">
                <label className="text-sm font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-2">
                  <User size={16} className="text-blue-500" />
                  Pracownicy
                </label>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
                  {users.length}
                </span>
              </div>

              {/* Search Bar */}
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  placeholder="Szukaj pracownika..."
                  value={searchUser}
                  onChange={(e) => setSearchUser(e.target.value)}
                  className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl pl-9 pr-3 py-2 text-sm text-neutral-900 dark:text-white placeholder-neutral-400 outline-none focus:border-blue-500 transition-colors"
                />
              </div>

              {/* User List */}
              <div className="space-y-1.5 max-h-[520px] overflow-y-auto pr-1">
                {filteredUsers.length === 0 ? (
                  <p className="text-xs text-neutral-400 text-center py-6">Brak wyników wyszukiwania</p>
                ) : (
                  filteredUsers.map((u) => {
                    const isSelected = selectedUser === u.id;
                    const avatarColor = u.preferences?.avatar_color;
                    const avatarUrl = u.preferences?.avatar_url;

                    return (
                      <button
                        key={u.id}
                        onClick={() => setSelectedUser(u.id)}
                        className={`w-full flex items-center gap-3 p-2.5 rounded-xl transition-all text-left border ${
                          isSelected
                            ? 'bg-blue-50/80 border-blue-300 dark:bg-blue-900/30 dark:border-blue-700 shadow-sm'
                            : 'bg-neutral-50/50 dark:bg-neutral-900/40 border-transparent hover:bg-neutral-100 dark:hover:bg-neutral-700/50'
                        }`}
                      >
                        {/* Avatar */}
                        <div 
                          className="w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm text-white shrink-0 overflow-hidden shadow-xs"
                          style={{ backgroundColor: avatarColor || '#2563eb' }}
                        >
                          {avatarUrl ? (
                            <img 
                              src={avatarUrl.startsWith('http') ? avatarUrl : `${API_URL.replace(/\/api\/?$/, '')}${avatarUrl}`} 
                              alt={u.username} 
                              className="w-full h-full object-cover" 
                            />
                          ) : (
                            getUserInitial(u)
                          )}
                        </div>

                        {/* Name & Role */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <p className={`text-sm font-semibold truncate ${isSelected ? 'text-blue-900 dark:text-blue-200' : 'text-neutral-800 dark:text-neutral-200'}`}>
                              {u.full_name || u.username}
                            </p>
                            {u.role === 'admin' && (
                              <span className="text-[10px] uppercase font-bold px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                                Admin
                              </span>
                            )}
                          </div>
                          <p className={`text-xs truncate ${isSelected ? 'text-blue-600 dark:text-blue-400' : 'text-neutral-500 dark:text-neutral-400'}`}>
                            @{u.username}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* Center / Right Column: Schedule Display & Controls */}
        <div className={isAdmin ? 'lg:col-span-8 xl:col-span-9 space-y-6' : 'w-full space-y-6'}>
          {selectedUser ? (
            <div className="space-y-6">
              {/* Selected User Header Card */}
              <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl shadow-sm p-5 sm:p-6 transition-all">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div 
                      className="w-14 h-14 rounded-2xl flex items-center justify-center font-bold text-xl text-white shadow-md overflow-hidden shrink-0 border-2 border-white dark:border-neutral-700"
                      style={{ backgroundColor: selectedUserDetails?.preferences?.avatar_color || '#2563eb' }}
                    >
                      {selectedUserDetails?.preferences?.avatar_url ? (
                        <img 
                          src={selectedUserDetails.preferences.avatar_url.startsWith('http') 
                            ? selectedUserDetails.preferences.avatar_url 
                            : `${API_URL.replace(/\/api\/?$/, '')}${selectedUserDetails.preferences.avatar_url}`} 
                          alt="Avatar" 
                          className="w-full h-full object-cover" 
                        />
                      ) : (
                        getUserInitial(selectedUserDetails)
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-xl font-bold text-neutral-900 dark:text-white">
                          {selectedUserDetails?.full_name || selectedUserDetails?.username}
                        </h2>
                        <span className="text-xs px-2.5 py-0.5 rounded-full font-medium bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300">
                          {selectedUserDetails?.role === 'admin' ? 'Administrator' : 'Pracownik'}
                        </span>
                      </div>
                      <p className="text-sm text-neutral-500 dark:text-neutral-400">
                        {selectedUserDetails?.email || `@${selectedUserDetails?.username}`}
                      </p>
                    </div>
                  </div>

                  {/* Mode Tabs */}
                  <div className="flex bg-neutral-100 dark:bg-neutral-900/80 p-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700">
                    <button
                      onClick={() => setMode('base')}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                        mode === 'base'
                          ? 'bg-white dark:bg-neutral-800 text-blue-600 dark:text-blue-400 shadow-sm border border-neutral-200/80 dark:border-neutral-700'
                          : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                      }`}
                    >
                      <CalendarDays size={16} />
                      <span>Harmonogram Podstawowy</span>
                    </button>
                    <button
                      onClick={() => setMode('override')}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                        mode === 'override'
                          ? 'bg-white dark:bg-neutral-800 text-blue-600 dark:text-blue-400 shadow-sm border border-neutral-200/80 dark:border-neutral-700'
                          : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                      }`}
                    >
                      <CalendarClock size={16} />
                      <span>Nadpisz Konkretny Tydzień</span>
                    </button>
                  </div>
                </div>

                {/* Override Week Selector Bar */}
                <AnimatePresence>
                  {mode === 'override' && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden mt-5 pt-5 border-t border-neutral-100 dark:border-neutral-700/60"
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-xl bg-blue-50/40 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/40">
                        <div className="space-y-2">
                          <label className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                            Wybór tygodnia do konfiguracji
                          </label>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              onClick={() => handleWeekPresetChange('current')}
                              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                weekPreset === 'current'
                                  ? 'bg-blue-600 text-white shadow-xs'
                                  : 'bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700'
                              }`}
                            >
                              Bieżący tydzień
                            </button>
                            <button
                              onClick={() => handleWeekPresetChange('next')}
                              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                weekPreset === 'next'
                                  ? 'bg-blue-600 text-white shadow-xs'
                                  : 'bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700'
                              }`}
                            >
                              Następny tydzień
                            </button>

                            <div className="flex items-center gap-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg px-2 py-1">
                              <Calendar size={14} className="text-neutral-400" />
                              <input
                                type="date"
                                value={selectedWeekStart}
                                onChange={(e) => {
                                  setWeekPreset('custom');
                                  handleCustomDateChange(e.target.value);
                                }}
                                className="bg-transparent text-xs text-neutral-800 dark:text-neutral-200 outline-none"
                              />
                            </div>
                          </div>
                        </div>

                        {/* Status for this week */}
                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 block">
                              Zakres dni:
                            </span>
                            <span className="text-sm font-bold text-neutral-900 dark:text-white">
                              {formatWeekDisplay(selectedWeekStart)}
                            </span>
                          </div>

                          {hasActiveOverride ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                              <Sparkles size={13} />
                              Nadpisany
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
                              Domyślny bazowy
                            </span>
                          )}

                          {hasActiveOverride && (
                            <button
                              onClick={clearOverride}
                              disabled={saving}
                              className="text-xs font-semibold px-3 py-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 border border-red-200 dark:border-red-900/50 bg-white dark:bg-neutral-800 transition-colors flex items-center gap-1.5"
                              title="Usuń nadpisanie i przywróć harmonogram bazowy na ten tydzień"
                            >
                              <RefreshCw size={13} />
                              Przywróć bazowy
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Main Schedule Content Card */}
              <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl shadow-sm p-6 space-y-6 transition-all">
                {/* Quick Presets Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-neutral-100 dark:border-neutral-700">
                  <div className="flex items-center gap-2">
                    <Sparkles size={16} className="text-blue-500" />
                    <span className="text-sm font-bold text-neutral-700 dark:text-neutral-300">
                      Szybkie szablony (Pn-Pt):
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => applyPreset('full')}
                      className="px-3.5 py-1.5 rounded-lg bg-neutral-100 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 dark:bg-neutral-700 dark:hover:bg-blue-900/30 dark:hover:text-blue-400 text-xs font-semibold text-neutral-700 dark:text-neutral-200 border border-transparent transition-all shadow-xs cursor-pointer"
                    >
                      Pełny etat ({employeeDailyNorm}h • {employeeDailyNorm * 5}h)
                    </button>
                    {employeeDailyNorm !== 7 && (
                      <button
                        onClick={() => applyPreset('7h')}
                        className="px-3.5 py-1.5 rounded-lg bg-neutral-100 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 dark:bg-neutral-700 dark:hover:bg-blue-900/30 dark:hover:text-blue-400 text-xs font-semibold text-neutral-700 dark:text-neutral-200 border border-transparent transition-all shadow-xs cursor-pointer"
                      >
                        7h dziennie (35h)
                      </button>
                    )}
                    <button
                      onClick={() => applyPreset('4x10')}
                      className="px-3.5 py-1.5 rounded-lg bg-neutral-100 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 dark:bg-neutral-700 dark:hover:bg-blue-900/30 dark:hover:text-blue-400 text-xs font-semibold text-neutral-700 dark:text-neutral-200 border border-transparent transition-all shadow-xs cursor-pointer"
                    >
                      4 × 10h (Pn-Czw • 40h)
                    </button>
                    <button
                      onClick={() => applyPreset('half')}
                      className="px-3.5 py-1.5 rounded-lg bg-neutral-100 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 dark:bg-neutral-700 dark:hover:bg-blue-900/30 dark:hover:text-blue-400 text-xs font-semibold text-neutral-700 dark:text-neutral-200 border border-transparent transition-all shadow-xs cursor-pointer"
                    >
                      Pół etatu ({Math.round((employeeDailyNorm / 2) * 10) / 10}h)
                    </button>
                    <button
                      onClick={() => applyPreset('clear')}
                      className="px-3.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-950/30 dark:hover:bg-red-900/40 dark:text-red-400 text-xs font-semibold border border-red-200/60 dark:border-red-900/50 transition-all shadow-xs cursor-pointer"
                    >
                      Wyzeruj (0h)
                    </button>
                  </div>
                </div>

                {/* Loading Spinner */}
                {loading ? (
                  <div className="h-64 flex flex-col items-center justify-center gap-3">
                    <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
                    <p className="text-xs text-neutral-400">Pobieranie harmonogramu...</p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {/* Days Grid - Spacious, readable layout that never squeezes hours */}
                    <div className={`grid grid-cols-1 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${isAdmin ? 'min-[1750px]:grid-cols-7' : 'min-[1500px]:grid-cols-7'} gap-4`}>
                      {DAYS.map((day, idx) => {
                        const dayHours = scheduleData[idx]?.hours || 0;
                        const isWorking = dayHours > 0;
                        const targetStandard = day.isWeekend ? 0 : employeeDailyNorm;
                        
                        const actualPercent = targetStandard > 0 
                          ? Math.round((dayHours / targetStandard) * 100) 
                          : (dayHours > 0 ? 100 : 0);
                        const isOvertime = targetStandard > 0 && dayHours > targetStandard;
                        const overtimeHours = isOvertime ? Math.round((dayHours - targetStandard) * 10) / 10 : 0;
                        const isUnderNorm = targetStandard > 0 && dayHours > 0 && dayHours < targetStandard;
                        const barFillPercent = Math.min(100, actualPercent);

                        return (
                          <div
                            key={day.id}
                            className={`flex flex-col justify-between rounded-2xl p-4 transition-all border overflow-hidden ${
                              isWorking
                                ? 'bg-white dark:bg-neutral-900/70 border-blue-200 dark:border-blue-900/50 shadow-sm'
                                : 'bg-neutral-50/80 dark:bg-neutral-900/30 border-neutral-200/70 dark:border-neutral-800'
                            }`}
                          >
                            {/* Card Top: Day Name & Working/Off Pill */}
                            <div>
                              <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-800 gap-2">
                                <div className="min-w-0">
                                  <span className="text-sm font-bold text-neutral-800 dark:text-neutral-200 block truncate">
                                    {day.name}
                                  </span>
                                  <span className="text-[11px] text-neutral-400 font-medium block">
                                    {day.isWeekend ? 'Weekend' : 'Dzień powszedni'}
                                  </span>
                                </div>
                                <span
                                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                                    isWorking
                                      ? isOvertime
                                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                                        : 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400 border border-blue-200 dark:border-blue-800'
                                      : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700'
                                  }`}
                                >
                                  {isWorking ? `${dayHours} godz.` : 'Wolne'}
                                </span>
                              </div>

                              {/* Interactive Hours Stepper & Direct Input */}
                              <div className="py-3.5 space-y-2.5">
                                <div className="flex items-center justify-between bg-neutral-100/90 dark:bg-neutral-800/90 border border-neutral-200 dark:border-neutral-700 rounded-xl p-1 shadow-2xs">
                                  <button
                                    type="button"
                                    onClick={() => adjustHours(idx, -0.5)}
                                    className="w-8 h-8 rounded-lg bg-white dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-200 flex items-center justify-center transition-all active:scale-95 shadow-xs shrink-0 cursor-pointer"
                                    title="Odejmij 0.5h (-0.5h)"
                                  >
                                    <Minus size={15} strokeWidth={2.5} />
                                  </button>

                                  <div className="flex items-baseline justify-center gap-1 min-w-0 flex-1">
                                    <input
                                      type="number"
                                      min="0"
                                      max="24"
                                      step="0.5"
                                      value={dayHours}
                                      onChange={(e) => handleHourChange(idx, e.target.value)}
                                      className="w-12 text-center bg-transparent text-2xl font-black text-neutral-900 dark:text-white outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none cursor-text select-all"
                                    />
                                    <span className="text-xs font-bold text-neutral-400 dark:text-neutral-500 select-none">
                                      h
                                    </span>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => adjustHours(idx, 0.5)}
                                    className="w-8 h-8 rounded-lg bg-white dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-200 flex items-center justify-center transition-all active:scale-95 shadow-xs shrink-0 cursor-pointer"
                                    title="Dodaj 0.5h (+0.5h)"
                                  >
                                    <Plus size={15} strokeWidth={2.5} />
                                  </button>
                                </div>

                                {/* Quick Click Hour Chips */}
                                <div className="grid grid-cols-4 gap-1.5">
                                  {quickPills.map(h => (
                                    <button
                                      key={h}
                                      type="button"
                                      onClick={() => handleHourChange(idx, h)}
                                      className={`py-1 rounded-lg text-xs font-bold transition-all text-center cursor-pointer ${
                                        dayHours === h
                                          ? 'bg-blue-600 text-white shadow-xs'
                                          : 'bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300 border border-neutral-200/40 dark:border-neutral-700/40'
                                      }`}
                                    >
                                      {h}h
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>

                            {/* Card Bottom: Progress Bar */}
                            <div className="pt-2.5 border-t border-neutral-100 dark:border-neutral-800/80 space-y-1.5">
                              <div className="flex items-center justify-between text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                                <span>Norma:</span>
                                <span>
                                  {dayHours === 0 ? (
                                    <span className="text-neutral-400">Wolne</span>
                                  ) : dayHours === targetStandard ? (
                                    <span className="text-blue-600 dark:text-blue-400 font-bold">100% ({targetStandard}h)</span>
                                  ) : isOvertime ? (
                                    <span className="text-amber-600 dark:text-amber-400 font-bold">{actualPercent}% (+{overtimeHours}h)</span>
                                  ) : isUnderNorm ? (
                                    <span className="text-neutral-700 dark:text-neutral-300 font-bold">{actualPercent}% ({dayHours}h/{targetStandard}h)</span>
                                  ) : (
                                    <span className="text-neutral-700 dark:text-neutral-300 font-bold">{dayHours}h</span>
                                  )}
                                </span>
                              </div>

                              <div className="h-2 w-full bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${
                                    isOvertime
                                      ? 'bg-amber-500' 
                                      : actualPercent === 100
                                        ? 'bg-blue-600'
                                        : dayHours > 0 
                                          ? 'bg-blue-400' 
                                          : 'bg-transparent'
                                  }`}
                                  style={{ width: `${barFillPercent}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Summary Bar & Metrics */}
                    <div className="bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-700/80 rounded-2xl p-5 flex flex-col md:flex-row items-center justify-between gap-5">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 w-full md:w-auto">
                        <div>
                          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                            Wymiar tygodniowy
                          </p>
                          <p className="text-2xl font-black text-neutral-900 dark:text-white mt-0.5">
                            {totalWeeklyHours} <span className="text-sm font-medium text-neutral-400">/ {employeeDailyNorm * 5} godz.</span>
                          </p>
                        </div>

                        <div>
                          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                            Dni robocze
                          </p>
                          <p className="text-2xl font-black text-neutral-900 dark:text-white mt-0.5">
                            {workingDaysCount} <span className="text-sm font-medium text-neutral-400">/ 7 dni</span>
                          </p>
                        </div>

                        <div>
                          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                            Średnia dzienna
                          </p>
                          <p className="text-2xl font-black text-neutral-900 dark:text-white mt-0.5">
                            {avgHoursPerWorkDay} <span className="text-sm font-medium text-neutral-400">h / dzień</span>
                          </p>
                        </div>

                        <div>
                          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                            Weekend
                          </p>
                          <p className="text-xl font-bold mt-1 text-neutral-900 dark:text-white">
                            {weekendHours > 0 ? (
                              <span className="text-amber-600 dark:text-amber-400">{weekendHours}h praca</span>
                            ) : (
                              <span className="text-neutral-400 text-sm font-semibold">Wolny</span>
                            )}
                          </p>
                        </div>
                      </div>

                      {/* Save & Reset Action Buttons */}
                      <div className="flex items-center gap-3 w-full md:w-auto justify-end border-t md:border-t-0 pt-4 md:pt-0 border-neutral-200 dark:border-neutral-700">
                        {isDirty && (
                          <button
                            type="button"
                            onClick={resetChanges}
                            disabled={saving}
                            className="px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-600 text-neutral-700 dark:text-neutral-300 text-sm font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                          >
                            Anuluj zmiany
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={saveSchedule}
                          disabled={saving}
                          className={`px-6 py-2.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 shadow-md transition-all active:scale-98 ${
                            isDirty
                              ? 'bg-blue-600 hover:bg-blue-700 text-white ring-2 ring-blue-500/20'
                              : 'bg-neutral-800 hover:bg-neutral-900 text-white dark:bg-neutral-700 dark:hover:bg-neutral-600'
                          } disabled:opacity-50`}
                        >
                          {saving ? (
                            <div className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                          ) : (
                            <Save size={18} />
                          )}
                          {mode === 'base' ? 'Zapisz Harmonogram Podstawowy' : 'Zapisz Nadpisanie Tygodnia'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="h-96 flex flex-col items-center justify-center text-center p-8 border-2 border-dashed border-neutral-200 dark:border-neutral-700 rounded-3xl">
              <div className="w-16 h-16 rounded-full bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-500 mb-4">
                <User size={32} />
              </div>
              <h3 className="text-lg font-bold text-neutral-800 dark:text-neutral-200">
                Wybierz pracownika
              </h3>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-sm mt-1">
                Wybierz pracownika z listy po lewej stronie, aby wyświetlić i edytować jego harmonogram.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ScheduleConfigurator;
