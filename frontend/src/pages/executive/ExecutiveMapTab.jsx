import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Search,
  MapPin,
  Filter,
  Layers,
  ExternalLink,
  Compass,
  Map as MapIcon,
  Users,
  Package,
  ShoppingCart,
  X,
  Building2,
  Phone,
  Mail,
  Eye,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Info,
} from 'lucide-react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Tooltip,
  GeoJSON,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import executiveApi from '../../api/executiveAxios';
import polandVoivodeships from '../../data/polandVoivodeships.json';
import {
  computeVoivodeshipStats,
  formatVoivodeshipName,
} from '../../utils/voivodeshipUtils';

const orderIcon = new L.Icon({
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

const clientIcon = L.divIcon({
  className: 'exec-client-marker',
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

const highlightedClientIcon = L.divIcon({
  className: 'exec-client-marker-highlighted',
  html: `<div style="position:relative;width:40px;height:50px;display:flex;align-items:center;justify-content:center;">
    <span style="position:absolute;bottom:0;left:50%;transform:translateX(-50%);width:26px;height:26px;border-radius:9999px;background:rgba(255,127,31,0.45);animation:ping 1.2s cubic-bezier(0,0,0.2,1) infinite;"></span>
    <svg viewBox="0 0 24 32" width="40" height="50" style="position:relative;filter:drop-shadow(0 4px 10px rgba(255,127,31,0.65));">
      <path d="M12 0C5.373 0 0 5.373 0 12c0 8.5 12 20 12 20s12-11.5 12-20C24 5.373 18.627 0 12 0z" fill="#ff7f1f" stroke="#ffffff" stroke-width="2"/>
      <circle cx="12" cy="11" r="4.8" fill="#ffffff"/>
    </svg>
  </div>`,
  iconSize: [40, 50],
  iconAnchor: [20, 50],
  popupAnchor: [0, -46],
});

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
    { label: '41–50 km/h', color: '#00ccff' },
    { label: '101–120 km/h', color: '#00ff00' },
    { label: '181–200 km/h', color: '#cccc00' },
    { label: '221–250 km/h', color: '#ff9900' },
    { label: '> 280 km/h', color: '#ff0000' },
  ],
  signals: [
    { label: 'Brak informacji', color: '#999999' },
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
  ],
  gauge: [
    { label: 'Brak informacji', color: '#999999' },
    { label: 'Normalny (1435 mm)', color: '#000000' },
    { label: 'Szeroki (1520 mm)', color: '#ff0000' },
    { label: 'Wąski (1000 / 750 mm)', color: '#00ff00' },
    { label: 'Podwójny / Wiele', color: '#0000ff' },
  ],
};

const MapFlyToController = ({ flyTarget }) => {
  const map = useMap();
  useEffect(() => {
    if (!flyTarget) return;
    map.flyTo([flyTarget.lat, flyTarget.lng], flyTarget.zoom || 12, {
      duration: 0.85,
    });
  }, [flyTarget, map]);
  return null;
};

const ExecutiveMapTab = ({ onOpenEntity }) => {
  const [orders, setOrders] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [ormLayer, setOrmLayer] = useState('standard');

  const [showVoivodeships, setShowVoivodeships] = useState(true);
  const [showOrders, setShowOrders] = useState(true);
  const [showClients, setShowClients] = useState(true);
  const [legendExpanded, setLegendExpanded] = useState(false);

  const [selectedVoivodeship, setSelectedVoivodeship] = useState(null);
  const [statsTab, setStatsTab] = useState('orders');
  const [highlightedClientId, setHighlightedClientId] = useState(null);
  const [flyTarget, setFlyTarget] = useState(null);

  const clientMarkerRefs = useRef({});

  const fetchMapData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await executiveApi.get('/map-data');
      setOrders(res.data?.orders || []);
      setClients(res.data?.clients || []);
    } catch (err) {
      setError('Nie udało się pobrać danych mapy.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMapData();
  }, [fetchMapData]);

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

  const voivodeshipStats = useMemo(
    () => computeVoivodeshipStats(polandVoivodeships, filteredOrders, clients),
    [filteredOrders, clients]
  );

  const totalProductsOnMap = useMemo(
    () => filteredOrders.reduce((acc, o) => acc + (o.products?.length || 0), 0),
    [filteredOrders]
  );

  const activeVoivodeshipsCount = useMemo(
    () =>
      Object.values(voivodeshipStats).filter(
        (s) => s.orderCount > 0 || s.pinnedClients.length > 0
      ).length,
    [voivodeshipStats]
  );

  const selectedStats = selectedVoivodeship
    ? voivodeshipStats[selectedVoivodeship]
    : null;

  const handleOpenGoogleMaps = (item, isRoute = false, e = null) => {
    if (e) e.stopPropagation();
    let query = '';
    if (item.coordinate_x != null && item.coordinate_y != null) {
      query = `${item.coordinate_x},${item.coordinate_y}`;
    } else if (item.address || item.city) {
      query = encodeURIComponent(`${item.address || ''} ${item.city || ''}`.trim());
    }
    if (!query) return;
    const url = isRoute
      ? `https://www.google.com/maps/dir/?api=1&destination=${query}`
      : `https://www.google.com/maps/search/?api=1&query=${query}`;
    window.open(url, '_blank');
  };

  const handleFocusClient = (client) => {
    if (client.coordinate_x == null || client.coordinate_y == null) return;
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
        color: '#ff7f1f',
        weight: 3,
        fillColor: '#ff7f1f',
        fillOpacity: 0.25,
      };
    }

    return {
      color: '#6366f1',
      weight: 1.4,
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
      { sticky: true, direction: 'top', opacity: 0.96 }
    );

    layer.on({
      mouseover: (e) => {
        e.target.setStyle({
          weight: 2.6,
          color: '#ff7f1f',
          fillOpacity: 0.22,
        });
      },
      mouseout: (e) => {
        e.target.setStyle(getVoivodeshipStyle(feature));
      },
      click: (e) => {
        L.DomEvent.stopPropagation(e);
        setSelectedVoivodeship(key);
      },
    });
  };

  const geoJsonKey = useMemo(() => {
    const summary = Object.values(voivodeshipStats)
      .map((s) => `${s.orderCount}-${s.productCount}-${s.clientCount}`)
      .join('|');
    return `exec_${selectedVoivodeship || 'none'}_${summary}`;
  }, [selectedVoivodeship, voivodeshipStats]);

  return (
    <div className="space-y-5">
      {/* Górny pasek KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-neutral-900/90 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
              Zlecenia na mapie
            </p>
            <p className="text-2xl font-bold text-neutral-900 dark:text-white mt-1">
              {filteredOrders.length}
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <ShoppingCart size={20} />
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900/90 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
              Produkty w lokalizacjach
            </p>
            <p className="text-2xl font-bold text-neutral-900 dark:text-white mt-1">
              {totalProductsOnMap}
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <Package size={20} />
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900/90 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
              Klienci na mapie
            </p>
            <p className="text-2xl font-bold text-neutral-900 dark:text-white mt-1">
              {pinnedClients.length}
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <Users size={20} />
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900/90 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
              Aktywne województwa
            </p>
            <p className="text-2xl font-bold text-neutral-900 dark:text-white mt-1">
              {activeVoivodeshipsCount}{' '}
              <span className="text-sm font-medium text-neutral-400">/ 16</span>
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-primary-500/10 text-primary-600 dark:text-primary-400 flex items-center justify-center">
            <MapIcon size={20} />
          </div>
        </div>
      </div>

      {/* Główna karta mapy */}
      <div className="bg-white dark:bg-neutral-900/95 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden">
        {/* Pasek narzędzi mapy (tylko odczyt) */}
        <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            {/* Wyszukiwarka */}
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
              />
              <input
                type="text"
                placeholder="Szukaj zlecenia, klienta, miasta..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 outline-none focus:border-primary-500"
              />
            </div>

            {/* Filtr statusu */}
            <div className="relative">
              <Filter
                size={14}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="pl-8 pr-7 py-2 text-xs rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 outline-none focus:border-primary-500 cursor-pointer"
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

            {/* Warstwa OpenRailwayMap */}
            <div className="relative">
              <Layers
                size={14}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none"
              />
              <select
                value={ormLayer}
                onChange={(e) => setOrmLayer(e.target.value)}
                className="pl-8 pr-7 py-2 text-xs rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 outline-none focus:border-primary-500 cursor-pointer"
              >
                <option value="standard">OpenRailwayMap: Infrastruktura</option>
                <option value="maxspeed">OpenRailwayMap: Prędkości</option>
                <option value="signals">OpenRailwayMap: Sygnalizacja</option>
                <option value="electrification">OpenRailwayMap: Elektryfikacja</option>
                <option value="gauge">OpenRailwayMap: Szerokość torów</option>
              </select>
            </div>
          </div>

          {/* Przełączniki warstw + tryb podglądu */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-white dark:bg-neutral-800 p-1 rounded-xl border border-neutral-200 dark:border-neutral-700">
              <button
                onClick={() => setShowVoivodeships((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  showVoivodeships
                    ? 'bg-primary-500 text-white'
                    : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700'
                }`}
              >
                <MapIcon size={13} />
                Województwa
              </button>
              <button
                onClick={() => setShowOrders((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  showOrders
                    ? 'bg-blue-600 text-white'
                    : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700'
                }`}
              >
                <MapPin size={13} />
                Zlecenia
              </button>
              <button
                onClick={() => setShowClients((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  showClients
                    ? 'bg-emerald-600 text-white'
                    : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700'
                }`}
              >
                <Users size={13} />
                Klienci
              </button>
            </div>

            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700">
              <Eye size={13} />
              Tylko podgląd
            </span>

            <button
              onClick={fetchMapData}
              disabled={loading}
              className="p-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:border-primary-500 hover:text-primary-500 transition-colors cursor-pointer"
              title="Odśwież dane mapy"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Kontener mapy */}
        <div className="relative h-[680px] w-full bg-neutral-100 dark:bg-neutral-800">
          {error && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[500] bg-red-600 text-white px-4 py-2 rounded-xl text-xs font-semibold shadow-lg">
              {error}
            </div>
          )}

          <MapContainer
            center={[52.0, 19.0]}
            zoom={6}
            style={{ height: '100%', width: '100%', zIndex: 1 }}
            scrollWheelZoom={true}
          >
            <MapFlyToController flyTarget={flyTarget} />

            <TileLayer
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution="&copy; OpenStreetMap"
            />
            <TileLayer
              key={ormLayer}
              url={`https://{s}.tiles.openrailwaymap.org/${ormLayer}/{z}/{x}/{y}.png`}
              attribution='&copy; <a href="https://www.OpenRailwayMap.org">OpenRailwayMap</a>'
            />

            {showVoivodeships && (
              <GeoJSON
                key={geoJsonKey}
                data={polandVoivodeships}
                style={getVoivodeshipStyle}
                onEachFeature={onEachVoivodeship}
              />
            )}

            {showOrders &&
              filteredOrders.map((order) => (
                <Marker
                  key={`exec-order-${order.id}`}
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
                    <div className="p-1 min-w-[235px]">
                      <h3 className="font-bold text-sm mb-1 text-neutral-900 border-b pb-2 flex items-center gap-1.5">
                        <MapPin size={15} className="text-primary-600 flex-shrink-0" />
                        <span className="truncate">{order.name}</span>
                      </h3>
                      <div className="text-xs text-neutral-600 mb-3 mt-2 space-y-1.5">
                        <p className="flex justify-between">
                          <span className="font-medium text-neutral-800">Nr:</span>
                          <span className="font-semibold text-neutral-900">
                            {order.order_number}
                          </span>
                        </p>
                        <p className="flex justify-between">
                          <span className="font-medium text-neutral-800">Klient:</span>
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
                          <span className="font-medium text-neutral-800">Produkty:</span>
                          <span className="font-semibold text-neutral-900">
                            {order.products?.length || 0}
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
                        {onOpenEntity && (
                          <button
                            onClick={() => onOpenEntity('order', order.id)}
                            className="w-full py-1.5 bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Info size={13} />
                            Karta zlecenia
                          </button>
                        )}
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            onClick={(e) => handleOpenGoogleMaps(order, false, e)}
                            className="py-1.5 px-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-[11px] font-semibold rounded-lg transition-colors flex items-center justify-center gap-1 border border-neutral-200 cursor-pointer"
                          >
                            <ExternalLink size={12} className="text-primary-600" />
                            Google Maps
                          </button>
                          <button
                            onClick={(e) => handleOpenGoogleMaps(order, true, e)}
                            className="py-1.5 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold rounded-lg transition-colors flex items-center justify-center gap-1 border border-emerald-200 cursor-pointer"
                          >
                            <Compass size={12} className="text-emerald-600" />
                            Trasa
                          </button>
                        </div>
                      </div>
                    </div>
                  </Popup>
                </Marker>
              ))}

            {showClients &&
              pinnedClients.map((client) => {
                const isHighlighted = highlightedClientId === client.id;
                return (
                  <Marker
                    key={`exec-client-${client.id}`}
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
                      <div className="p-1 min-w-[235px]">
                        <h3 className="font-bold text-sm mb-1 text-neutral-900 border-b pb-2 flex items-center gap-1.5">
                          <Building2
                            size={15}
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
                            <span className="font-medium text-neutral-800">
                              Zlecenia:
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
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-neutral-100">
                          <button
                            onClick={(e) => handleOpenGoogleMaps(client, false, e)}
                            className="py-1.5 px-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-[11px] font-semibold rounded-lg transition-colors flex items-center justify-center gap-1 border border-neutral-200 cursor-pointer"
                          >
                            <ExternalLink size={12} className="text-primary-600" />
                            Google Maps
                          </button>
                          <button
                            onClick={(e) => handleOpenGoogleMaps(client, true, e)}
                            className="py-1.5 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold rounded-lg transition-colors flex items-center justify-center gap-1 border border-emerald-200 cursor-pointer"
                          >
                            <Compass size={12} className="text-emerald-600" />
                            Trasa
                          </button>
                        </div>
                      </div>
                    </Popup>
                  </Marker>
                );
              })}
          </MapContainer>

          {/* Zwinięta/rozwinięta legenda (lewy dolny róg) */}
          <div className="absolute bottom-4 left-4 z-[400] bg-white/95 dark:bg-neutral-900/95 backdrop-blur-sm rounded-xl shadow-lg border border-neutral-200 dark:border-neutral-700 w-60 text-xs overflow-hidden">
            <button
              onClick={() => setLegendExpanded((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between font-bold text-neutral-800 dark:text-neutral-100 hover:bg-neutral-50 dark:hover:bg-neutral-800/60 cursor-pointer"
            >
              <span>Legenda Mapy</span>
              {legendExpanded ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
            </button>
            {legendExpanded && (
              <div className="px-3.5 pb-3 pt-1 border-t border-neutral-100 dark:border-neutral-800 max-h-56 overflow-y-auto custom-scrollbar space-y-2">
                <div className="space-y-1 pb-2 border-b border-neutral-100 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" />
                    <span>Zlecenie</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
                    <span>Klient</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500/30 border border-indigo-600 inline-block" />
                    <span>Województwo (kliknij)</span>
                  </div>
                </div>
                <ul className="space-y-1.5">
                  {legends[ormLayer].map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-center gap-2 text-neutral-600 dark:text-neutral-300"
                    >
                      <span
                        className="w-4 h-1.5 rounded-sm block flex-shrink-0"
                        style={{
                          backgroundColor: item.color,
                          border: item.dashed ? `1px dashed ${item.color}` : 'none',
                          background: item.dashed ? 'transparent' : item.color,
                        }}
                      />
                      <span>{item.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Panel statystyk wybranego województwa (prawa strona) */}
          {selectedStats && (
            <div className="absolute top-4 right-4 bottom-4 w-96 max-w-[calc(100%-2rem)] z-[450] bg-white/98 dark:bg-neutral-900/98 backdrop-blur-md rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-700 flex flex-col overflow-hidden">
              <div className="px-4 py-3.5 bg-gradient-to-r from-primary-600 to-amber-500 text-white flex items-center justify-between">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-orange-100 font-medium">
                    Statystyki województwa
                  </p>
                  <h3 className="text-lg font-bold leading-tight">
                    Woj. {selectedStats.displayName}
                  </h3>
                </div>
                <button
                  onClick={() => setSelectedVoivodeship(null)}
                  className="p-1.5 rounded-lg hover:bg-white/20 transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 p-3 bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-700">
                <button
                  onClick={() => setStatsTab('orders')}
                  className={`p-2.5 rounded-xl text-left transition-all cursor-pointer border ${
                    statsTab === 'orders'
                      ? 'bg-white dark:bg-neutral-900 border-blue-500 shadow-xs'
                      : 'bg-white/60 dark:bg-neutral-900/50 border-transparent hover:border-neutral-300 dark:hover:border-neutral-600'
                  }`}
                >
                  <div className="flex items-center gap-1 text-blue-600 dark:text-blue-400 mb-1">
                    <ShoppingCart size={13} />
                    <span className="text-[11px] font-semibold">Zlecenia</span>
                  </div>
                  <div className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
                    {selectedStats.orderCount}
                  </div>
                </button>

                <button
                  onClick={() => setStatsTab('products')}
                  className={`p-2.5 rounded-xl text-left transition-all cursor-pointer border ${
                    statsTab === 'products'
                      ? 'bg-white dark:bg-neutral-900 border-indigo-500 shadow-xs'
                      : 'bg-white/60 dark:bg-neutral-900/50 border-transparent hover:border-neutral-300 dark:hover:border-neutral-600'
                  }`}
                >
                  <div className="flex items-center gap-1 text-indigo-600 dark:text-indigo-400 mb-1">
                    <Package size={13} />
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
                      ? 'bg-white dark:bg-neutral-900 border-emerald-500 shadow-xs'
                      : 'bg-white/60 dark:bg-neutral-900/50 border-transparent hover:border-neutral-300 dark:hover:border-neutral-600'
                  }`}
                >
                  <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 mb-1">
                    <Users size={13} />
                    <span className="text-[11px] font-semibold">Klienci</span>
                  </div>
                  <div className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
                    {selectedStats.clientCount}
                  </div>
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-2.5 custom-scrollbar">
                {statsTab === 'orders' && (
                  <>
                    {Object.keys(selectedStats.statusCounts).length > 0 && (
                      <div className="bg-neutral-50 dark:bg-neutral-800/50 p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700">
                        <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase mb-1.5">
                          Podział wg statusu
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(selectedStats.statusCounts).map(([st, cnt]) => (
                            <span
                              key={st}
                              className="text-xs px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-medium border border-blue-200 dark:border-blue-800"
                            >
                              {st}: <b>{cnt}</b>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {selectedStats.orders.length === 0 ? (
                      <p className="text-sm text-neutral-500 text-center py-8">
                        Brak zleceń ze współrzędnymi w tym województwie.
                      </p>
                    ) : (
                      selectedStats.orders.map((order) => (
                        <div
                          key={order.id}
                          onClick={() => onOpenEntity && onOpenEntity('order', order.id)}
                          className={`p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800/40 transition-colors ${
                            onOpenEntity
                              ? 'hover:border-primary-400 cursor-pointer'
                              : ''
                          }`}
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
                      ))
                    )}
                  </>
                )}

                {statsTab === 'products' &&
                  (selectedStats.productCount === 0 ? (
                    <p className="text-sm text-neutral-500 text-center py-8">
                      Brak produktów przypisanych do zleceń w tym województwie.
                    </p>
                  ) : (
                    Object.entries(selectedStats.productBreakdown)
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
                      ))
                  ))}

                {statsTab === 'clients' &&
                  (selectedStats.clients.length === 0 ? (
                    <p className="text-sm text-neutral-500 text-center py-8">
                      Brak klientów w tym województwie.
                    </p>
                  ) : (
                    selectedStats.clients.map((client) => {
                      const hasPin =
                        client.coordinate_x != null && client.coordinate_y != null;
                      const isHighlighted = highlightedClientId === client.id;
                      return (
                        <div
                          key={client.id}
                          onMouseEnter={() =>
                            hasPin && setHighlightedClientId(client.id)
                          }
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
                              ? 'border-primary-400 bg-primary-50/70 dark:bg-primary-900/20 shadow-xs'
                              : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800/40 hover:border-emerald-400'
                          }`}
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
                    })
                  ))}
              </div>
            </div>
          )}

          {loading && (
            <div className="absolute inset-0 z-[500] bg-white/60 dark:bg-neutral-900/60 flex items-center justify-center backdrop-blur-xs">
              <div className="animate-spin rounded-full h-11 w-11 border-4 border-primary-500 border-t-transparent" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ExecutiveMapTab;
