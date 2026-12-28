import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell, Tooltip, ResponsiveContainer, XAxis, YAxis
} from 'recharts';
import { Clock, TrendingUp, Target, Calendar as CalendarIcon, ChevronLeft, ChevronRight, ArrowRight, Edit3, CalendarDays, BarChart2 } from 'lucide-react';
import rcpApi from '../../api/rcpAxios';
import useRCPAuthStore from '../../store/rcpAuthStore';
import { isMonthlyGoalConfettiPlaying, triggerMonthlyGoalConfetti } from '../../utils/rcpConfetti';

const COLORS = [
  '#8b5cf6','#a78bfa','#6366f1','#818cf8','#c084fc','#e879f9',
  '#fb7185','#f472b6','#38bdf8','#34d399','#fbbf24','#f97316',
];

const monthNames = [
  'Styczeń','Luty','Marzec','Kwiecień','Maj','Czerwiec',
  'Lipiec','Sierpień','Wrzesień','Październik','Listopad','Grudzień'
];

const ProgressRing = ({ value, max, color, size = 80 }) => {
  const pct = Math.min(100, (value / Math.max(max, 1)) * 100);
  const r = (size - 8) / 2;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;
  return (
    <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="rgba(139,92,246,0.15)" strokeWidth={6} />
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color}
        strokeWidth={6} strokeDasharray={`${dash} ${circ - dash}`}
        strokeLinecap="round" style={{ transition: 'stroke-dasharray 0.8s ease' }} />
    </svg>
  );
};

