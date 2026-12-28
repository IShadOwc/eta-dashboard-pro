import React from 'react';
import { ArrowUpDown, Folder, RotateCw } from 'lucide-react';
import { RESULT_BADGE, isClosedStatus, sortList } from './qaHelpers';

const VersionPills = ({ aNum, bNum, aLabel, bLabel }) => {
  if (!aNum && !bNum) return <span className="text-neutral-400">—</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {aNum && (
        <span
          title={aLabel || ''}
          className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/70"
        >
          A v{aNum}
        </span>
      )}
      {bNum && (
        <span
          title={bLabel || ''}
          className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70"
        >
          B v{bNum}
        </span>
      )}
    </div>
  );
};

const QaTestRunsTab = ({
  catalog,
  runs,
  search,
  filters,
  sort,
  onSort,
  selectedCaseCode,
  canWrite,
  onSelectCase,
  onOpenDefect,
  onQuickAddRun,
}) => {
  const runsByCase = new Map();
  runs.forEach((r) => {
    if (!runsByCase.has(r.test_case)) runsByCase.set(r.test_case, []);
    runsByCase.get(r.test_case).push(r);
  });
  runsByCase.forEach((list) => list.sort((a, b) => b.id - a.id));

  const seen = new Set();
  let cases = catalog.map((c) => {
    seen.add(c.code);
    const history = runsByCase.get(c.code) || [];
    const latest = history[0] || null;
    return {
      ...c,
      history,
      latest,
      latest_result: latest ? latest.result : 'Nie wykonano',
      latest_date: latest ? (latest.execution_date || '') : '',
    };
  });
  runsByCase.forEach((history, code) => {
    if (!seen.has(code)) {
      const latest = history[0] || null;
      cases.push({
        id: null, code, title: '', requirement: '', history, latest,
        latest_result: latest ? latest.result : 'Nie wykonano',
        latest_date: latest ? (latest.execution_date || '') : '',
      });
    }
  });

  const q = search.trim().toLowerCase();
  cases = cases.filter((c) => {
    if (filters.result && c.latest_result !== filters.result) return false;
    if (filters.verA && !(c.latest && `v${c.latest.va_num || ''}` === filters.verA)) return false;
    if (filters.verB && !(c.latest && `v${c.latest.vb_num || ''}` === filters.verB)) return false;
    if (q) {
      const hay = `${c.code} ${c.title || ''} ${c.requirement || ''} ${c.history.map((h) => h.notes || '').join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  cases = sortList(cases, sort);

  const renderSortTh = (label, key, widthClass = '') => (
    <th
      onClick={() => onSort(key)}
      className={`px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 cursor-pointer select-none hover:text-neutral-900 dark:hover:text-white ${widthClass}`}
    >
      <span className="inline-flex items-center gap-1">
        {label}
        <ArrowUpDown size={11} className={sort.key === key ? 'text-orange-500' : 'opacity-40'} />
      </span>
    </th>
  );

  return (
    <div className="bg-white dark:bg-[#202022] rounded-xl border border-neutral-200/90 dark:border-neutral-800 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead className="bg-neutral-50/80 dark:bg-[#252528] border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              {renderSortTh('Przypadek', 'code', 'w-[190px]')}
              <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 w-[180px]">Ostatnia wersja</th>
              {renderSortTh('Aktualny wynik', 'latest_result', 'w-[145px]')}
              {renderSortTh('Ostatnia data', 'latest_date', 'w-[160px]')}
              <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 w-[130px]">Próby</th>
              <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 w-[135px]">Usterki</th>
              <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 w-[135px]">Spostrzeżenia</th>
              {canWrite && <th className="px-3 py-3 w-[44px]" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
            {cases.length === 0 ? (
              <tr>
                <td colSpan={canWrite ? 8 : 7} className="px-4 py-14 text-center text-xs text-neutral-400">
                  Brak przypadków testowych spełniających kryteria.
                </td>
              </tr>
            ) : cases.map((c) => {
              const isSelected = selectedCaseCode === c.code;
              const l = c.latest;
              const ust = l ? (l.linked_defects || []).filter((d) => d.defect_type === 'Usterka') : [];
              const spo = l ? (l.linked_defects || []).filter((d) => d.defect_type === 'Spostrzeżenie') : [];
              const totalLogs = c.history.reduce((sum, h) => sum + (h.attachment_count || 0), 0);

              return (
                <tr
                  key={c.code}
                  onClick={() => onSelectCase(c.code)}
                  className={`group cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-orange-50/70 dark:bg-orange-950/25'
                      : 'hover:bg-neutral-50/90 dark:hover:bg-[#27272a]'
                  }`}
                >
                  <td className="px-4 py-3">
                    <div className="flex flex-col">
                      <span className="inline-flex w-fit px-2 py-0.5 text-xs font-bold rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 border border-neutral-200/80 dark:border-neutral-700 font-mono">
                        {c.code}
                      </span>
                      {c.title && (
                        <span className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 line-clamp-1">{c.title}</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {l ? (
                      <VersionPills aNum={l.va_num} bNum={l.vb_num} aLabel={l.va_label} bLabel={l.vb_label} />
                    ) : (
                      <span className="text-neutral-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex px-2.5 py-0.5 text-xs font-semibold rounded-full border ${RESULT_BADGE[c.latest_result] || RESULT_BADGE['Nie wykonano']}`}>
                      {c.latest_result}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs tabular-nums text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                    {c.latest_date || '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 text-[11px] font-medium rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
                        {c.history.length === 1 ? '1 próba' : `${c.history.length} prób`}
                      </span>
                      {totalLogs > 0 && (
                        <span
                          title="Wgrane pliki logów / załączniki"
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium rounded-full bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300"
                        >
                          <Folder size={11} /> {totalLogs}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {ust.length === 0 ? <span className="text-neutral-400">—</span> : ust.map((d) => (
                        <button
                          key={d.defect_id}
                          type="button"
                          title={d.description}
                          onClick={(e) => { e.stopPropagation(); onOpenDefect(d.defect_id); }}
                          className={`px-1.5 py-0.5 text-[11px] font-bold rounded border transition-opacity ${
                            isClosedStatus(d.status)
                              ? 'bg-neutral-100 text-neutral-500 border-neutral-200 line-through dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700'
                              : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800'
                          }`}
                        >
                          #{d.defect_number}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {spo.length === 0 ? <span className="text-neutral-400">—</span> : spo.map((d) => (
                        <button
                          key={d.defect_id}
                          type="button"
                          title={d.description}
                          onClick={(e) => { e.stopPropagation(); onOpenDefect(d.defect_id); }}
                          className={`px-1.5 py-0.5 text-[11px] font-bold rounded border transition-opacity ${
                            isClosedStatus(d.status)
                              ? 'bg-neutral-100 text-neutral-500 border-neutral-200 line-through dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700'
                              : 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100 dark:bg-sky-900/40 dark:text-sky-300 dark:border-sky-800'
                          }`}
                        >
                          #{d.defect_number}
                        </button>
                      ))}
                    </div>
                  </td>
                  {canWrite && (
                    <td className="px-3 py-3 text-right">
                      <button
                        type="button"
                        title="Powtórz test (dodaj nową próbę na bieżącej wersji)"
                        onClick={(e) => { e.stopPropagation(); onQuickAddRun(c.code); }}
                        className="p-1.5 rounded-lg text-neutral-400 opacity-0 group-hover:opacity-100 hover:text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-950/40 transition-all"
                      >
                        <RotateCw size={14} />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default QaTestRunsTab;
