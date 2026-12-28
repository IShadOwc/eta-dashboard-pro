import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Map as MapIcon, Search, Plus, MousePointer2, Square, Circle, Minus,
  Building2, Fence, DoorOpen, Type, Trash2, Copy, ZoomIn, ZoomOut,
  RotateCcw, Grid, Car, Droplets, Disc, Package, ExternalLink,
  Layers, Check, X, Unlink, Link2, Save, Edit3
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  bApi, useBazaMeta, cardCls, inputCls, labelCls, btnPrimary, btnSecondary, fmtNum, errMsg
} from '../../components/baza/bazaCommon';

const TOOLS = [
  { id: 'select', label: 'Wybierz / Przesuń', icon: MousePointer2, hint: 'Kliknij obiekt aby zaznaczyć, przeciągnij aby przesunąć lub złap uchwyt rozmiaru' },
  { id: 'building', label: 'Budynek / Hala', icon: Building2, defaultColor: '#3b82f6', hint: 'Przeciągnij na mapie aby narysować budynek, halę lub wiatę' },
  { id: 'yard', label: 'Plac / Strefa', icon: Square, defaultColor: '#10b981', hint: 'Przeciągnij aby wyznaczyć plac lub strefę składowania na zewnątrz' },
  { id: 'rect', label: 'Kwadrat / Rzecz', icon: Package, defaultColor: '#f59e0b', hint: 'Przeciągnij aby dodać kwadrat / paletę / kontener / regał' },
  { id: 'circle', label: 'Koło / Bęben', icon: Circle, defaultColor: '#06b6d4', hint: 'Przeciągnij aby dodać okrągły obiekt (np. bęben kablowy, zbiornik)' },
  { id: 'fence', label: 'Płot / Ogrodzenie', icon: Fence, defaultColor: '#94a3b8', hint: 'Przeciągnij od punktu A do punktu B aby narysować płot lub ścianę' },
  { id: 'gate', label: 'Brama', icon: DoorOpen, defaultColor: '#eab308', hint: 'Przeciągnij od punktu A do B aby narysować bramę wjazdową' },
  { id: 'road', label: 'Droga / Plac', icon: Minus, defaultColor: '#475569', hint: 'Przeciągnij aby narysować drogę dojazdową' },
  { id: 'text', label: 'Napis', icon: Type, defaultColor: '#e2e8f0', hint: 'Kliknij na mapie aby dodać etykietę tekstową' }
];

const COLOR_SWATCHES = [
  '#3b82f6', '#10b981', '#f59e0b', '#06b6d4', '#8b5cf6',
  '#ef4444', '#ec4899', '#eab308', '#64748b', '#94a3b8'
];

const parseMeta = (raw) => {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(raw); } catch { return {}; }
};

const snapVal = (v, enabled, step = 1) => (enabled ? Math.round(v / step) * step : Math.round(v * 10) / 10);

