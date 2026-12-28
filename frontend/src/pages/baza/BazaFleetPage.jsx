import React, { useEffect, useState, useMemo } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import {
  Car, Construction, Caravan, Plus, Search, Wrench, Fuel, Bell, Camera,
  CalendarClock, AlertTriangle, CheckCircle2, Trash2, Edit3, Droplets,
  Sparkles, MapPin, FileSpreadsheet, Upload
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  bApi, useBazaMeta, cardCls, inputCls, labelCls, btnPrimary, btnSecondary,
  btnSuccess, VehicleTypeBadge, PolishLicensePlate, BazaModal, fmtD, fmtNum, errMsg
} from '../../components/baza/bazaCommon';

const EMPTY_VEHICLE = {
  brand: '',
  model: '',
  plate_number: '',
  vin: '',
  production_year: '',
  mileage: 0,
  last_oil_change_mileage: 0,
  oil_interval_km: 15000,
  meter_unit: 'km',
  vehicle_type: 'car',
  tire_type: 'summer',
  fuel_kind: 'ON',
  status: 'active',
  next_inspection_date: '',
  insurance_expiry: '',
  udt_expiry: '',
  owner_name: '',
  owner_phone: '',
  owner_email: '',
  current_site: 'Baza Gliwice',
  notes: ''
};

