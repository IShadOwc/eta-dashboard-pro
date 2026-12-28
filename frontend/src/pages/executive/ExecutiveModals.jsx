import React from 'react';
import { X } from 'lucide-react';
import ExecutiveDataTable from './ExecutiveDataTable';

export const ExecutiveDrilldownModal = ({
  modalData,
  onClose,
  onInspectRow,
  onVerifyRow
}) => {
  if (!modalData) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 w-full bg-gradient-to-r from-primary-500 via-primary-600 to-amber-500 shrink-0" />
        <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-700 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-neutral-900 dark:text-white">
              {modalData.title}
            </h3>
            {modalData.subtitle && (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {modalData.subtitle} • Kliknij wiersz, aby otworzyć pełną kartę szczegółów i pliki
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1 bg-neutral-50 dark:bg-neutral-900/50">
          <ExecutiveDataTable
            rows={modalData.rows || []}
            columns={modalData.columns || []}
            statusFilterKey={modalData.statusFilterKey ?? 'status'}
            defaultSortKey={modalData.defaultSortKey ?? 'status_rank'}
            defaultSortDir={modalData.defaultSortDir ?? 'asc'}
            onInspectRow={onInspectRow}
            onVerifyRow={onVerifyRow}
            maxHeightClass="max-h-[65vh]"
          />
        </div>
      </div>
    </div>
  );
};
