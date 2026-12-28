import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import toast from 'react-hot-toast';
import {
  MapPin, Navigation, ExternalLink, Search, Layers, RefreshCw,
  AlertTriangle, Package, ShoppingCart, ShieldCheck, Wrench, Crosshair, Check, X, Compass
} from 'lucide-react';
import { wApi, PriorityBadge, StatusBadge, fmtDate } from '../../components/warranty/common';

// Tworzenie czytelnych znaczników punktowych z licznikiem i kolorem priorytetu
const createPointIcon = (point, isSelected) => {
  const hasOpenP1 = point.highest_priority === 'P1';
  const hasOpenOther = point.open_tickets_count > 0 && !hasOpenP1;
  const hasHistoryTickets = point.total_tickets_count > 0 && point.open_tickets_count === 0;

  let bg = '#059669'; // zielony (produkty / zamknięte zgłoszenia)
  let ring = 'rgba(5, 150, 105, 0.35)';
  if (hasOpenP1) {
    bg = '#dc2626'; // czerwony (aktywne P1)
    ring = 'rgba(220, 38, 38, 0.45)';
  } else if (hasOpenOther) {
    bg = '#ea580c'; // pomarańczowy (aktywne zgłoszenie GW)
    ring = 'rgba(234, 88, 12, 0.4)';
  } else if (!hasHistoryTickets && point.orders.length > 0 && point.products.length === 0 && point.devices.length === 0) {
    bg = '#2563eb'; // niebieski (samo zamówienie)
    ring = 'rgba(37, 99, 235, 0.35)';
  }

  const size = isSelected ? 38 : 30;
  const badgeText = point.open_tickets_count > 0
    ? point.open_tickets_count
    : point.total_tickets_count > 0
    ? point.total_tickets_count
    : point.products.length + point.devices.length + point.orders.length;

  return L.divIcon({
    className: 'warranty-map-pin',
    html: `
      <div style="
        width:${size}px;
        height:${size}px;
        border-radius:9999px;
        background:${bg};
        border:${isSelected ? '3px solid #111827' : '2.5px solid #ffffff'};
        box-shadow: 0 0 0 ${isSelected ? '6px' : '4px'} ${ring}, 0 4px 10px rgba(0,0,0,0.35);
        display:flex;
        align-items:center;
        justify-content:center;
        color:#ffffff;
        font-weight:800;
        font-size:${isSelected ? '13px' : '11px'};
        font-family:'Segoe UI',Roboto,sans-serif;
        transition: transform 0.15s ease;
      ">
        ${badgeText || '•'}
      </div>
    `,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2]
  });
};

function MapFlyTo({ center, zoom }) {
  const map = useMap();
  useEffect(() => {
    if (center && Array.isArray(center) && center.length === 2) {
      map.flyTo(center, zoom || 12, { duration: 0.9 });
    }
  }, [center, zoom, map]);
  return null;
}

function MapClickPicker({ active, onPick }) {
  useMapEvents({
    click(e) {
      if (active && onPick) {
        onPick(e.latlng.lat, e.latlng.lng);
      }
    }
  });
  return null;
}

// Znacznik tymczasowy wskazywanych współrzędnych GPS na mapie
const createTempPinIcon = () =>
  L.divIcon({
    className: 'warranty-temp-gps-pin',
    html: `
      <div style="position:relative; width:36px; height:36px; display:flex; align-items:center; justify-content:center;">
        <span style="position:absolute; width:100%; height:100%; border-radius:9999px; background:rgba(217, 119, 6, 0.4); box-shadow:0 0 10px #d97706; animation:ping 1.4s cubic-bezier(0, 0, 0.2, 1) infinite;"></span>
        <div style="position:relative; width:26px; height:26px; border-radius:9999px; background:#d97706; border:2.5px solid #ffffff; box-shadow:0 3px 8px rgba(0,0,0,0.45); display:flex; align-items:center; justify-content:center; color:#ffffff;">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
        </div>
      </div>
    `,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18]
  });

