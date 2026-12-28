import React, { useState, useEffect } from 'react';
import { Users, Save, Check } from 'lucide-react';
import axios from 'axios';
import API_URL from '../config';
import toast from 'react-hot-toast';

const MODULES = [
  { key: 'tests', label: 'Testy QA', desc: 'Osoby widoczne na listach przypisań i weryfikacji w module Testy QA' },
  { key: 'software', label: 'Oprogramowanie', desc: 'Osoby widoczne w przypisaniach i weryfikacji oprogramowania' },
  { key: 'issues', label: 'Usterki', desc: 'Osoby widoczne przy przypisywaniu usterek serwisowych' },
  { key: 'documents', label: 'Dokumenty', desc: 'Osoby widoczne jako recenzenci/zatwierdzający dokumentów' },
  { key: 'gantt', label: 'Schematy Gantt', desc: 'Osoby widoczne przy zadaniach w harmonogramach' },
];

const AdminModuleUsersPanel = ({ users = [], settings = {}, onSaved }) => {
  const [selectedModule, setSelectedModule] = useState('tests');
  const [map, setMap] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    try {
      const parsed = settings?.module_visible_users ? JSON.parse(settings.module_visible_users) : {};
      setMap(parsed && typeof parsed === 'object' ? parsed : {});
    } catch {
      setMap({});
    }
  }, [settings?.module_visible_users]);

  const currentIds = Array.isArray(map[selectedModule]) ? map[selectedModule].map(Number) : [];
  const currentSet = new Set(currentIds);

  const toggleUser = (uid) => {
    const next = new Set(currentSet);
    if (next.has(uid)) next.delete(uid);
    else next.add(uid);
    setMap((prev) => ({ ...prev, [selectedModule]: [...next] }));
  };

  const setAll = () => {
    setMap((prev) => ({ ...prev, [selectedModule]: [] }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const token = localStorage.getItem('token');
      await axios.put(
        `${API_URL}/admin/settings/module_visible_users`,
        { value: JSON.stringify(map) },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      toast.success('Zapisano widoczność użytkowników dla modułów');
      onSaved?.();
    } catch {
      toast.error('Błąd zapisu ustawień widoczności');
    } finally {
      setSaving(false);
    }
  };

  const activeMod = MODULES.find((m) => m.key === selectedModule) || MODULES[0];

  return (
    <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <Users className="text-orange-500" size={20} /> Widoczność użytkowników na listach w modułach
          </h3>
          <p className="text-neutral-500 dark:text-neutral-400 mt-1 text-sm">
            Wybierz, którzy użytkownicy mają pojawiać się w listach wyboru (np. przypisanie zadania/defektu) na danej stronie. Brak zaznaczenia oznacza, że widoczni są <strong>wszyscy użytkownicy</strong>.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold shadow-sm disabled:opacity-50"
        >
          <Save size={15} /> {saving ? 'Zapisywanie...' : 'Zapisz zmiany'}
        </button>
      </div>

      {/* Module tabs */}
      <div className="flex flex-wrap gap-2 pt-1">
        {MODULES.map((m) => {
          const cnt = Array.isArray(map[m.key]) ? map[m.key].length : 0;
          const active = selectedModule === m.key;
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => setSelectedModule(m.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
                active
                  ? 'bg-orange-500 text-white border-orange-500'
                  : 'bg-neutral-50 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:border-orange-400'
              }`}
            >
              {m.label}
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                active ? 'bg-white/20 text-white' : 'bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300'
              }`}>
                {cnt === 0 ? 'Wszyscy' : cnt}
              </span>
            </button>
          );
        })}
      </div>

      <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-700 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-neutral-600 dark:text-neutral-300">{activeMod.desc}</span>
          <button
            type="button"
            onClick={setAll}
            className="text-orange-600 dark:text-orange-400 hover:underline font-semibold"
          >
            Resetuj (pokazuj wszystkich)
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
          {users.map((u) => {
            const checked = currentSet.has(u.id);
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => toggleUser(u.id)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-left text-xs transition-colors ${
                  checked
                    ? 'bg-orange-50 dark:bg-orange-950/40 border-orange-400 dark:border-orange-700 text-orange-900 dark:text-orange-200 font-semibold'
                    : 'bg-white dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:border-neutral-400'
                }`}
              >
                <span className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                  checked ? 'bg-orange-500 border-orange-500 text-white' : 'border-neutral-300 dark:border-neutral-600'
                }`}>
                  {checked && <Check size={11} />}
                </span>
                <span className="truncate">{u.full_name || u.username}</span>
                {u.full_name && <span className="text-[10px] text-neutral-400 ml-auto truncate">@{u.username}</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default AdminModuleUsersPanel;
