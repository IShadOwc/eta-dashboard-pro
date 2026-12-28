import React, { useState, useEffect } from 'react';
import {
  X, Save, RotateCcw, Trash2, Upload, FileText, MessageSquare, CheckCircle2,
} from 'lucide-react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import {
  QA_DEFECT_TYPES, QA_DEFECT_STATUSES, isClosedStatus, todayStr,
  parseDefectDocs, isImageFile, qaApiUrl,
} from './qaHelpers';
import QaTicketThread from './QaTicketThread';

const VersionChips = ({ versions, selectedId, onSelect, colorClass, disabled }) => (
  <div className="flex flex-wrap gap-1">
    <button
      type="button"
      disabled={disabled}
      onClick={() => onSelect(null)}
      className={`px-2 py-0.5 text-[11px] rounded border transition-colors ${
        !selectedId
          ? 'bg-neutral-800 text-white border-neutral-800 dark:bg-neutral-200 dark:text-neutral-900'
          : 'bg-white dark:bg-[#1e1e1e] text-neutral-500 border-neutral-300 dark:border-neutral-700 hover:border-neutral-400'
      }`}
    >
      brak
    </button>
    {versions.map((v) => {
      const active = Number(selectedId) === Number(v.id);
      return (
        <button
          key={v.id}
          type="button"
          disabled={disabled}
          title={v.label}
          onClick={() => onSelect(v.id)}
          className={`px-2 py-0.5 text-[11px] font-semibold rounded border transition-colors ${
            active
              ? colorClass
              : 'bg-white dark:bg-[#1e1e1e] text-neutral-700 dark:text-neutral-300 border-neutral-300 dark:border-neutral-700 hover:border-neutral-400'
          }`}
        >
          v{v.version_num}
        </button>
      );
    })}
  </div>
);

