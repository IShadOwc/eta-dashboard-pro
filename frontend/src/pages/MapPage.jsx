import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Search, MapPin, Filter, Navigation, Layers, ExternalLink, Compass } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import api from '../api/axios';
import toast from 'react-hot-toast';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Fix for default Leaflet icons
const customIcon = new L.Icon({
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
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
    { label: 'Tramwaj / Metro', color: '#0000ff' }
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
    { label: '> 300 km/h', color: '#cc00cc' }
  ],
  signals: [
    { label: 'Brak informacji / Brak zabezp.', color: '#999999' },
    { label: 'ETCS', color: '#0000ff' },
    { label: 'PZB / LZB', color: '#ff9900' },
    { label: 'SHP (Polska)', color: '#00ff00' },
    { label: 'ATC / TVM', color: '#cc00cc' }
  ],
  electrification: [
    { label: 'Brak informacji', color: '#999999' },
    { label: 'Niezelektryfikowany', color: '#000000' },
    { label: '3 kV DC (Polska)', color: '#0000ff' },
    { label: '15 kV AC', color: '#00ff00' },
    { label: '25 kV AC', color: '#ff0000' },
    { label: 'Poniżej 1.5 kV DC', color: '#ff9900' }
  ],
  gauge: [
    { label: 'Brak informacji', color: '#999999' },
    { label: 'Normalny (1435 mm)', color: '#000000' },
    { label: 'Szeroki (1520 mm)', color: '#ff0000' },
    { label: 'Wąski (np. 1000, 750 mm)', color: '#00ff00' },
    { label: 'Podwójny / Wiele szerokości', color: '#0000ff' }
  ]
};