const BazaMap2DPage = () => {
  const { can } = useBazaMeta();
  const canMapWrite = can('map_write');
  const [searchParams] = useSearchParams();
  const focusKey = searchParams.get('focus');

  const svgRef = useRef(null);
  const [mapData, setMapData] = useState({ zones: [], vehicles: [], barrels: [], drums: [], materials: [] });
  const [loading, setLoading] = useState(true);

  const [tool, setTool] = useState('select');
  const [snapGrid, setSnapGrid] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [search, setSearch] = useState('');

  const [selectedId, setSelectedId] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [savingProp, setSavingProp] = useState(false);

  // Stan rysowania / przeciągania na żywo
  const [dragState, setDragState] = useState(null);
  // dragState: { mode: 'draw' | 'move' | 'resize' | 'p1' | 'p2', ... }

  // Modal / panel przypinania rzeczy do strefy
  const [assignFilterKind, setAssignFilterKind] = useState('all');
  const [assignSearch, setAssignSearch] = useState('');
  const [showAssignPanel, setShowAssignPanel] = useState(false);

  const load = async () => {
    try {
      setLoading(true);
      const res = await bApi.get('/map2d');
      setMapData(res.data || { zones: [], vehicles: [], barrels: [], drums: [], materials: [] });
    } catch (e) {
      toast.error(errMsg(e, 'Błąd ładowania Mapy 2D'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // Znormalizowana lista kształtów z meta
  const shapes = useMemo(() => {
    return (mapData.zones || []).map((z) => {
      const meta = parseMeta(z.meta_json);
      let shapeType = z.shape_type || 'rect';
      if (!z.shape_type) {
        if (['warehouse', 'workshop', 'barrels', 'office'].includes(z.zone_type)) shapeType = 'building';
        else if (['yard', 'drums', 'parking_cars', 'parking_heavy'].includes(z.zone_type)) shapeType = 'yard';
      }
      return {
        ...z,
        x: Number(z.x || 0),
        y: Number(z.y || 0),
        width: Number(z.width || 10),
        height: Number(z.height || 10),
        rotation: Number(z.rotation || 0),
        shape_type: shapeType,
        meta
      };
    });
  }, [mapData.zones]);

  // Wszystkie elementy z bazy (pojazdy, beczki, bębny, materiały)
  const allItems = useMemo(() => {
    const list = [];
    (mapData.vehicles || []).forEach((v) => list.push({ ...v, uid: `vehicle-${v.id}` }));
    (mapData.barrels || []).forEach((b) => list.push({ ...b, uid: `barrel-${b.id}` }));
    (mapData.drums || []).forEach((d) => list.push({ ...d, uid: `drum-${d.id}` }));
    (mapData.materials || []).forEach((m) => list.push({ ...m, uid: `material-${m.id}` }));
    return list;
  }, [mapData]);

  // Grupowanie przypiętych rzeczy per strefa (zone_id)
  const itemsByZone = useMemo(() => {
    const map = new Map();
    allItems.forEach((it) => {
      if (!it.zone_id) return;
      if (!map.has(it.zone_id)) map.set(it.zone_id, []);
      map.get(it.zone_id).push(it);
    });
    return map;
  }, [allItems]);

  // Obsługa parametru ?focus=vehicle-4 itp.
  useEffect(() => {
    if (!focusKey || allItems.length === 0) return;
    const found = allItems.find((i) => i.uid === focusKey);
    if (found?.zone_id) {
      setSelectedId(found.zone_id);
      setSearch(found.label || '');
    }
  }, [focusKey, allItems]);

  const selectedShape = useMemo(
    () => shapes.find((s) => s.id === selectedId) || null,
    [shapes, selectedId]
  );

  useEffect(() => {
    if (selectedShape) {
      setEditDraft({
        name: selectedShape.name || '',
        code: selectedShape.code || '',
        color: selectedShape.color || '#3b82f6',
        shape_type: selectedShape.shape_type || 'rect',
        x: selectedShape.x,
        y: selectedShape.y,
        width: selectedShape.width,
        height: selectedShape.height,
        rotation: selectedShape.rotation || 0,
        description: selectedShape.description || '',
        meta: { ...(selectedShape.meta || {}) }
      });
    } else {
      setEditDraft(null);
      setShowAssignPanel(false);
    }
  }, [selectedShape?.id, selectedShape?.updated_at]);

  // Wyszukiwanie: które strefy zawierają szukany obiekt lub pasują nazwą
  const searchMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return { zoneIds: new Set(), items: [] };
    const matchedItems = allItems.filter((it) =>
      `${it.label} ${it.sublabel || ''}`.toLowerCase().includes(q)
    );
    const zoneIds = new Set();
    matchedItems.forEach((it) => { if (it.zone_id) zoneIds.add(it.zone_id); });
    shapes.forEach((s) => {
      if (`${s.name} ${s.code} ${s.description || ''}`.toLowerCase().includes(q)) {
        zoneIds.add(s.id);
      }
      if (s.meta?.linked_kind && s.meta?.linked_id) {
        const linked = allItems.find((i) => i.kind === s.meta.linked_kind && i.id === Number(s.meta.linked_id));
        if (linked && `${linked.label} ${linked.sublabel || ''}`.toLowerCase().includes(q)) {
          zoneIds.add(s.id);
        }
      }
    });
    return { zoneIds, items: matchedItems };
  }, [search, allItems, shapes]);

  // Przelicz współrzędne kursora na SVG (viewBox 0..100 x 0..64)
  const getSvgCoords = useCallback((e) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 64;
    return {
      x: Math.max(0, Math.min(100, snapVal(x, snapGrid, 1))),
      y: Math.max(0, Math.min(64, snapVal(y, snapGrid, 1)))
    };
  }, [snapGrid]);

  const loadGliwicePreset = async () => {
    if (!window.confirm('Załadować gotowy plan placu ETA Gliwice (DK 44 / ul. Gliwicka) ze zdjęcia satelitarnego? Zastąpi to obecne kształty na mapie (przypisane zasoby w bazie pozostaną nietknięte).')) return;
    try {
      await bApi.post('/map2d/preset-gliwice');
      toast.success('Załadowano rzeczywisty plan placu ETA Gliwice (DK 44)');
      setSelectedId(null);
      load();
    } catch (e) {
      toast.error(errMsg(e, 'Błąd ładowania szablonu'));
    }
  };

  // Zapis geometrii kształtu po puszczeniu myszy
  const persistShapeGeometry = async (shapeId, patch) => {
    setMapData((prev) => ({
      ...prev,
      zones: prev.zones.map((z) => (z.id === shapeId ? { ...z, ...patch } : z))
    }));
    try {
      await bApi.put(`/map2d/zones/${shapeId}`, patch);
    } catch (e) {
      toast.error(errMsg(e, 'Błąd zapisu pozycji obiektu'));
      load();
    }
  };

  // Start rysowania na pustym tle
  const handleCanvasMouseDown = (e) => {
    if (e.button !== 0) return;
    const pt = getSvgCoords(e);

    if (tool === 'select') {
      setSelectedId(null);
      return;
    }

    if (!canMapWrite) {
      toast.error('Brak uprawnień do edycji planu 2D');
      return;
    }

    if (tool === 'text') {
      createNewShape('text', pt.x, pt.y, 12, 4, { x2: pt.x + 12, y2: pt.y });
      return;
    }

    setDragState({
      mode: 'draw',
      shapeType: tool,
      startX: pt.x,
      startY: pt.y,
      curX: pt.x,
      curY: pt.y
    });
  };

  // Start przesuwania istniejącego obiektu
  const handleShapeMouseDown = (e, shape) => {
    e.stopPropagation();
    setSelectedId(shape.id);
    if (tool !== 'select' || !canMapWrite) return;
    const pt = getSvgCoords(e);
    setDragState({
      mode: 'move',
      shapeId: shape.id,
      shapeType: shape.shape_type,
      startX: pt.x,
      startY: pt.y,
      origX: shape.x,
      origY: shape.y,
      origW: shape.width,
      origH: shape.height,
      origMeta: shape.meta || {},
      curX: pt.x,
      curY: pt.y
    });
  };

  // Start zmiany rozmiaru lub przeciągania końca linii (płotu/bramy)
  const handleHandleMouseDown = (e, shape, handleMode) => {
    e.stopPropagation();
    if (!canMapWrite) return;
    const pt = getSvgCoords(e);
    setDragState({
      mode: handleMode, // 'resize' | 'p1' | 'p2'
      shapeId: shape.id,
      shapeType: shape.shape_type,
      startX: pt.x,
      startY: pt.y,
      origX: shape.x,
      origY: shape.y,
      origW: shape.width,
      origH: shape.height,
      origMeta: shape.meta || {},
      curX: pt.x,
      curY: pt.y
    });
  };

  const handleCanvasMouseMove = (e) => {
    if (!dragState) return;
    const pt = getSvgCoords(e);
    setDragState((prev) => (prev ? { ...prev, curX: pt.x, curY: pt.y } : null));
  };

  const createNewShape = async (shapeType, x, y, width, height, meta = {}) => {
    const toolDef = TOOLS.find((t) => t.id === shapeType) || TOOLS[1];
    const defaultNames = {
      building: 'Nowy budynek / hala',
      yard: 'Plac / strefa zewnętrzna',
      rect: 'Obiekt / Paleta',
      circle: 'Bęben / Zbiornik',
      fence: 'Płot / Ogrodzenie',
      gate: 'Brama wjazdowa',
      road: 'Droga dojazdowa',
      text: 'Etykieta'
    };
    try {
      const res = await bApi.post('/map2d/zones', {
        name: defaultNames[shapeType] || 'Obiekt',
        code: `${shapeType.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-3)}`,
        zone_type: shapeType,
        shape_type: shapeType,
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        width: Math.max(2, Math.round(width * 10) / 10),
        height: Math.max(2, Math.round(height * 10) / 10),
        color: toolDef.defaultColor || '#3b82f6',
        meta_json: meta
      });
      setMapData((prev) => ({ ...prev, zones: [...prev.zones, res.data] }));
      setSelectedId(res.data.id);
      setTool('select');
      toast.success(`Dodano: ${res.data.name}`);
    } catch (err) {
      toast.error(errMsg(err, 'Błąd dodawania obiektu'));
    }
  };

  const handleCanvasMouseUp = () => {
    if (!dragState) return;
    const d = dragState;
    setDragState(null);

    if (d.mode === 'draw') {
      const isLine = d.shapeType === 'fence' || d.shapeType === 'gate';
      if (isLine) {
        const dist = Math.hypot(d.curX - d.startX, d.curY - d.startY);
        const x2 = dist < 2 ? Math.min(98, d.startX + 18) : d.curX;
        const y2 = dist < 2 ? d.startY : d.curY;
        createNewShape(d.shapeType, d.startX, d.startY, Math.abs(x2 - d.startX) || 2, Math.abs(y2 - d.startY) || 2, { x2, y2 });
      } else {
        const x = Math.min(d.startX, d.curX);
        const y = Math.min(d.startY, d.curY);
        const w = Math.abs(d.curX - d.startX);
        const h = Math.abs(d.curY - d.startY);
        const finalW = w < 2 ? (d.shapeType === 'circle' ? 7 : d.shapeType === 'rect' ? 8 : 18) : w;
        const finalH = h < 2 ? (d.shapeType === 'circle' ? 7 : d.shapeType === 'rect' ? 6 : 12) : h;
        createNewShape(d.shapeType, x, y, finalW, finalH, {});
      }
      return;
    }

    const dx = d.curX - d.startX;
    const dy = d.curY - d.startY;
    if (Math.abs(dx) < 0.2 && Math.abs(dy) < 0.2) return;

    if (d.mode === 'move') {
      const isLine = d.shapeType === 'fence' || d.shapeType === 'gate';
      if (isLine) {
        const oldX2 = Number(d.origMeta.x2 ?? (d.origX + d.origW));
        const oldY2 = Number(d.origMeta.y2 ?? d.origY);
        persistShapeGeometry(d.shapeId, {
          x: Math.max(0, Math.min(100, d.origX + dx)),
          y: Math.max(0, Math.min(64, d.origY + dy)),
          meta_json: {
            ...d.origMeta,
            x2: Math.max(0, Math.min(100, oldX2 + dx)),
            y2: Math.max(0, Math.min(64, oldY2 + dy))
          }
        });
      } else {
        persistShapeGeometry(d.shapeId, {
          x: Math.max(0, Math.min(100 - d.origW, d.origX + dx)),
          y: Math.max(0, Math.min(64 - d.origH, d.origY + dy))
        });
      }
    } else if (d.mode === 'resize') {
      const newW = Math.max(3, d.origW + dx);
      const newH = d.shapeType === 'circle' ? newW : Math.max(3, d.origH + dy);
      persistShapeGeometry(d.shapeId, { width: newW, height: newH });
    } else if (d.mode === 'p1') {
      persistShapeGeometry(d.shapeId, { x: d.curX, y: d.curY });
    } else if (d.mode === 'p2') {
      persistShapeGeometry(d.shapeId, { meta_json: { ...d.origMeta, x2: d.curX, y2: d.curY } });
    }
  };

  // Zapis właściwości z panelu bocznego
  const saveProperties = async () => {
    if (!selectedShape || !editDraft) return;
    setSavingProp(true);
    try {
      const payload = {
        name: editDraft.name,
        code: editDraft.code,
        color: editDraft.color,
        shape_type: editDraft.shape_type,
        x: Number(editDraft.x),
        y: Number(editDraft.y),
        width: Number(editDraft.width),
        height: Number(editDraft.height),
        rotation: Number(editDraft.rotation || 0),
        description: editDraft.description,
        meta_json: editDraft.meta
      };
      const res = await bApi.put(`/map2d/zones/${selectedShape.id}`, payload);
      setMapData((prev) => ({
        ...prev,
        zones: prev.zones.map((z) => (z.id === selectedShape.id ? res.data : z))
      }));
      toast.success('Zapisano obiekt na planie');
    } catch (e) {
      toast.error(errMsg(e, 'Błąd zapisu'));
    } finally {
      setSavingProp(false);
    }
  };

  const duplicateSelected = async () => {
    if (!selectedShape || !canMapWrite) return;
    const isLine = selectedShape.shape_type === 'fence' || selectedShape.shape_type === 'gate';
    const meta = { ...(selectedShape.meta || {}) };
    if (isLine) {
      meta.x2 = Math.min(98, Number(meta.x2 ?? selectedShape.x + 15) + 3);
      meta.y2 = Math.min(62, Number(meta.y2 ?? selectedShape.y) + 3);
    }
    try {
      const res = await bApi.post('/map2d/zones', {
        name: `${selectedShape.name} (kopia)`,
        code: `${selectedShape.code}-K`,
        zone_type: selectedShape.zone_type,
        shape_type: selectedShape.shape_type,
        x: Math.min(95, selectedShape.x + 3),
        y: Math.min(60, selectedShape.y + 3),
        width: selectedShape.width,
        height: selectedShape.height,
        rotation: selectedShape.rotation,
        color: selectedShape.color,
        description: selectedShape.description,
        meta_json: meta
      });
      setMapData((prev) => ({ ...prev, zones: [...prev.zones, res.data] }));
      setSelectedId(res.data.id);
      toast.success('Zduplikowano obiekt');
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const deleteSelected = async () => {
    if (!selectedShape || !canMapWrite) return;
    if (!window.confirm(`Usunąć obiekt „${selectedShape.name}” z planu 2D?`)) return;
    try {
      await bApi.delete(`/map2d/zones/${selectedShape.id}`);
      setMapData((prev) => ({ ...prev, zones: prev.zones.filter((z) => z.id !== selectedShape.id) }));
      setSelectedId(null);
      toast.success('Usunięto z planu');
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  // Przypięcie / odpięcie rzeczy z bazy do zaznaczonej strefy
  const toggleItemInZone = async (item, targetZoneId) => {
    try {
      await bApi.put('/map2d/pin', {
        kind: item.kind,
        id: item.id,
        zone_id: targetZoneId,
        x: null,
        y: null
      });
      toast.success(targetZoneId ? `Przypisano ${item.label}` : `Odpięto ${item.label}`);
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  // Pomocnicza funkcja obliczająca aktualną pozycję podczas przeciągania
  const getLiveShape = (s) => {
    if (!dragState || dragState.shapeId !== s.id) return s;
    const dx = dragState.curX - dragState.startX;
    const dy = dragState.curY - dragState.startY;
    const isLine = s.shape_type === 'fence' || s.shape_type === 'gate';
    if (dragState.mode === 'move') {
      if (isLine) {
        return {
          ...s,
          x: s.x + dx,
          y: s.y + dy,
          meta: {
            ...s.meta,
            x2: Number(s.meta.x2 ?? s.x + s.width) + dx,
            y2: Number(s.meta.y2 ?? s.y) + dy
          }
        };
      }
      return { ...s, x: s.x + dx, y: s.y + dy };
    }
    if (dragState.mode === 'resize') {
      const nw = Math.max(3, s.width + dx);
      return { ...s, width: nw, height: s.shape_type === 'circle' ? nw : Math.max(3, s.height + dy) };
    }
    if (dragState.mode === 'p1') return { ...s, x: dragState.curX, y: dragState.curY };
    if (dragState.mode === 'p2') return { ...s, meta: { ...s.meta, x2: dragState.curX, y2: dragState.curY } };
    return s;
  };

  // Sortowanie warstw renderowania: drogi -> place -> budynki -> kwadraty/koła -> płoty/bramy -> napisy
  const sortedShapes = useMemo(() => {
    const order = { road: 1, yard: 2, building: 3, rect: 4, circle: 5, fence: 6, gate: 7, text: 8 };
    return [...shapes].sort((a, b) => (order[a.shape_type] || 3) - (order[b.shape_type] || 3));
  }, [shapes]);

  const zoneItems = selectedShape ? (itemsByZone.get(selectedShape.id) || []) : [];

  const availableToAssign = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    return allItems
      .filter((it) => assignFilterKind === 'all' || it.kind === assignFilterKind)
      .filter((it) => !q || `${it.label} ${it.sublabel || ''}`.toLowerCase().includes(q))
      .slice(0, 60);
  }, [allItems, assignFilterKind, assignSearch]);

  const itemHref = (it) => {
    if (it.kind === 'vehicle') return `/baza/fleet/${it.id}`;
    if (it.kind === 'barrel') return '/baza/barrels';
    if (it.kind === 'drum') return '/baza/drums';
    return '/baza/warehouse';
  };

  const kindBadge = (kind) => {
    if (kind === 'vehicle') return { icon: Car, cls: 'text-indigo-500 bg-indigo-500/10', label: 'Pojazd' };
    if (kind === 'barrel') return { icon: Droplets, cls: 'text-violet-500 bg-violet-500/10', label: 'Beczka' };
    if (kind === 'drum') return { icon: Disc, cls: 'text-cyan-500 bg-cyan-500/10', label: 'Bęben' };
    return { icon: Package, cls: 'text-emerald-500 bg-emerald-500/10', label: 'Materiał' };
  };

  const activeToolObj = TOOLS.find((t) => t.id === tool);

  return (
    <div className="space-y-4">
      {/* Nagłówek */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <MapIcon className="w-6 h-6 text-amber-500" />
            Plan 2D Bazy, Placu i Magazynu
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Rozrysuj budynki, płoty, bramy, place zewnętrzne, bębny i palety — bez kropek, z przypisaniem zasobów do miejsc.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Szukaj na mapie (np. Crafter, YKY, 5W-30)..."
              className={`${inputCls} pl-9 w-64`}
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-200">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-center rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-0.5">
            <button onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.15).toFixed(2)))} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800" title="Oddal">
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs font-bold tabular-nums">{Math.round(zoom * 100)}%</span>
            <button onClick={() => setZoom((z) => Math.min(2, +(z + 0.15).toFixed(2)))} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800" title="Przybliż">
              <ZoomIn className="w-4 h-4" />
            </button>
            <button onClick={() => setZoom(1)} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800" title="Reset widoku">
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            onClick={() => setSnapGrid((v) => !v)}
            className={`px-2.5 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
              snapGrid
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-300'
                : 'border-neutral-200 dark:border-neutral-700 text-neutral-500'
            }`}
            title="Przyciąganie do siatki"
          >
            <Grid className="w-3.5 h-3.5" /> Siatka
          </button>
          {canMapWrite && (
            <button
              onClick={loadGliwicePreset}
              className={btnPrimary}
              title="Wczytaj gotowy plan placu ETA Gliwice przy DK 44"
            >
              <MapIcon className="w-3.5 h-3.5" /> Plan Bazy Gliwice (DK 44)
            </button>
          )}
        </div>
      </div>

      {/* Pasek narzędzi rysowania */}
      {canMapWrite && (
        <div className={`${cardCls} p-2.5 flex flex-wrap items-center gap-1.5`}>
          {TOOLS.map((t) => {
            const Icon = t.icon;
            const active = tool === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTool(t.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  active
                    ? 'bg-amber-500 text-neutral-950 shadow-sm'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
          {activeToolObj?.hint && (
            <span className="ml-auto text-[11px] text-neutral-500 dark:text-neutral-400 hidden xl:inline pr-2">
              {activeToolObj.hint}
            </span>
          )}
        </div>
      )}

      {/* Główny układ: Canvas 2D + Panel boczny */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Płótno SVG */}
        <div className={`${cardCls} xl:col-span-8 p-3 overflow-auto bg-neutral-950/95 border-neutral-800`}>
          <div style={{ width: `${zoom * 100}%`, minWidth: '100%', transition: 'width 0.15s ease-out' }}>
            <svg
              ref={svgRef}
              viewBox="0 0 100 64"
              onMouseDown={handleCanvasMouseDown}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={handleCanvasMouseUp}
              onMouseLeave={handleCanvasMouseUp}
              className={`w-full h-auto rounded-xl select-none bg-[#0f141c] border border-neutral-800 ${
                tool === 'select' ? 'cursor-default' : 'cursor-crosshair'
              }`}
            >
              <defs>
                <pattern id="bazaGridSmall" width="2" height="2" patternUnits="userSpaceOnUse">
                  <path d="M 2 0 L 0 0 0 2" fill="none" stroke="rgba(148,163,184,0.08)" strokeWidth="0.12" />
                </pattern>
                <pattern id="bazaGridBig" width="10" height="10" patternUnits="userSpaceOnUse">
                  <rect width="10" height="10" fill="url(#bazaGridSmall)" />
                  <path d="M 10 0 L 0 0 0 10" fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="0.18" />
                </pattern>
                <pattern id="roofHatch" width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <line x1="0" y1="0" x2="0" y2="2.4" stroke="rgba(255,255,255,0.08)" strokeWidth="0.35" />
                </pattern>
              </defs>

              {/* Tło z siatką */}
              <rect x="0" y="0" width="100" height="64" fill="url(#bazaGridBig)" />

              {/* Render kształtów */}
              {sortedShapes.map((rawShape) => {
                const s = getLiveShape(rawShape);
                const isSelected = selectedId === s.id;
                const isMatched = searchMatches.zoneIds.has(s.id);
                const assigned = itemsByZone.get(s.id) || [];
                const col = s.color || '#3b82f6';
                const linkedItem = s.meta?.linked_kind && s.meta?.linked_id
                  ? allItems.find((i) => i.kind === s.meta.linked_kind && i.id === Number(s.meta.linked_id))
                  : null;

                // 1. PŁOT / OGRODZENIE
                if (s.shape_type === 'fence') {
                  const x2 = Number(s.meta.x2 ?? (s.x + s.width));
                  const y2 = Number(s.meta.y2 ?? s.y);
                  const len = Math.hypot(x2 - s.x, y2 - s.y);
                  const posts = Math.max(2, Math.floor(len / 3));
                  const mx = (s.x + x2) / 2;
                  const my = (s.y + y2) / 2;
                  return (
                    <g key={s.id} onMouseDown={(e) => handleShapeMouseDown(e, s)} className="cursor-move">
                      <line x1={s.x} y1={s.y} x2={x2} y2={y2} stroke="transparent" strokeWidth="2.4" />
                      <line
                        x1={s.x} y1={s.y} x2={x2} y2={y2}
                        stroke={isSelected ? '#f59e0b' : col}
                        strokeWidth="0.55"
                        strokeDasharray="1.4 0.7"
                      />
                      {Array.from({ length: posts + 1 }).map((_, idx) => {
                        const t = idx / posts;
                        return (
                          <circle
                            key={idx}
                            cx={s.x + (x2 - s.x) * t}
                            cy={s.y + (y2 - s.y) * t}
                            r="0.45"
                            fill={isSelected ? '#f59e0b' : col}
                          />
                        );
                      })}
                      {s.name && s.name !== 'Płot / Ogrodzenie' && (
                        <text x={mx} y={my - 1} textAnchor="middle" fill="#cbd5e1" fontSize="1.6" fontWeight="600">
                          {s.name}
                        </text>
                      )}
                      {isSelected && canMapWrite && (
                        <>
                          <circle cx={s.x} cy={s.y} r="1.1" fill="#f59e0b" stroke="#0f141c" strokeWidth="0.3" className="cursor-pointer" onMouseDown={(e) => handleHandleMouseDown(e, s, 'p1')} />
                          <circle cx={x2} cy={y2} r="1.1" fill="#f59e0b" stroke="#0f141c" strokeWidth="0.3" className="cursor-pointer" onMouseDown={(e) => handleHandleMouseDown(e, s, 'p2')} />
                        </>
                      )}
                    </g>
                  );
                }

                // 2. BRAMA WJAZDOWA
                if (s.shape_type === 'gate') {
                  const x2 = Number(s.meta.x2 ?? (s.x + s.width));
                  const y2 = Number(s.meta.y2 ?? s.y);
                  const mx = (s.x + x2) / 2;
                  const my = (s.y + y2) / 2;
                  return (
                    <g key={s.id} onMouseDown={(e) => handleShapeMouseDown(e, s)} className="cursor-move">
                      <line x1={s.x} y1={s.y} x2={x2} y2={y2} stroke="transparent" strokeWidth="2.8" />
                      <line x1={s.x} y1={s.y} x2={x2} y2={y2} stroke={isSelected ? '#ffffff' : col} strokeWidth="1.2" strokeLinecap="round" />
                      <line x1={s.x} y1={s.y} x2={x2} y2={y2} stroke="#0f141c" strokeWidth="0.4" strokeDasharray="1.2 1.2" />
                      <rect x={mx - 4.5} y={my - 2.6} width="9" height="2.2" rx="0.5" fill="#0f141c" stroke={col} strokeWidth="0.2" />
                      <text x={mx} y={my - 1.1} textAnchor="middle" fill={col} fontSize="1.45" fontWeight="700">
                        {s.name || 'BRAMA'}
                      </text>
                      {isSelected && canMapWrite && (
                        <>
                          <circle cx={s.x} cy={s.y} r="1.1" fill="#f59e0b" stroke="#0f141c" strokeWidth="0.3" className="cursor-pointer" onMouseDown={(e) => handleHandleMouseDown(e, s, 'p1')} />
                          <circle cx={x2} cy={y2} r="1.1" fill="#f59e0b" stroke="#0f141c" strokeWidth="0.3" className="cursor-pointer" onMouseDown={(e) => handleHandleMouseDown(e, s, 'p2')} />
                        </>
                      )}
                    </g>
                  );
                }

                // 3. NAPIS / ETYKIETA
                if (s.shape_type === 'text') {
                  return (
                    <g key={s.id} onMouseDown={(e) => handleShapeMouseDown(e, s)} className="cursor-move">
                      <text
                        x={s.x} y={s.y}
                        fill={isSelected ? '#f59e0b' : col}
                        fontSize="2.3"
                        fontWeight="700"
                      >
                        {s.name}
                      </text>
                    </g>
                  );
                }

                // 4. KOŁO / BĘBEN / ZBIORNIK
                if (s.shape_type === 'circle') {
                  const r = Math.max(1.5, s.width / 2);
                  const cx = s.x + r;
                  const cy = s.y + r;
                  return (
                    <g key={s.id} onMouseDown={(e) => handleShapeMouseDown(e, s)} className="cursor-move">
                      <circle
                        cx={cx} cy={cy} r={r}
                        fill={`${col}30`}
                        stroke={isMatched ? '#f59e0b' : (isSelected ? '#ffffff' : col)}
                        strokeWidth={isSelected || isMatched ? '0.65' : '0.4'}
                      />
                      <circle cx={cx} cy={cy} r={r * 0.35} fill="none" stroke={col} strokeWidth="0.25" opacity="0.7" />
                      <text x={cx} y={cy + 0.4} textAnchor="middle" fill="#f8fafc" fontSize={Math.min(2, Math.max(1.2, r * 0.42))} fontWeight="700">
                        {(linkedItem?.label || s.name).slice(0, 16)}
                      </text>
                      {assigned.length > 0 && (
                        <text x={cx} y={cy + r - 0.9} textAnchor="middle" fill="#cbd5e1" fontSize="1.25" fontWeight="600">
                          {assigned.length} szt.
                        </text>
                      )}
                      {isSelected && canMapWrite && (
                        <rect
                          x={s.x + s.width - 1.1} y={s.y + s.width - 1.1}
                          width="2.2" height="2.2" rx="0.4"
                          fill="#f59e0b" stroke="#0f141c" strokeWidth="0.3"
                          className="cursor-nwse-resize"
                          onMouseDown={(e) => handleHandleMouseDown(e, s, 'resize')}
                        />
                      )}
                    </g>
                  );
                }

                // 5. BUDYNEK / PLAC / DROGA / KWADRAT (PROSTOKĄT)
                const isBuilding = s.shape_type === 'building';
                const isYard = s.shape_type === 'yard';
                const isRoad = s.shape_type === 'road';
                const cx = s.x + s.width / 2;
                const cy = s.y + s.height / 2;

                const counts = {
                  vehicle: assigned.filter((i) => i.kind === 'vehicle').length,
                  barrel: assigned.filter((i) => i.kind === 'barrel').length,
                  drum: assigned.filter((i) => i.kind === 'drum').length,
                  material: assigned.filter((i) => i.kind === 'material').length
                };
                const badgeParts = [];
                if (counts.vehicle) badgeParts.push(`🚛 ${counts.vehicle}`);
                if (counts.barrel) badgeParts.push(`🛢 ${counts.barrel}`);
                if (counts.drum) badgeParts.push(`⚙ ${counts.drum}`);
                if (counts.material) badgeParts.push(`📦 ${counts.material}`);

                return (
                  <g
                    key={s.id}
                    transform={s.rotation ? `rotate(${s.rotation} ${cx} ${cy})` : undefined}
                    onMouseDown={(e) => handleShapeMouseDown(e, s)}
                    className="cursor-move"
                  >
                    <rect
                      x={s.x} y={s.y} width={s.width} height={s.height}
                      rx={isRoad ? '0.4' : isBuilding ? '0.8' : '1.1'}
                      fill={isRoad ? `${col}55` : isBuilding ? `${col}38` : isYard ? `${col}18` : `${col}30`}
                      stroke={isMatched ? '#f59e0b' : (isSelected ? '#ffffff' : col)}
                      strokeWidth={isSelected || isMatched ? '0.65' : (isBuilding ? '0.55' : '0.35')}
                      strokeDasharray={isYard ? '1.6 0.9' : undefined}
                    />
                    {isBuilding && (
                      <rect x={s.x} y={s.y} width={s.width} height={s.height} rx="0.8" fill="url(#roofHatch)" pointerEvents="none" />
                    )}
                    {isRoad && (
                      <line
                        x1={s.x + 1} y1={cy} x2={s.x + s.width - 1} y2={cy}
                        stroke="rgba(255,255,255,0.35)" strokeWidth="0.25" strokeDasharray="1.8 1.4"
                        pointerEvents="none"
                      />
                    )}

                    {/* Etykieta obiektu */}
                    {!isRoad && (
                      <>
                        <text
                          x={s.x + 1.2}
                          y={s.y + 2.6}
                          fill="#f8fafc"
                          fontSize={s.width < 10 ? '1.45' : '1.85'}
                          fontWeight="700"
                          pointerEvents="none"
                        >
                          {(linkedItem?.label || s.name).slice(0, Math.max(8, Math.floor(s.width * 1.1)))}
                        </text>
                        {linkedItem?.sublabel && s.height >= 6 && (
                          <text x={s.x + 1.2} y={s.y + 4.7} fill="#cbd5e1" fontSize="1.35" pointerEvents="none">
                            {linkedItem.sublabel.slice(0, 24)}
                          </text>
                        )}
                        {!linkedItem && s.description && s.height >= 8 && (
                          <text x={s.x + 1.2} y={s.y + 4.8} fill="#94a3b8" fontSize="1.3" pointerEvents="none">
                            {s.description.slice(0, Math.max(10, Math.floor(s.width * 1.3)))}
                          </text>
                        )}
                        {badgeParts.length > 0 && s.height >= 7 && (
                          <g pointerEvents="none">
                            <rect
                              x={s.x + 1}
                              y={s.y + s.height - 3.3}
                              width={Math.min(s.width - 2, badgeParts.join('  ').length * 1.05 + 2)}
                              height="2.4"
                              rx="0.6"
                              fill="rgba(15,20,28,0.82)"
                              stroke="rgba(148,163,184,0.3)"
                              strokeWidth="0.15"
                            />
                            <text x={s.x + 1.7} y={s.y + s.height - 1.6} fill="#e2e8f0" fontSize="1.35" fontWeight="600">
                              {badgeParts.join('  ')}
                            </text>
                          </g>
                        )}
                      </>
                    )}

                    {/* Uchwyt zmiany rozmiaru */}
                    {isSelected && canMapWrite && (
                      <rect
                        x={s.x + s.width - 1.1}
                        y={s.y + s.height - 1.1}
                        width="2.2"
                        height="2.2"
                        rx="0.4"
                        fill="#f59e0b"
                        stroke="#0f141c"
                        strokeWidth="0.3"
                        className="cursor-nwse-resize"
                        onMouseDown={(e) => handleHandleMouseDown(e, s, 'resize')}
                      />
                    )}
                  </g>
                );
              })}

              {/* Podgląd rysowanego kształtu na żywo */}
              {dragState?.mode === 'draw' && (
                (() => {
                  const d = dragState;
                  if (d.shapeType === 'fence' || d.shapeType === 'gate') {
                    return (
                      <line
                        x1={d.startX} y1={d.startY} x2={d.curX} y2={d.curY}
                        stroke="#f59e0b" strokeWidth="0.7" strokeDasharray="1.2 0.8"
                      />
                    );
                  }
                  const x = Math.min(d.startX, d.curX);
                  const y = Math.min(d.startY, d.curY);
                  const w = Math.abs(d.curX - d.startX);
                  const h = Math.abs(d.curY - d.startY);
                  if (d.shapeType === 'circle') {
                    const r = Math.max(1.5, Math.max(w, h) / 2);
                    return <circle cx={x + r} cy={y + r} r={r} fill="rgba(245,158,11,0.2)" stroke="#f59e0b" strokeWidth="0.5" strokeDasharray="1 0.8" />;
                  }
                  return <rect x={x} y={y} width={w} height={h} fill="rgba(245,158,11,0.2)" stroke="#f59e0b" strokeWidth="0.5" strokeDasharray="1 0.8" />;
                })()
              )}
            </svg>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 mt-2.5 text-[11px] text-neutral-400 px-1">
            <span>Obiektów na planie: <strong className="text-neutral-200">{shapes.length}</strong></span>
            <span>Wskazówka: kliknij budynek, plac lub kształt, aby zarządzać rzeczami w środku lub zmienić rozmiar uchwytem w rogu.</span>
          </div>
        </div>

        {/* Panel boczny: Właściwości zaznaczonego obiektu + Zasoby w strefie / Wyniki wyszukiwania */}
        <div className="xl:col-span-4 space-y-4">
          {/* Wyniki wyszukiwania */}
          {search.trim() && (
            <div className={`${cardCls} p-4`}>
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 mb-2">
                Wyniki wyszukiwania ({searchMatches.items.length})
              </h3>
              {searchMatches.items.length === 0 ? (
                <p className="text-xs text-neutral-500">Nie znaleziono pasujących zasobów.</p>
              ) : (
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                  {searchMatches.items.slice(0, 20).map((it) => {
                    const kb = kindBadge(it.kind);
                    const Icon = kb.icon;
                    const zone = shapes.find((z) => z.id === it.zone_id);
                    return (
                      <div
                        key={it.uid}
                        onClick={() => zone && setSelectedId(zone.id)}
                        className="flex items-center justify-between gap-2 p-2 rounded-xl bg-neutral-50 dark:bg-neutral-800/70 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span className={`p-1.5 rounded-lg ${kb.cls}`}><Icon className="w-3.5 h-3.5" /></span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-neutral-900 dark:text-white truncate">{it.label}</div>
                            <div className="text-[11px] text-neutral-500 truncate">
                              {zone ? `📍 ${zone.name}` : 'Nieprzypisane do strefy'} • {it.sublabel}
                            </div>
                          </div>
                        </div>
                        <Link to={itemHref(it)} onClick={(e) => e.stopPropagation()} className="text-neutral-400 hover:text-amber-500 shrink-0">
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Panel zaznaczonego obiektu */}
          {selectedShape && editDraft ? (
            <div className={`${cardCls} p-4 space-y-4`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400">
                    {TOOLS.find((t) => t.id === selectedShape.shape_type)?.label || selectedShape.shape_type}
                  </span>
                  <h2 className="text-base font-bold text-neutral-900 dark:text-white mt-1">{selectedShape.name}</h2>
                </div>
                {canMapWrite && (
                  <div className="flex items-center gap-1">
                    <button onClick={duplicateSelected} className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800" title="Duplikuj">
                      <Copy className="w-4 h-4" />
                    </button>
                    <button onClick={deleteSelected} className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10" title="Usuń obiekt">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Edycja właściwości */}
              {canMapWrite && (
                <div className="space-y-3 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                  <div>
                    <label className={labelCls}>Nazwa obiektu / strefy</label>
                    <input
                      value={editDraft.name}
                      onChange={(e) => setEditDraft((p) => ({ ...p, name: e.target.value }))}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Opis / co tu leży</label>
                    <input
                      value={editDraft.description}
                      onChange={(e) => setEditDraft((p) => ({ ...p, description: e.target.value }))}
                      placeholder="np. Palety z rurami, przyczepy, bębny..."
                      className={inputCls}
                    />
                  </div>

                  {/* Kolor */}
                  <div>
                    <label className={labelCls}>Kolor</label>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {COLOR_SWATCHES.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setEditDraft((p) => ({ ...p, color: c }))}
                          className={`w-6 h-6 rounded-lg border-2 transition-transform ${
                            editDraft.color === c ? 'border-white scale-110 ring-2 ring-amber-500' : 'border-transparent'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Obrót dla prostokątów */}
                  {['building', 'yard', 'rect', 'road'].includes(editDraft.shape_type) && (
                    <div>
                      <label className={labelCls}>Obrót: {editDraft.rotation || 0}°</label>
                      <input
                        type="range"
                        min="-180"
                        max="180"
                        step="5"
                        value={editDraft.rotation || 0}
                        onChange={(e) => setEditDraft((p) => ({ ...p, rotation: Number(e.target.value) }))}
                        className="w-full accent-amber-500"
                      />
                    </div>
                  )}

                  <button onClick={saveProperties} disabled={savingProp} className={`${btnPrimary} w-full justify-center`}>
                    <Save className="w-4 h-4" />
                    {savingProp ? 'Zapisywanie...' : 'Zapisz zmiany obiektu'}
                  </button>
                </div>
              )}

              {/* Rzeczy przypisane do tego budynku / placu / kształtu */}
              {!['fence', 'gate', 'road', 'text'].includes(selectedShape.shape_type) && (
                <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                      Co tu stoi / leży ({zoneItems.length})
                    </h3>
                    {canMapWrite && (
                      <button
                        onClick={() => setShowAssignPanel((v) => !v)}
                        className="text-xs font-semibold text-amber-500 hover:text-amber-400 flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> {showAssignPanel ? 'Zamknij listę' : 'Przypisz rzecz'}
                      </button>
                    )}
                  </div>

                  {showAssignPanel && canMapWrite && (
                    <div className="p-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 space-y-2">
                      <div className="flex gap-1">
                        {[
                          { id: 'all', label: 'Wszystko' },
                          { id: 'vehicle', label: 'Flota' },
                          { id: 'drum', label: 'Bębny' },
                          { id: 'barrel', label: 'Beczki' },
                          { id: 'material', label: 'Magazyn' }
                        ].map((k) => (
                          <button
                            key={k.id}
                            onClick={() => setAssignFilterKind(k.id)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                              assignFilterKind === k.id ? 'bg-amber-500 text-neutral-950' : 'text-neutral-500 hover:bg-neutral-200 dark:hover:bg-neutral-800'
                            }`}
                          >
                            {k.label}
                          </button>
                        ))}
                      </div>
                      <input
                        value={assignSearch}
                        onChange={(e) => setAssignSearch(e.target.value)}
                        placeholder="Filtruj po nazwie..."
                        className={`${inputCls} text-xs py-1.5`}
                      />
                      <div className="max-h-44 overflow-y-auto space-y-1">
                        {availableToAssign.map((it) => {
                          const inThisZone = it.zone_id === selectedShape.id;
                          return (
                            <div key={it.uid} className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-neutral-200/60 dark:hover:bg-neutral-800 text-xs">
                              <div className="min-w-0">
                                <div className="font-semibold text-neutral-800 dark:text-neutral-200 truncate">{it.label}</div>
                                <div className="text-[10px] text-neutral-500 truncate">{it.sublabel}</div>
                              </div>
                              <button
                                onClick={() => toggleItemInZone(it, inThisZone ? null : selectedShape.id)}
                                className={`px-2 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                                  inThisZone
                                    ? 'bg-red-500/15 text-red-500 hover:bg-red-500/25'
                                    : 'bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25'
                                }`}
                              >
                                {inThisZone ? 'Odepnij' : '+ Dodaj'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {zoneItems.length === 0 ? (
                    <p className="text-xs text-neutral-500 italic">Brak przypisanych rzeczy w tej strefie.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                      {zoneItems.map((it) => {
                        const kb = kindBadge(it.kind);
                        const Icon = kb.icon;
                        return (
                          <div key={it.uid} className="flex items-center justify-between gap-2 p-2 rounded-xl bg-neutral-50 dark:bg-neutral-800/60">
                            <div className="min-w-0 flex items-center gap-2">
                              <span className={`p-1.5 rounded-lg ${kb.cls}`}><Icon className="w-3.5 h-3.5" /></span>
                              <div className="min-w-0">
                                <Link to={itemHref(it)} className="text-xs font-bold text-neutral-900 dark:text-white hover:text-amber-500 truncate block">
                                  {it.label}
                                </Link>
                                <div className="text-[11px] text-neutral-500 truncate">{it.sublabel}</div>
                              </div>
                            </div>
                            {canMapWrite && (
                              <button
                                onClick={() => toggleItemInZone(it, null)}
                                className="p-1 rounded-lg text-neutral-400 hover:text-red-500 hover:bg-red-500/10 shrink-0"
                                title="Odepnij z tej strefy"
                              >
                                <Unlink className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className={`${cardCls} p-5 space-y-3`}>
              <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Jak korzystać z planu 2D?</h3>
              <ul className="text-xs text-neutral-600 dark:text-neutral-400 space-y-2 list-disc pl-4">
                <li>Wybierz narzędzie u góry (<strong>Budynek, Plac, Kwadrat, Koło, Płot, Brama</strong>) i przeciągnij na planie.</li>
                <li>W trybie <strong>Wybierz / Przesuń</strong> kliknij dowolny kształt, aby zmienić jego nazwę, kolor, rozmiar lub obrót.</li>
                <li>Kliknij budynek, plac, kwadrat lub koło i użyj <strong>+ Przypisz rzecz</strong>, aby przypisać materiały, bębny, beczki lub pojazdy bez zaśmiecania mapy kropkami.</li>
              </ul>
              <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800">
                <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-2">Strefy i obiekty na planie</div>
                <div className="space-y-1 max-h-64 overflow-y-auto">
                  {shapes.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => setSelectedId(s.id)}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800 text-left"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: s.color || '#3b82f6' }} />
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200 truncate">{s.name}</span>
                      </span>
                      <span className="text-[11px] text-neutral-500 shrink-0">
                        {(itemsByZone.get(s.id) || []).length > 0 ? `${(itemsByZone.get(s.id) || []).length} szt.` : ''}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default BazaMap2DPage;