const ORM_LEGEND = {
  standard: {
    title: 'Warstwa torowa (Standard)',
    description: 'Infrastruktura PKP PLK z podziałem na kategorie linii',
    items: [
      { color: '#e60000', label: 'Linia główna / magistralna' },
      { color: '#ff6600', label: 'Linia pierwszorzędna i drugorzędna' },
      { color: '#ffaa00', label: 'Bocznica / tor stacyjny' },
      { color: '#800080', label: 'Linia Kolei Dużych Prędkości (KDP)' },
      { color: '#008000', label: 'Kolej wąskotorowa / przemysłowa' }
    ]
  },
  maxspeed: {
    title: 'Prędkości szlakowe (Maxspeed)',
    description: 'Dopuszczalne prędkości maksymalne na odcinkach szlaku',
    items: [
      { color: '#0000ff', label: '≥ 200 km/h (np. CMK)' },
      { color: '#00bfff', label: '160 km/h (zmodernizowane linie)' },
      { color: '#00ff00', label: '120 – 140 km/h' },
      { color: '#ffff00', label: '80 – 100 km/h' },
      { color: '#ff8000', label: '40 – 60 km/h' },
      { color: '#ff0000', label: '< 40 km/h (stacyjne / ograniczenia)' }
    ]
  },
  signals: {
    title: 'Sygnalizacja i SRK',
    description: 'Semaforizacja świetlna, tarcze ostrzegawcze i balisy ETCS',
    items: [
      { color: '#ff0000', label: 'Semafor główny PKP' },
      { color: '#ffaa00', label: 'Tarcza ostrzegawcza / TOP' },
      { color: '#0055ff', label: 'Balisy ETCS / ERTMS (L1/L2)' }
    ]
  },
  electrification: {
    title: 'Systemy zasilania trakcji',
    description: 'Napięcia i rodzaje sieci trakcyjnej',
    items: [
      { color: '#0000ff', label: '3 kV DC (Polska — sieć PKP PLK)' },
      { color: '#ff00ff', label: '15 kV 16.7 Hz AC (DB / ÖBB)' },
      { color: '#ff0000', label: '25 kV 50 Hz AC (Europa / KDP)' },
      { color: '#737373', label: 'Linia niezelektryfikowana' }
    ]
  },
  gauge: {
    title: 'Szerokość rozstawu toru',
    description: 'Standardy rozstawu szyn',
    items: [
      { color: '#0055ff', label: '1435 mm (tor normalny PKP PLK)' },
      { color: '#ff0000', label: '1520 mm (tor szeroki LHS)' },
      { color: '#00aa00', label: 'Wąskotorowy (< 1435 mm)' }
    ]
  }
};