const MapPage = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [ormLayer, setOrmLayer] = useState('standard');
  const navigate = useNavigate();

  const mapCenter = [52.0, 19.0]; // Środek Polski
  const mapZoom = 6;

  useEffect(() => {
    fetchOrders();
  }, []);

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const response = await api.get('/orders');
      // Filtrujemy tylko zamówienia posiadające współrzędne
      const ordersWithCoords = response.data.filter(
        o => o.coordinate_x != null && o.coordinate_y != null
      );
      setOrders(ordersWithCoords);
    } catch (error) {
      toast.error('Błąd pobierania zamówień dla mapy');
    } finally {
      setLoading(false);
    }
  };

  const handleNavigateToOrder = (orderId) => {
    navigate('/orders', { state: { openOrderId: orderId } });
  };

  const handleOpenGoogleMaps = (order, isRoute = false, e = null) => {
    if (e) e.stopPropagation();
    let query = '';
    if (order.coordinate_x != null && order.coordinate_y != null) {
      query = `${order.coordinate_x},${order.coordinate_y}`;
    } else if (order.address || order.city) {
      query = encodeURIComponent(`${order.address || ''} ${order.city || ''}`.trim());
    }
    if (!query) {
      toast.error('Brak współrzędnych lub adresu dla tego zamówienia');
      return;
    }
    const url = isRoute 
      ? `https://www.google.com/maps/dir/?api=1&destination=${query}`
      : `https://www.google.com/maps/search/?api=1&query=${query}`;
    window.open(url, '_blank');
  };

  const filteredOrders = orders.filter(order => {
    const matchesSearch = 
      order.name?.toLowerCase().includes(searchTerm.toLowerCase()) || 
      order.order_number?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === '' || order.status === statusFilter;
    
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="flex flex-col h-[calc(100vh-112px)] -m-6 relative">
      {/* Pływające panele sterujące (górne) */}
      <div className="absolute top-4 left-4 right-4 z-[400] flex flex-col md:flex-row gap-3 pointer-events-none">
        
        {/* Wyszukiwarka */}
        <div className="bg-white dark:bg-neutral-900 p-2 rounded-xl shadow-lg border border-neutral-200 dark:border-neutral-700 flex flex-1 max-w-sm pointer-events-auto">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
            <input
              type="text"
              placeholder="Szukaj zamówienia..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-transparent border-none outline-none text-neutral-900 dark:text-neutral-100 text-sm"
            />
          </div>
        </div>

        {/* Filtr Statusu */}
        <div className="bg-white dark:bg-neutral-900 p-2 rounded-xl shadow-lg border border-neutral-200 dark:border-neutral-700 flex max-w-[200px] pointer-events-auto">
          <div className="relative flex-1 flex items-center">
            <Filter className="absolute left-3 text-neutral-400 pointer-events-none" size={18} />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-transparent border-none outline-none text-neutral-900 dark:text-neutral-100 text-sm appearance-none cursor-pointer [&>option]:bg-white [&>option]:dark:bg-neutral-900 [&>option]:text-neutral-900 [&>option]:dark:text-neutral-100"
            >
              <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100" value="">Wszystkie statusy</option>
              <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100" value="Otwarty">Otwarty</option>
              <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100" value="Potwierdzony">Potwierdzony</option>
              <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100" value="W trakcie realizacji">W trakcie realizacji</option>
              <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100" value="Wyprodukowany">Wyprodukowany</option>
              <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100" value="Wysłano">Wysłano</option>
              <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100" value="Dostarczone">Dostarczone</option>
              <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100" value="Anulowany">Anulowany</option>
              <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100" value="Zakończony">Zakończony</option>
            </select>
          </div>
        </div>

        {/* Wybór warstwy OpenRailwayMap */}
        <div className="bg-white dark:bg-neutral-900 p-2 rounded-xl shadow-lg border border-neutral-200 dark:border-neutral-700 flex max-w-xs pointer-events-auto">
          <div className="relative flex-1 flex items-center">
            <Layers className="absolute left-3 text-neutral-400 pointer-events-none" size={18} />
            <select
              value={ormLayer}
              onChange={(e) => setOrmLayer(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-transparent border-none outline-none text-neutral-900 dark:text-neutral-100 text-sm appearance-none cursor-pointer [&>option]:bg-white [&>option]:dark:bg-neutral-900 [&>option]:text-neutral-900 [&>option]:dark:text-neutral-100"
            >
              <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100" value="standard">Infrastruktura (Standard)</option>
              <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100" value="maxspeed">Maksymalne prędkości</option>
              <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100" value="signals">Sygnalizacja</option>
              <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100" value="electrification">Elektryfikacja</option>
              <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100" value="gauge">Szerokość torów (Gauge)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Legenda OpenRailwayMap (Dolny lewy róg) */}
      <div className="absolute bottom-6 left-4 z-[400] bg-white dark:bg-neutral-900 p-4 rounded-xl shadow-lg border border-neutral-200 dark:border-neutral-700 pointer-events-auto w-64 text-sm max-h-[40vh] overflow-y-auto custom-scrollbar">
        <h3 className="font-bold text-neutral-800 dark:text-neutral-100 mb-2 border-b border-neutral-100 dark:border-neutral-800 pb-2">Legenda Mapy</h3>
        <ul className="space-y-2 mt-3">
          {legends[ormLayer].map((item, index) => (
            <li key={index} className="flex items-center gap-2 text-neutral-600 dark:text-neutral-300 text-xs">
              <span 
                className="w-5 h-1.5 rounded-sm block flex-shrink-0" 
                style={{ 
                  backgroundColor: item.color,
                  border: item.dashed ? `1px dashed ${item.color}` : 'none',
                  background: item.dashed ? 'transparent' : item.color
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

      {/* Mapa */}
      <div className="flex-1 w-full bg-neutral-100 dark:bg-neutral-800 relative z-0">
        <MapContainer 
          center={mapCenter} 
          zoom={mapZoom} 
          style={{ height: '100%', width: '100%', zIndex: 1 }}
          scrollWheelZoom={true}
        >
          {/* Warstwa podkładowa (OSM) */}
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; OpenStreetMap'
          />
          {/* Warstwa OpenRailwayMap zależna od wyboru */}
          <TileLayer
            key={ormLayer} // Wymusza przeładowanie przy zmianie warstwy
            url={`https://{s}.tiles.openrailwaymap.org/${ormLayer}/{z}/{x}/{y}.png`}
            attribution='&copy; <a href="https://www.OpenRailwayMap.org">OpenRailwayMap</a>'
          />
          
          {filteredOrders.map(order => (
            <Marker 
              key={order.id} 
              position={[order.coordinate_x, order.coordinate_y]}
              icon={customIcon}
            >
              <Popup className="rounded-xl shadow-lg border-none">
                <div className="p-1 min-w-[240px]">
                  <h3 className="font-bold text-base mb-1 text-neutral-900 border-b pb-2 flex items-center gap-1.5">
                    <MapPin size={16} className="text-primary-600 flex-shrink-0" />
                    <span className="truncate">{order.name}</span>
                  </h3>
                  <div className="text-xs text-neutral-600 mb-3 mt-2 space-y-1.5">
                    <p className="flex justify-between"><span className="font-medium text-neutral-800">Nr:</span> <span className="font-semibold text-neutral-900">{order.order_number}</span></p>
                    <p className="flex justify-between"><span className="font-medium text-neutral-800">Klient:</span> <span>{order.client?.name || 'Brak'}</span></p>
                    {(order.city || order.address) && (
                      <p className="flex justify-between gap-2">
                        <span className="font-medium text-neutral-800 flex-shrink-0">Adres:</span> 
                        <span className="truncate text-right">{[order.city, order.address].filter(Boolean).join(', ')}</span>
                      </p>
                    )}
                    <p className="flex justify-between"><span className="font-medium text-neutral-800">Współrzędne:</span> <span className="font-mono text-[11px]">{order.coordinate_x}, {order.coordinate_y}</span></p>
                    <p className="flex justify-between"><span className="font-medium text-neutral-800">Status:</span> 
                      <span className="bg-primary-50 text-primary-700 px-2 rounded-full text-[11px] font-medium py-0.5">{order.status || 'Otwarty'}</span>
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
                        <ExternalLink size={12} className="text-primary-600 flex-shrink-0" />
                        Google Maps
                      </button>
                      <button
                        onClick={(e) => handleOpenGoogleMaps(order, true, e)}
                        className="py-1.5 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold rounded-lg transition-colors flex items-center justify-center gap-1 border border-emerald-200 cursor-pointer"
                        title="Wyznacz trasę w Google Maps"
                      >
                        <Compass size={12} className="text-emerald-600 flex-shrink-0" />
                        Trasa
                      </button>
                    </div>
                  </div>
                </div>
              </Popup>
            </Marker>
          ))}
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
