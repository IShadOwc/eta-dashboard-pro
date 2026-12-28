import React, { useState, useEffect } from 'react';
import { X, Plus, Trash2, AlertTriangle, AlertCircle, Check, DownloadCloud, ListPlus, CheckCircle2 } from 'lucide-react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import {
  QA_RESULTS, QA_DEFECT_TYPES, todayStr, nowDateTimeStr, offsetDateTimeStr,
  toDateTimeInput, fromDateTimeInput,
} from './qaHelpers';

const ModalShell = ({ title, onClose, maxW = 'max-w-lg', children }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
    <div
      onClick={(e) => e.stopPropagation()}
      className={`bg-white dark:bg-[#242424] rounded-xl shadow-2xl border border-neutral-200 dark:border-neutral-700 w-full ${maxW} max-h-[90vh] flex flex-col overflow-hidden`}
    >
      <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-700 flex items-center justify-between bg-neutral-50 dark:bg-[#2a2a2a]">
        <h3 className="text-sm font-bold text-neutral-900 dark:text-white">{title}</h3>
        <button type="button" onClick={onClose} className="p-1 rounded text-neutral-400 hover:text-neutral-700 dark:hover:text-white">
          <X size={18} />
        </button>
      </div>
      <div className="p-5 overflow-y-auto flex-1">{children}</div>
    </div>
  </div>
);

// ==================== 1. NEW PROJECT MODAL ====================
export const NewProjectModal = ({ projects, lookups, onClose, onCreated }) => {
  const [name, setName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [copyFrom, setCopyFrom] = useState('');
  const [copyCatalog, setCopyCatalog] = useState(true);
  const [productId, setProductId] = useState('');
  const [swA, setSwA] = useState('');
  const [swB, setSwB] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const res = await api.post('/tests/qa/projects', {
        name: name.trim(),
        project_name: projectName.trim() || name.trim(),
        copy_from_project_id: copyFrom ? Number(copyFrom) : null,
        copy_catalog: copyCatalog,
        product_id: productId ? Number(productId) : null,
        software_project_a_id: swA ? Number(swA) : null,
        software_project_b_id: swB ? Number(swB) : null,
      });
      toast.success(`Utworzono projekt "${res.data.name}"`);
      onCreated(res.data.id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd tworzenia projektu');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title="Nowy projekt / iteracja QA" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        <div>
          <label className="block font-semibold text-neutral-600 dark:text-neutral-300 mb-1">Nazwa projektu / iteracji *</label>
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="np. Sowa – Iteracja 7" className="w-full px-3 py-2 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white" />
        </div>
        <div>
          <label className="block font-semibold text-neutral-600 dark:text-neutral-300 mb-1">Nazwa obiektu (do raportu .docx)</label>
          <input value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="np. Sowa" className="w-full px-3 py-2 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white" />
        </div>
        {projects.length > 0 && (
          <div className="p-3 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-700 space-y-2">
            <label className="block font-semibold text-neutral-600 dark:text-neutral-300">Skopiuj ustawienia i wersje z istniejącego projektu (opcjonalnie)</label>
            <select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#252525] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white">
              <option value="">— Pusty projekt —</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {copyFrom && (
              <label className="flex items-center gap-2 text-neutral-600 dark:text-neutral-300">
                <input type="checkbox" checked={copyCatalog} onChange={(e) => setCopyCatalog(e.target.checked)} />
                Skopiuj także katalog przypadków testowych
              </label>
            )}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <label className="block font-semibold text-neutral-600 dark:text-neutral-300 mb-1">Produkt (opcj.)</label>
            <select value={productId} onChange={(e) => setProductId(e.target.value)} className="w-full px-2 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white">
              <option value="">Brak</option>
              {(lookups.products || []).map((p) => <option key={p.id} value={p.id}>{p.name} {p.serial_number ? `(${p.serial_number})` : ''}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-neutral-600 dark:text-neutral-300 mb-1">Software PLC A</label>
            <select value={swA} onChange={(e) => setSwA(e.target.value)} className="w-full px-2 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white">
              <option value="">Brak</option>
              {(lookups.softwareProjects || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-neutral-600 dark:text-neutral-300 mb-1">Software PLC B</label>
            <select value={swB} onChange={(e) => setSwB(e.target.value)} className="w-full px-2 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white">
              <option value="">Brak</option>
              {(lookups.softwareProjects || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-700">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg text-neutral-500 hover:text-neutral-800 dark:hover:text-white">Anuluj</button>
          <button type="submit" disabled={saving} className="px-4 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold disabled:opacity-50">
            {saving ? 'Tworzenie...' : 'Utwórz projekt'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

// ==================== 2. NEW TEST RUN MODAL (TACTILE TILES) ====================
export const NewRunModal = ({ projectId, catalog, versions, defaultVerA, defaultVerB, onClose, onSaved }) => {
  const [testCase, setTestCase] = useState(catalog[0]?.code || '');
  const [addingInline, setAddingInline] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [result, setResult] = useState('W trakcie');
  const [verA, setVerA] = useState(defaultVerA || null);
  const [verB, setVerB] = useState(defaultVerB || null);
  const [date, setDate] = useState(nowDateTimeStr());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const versA = versions.filter((v) => v.plc === 'PLCA');
  const versB = versions.filter((v) => v.plc === 'PLCB');

  const handleConfirmInline = async () => {
    const clean = newCode.trim();
    if (!clean) return;
    try {
      await api.post(`/tests/qa/projects/${projectId}/test-cases`, { code: clean });
      setTestCase(clean);
      setNewCode('');
      setAddingInline(false);
      onSaved(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd dodawania przypadku');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!testCase.trim()) return toast.error('Wybierz lub dodaj przypadek testowy');
    setSaving(true);
    try {
      await api.post(`/tests/qa/projects/${projectId}/test-runs`, {
        test_case: testCase.trim(),
        version_a_id: verA,
        version_b_id: verB,
        result,
        execution_date: date || null,
        notes,
      });
      toast.success(`Dodano uruchomienie dla ${testCase}`);
      onSaved(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd dodawania uruchomienia');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title="Nowe uruchomienie testu" onClose={onClose} maxW="max-w-xl">
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="font-semibold uppercase text-[11px] text-neutral-500">Przypadek testowy</span>
            <button type="button" onClick={() => setAddingInline(!addingInline)} className="text-orange-500 hover:underline font-semibold">
              + Nowy przypadek
            </button>
          </div>
          {addingInline && (
            <div className="flex gap-1.5 mb-2">
              <input value={newCode} onChange={(e) => setNewCode(e.target.value)} placeholder="Kod (np. SW021)" className="flex-1 px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
              <button type="button" onClick={handleConfirmInline} className="px-3 py-1.5 rounded-lg bg-orange-500 text-white font-semibold">Dodaj</button>
            </div>
          )}
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5 max-h-36 overflow-y-auto p-2 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-700">
            {catalog.map((c) => (
              <button
                key={c.code}
                type="button"
                title={c.title || c.code}
                onClick={() => setTestCase(c.code)}
                className={`px-2 py-1.5 rounded-md font-mono font-bold text-center border transition-colors ${
                  testCase === c.code
                    ? 'bg-orange-500 text-white border-orange-500'
                    : 'bg-white dark:bg-[#262626] text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-neutral-700 hover:border-orange-400'
                }`}
              >
                {c.code}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="font-semibold uppercase text-[11px] text-neutral-500 mb-1.5">Wynik</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {QA_RESULTS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setResult(r)}
                className={`py-2 px-2 rounded-lg font-semibold border transition-colors ${
                  result === r
                    ? 'bg-orange-500 text-white border-orange-500'
                    : 'bg-neutral-50 dark:bg-[#1e1e1e] text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:border-orange-400'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div className="p-3 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-700 space-y-2">
          <div className="flex items-start gap-2">
            <span className="w-12 font-bold text-blue-600 dark:text-blue-400 pt-1">PLC A</span>
            <div className="flex flex-wrap gap-1">
              {versA.map((v) => (
                <button key={v.id} type="button" onClick={() => setVerA(verA === v.id ? null : v.id)} className={`px-2 py-0.5 rounded border font-semibold ${verA === v.id ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-[#262626] border-neutral-300 dark:border-neutral-700'}`}>
                  v{v.version_num}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-start gap-2">
            <span className="w-12 font-bold text-violet-600 dark:text-violet-400 pt-1">PLC B</span>
            <div className="flex flex-wrap gap-1">
              {versB.map((v) => (
                <button key={v.id} type="button" onClick={() => setVerB(verB === v.id ? null : v.id)} className={`px-2 py-0.5 rounded border font-semibold ${verB === v.id ? 'bg-violet-600 text-white border-violet-600' : 'bg-white dark:bg-[#262626] border-neutral-300 dark:border-neutral-700'}`}>
                  v{v.version_num}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold uppercase text-[11px] text-neutral-500 mb-1">Data i godzina wykonania</label>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => setDate(nowDateTimeStr())} className="px-2 py-1.5 rounded bg-neutral-200 dark:bg-neutral-700 shrink-0">Teraz</button>
              <button type="button" onClick={() => setDate(offsetDateTimeStr(-1))} className="px-2 py-1.5 rounded bg-neutral-200 dark:bg-neutral-700 shrink-0">Wczoraj</button>
              <input
                type="datetime-local"
                value={toDateTimeInput(date)}
                onChange={(e) => setDate(fromDateTimeInput(e.target.value))}
                className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold uppercase text-[11px] text-neutral-500 mb-1">Notatka</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Opcjonalne uwagi..." className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-700">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg text-neutral-500">Anuluj</button>
          <button type="submit" disabled={saving} className="px-4 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold disabled:opacity-50">
            {saving ? 'Dodawanie...' : 'Dodaj uruchomienie'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

// ==================== 3. NEW DEFECT MODAL ====================
export const NewDefectModal = ({ project, catalog, versions, users, prefill = {}, defaultVerA, defaultVerB, onClose, onSaved }) => {
  const [testCase, setTestCase] = useState(prefill.test_case || catalog[0]?.code || '');
  const [defectType, setDefectType] = useState('Usterka');
  const [reportedDate, setReportedDate] = useState(todayStr());
  const [assignee, setAssignee] = useState('');
  const [detA, setDetA] = useState(prefill.detected_a_id ?? defaultVerA ?? null);
  const [detB, setDetB] = useState(prefill.detected_b_id ?? defaultVerB ?? null);
  const [description, setDescription] = useState('');
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);

  const versA = versions.filter((v) => v.plc === 'PLCA');
  const versB = versions.filter((v) => v.plc === 'PLCB');
  const team = [...new Set([
    ...String(project?.team_members || '').split(',').map((s) => s.trim()).filter(Boolean),
    ...(users || []).map((u) => u.full_name || u.username).filter(Boolean),
  ])];

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!testCase.trim() || !description.trim()) return toast.error('Podaj przypadek i opis błędu');
    setSaving(true);
    try {
      await api.post(`/tests/qa/projects/${project.id}/defects`, {
        test_case: testCase.trim(),
        defect_type: defectType,
        reported_date: reportedDate || todayStr(),
        assignee,
        detected_a_id: detA,
        detected_b_id: detB,
        description: description.trim(),
        comment: comment.trim(),
        link_test_run_id: prefill.link_test_run_id || null,
      });
      toast.success('Dodano defekt');
      onSaved();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd dodawania defektu');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title="Nowy defekt / spostrzeżenie" onClose={onClose} maxW="max-w-xl">
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        <div>
          <span className="block font-semibold uppercase text-[11px] text-neutral-500 mb-1">Przypadek testowy</span>
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5 max-h-28 overflow-y-auto p-2 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-700">
            {catalog.map((c) => (
              <button key={c.code} type="button" onClick={() => setTestCase(c.code)} className={`px-2 py-1 rounded font-mono font-bold border ${testCase === c.code ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white dark:bg-[#262626] border-neutral-200 dark:border-neutral-700'}`}>
                {c.code}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <span className="block font-semibold uppercase text-[11px] text-neutral-500 mb-1">Typ</span>
            <div className="grid grid-cols-2 gap-1.5">
              {QA_DEFECT_TYPES.map((t) => (
                <button key={t} type="button" onClick={() => setDefectType(t)} className={`py-1.5 rounded-lg font-semibold border ${defectType === t ? (t === 'Usterka' ? 'bg-red-600 text-white border-red-600' : 'bg-amber-500 text-white border-amber-500') : 'bg-neutral-50 dark:bg-[#1e1e1e] border-neutral-300 dark:border-neutral-700'}`}>
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="block font-semibold uppercase text-[11px] text-neutral-500 mb-1">Data zgłoszenia</span>
            <input type="date" value={reportedDate} onChange={(e) => setReportedDate(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
        </div>

        <div>
          <span className="block font-semibold uppercase text-[11px] text-neutral-500 mb-1">Przypisana osoba ({team.length} użytkowników)</span>
          <div className="flex flex-wrap gap-1 mb-1.5 max-h-24 overflow-y-auto p-1.5 rounded-lg bg-neutral-50 dark:bg-[#1a1a1c] border border-neutral-200 dark:border-neutral-700">
            {team.map((n) => {
              const cur = assignee.split(/\s*\/\s*/).filter(Boolean);
              const active = cur.includes(n);
              return (
                <button key={n} type="button" onClick={() => setAssignee((active ? cur.filter((x) => x !== n) : [...cur, n]).join(' / '))} className={`px-2 py-0.5 rounded-full border text-[11px] ${active ? 'bg-orange-500 text-white border-orange-500' : 'bg-white dark:bg-[#242428] border-neutral-300 dark:border-neutral-700'}`}>
                  {n}
                </button>
              );
            })}
          </div>
          <input value={assignee} onChange={(e) => setAssignee(e.target.value)} placeholder="lub wpisz osobę..." className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
        </div>

        <div className="p-2.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-700 space-y-1.5">
          <div className="flex items-start gap-2">
            <span className="w-12 font-bold text-blue-600 dark:text-blue-400">PLC A</span>
            <div className="flex flex-wrap gap-1">
              {versA.map((v) => (
                <button key={v.id} type="button" onClick={() => setDetA(detA === v.id ? null : v.id)} className={`px-2 py-0.5 rounded border font-semibold ${detA === v.id ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-[#262626] border-neutral-300 dark:border-neutral-700'}`}>v{v.version_num}</button>
              ))}
            </div>
          </div>
          <div className="flex items-start gap-2">
            <span className="w-12 font-bold text-violet-600 dark:text-violet-400">PLC B</span>
            <div className="flex flex-wrap gap-1">
              {versB.map((v) => (
                <button key={v.id} type="button" onClick={() => setDetB(detB === v.id ? null : v.id)} className={`px-2 py-0.5 rounded border font-semibold ${detB === v.id ? 'bg-violet-600 text-white border-violet-600' : 'bg-white dark:bg-[#262626] border-neutral-300 dark:border-neutral-700'}`}>v{v.version_num}</button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="block font-semibold uppercase text-[11px] text-neutral-500 mb-1">Opis błędu *</label>
          <textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Opisz zaobserwowane zachowanie..." className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
        </div>
        <div>
          <label className="block font-semibold uppercase text-[11px] text-neutral-500 mb-1">Komentarz (opcjonalnie)</label>
          <input value={comment} onChange={(e) => setComment(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-700">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg text-neutral-500">Anuluj</button>
          <button type="submit" disabled={saving} className="px-4 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold disabled:opacity-50">
            {saving ? 'Zapisywanie...' : 'Dodaj defekt'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

// ==================== 4. LINK DEFECTS MODAL ====================
export const LinkDefectsModal = ({ run, defects, onClose, onSaved, onCreateNew }) => {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(() => new Set((run.linked_defects || []).map((d) => d.defect_id)));
  const [saving, setSaving] = useState(false);

  const toggle = (id) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const filtered = defects.filter((d) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `#${d.defect_number} ${d.test_case} ${d.description}`.toLowerCase().includes(q);
  });

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.put(`/tests/qa/test-runs/${run.id}/defects`, { defect_ids: [...selected] });
      toast.success('Zaktualizowano powiązania');
      onSaved();
    } catch {
      toast.error('Błąd zapisu powiązań');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={`Powiąż defekty – ${run.test_case} (próba #${run.id})`} onClose={onClose}>
      <div className="space-y-3 text-xs">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filtruj defekty..." className="w-full px-3 py-2 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
        <div className="max-h-72 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg">
          {filtered.map((d) => (
            <label key={d.id} className="flex items-start gap-2.5 p-2.5 hover:bg-neutral-50 dark:hover:bg-[#2a2a2a] cursor-pointer">
              <input type="checkbox" checked={selected.has(d.id)} onChange={() => toggle(d.id)} className="mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 font-semibold">
                  <span className={d.defect_type === 'Usterka' ? 'text-red-600' : 'text-amber-600'}>#{d.defect_number}</span>
                  <span className="font-mono text-neutral-500">{d.test_case}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800">{d.status}</span>
                </div>
                <div className="text-neutral-600 dark:text-neutral-400 line-clamp-1">{d.description}</div>
              </div>
            </label>
          ))}
        </div>
        <div className="flex items-center justify-between pt-2 border-t border-neutral-200 dark:border-neutral-700">
          <button type="button" onClick={onCreateNew} className="px-3 py-1.5 rounded-lg bg-neutral-200 dark:bg-neutral-700 font-medium">+ Nowy defekt</button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg text-neutral-500">Anuluj</button>
            <button type="button" disabled={saving} onClick={handleSave} className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold">Zapisz</button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

// ==================== 5. REOPEN MODAL ====================
export const ReopenModal = ({ defect, versions, defaultVerA, defaultVerB, onClose, onSaved }) => {
  const [verA, setVerA] = useState(defaultVerA || defect.fixed_a_id || defect.detected_a_id || '');
  const [verB, setVerB] = useState(defaultVerB || defect.fixed_b_id || defect.detected_b_id || '');
  const [assignee, setAssignee] = useState(defect.assignee || '');
  const [date, setDate] = useState(todayStr());
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);

  const versA = versions.filter((v) => v.plc === 'PLCA');
  const versB = versions.filter((v) => v.plc === 'PLCB');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post(`/tests/qa/defects/${defect.id}/reopen`, {
        detected_a_id: verA ? Number(verA) : null,
        detected_b_id: verB ? Number(verB) : null,
        assignee,
        reported_date: date,
        comment,
      });
      toast.success(`Defekt #${defect.defect_number} otwarty ponownie`);
      onSaved();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd Re-open');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={`Nowa iteracja (Re-open) – Defekt #${defect.defect_number}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        <p className="text-neutral-500 dark:text-neutral-400">
          Poprzednia próba zostanie zapisana w historii defektu, a defekt otwarty ponownie na nowej wersji PLC.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold mb-1">PLC A</label>
            <select value={verA} onChange={(e) => setVerA(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700">
              <option value="">—</option>
              {versA.map((v) => <option key={v.id} value={v.id}>v{v.version_num} ({v.label})</option>)}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">PLC B</label>
            <select value={verB} onChange={(e) => setVerB(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700">
              <option value="">—</option>
              {versB.map((v) => <option key={v.id} value={v.id}>v{v.version_num} ({v.label})</option>)}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold mb-1">Osoba</label>
            <input value={assignee} onChange={(e) => setAssignee(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Data</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
        </div>
        <div>
          <label className="block font-semibold mb-1">Komentarz</label>
          <textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Co nadal nie działa..." className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-700">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg text-neutral-500">Anuluj</button>
          <button type="submit" disabled={saving} className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold">Otwórz ponownie</button>
        </div>
      </form>
    </ModalShell>
  );
};

// ==================== 6. AUDIT MODAL ====================
export const AuditModal = ({ issues, canWrite, onClose, onJump, onApplySuggestion }) => (
  <ModalShell title={`Audyt spójności danych (${issues.length})`} onClose={onClose} maxW="max-w-2xl">
    {issues.length === 0 ? (
      <div className="py-10 text-center text-emerald-600 dark:text-emerald-400 font-semibold flex items-center justify-center gap-2">
        <CheckCircle2 size={18} /> Brak problemów spójności – wszystkie dane są kompletne!
      </div>
    ) : (
      <div className="space-y-2 text-xs">
        {issues.map((it, idx) => (
          <div
            key={idx}
            className={`p-3 rounded-lg border flex items-start justify-between gap-3 ${
              it.severity === 'error'
                ? 'bg-red-50/70 dark:bg-red-950/20 border-red-200 dark:border-red-800/60'
                : 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/60'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {it.severity === 'error'
                ? <AlertCircle size={15} className="text-red-600 shrink-0 mt-0.5" />
                : <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />}
              <div>
                <div className="font-bold text-neutral-900 dark:text-white">
                  <span className="uppercase text-[10px] mr-1.5 px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/30">{it.category}</span>
                  {it.label}
                </div>
                <div className="text-neutral-700 dark:text-neutral-300 mt-0.5">{it.message}</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {canWrite && it.suggestion && it.entity_type === 'defect' && (
                <button
                  type="button"
                  onClick={() => onApplySuggestion(it.entity_id, it.suggestion)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                >
                  <Check size={12} /> Zastosuj
                </button>
              )}
              <button
                type="button"
                onClick={() => onJump(it.entity_type, it.entity_id)}
                className="px-2 py-1 rounded bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 text-neutral-700 dark:text-neutral-200 hover:border-emerald-500"
              >
                Przejdź
              </button>
            </div>
          </div>
        ))}
      </div>
    )}
  </ModalShell>
);

// ==================== 7. CATALOG MODAL (+ BULK PASTE) ====================
export const CatalogModal = ({ projectId, catalog, canWrite, onClose, onReload }) => {
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [req, setReq] = useState('');
  const [showBulk, setShowBulk] = useState(false);
  const [bulkText, setBulkText] = useState('');

  const addOne = async () => {
    if (!code.trim()) return;
    try {
      await api.post(`/tests/qa/projects/${projectId}/test-cases`, { code: code.trim(), title: title.trim(), requirement: req.trim() });
      setCode(''); setTitle(''); setReq('');
      toast.success('Dodano przypadek');
      onReload();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd dodawania');
    }
  };

  const addBulk = async () => {
    if (!bulkText.trim()) return;
    try {
      const res = await api.post(`/tests/qa/projects/${projectId}/test-cases/bulk`, { text: bulkText });
      toast.success(`Dodano ${res.data.added} przypadków`);
      setBulkText(''); setShowBulk(false);
      onReload();
    } catch {
      toast.error('Błąd dodawania masowego');
    }
  };

  const updateField = async (id, field, val) => {
    try {
      await api.put(`/tests/qa/test-cases/${id}`, { [field]: val });
      onReload();
    } catch {
      toast.error('Błąd zapisu');
    }
  };

  const delCase = async (id, cCode) => {
    if (!window.confirm(`Usunąć przypadek ${cCode} z katalogu?`)) return;
    try {
      await api.delete(`/tests/qa/test-cases/${id}`);
      onReload();
    } catch {
      toast.error('Błąd usuwania');
    }
  };

  return (
    <ModalShell title={`Lista przypadków testowych (${catalog.length})`} onClose={onClose} maxW="max-w-3xl">
      <div className="space-y-3 text-xs">
        {canWrite && (
          <div className="p-3 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-700 space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Kod (np. SW021)" className="px-2.5 py-1.5 rounded bg-white dark:bg-[#252525] border border-neutral-300 dark:border-neutral-700" />
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Nazwa / opis (opcj.)" className="px-2.5 py-1.5 rounded bg-white dark:bg-[#252525] border border-neutral-300 dark:border-neutral-700" />
              <input value={req} onChange={(e) => setReq(e.target.value)} placeholder="Wymaganie (np. SOAS6)" className="px-2.5 py-1.5 rounded bg-white dark:bg-[#252525] border border-neutral-300 dark:border-neutral-700" />
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={addOne} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold"><Plus size={13} /> Dodaj przypadek</button>
              <button type="button" onClick={() => setShowBulk(!showBulk)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-neutral-200 dark:bg-neutral-700 font-medium"><ListPlus size={13} /> Wklej wiele naraz</button>
            </div>
            {showBulk && (
              <div className="pt-2 space-y-2 border-t border-neutral-200 dark:border-neutral-700">
                <p className="text-neutral-500">Po jednym wierszu: <code>SW001</code> lub <code>SW001; Opis; Wymaganie</code> (oddzielane średnikiem lub tabulatorem).</p>
                <textarea rows={5} value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder={'SW001; Inicjalizacja; SOAS1\nSW002; Czuwanie; SOAS2'} className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#252525] border border-neutral-300 dark:border-neutral-700 font-mono" />
                <button type="button" onClick={addBulk} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold">Importuj listę</button>
              </div>
            )}
          </div>
        )}

        <div className="max-h-80 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg">
          {catalog.map((c) => (
            <div key={c.id} className="grid grid-cols-12 gap-2 p-2 items-center">
              <input disabled={!canWrite} defaultValue={c.code} onBlur={(e) => { if (e.target.value !== c.code) updateField(c.id, 'code', e.target.value); }} className="col-span-2 px-2 py-1 rounded font-mono font-bold bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-700" />
              <input disabled={!canWrite} defaultValue={c.title || ''} placeholder="Opis..." onBlur={(e) => { if (e.target.value !== (c.title || '')) updateField(c.id, 'title', e.target.value); }} className="col-span-5 px-2 py-1 rounded bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-700" />
              <input disabled={!canWrite} defaultValue={c.requirement || ''} placeholder="Wymaganie..." onBlur={(e) => { if (e.target.value !== (c.requirement || '')) updateField(c.id, 'requirement', e.target.value); }} className="col-span-4 px-2 py-1 rounded bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-700" />
              <div className="col-span-1 flex justify-end">
                {canWrite && <button type="button" onClick={() => delCase(c.id, c.code)} className="p-1 text-neutral-400 hover:text-red-500"><Trash2 size={14} /></button>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </ModalShell>
  );
};

// ==================== 8. SETTINGS MODAL ====================
export const SettingsModal = ({ project, definitions, lookups, canWrite, onClose, onSaved, onDeleteProject }) => {
  const [form, setForm] = useState({ ...project });
  const [newAbbr, setNewAbbr] = useState('');
  const [newExpl, setNewExpl] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put(`/tests/qa/projects/${project.id}`, form);
      toast.success('Zapisano ustawienia dokumentu');
      onSaved();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd zapisu ustawień');
    } finally {
      setSaving(false);
    }
  };

  const addDef = async () => {
    if (!newAbbr.trim() || !newExpl.trim()) return;
    try {
      await api.post(`/tests/qa/projects/${project.id}/definitions`, { abbr: newAbbr.trim(), explanation: newExpl.trim() });
      setNewAbbr(''); setNewExpl('');
      onSaved(false);
    } catch {
      toast.error('Błąd dodawania definicji');
    }
  };

  const delDef = async (id) => {
    await api.delete(`/tests/qa/definitions/${id}`);
    onSaved(false);
  };

  return (
    <ModalShell title="Ustawienia projektu i dokumentu (.docx)" onClose={onClose} maxW="max-w-2xl">
      <form onSubmit={handleSave} className="space-y-3 text-xs">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold mb-1">Nazwa projektu / iteracji</label>
            <input disabled={!canWrite} value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Projekt / obiekt</label>
            <input disabled={!canWrite} value={form.project_name || ''} onChange={(e) => setForm({ ...form, project_name: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold mb-1">Nazwa systemu (str. tytułowa)</label>
            <input disabled={!canWrite} value={form.project_system_name || ''} onChange={(e) => setForm({ ...form, project_system_name: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Podtytuł (np. EZP-1)</label>
            <textarea rows={2} disabled={!canWrite} value={form.system_subtitle || ''} onChange={(e) => setForm({ ...form, system_subtitle: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold mb-1">Numer dokumentu</label>
            <input disabled={!canWrite} value={form.document_number || ''} onChange={(e) => setForm({ ...form, document_number: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Wersja</label>
            <input disabled={!canWrite} value={form.doc_version || ''} onChange={(e) => setForm({ ...form, doc_version: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Klasyfikacja</label>
            <select disabled={!canWrite} value={form.classification || 'Poufne'} onChange={(e) => setForm({ ...form, classification: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700">
              <option value="Poufne">Poufne</option>
              <option value="Niezastrzeżone">Niezastrzeżone</option>
              <option value="Niezastrzeżone / Poufne">Niezastrzeżone / Poufne</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold mb-1">Wykonuje / Opracował</label>
            <input disabled={!canWrite} value={form.default_reporter || ''} onChange={(e) => setForm({ ...form, default_reporter: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Weryfikuje</label>
            <input disabled={!canWrite} value={form.doc_reviewer || ''} onChange={(e) => setForm({ ...form, doc_reviewer: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Zatwierdza</label>
            <input disabled={!canWrite} value={form.doc_approver || ''} onChange={(e) => setForm({ ...form, doc_approver: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
        </div>

        <div>
          <label className="block font-semibold mb-1">Szacowany termin zakończenia testów</label>
          <input type="date" disabled={!canWrite} value={form.estimated_end_date || ''} onChange={(e) => setForm({ ...form, estimated_end_date: e.target.value })} className="w-56 px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold mb-1">Specyfikacja testów</label>
            <input disabled={!canWrite} value={form.default_spec || ''} onChange={(e) => setForm({ ...form, default_spec: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Dokument powiązany</label>
            <input disabled={!canWrite} value={form.related_report || ''} onChange={(e) => setForm({ ...form, related_report: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold mb-1">Zespół / osoby (po przecinku)</label>
            <input disabled={!canWrite} value={form.team_members || ''} onChange={(e) => setForm({ ...form, team_members: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Lista dystrybucji (Nazwa | Typ)</label>
            <textarea rows={2} disabled={!canWrite} value={form.distribution_list || ''} onChange={(e) => setForm({ ...form, distribution_list: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-700">
          <div>
            <label className="block font-semibold mb-1">Powiązany Produkt</label>
            <select disabled={!canWrite} value={form.product_id || ''} onChange={(e) => setForm({ ...form, product_id: e.target.value ? Number(e.target.value) : null })} className="w-full px-2 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700">
              <option value="">Brak</option>
              {(lookups.products || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Software PLC A</label>
            <select disabled={!canWrite} value={form.software_project_a_id || ''} onChange={(e) => setForm({ ...form, software_project_a_id: e.target.value ? Number(e.target.value) : null })} className="w-full px-2 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700">
              <option value="">Brak</option>
              {(lookups.softwareProjects || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Software PLC B</label>
            <select disabled={!canWrite} value={form.software_project_b_id || ''} onChange={(e) => setForm({ ...form, software_project_b_id: e.target.value ? Number(e.target.value) : null })} className="w-full px-2 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700">
              <option value="">Brak</option>
              {(lookups.softwareProjects || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        </div>

        {/* Definicje */}
        <div className="pt-2 border-t border-neutral-200 dark:border-neutral-700 space-y-2">
          <div className="font-semibold">Definicje i skróty ({definitions.length})</div>
          <div className="max-h-32 overflow-y-auto space-y-1">
            {definitions.map((d) => (
              <div key={d.id} className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-neutral-50 dark:bg-[#1e1e1e]">
                <span><strong>{d.abbr}</strong> – {d.explanation}</span>
                {canWrite && <button type="button" onClick={() => delDef(d.id)} className="text-neutral-400 hover:text-red-500"><X size={12} /></button>}
              </div>
            ))}
          </div>
          {canWrite && (
            <div className="flex gap-1.5">
              <input value={newAbbr} onChange={(e) => setNewAbbr(e.target.value)} placeholder="Skrót" className="w-24 px-2 py-1 rounded bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
              <input value={newExpl} onChange={(e) => setNewExpl(e.target.value)} placeholder="Objaśnienie..." className="flex-1 px-2 py-1 rounded bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
              <button type="button" onClick={addDef} className="px-2.5 py-1 rounded bg-neutral-200 dark:bg-neutral-700 font-medium">+ Dodaj</button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-neutral-200 dark:border-neutral-700">
          {canWrite ? (
            <button type="button" onClick={onDeleteProject} className="px-3 py-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 font-medium">
              Usuń projekt QA
            </button>
          ) : <span />}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg text-neutral-500">Zamknij</button>
            {canWrite && (
              <button type="submit" disabled={saving} className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">
                {saving ? 'Zapisywanie...' : 'Zapisz'}
              </button>
            )}
          </div>
        </div>
      </form>
    </ModalShell>
  );
};

// ==================== 9. IMPORT FILES FROM SOFTWARE MODAL ====================
export const ImportSoftwareModal = ({ project, existingVersions = [], softwareProjects, onClose, onImported }) => {
  const defaultSpId = project.software_project_a_id || project.software_project_b_id || '';
  const [spId, setSpId] = useState(defaultSpId ? String(defaultSpId) : '');
  const [search, setSearch] = useState('');
  const [plcFilter, setPlcFilter] = useState('');
  const [files, setFiles] = useState([]);
  const [selected, setSelected] = useState(new Map()); // fileId -> { plc, version_num }
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);

  const alreadyImported = new Set(existingVersions.map((v) => v.software_file_id).filter(Boolean));

  useEffect(() => {
    setLoading(true);
    const url = spId ? `/tests/qa/software-files?project_id=${spId}` : '/tests/qa/software-files';
    api.get(url)
      .then((res) => setFiles(res.data || []))
      .catch(() => setFiles([]))
      .finally(() => setLoading(false));
  }, [spId]);

  const toggleFile = (f) => {
    const next = new Map(selected);
    if (next.has(f.id)) next.delete(f.id);
    else next.set(f.id, { plc: f.detected_plc || 'PLCA', version_num: '' });
    setSelected(next);
  };

  const setFilePlc = (fid, plc) => {
    const next = new Map(selected);
    const cur = next.get(fid) || { plc, version_num: '' };
    next.set(fid, { ...cur, plc });
    setSelected(next);
  };

  const setFileVer = (fid, version_num) => {
    const next = new Map(selected);
    const cur = next.get(fid) || { plc: 'PLCA', version_num };
    next.set(fid, { ...cur, version_num });
    setSelected(next);
  };

  const filtered = files.filter((f) => {
    if (plcFilter && f.detected_plc !== plcFilter) return false;
    const q = search.trim().toLowerCase();
    if (q && !`${f.original_name} ${f.project_name} ${f.build_date}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const handleImport = async () => {
    if (selected.size === 0) return;
    setImporting(true);
    try {
      const items = [...selected.entries()].map(([software_file_id, cfg]) => ({
        software_file_id,
        plc: cfg.plc,
        version_num: cfg.version_num,
      }));
      const res = await api.post(`/tests/qa/projects/${project.id}/versions/import-software-files`, { items });
      toast.success(`Dodano ${res.data.added} wersji PLC`);
      onImported();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd importu plików');
    } finally {
      setImporting(false);
    }
  };

  return (
    <ModalShell title="Wybierz pliki z modułu Oprogramowanie (PLC A / PLC B)" onClose={onClose} maxW="max-w-3xl">
      <div className="space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select value={spId} onChange={(e) => setSpId(e.target.value)} className="px-2.5 py-2 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700">
            <option value="">Wszystkie projekty Oprogramowania</option>
            {softwareProjects.map((s) => <option key={s.id} value={s.id}>{s.name} {s.version ? `(v${s.version})` : ''}</option>)}
          </select>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Szukaj po nazwie pliku..." className="px-2.5 py-2 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700" />
          <select value={plcFilter} onChange={(e) => setPlcFilter(e.target.value)} className="px-2.5 py-2 rounded-lg bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700">
            <option value="">Wykryty sterownik: wszystkie</option>
            <option value="PLCA">Tylko PLC A</option>
            <option value="PLCB">Tylko PLC B</option>
          </select>
        </div>

        <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
          Zaznacz pliki używane w tym teście. Sterownik <strong>PLC A / PLC B</strong> wykrywany jest automatycznie z nazwy pliku — możesz go ręcznie zmienić przed dodaniem.
        </p>

        {loading ? (
          <div className="py-10 text-center text-neutral-400">Ładowanie plików...</div>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center text-neutral-400">Brak plików spełniających kryteria.</div>
        ) : (
          <div className="max-h-80 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg">
            {filtered.map((f) => {
              const isImported = alreadyImported.has(f.id);
              const cfg = selected.get(f.id);
              const isChecked = Boolean(cfg);
              const plcVal = cfg?.plc || f.detected_plc || 'PLCA';

              return (
                <div key={f.id} className={`flex flex-wrap items-center gap-2.5 p-2.5 ${isImported ? 'opacity-50 bg-neutral-50 dark:bg-[#1b1b1e]' : 'hover:bg-neutral-50 dark:hover:bg-[#2a2a2a]'}`}>
                  <input
                    type="checkbox"
                    disabled={isImported}
                    checked={isChecked}
                    onChange={() => toggleFile(f)}
                    className="cursor-pointer"
                  />
                  <div className="flex-1 min-w-[200px]">
                    <div className="font-semibold text-neutral-900 dark:text-neutral-100 truncate" title={f.original_name}>{f.original_name}</div>
                    <div className="text-[11px] text-neutral-400 flex flex-wrap gap-2 mt-0.5">
                      {f.project_name && <span className="text-amber-600 dark:text-amber-400 font-medium">{f.project_name}</span>}
                      <span>{f.size_mb || '—'}</span>
                      <span className="tabular-nums">{f.build_date}</span>
                    </div>
                  </div>

                  {isImported ? (
                    <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                      Już dodano
                    </span>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <div className="inline-flex rounded-md overflow-hidden border border-neutral-300 dark:border-neutral-700">
                        <button
                          type="button"
                          onClick={() => setFilePlc(f.id, 'PLCA')}
                          className={`px-2 py-1 text-[11px] font-bold ${plcVal === 'PLCA' ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-[#1e1e1e] text-neutral-500'}`}
                        >
                          PLC A
                        </button>
                        <button
                          type="button"
                          onClick={() => setFilePlc(f.id, 'PLCB')}
                          className={`px-2 py-1 text-[11px] font-bold ${plcVal === 'PLCB' ? 'bg-emerald-600 text-white' : 'bg-white dark:bg-[#1e1e1e] text-neutral-500'}`}
                        >
                          PLC B
                        </button>
                      </div>
                      {isChecked && (
                        <input
                          type="text"
                          value={cfg.version_num}
                          onChange={(e) => setFileVer(f.id, e.target.value)}
                          placeholder="auto v#"
                          title="Opcjonalny numer wersji (puste = automatycznie kolejny)"
                          className="w-16 px-2 py-1 text-[11px] rounded bg-white dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-center"
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-700">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg text-neutral-500">Anuluj</button>
          <button type="button" disabled={importing || selected.size === 0} onClick={handleImport} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold disabled:opacity-50">
            <DownloadCloud size={14} /> {importing ? 'Dodawanie...' : `Dodaj zaznaczone (${selected.size})`}
          </button>
        </div>
      </div>
    </ModalShell>
  );
};
