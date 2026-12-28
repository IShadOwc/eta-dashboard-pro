import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search, X, Users, ShoppingCart, FileText, Package, CornerDownLeft, AlertCircle,
  Code, Layers, Truck, ClipboardCheck, ShieldCheck, Car, Droplets, Disc, Wrench
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import api from '../../api/axios';
import { getDocDisplay } from '../../utils/docDisplay';

const EMPTY_RESULTS = {
  bazaVehicles: [], bazaMaterials: [], bazaBarrels: [], bazaDrums: [], bazaParts: [],
  warrantyTickets: [], clients: [], orders: [], documents: [], products: [],
  software: [], issues: [], components: [], deliveries: [], cabinets: [], tests: [], testExecutions: [], gantt: []
};

const GlobalSearch = ({ isOpen, onClose }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(EMPTY_RESULTS);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);
  const bazaCacheRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const isBazaContext = location.pathname.startsWith('/baza');

  // Zbieramy wszystkie wyniki do jednej płaskiej tablicy na potrzeby nawigacji klawiaturą
  const flatResults = React.useMemo(() => {
    const bazaFlat = [
      ...(results.bazaVehicles || []).map(v => ({ ...v, _type: 'bazaVehicle' })),
      ...(results.bazaMaterials || []).map(m => ({ ...m, _type: 'bazaMaterial' })),
      ...(results.bazaBarrels || []).map(b => ({ ...b, _type: 'bazaBarrel' })),
      ...(results.bazaDrums || []).map(d => ({ ...d, _type: 'bazaDrum' })),
      ...(results.bazaParts || []).map(p => ({ ...p, _type: 'bazaPart' })),
    ];
    const mainFlat = [
      ...(results.warrantyTickets || []).map(w => ({ ...w, _type: 'warrantyTicket' })),
      ...(results.clients || []).map(c => ({ ...c, _type: 'client' })),
      ...(results.orders || []).map(o => ({ ...o, _type: 'order' })),
      ...(results.documents || []).map(d => ({ ...d, _type: 'document' })),
      ...(results.products || []).map(p => ({ ...p, _type: 'product' })),
      ...(results.software || []).map(s => ({ ...s, _type: 'software' })),
      ...(results.issues || []).map(i => ({ ...i, _type: 'issue' })),
      ...(results.components || []).map(c => ({ ...c, _type: 'component' })),
      ...(results.deliveries || []).map(d => ({ ...d, _type: 'delivery' })),
      ...(results.cabinets || []).map(c => ({ ...c, _type: 'cabinet' })),
      ...(results.tests || []).map(t => ({ ...t, _type: 'test' })),
      ...(results.testExecutions || []).map(te => ({ ...te, _type: 'testExecution' })),
      ...(results.gantt || []).map(g => ({ ...g, _type: 'gantt' }))
    ];
    return isBazaContext ? [...bazaFlat, ...mainFlat] : [...mainFlat, ...bazaFlat];
  }, [results, isBazaContext]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 100);
      setQuery('');
      setResults(EMPTY_RESULTS);
      setSelectedIndex(0);
      bazaCacheRef.current = null;
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!isOpen) return;
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex(prev => (prev < flatResults.length - 1 ? prev + 1 : prev));
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex(prev => (prev > 0 ? prev - 1 : 0));
      }
      if (e.key === 'Enter' && flatResults.length > 0) {
        e.preventDefault();
        handleSelect(flatResults[selectedIndex]);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, flatResults, selectedIndex, onClose]);

  useEffect(() => {
    if (!query || query.length < 2) {
      setResults(EMPTY_RESULTS);
      return;
    }

    const fetchResults = async () => {
      setLoading(true);
      try {
        const qLower = query.trim().toLowerCase();

        // Pobierz i zbuforuj dane ETA Baza raz na otwarcie wyszukiwarki
        let bazaData = bazaCacheRef.current;
        if (!bazaData) {
          const [vRes, mRes, bRes, dRes, pRes] = await Promise.allSettled([
            api.get('/baza/vehicles', { silentNetworkError: true }),
            api.get('/baza/warehouse/materials', { silentNetworkError: true }),
            api.get('/baza/barrels', { silentNetworkError: true }),
            api.get('/baza/drums', { silentNetworkError: true }),
            api.get('/baza/parts', { silentNetworkError: true })
          ]);
          bazaData = {
            vehicles: vRes.status === 'fulfilled' && Array.isArray(vRes.value?.data) ? vRes.value.data : [],
            materials: mRes.status === 'fulfilled' && Array.isArray(mRes.value?.data) ? mRes.value.data : [],
            barrels: bRes.status === 'fulfilled' && Array.isArray(bRes.value?.data) ? bRes.value.data : [],
            drums: dRes.status === 'fulfilled' && Array.isArray(dRes.value?.data) ? dRes.value.data : [],
            parts: pRes.status === 'fulfilled' && Array.isArray(pRes.value?.data) ? pRes.value.data : []
          };
          bazaCacheRef.current = bazaData;
        }

        const bazaVehicles = bazaData.vehicles
          .filter((v) => `${v.brand || ''} ${v.model || ''} ${v.plate_number || ''} ${v.vin || ''} ${v.owner_name || ''} ${v.current_site || ''}`.toLowerCase().includes(qLower))
          .slice(0, 8);
        const bazaMaterials = bazaData.materials
          .filter((m) => `${m.name || ''} ${m.symbol || ''} ${m.category_group || ''} ${m.rack_location || ''}`.toLowerCase().includes(qLower))
          .slice(0, 8);
        const bazaBarrels = bazaData.barrels
          .filter((b) => `${b.name || ''} ${b.viscosity || ''} ${b.brand_manufacturer || ''} ${b.location || ''}`.toLowerCase().includes(qLower))
          .slice(0, 6);
        const bazaDrums = bazaData.drums
          .filter((d) => `${d.drum_code || ''} ${d.cable_name || ''} ${d.supplier || ''} ${d.current_site || ''}`.toLowerCase().includes(qLower))
          .slice(0, 6);
        const bazaParts = bazaData.parts
          .filter((p) => `${p.name || ''} ${p.catalog_number || ''} ${p.compatible_cars || ''}`.toLowerCase().includes(qLower))
          .slice(0, 6);

        const [mainRes, warrantyRes] = await Promise.allSettled([
          api.get(`/search?q=${encodeURIComponent(query)}`),
          api.get(`/warranty/tickets?q=${encodeURIComponent(query)}`)
        ]);

        const mainData = mainRes.status === 'fulfilled' ? (mainRes.value?.data || {}) : {};
        const warrantyList = warrantyRes.status === 'fulfilled'
          ? (Array.isArray(warrantyRes.value?.data) ? warrantyRes.value.data : (warrantyRes.value?.data?.tickets || []))
          : [];

        setResults({
          ...EMPTY_RESULTS,
          ...mainData,
          bazaVehicles,
          bazaMaterials,
          bazaBarrels,
          bazaDrums,
          bazaParts,
          warrantyTickets: warrantyList.slice(0, 8)
        });
        setSelectedIndex(0);
      } catch (err) {
        console.error('Błąd wyszukiwania', err);
      } finally {
        setLoading(false);
      }
    };

    const debounce = setTimeout(fetchResults, 220);
    return () => clearTimeout(debounce);
  }, [query]);

  const handleSelect = (item) => {
    onClose();
    if (item._type === 'bazaVehicle') navigate(`/baza/fleet/${item.id}`);
    if (item._type === 'bazaMaterial') navigate(`/baza/warehouse`);
    if (item._type === 'bazaBarrel') navigate(`/baza/barrels`);
    if (item._type === 'bazaDrum') navigate(`/baza/drums`);
    if (item._type === 'bazaPart') navigate(`/baza/parts`);
    if (item._type === 'warrantyTicket') navigate(`/warranty/tickets/${item.id}`);
    if (item._type === 'client') navigate(`/clients?clientId=${item.id}`);
    if (item._type === 'order') navigate(`/orders`, { state: { openOrderId: item.id } });
    if (item._type === 'document') navigate(`/documents?docId=${item.id}`);
    if (item._type === 'product') navigate(`/products/${item.id}`);
    if (item._type === 'software') navigate(`/software?projectId=${item.id}`);
    if (item._type === 'issue') navigate(`/issues?issueId=${item.id}`);
    if (item._type === 'component') navigate(`/components?componentId=${item.id}`);
    if (item._type === 'delivery') navigate(`/components?deliveryId=${item.id}`);
    if (item._type === 'cabinet') {
      // Jeśli użytkownik wybierze szafkę (lub komponent/numer seryjny żeby zlokalizować w szafce)
      navigate(`/components?cabinetSearch=${encodeURIComponent(query)}`);
    }
    if (item._type === 'test') navigate(`/tests?templateId=${item.id}`);
    if (item._type === 'testExecution') navigate(`/tests?executionId=${item.id}`);
    if (item._type === 'gantt') navigate(`/gantt`);
  };

  if (!isOpen) return null;

  const renderSection = (title, items, icon, type) => {
    if (items.length === 0) return null;
    return (
      <div className="mb-4">
        <h3 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2 px-3 flex items-center gap-2">
          {icon} {title}
        </h3>
        <ul className="space-y-1">
          {items.map((item) => {
            const globalIndex = flatResults.findIndex(r => r.id === item.id && r._type === type);
            const isSelected = globalIndex === selectedIndex;
            
            return (
              <li
                key={`${type}-${item.id}`}
                className={`px-3 py-2 rounded-lg cursor-pointer flex items-center justify-between ${
                  isSelected ? 'bg-primary-50 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300'
                }`}
                onMouseEnter={() => setSelectedIndex(globalIndex)}
                onClick={() => handleSelect({ ...item, _type: type })}
              >
                {type === 'bazaVehicle' ? (
                  <div className="flex flex-col min-w-0 flex-1 mr-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm truncate text-neutral-900 dark:text-neutral-100">
                        {item.brand} {item.model}
                      </span>
                      {item.plate_number && (
                        <span className="font-mono font-extrabold text-[11px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 shrink-0">
                          {item.plate_number.toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      {item.owner_name && <span>👤 {item.owner_name}</span>}
                      {item.current_site && <span>📍 {item.current_site}</span>}
                      {item.mileage > 0 && <span className="font-mono">{Number(item.mileage).toLocaleString('pl-PL')} {item.meter_unit || 'km'}</span>}
                    </div>
                  </div>
                ) : type === 'bazaMaterial' ? (
                  <div className="flex items-center justify-between w-full min-w-0 gap-3 mr-2">
                    <div className="flex flex-col min-w-0">
                      <span className="font-semibold text-sm truncate text-neutral-900 dark:text-neutral-100">{item.name}</span>
                      <span className="text-xs text-neutral-500 truncate">
                        {[item.symbol, item.category_group, item.rack_location].filter(Boolean).join(' • ') || 'Magazyn ETA Baza'}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
                      {item.on_hand ?? 0} {item.unit || 'szt'}
                    </span>
                  </div>
                ) : type === 'bazaBarrel' ? (
                  <div className="flex items-center justify-between w-full min-w-0 gap-3 mr-2">
                    <div className="flex flex-col min-w-0">
                      <span className="font-semibold text-sm truncate text-neutral-900 dark:text-neutral-100">{item.name}</span>
                      <span className="text-xs text-neutral-500 truncate">
                        {[item.viscosity, item.location || 'Olejarnia'].filter(Boolean).join(' • ')}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-purple-500/15 text-purple-600 dark:text-purple-300 shrink-0">
                      {item.quantity} / {item.initial_capacity || 208} L ({item.fill_pct ?? 0}%)
                    </span>
                  </div>
                ) : type === 'bazaDrum' ? (
                  <div className="flex items-center justify-between w-full min-w-0 gap-3 mr-2">
                    <div className="flex flex-col min-w-0">
                      <span className="font-semibold text-sm truncate text-neutral-900 dark:text-neutral-100">
                        {item.drum_code} {item.cable_name ? `— ${item.cable_name}` : ''}
                      </span>
                      <span className="text-xs text-neutral-500 truncate">
                        {[item.supplier, item.current_site].filter(Boolean).join(' • ')}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 shrink-0">
                      {item.current_length} {item.unit || 'km'}
                    </span>
                  </div>
                ) : type === 'bazaPart' ? (
                  <div className="flex items-center justify-between w-full min-w-0 gap-3 mr-2">
                    <div className="flex flex-col min-w-0">
                      <span className="font-semibold text-sm truncate text-neutral-900 dark:text-neutral-100">{item.name}</span>
                      <span className="text-xs text-neutral-500 truncate">
                        {[item.catalog_number && `Nr: ${item.catalog_number}`, item.compatible_cars].filter(Boolean).join(' • ')}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-500/15 text-amber-600 dark:text-amber-300 shrink-0">
                      stan: {item.quantity ?? 0} {item.unit || 'szt'}
                    </span>
                  </div>
                ) : type === 'warrantyTicket' ? (
                  <div className="flex items-center justify-between w-full min-w-0 gap-3">
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-xs text-emerald-600 dark:text-emerald-400">
                          {item.ticket_number}
                        </span>
                        <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                          item.priority === 'P1'
                            ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                            : item.priority === 'P2'
                              ? 'bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300'
                              : 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        }`}>
                          {item.priority || 'P3'}
                        </span>
                        <span className="px-1.5 py-0.2 rounded bg-neutral-200/70 dark:bg-neutral-800 text-[10px] text-neutral-600 dark:text-neutral-300 font-medium">
                          {item.status}
                        </span>
                        {item.contract?.contract_number && (
                          <span className="text-[10px] text-neutral-400 font-mono">
                            {item.contract.contract_number}
                          </span>
                        )}
                      </div>
                      <span className="font-medium text-xs truncate text-neutral-800 dark:text-neutral-200 mt-0.5">
                        {item.title || item.description || '(bez tytułu)'}
                      </span>
                      <span className="text-[11px] text-neutral-400 truncate">
                        {[
                          item.location_text || item.station_location || item.station,
                          item.line_km && `km ${item.line_km}`,
                          item.kilometer && `km ${item.kilometer}`,
                          (item.devices || []).map((d) => d?.name).filter(Boolean).join(', ')
                        ].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                  </div>
                ) : type === 'document' ? (() => {
                  const disp = getDocDisplay(item);
                  return (
                    <div className="flex flex-col min-w-0">
                      <span className="font-medium text-sm truncate" title={disp.title}>
                        {disp.title || '(bez tytułu)'}
                      </span>
                      <div className="flex items-center gap-1.5 mt-0.5 text-xs min-w-0">
                        {item.document_number && (
                          <span className="font-mono opacity-70 shrink-0">{item.document_number}</span>
                        )}
                        {disp.type && (
                          <span className="px-1.5 py-0.5 rounded bg-neutral-200/70 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 truncate max-w-[180px] shrink-0" title={disp.type}>
                            {disp.type}
                          </span>
                        )}
                        {item.project_scope && item.project_scope !== disp.title && item.project_scope !== disp.type && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300 truncate max-w-[180px]" title={item.project_scope}>
                            {item.project_scope}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })() : type === 'product' ? (
                  <div className="flex flex-col min-w-0 flex-1 mr-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm truncate text-neutral-900 dark:text-neutral-100">
                        {item.name}
                      </span>
                      {item.status && (
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider shrink-0 ${
                          item.status === 'Serwis'
                            ? 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700'
                            : item.status === 'Zainstalowane'
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700'
                            : 'bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700'
                        }`}>
                          {item.status}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      <span className="font-mono font-medium text-neutral-700 dark:text-neutral-300 bg-neutral-200/60 dark:bg-neutral-800 px-1 rounded">
                        SN: {item.serial_number || '---'}
                      </span>
                      {item.order_number && (
                        <span>Zlecenie: <span className="font-medium text-neutral-700 dark:text-neutral-300">{item.order_number}</span></span>
                      )}
                      {(item.city || item.address) && (
                        <span className="truncate opacity-80">📍 {[item.city, item.address].filter(Boolean).join(', ')}</span>
                      )}
                    </div>
                  </div>
                ) : type === 'order' ? (
                  <div className="flex flex-col min-w-0 flex-1 mr-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm truncate text-neutral-900 dark:text-neutral-100">
                        {item.order_number || item.name}
                      </span>
                      {item.status && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider shrink-0 bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800">
                          {item.status}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      {item.commission_number && (
                        <span className="font-mono text-neutral-700 dark:text-neutral-300 bg-neutral-200/60 dark:bg-neutral-800 px-1 rounded">
                          Komisja: {item.commission_number}
                        </span>
                      )}
                      {(item.client?.company_name || item.client?.name || item.name) && (
                        <span className="truncate font-medium text-neutral-700 dark:text-neutral-300">
                          👤 {item.client?.company_name || item.client?.name || item.name}
                        </span>
                      )}
                      {item.city && (
                        <span className="truncate opacity-80">📍 {item.city}</span>
                      )}
                    </div>
                  </div>
                ) : type === 'issue' ? (
                  <div className="flex flex-col min-w-0 flex-1 mr-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm text-neutral-900 dark:text-neutral-100">
                        {item.issue_number || `#${item.id}`}
                      </span>
                      {item.status && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider shrink-0 bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800">
                          {item.status}
                        </span>
                      )}
                      {item.priority && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                          item.priority === 'Krytyczny' ? 'bg-red-100 text-red-700 border-red-300 dark:bg-red-900/40 dark:text-red-300' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700'
                        }`}>
                          {item.priority}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 text-xs text-neutral-500 dark:text-neutral-400 truncate">
                      {item.product && (
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200 shrink-0">
                          ⚙️ {item.product.name} {item.product.serial_number ? `(${item.product.serial_number})` : ''}
                        </span>
                      )}
                      {item.description && (
                        <span className="truncate opacity-80">{item.description}</span>
                      )}
                      {item.reported_by && (
                        <span className="shrink-0 text-neutral-400">od: {item.reported_by}</span>
                      )}
                    </div>
                  </div>
                ) : type === 'client' ? (
                  <div className="flex flex-col min-w-0 flex-1 mr-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm truncate text-neutral-900 dark:text-neutral-100">
                        {item.company_name || item.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      {item.nip && (
                        <span className="font-mono text-neutral-700 dark:text-neutral-300 bg-neutral-200/60 dark:bg-neutral-800 px-1 rounded">
                          NIP: {item.nip}
                        </span>
                      )}
                      {item.city && (
                        <span>📍 {item.city}</span>
                      )}
                      {item.phone && (
                        <span>📞 {item.phone}</span>
                      )}
                    </div>
                  </div>
                ) : (
                <div className="flex flex-col">
                  <span className="font-medium text-sm">
                    {item.name || item.title}
                  </span>
                  <span className="text-xs opacity-70">
                    {item.nip || item.order_number || item.document_number || item.serial_number || item.issue_number || item.index_code || item.supplier_name || ''}
                    {item._matchingSerial && (
                      <span className="ml-2 font-mono text-primary-500 font-bold bg-primary-50 dark:bg-primary-900/40 px-1.5 py-0.5 rounded">
                        S/N: {item._matchingSerial}
                      </span>
                    )}
                    {item._matchingReason && (
                      <span className="ml-2 text-primary-500 font-medium">
                        ({item._matchingReason})
                      </span>
                    )}
                  </span>
                </div>
                )}
                {isSelected && <CornerDownLeft size={14} className="opacity-50" />}
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[100] flex items-start justify-center pt-20 px-4 bg-slate-900/50 backdrop-blur-sm" onClick={onClose}>
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: -20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -20 }}
          onClick={(e) => e.stopPropagation()}
          className="bg-white dark:bg-neutral-900 w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800"
        >
          {/* Szukajka - Header */}
          <div className="flex items-center px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
            <Search size={20} className="text-neutral-400 mr-3" />
            <input
              ref={inputRef}
              type="text"
              placeholder={isBazaContext
                ? 'Szukaj pojazdów (rejestracja, VIN), materiałów z magazynu, beczek, bębnów, części...'
                : 'Czego szukasz? (pojazd, magazyn, beczka, nr GW, klient, zlecenie...)'}
              className="flex-1 bg-transparent text-neutral-900 dark:text-neutral-100 text-lg focus:outline-none"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button onClick={onClose} className="p-1 rounded-md text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors">
              <X size={20} />
            </button>
          </div>

          {/* Wyniki */}
          <div className="max-h-[60vh] overflow-y-auto p-2">
            {!query ? (
              <div className="p-8 text-center text-neutral-500">
                {isBazaContext
                  ? 'Wpisz rejestrację, markę pojazdu, nazwę materiału w magazynie, olej z beczki, bęben lub część...'
                  : 'Wpisz numer sprawy GW, pojazd, materiał w magazynie, nazwę klienta lub numer zlecenia...'}
              </div>
            ) : loading ? (
              <div className="p-8 text-center text-neutral-500">
                Wyszukiwanie...
              </div>
            ) : flatResults.length === 0 ? (
              <div className="p-8 text-center text-neutral-500">
                Brak wyników dla "{query}"
              </div>
            ) : (
              <>
                {isBazaContext && (
                  <>
                    {renderSection('Flota: Pojazdy, Koparki i Przyczepy', results.bazaVehicles || [], <Car size={14} className="text-amber-500" />, 'bazaVehicle')}
                    {renderSection('Magazyn ETA Baza (Materiały)', results.bazaMaterials || [], <Package size={14} className="text-emerald-500" />, 'bazaMaterial')}
                    {renderSection('Beczki i Płyny', results.bazaBarrels || [], <Droplets size={14} className="text-purple-500" />, 'bazaBarrel')}
                    {renderSection('Bębny i Szpule Kablowe', results.bazaDrums || [], <Disc size={14} className="text-cyan-500" />, 'bazaDrum')}
                    {renderSection('Części Samochodowe (Katalog)', results.bazaParts || [], <Wrench size={14} className="text-amber-400" />, 'bazaPart')}
                  </>
                )}
                {renderSection('Zgłoszenia ETA Gwarancje', results.warrantyTickets || [], <ShieldCheck size={14} className="text-emerald-500" />, 'warrantyTicket')}
                {renderSection('Klienci', results.clients || [], <Users size={14} />, 'client')}
                {renderSection('Zamówienia', results.orders || [], <ShoppingCart size={14} />, 'order')}
                {renderSection('Dokumenty', results.documents || [], <FileText size={14} />, 'document')}
                {renderSection('Produkty', results.products || [], <Package size={14} />, 'product')}
                {renderSection('Oprogramowanie', results.software || [], <Code size={14} />, 'software')}
                {renderSection('Usterki', results.issues || [], <AlertCircle size={14} />, 'issue')}
                {renderSection('Komponenty', results.components || [], <Layers size={14} />, 'component')}
                {renderSection('Dostawy', results.deliveries || [], <Truck size={14} />, 'delivery')}
                {renderSection('Szafki (Magazyn)', results.cabinets || [], <Package size={14} />, 'cabinet')}
                {renderSection('Testy', results.tests || [], <ClipboardCheck size={14} />, 'test')}
                {renderSection('Realizacje Testów', results.testExecutions || [], <ClipboardCheck size={14} />, 'testExecution')}
                {renderSection('Schematy Gantta', results.gantt || [], <Layers size={14} />, 'gantt')}
                {!isBazaContext && (
                  <>
                    {renderSection('Flota: Pojazdy, Koparki i Przyczepy', results.bazaVehicles || [], <Car size={14} className="text-amber-500" />, 'bazaVehicle')}
                    {renderSection('Magazyn ETA Baza (Materiały)', results.bazaMaterials || [], <Package size={14} className="text-emerald-500" />, 'bazaMaterial')}
                    {renderSection('Beczki i Płyny', results.bazaBarrels || [], <Droplets size={14} className="text-purple-500" />, 'bazaBarrel')}
                    {renderSection('Bębny i Szpule Kablowe', results.bazaDrums || [], <Disc size={14} className="text-cyan-500" />, 'bazaDrum')}
                    {renderSection('Części Samochodowe (Katalog)', results.bazaParts || [], <Wrench size={14} className="text-amber-400" />, 'bazaPart')}
                  </>
                )}
              </>
            )}
          </div>
          
          <div className="px-4 py-2 border-t border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500 flex justify-between bg-neutral-50 dark:bg-neutral-900/50">
            <div>Strzałki do nawigacji</div>
            <div>Enter aby wybrać</div>
            <div>ESC aby wyjść</div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default GlobalSearch;
