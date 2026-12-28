import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  MapPin,
  Filter,
  Navigation,
  Layers,
  ExternalLink,
  Compass,
  Map as MapIcon,
  Users,
  Package,
  ShoppingCart,
  X,
  Plus,
  Building2,
  Trash2,
  Check,
  Crosshair,
  Phone,
  Mail,
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Tooltip,
  GeoJSON,
  useMapEvents,
  useMap,
} from 'react-leaflet';
import api from '../api/axios';
import toast from 'react-hot-toast';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import polandVoivodeships from '../data/polandVoivodeships.json';
import {
  computeVoivodeshipStats,
  findVoivodeshipForPoint,
  formatVoivodeshipName,
} from '../utils/voivodeshipUtils';

// Ikona dla zamówień (niebieski marker Leaflet)
const orderIcon = new L.Icon({
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

// Ikona dla klientów (zielony pinezkowy marker SVG)
const clientIcon = L.divIcon({
  className: 'custom-client-marker',
  html: `<div style="position:relative;width:30px;height:38px;display:flex;align-items:center;justify-content:center;">
    <svg viewBox="0 0 24 32" width="30" height="38" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,0.35));">
      <path d="M12 0C5.373 0 0 5.373 0 12c0 8.5 12 20 12 20s12-11.5 12-20C24 5.373 18.627 0 12 0z" fill="#059669" stroke="#ffffff" stroke-width="1.5"/>
      <circle cx="12" cy="11" r="4.5" fill="#ffffff"/>
    </svg>
  </div>`,
  iconSize: [30, 38],
  iconAnchor: [15, 38],
  popupAnchor: [0, -34],
});

// Podświetlona ikona klienta (przy najechaniu / wyborze z listy)
const highlightedClientIcon = L.divIcon({
  className: 'custom-client-marker-highlighted',
  html: `<div style="position:relative;width:40px;height:50px;display:flex;align-items:center;justify-content:center;">
    <span style="position:absolute;bottom:0;left:50%;transform:translateX(-50%);width:26px;height:26px;border-radius:9999px;background:rgba(245,158,11,0.45);animation:ping 1.2s cubic-bezier(0,0,0.2,1) infinite;"></span>
    <svg viewBox="0 0 24 32" width="40" height="50" style="position:relative;filter:drop-shadow(0 4px 10px rgba(245,158,11,0.65));">
      <path d="M12 0C5.373 0 0 5.373 0 12c0 8.5 12 20 12 20s12-11.5 12-20C24 5.373 18.627 0 12 0z" fill="#f59e0b" stroke="#ffffff" stroke-width="2"/>
      <circle cx="12" cy="11" r="4.8" fill="#ffffff"/>
    </svg>
  </div>`,
  iconSize: [40, 50],
  iconAnchor: [20, 50],
  popupAnchor: [0, -46],
});

// Ikona tymczasowego znacznika w trakcie umieszczania
const pendingIcon = L.divIcon({
  className: 'custom-pending-marker',
  html: `<div style="position:relative;width:32px;height:40px;display:flex;align-items:center;justify-content:center;">
    <svg viewBox="0 0 24 32" width="32" height="40" style="filter:drop-shadow(0 3px 6px rgba(0,0,0,0.45));">
      <path d="M12 0C5.373 0 0 5.373 0 12c0 8.5 12 20 12 20s12-11.5 12-20C24 5.373 18.627 0 12 0z" fill="#f59e0b" stroke="#ffffff" stroke-width="1.8"/>
      <circle cx="12" cy="11" r="4.5" fill="#ffffff"/>
    </svg>
  </div>`,
  iconSize: [32, 40],
  iconAnchor: [16, 40],
  popupAnchor: [0, -36],
});

// Zestaw legend
const legends = {
  standard: [
    { label: 'Główne linie (Main)', color: '#ff0000' },
    { label: 'Regionalne (Branch)', color: '#ff9900' },
    { label: 'Lokalne/Bocznice (Spurs)', color: '#ffff00' },
    { label: 'Linie dużych prędkości', color: '#ff0000', dashed: true },
    { label: 'Zachowana linia historyczna', color: '#8b4513' },
    { label: 'W budowie', color: '#000000', dashed: true },
    { label: 'Nieużywane / Rozebrane', color: '#999999' },
    { label: 'Tramwaj / Metro', color: '#0000ff' },
  ],
  maxspeed: [
    { label: 'Brak informacji', color: '#999999' },
    { label: '1–10 km/h', color: '#0000ff' },
    { label: '21–30 km/h', color: '#0066ff' },
    { label: '41–50 km/h', color: '#00ccff' },
    { label: '61–70 km/h', color: '#00ffff' },
    { label: '81–90 km/h', color: '#00ffcc' },
    { label: '101–120 km/h', color: '#00ff00' },
    { label: '141–160 km/h', color: '#99ff00' },
    { label: '181–200 km/h', color: '#cccc00' },
    { label: '221–250 km/h', color: '#ff9900' },
    { label: '281–300 km/h', color: '#ff0000' },
    { label: '> 300 km/h', color: '#cc00cc' },
  ],
  signals: [
    { label: 'Brak informacji / Brak zabezp.', color: '#999999' },
    { label: 'ETCS', color: '#0000ff' },
    { label: 'PZB / LZB', color: '#ff9900' },
    { label: 'SHP (Polska)', color: '#00ff00' },
    { label: 'ATC / TVM', color: '#cc00cc' },
  ],
  electrification: [
    { label: 'Brak informacji', color: '#999999' },
    { label: 'Niezelektryfikowany', color: '#000000' },
    { label: '3 kV DC (Polska)', color: '#0000ff' },
    { label: '15 kV AC', color: '#00ff00' },
    { label: '25 kV AC', color: '#ff0000' },
    { label: 'Poniżej 1.5 kV DC', color: '#ff9900' },
  ],
  gauge: [
    { label: 'Brak informacji', color: '#999999' },
    { label: 'Normalny (1435 mm)', color: '#000000' },
    { label: 'Szeroki (1520 mm)', color: '#ff0000' },
    { label: 'Wąski (np. 1000, 750 mm)', color: '#00ff00' },
    { label: 'Podwójny / Wiele szerokości', color: '#0000ff' },
  ],
};

// Komponent obsługujący kliknięcie na mapie w trybie stawiania znacznika klienta
const MapClickHandler = ({ enabled, onPickLocation }) => {
  useMapEvents({
    click(e) {
      if (!enabled) return;
      const lat = Number(e.latlng.lat.toFixed(6));
      const lng = Number(e.latlng.lng.toFixed(6));
      onPickLocation({ lat, lng });
    },
  });
  return null;
};

// Komponent umożliwiający programowe przenoszenie widoku mapy (flyTo)
const MapFlyToController = ({ flyTarget, onDone }) => {
  const map = useMap();
  useEffect(() => {
    if (!flyTarget) return;
    map.flyTo([flyTarget.lat, flyTarget.lng], flyTarget.zoom || 12, {
      duration: 0.85,
    });
    if (onDone) onDone();
  }, [flyTarget, map, onDone]);
  return null;
};

const MapPage = () => {
  const [orders, setOrders] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [ormLayer, setOrmLayer] = useState('standard');

  // Warstwy widoczności
  const [showVoivodeships, setShowVoivodeships] = useState(true);
  const [showOrders, setShowOrders] = useState(true);
  const [showClients, setShowClients] = useState(true);

  // Wybrane województwo (panel statystyk)
  const [selectedVoivodeship, setSelectedVoivodeship] = useState(null);
  const [statsTab, setStatsTab] = useState('orders'); // 'orders' | 'products' | 'clients'

  // Tryb stawiania znacznika klienta
  const [placingClientMode, setPlacingClientMode] = useState(false);
  const [movingClientId, setMovingClientId] = useState(null);
  const [pickedCoords, setPickedCoords] = useState(null);
  const [assignModalTab, setAssignModalTab] = useState('existing'); // 'existing' | 'new'
  const [clientSearch, setClientSearch] = useState('');
  const [selectedClientId, setSelectedClientId] = useState('');
  const [savingClientPin, setSavingClientPin] = useState(false);
  const [newClientForm, setNewClientForm] = useState({
    name: '',
    company_name: '',
    city: '',
    address: '',
    phone: '',
    type: 'klient',
  });

  // Podświetlenie i przenoszenie do znacznika klienta
  const [highlightedClientId, setHighlightedClientId] = useState(null);
  const [flyTarget, setFlyTarget] = useState(null);
  const clientMarkerRefs = useRef({});

  const placingModeRef = useRef(placingClientMode);
  placingModeRef.current = placingClientMode;

  const navigate = useNavigate();
  const location = useLocation();

  const mapCenter = [52.0, 19.0]; // Środek Polski
  const mapZoom = 6;

  useEffect(() => {
    fetchMapData();
  }, []);

  // Obsługa nawigacji z innych stron (np. Klienci -> Pokaż na mapie / Ustaw na mapie)
  useEffect(() => {
    if (loading || clients.length === 0) return;
    const focusClientId = location.state?.focusClientId;
    const placeClientId = location.state?.placeClientId;

    if (focusClientId) {
      const target = clients.find((c) => Number(c.id) === Number(focusClientId));
      if (target && target.coordinate_x != null && target.coordinate_y != null) {
        setShowClients(true);
        setHighlightedClientId(target.id);
        setFlyTarget({
          lat: Number(target.coordinate_x),
          lng: Number(target.coordinate_y),
          zoom: 12,
          ts: Date.now(),
        });
        setTimeout(() => {
          const marker = clientMarkerRefs.current[target.id];
          if (marker) marker.openPopup();
        }, 450);
      }
      navigate(location.pathname, { replace: true, state: {} });
    } else if (placeClientId) {
      const target = clients.find((c) => Number(c.id) === Number(placeClientId));
      if (target) {
        setMovingClientId(target.id);
        setPlacingClientMode(true);
        toast(`Kliknij na mapie, aby ustawić lokalizację dla: ${target.name}`, {
          icon: '📍',
        });
      }
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [loading, clients, location.state, location.pathname, navigate]);

  const handleFocusClient = (client) => {
    if (client.coordinate_x == null || client.coordinate_y == null) {
      toast('Ten klient nie ma jeszcze postawionego znacznika na mapie', {
        icon: 'ℹ️',
      });
      return;
    }
    setShowClients(true);
    setHighlightedClientId(client.id);
    setFlyTarget({
      lat: Number(client.coordinate_x),
      lng: Number(client.coordinate_y),
      zoom: 12,
      ts: Date.now(),
    });
    setTimeout(() => {
      const marker = clientMarkerRefs.current[client.id];
      if (marker) marker.openPopup();
    }, 450);
  };

  const fetchMapData = async () => {
    setLoading(true);
    try {
      const [ordersRes, clientsRes] = await Promise.all([
        api.get('/orders'),
        api.get('/clients'),
      ]);
      const ordersWithCoords = (ordersRes.data || []).filter(
        (o) => o.coordinate_x != null && o.coordinate_y != null
      );
      setOrders(ordersWithCoords);
      setClients(clientsRes.data || []);
    } catch (error) {
      toast.error('Błąd pobierania danych dla mapy');
    } finally {
      setLoading(false);
    }
  };

  const handleNavigateToOrder = (orderId) => {
    navigate('/orders', { state: { openOrderId: orderId } });
  };

  const handleOpenGoogleMaps = (item, isRoute = false, e = null) => {
    if (e) e.stopPropagation();
    let query = '';
    if (item.coordinate_x != null && item.coordinate_y != null) {
      query = `${item.coordinate_x},${item.coordinate_y}`;
    } else if (item.address || item.city) {
      query = encodeURIComponent(`${item.address || ''} ${item.city || ''}`.trim());
    }
    if (!query) {
      toast.error('Brak współrzędnych lub adresu');
      return;
    }
    const url = isRoute
      ? `https://www.google.com/maps/dir/?api=1&destination=${query}`
      : `https://www.google.com/maps/search/?api=1&query=${query}`;
    window.open(url, '_blank');
  };

  const filteredOrders = useMemo(() => {
    const q = searchTerm.toLowerCase();
    return orders.filter((order) => {
      const matchesSearch =
        !q ||
        order.name?.toLowerCase().includes(q) ||
        order.order_number?.toLowerCase().includes(q) ||
        order.client?.name?.toLowerCase().includes(q) ||
        order.city?.toLowerCase().includes(q);
      const matchesStatus = statusFilter === '' || order.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [orders, searchTerm, statusFilter]);

  const pinnedClients = useMemo(() => {
    const q = searchTerm.toLowerCase();
    return clients.filter((c) => {
      if (c.coordinate_x == null || c.coordinate_y == null) return false;
      if (!q) return true;
      return (
        c.name?.toLowerCase().includes(q) ||
        c.company_name?.toLowerCase().includes(q) ||
        c.city?.toLowerCase().includes(q)
      );
    });
  }, [clients, searchTerm]);

  // Statystyki województw
  const voivodeshipStats = useMemo(
    () => computeVoivodeshipStats(polandVoivodeships, filteredOrders, clients),
    [filteredOrders, clients]
  );

  const selectedStats = selectedVoivodeship
    ? voivodeshipStats[selectedVoivodeship]
    : null;

  const pickedVoivodeshipName = useMemo(() => {
    if (!pickedCoords) return null;
    const feat = findVoivodeshipForPoint(
      pickedCoords.lat,
      pickedCoords.lng,
      polandVoivodeships
    );
    return feat ? formatVoivodeshipName(feat.properties.nazwa) : null;
  }, [pickedCoords]);

  const handlePickLocation = async (coords) => {
    // Jeśli przenosimy konkretnego klienta, zapisz od razu!
    if (movingClientId) {
      setSavingClientPin(true);
      try {
        const res = await api.put(`/clients/${movingClientId}`, {
          coordinate_x: coords.lat,
          coordinate_y: coords.lng,
        });
        setClients((prev) =>
          prev.map((c) =>
            c.id === movingClientId
              ? { ...c, coordinate_x: res.data.coordinate_x, coordinate_y: res.data.coordinate_y }
              : c
          )
        );
        toast.success('Przeniesiono znacznik klienta');
      } catch (err) {
        toast.error('Nie udało się przenieść znacznika klienta');
      } finally {
        setSavingClientPin(false);
        setMovingClientId(null);
        setPlacingClientMode(false);
      }
      return;
    }

    setPickedCoords(coords);
    setPlacingClientMode(false);
    setAssignModalTab('existing');
    setClientSearch('');
    setSelectedClientId('');
    setNewClientForm({
      name: '',
      company_name: '',
      city: '',
      address: '',
      phone: '',
      type: 'klient',
    });
  };

  const handleAssignExistingClient = async () => {
    if (!selectedClientId || !pickedCoords) {
      toast.error('Wybierz klienta z listy');
      return;
    }
    setSavingClientPin(true);
    try {
      const id = Number(selectedClientId);
      const res = await api.put(`/clients/${id}`, {
        coordinate_x: pickedCoords.lat,
        coordinate_y: pickedCoords.lng,
      });
      setClients((prev) =>
        prev.map((c) =>
          c.id === id
            ? { ...c, coordinate_x: res.data.coordinate_x, coordinate_y: res.data.coordinate_y }
            : c
        )
      );
      toast.success(`Przypisano znacznik do klienta: ${res.data.name}`);
      setPickedCoords(null);
      setShowClients(true);
    } catch (err) {
      toast.error('Nie udało się przypisać znacznika klienta');
    } finally {
      setSavingClientPin(false);
    }
  };

  const handleCreateAndPinClient = async (e) => {
    e.preventDefault();
    if (!newClientForm.name.trim() || !pickedCoords) {
      toast.error('Podaj nazwę klienta');
      return;
    }
    setSavingClientPin(true);
    try {
      const res = await api.post('/clients', {
        ...newClientForm,
        coordinate_x: pickedCoords.lat,
        coordinate_y: pickedCoords.lng,
      });
      setClients((prev) => [{ ...res.data, orderCount: 0 }, ...prev]);
      toast.success(`Dodano klienta "${res.data.name}" i postawiono znacznik`);
      setPickedCoords(null);
      setShowClients(true);
    } catch (err) {
      toast.error('Nie udało się dodać klienta');
    } finally {
      setSavingClientPin(false);
    }
  };

  const handleRemoveClientPin = async (client) => {
    try {
      await api.put(`/clients/${client.id}`, {
        coordinate_x: null,
        coordinate_y: null,
      });
      setClients((prev) =>
        prev.map((c) =>
          c.id === client.id ? { ...c, coordinate_x: null, coordinate_y: null } : c
        )
      );
      toast.success(`Usunięto znacznik klienta: ${client.name}`);
    } catch (err) {
      toast.error('Nie udało się usunąć znacznika');
    }
  };

  const startMovingClient = (client) => {
    setMovingClientId(client.id);
    setPlacingClientMode(true);
    toast(`Kliknij na mapie nową lokalizację dla: ${client.name}`, { icon: '📍' });
  };

  // Stylizacja poligonów województw
  const getVoivodeshipStyle = (feature) => {
    const key = feature.properties.nazwa;
    const st = voivodeshipStats[key];
    const isSelected = selectedVoivodeship === key;
    const activity = (st?.orderCount || 0) + (st?.pinnedClients?.length || 0);

    let fillOpacity = 0.06;
    if (activity >= 10) fillOpacity = 0.24;
    else if (activity >= 5) fillOpacity = 0.18;
    else if (activity >= 1) fillOpacity = 0.12;

    if (isSelected) {
      return {
        color: '#2563eb',
        weight: 3,
        fillColor: '#3b82f6',
        fillOpacity: 0.28,
      };
    }

    return {
      color: '#4f46e5',
      weight: 1.5,
      dashArray: '4 3',
      fillColor: activity > 0 ? '#6366f1' : '#94a3b8',
      fillOpacity,
    };
  };

  const onEachVoivodeship = (feature, layer) => {
    const key = feature.properties.nazwa;
    const st = voivodeshipStats[key];
    const displayName = formatVoivodeshipName(key);

    layer.bindTooltip(
      `<div style="font-size:12px;line-height:1.4;">
        <div style="font-weight:700;margin-bottom:2px;">Woj. ${displayName}</div>
        <div>Zamówienia: <b>${st?.orderCount ?? 0}</b> · Produkty: <b>${st?.productCount ?? 0}</b> · Klienci: <b>${st?.clientCount ?? 0}</b></div>
      </div>`,
      { sticky: true, direction: 'top', opacity: 0.95 }
    );

    layer.on({
      mouseover: (e) => {
        if (placingModeRef.current) return;
        const l = e.target;
        l.setStyle({
          weight: 2.8,
          color: '#2563eb',
          fillOpacity: 0.25,
        });
      },
      mouseout: (e) => {
        e.target.setStyle(getVoivodeshipStyle(feature));
      },
      click: (e) => {
        if (placingModeRef.current) {
          // Przekaż kliknięcie do obsługi stawiania znacznika
          return;
        }
        L.DomEvent.stopPropagation(e);
        setSelectedVoivodeship(key);
      },
    });
  };

  // Klucz wymuszający odświeżenie stylów i tooltipów GeoJSON po zmianie danych lub wyboru
  const geoJsonKey = useMemo(() => {
    const summary = Object.values(voivodeshipStats)
      .map((s) => `${s.orderCount}-${s.productCount}-${s.clientCount}`)
      .join('|');
    return `${selectedVoivodeship || 'none'}_${summary}`;
  }, [selectedVoivodeship, voivodeshipStats]);

  const filteredModalClients = useMemo(() => {
    const q = clientSearch.toLowerCase();
    return clients.filter((c) => {
      if (!q) return true;
      return (
        c.name?.toLowerCase().includes(q) ||
        c.company_name?.toLowerCase().includes(q) ||
        c.city?.toLowerCase().includes(q)
      );
    });
  }, [clients, clientSearch]);

  return (
    <div className="flex flex-col h-[calc(100vh-112px)] -m-6 relative">
      {/* Pływające panele sterujące (górne) */}
      <div className="absolute top-4 left-4 right-4 z-[400] flex flex-wrap items-center gap-2.5 pointer-events-none">
        {/* Wyszukiwarka */}
        <div className="bg-white dark:bg-neutral-900 p-1.5 rounded-xl shadow-lg border border-neutral-200 dark:border-neutral-700 flex flex-1 min-w-[200px] max-w-xs pointer-events-auto">
          <div className="relative flex-1">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
              size={16}
            />
            <input
              type="text"
              placeholder="Szukaj zamówienia lub klienta..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 bg-transparent border-none outline-none text-neutral-900 dark:text-neutral-100 text-sm"
            />
          </div>
        </div>

        {/* Filtr Statusu */}
        <div className="bg-white dark:bg-neutral-900 p-1.5 rounded-xl shadow-lg border border-neutral-200 dark:border-neutral-700 flex max-w-[185px] pointer-events-auto">
          <div className="relative flex-1 flex items-center">
            <Filter
              className="absolute left-2.5 text-neutral-400 pointer-events-none"
              size={16}
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 bg-transparent border-none outline-none text-neutral-900 dark:text-neutral-100 text-sm appearance-none cursor-pointer [&>option]:bg-white [&>option]:dark:bg-neutral-900 [&>option]:text-neutral-900 [&>option]:dark:text-neutral-100"
            >
              <option value="">Wszystkie statusy</option>
              <option value="Otwarty">Otwarty</option>
              <option value="Potwierdzony">Potwierdzony</option>
              <option value="W trakcie realizacji">W trakcie realizacji</option>
              <option value="Wyprodukowany">Wyprodukowany</option>
              <option value="Wysłano">Wysłano</option>
              <option value="Dostarczone">Dostarczone</option>
              <option value="Anulowany">Anulowany</option>
              <option value="Zakończony">Zakończony</option>
            </select>
          </div>
        </div>

        {/* Wybór warstwy OpenRailwayMap */}
        <div className="bg-white dark:bg-neutral-900 p-1.5 rounded-xl shadow-lg border border-neutral-200 dark:border-neutral-700 flex max-w-[215px] pointer-events-auto">
          <div className="relative flex-1 flex items-center">
            <Layers
              className="absolute left-2.5 text-neutral-400 pointer-events-none"
              size={16}
            />
            <select
              value={ormLayer}
              onChange={(e) => setOrmLayer(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 bg-transparent border-none outline-none text-neutral-900 dark:text-neutral-100 text-sm appearance-none cursor-pointer [&>option]:bg-white [&>option]:dark:bg-neutral-900 [&>option]:text-neutral-900 [&>option]:dark:text-neutral-100"
            >
              <option value="standard">Infrastruktura (Standard)</option>
              <option value="maxspeed">Maksymalne prędkości</option>
              <option value="signals">Sygnalizacja</option>
              <option value="electrification">Elektryfikacja</option>
              <option value="gauge">Szerokość torów (Gauge)</option>
            </select>
          </div>
        </div>

        {/* Przełączniki warstw */}
        <div className="bg-white dark:bg-neutral-900 p-1 rounded-xl shadow-lg border border-neutral-200 dark:border-neutral-700 flex items-center gap-1 pointer-events-auto">
          <button
            onClick={() => setShowVoivodeships((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              showVoivodeships
                ? 'bg-indigo-600 text-white'
                : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
            title="Pokaż/ukryj podział województw"
          >
            <MapIcon size={14} />
            Województwa
          </button>
          <button
            onClick={() => setShowOrders((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              showOrders
                ? 'bg-blue-600 text-white'
                : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
            title="Pokaż/ukryj znaczniki zamówień"
          >
            <MapPin size={14} />
            Zamówienia ({filteredOrders.length})
          </button>
          <button
            onClick={() => setShowClients((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              showClients
                ? 'bg-emerald-600 text-white'
                : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
            title="Pokaż/ukryj znaczniki klientów"
          >
            <Users size={14} />
            Klienci ({pinnedClients.length})
          </button>
        </div>

        {/* Przycisk stawiania znacznika klienta */}
        <button
          onClick={() => {
            if (placingClientMode) {
              setPlacingClientMode(false);
              setMovingClientId(null);
            } else {
              setMovingClientId(null);
              setPlacingClientMode(true);
            }
          }}
          className={`pointer-events-auto px-3.5 py-2 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer border ${
            placingClientMode
              ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-600 animate-pulse'
              : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700'
          }`}
        >
          {placingClientMode ? (
            <>
              <X size={15} />
              Anuluj stawianie znacznika
            </>
          ) : (
            <>
              <Plus size={15} />
              Postaw znacznik klienta
            </>
          )}
        </button>
      </div>

      {/* Baner informacyjny w trybie stawiania znacznika */}
      {placingClientMode && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-[450] bg-amber-500 text-white px-4 py-2 rounded-full shadow-xl text-xs font-semibold flex items-center gap-2 pointer-events-none">
          <Crosshair size={15} />
          {movingClientId
            ? 'Kliknij na mapie nową lokalizację dla wybranego klienta'
            : 'Kliknij w wybrane miejsce na mapie, aby postawić znacznik klienta'}
        </div>
      )}

      {/* Legenda OpenRailwayMap + znaczniki (Dolny lewy róg) */}
      <div className="absolute bottom-6 left-4 z-[400] bg-white dark:bg-neutral-900 p-4 rounded-xl shadow-lg border border-neutral-200 dark:border-neutral-700 pointer-events-auto w-64 text-sm max-h-[42vh] overflow-y-auto custom-scrollbar">
        <h3 className="font-bold text-neutral-800 dark:text-neutral-100 mb-2 border-b border-neutral-100 dark:border-neutral-800 pb-2">
          Legenda Mapy
        </h3>
        <div className="space-y-1.5 mb-3 pb-2.5 border-b border-neutral-100 dark:border-neutral-800 text-xs text-neutral-600 dark:text-neutral-300">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-blue-600 inline-block flex-shrink-0" />
            <span>Znacznik zamówienia</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-emerald-600 inline-block flex-shrink-0" />
            <span>Znacznik klienta</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-sm bg-indigo-500/30 border border-indigo-600 inline-block flex-shrink-0" />
            <span>Województwo (kliknij po statystyki)</span>
          </div>
        </div>
        <ul className="space-y-2 mt-2">
          {legends[ormLayer].map((item, index) => (
            <li
              key={index}
              className="flex items-center gap-2 text-neutral-600 dark:text-neutral-300 text-xs"
            >
              <span
                className="w-5 h-1.5 rounded-sm block flex-shrink-0"
                style={{
                  backgroundColor: item.color,
                  border: item.dashed ? `1px dashed ${item.color}` : 'none',
                  background: item.dashed ? 'transparent' : item.color,
                }}
              ></span>
              <span>{item.label}</span>
            </li>
          ))}
        </ul>
        <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-neutral-800 text-[10px] text-neutral-400 text-center">
          Dane: OpenRailwayMap / OSM
        </div>
      </div>

      {/* Panel statystyk wybranego województwa (prawa strona) */}
      {selectedStats && (
        <div className="absolute top-20 right-4 bottom-6 w-96 max-w-[calc(100vw-2rem)] z-[450] bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-700 flex flex-col overflow-hidden pointer-events-auto">
          {/* Nagłówek */}
          <div className="px-4 py-3.5 bg-gradient-to-r from-indigo-600 to-blue-600 text-white flex items-center justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-indigo-100 font-medium">
                Statystyki województwa
              </p>
              <h2 className="text-lg font-bold leading-tight">
                Woj. {selectedStats.displayName}
              </h2>
            </div>
            <button
              onClick={() => setSelectedVoivodeship(null)}
              className="p-1.5 rounded-lg hover:bg-white/20 transition-colors cursor-pointer"
              title="Zamknij panel"
            >
              <X size={18} />
            </button>
          </div>

          {/* Kafelki KPI */}
          <div className="grid grid-cols-3 gap-2 p-3 bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-700">
            <button
              onClick={() => setStatsTab('orders')}
              className={`p-2.5 rounded-xl text-left transition-all cursor-pointer border ${
                statsTab === 'orders'
                  ? 'bg-white dark:bg-neutral-900 border-blue-500 shadow-sm'
                  : 'bg-white/60 dark:bg-neutral-900/50 border-transparent hover:border-neutral-300 dark:hover:border-neutral-600'
              }`}
            >
              <div className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 mb-1">
                <ShoppingCart size={14} />
                <span className="text-[11px] font-semibold">Zamówienia</span>
              </div>
              <div className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
                {selectedStats.orderCount}
              </div>
            </button>

            <button
              onClick={() => setStatsTab('products')}
              className={`p-2.5 rounded-xl text-left transition-all cursor-pointer border ${
                statsTab === 'products'
                  ? 'bg-white dark:bg-neutral-900 border-indigo-500 shadow-sm'
                  : 'bg-white/60 dark:bg-neutral-900/50 border-transparent hover:border-neutral-300 dark:hover:border-neutral-600'
              }`}
            >
              <div className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 mb-1">
                <Package size={14} />
                <span className="text-[11px] font-semibold">Produkty</span>
              </div>
              <div className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
                {selectedStats.productCount}
              </div>
            </button>

            <button
              onClick={() => setStatsTab('clients')}
              className={`p-2.5 rounded-xl text-left transition-all cursor-pointer border ${
                statsTab === 'clients'
                  ? 'bg-white dark:bg-neutral-900 border-emerald-500 shadow-sm'
                  : 'bg-white/60 dark:bg-neutral-900/50 border-transparent hover:border-neutral-300 dark:hover:border-neutral-600'
              }`}
            >
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 mb-1">
                <Users size={14} />
                <span className="text-[11px] font-semibold">Klienci</span>
              </div>
              <div className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
                {selectedStats.clientCount}
              </div>
            </button>
          </div>

          {/* Zawartość zakładki */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3 custom-scrollbar">
            {statsTab === 'orders' && (
              <>
                {Object.keys(selectedStats.statusCounts).length > 0 && (
                  <div className="bg-neutral-50 dark:bg-neutral-800/50 p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700">
                    <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase mb-2">
                      Podział wg statusu
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(selectedStats.statusCounts).map(([st, count]) => (
                        <span
                          key={st}
                          className="text-xs px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-medium border border-blue-200 dark:border-blue-800"
                        >
                          {st}: <b>{count}</b>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {selectedStats.orders.length === 0 ? (
                  <p className="text-sm text-neutral-500 text-center py-8">
                    Brak zamówień ze współrzędnymi w tym województwie.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedStats.orders.map((order) => (
                      <div
                        key={order.id}
                        onClick={() => handleNavigateToOrder(order.id)}
                        className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:border-blue-400 dark:hover:border-blue-500 bg-white dark:bg-neutral-800/40 cursor-pointer transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-semibold text-sm text-neutral-900 dark:text-neutral-100 truncate">
                            {order.name}
                          </div>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 font-medium flex-shrink-0">
                            {order.status || 'Otwarty'}
                          </span>
                        </div>
                        <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 flex items-center justify-between">
                          <span>Nr: {order.order_number}</span>
                          <span>Produkty: {order.products?.length || 0}</span>
                        </div>
                        {order.client?.name && (
                          <div className="text-xs text-neutral-600 dark:text-neutral-300 mt-1 truncate">
                            Klient: {order.client.name}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {statsTab === 'products' && (
              <>
                {selectedStats.productCount === 0 ? (
                  <p className="text-sm text-neutral-500 text-center py-8">
                    Brak produktów przypisanych do zamówień w tym województwie.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {Object.entries(selectedStats.productBreakdown)
                      .sort((a, b) => b[1] - a[1])
                      .map(([prodName, count]) => (
                        <div
                          key={prodName}
                          className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800/40 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Package
                              size={15}
                              className="text-indigo-500 flex-shrink-0"
                            />
                            <span className="text-sm font-medium text-neutral-800 dark:text-neutral-100 truncate">
                              {prodName}
                            </span>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex-shrink-0">
                            {count} szt.
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </>
            )}

            {statsTab === 'clients' && (
              <>
                {selectedStats.clients.length === 0 ? (
                  <p className="text-sm text-neutral-500 text-center py-8">
                    Brak klientów w tym województwie.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedStats.clients.map((client) => {
                      const hasPin =
                        client.coordinate_x != null && client.coordinate_y != null;
                      const isHighlighted = highlightedClientId === client.id;
                      return (
                        <div
                          key={client.id}
                          onMouseEnter={() => hasPin && setHighlightedClientId(client.id)}
                          onMouseLeave={() =>
                            setHighlightedClientId((prev) =>
                              prev === client.id ? null : prev
                            )
                          }
                          onClick={() => handleFocusClient(client)}
                          className={`p-3 rounded-xl border transition-all ${
                            hasPin ? 'cursor-pointer' : 'cursor-default'
                          } ${
                            isHighlighted
                              ? 'border-amber-400 bg-amber-50/70 dark:bg-amber-900/20 shadow-sm'
                              : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800/40 hover:border-emerald-400 dark:hover:border-emerald-500'
                          }`}
                          title={
                            hasPin
                              ? 'Najedź, aby podświetlić na mapie · Kliknij, aby przejść do znacznika'
                              : 'Klient powiązany przez zamówienia (brak własnego znacznika)'
                          }
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                              {client.name}
                            </div>
                            {hasPin && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 font-semibold flex-shrink-0 flex items-center gap-1">
                                <MapPin size={10} />
                                Pokaż
                              </span>
                            )}
                          </div>
                          {client.company_name && (
                            <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                              {client.company_name}
                            </div>
                          )}
                          {(client.city || client.address) && (
                            <div className="text-xs text-neutral-600 dark:text-neutral-300 mt-1">
                              {[client.city, client.address].filter(Boolean).join(', ')}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal przypisywania znacznika klienta po kliknięciu na mapę */}
      {pickedCoords && (
        <div className="fixed inset-0 z-[1000] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-700 w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-emerald-600 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base flex items-center gap-2">
                  <MapPin size={18} />
                  Postaw znacznik klienta
                </h3>
                <p className="text-xs text-emerald-100 mt-0.5 font-mono">
                  {pickedCoords.lat}, {pickedCoords.lng}
                  {pickedVoivodeshipName ? ` · woj. ${pickedVoivodeshipName}` : ''}
                </p>
              </div>
              <button
                onClick={() => setPickedCoords(null)}
                className="p-1.5 rounded-lg hover:bg-white/20 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Zakładki: Istniejący / Nowy */}
            <div className="grid grid-cols-2 border-b border-neutral-200 dark:border-neutral-700">
              <button
                onClick={() => setAssignModalTab('existing')}
                className={`py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                  assignModalTab === 'existing'
                    ? 'text-emerald-600 border-b-2 border-emerald-600 bg-emerald-50/40 dark:bg-emerald-900/20'
                    : 'text-neutral-500 hover:text-neutral-700 dark:text-neutral-400'
                }`}
              >
                Przypisz do istniejącego
              </button>
              <button
                onClick={() => setAssignModalTab('new')}
                className={`py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                  assignModalTab === 'new'
                    ? 'text-emerald-600 border-b-2 border-emerald-600 bg-emerald-50/40 dark:bg-emerald-900/20'
                    : 'text-neutral-500 hover:text-neutral-700 dark:text-neutral-400'
                }`}
              >
                Utwórz nowego klienta
              </button>
            </div>

            {assignModalTab === 'existing' ? (
              <div className="p-5 space-y-4">
                <div className="relative">
                  <Search
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
                  />
                  <input
                    type="text"
                    placeholder="Filtruj klientów po nazwie, firmie, mieście..."
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
                  {filteredModalClients.length === 0 ? (
                    <p className="text-xs text-neutral-500 text-center py-6">
                      Nie znaleziono klientów
                    </p>
                  ) : (
                    filteredModalClients.map((client) => {
                      const isSelected = String(selectedClientId) === String(client.id);
                      const hasPin =
                        client.coordinate_x != null && client.coordinate_y != null;
                      return (
                        <button
                          key={client.id}
                          type="button"
                          onClick={() => setSelectedClientId(client.id)}
                          className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                            isSelected
                              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30'
                              : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                              {client.name}
                            </div>
                            <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                              {[client.company_name, client.city]
                                .filter(Boolean)
                                .join(' · ') || 'Brak dodatkowych danych'}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            {hasPin && (
                              <span
                                className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 font-medium"
                                title="Klient ma już znacznik — zostanie przeniesiony"
                              >
                                Przeniesie
                              </span>
                            )}
                            {isSelected && (
                              <Check size={16} className="text-emerald-600" />
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
                  <button
                    type="button"
                    onClick={() => setPickedCoords(null)}
                    className="px-4 py-2 text-xs font-semibold rounded-xl text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                  >
                    Anuluj
                  </button>
                  <button
                    type="button"
                    disabled={!selectedClientId || savingClientPin}
                    onClick={handleAssignExistingClient}
                    className="px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white cursor-pointer flex items-center gap-1.5"
                  >
                    <MapPin size={14} />
                    {savingClientPin ? 'Zapisywanie...' : 'Przypisz znacznik'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateAndPinClient} className="p-5 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    Nazwa klienta *
                  </label>
                  <input
                    type="text"
                    required
                    value={newClientForm.name}
                    onChange={(e) =>
                      setNewClientForm((f) => ({ ...f, name: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 outline-none focus:border-emerald-500"
                    placeholder="np. PKP PLK Zakład Linii Kolejowych"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      Firma
                    </label>
                    <input
                      type="text"
                      value={newClientForm.company_name}
                      onChange={(e) =>
                        setNewClientForm((f) => ({ ...f, company_name: e.target.value }))
                      }
                      className="w-full px-3 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      Typ
                    </label>
                    <select
                      value={newClientForm.type}
                      onChange={(e) =>
                        setNewClientForm((f) => ({ ...f, type: e.target.value }))
                      }
                      className="w-full px-3 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 outline-none focus:border-emerald-500"
                    >
                      <option value="klient">Klient</option>
                      <option value="odbiorca">Odbiorca</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      Miasto
                    </label>
                    <input
                      type="text"
                      value={newClientForm.city}
                      onChange={(e) =>
                        setNewClientForm((f) => ({ ...f, city: e.target.value }))
                      }
                      className="w-full px-3 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      Telefon
                    </label>
                    <input
                      type="text"
                      value={newClientForm.phone}
                      onChange={(e) =>
                        setNewClientForm((f) => ({ ...f, phone: e.target.value }))
                      }
                      className="w-full px-3 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    Adres
                  </label>
                  <input
                    type="text"
                    value={newClientForm.address}
                    onChange={(e) =>
                      setNewClientForm((f) => ({ ...f, address: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
                  <button
                    type="button"
                    onClick={() => setPickedCoords(null)}
                    className="px-4 py-2 text-xs font-semibold rounded-xl text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                  >
                    Anuluj
                  </button>
                  <button
                    type="submit"
                    disabled={savingClientPin}
                    className="px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white cursor-pointer flex items-center gap-1.5"
                  >
                    <Plus size={14} />
                    {savingClientPin ? 'Zapisywanie...' : 'Dodaj i postaw znacznik'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Mapa */}
      <div
        className={`flex-1 w-full bg-neutral-100 dark:bg-neutral-800 relative z-0 ${
          placingClientMode ? '[&_.leaflet-container]:cursor-crosshair' : ''
        }`}
      >
        <MapContainer
          center={mapCenter}
          zoom={mapZoom}
          style={{ height: '100%', width: '100%', zIndex: 1 }}
          scrollWheelZoom={true}
        >
          <MapClickHandler
            enabled={placingClientMode}
            onPickLocation={handlePickLocation}
          />
          <MapFlyToController flyTarget={flyTarget} />

          {/* Warstwa podkładowa (OSM) */}
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution="&copy; OpenStreetMap"
          />

          {/* Warstwa OpenRailwayMap zależna od wyboru */}
          <TileLayer
            key={ormLayer}
            url={`https://{s}.tiles.openrailwaymap.org/${ormLayer}/{z}/{x}/{y}.png`}
            attribution='&copy; <a href="https://www.OpenRailwayMap.org">OpenRailwayMap</a>'
          />

          {/* Warstwa województw Polski */}
          {showVoivodeships && (
            <GeoJSON
              key={geoJsonKey}
              data={polandVoivodeships}
              style={getVoivodeshipStyle}
              onEachFeature={onEachVoivodeship}
            />
          )}

          {/* Tymczasowy znacznik w trakcie przypisywania */}
          {pickedCoords && (
            <Marker
              position={[pickedCoords.lat, pickedCoords.lng]}
              icon={pendingIcon}
            />
          )}

          {/* Znaczniki zamówień */}
          {showOrders &&
            filteredOrders.map((order) => (
              <Marker
                key={`order-${order.id}`}
                position={[order.coordinate_x, order.coordinate_y]}
                icon={orderIcon}
              >
                <Tooltip direction="top" offset={[0, -34]} opacity={0.95}>
                  <div className="text-xs">
                    <div className="font-bold">{order.name}</div>
                    {order.client?.name && (
                      <div className="text-neutral-600">{order.client.name}</div>
                    )}
                  </div>
                </Tooltip>
                <Popup className="rounded-xl shadow-lg border-none">
                  <div className="p-1 min-w-[240px]">
                    <h3 className="font-bold text-base mb-1 text-neutral-900 border-b pb-2 flex items-center gap-1.5">
                      <MapPin size={16} className="text-primary-600 flex-shrink-0" />
                      <span className="truncate">{order.name}</span>
                    </h3>
                    <div className="text-xs text-neutral-600 mb-3 mt-2 space-y-1.5">
                      <p className="flex justify-between">
                        <span className="font-medium text-neutral-800">Nr:</span>{' '}
                        <span className="font-semibold text-neutral-900">
                          {order.order_number}
                        </span>
                      </p>
                      <p className="flex justify-between">
                        <span className="font-medium text-neutral-800">Klient:</span>{' '}
                        <span>{order.client?.name || 'Brak'}</span>
                      </p>
                      {(order.city || order.address) && (
                        <p className="flex justify-between gap-2">
                          <span className="font-medium text-neutral-800 flex-shrink-0">
                            Adres:
                          </span>
                          <span className="truncate text-right">
                            {[order.city, order.address].filter(Boolean).join(', ')}
                          </span>
                        </p>
                      )}
                      <p className="flex justify-between">
                        <span className="font-medium text-neutral-800">Produkty:</span>{' '}
                        <span className="font-semibold text-neutral-900">
                          {order.products?.length || 0}
                        </span>
                      </p>
                      <p className="flex justify-between">
                        <span className="font-medium text-neutral-800">
                          Współrzędne:
                        </span>{' '}
                        <span className="font-mono text-[11px]">
                          {order.coordinate_x}, {order.coordinate_y}
                        </span>
                      </p>
                      <p className="flex justify-between">
                        <span className="font-medium text-neutral-800">Status:</span>
                        <span className="bg-primary-50 text-primary-700 px-2 rounded-full text-[11px] font-medium py-0.5">
                          {order.status || 'Otwarty'}
                        </span>
                      </p>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-neutral-100">
                      <button
                        onClick={() => handleNavigateToOrder(order.id)}
                        className="w-full py-2 bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        <Navigation size={13} />
                        Zobacz szczegóły
                      </button>

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          onClick={(e) => handleOpenGoogleMaps(order, false, e)}
                          className="py-1.5 px-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-[11px] font-semibold rounded-lg transition-colors flex items-center justify-center gap-1 border border-neutral-200 cursor-pointer"
                          title="Otwórz punkt w Google Maps"
                        >
                          <ExternalLink
                            size={12}
                            className="text-primary-600 flex-shrink-0"
                          />
                          Google Maps
                        </button>
                        <button
                          onClick={(e) => handleOpenGoogleMaps(order, true, e)}
                          className="py-1.5 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold rounded-lg transition-colors flex items-center justify-center gap-1 border border-emerald-200 cursor-pointer"
                          title="Wyznacz trasę w Google Maps"
                        >
                          <Compass
                            size={12}
                            className="text-emerald-600 flex-shrink-0"
                          />
                          Trasa
                        </button>
                      </div>
                    </div>
                  </div>
                </Popup>
              </Marker>
            ))}

          {/* Znaczniki klientów */}
          {showClients &&
            pinnedClients.map((client) => {
              const isHighlighted = highlightedClientId === client.id;
              return (
                <Marker
                  key={`client-${client.id}`}
                  ref={(el) => {
                    if (el) clientMarkerRefs.current[client.id] = el;
                  }}
                  position={[client.coordinate_x, client.coordinate_y]}
                  icon={isHighlighted ? highlightedClientIcon : clientIcon}
                  zIndexOffset={isHighlighted ? 1000 : 100}
                  eventHandlers={{
                    mouseover: () => setHighlightedClientId(client.id),
                    mouseout: () =>
                      setHighlightedClientId((prev) =>
                        prev === client.id ? null : prev
                      ),
                  }}
                >
                  <Tooltip
                    direction="top"
                    offset={[0, isHighlighted ? -44 : -34]}
                    opacity={0.96}
                  >
                    <div className="text-xs">
                      <div className="font-bold text-neutral-900">
                        {client.company_name || client.name}
                      </div>
                      {client.company_name && client.name !== client.company_name && (
                        <div className="text-neutral-600">{client.name}</div>
                      )}
                      {client.city && (
                        <div className="text-[11px] text-neutral-500">
                          {client.city}
                        </div>
                      )}
                    </div>
                  </Tooltip>
                  <Popup className="rounded-xl shadow-lg border-none">
                  <div className="p-1 min-w-[240px]">
                    <h3 className="font-bold text-base mb-1 text-neutral-900 border-b pb-2 flex items-center gap-1.5">
                      <Building2
                        size={16}
                        className="text-emerald-600 flex-shrink-0"
                      />
                      <span className="truncate">{client.name}</span>
                    </h3>
                    <div className="text-xs text-neutral-600 mb-3 mt-2 space-y-1.5">
                      {client.company_name && (
                        <p className="flex justify-between gap-2">
                          <span className="font-medium text-neutral-800">Firma:</span>
                          <span className="truncate text-right">
                            {client.company_name}
                          </span>
                        </p>
                      )}
                      <p className="flex justify-between">
                        <span className="font-medium text-neutral-800">Typ:</span>
                        <span className="bg-emerald-50 text-emerald-700 px-2 rounded-full text-[11px] font-medium py-0.5 capitalize">
                          {client.type || 'klient'}
                        </span>
                      </p>
                      <p className="flex justify-between">
                        <span className="font-medium text-neutral-800">
                          Zamówienia:
                        </span>
                        <span className="font-semibold text-neutral-900">
                          {client.orderCount ?? 0}
                        </span>
                      </p>
                      {(client.city || client.address) && (
                        <p className="flex justify-between gap-2">
                          <span className="font-medium text-neutral-800 flex-shrink-0">
                            Adres:
                          </span>
                          <span className="truncate text-right">
                            {[client.city, client.address].filter(Boolean).join(', ')}
                          </span>
                        </p>
                      )}
                      {client.phone && (
                        <p className="flex justify-between items-center gap-2">
                          <span className="font-medium text-neutral-800 flex items-center gap-1">
                            <Phone size={11} /> Tel:
                          </span>
                          <span>{client.phone}</span>
                        </p>
                      )}
                      {client.email && (
                        <p className="flex justify-between items-center gap-2">
                          <span className="font-medium text-neutral-800 flex items-center gap-1">
                            <Mail size={11} /> Email:
                          </span>
                          <span className="truncate">{client.email}</span>
                        </p>
                      )}
                      <p className="flex justify-between">
                        <span className="font-medium text-neutral-800">
                          Współrzędne:
                        </span>
                        <span className="font-mono text-[11px]">
                          {client.coordinate_x}, {client.coordinate_y}
                        </span>
                      </p>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-neutral-100">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          onClick={(e) => handleOpenGoogleMaps(client, false, e)}
                          className="py-1.5 px-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-[11px] font-semibold rounded-lg transition-colors flex items-center justify-center gap-1 border border-neutral-200 cursor-pointer"
                        >
                          <ExternalLink
                            size={12}
                            className="text-primary-600 flex-shrink-0"
                          />
                          Google Maps
                        </button>
                        <button
                          onClick={(e) => handleOpenGoogleMaps(client, true, e)}
                          className="py-1.5 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold rounded-lg transition-colors flex items-center justify-center gap-1 border border-emerald-200 cursor-pointer"
                        >
                          <Compass
                            size={12}
                            className="text-emerald-600 flex-shrink-0"
                          />
                          Trasa
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          onClick={() => startMovingClient(client)}
                          className="py-1.5 px-2 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-semibold rounded-lg transition-colors flex items-center justify-center gap-1 border border-amber-200 cursor-pointer"
                        >
                          <Crosshair size={12} />
                          Przenieś
                        </button>
                        <button
                          onClick={() => handleRemoveClientPin(client)}
                          className="py-1.5 px-2 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-semibold rounded-lg transition-colors flex items-center justify-center gap-1 border border-red-200 cursor-pointer"
                        >
                          <Trash2 size={12} />
                          Usuń pin
                        </button>
                      </div>
                    </div>
                  </div>
                </Popup>
              </Marker>
              );
            })}
        </MapContainer>

        {loading && (
          <div className="absolute inset-0 z-[500] bg-white/50 dark:bg-neutral-900/50 flex items-center justify-center backdrop-blur-sm">
            <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary-500 border-t-transparent"></div>
          </div>
        )}
      </div>
    </div>
  );
};

export default MapPage;
