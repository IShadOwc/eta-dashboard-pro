import React from 'react';
import { ArrowUpDown, Paperclip, RotateCcw, MessageSquare, CheckCircle2 } from 'lucide-react';
import {
  QA_DEFECT_STATUSES, STATUS_BADGE, OPT_CLS, isClosedStatus, fmtPairKey, sortList,
} from './qaHelpers';

const QaDefectsTab = ({
  defects,
  search,
  filters,
  onlyMine,
  currentUser,
  sort,
  onSort,
  selectedDefectId,
  canWrite,
  onSelectDefect,
  onOpenCase,
  onQuickStatusChange,
}) => {
  const myNames = [currentUser?.full_name, currentUser?.username].filter(Boolean).map((s) => s.toLowerCase());
  const q = search.trim().toLowerCase();
  let list = defects.filter((d) => {
    if (onlyMine && !myNames.some((n) => String(d.assignee || '').toLowerCase().includes(n))) return false;
    if (filters.type && d.defect_type !== filters.type) return false;
    if (filters.tc && d.test_case !== filters.tc) return false;
    if (filters.status === 'OPEN' && isClosedStatus(d.status)) return false;
    else if (filters.status && filters.status !== 'OPEN' && d.status !== filters.status) return false;
    if (filters.det && fmtPairKey(d.det_a_num, d.det_b_num) !== filters.det) return false;
    if (filters.fix && fmtPairKey(d.fix_a_num, d.fix_b_num) !== filters.fix) return false;
    if (q) {
      const hay = `#${d.defect_number} ${d.test_case} ${d.description || ''} ${d.comment || ''} ${d.assignee || ''} ${d.defect_type || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  list = sortList(list, sort);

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
              {renderSortTh('ID', 'defect_number', 'w-[92px]')}
              {renderSortTh('Przypadek', 'test_case', 'w-[105px]')}
              <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Opis</th>
              {renderSortTh('Wykryto', 'reported_date', 'w-[155px]')}
              {renderSortTh('Zamknięto', 'closed_date', 'w-[155px]')}
              {renderSortTh('Status', 'status', 'w-[175px]')}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
            {list.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-14 text-center text-xs text-neutral-400">
                  Brak defektów spełniających kryteria.
                </td>
              </tr>
            ) : list.map((d) => {
              const isSelected = selectedDefectId === d.id;
              const isU = d.defect_type === 'Usterka';
              const closed = isClosedStatus(d.status);
              const hasClose = closed || d.closed_date || d.fix_a_num || d.fix_b_num;

              return (
                <tr
                  key={d.id}
                  onClick={() => onSelectDefect(d.id)}
                  className={`cursor-pointer transition-colors border-l-[3px] ${
                    closed
                      ? 'border-l-transparent opacity-60 hover:opacity-100 bg-neutral-50/40 dark:bg-[#1c1c1e]'
                      : isU
                        ? 'border-l-red-500 hover:bg-neutral-50/90 dark:hover:bg-[#27272a]'
                        : 'border-l-sky-500 hover:bg-neutral-50/90 dark:hover:bg-[#27272a]'
                  } ${isSelected ? '!opacity-100 bg-orange-50/70 dark:bg-orange-950/25' : ''}`}
                >
                  <td className="px-4 py-3 align-top">
                    <div className="flex flex-col gap-1">
                      <span className={`inline-flex w-fit px-2 py-0.5 text-xs font-bold rounded-md border ${
                        isU
                          ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800'
                          : 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-900/40 dark:text-sky-300 dark:border-sky-800'
                      }`}>
                        #{d.defect_number}
                      </span>
                      <span className="text-[10px] font-medium text-neutral-400">
                        {isU ? 'Usterka' : 'Spostrz.'}
                      </span>
                    </div>
                  </td>

                  <td className="px-4 py-3 align-top">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onOpenCase(d.test_case); }}
                      className="px-2 py-0.5 text-xs font-bold font-mono rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700 hover:border-emerald-500"
                    >
                      {d.test_case}
                    </button>
                  </td>

                  <td className="px-4 py-3 align-top space-y-1.5">
                    <div className="text-neutral-900 dark:text-neutral-100 text-[13px] leading-relaxed whitespace-pre-line">
                      {d.description}
                    </div>
                    {d.comment && (
                      <div className="flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 text-xs text-amber-900 dark:text-amber-200">
                        <MessageSquare size={12} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                        <span>{d.comment}</span>
                      </div>
                    )}
                    {d.dev_note && (
                      <div className="flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-violet-50 dark:bg-violet-950/30 border border-violet-200/70 dark:border-violet-800/50 text-xs text-violet-900 dark:text-violet-200">
                        <CheckCircle2 size={12} className="shrink-0 mt-0.5 text-violet-600 dark:text-violet-400" />
                        <span>{d.dev_note}</span>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      {d.attachment_count > 0 && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400">
                          <Paperclip size={11} /> {d.attachment_count}
                        </span>
                      )}
                      {(d.history || []).length > 0 && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 font-medium">
                          <RotateCcw size={10} /> {d.history.length} iter.
                        </span>
                      )}
                      {d.comment_count > 0 && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 font-medium">
                          <MessageSquare size={10} /> {d.comment_count} wiad.
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-3 align-top text-xs">
                    <div className="flex flex-wrap gap-1 mb-1">
                      {d.det_a_num && <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800">A v{d.det_a_num}</span>}
                      {d.det_b_num && <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800">B v{d.det_b_num}</span>}
                    </div>
                    <div className="text-[11px] tabular-nums text-neutral-400">{d.reported_date || '—'}</div>
                  </td>

                  <td className="px-4 py-3 align-top text-xs">
                    {hasClose ? (
                      <>
                        <div className="flex flex-wrap gap-1 mb-1">
                          {d.fix_a_num && <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800">A v{d.fix_a_num}</span>}
                          {d.fix_b_num && <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800">B v{d.fix_b_num}</span>}
                        </div>
                        <div className="text-[11px] tabular-nums text-neutral-400">{d.closed_date || '—'}</div>
                      </>
                    ) : (
                      <span className="text-neutral-400">—</span>
                    )}
                  </td>

                  <td className="px-4 py-3 align-top" onClick={(e) => e.stopPropagation()}>
                    <div className="flex flex-col gap-1.5">
                      {canWrite ? (
                        <select
                          value={d.status}
                          onChange={(e) => onQuickStatusChange(d, e.target.value)}
                          className={`px-2 py-1 text-xs font-semibold rounded-lg border cursor-pointer outline-none ${STATUS_BADGE[d.status] || ''}`}
                        >
                          {QA_DEFECT_STATUSES.map((st) => (
                            <option key={st} value={st} className={OPT_CLS}>
                              {st}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className={`inline-flex w-fit px-2 py-0.5 text-xs font-semibold rounded-lg border ${STATUS_BADGE[d.status] || ''}`}>
                          {d.status}
                        </span>
                      )}
                      {d.assignee && (
                        <div className="px-2 py-1 rounded-md bg-neutral-100/90 dark:bg-neutral-800/80 text-[11px] text-neutral-600 dark:text-neutral-300 leading-snug">
                          {d.assignee}
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default QaDefectsTab;
