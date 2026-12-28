import React, { useState } from 'react';
import { Plus, Trash2, DownloadCloud, Download, RefreshCw, EyeOff, Eye } from 'lucide-react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { qaApiUrl } from './qaHelpers';

const VersionCard = ({ v, canWrite, onReload }) => {
  const saveField = async (field, val) => {
    if (!canWrite) return;
    try {
      await api.put(`/tests/qa/versions/${v.id}`, { [field]: val });
      onReload();
    } catch (e) {
      toast.error(e.response?.data?.message || 'Błąd zapisu wersji');
    }
  };

  const handleDelete = async () => {
    if (!canWrite || !window.confirm(`Usunąć wersję ${v.plc} v${v.version_num}?`)) return;
    try {
      await api.delete(`/tests/qa/versions/${v.id}`);
      toast.success('Usunięto wersję');
      onReload();
    } catch {
      toast.error('Błąd usuwania wersji');
    }
  };

  const isA = v.plc === 'PLCA';

  return (
    <div className="p-3.5 rounded-xl bg-white dark:bg-[#222225] border border-neutral-200/90 dark:border-neutral-800 shadow-sm space-y-2.5">
      {/* Row 1: Software name */}
      <input
        type="text"
        disabled={!canWrite}
        defaultValue={v.software_name || v.label || ''}
        placeholder="Nazwa oprogramowania (np. A-20230105v23 Sowa - Oprogramowanie sterownika PLC A)"
        onBlur={(e) => { if (e.target.value !== (v.software_name || '')) saveField('software_name', e.target.value); }}
        className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-neutral-50 dark:bg-[#1a1a1c] border border-neutral-200/80 dark:border-neutral-700/80 focus:border-emerald-500 outline-none text-neutral-900 dark:text-neutral-100"
      />

      {/* Row 2: Compact metadata pills (v#, DATA, ROZMIAR, Download, Trash) */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <div className={`inline-flex items-center rounded-md border px-1.5 py-0.5 font-bold ${
          isA
            ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
            : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
        }`}>
          <span>v</span>
          <input
            type="text"
            disabled={!canWrite}
            defaultValue={v.version_num || ''}
            onBlur={(e) => { if (e.target.value !== (v.version_num || '')) saveField('version_num', e.target.value); }}
            className="w-8 bg-transparent outline-none font-bold text-center"
          />
        </div>

        <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-neutral-50 dark:bg-[#1a1a1c] border border-neutral-200/80 dark:border-neutral-700/80">
          <span className="text-[10px] font-bold uppercase text-neutral-400">DATA</span>
          <input
            type="text"
            disabled={!canWrite}
            defaultValue={v.build_date || ''}
            placeholder="YYYY-MM-DD HH:MM"
            onBlur={(e) => { if (e.target.value !== (v.build_date || '')) saveField('build_date', e.target.value); }}
            className="w-32 bg-transparent outline-none text-xs tabular-nums text-neutral-800 dark:text-neutral-200"
          />
        </div>

        <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-neutral-50 dark:bg-[#1a1a1c] border border-neutral-200/80 dark:border-neutral-700/80">
          <span className="text-[10px] font-bold uppercase text-neutral-400">ROZMIAR</span>
          <input
            type="text"
            disabled={!canWrite}
            defaultValue={v.size_mb || ''}
            placeholder="np. 85.7 MB"
            onBlur={(e) => { if (e.target.value !== (v.size_mb || '')) saveField('size_mb', e.target.value); }}
            className="w-16 bg-transparent outline-none text-xs tabular-nums text-neutral-800 dark:text-neutral-200"
          />
        </div>

        <div className="ml-auto flex items-center gap-1">
          {v.software_file_id && (
            <a
              href={qaApiUrl(`/versions/${v.id}/download`)}
              title="Pobierz plik oprogramowania z modułu Oprogramowanie"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-orange-50 text-orange-700 border border-orange-200 hover:bg-orange-100 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/70"
            >
              <Download size={12} /> Pobierz
            </a>
          )}
          {canWrite && v.software_file_id && (
            <button
              type="button"
              onClick={() => saveField('is_hidden', !v.is_hidden)}
              className="p-1.5 rounded-md text-neutral-400 hover:text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-950/30"
              title={v.is_hidden ? 'Przywróć wersję' : 'Ukryj z tego testu (auto-sync nie doda ponownie)'}
            >
              {v.is_hidden ? <Eye size={14} /> : <EyeOff size={14} />}
            </button>
          )}
          {canWrite && (
            <button
              type="button"
              onClick={handleDelete}
              className="p-1.5 rounded-md text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20"
              title="Usuń wersję"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Row 3: Changelog */}
      <textarea
        rows={Math.min(12, Math.max(4, String(v.changelog || '').split('\n').length + 1))}
        disabled={!canWrite}
        defaultValue={v.changelog || ''}
        placeholder="Dodaj opis zmian (changelog) / uwagi..."
        onBlur={(e) => { if (e.target.value !== (v.changelog || '')) saveField('changelog', e.target.value); }}
        className="w-full min-h-[96px] resize-y px-3 py-2 text-xs rounded-lg bg-neutral-50/70 dark:bg-[#1a1a1c] border border-neutral-200/80 dark:border-neutral-700/80 focus:border-orange-500 outline-none text-neutral-800 dark:text-neutral-200 leading-relaxed"
      />
    </div>
  );
};

const QaVersionsTab = ({ project, versions, search, canWrite, onReload, onOpenImportSoftware }) => {
  const [showHidden, setShowHidden] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const projectId = project.id;
  const hiddenCount = versions.filter((v) => v.is_hidden).length;
  const hasLinkedSw = Boolean(project.software_project_a_id || project.software_project_b_id);

  const syncNow = async () => {
    setSyncing(true);
    try {
      const res = await api.post(`/tests/qa/projects/${projectId}/versions/sync-software`);
      toast.success(res.data.added > 0 ? `Zsynchronizowano ${res.data.added} nowych plików` : 'Wszystkie pliki są już aktualne');
      onReload();
    } catch {
      toast.error('Błąd synchronizacji z modułem Oprogramowanie');
    } finally {
      setSyncing(false);
    }
  };

  const q = search.trim().toLowerCase();
  const filterPlc = (plc) => versions
    .filter((v) => {
      if (v.plc !== plc) return false;
      if (!showHidden && v.is_hidden) return false;
      if (!q) return true;
      const hay = `${v.version_num} ${v.label} ${v.software_name || ''} ${v.changelog || ''}`.toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => ((Number(b.version_num) || 0) - (Number(a.version_num) || 0)) || (b.id - a.id));

  const versA = filterPlc('PLCA');
  const versB = filterPlc('PLCB');

  const addVersion = async (plc) => {
    if (!canWrite) return;
    const list = versions.filter((v) => v.plc === plc);
    const maxNum = list.reduce((m, v) => Math.max(m, Number(v.version_num) || 0), -1);
    const nextNum = String(maxNum + 1);
    const last = list[list.length - 1];
    try {
      await api.post(`/tests/qa/projects/${projectId}/versions`, {
        plc,
        version_num: nextNum,
        label: `${nextNum}_${plc}`,
        software_name: last?.software_name || '',
        build_date: new Date().toISOString().slice(0, 16).replace('T', ' '),
      });
      toast.success(`Dodano ${plc} v${nextNum}`);
      onReload();
    } catch (e) {
      toast.error(e.response?.data?.message || 'Błąd dodawania wersji');
    }
  };

  const renderColumn = (plc, title, list, badgeCls, addBtnCls) => (
    <div className="bg-neutral-50/80 dark:bg-[#1b1b1e] rounded-xl border border-neutral-200/90 dark:border-neutral-800 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <span className={`px-2.5 py-0.5 text-xs font-bold rounded-md border ${badgeCls}`}>{title}</span>
          <span className="text-xs text-neutral-500 dark:text-neutral-400">{list.length} wersji</span>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => addVersion(plc)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors ${addBtnCls}`}
          >
            <Plus size={13} /> Dodaj wersję {plc === 'PLCA' ? 'A' : 'B'}
          </button>
        )}
      </div>

      {list.length === 0 ? (
        <div className="text-center py-10 text-xs text-neutral-400">
          Brak wersji dla {title}. Wybierz pliki z modułu Oprogramowanie lub dodaj ręcznie.
        </div>
      ) : (
        <div className="space-y-3">
          {list.map((v) => <VersionCard key={v.id} v={v} canWrite={canWrite} onReload={onReload} />)}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {canWrite && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-white dark:bg-[#202022] border border-neutral-200/90 dark:border-neutral-800">
          <div className="text-xs text-neutral-600 dark:text-neutral-300">
            {hasLinkedSw
              ? 'Nowe pliki PLC A / PLC B z powiązanego projektu w Oprogramowaniu synchronizują się automatycznie.'
              : 'Powiąż projekt z Oprogramowaniem w Ustawieniach dokumentu dla auto-synchronizacji lub wybierz pliki ręcznie.'}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => setShowHidden(!showHidden)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700"
              >
                {showHidden ? <EyeOff size={13} /> : <Eye size={13} />} Ukryte ({hiddenCount})
              </button>
            )}
            {hasLinkedSw && (
              <button
                type="button"
                disabled={syncing}
                onClick={syncNow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-orange-50 dark:hover:bg-orange-950/40 text-neutral-800 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700"
              >
                <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} /> Synchronizuj teraz
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenImportSoftware('ALL')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-orange-500 hover:bg-orange-600 text-white shadow-sm"
            >
              <DownloadCloud size={14} /> Wybierz pliki ręcznie
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {renderColumn(
          'PLCA', 'PLC A', versA,
          'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
          'bg-white dark:bg-[#252528] text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40',
        )}
        {renderColumn(
          'PLCB', 'PLC B', versB,
          'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
          'bg-white dark:bg-[#252528] text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40',
        )}
      </div>
    </div>
  );
};

export default QaVersionsTab;
