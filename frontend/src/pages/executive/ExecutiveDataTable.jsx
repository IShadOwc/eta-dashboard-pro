import React, { useState, useMemo } from 'react';
import {
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Eye,
  MessageSquareWarning,
  Paperclip,
  Download
} from 'lucide-react';
import { exportDrilldownToExcel } from './executiveExportUtils';

// Jednolita kolorystyka statusów w całym Panelu Zarządu
export const getUnifiedStatusBadgeClass = (status) => {
  const s = String(status || '').toLowerCase();
  if (
    s.includes('otwart') ||
    s.includes('nowe') ||
    s.includes('w przygotowaniu') ||
    s.includes('wycen')
  ) {
    return 'bg-primary-100 text-primary-800 dark:bg-primary-900/40 dark:text-primary-300 border-primary-200 dark:border-primary-800/60';
  }
  if (
    s.includes('realizacj') ||
    s.includes('potwierdz') ||
    s.includes('diagnost') ||
    s.includes('ofert') ||
    s.includes('negocjac')
  ) {
    return 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border-blue-200 dark:border-blue-800/60';
  }
  if (s.includes('wyproduk') || s.includes('wysłan') || s.includes('weryfikac')) {
    return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border-amber-200 dark:border-amber-800/60';
  }
  if (
    s.includes('zakończ') ||
    s.includes('zamknięt') ||
    s.includes('dostarcz') ||
    s.includes('zainstal') ||
    s.includes('gotowy') ||
    s.includes('aktywn') ||
    s.includes('zamówienie')
  ) {
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60';
  }
  if (s.includes('anulow') || s.includes('odrzuc') || s.includes('wyłącz') || s.includes('przekrocz')) {
    return 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300 border-rose-200 dark:border-rose-800/60';
  }
  return 'bg-neutral-100 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-neutral-600';
};

/**
 * Uniwersalna, jednolita tabela danych z filtrami statusów, wyszukiwarką,
 * sortowaniem rosnąco/malejąco po dowolnej kolumnie, podglądem szczegółów i prośbą o weryfikację.
 */
