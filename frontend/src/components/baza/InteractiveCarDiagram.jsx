import React, { useState, useMemo } from 'react';
import {
  AlertTriangle, CheckCircle2, Plus, Trash2, ShieldAlert, Wrench, X, Info
} from 'lucide-react';
import { cardCls, inputCls, labelCls, btnPrimary, btnSecondary, fmtD } from './bazaCommon';

const DAMAGE_TYPES = {
  collision: { label: 'Stłuczka / Wgniecenie', color: '#ef4444', bg: 'bg-red-500/15 text-red-500 border-red-500/30' },
  scratch: { label: 'Rysa / Otarcie', color: '#f59e0b', bg: 'bg-amber-500/15 text-amber-500 border-amber-500/30' },
  crack: { label: 'Pęknięcie / Zbicie', color: '#f97316', bg: 'bg-orange-500/15 text-orange-500 border-orange-500/30' },
  mechanical: { label: 'Problem / Usterka', color: '#8b5cf6', bg: 'bg-purple-500/15 text-purple-400 border-purple-500/30' },
  repaired: { label: 'Naprawione (historia)', color: '#10b981', bg: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30' }
};

// 28 interaktywnych stref pojazdu (widok 5-stronny: Góra, Przód, Tył, Lewy bok, Prawy bok)
export const CAR_ZONES = [
  // PRZÓD (lewa strona schematu)
  { id: 'front_bumper', label: 'Zderzak przedni', group: 'Przód' },
  { id: 'front_grille', label: 'Grill / Chłodnica', group: 'Przód' },
  { id: 'headlight_l', label: 'Reflektor lewy', group: 'Przód' },
  { id: 'headlight_r', label: 'Reflektor prawy', group: 'Przód' },

  // GÓRA (środek schematu)
  { id: 'hood', label: 'Maska / Pokrywa silnika', group: 'Góra' },
  { id: 'windshield', label: 'Szyba przednia', group: 'Góra' },
  { id: 'roof', label: 'Dach', group: 'Góra' },
  { id: 'rear_window', label: 'Szyba tylna', group: 'Góra' },
  { id: 'trunk', label: 'Klapa tylna / Drzwi tylne', group: 'Góra' },

  // TYŁ (prawa strona schematu)
  { id: 'rear_bumper', label: 'Zderzak tylny', group: 'Tył' },
  { id: 'taillight_l', label: 'Lampa tylna lewa', group: 'Tył' },
  { id: 'taillight_r', label: 'Lampa tylna prawa', group: 'Tył' },

  // LEWY BOK (kierowca — dół schematu)
  { id: 'fender_fl', label: 'Błotnik przedni lewy', group: 'Lewa strona' },
  { id: 'door_fl', label: 'Drzwi przednie lewe', group: 'Lewa strona' },
  { id: 'door_rl', label: 'Drzwi tylne / Bok lewy', group: 'Lewa strona' },
  { id: 'fender_rl', label: 'Błotnik tylny lewy', group: 'Lewa strona' },
  { id: 'sill_l', label: 'Próg lewy', group: 'Lewa strona' },
  { id: 'mirror_l', label: 'Lusterko lewe', group: 'Lewa strona' },
  { id: 'wheel_fl', label: 'Koło / Opona przód lewe', group: 'Lewa strona' },
  { id: 'wheel_rl', label: 'Koło / Opona tył lewe', group: 'Lewa strona' },

  // PRAWY BOK (pasażer — góra schematu)
  { id: 'fender_fr', label: 'Błotnik przedni prawy', group: 'Prawa strona' },
  { id: 'door_fr', label: 'Drzwi przednie prawe', group: 'Prawa strona' },
  { id: 'door_rr', label: 'Drzwi tylne / Bok prawy', group: 'Prawa strona' },
  { id: 'fender_rr', label: 'Błotnik tylny prawy', group: 'Prawa strona' },
  { id: 'sill_r', label: 'Próg prawy', group: 'Prawa strona' },
  { id: 'mirror_r', label: 'Lusterko prawe', group: 'Prawa strona' },
  { id: 'wheel_fr', label: 'Koło / Opona przód prawe', group: 'Prawa strona' },
  { id: 'wheel_rr', label: 'Koło / Opona tył prawe', group: 'Prawa strona' }
];

const ZONE_MAP = Object.fromEntries(CAR_ZONES.map((z) => [z.id, z]));

const InteractiveCarDiagram = ({ entries = [], canEdit = false, onSaveEntries }) => {
  const [selectedZoneId, setSelectedZoneId] = useState(null);
  const [hoveredZoneId, setHoveredZoneId] = useState(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    damage_type: 'collision',
    date: new Date().toISOString().slice(0, 10),
    driver: '',
    description: '',
    status: 'open'
  });

  // Grupuj wpisy per strefa
  const entriesByZone = useMemo(() => {
    const map = new Map();
    (entries || []).forEach((e) => {
      if (!map.has(e.zone_id)) map.set(e.zone_id, []);
      map.get(e.zone_id).push(e);
    });
    return map;
  }, [entries]);

  // Kolor wypełnienia danego panelu
  const getZoneFill = (zoneId) => {
    const list = entriesByZone.get(zoneId) || [];
    const active = list.filter((e) => e.status !== 'resolved');
    if (active.length > 0) {
      if (active.some((e) => e.damage_type === 'collision')) return 'rgba(239, 68, 68, 0.52)';
      if (active.some((e) => e.damage_type === 'crack')) return 'rgba(249, 115, 22, 0.48)';
      if (active.some((e) => e.damage_type === 'scratch')) return 'rgba(245, 158, 11, 0.45)';
      if (active.some((e) => e.damage_type === 'mechanical')) return 'rgba(139, 92, 246, 0.48)';
      return 'rgba(239, 68, 68, 0.45)';
    }
    if (list.length > 0) return 'rgba(16, 185, 129, 0.30)'; // tylko naprawione (historia)
    if (selectedZoneId === zoneId) return 'rgba(56, 189, 248, 0.45)';
    if (hoveredZoneId === zoneId) return 'rgba(56, 189, 248, 0.28)';
    return 'rgba(255, 255, 255, 0.04)';
  };

  const getZoneStroke = (zoneId) => {
    if (selectedZoneId === zoneId) return '#38bdf8';
    const list = entriesByZone.get(zoneId) || [];
    const active = list.filter((e) => e.status !== 'resolved');
    if (active.length > 0) return '#f87171';
    if (hoveredZoneId === zoneId) return '#7dd3fc';
    return '#94a3b8';
  };

  const partProps = (zoneId) => ({
    fill: getZoneFill(zoneId),
    stroke: getZoneStroke(zoneId),
    strokeWidth: selectedZoneId === zoneId ? 2.4 : 1.5,
    className: 'cursor-pointer transition-colors duration-150',
    onMouseEnter: () => setHoveredZoneId(zoneId),
    onMouseLeave: () => setHoveredZoneId(null),
    onClick: () => setSelectedZoneId(zoneId)
  });

  const handleAddEntry = async (e) => {
    e.preventDefault();
    if (!selectedZoneId || !form.description.trim()) return;
    setSaving(true);
    try {
      const next = [
        {
          id: `dmg-${Date.now()}`,
          zone_id: selectedZoneId,
          zone_label: ZONE_MAP[selectedZoneId]?.label || selectedZoneId,
          damage_type: form.damage_type,
          date: form.date,
          driver: form.driver.trim(),
          description: form.description.trim(),
          status: 'open'
        },
        ...(entries || [])
      ];
      await onSaveEntries(next);
      setForm({ ...form, description: '', driver: '' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (entryId) => {
    const next = (entries || []).map((e) =>
      e.id === entryId ? { ...e, status: e.status === 'resolved' ? 'open' : 'resolved' } : e
    );
    await onSaveEntries(next);
  };

  const handleDeleteEntry = async (entryId) => {
    if (!window.confirm('Usunąć ten wpis z diagramu uszkodzeń?')) return;
    const next = (entries || []).filter((e) => e.id !== entryId);
    await onSaveEntries(next);
  };

  const selectedEntries = selectedZoneId ? (entriesByZone.get(selectedZoneId) || []) : [];
  const activeCount = (entries || []).filter((e) => e.status !== 'resolved').length;
  const hoverLabel = hoveredZoneId ? ZONE_MAP[hoveredZoneId]?.label : null;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* LEWA: Interaktywny schemat 5-stronny pojazdu */}
      <div className={`${cardCls} xl:col-span-7 p-4 md:p-5 space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-amber-500" />
              Interaktywny Diagram Uszkodzeń i Usterek
            </h2>
            <p className="text-xs text-neutral-500">
              Kliknij dowolny element karoserii, szybę, lampę lub koło, aby zaznaczyć stłuczkę, rysę albo problem.
            </p>
          </div>
          <div className="px-2.5 py-1 rounded-full text-xs font-bold bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200">
            {hoverLabel ? (
              <span className="text-sky-400">Element: {hoverLabel}</span>
            ) : (
              <span>Aktywne uszkodzenia: <strong className={activeCount > 0 ? 'text-red-500' : 'text-emerald-500'}>{activeCount}</strong></span>
            )}
          </div>
        </div>

        {/* Schemat SVG (5 widoków: Góra, Przód, Tył, Prawa strona / Off Side, Lewa strona / Near Side) */}
        <div className="rounded-2xl bg-[#0e131b] border border-neutral-800 p-3 overflow-x-auto">
          <svg viewBox="0 0 640 460" className="w-full h-auto min-w-[520px] select-none">
            {/* ==================== 1. PRAWY BOK (GÓRA — STRONA PASAŻERA) ==================== */}
            <text x="320" y="18" textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="700" letterSpacing="1.5">
              PRAWA STRONA (PASAŻER)
            </text>
            <g transform="translate(150, 28)">
              {/* Błotnik przedni prawy */}
              <path d="M 10 56 Q 10 34 45 30 L 105 28 L 105 78 L 14 78 Q 10 70 10 56 Z" {...partProps('fender_fr')} />
              {/* Drzwi przednie prawe */}
              <path d="M 105 28 L 145 8 L 200 8 L 200 78 L 105 78 Z" {...partProps('door_fr')} />
              {/* Drzwi tylne / bok prawy */}
              <path d="M 200 8 L 285 10 L 290 78 L 200 78 Z" {...partProps('door_rr')} />
              {/* Błotnik tylny prawy */}
              <path d="M 285 10 L 325 18 Q 338 30 338 56 L 336 78 L 290 78 Z" {...partProps('fender_rr')} />
              {/* Próg prawy */}
              <rect x="92" y="78" width="176" height="10" rx="3" {...partProps('sill_r')} />
              {/* Lusterko prawe */}
              <ellipse cx="122" cy="36" rx="8" ry="5" {...partProps('mirror_r')} />
              {/* Koło przednie prawe */}
              <circle cx="72" cy="76" r="22" {...partProps('wheel_fr')} />
              <circle cx="72" cy="76" r="11" fill="#0e131b" stroke="#64748b" strokeWidth="1.2" pointerEvents="none" />
              {/* Koło tylne prawe */}
              <circle cx="272" cy="76" r="22" {...partProps('wheel_rr')} />
              <circle cx="272" cy="76" r="11" fill="#0e131b" stroke="#64748b" strokeWidth="1.2" pointerEvents="none" />
            </g>

            {/* ==================== 2. PRZÓD (LEWA STRONA) ==================== */}
            <text x="55" y="172" textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="700" letterSpacing="1.5">
              PRZÓD
            </text>
            <g transform="translate(18, 182)">
              {/* Zderzak przedni */}
              <rect x="4" y="4" width="74" height="114" rx="14" {...partProps('front_bumper')} />
              {/* Grill / Chłodnica */}
              <rect x="20" y="34" width="42" height="54" rx="6" {...partProps('front_grille')} />
              {/* Reflektor prawy (góra w widoku z góry) */}
              <rect x="16" y="10" width="48" height="18" rx="6" {...partProps('headlight_r')} />
              {/* Reflektor lewy (dół w widoku z góry) */}
              <rect x="16" y="94" width="48" height="18" rx="6" {...partProps('headlight_l')} />
            </g>

            {/* ==================== 3. WIDOK Z GÓRY (ŚRODEK) ==================== */}
            <g transform="translate(135, 168)">
              {/* Zewnętrzny obrys pomocniczy */}
              <rect x="0" y="6" width="370" height="132" rx="34" fill="none" stroke="#334155" strokeWidth="1" strokeDasharray="4 4" pointerEvents="none" />
              {/* Maska */}
              <path d="M 38 12 L 122 12 L 116 132 L 38 132 Q 6 128 6 72 Q 6 16 38 12 Z" {...partProps('hood')} />
              {/* Szyba przednia */}
              <path d="M 122 14 L 176 22 L 176 122 L 122 130 Z" {...partProps('windshield')} />
              {/* Kierownica (oznacza lewą stronę kierowcy na dole) */}
              <circle cx="152" cy="100" r="9" fill="none" stroke="#64748b" strokeWidth="1.5" pointerEvents="none" />
              {/* Dach */}
              <rect x="176" y="22" width="114" height="100" rx="6" {...partProps('roof')} />
              {/* Szyba tylna */}
              <path d="M 290 22 L 328 16 L 328 128 L 290 122 Z" {...partProps('rear_window')} />
              {/* Klapa tylna */}
              <path d="M 328 14 L 352 16 Q 366 24 366 72 Q 366 120 352 128 L 328 130 Z" {...partProps('trunk')} />
              {/* Lusterka z góry */}
              <rect x="128" y="0" width="16" height="10" rx="4" {...partProps('mirror_r')} />
              <rect x="128" y="134" width="16" height="10" rx="4" {...partProps('mirror_l')} />
            </g>

            {/* ==================== 4. TYŁ (PRAWA STRONA) ==================== */}
            <text x="585" y="172" textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="700" letterSpacing="1.5">
              TYŁ
            </text>
            <g transform="translate(546, 182)">
              {/* Zderzak tylny */}
              <rect x="4" y="4" width="74" height="114" rx="14" {...partProps('rear_bumper')} />
              {/* Lampa tylna prawa */}
              <rect x="16" y="12" width="48" height="22" rx="6" {...partProps('taillight_r')} />
              {/* Lampa tylna lewa */}
              <rect x="16" y="88" width="48" height="22" rx="6" {...partProps('taillight_l')} />
              {/* Miejsce na tablicę */}
              <rect x="26" y="46" width="30" height="30" rx="3" fill="none" stroke="#475569" strokeDasharray="3 2" pointerEvents="none" />
            </g>

            {/* ==================== 5. LEWY BOK (DÓŁ — STRONA KIEROWCY) ==================== */}
            <g transform="translate(150, 336)">
              {/* Błotnik przedni lewy */}
              <path d="M 10 56 Q 10 34 45 30 L 105 28 L 105 78 L 14 78 Q 10 70 10 56 Z" {...partProps('fender_fl')} />
              {/* Drzwi przednie lewe */}
              <path d="M 105 28 L 145 8 L 200 8 L 200 78 L 105 78 Z" {...partProps('door_fl')} />
              {/* Drzwi tylne / bok lewy */}
              <path d="M 200 8 L 285 10 L 290 78 L 200 78 Z" {...partProps('door_rl')} />
              {/* Błotnik tylny lewy */}
              <path d="M 285 10 L 325 18 Q 338 30 338 56 L 336 78 L 290 78 Z" {...partProps('fender_rl')} />
              {/* Próg lewy */}
              <rect x="92" y="78" width="176" height="10" rx="3" {...partProps('sill_l')} />
              {/* Lusterko lewe */}
              <ellipse cx="122" cy="36" rx="8" ry="5" {...partProps('mirror_l')} />
              {/* Koło przednie lewe */}
              <circle cx="72" cy="76" r="22" {...partProps('wheel_fl')} />
              <circle cx="72" cy="76" r="11" fill="#0e131b" stroke="#64748b" strokeWidth="1.2" pointerEvents="none" />
              {/* Koło tylne lewe */}
              <circle cx="272" cy="76" r="22" {...partProps('wheel_rl')} />
              <circle cx="272" cy="76" r="11" fill="#0e131b" stroke="#64748b" strokeWidth="1.2" pointerEvents="none" />
            </g>
            <text x="320" y="452" textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="700" letterSpacing="1.5">
              LEWA STRONA (KIEROWCA)
            </text>
          </svg>
        </div>

        {/* Legenda kolorów */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-500 pt-1">
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-red-500/70 border border-red-400" /> Stłuczka / Wgniecenie</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-amber-500/70 border border-amber-400" /> Rysa / Otarcie</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-purple-500/70 border border-purple-400" /> Usterka / Problem</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-emerald-500/50 border border-emerald-400" /> Naprawione (historia)</span>
        </div>
      </div>

      {/* PRAWA: Panel wybranego elementu + rejestr wszystkich uszkodzeń */}
      <div className="xl:col-span-5 space-y-4">
        {selectedZoneId ? (
          <div className={`${cardCls} p-4 md:p-5 space-y-4`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-sky-500/15 text-sky-400">
                  {ZONE_MAP[selectedZoneId]?.group}
                </span>
                <h3 className="text-base font-extrabold text-neutral-900 dark:text-white mt-1">
                  {ZONE_MAP[selectedZoneId]?.label}
                </h3>
              </div>
              <button onClick={() => setSelectedZoneId(null)} className="p-1 rounded-lg text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800">
                <X size={16} />
              </button>
            </div>

            {canEdit && (
              <form onSubmit={handleAddEntry} className="space-y-3 pt-3 border-t border-neutral-200 dark:border-neutral-800">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className={labelCls}>Rodzaj zdarzenia</label>
                    <select value={form.damage_type} onChange={(e) => setForm({ ...form, damage_type: e.target.value })} className={inputCls}>
                      <option value="collision">Stłuczka / Wgniecenie</option>
                      <option value="scratch">Rysa / Otarcie</option>
                      <option value="crack">Pęknięcie / Zbicie</option>
                      <option value="mechanical">Problem / Usterka</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Data</label>
                    <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} required />
                  </div>
                </div>
                <div>
                  <label className={labelCls}>Kierowca / Osoba zgłaszająca (opcjonalnie)</label>
                  <input value={form.driver} onChange={(e) => setForm({ ...form, driver: e.target.value })} placeholder="np. Jan Kowalski / Parking na budowie" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Opis uszkodzenia / problemu</label>
                  <textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="np. Wgniecenie na 15 cm po cofaniu w słupek, zdarty lakier..."
                    className={inputCls}
                    required
                  />
                </div>
                <button type="submit" disabled={saving} className={`${btnPrimary} w-full justify-center`}>
                  <Plus size={14} /> {saving ? 'Zapisywanie...' : 'Dodaj wpis na tym elemencie'}
                </button>
              </form>
            )}

            <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <div className="text-xs font-bold uppercase text-neutral-400">Wpisy dla tego elementu ({selectedEntries.length})</div>
              {selectedEntries.length === 0 ? (
                <p className="text-xs text-neutral-500">Brak zarejestrowanych uszkodzeń na tym elemencie.</p>
              ) : (
                selectedEntries.map((ent) => {
                  const dt = DAMAGE_TYPES[ent.damage_type] || DAMAGE_TYPES.collision;
                  return (
                    <div key={ent.id} className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200/70 dark:border-neutral-800 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${ent.status === 'resolved' ? DAMAGE_TYPES.repaired.bg : dt.bg}`}>
                          {ent.status === 'resolved' ? 'Naprawione' : dt.label}
                        </span>
                        <span className="text-[11px] font-mono text-neutral-400">{fmtD(ent.date)}</span>
                      </div>
                      <p className="text-xs text-neutral-800 dark:text-neutral-200">{ent.description}</p>
                      {ent.driver && <div className="text-[11px] text-neutral-500">Kierowca / Zgł.: {ent.driver}</div>}
                      {canEdit && (
                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(ent.id)}
                            className="text-[11px] font-bold text-emerald-500 hover:underline"
                          >
                            {ent.status === 'resolved' ? 'Przywróć jako otwarte' : 'Oznacz jako naprawione'}
                          </button>
                          <button type="button" onClick={() => handleDeleteEntry(ent.id)} className="text-neutral-400 hover:text-red-500 p-1">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <div className={`${cardCls} p-4 flex items-start gap-3 text-xs text-neutral-500`}>
            <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <span>Kliknij dowolny element na diagramie po lewej (np. zderzak, drzwi, błotnik, dach, szybę, lampę lub koło), aby dodać nowe uszkodzenie lub podejrzeć historię stłuczek.</span>
          </div>
        )}

        {/* Pełny rejestr wszystkich uszkodzeń na pojeździe */}
        <div className={`${cardCls} p-4 md:p-5 space-y-3`}>
          <h3 className="text-sm font-extrabold text-neutral-900 dark:text-white">
            Wszystkie zaznaczone uszkodzenia ({(entries || []).length})
          </h3>
          {(entries || []).length === 0 ? (
            <p className="text-xs text-emerald-500 flex items-center gap-1.5">
              <CheckCircle2 size={14} /> Pojazd bez odnotowanych szkód i uszkodzeń na diagramie.
            </p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {entries.map((ent) => {
                const dt = DAMAGE_TYPES[ent.damage_type] || DAMAGE_TYPES.collision;
                return (
                  <div
                    key={ent.id}
                    onClick={() => setSelectedZoneId(ent.zone_id)}
                    className={`p-3 rounded-xl border cursor-pointer transition-colors ${
                      selectedZoneId === ent.zone_id
                        ? 'bg-sky-500/10 border-sky-500/40'
                        : 'bg-neutral-50 dark:bg-neutral-900/60 border-neutral-200/60 dark:border-neutral-800 hover:border-neutral-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-neutral-900 dark:text-white">{ent.zone_label || ZONE_MAP[ent.zone_id]?.label}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${ent.status === 'resolved' ? DAMAGE_TYPES.repaired.bg : dt.bg}`}>
                        {ent.status === 'resolved' ? 'Naprawione' : dt.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-300 mt-1 line-clamp-2">{ent.description}</p>
                    <div className="text-[10px] text-neutral-400 mt-1">{fmtD(ent.date)}{ent.driver ? ` • ${ent.driver}` : ''}</div>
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

export default InteractiveCarDiagram;
