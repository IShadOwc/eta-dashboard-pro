import React, { useState, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import { toast } from 'react-hot-toast';
import {
  Trash2, RotateCcw, Search, RefreshCw, FileText, Package, ShoppingCart, Cpu, Code2, Folder,
  Paperclip, AlertTriangle, Clock, HardDrive, ChevronLeft, ChevronRight, Inbox, ShieldCheck,
  CheckSquare, Calendar
} from 'lucide-react';
import API_URL from '../config';

const TYPE_META = {
  document: { icon: FileText, color: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-900' },
  folder: { icon: Folder, color: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900' },
  product: { icon: Package, color: 'text-cyan-600 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-950/40 border-cyan-200 dark:border-cyan-900' },
  order: { icon: ShoppingCart, color: 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-900' },
  component: { icon: Cpu, color: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900' },
  software: { icon: Code2, color: 'text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/40 border-orange-200 dark:border-orange-900' },
  software_file: { icon: Paperclip, color: 'text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/40 border-orange-200 dark:border-orange-900' },
  software_iteration: { icon: Code2, color: 'text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/40 border-orange-200 dark:border-orange-900' },
  gantt_task: { icon: CheckSquare, color: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900' },
  gantt_project: { icon: Calendar, color: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-900' },
};

const RETENTION_OPTIONS = [
  { value: 7, label: '7 dni' },
  { value: 14, label: '14 dni' },
  { value: 30, label: '30 dni' },
  { value: 90, label: '90 dni' },
  { value: 0, label: 'Bez automatycznego usuwania' },
];

const formatBytes = (bytes) => {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

const timeAgo = (iso) => {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'przed chwilą';
  if (min < 60) return `${min} min temu`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} godz. temu`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? 'dzień' : 'dni'} temu`;
};

const expiryInfo = (expiresAt) => {
  if (!expiresAt) return { text: 'Bez limitu', cls: 'text-neutral-500 dark:text-neutral-400' };
  const left = new Date(expiresAt).getTime() - Date.now();
  const days = Math.ceil(left / (24 * 60 * 60 * 1000));
  if (days <= 0) return { text: 'Do usunięcia dziś', cls: 'text-red-600 dark:text-red-400 font-semibold' };
  if (days <= 3) return { text: `${days} ${days === 1 ? 'dzień' : 'dni'}`, cls: 'text-orange-600 dark:text-orange-400 font-semibold' };
  return { text: `${days} dni`, cls: 'text-neutral-600 dark:text-neutral-300' };
};

const AdminTrashTab = () => {
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({ all: 0 });
  const [typeLabels, setTypeLabels] = useState({});
  const [totalSize, setTotalSize] = useState(0);
  const [retentionDays, setRetentionDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selected, setSelected] = useState(new Set());
  const [busyId, setBusyId] = useState(null);

  const headers = useMemo(() => ({ Authorization: `Bearer ${localStorage.getItem('token')}` }), []);

  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const fetchTrash = useCallback(async () => {
    try {
      setLoading(true);
      const res = await axios.get(`${API_URL}/admin/trash`, {
        headers,
        params: { type, search: debouncedSearch, page, limit: 25 },
      });
      setItems(res.data.items || []);
      setCounts(res.data.counts || { all: 0 });
      setTypeLabels(res.data.type_labels || {});
      setTotalSize(res.data.total_size || 0);
      setRetentionDays(res.data.retention_days ?? 30);
      setTotalPages(res.data.totalPages || 1);
      setSelected(new Set());
    } catch (err) {
      console.error(err);
      toast.error('Nie udało się pobrać zawartości kosza');
    } finally {
      setLoading(false);
    }
  }, [headers, type, debouncedSearch, page]);

  useEffect(() => { fetchTrash(); }, [fetchTrash]);

  const handleRestore = async (item) => {
    try {
      setBusyId(item.id);
      const res = await axios.post(`${API_URL}/admin/trash/${item.id}/restore`, {}, { headers });
      toast.success(res.data.message || 'Przywrócono');
      if (res.data.files_missing?.length) {
        toast.error(`Brak plików w kwarantannie: ${res.data.files_missing.join(', ')}`, { duration: 7000 });
      }
      fetchTrash();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd przywracania', { duration: 7000 });
    } finally {
      setBusyId(null);
    }
  };

  const handlePurge = async (item) => {
    if (!window.confirm(`Trwale usunąć "${item.title}"?\n\nTej operacji NIE można cofnąć - dane i pliki zostaną skasowane.`)) return;
    try {
      setBusyId(item.id);
      await axios.delete(`${API_URL}/admin/trash/${item.id}`, { headers });
      toast.success('Usunięto trwale');
      fetchTrash();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd usuwania');
    } finally {
      setBusyId(null);
    }
  };

  const handleRestoreSelected = async () => {
    if (!selected.size) return;
    try {
      const res = await axios.post(`${API_URL}/admin/trash/restore-many`, { ids: [...selected] }, { headers });
      if (res.data.restored) toast.success(`Przywrócono elementów: ${res.data.restored}`);
      if (res.data.failed?.length) {
        toast.error(`Nie udało się przywrócić: ${res.data.failed.length}\n${res.data.failed[0].message}`, { duration: 8000 });
      }
      fetchTrash();
    } catch (err) {
      toast.error('Błąd przywracania zaznaczonych');
    }
  };

  const handleEmpty = async () => {
    const scope = type === 'all' ? 'CAŁY kosz' : `kosz (${typeLabels[type] || type})`;
    if (!window.confirm(`Opróżnić ${scope}?\n\nWszystkie elementy i ich pliki zostaną trwale usunięte. Tej operacji NIE można cofnąć.`)) return;
    try {
      const res = await axios.post(`${API_URL}/admin/trash/empty`, { type }, { headers });
      toast.success(`Usunięto trwale: ${res.data.purged}`);
      fetchTrash();
    } catch (err) {
      toast.error('Błąd opróżniania kosza');
    }
  };

  const handleRetentionChange = async (e) => {
    const days = parseInt(e.target.value, 10);
    try {
      await axios.put(`${API_URL}/admin/trash/settings`, { retention_days: days }, { headers });
      setRetentionDays(days);
      toast.success('Zapisano czas przechowywania');
      fetchTrash();
    } catch (err) {
      toast.error('Błąd zapisu ustawienia');
    }
  };

  const toggleSelect = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const allSelected = items.length > 0 && items.every((i) => selected.has(i.id));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(items.map((i) => i.id)));

  const typeKeys = Object.keys(typeLabels);

  return (
    <div className="space-y-6">
      {/* Nagłówek / statystyki */}
      <div className="bg-gradient-to-r from-rose-50 to-orange-50 dark:from-rose-950/30 dark:to-orange-950/20 border border-rose-200 dark:border-rose-900/60 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 rounded-lg bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-300 shrink-0">
            <ShieldCheck size={22} />
          </div>
          <div>
            <h3 className="font-bold text-neutral-900 dark:text-white">Kosz systemowy i odzyskiwanie</h3>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-0.5 max-w-2xl">
              Usunięte dokumenty, produkty, zamówienia, komponenty i projekty oprogramowania trafiają tutaj zamiast zniknąć bezpowrotnie.
              Możesz je przywrócić jednym kliknięciem wraz z powiązanymi danymi i plikami.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-3 text-sm text-neutral-700 dark:text-neutral-300 bg-white/70 dark:bg-neutral-900/50 border border-neutral-200 dark:border-neutral-700 rounded-lg px-3 py-2">
            <div className="flex items-center gap-1.5" title="Łączna liczba wpisów w koszu">
              <Trash2 size={15} className="text-neutral-500" />
              <span>Wpisy w koszu: <b className="text-neutral-900 dark:text-white">{counts.all || 0}</b></span>
            </div>
            <span className="text-neutral-300 dark:text-neutral-700">|</span>
            <div className="flex items-center gap-1.5" title="Rozmiar fizycznych plików (załączników, wersji dokumentów) przeniesionych do kwarantanny na dysku">
              <HardDrive size={15} className="text-neutral-500" />
              <span>Pliki na dysku: <b className="text-neutral-900 dark:text-white">{formatBytes(totalSize)}</b></span>
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-300 bg-white/70 dark:bg-neutral-900/50 border border-neutral-200 dark:border-neutral-700 rounded-lg px-3 py-1.5">
            <Clock size={15} className="text-neutral-500" />
            <span>Przechowuj:</span>
            <select
              value={retentionDays}
              onChange={handleRetentionChange}
              style={{ colorScheme: 'light dark' }}
              className="bg-white dark:bg-[#262626] text-neutral-900 dark:text-neutral-100 border border-neutral-300 dark:border-neutral-600 rounded px-2 py-1 text-sm outline-none focus:border-primary-500"
            >
              {RETENTION_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        </div>
      </div>

      {/* Filtry */}
      <div className="flex flex-wrap items-center gap-2">
        {[['all', 'Wszystko'], ...typeKeys.map((k) => [k, typeLabels[k]])].map(([key, label]) => (
          <button
            key={key}
            onClick={() => { setType(key); setPage(1); }}
            className={`px-3.5 py-1.5 rounded-full text-sm font-medium border transition-colors ${
              type === key
                ? 'bg-primary-600 border-primary-600 text-white shadow-sm'
                : 'bg-white dark:bg-neutral-900 border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:border-primary-400'
            }`}
          >
            {label} <span className={`ml-1 text-xs ${type === key ? 'text-white/80' : 'text-neutral-500'}`}>{counts[key] || 0}</span>
          </button>
        ))}
      </div>

      {/* Pasek akcji */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative w-full md:w-96">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Szukaj po nazwie, numerze, osobie usuwającej..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 outline-none focus:border-primary-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={fetchTrash} className="p-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800" title="Odśwież">
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            onClick={handleRestoreSelected}
            disabled={!selected.size}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white transition-colors"
          >
            <RotateCcw size={15} /> Przywróć zaznaczone{selected.size ? ` (${selected.size})` : ''}
          </button>
          <button
            onClick={handleEmpty}
            disabled={!counts.all}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold bg-red-600 hover:bg-red-500 disabled:opacity-40 disabled:cursor-not-allowed text-white transition-colors"
          >
            <Trash2 size={15} /> Opróżnij kosz
          </button>
        </div>
      </div>

      {/* Tabela */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
        {items.length === 0 && !loading ? (
          <div className="py-16 text-center">
            <Inbox size={44} className="mx-auto text-neutral-300 dark:text-neutral-600 mb-3" />
            <p className="text-neutral-700 dark:text-neutral-300 font-medium">Kosz jest pusty</p>
            <p className="text-sm text-neutral-500 mt-1">Usunięte elementy pojawią się tutaj i będą czekać na przywrócenie.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-neutral-50 dark:bg-neutral-800/60 text-neutral-600 dark:text-neutral-400 text-xs uppercase tracking-wide">
                <tr>
                  <th className="p-3 w-10"><input type="checkbox" checked={allSelected} onChange={toggleAll} className="w-4 h-4 rounded" /></th>
                  <th className="p-3 text-left">Element</th>
                  <th className="p-3 text-left">Usunął(a)</th>
                  <th className="p-3 text-left">Kiedy</th>
                  <th className="p-3 text-left">Zawartość</th>
                  <th className="p-3 text-left">Auto-usunięcie za</th>
                  <th className="p-3 text-right">Akcje</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {items.map((item) => {
                  const meta = TYPE_META[item.entity_type] || TYPE_META.document;
                  const Icon = meta.icon;
                  const exp = expiryInfo(item.expires_at);
                  const parsedSummary = typeof item.summary === 'string'
                    ? (() => { try { return JSON.parse(item.summary); } catch { return {}; } })()
                    : item.summary;
                  const summary = (parsedSummary && typeof parsedSummary === 'object' && !Array.isArray(parsedSummary))
                    ? Object.entries(parsedSummary)
                    : [];
                  return (
                    <tr key={item.id} className={`hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors ${selected.has(item.id) ? 'bg-primary-50/50 dark:bg-primary-950/20' : ''}`}>
                      <td className="p-3"><input type="checkbox" checked={selected.has(item.id)} onChange={() => toggleSelect(item.id)} className="w-4 h-4 rounded" /></td>
                      <td className="p-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`p-2 rounded-lg border shrink-0 ${meta.color}`}><Icon size={16} /></div>
                          <div className="min-w-0">
                            <div className="font-medium text-neutral-900 dark:text-neutral-100 truncate max-w-md" title={item.title}>{item.title}</div>
                            <div className="text-xs text-neutral-500 truncate max-w-md">
                              <span className="font-semibold">{item.type_label}</span>{item.subtitle ? ` • ${item.subtitle}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="p-3 text-neutral-700 dark:text-neutral-300">{item.deleted_by || '—'}</td>
                      <td className="p-3 whitespace-nowrap">
                        <div className="text-neutral-800 dark:text-neutral-200">{new Date(item.createdAt).toLocaleString('pl-PL')}</div>
                        <div className="text-xs text-neutral-500">{timeAgo(item.createdAt)}</div>
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-1.5 max-w-xs">
                          {summary.map(([k, v]) => (
                            <span key={k} className="text-[11px] px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700">{k}: {v}</span>
                          ))}
                          {item.file_count > 0 && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 flex items-center gap-1">
                              <Paperclip size={10} /> {item.file_count} {item.file_count === 1 ? 'plik' : 'plików'} • {formatBytes(item.total_size)}
                            </span>
                          )}
                          {!summary.length && !item.file_count && <span className="text-xs text-neutral-400">—</span>}
                        </div>
                      </td>
                      <td className={`p-3 whitespace-nowrap ${exp.cls}`}>{exp.text}</td>
                      <td className="p-3">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => handleRestore(item)}
                            disabled={busyId === item.id}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 disabled:opacity-50 transition-colors"
                          >
                            <RotateCcw size={13} /> Przywróć
                          </button>
                          <button
                            onClick={() => handlePurge(item)}
                            disabled={busyId === item.id}
                            className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 transition-colors"
                            title="Usuń trwale"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-neutral-200 dark:border-neutral-800 text-sm text-neutral-600 dark:text-neutral-400">
            <span>Strona {page} z {totalPages}</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="p-1.5 rounded border border-neutral-300 dark:border-neutral-700 disabled:opacity-40"><ChevronLeft size={16} /></button>
              <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="p-1.5 rounded border border-neutral-300 dark:border-neutral-700 disabled:opacity-40"><ChevronRight size={16} /></button>
            </div>
          </div>
        )}
      </div>

      <p className="flex items-start gap-2 text-xs text-neutral-500 dark:text-neutral-400">
        <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-500" />
        Elementy są automatycznie usuwane trwale po upływie ustawionego czasu. Przywrócenie nie powiedzie się, jeśli obiekt o tym samym ID został w międzyczasie odtworzony.
      </p>
    </div>
  );
};

export default AdminTrashTab;
