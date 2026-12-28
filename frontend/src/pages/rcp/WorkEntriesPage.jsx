import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  ChevronLeft, ChevronRight, Save, AlertCircle, Plus, X, 
  CheckCircle2, Clock, ArrowUpCircle, MapPin, Building2, Home, FolderPlus, Send, RotateCcw
} from 'lucide-react';
import rcpApi from '../../api/rcpAxios';
import useRCPAuthStore from '../../store/rcpAuthStore';
import toast from 'react-hot-toast';
import { triggerMonthlyGoalConfetti } from '../../utils/rcpConfetti';

const DAYS_PL = ['Pon', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob', 'Nd'];

const getWeekDates = (weekOffset = 0) => {
  const now = new Date();
  const dow = now.getDay() === 0 ? 6 : now.getDay() - 1;
  const monday = new Date(now);
  monday.setDate(now.getDate() - dow + weekOffset * 7);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d.toISOString().split('T')[0];
  });
};

const specialModes = [
  { id: 'urlop', name: 'Urlop', color: '#10b981', mode: 'urlop' },
  { id: 'L4', name: 'L4 (Zwolnienie)', color: '#ef4444', mode: 'L4' },
  { id: 'opieka', name: 'Opieka', color: '#f59e0b', mode: 'opieka' },
];

const calcEndTime = (startTime, hours) => {
  const base = startTime && /^\d{2}:\d{2}$/.test(startTime) ? startTime : '07:00';
  const hrs = parseFloat(hours) || 0;
  const [sH, sM] = base.split(':').map(Number);
  const totalMins = (sH * 60 + sM + Math.round(hrs * 60)) % (24 * 60);
  return `${String(Math.floor(totalMins / 60)).padStart(2, '0')}:${String(totalMins % 60).padStart(2, '0')}`;
};