const BazaFleetPage = () => {
  const { can, meta } = useBazaMeta();
  const canFleetWrite = can('fleet_write');
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Przekieruj stare linki ?vehicle=ID na pełną stronę /baza/fleet/:id
  useEffect(() => {
    const qv = searchParams.get('vehicle');
    if (qv) navigate(`/baza/fleet/${qv}`, { replace: true });
  }, [searchParams, navigate]);

  const [vehicles, setVehicles] = useState([]);
  const [barrels, setBarrels] = useState([]);
  const [partsCatalog, setPartsCatalog] = useState([]);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState(searchParams.get('tab') || 'all'); // 'all' | 'car' | 'heavy_machinery' | 'other'
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);

  // Wybrany pojazd (karta szczegółowa)
  const [selectedId, setSelectedId] = useState(searchParams.get('vehicle') ? Number(searchParams.get('vehicle')) : null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState('repairs'); // 'repairs' | 'spec' | 'fuel' | 'reminders' | 'photos'

  // Modale dodawania / edycji pojazdu oraz dodawania naprawy
  const [vehicleModal, setVehicleModal] = useState(false);
  const [vehicleForm, setVehicleForm] = useState(EMPTY_VEHICLE);
  const [editingVehicleId, setEditingVehicleId] = useState(null);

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

  const [specForm, setSpecForm] = useState({
    oil_name: '',
    oil_liters: '',
    oil_filter: '',
    air_filter: '',
    fuel_filter: '',
    cabin_filter: '',
    hydraulic_filter: ''
  });

  const loadList = async () => {
    try {
      setLoading(true);
      const [vRes, bRes, pRes] = await Promise.all([
        bApi.get('/vehicles'),
        bApi.get('/barrels'),
        bApi.get('/parts')
      ]);
      setVehicles(vRes.data || []);
      setBarrels(bRes.data || []);
      setPartsCatalog(pRes.data || []);
    } catch (e) {
      toast.error(errMsg(e, 'Błąd pobierania floty'));
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id) => {
    if (!id) {
      setDetail(null);
      return;
    }
    try {
      setDetailLoading(true);
      const res = await bApi.get(`/vehicles/${id}`);
      setDetail(res.data);
      const sp = res.data?.service_spec_json || {};
      setSpecForm({
        oil_name: sp.oil_name || '',
        oil_liters: sp.oil_liters || '',
        oil_filter: sp.oil_filter || '',
        air_filter: sp.air_filter || '',
        fuel_filter: sp.fuel_filter || '',
        cabin_filter: sp.cabin_filter || '',
        hydraulic_filter: sp.hydraulic_filter || ''
      });
    } catch (e) {
      toast.error(errMsg(e, 'Błąd wczytywania karty pojazdu'));
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    loadList();
  }, []);

  useEffect(() => {
    const vParam = searchParams.get('vehicle');
    if (vParam && Number(vParam) !== selectedId) {
      setSelectedId(Number(vParam));
    }
  }, [searchParams]);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId]);

  const counts = useMemo(() => {
    const base = vehicles.filter((v) => showInactive || v.status !== 'inactive');
    return {
      all: base.length,
      car: base.filter((v) => v.vehicle_type === 'car').length,
      heavy_machinery: base.filter((v) => v.vehicle_type === 'heavy_machinery' || v.vehicle_type === 'excavator').length,
      other: base.filter((v) => v.vehicle_type === 'other').length
    };
  }, [vehicles, showInactive]);

  const filtered = useMemo(() => {
    return vehicles.filter((v) => {
      if (!showInactive && v.status === 'inactive') return false;
      if (tab === 'car' && v.vehicle_type !== 'car') return false;
      if (tab === 'heavy_machinery' && v.vehicle_type !== 'heavy_machinery' && v.vehicle_type !== 'excavator') return false;
      if (tab === 'other' && v.vehicle_type !== 'other') return false;

      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        String(v.brand || '').toLowerCase().includes(q) ||
        String(v.model || '').toLowerCase().includes(q) ||
        String(v.plate_number || '').toLowerCase().includes(q) ||
        String(v.vin || '').toLowerCase().includes(q) ||
        String(v.owner_name || '').toLowerCase().includes(q) ||
        String(v.current_site || '').toLowerCase().includes(q)
      );
    });
  }, [vehicles, tab, search, showInactive]);

  const openNewVehicle = () => {
    const defaultType = tab === 'heavy_machinery' ? 'heavy_machinery' : (tab === 'other' ? 'other' : 'car');
    setEditingVehicleId(null);
    setVehicleForm({
      ...EMPTY_VEHICLE,
      vehicle_type: defaultType,
      meter_unit: defaultType === 'heavy_machinery' ? 'mth' : 'km',
      oil_interval_km: defaultType === 'heavy_machinery' ? 250 : (defaultType === 'other' ? 0 : 15000),
      fuel_kind: defaultType === 'other' ? 'Brak' : 'ON'
    });
    setVehicleModal(true);
  };

  const openEditVehicle = (v) => {
    setEditingVehicleId(v.id);
    setVehicleForm({
      brand: v.brand || '',
      model: v.model || '',
      plate_number: v.plate_number || '',
      vin: v.vin || '',
      production_year: v.production_year || '',
      mileage: v.mileage || 0,
      last_oil_change_mileage: v.last_oil_change_mileage || 0,
      oil_interval_km: v.oil_interval_km ?? 15000,
      meter_unit: v.meter_unit || 'km',
      vehicle_type: v.vehicle_type || 'car',
      tire_type: v.tire_type || 'summer',
      fuel_kind: v.fuel_kind || 'ON',
      status: v.status || 'active',
      next_inspection_date: v.next_inspection_date || '',
      insurance_expiry: v.insurance_expiry || '',
      udt_expiry: v.udt_expiry || '',
      owner_name: v.owner_name || '',
      owner_phone: v.owner_phone || '',
      owner_email: v.owner_email || '',
      current_site: v.current_site || 'Baza Gliwice',
      notes: v.notes || ''
    });
    setVehicleModal(true);
  };

  const handleSaveVehicle = async (e) => {
    e.preventDefault();
    try {
      if (editingVehicleId) {
        await bApi.put(`/vehicles/${editingVehicleId}`, vehicleForm);
        toast.success('Zaktualizowano kartę pojazdu / maszyny');
        if (selectedId === editingVehicleId) loadDetail(editingVehicleId);
      } else {
        const res = await bApi.post('/vehicles', vehicleForm);
        toast.success('Dodano nowy pojazd / maszynę');
        setSelectedId(res.data.id);
      }
      setVehicleModal(false);
      loadList();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleDeleteVehicle = async (v) => {
    if (!window.confirm(`Czy na pewno usunąć "${v.brand} ${v.model} (${v.plate_number || ''})" wraz z historią?`)) return;
    try {
      await bApi.delete(`/vehicles/${v.id}`);
      toast.success('Usunięto pojazd');
      if (selectedId === v.id) setSelectedId(null);
      loadList();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  // Otwarcie kreatora naprawy (z możliwością 1-klikowego wczytania zestawu olejowo-filtrowego z karty auta!)
  const openServiceCreator = (preloadKit = false) => {
    if (!detail) return;
    const sp = detail.service_spec_json || {};
    const preItems = [];

    if (preloadKit) {
      if (sp.oil_name || sp.oil_liters) {
        const matchingBarrel = barrels.find((b) =>
          sp.oil_name && (String(b.viscosity || '').toLowerCase().includes(String(sp.oil_name).toLowerCase().slice(0, 4)) ||
          String(b.name || '').toLowerCase().includes(String(sp.oil_name).toLowerCase().slice(0, 4)))
        );
        preItems.push({
          item_type: 'oil',
          name: matchingBarrel ? matchingBarrel.name : `Olej silnikowy ${sp.oil_name || ''}`.trim(),
          catalog_number: sp.oil_name || '',
          quantity: sp.oil_liters || (detail.meter_unit === 'mth' ? 4 : 5),
          unit: 'L',
          barrel_id: matchingBarrel ? matchingBarrel.id : '',
          inventory_id: ''
        });
      }
      if (sp.oil_filter) preItems.push({ item_type: 'filter', name: 'Filtr oleju', catalog_number: sp.oil_filter, quantity: 1, unit: 'szt', barrel_id: '', inventory_id: '' });
      if (sp.air_filter) preItems.push({ item_type: 'filter', name: 'Filtr powietrza', catalog_number: sp.air_filter, quantity: 1, unit: 'szt', barrel_id: '', inventory_id: '' });
      if (sp.fuel_filter) preItems.push({ item_type: 'filter', name: 'Filtr paliwa', catalog_number: sp.fuel_filter, quantity: 1, unit: 'szt', barrel_id: '', inventory_id: '' });
      if (sp.cabin_filter) preItems.push({ item_type: 'filter', name: 'Filtr kabinowy', catalog_number: sp.cabin_filter, quantity: 1, unit: 'szt', barrel_id: '', inventory_id: '' });
      if (sp.hydraulic_filter) preItems.push({ item_type: 'filter', name: 'Filtr hydrauliczny', catalog_number: sp.hydraulic_filter, quantity: 1, unit: 'szt', barrel_id: '', inventory_id: '' });
    }

    if (preItems.length === 0) {
      preItems.push({ item_type: 'part', name: '', catalog_number: '', quantity: 1, unit: 'szt', barrel_id: '', inventory_id: '' });
    }

    setServiceForm({
      event_date: new Date().toISOString().slice(0, 10),
      event_type: preloadKit ? 'oil_change' : 'repair',
      title: preloadKit ? 'Serwis olejowo-filtrowy' : '',
      mileage: detail.mileage || '',
      cost: '',
      performer: '',
      workshop_name: 'Warsztat ETA',
      update_oil_mileage: preloadKit,
      description: '',
      items: preItems
    });
    setServiceModal(true);
  };

  const addServiceRow = (itemType = 'part') => {
    setServiceForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          item_type: itemType,
          name: itemType === 'oil' ? 'Olej z beczki' : '',
          catalog_number: '',
          quantity: itemType === 'oil' ? 5 : 1,
          unit: itemType === 'oil' ? 'L' : 'szt',
          barrel_id: '',
          inventory_id: ''
        }
      ]
    }));
  };

  const updateServiceRow = (idx, patch) => {
    setServiceForm((prev) => ({
      ...prev,
      items: prev.items.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    }));
  };

  const handleSaveService = async (e) => {
    e.preventDefault();
    try {
      const cleanItems = serviceForm.items.filter((it) => String(it.name || '').trim() !== '');
      await bApi.post(`/vehicles/${detail.id}/history`, {
        ...serviceForm,
        items: cleanItems
      });
      toast.success('Zapisano raport naprawy (części i beczki zostały zaktualizowane)');
      setServiceModal(false);
      await loadDetail(detail.id);
      await loadList();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleDeleteHistory = async (histId) => {
    if (!window.confirm('Usunąć ten wpis z historii napraw?')) return;
    try {
      await bApi.delete(`/history/${histId}`);
      toast.success('Usunięto wpis serwisowy');
      loadDetail(detail.id);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleSaveSpec = async (e) => {
    e.preventDefault();
    try {
      await bApi.put(`/vehicles/${detail.id}`, { service_spec_json: specForm });
      toast.success('Zapisano Kartę Stałych Części i Oleju dla tego pojazdu');
      loadDetail(detail.id);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleAddFuel = async (e) => {
    e.preventDefault();
    try {
      await bApi.post(`/vehicles/${detail.id}/fuels`, fuelForm);
      toast.success('Dodano tankowanie');
      setFuelForm({ fuel_date: new Date().toISOString().slice(0, 10), mileage: '', liters: '', price_per_liter: '', station: '', is_full_tank: true });
      loadDetail(detail.id);
      loadList();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleAddReminder = async (e) => {
    e.preventDefault();
    try {
      await bApi.post(`/vehicles/${detail.id}/reminders`, reminderForm);
      toast.success('Dodano przypomnienie serwisowe');
      setReminderForm({ title: '', interval_km: detail.meter_unit === 'mth' ? 250 : 15000, interval_months: 12, target_date: '' });
      loadDetail(detail.id);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleUploadPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !detail) return;
    const fd = new FormData();
    fd.append('photo', file);
    fd.append('description', file.name);
    try {
      await bApi.post(`/vehicles/${detail.id}/photos`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      toast.success('Dodano zdjęcie dokumentacyjne');
      loadDetail(detail.id);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  return (
    <div className="space-y-5">
      {/* Nagłówek */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-900 dark:text-white">
            Flota: Samochody, Maszyny Ciężkie i Przyczepy
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Kliknij dowolny pojazd, koparkę lub przyczepę, aby otworzyć kartę przeglądów, dedykowanych filtrów, ustrukturyzowanych napraw i tankowań.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/baza/reservations?new=1" className={btnSecondary}>
            <CalendarClock size={15} /> Rezerwuj wyjazd
          </Link>
          {canFleetWrite && (
            <button onClick={openNewVehicle} className={btnPrimary}>
              <Plus size={15} /> Dodaj pojazd / maszynę / przyczepę
            </button>
          )}
        </div>
      </div>

      {/* Zakładki kategorii + Wyszukiwarka */}
      <div className={`${cardCls} p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3`}>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all', label: `Wszystkie (${counts.all})`, icon: FileSpreadsheet },
            { id: 'car', label: `Samochody (${counts.car})`, icon: Car },
            { id: 'heavy_machinery', label: `Maszyny ciężkie / Koparki (${counts.heavy_machinery})`, icon: Construction },
            { id: 'other', label: `Inne / Przyczepy (${counts.other})`, icon: Caravan }
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => { setTab(t.id); setSearchParams({ tab: t.id }); }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                    : 'bg-neutral-50 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                }`}
              >
                <Icon size={14} /> {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[250px] flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Szukaj rejestracji, marki, opiekuna, VIN..."
              className={`${inputCls} pl-9`}
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="rounded border-neutral-300 text-amber-500 focus:ring-amber-500"
            />
            Pokaż wycofane / sprzedane
          </label>
        </div>
      </div>

      {/* Główna tabela floty */}
      <div className={`${cardCls} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-neutral-50 dark:bg-neutral-900/60 text-neutral-500 uppercase border-b border-neutral-200 dark:border-neutral-700">
              <tr>
                <th className="px-4 py-3.5">Pojazd / Maszyna</th>
                <th className="px-4 py-3.5">Rejestracja / Nr</th>
                <th className="px-4 py-3.5">Kategoria</th>
                <th className="px-4 py-3.5">Opiekun & Budowa</th>
                <th className="px-4 py-3.5">Licznik (km / mth)</th>
                <th className="px-4 py-3.5">Przegląd / OC / Olej</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Akcje</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
              {loading ? (
                <tr>
                  <td colSpan="8" className="px-4 py-12 text-center text-neutral-400">Wczytywanie floty i maszyn...</td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan="8" className="px-4 py-12 text-center text-neutral-400">Brak pozycji spełniających kryteria.</td>
                </tr>
              ) : (
                filtered.map((v) => {
                  const isSelected = selectedId === v.id;
                  return (
                    <tr
                      key={v.id}
                      onClick={() => navigate(`/baza/fleet/${v.id}`)}
                      className={`cursor-pointer transition-colors hover:bg-amber-50/50 dark:hover:bg-neutral-700/40 ${v.status === 'inactive' ? 'opacity-60' : ''}`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-extrabold text-neutral-900 dark:text-white text-sm">
                          {v.brand} {v.model}
                        </div>
                        <div className="text-[11px] text-neutral-400 font-mono">
                          {v.vin ? `VIN: ${v.vin}` : 'Brak nr VIN'}{v.production_year > 0 ? ` • ${v.production_year} r.` : ''}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <PolishLicensePlate plate={v.plate_number} size="sm" />
                      </td>

                      <td className="px-4 py-3">
                        <VehicleTypeBadge type={v.vehicle_type} />
                      </td>

                      <td className="px-4 py-3">
                        <div className="font-semibold text-neutral-800 dark:text-neutral-200">
                          {v.owner_name || <span className="text-neutral-400">Nieprzypisany</span>}
                        </div>
                        <div className="text-[11px] text-neutral-500 flex items-center gap-1 mt-0.5">
                          <MapPin size={11} className="text-amber-500" /> {v.current_site || 'Baza Gliwice'}
                        </div>
                      </td>

                      <td className="px-4 py-3 font-mono">
                        {v.mileage > 0 ? (
                          <span className="font-bold text-neutral-900 dark:text-white">
                            {fmtNum(v.mileage, 0)} <span className="text-neutral-400 font-sans">{v.meter_unit}</span>
                          </span>
                        ) : (
                          <span className="text-neutral-400">—</span>
                        )}
                        {v.repairs_count > 0 && (
                          <div className="text-[10px] text-neutral-400 font-sans">{v.repairs_count} wpisów serw.</div>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <div className="space-y-1">
                          {v.alerts && v.alerts.length > 0 ? (
                            v.alerts.slice(0, 2).map((al, idx) => (
                              <div
                                key={idx}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold mr-1 ${
                                  al.severity === 'overdue'
                                    ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                }`}
                              >
                                <AlertTriangle size={10} /> {al.label}
                              </div>
                            ))
                          ) : v.next_inspection_date ? (
                            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                              <CheckCircle2 size={12} /> SKP: {fmtD(v.next_inspection_date)}
                            </span>
                          ) : (
                            <span className="text-[11px] text-neutral-400">Brak alertów</span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        {v.current_reservation ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
                            Rezerwacja ({v.current_reservation.driver_name})
                          </span>
                        ) : v.status === 'service' ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700">W serwisie</span>
                        ) : v.status === 'inactive' ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-neutral-200 text-neutral-600">Wycofany</span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                            Sprawny / Aktywny
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right space-x-1" onClick={(e) => e.stopPropagation()}>
                        <Link
                          to={`/baza/map?focus=vehicle-${v.id}`}
                          className="inline-flex items-center justify-center p-1.5 rounded-lg text-neutral-400 hover:text-amber-600 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                          title="Pokaż na Mapie 2D Bazy"
                        >
                          <MapPin size={15} />
                        </Link>
                        {canFleetWrite && (
                          <>
                            <button
                              onClick={() => openEditVehicle(v)}
                              className="inline-flex items-center justify-center p-1.5 rounded-lg text-neutral-400 hover:text-blue-600 hover:bg-neutral-100 dark:hover:bg-neutral-700 cursor-pointer"
                              title="Edytuj dane pojazdu"
                            >
                              <Edit3 size={15} />
                            </button>
                            <button
                              onClick={() => handleDeleteVehicle(v)}
                              className="inline-flex items-center justify-center p-1.5 rounded-lg text-neutral-400 hover:text-red-600 hover:bg-neutral-100 dark:hover:bg-neutral-700 cursor-pointer"
                              title="Usuń pojazd"
                            >
                              <Trash2 size={15} />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Karta szczegółowa wybranego pojazdu / maszyny (Modal Dossier) */}
      <BazaModal
        open={Boolean(selectedId)}
        onClose={() => {
          setSelectedId(null);
          setDetail(null);
          setSearchParams({ tab });
        }}
        title={detail ? `${detail.brand} ${detail.model} ${detail.plate_number ? `[${detail.plate_number}]` : ''}` : 'Wczytywanie karty pojazdu...'}
        subtitle={detail ? `VIN / Nr seryjny: ${detail.vin || '—'} • Stan licznika: ${fmtNum(detail.mileage, 0)} ${detail.meter_unit} • Opiekun: ${detail.owner_name || '—'} • Lokalizacja: ${detail.current_site || 'Baza'}` : ''}
        maxWidth="max-w-5xl"
      >
        {detailLoading || !detail ? (
          <div className="py-16 text-center text-xs text-neutral-400">Ładowanie pełnej dokumentacji technicznej...</div>
        ) : (
          <div className="space-y-5">
            {/* Szybki pasek metryk pojazdu + akcje */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200/70 dark:border-neutral-700">
                <div className="text-[10px] font-bold uppercase text-neutral-400">Przegląd SKP</div>
                <div className="text-sm font-extrabold mt-0.5">{fmtD(detail.next_inspection_date)}</div>
              </div>
              <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200/70 dark:border-neutral-700">
                <div className="text-[10px] font-bold uppercase text-neutral-400">Polisa OC/AC {detail.udt_expiry ? '/ UDT' : ''}</div>
                <div className="text-sm font-extrabold mt-0.5">
                  {fmtD(detail.insurance_expiry)}{detail.udt_expiry ? ` • UDT: ${fmtD(detail.udt_expiry)}` : ''}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200/70 dark:border-neutral-700">
                <div className="text-[10px] font-bold uppercase text-neutral-400">Ostatnia wymiana oleju</div>
                <div className="text-sm font-extrabold mt-0.5">
                  {detail.last_oil_change_mileage > 0 ? `${fmtNum(detail.last_oil_change_mileage, 0)} ${detail.meter_unit}` : '—'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200/70 dark:border-neutral-700">
                <div className="text-[10px] font-bold uppercase text-neutral-400">Dedykowany olej</div>
                <div className="text-sm font-extrabold mt-0.5 truncate">
                  {detail.service_spec_json?.oil_name
                    ? `${detail.service_spec_json.oil_name}${detail.service_spec_json.oil_liters ? ` (${detail.service_spec_json.oil_liters} L)` : ''}`
                    : 'Nie zdefiniowano'}
                </div>
              </div>
            </div>

            {/* Pasek zakładek i przycisków kreatora serwisu */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-neutral-200 dark:border-neutral-700">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'repairs', label: `Historia napraw (${detail.history?.length || 0})`, icon: Wrench },
                  { id: 'spec', label: 'Stałe filtry i olej (Szablon)', icon: Sparkles },
                  { id: 'fuel', label: `Tankowania (${detail.fuels?.length || 0})`, icon: Fuel },
                  { id: 'reminders', label: `Przypomnienia (${detail.reminders?.length || 0})`, icon: Bell },
                  { id: 'photos', label: `Zdjęcia (${detail.photos?.length || 0})`, icon: Camera }
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDetailTab(t.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                        detailTab === t.id
                          ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900'
                          : 'bg-neutral-100 dark:bg-neutral-700/70 text-neutral-600 dark:text-neutral-300'
                      }`}
                    >
                      <Icon size={13} /> {t.label}
                    </button>
                  );
                })}
              </div>

              {canFleetWrite && (
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => openServiceCreator(true)} className={btnSuccess}>
                    <Droplets size={14} /> 1-Klik: Serwis olejowo-filtrowy
                  </button>
                  <button type="button" onClick={() => openServiceCreator(false)} className={btnPrimary}>
                    <Plus size={14} /> Dodaj naprawę
                  </button>
                </div>
              )}
            </div>

            {/* ZAKŁADKA 1: Ustrukturyzowana historia napraw */}
            {detailTab === 'repairs' && (
              <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-1">
                {(detail.history || []).length === 0 ? (
                  <div className="py-10 text-center text-xs text-neutral-400">Brak zarejestrowanych napraw i przeglądów.</div>
                ) : (
                  detail.history.map((h) => (
                    <div key={h.id} className="p-3.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200/80 dark:border-neutral-700 text-xs space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-sm text-neutral-900 dark:text-white">
                              {h.title || 'Serwis warsztatowy'}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              {fmtD(h.event_date)}
                            </span>
                            {h.mileage > 0 && (
                              <span className="font-mono text-[11px] font-semibold text-neutral-500">
                                {fmtNum(h.mileage, 0)} {detail.meter_unit}
                              </span>
                            )}
                          </div>
                          {(h.performer || h.workshop_name) && (
                            <div className="text-[11px] text-neutral-400 mt-0.5">
                              {h.workshop_name || ''}{h.performer ? ` • Wykonał: ${h.performer}` : ''}{Number(h.cost) > 0 ? ` • Koszt: ${fmtNum(h.cost)} zł` : ''}
                            </div>
                          )}
                        </div>
                        {canFleetWrite && (
                          <button
                            onClick={() => handleDeleteHistory(h.id)}
                            className="p-1 text-neutral-400 hover:text-red-500 cursor-pointer"
                            title="Usuń wpis"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>

                      {/* Ustrukturyzowana tabela użytych części i olejów zamiast surowego opisu */}
                      {h.items && h.items.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                          {h.items.map((it) => (
                            <div
                              key={it.id}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200/70 dark:border-neutral-700"
                            >
                              <div className="min-w-0 flex items-center gap-2">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${
                                  it.item_type === 'oil' ? 'bg-purple-500' : it.item_type === 'filter' ? 'bg-blue-500' : 'bg-emerald-500'
                                }`} />
                                <span className="font-semibold text-neutral-800 dark:text-neutral-200 truncate">{it.name}</span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {it.catalog_number && (
                                  <span className="px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-700 font-mono text-[10px] font-bold text-blue-700 dark:text-blue-300">
                                    {it.catalog_number}
                                  </span>
                                )}
                                <span className="font-bold text-neutral-600 dark:text-neutral-300">
                                  {fmtNum(it.quantity)} {it.unit}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <pre className="whitespace-pre-wrap font-sans text-neutral-600 dark:text-neutral-300 bg-white dark:bg-neutral-800 p-2.5 rounded-lg border border-neutral-200/60 dark:border-neutral-700">
                          {h.description}
                        </pre>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* ZAKŁADKA 2: Karta Stałych Części i Oleju Pojazdu */}
            {detailTab === 'spec' && (
              <form onSubmit={handleSaveSpec} className="space-y-4">
                <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs text-amber-900 dark:text-amber-200">
                  <b>Karta Dedykowanych Części Serwisowych:</b> Dane poniżej zostały automatycznie wyodrębnione z dotychczasowych napraw tego pojazdu. Zapisanie ich pozwala jednym kliknięciem („1-Klik: Serwis olejowo-filtrowy”) załadować komplet właściwych filtrów i ilość oleju przy kolejnej wymianie!
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={labelCls}>Zalecany olej silnikowy</label>
                    <input value={specForm.oil_name} onChange={(e) => setSpecForm({ ...specForm, oil_name: e.target.value })} placeholder="np. Castrol 5W30LL / Delvac 15W40" className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Pojemność układu (Litry)</label>
                    <input type="number" step="0.1" value={specForm.oil_liters} onChange={(e) => setSpecForm({ ...specForm, oil_liters: e.target.value })} placeholder="np. 6.5" className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Kod filtra oleju</label>
                    <input value={specForm.oil_filter} onChange={(e) => setSpecForm({ ...specForm, oil_filter: e.target.value })} placeholder="np. OE 688/3 / OP 557" className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Kod filtra powietrza</label>
                    <input value={specForm.air_filter} onChange={(e) => setSpecForm({ ...specForm, air_filter: e.target.value })} placeholder="np. AP 157/10" className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Kod filtra paliwa</label>
                    <input value={specForm.fuel_filter} onChange={(e) => setSpecForm({ ...specForm, fuel_filter: e.target.value })} placeholder="np. F 026 402 297" className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Kod filtra kabinowego / hydraulicznego</label>
                    <input value={specForm.cabin_filter || specForm.hydraulic_filter} onChange={(e) => setSpecForm({ ...specForm, cabin_filter: e.target.value })} placeholder="np. K 1311A / EY 1168H" className={inputCls} />
                  </div>
                </div>
                {canFleetWrite && (
                  <div className="flex justify-end">
                    <button type="submit" className={btnPrimary}>Zapisz szablon części pojazdu</button>
                  </div>
                )}
              </form>
            )}

            {/* ZAKŁADKA 3: Tankowania */}
            {detailTab === 'fuel' && (
              <div className="space-y-4">
                {canFleetWrite && (
                  <form onSubmit={handleAddFuel} className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700">
                    <input type="date" required value={fuelForm.fuel_date} onChange={(e) => setFuelForm({ ...fuelForm, fuel_date: e.target.value })} className={inputCls} />
                    <input type="number" required placeholder={`Licznik (${detail.meter_unit})`} value={fuelForm.mileage} onChange={(e) => setFuelForm({ ...fuelForm, mileage: e.target.value })} className={inputCls} />
                    <input type="number" step="0.01" required placeholder="Litry (L)" value={fuelForm.liters} onChange={(e) => setFuelForm({ ...fuelForm, liters: e.target.value })} className={inputCls} />
                    <input type="number" step="0.01" placeholder="Cena zł/L" value={fuelForm.price_per_liter} onChange={(e) => setFuelForm({ ...fuelForm, price_per_liter: e.target.value })} className={inputCls} />
                    <button type="submit" className={btnPrimary}><Plus size={14} /> Dodaj tankowanie</button>
                  </form>
                )}

                <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
                  {(detail.fuels || []).length === 0 ? (
                    <div className="py-8 text-center text-neutral-400">Brak zapisanych tankowań.</div>
                  ) : (
                    detail.fuels.map((f) => (
                      <div key={f.id} className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200/70 dark:border-neutral-700">
                        <div>
                          <span className="font-bold">{fmtD(f.fuel_date)}</span> • <span className="font-mono">{fmtNum(f.mileage, 0)} {detail.meter_unit}</span>
                          {f.station && <span className="text-neutral-400"> • {f.station}</span>}
                        </div>
                        <div className="font-extrabold text-emerald-600">
                          {fmtNum(f.liters)} L {Number(f.total_cost) > 0 ? `(${fmtNum(f.total_cost)} zł)` : ''}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* ZAKŁADKA 4: Przypomnienia */}
            {detailTab === 'reminders' && (
              <div className="space-y-4">
                {canFleetWrite && (
                  <form onSubmit={handleAddReminder} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700">
                    <input required placeholder="Tytuł (np. Rozrząd / Hydraulika)" value={reminderForm.title} onChange={(e) => setReminderForm({ ...reminderForm, title: e.target.value })} className={inputCls} />
                    <input type="number" placeholder={`Interwał (${detail.meter_unit})`} value={reminderForm.interval_km} onChange={(e) => setReminderForm({ ...reminderForm, interval_km: e.target.value })} className={inputCls} />
                    <input type="date" value={reminderForm.target_date} onChange={(e) => setReminderForm({ ...reminderForm, target_date: e.target.value })} className={inputCls} />
                    <button type="submit" className={btnPrimary}><Plus size={14} /> Dodaj przypomnienie</button>
                  </form>
                )}
                <div className="space-y-2 text-xs">
                  {(detail.reminders || []).map((r) => (
                    <div key={r.id} className="flex items-center justify-between p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200/70 dark:border-neutral-700">
                      <div>
                        <div className="font-bold">{r.title}</div>
                        <div className="text-neutral-500">
                          {r.interval_km > 0 ? `Co ${fmtNum(r.interval_km, 0)} ${detail.meter_unit}` : ''}{r.target_date ? ` • Termin: ${fmtD(r.target_date)}` : ''}
                        </div>
                      </div>
                      {canFleetWrite && (
                        <button
                          onClick={async () => { await bApi.delete(`/reminders/${r.id}`); loadDetail(detail.id); }}
                          className="text-neutral-400 hover:text-red-500 p-1 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ZAKŁADKA 5: Zdjęcia */}
            {detailTab === 'photos' && (
              <div className="space-y-4">
                {canFleetWrite && (
                  <label className={`${btnSecondary} w-fit`}>
                    <Upload size={14} /> Dodaj zdjęcie pojazdu / dokumentacji szkody
                    <input type="file" accept="image/*" onChange={handleUploadPhoto} className="hidden" />
                  </label>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {(detail.photos || []).map((p) => (
                    <div key={p.id} className="rounded-xl border border-neutral-200 dark:border-neutral-700 overflow-hidden bg-neutral-50 dark:bg-neutral-900 p-2 text-xs">
                      {p.file_path.startsWith('/api/baza') ? (
                        <img src={p.file_path} alt={p.description || 'Zdjęcie'} className="w-full h-28 object-cover rounded-lg mb-1.5" />
                      ) : (
                        <div className="w-full h-28 rounded-lg bg-neutral-200 dark:bg-neutral-800 flex items-center justify-center text-neutral-400 text-[11px] text-center p-2 mb-1.5">
                          Archiwalny plik: {p.file_path.split('/').pop()}
                        </div>
                      )}
                      <div className="truncate font-medium">{p.description || 'Zdjęcie'}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </BazaModal>

      {/* Modal: Kreator ustrukturyzowanego raportu naprawy */}
      <BazaModal
        open={serviceModal}
        onClose={() => setServiceModal(false)}
        title={`Nowy raport serwisowy — ${detail?.brand || ''} ${detail?.model || ''} (${detail?.plate_number || ''})`}
        subtitle="Dodaj użyte części po numerach katalogowych oraz wskaż beczkę z olejem/płynem — system sam zaktualizuje stan beczki i magazynu warsztatowego!"
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSaveService} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className={labelCls}>Data serwisu *</label>
              <input type="date" required value={serviceForm.event_date} onChange={(e) => setServiceForm({ ...serviceForm, event_date: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Rodzaj wpisu</label>
              <select value={serviceForm.event_type} onChange={(e) => setServiceForm({ ...serviceForm, event_type: e.target.value })} className={inputCls}>
                <option value="repair">Naprawa mechaniczna</option>
                <option value="oil_change">Wymiana oleju i filtrów</option>
                <option value="tire_change">Wymiana opon</option>
                <option value="inspection">Przegląd techniczny</option>
                <option value="accident">Szkoda / kolizja</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Stan licznika ({detail?.meter_unit || 'km'})</label>
              <input type="number" value={serviceForm.mileage} onChange={(e) => setServiceForm({ ...serviceForm, mileage: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Koszt zewnętrzny (zł)</label>
              <input type="number" step="0.01" value={serviceForm.cost} onChange={(e) => setServiceForm({ ...serviceForm, cost: e.target.value })} placeholder="0.00" className={inputCls} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Tytuł / Zakres prac</label>
              <input value={serviceForm.title} onChange={(e) => setServiceForm({ ...serviceForm, title: e.target.value })} placeholder="np. Wymiana oleju, filtrów i klocków przód" className={inputCls} />
            </div>
            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-700 dark:text-neutral-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={serviceForm.update_oil_mileage}
                  onChange={(e) => setServiceForm({ ...serviceForm, update_oil_mileage: e.target.checked })}
                  className="rounded border-neutral-300 text-amber-500"
                />
                Zaktualizuj stan licznika ostatniej wymiany oleju
              </label>
            </div>
          </div>

          {/* Lista pozycji części / olejów z beczek */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className={labelCls}>Użyte części, filtry oraz oleje z beczek</label>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => addServiceRow('part')} className={btnSecondary}>
                  <Plus size={12} /> Dodaj część / filtr
                </button>
                <button type="button" onClick={() => addServiceRow('oil')} className={btnSecondary}>
                  <Droplets size={12} /> Wlej z beczki
                </button>
              </div>
            </div>

            {serviceForm.items.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-700">
                <div className="col-span-3">
                  <select
                    value={row.item_type}
                    onChange={(e) => updateServiceRow(idx, { item_type: e.target.value, unit: e.target.value === 'oil' ? 'L' : 'szt' })}
                    className={inputCls}
                  >
                    <option value="part">Część zamienna</option>
                    <option value="filter">Filtr</option>
                    <option value="oil">Olej / Płyn (Beczka)</option>
                    <option value="tire">Opony</option>
                  </select>
                </div>

                {row.item_type === 'oil' ? (
                  <div className="col-span-5">
                    <select
                      value={row.barrel_id || ''}
                      onChange={(e) => {
                        const b = barrels.find((x) => String(x.id) === e.target.value);
                        updateServiceRow(idx, {
                          barrel_id: e.target.value,
                          name: b ? b.name : row.name,
                          catalog_number: b?.viscosity || row.catalog_number,
                          unit: 'L'
                        });
                      }}
                      className={inputCls}
                    >
                      <option value="">— Wybierz beczkę (opcjonalnie) —</option>
                      {barrels.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} (zostało: {fmtNum(b.quantity, 1)} L)
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <>
                    <div className="col-span-3">
                      <input
                        value={row.name}
                        onChange={(e) => updateServiceRow(idx, { name: e.target.value })}
                        placeholder="Nazwa (np. Filtr oleju)"
                        list="baza-parts-datalist"
                        className={inputCls}
                      />
                    </div>
                    <div className="col-span-2">
                      <input
                        value={row.catalog_number || ''}
                        onChange={(e) => {
                          const code = e.target.value;
                          const matched = partsCatalog.find((p) => String(p.catalog_number || '').toLowerCase() === code.trim().toLowerCase());
                          updateServiceRow(idx, {
                            catalog_number: code,
                            ...(matched ? { name: row.name || matched.name, inventory_id: matched.id } : {})
                          });
                        }}
                        placeholder="Nr kat. (OE 688/3)"
                        className={inputCls}
                      />
                    </div>
                  </>
                )}

                <div className="col-span-2">
                  <input
                    type="number"
                    step="0.1"
                    value={row.quantity}
                    onChange={(e) => updateServiceRow(idx, { quantity: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="col-span-1 text-xs font-bold text-neutral-500 text-center">
                  {row.unit}
                </div>
                <div className="col-span-1 text-right">
                  <button
                    type="button"
                    onClick={() => setServiceForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }))}
                    className="text-neutral-400 hover:text-red-500 p-1 cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}

            <datalist id="baza-parts-datalist">
              {partsCatalog.slice(0, 120).map((p) => (
                <option key={p.id} value={p.name}>{p.catalog_number}</option>
              ))}
            </datalist>
          </div>

          <div>
            <label className={labelCls}>Dodatkowe uwagi / opis ręczny (opcjonalnie)</label>
            <textarea
              rows={2}
              value={serviceForm.description}
              onChange={(e) => setServiceForm({ ...serviceForm, description: e.target.value })}
              placeholder="Dodatkowe notatki mechanika..."
              className={inputCls}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setServiceModal(false)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnPrimary}>Zapisz raport naprawy</button>
          </div>
        </form>
      </BazaModal>

      {/* Modal: Dodawanie / Edycja Pojazdu / Maszyny / Przyczepy */}
      <BazaModal
        open={vehicleModal}
        onClose={() => setVehicleModal(false)}
        title={editingVehicleId ? 'Edycja karty pojazdu / maszyny' : 'Dodaj nowy pojazd, maszynę ciężką lub przyczepę'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveVehicle} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Kategoria zasobu *</label>
              <select
                value={vehicleForm.vehicle_type}
                onChange={(e) => {
                  const vt = e.target.value;
                  setVehicleForm({
                    ...vehicleForm,
                    vehicle_type: vt,
                    meter_unit: vt === 'heavy_machinery' ? 'mth' : 'km',
                    oil_interval_km: vt === 'heavy_machinery' ? 250 : (vt === 'other' ? 0 : 15000)
                  });
                }}
                className={inputCls}
              >
                <option value="car">Samochód (osobowy / dostawczy / ciężarowy)</option>
                <option value="heavy_machinery">Maszyna ciężka (koparka / ładowarka)</option>
                <option value="other">Inne (przyczepa / sprężarka / osprzęt)</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Marka *</label>
              <input required value={vehicleForm.brand} onChange={(e) => setVehicleForm({ ...vehicleForm, brand: e.target.value })} placeholder="np. Volkswagen / Kubota / Wiola" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Model *</label>
              <input required value={vehicleForm.model} onChange={(e) => setVehicleForm({ ...vehicleForm, model: e.target.value })} placeholder="np. Crafter / KX030-4 / W2" className={inputCls} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Nr rejestracyjny / Nr boczny</label>
              <input value={vehicleForm.plate_number} onChange={(e) => setVehicleForm({ ...vehicleForm, plate_number: e.target.value })} placeholder="np. SG 1234X lub 4" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>VIN / Nr fabryczny</label>
              <input value={vehicleForm.vin} onChange={(e) => setVehicleForm({ ...vehicleForm, vin: e.target.value })} placeholder="Numer nadwozia / ramy" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Rok produkcji</label>
              <input type="number" value={vehicleForm.production_year} onChange={(e) => setVehicleForm({ ...vehicleForm, production_year: e.target.value })} placeholder="np. 2022" className={inputCls} />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className={labelCls}>Jednostka licznika</label>
              <select value={vehicleForm.meter_unit} onChange={(e) => setVehicleForm({ ...vehicleForm, meter_unit: e.target.value })} className={inputCls}>
                <option value="km">Kilometry (km)</option>
                <option value="mth">Motogodziny (mth)</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Aktualny licznik ({vehicleForm.meter_unit})</label>
              <input type="number" value={vehicleForm.mileage} onChange={(e) => setVehicleForm({ ...vehicleForm, mileage: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Ostatni olej ({vehicleForm.meter_unit})</label>
              <input type="number" value={vehicleForm.last_oil_change_mileage} onChange={(e) => setVehicleForm({ ...vehicleForm, last_oil_change_mileage: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Interwał oleju ({vehicleForm.meter_unit})</label>
              <input type="number" value={vehicleForm.oil_interval_km} onChange={(e) => setVehicleForm({ ...vehicleForm, oil_interval_km: e.target.value })} className={inputCls} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Termin przeglądu SKP</label>
              <input type="date" value={vehicleForm.next_inspection_date} onChange={(e) => setVehicleForm({ ...vehicleForm, next_inspection_date: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Ważność polisy OC/AC</label>
              <input type="date" value={vehicleForm.insurance_expiry} onChange={(e) => setVehicleForm({ ...vehicleForm, insurance_expiry: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Badanie UDT (maszyny)</label>
              <input type="date" value={vehicleForm.udt_expiry} onChange={(e) => setVehicleForm({ ...vehicleForm, udt_expiry: e.target.value })} className={inputCls} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Opiekun / Kierowca</label>
              <input value={vehicleForm.owner_name} onChange={(e) => setVehicleForm({ ...vehicleForm, owner_name: e.target.value })} placeholder="Imię i nazwisko" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Aktualna lokalizacja / budowa</label>
              <input
                list="baza-sites-list"
                value={vehicleForm.current_site}
                onChange={(e) => setVehicleForm({ ...vehicleForm, current_site: e.target.value })}
                placeholder="np. Baza Gliwice / Gierałtowice"
                className={inputCls}
              />
              <datalist id="baza-sites-list">
                {(meta?.known_sites || []).map((s) => <option key={s} value={s} />)}
              </datalist>
            </div>
            <div>
              <label className={labelCls}>Status</label>
              <select value={vehicleForm.status} onChange={(e) => setVehicleForm({ ...vehicleForm, status: e.target.value })} className={inputCls}>
                <option value="active">Sprawny / Aktywny</option>
                <option value="service">W naprawie / serwisie</option>
                <option value="inactive">Wycofany / Sprzedany / Złom</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setVehicleModal(false)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnPrimary}>Zapisz</button>
          </div>
        </form>
      </BazaModal>
    </div>
  );
};

export default BazaFleetPage;
