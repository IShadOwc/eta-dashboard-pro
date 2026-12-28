import React, { useState, useEffect } from 'react';
import { X, Trash2, AlertTriangle, Loader2, ExternalLink, ChevronDown, ChevronUp } from 'lucide-react';
import api from '../api/axios';

const ImpactItem = ({ item }) => {
  const [expanded, setExpanded] = useState(false);
  
  if (typeof item === 'string') {
    return <li>{item}</li>;
  }
  
  return (
    <li className="flex flex-col gap-1 my-1">
      <div className="flex items-center gap-2">
        <span className="text-red-700 dark:text-red-300">{item.message}</span>
        {item.items && item.items.length > 0 && (
          <button 
            onClick={() => setExpanded(!expanded)} 
            className="text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-200 p-0.5 rounded flex items-center gap-1 text-xs font-medium bg-red-100 dark:bg-red-900/40 hover:bg-red-200 dark:hover:bg-red-900/60 transition-colors px-2 py-0.5"
          >
            {expanded ? 'Ukryj' : 'Szczegóły'} {expanded ? <ChevronUp size={14}/> : <ChevronDown size={14}/>}
          </button>
        )}
      </div>
      {expanded && item.items && (
        <ul className="pl-4 mt-1 mb-2 space-y-1.5 list-none border-l-2 border-red-200 dark:border-red-900/30">
          {item.items.map((sub, sidx) => (
            <li key={sidx}>
              {sub.url ? (
                <a href={sub.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline">
                  {sub.name} <ExternalLink size={12} />
                </a>
              ) : (
                <span className="text-xs text-neutral-600 dark:text-neutral-400">{sub.name}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
};

const GlobalDeleteConfirmationModal = ({ 
  isOpen, 
  onClose, 
  onConfirm, 
  title = "Potwierdź usunięcie", 
  itemName = "", 
  entityType = "", 
  entityId = null 
}) => {
  const [impact, setImpact] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen && entityType && entityId) {
      setLoading(true);
      setImpact(null);
      api.get(`/deletion-impact/${entityType}/${entityId}`)
        .then(res => {
          setImpact(res.data.impact);
        })
        .catch(err => {
          console.error("Failed to load deletion impact", err);
          setImpact([]); // fail gracefully
        })
        .finally(() => {
          setLoading(false);
        });
    }
  }, [isOpen, entityType, entityId]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
      <div className="bg-white dark:bg-neutral-800 rounded-2xl shadow-xl w-full max-w-md overflow-hidden animate-scale-in">
        <div className="p-6 border-b border-neutral-100 dark:border-neutral-700 flex justify-between items-center bg-red-50/50 dark:bg-red-900/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center text-red-600 dark:text-red-400">
              <Trash2 size={20} />
            </div>
            <h2 className="text-xl font-bold text-neutral-800 dark:text-white">
              {title}
            </h2>
          </div>
          <button 
            onClick={onClose}
            className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-full transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6">
          <p className="text-neutral-600 dark:text-neutral-300 mb-4">
            Czy na pewno chcesz usunąć <strong>{itemName}</strong>? Tej operacji nie można cofnąć.
          </p>

          {loading ? (
            <div className="flex items-center gap-2 text-sm text-neutral-500 mb-4 bg-neutral-50 dark:bg-neutral-900/50 p-3 rounded-lg border border-neutral-100 dark:border-neutral-700/50">
              <Loader2 size={14} className="animate-spin" /> Analizowanie powiązań w systemie...
            </div>
          ) : impact && impact.length > 0 ? (
            <div className="mb-4 bg-red-50 dark:bg-red-900/10 p-4 rounded-xl border border-red-100 dark:border-red-900/30">
              <div className="flex items-center gap-2 text-red-800 dark:text-red-400 font-medium mb-2">
                <AlertTriangle size={16} />
                <span>Usunięcie tego wpisu spowoduje usunięcie lub utratę powiązań z następującymi elementami:</span>
              </div>
              <ul className="list-disc list-inside text-sm space-y-1 ml-1">
                {impact.map((item, idx) => (
                  <ImpactItem key={idx} item={item} />
                ))}
              </ul>
            </div>
          ) : (
            <div className="mb-4 bg-green-50 dark:bg-green-900/10 p-3 rounded-lg border border-green-100 dark:border-green-900/30 text-green-700 dark:text-green-400 text-sm flex items-center gap-2">
              Brak dodatkowych powiązań. Możesz bezpiecznie usunąć.
            </div>
          )}

          <div className="flex justify-end gap-3 mt-6">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-xl transition-colors"
            >
              Anuluj
            </button>
            <button
              onClick={() => {
                onConfirm();
                onClose();
              }}
              className="px-4 py-2 text-sm font-medium text-white bg-red-500 hover:bg-red-600 rounded-xl transition-colors shadow-sm flex items-center gap-2"
            >
              <Trash2 size={16} />
              Usuń definitywnie
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GlobalDeleteConfirmationModal;