const WorkEntriesPage = () => {
  const { user } = useRCPAuthStore();
  const [searchParams] = useSearchParams();
  const dateParam = searchParams.get('date');
  
  const initialWeekOffset = useMemo(() => {
    if (!dateParam) return 0;
    const targetDate = new Date(dateParam);
    const now = new Date();
    targetDate.setHours(0,0,0,0);
    now.setHours(0,0,0,0);
    const targetDow = targetDate.getDay() === 0 ? 6 : targetDate.getDay() - 1;
    const nowDow = now.getDay() === 0 ? 6 : now.getDay() - 1;
    
    const targetMonday = new Date(targetDate);
    targetMonday.setDate(targetDate.getDate() - targetDow);
    const nowMonday = new Date(now);
    nowMonday.setDate(now.getDate() - nowDow);
    
    const diffTime = targetMonday - nowMonday;
    return Math.round(diffTime / (1000 * 60 * 60 * 24 * 7));
  }, [dateParam]);

  const [weekOffset, setWeekOffset] = useState(initialWeekOffset);
  const [dates, setDates] = useState(getWeekDates(initialWeekOffset));
  const [projects, setProjects] = useState([]);
  
  const [entries, setEntries] = useState({});
  const [dayModes, setDayModes] = useState({});
  const [holidays, setHolidays] = useState({});
  const [loading, setLoading] = useState(true);
  
  // Auto-save state
  const [syncState, setSyncState] = useState('idle'); // 'idle' | 'saving' | 'saved' | 'error'
  
  // Track active rows in this week: string like "project-1" or "special-urlop"
  const [activeRowKeys, setActiveRowKeys] = useState([]);
  
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [addSearchQuery, setAddSearchQuery] = useState('');
  const addMenuRef = useRef(null);

  // Location & time exception modal state
  const [locationModal, setLocationModal] = useState(null);
  const [modalCustomLoc, setModalCustomLoc] = useState('');
  const [modalStartTime, setModalStartTime] = useState('07:00');
  const [modalEndTime, setModalEndTime] = useState('');

  // Project creation request modal state
  const [showProjectRequestModal, setShowProjectRequestModal] = useState(false);
  const [projectRequests, setProjectRequests] = useState([]);
  const [projectRequestForm, setProjectRequestForm] = useState({ name: '', code: '', client: '', description: '' });
  const [submittingProjectRequest, setSubmittingProjectRequest] = useState(false);

  // Refs for auto-save closures
  const saveTimers = useRef({});
  const entriesRef = useRef(entries);
  const dayModesRef = useRef(dayModes);
  const monthProgressRef = useRef({});
  
  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);
  
  useEffect(() => {
    dayModesRef.current = dayModes;
  }, [dayModes]);

  useEffect(() => {
    setDates(getWeekDates(weekOffset));
  }, [weekOffset]);

  useEffect(() => {
    loadData();
  }, [dates]);

  // Click outside add menu
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target)) setShowAddMenu(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Close modals on Escape key
  useEffect(() => {
    if (!locationModal && !showProjectRequestModal) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setLocationModal(null);
        setShowProjectRequestModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [locationModal, showProjectRequestModal]);

  const fetchMyProjectRequests = async () => {
    try {
      const res = await rcpApi.get('/projects/requests');
      setProjectRequests(Array.isArray(res.data) ? res.data : []);
    } catch {
      // silent
    }
  };

  useEffect(() => {
    fetchMyProjectRequests();
  }, []);

  const loadData = async () => {
    setLoading(true);
    setSyncState('idle');
    try {
      const monthKeys = Array.from(new Set(dates.map(d => d.slice(0, 7))));
      const [projRes, entriesRes, holidaysRes, ...summaryResponses] = await Promise.all([
        rcpApi.get('/projects'),
        rcpApi.get(`/work-entries?startDate=${dates[0]}&endDate=${dates[6]}`),
        rcpApi.get(`/holidays?startDate=${dates[0]}&endDate=${dates[6]}`),
        ...monthKeys.map(ym => {
          const [y, m] = ym.split('-');
          return rcpApi
            .get(`/reports/summary?month=${parseInt(m, 10)}&year=${parseInt(y, 10)}`)
            .catch(() => ({ data: null }));
        }),
      ]);

      const nextMonthProgress = {};
      monthKeys.forEach((ym, idx) => {
        const summary = summaryResponses[idx]?.data;
        if (summary && typeof summary.monthPlanned === 'number') {
          nextMonthProgress[ym] = {
            monthHours: parseFloat(summary.monthHours) || 0,
            monthPlanned: summary.monthPlanned,
          };
        }
      });
      monthProgressRef.current = nextMonthProgress;

      setProjects(projRes.data.filter(p => p.status === 'aktywny'));

      const hMap = {};
      if (holidaysRes.data) {
        holidaysRes.data.forEach(h => {
          hMap[typeof h.date === 'string' ? h.date : h.date.split('T')[0]] = h.name;
        });
      }
      setHolidays(hMap);

      const newEntries = {};
      const newModes = {};
      const activeSet = new Set();
      
      for (const entry of entriesRes.data) {
        if (entry.work_mode !== 'praca') {
          newModes[entry.date] = { id: entry.id, mode: entry.work_mode, hours: entry.hours, deleted: false };
          activeSet.add(`special-${entry.work_mode}`);
        } else {
          const key = `${entry.project_id}-${entry.date}`;
          newEntries[key] = { 
            id: entry.id, 
            hours: entry.hours, 
            location: entry.location || 'Gliwice',
            start_time: entry.start_time || '07:00',
            end_time: entry.end_time || '',
            note: entry.note || '' 
          };
          activeSet.add(`project-${entry.project_id}`);
        }
      }
      
      setEntries(newEntries);
      setDayModes(newModes);
      setActiveRowKeys(Array.from(activeSet));
    } catch (err) {
      toast.error('Błąd ładowania danych');
    } finally {
      setLoading(false);
    }
  };

  const updateEntryId = (key, id) => {
    setEntries(prev => ({ ...prev, [key]: { ...(prev[key] || {}), id } }));
  };

  const updateSpecialEntryId = (date, id) => {
    setDayModes(prev => ({ ...prev, [date]: { ...(prev[date] || {}), id } }));
  };

  const saveCell = async (projectId, date, hours, workMode, location = undefined, startTime = undefined, endTime = undefined) => {
    try {
      setSyncState('saving');
      const key = `${projectId}-${date}`;
      const currentCell = entriesRef.current[key];
      const parsedHours = parseFloat(hours) || 0;
      const cellLocation = location !== undefined 
        ? (location && location.trim() ? location.trim() : 'Gliwice') 
        : (currentCell?.location && currentCell.location.trim() ? currentCell.location.trim() : 'Gliwice');
      const cellStartTime = startTime !== undefined
        ? (startTime || '07:00')
        : (currentCell?.start_time || '07:00');
      const cellEndTime = endTime !== undefined
        ? (endTime || null)
        : (currentCell?.end_time || null);
      
      if (currentCell?.id && parsedHours === 0) {
        await rcpApi.delete(`/work-entries/${currentCell.id}`);
        updateEntryId(key, null);
      } else if (currentCell?.id && parsedHours > 0) {
        await rcpApi.put(`/work-entries/${currentCell.id}`, {
          hours: parsedHours,
          location: cellLocation,
          start_time: cellStartTime,
          end_time: cellEndTime,
        });
      } else if (!currentCell?.id && parsedHours > 0) {
        const res = await rcpApi.post('/work-entries', { 
          project_id: projectId, 
          date, 
          hours: parsedHours, 
          work_mode: workMode,
          location: cellLocation,
          start_time: cellStartTime,
          end_time: cellEndTime,
        });
        updateEntryId(key, res.data.id);
      }
      
      setSyncState('saved');
      setTimeout(() => setSyncState(prev => prev === 'saved' ? 'idle' : prev), 2000);
    } catch (err) {
      console.error(err);
      setSyncState('error');
      toast.error('Błąd zapisu komórki');
    }
  };

  const saveSpecialCell = async (mode, date, hours, deleted) => {
    try {
      setSyncState('saving');
      const dMode = dayModesRef.current[date];
      
      if (deleted && dMode?.id) {
        await rcpApi.delete(`/work-entries/${dMode.id}`);
        updateSpecialEntryId(date, null);
      } else if (!deleted) {
        if (dMode?.id) {
          await rcpApi.put(`/work-entries/${dMode.id}`, { hours, work_mode: mode });
        } else {
          const res = await rcpApi.post('/work-entries', { date, hours, work_mode: mode });
          updateSpecialEntryId(date, res.data.id);
        }
      }
      
      setSyncState('saved');
      setTimeout(() => setSyncState(prev => prev === 'saved' ? 'idle' : prev), 2000);
    } catch (err) {
      console.error(err);
      setSyncState('error');
      toast.error('Błąd zapisu komórki');
    }
  };

  const checkMonthlyGoalConfetti = (date, prevHours, nextHours) => {
    const ym = date.slice(0, 7);
    const progress = monthProgressRef.current[ym];
    if (!progress || progress.monthPlanned <= 0) return;

    const delta = (parseFloat(nextHours) || 0) - (parseFloat(prevHours) || 0);
    if (delta === 0) return;

    const prevTotal = Math.round(progress.monthHours * 100) / 100;
    const nextTotal = Math.round(Math.max(0, progress.monthHours + delta) * 100) / 100;
    progress.monthHours = nextTotal;

    if (prevTotal < progress.monthPlanned && nextTotal >= progress.monthPlanned) {
      triggerMonthlyGoalConfetti();
    }
  };

  const handleHoursChange = (projectId, date, value) => {
    const key = `${projectId}-${date}`;
    const prevHours = entriesRef.current[key]?.hours ?? '';
    entriesRef.current = {
      ...entriesRef.current,
      [key]: { ...(entriesRef.current[key] || {}), hours: value },
    };
    setEntries(prev => ({ ...prev, [key]: { ...(prev[key] || {}), hours: value } }));

    checkMonthlyGoalConfetti(date, prevHours, value);
    
    if (saveTimers.current[key]) clearTimeout(saveTimers.current[key]);
    setSyncState('saving');
    
    saveTimers.current[key] = setTimeout(() => {
      saveCell(projectId, date, value, 'praca');
    }, 800);
  };

  const handleSpecialHoursChange = (mode, date, value) => {
    const val = value;
    const isDeleted = val === '' || val === '0';
    const prevEntry = dayModesRef.current[date];
    const prevHours = (prevEntry && !prevEntry.deleted) ? prevEntry.hours : '';
    dayModesRef.current = {
      ...dayModesRef.current,
      [date]: { ...(prevEntry || {}), mode, hours: val, deleted: isDeleted },
    };
    setDayModes(prev => ({...prev, [date]: { ...(prev[date] || {}), mode, hours: val, deleted: isDeleted }}));

    checkMonthlyGoalConfetti(date, prevHours, isDeleted ? 0 : val);
    
    if (saveTimers.current[date]) clearTimeout(saveTimers.current[date]);
    setSyncState('saving');
    
    saveTimers.current[date] = setTimeout(() => {
      saveSpecialCell(mode, date, val, isDeleted);
    }, 800);
  };

  const getHours = (projectId, date) => {
    const key = `${projectId}-${date}`;
    return entries[key]?.hours ?? '';
  };

  const getLocation = (projectId, date) => {
    const key = `${projectId}-${date}`;
    return entries[key]?.location || 'Gliwice';
  };

  const getCustomTimeRange = (projectId, date) => {
    const key = `${projectId}-${date}`;
    const cell = entries[key];
    if (!cell) return null;
    const st = cell.start_time || '07:00';
    const et = cell.end_time || '';
    if (st !== '07:00' || et) {
      return `${st}-${et || calcEndTime(st, cell.hours)}`;
    }
    return null;
  };

  const openLocationModal = (projectId, projectName, date) => {
    const key = `${projectId}-${date}`;
    const cell = entries[key] || {};
    const currentLoc = cell.location || 'Gliwice';
    const hours = cell.hours || '';
    const startT = cell.start_time || '07:00';
    const endT = cell.end_time || '';
    setModalCustomLoc(currentLoc === 'Gliwice' || currentLoc === 'Zdalna' ? '' : currentLoc);
    setModalStartTime(startT);
    setModalEndTime(endT || calcEndTime(startT, hours));
    setLocationModal({
      projectId,
      projectName,
      date,
      hours,
      currentLocation: currentLoc,
      hasCustomTime: startT !== '07:00' || !!endT,
    });
  };

  const handleSaveLocation = (newLoc) => {
    if (!locationModal) return;
    const { projectId, date, hours } = locationModal;
    const cleanLoc = newLoc && newLoc.trim() ? newLoc.trim() : 'Gliwice';
    const key = `${projectId}-${date}`;

    if (saveTimers.current[key]) {
      clearTimeout(saveTimers.current[key]);
      delete saveTimers.current[key];
    }

    entriesRef.current = {
      ...entriesRef.current,
      [key]: {
        ...(entriesRef.current[key] || {}),
        location: cleanLoc,
      },
    };
    setEntries(prev => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        location: cleanLoc
      }
    }));

    if (parseFloat(hours) > 0) {
      saveCell(projectId, date, hours, 'praca', cleanLoc);
      toast.success(`Zapisano lokalizację: ${cleanLoc}`);
    }
    setLocationModal(null);
  };

  const handleSaveTimeRange = (resetToDefault = false) => {
    if (!locationModal) return;
    const { projectId, date, hours } = locationModal;
    const key = `${projectId}-${date}`;

    const nextStart = resetToDefault ? '07:00' : (modalStartTime || '07:00');
    const nextEnd = resetToDefault ? '' : (modalEndTime || calcEndTime(nextStart, hours));

    entriesRef.current = {
      ...entriesRef.current,
      [key]: {
        ...(entriesRef.current[key] || {}),
        start_time: nextStart,
        end_time: nextEnd,
      },
    };
    setEntries(prev => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        start_time: nextStart,
        end_time: nextEnd,
      }
    }));

    if (parseFloat(hours) > 0) {
      saveCell(projectId, date, hours, 'praca', undefined, nextStart, nextEnd || null);
      toast.success(
        resetToDefault
          ? 'Przywrócono domyślne godziny (od 07:00)'
          : `Zapisano wyjątek godzinowy: ${nextStart} - ${nextEnd}`
      );
    }
    setLocationModal(null);
  };

  const openProjectRequestModal = (prefillName = '') => {
    setProjectRequestForm({ name: prefillName, code: '', client: '', description: '' });
    setShowAddMenu(false);
    setShowProjectRequestModal(true);
    fetchMyProjectRequests();
  };

  const handleSubmitProjectRequest = async (e) => {
    e.preventDefault();
    if (!projectRequestForm.name.trim()) {
      toast.error('Podaj nazwę projektu');
      return;
    }
    setSubmittingProjectRequest(true);
    try {
      await rcpApi.post('/projects/requests', projectRequestForm);
      toast.success('Wysłano prośbę o utworzenie projektu do administratora');
      setProjectRequestForm({ name: '', code: '', client: '', description: '' });
      fetchMyProjectRequests();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd wysyłania prośby o projekt');
    } finally {
      setSubmittingProjectRequest(false);
    }
  };

  const getSpecialHours = (mode, date) => {
    return (dayModes[date] && !dayModes[date].deleted && dayModes[date].mode === mode) ? dayModes[date].hours : '';
  };

  const getDayTotal = (date) => {
    let sum = projects.reduce((s, p) => s + (parseFloat(getHours(p.id, date)) || 0), 0);
    if (dayModes[date] && !dayModes[date].deleted) {
      sum += parseFloat(dayModes[date].hours) || 0;
    }
    return sum;
  };

  const getRowTotal = (key) => {
    if (key.startsWith('project-')) {
      const pid = parseInt(key.split('-')[1]);
      return dates.reduce((sum, date) => sum + (parseFloat(getHours(pid, date)) || 0), 0);
    } else {
      const mode = key.split('-')[1];
      return dates.reduce((sum, date) => sum + (parseFloat(getSpecialHours(mode, date)) || 0), 0);
    }
  };

  const getWeekTotal = () => dates.reduce((sum, d) => sum + getDayTotal(d), 0);

  const removeRow = (key) => {
    if (getRowTotal(key) > 0) {
      toast.error('Wyzeruj godziny w tym wierszu zanim go usuniesz.');
      return;
    }
    setActiveRowKeys(prev => prev.filter(k => k !== key));
  };

  const isToday = (dateStr) => dateStr === new Date().toISOString().split('T')[0];
  const isWeekend = (dateStr) => {
    const d = new Date(dateStr).getDay();
    return d === 0 || d === 6;
  };

  const maxHours = user?.max_hours_per_day || 8;
  const cardClasses = "bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm";

  // Derive available options for "Dodaj wpis"
  const availableProjects = projects.filter(p => 
    !activeRowKeys.includes(`project-${p.id}`) && 
    (p.name.toLowerCase().includes(addSearchQuery.toLowerCase()) || (p.code && p.code.toLowerCase().includes(addSearchQuery.toLowerCase())))
  );
  const availableSpecials = specialModes.filter(sm => 
    !activeRowKeys.includes(`special-${sm.mode}`) &&
    sm.name.toLowerCase().includes(addSearchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-neutral-900 dark:text-white tracking-tight">Moje godziny</h1>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm mt-1">Dodawaj wpisy i zarządzaj czasem pracy</p>
        </div>
        
        {/* Sync Status Indicator */}
        <div className="flex items-center gap-2 h-10 px-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-sm">
          {syncState === 'idle' && (
            <span className="text-sm font-medium text-neutral-500 flex items-center gap-2">
              <CheckCircle2 size={16} className="text-neutral-400" /> W pełni zsynchronizowano
            </span>
          )}
          {syncState === 'saving' && (
            <span className="text-sm font-medium text-blue-500 flex items-center gap-2">
              <div className="w-4 h-4 border-2 border-blue-200 border-t-blue-500 rounded-full animate-spin" /> Zapisywanie w tle...
            </span>
          )}
          {syncState === 'saved' && (
            <span className="text-sm font-medium text-green-500 flex items-center gap-2">
              <CheckCircle2 size={16} /> Zapisano zmiany
            </span>
          )}
          {syncState === 'error' && (
            <span className="text-sm font-medium text-red-500 flex items-center gap-2">
              <AlertCircle size={16} /> Błąd synchronizacji
            </span>
          )}
        </div>
      </div>

      {/* Week navigation */}
      <div className={`${cardClasses} p-2 flex items-center justify-between overflow-hidden relative`}>
        <div className="absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-blue-50/50 dark:from-blue-900/10 to-transparent pointer-events-none" />
        <button onClick={() => setWeekOffset(w => w - 1)} className="p-3 z-10 rounded-xl text-neutral-600 hover:text-blue-600 hover:bg-blue-50 dark:text-neutral-400 dark:hover:bg-neutral-800 transition-colors">
          <ChevronLeft size={20} />
        </button>
        <div className="text-center z-10 flex-1 flex flex-col items-center">
          <p className="text-neutral-900 dark:text-white font-bold text-base tracking-wide">
            {new Date(dates[0]).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' })} <span className="text-neutral-400 font-normal mx-1">—</span> {new Date(dates[6]).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
          <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full mt-1 ${weekOffset === 0 ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400' : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'}`}>
            {weekOffset === 0 ? 'Bieżący tydzień' : weekOffset < 0 ? `${Math.abs(weekOffset)} tyg. temu` : `Za ${weekOffset} tyg.`}
          </span>
        </div>
        <button onClick={() => setWeekOffset(w => w + 1)} className="p-3 z-10 rounded-xl text-neutral-600 hover:text-blue-600 hover:bg-blue-50 dark:text-neutral-400 dark:hover:bg-neutral-800 transition-colors">
          <ChevronRight size={20} />
        </button>
      </div>

      {/* Weekly table (Spreadsheet Style) */}
      <div className={`${cardClasses} flex flex-col`}>
        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="w-8 h-8 border-4 border-blue-100 border-t-blue-500 rounded-full animate-spin" />
          </div>
        ) : (
          <div className="overflow-x-auto pb-[400px]">
            <table className="w-full min-w-[900px] border-collapse">
              <thead>
                <tr className="bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800">
                  <th className="text-left px-5 py-4 text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-widest w-[280px]">
                    Projekt / Aktywność
                  </th>
                  {dates.map((date, i) => {
                    const today = isToday(date);
                    const isHol = !!holidays[date];
                    const weekend = isWeekend(date) || isHol;
                    
                    return (
                      <th key={date} className={`px-2 py-3 text-center border-l border-neutral-200 dark:border-neutral-800 relative ${today ? 'bg-blue-50/50 dark:bg-blue-900/10' : ''}`}>
                        {today && <div className="absolute top-0 left-0 right-0 h-0.5 bg-blue-500" />}
                        <div className="flex flex-col items-center select-none">
                          <div className={`text-[10px] font-bold uppercase tracking-widest ${today ? 'text-blue-600 dark:text-blue-400' : weekend ? 'text-neutral-400' : 'text-neutral-500'}`}>
                            {DAYS_PL[i]}
                          </div>
                          <div className={`text-lg font-extrabold mt-0.5 ${today ? 'text-blue-700 dark:text-blue-300' : weekend ? 'text-neutral-500' : 'text-neutral-900 dark:text-white'}`}>
                            {new Date(date).getDate()}
                          </div>
                          {isHol && (
                            <div className="text-[9px] font-semibold text-red-500 dark:text-red-400 mt-1 max-w-[60px] truncate leading-tight" title={holidays[date]}>
                              {holidays[date]}
                            </div>
                          )}
                        </div>
                      </th>
                    );
                  })}
                  <th className="px-4 py-4 text-center text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-widest w-24 border-l border-neutral-200 dark:border-neutral-800 bg-neutral-100/50 dark:bg-neutral-800/80">
                    Suma
                  </th>
                  <th className="w-12 bg-neutral-100/50 dark:bg-neutral-800/80"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800/80">
                {activeRowKeys.map((key) => {
                  let rowItem;
                  let isProject = false;
                  
                  if (key.startsWith('project-')) {
                    isProject = true;
                    rowItem = projects.find(p => p.id === parseInt(key.split('-')[1]));
                    if (!rowItem) return null;
                  } else {
                    rowItem = specialModes.find(sm => sm.mode === key.split('-')[1]);
                    if (!rowItem) return null;
                  }

                  const rowTotal = getRowTotal(key);

                  return (
                    <tr key={key} className="group hover:bg-blue-50/30 dark:hover:bg-neutral-800/40 transition-colors">
                      <td className="px-5 py-3 align-middle">
                        <div className="flex items-center gap-3">
                          <div className="w-3 h-3 rounded-md flex-shrink-0 shadow-sm" style={{ background: rowItem.color || '#3b82f6' }} />
                          <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 truncate" title={rowItem.name}>
                            {rowItem.name}
                          </span>
                        </div>
                      </td>
                      {dates.map((date) => {
                        const val = isProject ? getHours(rowItem.id, date) : getSpecialHours(rowItem.mode, date);
                        const isHol = !!holidays[date];
                        const weekend = isWeekend(date) || isHol;
                        const today = isToday(date);
                        const cellLoc = isProject ? getLocation(rowItem.id, date) : 'Gliwice';
                        
                        return (
                          <td key={date} className={`px-2 py-2 align-middle border-l border-neutral-200 dark:border-neutral-800 relative transition-colors ${today ? 'bg-blue-50/30 dark:bg-blue-900/10' : weekend ? 'bg-neutral-100/50 dark:bg-neutral-800/30' : ''}`}>
                            <div className="relative group/cell flex flex-col items-center">
                              <input
                                type="number" min="0" max="24" step="0.5"
                                value={val}
                                onChange={(e) => isProject ? handleHoursChange(rowItem.id, date, e.target.value) : handleSpecialHoursChange(rowItem.mode, date, e.target.value)}
                                className={`w-full h-10 text-center text-sm font-semibold rounded-lg outline-none transition-all border ${val ? 'bg-white dark:bg-neutral-800 border-neutral-300 dark:border-neutral-600 shadow-sm' : 'bg-transparent border-transparent hover:border-neutral-300 dark:hover:border-neutral-700 hover:bg-white dark:hover:bg-neutral-800'} focus:bg-white dark:focus:bg-neutral-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20`}
                                style={{
                                  color: val ? (document.documentElement.classList.contains('dark') ? '#f8fafc' : '#0f172a') : '#9ca3af',
                                }}
                                placeholder="-"
                              />

                              {/* Specific location & custom time exception buttons for entered hours */}
                              {isProject && parseFloat(val) > 0 && (() => {
                                const customTime = getCustomTimeRange(rowItem.id, date);
                                return (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openLocationModal(rowItem.id, rowItem.name, date)}
                                      className={`w-full mt-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold flex items-center justify-center gap-1 transition-all truncate border ${
                                        cellLoc === 'Zdalna'
                                          ? 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800 shadow-2xs'
                                          : cellLoc !== 'Gliwice'
                                            ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800 shadow-2xs'
                                            : 'text-neutral-400 hover:text-blue-600 hover:bg-blue-50/80 dark:hover:bg-neutral-700 border-transparent'
                                      }`}
                                      title={`Lokalizacja: ${cellLoc}${customTime ? ` • Godziny: ${customTime}` : ''} (Kliknij, aby zmienić)`}
                                    >
                                      {cellLoc === 'Zdalna' ? (
                                        <>
                                          <Home size={10} className="shrink-0 text-purple-600 dark:text-purple-400" />
                                          <span className="truncate">Zdalna</span>
                                        </>
                                      ) : cellLoc !== 'Gliwice' ? (
                                        <>
                                          <MapPin size={10} className="shrink-0 text-amber-600" />
                                          <span className="truncate">{cellLoc}</span>
                                        </>
                                      ) : (
                                        <span className="flex items-center gap-0.5 text-[9px] opacity-60 hover:opacity-100 transition-opacity">
                                          <Building2 size={9} /> Gliwice
                                        </span>
                                      )}
                                    </button>
                                    {customTime && (
                                      <button
                                        type="button"
                                        onClick={() => openLocationModal(rowItem.id, rowItem.name, date)}
                                        className="w-full mt-0.5 px-1.5 py-0.5 rounded-md text-[9px] font-bold flex items-center justify-center gap-1 bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800 truncate"
                                        title={`Wyjątek godzinowy: ${customTime} (Kliknij, aby edytować)`}
                                      >
                                        <Clock size={9} className="shrink-0" />
                                        <span className="truncate">{customTime}</span>
                                      </button>
                                    )}
                                  </>
                                );
                              })()}
                            </div>
                          </td>
                        );
                      })}
                      <td className="px-4 py-3 align-middle text-center border-l border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/30">
                        <span className={`text-sm font-bold ${rowTotal > 0 ? 'text-neutral-900 dark:text-white' : 'text-neutral-400'}`}>
                          {rowTotal || '—'}{rowTotal > 0 && <span className="text-neutral-500 ml-0.5">h</span>}
                        </span>
                      </td>
                      <td className="px-2 py-3 align-middle text-center bg-neutral-50/50 dark:bg-neutral-800/30">
                        <button onClick={() => removeRow(key)} className="text-neutral-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20" title="Usuń wiersz">
                          <X size={16} strokeWidth={2.5} />
                        </button>
                      </td>
                    </tr>
                  );
                })}

                {/* Add Row Button Area */}
                <tr>
                  <td colSpan={10} className="px-5 py-4 bg-white dark:bg-neutral-900">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="relative inline-block" ref={addMenuRef}>
                        <button
                          onClick={() => setShowAddMenu(!showAddMenu)}
                          className="flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 dark:text-blue-400 dark:bg-blue-900/20 dark:hover:bg-blue-900/40 rounded-xl transition-all"
                        >
                          <Plus size={18} strokeWidth={2.5} /> Dodaj wiersz do arkusza
                        </button>
                      
                        <AnimatePresence>
                          {showAddMenu && (
                            <motion.div
                              initial={{ opacity: 0, y: 10, scale: 0.95 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: 10, scale: 0.95 }}
                              transition={{ duration: 0.15 }}
                              className="absolute left-0 mt-2 w-72 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl shadow-2xl z-50 overflow-hidden flex flex-col"
                            >
                              <div className="p-3 border-b border-neutral-100 dark:border-neutral-700">
                                <input
                                  type="text"
                                  placeholder="Szukaj projektu..."
                                  value={addSearchQuery}
                                  onChange={e => setAddSearchQuery(e.target.value)}
                                  className="w-full bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl px-3 py-2 text-sm outline-none focus:border-blue-500"
                                  autoFocus
                                />
                              </div>
                              <div className="max-h-64 overflow-y-auto py-1">
                                {availableProjects.length > 0 && (
                                  <>
                                    <div className="px-4 py-2 text-xs font-bold text-neutral-400 uppercase tracking-widest bg-neutral-50 dark:bg-neutral-800/80 sticky top-0">Wybierz Projekt</div>
                                    <div className="p-1">
                                      {availableProjects.map(p => (
                                        <button
                                          key={`project-${p.id}`}
                                          onClick={() => { setActiveRowKeys(prev => [...prev, `project-${p.id}`]); setShowAddMenu(false); }}
                                          className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-blue-50 dark:hover:bg-blue-900/20 flex items-center gap-3 transition-colors"
                                        >
                                          <div className="w-3 h-3 rounded-md shadow-sm" style={{ background: p.color || '#3b82f6' }} />
                                          <span className="text-sm font-medium text-neutral-700 dark:text-neutral-200">{p.name}</span>
                                        </button>
                                      ))}
                                    </div>
                                  </>
                                )}
                                {availableSpecials.length > 0 && (
                                  <>
                                    <div className="px-4 py-2 text-xs font-bold text-neutral-400 uppercase tracking-widest bg-neutral-50 dark:bg-neutral-800/80 sticky top-0 mt-1">Nieobecności</div>
                                    <div className="p-1">
                                      {availableSpecials.map(sm => (
                                        <button
                                          key={`special-${sm.mode}`}
                                          onClick={() => { setActiveRowKeys(prev => [...prev, `special-${sm.mode}`]); setShowAddMenu(false); }}
                                          className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-blue-50 dark:hover:bg-blue-900/20 flex items-center gap-3 transition-colors"
                                        >
                                          <div className="w-3 h-3 rounded-md shadow-sm" style={{ background: sm.color }} />
                                          <span className="text-sm font-medium text-neutral-700 dark:text-neutral-200">{sm.name}</span>
                                        </button>
                                      ))}
                                    </div>
                                  </>
                                )}
                                {availableProjects.length === 0 && availableSpecials.length === 0 && (
                                  <div className="px-4 py-6 text-sm text-neutral-500 font-medium text-center">
                                    Brak pasujących projektów.
                                  </div>
                                )}
                              </div>
                              <div className="p-2 border-t border-neutral-100 dark:border-neutral-700 bg-neutral-50/70 dark:bg-neutral-900/40">
                                <button
                                  type="button"
                                  onClick={() => openProjectRequestModal(addSearchQuery.trim())}
                                  className="w-full px-3 py-2 rounded-xl text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 flex items-center justify-center gap-2 transition-colors"
                                >
                                  <FolderPlus size={14} />
                                  {addSearchQuery.trim()
                                    ? `Poproś o projekt "${addSearchQuery.trim()}"`
                                    : 'Brak projektu? Poproś o utworzenie'}
                                </button>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>

                      <button
                        type="button"
                        onClick={() => openProjectRequestModal('')}
                        className="flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-neutral-700 dark:text-neutral-200 bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-xl transition-all"
                      >
                        <FolderPlus size={16} className="text-emerald-600 dark:text-emerald-400" />
                        Poproś o utworzenie projektu
                        {projectRequests.filter(r => r.status === 'oczekuje').length > 0 && (
                          <span className="ml-1 px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                            {projectRequests.filter(r => r.status === 'oczekuje').length}
                          </span>
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
              
              {/* Totals row */}
              <tfoot>
                <tr className="bg-neutral-100/80 dark:bg-neutral-800 border-t border-neutral-300 dark:border-neutral-700">
                  <td className="px-5 py-4 text-xs font-extrabold text-neutral-700 dark:text-neutral-300 uppercase tracking-widest">
                    Suma Godzin
                  </td>
                  {dates.map((date) => {
                    const total = getDayTotal(date);
                    const over = total > maxHours;
                    const weekend = isWeekend(date);
                    const today = isToday(date);
                    
                    return (
                      <td key={date} className={`px-2 py-4 text-center border-l border-neutral-200 dark:border-neutral-700 ${today ? 'bg-blue-100/50 dark:bg-blue-900/20' : ''}`}>
                          <span className={`text-base font-extrabold flex flex-col items-center justify-center ${total > 0 ? 'text-blue-600 dark:text-blue-400' : 'text-neutral-500'}`}>
                            {over ? (
                              <div className="flex flex-col items-center leading-tight">
                                <span className="text-[15px]">{maxHours}h</span>
                                <span className="text-[13px] text-green-500 font-black bg-green-500/10 px-1.5 py-0.5 rounded-md mt-0.5 tracking-wide">
                                  +{total - maxHours}h
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                {total > 0 ? `${total}h` : '—'}
                              </div>
                            )}
                          </span>
                      </td>
                    );
                  })}
                  <td className="px-4 py-4 text-center border-l border-neutral-300 dark:border-neutral-700 bg-neutral-200/50 dark:bg-neutral-900/50">
                    <span className="text-lg font-black text-neutral-900 dark:text-white">
                      {getWeekTotal() > 0 ? `${getWeekTotal()}h` : '—'}
                    </span>
                  </td>
                  <td className="bg-neutral-200/50 dark:bg-neutral-900/50"></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Modal for setting entry location */}
      <AnimatePresence>
        {locationModal && (
          <div 
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs cursor-pointer select-none"
            onClick={(e) => {
              if (e.target === e.currentTarget) setLocationModal(null);
            }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setLocationModal(null);
            }}
          >
            <motion.div
              onClick={e => e.stopPropagation()}
              onMouseDown={e => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-3xl shadow-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 cursor-default select-text"
            >
              {/* Header */}
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400">
                    <MapPin size={22} />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-neutral-900 dark:text-white">
                      Lokalizacja i godziny pracy
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      <span className="font-semibold text-neutral-700 dark:text-neutral-300">{locationModal.projectName}</span> • {locationModal.hours}h • {locationModal.date}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLocationModal(null)}
                  className="p-1.5 rounded-xl text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Description */}
              <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                Wskaż miejsce, w którym były wykonywane te konkretne godziny. Standardową domyślną lokalizacją są <strong>Gliwice</strong>.
              </p>

              {/* Selection Options - clean Lucide icons, no emojis */}
              <div className="space-y-2.5">
                {/* 1. Gliwice */}
                <button
                  type="button"
                  onClick={() => handleSaveLocation('Gliwice')}
                  className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between transition-all ${
                    locationModal.currentLocation === 'Gliwice'
                      ? 'bg-blue-50/80 border-blue-400 text-blue-900 dark:bg-blue-900/30 dark:border-blue-700 dark:text-blue-200 shadow-xs ring-1 ring-blue-500/20'
                      : 'bg-neutral-50/70 border-neutral-200 hover:bg-neutral-100 dark:bg-neutral-900/40 dark:border-neutral-700 dark:hover:bg-neutral-700/50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-950 flex items-center justify-center text-blue-600 dark:text-blue-400">
                      <Building2 size={20} />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-neutral-900 dark:text-white">Gliwice</p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">Biuro stacjonarne (standardowa lokalizacja)</p>
                    </div>
                  </div>
                  {locationModal.currentLocation === 'Gliwice' && (
                    <CheckCircle2 size={18} className="text-blue-600 dark:text-blue-400" />
                  )}
                </button>

                {/* 2. Praca zdalna */}
                <button
                  type="button"
                  onClick={() => handleSaveLocation('Zdalna')}
                  className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between transition-all ${
                    locationModal.currentLocation === 'Zdalna'
                      ? 'bg-purple-50/80 border-purple-400 text-purple-900 dark:bg-purple-950/40 dark:border-purple-700 dark:text-purple-200 shadow-xs ring-1 ring-purple-500/20'
                      : 'bg-neutral-50/70 border-neutral-200 hover:bg-neutral-100 dark:bg-neutral-900/40 dark:border-neutral-700 dark:hover:bg-neutral-700/50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-purple-100 dark:bg-purple-950 flex items-center justify-center text-purple-600 dark:text-purple-400">
                      <Home size={20} />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-neutral-900 dark:text-white">Praca zdalna</p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">Home Office / praca z domu</p>
                    </div>
                  </div>
                  {locationModal.currentLocation === 'Zdalna' && (
                    <CheckCircle2 size={18} className="text-purple-600 dark:text-purple-400" />
                  )}
                </button>

                {/* 3. Inna lokalizacja */}
                <div className="p-3.5 rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50/70 dark:bg-neutral-900/40 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950 flex items-center justify-center text-amber-600 dark:text-amber-400">
                      <MapPin size={20} />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-neutral-900 dark:text-white">Inna lokalizacja / Wyjazd</p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">Praca u klienta, montaż, wyjazd służbowy</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Wpisz miejscowość..."
                      value={modalCustomLoc}
                      onChange={e => setModalCustomLoc(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          handleSaveLocation(modalCustomLoc);
                        }
                      }}
                      className="flex-1 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 rounded-xl px-3 py-2 text-sm text-neutral-900 dark:text-white placeholder-neutral-400 outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveLocation(modalCustomLoc)}
                      className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs rounded-xl shadow-xs transition-colors shrink-0"
                    >
                      Zapisz
                    </button>
                  </div>
                </div>

                {/* 4. Wyjątek godzinowy (od - do) */}
                <div className="p-3.5 rounded-2xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-950 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                      <Clock size={20} />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-neutral-900 dark:text-white">Wyjątek — godziny od–do</p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">Opcjonalnie, jeśli praca była w innych godzinach niż od 07:00</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                        Godz. rozpoczęcia
                      </label>
                      <input
                        type="time"
                        value={modalStartTime}
                        onChange={e => {
                          const newStart = e.target.value;
                          setModalStartTime(newStart);
                          if (newStart) {
                            setModalEndTime(calcEndTime(newStart, locationModal.hours));
                          }
                        }}
                        className="w-full bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 rounded-xl px-3 py-2 text-sm font-semibold text-neutral-900 dark:text-white outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                        Godz. zakończenia
                      </label>
                      <input
                        type="time"
                        value={modalEndTime}
                        onChange={e => setModalEndTime(e.target.value)}
                        className="w-full bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 rounded-xl px-3 py-2 text-sm font-semibold text-neutral-900 dark:text-white outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    {locationModal.hasCustomTime ? (
                      <button
                        type="button"
                        onClick={() => handleSaveTimeRange(true)}
                        className="px-3 py-2 text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-neutral-700 rounded-xl flex items-center gap-1.5 transition-colors"
                      >
                        <RotateCcw size={13} /> Resetuj (07:00)
                      </button>
                    ) : <span />}
                    <button
                      type="button"
                      onClick={() => handleSaveTimeRange(false)}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5"
                    >
                      <Save size={13} /> Zapisz godziny
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal for requesting a new project */}
      <AnimatePresence>
        {showProjectRequestModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs cursor-pointer select-none"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowProjectRequestModal(false);
            }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setShowProjectRequestModal(false);
            }}
          >
            <motion.div
              onClick={e => e.stopPropagation()}
              onMouseDown={e => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-3xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 cursor-default select-text"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400">
                    <FolderPlus size={22} />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-neutral-900 dark:text-white">
                      Prośba o utworzenie projektu
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Zgłoszenie trafi do administratora RCP do zatwierdzenia
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowProjectRequestModal(false)}
                  className="p-1.5 rounded-xl text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSubmitProjectRequest} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                    Nazwa projektu *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="np. Rozdzielnica SN - Katowice"
                    value={projectRequestForm.name}
                    onChange={e => setProjectRequestForm(prev => ({ ...prev, name: e.target.value }))}
                    className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-white outline-none focus:border-emerald-500"
                    autoFocus
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                      Kod projektu (opcjonalny)
                    </label>
                    <input
                      type="text"
                      placeholder="np. PRJ-2026-15"
                      value={projectRequestForm.code}
                      onChange={e => setProjectRequestForm(prev => ({ ...prev, code: e.target.value }))}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-xl px-3.5 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                      Klient (opcjonalny)
                    </label>
                    <input
                      type="text"
                      placeholder="np. Tauron"
                      value={projectRequestForm.client}
                      onChange={e => setProjectRequestForm(prev => ({ ...prev, client: e.target.value }))}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-xl px-3.5 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                    Opis / uwagi (opcjonalne)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Krótki opis czego dotyczy projekt..."
                    value={projectRequestForm.description}
                    onChange={e => setProjectRequestForm(prev => ({ ...prev, description: e.target.value }))}
                    className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-xl px-3.5 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-emerald-500 resize-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowProjectRequestModal(false)}
                    className="px-4 py-2 text-sm font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-xl transition-colors"
                  >
                    Anuluj
                  </button>
                  <button
                    type="submit"
                    disabled={submittingProjectRequest}
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold rounded-xl flex items-center gap-2 transition-colors"
                  >
                    <Send size={15} />
                    {submittingProjectRequest ? 'Wysyłanie...' : 'Wyślij prośbę'}
                  </button>
                </div>
              </form>

              {projectRequests.length > 0 && (
                <div className="border-t border-neutral-200 dark:border-neutral-700 pt-4 space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    Twoje ostatnie prośby
                  </p>
                  <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                    {projectRequests.slice(0, 8).map(req => (
                      <div
                        key={req.id}
                        className="p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-700 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-neutral-900 dark:text-white truncate">
                            {req.name} {req.code && <span className="text-xs font-normal text-neutral-400">({req.code})</span>}
                          </p>
                          {req.rejection_reason && (
                            <p className="text-xs text-red-500 mt-0.5">Powód: {req.rejection_reason}</p>
                          )}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                            req.status === 'zatwierdzony'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                              : req.status === 'odrzucony'
                                ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                                : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                          }`}
                        >
                          {req.status === 'oczekuje' ? 'Oczekuje' : req.status === 'zatwierdzony' ? 'Zatwierdzony' : 'Odrzucony'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default WorkEntriesPage;