const ExecutiveDataTable = ({
  title,
  subtitle,
  rows = [],
  columns = [],
  statusFilterKey = 'status',
  defaultSortKey = 'status_rank',
  defaultSortDir = 'asc',
  onInspectRow,
  onVerifyRow,
  maxHeightClass = 'max-h-[480px]',
  compact = false
}) => {
  const [search, setSearch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [sortKey, setSortKey] = useState(defaultSortKey);
  const [sortDir, setSortDir] = useState(defaultSortDir); // 'asc' | 'desc'

  // Wyciągnięcie unikalnych statusów uporządkowanych wg kanonicznego status_rank
  const statusOptions = useMemo(() => {
    if (!statusFilterKey) return [];
    const map = new Map();
    rows.forEach((r) => {
      const val = r[statusFilterKey];
      if (!val) return;
      const existing = map.get(val);
      const rank = r.status_rank ?? 99;
      if (!existing) {
        map.set(val, { value: val, count: 1, rank });
      } else {
        existing.count += 1;
        existing.rank = Math.min(existing.rank, rank);
      }
    });
    return Array.from(map.values()).sort((a, b) => a.rank - b.rank || a.value.localeCompare(b.value, 'pl'));
  }, [rows, statusFilterKey]);

  const sortableOptions = useMemo(() => {
    const opts = [];
    if (rows.some((r) => r.status_rank !== undefined)) {
      opts.push({ key: 'status_rank', label: 'Hierarchia statusu (od otwartych)' });
    }
    columns.forEach((c) => {
      if (c.sortable !== false) {
        opts.push({ key: c.sortKey || c.key, label: c.label });
      }
    });
    return opts;
  }, [columns, rows]);

  const processedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = rows.filter((r) => {
      if (statusFilterKey && selectedStatus !== 'ALL' && r[statusFilterKey] !== selectedStatus) {
        return false;
      }
      if (!q) return true;
      return Object.values(r || {}).some((v) =>
        String(v ?? '').toLowerCase().includes(q)
      );
    });

    const sorted = [...filtered].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];

      if (av === bv) {
        // Drugorzędny deterministyczny klucz: data malejąco, potem ID
        return String(b.date || '').localeCompare(String(a.date || '')) || (Number(b.id) || 0) - (Number(a.id) || 0);
      }
      if (av === null || av === undefined || av === '' || av === '—') return 1;
      if (bv === null || bv === undefined || bv === '' || bv === '—') return -1;

      let cmp = 0;
      if (typeof av === 'number' && typeof bv === 'number') {
        cmp = av - bv;
      } else {
        const numA = Number(av);
        const numB = Number(bv);
        if (!Number.isNaN(numA) && !Number.isNaN(numB) && String(av).trim() !== '' && String(bv).trim() !== '') {
          cmp = numA - numB;
        } else {
          cmp = String(av).localeCompare(String(bv), 'pl', { numeric: true, sensitivity: 'base' });
        }
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [rows, search, statusFilterKey, selectedStatus, sortKey, sortDir]);

  const handleHeaderSort = (col) => {
    if (col.sortable === false) return;
    const key = col.sortKey || col.key;
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  return (
    <div className="rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-sm overflow-hidden flex flex-col">
      {/* Górny pasek tytułu i eksportu */}
      {(title || subtitle) && (
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-700 flex flex-wrap items-center justify-between gap-3">
          <div>
            {title && (
              <h3 className="text-sm sm:text-base font-bold text-neutral-900 dark:text-white">
                {title}{' '}
                <span className="text-xs font-semibold text-neutral-400">({processedRows.length})</span>
              </h3>
            )}
            {subtitle && (
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{subtitle}</p>
            )}
          </div>

          <button
            type="button"
            onClick={() => exportDrilldownToExcel(title || 'Zestawienie', columns, processedRows)}
            className="px-3 py-1.5 rounded-xl bg-neutral-100 dark:bg-neutral-700 hover:bg-primary-50 dark:hover:bg-primary-900/30 text-neutral-700 dark:text-neutral-200 hover:text-primary-600 dark:hover:text-primary-400 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download size={13} />
            Eksportuj tabelę (.xlsx)
          </button>
        </div>
      )}

      {/* Pasek filtrowania, pigułek statusu oraz jawnego sortowania (od najmniejszego / największego) */}
      <div className="px-5 py-3 bg-neutral-50/90 dark:bg-neutral-900/50 border-b border-neutral-200 dark:border-neutral-700 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Wyszukiwarka */}
          <div className="relative flex-1 min-w-[210px] max-w-md">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Szukaj po numerze, nazwie, kliencie, lokalizacji..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-xs text-neutral-900 dark:text-white placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>

          {/* Kontrolka Sortowania */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-neutral-500 dark:text-neutral-400 hidden sm:inline">Sortuj wg:</span>
            <select
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 focus:outline-none focus:ring-2 focus:ring-primary-500 cursor-pointer"
            >
              {sortableOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
              className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:border-primary-500 flex items-center gap-1 cursor-pointer"
              title={sortDir === 'asc' ? 'Rosnąco (od najmniejszego / najwcześniejszego)' : 'Malejąco (od największego / najnowszego)'}
            >
              {sortDir === 'asc' ? <ArrowUp size={13} className="text-primary-500" /> : <ArrowDown size={13} className="text-primary-500" />}
              <span>{sortDir === 'asc' ? 'Rosnąco' : 'Malejąco'}</span>
            </button>
          </div>
        </div>

        {/* Pigułki statusów w jednolitej kolejności */}
        {statusOptions.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedStatus('ALL')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                selectedStatus === 'ALL'
                  ? 'bg-primary-500 text-white shadow-xs'
                  : 'bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-primary-400'
              }`}
            >
              Wszystkie ({rows.length})
            </button>
            {statusOptions.map((st) => (
              <button
                key={st.value}
                type="button"
                onClick={() => setSelectedStatus(st.value)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  selectedStatus === st.value
                    ? 'bg-primary-500 text-white shadow-xs'
                    : 'bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-primary-400'
                }`}
              >
                {st.value} ({st.count})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tabela */}
      <div className={`overflow-auto ${maxHeightClass}`}>
        {processedRows.length === 0 ? (
          <div className="py-14 text-center text-xs sm:text-sm text-neutral-500 dark:text-neutral-400">
            Brak pozycji spełniających wybrane kryteria filtrowania.
          </div>
        ) : (
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="sticky top-0 z-10 bg-neutral-100/95 dark:bg-neutral-900/95 backdrop-blur text-[11px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-700">
              <tr>
                {columns.map((col) => {
                  const colKey = col.sortKey || col.key;
                  const isSorted = sortKey === colKey;
                  return (
                    <th
                      key={col.key}
                      onClick={() => handleHeaderSort(col)}
                      className={`px-4 py-3 font-semibold whitespace-nowrap select-none ${
                        col.sortable !== false ? 'cursor-pointer hover:text-primary-600 dark:hover:text-primary-400' : ''
                      }`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {col.label}
                        {col.sortable !== false && (
                          isSorted ? (
                            sortDir === 'asc' ? <ArrowUp size={12} className="text-primary-500" /> : <ArrowDown size={12} className="text-primary-500" />
                          ) : (
                            <ArrowUpDown size={11} className="opacity-35" />
                          )
                        )}
                      </span>
                    </th>
                  );
                })}
                {(onInspectRow || onVerifyRow) && (
                  <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">
                    Podgląd / Weryfikacja
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/70">
              {processedRows.map((row, idx) => (
                <tr
                  key={row.id ?? idx}
                  onClick={() => onInspectRow?.(row)}
                  className={`transition-colors ${
                    onInspectRow
                      ? 'hover:bg-primary-50/50 dark:hover:bg-neutral-700/50 cursor-pointer'
                      : 'hover:bg-neutral-50 dark:hover:bg-neutral-700/30'
                  }`}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 ${compact ? 'py-2.5' : 'py-3'} text-neutral-700 dark:text-neutral-200 align-middle`}
                    >
                      {col.render ? (
                        col.render(row)
                      ) : col.key === 'status' ? (
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getUnifiedStatusBadgeClass(
                            row[col.key]
                          )}`}
                        >
                          {row[col.key] || '—'}
                        </span>
                      ) : (
                        row[col.key] ?? '—'
                      )}
                    </td>
                  ))}

                  {(onInspectRow || onVerifyRow) && (
                    <td
                      className="px-4 py-2.5 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        {row.files_count > 0 && (
                          <span
                            className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 text-[11px] font-semibold"
                            title={`Załączone pliki: ${row.files_count}`}
                          >
                            <Paperclip size={11} />
                            {row.files_count}
                          </span>
                        )}
                        {onInspectRow && (
                          <button
                            type="button"
                            onClick={() => onInspectRow(row)}
                            className="px-2.5 py-1.5 rounded-lg bg-primary-50 hover:bg-primary-100 dark:bg-primary-900/30 dark:hover:bg-primary-900/50 text-primary-700 dark:text-primary-300 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                            title="Zobacz pełną kartę szczegółów i pliki"
                          >
                            <Eye size={13} />
                            <span className="hidden sm:inline">Szczegóły</span>
                          </button>
                        )}
                        {onVerifyRow && (
                          <button
                            type="button"
                            onClick={() => onVerifyRow(row)}
                            className="p-1.5 rounded-lg bg-neutral-100 hover:bg-amber-100 dark:bg-neutral-700 dark:hover:bg-amber-900/40 text-neutral-600 hover:text-amber-700 dark:text-neutral-300 dark:hover:text-amber-300 transition-colors cursor-pointer"
                            title="Wyślij zapytanie o poprawność danych do pracownika"
                          >
                            <MessageSquareWarning size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default ExecutiveDataTable;
