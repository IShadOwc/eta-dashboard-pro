import React, { useState, useEffect } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import listPlugin from '@fullcalendar/list';
import axiosInstance from '../api/axios';
import rcpApi from '../api/rcpAxios';
import { useNavigate } from 'react-router-dom';
import plLocale from '@fullcalendar/core/locales/pl';
import useAuthStore from '../store/authStore';
import CalendarEventModal from '../components/CalendarEventModal';

const GlobalCalendarPage = () => {
  const [events, setEvents] = useState([]);
  const [holidayDates, setHolidayDates] = useState(new Set());
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const now = new Date();
    return { month: now.getMonth() + 1, year: now.getFullYear() };
  });
  const [users, setUsers] = useState([]);
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedDateEvents, setSelectedDateEvents] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isAdminOrBoard = user?.is_admin || user?.role === 'Zarząd';

  // Filters
  const [filters, setFilters] = useState({
    orders: true,
    deliveries: true,
    issues: true,
    rcp: true,
    rcpAllUsers: true,
    rcpHolidays: true,
    gantt: true,
    ganttPhases: true,
    myTasksOnly: false,
    customEvents: true
  });

  useEffect(() => {
    // Fetch users for the select list
    axiosInstance.get('/users').then(res => setUsers(res.data)).catch(console.error);
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const allEvents = [];
      
      // Fetch Orders
      if (filters.orders) {
        try {
          const res = await axiosInstance.get('/orders');
          const orders = res.data.map(o => ({
            id: `order-${o.id}`,
            title: `Zamówienie: ${o.name}`,
            start: o.order_date || o.createdAt,
            backgroundColor: '#3b82f6', // blue
            borderColor: '#2563eb',
            extendedProps: { 
              type: 'order', 
              originalId: o.id, 
              status: o.status,
              details: [
                { label: 'Klient', value: o.client?.name || o.client?.company_name },
                { label: 'Status', value: o.status },
                { label: 'Utworzono', value: new Date(o.createdAt).toLocaleDateString('pl-PL') }
              ].filter(d => d.value)
            }
          }));
          allEvents.push(...orders.filter(o => o.start));
        } catch(e) { console.error('Orders fetch err:', e); }
      }

      // Fetch Deliveries
      if (filters.deliveries) {
        try {
          const res = await axiosInstance.get('/deliveries');
          const deliveries = res.data.map(d => ({
            id: `del-${d.id}`,
            title: `Dostawa: ${d.supplier_name || 'Nieznany'}`,
            start: d.expected_date || d.createdAt,
            backgroundColor: '#10b981', // green
            borderColor: '#059669',
            extendedProps: { 
              type: 'delivery', 
              originalId: d.id, 
              status: d.status,
              details: [
                { label: 'Dostawca', value: d.supplier_name },
                { label: 'Status', value: d.status },
                { label: 'Oczekiwana data', value: d.expected_date ? new Date(d.expected_date).toLocaleDateString('pl-PL') : null }
              ].filter(d => d.value)
            }
          }));
          allEvents.push(...deliveries.filter(d => d.start));
        } catch(e) { console.error('Deliveries fetch err:', e); }
      }

      // Fetch Issues
      if (filters.issues) {
        try {
          const res = await axiosInstance.get('/issues');
          let issues = res.data;
          
          if (filters.myTasksOnly && user) {
            issues = issues.filter(i => {
              const uName = user.username;
              const fName = user.full_name;
              return (uName && i.reported_by === uName) || 
                     (fName && i.reported_by === fName) || 
                     String(i.assigned_to_id) === String(user.id) || 
                     (uName && i.assigned_to && i.assigned_to.includes(uName)) || 
                     (fName && i.assigned_to && i.assigned_to.includes(fName));
            });
          }

          const issueEvents = issues.map(i => {
            const issueName = i.issue_number || i.id;
            const clientName = i.client ? (i.client.company_name || i.client.name) : '';
            return {
              id: `issue-${i.id}`,
              title: `Usterka: ${issueName}${clientName ? ` (${clientName})` : ''}`,
              start: i.planned_visit_date || i.createdAt,
              backgroundColor: '#ef4444', // red
              borderColor: '#dc2626',
              extendedProps: { 
                type: 'issue', 
                originalId: i.id, 
                status: i.status,
                details: [
                  { label: 'Status', value: i.status },
                  { label: 'Priorytet', value: i.priority },
                  { label: 'Zgłaszający', value: i.reported_by },
                  { label: 'Produkt', value: i.product?.name },
                  { label: 'Opis', value: i.description }
                ].filter(d => d.value)
              }
            };
          });
          allEvents.push(...issues.filter(i => i.start));
        } catch(e) { console.error('Issues fetch err:', e); }
      }

      // Fetch Gantt Tasks
      if (filters.gantt) {
        try {
          const res = await axiosInstance.get('/gantt/all-tasks');
          let tasksFiltered = res.data;
          
          if (!filters.ganttPhases) {
            tasksFiltered = tasksFiltered.filter(t => t.type !== 'project');
          }
          
          if (filters.myTasksOnly && user) {
            tasksFiltered = tasksFiltered.filter(t => {
              const assigned = t.assigned_to || '';
              const hasName = user.full_name && assigned.includes(user.full_name);
              const hasUser = user.username && assigned.includes(user.username);
              const roleIds = [
                t.author_id, t.reviewer_id, t.approver_id, t.pm_id,
                t.validator_id, t.designer_id, t.verificator_id, t.rqm_id,
                t.implementer_id, t.tester_id, t.cm_id
              ];
              return hasName || hasUser || roleIds.includes(user.id);
            });
          }

          const tasks = tasksFiltered.map(t => {
            const startDate = new Date(t.start_date || t.createdAt);
            let endDate = new Date(startDate);
            
            // Dodajemy czas trwania, żeby FullCalendar rozciągnął wydarzenie na wiele dni
            if (t.duration) {
              endDate.setDate(startDate.getDate() + parseInt(t.duration));
            } else {
              endDate.setDate(startDate.getDate() + 1); // minimalnie 1 dzień
            }

            let bgColor = '#f59e0b'; // domyślny task - amber
            let borderColor = '#d97706';
            if (t.type === 'project') {
              bgColor = '#b45309'; // ciemniejszy dla grupy/projektu
              borderColor = '#92400e';
            } else if (t.type === 'milestone') {
              bgColor = '#10b981'; // zielony dla kamieni milowych
              borderColor = '#059669';
            }

            return {
              id: `gantt-${t.id}`,
              title: `${t.type === 'project' ? 'Faza: ' : 'Zadanie: '}${t.text}`,
              start: startDate.toISOString().split('T')[0], // YYYY-MM-DD
              end: endDate.toISOString().split('T')[0],     // YYYY-MM-DD
              backgroundColor: bgColor,
              borderColor: borderColor,
              extendedProps: { 
                type: 'gantt', 
                originalId: t.id, 
                projectId: t.project_id,
                status: t.task_status,
                details: [
                  { label: 'Status', value: t.task_status },
                  { label: 'Przypisano do', value: t.assigned_to },
                  { label: 'Czas trwania', value: `${t.duration} dni` },
                  { label: 'Postęp', value: `${Math.round((t.progress || 0) * 100)}%` },
                  { label: 'Uwagi', value: t.status_note }
                ].filter(d => d.value)
              }
            };
          });
          allEvents.push(...tasks.filter(t => t.start));
        } catch(e) { console.error('Gantt fetch err:', e); }
      }

      // Fetch Custom Calendar Events
      // Fetch Custom Calendar Events
      if (filters.customEvents) {
        try {
          const res = await axiosInstance.get('/calendar');
          const customEvents = res.data.map(ev => ({
            id: `custom-${ev.id}`,
            title: ev.title,
            start: ev.start_time,
            end: ev.end_time || null,
            backgroundColor: ev.is_private ? '#4b5563' : '#0891b2', // Gray for private, Cyan for public
            borderColor: ev.is_private ? '#374151' : '#0e7490',
            extendedProps: {
              type: 'custom',
              originalId: ev.id,
              rawEvent: ev,
              details: [
                { label: 'Autor', value: ev.author?.full_name || ev.author?.username },
                { label: 'Opis', value: ev.description },
                { label: 'Prywatne', value: ev.is_private ? 'Tak' : 'Nie' },
                ev.reminder_minutes > 0 && { label: 'Przypomnienie', value: `${ev.reminder_minutes} min przed` },
                !ev.is_private && { label: 'Uczestnicy', value: ev.recipients?.map(r => r.user?.full_name || r.user?.username).join(', ') }
              ].filter(Boolean)
            }
          }));
          allEvents.push(...customEvents);
        } catch (e) { console.error('Custom Events err:', e); }
      }

      // Helper do rozpoznawania nieobecności (urlop, l4, opieka)
      const getAbsenceInfo = (workMode) => {
        if (!workMode) return null;
        const wm = String(workMode).toLowerCase().trim();
        if (wm === 'urlop' || wm.startsWith('urlop')) {
          return { label: 'Urlop', color: '#10b981', borderColor: '#059669' };
        }
        if (wm === 'l4' || wm.includes('l4') || wm.includes('zwolnien') || wm.includes('chorob')) {
          return { label: 'L4 (Zwolnienie)', color: '#ef4444', borderColor: '#dc2626' };
        }
        if (wm === 'opieka' || wm.includes('opiek')) {
          return { label: 'Opieka', color: '#f59e0b', borderColor: '#d97706' };
        }
        return null;
      };

      // Fetch RCP - TYLKO Urlop, L4, Opieka (brak standardowych godzin pracy)
      if (filters.rcp) {
        try {
          const { month, year } = visibleMonth;
          const userIdParam = filters.rcpAllUsers ? '&userId=all' : '';
          const res = await rcpApi.get(`/calendar?month=${month}&year=${year}${userIdParam}`);
          const rcpEvents = [];
          
          if (res.data && res.data.days) {
            res.data.days.forEach(day => {
              day.entries.forEach(entry => {
                const absence = getAbsenceInfo(entry.workMode);
                if (absence) {
                  const userNameStr = entry.userName ? `${entry.userName} – ` : '';
                  rcpEvents.push({
                    id: `rcp-${entry.id}`,
                    title: `${userNameStr}${absence.label}`,
                    start: day.date,
                    allDay: true,
                    backgroundColor: absence.color,
                    borderColor: absence.borderColor,
                    extendedProps: { 
                      type: 'rcp', 
                      date: day.date, 
                      userId: entry.userId,
                      details: [
                        entry.userName ? { label: 'Pracownik', value: entry.userName } : null,
                        { label: 'Rodzaj nieobecności', value: absence.label },
                        { label: 'Data', value: day.date },
                        entry.hours ? { label: 'Wymiar', value: `${entry.hours} godz.` } : null,
                        entry.note ? { label: 'Uwagi', value: entry.note } : null
                      ].filter(d => d && d.value)
                    }
                  });
                }
              });
            });
          }
          allEvents.push(...rcpEvents);
        } catch(e) { 
          if (e?.response?.status !== 401) {
            console.error('RCP fetch err:', e);
          }
        }
      }

      // Fetch RCP Holidays (Święta i Dni Wolne)
      const nextHolidayDates = new Set();
      if (filters.rcpHolidays) {
        try {
          const res = await rcpApi.get('/holidays');
          const holidaysList = Array.isArray(res.data) ? res.data : [];
          const holidayEvents = holidaysList
            .filter(h => h && h.date)
            .map(h => {
              nextHolidayDates.add(h.date);
              return {
                id: `rcp-holiday-${h.id || h.date}`,
                title: `Dzień wolny: ${h.name}`,
                start: h.date,
                allDay: true,
                backgroundColor: '#e11d48', // rose-600
                borderColor: '#be123c', // rose-700
                extendedProps: {
                  type: 'rcp-holiday',
                  date: h.date,
                  holidayName: h.name,
                  details: [
                    { label: 'Nazwa', value: h.name },
                    { label: 'Data', value: h.date },
                    { label: 'Źródło', value: 'RCP – Święta i Dni Wolne' }
                  ]
                }
              };
            });
          allEvents.push(...holidayEvents);
        } catch (e) {
          if (e?.response?.status !== 401) {
            console.error('RCP holidays fetch err:', e);
          }
        }
      }
      setHolidayDates(nextHolidayDates);

      setEvents(allEvents);
    } catch (error) {
      console.error('Error fetching calendar data', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [filters, visibleMonth]);

  const handleEventClick = (info) => {
    if (info.jsEvent) info.jsEvent.preventDefault();
    const { type, projectId, rawEvent } = info.event.extendedProps;
    if (type === 'order') navigate(`/orders`);
    if (type === 'delivery') navigate(`/components`);
    if (type === 'issue') navigate(`/issues`);
    if (type === 'rcp') navigate(`/rcp`);
    if (type === 'rcp-holiday') navigate(`/rcp/calendar`);
    if (type === 'gantt') navigate('/gantt', { state: { projectId } });
    if (type === 'custom') {
      setEditingEvent(rawEvent);
      setIsEventModalOpen(true);
    }
  };

  const handleDateClick = (info) => {
    // Info can be from dateClick (info.dateStr) or navLinkDayClick (info as Date)
    const clickedDateStr = typeof info === 'string' ? info : (info.dateStr || new Date(info.getTime() - (info.getTimezoneOffset() * 60000)).toISOString().split('T')[0]);
    const clickedDate = new Date(clickedDateStr);
    
    const dayEvents = events.filter(e => {
      if (!e.start) return false;
      const startD = new Date(e.start);
      if (isNaN(startD.getTime())) return false;
      
      const startStr = `${startD.getFullYear()}-${String(startD.getMonth() + 1).padStart(2, '0')}-${String(startD.getDate()).padStart(2, '0')}`;
      
      if (e.end) {
        const endD = new Date(e.end);
        if (!isNaN(endD.getTime())) {
          return clickedDate >= new Date(startStr) && clickedDate < endD;
        }
      }
      
      return startStr === clickedDateStr;
    });

    setSelectedDateEvents({
      dateStr: clickedDateStr,
      events: dayEvents
    });
    setIsModalOpen(true);
  };

  const toggleFilter = (key) => setFilters(prev => ({ ...prev, [key]: !prev[key] }));

  return (
    <div className="p-6 bg-neutral-50 dark:bg-neutral-900 min-h-screen">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">Zintegrowany Kalendarz</h1>
          <p className="text-neutral-500 dark:text-neutral-400">Podgląd zdarzeń ze wszystkich modułów</p>
        </div>
        <button 
          onClick={() => {
            setEditingEvent(null);
            setSelectedDateEvents({ dateStr: new Date().toISOString().split('T')[0], events: [] });
            setIsEventModalOpen(true);
          }}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg shadow-sm font-medium transition-colors"
        >
          Dodaj Wydarzenie
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <div className="lg:col-span-1 space-y-4">
          <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl shadow-sm border border-neutral-200 dark:border-neutral-700">
            <h2 className="font-semibold text-neutral-900 dark:text-white mb-4">Filtry Modułów</h2>
            
            <div className="space-y-3">
              <label className="flex items-center space-x-3 cursor-pointer p-2 mb-2 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg shadow-sm">
                <input type="checkbox" checked={filters.myTasksOnly} onChange={() => toggleFilter('myTasksOnly')} className="w-5 h-5 text-blue-600 rounded" />
                <span className="font-bold text-blue-900 dark:text-blue-100 flex-1">Tylko przypisane do mnie</span>
              </label>

              <label className="flex items-center space-x-3 cursor-pointer p-2 hover:bg-neutral-50 dark:hover:bg-neutral-700 rounded-lg">
                <input type="checkbox" checked={filters.customEvents} onChange={() => toggleFilter('customEvents')} className="w-4 h-4 text-cyan-600 rounded" />
                <div className="w-3 h-3 rounded-full bg-cyan-500"></div>
                <span className="text-neutral-700 dark:text-neutral-300 flex-1">Moje Wydarzenia</span>
              </label>

              <label className="flex items-center space-x-3 cursor-pointer p-2 hover:bg-neutral-50 dark:hover:bg-neutral-700 rounded-lg">
                <input type="checkbox" checked={filters.orders} onChange={() => toggleFilter('orders')} className="w-4 h-4 text-blue-600 rounded" />
                <div className="w-3 h-3 rounded-full bg-blue-500"></div>
                <span className="text-neutral-700 dark:text-neutral-300 flex-1">Zamówienia</span>
              </label>
              
              <label className="flex items-center space-x-3 cursor-pointer p-2 hover:bg-neutral-50 dark:hover:bg-neutral-700 rounded-lg">
                <input type="checkbox" checked={filters.deliveries} onChange={() => toggleFilter('deliveries')} className="w-4 h-4 text-green-600 rounded" />
                <div className="w-3 h-3 rounded-full bg-green-500"></div>
                <span className="text-neutral-700 dark:text-neutral-300 flex-1">Dostawy</span>
              </label>

              <label className="flex items-center space-x-3 cursor-pointer p-2 hover:bg-neutral-50 dark:hover:bg-neutral-700 rounded-lg">
                <input type="checkbox" checked={filters.issues} onChange={() => toggleFilter('issues')} className="w-4 h-4 text-red-600 rounded" />
                <div className="w-3 h-3 rounded-full bg-red-500"></div>
                <span className="text-neutral-700 dark:text-neutral-300 flex-1">Zgłoszenia</span>
              </label>

              <label className="flex items-center space-x-3 cursor-pointer p-2 hover:bg-neutral-50 dark:hover:bg-neutral-700 rounded-lg">
                <input type="checkbox" checked={filters.gantt} onChange={() => toggleFilter('gantt')} className="w-4 h-4 text-amber-600 rounded" />
                <div className="w-3 h-3 rounded-full bg-amber-500"></div>
                <span className="text-neutral-700 dark:text-neutral-300 flex-1">Zadania (Gantt)</span>
              </label>

              {filters.gantt && (
                <label className="flex items-center space-x-3 cursor-pointer p-2 hover:bg-neutral-50 dark:hover:bg-neutral-700 rounded-lg ml-6 border-l-2 border-neutral-200 dark:border-neutral-700 pl-4">
                  <input type="checkbox" checked={filters.ganttPhases} onChange={() => toggleFilter('ganttPhases')} className="w-4 h-4 text-amber-800 rounded" />
                  <span className="text-sm text-neutral-600 dark:text-neutral-400 flex-1">Pokaż Główne Fazy/Projekty</span>
                </label>
              )}

              <label className="flex items-center space-x-3 cursor-pointer p-2 hover:bg-neutral-50 dark:hover:bg-neutral-700 rounded-lg">
                <input type="checkbox" checked={filters.rcp} onChange={() => toggleFilter('rcp')} className="w-4 h-4 text-emerald-600 rounded" />
                <div className="w-3 h-3 rounded-full bg-emerald-500"></div>
                <span className="text-neutral-700 dark:text-neutral-300 flex-1">Nieobecności RCP (Urlop, L4, Opieka)</span>
              </label>

              <label className="flex items-center space-x-3 cursor-pointer p-2 hover:bg-neutral-50 dark:hover:bg-neutral-700 rounded-lg ml-6 border-l-2 border-neutral-200 dark:border-neutral-700 pl-4">
                <input type="checkbox" checked={filters.rcpAllUsers} onChange={() => toggleFilter('rcpAllUsers')} disabled={!filters.rcp} className="w-4 h-4 text-emerald-600 rounded disabled:opacity-50" />
                <span className={`text-sm flex-1 ${filters.rcp ? 'text-neutral-600 dark:text-neutral-400' : 'text-neutral-400 dark:text-neutral-600'}`}>
                  Pokaż dla wszystkich pracowników
                </span>
              </label>

              <label className="flex items-center space-x-3 cursor-pointer p-2 hover:bg-neutral-50 dark:hover:bg-neutral-700 rounded-lg">
                <input type="checkbox" checked={filters.rcpHolidays} onChange={() => toggleFilter('rcpHolidays')} className="w-4 h-4 text-rose-600 rounded" />
                <div className="w-3 h-3 rounded-full bg-rose-600"></div>
                <span className="text-neutral-700 dark:text-neutral-300 flex-1">Święta i Dni Wolne (RCP)</span>
              </label>
            </div>
          </div>
        </div>

        <div className="lg:col-span-3">
          <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl shadow-sm border border-neutral-200 dark:border-neutral-700">
            {loading && events.length === 0 ? (
              <div className="flex justify-center items-center h-[600px]">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
              </div>
            ) : (
              <FullCalendar
                plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin, listPlugin]}
                initialView="dayGridMonth"
                locale={plLocale}
                events={events}
                dayMaxEvents={false}
                navLinks={true} 
                navLinkDayClick={(date, jsEvent) => {
                  jsEvent.preventDefault();
                  handleDateClick(date);
                }}
                datesSet={(dateInfo) => {
                  const midTime = (dateInfo.start.getTime() + dateInfo.end.getTime()) / 2;
                  const midDate = new Date(midTime);
                  const m = midDate.getMonth() + 1;
                  const y = midDate.getFullYear();
                  setVisibleMonth(prev => (prev.month === m && prev.year === y ? prev : { month: m, year: y }));
                }}
                dayCellClassNames={(arg) => {
                  const y = arg.date.getFullYear();
                  const m = String(arg.date.getMonth() + 1).padStart(2, '0');
                  const d = String(arg.date.getDate()).padStart(2, '0');
                  const dateStr = `${y}-${m}-${d}`;
                  return holidayDates.has(dateStr) ? 'bg-rose-50/70 dark:bg-rose-950/20' : '';
                }}
                headerToolbar={{
                  left: 'prev,next today',
                  center: 'title',
                  right: 'dayGridMonth,timeGridWeek,listMonth'
                }}
                height={700}
                eventClick={handleEventClick}
                dateClick={handleDateClick}
                eventClassNames="cursor-pointer"
              />
            )}
          </div>
        </div>
      </div>

      {/* Modal na szczegóły dnia */}
      {isModalOpen && selectedDateEvents && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm transition-opacity">
          <div className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-700 flex justify-between items-center bg-neutral-50 dark:bg-neutral-800/80">
              <div>
                <h3 className="font-bold text-xl text-neutral-900 dark:text-white">
                  Informacje dnia
                </h3>
                <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
                  {new Date(selectedDateEvents.dateStr).toLocaleDateString('pl-PL', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                </p>
              </div>
              <button 
                onClick={() => setIsModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 text-3xl font-light p-2 transition-colors"
              >
                &times;
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto flex-1 space-y-4 bg-neutral-50/50 dark:bg-neutral-900/20">
              {selectedDateEvents.events.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 opacity-60">
                  <span className="text-4xl mb-3">📅</span>
                  <p className="text-neutral-500 dark:text-neutral-400 text-center">Brak wydarzeń zaplanowanych na ten dzień.</p>
                </div>
              ) : (
                selectedDateEvents.events.map(ev => {
                  const typeLabel = {
                    'order': '📦 Zamówienie',
                    'delivery': '🚚 Dostawa',
                    'issue': '🚨 Zgłoszenie',
                    'gantt': '📊 Zadanie (Gantt)',
                    'rcp': '🏖️ Nieobecność RCP',
                    'rcp-holiday': '🎉 Dzień wolny / Święto (RCP)',
                    'custom': '📅 Wydarzenie'
                  }[ev.extendedProps.type] || 'Wydarzenie';

                  return (
                    <div 
                      key={ev.id} 
                      className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 shadow-sm hover:shadow-md transition-all group relative overflow-hidden"
                    >
                      <div className="absolute left-0 top-0 bottom-0 w-1.5" style={{ backgroundColor: ev.backgroundColor }}></div>
                      
                      <div className="flex justify-between items-start mb-3 pl-2">
                        <h4 className="font-bold text-lg text-neutral-900 dark:text-neutral-100 flex-1 pr-4">
                          {ev.title}
                        </h4>
                        <span className="text-xs font-semibold px-3 py-1 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 whitespace-nowrap border border-neutral-200 dark:border-neutral-600 shadow-sm">
                          {typeLabel}
                        </span>
                      </div>
                      
                      {ev.extendedProps.details && ev.extendedProps.details.length > 0 && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3 pl-2">
                          {ev.extendedProps.details.map((detail, idx) => (
                            <div key={idx} className="bg-neutral-50 dark:bg-neutral-900/50 p-2 rounded-lg border border-neutral-100 dark:border-neutral-800">
                              <span className="block text-[10px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400 font-semibold mb-0.5">{detail.label}</span>
                              <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200 break-words whitespace-pre-wrap">
                                {detail.value}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      
                      <div className="mt-4 pl-2 flex justify-end">
                        <button
                          onClick={() => {
                            setIsModalOpen(false);
                            handleEventClick({ jsEvent: { preventDefault: () => {} }, event: { extendedProps: ev.extendedProps } });
                          }}
                          className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 flex items-center bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/20 dark:hover:bg-blue-900/40 px-4 py-2 rounded-lg transition-colors"
                        >
                          {ev.extendedProps.type === 'custom' ? 'Edytuj / Usuń wydarzenie →' : 'Otwórz szczegóły →'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            
            <div className="px-6 py-4 border-t border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/80 flex justify-between items-center">
              <button 
                onClick={() => {
                  setEditingEvent(null);
                  setIsModalOpen(false);
                  setIsEventModalOpen(true);
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg shadow-sm font-medium text-sm transition-colors"
              >
                Dodaj Wydarzenie dla tego dnia
              </button>
              <button 
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-800 dark:text-neutral-200 rounded-lg transition-colors font-medium text-sm"
              >
                Zamknij
              </button>
            </div>
          </div>
        </div>
      )}

      <CalendarEventModal 
        isOpen={isEventModalOpen}
        onClose={() => {
          setIsEventModalOpen(false);
          setEditingEvent(null);
        }}
        onAdd={() => fetchData()}
        defaultDate={selectedDateEvents?.dateStr}
        users={users}
        eventToEdit={editingEvent}
        currentUser={user}
      />
    </div>
  );
};

export default GlobalCalendarPage;