const RCPDashboard = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth() + 1);
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
  const { user } = useRCPAuthStore();
  const navigate = useNavigate();

  useEffect(() => {
    fetchSummary();
  }, [currentMonth, currentYear]);

  const fetchSummary = async () => {
    setLoading(true);
    try {
      const res = await rcpApi.get(`/reports/summary?month=${currentMonth}&year=${currentYear}`);
      setData(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (data && data.monthPlanned > 0 && data.monthHours >= data.monthPlanned) {
      if (!isMonthlyGoalConfettiPlaying()) {
        triggerMonthlyGoalConfetti();
      }
    }
  }, [data]);

  const prevMonth = () => {
    if (currentMonth === 1) { setCurrentMonth(12); setCurrentYear(y => y - 1); }
    else setCurrentMonth(m => m - 1);
  };

  const nextMonth = () => {
    if (currentMonth === 12) { setCurrentMonth(1); setCurrentYear(y => y + 1); }
    else setCurrentMonth(m => m + 1);
  };

  const cardClasses = "bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-sm";

  const todayStr = new Date().toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-violet-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-neutral-400 text-sm">Ładowanie danych...</span>
        </div>
      </div>
    );
  }

  const weekPct = Math.min(100, ((data?.weekHours || 0) / Math.max(data?.weekPlanned || 40, 1)) * 100);

  return (
    <div className="space-y-6">
      {/* Header */}
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-white mb-1">
          Cześć, {user?.full_name?.split(' ')[0] || user?.username}! 👋
        </h1>
        <p className="text-neutral-500 dark:text-neutral-400 text-sm capitalize">{todayStr}</p>
      </motion.div>

      {/* Month navigation */}
      <div className="flex items-center gap-3">
        <button onClick={prevMonth} className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400 transition-colors border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900">
          <ChevronLeft size={20} />
        </button>
        <span className="text-neutral-900 dark:text-white font-semibold text-lg min-w-[160px] text-center">
          {monthNames[currentMonth - 1]} {currentYear}
        </span>
        <button onClick={nextMonth} className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400 transition-colors border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900">
          <ChevronRight size={20} />
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Ten tydzień',
            value: data?.weekHours || 0,
            target: data?.weekPlanned || 40,
            icon: <Clock size={22} />,
            color: '#3b82f6', // blue-500
          },
          {
            label: monthNames[currentMonth - 1],
            value: data?.monthHours || 0,
            target: data?.monthPlanned || 0,
            icon: <Target size={22} />,
            color: '#2563eb', // blue-600
          },
          {
            label: 'Dni robocze',
            value: data?.workDays || 0,
            target: 0,
            icon: <CalendarIcon size={22} />,
            color: '#60a5fa', // blue-400
            noProgress: true,
            unit: 'dni',
          },
          {
            label: 'Realizacja planu',
            value: data?.monthPlanned > 0
              ? Math.round(((data?.monthHours || 0) / data.monthPlanned) * 100)
              : 0,
            target: 100,
            icon: <TrendingUp size={22} />,
            color: data?.monthHours >= data?.monthPlanned ? '#34d399' : '#fbbf24',
            unit: '%',
          },
        ].map((card, i) => (
          <motion.div
            key={card.label}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.1, duration: 0.5 }}
            className={`${cardClasses} p-5 flex items-center justify-between`}
          >
            <div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium mb-1 uppercase tracking-wider">{card.label}</p>
              <p className="text-3xl font-black text-neutral-900 dark:text-white">
                {card.value}{card.unit || 'h'}
              </p>
              {card.target > 0 && (
                <p className="text-xs font-semibold text-neutral-400 mt-1">
                  z {card.target}{card.unit || 'h'}
                </p>
              )}
            </div>
            <div className="relative">
              {card.target > 0 ? (
                <>
                  <ProgressRing value={card.value} max={card.target} color={card.color} size={84} />
                  <span
                    className="absolute inset-0 flex items-center justify-center text-sm font-bold"
                    style={{ color: card.color }}
                  >
                    {Math.round((card.value / Math.max(card.target, 1)) * 100)}%
                  </span>
                </>
              ) : (
                <div className="w-14 h-14 rounded-2xl flex items-center justify-center"
                  style={{ background: `${card.color}15`, color: card.color }}>
                  {card.icon}
                </div>
              )}
            </div>
          </motion.div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Area chart - daily hours */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.3, duration: 0.5 }}
          className={`${cardClasses} lg:col-span-2 p-5`}
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-neutral-900 dark:text-white">Godziny dzienne</h2>
            <span className="text-xs font-semibold px-3 py-1 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
              {monthNames[currentMonth - 1]} {currentYear}
            </span>
          </div>
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={data?.byDay || []} margin={{ top: 5, right: 5, bottom: 0, left: -20 }}>
              <defs>
                <linearGradient id="rcpGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.6} />
                  <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="date"
                tickFormatter={(d) => new Date(d).getDate()}
                tick={{ fill: '#8b5cf6', fontSize: 11, fontWeight: 600 }}
                axisLine={false} tickLine={false}
              />
              <YAxis tick={{ fill: '#8b5cf6', fontSize: 11, fontWeight: 600 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{
                  background: 'var(--tw-bg-opacity, #1e293b)', border: '1px solid #334155',
                  borderRadius: '12px', color: '#8b5cf6', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)'
                }}
                labelStyle={{ color: '#64748b', fontWeight: 'bold' }}
                formatter={(v) => [`${v}h`, 'Godziny']}
                labelFormatter={(l) => new Date(l).toLocaleDateString('pl-PL')}
              />
              <Area type="monotone" dataKey="hours" stroke="#3b82f6" strokeWidth={3}
                fill="url(#rcpGrad)" dot={{ fill: '#white', stroke: '#3b82f6', strokeWidth: 2, r: 4 }} activeDot={{ r: 6, fill: '#3b82f6', stroke: 'white', strokeWidth: 2 }} animationDuration={1200} />
            </AreaChart>
          </ResponsiveContainer>
        </motion.div>

        {/* Pie chart - by project */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className={`${cardClasses} p-5`}
        >
          <h2 className="text-base font-semibold text-neutral-900 dark:text-white mb-4">Podział na projekty</h2>
          {data?.byProject?.length > 0 ? (
            <>
              <ResponsiveContainer width="100%" height={160}>
                <PieChart>
                  <Pie data={data.byProject} cx="50%" cy="50%" innerRadius={45} outerRadius={70}
                    dataKey="hours" nameKey="projectName" paddingAngle={2} animationDuration={800}>
                    {data.byProject.map((entry, index) => (
                      <Cell key={index}
                        fill={entry.projectColor || COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ background: 'var(--tw-bg-opacity, #1e293b)', border: '1px solid rgba(139,92,246,0.3)', borderRadius: '8px', color: '#8b5cf6' }}
                    formatter={(v, name) => [`${v.toFixed(1)}h`, name]}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-1.5 mt-2 max-h-32 overflow-y-auto">
                {data.byProject.slice(0, 6).map((p, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: p.color || p.projectColor || COLORS[i % COLORS.length] }} />
                    <span className="text-neutral-700 dark:text-neutral-300 truncate flex-1">{p.name || p.projectName}</span>
                    <span className="text-violet-600 dark:text-violet-300 font-medium">{p.hours.toFixed(1)}h</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center h-48 text-neutral-500 text-sm">
              Brak wpisów w tym miesiącu
            </div>
          )}
        </motion.div>
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {(() => {
          const hasReportsAccess = !!(
            user?.is_admin ||
            user?.role === 'admin' ||
            user?.role === 'manager' ||
            user?.role === 'kadry' ||
            user?.role === 'kierownik' ||
            user?.permissions?.rcp_reports?.read
          );
          return [
            { label: 'Wpisz godziny', desc: 'Tabela tygodniowa', path: '/rcp/entries', icon: <Edit3 size={24} className="text-blue-500" /> },
            { label: 'Kalendarz', desc: 'Widok miesięczny', path: '/rcp/calendar', icon: <CalendarDays size={24} className="text-blue-500" /> },
            { 
              label: hasReportsAccess ? 'Raporty' : 'Mój Raport', 
              desc: hasReportsAccess ? 'Wszyscy pracownicy' : 'Twoje statystyki i eksport', 
              path: hasReportsAccess ? '/rcp/reports' : `/rcp/worker/${user?.id}`, 
              icon: <BarChart2 size={24} className="text-blue-500" /> 
            },
          ];
        })().map((action, i) => (
          <motion.button
            key={action.path}
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.5 + i * 0.05 }}
            onClick={() => navigate(action.path)}
            className={`${cardClasses} p-4 text-left flex items-center gap-4 hover:border-blue-400 dark:hover:border-blue-500/50 hover:bg-neutral-50 dark:hover:bg-neutral-800/80 transition-all duration-150 group`}
          >
            <div>{action.icon}</div>
            <div className="flex-1">
              <p className="text-sm font-semibold text-neutral-900 dark:text-white">{action.label}</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">{action.desc}</p>
            </div>
            <ArrowRight size={16} className="text-blue-500 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors" />
          </motion.button>
        ))}
      </div>
    </div>
  );
};

export default RCPDashboard;