export default function WarrantyMapPage() {
  const [searchParams] = useSearchParams();
  const focusTicketId = searchParams.get('ticket');

  const [loading, setLoading] = useState(true);
  const [lastSynced, setLastSynced] = useState(null);
  const [mapData, setMapData] = useState({ points: [], counts: {} });
  const [ormLayer, setOrmLayer] = useState('standard'); // 'standard' | 'maxspeed' | 'signals' | 'electrification' | 'gauge' | 'none'
  const [filterType, setFilterType] = useState('all'); // 'all' | 'tickets' | 'open_tickets' | 'products' | 'orders'
  const [search, setSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState(null);
  const [flyTarget, setFlyTarget] = useState(null);
  const [legendOpen, setLegendOpen] = useState(true);

  // Tryb przypisywania / korekty współrzędnych GPS bezpośrednio na mapie
  const [coordEditMode, setCoordEditMode] = useState(false);
  const [coordEntity, setCoordEntity] = useState({ type: 'ticket', id: '', lat: '', lng: '' });
  const [coordSearch, setCoordSearch] = useState('');
  const [savingCoords, setSavingCoords] = useState(false);

  // Pełny katalog obiektów z bazy danych (zgrupowany wg typu: ticket, device, product, order)
  const entityCatalog = useMemo(() => {
    const pts = mapData.points || [];
    const cat = mapData.catalog || {};

    const ticketMap = new Map();
    (cat.tickets || []).forEach((t) => {
      ticketMap.set(Number(t.id), {
        id: Number(t.id),
        label: `${t.ticket_number || `#${t.id}`} — ${t.station || t.title || 'Zgłoszenie'}${t.priority ? ` [${t.priority}]` : ''}`,
        lat: t.lat ? Number(t.lat) : null,
        lng: t.lng ? Number(t.lng) : null
      });
    });
    pts.forEach((pt) => {
      (pt.tickets || []).forEach((t) => {
        if (!ticketMap.has(Number(t.id))) {
          ticketMap.set(Number(t.id), {
            id: Number(t.id),
            label: `${t.ticket_number || `#${t.id}`} — ${t.station_location || pt.label || t.title || 'Zgłoszenie'}${t.priority ? ` [${t.priority}]` : ''}`,
            lat: pt.lat,
            lng: pt.lng
          });
        } else {
          const cur = ticketMap.get(Number(t.id));
          if (!cur.lat && pt.lat) {
            cur.lat = pt.lat;
            cur.lng = pt.lng;
          }
        }
      });
    });

    const deviceMap = new Map();
    (cat.devices || []).forEach((d) => {
      deviceMap.set(Number(d.id), {
        id: Number(d.id),
        label: `${d.name || `Urządzenie #${d.id}`}${d.serial_number ? ` [S/N: ${d.serial_number}]` : ''}${d.station ? ` — ${d.station}` : ''}`,
        lat: d.lat ? Number(d.lat) : null,
        lng: d.lng ? Number(d.lng) : null
      });
    });
    pts.forEach((pt) => {
      (pt.devices || []).forEach((d) => {
        if (!deviceMap.has(Number(d.id))) {
          deviceMap.set(Number(d.id), {
            id: Number(d.id),
            label: `${d.name || `Urządzenie #${d.id}`}${d.serial_number ? ` [S/N: ${d.serial_number}]` : ''}${d.station_location || pt.label ? ` — ${d.station_location || pt.label}` : ''}`,
            lat: pt.lat,
            lng: pt.lng
          });
        } else {
          const cur = deviceMap.get(Number(d.id));
          if (!cur.lat && pt.lat) {
            cur.lat = pt.lat;
            cur.lng = pt.lng;
          }
        }
      });
    });

    const productMap = new Map();
    (cat.products || []).forEach((p) => {
      productMap.set(Number(p.id), {
        id: Number(p.id),
        label: `${p.name || `Produkt #${p.id}`}${p.serial_number ? ` [S/N: ${p.serial_number}]` : ''}${p.city ? ` — ${p.city}` : ''}${p.order_number ? ` (${p.order_number})` : ''}`,
        lat: p.lat ? Number(p.lat) : null,
        lng: p.lng ? Number(p.lng) : null
      });
    });
    pts.forEach((pt) => {
      (pt.products || []).forEach((p) => {
        if (!productMap.has(Number(p.id))) {
          productMap.set(Number(p.id), {
            id: Number(p.id),
            label: `${p.name || `Produkt #${p.id}`}${p.serial_number ? ` [S/N: ${p.serial_number}]` : ''}${p.city || pt.label ? ` — ${p.city || pt.label}` : ''}${p.order_number ? ` (${p.order_number})` : ''}`,
            lat: pt.lat,
            lng: pt.lng
          });
        } else {
          const cur = productMap.get(Number(p.id));
          if (!cur.lat && pt.lat) {
            cur.lat = pt.lat;
            cur.lng = pt.lng;
          }
        }
      });
    });

    const orderMap = new Map();
    (cat.orders || []).forEach((o) => {
      orderMap.set(Number(o.id), {
        id: Number(o.id),
        label: `${o.commission_number || `Zlecenie #${o.id}`}${o.name ? ` — ${o.name}` : ''}${o.city ? ` (${o.city})` : ''}`,
        lat: o.lat ? Number(o.lat) : null,
        lng: o.lng ? Number(o.lng) : null
      });
    });
    pts.forEach((pt) => {
      (pt.orders || []).forEach((o) => {
        if (!orderMap.has(Number(o.id))) {
          orderMap.set(Number(o.id), {
            id: Number(o.id),
            label: `${o.commission_number || `Zlecenie #${o.id}`}${o.name ? ` — ${o.name}` : ''}${o.city || pt.label ? ` (${o.city || pt.label})` : ''}`,
            lat: pt.lat,
            lng: pt.lng
          });
        } else {
          const cur = orderMap.get(Number(o.id));
          if (!cur.lat && pt.lat) {
            cur.lat = pt.lat;
            cur.lng = pt.lng;
          }
        }
      });
    });

    return {
      ticket: Array.from(ticketMap.values()),
      device: Array.from(deviceMap.values()),
      product: Array.from(productMap.values()),
      order: Array.from(orderMap.values())
    };
  }, [mapData]);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const { data } = await wApi.get('/map-data');
      setMapData(data || { points: [], counts: {} });
      setLastSynced(new Date());

      if (focusTicketId && data?.points?.length) {
        const foundPt = data.points.find((pt) =>
          pt.tickets.some((t) => String(t.id) === String(focusTicketId))
        );
        if (foundPt) {
          setSelectedKey(foundPt.key);
          setFlyTarget({ center: [foundPt.lat, foundPt.lng], zoom: 13 });
        }
      } else if (data?.points?.length && !selectedKey) {
        const firstWithTicket = data.points.find((pt) => pt.tickets.length > 0) || data.points[0];
        setSelectedKey(firstWithTicket.key);
      }
    } catch (e) {
      if (!silent) toast.error(e.response?.data?.message || 'Błąd ładowania danych mapy gwarancyjnej');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [focusTicketId, selectedKey]);

  useEffect(() => {
    loadData(false);
    // Automatyczne odświeżanie w tle (Full Synchro co 15 sekund bez resetowania widoku mapy)
    const interval = setInterval(() => {
      loadData(true);
    }, 15000);
    return () => clearInterval(interval);
  }, [loadData]);

  const filteredPoints = useMemo(() => {
    const pts = mapData.points || [];
    return pts.filter((pt) => {
      if (filterType === 'tickets' && pt.tickets.length === 0) return false;
      if (filterType === 'open_tickets' && pt.open_tickets_count === 0) return false;
      if (filterType === 'products' && pt.products.length === 0 && pt.devices.length === 0) return false;
      if (filterType === 'orders' && pt.orders.length === 0) return false;

      if (!search.trim()) return true;
      const q = search.toLowerCase();
      const matchLabel =
        String(pt.label || '').toLowerCase().includes(q) ||
        String(pt.station || '').toLowerCase().includes(q) ||
        String(pt.line_number || '').toLowerCase().includes(q) ||
        String(pt.address || '').toLowerCase().includes(q);
      const matchTicket = pt.tickets.some(
        (t) =>
          String(t.ticket_number || '').toLowerCase().includes(q) ||
          String(t.title || '').toLowerCase().includes(q) ||
          String(t.device_sn || '').toLowerCase().includes(q)
      );
      const matchProduct = pt.products.some(
        (p) =>
          String(p.name || '').toLowerCase().includes(q) ||
          String(p.serial_number || '').toLowerCase().includes(q) ||
          String(p.order_number || '').toLowerCase().includes(q)
      );
      const matchOrder = pt.orders.some(
        (o) =>
          String(o.commission_number || '').toLowerCase().includes(q) ||
          String(o.name || '').toLowerCase().includes(q)
      );
      return matchLabel || matchTicket || matchProduct || matchOrder;
    });
  }, [mapData.points, filterType, search]);

  const selectedPoint = useMemo(() => {
    return filteredPoints.find((p) => p.key === selectedKey) || (mapData.points || []).find((p) => p.key === selectedKey) || filteredPoints[0] || null;
  }, [filteredPoints, mapData.points, selectedKey]);

  const openGoogleMapsPlace = (lat, lng, label) => {
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const openGoogleMapsRoute = (lat, lng) => {
    const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}&travelmode=driving`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleSaveCoordinates = async (e) => {
    e.preventDefault();
    if (!coordEntity.id || !coordEntity.lat || !coordEntity.lng) {
      return toast.error('Wybierz obiekt i wskaż współrzędne (kliknij na mapie lub wpisz ręcznie).');
    }
    setSavingCoords(true);
    try {
      await wApi.post('/map-coordinates', {
        entity_type: coordEntity.type,
        entity_id: Number(coordEntity.id),
        lat: Number(coordEntity.lat),
        lng: Number(coordEntity.lng)
      });
      toast.success('Zapisano dokładne współrzędne GPS obiektu!');
      setCoordEditMode(false);
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd zapisywania współrzędnych');
    } finally {
      setSavingCoords(false);
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-[1750px] mx-auto">
      {/* Pasek nagłówkowy z filtrami i przełącznikiem warstw OpenRailwayMap */}
      <div className="bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <MapPin size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg font-bold text-neutral-900 dark:text-white">
                  Mapa Obiektów Kolejowych, Zamówień, Produktów i Zgłoszeń Gwarancyjnych
                </h1>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300">
                  OpenRailwayMap + Google Maps Trasa
                </span>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 inline-flex items-center gap-1.5 shadow-xs">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse inline-block" />
                  LIVE Synchro {lastSynced ? `(${lastSynced.toLocaleTimeString('pl-PL')})` : ''}
                </span>
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Kliknij dowolny punkt na mapie, aby zobaczyć wszystkie zainstalowane produkty, zamówienia, pełną historię zgłoszeń GW oraz wymienionych komponentów w tej lokalizacji i wyznaczyć trasę dojazdu serwisowego.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                if (!coordEditMode && selectedPoint) {
                  const firstTicket = selectedPoint.tickets?.[0];
                  const firstDev = selectedPoint.devices?.[0];
                  const firstProd = selectedPoint.products?.[0];
                  const firstOrd = selectedPoint.orders?.[0];
                  if (firstTicket) setCoordEntity({ type: 'ticket', id: String(firstTicket.id), lat: selectedPoint.lat, lng: selectedPoint.lng });
                  else if (firstDev) setCoordEntity({ type: 'device', id: String(firstDev.id), lat: selectedPoint.lat, lng: selectedPoint.lng });
                  else if (firstProd) setCoordEntity({ type: 'product', id: String(firstProd.id), lat: selectedPoint.lat, lng: selectedPoint.lng });
                  else if (firstOrd) setCoordEntity({ type: 'order', id: String(firstOrd.id), lat: selectedPoint.lat, lng: selectedPoint.lng });
                } else if (!coordEditMode) {
                  const firstT = entityCatalog.ticket?.[0];
                  if (firstT) setCoordEntity({ type: 'ticket', id: String(firstT.id), lat: firstT.lat || '', lng: firstT.lng || '' });
                }
                setCoordEditMode((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
                coordEditMode
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-neutral-600 hover:bg-neutral-200'
              }`}
            >
              <Crosshair size={14} />
              {coordEditMode ? 'Tryb wskazywania GPS aktywny (kliknij na mapie)' : 'Ustaw / Popraw współrzędne GPS'}
            </button>

            <button
              type="button"
              onClick={() => loadData(false)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Odśwież
            </button>
          </div>
        </div>

        {/* Formularz korekty współrzędnych po włączeniu trybu */}
        {coordEditMode && (() => {
          const allOfType = entityCatalog[coordEntity.type] || [];
          const q = coordSearch.trim().toLowerCase();
          const filteredOptions = q
            ? allOfType.filter((item) => String(item.label || '').toLowerCase().includes(q) || String(item.id).includes(q))
            : allOfType;

          const pointIds = new Set(
            coordEntity.type === 'ticket'
              ? (selectedPoint?.tickets || []).map((x) => Number(x.id))
              : coordEntity.type === 'device'
              ? (selectedPoint?.devices || []).map((x) => Number(x.id))
              : coordEntity.type === 'product'
              ? (selectedPoint?.products || []).map((x) => Number(x.id))
              : (selectedPoint?.orders || []).map((x) => Number(x.id))
          );

          const inSelectedPoint = filteredOptions.filter((item) => pointIds.has(Number(item.id)));
          const otherInDb = filteredOptions.filter((item) => !pointIds.has(Number(item.id)));

          return (
            <form onSubmit={handleSaveCoordinates} className="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 flex flex-wrap items-end gap-3 text-xs">
              <div>
                <label className="block text-[10px] font-bold uppercase text-amber-900 dark:text-amber-300 mb-1">1. Typ obiektu</label>
                <select
                  value={coordEntity.type}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    const list = entityCatalog[nextType] || [];
                    const fromPt =
                      nextType === 'ticket'
                        ? selectedPoint?.tickets?.[0]
                        : nextType === 'device'
                        ? selectedPoint?.devices?.[0]
                        : nextType === 'product'
                        ? selectedPoint?.products?.[0]
                        : selectedPoint?.orders?.[0];
                    const defaultItem = fromPt || list[0] || null;
                    setCoordEntity((prev) => ({
                      ...prev,
                      type: nextType,
                      id: defaultItem ? String(defaultItem.id) : '',
                      lat: defaultItem?.lat || prev.lat || selectedPoint?.lat || '',
                      lng: defaultItem?.lng || prev.lng || selectedPoint?.lng || ''
                    }));
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-neutral-800 font-semibold"
                >
                  <option value="ticket">Zgłoszenie gwarancyjne (GW) ({entityCatalog.ticket.length})</option>
                  <option value="device">Urządzenie gwarancyjne ({entityCatalog.device.length})</option>
                  <option value="product">Produkt ETA ({entityCatalog.product.length})</option>
                  <option value="order">Zamówienie ETA ({entityCatalog.order.length})</option>
                </select>
              </div>

              <div className="flex-1 min-w-[280px]">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-[10px] font-bold uppercase text-amber-900 dark:text-amber-300">
                    2. Wybierz obiekt z bazy danych
                  </label>
                  <input
                    type="text"
                    value={coordSearch}
                    onChange={(e) => setCoordSearch(e.target.value)}
                    placeholder="Filtruj listę (np. nr GW, S/N, stacja)..."
                    className="px-2 py-0.5 text-[11px] rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-neutral-800 w-52"
                  />
                </div>
                <select
                  value={coordEntity.id}
                  onChange={(e) => {
                    const chosenId = e.target.value;
                    const found = allOfType.find((x) => String(x.id) === String(chosenId));
                    setCoordEntity((prev) => ({
                      ...prev,
                      id: chosenId,
                      lat: found?.lat ? Number(found.lat).toFixed(6) : prev.lat,
                      lng: found?.lng ? Number(found.lng).toFixed(6) : prev.lng
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-neutral-800 font-semibold"
                  required
                >
                  <option value="">— Wybierz z listy ({filteredOptions.length} poz.) —</option>
                  {inSelectedPoint.length > 0 && (
                    <optgroup label={`W wybranym punkcie na mapie (${selectedPoint?.label || 'punkt'})`}>
                      {inSelectedPoint.map((item) => (
                        <option key={`pt-${item.id}`} value={item.id}>
                          {item.label} {item.lat && item.lng ? '📍' : '(brak GPS)'}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {otherInDb.length > 0 && (
                    <optgroup label="Wszystkie obiekty tego typu w bazie">
                      {otherInDb.map((item) => (
                        <option key={`db-${item.id}`} value={item.id}>
                          {item.label} {item.lat && item.lng ? '📍' : '(brak GPS)'}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-amber-900 dark:text-amber-300 mb-1">3. Szerokość (Lat) — kliknij na mapie</label>
                <input
                  type="number"
                  step="0.000001"
                  value={coordEntity.lat}
                  onChange={(e) => setCoordEntity({ ...coordEntity, lat: e.target.value })}
                  className="w-32 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-neutral-800 font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-amber-900 dark:text-amber-300 mb-1">Długość (Lng) — kliknij na mapie</label>
                <input
                  type="number"
                  step="0.000001"
                  value={coordEntity.lng}
                  onChange={(e) => setCoordEntity({ ...coordEntity, lng: e.target.value })}
                  className="w-32 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-neutral-800 font-mono"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={savingCoords}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                <Check size={14} /> {savingCoords ? 'Zapisywanie...' : 'Zapisz współrzędne'}
              </button>
              <button
                type="button"
                onClick={() => setCoordEditMode(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-600"
              >
                <X size={13} /> Zamknij
              </button>
            </form>
          );
        })()}

        {/* Filtry kategorii, warstwa OpenRailwayMap oraz wyszukiwarka */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-neutral-100 dark:border-neutral-700/70">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: `Wszystkie lokalizacje (${mapData.points?.length || 0})` },
              { id: 'open_tickets', label: `Aktywne usterki GW (${(mapData.points || []).filter((p) => p.open_tickets_count > 0).length})` },
              { id: 'tickets', label: `Wszystkie ze zgłoszeniami GW (${(mapData.points || []).filter((p) => p.tickets.length > 0).length})` },
              { id: 'products', label: `Zainstalowane produkty (${(mapData.points || []).filter((p) => p.products.length > 0 || p.devices.length > 0).length})` },
              { id: 'orders', label: `Zamówienia (${(mapData.points || []).filter((p) => p.orders.length > 0).length})` }
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  filterType === tab.id
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 bg-neutral-100 dark:bg-neutral-900 px-2.5 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs">
              <Layers size={14} className="text-orange-600" />
              <span className="font-semibold text-neutral-600 dark:text-neutral-300">Warstwa OpenRailwayMap:</span>
              <select
                value={ormLayer}
                onChange={(e) => setOrmLayer(e.target.value)}
                className="bg-transparent font-bold text-neutral-900 dark:text-white focus:outline-none"
              >
                <option value="standard">Infrastruktura torowa (Standard)</option>
                <option value="maxspeed">Prędkości maksymalne (Maxspeed)</option>
                <option value="signals">Sygnalizacja i SRK (Signals)</option>
                <option value="electrification">Elektryfikacja sieci (Electrification)</option>
                <option value="gauge">Szerokość toru (Gauge)</option>
                <option value="none">Ukryj nakładkę kolejową</option>
              </select>
            </div>

            <div className="relative w-64 sm:w-72">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Szukaj stacji, LK, S/N, nr GW, zlecenia..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Główny układ: Mapa OpenRailwayMap (lewo, 7 kolumn) + Szczegółowa Karta Punktu i Historia (prawo, 5 kolumn) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* MAPA */}
        <div className="lg:col-span-7 xl:col-span-8 bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 overflow-hidden shadow-xs relative h-[72vh] min-h-[540px]">
          <MapContainer
            center={[51.9194, 19.1451]}
            zoom={6}
            style={{ height: '100%', width: '100%' }}
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {ormLayer !== 'none' && (
              <TileLayer
                key={ormLayer}
                attribution='Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> | Map style: &copy; <a href="https://www.OpenRailwayMap.org">OpenRailwayMap</a> (CC-BY-SA)'
                url={`https://{s}.tiles.openrailwaymap.org/${ormLayer}/{z}/{x}/{y}.png`}
                maxZoom={19}
                opacity={0.85}
              />
            )}

            {flyTarget && <MapFlyTo center={flyTarget.center} zoom={flyTarget.zoom} />}
            <MapClickPicker
              active={coordEditMode}
              onPick={(lat, lng) => {
                setCoordEntity((prev) => ({
                  ...prev,
                  lat: lat.toFixed(6),
                  lng: lng.toFixed(6)
                }));
                toast.success(`Wskazano na mapie: ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
              }}
            />

            {/* Wizualny znacznik / pinezka wskazująca nowo kliknięte współrzędne w trybie GPS */}
            {coordEditMode && coordEntity.lat && coordEntity.lng && (
              <Marker
                position={[Number(coordEntity.lat), Number(coordEntity.lng)]}
                icon={createTempPinIcon()}
              >
                <Popup>
                  <div className="text-xs p-1 space-y-1">
                    <div className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                      <Crosshair size={13} /> Wskazany punkt GPS obiektu
                    </div>
                    <div className="font-mono text-[11px] bg-amber-50 dark:bg-neutral-900 px-2 py-0.5 rounded border border-amber-200">
                      {coordEntity.lat}, {coordEntity.lng}
                    </div>
                    <p className="text-[10px] text-neutral-500">Kliknij na mapie w innym miejscu, aby przesunąć.</p>
                  </div>
                </Popup>
              </Marker>
            )}

            {filteredPoints.map((pt) => {
              const isSelected = selectedPoint?.key === pt.key;
              return (
                <Marker
                  key={pt.key}
                  position={[pt.lat, pt.lng]}
                  icon={createPointIcon(pt, isSelected)}
                  eventHandlers={{
                    click: () => {
                      setSelectedKey(pt.key);
                    }
                  }}
                >
                  <Popup>
                    <div className="text-xs space-y-1.5 min-w-[210px]">
                      <div className="font-bold text-sm text-neutral-900 border-b pb-1 flex items-center gap-1.5">
                        <MapPin size={14} className="text-emerald-600 shrink-0" />
                        <span>{pt.label}</span>
                      </div>
                      {(pt.line_number || pt.kilometer) && (
                        <div className="text-[11px] font-semibold text-orange-700">
                          {[pt.line_number && `Linia: ${pt.line_number}`, pt.kilometer && `km ${pt.kilometer}`].filter(Boolean).join(' · ')}
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-1 text-[11px] pt-0.5">
                        <span>Zgłoszenia GW: <b>{pt.tickets.length}</b></span>
                        <span>Otwarte GW: <b className={pt.open_tickets_count > 0 ? 'text-red-600' : 'text-emerald-600'}>{pt.open_tickets_count}</b></span>
                        <span>Produkty ETA: <b>{pt.products.length + pt.devices.length}</b></span>
                        <span>Zamówienia: <b>{pt.orders.length}</b></span>
                      </div>
                      <div className="flex items-center gap-1.5 pt-2 border-t">
                        <button
                          type="button"
                          onClick={() => openGoogleMapsRoute(pt.lat, pt.lng)}
                          className="flex-1 py-1 px-2 rounded bg-emerald-600 text-white font-bold text-[11px] text-center inline-flex items-center justify-center gap-1"
                        >
                          <Navigation size={12} />
                          <span>Wyznacz trasę</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openGoogleMapsPlace(pt.lat, pt.lng, pt.label)}
                          className="py-1 px-2 rounded bg-neutral-200 text-neutral-800 font-semibold text-[11px]"
                        >
                          Google Maps
                        </button>
                      </div>
                    </div>
                  </Popup>
                </Marker>
              );
            })}
          </MapContainer>

          {/* Legenda znaczników oraz warstwy OpenRailwayMap na dole mapy */}
          <div className="absolute bottom-3 left-3 z-[400] bg-white/95 dark:bg-neutral-900/95 backdrop-blur-xs p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-lg text-[11px] space-y-2 max-w-sm pointer-events-auto">
            <div className="flex items-center justify-between font-bold text-neutral-900 dark:text-white">
              <span>Legenda punktów ETA:</span>
              <button
                type="button"
                onClick={() => setLegendOpen((v) => !v)}
                className="text-[10px] text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
              >
                {legendOpen ? 'Zwiń' : 'Rozwiń'}
              </button>
            </div>
            {legendOpen && (
              <>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-red-600 inline-block shrink-0" /> Awaria P1 (otwarta)</span>
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-orange-600 inline-block shrink-0" /> Otwarte zgłoszenie GW</span>
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-emerald-600 inline-block shrink-0" /> Produkty / Historia GW</span>
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-blue-600 inline-block shrink-0" /> Zamówienie ETA</span>
                </div>
                {ormLayer !== 'none' && ORM_LEGEND[ormLayer] && (
                  <div className="pt-2 border-t border-neutral-200 dark:border-neutral-700 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-neutral-700 dark:text-neutral-300">{ORM_LEGEND[ormLayer].title}:</span>
                      <span className="text-[10px] text-neutral-400">OpenRailwayMap</span>
                    </div>
                    {ORM_LEGEND[ormLayer].description && (
                      <p className="text-[10px] text-neutral-500 dark:text-neutral-400">{ORM_LEGEND[ormLayer].description}</p>
                    )}
                    <div className="flex flex-wrap gap-x-2.5 gap-y-1 pt-1">
                      {ORM_LEGEND[ormLayer].items.map((it, idx) => (
                        <span key={idx} className="flex items-center gap-1.5 text-[10px]">
                          <span className="w-3.5 h-1.5 rounded-full inline-block shrink-0" style={{ backgroundColor: it.color }} />
                          <span>{it.label}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* PANEL SZCZEGÓŁÓW WYBRANEGO PUNKTU NA MAPIE (Pełna historia zgłoszeń, produktów, zamówień + Google Maps) */}
        <div className="lg:col-span-5 xl:col-span-4 bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 p-5 shadow-xs space-y-4 max-h-[72vh] overflow-y-auto">
          {!selectedPoint ? (
            <div className="py-16 text-center text-xs text-neutral-400">
              Wybierz dowolny punkt na mapie kolejowej, aby wyświetlić jego pełną historię gwarancyjną, zainstalowane produkty i zamówienia oraz wyznaczyć trasę dojazdu.
            </div>
          ) : (
            <>
              {/* Nagłówek wybranego punktu + Przyciski Google Maps */}
              <div className="pb-3.5 border-b border-neutral-200 dark:border-neutral-700 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                        Wybrany punkt kolejowy
                      </span>
                      {selectedPoint.is_approximated && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                          Współrzędne stacji (przybliżone)
                        </span>
                      )}
                    </div>
                    <h2 className="text-base font-bold text-neutral-900 dark:text-white mt-1 flex items-center gap-1.5">
                      <MapPin size={17} className="text-emerald-600 shrink-0" />
                      <span>{selectedPoint.label}</span>
                    </h2>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      {[
                        selectedPoint.line_number && `Linia: ${selectedPoint.line_number}`,
                        selectedPoint.kilometer && `km ${selectedPoint.kilometer}`,
                        selectedPoint.address
                      ].filter(Boolean).join(' · ') || `GPS: ${selectedPoint.lat.toFixed(5)}, ${selectedPoint.lng.toFixed(5)}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFlyTarget({ center: [selectedPoint.lat, selectedPoint.lng], zoom: 14 })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 text-neutral-700 dark:text-neutral-200 shrink-0"
                    title="Przybliż mapę do tego punktu"
                  >
                    <Search size={12} />
                    <span>Przybliż</span>
                  </button>
                </div>

                {/* Przyciski nawigacji Google Maps */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => openGoogleMapsRoute(selectedPoint.lat, selectedPoint.lng)}
                    className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors"
                  >
                    <Navigation size={14} />
                    Wyznacz trasę (Google Maps)
                  </button>
                  <button
                    type="button"
                    onClick={() => openGoogleMapsPlace(selectedPoint.lat, selectedPoint.lng, selectedPoint.label)}
                    className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-800 dark:text-neutral-100 transition-colors"
                  >
                    <Compass size={14} className="text-orange-600" />
                    Otwórz w Google Maps
                  </button>
                </div>
              </div>

              {/* 1. HISTORIA ZGŁOSZEŃ GWARANCYJNYCH W TYM PUNKCIE */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                    <AlertTriangle size={14} className="text-orange-600" />
                    Historia Zgłoszeń Gwarancyjnych ({selectedPoint.tickets.length})
                  </h3>
                  {selectedPoint.open_tickets_count > 0 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300">
                      Aktywne: {selectedPoint.open_tickets_count}
                    </span>
                  )}
                </div>

                {selectedPoint.tickets.length === 0 ? (
                  <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/50 text-xs text-neutral-400">
                    Brak zarejestrowanych zgłoszeń gwarancyjnych w tym punkcie.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {selectedPoint.tickets.map((t) => (
                      <div
                        key={t.id}
                        className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50/70 dark:bg-neutral-900/50 space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5">
                            <Link
                              to={`/warranty/tickets/${t.id}`}
                              className="font-mono font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                            >
                              {t.ticket_number}
                            </Link>
                            <PriorityBadge priority={t.priority} />
                            <StatusBadge status={t.status} />
                          </div>
                          <span className="text-[10px] text-neutral-400">
                            {t.received_at ? fmtDate(t.received_at) : ''}
                          </span>
                        </div>
                        <div className="font-semibold text-neutral-900 dark:text-white">
                          {t.title}
                        </div>
                        {t.failure_cause && (
                          <div className="text-[11px] text-orange-700 dark:text-orange-300 flex items-center gap-1">
                            <Wrench size={12} className="text-orange-600 shrink-0" />
                            <span>Przyczyna: <b>{t.failure_cause}</b></span>
                          </div>
                        )}
                        <div className="flex items-center justify-between text-[11px] text-neutral-500 pt-1">
                          <span className="inline-flex items-center gap-1">
                            {t.device_name ? (
                              <>
                                <Package size={12} className="text-neutral-500" />
                                <span>{t.device_name}{t.device_sn ? ` (${t.device_sn})` : ''}</span>
                              </>
                            ) : (t.contract_number ? `Umowa: ${t.contract_number}` : '')}
                          </span>
                          <Link
                            to={`/warranty/tickets/${t.id}`}
                            className="inline-flex items-center gap-1 font-bold text-emerald-600 hover:underline"
                          >
                            Karta sprawy <ExternalLink size={11} />
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 2. EWIDENCJA WYMIENIONYCH KOMPONENTÓW W TYM PUNKCIE */}
              {selectedPoint.component_swaps?.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-neutral-100 dark:border-neutral-700/70">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                    <Wrench size={14} className="text-orange-600" />
                    Wymienione Komponenty / Podzespoły ({selectedPoint.component_swaps.length})
                  </h3>
                  <div className="space-y-1.5">
                    {selectedPoint.component_swaps.map((sw) => (
                      <div key={sw.id} className="p-2.5 rounded-xl bg-orange-50/50 dark:bg-orange-950/20 border border-orange-200/70 dark:border-orange-800/50 text-xs">
                        <div className="flex items-center justify-between font-bold text-neutral-900 dark:text-white">
                          <span>{sw.component_name}</span>
                          <span className="font-mono text-[10px] text-orange-700 dark:text-orange-300">{sw.ticket_number}</span>
                        </div>
                        <div className="text-[11px] text-neutral-600 dark:text-neutral-300 mt-0.5">
                          Zdemontowany S/N: <b className="font-mono text-red-600">{sw.old_serial_number || 'brak'}</b> → Zamontowany S/N: <b className="font-mono text-emerald-600">{sw.new_serial_number || 'brak'}</b>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. ZAINSTALOWANE PRODUKTY I URZĄDZENIA ETA */}
              <div className="space-y-2 pt-2 border-t border-neutral-100 dark:border-neutral-700/70">
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                  <Package size={14} className="text-emerald-600" />
                  Produkty i Urządzenia ETA ({selectedPoint.products.length + selectedPoint.devices.length})
                </h3>
                {selectedPoint.products.length === 0 && selectedPoint.devices.length === 0 ? (
                  <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/50 text-xs text-neutral-400">
                    Brak przypisanych produktów w tej lokalizacji.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {selectedPoint.products.map((p) => (
                      <div key={`prod-${p.id}`} className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900/40 text-xs flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                            <Package size={13} className="text-emerald-600 shrink-0" />
                            <span>{p.name || `Produkt #${p.id}`}</span>
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {[
                              p.serial_number && `S/N: ${p.serial_number}`,
                              p.order_number && `Zlecenie: ${p.order_number}`,
                              p.warranty_date && `Gwarancja do: ${p.warranty_date}`
                            ].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                        <Link
                          to={`/products/${p.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] shrink-0"
                        >
                          Produkt <ExternalLink size={11} />
                        </Link>
                      </div>
                    ))}
                    {selectedPoint.devices.map((d) => (
                      <div key={`dev-${d.id}`} className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900/40 text-xs flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                            <ShieldCheck size={13} className="text-blue-600 shrink-0" />
                            <span>{d.name}</span>
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {[
                              d.serial_number && `S/N: ${d.serial_number}`,
                              d.contract?.contract_number && `Umowa: ${d.contract.contract_number}`
                            ].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                        <Link
                          to={`/warranty/tickets?device_id=${d.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200 font-bold text-[11px] shrink-0"
                        >
                          Zgłoszenia <ExternalLink size={11} />
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 4. ZAMÓWIENIA ETA W TYM PUNKCIE */}
              {selectedPoint.orders.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-neutral-100 dark:border-neutral-700/70">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                    <ShoppingCart size={14} className="text-blue-600" />
                    Zamówienia / Zlecenia ETA ({selectedPoint.orders.length})
                  </h3>
                  <div className="space-y-2">
                    {selectedPoint.orders.map((o) => (
                      <div key={o.id} className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900/40 text-xs flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                            <ShoppingCart size={13} className="text-blue-600 shrink-0" />
                            <span>{o.commission_number ? `${o.commission_number} — ` : ''}{o.name || `Zamówienie #${o.id}`}</span>
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {[
                              o.status && `Status: ${o.status}`,
                              o.warranty_date && `Gwarancja: ${o.warranty_date}`
                            ].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                        <Link
                          to={`/orders/${o.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold text-[11px] shrink-0"
                        >
                          Zlecenie <ExternalLink size={11} />
                        </Link>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

