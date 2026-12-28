import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar as CalendarIcon, ChevronLeft, ChevronRight, Plus, Trash2,
  Car, Package, CalendarClock, Wrench, Sparkles, ExternalLink
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  bApi, useBazaMeta, cardCls, inputCls, labelCls, btnPrimary, btnSecondary, BazaModal, fmtD, errMsg
} from '../../components/baza/bazaCommon';

const MONTH_NAMES = [
  'Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec',
  'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'
];
const DAY_NAMES = ['Pon', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob', 'Ndz'];

const BazaCalendarPage = () => {
  const { can } = useBazaMeta();
  const canWrite = can('calendar_write');

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1); // 1-12
  const [selectedDate, setSelectedDate] = useState(now.toISOString().slice(0, 10));
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterGroup, setFilterGroup] = useState('all'); // 'all' | 'fleet' | 'reservations' | 'fleet_history' | 'warehouse' | 'custom'
  const [showAddModal, setShowAddModal] = useState(false);
  const [form, setForm] = useState({
    title: '',
    event_date: now.toISOString().slice(0, 10),
    category: 'fleet',
    site: '',
    description: '',
    color: '#f59e0b'
  });

  const load = async () => {
    try {
      setLoading(true);
      const res = await bApi.get(`/calendar?year=${year}&month=${month}`);
      setEvents(res.data || []);
    } catch (e) {
      toast.error(errMsg(e, 'Błąd ładowania kalendarza'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [year, month]);

  const filteredEvents = useMemo(() => {
    if (filterGroup === 'all') return events;
    return events.filter((ev) => ev.group === filterGroup);
  }, [events, filterGroup]);

  // Rozwiń wielodniowe rezerwacje na poszczególne dni miesiąca
  const eventsByDate = useMemo(() => {
    const map = new Map();
    const add = (d, ev) => {
      if (!map.has(d)) map.set(d, []);
      map.get(d).push(ev);
    };

    for (const ev of filteredEvents) {
      if (!ev.date) continue;
      if (ev.end_date && ev.end_date > ev.date) {
        const cur = new Date(ev.date);
        const end = new Date(ev.end_date);
        let guard = 0;
        while (cur <= end && guard < 45) {
          add(cur.toISOString().slice(0, 10), ev);
          cur.setDate(cur.getDate() + 1);
          guard++;
        }
      } else {
        add(ev.date.slice(0, 10), ev);
      }
    }
    return map;
  }, [filteredEvents]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(year, month - 1, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7; // Poniedziałek = 0
    const daysInMonth = new Date(year, month, 0).getDate();
    const cells = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, dateStr, items: eventsByDate.get(dateStr) || [] });
    }
    return cells;
  }, [year, month, eventsByDate]);

  const prevMonth = () => {
    if (month === 1) { setMonth(12); setYear((y) => y - 1); }
    else setMonth((m) => m - 1);
  };

  const nextMonth = () => {
    if (month === 12) { setMonth(1); setYear((y) => y + 1); }
    else setMonth((m) => m + 1);
  };

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    try {
      await bApi.post('/calendar/events', form);
      toast.success('Dodano termin do kalendarza');
      setShowAddModal(false);
      setForm({ title: '', event_date: selectedDate, category: 'fleet', site: '', description: '', color: '#f59e0b' });
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleDeleteCustom = async (rawId) => {
    if (!window.confirm('Usunąć to wydarzenie z kalendarza?')) return;
    try {
      await bApi.delete(`/calendar/events/${rawId}`);
      toast.success('Usunięto wydarzenie');
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const selectedDayEvents = eventsByDate.get(selectedDate) || [];
  const todayStr = now.toISOString().slice(0, 10);

  const filterButtons = [
    { id: 'all', label: 'Wszystkie', icon: CalendarIcon },
    { id: 'fleet', label: 'Przeglądy / OC / UDT', icon: Car },
    { id: 'reservations', label: 'Rezerwacje pojazdów', icon: CalendarClock },
    { id: 'fleet_history', label: 'Wykonane naprawy', icon: Wrench },
    { id: 'warehouse', label: 'Magazyn (PZ / WZ / Bębny)', icon: Package },
    { id: 'custom', label: 'Własne wpisy', icon: Sparkles }
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-900 dark:text-white">
            Kalendarz Samochodów i Magazynu
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Wszystkie terminy przeglądów SKP, polis OC/AC, UDT koparek, rezerwacji wyjazdów, napraw oraz dostaw PZ i wydań WZ w jednym widoku.
          </p>
        </div>

        {canWrite && (
          <button
            onClick={() => {
              setForm((f) => ({ ...f, event_date: selectedDate }));
              setShowAddModal(true);
            }}
            className={btnPrimary}
          >
            <Plus size={15} /> Dodaj termin / notatkę
          </button>
        )}
      </div>

      {/* Pasek filtrów i przełącznika miesięcy */}
      <div className={`${cardCls} p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3`}>
        <div className="flex items-center gap-2">
          <button onClick={prevMonth} className={btnSecondary}><ChevronLeft size={16} /></button>
          <div className="min-w-[170px] text-center text-base font-extrabold text-neutral-900 dark:text-white">
            {MONTH_NAMES[month - 1]} {year}
          </div>
          <button onClick={nextMonth} className={btnSecondary}><ChevronRight size={16} /></button>
          <button
            onClick={() => {
              setYear(now.getFullYear());
              setMonth(now.getMonth() + 1);
              setSelectedDate(todayStr);
            }}
            className="text-xs font-semibold px-2.5 py-1.5 rounded-lg text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors cursor-pointer"
          >
            Dzisiaj
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {filterButtons.map((fb) => {
            const Icon = fb.icon;
            const active = filterGroup === fb.id;
            return (
              <button
                key={fb.id}
                onClick={() => setFilterGroup(fb.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                    : 'bg-neutral-50 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                }`}
              >
                <Icon size={13} /> {fb.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Siatka miesiąca */}
        <div className={`${cardCls} p-4 xl:col-span-2`}>
          <div className="grid grid-cols-7 gap-1.5 mb-2">
            {DAY_NAMES.map((d) => (
              <div key={d} className="text-center text-[11px] font-bold text-neutral-400 uppercase py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell) {
                return <div key={`empty-${idx}`} className="min-h-[96px] rounded-xl bg-neutral-50/40 dark:bg-neutral-900/30" />;
              }
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === todayStr;

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateStr)}
                  className={`min-h-[96px] p-1.5 rounded-xl border text-left flex flex-col transition-all cursor-pointer ${
                    isSelected
                      ? 'border-amber-500 ring-2 ring-amber-500/25 bg-amber-50/40 dark:bg-amber-950/20'
                      : isToday
                        ? 'border-blue-400 bg-blue-50/30 dark:bg-blue-950/20'
                        : 'border-neutral-200/70 dark:border-neutral-700/70 hover:border-neutral-300 dark:hover:border-neutral-600 bg-white dark:bg-neutral-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between w-full mb-1">
                    <span className={`text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center ${
                      isToday ? 'bg-blue-600 text-white' : 'text-neutral-700 dark:text-neutral-200'
                    }`}>
                      {cell.day}
                    </span>
                    {cell.items.length > 0 && (
                      <span className="text-[10px] font-bold text-neutral-400">{cell.items.length}</span>
                    )}
                  </div>

                  <div className="space-y-1 w-full overflow-hidden">
                    {cell.items.slice(0, 3).map((ev) => (
                      <div
                        key={ev.id}
                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold truncate text-white"
                        style={{ backgroundColor: ev.color || '#f59e0b' }}
                        title={`${ev.title}${ev.subtitle ? ` — ${ev.subtitle}` : ''}`}
                      >
                        {ev.title}
                      </div>
                    ))}
                    {cell.items.length > 3 && (
                      <div className="text-[10px] font-bold text-neutral-500 pl-1">
                        +{cell.items.length - 3} więcej
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Panel szczegółów wybranego dnia */}
        <div className={`${cardCls} p-5 flex flex-col`}>
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-neutral-200 dark:border-neutral-700">
            <div>
              <div className="text-[11px] font-bold uppercase text-amber-600">Wybrany dzień</div>
              <h2 className="text-lg font-extrabold text-neutral-900 dark:text-white">{fmtD(selectedDate)}</h2>
            </div>
            {canWrite && (
              <button
                onClick={() => {
                  setForm((f) => ({ ...f, event_date: selectedDate }));
                  setShowAddModal(true);
                }}
                className={btnSecondary}
              >
                <Plus size={14} /> Dodaj
              </button>
            )}
          </div>

          <div className="space-y-2.5 flex-1 overflow-y-auto max-h-[540px]">
            {loading ? (
              <div className="py-12 text-center text-xs text-neutral-400">Wczytywanie terminów...</div>
            ) : selectedDayEvents.length === 0 ? (
              <div className="py-12 text-center text-xs text-neutral-400">
                Brak zaplanowanych przeglądów, wyjazdów ani operacji magazynowych w tym dniu.
              </div>
            ) : (
              selectedDayEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/80 border border-neutral-200/80 dark:border-neutral-700 text-xs space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: ev.color || '#f59e0b' }} />
                      <span className="font-bold text-neutral-900 dark:text-white">{ev.title}</span>
                    </div>
                    {ev.editable && canWrite && (
                      <button
                        onClick={() => handleDeleteCustom(ev.raw_id)}
                        className="text-neutral-400 hover:text-red-500 p-1 cursor-pointer"
                        title="Usuń wpis"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                  {ev.subtitle && <p className="text-neutral-500 dark:text-neutral-400 pl-4">{ev.subtitle}</p>}
                  {ev.car_id && (
                    <div className="pl-4 pt-1">
                      <Link
                        to={`/baza/fleet?vehicle=${ev.car_id}`}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 hover:underline"
                      >
                        Otwórz kartę pojazdu <ExternalLink size={11} />
                      </Link>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Modal dodawania terminu */}
      <BazaModal
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="Nowy termin w kalendarzu ETA Baza"
        subtitle="Dodaj przypomnienie flotowe, planowaną dostawę na magazyn lub informację dla zespołu."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateEvent} className="space-y-3.5">
          <div>
            <label className={labelCls}>Tytuł wydarzenia *</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="np. Dostawa kabli Wimex na bazę / Serwis koparki nr 4"
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Data *</label>
              <input
                type="date"
                required
                value={form.event_date}
                onChange={(e) => setForm({ ...form, event_date: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Kategoria</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className={inputCls}
              >
                <option value="fleet">Flota / Maszyny</option>
                <option value="warehouse">Magazyn / Dostawa</option>
                <option value="general">Ogólne</option>
              </select>
            </div>
          </div>
          <div>
            <label className={labelCls}>Budowa / Lokalizacja (opcjonalnie)</label>
            <input
              value={form.site}
              onChange={(e) => setForm({ ...form, site: e.target.value })}
              placeholder="np. Gierałtowice / Baza Gliwice"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Opis</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Szczegóły..."
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAddModal(false)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnPrimary}>Zapisz w kalendarzu</button>
          </div>
        </form>
      </BazaModal>
    </div>
  );
};

export default BazaCalendarPage;
