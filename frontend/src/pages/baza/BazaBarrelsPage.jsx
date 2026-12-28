import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Droplets, Plus, RefreshCw, ArrowDownToLine, Car, Filter, Trash2, MapPin, AlertTriangle, Pencil
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  bApi, useBazaMeta, cardCls, inputCls, labelCls, btnPrimary, btnSecondary,
  btnSuccess, BazaModal, fmtD, fmtNum, errMsg
} from '../../components/baza/bazaCommon';

// Wizualizacja cylindrycznej beczki warsztatowej z animacją falowania (idle) oraz dolewania / odlewania
const BarrelTankVisual = ({ barrelId, fillPct, color = '#8b5cf6', isLow, animMode = null, deltaLiters = null }) => {
  const clamped = Math.max(0, Math.min(100, fillPct || 0));
  const fillColor = isLow ? '#ef4444' : color;
  const isPouring = animMode === 'pour';
  const isRefilling = animMode === 'refill';
  const isActive = isPouring || isRefilling;

  // Wysokość płynu w SVG (viewBox 0 0 80 112)
  const liquidTopY = 112 - (clamped / 100) * 104;
  const clipId = `barrel-clip-${barrelId || 'x'}`;

  return (
    <div className="relative w-20 h-28 mx-auto shrink-0 select-none isolate">
      {/* Unosząca się etykieta zmiany litrów podczas dolewania/odlewania */}
      {isActive && deltaLiters !== null && (
        <div
          className={`absolute -top-3 left-1/2 -translate-x-1/2 z-[3] px-2 py-0.5 rounded-full text-[10px] font-black shadow-lg whitespace-nowrap pointer-events-none ${isRefilling ? 'bg-emerald-500 text-white' : 'bg-amber-500 text-neutral-950'
            }`}
          style={{ animation: 'barrelDeltaFloat 2.2s ease-out forwards' }}
        >
          {isRefilling ? `+${fmtNum(deltaLiters, 1)} L` : `-${fmtNum(deltaLiters, 1)} L`}
        </div>
      )}

      <div
        className={`absolute inset-0 rounded-2xl border-2 bg-neutral-100 dark:bg-neutral-900 overflow-hidden shadow-inner transition-shadow duration-300 ${isRefilling
            ? 'border-emerald-400 shadow-[0_0_16px_rgba(16,185,129,0.45)]'
            : isPouring
              ? 'border-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.45)]'
              : 'border-neutral-300 dark:border-neutral-600'
          }`}
      >
        <svg viewBox="0 0 80 112" className="w-full h-full block">
          <defs>
            <clipPath id={clipId}>
              <rect x="0" y="0" width="80" height="112" rx="14" />
            </clipPath>
            <linearGradient id={`grad-${barrelId || 'x'}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={fillColor} stopOpacity="0.92" />
              <stop offset="100%" stopColor={fillColor} stopOpacity="1" />
            </linearGradient>
          </defs>

          <g clipPath={`url(#${clipId})`}>
            {/* Strumień wlewania z góry (przy dolewaniu / nowej beczce) */}
            {isRefilling && (
              <g>
                <rect
                  x="36"
                  y="0"
                  width="8"
                  height={Math.max(8, liquidTopY + 4)}
                  rx="4"
                  fill={fillColor}
                  opacity="0.9"
                  style={{ animation: 'barrelStreamIn 0.35s ease-in-out infinite alternate' }}
                />
                <rect
                  x="38.5"
                  y="0"
                  width="3"
                  height={Math.max(8, liquidTopY + 4)}
                  fill="#ffffff"
                  opacity="0.45"
                />
                {/* Rozprysk na powierzchni */}
                <circle cx="32" cy={liquidTopY} r="2.2" fill={fillColor} style={{ animation: 'barrelSplashL 0.6s ease-out infinite' }} />
                <circle cx="48" cy={liquidTopY} r="2.2" fill={fillColor} style={{ animation: 'barrelSplashR 0.6s ease-out infinite 0.15s' }} />
              </g>
            )}

            {/* Animowana kolumna płynu + podwójna fala idle */}
            <g
              style={{
                transform: `translateY(${liquidTopY}px)`,
                transition: 'transform 1.35s cubic-bezier(0.22, 1, 0.36, 1)'
              }}
            >
              {/* Tylna fala (jaśniejsza, wolniejsza) */}
              <g
                style={{
                  animation: `barrelWaveBack ${isActive ? '1.15s' : '5.2s'} linear infinite`
                }}
              >
                <path
                  d="M 0 0 Q 20 -5 40 0 T 80 0 T 120 0 T 160 0 L 160 120 L 0 120 Z"
                  fill={fillColor}
                  opacity="0.45"
                />
              </g>

              {/* Przednia fala (główna) */}
              <g
                style={{
                  animation: `barrelWaveFront ${isActive ? '0.85s' : '3.6s'} linear infinite`
                }}
              >
                <path
                  d="M 0 1 Q 20 6 40 1 T 80 1 T 120 1 T 160 1 L 160 120 L 0 120 Z"
                  fill={`url(#grad-${barrelId || 'x'})`}
                />
                {/* Błysk na grzbiecie fali */}
                <path
                  d="M 0 1 Q 20 6 40 1 T 80 1 T 120 1 T 160 1"
                  fill="none"
                  stroke="rgba(255,255,255,0.42)"
                  strokeWidth="1.6"
                />
              </g>

              {/* Subtelne bąbelki unoszące się w cieczy */}
              {clamped > 10 && (
                <g opacity={isActive ? '0.85' : '0.35'}>
                  <circle cx="22" cy="40" r="1.8" fill="#ffffff" style={{ animation: `barrelBubble ${isActive ? '1.1s' : '4.2s'} ease-in infinite` }} />
                  <circle cx="54" cy="52" r="1.4" fill="#ffffff" style={{ animation: `barrelBubble ${isActive ? '0.9s' : '5.1s'} ease-in infinite 0.7s` }} />
                  <circle cx="38" cy="60" r="2.1" fill="#ffffff" style={{ animation: `barrelBubble ${isActive ? '1.2s' : '4.7s'} ease-in infinite 1.4s` }} />
                </g>
              )}
            </g>

            {/* Strumień odlewania w dół (przy wlewaniu do pojazdu) */}
            {isPouring && (
              <g>
                <path
                  d="M 64 96 Q 74 96 74 112"
                  fill="none"
                  stroke={fillColor}
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  style={{ animation: 'barrelPourOut 0.45s ease-in-out infinite alternate' }}
                />
                <circle cx="72" cy="105" r="2" fill="#ffffff" opacity="0.7" style={{ animation: 'barrelDropOut 0.55s linear infinite' }} />
              </g>
            )}

            {/* Połysk cylindryczny po lewej stronie */}
            <rect x="6" y="4" width="6" height="104" rx="3" fill="#ffffff" opacity="0.12" pointerEvents="none" />
          </g>
        </svg>

        {/* Przetłoczenia beczki stalowej 208L */}
        <div className="absolute top-1/3 inset-x-0 h-0.5 bg-neutral-300/60 dark:bg-neutral-700/80 z-[1] pointer-events-none" />
        <div className="absolute top-2/3 inset-x-0 h-0.5 bg-neutral-300/60 dark:bg-neutral-700/80 z-[1] pointer-events-none" />

        {/* Etykieta % */}
        <div className="absolute inset-0 flex items-center justify-center z-[2] pointer-events-none">
          <span className="px-1.5 py-0.5 rounded-md bg-black/60 text-white text-[11px] font-extrabold backdrop-blur-2xs">
            {clamped}%
          </span>
        </div>
      </div>
    </div>
  );
};

const BazaBarrelsPage = () => {
  const { can } = useBazaMeta();
  const canWrite = can('barrels_write');

  const [barrels, setBarrels] = useState([]);
  const [dispenses, setDispenses] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);

  const [selectedBarrelFilter, setSelectedBarrelFilter] = useState('all');
  const [searchTarget, setSearchTarget] = useState('');

  // Modal nalania z beczki
  const [pourModal, setPourModal] = useState(null); // barrel object
  const [pourForm, setPourForm] = useState({
    car_id: '',
    target_label: '',
    liters: '',
    mileage: '',
    purpose: 'oil_change',
    dispense_date: new Date().toISOString().slice(0, 10),
    create_car_history: true,
    notes: ''
  });

  // Modal nowej beczki
  const [newBarrelModal, setNewBarrelModal] = useState(false);
  const [barrelForm, setBarrelForm] = useState({
    name: '',
    viscosity: '5W-30 LL',
    brand_manufacturer: 'Castrol',
    fluid_kind: 'engine_oil',
    initial_capacity: 208,
    quantity: 208,
    min_quantity_alert: 30,
    location: 'Olejarnia',
    compatible_cars: '',
    category_color: '#8b5cf6'
  });

  // Modal uzupełnienia / wymiany beczki
  const [refillModal, setRefillModal] = useState(null);
  const [refillMode, setRefillMode] = useState('replace_full');
  const [refillLiters, setRefillLiters] = useState('');
  const [refillCapacity, setRefillCapacity] = useState('');

  // Modal edycji beczki (pojemność, stan, dane)
  const [editModal, setEditModal] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    viscosity: '',
    fluid_kind: 'engine_oil',
    initial_capacity: '',
    quantity: '',
    min_quantity_alert: '',
    location: ''
  });

  // Stan animacji dolewania / odlewania na konkretnej beczce
  const [barrelAnim, setBarrelAnim] = useState(null); // { id, mode: 'pour' | 'refill', delta: number }
  const triggerBarrelAnim = (id, mode, delta) => {
    setBarrelAnim({ id, mode, delta });
    setTimeout(() => {
      setBarrelAnim((prev) => (prev && prev.id === id ? null : prev));
    }, 2400);
  };

  const load = async () => {
    try {
      setLoading(true);
      const [bRes, dRes, vRes] = await Promise.all([
        bApi.get('/barrels'),
        bApi.get('/barrels/dispenses?limit=350'),
        bApi.get('/vehicles')
      ]);
      setBarrels(bRes.data || []);
      setDispenses(dRes.data || []);
      setVehicles((vRes.data || []).filter((v) => v.status !== 'inactive'));
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openPour = (b) => {
    setPourModal(b);
    setPourForm({
      car_id: '',
      target_label: '',
      liters: b.fluid_kind === 'hydraulic_oil' ? '20' : '6',
      mileage: '',
      purpose: b.fluid_kind === 'hydraulic_oil' ? 'hydraulic' : 'oil_change',
      dispense_date: new Date().toISOString().slice(0, 10),
      create_car_history: true,
      notes: ''
    });
  };

  const handlePourSubmit = async (e) => {
    e.preventDefault();
    if (!pourModal) return;
    const pouredBarrelId = pourModal.id;
    const pouredLiters = Number(pourForm.liters || 0);
    try {
      await bApi.post(`/barrels/${pouredBarrelId}/dispense`, pourForm);
      toast.success(`Zarejestrowano nalanie ${pourForm.liters} L z: ${pourModal.name}`);
      setPourModal(null);
      await load();
      triggerBarrelAnim(pouredBarrelId, 'pour', pouredLiters);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleCreateBarrel = async (e) => {
    e.preventDefault();
    try {
      await bApi.post('/barrels', barrelForm);
      toast.success('Dodano nową beczkę / pojemnik do olejarni');
      setNewBarrelModal(false);
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleRefillSubmit = async (e) => {
    e.preventDefault();
    if (!refillModal) return;
    const refilledBarrelId = refillModal.id;
    const targetCapacity = Number(refillCapacity || refillModal.initial_capacity || 208);
    if (!Number.isFinite(targetCapacity) || targetCapacity <= 0) {
      toast.error('Pojemność beczki musi być większa od 0.');
      return;
    }
    const addedLiters =
      refillMode === 'replace_full'
        ? Math.max(0, targetCapacity - Number(refillModal.quantity || 0))
        : Number(refillLiters || 0);
    try {
      await bApi.post(`/barrels/${refilledBarrelId}/refill`, {
        mode: refillMode,
        liters: Number(refillLiters || 0),
        initial_capacity: targetCapacity
      });
      toast.success(refillMode === 'replace_full' ? 'Podstawiono nową pełną beczkę!' : 'Uzupełniono stan pojemnika');
      setRefillModal(null);
      await load();
      triggerBarrelAnim(refilledBarrelId, 'refill', addedLiters || targetCapacity);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const openEditBarrel = (b) => {
    setEditModal(b);
    setEditForm({
      name: b.name || '',
      viscosity: b.viscosity || '',
      fluid_kind: b.fluid_kind || 'engine_oil',
      initial_capacity: b.initial_capacity ?? 208,
      quantity: b.quantity ?? 0,
      min_quantity_alert: b.min_quantity_alert ?? 20,
      location: b.location || 'Olejarnia'
    });
  };

  const handleEditBarrelSubmit = async (e) => {
    e.preventDefault();
    if (!editModal) return;
    const cap = Number(editForm.initial_capacity);
    const qty = Number(editForm.quantity);
    const minAlert = Number(editForm.min_quantity_alert || 0);
    if (!Number.isFinite(cap) || cap <= 0) {
      toast.error('Pojemność pełna musi być większa od 0.');
      return;
    }
    if (!Number.isFinite(qty) || qty < 0) {
      toast.error('Aktualna ilość nie może być ujemna.');
      return;
    }
    try {
      await bApi.put(`/barrels/${editModal.id}`, {
        name: editForm.name.trim(),
        viscosity: editForm.viscosity.trim() || null,
        fluid_kind: editForm.fluid_kind,
        initial_capacity: cap,
        quantity: qty,
        min_quantity_alert: minAlert,
        location: editForm.location.trim() || 'Olejarnia'
      });
      toast.success(`Zaktualizowano beczkę: ${editForm.name.trim() || editModal.name}`);
      setEditModal(null);
      await load();
    } catch (err) {
      toast.error(errMsg(err, 'Błąd aktualizacji beczki'));
    }
  };

  const handleDeleteBarrel = async (barrel) => {
    if (!window.confirm(`Czy na pewno chcesz usunąć beczkę „${barrel.name}” oraz jej historię rozlewu?`)) return;
    try {
      await bApi.delete(`/barrels/${barrel.id}`);
      toast.success(`Usunięto beczkę: ${barrel.name}`);
      if (String(selectedBarrelFilter) === String(barrel.id)) setSelectedBarrelFilter('all');
      load();
    } catch (err) {
      toast.error(errMsg(err, 'Błąd usuwania beczki'));
    }
  };

  const filteredDispenses = useMemo(() => {
    return dispenses.filter((d) => {
      if (selectedBarrelFilter !== 'all' && String(d.barrel_id) !== String(selectedBarrelFilter)) return false;
      if (!searchTarget.trim()) return true;
      const q = searchTarget.toLowerCase();
      const label = `${d.target_label || ''} ${d.car?.brand || ''} ${d.car?.model || ''} ${d.car?.plate_number || ''} ${d.barrel?.name || ''} ${d.notes || ''}`.toLowerCase();
      return label.includes(q);
    });
  }, [dispenses, selectedBarrelFilter, searchTarget]);

  // Podsumowanie: ile łącznie wlano do poszczególnych pojazdów / koparek
  const topConsumers = useMemo(() => {
    const map = new Map();
    for (const d of filteredDispenses) {
      const key = d.car_id ? `car-${d.car_id}` : (d.target_label || 'Inne');
      const label = d.car
        ? `${d.car.brand} ${d.car.model} (${d.car.plate_number || 'brak nr'})`
        : (d.target_label || 'Inne');
      const prev = map.get(key) || { key, car_id: d.car_id, label, liters: 0, count: 0 };
      prev.liters += Number(d.liters || 0);
      prev.count += 1;
      map.set(key, prev);
    }
    return Array.from(map.values())
      .sort((a, b) => b.liters - a.liters)
      .slice(0, 10);
  }, [filteredDispenses]);

  return (
    <div className="space-y-6">
      <style>{`
        @keyframes barrelWaveFront {
          0% { transform: translateX(0); }
          100% { transform: translateX(-80px); }
        }
        @keyframes barrelWaveBack {
          0% { transform: translateX(-80px); }
          100% { transform: translateX(0); }
        }
        @keyframes barrelBubble {
          0% { transform: translateY(0) scale(0.7); opacity: 0; }
          25% { opacity: 0.75; }
          100% { transform: translateY(-48px) scale(1.1); opacity: 0; }
        }
        @keyframes barrelStreamIn {
          0% { transform: scaleX(0.82); transform-origin: 40px 0; }
          100% { transform: scaleX(1.15); transform-origin: 40px 0; }
        }
        @keyframes barrelSplashL {
          0% { transform: translate(0, 0) scale(1); opacity: 0.9; }
          100% { transform: translate(-10px, -12px) scale(0.2); opacity: 0; }
        }
        @keyframes barrelSplashR {
          0% { transform: translate(0, 0) scale(1); opacity: 0.9; }
          100% { transform: translate(10px, -12px) scale(0.2); opacity: 0; }
        }
        @keyframes barrelPourOut {
          0% { stroke-width: 3.5; opacity: 0.8; }
          100% { stroke-width: 5.5; opacity: 1; }
        }
        @keyframes barrelDropOut {
          0% { transform: translateY(-6px); opacity: 0.9; }
          100% { transform: translateY(10px); opacity: 0; }
        }
        @keyframes barrelDeltaFloat {
          0% { transform: translate(-50%, 6px) scale(0.85); opacity: 0; }
          15% { transform: translate(-50%, 0px) scale(1.05); opacity: 1; }
          80% { transform: translate(-50%, -8px) scale(1); opacity: 1; }
          100% { transform: translate(-50%, -18px) scale(0.95); opacity: 0; }
        }
      `}</style>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-900 dark:text-white">
            Beczki i Płyny Warsztatowe — Rozlew do Floty
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Wizualny stan każdej beczki i mauzera oraz pełny rejestr: co, kiedy, ile litrów i do jakiego samochodu lub koparki zostało wlane.
          </p>
        </div>

        {canWrite && (
          <button onClick={() => setNewBarrelModal(true)} className={btnPrimary}>
            <Plus size={15} /> Dodaj nową beczkę / pojemnik
          </button>
        )}
      </div>

      {/* Siatka wizualnych beczek */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {barrels.map((b) => {
          const isLow = Number(b.quantity) <= Number(b.min_quantity_alert || 20);
          const isSelected = String(selectedBarrelFilter) === String(b.id);

          return (
            <div
              key={b.id}
              className={`${cardCls} p-4 flex flex-col justify-between gap-4 transition-all ${isSelected ? 'ring-2 ring-amber-500 border-amber-500' : ''
                }`}
            >
              <div className="flex items-start gap-4">
                <BarrelTankVisual
                  barrelId={b.id}
                  fillPct={b.fill_pct}
                  color={b.category_color || '#8b5cf6'}
                  isLow={isLow}
                  animMode={barrelAnim?.id === b.id ? barrelAnim.mode : null}
                  deltaLiters={barrelAnim?.id === b.id ? barrelAnim.delta : null}
                />

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-neutral-900 dark:text-white leading-snug">
                      {b.name}
                    </h3>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <Link
                        to={`/baza/map?focus=barrel-${b.id}`}
                        className="text-neutral-400 hover:text-amber-500 p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800"
                        title="Pokaż na Mapie 2D Bazy"
                      >
                        <MapPin size={14} />
                      </Link>
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => openEditBarrel(b)}
                          className="text-neutral-400 hover:text-amber-500 p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                          title="Edytuj beczkę i pojemność"
                        >
                          <Pencil size={14} />
                        </button>
                      )}
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => handleDeleteBarrel(b)}
                          className="text-neutral-400 hover:text-red-500 p-1 rounded-lg hover:bg-red-500/10 cursor-pointer"
                          title="Usuń beczkę"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    {b.viscosity && (
                      <span className="px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 text-[10px] font-bold">
                        {b.viscosity}
                      </span>
                    )}
                    <span className="text-[11px] text-neutral-400">{b.location || 'Olejarnia'}</span>
                  </div>

                  <div className="mt-2.5">
                    <div className="text-lg font-extrabold text-neutral-900 dark:text-white">
                      {fmtNum(b.quantity, 1)} L <span className="text-xs font-normal text-neutral-400">/ {fmtNum(b.initial_capacity, 0)} L</span>
                    </div>
                    <div className="text-[11px] text-neutral-500">
                      Rozlano w rejestrze: <b>{fmtNum(b.total_dispensed_recorded, 1)} L</b> ({b.dispenses?.length || 0} nalań)
                    </div>
                    {isLow && (
                      <div className="inline-flex items-center gap-1 text-[11px] font-bold text-red-600 mt-1">
                        <AlertTriangle size={12} /> Niski poziom — zamów kolejną beczkę!
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Ostatnie 2 nalania z tej beczki bezpośrednio na karcie */}
              {b.dispenses && b.dispenses.length > 0 && (
                <div className="px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200/60 dark:border-neutral-700/70 text-[11px] space-y-1">
                  <div className="font-bold text-neutral-400 uppercase text-[9px] tracking-wider">Ostatnio wlano do:</div>
                  {b.dispenses.slice(0, 2).map((d) => (
                    <div key={d.id} className="flex items-center justify-between gap-2">
                      <span className="truncate text-neutral-700 dark:text-neutral-300 font-medium">
                        {d.car ? `${d.car.brand} ${d.car.model} (${d.car.plate_number || ''})` : d.target_label}
                      </span>
                      <span className="font-extrabold text-purple-600 dark:text-purple-400 shrink-0">
                        {fmtNum(d.liters, 1)} L • {fmtD(d.dispense_date)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-neutral-100 dark:border-neutral-700/60">
                <button
                  type="button"
                  onClick={() => setSelectedBarrelFilter(isSelected ? 'all' : String(b.id))}
                  className="text-xs font-bold text-amber-600 hover:underline cursor-pointer"
                >
                  {isSelected ? 'Pokaż wszystkie beczki' : 'Filtruj historię tej beczki'}
                </button>

                {canWrite && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setRefillModal(b);
                        setRefillMode('replace_full');
                        setRefillLiters('');
                        setRefillCapacity(String(b.initial_capacity ?? 208));
                      }}
                      className={btnSecondary}
                      title="Podstaw nową pełną beczkę lub dolej"
                    >
                      <RefreshCw size={13} /> Nowa / Dolej
                    </button>
                    <button
                      type="button"
                      onClick={() => openPour(b)}
                      className={btnPrimary}
                    >
                      <ArrowDownToLine size={14} /> Wlej do pojazdu
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Dolna sekcja: Dziennik rozlewu (Co i ile wlano gdzie) + Ranking zużycia na pojazd */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className={`${cardCls} xl:col-span-2 overflow-hidden flex flex-col`}>
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-neutral-900 dark:text-white">
                Dziennik Rozlewu — Co, Ile Litrów i Gdzie Zostało Wlane ({filteredDispenses.length})
              </h2>
              <p className="text-[11px] text-neutral-400">
                Pełna ewidencja każdego pobrania oleju lub płynu z beczek wraz z przebiegiem / mth pojazdu.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={selectedBarrelFilter}
                onChange={(e) => setSelectedBarrelFilter(e.target.value)}
                className={`${inputCls} w-44`}
              >
                <option value="all">Wszystkie beczki</option>
                {barrels.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
              <input
                value={searchTarget}
                onChange={(e) => setSearchTarget(e.target.value)}
                placeholder="Szukaj auta / nr rej..."
                className={`${inputCls} w-44`}
              />
            </div>
          </div>

          <div className="overflow-x-auto max-h-[480px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-neutral-50 dark:bg-neutral-900/60 text-neutral-500 uppercase border-b border-neutral-200 dark:border-neutral-700 sticky top-0">
                <tr>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Z jakiej beczki</th>
                  <th className="px-4 py-3">Gdzie wlano (Pojazd / Maszyna)</th>
                  <th className="px-4 py-3">Ile wlano</th>
                  <th className="px-4 py-3">Cel / Licznik</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
                {loading ? (
                  <tr><td colSpan="5" className="px-4 py-10 text-center text-neutral-400">Ładowanie rejestru...</td></tr>
                ) : filteredDispenses.length === 0 ? (
                  <tr><td colSpan="5" className="px-4 py-10 text-center text-neutral-400">Brak wpisów dla wybranego filtra.</td></tr>
                ) : (
                  filteredDispenses.map((d) => (
                    <tr key={d.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/30">
                      <td className="px-4 py-3 font-mono text-neutral-500 whitespace-nowrap">{fmtD(d.dispense_date)}</td>
                      <td className="px-4 py-3 font-semibold text-neutral-800 dark:text-neutral-200">
                        {d.barrel?.name || `Beczka #${d.barrel_id}`}
                      </td>
                      <td className="px-4 py-3">
                        {d.car ? (
                          <Link to={`/baza/fleet?vehicle=${d.car.id}`} className="font-bold text-neutral-900 dark:text-white hover:text-amber-600">
                            {d.car.brand} {d.car.model} {d.car.plate_number ? `(${d.car.plate_number})` : ''}
                          </Link>
                        ) : (
                          <span className="font-semibold">{d.target_label || 'Inne'}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2.5 py-0.5 rounded-full font-extrabold bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300">
                          {fmtNum(d.liters, 1)} L
                        </span>
                      </td>
                      <td className="px-4 py-3 text-neutral-500">
                        <span>
                          {d.purpose === 'oil_change' ? 'Wymiana' : d.purpose === 'hydraulic' ? 'Hydraulika' : 'Dolewka'}
                        </span>
                        {d.mileage_at_dispense > 0 && (
                          <span className="font-mono ml-1.5 text-[11px]">
                            • {fmtNum(d.mileage_at_dispense, 0)} {d.car?.meter_unit || 'km'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Ranking zużycia na pojazd / koparkę */}
        <div className={`${cardCls} p-5 flex flex-col`}>
          <h2 className="text-sm font-extrabold text-neutral-900 dark:text-white mb-1 flex items-center gap-2">
            <Car size={16} className="text-amber-500" /> Podsumowanie zużycia na pojazd / maszynę
          </h2>
          <p className="text-[11px] text-neutral-400 mb-4">
            Łączna ilość litrów wlanych do poszczególnych jednostek (wg wybranego wyżej filtra beczki).
          </p>

          <div className="space-y-3 flex-1">
            {topConsumers.map((c, idx) => {
              const maxL = topConsumers[0]?.liters || 1;
              const pct = Math.round((c.liters / maxL) * 100);
              return (
                <div key={c.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-neutral-800 dark:text-neutral-200 truncate pr-2">
                      {idx + 1}. {c.label}
                    </span>
                    <span className="font-extrabold text-purple-600 dark:text-purple-400 shrink-0">
                      {fmtNum(c.liters, 1)} L <span className="text-[10px] font-normal text-neutral-400">({c.count}×)</span>
                    </span>
                  </div>
                  <div className="h-2 bg-neutral-100 dark:bg-neutral-700 rounded-full overflow-hidden">
                    <div className="h-full bg-purple-500 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Modal: Wlej z beczki do pojazdu / maszyny */}
      <BazaModal
        open={Boolean(pourModal)}
        onClose={() => setPourModal(null)}
        title={`Nalej z beczki: ${pourModal?.name || ''}`}
        subtitle={`Aktualnie w beczce pozostało: ${fmtNum(pourModal?.quantity, 1)} L`}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handlePourSubmit} className="space-y-3.5">
          <div>
            <label className={labelCls}>Wybierz pojazd / koparkę (lub zostaw puste dla innego odbiornika)</label>
            <select
              value={pourForm.car_id}
              onChange={(e) => {
                const v = vehicles.find((x) => String(x.id) === e.target.value);
                const recLiters = v?.service_spec_json?.oil_liters;
                setPourForm({
                  ...pourForm,
                  car_id: e.target.value,
                  mileage: v?.mileage || '',
                  ...(recLiters ? { liters: recLiters } : {})
                });
              }}
              className={inputCls}
            >
              <option value="">— Inne urządzenie / kanister warsztatowy —</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.brand} {v.model} {v.plate_number ? `(${v.plate_number})` : ''} — licznik: {fmtNum(v.mileage, 0)} {v.meter_unit}
                </option>
              ))}
            </select>
          </div>

          {!pourForm.car_id && (
            <div>
              <label className={labelCls}>Gdzie wlano (opis odbiornika) *</label>
              <input
                required={!pourForm.car_id}
                value={pourForm.target_label}
                onChange={(e) => setPourForm({ ...pourForm, target_label: e.target.value })}
                placeholder="np. Agregat prądotwórczy / Kanister 5L na budowę"
                className={inputCls}
              />
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Ilość litrów (L) *</label>
              <input
                type="number"
                step="0.1"
                required
                value={pourForm.liters}
                onChange={(e) => setPourForm({ ...pourForm, liters: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Rodzaj operacji</label>
              <select value={pourForm.purpose} onChange={(e) => setPourForm({ ...pourForm, purpose: e.target.value })} className={inputCls}>
                <option value="oil_change">Pełna wymiana oleju</option>
                <option value="top_up">Dolewka eksploatacyjna</option>
                <option value="hydraulic">Układ hydrauliczny</option>
                <option value="gearbox">Skrzynia / zwolnice</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Data *</label>
              <input type="date" required value={pourForm.dispense_date} onChange={(e) => setPourForm({ ...pourForm, dispense_date: e.target.value })} className={inputCls} />
            </div>
          </div>

          {pourForm.car_id && (
            <div className="grid grid-cols-2 gap-3 items-end">
              <div>
                <label className={labelCls}>Stan licznika pojazdu (km / mth)</label>
                <input type="number" value={pourForm.mileage} onChange={(e) => setPourForm({ ...pourForm, mileage: e.target.value })} className={inputCls} />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold pb-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pourForm.create_car_history}
                  onChange={(e) => setPourForm({ ...pourForm, create_car_history: e.target.checked })}
                  className="rounded border-neutral-300 text-amber-500"
                />
                Dopisz automatycznie do karty historii pojazdu
              </label>
            </div>
          )}

          <div>
            <label className={labelCls}>Uwagi (opcjonalnie)</label>
            <input value={pourForm.notes} onChange={(e) => setPourForm({ ...pourForm, notes: e.target.value })} placeholder="np. Po naprawie wycieku" className={inputCls} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPourModal(null)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnPrimary}>Zatwierdź pobranie z beczki</button>
          </div>
        </form>
      </BazaModal>

      {/* Modal: Nowa beczka */}
      <BazaModal
        open={newBarrelModal}
        onClose={() => setNewBarrelModal(false)}
        title="Dodaj nową beczkę, mauzer IBC lub pojemnik z płynem"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreateBarrel} className="space-y-3.5">
          <div>
            <label className={labelCls}>Nazwa beczki / płynu *</label>
            <input required value={barrelForm.name} onChange={(e) => setBarrelForm({ ...barrelForm, name: e.target.value })} placeholder="np. Beczka Castrol Edge 5W-30 LL" className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Lepkość / Specyfikacja</label>
              <input value={barrelForm.viscosity} onChange={(e) => setBarrelForm({ ...barrelForm, viscosity: e.target.value })} placeholder="np. 5W-30 LL / HV 46 / G12+" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Rodzaj cieczy</label>
              <select value={barrelForm.fluid_kind} onChange={(e) => setBarrelForm({ ...barrelForm, fluid_kind: e.target.value })} className={inputCls}>
                <option value="engine_oil">Olej silnikowy</option>
                <option value="hydraulic_oil">Olej hydrauliczny</option>
                <option value="gear_oil">Olej przekładniowy / zwolnice</option>
                <option value="coolant">Płyn chłodniczy</option>
                <option value="adblue">AdBlue</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Pojemność pełna (L)</label>
              <input type="number" value={barrelForm.initial_capacity} onChange={(e) => setBarrelForm({ ...barrelForm, initial_capacity: e.target.value, quantity: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Aktualna ilość (L)</label>
              <input type="number" step="0.5" value={barrelForm.quantity} onChange={(e) => setBarrelForm({ ...barrelForm, quantity: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Próg alertu (L)</label>
              <input type="number" value={barrelForm.min_quantity_alert} onChange={(e) => setBarrelForm({ ...barrelForm, min_quantity_alert: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewBarrelModal(false)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnPrimary}>Dodaj beczkę</button>
          </div>
        </form>
      </BazaModal>

      {/* Modal: Wymiana beczki na nową pełną / dolewka */}
      <BazaModal
        open={Boolean(refillModal)}
        onClose={() => setRefillModal(null)}
        title={`Uzupełnienie / Nowa beczka: ${refillModal?.name || ''}`}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleRefillSubmit} className="space-y-3.5">
          <div className="space-y-2 text-xs">
            <label className="flex items-center gap-2 font-semibold cursor-pointer">
              <input type="radio" checked={refillMode === 'replace_full'} onChange={() => setRefillMode('replace_full')} />
              Podstawiono nową pełną beczkę ({refillCapacity || refillModal?.initial_capacity} L)
            </label>
            <label className="flex items-center gap-2 font-semibold cursor-pointer">
              <input type="radio" checked={refillMode === 'add_liters'} onChange={() => setRefillMode('add_liters')} />
              Dolej określoną liczbę litrów
            </label>
          </div>
          {refillMode === 'replace_full' && (
            <div>
              <label className={labelCls}>Pojemność pełnej beczki (L) *</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                required
                value={refillCapacity}
                onChange={(e) => setRefillCapacity(e.target.value)}
                className={inputCls}
              />
            </div>
          )}
          {refillMode === 'add_liters' && (
            <div>
              <label className={labelCls}>Dolewana ilość (L) *</label>
              <input type="number" step="0.5" required value={refillLiters} onChange={(e) => setRefillLiters(e.target.value)} className={inputCls} />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRefillModal(null)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnSuccess}>Zatwierdź</button>
          </div>
        </form>
      </BazaModal>

      {/* Modal: Edycja beczki i jej pojemności */}
      <BazaModal
        open={Boolean(editModal)}
        onClose={() => setEditModal(null)}
        title={`Edytuj beczkę: ${editModal?.name || ''}`}
        subtitle="Zmień pojemność pełną, aktualny stan lub dane beczki"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleEditBarrelSubmit} className="space-y-3.5">
          <div>
            <label className={labelCls}>Nazwa beczki / płynu *</label>
            <input
              required
              value={editForm.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Lepkość / Specyfikacja</label>
              <input
                value={editForm.viscosity}
                onChange={(e) => setEditForm({ ...editForm, viscosity: e.target.value })}
                placeholder="np. 5W-30 LL / HV 46 / G12+"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Rodzaj cieczy</label>
              <select
                value={editForm.fluid_kind}
                onChange={(e) => setEditForm({ ...editForm, fluid_kind: e.target.value })}
                className={inputCls}
              >
                <option value="engine_oil">Olej silnikowy</option>
                <option value="hydraulic_oil">Olej hydrauliczny</option>
                <option value="gear_oil">Olej przekładniowy / zwolnice</option>
                <option value="coolant">Płyn chłodniczy</option>
                <option value="adblue">AdBlue</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Pojemność pełna (L) *</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                required
                value={editForm.initial_capacity}
                onChange={(e) => setEditForm({ ...editForm, initial_capacity: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Aktualna ilość (L) *</label>
              <input
                type="number"
                step="0.5"
                min="0"
                required
                value={editForm.quantity}
                onChange={(e) => setEditForm({ ...editForm, quantity: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Próg alertu (L)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={editForm.min_quantity_alert}
                onChange={(e) => setEditForm({ ...editForm, min_quantity_alert: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Lokalizacja</label>
            <input
              value={editForm.location}
              onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
              placeholder="np. Olejarnia"
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditModal(null)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnPrimary}>Zapisz zmiany</button>
          </div>
        </form>
      </BazaModal>
    </div>
  );
};

export default BazaBarrelsPage;
