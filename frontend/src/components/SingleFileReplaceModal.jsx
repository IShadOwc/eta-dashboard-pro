import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, FileText, ArrowRight, X, RefreshCw } from 'lucide-react';

let openConfirmModal = null;

/**
 * Pomocnicza funkcja wyciągająca czytelną nazwę pliku ze ścieżki lub obiektu File
 */
export const extractFileName = (fileOrPath) => {
  if (!fileOrPath) return '';
  if (typeof fileOrPath === 'object' && fileOrPath.name) return fileOrPath.name;
  if (typeof fileOrPath === 'object' && fileOrPath.fileName) return fileOrPath.fileName;
  if (typeof fileOrPath === 'string') {
    const first = fileOrPath.split(',')[0].trim();
    const base = first.split('/').pop().split('\\').pop();
    try {
      return decodeURIComponent(base);
    } catch {
      return base;
    }
  }
  return String(fileOrPath);
};

/**
 * Globalna funkcja wywołująca modal potwierdzenia zastąpienia pliku (gdy obowiązuje limit 1 pliku).
 * Zwraca Promise<boolean> (true = zastąp plik, false = anuluj).
 */
export const confirmSingleFileReplace = ({
  existingFile = null,
  newFile = null,
  fieldLabel = '',
  extraFilesCount = 0
} = {}) => {
  const existingFileName = extractFileName(existingFile);
  const newFileName = extractFileName(newFile);

  if (typeof openConfirmModal === 'function') {
    return new Promise((resolve) => {
      openConfirmModal({
        existingFileName,
        newFileName,
        fieldLabel,
        extraFilesCount,
        resolve
      });
    });
  }

  // Fallback na wypadek gdyby modal nie był zamontowany
  return Promise.resolve(
    window.confirm('Czy na pewno chcesz zastąpić ten plik? Limit plików: 1')
  );
};

const SingleFileReplaceModal = () => {
  const [modalState, setModalState] = useState(null);

  useEffect(() => {
    openConfirmModal = (data) => {
      setModalState(data);
    };
    return () => {
      openConfirmModal = null;
    };
  }, []);

  const handleClose = (confirmed) => {
    if (modalState?.resolve) {
      modalState.resolve(confirmed);
    }
    setModalState(null);
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {modalState && (
        <motion.div
          key="single-file-replace-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => handleClose(false)}
          className="fixed inset-0 z-[100000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ type: 'spring', damping: 25, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-neutral-200 dark:border-neutral-700"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100 dark:border-neutral-700 bg-amber-50/70 dark:bg-amber-950/30">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 border border-amber-200 dark:border-amber-800">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                    Zastąpienie pliku
                  </h3>
                  <span className="inline-flex items-center px-2 py-0.5 mt-0.5 rounded-full text-[11px] font-bold bg-amber-200/80 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200">
                    Limit plików: 1
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleClose(false)}
                className="p-1.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 hover:bg-neutral-200/50 dark:hover:bg-neutral-700 rounded-lg transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4">
              <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed font-medium">
                Czy na pewno chcesz zastąpić ten plik? W tym miejscu obowiązuje <span className="font-bold text-amber-600 dark:text-amber-400">limit plików: 1</span>.
              </p>

              {modalState.fieldLabel && (
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  Pole: <span className="font-semibold text-neutral-800 dark:text-neutral-200">{modalState.fieldLabel}</span>
                </div>
              )}

              {(modalState.existingFileName || modalState.newFileName) && (
                <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200 dark:border-neutral-700 space-y-2.5 text-xs">
                  {modalState.existingFileName && (
                    <div className="flex items-center gap-2 text-neutral-600 dark:text-neutral-400">
                      <FileText size={15} className="text-red-500 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] uppercase tracking-wider font-bold text-neutral-400">Obecny plik (zostanie zastąpiony):</div>
                        <div className="font-mono font-medium text-neutral-800 dark:text-neutral-200 truncate" title={modalState.existingFileName}>
                          {modalState.existingFileName}
                        </div>
                      </div>
                    </div>
                  )}

                  {modalState.existingFileName && modalState.newFileName && (
                    <div className="flex justify-center text-neutral-400">
                      <ArrowRight size={14} className="rotate-90" />
                    </div>
                  )}

                  {modalState.newFileName && (
                    <div className="flex items-center gap-2 text-neutral-600 dark:text-neutral-400">
                      <FileText size={15} className="text-emerald-500 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] uppercase tracking-wider font-bold text-neutral-400">Nowy plik:</div>
                        <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 truncate" title={modalState.newFileName}>
                          {modalState.newFileName}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {modalState.extraFilesCount > 0 && (
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300">
                  Wybrano więcej niż 1 plik. Ze względu na limit (1 plik) użyty zostanie tylko pierwszy wybrany plik.
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 bg-neutral-50 dark:bg-neutral-800/80 border-t border-neutral-200 dark:border-neutral-700 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => handleClose(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors cursor-pointer"
              >
                Anuluj
              </button>
              <button
                type="button"
                onClick={() => handleClose(true)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-sm transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={14} />
                Tak, zastąp plik
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

export default SingleFileReplaceModal;

