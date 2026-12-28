import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { useParams, useNavigate } from 'react-router-dom';
import { 
  ChevronLeft, ChevronRight, CheckCircle2, XCircle, Calendar as CalendarIcon, 
  Clock, Download, Mail, FileCheck, FileText, UploadCloud, Eye, Trash2, 
  Paperclip, RefreshCw, Upload, Shield, ShieldCheck, MessageSquare, AlertTriangle
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell
} from 'recharts';
import rcpApi from '../../api/rcpAxios';
import useRCPAuthStore from '../../store/rcpAuthStore';
import toast from 'react-hot-toast';
import { confirmSingleFileReplace } from '../../components/SingleFileReplaceModal';

const shortMonthNames = [
  'Sty','Lut','Mar','Kwi','Maj','Cze',
  'Lip','Sie','Wrz','Paź','Lis','Gru'
];

const fullMonthNames = [
  'Styczeń','Luty','Marzec','Kwiecień','Maj','Czerwiec',
  'Lipiec','Sierpień','Wrzesień','Październik','Listopad','Grudzień'
];

const COLORS = [
  '#8b5cf6','#6366f1','#a78bfa','#c084fc','#38bdf8','#34d399',
  '#fbbf24','#fb7185','#f472b6','#f97316','#84cc16','#06b6d4',
];

const WorkerDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user: authUser } = useRCPAuthStore();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [year, setYear] = useState(new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(
    authUser?.preferences?.default_export_period === 'all_year' ? 'all' : (new Date().getMonth() + 1).toString()
  );
  const [activeScanMonth, setActiveScanMonth] = useState(new Date().getMonth() + 1);
  const [uploadingScan, setUploadingScan] = useState(false);
  const [approving, setApproving] = useState(false);
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [noteInput, setNoteInput] = useState('');
  const [search, setSearch] = useState('');
  const scanFileInputRef = useRef(null);

  useEffect(() => { 
    fetchData(); 
  }, [id, year]);

  useEffect(() => {
    if (selectedMonth !== 'all') {
      setActiveScanMonth(parseInt(selectedMonth, 10));
    }
  }, [selectedMonth]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await rcpApi.get(`/reports/worker/${id}?year=${year}`);
      setData(res.data);
    } catch (err) {
      console.error(err);
      toast.error('Błąd pobierania raportu pracownika');
    } finally {
      setLoading(false);
    }
  };

  const cardStyle = {
    background: 'rgba(255,255,255,0.04)',
    backdropFilter: 'blur(12px)',
    border: '1px solid rgba(139, 92, 246, 0.15)',
    borderRadius: '1rem',
  };

  const now = new Date();
  const currentMonthNum = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  const getBarColor = (m) => {
    if (!m.plannedHours && !m.hours) return 'rgba(255,255,255,0.1)';
    if (m.hours >= m.plannedHours && m.plannedHours > 0) return '#22c55e';
    if (year > currentYear || (year === currentYear && m.month >= currentMonthNum)) return '#eab308';
    return '#ef4444';
  };

  const toggleMonthStatus = async (monthNum, currentStatus) => {
    try {
      const newStatus = currentStatus === 'rozliczony' ? 'oczekuje' : 'rozliczony';
      await rcpApi.post(`/reports/worker/${id}/status`, {
        month: monthNum,
        year: year,
        status: newStatus
      });
      toast.success(`Zmieniono status na: ${newStatus === 'rozliczony' ? 'Rozliczony' : 'Oczekuje'}`);
      fetchData();
    } catch (err) {
      console.error(err);
      toast.error('Błąd zmiany statusu');
    }
  };

  const handleUploadScan = async (monthNum, file) => {
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('month', monthNum);
    formData.append('year', year);

    setUploadingScan(true);
    try {
      await rcpApi.post(`/reports/worker/${id}/scan`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      toast.success('Podpisany skan raportu został pomyślnie wgrany!');
      fetchData();
    } catch (err) {
      console.error(err);
      toast.error('Błąd wgrywania skanu: ' + (err.response?.data?.message || err.message));
    } finally {
      setUploadingScan(false);
    }
  };

  const handleDownloadScan = async (monthNum, fileName) => {
    try {
      const res = await rcpApi.get(`/reports/worker/${id}/scan?month=${monthNum}&year=${year}`, {
        responseType: 'blob'
      });
      const url = URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName || `skan_rcp_${monthNum}_${year}.pdf`;
      a.click();
      toast.success('Pobrano skan raportu');
    } catch (err) {
      console.error(err);
      toast.error('Błąd pobierania skanu: ' + (err.response?.data?.message || err.message));
    }
  };

  const handlePreviewScan = async (monthNum) => {
    try {
      const res = await rcpApi.get(`/reports/worker/${id}/scan?month=${monthNum}&year=${year}&inline=1`, {
        responseType: 'blob'
      });
      const blobType = res.headers['content-type'] || 'application/pdf';
      const fileUrl = URL.createObjectURL(new Blob([res.data], { type: blobType }));
      window.open(fileUrl, '_blank');
    } catch (err) {
      console.error(err);
      toast.error('Błąd podglądu skanu: ' + (err.response?.data?.message || err.message));
    }
  };

  const handleDeleteScan = async (monthNum) => {
    if (!window.confirm(`Czy na pewno chcesz usunąć podpisany skan za ${fullMonthNames[monthNum - 1]} ${year}?`)) return;
    try {
      await rcpApi.delete(`/reports/worker/${id}/scan`, {
        data: { month: monthNum, year }
      });
      toast.success('Skan został usunięty');
      fetchData();
    } catch (err) {
      console.error(err);
      toast.error('Błąd usuwania skanu');
    }
  };

  const isVerifier = !!(
    authUser?.is_admin || 
    authUser?.role === 'admin' || 
    authUser?.role === 'manager' || 
    authUser?.role === 'kierownik' || 
    authUser?.role === 'kadry' || 
    authUser?.permissions?.rcp_reports?.write || 
    authUser?.permissions?.rcp_reports?.read
  );
  const isSelf = authUser?.id === parseInt(id);

  const handleToggleApproval = async (monthNum, targetApprovalStatus, noteText) => {
    setApproving(true);
    try {
      const res = await rcpApi.post(`/reports/worker/${id}/approval`, {
        month: monthNum,
        year: year,
        approvalStatus: targetApprovalStatus,
        payoutNote: noteText !== undefined ? noteText : undefined
      });
      toast.success(res.data.message || 'Zaktualizowano status wypłaty');
      fetchData();
      setShowNoteModal(false);
    } catch (err) {
      console.error(err);
      toast.error('Błąd zatwierdzania: ' + (err.response?.data?.message || err.message));
    } finally {
      setApproving(false);
    }
  };

  // Złącz wpisy i święta
  const allItems = [
    ...(data?.entries || []),
    ...(data?.holidays || []).map(h => ({
      id: 'h_' + h.id,
      date: h.date,
      isHoliday: true,
      note: h.name,
      hours: 0,
      project: null
    }))
  ].sort((a, b) => new Date(b.date) - new Date(a.date));

  const filteredEntries = allItems.filter(e => {
    if (selectedMonth !== 'all') {
      const eMonth = parseInt(e.date.split('-')[1], 10);
      if (eMonth !== parseInt(selectedMonth, 10)) return false;
    }
    if (!search) return true;
    const proj = e.project?.name || '';
    return proj.toLowerCase().includes(search.toLowerCase()) ||
      e.date.includes(search) || (e.note && e.note.toLowerCase().includes(search.toLowerCase()));
  });

  const totalHours = filteredEntries.reduce((sum, e) => sum + (parseFloat(e.hours) || 0), 0);
  const projectsMap = {};
  filteredEntries.forEach(e => {
    if (e.isHoliday) return;
    let name = e.project?.name;
    let color = e.project?.color;
    if (!name) {
      if (e.work_mode === 'urlop') { name = 'Urlop'; color = '#10b981'; }
      else if (e.work_mode === 'L4') { name = 'L4'; color = '#ef4444'; }
      else if (e.work_mode === 'opieka') { name = 'Opieka'; color = '#f59e0b'; }
      else if (e.work_mode === 'wyłączony') { name = 'Wyłączony'; color = '#6b7280'; }
      else { name = 'Nieznany'; color = null; }
    }
    const pId = e.project_id || e.work_mode;
    if (!projectsMap[pId]) {
      projectsMap[pId] = { projectName: name, projectColor: color, hours: 0 };
    }
    projectsMap[pId].hours += (parseFloat(e.hours) || 0);
  });
  const computedByProject = Object.values(projectsMap).filter(p => p.hours > 0).sort((a, b) => b.hours - a.hours);

  // 12 months array for settlement and navigation
  const all12Months = Array.from({ length: 12 }, (_, i) => {
    const monthNum = i + 1;
    const existing = (data?.byMonth || []).find(m => m.month === monthNum);
    return {
      monthNum,
      monthName: shortMonthNames[i],
      fullMonthName: fullMonthNames[i],
      hours: existing ? existing.hours : 0,
      plannedHours: existing ? existing.plannedHours : 0,
      status: existing ? existing.status : 'oczekuje',
      approvalStatus: existing ? (existing.approvalStatus || 'oczekuje') : 'oczekuje',
      approvedAt: existing ? existing.approvedAt : null,
      approvedBy: existing ? existing.approvedBy : null,
      approvedByName: existing ? existing.approvedByName : null,
      payoutNote: existing ? existing.payoutNote : null,
      scan: existing ? existing.scan : null,
      fill: existing ? getBarColor(existing) : 'rgba(255,255,255,0.06)'
    };
  });

  // Filter bar chart if a single month is selected
  const chartByMonth = (data?.byMonth || [])
    .filter(m => selectedMonth === 'all' || m.month === parseInt(selectedMonth, 10))
    .map(m => ({
      monthName: shortMonthNames[m.month - 1],
      monthNum: m.month,
      hours: m.hours,
      plannedHours: m.plannedHours,
      status: m.status,
      scan: m.scan,
      fill: getBarColor(m)
    }));

  const totalPlannedHours = (data?.byMonth || [])
    .filter(m => selectedMonth === 'all' || m.month === parseInt(selectedMonth, 10))
    .reduce((sum, m) => sum + m.plannedHours, 0);
  const hoursPct = totalPlannedHours > 0 ? (totalHours / totalPlannedHours) * 100 : 0;

  // Active scan month data
  const currentActiveMonthData = all12Months.find(m => m.monthNum === activeScanMonth) || all12Months[0];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-10 h-10 border-4 border-violet-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-center text-neutral-400 mt-20">
        Nie znaleziono pracownika
      </div>
    );
  }

  const user = data.user;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Back + Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="p-2.5 rounded-xl bg-neutral-100 dark:bg-white/5 hover:bg-neutral-200 dark:hover:bg-white/10 text-neutral-700 dark:text-violet-300 transition-colors border border-neutral-200 dark:border-violet-500/20 shadow-sm"
            title="Wróć"
          >
            <ChevronLeft size={20} />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              {user.full_name || user.username}
            </h1>
            <div className="flex flex-wrap items-center gap-2.5 mt-1">
              <span className="text-violet-500 dark:text-violet-400 text-xs font-semibold">@{user.username}</span>
              {user.email && (
                <a href={`mailto:${user.email}`} className="text-xs text-neutral-500 hover:text-violet-500 dark:text-neutral-400 dark:hover:text-violet-300 flex items-center gap-1">
                  <Mail size={12} />
                  {user.email}
                </a>
              )}
              <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider border ${
                user.role === 'admin'
                  ? 'bg-purple-100 text-purple-700 border-purple-200 dark:bg-purple-900/30 dark:text-purple-300 dark:border-purple-700/50'
                  : user.role === 'manager' || user.role === 'kierownik'
                  ? 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-700/50'
                  : user.role === 'kadry'
                  ? 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-700/50'
                  : 'bg-neutral-100 text-neutral-600 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700'
              }`}>
                {user.role === 'admin' ? '🛡 Admin' : user.role === 'manager' || user.role === 'kierownik' ? '🛡 Kierownik' : user.role === 'kadry' ? '📋 Kadry' : '👤 Pracownik'}
              </span>
            </div>
          </div>
        </div>

        {/* Year selector & Export */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={async () => {
              try {
                const monthQuery = selectedMonth !== 'all' ? `&month=${selectedMonth}` : '&month=all';
                const res = await rcpApi.get(`/reports/worker/${id}/excel?year=${year}${monthQuery}`, {
                  responseType: 'blob'
                });
                const url = URL.createObjectURL(new Blob([res.data]));
                const a = document.createElement('a');
                a.href = url;
                a.download = `raport_rcp_${user.username}_${selectedMonth === 'all' ? 'caly_rok' : selectedMonth}_${year}.xlsx`;
                a.click();
                toast.success('Pobrano raport Excel');
              } catch (err) {
                console.error('Błąd pobierania:', err);
                toast.error('Błąd eksportu raportu');
              }
            }}
            className="flex items-center gap-2 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition-colors shadow-sm text-sm font-semibold"
          >
            <Download size={16} />
            Eksport Excel
          </button>

          <button
            onClick={() => scanFileInputRef.current?.click()}
            className="flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-colors shadow-sm text-sm font-semibold"
            title={`Wgraj podpisany skan za ${fullMonthNames[activeScanMonth - 1]} ${year}`}
          >
            <UploadCloud size={16} />
            Wgraj podpisany skan ({shortMonthNames[activeScanMonth - 1]})
          </button>

          {currentActiveMonthData.approvalStatus === 'zatwierdzony' ? (
            <div className="flex items-center gap-1.5 px-3 py-2 bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 rounded-xl text-xs font-bold shadow-xs">
              <ShieldCheck size={16} className="text-emerald-600 dark:text-emerald-400" />
              Wypłata zatwierdzona ({shortMonthNames[activeScanMonth - 1]})
            </div>
          ) : isVerifier ? (
            <button
              onClick={() => {
                setNoteInput('Raport pobrany i przekazany do wypłaty');
                setShowNoteModal(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition-colors shadow-sm text-sm font-semibold"
              title={`Zatwierdź do wypłaty za ${fullMonthNames[activeScanMonth - 1]} ${year}`}
            >
              <ShieldCheck size={16} />
              Zatwierdź wypłatę ({shortMonthNames[activeScanMonth - 1]})
            </button>
          ) : null}

          <div className="flex items-center bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl px-2 py-1 shadow-sm">
            <button onClick={() => setYear(y => y - 1)} className="p-1 text-neutral-500 hover:text-neutral-900 dark:hover:text-white transition-colors">
              <ChevronLeft size={18} />
            </button>
            <span className="font-bold text-sm text-neutral-900 dark:text-white px-2">{year}</span>
            <button onClick={() => setYear(y => Math.min(y + 1, new Date().getFullYear()))} className="p-1 text-neutral-500 hover:text-neutral-900 dark:hover:text-white transition-colors">
              <ChevronRight size={18} />
            </button>
          </div>

          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl text-sm font-semibold text-neutral-900 dark:text-white outline-none cursor-pointer shadow-sm focus:border-blue-500"
          >
            <option value="all">Cały rok ({year})</option>
            {fullMonthNames.map((m, i) => (
              <option key={i} value={i + 1}>{m}</option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { 
            label: 'Łącznie godzin (z normą)', 
            value: <>{totalHours.toFixed(1)}<span className="text-xs text-neutral-500 font-medium"> / {totalPlannedHours}h</span></>, 
            icon: <Clock size={18} />, 
            color: '#8b5cf6',
            pct: hoursPct
          },
          { label: 'Wpisy w okresie', value: filteredEntries.length, icon: <CalendarIcon size={18} />, color: '#6366f1' },
          { label: 'Projekty', value: computedByProject.length, icon: '📁', color: '#a78bfa' },
          { label: 'Norma dzienna', value: `${user.max_hours_per_day || 8}h`, icon: '⚙️', color: '#c084fc' },
        ].map((kpi, i) => (
          <motion.div
            key={kpi.label}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.05 }}
            className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl p-4 shadow-sm"
          >
            <div className="flex items-center gap-2 mb-2">
              <span style={{ color: kpi.color }}>{typeof kpi.icon === 'string' ? kpi.icon : kpi.icon}</span>
              <span className="text-xs text-neutral-500 font-medium">{kpi.label}</span>
            </div>
            <p className="text-2xl font-bold text-neutral-900 dark:text-white flex items-baseline gap-1">{kpi.value}</p>
            {kpi.pct !== undefined && (
              <div className="mt-3 flex items-center gap-2">
                <div className="flex-1 h-1.5 rounded-full bg-neutral-200 dark:bg-neutral-700 overflow-hidden">
                  <div className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, kpi.pct)}%`,
                      background: kpi.pct >= 100 ? '#22c55e' : kpi.pct >= 80 ? '#eab308' : '#ef4444',
                    }} />
                </div>
                <span className="text-xs text-neutral-500 font-medium">{Math.round(kpi.pct)}%</span>
              </div>
            )}
          </motion.div>
        ))}
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Monthly bar chart */}
        <motion.div
          initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }}
          className="lg:col-span-2 p-5 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl shadow-sm"
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-neutral-900 dark:text-white">
              Godziny miesięcznie — {year}
            </h2>
            <span className="text-xs text-neutral-500">
              {selectedMonth === 'all' ? 'Widok całoroczny' : fullMonthNames[parseInt(selectedMonth, 10) - 1]}
            </span>
          </div>

          {chartByMonth.length > 0 ? (
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={chartByMonth} margin={{ top: 5, right: 5, bottom: 0, left: -20 }}>
                <XAxis dataKey="monthName" tick={{ fill: '#8b5cf6', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#8b5cf6', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: 'transparent' }}
                  contentStyle={{ background: '#1e293b', border: '1px solid rgba(139,92,246,0.3)', borderRadius: '8px' }}
                  itemStyle={{ color: '#8b5cf6' }}
                  labelStyle={{ color: '#94a3b8', fontWeight: 'bold', marginBottom: '4px' }}
                  formatter={(v) => [`${v}h`, 'Godziny']}
                />
                <Bar dataKey="hours" radius={[4, 4, 0, 0]} animationDuration={800}>
                  {chartByMonth.map((entry, i) => (
                    <Cell key={i} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-44 text-neutral-500 text-sm">
              Brak danych za {year}
            </div>
          )}
        </motion.div>

        {/* Pie by project */}
        <motion.div
          initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
          className="p-5 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl shadow-sm"
        >
          <h2 className="text-base font-bold text-neutral-900 dark:text-white mb-4">Podział na Projekty</h2>
          {computedByProject.length > 0 ? (
            <>
              <ResponsiveContainer width="100%" height={150}>
                <PieChart>
                  <Pie data={computedByProject} cx="50%" cy="50%" innerRadius={38} outerRadius={58}
                    dataKey="hours" nameKey="projectName" paddingAngle={2} animationDuration={800}>
                    {computedByProject.map((_, i) => (
                      <Cell key={i} fill={_.projectColor || COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ background: '#1e293b', border: '1px solid rgba(139,92,246,0.3)', borderRadius: '8px', color: '#8b5cf6' }}
                    formatter={(v, name) => [`${v.toFixed(1)}h`, name]}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-1.5 mt-2 max-h-32 overflow-y-auto pr-1">
                {computedByProject.slice(0, 6).map((p, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    <div className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                      style={{ background: p.projectColor || COLORS[i % COLORS.length] }} />
                    <span className="text-neutral-700 dark:text-neutral-300 truncate flex-1">{p.projectName}</span>
                    <span className="text-violet-600 dark:text-violet-400 font-bold">{p.hours.toFixed(1)}h</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center h-44 text-neutral-500 text-sm">Brak danych projektowych</div>
          )}
        </motion.div>
      </div>

      {/* DEDYKOWANA SEKCJA: PODPISANY SKAN RAPORTU I ROZLICZENIE MIESIĄCA */}
      <motion.div
        initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}
        className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl p-6 shadow-sm space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-700/80 pb-4">
          <div>
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <FileCheck size={20} className="text-emerald-500" />
              Podpisane Skany Raportów RCP i Rozliczenia ({year})
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Wybierz miesiąc, aby sprawdzić status, pobrać podpisany dokument lub wgrać skan (PDF, JPG, PNG).
            </p>
          </div>
        </div>

        {/* 12 Months selection tabs */}
        <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-2">
          {all12Months.map(m => {
            const isSelected = activeScanMonth === m.monthNum;
            const hasScan = !!m.scan;
            const isDone = m.status === 'rozliczony';
            const isApproved = m.approvalStatus === 'zatwierdzony';

            return (
              <button
                key={m.monthNum}
                onClick={() => setActiveScanMonth(m.monthNum)}
                className={`p-2.5 rounded-xl border text-center transition-all relative flex flex-col items-center gap-1 ${
                  isSelected
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-900/20 shadow-sm ring-2 ring-blue-500/20'
                    : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-700/50'
                }`}
              >
                <span className="text-xs font-bold text-neutral-900 dark:text-white">{m.monthName}</span>
                <div className="flex items-center gap-1">
                  {isApproved ? (
                    <ShieldCheck size={13} className="text-emerald-500" title="Zatwierdzony do wypłaty" />
                  ) : isDone ? (
                    <CheckCircle2 size={13} className="text-green-500" title="Rozliczony" />
                  ) : (
                    <XCircle size={13} className="text-neutral-400" title="Oczekuje" />
                  )}
                  {hasScan && (
                    <Paperclip size={12} className="text-blue-500" title="Dołączono skan" />
                  )}
                </div>
                <span className="text-[10px] text-neutral-500 dark:text-neutral-400">{m.hours.toFixed(0)}h</span>
                {isApproved && (
                  <span className="text-[9px] font-bold px-1 py-0.2 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">
                    Wypłata ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Current Active Month Scan Box */}
        <div className="bg-neutral-50 dark:bg-neutral-900/50 rounded-xl p-5 border border-neutral-200 dark:border-neutral-700/80 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                  Miesiąc: {currentActiveMonthData.fullMonthName} {year}
                </h3>
                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  currentActiveMonthData.status === 'rozliczony'
                    ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 border border-green-200 dark:border-green-800'
                    : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 border border-amber-200 dark:border-amber-800'
                }`}>
                  {currentActiveMonthData.status === 'rozliczony' ? (
                    <><CheckCircle2 size={12} /> Raport zdany / Rozliczony</>
                  ) : (
                    <><XCircle size={12} /> Oczekuje na rozliczenie</>
                  )}
                </span>
                {currentActiveMonthData.approvalStatus === 'zatwierdzony' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-600 text-white shadow-xs">
                    <ShieldCheck size={12} /> Zatwierdzony do wypłaty
                  </span>
                )}
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                Godziny zarejestrowane: <strong className="text-neutral-800 dark:text-neutral-200">{currentActiveMonthData.hours}h</strong> / Norma: {currentActiveMonthData.plannedHours}h
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => toggleMonthStatus(currentActiveMonthData.monthNum, currentActiveMonthData.status)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 border border-neutral-300 dark:border-neutral-600 transition-colors shadow-sm"
              >
                {currentActiveMonthData.status === 'rozliczony' ? 'Cofnij status rozliczenia' : 'Oznacz jako rozliczony'}
              </button>
            </div>
          </div>

          {/* KARTA POTWIERDZENIA WYPŁATY (HR / KADRY / KIEROWNIK / PRACOWNIK) */}
          <div className="pt-2">
            {currentActiveMonthData.approvalStatus === 'zatwierdzony' ? (
              <div className="bg-gradient-to-r from-emerald-500/15 via-teal-500/10 to-emerald-500/15 border-2 border-emerald-500/50 dark:border-emerald-500/60 rounded-2xl p-4 sm:p-5 shadow-sm">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center flex-shrink-0 shadow-md">
                      <ShieldCheck size={24} />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-bold text-emerald-950 dark:text-emerald-100 flex items-center gap-1.5">
                          Zatwierdzono do wypłaty — Raport przekazany dalej!
                        </h4>
                        <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-emerald-600 text-white shadow-xs">
                          ✓ Do wypłaty
                        </span>
                      </div>
                      <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-1">
                        Raport za <strong>{currentActiveMonthData.fullMonthName} {year}</strong> został pobrany i zatwierdzony przez: <strong>{currentActiveMonthData.approvedByName || 'Kierownictwo / Kadry'}</strong> dnia <strong>{currentActiveMonthData.approvedAt ? new Date(currentActiveMonthData.approvedAt).toLocaleString('pl-PL') : ''}</strong>.
                      </p>
                      {currentActiveMonthData.payoutNote && (
                        <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 bg-white/80 dark:bg-neutral-800/80 rounded-lg text-xs text-neutral-800 dark:text-neutral-200 border border-emerald-300/80 dark:border-emerald-700/80">
                          <MessageSquare size={13} className="text-emerald-600 dark:text-emerald-400" />
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">Notatka kadr:</span> {currentActiveMonthData.payoutNote}
                        </div>
                      )}
                      {isSelf && (
                        <div className="mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                          <span>🎉</span> Twoje godziny za ten miesiąc zostały w pełni zaakceptowane i skierowane do realizacji wynagrodzenia.
                        </div>
                      )}
                    </div>
                  </div>

                  {isVerifier && (
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        onClick={() => {
                          setNoteInput(currentActiveMonthData.payoutNote || '');
                          setShowNoteModal(true);
                        }}
                        className="px-3 py-1.5 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 text-xs font-bold rounded-xl border border-neutral-300 dark:border-neutral-600 shadow-sm transition-colors flex items-center gap-1"
                      >
                        <MessageSquare size={13} />
                        Edytuj notatkę
                      </button>
                      <button
                        disabled={approving}
                        onClick={() => handleToggleApproval(currentActiveMonthData.monthNum, 'oczekuje')}
                        className="px-3 py-1.5 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs font-bold rounded-xl border border-red-200 dark:border-red-800 shadow-sm transition-colors"
                        title="Cofnij status zatwierdzenia do wypłaty"
                      >
                        Cofnij zatwierdzenie
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-amber-500/10 border border-amber-500/25 rounded-2xl p-4 shadow-sm">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
                      <Clock size={20} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                          Status wypłaty: Oczekuje na zatwierdzenie przez Kadry / Kierownika
                        </h4>
                      </div>
                      <p className="text-xs text-amber-800 dark:text-amber-300/90 mt-0.5">
                        {currentActiveMonthData.scan 
                          ? 'Podpisany skan raportu został załączony. Czeka na ostateczną weryfikację i przekazanie do listy płac.' 
                          : 'Brak zatwierdzenia do wypłaty za ten miesiąc (oczekuje na rozliczenie / podpisany dokument).'}
                      </p>
                    </div>
                  </div>

                  {isVerifier && (
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        disabled={approving}
                        onClick={() => {
                          setNoteInput('Raport pobrany i przekazany do wypłaty');
                          setShowNoteModal(true);
                        }}
                        className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-md transition-all active:scale-95"
                      >
                        <ShieldCheck size={16} />
                        Potwierdź pobranie i zatwierdź do wypłaty
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Skan stanu dla tego miesiąca */}
          <div className="mt-4 pt-4 border-t border-neutral-200 dark:border-neutral-700/60">
            {currentActiveMonthData.scan ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-emerald-50/80 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 rounded-xl p-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0 shadow-sm border border-emerald-200 dark:border-emerald-700">
                    <FileCheck size={22} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                      Podpisany skan: {currentActiveMonthData.scan.fileName}
                    </h4>
                    <p className="text-xs text-emerald-700 dark:text-emerald-400/80 mt-0.5">
                      Wgrano: {new Date(currentActiveMonthData.scan.uploadedAt).toLocaleString('pl-PL')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handlePreviewScan(currentActiveMonthData.monthNum)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-emerald-700 dark:text-emerald-300 text-xs font-bold rounded-lg border border-emerald-300 dark:border-emerald-700 shadow-sm transition-colors"
                  >
                    <Eye size={14} />
                    Podgląd
                  </button>
                  <button
                    onClick={() => handleDownloadScan(currentActiveMonthData.monthNum, currentActiveMonthData.scan.fileName)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-sm transition-colors"
                  >
                    <Download size={14} />
                    Pobierz skan
                  </button>
                  <button
                    onClick={() => scanFileInputRef.current?.click()}
                    className="p-1.5 bg-white dark:bg-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300 rounded-lg border border-neutral-300 dark:border-neutral-600 transition-colors shadow-sm"
                    title="Wgraj inny plik (zastąp obecny)"
                  >
                    <Upload size={14} />
                  </button>
                  <button
                    onClick={() => handleDeleteScan(currentActiveMonthData.monthNum)}
                    className="p-1.5 bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-900/20 dark:hover:bg-red-900/40 dark:text-red-400 rounded-lg border border-red-200 dark:border-red-800/40 transition-colors shadow-sm"
                    title="Usuń ten skan"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ) : (
              <div className="border-2 border-dashed border-neutral-300 dark:border-neutral-700 rounded-xl p-6 text-center hover:border-blue-400 dark:hover:border-blue-500/50 transition-colors bg-white/50 dark:bg-neutral-800/40">
                <UploadCloud size={36} className="mx-auto text-neutral-400 dark:text-neutral-500 mb-2" />
                <h4 className="text-sm font-bold text-neutral-800 dark:text-neutral-200">
                  Brak podpisanego skanu raportu za {currentActiveMonthData.fullMonthName} {year}
                </h4>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto mt-1 mb-4">
                  Pobierz raport w formacie Excel, wydrukuj lub podpisz elektronicznie, a następnie prześlij plik skanu (PDF, JPG, PNG). Wgranie dokumentu automatycznie zatwierdzi miesiąc jako rozliczony.
                </p>
                <button
                  disabled={uploadingScan}
                  onClick={() => scanFileInputRef.current?.click()}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition-colors shadow-sm inline-flex items-center gap-2"
                >
                  {uploadingScan ? <RefreshCw size={14} className="animate-spin" /> : <Upload size={14} />}
                  {uploadingScan ? 'Wgrywanie skanu...' : 'Wybierz plik skanu (PDF, JPG, PNG)'}
                </button>
              </div>
            )}

            {/* Hidden Input File for current active month */}
            <input
              type="file"
              accept=".pdf,image/png,image/jpeg,image/webp"
              ref={scanFileInputRef}
              onChange={async (e) => {
                if (e.target.files && e.target.files[0]) {
                  const file = e.target.files[0];
                  e.target.value = '';
                  if (currentActiveMonthData?.scan) {
                    const confirmed = await confirmSingleFileReplace({
                      existingFile: currentActiveMonthData.scan.fileName,
                      newFile: file,
                      fieldLabel: `Podpisany skan raportu (${currentActiveMonthData.fullMonthName} ${year})`
                    });
                    if (!confirmed) return;
                  }
                  handleUploadScan(currentActiveMonthData.monthNum, file);
                }
              }}
              className="hidden"
            />
          </div>
        </div>
      </motion.div>

      {/* Entries table */}
      <motion.div
        initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}
        className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl shadow-sm overflow-hidden"
      >
        <div className="p-4 border-b border-neutral-200 dark:border-neutral-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-bold text-neutral-900 dark:text-white">
            Szczegółowe wpisy ({filteredEntries.length})
          </h2>
          <input
            type="text"
            placeholder="Szukaj wpisu (projekt, data, opis)..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="px-3.5 py-1.5 rounded-xl text-sm outline-none bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white focus:border-blue-500 transition-colors w-full sm:w-64"
          />
        </div>
        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full min-w-[500px] text-left">
            <thead className="sticky top-0 bg-neutral-50 dark:bg-neutral-900 z-10 border-b border-neutral-200 dark:border-neutral-700">
              <tr>
                {['Data', 'Projekt / Tryb', 'Godziny', 'Lokalizacja', 'Uwagi'].map(h => (
                  <th key={h} className="px-5 py-3 text-xs font-semibold text-neutral-500 uppercase tracking-wider">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700/60">
              {filteredEntries.map((entry, i) => (
                <tr key={entry.id}
                  className={`hover:bg-neutral-50 dark:hover:bg-neutral-700/20 transition-colors ${entry.isHoliday ? 'bg-red-50/50 dark:bg-red-900/10' : ''}`}>
                  <td className="px-5 py-3 text-sm text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                    {new Date(entry.date).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </td>
                  <td className="px-5 py-3 whitespace-nowrap">
                    {entry.isHoliday ? (
                      <span className="text-sm font-bold text-red-500">Święto państwowe</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <div className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                          style={{ background: entry.project?.color || COLORS[i % COLORS.length] }} />
                        <span className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                          {entry.project?.name || (entry.work_mode && entry.work_mode !== 'praca' ? entry.work_mode : 'Praca')}
                        </span>
                      </div>
                    )}
                  </td>
                  <td className="px-5 py-3 whitespace-nowrap">
                    {entry.isHoliday ? (
                      <span className="text-sm text-neutral-400">—</span>
                    ) : (
                      <span className="text-sm font-bold text-violet-600 dark:text-violet-400">{entry.hours}h</span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-sm text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                    {entry.location || 'Gliwice'}
                  </td>
                  <td className="px-5 py-3 text-sm text-neutral-600 dark:text-neutral-400">
                    {entry.isHoliday ? <span className="text-red-500 font-medium">{entry.note}</span> : (entry.note || '—')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filteredEntries.length === 0 && (
            <div className="text-center text-neutral-500 py-12 text-sm">Brak wpisów dla wybranego okresu</div>
          )}
        </div>
      </motion.div>

      {/* MODAL NOTATKI / POTWIERDZENIA WYPŁATY */}
      {showNoteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="bg-white dark:bg-neutral-800 rounded-2xl max-w-md w-full p-6 border border-neutral-200 dark:border-neutral-700 shadow-xl space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
                <ShieldCheck size={24} />
              </div>
              <div>
                <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                  Potwierdzenie i zatwierdzenie do wypłaty
                </h3>
                <p className="text-xs text-neutral-500">
                  {currentActiveMonthData.fullMonthName} {year} • {user.full_name || user.username}
                </p>
              </div>
            </div>

            <p className="text-xs text-neutral-600 dark:text-neutral-300">
              Potwierdzasz pobranie raportu i przekazanie go do realizacji wynagrodzenia pracownika. Opcjonalnie możesz dodać notatkę (np. dla księgowości lub pracownika).
            </p>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Notatka / Komentarz kadr (opcjonalnie):
              </label>
              <textarea
                rows={3}
                value={noteInput}
                onChange={e => setNoteInput(e.target.value)}
                placeholder="np. Raport pobrany i przekazany do księgowości, godziny zatwierdzone..."
                className="w-full text-xs p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white outline-none focus:border-emerald-500 transition-colors"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {[
                  'Raport pobrany i przekazany do wypłaty',
                  'Godziny zgodne z harmonogramem',
                  'Przekazano do biura rachunkowego'
                ].map(quick => (
                  <button
                    key={quick}
                    type="button"
                    onClick={() => setNoteInput(quick)}
                    className="text-[10px] px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-700/60 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 transition-colors"
                  >
                    + {quick}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-700">
              <button
                type="button"
                onClick={() => setShowNoteModal(false)}
                className="px-4 py-2 text-xs font-semibold rounded-xl text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
              >
                Anuluj
              </button>
              <button
                type="button"
                disabled={approving}
                onClick={() => handleToggleApproval(currentActiveMonthData.monthNum, 'zatwierdzony', noteInput)}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition-colors shadow-sm flex items-center gap-1.5"
              >
                {approving ? <RefreshCw size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                {approving ? 'Zatwierdzanie...' : 'Zatwierdź do wypłaty'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
};

export default WorkerDetailPage;
