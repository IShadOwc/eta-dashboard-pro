import React, { useState, useRef } from 'react';
import {
  X, Plus, Trash2, Bug, Download, Folder, FileText, Image as ImageIcon,
  Pencil, FolderUp, FileUp, MessageSquare,
} from 'lucide-react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import {
  QA_RESULTS, RESULT_BADGE, OPT_CLS, isClosedStatus, fmtBytes, isImageFile, qaApiUrl, traverseEntry,
  toDateTimeInput, fromDateTimeInput, nowDateTimeStr,
} from './qaHelpers';

const LogTree = ({ runId, attachments, logGroup, canWrite, onReload }) => {
  const root = { folders: new Map(), files: [] };
  for (const a of attachments) {
    const parts = String(a.filename || '').split('/').filter(Boolean);
    let node = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i];
      if (!node.folders.has(seg)) node.folders.set(seg, { folders: new Map(), files: [] });
      node = node.folders.get(seg);
    }
    node.files.push({ ...a, _base: parts[parts.length - 1] || a.filename });
  }

  const renameFile = async (att) => {
    const next = window.prompt('Nowa nazwa pliku:', att._base);
    if (!next || next.trim() === att._base) return;
    try {
      await api.put(`/tests/qa/attachments/${att.id}`, { name: next.trim() });
      onReload();
    } catch (e) {
      toast.error(e.response?.data?.message || 'Błąd zmiany nazwy');
    }
  };

  const deleteFile = async (id) => {
    if (!window.confirm('Usunąć ten plik?')) return;
    try {
      await api.delete(`/tests/qa/attachments/${id}`);
      onReload();
    } catch {
      toast.error('Błąd usuwania pliku');
    }
  };

  const renameFolder = async (prefix, currentName) => {
    const next = window.prompt('Nowa nazwa folderu:', currentName);
    if (!next || next.trim() === currentName) return;
    try {
      await api.put('/tests/qa/attachments/folder', {
        entity_type: 'test_run', entity_id: runId, prefix, new_name: next.trim(), log_group: logGroup,
      });
      onReload();
    } catch (e) {
      toast.error(e.response?.data?.message || 'Błąd zmiany nazwy folderu');
    }
  };

  const deleteFolder = async (prefix) => {
    if (!window.confirm(`Usunąć cały folder "${prefix}" wraz z zawartością?`)) return;
    try {
      await api.delete('/tests/qa/attachments/folder', {
        data: { entity_type: 'test_run', entity_id: runId, prefix, log_group: logGroup },
      });
      onReload();
    } catch {
      toast.error('Błąd usuwania folderu');
    }
  };

  const renderNode = (node, prefix = '') => (
    <ul className="pl-3 space-y-1 text-xs">
      {[...node.folders.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pl')).map(([name, child]) => {
        const fullPrefix = prefix ? `${prefix}/${name}` : name;
        const zipUrl = qaApiUrl(
          `/attachments/download-zip?entity_type=test_run&entity_id=${runId}&log_group=${encodeURIComponent(logGroup)}&prefix=${encodeURIComponent(fullPrefix)}`,
        );
        return (
          <li key={fullPrefix}>
            <details open>
              <summary className="flex items-center gap-1.5 py-0.5 cursor-pointer text-neutral-700 dark:text-neutral-200 hover:text-emerald-600">
                <Folder size={13} className="text-amber-500 shrink-0" />
                <span className="font-medium truncate">{name}</span>
                <div className="ml-auto flex items-center gap-1">
                  {canWrite && (
                    <button type="button" onClick={(e) => { e.preventDefault(); renameFolder(fullPrefix, name); }} className="p-0.5 text-neutral-400 hover:text-blue-500" title="Zmień nazwę folderu">
                      <Pencil size={11} />
                    </button>
                  )}
                  <a href={zipUrl} onClick={(e) => e.stopPropagation()} className="px-1.5 py-0.5 text-[10px] rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-emerald-100" title="Pobierz folder jako ZIP">
                    ZIP
                  </a>
                  {canWrite && (
                    <button type="button" onClick={(e) => { e.preventDefault(); deleteFolder(fullPrefix); }} className="p-0.5 text-neutral-400 hover:text-red-500" title="Usuń folder">
                      <X size={12} />
                    </button>
                  )}
                </div>
              </summary>
              {renderNode(child, fullPrefix)}
            </details>
          </li>
        );
      })}
      {node.files.sort((a, b) => a._base.localeCompare(b._base, 'pl')).map((a) => (
        <li key={a.id} className="flex items-center gap-1.5 py-0.5 text-neutral-700 dark:text-neutral-300">
          {isImageFile(a._base, a.mime_type) ? <ImageIcon size={13} className="text-sky-500 shrink-0" /> : <FileText size={13} className="text-neutral-400 shrink-0" />}
          <a
            href={qaApiUrl(`/attachments/${a.id}/file`)}
            target="_blank"
            rel="noreferrer"
            title={a.filename}
            className="truncate hover:underline text-emerald-700 dark:text-emerald-400"
          >
            {a._base}
          </a>
          {a.size_bytes ? <span className="text-[10px] text-neutral-400 shrink-0">{fmtBytes(a.size_bytes)}</span> : null}
          <div className="ml-auto flex items-center gap-1 shrink-0">
            {canWrite && (
              <button type="button" onClick={() => renameFile(a)} className="p-0.5 text-neutral-400 hover:text-blue-500" title="Zmień nazwę">
                <Pencil size={11} />
              </button>
            )}
            <a href={qaApiUrl(`/attachments/${a.id}/file?download=1`)} download={a._base} className="p-0.5 text-neutral-400 hover:text-emerald-600" title="Pobierz">
              <Download size={12} />
            </a>
            {canWrite && (
              <button type="button" onClick={() => deleteFile(a.id)} className="p-0.5 text-neutral-400 hover:text-red-500" title="Usuń">
                <X size={12} />
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );

  return renderNode(root);
};

const QaCaseDrawer = ({
  code,
  catalogItem,
  runs,
  versions,
  currentVerLabel,
  canWrite,
  onClose,
  onReload,
  onQuickAddRun,
  onOpenLinkModal,
  onOpenNewDefect,
  onOpenDefect,
}) => {
  const [title, setTitle] = useState(catalogItem?.title || '');
  const [req, setReq] = useState(catalogItem?.requirement || '');
  const [dragKey, setDragKey] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [editingDate, setEditingDate] = useState({}); // runId -> local datetime-local string
  const filePickerRef = useRef(null);
  const folderPickerRef = useRef(null);
  const uploadTargetRef = useRef({ runId: null, groupKey: '' });

  React.useEffect(() => {
    setTitle(catalogItem?.title || '');
    setReq(catalogItem?.requirement || '');
    setEditingDate({});
  }, [code, catalogItem?.title, catalogItem?.requirement]);

  if (!code) return null;

  const history = runs.filter((r) => r.test_case === code).sort((a, b) => b.id - a.id);
  const versA = versions.filter((v) => v.plc === 'PLCA');
  const versB = versions.filter((v) => v.plc === 'PLCB');

  const saveCaseMeta = async (field, val) => {
    if (!canWrite || !catalogItem?.id) return;
    try {
      await api.put(`/tests/qa/test-cases/${catalogItem.id}`, { [field]: val });
      onReload();
    } catch {
      toast.error('Błąd zapisu opisu przypadku');
    }
  };

  const saveRunField = async (runId, field, rawVal) => {
    if (!canWrite) return;
    const val = field.endsWith('_id') ? (rawVal ? Number(rawVal) : null) : rawVal;
    try {
      await api.put(`/tests/qa/test-runs/${runId}`, { [field]: val });
      onReload();
    } catch {
      toast.error('Błąd zapisu uruchomienia');
    }
  };

  const deleteRun = async (runId) => {
    if (!canWrite || !window.confirm('Usunąć to uruchomienie wraz z jego logami?')) return;
    try {
      await api.delete(`/tests/qa/test-runs/${runId}`);
      toast.success('Usunięto uruchomienie');
      onReload();
    } catch {
      toast.error('Błąd usuwania uruchomienia');
    }
  };

  const createLogSection = async (runId) => {
    if (!canWrite) return;
    try {
      await api.post(`/tests/qa/test-runs/${runId}/log-sections`, { title: '' });
      onReload();
    } catch {
      toast.error('Błąd tworzenia sekcji logów');
    }
  };

  const renameLogSection = async (sid, newTitle) => {
    if (!canWrite) return;
    try {
      await api.put(`/tests/qa/log-sections/${sid}`, { title: newTitle });
      onReload();
    } catch {
      toast.error('Błąd zapisu nazwy sekcji');
    }
  };

  const deleteLogSection = async (sid) => {
    if (!canWrite || !window.confirm('Usunąć tę sekcję wraz z plikami?')) return;
    try {
      await api.delete(`/tests/qa/log-sections/${sid}`);
      onReload();
    } catch {
      toast.error('Błąd usuwania sekcji');
    }
  };

  const uploadItems = async (runId, items, existingGroupKey = null) => {
    if (!canWrite || !items.length) return;
    setUploading(true);
    try {
      let groupKey = existingGroupKey;
      if (groupKey === null) {
        const res = await api.post(`/tests/qa/test-runs/${runId}/log-sections`, { title: '' });
        groupKey = res.data.log_group;
      }
      for (const { file, relPath } of items) {
        const fd = new FormData();
        fd.append('entity_type', 'test_run');
        fd.append('entity_id', String(runId));
        fd.append('log_group', groupKey || '');
        fd.append('rel_path', relPath || file.name);
        fd.append('file', file);
        await api.post('/tests/qa/attachments', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      }
      toast.success(`Wgrano ${items.length} plik(ów)`);
      onReload();
    } catch (e) {
      toast.error(e.response?.data?.message || 'Błąd wgrywania plików');
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = async (e, runId, existingGroupKey = null) => {
    e.preventDefault();
    e.stopPropagation();
    setDragKey(null);
    if (!canWrite) return;
    const dt = e.dataTransfer;
    const items = [];
    if (dt.items && dt.items.length) {
      for (const it of [...dt.items]) {
        const entry = it.webkitGetAsEntry ? it.webkitGetAsEntry() : null;
        if (entry) items.push(...(await traverseEntry(entry)));
        else {
          const f = it.getAsFile();
          if (f) items.push({ file: f, relPath: f.name });
        }
      }
    } else if (dt.files) {
      for (const f of [...dt.files]) items.push({ file: f, relPath: f.name });
    }
    if (items.length) await uploadItems(runId, items, existingGroupKey);
  };

  const triggerPick = (runId, groupKey, isFolder) => {
    uploadTargetRef.current = { runId, groupKey };
    if (isFolder) folderPickerRef.current?.click();
    else filePickerRef.current?.click();
  };

  const onPickedFiles = async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (!files.length) return;
    const { runId, groupKey } = uploadTargetRef.current;
    const items = files.map((f) => ({ file: f, relPath: f.webkitRelativePath || f.name }));
    await uploadItems(runId, items, groupKey);
  };

  return (
    <div className="fixed inset-y-0 right-0 z-40 w-full max-w-2xl bg-white dark:bg-[#1e1e1e] border-l border-neutral-200 dark:border-neutral-700 shadow-2xl flex flex-col">
      <input ref={filePickerRef} type="file" multiple className="hidden" onChange={onPickedFiles} />
      <input ref={folderPickerRef} type="file" webkitdirectory="" directory="" multiple className="hidden" onChange={onPickedFiles} />

      {/* Header */}
      <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-700 flex items-center justify-between bg-neutral-50 dark:bg-[#252525]">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold font-mono text-neutral-900 dark:text-white">{code}</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
              {history.length === 1 ? '1 próba' : `${history.length} prób`}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {canWrite && (
            <button
              type="button"
              onClick={() => onQuickAddRun(code)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-orange-500 hover:bg-orange-600 text-white shadow-sm"
            >
              <Plus size={14} /> Nowe podejście ({currentVerLabel})
            </button>
          )}
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-neutral-700">
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Case metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-neutral-50 dark:bg-[#252525] border border-neutral-200 dark:border-neutral-700/70">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400 mb-1">Nazwa / opis przypadku</label>
            <input
              type="text"
              value={title}
              disabled={!canWrite || !catalogItem?.id}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => saveCaseMeta('title', title)}
              placeholder="Dodaj nazwę lub opis..."
              className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400 mb-1">Pokrywane wymagania</label>
            <input
              type="text"
              value={req}
              disabled={!canWrite || !catalogItem?.id}
              onChange={(e) => setReq(e.target.value)}
              onBlur={() => saveCaseMeta('requirement', req)}
              placeholder="np. SOAS1, SOAS2..."
              className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white"
            />
          </div>
        </div>

        {/* Runs history */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              Historia uruchomień (od najnowszego)
            </span>
            {uploading && <span className="text-xs text-emerald-600 animate-pulse">Wgrywanie plików...</span>}
          </div>

          {history.length === 0 ? (
            <div className="text-center py-8 text-xs text-neutral-400 border border-dashed border-neutral-300 dark:border-neutral-700 rounded-xl">
              Brak uruchomień dla {code}. Kliknij „+ Nowe podejście”, aby dodać pierwszy wynik.
            </div>
          ) : (
            <div className="space-y-3">
              {history.map((r, idx) => {
                const rUst = (r.linked_defects || []).filter((d) => d.defect_type === 'Usterka');
                const rSpo = (r.linked_defects || []).filter((d) => d.defect_type === 'Spostrzeżenie');
                const groups = new Map();
                for (const s of r.log_sections || []) {
                  groups.set(s.log_group, { key: s.log_group, sectionId: s.id, title: s.title || '', items: [] });
                }
                for (const a of r.attachments || []) {
                  const gk = a.log_group || '';
                  if (!groups.has(gk)) groups.set(gk, { key: gk, sectionId: null, title: a.caption || '', items: [] });
                  const g = groups.get(gk);
                  if (!g.title && a.caption) g.title = a.caption;
                  g.items.push(a);
                }

                return (
                  <div
                    key={r.id}
                    className={`rounded-xl border p-3.5 space-y-2.5 ${
                      idx === 0
                        ? 'bg-orange-50/30 dark:bg-orange-950/15 border-orange-300/70 dark:border-orange-800/50'
                        : 'bg-white dark:bg-[#252525] border-neutral-200 dark:border-neutral-700'
                    }`}
                  >
                    {/* Top row */}
                    <div className="flex flex-wrap items-center gap-2">
                      {idx === 0 ? (
                        <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-orange-500 text-white">Aktualne</span>
                      ) : (
                        <span className="px-2 py-0.5 text-[11px] font-medium rounded-full bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
                          Próba #{history.length - idx}
                        </span>
                      )}

                      <select
                        disabled={!canWrite}
                        value={r.version_a_id || ''}
                        onChange={(e) => saveRunField(r.id, 'version_a_id', e.target.value)}
                        className="px-2 py-1 text-xs font-semibold rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800"
                      >
                        <option value="" className={OPT_CLS}>A —</option>
                        {versA.map((v) => <option key={v.id} value={v.id} className={OPT_CLS}>A v{v.version_num}</option>)}
                      </select>

                      <select
                        disabled={!canWrite}
                        value={r.version_b_id || ''}
                        onChange={(e) => saveRunField(r.id, 'version_b_id', e.target.value)}
                        className="px-2 py-1 text-xs font-semibold rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800"
                      >
                        <option value="" className={OPT_CLS}>B —</option>
                        {versB.map((v) => <option key={v.id} value={v.id} className={OPT_CLS}>B v{v.version_num}</option>)}
                      </select>

                      <select
                        disabled={!canWrite}
                        value={r.result}
                        onChange={(e) => saveRunField(r.id, 'result', e.target.value)}
                        className={`px-2 py-1 text-xs font-semibold rounded-md border ${RESULT_BADGE[r.result] || ''}`}
                      >
                        {QA_RESULTS.map((res) => <option key={res} value={res} className={OPT_CLS}>{res}</option>)}
                      </select>

                      <div className="flex items-center gap-1">
                        <input
                          type="datetime-local"
                          disabled={!canWrite}
                          value={editingDate[r.id] !== undefined ? editingDate[r.id] : toDateTimeInput(r.execution_date)}
                          onChange={(e) => setEditingDate((prev) => ({ ...prev, [r.id]: e.target.value }))}
                          onBlur={(e) => {
                            const formatted = fromDateTimeInput(e.target.value);
                            setEditingDate((prev) => { const n = { ...prev }; delete n[r.id]; return n; });
                            if (formatted !== (r.execution_date || '')) saveRunField(r.id, 'execution_date', formatted);
                          }}
                          className="px-2 py-1 text-xs rounded-md bg-white dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200"
                        />
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => {
                              const now = nowDateTimeStr();
                              setEditingDate((prev) => { const n = { ...prev }; delete n[r.id]; return n; });
                              saveRunField(r.id, 'execution_date', now);
                            }}
                            title="Ustaw bieżącą datę i godzinę"
                            className="px-2 py-1 text-[11px] font-medium rounded-md bg-neutral-200 dark:bg-neutral-700 hover:bg-orange-100 dark:hover:bg-orange-950/50 hover:text-orange-600 text-neutral-700 dark:text-neutral-200"
                          >
                            Teraz
                          </button>
                        )}
                      </div>

                      {canWrite && (
                        <div className="ml-auto flex items-center gap-1">
                          <button type="button" onClick={() => onOpenNewDefect({ test_case: code, detected_a_id: r.version_a_id, detected_b_id: r.version_b_id, link_test_run_id: r.id })} className="p-1 text-neutral-400 hover:text-red-500" title="Zgłoś defekt z tego testu">
                            <Bug size={14} />
                          </button>
                          <button type="button" onClick={() => deleteRun(r.id)} className="p-1 text-neutral-400 hover:text-red-600" title="Usuń uruchomienie">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Linked defects */}
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className="text-neutral-500 dark:text-neutral-400 font-medium">Usterki:</span>
                        {rUst.map((d) => (
                          <button key={d.defect_id} type="button" onClick={() => onOpenDefect(d.defect_id)} className={`px-1.5 py-0.5 rounded font-bold border ${isClosedStatus(d.status) ? 'bg-neutral-100 text-neutral-400 line-through dark:bg-neutral-800' : 'bg-red-100 text-red-700 border-red-200 dark:bg-red-900/40 dark:text-red-300'}`}>
                            #{d.defect_number}
                          </button>
                        ))}
                        {canWrite && (
                          <button type="button" onClick={() => onOpenLinkModal(r.id)} className="px-1.5 py-0.5 rounded border border-dashed border-neutral-300 dark:border-neutral-600 text-neutral-500 hover:text-orange-500 hover:border-orange-500" title="Powiąż defekty">
                            +
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className="text-neutral-500 dark:text-neutral-400 font-medium">Spostrz.:</span>
                        {rSpo.map((d) => (
                          <button key={d.defect_id} type="button" onClick={() => onOpenDefect(d.defect_id)} className={`px-1.5 py-0.5 rounded font-bold border ${isClosedStatus(d.status) ? 'bg-neutral-100 text-neutral-400 line-through dark:bg-neutral-800' : 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-300'}`}>
                            #{d.defect_number}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Clean inline note input (no window.prompt, no emoji) */}
                    <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-neutral-100/70 dark:bg-[#1b1b1e] border border-neutral-200/80 dark:border-neutral-700/70 focus-within:border-orange-500 transition-colors">
                      <MessageSquare size={13} className="text-neutral-400 shrink-0" />
                      <input
                        type="text"
                        disabled={!canWrite}
                        defaultValue={r.notes || ''}
                        key={`note_${r.id}_${r.notes || ''}`}
                        placeholder="Dodaj notatkę do uruchomienia..."
                        onBlur={(e) => {
                          if (e.target.value !== (r.notes || '')) saveRunField(r.id, 'notes', e.target.value);
                        }}
                        onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }}
                        className="flex-1 bg-transparent text-xs outline-none text-neutral-800 dark:text-neutral-200 placeholder:text-neutral-400"
                      />
                    </div>

                    {/* Log sections / drop zone */}
                    <div
                      onDragOver={(e) => { e.preventDefault(); setDragKey(`run_${r.id}`); }}
                      onDragLeave={() => setDragKey(null)}
                      onDrop={(e) => handleDrop(e, r.id, null)}
                      className={`rounded-lg border p-2.5 transition-colors ${
                        dragKey === `run_${r.id}`
                          ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-900/20'
                          : 'border-neutral-200 dark:border-neutral-700/80 bg-neutral-50/60 dark:bg-[#1e1e1e]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                          Logi i załączniki {groups.size === 0 && '(przeciągnij pliki / folder lub dodaj sekcję)'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {canWrite && (
                            <button type="button" onClick={() => createLogSection(r.id)} className="px-2 py-0.5 text-[11px] font-medium rounded bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 hover:border-emerald-500 text-neutral-700 dark:text-neutral-200">
                              + Sekcja
                            </button>
                          )}
                          {(r.attachments || []).length > 0 && (
                            <a href={qaApiUrl(`/attachments/download-zip?entity_type=test_run&entity_id=${r.id}`)} className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded bg-orange-500 text-white hover:bg-orange-600">
                              <Download size={11} /> ZIP
                            </a>
                          )}
                        </div>
                      </div>

                      {[...groups.values()].length > 0 && (
                        <div className="space-y-2">
                          {[...groups.values()].map((g) => (
                            <div
                              key={g.key || '_default'}
                              onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setDragKey(`grp_${r.id}_${g.key}`); }}
                              onDragLeave={() => setDragKey(null)}
                              onDrop={(e) => handleDrop(e, r.id, g.key)}
                              className={`rounded-lg border p-2 ${
                                dragKey === `grp_${r.id}_${g.key}`
                                  ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-900/30'
                                  : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#262626]'
                              }`}
                            >
                              <div className="flex items-center gap-1.5 mb-1.5">
                                <input
                                  type="text"
                                  disabled={!canWrite}
                                  defaultValue={g.title}
                                  placeholder="Tytuł sekcji / części przypadku..."
                                  onBlur={(e) => {
                                    if (e.target.value !== g.title) {
                                      if (g.sectionId) renameLogSection(g.sectionId, e.target.value);
                                      else api.put('/tests/qa/attachments/group', { entity_type: 'test_run', entity_id: r.id, log_group: g.key, caption: e.target.value }).then(onReload);
                                    }
                                  }}
                                  className="flex-1 text-xs font-medium bg-transparent border-b border-transparent focus:border-emerald-500 outline-none text-neutral-800 dark:text-neutral-100"
                                />
                                {canWrite && (
                                  <>
                                    <button type="button" onClick={() => triggerPick(r.id, g.key, false)} className="p-1 text-neutral-400 hover:text-emerald-600" title="Dodaj pliki">
                                      <FileUp size={13} />
                                    </button>
                                    <button type="button" onClick={() => triggerPick(r.id, g.key, true)} className="p-1 text-neutral-400 hover:text-amber-600" title="Dodaj cały folder">
                                      <FolderUp size={13} />
                                    </button>
                                  </>
                                )}
                                {g.items.length > 0 && (
                                  <a href={qaApiUrl(`/attachments/download-zip?entity_type=test_run&entity_id=${r.id}&log_group=${encodeURIComponent(g.key)}`)} className="px-1.5 py-0.5 text-[10px] rounded bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-emerald-100" title="Pobierz sekcję jako ZIP">
                                    ZIP
                                  </a>
                                )}
                                {canWrite && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (g.sectionId) deleteLogSection(g.sectionId);
                                      else if (window.confirm('Usunąć pliki z tej grupy?')) {
                                        api.delete('/tests/qa/attachments/group', { data: { entity_type: 'test_run', entity_id: r.id, log_group: g.key } }).then(onReload);
                                      }
                                    }}
                                    className="p-0.5 text-neutral-400 hover:text-red-500"
                                    title="Usuń sekcję"
                                  >
                                    <X size={13} />
                                  </button>
                                )}
                              </div>
                              {g.items.length > 0 ? (
                                <LogTree runId={r.id} attachments={g.items} logGroup={g.key} canWrite={canWrite} onReload={onReload} />
                              ) : (
                                <div className="text-[11px] text-neutral-400 italic py-1 text-center">
                                  Przeciągnij pliki lub folder tutaj albo użyj ikon powyżej.
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default QaCaseDrawer;
