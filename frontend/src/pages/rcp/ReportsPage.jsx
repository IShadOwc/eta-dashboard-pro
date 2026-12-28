import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { 
  ChevronLeft, ChevronRight, Download, TrendingUp, TrendingDown, Minus, 
  User, CheckCircle2, XCircle, FileText, Upload, Eye, Trash2, Search,
  FileCheck, AlertCircle, RefreshCw, ShieldCheck, Shield, Clock
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import rcpApi from '../../api/rcpAxios';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';

const monthNames = [
  'Styczeń','Luty','Marzec','Kwiecień','Maj','Czerwiec',
  'Lipiec','Sierpień','Wrzesień','Październik','Listopad','Grudzień'
];

const COLORS = [
  '#8b5cf6','#6366f1','#a78bfa','#c084fc','#38bdf8','#34d399',
  '#fbbf24','#fb7185','#f472b6','#f97316',
];

const ReportsPage = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [year, setYear] = useState(new Date().getFullYear());
  const [searchTerm, setSearchTerm] = useState('');
  const [filterScan, setFilterScan] = useState('all'); // 'all', 'with_scan', 'without_scan', 'approved', 'pending_approval'
  const [uploadingUserId, setUploadingUserId] = useState(null);
  const [batchApproving, setBatchApproving] = useState(false);
  const fileInputRefs = useRef({});
  const navigate = useNavigate();

  useEffect(() => { fetchData(); }, [month, year]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await rcpApi.get(`/reports/monthly?month=${month}&year=${year}`);
      setData(res.data);
    } catch (err) {
      console.error(err);
      toast.error('Błąd pobierania raportu miesięcznego');
    } finally {
      setLoading(false);
    }
  };

  const prevMonth = () => {
    if (month === 1) { setMonth(12); setYear(y => y - 1); }
    else setMonth(m => m - 1);
  };

  const nextMonth = () => {
    const now = new Date();
    if (year > now.getFullYear() || (year === now.getFullYear() && month >= now.getMonth() + 1)) return;
    if (month === 12) { setMonth(1); setYear(y => y + 1); }
    else setMonth(m => m + 1);
  };

  const exportExcel = async () => {
    try {
      const res = await rcpApi.get(`/reports/monthly/excel?month=${month}&year=${year}`, {
        responseType: 'blob'
      });
      const url = URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `zestawienie_rcp_${month}_${year}.xlsx`;
      a.click();
      toast.success('Pobrano zestawienie Excel');
    } catch (err) {
      console.error('Błąd eksportu:', err);
      toast.error('Błąd eksportu zestawienia');
    }
  };

  const toggleStatus = async (userId, currentStatus) => {
    try {
      const newStatus = currentStatus === 'rozliczony' ? 'oczekuje' : 'rozliczony';
      await rcpApi.post(`/reports/worker/${userId}/status`, {
        month,
        year,
        status: newStatus
      });
      fetchData();
    } catch (err) {
      console.error('Błąd zmiany statusu:', err);
      toast.error('Błąd zmiany statusu');
    }
  };

  const handleUploadScan = async (userId, file) => {
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('month', month);
    formData.append('year', year);

    setUploadingUserId(userId);
    try {
      await rcpApi.post(`/reports/worker/${userId}/scan`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      toast.success('Podpisany skan raportu został wgrany!');
      fetchData();
    } catch (err) {
      console.error(err);
      toast.error('Błąd wgrywania skanu: ' + (err.response?.data?.message || err.message));
    } finally {
      setUploadingUserId(null);
    }
  };

  const handleDownloadScan = async (userId, fileName) => {
    try {
      const res = await rcpApi.get(`/reports/worker/${userId}/scan?month=${month}&year=${year}`, {
        responseType: 'blob'
      });
      const url = URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName || `skan_rcp_${month}_${year}.pdf`;
      a.click();
    } catch (err) {
      console.error(err);
      toast.error('Błąd pobierania skanu: ' + (err.response?.data?.message || err.message));
    }
  };

  const handlePreviewScan = async (userId) => {
    try {
      const res = await rcpApi.get(`/reports/worker/${userId}/scan?month=${month}&year=${year}&inline=1`, {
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

  const handleDeleteScan = async (userId) => {
    if (!window.confirm('Czy na pewno chcesz usunąć podpisany skan tego pracownika za ten miesiąc?')) return;
    try {
      await rcpApi.delete(`/reports/worker/${userId}/scan`, {
        data: { month, year }
      });
      toast.success('Skan został usunięty');
      fetchData();
    } catch (err) {
      console.error(err);
      toast.error('Błąd usuwania skanu');
    }
  };

  const handleToggleApproval = async (userId, targetApprovalStatus, noteText) => {
    try {
      const res = await rcpApi.post(`/reports/worker/${userId}/approval`, {
        month,
        year,
        approvalStatus: targetApprovalStatus,
        payoutNote: noteText
      });
      toast.success(res.data.message || 'Zaktualizowano status wypłaty');
      fetchData();
    } catch (err) {
      console.error(err);
      toast.error('Błąd zatwierdzania: ' + (err.response?.data?.message || err.message));
    }
  };

  const handleBatchApprove = async () => {
    const eligibleUserIds = (data?.users || [])
      .filter(u => u.scan && u.approvalStatus !== 'zatwierdzony')
      .map(u => u.userId);

    if (eligibleUserIds.length === 0) {
      toast.error('Brak pracowników z wgranym skanem oczekujących na zatwierdzenie');
      return;
    }

    if (!window.confirm(`Czy na pewno chcesz zbiorczo zatwierdzić do wypłaty ${eligibleUserIds.length} pracowników ze skanem za ${monthNames[month - 1]} ${year}?`)) return;

    setBatchApproving(true);
    try {
      const res = await rcpApi.post('/reports/monthly/batch-approve', {
        userIds: eligibleUserIds,
        month,
        year,
        payoutNote: 'Zbiorczo zatwierdzone przez Kadry / Kierownika'
      });
      toast.success(res.data.message);
      fetchData();
    } catch (err) {
      console.error(err);
      toast.error('Błąd zbiorczego zatwierdzania');
    } finally {
      setBatchApproving(false);
    }
  };

  const cardStyle = {
    background: 'rgba(255,255,255,0.04)',
    backdropFilter: 'blur(12px)',
    border: '1px solid rgba(139, 92, 246, 0.15)',
    borderRadius: '1rem',
  };

  const barData = data?.users?.map(u => ({
    name: u.fullName?.split(' ')?.[1] || u.username,
    hours: u.totalHours,
    planned: u.plannedHours,
  })) || [];

  const totalUsers = data?.users?.length || 0;
  const withScanUsers = (data?.users || []).filter(u => !!u.scan).length;
  const approvedUsers = (data?.users || []).filter(u => u.approvalStatus === 'zatwierdzony').length;
  const pendingApprovalUsers = (data?.users || []).filter(u => !!u.scan && u.approvalStatus !== 'zatwierdzony').length;
  const withoutScanUsers = totalUsers - withScanUsers;

  const filteredUsers = (data?.users || []).filter(u => {
    const matchesSearch = !searchTerm || 
      (u.fullName && u.fullName.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (u.username && u.username.toLowerCase().includes(searchTerm.toLowerCase()));
    if (!matchesSearch) return false;

    if (filterScan === 'with_scan') return !!u.scan;
    if (filterScan === 'without_scan') return !u.scan;
    if (filterScan === 'approved') return u.approvalStatus === 'zatwierdzony';
    if (filterScan === 'pending_approval') return !!u.scan && u.approvalStatus !== 'zatwierdzony';
    return true;
  });

  return (
    <div className="space-y-5 w-full mx-auto px-1 sm:px-3">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">Raporty i Rozliczenia RCP</h1>
          <p className="text-neutral-500 dark:text-violet-300 text-sm">Zestawienie godzin, statusy rozliczeń oraz zatwierdzenia do wypłaty</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pendingApprovalUsers > 0 && (
            <button
              disabled={batchApproving}
              onClick={handleBatchApprove}
              className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl transition-all shadow-md text-sm font-bold disabled:opacity-50 active:scale-95"
              title="Zatwierdź zbiorczo do wypłaty wszystkich pracowników z wgranym skanem"
            >
              <ShieldCheck size={16} />
              {batchApproving ? 'Zatwierdzanie...' : `Zatwierdź ze skanem (${pendingApprovalUsers})`}
            </button>
          )}

          <button
            onClick={fetchData}
            className="p-2 bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-700 dark:text-violet-300 rounded-xl transition-colors border border-neutral-200 dark:border-violet-500/20"
            title="Odśwież dane"
          >
            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            onClick={exportExcel}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition-colors shadow-sm text-sm font-medium"
          >
            <Download size={16} />
            Eksportuj Zestawienie Excel
          </button>
        </div>
      </div>

      {/* Month nav + Search + Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Month selector */}
        <div style={cardStyle} className="p-2.5 flex items-center justify-between bg-white dark:bg-neutral-800/60 shadow-sm border border-neutral-200 dark:border-neutral-700 w-full sm:w-auto min-w-[300px]">
          <button onClick={prevMonth} className="p-2 rounded-lg text-neutral-600 dark:text-violet-300 hover:bg-neutral-100 dark:hover:bg-white/10 transition-colors">
            <ChevronLeft size={20} />
          </button>
          <h2 className="text-base font-bold text-neutral-900 dark:text-white px-2">
            {monthNames[month - 1]} {year}
            <span className="text-xs font-normal text-neutral-500 dark:text-neutral-400 ml-2">
              ({data?.workDays || 0} dni roboczych)
            </span>
          </h2>
          <button onClick={nextMonth} className="p-2 rounded-lg text-neutral-600 dark:text-violet-300 hover:bg-neutral-100 dark:hover:bg-white/10 transition-colors">
            <ChevronRight size={20} />
          </button>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 lg:justify-end">
          {/* Search */}
          <div className="relative w-full sm:w-64 flex-shrink-0">
            <input
              type="text"
              placeholder="Szukaj pracownika..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl pl-9 pr-3 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-blue-500 transition-colors shadow-sm"
            />
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          </div>

          {/* Scan & Approval Filters chips */}
          <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
            <button
              onClick={() => setFilterScan('all')}
              className={`px-3 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 ${
                filterScan === 'all'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-600 dark:text-neutral-300 border border-transparent hover:border-neutral-300 dark:hover:border-neutral-700'
              }`}
            >
              <User size={13} />
              Wszyscy ({totalUsers})
            </button>
            <button
              onClick={() => setFilterScan('pending_approval')}
              className={`px-3 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap ${
                filterScan === 'pending_approval'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-600 dark:text-neutral-300 border border-transparent hover:border-neutral-300 dark:hover:border-neutral-700'
              }`}
              title="Pracownicy ze skanem oczekujący na zatwierdzenie do wypłaty"
            >
              <Clock size={13} />
              Do zatwierdzenia ({pendingApprovalUsers})
            </button>
            <button
              onClick={() => setFilterScan('approved')}
              className={`px-3 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap ${
                filterScan === 'approved'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-600 dark:text-neutral-300 border border-transparent hover:border-neutral-300 dark:hover:border-neutral-700'
              }`}
            >
              <ShieldCheck size={13} />
              Wypłata OK ({approvedUsers})
            </button>
            <button
              onClick={() => setFilterScan('without_scan')}
              className={`px-3 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap ${
                filterScan === 'without_scan'
                  ? 'bg-neutral-700 text-white shadow-sm'
                  : 'bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-600 dark:text-neutral-300 border border-transparent hover:border-neutral-300 dark:hover:border-neutral-700'
              }`}
            >
              <AlertCircle size={13} />
              Bez skanu ({withoutScanUsers})
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-48">
          <div className="w-8 h-8 border-4 border-violet-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <>
          {/* Bar chart */}
          {barData.length > 0 && (
            <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} style={cardStyle} className="p-5 bg-white dark:bg-neutral-800/40 shadow-sm border border-neutral-200 dark:border-neutral-700">
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-white uppercase tracking-wider mb-4">
                Godziny pracowników — {monthNames[month - 1]} {year}
              </h2>
              <ResponsiveContainer width="100%" height={190}>
                <BarChart data={barData} margin={{ top: 5, right: 5, bottom: 5, left: -20 }}>
                  <XAxis dataKey="name" tick={{ fill: '#8b5cf6', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#8b5cf6', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: 'transparent' }}
                    contentStyle={{ background: 'var(--tw-bg-opacity, #1e293b)', border: '1px solid rgba(139,92,246,0.3)', borderRadius: '8px' }}
                    itemStyle={{ color: '#8b5cf6' }}
                    labelStyle={{ color: '#64748b', fontWeight: 'bold', marginBottom: '4px' }}
                    formatter={(v) => [`${v}h`, 'Suma godzin']}
                  />
                  <Bar dataKey="hours" radius={[4, 4, 0, 0]} name="hours">
                    {barData.map((entry, i) => (
                      <Cell
                        key={i}
                        fill={entry.hours >= entry.planned ? '#34d399' : entry.hours >= entry.planned * 0.8 ? '#fbbf24' : '#fb7185'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </motion.div>
          )}

          {/* Table */}
          <motion.div 
            initial={{ opacity: 0, y: 15 }} 
            animate={{ opacity: 1, y: 0 }} 
            transition={{ delay: 0.1 }}
            className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl shadow-sm overflow-hidden"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-neutral-50 dark:bg-neutral-900/60 border-b border-neutral-200 dark:border-neutral-700">
                    <th className="px-4 py-3 text-xs font-semibold text-neutral-500 uppercase tracking-wider">Pracownik</th>
                    <th className="px-3 py-3 text-xs font-semibold text-neutral-500 uppercase tracking-wider">Godziny / Plan</th>
                    <th className="px-3 py-3 text-xs font-semibold text-neutral-500 uppercase tracking-wider">Realizacja</th>
                    <th className="px-3 py-3 text-xs font-semibold text-neutral-500 uppercase tracking-wider">Podpisany Skan</th>
                    <th className="px-3 py-3 text-xs font-semibold text-neutral-500 uppercase tracking-wider">Wypłata / HR</th>
                    <th className="px-4 py-3 text-xs font-semibold text-neutral-500 uppercase tracking-wider text-right">Akcje</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700/60">
                  {filteredUsers.map((u, i) => {
                    const diff = u.difference;
                    const pct = u.plannedHours > 0 ? Math.round((u.totalHours / u.plannedHours) * 100) : 0;
                    const isUploading = uploadingUserId === u.userId;

                    return (
                      <tr
                        key={u.userId}
                        className="hover:bg-neutral-50 dark:hover:bg-white/[0.02] transition-colors group"
                      >
                        {/* Pracownik */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shadow-sm flex-shrink-0"
                              style={{ background: `linear-gradient(135deg, ${COLORS[i % COLORS.length]}, ${COLORS[(i + 1) % COLORS.length]})` }}>
                              {(u.fullName || u.username).charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">{u.fullName || u.username}</p>
                              <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">@{u.username}</p>
                            </div>
                          </div>
                        </td>

                        {/* Godziny / Plan */}
                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-sm font-bold text-neutral-900 dark:text-white">{u.totalHours}h</span>
                            <span className="text-xs text-neutral-400 dark:text-neutral-500 font-medium">/ {u.plannedHours}h</span>
                          </div>
                        </td>

                        {/* Realizacja */}
                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-1.5 bg-neutral-200 dark:bg-neutral-700 rounded-full overflow-hidden flex-shrink-0">
                              <div className="h-full rounded-full transition-all"
                                style={{
                                  width: `${Math.min(100, pct)}%`,
                                  background: pct >= 100 ? '#22c55e' : pct >= 80 ? '#eab308' : '#ef4444',
                                }} />
                            </div>
                            <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300 min-w-[30px]">{pct}%</span>
                            <span className={`inline-flex items-center gap-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                              diff > 0 
                                ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' 
                                : diff < 0 
                                ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' 
                                : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
                            }`}>
                              {diff > 0 ? <TrendingUp size={11} /> : diff < 0 ? <TrendingDown size={11} /> : <Minus size={11} />}
                              {diff > 0 ? '+' : ''}{diff}h
                            </span>
                          </div>
                        </td>

                        {/* Podpisany Skan & Status */}
                        <td className="px-3 py-3 whitespace-nowrap">
                          {u.scan ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => handlePreviewScan(u.userId)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-400 dark:border-emerald-800/60 hover:bg-emerald-100 transition-colors max-w-[130px]"
                                title={`Podgląd: ${u.scan.fileName}\nWgrano: ${new Date(u.scan.uploadedAt).toLocaleString('pl-PL')}`}
                              >
                                <FileCheck size={13} className="text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                                <span className="truncate">{u.scan.fileName}</span>
                              </button>
                              
                              <button
                                onClick={() => handleDownloadScan(u.userId, u.scan.fileName)}
                                className="p-1 rounded text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                                title="Pobierz skan"
                              >
                                <Download size={13} />
                              </button>

                              <button
                                onClick={() => handleDeleteScan(u.userId)}
                                className="p-1 rounded text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors"
                                title="Usuń skan"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => toggleStatus(u.userId, u.status)}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors ${
                                  u.status === 'rozliczony'
                                    ? 'bg-green-50 text-green-700 border-green-200 dark:bg-green-900/20 dark:text-green-400 dark:border-green-800 hover:bg-green-100'
                                    : 'bg-neutral-100 text-neutral-500 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                                }`}
                                title="Status rozliczenia (kliknij aby zmienić)"
                              >
                                {u.status === 'rozliczony' ? (
                                  <><CheckCircle2 size={12} className="text-green-600 dark:text-green-400" /> Zdany</>
                                ) : (
                                  <><XCircle size={12} className="text-neutral-400" /> Oczekuje</>
                                )}
                              </button>
                              <input
                                type="file"
                                accept=".pdf,image/png,image/jpeg,image/webp"
                                ref={el => fileInputRefs.current[u.userId] = el}
                                onChange={(e) => {
                                  if (e.target.files && e.target.files[0]) {
                                    handleUploadScan(u.userId, e.target.files[0]);
                                  }
                                }}
                                className="hidden"
                              />
                              <button
                                disabled={isUploading}
                                onClick={() => fileInputRefs.current[u.userId]?.click()}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors border border-dashed border-blue-300 dark:border-blue-700"
                                title="Wgraj podpisany skan"
                              >
                                {isUploading ? (
                                  <RefreshCw size={11} className="animate-spin" />
                                ) : (
                                  <Upload size={11} />
                                )}
                                Wgraj
                              </button>
                            </div>
                          )}
                        </td>

                        {/* Wypłata / HR */}
                        <td className="px-3 py-3 whitespace-nowrap">
                          {u.approvalStatus === 'zatwierdzony' ? (
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 shadow-xs"
                                title={`Zatwierdził(a): ${u.approvedByName || 'Kadry'}\nData: ${u.approvedAt ? new Date(u.approvedAt).toLocaleString('pl-PL') : ''}${u.payoutNote ? `\nNotatka: ${u.payoutNote}` : ''}`}>
                                <ShieldCheck size={13} className="text-emerald-600 dark:text-emerald-400" />
                                Do wypłaty
                              </span>
                              <button
                                onClick={() => handleToggleApproval(u.userId, 'oczekuje')}
                                className="p-1 text-neutral-400 hover:text-red-500 rounded transition-colors"
                                title="Cofnij zatwierdzenie do wypłaty"
                              >
                                <XCircle size={13} />
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => handleToggleApproval(u.userId, 'zatwierdzony', 'Raport pobrany i przekazany do wypłaty')}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                                u.scan
                                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs font-bold'
                                  : 'bg-neutral-100 dark:bg-neutral-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-neutral-600 dark:text-neutral-400 hover:text-emerald-600 border border-neutral-300 dark:border-neutral-700'
                              }`}
                              title={u.scan ? "Zatwierdź do wypłaty (skan wgrany)" : "Zatwierdź do wypłaty"}
                            >
                              <ShieldCheck size={13} />
                              Zatwierdź
                            </button>
                          )}
                        </td>

                        {/* Akcje / Szczegóły */}
                        <td className="px-4 py-3 whitespace-nowrap text-right text-sm">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => navigate(`/rcp/worker/${u.userId}`)}
                              className="px-2.5 py-1 text-xs font-semibold text-violet-700 bg-violet-50 hover:bg-violet-100 dark:text-violet-300 dark:bg-violet-900/20 dark:hover:bg-violet-900/40 rounded-lg transition-colors border border-violet-200 dark:border-violet-800/40 flex items-center gap-1"
                              title="Szczegóły pracownika"
                            >
                              <User size={13} />
                              Szczegóły
                            </button>
                            <button
                              onClick={async () => {
                                try {
                                  const res = await rcpApi.get(`/reports/worker/${u.userId}/excel?month=${month}&year=${year}`, {
                                    responseType: 'blob'
                                  });
                                  const url = URL.createObjectURL(new Blob([res.data]));
                                  const a = document.createElement('a');
                                  a.href = url;
                                  a.download = `raport_rcp_${u.username}_${month}_${year}.xlsx`;
                                  a.click();
                                  toast.success(`Pobrano raport Excel dla @${u.username}`);
                                } catch (err) {
                                  console.error('Błąd pobierania:', err);
                                  toast.error('Błąd pobierania raportu Excel');
                                }
                              }}
                              className="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 dark:text-emerald-300 dark:bg-emerald-900/20 dark:hover:bg-emerald-900/40 rounded-lg transition-colors border border-emerald-200 dark:border-emerald-800/40 flex items-center gap-1"
                              title="Pobierz indywidualny raport Excel"
                            >
                              <Download size={13} />
                              Excel
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {/* Summary */}
                <tfoot>
                  <tr className="border-t-2 border-neutral-200 dark:border-neutral-700 bg-neutral-50/80 dark:bg-neutral-900/40">
                    <td className="px-4 py-3 text-xs font-bold text-neutral-800 dark:text-neutral-200 uppercase">Suma ({filteredUsers.length} os.)</td>
                    <td className="px-3 py-3 text-sm font-bold text-neutral-900 dark:text-white">
                      {filteredUsers.reduce((s, u) => s + u.totalHours, 0).toFixed(1)}h
                      <span className="text-xs text-neutral-400 font-normal ml-1">/ {filteredUsers.reduce((s, u) => s + u.plannedHours, 0)}h</span>
                    </td>
                    <td colSpan={4} className="px-4 py-3 text-xs text-neutral-500 text-right">
                      Skany: <strong className="text-neutral-700 dark:text-neutral-300">{filteredUsers.filter(u => !!u.scan).length}</strong> / {filteredUsers.length} wgranych • Zatwierdzone do wypłaty: <strong className="text-emerald-600 dark:text-emerald-400">{filteredUsers.filter(u => u.approvalStatus === 'zatwierdzony').length}</strong>
                    </td>
                  </tr>
                </tfoot>
              </table>
              {filteredUsers.length === 0 && (
                <div className="text-center py-12 text-sm text-neutral-500">
                  Brak pracowników spełniających wybrane kryteria wyszukiwania.
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </div>
  );
};

export default ReportsPage;
