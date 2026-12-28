import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, X, Clock, Edit3, Plus, Trash2, Save } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import rcpApi from '../../api/rcpAxios';
import toast from 'react-hot-toast';

const DAYS_PL_LONG = ['Pon', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob', 'Nd'];
const monthNames = [
  'Styczeń','Luty','Marzec','Kwiecień','Maj','Czerwiec',
  'Lipiec','Sierpień','Wrzesień','Październik','Listopad','Grudzień'
];

const COLORS = [
  '#3b82f6','#2563eb','#60a5fa','#1d4ed8','#93c5fd','#1e40af',
  '#f59e0b','#d97706','#fbbf24','#b45309','#fcd34d','#78350f',
];

const specialModes = [
  { id: 'urlop', name: 'Urlop', color: '#10b981', mode: 'urlop' },
  { id: 'L4', name: 'L4 (Zwolnienie)', color: '#ef4444', mode: 'L4' },
  { id: 'opieka', name: 'Opieka', color: '#f59e0b', mode: 'opieka' },
];

const NoteInput = ({ value, onChange }) => {
  const [local, setLocal] = useState(value || '');
  
  // Sync if external value changes (e.g. form reset)
  useEffect(() => {
    if (value !== local) {
      setLocal(value || '');
    }
  }, [value]);

  const handleChange = (e) => {
    const newVal = e.target.value;
    setLocal(newVal);
    // Don't wait for blur, update parent, but use a debounce if parent re-render is heavy.
    // Actually, we'll just update parent on blur to avoid lag.
  };

  return (
    <textarea
      rows={2}
      placeholder="Opcjonalne uwagi do tego wpisu..."
      value={local}
      onChange={handleChange}
      onBlur={() => onChange(local)}
      className="w-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 resize-none"
    />
  );
};

const CalendarPage = () => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  
  const [projects, setProjects] = useState([]);
  
  // Modal state
  const [selectedDate, setSelectedDate] = useState(null); // String YYYY-MM-DD
  const [modalEntries, setModalEntries] = useState([]);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalSaving, setModalSaving] = useState(false);
  
  // New entry form in modal
  const [isAdding, setIsAdding] = useState(false);
  const [newEntryForm, setNewEntryForm] = useState({ type: 'project', id: '', hours: '', start_time: '07:00', note: '' });
  const [showCatDropdown, setShowCatDropdown] = useState(false);
  const [catSearch, setCatSearch] = useState('');

  const month = currentDate.getMonth() + 1;
  const year = currentDate.getFullYear();

  useEffect(() => {
    fetchData();
    fetchProjects();
  }, [month, year]);

  const fetchProjects = async () => {
    try {
      const res = await rcpApi.get('/projects');
      setProjects(res.data.filter(p => p.status === 'aktywny'));
    } catch (err) {
      console.error(err);
    }
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await rcpApi.get(`/calendar?month=${month}&year=${year}`);
      setData(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const prevMonth = () => {
    setCurrentDate(new Date(year, currentDate.getMonth() - 1, 1));
  };

  const nextMonth = () => {
    if (month === 12) setCurrentDate(new Date(year + 1, 0, 1));
    else setCurrentDate(new Date(year, month, 1));
  };

  // Build calendar grid
  const buildCalendar = () => {
    const firstDay = new Date(year, month - 1, 1).getDay();
    const daysInMonth = new Date(year, month, 0).getDate();
    const startOffset = firstDay === 0 ? 6 : firstDay - 1;
    const cells = [];
    
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    
    return cells;
  };

  const getDayData = (day) => {
    if (!day || !data) return null;
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return data.days.find(d => d.date === dateStr) || null;
  };

  const isHoliday = (day) => {
    if (!day || !data) return null;
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return data.holidays.find(h => h.date === dateStr) || null;
  };

  const isToday = (day) => {
    const now = new Date();
    return day && now.getDate() === day && now.getMonth() + 1 === month && now.getFullYear() === year;
  };

  const isWeekend = (colIndex) => colIndex >= 5;

  const cells = buildCalendar();
  const cardClasses = "bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-sm";

  const activeProjects = {};
  const activeSpecials = {};
  if (data?.days) {
    let colorIndex = 0;
    for (const day of data.days) {
      for (const entry of day.entries) {
        const isSpecial = entry.workMode && entry.workMode !== 'praca';
        if (isSpecial) {
          const special = specialModes.find(sm => sm.mode === entry.workMode);
          const name = special?.name || entry.workMode;
          const color = special?.color || '#8b5cf6';
          if (!activeSpecials[name]) {
            activeSpecials[name] = color;
          }
        } else {
          const name = entry.projectName;
          const color = entry.projectColor || COLORS[colorIndex++ % COLORS.length];
          if (!activeProjects[name]) {
            activeProjects[name] = color;
          }
        }
      }
    }
  }

  // MODAL ACTIONS
  const openDayModal = async (day) => {
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    setSelectedDate(dateStr);
    setIsAdding(false);
    setModalLoading(true);
    
    try {
      const res = await rcpApi.get(`/work-entries?startDate=${dateStr}&endDate=${dateStr}`);
      setModalEntries(res.data);
    } catch (err) {
      toast.error('Błąd pobierania wpisów dla tego dnia');
    } finally {
      setModalLoading(false);
    }
  };

  const closeDayModal = () => {
    setSelectedDate(null);
    setModalEntries([]);
    if (modalSaving) fetchData(); // refresh calendar if we saved anything
  };

  const deleteModalEntry = async (id) => {
    try {
      setModalSaving(true);
      await rcpApi.delete(`/work-entries/${id}`);
      setModalEntries(prev => prev.filter(e => e.id !== id));
      toast.success('Usunięto wpis');
      fetchData(); // background refresh
    } catch (err) {
      toast.error('Błąd usuwania wpisu');
    } finally {
      setModalSaving(false);
    }
  };

  const updateModalEntryHours = async (id, newHours) => {
    if (!newHours || isNaN(newHours)) return;
    try {
      setModalSaving(true);
      await rcpApi.put(`/work-entries/${id}`, { hours: newHours });
      setModalEntries(prev => prev.map(e => e.id === id ? { ...e, hours: newHours } : e));
      toast.success('Zaktualizowano godziny');
      fetchData(); // background refresh
    } catch (err) {
      toast.error('Błąd aktualizacji');
    } finally {
      setModalSaving(false);
    }
  };

  const saveNewModalEntry = async () => {
    if (!newEntryForm.id || !newEntryForm.hours) {
      return toast.error('Wypełnij wszystkie pola');
    }
    
    try {
      setModalSaving(true);
      let payload = {
        date: selectedDate,
        hours: newEntryForm.hours,
        start_time: newEntryForm.start_time || '07:00',
        note: newEntryForm.note || null,
      };
      
      if (newEntryForm.type === 'project') {
        payload.project_id = newEntryForm.id;
        payload.work_mode = 'praca';
      } else {
        payload.work_mode = newEntryForm.id;
      }
      
      const res = await rcpApi.post('/work-entries', payload);
      setModalEntries(prev => [...prev, res.data]);
      toast.success('Dodano wpis');
      setNewEntryForm({ type: 'project', id: '', hours: '', start_time: '07:00', note: '' });
      setIsAdding(false);
      fetchData();
      closeDayModal();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd dodawania wpisu');
    } finally {
      setModalSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">Kalendarz</h1>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm mt-0.5">Zarządzaj godzinami w widoku miesięcznym</p>
        </div>
      </div>

      {/* Month nav */}
      <div className={`${cardClasses} p-3 flex items-center justify-between`}>
        <button onClick={prevMonth} className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors">
          <ChevronLeft size={20} />
        </button>
        <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{monthNames[month - 1]} {year}</h2>
        <button onClick={nextMonth} className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors">
          <ChevronRight size={20} />
        </button>
      </div>

      {/* Legend */}
      {(Object.keys(activeProjects).length > 0 || Object.keys(activeSpecials).length > 0) && (
        <div className={`${cardClasses} p-3 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4`}>
          <div className="flex flex-wrap gap-3">
            {Object.entries(activeProjects).map(([name, color]) => (
              <div key={name} className="flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-300">
                <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: color }} />
                <span className="truncate max-w-[140px]">{name}</span>
              </div>
            ))}
          </div>
          
          <div className="flex flex-wrap gap-3">
            {Object.entries(activeSpecials).map(([name, color]) => (
              <div key={name} className="flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-300">
                <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: color }} />
                <span className="truncate max-w-[140px]">{name}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Calendar grid */}
      <div className={`${cardClasses} p-4`}>
        {/* Day headers */}
        <div className="grid grid-cols-7 mb-2">
          {DAYS_PL_LONG.map((d, i) => (
            <div key={d} className={`text-center text-xs font-semibold uppercase tracking-wider py-2 ${
              i >= 5 ? 'text-neutral-400' : 'text-blue-600 dark:text-blue-400'
            }`}>
              {d}
            </div>
          ))}
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <div className="grid grid-cols-7 gap-1">
            {cells.map((day, idx) => {
              const colIndex = idx % 7;
              const dayData = getDayData(day);
              const holiday = isHoliday(day);
              const today = isToday(day);
              const weekend = isWeekend(colIndex);

              return (
                <motion.div
                  key={idx}
                  whileHover={day ? { scale: 1.02 } : {}}
                  onClick={() => day && openDayModal(day)}
                  className={`min-h-[80px] rounded-xl p-1.5 transition-all duration-100 border ${
                    day ? 'cursor-pointer hover:border-blue-300 dark:hover:border-blue-700' : ''
                  } ${
                    today ? 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800' : 
                    holiday ? 'bg-red-50 dark:bg-red-900/10 border-red-100 dark:border-red-900/50' :
                    day && !weekend ? 'bg-white dark:bg-neutral-800 border-neutral-100 dark:border-neutral-700/50' : 
                    day && weekend ? 'bg-neutral-50 dark:bg-neutral-800/50 border-neutral-100 dark:border-neutral-700/50' :
                    'bg-transparent border-transparent'
                  }`}
                >
                  {day && (
                    <>
                      <div className="flex items-center justify-between mb-1">
                        <span className={`text-xs font-bold ${
                          today ? 'text-blue-600 dark:text-blue-400' : weekend ? 'text-neutral-400' : 'text-neutral-700 dark:text-neutral-300'
                        }`}>
                          {day}
                        </span>
                        {dayData && dayData.totalHours > 0 && (
                          <span className="text-xs font-bold text-blue-600 dark:text-blue-400">{dayData.totalHours}h</span>
                        )}
                      </div>
                      
                      {holiday && (
                        <div className="text-[9px] text-red-500 dark:text-red-400 truncate mb-1 leading-tight">{holiday.name}</div>
                      )}
                      
                      {dayData && (
                        <div className="space-y-0.5 mt-1">
                          {dayData.entries.slice(0, 3).map((entry, i) => {
                            const isSpecial = entry.workMode && entry.workMode !== 'praca';
                            const special = isSpecial ? specialModes.find(sm => sm.mode === entry.workMode) : null;
                            const name = isSpecial ? (special?.name || entry.workMode) : entry.projectName.split(' ')[0];
                            const color = isSpecial ? (special?.color || '#8b5cf6') : (entry.projectColor || COLORS[i % COLORS.length]);
                            
                            return (
                              <div
                                key={i}
                                className="text-[9px] rounded px-1 py-0.5 truncate"
                                style={{
                                  background: `${color}20`,
                                  color: document.documentElement.classList.contains('dark') ? color : '#1e293b',
                                  borderLeft: `2px solid ${color}`,
                                }}
                              >
                                {name} · {entry.hours}h
                              </div>
                            );
                          })}
                          {dayData.entries.length > 3 && (
                            <div className="text-[9px] text-neutral-500 pl-1">+{dayData.entries.length - 3} więcej</div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* Day detail modal - REDESIGNED */}
      <AnimatePresence>
        {selectedDate && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            onClick={closeDayModal}
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-white dark:bg-neutral-800 rounded-2xl shadow-xl overflow-hidden border border-neutral-200 dark:border-neutral-700 flex flex-col max-h-[90vh]"
            >
              {/* Modal Header */}
              <div className="p-5 border-b border-neutral-100 dark:border-neutral-700 flex items-start justify-between bg-neutral-50 dark:bg-neutral-800/80">
                <div>
                  <h3 className="text-lg font-bold text-neutral-900 dark:text-white flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                    <span>{selectedDate.split('-')[2]} {monthNames[parseInt(selectedDate.split('-')[1]) - 1]} {selectedDate.split('-')[0]}</span>
                    {data?.holidays?.find(h => h.date === selectedDate) && (
                      <span className="px-2 py-0.5 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 text-xs font-black rounded-md tracking-wider">
                        ŚWIĘTO: {data.holidays.find(h => h.date === selectedDate).name}
                      </span>
                    )}
                  </h3>
                  <p className="text-blue-600 dark:text-blue-400 text-sm flex items-center gap-1 font-medium mt-0.5">
                    <Clock size={14} />
                    Łącznie: {modalEntries.reduce((sum, e) => sum + parseFloat(e.hours || 0), 0)}h
                  </p>
                </div>
                <button onClick={closeDayModal} className="p-2 text-neutral-400 hover:text-neutral-700 dark:hover:text-white rounded-lg hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors">
                  <X size={20} />
                </button>
              </div>
              
              {/* Modal Body */}
              <div className="p-5 overflow-y-auto">
                {modalLoading ? (
                  <div className="flex items-center justify-center py-10">
                    <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                  </div>
                ) : (
                  <div className="space-y-4">
                    
                    {/* Existing Entries List */}
                    {modalEntries.length > 0 ? (
                      <div className="space-y-2">
                        {modalEntries.map((entry) => {
                          const isSpecial = entry.work_mode !== 'praca';
                          let name = '';
                          let color = '#3b82f6';
                          
                          if (isSpecial) {
                            const sm = specialModes.find(s => s.mode === entry.work_mode);
                            name = sm ? sm.name : entry.work_mode;
                            color = sm ? sm.color : '#8b5cf6';
                          } else {
                            const proj = projects.find(p => p.id === entry.project_id);
                            name = proj ? proj.name : 'Nieznany projekt';
                            color = proj ? proj.color : '#3b82f6';
                          }

                          return (
                            <div key={entry.id} className="flex items-center gap-3 p-3 rounded-xl border border-neutral-100 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/50">
                              <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: color }} />
                              <span className="flex-1 text-sm font-medium text-neutral-700 dark:text-neutral-200">{name}</span>
                              
                              <input 
                                type="number" 
                                min="0" step="0.5" max="24"
                                defaultValue={entry.hours}
                                onBlur={(e) => {
                                  if (e.target.value !== String(entry.hours)) {
                                    updateModalEntryHours(entry.id, e.target.value);
                                  }
                                }}
                                className="w-16 px-2 py-1 text-center text-sm border border-neutral-300 dark:border-neutral-600 rounded bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white outline-none focus:border-blue-500"
                              />
                              <span className="text-sm font-bold text-neutral-500">h</span>
                              
                              <button onClick={() => deleteModalEntry(entry.id)} className="p-1.5 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded transition-colors ml-2">
                                <Trash2 size={16} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-center py-6 text-neutral-500 dark:text-neutral-400 text-sm">
                        Brak wpisów w tym dniu.
                      </div>
                    )}
                    
                    {/* Add New Entry Form */}
                    <div className="pt-4 border-t border-neutral-200 dark:border-neutral-700">
                      {!isAdding ? (
                        <button
                          onClick={() => setIsAdding(true)}
                          className="w-full py-2.5 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-600 hover:border-blue-500 dark:hover:border-blue-500 text-neutral-600 dark:text-neutral-400 hover:text-blue-600 dark:hover:text-blue-400 font-medium text-sm flex items-center justify-center gap-2 transition-colors"
                        >
                          <Plus size={16} />
                          Dodaj nowy wpis na ten dzień
                        </button>
                      ) : (
                        <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-900/10 space-y-3">
                          <div>
                            <label className="block text-xs font-medium text-neutral-500 mb-1">Kategoria</label>
                            <div className="relative">
                              <button 
                                onClick={() => setShowCatDropdown(!showCatDropdown)}
                                className="w-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 text-left flex justify-between items-center"
                              >
                                <span>
                                  {newEntryForm.id ? 
                                    (newEntryForm.type === 'project' ? projects.find(p => p.id == newEntryForm.id)?.name : specialModes.find(s => s.mode == newEntryForm.id)?.name) 
                                    : 'Wybierz projekt/nieobecność...'}
                                </span>
                              </button>
                              
                              {showCatDropdown && (
                                <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg shadow-xl z-50 overflow-hidden">
                                  <div className="p-2 border-b border-neutral-100 dark:border-neutral-700">
                                    <input 
                                      type="text" placeholder="Szukaj..." autoFocus
                                      value={catSearch} onChange={e => setCatSearch(e.target.value)}
                                      className="w-full bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded px-2 py-1.5 text-sm outline-none"
                                    />
                                  </div>
                                  <div className="max-h-48 overflow-y-auto p-1">
                                    {projects.filter(p => p.name.toLowerCase().includes(catSearch.toLowerCase()) || (p.code && p.code.toLowerCase().includes(catSearch.toLowerCase()))).length > 0 && (
                                      <div className="px-2 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-widest">Projekty</div>
                                    )}
                                    {projects.filter(p => p.name.toLowerCase().includes(catSearch.toLowerCase()) || (p.code && p.code.toLowerCase().includes(catSearch.toLowerCase()))).map(p => (
                                      <div key={p.id} onClick={() => { setNewEntryForm(prev => ({...prev, type: 'project', id: p.id})); setShowCatDropdown(false); }} className="px-3 py-1.5 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded cursor-pointer text-sm flex items-center gap-2">
                                        <div className="w-2 h-2 rounded-full flex-shrink-0" style={{background: p.color || '#3b82f6'}} /> {p.name}
                                      </div>
                                    ))}
                                    {specialModes.filter(sm => sm.name.toLowerCase().includes(catSearch.toLowerCase())).length > 0 && (
                                      <div className="px-2 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-widest mt-1">Nieobecności</div>
                                    )}
                                    {specialModes.filter(sm => sm.name.toLowerCase().includes(catSearch.toLowerCase())).map(sm => (
                                      <div key={sm.mode} onClick={() => { setNewEntryForm(prev => ({...prev, type: 'special', id: sm.mode})); setShowCatDropdown(false); }} className="px-3 py-1.5 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded cursor-pointer text-sm flex items-center gap-2">
                                        <div className="w-2 h-2 rounded-full flex-shrink-0" style={{background: sm.color}} /> {sm.name}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-neutral-500 mb-1">Godziny</label>
                            <input 
                              type="number" min="0" step="0.5" max="24" placeholder="np. 8"
                              value={newEntryForm.hours}
                              onChange={e => setNewEntryForm(prev => ({ ...prev, hours: e.target.value }))}
                              className="w-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-neutral-500 mb-1">Godzina rozpoczęcia (zakres w raporcie)</label>
                            <input 
                              type="time"
                              value={newEntryForm.start_time}
                              onChange={e => setNewEntryForm(prev => ({ ...prev, start_time: e.target.value }))}
                              className="w-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-neutral-500 mb-1">Informacje / Uwagi</label>
                            <NoteInput 
                              value={newEntryForm.note}
                              onChange={(val) => setNewEntryForm(prev => ({ ...prev, note: val }))}
                            />
                          </div>
          
                          <div className="flex justify-end gap-2 pt-2">
                            <button onClick={() => setIsAdding(false)} className="px-3 py-1.5 text-sm font-medium text-neutral-600 hover:bg-neutral-200 dark:text-neutral-300 dark:hover:bg-neutral-700 rounded-lg transition-colors">
                              Anuluj
                            </button>
                            <button onClick={saveNewModalEntry} disabled={modalSaving} className="px-3 py-1.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors flex items-center gap-2">
                              {modalSaving ? <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Save size={14}/>}
                              Zapisz wpis
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                    
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default CalendarPage;