const QaDefectDrawer = ({
  defect,
  project,
  catalog,
  versions,
  users,
  documents,
  canWrite,
  onClose,
  onReload,
  onOpenReopen,
}) => {
  const [form, setForm] = useState(null);
  const [docs, setDocs] = useState([]);
  const [newDoc, setNewDoc] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!defect) {
      setForm(null);
      setAttachments([]);
      return;
    }
    setForm({
      test_case: defect.test_case || '',
      defect_type: defect.defect_type || 'Usterka',
      status: defect.status || 'Nowy',
      assignee: defect.assignee || '',
      reported_date: defect.reported_date || '',
      closed_date: defect.closed_date || '',
      detected_a_id: defect.detected_a_id || null,
      detected_b_id: defect.detected_b_id || null,
      fixed_a_id: defect.fixed_a_id || null,
      fixed_b_id: defect.fixed_b_id || null,
      description: defect.description || '',
      comment: defect.comment || '',
      dev_note: defect.dev_note || '',
      target_plc: defect.target_plc || '',
      component: defect.component || '',
      reporter: defect.reporter || '',
    });
    setDocs(parseDefectDocs(defect));
    fetchAttachments(defect.id);
  }, [defect?.id, defect?.updatedAt]);

  const fetchAttachments = async (defectId) => {
    try {
      const res = await api.get(`/tests/qa/attachments?entity_type=defect&entity_id=${defectId}`);
      setAttachments(res.data || []);
    } catch {
      setAttachments([]);
    }
  };

  // Ctrl+V wklejanie zrzutu ekranu gdy otwarty jest drawer
  useEffect(() => {
    if (!defect || !canWrite) return;
    const onPaste = async (e) => {
      const items = e.clipboardData?.items || [];
      for (const it of items) {
        if (it.type && it.type.startsWith('image/')) {
          const file = it.getAsFile();
          if (file) {
            e.preventDefault();
            await uploadFile(file);
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [defect?.id, canWrite]);

  if (!defect || !form) return null;

  const versA = versions.filter((v) => v.plc === 'PLCA');
  const versB = versions.filter((v) => v.plc === 'PLCB');

  const teamSuggestions = [
    ...new Set([
      ...String(project?.team_members || '').split(',').map((s) => s.trim()).filter(Boolean),
      ...(users || []).map((u) => u.full_name || u.username).filter(Boolean),
    ]),
  ];

  const currentAssignees = String(form.assignee || '').split(/\s*\/\s*/).map((s) => s.trim()).filter(Boolean);
  const toggleAssignee = (name) => {
    if (!canWrite) return;
    const next = currentAssignees.includes(name)
      ? currentAssignees.filter((x) => x !== name)
      : [...currentAssignees, name];
    setForm((f) => ({ ...f, assignee: next.join(' / ') }));
  };

  const handleStatusChange = (st) => {
    if (!canWrite) return;
    setForm((f) => {
      const next = { ...f, status: st };
      if (isClosedStatus(st) && !next.closed_date) {
        next.closed_date = todayStr();
        if (!next.fixed_a_id && project?.current_version_a_id) next.fixed_a_id = project.current_version_a_id;
        if (!next.fixed_b_id && project?.current_version_b_id) next.fixed_b_id = project.current_version_b_id;
      } else if (!isClosedStatus(st)) {
        next.closed_date = '';
      }
      return next;
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!canWrite) return;
    setSaving(true);
    try {
      const specMatch = docs.find((l) => l.includes('T-2020091007') || l.toLowerCase().includes('specyfikacja'));
      await api.put(`/tests/qa/defects/${defect.id}`, {
        ...form,
        document_ref: docs.join('\n'),
        test_spec: specMatch || project?.default_spec || '',
      });
      toast.success(`Zapisano defekt #${defect.defect_number}`);
      onReload();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd zapisu defektu');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!canWrite || !window.confirm(`Usunąć defekt #${defect.defect_number} wraz z historią i załącznikami?`)) return;
    try {
      await api.delete(`/tests/qa/defects/${defect.id}`);
      toast.success('Usunięto defekt');
      onClose();
      onReload();
    } catch {
      toast.error('Błąd usuwania defektu');
    }
  };

  const uploadFile = async (file) => {
    if (!file || !canWrite) return;
    const fd = new FormData();
    fd.append('entity_type', 'defect');
    fd.append('entity_id', String(defect.id));
    fd.append('file', file);
    try {
      await api.post('/tests/qa/attachments', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success('Dodano załącznik');
      await fetchAttachments(defect.id);
      onReload();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd wgrywania pliku');
    }
  };

  const deleteAtt = async (aid) => {
    if (!canWrite || !window.confirm('Usunąć załącznik?')) return;
    try {
      await api.delete(`/tests/qa/attachments/${aid}`);
      await fetchAttachments(defect.id);
      onReload();
    } catch {
      toast.error('Błąd usuwania załącznika');
    }
  };

  const addDoc = () => {
    const clean = newDoc.trim();
    if (!clean) return;
    if (!docs.includes(clean)) setDocs([...docs, clean]);
    setNewDoc('');
  };

  return (
    <div className="fixed inset-y-0 right-0 z-40 w-full max-w-4xl bg-white dark:bg-[#1e1e1e] border-l border-neutral-200 dark:border-neutral-700 shadow-2xl flex flex-col">
      {/* Header */}
      <div className="px-5 py-3 border-b border-neutral-200 dark:border-neutral-700 flex items-center justify-between bg-neutral-50 dark:bg-[#252525]">
        <div>
          <span className="text-lg font-bold text-neutral-900 dark:text-white">
            Defekt #{defect.defect_number}
          </span>
          <span className="ml-2 text-xs text-neutral-500 dark:text-neutral-400">
            {defect.test_case} • {defect.defect_type}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {canWrite && (
            <>
              <button
                type="submit"
                form="qaDefectDrawerForm"
                disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-orange-500 hover:bg-orange-600 text-white shadow-sm disabled:opacity-50"
              >
                <Save size={14} /> {saving ? 'Zapisywanie...' : 'Zapisz zmiany'}
              </button>
              <button
                type="button"
                onClick={() => onOpenReopen(defect)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-neutral-200 dark:bg-neutral-700 hover:bg-neutral-300 dark:hover:bg-neutral-600 text-neutral-800 dark:text-white"
              >
                <RotateCcw size={13} /> Re-open
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
                title="Usuń defekt"
              >
                <Trash2 size={15} />
              </button>
            </>
          )}
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-white">
            <X size={18} />
          </button>
        </div>
      </div>

      {/* 2-Column Body */}
      <form id="qaDefectDrawerForm" onSubmit={handleSave} className="flex-1 overflow-y-auto p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* LEFT COLUMN */}
        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#252525] border border-neutral-200 dark:border-neutral-700/80 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase text-neutral-500 dark:text-neutral-400 mb-1">Przypadek</label>
                <input
                  type="text"
                  required
                  disabled={!canWrite}
                  list="qaCaseDatalist"
                  value={form.test_case}
                  onChange={(e) => setForm({ ...form, test_case: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs font-bold font-mono rounded-lg bg-white dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white"
                />
                <datalist id="qaCaseDatalist">
                  {catalog.map((c) => <option key={c.code} value={c.code}>{c.title}</option>)}
                </datalist>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-neutral-500 dark:text-neutral-400 mb-1">Typ</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {QA_DEFECT_TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      disabled={!canWrite}
                      onClick={() => setForm({ ...form, defect_type: t })}
                      className={`py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                        form.defect_type === t
                          ? (t === 'Usterka' ? 'bg-red-600 text-white border-red-600' : 'bg-amber-500 text-white border-amber-500')
                          : 'bg-white dark:bg-[#1e1e1e] text-neutral-600 dark:text-neutral-300 border-neutral-300 dark:border-neutral-700'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase text-neutral-500 dark:text-neutral-400 mb-1">Status (workflow ticketu)</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {QA_DEFECT_STATUSES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={!canWrite}
                    onClick={() => handleStatusChange(st)}
                    className={`py-1.5 px-2 text-xs font-semibold rounded-lg border transition-colors ${
                      form.status === st
                        ? 'bg-orange-500 text-white border-orange-500'
                        : 'bg-white dark:bg-[#1e1e1e] text-neutral-600 dark:text-neutral-300 border-neutral-300 dark:border-neutral-700 hover:border-orange-400'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase text-neutral-500 dark:text-neutral-400 mb-1">Docelowy sterownik naprawy</label>
              <div className="grid grid-cols-4 gap-1.5">
                {[['', 'Brak'], ['PLCA', 'PLC A'], ['PLCB', 'PLC B'], ['PLCA/PLCB', 'Oba']].map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    disabled={!canWrite}
                    onClick={() => setForm({ ...form, target_plc: val })}
                    className={`py-1 text-xs font-semibold rounded-lg border transition-colors ${
                      (form.target_plc || '') === val
                        ? 'bg-orange-500 text-white border-orange-500'
                        : 'bg-white dark:bg-[#1e1e1e] text-neutral-600 dark:text-neutral-300 border-neutral-300 dark:border-neutral-700'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase text-neutral-500 dark:text-neutral-400 mb-1">
                Przypisana osoba ({teamSuggestions.length} użytkowników)
              </label>
              <div className="flex flex-wrap gap-1 mb-1.5 max-h-24 overflow-y-auto p-1 rounded-lg bg-white/60 dark:bg-[#1a1a1c] border border-neutral-200 dark:border-neutral-700/70">
                {teamSuggestions.map((name) => {
                  const active = currentAssignees.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      disabled={!canWrite}
                      onClick={() => toggleAssignee(name)}
                      className={`px-2 py-0.5 text-[11px] rounded-full border transition-colors ${
                        active
                          ? 'bg-orange-500 text-white border-orange-500'
                          : 'bg-white dark:bg-[#1e1e1e] text-neutral-600 dark:text-neutral-300 border-neutral-300 dark:border-neutral-700 hover:border-orange-400'
                      }`}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                disabled={!canWrite}
                value={form.assignee}
                onChange={(e) => setForm({ ...form, assignee: e.target.value })}
                placeholder="lub wpisz inną osobę..."
                className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-amber-50/40 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/50 space-y-2">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-amber-700 dark:text-amber-400">
              <MessageSquare size={12} /> Komentarz testera / uwaga
            </label>
            <textarea
              rows={2}
              disabled={!canWrite}
              value={form.comment}
              onChange={(e) => setForm({ ...form, comment: e.target.value })}
              placeholder="Dodaj komentarz lub uwagę do zamknięcia..."
              className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#1e1e1e] border border-amber-200 dark:border-amber-800/60 text-neutral-900 dark:text-white"
            />
          </div>

          <div className="p-3.5 rounded-xl bg-violet-50/40 dark:bg-violet-950/20 border border-violet-200/80 dark:border-violet-800/50 space-y-2">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-violet-700 dark:text-violet-300">
              <CheckCircle2 size={12} /> Notatka programisty z naprawy
            </label>
            <textarea
              rows={2}
              disabled={!canWrite}
              value={form.dev_note}
              onChange={(e) => setForm({ ...form, dev_note: e.target.value })}
              placeholder="Opis wdrożonej poprawki (widoczny również w Oprogramowaniu)..."
              className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#1e1e1e] border border-violet-200 dark:border-violet-800/60 text-neutral-900 dark:text-white"
            />
          </div>

          <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#252525] border border-neutral-200 dark:border-neutral-700/80">
            <label className="block text-[11px] font-semibold uppercase text-neutral-500 dark:text-neutral-400 mb-1">Opis błędu *</label>
            <textarea
              rows={6}
              required
              disabled={!canWrite}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white leading-relaxed"
            />
          </div>

          {/* Konwersacja ticketu (wspólny wątek Testy <-> Oprogramowanie) */}
          <QaTicketThread defectId={defect.id} canWrite={canWrite} onChanged={onReload} />
        </div>

        {/* RIGHT COLUMN */}
        <div className="space-y-3">
          {/* Wykrycie */}
          <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#252525] border border-neutral-200 dark:border-neutral-700/80 space-y-2.5">
            <div className="text-[11px] font-semibold uppercase text-neutral-500 dark:text-neutral-400">Wykrycie</div>
            <div className="flex items-center gap-2">
              <span className="w-14 text-[11px] font-semibold text-neutral-500">Data</span>
              {canWrite && (
                <button type="button" onClick={() => setForm({ ...form, reported_date: todayStr() })} className="px-2 py-1 text-[11px] rounded bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-emerald-100">
                  Dziś
                </button>
              )}
              <input
                type="date"
                disabled={!canWrite}
                value={form.reported_date}
                onChange={(e) => setForm({ ...form, reported_date: e.target.value })}
                className="px-2 py-1 text-xs rounded-lg bg-white dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white"
              />
            </div>
            <div className="flex items-start gap-2">
              <span className="w-14 text-[11px] font-bold text-blue-600 dark:text-blue-400 pt-0.5">PLC A</span>
              <VersionChips versions={versA} selectedId={form.detected_a_id} disabled={!canWrite} onSelect={(id) => setForm({ ...form, detected_a_id: id })} colorClass="bg-blue-600 text-white border-blue-600" />
            </div>
            <div className="flex items-start gap-2">
              <span className="w-14 text-[11px] font-bold text-violet-600 dark:text-violet-400 pt-0.5">PLC B</span>
              <VersionChips versions={versB} selectedId={form.detected_b_id} disabled={!canWrite} onSelect={(id) => setForm({ ...form, detected_b_id: id })} colorClass="bg-violet-600 text-white border-violet-600" />
            </div>
          </div>

          {/* Zamknięcie / Naprawa */}
          <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#252525] border border-neutral-200 dark:border-neutral-700/80 space-y-2.5">
            <div className="text-[11px] font-semibold uppercase text-neutral-500 dark:text-neutral-400">Zamknięcie / Naprawa</div>
            <div className="flex items-center gap-2">
              <span className="w-14 text-[11px] font-semibold text-neutral-500">Data</span>
              {canWrite && (
                <button type="button" onClick={() => setForm({ ...form, closed_date: todayStr() })} className="px-2 py-1 text-[11px] rounded bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-emerald-100">
                  Dziś
                </button>
              )}
              <input
                type="date"
                disabled={!canWrite}
                value={form.closed_date}
                onChange={(e) => setForm({ ...form, closed_date: e.target.value })}
                className="px-2 py-1 text-xs rounded-lg bg-white dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white"
              />
              {canWrite && form.closed_date && (
                <button type="button" onClick={() => setForm({ ...form, closed_date: '' })} className="px-1.5 py-1 text-xs text-neutral-400 hover:text-red-500" title="Wyczyść datę">×</button>
              )}
            </div>
            <div className="flex items-start gap-2">
              <span className="w-14 text-[11px] font-bold text-blue-600 dark:text-blue-400 pt-0.5">PLC A</span>
              <VersionChips versions={versA} selectedId={form.fixed_a_id} disabled={!canWrite} onSelect={(id) => setForm({ ...form, fixed_a_id: id })} colorClass="bg-blue-600 text-white border-blue-600" />
            </div>
            <div className="flex items-start gap-2">
              <span className="w-14 text-[11px] font-bold text-violet-600 dark:text-violet-400 pt-0.5">PLC B</span>
              <VersionChips versions={versB} selectedId={form.fixed_b_id} disabled={!canWrite} onSelect={(id) => setForm({ ...form, fixed_b_id: id })} colorClass="bg-violet-600 text-white border-violet-600" />
            </div>
          </div>

          {/* Załączniki + Ctrl+V */}
          <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#252525] border border-neutral-200 dark:border-neutral-700/80 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase text-neutral-500 dark:text-neutral-400">
                Załączniki (wklej screen przez Ctrl+V)
              </span>
              {canWrite && (
                <label className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 cursor-pointer hover:border-emerald-500">
                  <Upload size={11} /> + Plik
                  <input type="file" className="hidden" onChange={(e) => { if (e.target.files?.[0]) uploadFile(e.target.files[0]); e.target.value = ''; }} />
                </label>
              )}
            </div>
            {attachments.length === 0 ? (
              <div className="text-xs text-neutral-400 italic py-2">Brak załączników. Wklej zrzut ekranu (Ctrl+V) lub dodaj plik.</div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {attachments.map((a) => (
                  <div key={a.id} className="relative group rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1e1e1e] p-1.5">
                    {isImageFile(a.filename, a.mime_type) ? (
                      <a href={qaApiUrl(`/attachments/${a.id}/file`)} target="_blank" rel="noreferrer">
                        <img src={qaApiUrl(`/attachments/${a.id}/file`)} alt={a.filename} className="w-full h-24 object-cover rounded" />
                      </a>
                    ) : (
                      <a href={qaApiUrl(`/attachments/${a.id}/file?download=1`)} className="flex items-center gap-1.5 p-2 text-xs text-emerald-700 dark:text-emerald-400 truncate">
                        <FileText size={14} className="shrink-0" /> <span className="truncate">{a.filename}</span>
                      </a>
                    )}
                    <div className="text-[10px] text-neutral-500 truncate mt-1">{a.filename}</div>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => deleteAtt(a.id)}
                        className="absolute top-1 right-1 p-1 rounded bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                        title="Usuń załącznik"
                      >
                        <X size={11} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Historia Re-openów */}
          {(defect.history || []).length > 0 && (
            <div className="p-3.5 rounded-xl bg-violet-50/40 dark:bg-violet-950/20 border border-violet-200 dark:border-violet-800/60 space-y-2">
              <div className="text-[11px] font-semibold uppercase text-violet-700 dark:text-violet-300">
                Historia poprzednich prób naprawy ({defect.history.length})
              </div>
              <div className="space-y-1.5">
                {defect.history.map((h) => (
                  <div key={h.id} className="p-2 rounded-lg bg-white dark:bg-[#1e1e1e] border border-violet-200/70 dark:border-violet-800/50 text-xs">
                    <div className="flex items-center justify-between font-semibold text-neutral-800 dark:text-neutral-200">
                      <span>Iteracja #{h.iteration}</span>
                      <span className="text-[11px] text-neutral-500">{h.reported_date || '—'} → {h.closed_date || 'otw.'}</span>
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Wyk.: A v{h.det_a_num || '-'} / B v{h.det_b_num || '-'} • Nap.: A v{h.fix_a_num || '-'} / B v{h.fix_b_num || '-'}
                      {h.assignee ? ` • ${h.assignee}` : ''}
                    </div>
                    {h.comment && <div className="text-[11px] text-neutral-700 dark:text-neutral-300 mt-1 italic">{h.comment}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Powiązane dokumenty */}
          <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#252525] border border-neutral-200 dark:border-neutral-700/80 space-y-2">
            <div className="text-[11px] font-semibold uppercase text-neutral-500 dark:text-neutral-400">Powiązane dokumenty</div>
            <div className="space-y-1">
              {docs.length === 0 ? (
                <div className="text-xs text-neutral-400 italic">Brak powiązanych dokumentów</div>
              ) : docs.map((doc, i) => (
                <div key={i} className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-700 text-xs">
                  <span className="inline-flex items-center gap-1.5 truncate text-neutral-700 dark:text-neutral-200" title={doc}>
                    <FileText size={12} className="text-neutral-400 shrink-0" />
                    <span className="truncate">{doc}</span>
                  </span>
                  {canWrite && (
                    <button type="button" onClick={() => setDocs(docs.filter((_, idx) => idx !== i))} className="text-neutral-400 hover:text-red-500">
                      <X size={12} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {canWrite && (
              <div className="flex gap-1.5">
                <input
                  type="text"
                  list="qaDocsDatalist"
                  value={newDoc}
                  onChange={(e) => setNewDoc(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addDoc(); } }}
                  placeholder="Dodaj dokument / specyfikację..."
                  className="flex-1 px-2 py-1 text-xs rounded-lg bg-white dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white"
                />
                <datalist id="qaDocsDatalist">
                  {(documents || []).map((doc) => (
                    <option key={doc.id} value={doc.title || doc.name || doc.code} />
                  ))}
                </datalist>
                <button type="button" onClick={addDoc} className="px-2.5 py-1 text-xs font-medium rounded-lg bg-neutral-200 dark:bg-neutral-700 hover:bg-neutral-300 text-neutral-800 dark:text-white">
                  + Dodaj
                </button>
              </div>
            )}
          </div>
        </div>
      </form>
    </div>
  );
};

export default QaDefectDrawer;
