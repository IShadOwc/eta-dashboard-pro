import React, { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft, Car, Construction, Caravan, Wrench, Fuel, Bell, Camera,
  CalendarClock, AlertTriangle, CheckCircle2, Trash2, Edit3, Droplets,
  Sparkles, MapPin, Copy, Check, Plus, Printer, ShieldCheck, Gauge,
  FileText, User, Phone, Mail, Clock, Search, Upload, AlertOctagon, Save
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  bApi, useBazaMeta, cardCls, inputCls, labelCls, btnPrimary, btnSecondary,
  btnSuccess, VehicleTypeBadge, PolishLicensePlate, BazaModal, fmtD, fmtNum, errMsg
} from '../../components/baza/bazaCommon';
import InteractiveCarDiagram from '../../components/baza/InteractiveCarDiagram';

const daysBadge = (days, label) => {
  if (days === null || days === undefined) {
    return { text: 'Brak daty', cls: 'text-neutral-400', bar: 'bg-neutral-300 dark:bg-neutral-700', pct: 0 };
  }
  if (days < 0) {
    return { text: `Przeterminowane (${Math.abs(days)} dni temu)`, cls: 'text-red-500 font-bold', bar: 'bg-red-500', pct: 100 };
  }
  if (days <= 30) {
    return { text: `Zostało ${days} dni`, cls: 'text-amber-500 font-bold', bar: 'bg-amber-500', pct: Math.min(100, Math.max(15, 100 - (days / 30) * 100)) };
  }
  return { text: `Za ${days} dni`, cls: 'text-emerald-500 font-semibold', bar: 'bg-emerald-500', pct: Math.min(100, Math.max(10, 100 - (days / 365) * 100)) };
};

const BazaVehicleDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { can } = useBazaMeta();
  const canFleetWrite = can('fleet_write');
  const canReserve = can('reservation_write');

  const [detail, setDetail] = useState(null);
  const [barrels, setBarrels] = useState([]);
  const [partsCatalog, setPartsCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview'); // overview | repairs | oils | fuel | issues | docs
  const [copiedVin, setCopiedVin] = useState(false);

  // Szybka edycja przebiegu inline
  const [editingMileage, setEditingMileage] = useState(false);
  const [quickMileage, setQuickMileage] = useState('');

  // Filtry historii napraw
  const [repairSearch, setRepairSearch] = useState('');
  const [repairTypeFilter, setRepairTypeFilter] = useState('all');

  // Specyfikacja filtrów i olejów
  const [specForm, setSpecForm] = useState({
    oil_name: '', oil_liters: '', oil_filter: '', air_filter: '',
    fuel_filter: '', cabin_filter: '', hydraulic_filter: ''
  });
  const [savingSpec, setSavingSpec] = useState(false);

  // Modale
  const [editModal, setEditModal] = useState(false);
  const [vehicleForm, setVehicleForm] = useState({});

  const [serviceModal, setServiceModal] = useState(false);
  const [serviceForm, setServiceForm] = useState({
    event_date: new Date().toISOString().slice(0, 10),
    event_type: 'repair',
    title: '',
    mileage: '',
    cost: '',
    performer: '',
    workshop_name: '',
    update_oil_mileage: false,
    description: '',
    items: []
  });

  const [issueModal, setIssueModal] = useState(false);
  const [issueForm, setIssueForm] = useState({ title: '', description: '', priority: 'normal' });

  const [reserveModal, setReserveModal] = useState(false);
  const [reserveForm, setReserveForm] = useState({
    driver_name: '',
    site: '',
    purpose: '',
    start_date: new Date().toISOString().slice(0, 16),
    end_date: new Date(Date.now() + 86400000).toISOString().slice(0, 16),
    notes: ''
  });

  const [fuelForm, setFuelForm] = useState({
    fuel_date: new Date().toISOString().slice(0, 10),
    mileage: '',
    liters: '',
    price_per_liter: '',
    station: '',
    is_full_tank: true
  });

  const [reminderForm, setReminderForm] = useState({
    title: '',
    interval_km: 15000,
    interval_months: 12,
    target_date: ''
  });

  const [lightboxPhoto, setLightboxPhoto] = useState(null);
  const [openPartSuggestIdx, setOpenPartSuggestIdx] = useState(null);

  const damageEntries = useMemo(() => {
    if (!detail?.damage_diagram_json) return [];
    if (Array.isArray(detail.damage_diagram_json)) return detail.damage_diagram_json;
    try {
      const parsed = JSON.parse(detail.damage_diagram_json);
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  }, [detail?.damage_diagram_json]);

  const handleSaveDamageEntries = async (nextEntries) => {
    try {
      await bApi.put(`/vehicles/${detail.id}`, { damage_diagram_json: nextEntries });
      setDetail((prev) => (prev ? { ...prev, damage_diagram_json: nextEntries } : prev));
      toast.success('Zapisano diagram uszkodzeń pojazdu');
    } catch (e) {
      toast.error(errMsg(e, 'Błąd zapisu diagramu uszkodzeń'));
    }
  };

  const load = async () => {
    try {
      setLoading(true);
      const [dRes, bRes, pRes] = await Promise.all([
        bApi.get(`/vehicles/${id}`),
        bApi.get('/barrels'),
        bApi.get('/parts')
      ]);
      const data = dRes.data;
      setDetail(data);
      setBarrels(bRes.data || []);
      setPartsCatalog(pRes.data || []);
      setQuickMileage(String(data.mileage || 0));

      let parsedSpec = {};
      try {
        parsedSpec = data.service_spec_json
          ? (typeof data.service_spec_json === 'string' ? JSON.parse(data.service_spec_json) : data.service_spec_json)
          : {};
      } catch { parsedSpec = {}; }
      setSpecForm({
        oil_name: parsedSpec.oil_name || '',
        oil_liters: parsedSpec.oil_liters || '',
        oil_filter: parsedSpec.oil_filter || '',
        air_filter: parsedSpec.air_filter || '',
        fuel_filter: parsedSpec.fuel_filter || '',
        cabin_filter: parsedSpec.cabin_filter || '',
        hydraulic_filter: parsedSpec.hydraulic_filter || ''
      });
    } catch (e) {
      toast.error(errMsg(e, 'Nie udało się pobrać karty pojazdu'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [id]);

  // Statystyki obliczone
  const stats = useMemo(() => {
    if (!detail) return {};
    const history = detail.history || [];
    const totalRepairCost = history.reduce((acc, h) => acc + Number(h.cost || 0), 0);
    const openIssues = (detail.issues || []).filter((i) => i.status !== 'resolved');
    const dispenses = detail.barrel_dispenses || [];
    const totalOilLiters = dispenses.reduce((acc, d) => acc + Number(d.liters || 0), 0);

    const fuels = detail.fuels || [];
    const totalFuelLiters = fuels.reduce((acc, f) => acc + Number(f.liters || 0), 0);
    const totalFuelCost = fuels.reduce((acc, f) => acc + Number(f.total_cost || (Number(f.liters || 0) * Number(f.price_per_liter || 0))), 0);

    let avgConsumption = null;
    if (fuels.length >= 2) {
      const sortedF = [...fuels].filter((f) => Number(f.mileage) > 0).sort((a, b) => Number(a.mileage) - Number(b.mileage));
      if (sortedF.length >= 2) {
        const dist = Number(sortedF[sortedF.length - 1].mileage) - Number(sortedF[0].mileage);
        const lit = sortedF.slice(1).reduce((s, f) => s + Number(f.liters || 0), 0);
        if (dist > 0 && lit > 0) {
          avgConsumption = detail.meter_unit === 'mth' ? +(lit / dist).toFixed(2) : +((lit / dist) * 100).toFixed(2);
        }
      }
    }

    const oilInterval = Number(detail.oil_interval_km || (detail.meter_unit === 'mth' ? 250 : 15000));
    const oilSince = Math.max(0, Number(detail.mileage || 0) - Number(detail.last_oil_change_mileage || 0));
    const oilRemaining = oilInterval - oilSince;
    const oilPct = oilInterval > 0 ? Math.min(100, Math.round((oilSince / oilInterval) * 100)) : 0;

    return {
      totalRepairCost,
      openIssues,
      totalOilLiters,
      totalFuelLiters,
      totalFuelCost,
      avgConsumption,
      oilInterval,
      oilSince,
      oilRemaining,
      oilPct
    };
  }, [detail]);

  const filteredHistory = useMemo(() => {
    const list = detail?.history || [];
    const q = repairSearch.trim().toLowerCase();
    return list.filter((h) => {
      if (repairTypeFilter !== 'all' && h.event_type !== repairTypeFilter) return false;
      if (!q) return true;
      const itemText = (h.items || []).map((i) => `${i.name} ${i.catalog_number || ''}`).join(' ');
      return `${h.title || ''} ${h.description || ''} ${h.workshop_name || ''} ${h.performer || ''} ${itemText}`.toLowerCase().includes(q);
    });
  }, [detail?.history, repairSearch, repairTypeFilter]);

  const copyVin = () => {
    if (!detail?.vin) return;
    navigator.clipboard?.writeText(detail.vin);
    setCopiedVin(true);
    toast.success('Skopiowano numer VIN');
    setTimeout(() => setCopiedVin(false), 1800);
  };

  const saveQuickMileage = async () => {
    const val = Number(quickMileage);
    if (Number.isNaN(val) || val < 0) return;
    try {
      await bApi.put(`/vehicles/${detail.id}`, { mileage: val });
      toast.success(`Zaktualizowano licznik: ${fmtNum(val, 0)} ${detail.meter_unit}`);
      setEditingMileage(false);
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const openEditVehicle = () => {
    setVehicleForm({
      brand: detail.brand || '',
      model: detail.model || '',
      plate_number: detail.plate_number || '',
      vin: detail.vin || '',
      production_year: detail.production_year || '',
      mileage: detail.mileage || 0,
      last_oil_change_mileage: detail.last_oil_change_mileage || 0,
      oil_interval_km: detail.oil_interval_km || 15000,
      meter_unit: detail.meter_unit || 'km',
      vehicle_type: detail.vehicle_type || 'car',
      tire_type: detail.tire_type || 'summer',
      fuel_kind: detail.fuel_kind || 'ON',
      status: detail.status || 'active',
      next_inspection_date: detail.next_inspection_date || '',
      insurance_expiry: detail.insurance_expiry || '',
      udt_expiry: detail.udt_expiry || '',
      owner_name: detail.owner_name || '',
      owner_phone: detail.owner_phone || '',
      owner_email: detail.owner_email || '',
      current_site: detail.current_site || 'Baza Gliwice',
      notes: detail.notes || ''
    });
    setEditModal(true);
  };

  const handleSaveVehicle = async (e) => {
    e.preventDefault();
    try {
      await bApi.put(`/vehicles/${detail.id}`, vehicleForm);
      toast.success('Zapisano dane pojazdu');
      setEditModal(false);
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const saveSpec = async () => {
    setSavingSpec(true);
    try {
      await bApi.put(`/vehicles/${detail.id}`, { service_spec_json: JSON.stringify(specForm) });
      toast.success('Zapisano kartę filtrów i olejów');
      load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSavingSpec(false);
    }
  };

  const openNewService = (oilPreset = false) => {
    const items = [];
    if (oilPreset) {
      if (specForm.oil_name) {
        const matchedBarrel = barrels.find((b) =>
          `${b.name} ${b.viscosity || ''}`.toLowerCase().includes(specForm.oil_name.toLowerCase().slice(0, 6))
        );
        items.push({
          item_type: 'fluid',
          name: specForm.oil_name,
          catalog_number: '',
          quantity: Number(specForm.oil_liters || 6),
          unit: 'L',
          barrel_id: matchedBarrel ? String(matchedBarrel.id) : ''
        });
      }
      if (specForm.oil_filter) items.push({ item_type: 'filter', name: 'Filtr oleju', catalog_number: specForm.oil_filter, quantity: 1, unit: 'szt', barrel_id: '' });
      if (specForm.air_filter) items.push({ item_type: 'filter', name: 'Filtr powietrza', catalog_number: specForm.air_filter, quantity: 1, unit: 'szt', barrel_id: '' });
      if (specForm.fuel_filter) items.push({ item_type: 'filter', name: 'Filtr paliwa', catalog_number: specForm.fuel_filter, quantity: 1, unit: 'szt', barrel_id: '' });
      if (specForm.cabin_filter) items.push({ item_type: 'filter', name: 'Filtr kabinowy', catalog_number: specForm.cabin_filter, quantity: 1, unit: 'szt', barrel_id: '' });
      if (specForm.hydraulic_filter) items.push({ item_type: 'filter', name: 'Filtr hydrauliczny', catalog_number: specForm.hydraulic_filter, quantity: 1, unit: 'szt', barrel_id: '' });
    }
    setServiceForm({
      event_date: new Date().toISOString().slice(0, 10),
      event_type: oilPreset ? 'oil' : 'repair',
      title: oilPreset ? 'Serwis olejowo-filtrowy' : '',
      mileage: detail.mileage || '',
      cost: '',
      performer: '',
      workshop_name: 'Warsztat własny ETA',
      update_oil_mileage: oilPreset,
      description: '',
      items: items.length > 0 ? items : [{ item_type: 'part', name: '', catalog_number: '', quantity: 1, unit: 'szt', barrel_id: '' }]
    });
    setServiceModal(true);
  };

  const handleSaveService = async (e) => {
    e.preventDefault();
    try {
      const cleanItems = (serviceForm.items || [])
        .filter((it) => it.name && it.name.trim())
        .map((it) => ({
          ...it,
          quantity: Number(it.quantity || 1),
          barrel_id: it.barrel_id ? Number(it.barrel_id) : null
        }));
      await bApi.post(`/vehicles/${detail.id}/history`, {
        ...serviceForm,
        mileage: serviceForm.mileage ? Number(serviceForm.mileage) : null,
        cost: serviceForm.cost ? Number(serviceForm.cost) : 0,
        items: cleanItems
      });
      toast.success('Dodano wpis serwisowy');
      setServiceModal(false);
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleDeleteHistory = async (histId) => {
    if (!window.confirm('Usunąć ten wpis z historii napraw?')) return;
    try {
      await bApi.delete(`/history/${histId}`);
      toast.success('Usunięto wpis serwisowy');
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const handleAddIssue = async (e) => {
    e.preventDefault();
    try {
      await bApi.post('/vehicle-issues', { car_id: detail.id, ...issueForm });
      toast.success('Zgłoszono usterkę');
      setIssueModal(false);
      setIssueForm({ title: '', description: '', priority: 'normal' });
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleUpdateIssueStatus = async (issueId, status) => {
    try {
      await bApi.put(`/vehicle-issues/${issueId}`, { status });
      toast.success(status === 'resolved' ? 'Oznaczono usterkę jako naprawioną' : 'Zmieniono status usterki');
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const handleCreateReservation = async (e) => {
    e.preventDefault();
    try {
      await bApi.post('/reservations', { car_id: detail.id, ...reserveForm });
      toast.success('Utworzono rezerwację pojazdu');
      setReserveModal(false);
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleAddFuel = async (e) => {
    e.preventDefault();
    try {
      await bApi.post(`/vehicles/${detail.id}/fuel`, {
        ...fuelForm,
        mileage: Number(fuelForm.mileage || detail.mileage || 0),
        liters: Number(fuelForm.liters || 0),
        price_per_liter: Number(fuelForm.price_per_liter || 0)
      });
      toast.success('Zapisano tankowanie');
      setFuelForm({ fuel_date: new Date().toISOString().slice(0, 10), mileage: '', liters: '', price_per_liter: '', station: '', is_full_tank: true });
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleAddReminder = async (e) => {
    e.preventDefault();
    try {
      await bApi.post(`/vehicles/${detail.id}/reminders`, reminderForm);
      toast.success('Dodano przypomnienie');
      setReminderForm({ title: '', interval_km: 15000, interval_months: 12, target_date: '' });
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleDeleteReminder = async (remId) => {
    try {
      await bApi.delete(`/reminders/${remId}`);
      toast.success('Usunięto przypomnienie');
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const handleUploadPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('photo', file);
    try {
      await bApi.post(`/vehicles/${detail.id}/photos`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success('Dodano zdjęcie do karty pojazdu');
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-neutral-400 text-sm">
        Ładowanie pełnej karty pojazdu...
      </div>
    );
  }

  if (!detail) {
    return (
      <div className={`${cardCls} p-8 text-center space-y-3`}>
        <p className="text-neutral-500">Nie znaleziono pojazdu / maszyny.</p>
        <button onClick={() => navigate('/baza/fleet')} className={btnSecondary}>
          <ArrowLeft size={15} /> Wróć do floty
        </button>
      </div>
    );
  }

  const inspInfo = daysBadge(detail.inspection_days);
  const insInfo = daysBadge(detail.insurance_days);
  const udtInfo = daysBadge(detail.udt_days);
  const coverPhoto = detail.photos?.[0]?.photo_path;

  const TypeIcon = detail.vehicle_type === 'heavy_machinery' ? Construction : detail.vehicle_type === 'other' ? Caravan : Car;

  return (
    <div className="space-y-5 pb-10">
      {/* Pasek powrotu i breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-neutral-500">
          <button onClick={() => navigate('/baza/fleet')} className={`${btnSecondary} py-1.5 px-3`}>
            <ArrowLeft size={14} /> Wróć do floty
          </button>
          <span>/</span>
          <span className="font-semibold text-neutral-800 dark:text-neutral-200">
            {detail.brand} {detail.model} {detail.plate_number ? `(${detail.plate_number})` : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Link to={`/baza/map?focus=vehicle-${detail.id}`} className={btnSecondary}>
            <MapPin size={14} /> Pokaż na Mapie 2D
          </Link>
          <button onClick={() => window.print()} className={btnSecondary}>
            <Printer size={14} /> Drukuj kartę
          </button>
          {canFleetWrite && (
            <button onClick={openEditVehicle} className={btnSecondary}>
              <Edit3 size={14} /> Edytuj dane
            </button>
          )}
        </div>
      </div>

      {/* HERO BANNER POJAZDU */}
      <div className={`${cardCls} p-5 md:p-6 relative overflow-hidden`}>
        <div className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 relative">
          <div className="flex items-start gap-4">
            {/* Avatar / Zdjęcie pojazdu */}
            <div className="w-20 h-20 rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900 overflow-hidden flex items-center justify-center shrink-0 shadow-sm">
              {coverPhoto ? (
                <img src={`/api/baza/uploads/${coverPhoto}`} alt="" className="w-full h-full object-cover cursor-pointer" onClick={() => setLightboxPhoto(coverPhoto)} />
              ) : (
                <TypeIcon className="w-9 h-9 text-amber-500" />
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl md:text-3xl font-black text-neutral-900 dark:text-white tracking-tight">
                  {detail.brand} {detail.model}
                </h1>

                {/* Polska tablica rejestracyjna 1:1 */}
                {detail.plate_number && (
                  <PolishLicensePlate plate={detail.plate_number} size="lg" />
                )}

                <VehicleTypeBadge type={detail.vehicle_type} />

                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  detail.status === 'service'
                    ? 'bg-amber-500/15 text-amber-500'
                    : detail.status === 'inactive'
                      ? 'bg-neutral-500/15 text-neutral-400'
                      : 'bg-emerald-500/15 text-emerald-500'
                }`}>
                  {detail.status === 'service' ? 'W serwisie' : detail.status === 'inactive' ? 'Wycofany' : 'Sprawny / Aktywny'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
                {detail.vin && (
                  <button onClick={copyVin} className="inline-flex items-center gap-1 font-mono hover:text-amber-500 transition-colors" title="Kliknij aby skopiować VIN">
                    VIN: <strong className="text-neutral-700 dark:text-neutral-200">{detail.vin}</strong>
                    {copiedVin ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                  </button>
                )}
                {detail.production_year > 0 && <span>Rocznik: <strong>{detail.production_year}</strong></span>}
                {detail.fuel_kind && <span>Paliwo: <strong>{detail.fuel_kind}</strong></span>}
                <span className="inline-flex items-center gap-1">
                  <MapPin size={12} className="text-amber-500" />
                  <strong>{detail.current_site || 'Baza Gliwice'}</strong>
                </span>
                {detail.owner_name && (
                  <span className="inline-flex items-center gap-1">
                    <User size={12} className="text-indigo-400" />
                    Opiekun: <strong>{detail.owner_name}</strong>
                    {detail.owner_phone && <span className="text-neutral-400">({detail.owner_phone})</span>}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Szybkie akcje */}
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {canFleetWrite && (
              <>
                <button onClick={() => openNewService(false)} className={btnPrimary}>
                  <Wrench size={14} /> + Dodaj naprawę
                </button>
                <button onClick={() => openNewService(true)} className={btnSuccess}>
                  <Sparkles size={14} /> Serwis olejowy
                </button>
              </>
            )}
            {canReserve && (
              <>
                <button onClick={() => setReserveModal(true)} className={btnSecondary}>
                  <CalendarClock size={14} /> Zarezerwuj
                </button>
                <button onClick={() => setIssueModal(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-red-500/15 text-red-500 hover:bg-red-500/25 border border-red-500/30 transition-colors cursor-pointer">
                  <AlertOctagon size={14} /> Zgłoś usterkę
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* PASEK 5 KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {/* 1. Licznik */}
        <div className={`${cardCls} p-4 flex flex-col justify-between`}>
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-neutral-400">
            <span className="flex items-center gap-1.5"><Gauge size={14} className="text-indigo-400" /> Licznik ({detail.meter_unit})</span>
            {canFleetWrite && !editingMileage && (
              <button onClick={() => setEditingMileage(true)} className="text-amber-500 hover:underline text-[10px]">Zmień</button>
            )}
          </div>
          {editingMileage ? (
            <div className="flex items-center gap-1.5 mt-2">
              <input
                type="number"
                value={quickMileage}
                onChange={(e) => setQuickMileage(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && saveQuickMileage()}
                className={`${inputCls} py-1 text-sm font-mono font-bold`}
                autoFocus
              />
              <button onClick={saveQuickMileage} className="p-1.5 rounded-lg bg-emerald-500 text-white"><Check size={14} /></button>
              <button onClick={() => setEditingMileage(false)} className="p-1.5 rounded-lg bg-neutral-700 text-white text-xs">✕</button>
            </div>
          ) : (
            <div className="text-2xl font-black font-mono text-neutral-900 dark:text-white mt-2">
              {fmtNum(detail.mileage || 0, 0)} <span className="text-xs font-sans font-normal text-neutral-400">{detail.meter_unit}</span>
            </div>
          )}
          <div className="text-[11px] text-neutral-500 mt-1">
            Ostatnia zmiana oleju: {fmtNum(detail.last_oil_change_mileage || 0, 0)} {detail.meter_unit}
          </div>
        </div>

        {/* 2. Przegląd techniczny / UDT */}
        <div className={`${cardCls} p-4 flex flex-col justify-between`}>
          <div className="text-[11px] font-bold uppercase text-neutral-400 flex items-center gap-1.5">
            <ShieldCheck size={14} className="text-emerald-400" />
            {detail.vehicle_type === 'heavy_machinery' ? 'Przegląd UDT / SKP' : 'Przegląd techniczny'}
          </div>
          <div className="text-lg font-extrabold text-neutral-900 dark:text-white mt-1.5">
            {fmtD(detail.vehicle_type === 'heavy_machinery' ? (detail.udt_expiry || detail.next_inspection_date) : detail.next_inspection_date) || 'Brak daty'}
          </div>
          <div className="mt-1.5 space-y-1">
            <div className={`text-[11px] ${(detail.vehicle_type === 'heavy_machinery' && detail.udt_expiry ? udtInfo : inspInfo).cls}`}>
              {(detail.vehicle_type === 'heavy_machinery' && detail.udt_expiry ? udtInfo : inspInfo).text}
            </div>
            <div className="h-1.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
              <div className={`h-full ${(detail.vehicle_type === 'heavy_machinery' && detail.udt_expiry ? udtInfo : inspInfo).bar}`} style={{ width: `${(detail.vehicle_type === 'heavy_machinery' && detail.udt_expiry ? udtInfo : inspInfo).pct}%` }} />
            </div>
          </div>
        </div>

        {/* 3. Ubezpieczenie OC / AC */}
        <div className={`${cardCls} p-4 flex flex-col justify-between`}>
          <div className="text-[11px] font-bold uppercase text-neutral-400 flex items-center gap-1.5">
            <FileText size={14} className="text-blue-400" /> Ubezpieczenie OC / AC
          </div>
          <div className="text-lg font-extrabold text-neutral-900 dark:text-white mt-1.5">
            {fmtD(detail.insurance_expiry) || 'Brak daty'}
          </div>
          <div className="mt-1.5 space-y-1">
            <div className={`text-[11px] ${insInfo.cls}`}>{insInfo.text}</div>
            <div className="h-1.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
              <div className={`h-full ${insInfo.bar}`} style={{ width: `${insInfo.pct}%` }} />
            </div>
          </div>
        </div>

        {/* 4. Serwis olejowy */}
        <div className={`${cardCls} p-4 flex flex-col justify-between`}>
          <div className="text-[11px] font-bold uppercase text-neutral-400 flex items-center gap-1.5">
            <Droplets size={14} className="text-purple-400" /> Interwał olejowy
          </div>
          <div className="text-lg font-extrabold text-neutral-900 dark:text-white mt-1.5">
            {stats.oilRemaining < 0
              ? <span className="text-red-500">+{fmtNum(Math.abs(stats.oilRemaining), 0)} {detail.meter_unit} po terminie</span>
              : <>zostało {fmtNum(stats.oilRemaining, 0)} <span className="text-xs font-normal text-neutral-400">{detail.meter_unit}</span></>
            }
          </div>
          <div className="mt-1.5 space-y-1">
            <div className="text-[11px] text-neutral-500">
              Przejechane: {fmtNum(stats.oilSince, 0)} / {fmtNum(stats.oilInterval, 0)} {detail.meter_unit}
            </div>
            <div className="h-1.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
              <div
                className={`h-full ${stats.oilPct >= 100 ? 'bg-red-500' : stats.oilPct >= 85 ? 'bg-amber-500' : 'bg-purple-500'}`}
                style={{ width: `${stats.oilPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* 5. Koszty serwisu & Usterki */}
        <div className={`${cardCls} p-4 flex flex-col justify-between`}>
          <div className="text-[11px] font-bold uppercase text-neutral-400 flex items-center gap-1.5">
            <Wrench size={14} className="text-amber-400" /> Historia & Koszty
          </div>
          <div className="text-lg font-extrabold text-neutral-900 dark:text-white mt-1.5">
            {stats.totalRepairCost > 0 ? `${fmtNum(stats.totalRepairCost, 0)} zł` : `${detail.history?.length || 0} wpisów`}
          </div>
          <div className="flex items-center justify-between text-[11px] text-neutral-500 mt-1.5">
            <span>{detail.history?.length || 0} napraw • {fmtNum(stats.totalOilLiters, 1)} L oleju</span>
            {stats.openIssues?.length > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-red-500/15 text-red-500 font-bold">
                {stats.openIssues.length} ust.
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ZAKŁADKI STRONY POJAZDU */}
      <div className="flex flex-wrap gap-1.5 border-b border-neutral-200 dark:border-neutral-800 pb-2 print:hidden">
        {[
          { id: 'overview', label: 'Przegląd i Specyfikacja', icon: Car },
          { id: 'diagram', label: `Diagram uszkodzeń (${damageEntries.filter((e) => e.status !== 'resolved').length})`, icon: ShieldCheck },
          { id: 'repairs', label: `Historia Napraw (${detail.history?.length || 0})`, icon: Wrench },
          { id: 'oils', label: `Olej i Płyny (${detail.barrel_dispenses?.length || 0})`, icon: Droplets },
          { id: 'fuel', label: `Tankowania (${detail.fuels?.length || 0})`, icon: Fuel },
          { id: 'issues', label: `Usterki & Rezerwacje (${(detail.issues?.length || 0) + (detail.reservations?.length || 0)})`, icon: CalendarClock },
          { id: 'docs', label: `Przypomnienia & Zdjęcia (${(detail.reminders?.length || 0) + (detail.photos?.length || 0)})`, icon: Camera }
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                active
                  ? 'bg-amber-500 text-neutral-950 shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
            >
              <Icon size={14} /> {t.label}
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: PRZEGLĄD I SPECYFIKACJA ==================== */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Lewa kolumna: Specyfikacja olejów/filtrów + Dane szczegółowe */}
          <div className="lg:col-span-7 space-y-5">
            {/* Karta stałej specyfikacji filtrów i olejów */}
            <div className={`${cardCls} p-5 space-y-4`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-500" /> Karta Olejów i Filtrów (Stała specyfikacja)
                  </h2>
                  <p className="text-xs text-neutral-500">Zapisz raz numery filtrów i typ oleju — przycisk „Serwis olejowy” sam je podstawi.</p>
                </div>
                {canFleetWrite && (
                  <button onClick={saveSpec} disabled={savingSpec} className={btnPrimary}>
                    <Save size={14} /> {savingSpec ? 'Zapis...' : 'Zapisz kartę'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Olej silnikowy / hydrauliczny</label>
                  <input value={specForm.oil_name} onChange={(e) => setSpecForm({ ...specForm, oil_name: e.target.value })} placeholder="np. Castrol Edge 5W-30 LL" className={inputCls} disabled={!canFleetWrite} />
                </div>
                <div>
                  <label className={labelCls}>Ilość oleju przy wymianie (L)</label>
                  <input value={specForm.oil_liters} onChange={(e) => setSpecForm({ ...specForm, oil_liters: e.target.value })} placeholder="np. 7.5" className={inputCls} disabled={!canFleetWrite} />
                </div>
                <div>
                  <label className={labelCls}>Filtr oleju (kod katalogowy)</label>
                  <input value={specForm.oil_filter} onChange={(e) => setSpecForm({ ...specForm, oil_filter: e.target.value })} placeholder="np. Mann HU 7020 z / OX 388D" className={inputCls} disabled={!canFleetWrite} />
                </div>
                <div>
                  <label className={labelCls}>Filtr powietrza</label>
                  <input value={specForm.air_filter} onChange={(e) => setSpecForm({ ...specForm, air_filter: e.target.value })} placeholder="np. Filtron AP 139/5" className={inputCls} disabled={!canFleetWrite} />
                </div>
                <div>
                  <label className={labelCls}>Filtr paliwa</label>
                  <input value={specForm.fuel_filter} onChange={(e) => setSpecForm({ ...specForm, fuel_filter: e.target.value })} placeholder="np. Knecht KL 756" className={inputCls} disabled={!canFleetWrite} />
                </div>
                <div>
                  <label className={labelCls}>Filtr kabinowy</label>
                  <input value={specForm.cabin_filter} onChange={(e) => setSpecForm({ ...specForm, cabin_filter: e.target.value })} placeholder="np. Mann CUK 2939" className={inputCls} disabled={!canFleetWrite} />
                </div>
                {detail.vehicle_type === 'heavy_machinery' && (
                  <div className="sm:col-span-2">
                    <label className={labelCls}>Filtr hydrauliczny (koparki / maszyny)</label>
                    <input value={specForm.hydraulic_filter} onChange={(e) => setSpecForm({ ...specForm, hydraulic_filter: e.target.value })} placeholder="np. Donaldson P550388" className={inputCls} disabled={!canFleetWrite} />
                  </div>
                )}
              </div>
            </div>

            {/* Dane pojazdu i notatki */}
            <div className={`${cardCls} p-5 space-y-3`}>
              <h2 className="text-base font-extrabold text-neutral-900 dark:text-white">Dane techniczne i kontaktowe</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60">
                  <div className="text-neutral-400">Opony</div>
                  <div className="font-bold text-neutral-900 dark:text-white mt-0.5">
                    {detail.tire_type === 'winter' ? 'Zimowe ❄️' : detail.tire_type === 'all_season' ? 'Całoroczne' : 'Letnie ☀️'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60">
                  <div className="text-neutral-400">Paliwo / Zasilanie</div>
                  <div className="font-bold text-neutral-900 dark:text-white mt-0.5">{detail.fuel_kind || 'ON'}</div>
                </div>
                <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60">
                  <div className="text-neutral-400">Interwał wymiany oleju</div>
                  <div className="font-bold text-neutral-900 dark:text-white mt-0.5">{fmtNum(stats.oilInterval, 0)} {detail.meter_unit}</div>
                </div>
                <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60">
                  <div className="text-neutral-400">Opiekun</div>
                  <div className="font-bold text-neutral-900 dark:text-white mt-0.5">{detail.owner_name || '—'}</div>
                </div>
                <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60">
                  <div className="text-neutral-400">Telefon opiekuna</div>
                  <div className="font-bold text-neutral-900 dark:text-white mt-0.5">{detail.owner_phone || '—'}</div>
                </div>
                <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60">
                  <div className="text-neutral-400">Aktualna lokalizacja</div>
                  <div className="font-bold text-neutral-900 dark:text-white mt-0.5">{detail.current_site || 'Baza Gliwice'}</div>
                </div>
              </div>
              {detail.notes && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-neutral-700 dark:text-neutral-200 whitespace-pre-wrap">
                  <div className="text-[10px] font-bold uppercase text-amber-500 mb-1">Notatki</div>
                  {detail.notes}
                </div>
              )}
            </div>
          </div>

          {/* Prawa kolumna: Alerty, Otwarte usterki, Rezerwacje, Ostatnie naprawy */}
          <div className="lg:col-span-5 space-y-5">
            {/* Otwarte usterki */}
            <div className={`${cardCls} p-5 space-y-3`}>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
                  <AlertOctagon className="w-4 h-4 text-red-500" /> Otwarte usterki ({stats.openIssues?.length || 0})
                </h2>
                {canReserve && (
                  <button onClick={() => setIssueModal(true)} className="text-xs font-bold text-amber-500 hover:underline">+ Zgłoś</button>
                )}
              </div>
              {stats.openIssues?.length === 0 ? (
                <p className="text-xs text-emerald-500 flex items-center gap-1.5"><CheckCircle2 size={14} /> Brak zgłoszonych usterek — pojazd sprawny.</p>
              ) : (
                <div className="space-y-2">
                  {stats.openIssues.map((iss) => (
                    <div key={iss.id} className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-neutral-900 dark:text-white">{iss.title}</div>
                        {iss.description && <p className="text-[11px] text-neutral-500 dark:text-neutral-300 mt-0.5">{iss.description}</p>}
                        <div className="text-[10px] text-neutral-400 mt-1">Zgłosił: {iss.reported_by_name} • {fmtD(iss.created_at)}</div>
                      </div>
                      {canFleetWrite && (
                        <button
                          onClick={() => handleUpdateIssueStatus(iss.id, 'resolved')}
                          className="px-2 py-1 rounded-lg bg-emerald-500 text-white text-[10px] font-bold shrink-0 hover:bg-emerald-600"
                        >
                          Naprawione
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Ostatnie 4 wpisy napraw */}
            <div className={`${cardCls} p-5 space-y-3`}>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-amber-500" /> Ostatnie naprawy i serwisy
                </h2>
                <button onClick={() => setActiveTab('repairs')} className="text-xs font-bold text-amber-500 hover:underline">
                  Wszystkie ({detail.history?.length || 0}) →
                </button>
              </div>
              {(detail.history || []).length === 0 ? (
                <p className="text-xs text-neutral-500">Brak wpisów w historii napraw.</p>
              ) : (
                <div className="space-y-2.5">
                  {(detail.history || []).slice(0, 4).map((h) => (
                    <div key={h.id} className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200/60 dark:border-neutral-800">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-neutral-900 dark:text-white">{h.title || h.event_type}</span>
                        <span className="text-[11px] text-neutral-400 font-mono">{fmtD(h.event_date)}</span>
                      </div>
                      {h.items?.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {h.items.slice(0, 5).map((it) => (
                            <span key={it.id} className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[10px] font-semibold">
                              {it.quantity} {it.unit} {it.name}
                            </span>
                          ))}
                        </div>
                      )}
                      {h.description && <p className="text-[11px] text-neutral-500 mt-1 line-clamp-2">{h.description}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 1B: DIAGRAM USZKODZEŃ (CAR DIAGRAM) ==================== */}
      {activeTab === 'diagram' && (
        <InteractiveCarDiagram
          entries={damageEntries}
          canEdit={canFleetWrite || canReserve}
          onSaveEntries={handleSaveDamageEntries}
        />
      )}

      {/* ==================== TAB 2: HISTORIA NAPRAW (OŚ CZASU) ==================== */}
      {activeTab === 'repairs' && (
        <div className="space-y-4">
          <div className={`${cardCls} p-4 flex flex-wrap items-center justify-between gap-3`}>
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative min-w-[240px] flex-1 max-w-md">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  value={repairSearch}
                  onChange={(e) => setRepairSearch(e.target.value)}
                  placeholder="Szukaj części, oleju, opisu naprawy..."
                  className={`${inputCls} pl-9`}
                />
              </div>
              <select value={repairTypeFilter} onChange={(e) => setRepairTypeFilter(e.target.value)} className={`${inputCls} w-44`}>
                <option value="all">Wszystkie typy</option>
                <option value="repair">Naprawa</option>
                <option value="oil">Olej / Filtry</option>
                <option value="inspection">Przegląd</option>
                <option value="tires">Opony</option>
              </select>
            </div>
            {canFleetWrite && (
              <div className="flex items-center gap-2">
                <button onClick={() => openNewService(true)} className={btnSuccess}><Sparkles size={14} /> Serwis olejowy</button>
                <button onClick={() => openNewService(false)} className={btnPrimary}><Plus size={14} /> Dodaj wpis</button>
              </div>
            )}
          </div>

          {filteredHistory.length === 0 ? (
            <div className={`${cardCls} p-10 text-center text-neutral-500 text-sm`}>Brak wpisów serwisowych spełniających kryteria.</div>
          ) : (
            <div className="space-y-3">
              {filteredHistory.map((h) => (
                <div key={h.id} className={`${cardCls} p-4 md:p-5`}>
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-2.5 border-b border-neutral-100 dark:border-neutral-800">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 font-mono text-xs font-extrabold">
                        {fmtD(h.event_date)}
                      </span>
                      <h3 className="text-sm font-extrabold text-neutral-900 dark:text-white">
                        {h.title || (h.event_type === 'oil' ? 'Serwis olejowy' : 'Naprawa / Serwis')}
                      </h3>
                      {h.mileage > 0 && (
                        <span className="text-xs font-mono text-neutral-500">
                          • {fmtNum(h.mileage, 0)} {detail.meter_unit}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      {h.workshop_name && <span className="text-xs text-neutral-500">{h.workshop_name}</span>}
                      {Number(h.cost) > 0 && (
                        <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-500 font-bold text-xs">
                          {fmtNum(h.cost, 2)} zł
                        </span>
                      )}
                      {canFleetWrite && (
                        <button onClick={() => handleDeleteHistory(h.id)} className="text-neutral-400 hover:text-red-500 p-1" title="Usuń wpis">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Ustrukturyzowane części i płyny */}
                  {h.items && h.items.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {h.items.map((it) => (
                        <span
                          key={it.id}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                            it.item_type === 'fluid'
                              ? 'bg-purple-500/10 border-purple-500/30 text-purple-600 dark:text-purple-300'
                              : it.item_type === 'filter'
                                ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-600 dark:text-cyan-300'
                                : 'bg-neutral-100 dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200'
                          }`}
                        >
                          <span>{it.quantity} {it.unit}</span>
                          <span>{it.name}</span>
                          {it.catalog_number && <span className="font-mono text-[10px] opacity-75">[{it.catalog_number}]</span>}
                        </span>
                      ))}
                    </div>
                  )}

                  {h.description && (
                    <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-3 whitespace-pre-wrap leading-relaxed">
                      {h.description}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: OLEJ I PŁYNY Z BECZEK ==================== */}
      {activeTab === 'oils' && (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-extrabold text-neutral-900 dark:text-white">
                Historia nalań z beczek warsztatowych (łącznie: {fmtNum(stats.totalOilLiters, 1)} L)
              </h2>
              <p className="text-xs text-neutral-500">Każde pobranie oleju lub płynu przypisane do tego pojazdu.</p>
            </div>
            <Link to="/baza/barrels" className={btnPrimary}><Droplets size={14} /> Przejdź do Beczek</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-neutral-50 dark:bg-neutral-900/60 text-neutral-500 uppercase border-b border-neutral-200 dark:border-neutral-800">
                <tr>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Beczka / Płyn</th>
                  <th className="px-4 py-3">Ilość</th>
                  <th className="px-4 py-3">Licznik</th>
                  <th className="px-4 py-3">Uwagi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {(detail.barrel_dispenses || []).length === 0 ? (
                  <tr><td colSpan="5" className="px-4 py-8 text-center text-neutral-400">Brak zarejestrowanych nalań z beczek dla tego pojazdu.</td></tr>
                ) : (
                  detail.barrel_dispenses.map((d) => (
                    <tr key={d.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                      <td className="px-4 py-3 font-mono">{fmtD(d.dispense_date)}</td>
                      <td className="px-4 py-3 font-bold text-neutral-900 dark:text-white">
                        {d.barrel?.name || 'Beczka'} {d.barrel?.viscosity ? <span className="text-purple-400 ml-1">({d.barrel.viscosity})</span> : ''}
                      </td>
                      <td className="px-4 py-3 font-extrabold text-purple-500">{fmtNum(d.liters, 1)} L</td>
                      <td className="px-4 py-3 font-mono">{d.mileage ? `${fmtNum(d.mileage, 0)} ${detail.meter_unit}` : '—'}</td>
                      <td className="px-4 py-3 text-neutral-500">{d.notes || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: TANKOWANIA ==================== */}
      {activeTab === 'fuel' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {canFleetWrite && (
            <form onSubmit={handleAddFuel} className={`${cardCls} lg:col-span-4 p-5 space-y-3 h-fit`}>
              <h2 className="text-sm font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
                <Fuel className="w-4 h-4 text-amber-500" /> Dodaj tankowanie
              </h2>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className={labelCls}>Data</label>
                  <input type="date" value={fuelForm.fuel_date} onChange={(e) => setFuelForm({ ...fuelForm, fuel_date: e.target.value })} className={inputCls} required />
                </div>
                <div>
                  <label className={labelCls}>Licznik ({detail.meter_unit})</label>
                  <input type="number" value={fuelForm.mileage} onChange={(e) => setFuelForm({ ...fuelForm, mileage: e.target.value })} placeholder={String(detail.mileage || '')} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Litry (L)</label>
                  <input type="number" step="0.01" value={fuelForm.liters} onChange={(e) => setFuelForm({ ...fuelForm, liters: e.target.value })} className={inputCls} required />
                </div>
                <div>
                  <label className={labelCls}>Cena za litr (zł)</label>
                  <input type="number" step="0.01" value={fuelForm.price_per_liter} onChange={(e) => setFuelForm({ ...fuelForm, price_per_liter: e.target.value })} className={inputCls} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Stacja paliw</label>
                <input value={fuelForm.station} onChange={(e) => setFuelForm({ ...fuelForm, station: e.target.value })} placeholder="np. Orlen Gliwice" className={inputCls} />
              </div>
              <button type="submit" className={`${btnPrimary} w-full justify-center`}><Plus size={14} /> Zapisz tankowanie</button>
            </form>
          )}

          <div className={`${cardCls} ${canFleetWrite ? 'lg:col-span-8' : 'lg:col-span-12'} overflow-hidden`}>
            <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-extrabold text-neutral-900 dark:text-white">Dziennik tankowań ({detail.fuels?.length || 0})</div>
              <div className="flex items-center gap-4 text-xs">
                <span>Łącznie: <strong>{fmtNum(stats.totalFuelLiters, 1)} L</strong></span>
                {stats.totalFuelCost > 0 && <span>Koszt: <strong>{fmtNum(stats.totalFuelCost, 2)} zł</strong></span>}
                {stats.avgConsumption && (
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 font-bold">
                    Śr. {stats.avgConsumption} {detail.meter_unit === 'mth' ? 'L/mth' : 'L/100km'}
                  </span>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-neutral-50 dark:bg-neutral-900/60 text-neutral-500 uppercase border-b border-neutral-200 dark:border-neutral-800">
                  <tr>
                    <th className="px-4 py-3">Data</th>
                    <th className="px-4 py-3">Licznik</th>
                    <th className="px-4 py-3">Litry</th>
                    <th className="px-4 py-3">Cena / Koszt</th>
                    <th className="px-4 py-3">Stacja</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {(detail.fuels || []).length === 0 ? (
                    <tr><td colSpan="5" className="px-4 py-8 text-center text-neutral-400">Brak zapisanych tankowań.</td></tr>
                  ) : (
                    detail.fuels.map((f) => (
                      <tr key={f.id}>
                        <td className="px-4 py-3 font-mono">{fmtD(f.fuel_date)}</td>
                        <td className="px-4 py-3 font-mono">{f.mileage ? `${fmtNum(f.mileage, 0)} ${detail.meter_unit}` : '—'}</td>
                        <td className="px-4 py-3 font-bold">{fmtNum(f.liters, 2)} L</td>
                        <td className="px-4 py-3">{f.price_per_liter ? `${fmtNum(f.price_per_liter, 2)} zł/L` : '—'}</td>
                        <td className="px-4 py-3 text-neutral-500">{f.station || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 5: USTERKI I REZERWACJE ==================== */}
      {activeTab === 'issues' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className={`${cardCls} p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-neutral-900 dark:text-white">Zgłoszenia usterek ({detail.issues?.length || 0})</h2>
              {canReserve && <button onClick={() => setIssueModal(true)} className={btnSecondary}><Plus size={13} /> Zgłoś usterkę</button>}
            </div>
            {(detail.issues || []).length === 0 ? (
              <p className="text-xs text-neutral-500">Brak historii usterek.</p>
            ) : (
              <div className="space-y-2">
                {detail.issues.map((iss) => (
                  <div key={iss.id} className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200/60 dark:border-neutral-800 flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-neutral-900 dark:text-white">{iss.title}</div>
                      {iss.description && <p className="text-[11px] text-neutral-500 mt-0.5">{iss.description}</p>}
                      <div className="text-[10px] text-neutral-400 mt-1">{iss.reported_by_name} • {fmtD(iss.created_at)}</div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      iss.status === 'resolved' ? 'bg-emerald-500/15 text-emerald-500' : 'bg-red-500/15 text-red-500'
                    }`}>
                      {iss.status === 'resolved' ? 'Naprawiona' : 'Otwarta'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={`${cardCls} p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-neutral-900 dark:text-white">Rezerwacje pojazdu ({detail.reservations?.length || 0})</h2>
              {canReserve && <button onClick={() => setReserveModal(true)} className={btnPrimary}><CalendarClock size={13} /> Zarezerwuj</button>}
            </div>
            {(detail.reservations || []).length === 0 ? (
              <p className="text-xs text-neutral-500">Brak rezerwacji dla tego pojazdu.</p>
            ) : (
              <div className="space-y-2">
                {detail.reservations.map((rv) => (
                  <div key={rv.id} className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200/60 dark:border-neutral-800 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-neutral-900 dark:text-white">{rv.driver_name} • {rv.site || 'Wyjazd'}</div>
                      <div className="text-[11px] text-neutral-500">{fmtD(rv.start_date)} → {fmtD(rv.end_date)}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-400">{rv.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 6: PRZYPOMNIENIA I ZDJĘCIA ==================== */}
      {activeTab === 'docs' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Przypomnienia */}
          <div className={`${cardCls} p-5 space-y-4`}>
            <h2 className="text-sm font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-500" /> Przypomnienia cykliczne i terminowe
            </h2>
            {canFleetWrite && (
              <form onSubmit={handleAddReminder} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input value={reminderForm.title} onChange={(e) => setReminderForm({ ...reminderForm, title: e.target.value })} placeholder="np. Wymiana rozrządu, Gaśnica" className={`${inputCls} sm:col-span-2`} required />
                <input type="date" value={reminderForm.target_date} onChange={(e) => setReminderForm({ ...reminderForm, target_date: e.target.value })} className={inputCls} />
                <button type="submit" className={`${btnPrimary} sm:col-span-3 justify-center`}><Plus size={14} /> Dodaj przypomnienie</button>
              </form>
            )}
            <div className="space-y-2">
              {(detail.reminders || []).length === 0 ? (
                <p className="text-xs text-neutral-500">Brak przypomnień.</p>
              ) : (
                detail.reminders.map((r) => (
                  <div key={r.id} className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-neutral-900 dark:text-white">{r.title}</div>
                      <div className="text-[11px] text-neutral-500">{r.target_date ? `Termin: ${fmtD(r.target_date)}` : `Co ${r.interval_km} km / ${r.interval_months} mies.`}</div>
                    </div>
                    {canFleetWrite && (
                      <button onClick={() => handleDeleteReminder(r.id)} className="text-neutral-400 hover:text-red-500 p-1"><Trash2 size={14} /></button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Galeria zdjęć */}
          <div className={`${cardCls} p-5 space-y-4`}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
                <Camera className="w-4 h-4 text-amber-500" /> Zdjęcia i załączniki ({detail.photos?.length || 0})
              </h2>
              {canFleetWrite && (
                <label className={`${btnPrimary} cursor-pointer`}>
                  <Upload size={14} /> Dodaj zdjęcie
                  <input type="file" accept="image/*" onChange={handleUploadPhoto} className="hidden" />
                </label>
              )}
            </div>
            {(detail.photos || []).length === 0 ? (
              <p className="text-xs text-neutral-500">Brak zdjęć pojazdu.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {detail.photos.map((ph) => (
                  <img
                    key={ph.id}
                    src={`/api/baza/uploads/${ph.photo_path}`}
                    alt=""
                    onClick={() => setLightboxPhoto(ph.photo_path)}
                    className="w-full h-32 object-cover rounded-xl border border-neutral-200 dark:border-neutral-700 cursor-pointer hover:opacity-90 transition-opacity"
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== MODALE ==================== */}
      {/* Modal edycji danych pojazdu */}
      <BazaModal open={editModal} onClose={() => setEditModal(false)} title={`Edycja pojazdu: ${detail.brand} ${detail.model}`} maxWidth="max-w-3xl">
        <form onSubmit={handleSaveVehicle} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div><label className={labelCls}>Marka</label><input value={vehicleForm.brand || ''} onChange={(e) => setVehicleForm({ ...vehicleForm, brand: e.target.value })} className={inputCls} required /></div>
            <div><label className={labelCls}>Model</label><input value={vehicleForm.model || ''} onChange={(e) => setVehicleForm({ ...vehicleForm, model: e.target.value })} className={inputCls} required /></div>
            <div><label className={labelCls}>Nr rejestracyjny</label><input value={vehicleForm.plate_number || ''} onChange={(e) => setVehicleForm({ ...vehicleForm, plate_number: e.target.value })} className={inputCls} /></div>
            <div><label className={labelCls}>VIN</label><input value={vehicleForm.vin || ''} onChange={(e) => setVehicleForm({ ...vehicleForm, vin: e.target.value })} className={inputCls} /></div>
            <div><label className={labelCls}>Rocznik</label><input type="number" value={vehicleForm.production_year || ''} onChange={(e) => setVehicleForm({ ...vehicleForm, production_year: e.target.value })} className={inputCls} /></div>
            <div>
              <label className={labelCls}>Status</label>
              <select value={vehicleForm.status || 'active'} onChange={(e) => setVehicleForm({ ...vehicleForm, status: e.target.value })} className={inputCls}>
                <option value="active">Sprawny / Aktywny</option>
                <option value="service">W serwisie</option>
                <option value="inactive">Wycofany / Sprzedany</option>
              </select>
            </div>
            <div><label className={labelCls}>Przebieg / mth</label><input type="number" value={vehicleForm.mileage || 0} onChange={(e) => setVehicleForm({ ...vehicleForm, mileage: e.target.value })} className={inputCls} /></div>
            <div><label className={labelCls}>Ostatnia wymiana oleju</label><input type="number" value={vehicleForm.last_oil_change_mileage || 0} onChange={(e) => setVehicleForm({ ...vehicleForm, last_oil_change_mileage: e.target.value })} className={inputCls} /></div>
            <div><label className={labelCls}>Interwał olejowy</label><input type="number" value={vehicleForm.oil_interval_km || 15000} onChange={(e) => setVehicleForm({ ...vehicleForm, oil_interval_km: e.target.value })} className={inputCls} /></div>
            <div><label className={labelCls}>Przegląd techniczny (SKP)</label><input type="date" value={vehicleForm.next_inspection_date || ''} onChange={(e) => setVehicleForm({ ...vehicleForm, next_inspection_date: e.target.value })} className={inputCls} /></div>
            <div><label className={labelCls}>Ubezpieczenie OC / AC</label><input type="date" value={vehicleForm.insurance_expiry || ''} onChange={(e) => setVehicleForm({ ...vehicleForm, insurance_expiry: e.target.value })} className={inputCls} /></div>
            <div><label className={labelCls}>Przegląd UDT</label><input type="date" value={vehicleForm.udt_expiry || ''} onChange={(e) => setVehicleForm({ ...vehicleForm, udt_expiry: e.target.value })} className={inputCls} /></div>
            <div><label className={labelCls}>Opiekun / Kierowca</label><input value={vehicleForm.owner_name || ''} onChange={(e) => setVehicleForm({ ...vehicleForm, owner_name: e.target.value })} className={inputCls} /></div>
            <div><label className={labelCls}>Telefon opiekuna</label><input value={vehicleForm.owner_phone || ''} onChange={(e) => setVehicleForm({ ...vehicleForm, owner_phone: e.target.value })} className={inputCls} /></div>
            <div><label className={labelCls}>Aktualna budowa / miejsce</label><input value={vehicleForm.current_site || ''} onChange={(e) => setVehicleForm({ ...vehicleForm, current_site: e.target.value })} className={inputCls} /></div>
          </div>
          <div><label className={labelCls}>Notatki</label><textarea rows={3} value={vehicleForm.notes || ''} onChange={(e) => setVehicleForm({ ...vehicleForm, notes: e.target.value })} className={inputCls} /></div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditModal(false)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnPrimary}>Zapisz zmiany</button>
          </div>
        </form>
      </BazaModal>

      {/* Modal dodawania naprawy / serwisu olejowego */}
      <BazaModal open={serviceModal} onClose={() => setServiceModal(false)} title={`Nowy wpis serwisowy — ${detail.brand} ${detail.model}`} maxWidth="max-w-3xl">
        <form onSubmit={handleSaveService} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div><label className={labelCls}>Data</label><input type="date" value={serviceForm.event_date} onChange={(e) => setServiceForm({ ...serviceForm, event_date: e.target.value })} className={inputCls} required /></div>
            <div><label className={labelCls}>Licznik ({detail.meter_unit})</label><input type="number" value={serviceForm.mileage} onChange={(e) => setServiceForm({ ...serviceForm, mileage: e.target.value })} className={inputCls} /></div>
            <div><label className={labelCls}>Koszt (zł)</label><input type="number" step="0.01" value={serviceForm.cost} onChange={(e) => setServiceForm({ ...serviceForm, cost: e.target.value })} className={inputCls} /></div>
            <div className="sm:col-span-2"><label className={labelCls}>Tytuł naprawy / serwisu</label><input value={serviceForm.title} onChange={(e) => setServiceForm({ ...serviceForm, title: e.target.value })} placeholder="np. Wymiana oleju i filtrów / Klocki przód" className={inputCls} required /></div>
            <div><label className={labelCls}>Warsztat / Wykonawca</label><input value={serviceForm.workshop_name} onChange={(e) => setServiceForm({ ...serviceForm, workshop_name: e.target.value })} className={inputCls} /></div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input type="checkbox" checked={serviceForm.update_oil_mileage} onChange={(e) => setServiceForm({ ...serviceForm, update_oil_mileage: e.target.checked })} className="rounded accent-amber-500" />
            Zaktualizuj przebieg ostatniej wymiany oleju na podany wyżej
          </label>

          {/* Ustrukturyzowane pozycje (części z podpowiedziami z katalogu / płyny z beczki) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <label className={labelCls}>Wymienione części i płyny</label>
                <p className="text-[10px] text-neutral-400">Wybierz część z katalogu warsztatu lub wpisz dowolną nową nazwę.</p>
              </div>
              <button
                type="button"
                onClick={() => setServiceForm((p) => ({ ...p, items: [...p.items, { item_type: 'part', name: '', catalog_number: '', quantity: 1, unit: 'szt', barrel_id: '' }] }))}
                className="text-xs font-bold text-amber-500 hover:underline"
              >
                + Dodaj pozycję
              </button>
            </div>
            {serviceForm.items.map((it, idx) => {
              const qPart = (it.name || '').trim().toLowerCase();
              const partSuggestions = it.item_type !== 'fluid'
                ? partsCatalog
                    .filter((p) => !qPart || `${p.name} ${p.catalog_number || ''} ${p.compatible_cars || ''}`.toLowerCase().includes(qPart))
                    .slice(0, 8)
                : [];
              return (
                <div key={idx} className="grid grid-cols-12 gap-1.5 items-center relative">
                  <select
                    value={it.item_type}
                    onChange={(e) => setServiceForm((p) => ({ ...p, items: p.items.map((x, i) => i === idx ? { ...x, item_type: e.target.value, unit: e.target.value === 'fluid' ? 'L' : 'szt' } : x) }))}
                    className={`${inputCls} col-span-2 text-xs`}
                  >
                    <option value="part">Część</option>
                    <option value="filter">Filtr</option>
                    <option value="fluid">Olej/Płyn</option>
                  </select>

                  <div className="col-span-4 relative">
                    <input
                      value={it.name}
                      onFocus={() => setOpenPartSuggestIdx(idx)}
                      onBlur={() => setTimeout(() => setOpenPartSuggestIdx((cur) => (cur === idx ? null : cur)), 180)}
                      onChange={(e) => {
                        setOpenPartSuggestIdx(idx);
                        setServiceForm((p) => ({ ...p, items: p.items.map((x, i) => i === idx ? { ...x, name: e.target.value } : x) }));
                      }}
                      placeholder="Wybierz z listy lub wpisz nową..."
                      className={`${inputCls} text-xs`}
                      autoComplete="off"
                    />
                    {openPartSuggestIdx === idx && partSuggestions.length > 0 && (
                      <div className="absolute left-0 right-0 top-full mt-1 z-50 max-h-48 overflow-y-auto rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 shadow-2xl py-1">
                        {partSuggestions.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setServiceForm((prev) => ({
                                ...prev,
                                items: prev.items.map((x, i) => i === idx ? {
                                  ...x,
                                  name: p.name,
                                  catalog_number: p.catalog_number || x.catalog_number || '',
                                  inventory_item_id: p.id
                                } : x)
                              }));
                              setOpenPartSuggestIdx(null);
                            }}
                            className="w-full px-3 py-1.5 text-left hover:bg-amber-500/15 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-neutral-900 dark:text-white truncate">{p.name}</div>
                              {p.catalog_number && <div className="text-[10px] font-mono text-neutral-400">Nr: {p.catalog_number}</div>}
                            </div>
                            <span className="text-[10px] font-bold text-emerald-500 shrink-0">
                              stan: {fmtNum(p.quantity, 0)} {p.unit || 'szt'}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {it.item_type === 'fluid' ? (
                    <select
                      value={it.barrel_id || ''}
                      onChange={(e) => setServiceForm((p) => ({ ...p, items: p.items.map((x, i) => i === idx ? { ...x, barrel_id: e.target.value } : x) }))}
                      className={`${inputCls} col-span-3 text-xs`}
                    >
                      <option value="">Bez odjęcia z beczki</option>
                      {barrels.map((b) => <option key={b.id} value={b.id}>{b.name} ({fmtNum(b.quantity, 0)} L)</option>)}
                    </select>
                  ) : (
                    <input
                      value={it.catalog_number || ''}
                      onChange={(e) => setServiceForm((p) => ({ ...p, items: p.items.map((x, i) => i === idx ? { ...x, catalog_number: e.target.value } : x) }))}
                      placeholder="Nr katalogowy"
                      className={`${inputCls} col-span-3 text-xs`}
                    />
                  )}
                  <input
                    type="number" step="0.1"
                    value={it.quantity}
                    onChange={(e) => setServiceForm((p) => ({ ...p, items: p.items.map((x, i) => i === idx ? { ...x, quantity: e.target.value } : x) }))}
                    className={`${inputCls} col-span-2 text-xs`}
                  />
                  <button
                    type="button"
                    onClick={() => setServiceForm((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))}
                    className="col-span-1 text-red-500 hover:bg-red-500/10 p-1.5 rounded-lg flex justify-center"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>

          <div><label className={labelCls}>Dodatkowy opis</label><textarea rows={3} value={serviceForm.description} onChange={(e) => setServiceForm({ ...serviceForm, description: e.target.value })} className={inputCls} /></div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setServiceModal(false)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnPrimary}>Zapisz wpis serwisowy</button>
          </div>
        </form>
      </BazaModal>

      {/* Modal zgłoszenia usterki */}
      <BazaModal open={issueModal} onClose={() => setIssueModal(false)} title="Zgłoś usterkę pojazdu">
        <form onSubmit={handleAddIssue} className="space-y-3">
          <div><label className={labelCls}>Co się dzieje?</label><input value={issueForm.title} onChange={(e) => setIssueForm({ ...issueForm, title: e.target.value })} placeholder="np. Świeci check engine, stuka zawieszenie" className={inputCls} required /></div>
          <div>
            <label className={labelCls}>Priorytet</label>
            <select value={issueForm.priority} onChange={(e) => setIssueForm({ ...issueForm, priority: e.target.value })} className={inputCls}>
              <option value="low">Niski (przy okazji)</option>
              <option value="normal">Normalny</option>
              <option value="high">Pilny (nie jeździć)</option>
            </select>
          </div>
          <div><label className={labelCls}>Szczegóły</label><textarea rows={3} value={issueForm.description} onChange={(e) => setIssueForm({ ...issueForm, description: e.target.value })} className={inputCls} /></div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setIssueModal(false)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnPrimary}>Wyślij zgłoszenie</button>
          </div>
        </form>
      </BazaModal>

      {/* Modal rezerwacji pojazdu */}
      <BazaModal open={reserveModal} onClose={() => setReserveModal(false)} title={`Zarezerwuj: ${detail.brand} ${detail.model}`}>
        <form onSubmit={handleCreateReservation} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className={labelCls}>Kierowca / Operator</label><input value={reserveForm.driver_name} onChange={(e) => setReserveForm({ ...reserveForm, driver_name: e.target.value })} className={inputCls} required /></div>
            <div><label className={labelCls}>Budowa / Cel wyjazdu</label><input value={reserveForm.site} onChange={(e) => setReserveForm({ ...reserveForm, site: e.target.value })} placeholder="np. Rybnik ESZ-1" className={inputCls} required /></div>
            <div><label className={labelCls}>Od</label><input type="datetime-local" value={reserveForm.start_date} onChange={(e) => setReserveForm({ ...reserveForm, start_date: e.target.value })} className={inputCls} required /></div>
            <div><label className={labelCls}>Do</label><input type="datetime-local" value={reserveForm.end_date} onChange={(e) => setReserveForm({ ...reserveForm, end_date: e.target.value })} className={inputCls} required /></div>
          </div>
          <div><label className={labelCls}>Uwagi</label><input value={reserveForm.notes} onChange={(e) => setReserveForm({ ...reserveForm, notes: e.target.value })} className={inputCls} /></div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReserveModal(false)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnPrimary}>Zarezerwuj pojazd</button>
          </div>
        </form>
      </BazaModal>

      {/* Lightbox zdjęcia */}
      {lightboxPhoto && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4" onClick={() => setLightboxPhoto(null)}>
          <img src={`/api/baza/uploads/${lightboxPhoto}`} alt="" className="max-w-full max-h-[90vh] rounded-2xl shadow-2xl" />
        </div>
      )}
    </div>
  );
};

export default BazaVehicleDetailPage;
