import React, { useState, useEffect, useRef } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Server, HardDrive, Database, Activity, Clock, Cpu, Network, CheckCircle, XCircle, AlertCircle, RefreshCw, Archive, Thermometer, Terminal, Play, Mail } from 'lucide-react';
import axios from 'axios';
import { toast } from 'react-hot-toast';
import API_URL from '../config';
import useAuthStore from '../store/authStore';

const ServerPage = () => {
  const { hasPermission } = useAuthStore();
  const canWrite = hasPermission('server', 'write');
  const [stats, setStats] = useState([]);
  const [disks, setDisks] = useState([]);
  const [backups, setBackups] = useState([]);
  const [serverInfo, setServerInfo] = useState(null);
  const [mailQuota, setMailQuota] = useState(null);
  const [mailQuotaLoading, setMailQuotaLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupStatus, setBackupStatus] = useState(null);
  const backupPollRef = useRef(null);

  const stopBackupPolling = () => {
    if (backupPollRef.current) {
      clearInterval(backupPollRef.current);
      backupPollRef.current = null;
    }
  };

  const startBackupPolling = (notifyOnFinish = true) => {
    stopBackupPolling();
    setBackupLoading(true);
    backupPollRef.current = setInterval(async () => {
      try {
        const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
        const { data: status } = await axios.get(`${API_URL}/server/backups/status`, {
          headers,
          silentNetworkError: true,
        });
        setBackupStatus(status);

        if (!status.inProgress) {
          stopBackupPolling();
          setBackupLoading(false);
          setBackupStatus(null);

          const backupsRes = await axios.get(`${API_URL}/server/backups`, { headers });
          setBackups(backupsRes.data);

          if (notifyOnFinish) {
            if (status.lastError) {
              toast.error(`Błąd podczas wykonywania backupu: ${status.lastError}`);
            } else {
              toast.success('Backup baz danych wykonany pomyślnie!');
            }
          }
        }
      } catch (err) {
        // Ignoruj przejściowe błędy sieci podczas sprawdzania statusu
      }
    }, 2000);
  };

  const fetchStats = async () => {
    if (document.hidden || navigator.onLine === false) return;
    try {
      const response = await axios.get(`${API_URL}/server/stats`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        silentNetworkError: true,
      });
      setStats(response.data);
    } catch (error) {
      if (error?.code !== 'ERR_NETWORK') {
        console.error('Błąd pobierania statystyk:', error);
      }
    }
  };

  const fetchMailQuotaData = async (force = false) => {
    try {
      setMailQuotaLoading(true);
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      const res = await axios.get(`${API_URL}/server/mail-quota${force ? '?force=true' : ''}`, { headers });
      setMailQuota(res.data);
      if (force) toast.success('Odświeżono zajętość skrzynki IMAP');
    } catch (error) {
      console.error('Błąd pobierania zajętości skrzynki IMAP:', error);
      if (force) toast.error('Nie udało się odświeżyć zajętości poczty');
    } finally {
      setMailQuotaLoading(false);
    }
  };

  const fetchInitialData = async () => {
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      const [disksRes, backupsRes, infoRes, mailRes, backupStatusRes] = await Promise.all([
        axios.get(`${API_URL}/server/disks`, { headers }),
        axios.get(`${API_URL}/server/backups`, { headers }),
        axios.get(`${API_URL}/server/info`, { headers }),
        axios.get(`${API_URL}/server/mail-quota`, { headers }).catch(() => ({ data: null })),
        axios.get(`${API_URL}/server/backups/status`, { headers }).catch(() => ({ data: null }))
      ]);
      setDisks(disksRes.data);
      setBackups(backupsRes.data);
      setServerInfo(infoRes.data);
      if (mailRes && mailRes.data) {
        setMailQuota(mailRes.data);
      }
      if (backupStatusRes?.data?.inProgress) {
        setBackupStatus(backupStatusRes.data);
        startBackupPolling(true);
      }
    } catch (error) {
      console.error('Błąd pobierania danych serwera:', error);
      toast.error('Nie udało się załadować niektórych danych serwera');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInitialData();
    fetchStats(); // pierwsze pobranie

    // Pobieraj statystyki co 5 sekund
    const intervalId = setInterval(() => {
      if (document.hidden || navigator.onLine === false) return;
      fetchStats();
      // Odświeżaj info serwera nieco rzadziej (co 15s) np. dla Top Procesów
      if (Math.random() < 0.3) {
        axios.get(`${API_URL}/server/info`, { 
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
          silentNetworkError: true,
        }).then(res => setServerInfo(res.data)).catch((err) => {
          if (err?.code !== 'ERR_NETWORK') console.error(err);
        });
      }
    }, 5000);
    return () => {
      clearInterval(intervalId);
      stopBackupPolling();
    };
  }, []);

  const handleTriggerBackup = async () => {
    setBackupLoading(true);
    try {
      const { data } = await axios.post(`${API_URL}/server/backups/trigger`, {}, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      toast.success(data?.alreadyRunning ? 'Backup już trwa w tle...' : 'Backup uruchomiony w tle — postęp jest monitorowany.');
      if (data?.status) setBackupStatus(data.status);
      startBackupPolling(true);
    } catch (error) {
      console.error(error);
      toast.error('Błąd podczas uruchamiania backupu');
      setBackupLoading(false);
    }
  };

  const formatBytes = (bytes) => {
    if (!bytes || bytes === 0) return '0 B';
    const sign = bytes < 0 ? '-' : '';
    const abs = Math.abs(bytes);
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(Math.floor(Math.log(abs) / Math.log(k)), sizes.length - 1);
    return sign + parseFloat((abs / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const formatUptime = (seconds) => {
    const days = Math.floor(seconds / (3600 * 24));
    const hours = Math.floor((seconds % (3600 * 24)) / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    return `${days}d ${hours}h ${mins}m`;
  };

  if (loading) {
    return <div className="p-8 flex justify-center"><div className="animate-spin text-primary-500"><RefreshCw size={32} /></div></div>;
  }

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-3">
            <Server className="text-primary-500" /> 
            Monitor Serwera
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Szczegółowy wgląd w architekturę serwera ({serverInfo?.os})
          </p>
        </div>
      </div>

      {/* Górne kafelki podsumowujące */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-neutral-800 rounded-xl p-4 border border-neutral-200 dark:border-neutral-700 shadow-sm flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <Cpu size={16} />
            </div>
            <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400">CPU</span>
          </div>
          <p className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 truncate" title={serverInfo?.cpu}>
            {serverInfo?.cpu}
          </p>
          {serverInfo?.temp && (
            <p className="text-xs text-neutral-500 mt-1 flex items-center gap-1">
              <Thermometer size={12} className="text-red-400" /> Temp: {serverInfo.temp}°C
            </p>
          )}
        </div>

        <div className="bg-white dark:bg-neutral-800 rounded-xl p-4 border border-neutral-200 dark:border-neutral-700 shadow-sm flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-8 h-8 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center text-green-600 dark:text-green-400">
              <Clock size={16} />
            </div>
            <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400">Czas Działania</span>
          </div>
          <p className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
            {formatUptime(serverInfo?.uptime || 0)}
          </p>
        </div>

        <div className="bg-white dark:bg-neutral-800 rounded-xl p-4 border border-neutral-200 dark:border-neutral-700 shadow-sm flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-8 h-8 rounded-full bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center text-purple-600 dark:text-purple-400">
              <Activity size={16} />
            </div>
            <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400">Pamięć SWAP</span>
          </div>
          <p className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
            {formatBytes(serverInfo?.memory?.swapUsed || 0)} / {formatBytes(serverInfo?.memory?.swapTotal || 0)}
          </p>
          <div className="w-full bg-neutral-200 dark:bg-neutral-700 rounded-full h-1.5 mt-2">
            <div 
              className="bg-purple-500 h-1.5 rounded-full" 
              style={{ width: `${serverInfo?.memory?.swapTotal ? ((serverInfo.memory.swapUsed / serverInfo.memory.swapTotal) * 100) : 0}%` }}
            />
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-800 rounded-xl p-4 border border-neutral-200 dark:border-neutral-700 shadow-sm flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-8 h-8 rounded-full bg-orange-100 dark:bg-orange-900/30 flex items-center justify-center text-orange-600 dark:text-orange-400">
              <Network size={16} />
            </div>
            <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400">Ruch Sieciowy</span>
          </div>
          {stats.length > 0 ? (
            <p className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-3 text-sm">
              <span className="flex items-center gap-0.5 text-green-600 font-medium">▼ {stats[stats.length - 1].rx} MB/s</span>
              <span className="flex items-center gap-0.5 text-blue-600 font-medium">▲ {stats[stats.length - 1].tx} MB/s</span>
            </p>
          ) : (
            <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Brak danych</p>
          )}
        </div>

        <div className="bg-white dark:bg-neutral-800 rounded-xl p-4 border border-neutral-200 dark:border-neutral-700 shadow-sm flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-8 h-8 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <Mail size={16} />
            </div>
            <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400">Poczta (dashboard@)</span>
          </div>
          <p className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
            {mailQuota && !mailQuota.unavailable
              ? `${formatBytes(mailQuota.usedBytes)} / ${formatBytes(mailQuota.totalBytes)}`
              : mailQuota?.unavailable
                ? 'Brak uprawnień'
                : 'Brak danych'}
          </p>
          <div className="w-full bg-neutral-200 dark:bg-neutral-700 rounded-full h-1.5 mt-2">
            <div 
              className={`h-1.5 rounded-full ${
                (mailQuota?.percentage || 0) > 85 ? 'bg-red-500' : (mailQuota?.percentage || 0) > 70 ? 'bg-yellow-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.max(mailQuota?.percentage || 0, 1)}%` }}
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Główna sekcja wykresów i procesów */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm p-5">
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-4 flex items-center gap-2">
              <Activity size={20} className="text-primary-500" />
              Obciążenie zasobów CPU / RAM (Live)
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorCpu" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorRam" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e5e5" />
                  <XAxis dataKey="time" minTickGap={30} tick={{fill: '#888', fontSize: 12}} />
                  <YAxis tick={{fill: '#888', fontSize: 12}} domain={[0, 100]} unit="%" />
                  <Tooltip contentStyle={{ backgroundColor: 'rgba(255, 255, 255, 0.9)', borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)' }} />
                  <Area type="monotone" dataKey="cpu" name="CPU (%)" stroke="#3b82f6" fillOpacity={1} fill="url(#colorCpu)" strokeWidth={2} isAnimationActive={false} />
                  <Area type="monotone" dataKey="ram" name="RAM (%)" stroke="#10b981" fillOpacity={1} fill="url(#colorRam)" strokeWidth={2} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
          
          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm p-5">
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-4 flex items-center gap-2">
              <Terminal size={20} className="text-neutral-500" />
              Top Procesy (Najbardziej obciążające)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-neutral-500 uppercase bg-neutral-50 dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700">
                  <tr>
                    <th className="px-4 py-2">PID</th>
                    <th className="px-4 py-2">Nazwa procesu</th>
                    <th className="px-4 py-2 text-right">CPU (%)</th>
                    <th className="px-4 py-2 text-right">RAM (%)</th>
                  </tr>
                </thead>
                <tbody>
                  {serverInfo?.topProcesses?.map((proc) => (
                    <tr key={proc.pid} className="border-b border-neutral-100 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                      <td className="px-4 py-2 font-mono text-neutral-500">{proc.pid}</td>
                      <td className="px-4 py-2 font-medium text-neutral-900 dark:text-neutral-100 truncate max-w-[200px]">{proc.name}</td>
                      <td className="px-4 py-2 text-right text-blue-600 font-semibold">{proc.cpu}%</td>
                      <td className="px-4 py-2 text-right text-green-600 font-semibold">{proc.mem}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Sekcja boczna (Dyski i Backupy) */}
        <div className="space-y-6">
          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm p-5">
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-4 flex items-center gap-2">
              <HardDrive size={20} className="text-purple-500" />
              Przestrzeń Dysku
            </h2>
            <div className="space-y-5">
              {disks.map((disk, idx) => {
                const isSystem = disk.mount === '/' || disk.mount === 'C:';
                return (
                  <div key={idx}>
                    <div className="flex justify-between items-end mb-1.5">
                      <div>
                        <span className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                          {isSystem ? 'System (Root)' : disk.mount}
                        </span>
                      </div>
                      <div className="text-xs">
                        <span className="font-medium text-neutral-900 dark:text-neutral-100">{formatBytes(disk.used)}</span>
                        <span className="text-neutral-500"> / {formatBytes(disk.size)}</span>
                      </div>
                    </div>
                    <div className="w-full bg-neutral-200 dark:bg-neutral-700 rounded-full h-2">
                      <div 
                        className={`h-2 rounded-full ${disk.use > 85 ? 'bg-red-500' : disk.use > 70 ? 'bg-yellow-500' : 'bg-primary-500'}`}
                        style={{ width: `${disk.use}%` }}
                      ></div>
                    </div>
                    <div className="text-[10px] text-neutral-400 mt-1 text-right">{Math.round(disk.use)}% zajęte ({disk.fs})</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Karta Zajętości Skrzynki Pocztowej IMAP */}
          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                <Mail size={20} className="text-orange-500" />
                Zajętość Poczty E-mail
              </h2>
              <button
                type="button"
                onClick={() => fetchMailQuotaData(true)}
                disabled={mailQuotaLoading}
                className="p-1.5 text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors"
                title="Odśwież zajętość skrzynki IMAP"
              >
                <RefreshCw size={14} className={mailQuotaLoading ? 'animate-spin text-orange-500' : ''} />
              </button>
            </div>

            {mailQuota && mailQuota.unavailable ? (
              <div className="space-y-3 py-2">
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300">
                  <AlertCircle size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div>
                    <div className="font-semibold">{mailQuota.email} — brak odczytu zajętości</div>
                    <p className="mt-1 text-[11px] opacity-90">{mailQuota.reason}</p>
                  </div>
                </div>
                <div className="text-[10px] text-neutral-400 dark:text-neutral-500 flex justify-between items-center pt-1">
                  <span>Protokół: {mailQuota.protocol}</span>
                  <span>Odczyt: {new Date(mailQuota.updatedAt).toLocaleTimeString('pl-PL')}</span>
                </div>
              </div>
            ) : mailQuota ? (
              <div className="space-y-4">
                <div>
                  <div className="flex justify-between items-end mb-1.5">
                    <div>
                      <span className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                        {mailQuota.email}
                      </span>
                      <span className="block text-[11px] text-neutral-400 dark:text-neutral-500">
                        {mailQuota.host} • Port {mailQuota.port} ({mailQuota.protocol})
                      </span>
                    </div>
                    <div className="text-xs text-right">
                      <span className="font-medium text-neutral-900 dark:text-neutral-100">
                        {formatBytes(mailQuota.usedBytes)}
                      </span>
                      <span className="text-neutral-500"> / {formatBytes(mailQuota.totalBytes)}</span>
                    </div>
                  </div>

                  {/* Pasek postępu */}
                  <div className="w-full bg-neutral-200 dark:bg-neutral-700 rounded-full h-2.5 overflow-hidden">
                    <div 
                      className={`h-2.5 rounded-full transition-all duration-500 ${
                        mailQuota.percentage > 85 
                          ? 'bg-red-500' 
                          : mailQuota.percentage > 70 
                            ? 'bg-amber-500' 
                            : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.max(mailQuota.percentage, 0.5)}%` }}
                    />
                  </div>
                  <div className="flex justify-between items-center text-[11px] text-neutral-500 mt-1.5">
                    <span>Wykorzystanie: <strong>{mailQuota.percentage}%</strong></span>
                    <span>Dostępne: <strong>{formatBytes(mailQuota.freeBytes)}</strong></span>
                  </div>
                </div>

                {/* Kafelki parametrów */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-700/60 text-xs">
                  <div className="bg-neutral-50 dark:bg-neutral-900/40 p-2.5 rounded-lg border border-neutral-100 dark:border-neutral-700/60">
                    <div className="text-neutral-400 text-[10px] uppercase font-semibold">Skrzynka / Quota</div>
                    <div className="font-medium text-neutral-800 dark:text-neutral-200 mt-0.5 truncate">{mailQuota.mailbox} ({mailQuota.quotaName})</div>
                  </div>
                  <div className="bg-neutral-50 dark:bg-neutral-900/40 p-2.5 rounded-lg border border-neutral-100 dark:border-neutral-700/60">
                    <div className="text-neutral-400 text-[10px] uppercase font-semibold">Status limitu</div>
                    <div className={`font-semibold mt-0.5 flex items-center gap-1 ${
                      mailQuota.status === 'OK' 
                        ? 'text-emerald-600 dark:text-emerald-400' 
                        : mailQuota.status === 'WARNING' 
                          ? 'text-amber-600 dark:text-amber-400' 
                          : 'text-red-600 dark:text-red-400'
                    }`}>
                      <CheckCircle size={13} />
                      {mailQuota.status === 'OK' ? 'W normie (OK)' : mailQuota.status}
                    </div>
                  </div>
                </div>

                <div className="text-[10px] text-neutral-400 dark:text-neutral-500 flex justify-between items-center pt-1">
                  <span>Protokół: {mailQuota.protocol || 'IMAP GETQUOTAROOT'}</span>
                  <span>Odczyt: {new Date(mailQuota.updatedAt).toLocaleTimeString('pl-PL')}</span>
                </div>
              </div>
            ) : (
              <div className="py-6 text-center text-xs text-neutral-400">
                {mailQuotaLoading ? 'Odczytywanie zajętości skrzynki IMAP...' : 'Brak danych o zajętości poczty'}
              </div>
            )}
          </div>

        </div>
      </div>

      {/* Zmodernizowana Sekcja Backupów */}
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm p-6 mt-8">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
          <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <Database size={20} className="text-primary-500" />
            Zarządzanie Kopiami Zapasowymi
          </h2>
          {canWrite && (
            <button 
              onClick={handleTriggerBackup}
              disabled={backupLoading}
              className="bg-primary-600 hover:bg-primary-700 text-white py-2 px-5 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:bg-primary-400 disabled:cursor-not-allowed shadow-sm"
            >
              {backupLoading ? <RefreshCw className="animate-spin" size={16} /> : <Play size={16} fill="currentColor" />}
              {backupLoading ? `Trwa backup (${backupStatus?.percent ?? 0}%)...` : 'Uruchom kopię zapasową (SQL)'}
            </button>
          )}
        </div>

        {backupLoading && (
          <div className="mb-6 p-4 rounded-xl bg-primary-50/70 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800/60">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                <RefreshCw className="animate-spin text-primary-500 flex-shrink-0" size={16} />
                <span>
                  {backupStatus?.currentStep
                    ? `Etap ${backupStatus.currentStepIndex || 1}/${backupStatus.totalSteps || 3}: ${backupStatus.currentStep}`
                    : 'Uruchamianie procedury kopii zapasowej...'}
                </span>
              </div>
              <span className="text-sm font-bold text-primary-600 dark:text-primary-400">
                {backupStatus?.percent ?? 0}%
              </span>
            </div>
            <div className="w-full bg-neutral-200 dark:bg-neutral-700 rounded-full h-2.5 overflow-hidden">
              <div
                className="h-2.5 rounded-full bg-primary-500 transition-all duration-500 ease-out"
                style={{ width: `${Math.max(backupStatus?.percent ?? 2, 2)}%` }}
              />
            </div>
            {backupStatus?.stepDetail && (
              <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-2">
                {backupStatus.stepDetail}
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {backups.map((backupTarget, idx) => {
            const hasBackup = backupTarget.status === 'OK' && backupTarget.latest;
            const isError = backupTarget.status === 'ERROR';
            const diffSize = hasBackup && backupTarget.previous ? backupTarget.latest.size - backupTarget.previous.size : 0;
            const diffPercent = hasBackup && backupTarget.previous ? (diffSize / backupTarget.previous.size) * 100 : 0;
            const hoursAgo = backupTarget.latest?.createdAt
              ? Math.round((new Date() - new Date(backupTarget.latest.createdAt)) / (1000 * 60 * 60) * 10) / 10
              : 0;
            const isNas = backupTarget.name === 'NAS' || backupTarget.type === 'nas_status';
            const nasMeta = backupTarget.nasMeta;
            const formatDuration = (sec) => {
              if (sec === null || sec === undefined) return '-';
              const m = Math.floor(sec / 60);
              const s = sec % 60;
              return m > 0 ? `${m}m ${s}s` : `${s}s`;
            };

            return (
              <div key={idx} className="bg-neutral-50 dark:bg-neutral-900/50 rounded-lg p-5 border border-neutral-100 dark:border-neutral-700/80 shadow-sm hover:shadow-md transition-shadow">
                <h3 className="text-neutral-900 dark:text-neutral-100 font-semibold flex items-center gap-2 mb-4">
                  {isNas ? <Server size={18} className="text-blue-500" /> : <Database size={18} className="text-primary-500" />} 
                  <span>{backupTarget.label || backupTarget.name}</span>
                </h3>
                
                {hasBackup ? (
                  <>
                    <div className={`flex items-center gap-1.5 font-medium mb-4 ${hoursAgo > 24 ? 'text-yellow-600 dark:text-yellow-500' : 'text-green-600 dark:text-green-500'}`}>
                      <CheckCircle size={16} /> {hoursAgo > 24 ? 'PRZESTARZAŁY' : 'ZABEZPIECZONE (OK)'}
                    </div>
                    <div className="space-y-2.5 text-sm text-neutral-600 dark:text-neutral-400">
                      <p className="flex items-center gap-2.5"><Clock size={16} className="text-neutral-400 dark:text-neutral-500" /> {new Date(backupTarget.latest.createdAt).toLocaleString('sv-SE')}</p>
                      <p className="flex items-center gap-2.5"><HardDrive size={16} className="text-neutral-400 dark:text-neutral-500" /> Rozmiar: <span className="font-medium text-neutral-900 dark:text-neutral-200">{backupTarget.latest.sizeLabel || formatBytes(backupTarget.latest.size)}</span></p>
                      <p className="flex items-center gap-2.5"><Archive size={16} className="text-neutral-400 dark:text-neutral-500" /> Wiek: {hoursAgo}h temu</p>
                      
                      {isNas && nasMeta ? (
                        <div className="mt-4 pt-3 border-t border-neutral-200 dark:border-neutral-700/50 space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span className="text-neutral-500">Storage:</span>
                            <span className="font-mono font-medium text-neutral-800 dark:text-neutral-200">{nasMeta.storage || '-'}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-neutral-500">VMID:</span>
                            <span className="font-mono font-medium text-neutral-800 dark:text-neutral-200">{nasMeta.vmid ?? '-'}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-neutral-500">Czas trwania:</span>
                            <span className="font-medium text-neutral-800 dark:text-neutral-200">{formatDuration(nasMeta.duration_s)}</span>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-4 pt-3 border-t border-neutral-200 dark:border-neutral-700/50 flex flex-col gap-1 text-xs">
                          <span className="text-neutral-500 uppercase tracking-wider font-semibold">Zmiana względem wczoraj:</span> 
                          <span className={`font-medium text-sm ${diffSize > 0 ? 'text-red-500' : diffSize < 0 ? 'text-green-500' : 'text-neutral-600 dark:text-neutral-400'}`}>
                            {diffSize > 0 ? '+' : ''}{formatBytes(diffSize)} ({diffSize > 0 ? '+' : ''}{diffPercent.toFixed(2)}%)
                          </span>
                        </div>
                      )}
                    </div>
                  </>
                ) : isError ? (
                  <>
                    <div className="flex items-center gap-1.5 text-red-500 font-medium mb-3">
                      <XCircle size={16} /> BŁĄD BACKUPU
                    </div>
                    <div className="space-y-1.5 text-xs text-neutral-600 dark:text-neutral-400">
                      {backupTarget.latest?.createdAt && (
                        <p className="flex items-center gap-2"><Clock size={14} className="text-neutral-400" /> {new Date(backupTarget.latest.createdAt).toLocaleString('sv-SE')}</p>
                      )}
                      {nasMeta?.storage && <p>Storage: <span className="font-mono text-neutral-800 dark:text-neutral-200">{nasMeta.storage}</span> {nasMeta.vmid != null ? `(VM ${nasMeta.vmid})` : ''}</p>}
                      {nasMeta?.error && (
                        <p className="text-red-500 dark:text-red-400 break-words mt-2">{nasMeta.error}</p>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-1.5 text-red-500 font-medium mb-3">
                      <XCircle size={16} /> BRAK KOPII
                    </div>
                    <p className="text-sm text-neutral-500">
                      {isNas ? 'Nie znaleziono pliku statusu NAS (backup-status.json).' : 'Katalog docelowy jest pusty lub nie istnieje.'}
                    </p>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default ServerPage;
