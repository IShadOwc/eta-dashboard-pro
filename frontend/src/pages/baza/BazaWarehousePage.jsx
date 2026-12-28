import React, { useEffect, useState, useMemo } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Package, Search, Plus, ArrowUpRight, ArrowDownLeft, RotateCcw, Building2,
  History, ShoppingBag, Printer, Trash2, MapPin, Edit3, X
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  bApi, useBazaMeta, cardCls, inputCls, labelCls, btnPrimary, btnSecondary,
  btnSuccess, BazaModal, fmtD, fmtNum, errMsg
} from '../../components/baza/bazaCommon';

const BazaWarehousePage = () => {
  const { can, meta } = useBazaMeta();
  const canWrite = can('warehouse_write');
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState('stock'); // 'stock' | 'sites' | 'history'
  const [materials, setMaterials] = useState([]);
  const [sitesSummary, setSitesSummary] = useState([]);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Wszystkie');
  const [onlyAvailable, setOnlyAvailable] = useState(true);

  const [selectedSite, setSelectedSite] = useState(null);
  const [histSearch, setHistSearch] = useState('');

  // Koszyk błyskawicznego wydania WZ / przyjęcia PZ / zwrotu ZW
  const [cartOpen, setCartOpen] = useState(searchParams.get('quick') === 'wz');
  const [cartMode, setCartMode] = useState('issue'); // 'issue' (WZ) | 'delivery' (PZ) | 'return' (ZW)
  const [cartHeader, setCartHeader] = useState({
    doc_no: '',
    date: new Date().toISOString().slice(0, 10),
    site: '',
    receiver: '',
    supplier: '',
    comments: ''
  });
  const [cartItems, setCartItems] = useState([]);
  const [lastPrintedDoc, setLastPrintedDoc] = useState(null);

  // Modal nowego / edycji materiału
  const [matModal, setMatModal] = useState(false);
  const [editingMat, setEditingMat] = useState(null);
  const [matForm, setMatForm] = useState({
    name: '',
    symbol: '',
    unit: 'szt',
    category_group: 'Kable i światłowody',
    min_stock: 0,
    initial_delivery_qty: '',
    zone_id: '',
    comments: ''
  });

  const loadAll = async () => {
    try {
      setLoading(true);
      const [mRes, sRes, hRes] = await Promise.all([
        bApi.get('/warehouse/materials'),
        bApi.get('/warehouse/sites-summary'),
        bApi.get('/warehouse/movements?limit=300')
      ]);
      setMaterials(mRes.data || []);
      setSitesSummary(sRes.data || []);
      setMovements(hRes.data || []);
      if (!selectedSite && sRes.data?.length > 0) {
        setSelectedSite(sRes.data[0]);
      }
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const categories = useMemo(() => {
    const set = new Set(materials.map((m) => m.category_group).filter(Boolean));
    return ['Wszystkie', ...Array.from(set)];
  }, [materials]);

  const filteredMaterials = useMemo(() => {
    return materials.filter((m) => {
      if (onlyAvailable && Number(m.on_hand || 0) <= 0) return false;
      if (categoryFilter !== 'Wszystkie' && m.category_group !== categoryFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        String(m.name || '').toLowerCase().includes(q) ||
        String(m.symbol || '').toLowerCase().includes(q) ||
        String(m.rack_location || '').toLowerCase().includes(q)
      );
    });
  }, [materials, search, categoryFilter, onlyAvailable]);

  const addToCart = (mat, mode = cartMode) => {
    if (cartItems.length === 0) {
      setCartMode(mode);
    }
    setCartItems((prev) => {
      const existing = prev.find((x) => x.material_id === mat.id);
      if (existing) {
        return prev.map((x) => (x.material_id === mat.id ? { ...x, quantity: Number(x.quantity || 0) + 1 } : x));
      }
      return [
        ...prev,
        {
          material_id: mat.id,
          name: mat.name,
          symbol: mat.symbol || '',
          unit: mat.unit || 'szt',
          on_hand: mat.on_hand,
          quantity: 1,
          drum_code: '',
          comments: ''
        }
      ];
    });
    setCartOpen(true);
  };

  const handleConfirmCart = async (e) => {
    e.preventDefault();
    if (cartItems.length === 0) return toast.error('Dodaj przynajmniej jeden materiał z listy.');

    try {
      if (cartMode === 'delivery') {
        await bApi.post('/warehouse/quick-delivery', {
          delivery_no: cartHeader.doc_no,
          delivery_date: cartHeader.date,
          supplier: cartHeader.supplier,
          site: cartHeader.site,
          comments: cartHeader.comments,
          items: cartItems
        });
        toast.success(`Przyjęto dostawę PZ (${cartItems.length} poz.)!`);
      } else {
        const res = await bApi.post('/warehouse/quick-issue', {
          movement_kind: cartMode === 'return' ? 'return' : 'issue',
          issue_no: cartHeader.doc_no,
          issue_date: cartHeader.date,
          site: cartHeader.site,
          receiver: cartHeader.receiver,
          comments: cartHeader.comments,
          items: cartItems
        });
        toast.success(
          cartMode === 'return'
            ? `Zarejestrowano zwrot z budowy (${res.data.doc_no})`
            : `Wydano materiały na budowę ${cartHeader.site} (${res.data.doc_no})!`
        );
        setLastPrintedDoc({
          doc_no: res.data.doc_no,
          kind: cartMode,
          date: cartHeader.date,
          site: cartHeader.site,
          receiver: cartHeader.receiver,
          items: [...cartItems]
        });
      }

      setCartItems([]);
      setCartOpen(false);
      setSearchParams({});
      loadAll();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handlePrintWZ = (doc) => {
    const win = window.open('', '_blank', 'width=850,height=700');
    if (!win) return;
    const rowsHtml = doc.items
      .map(
        (it, i) => `
        <tr>
          <td style="border:1px solid #cbd5e1;padding:8px;text-align:center">${i + 1}</td>
          <td style="border:1px solid #cbd5e1;padding:8px;font-weight:600">${it.name}</td>
          <td style="border:1px solid #cbd5e1;padding:8px">${it.symbol || '—'}</td>
          <td style="border:1px solid #cbd5e1;padding:8px;text-align:right;font-weight:700">${it.quantity} ${it.unit}</td>
        </tr>`
      )
      .join('');

    win.document.write(`
      <html>
        <head>
          <title>Dokument ${doc.doc_no}</title>
          <style>body{font-family:Arial,sans-serif;padding:32px;color:#0f172a} table{width:100%;border-collapse:collapse;margin-top:20px}</style>
        </head>
        <body>
          <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #f59e0b;padding-bottom:16px">
            <div>
              <h2 style="margin:0">${doc.kind === 'return' ? 'ZWROT Z BUDOWY (ZW)' : 'WYDANIE MAGAZYNOWE NA BUDOWĘ (WZ)'}</h2>
              <p style="margin:4px 0 0;color:#64748b">Nr dokumentu: <b>${doc.doc_no}</b> • Data: <b>${doc.date}</b></p>
            </div>
            <div style="text-align:right">
              <b>ETA Baza — Magazyn Główny</b><br/>
              Budowa: <b>${doc.site || '—'}</b><br/>
              Pobrał / Zdał: <b>${doc.receiver || '—'}</b>
            </div>
          </div>
          <table>
            <thead>
              <tr style="background:#f8fafc">
                <th style="border:1px solid #cbd5e1;padding:8px;width:45px">Lp.</th>
                <th style="border:1px solid #cbd5e1;padding:8px;text-align:left">Nazwa materiału</th>
                <th style="border:1px solid #cbd5e1;padding:8px;text-align:left">Symbol / Typ</th>
                <th style="border:1px solid #cbd5e1;padding:8px;text-align:right">Ilość</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <div style="display:flex;justify-content:space-between;margin-top:64px;padding:0 24px">
            <div style="border-top:1px solid #94a3b8;width:220px;text-align:center;padding-top:8px;font-size:12px">Wydał z magazynu</div>
            <div style="border-top:1px solid #94a3b8;width:220px;text-align:center;padding-top:8px;font-size:12px">Odebrał (${doc.receiver || 'podpis'})</div>
          </div>
          <script>window.onload = () => window.print();</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  const handleSaveMaterial = async (e) => {
    e.preventDefault();
    try {
      if (editingMat) {
        await bApi.put(`/warehouse/materials/${editingMat.id}`, matForm);
        toast.success('Zaktualizowano materiał');
      } else {
        await bApi.post('/warehouse/materials', matForm);
        toast.success('Utworzono nową kartotekę materiału');
      }
      setMatModal(false);
      loadAll();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const filteredMovements = useMemo(() => {
    if (!histSearch.trim()) return movements;
    const q = histSearch.toLowerCase();
    return movements.filter((m) =>
      `${m.material_name} ${m.symbol} ${m.site} ${m.person} ${m.doc_no}`.toLowerCase().includes(q)
    );
  }, [movements, histSearch]);

  return (
    <div className="space-y-5">
      {/* Nagłówek */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-900 dark:text-white">
            Uproszczony Magazyn Główny (Szybkie PZ / WZ)
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Jeden czytelny stan magazynowy. Kliknij <b>+ Przyjmij</b> lub <b>− Wydaj na budowę</b> obok dowolnego materiału, aby błyskawicznie wykonać operację.
          </p>
        </div>

        {canWrite && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => { setCartMode('delivery'); setCartOpen(true); }}
              className={btnSuccess}
            >
              <ArrowDownLeft size={15} /> + Nowa Dostawa (PZ)
            </button>
            <button
              onClick={() => { setCartMode('issue'); setCartOpen(true); }}
              className={btnPrimary}
            >
              <ArrowUpRight size={15} /> − Wydanie na budowę (WZ) {cartItems.length > 0 ? `[${cartItems.length}]` : ''}
            </button>
            <button
              onClick={() => {
                setEditingMat(null);
                setMatForm({ name: '', symbol: '', unit: 'szt', category_group: 'Kable i światłowody', min_stock: 0, initial_delivery_qty: '', zone_id: '', comments: '' });
                setMatModal(true);
              }}
              className={btnSecondary}
            >
              <Plus size={15} /> Nowy materiał
            </button>
          </div>
        )}
      </div>

      {/* Baner ostatnio wystawionego WZ z możliwością wydruku 1 kliknięciem */}
      {lastPrintedDoc && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="font-semibold text-emerald-800 dark:text-emerald-200">
            Zatwierdzono dokument <b>{lastPrintedDoc.doc_no}</b> na budowę <b>{lastPrintedDoc.site}</b> ({lastPrintedDoc.items.length} poz.).
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => handlePrintWZ(lastPrintedDoc)} className={btnSuccess}>
              <Printer size={14} /> Drukuj dokument WZ
            </button>
            <button onClick={() => setLastPrintedDoc(null)} className="text-neutral-400 hover:text-neutral-600 p-1 cursor-pointer">
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {/* Zakładki Magazynu */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'stock', label: '1. Stany na magazynie', icon: Package },
          { id: 'sites', label: `2. Wydania per Budowa (${sitesSummary.length})`, icon: Building2 },
          { id: 'history', label: '3. Historia operacji PZ / WZ', icon: History }
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                tab === t.id ? 'bg-amber-500 text-white shadow-2xs' : 'bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700'
              }`}
            >
              <Icon size={15} /> {t.label}
            </button>
          );
        })}
      </div>

      {/* ZAKŁADKA 1: UPROSZCZONE STANY MAGAZYNOWE */}
      {tab === 'stock' && (
        <>
          <div className={`${cardCls} p-4 space-y-3`}>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-lg">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Szukaj materiału po nazwie lub symbolu (np. RHDPE, YKSYżO, Alstom, Semafor)..."
                  className={`${inputCls} pl-9`}
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-bold text-neutral-700 dark:text-neutral-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyAvailable}
                  onChange={(e) => setOnlyAvailable(e.target.checked)}
                  className="rounded border-neutral-300 text-amber-500"
                />
                Ukryj wyzerowane pozycje (pokaż tylko dostępne &gt; 0)
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900'
                      : 'bg-neutral-100 dark:bg-neutral-700/70 text-neutral-600 dark:text-neutral-300'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className={`${cardCls} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-neutral-50 dark:bg-neutral-900/60 text-neutral-500 uppercase border-b border-neutral-200 dark:border-neutral-700">
                  <tr>
                    <th className="px-4 py-3.5">Materiał & Symbol</th>
                    <th className="px-4 py-3.5">Grupa / Strefa</th>
                    <th className="px-4 py-3.5 text-right">Dostarczono</th>
                    <th className="px-4 py-3.5 text-right">Wydano</th>
                    <th className="px-4 py-3.5 text-right">DOSTĘPNE NA STANIE</th>
                    <th className="px-4 py-3.5 text-right">Błyskawiczna akcja</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
                  {loading ? (
                    <tr><td colSpan="6" className="px-4 py-12 text-center text-neutral-400">Obliczanie stanów magazynowych...</td></tr>
                  ) : filteredMaterials.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="px-4 py-12 text-center text-neutral-400">
                        Brak materiałów dla obecnego filtra. Odznacz „Ukryj wyzerowane pozycje”, aby zobaczyć pełną kartotekę ({materials.length} poz.).
                      </td>
                    </tr>
                  ) : (
                    filteredMaterials.map((m) => (
                      <tr key={m.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/30">
                        <td className="px-4 py-3">
                          <div className="font-extrabold text-neutral-900 dark:text-white text-sm">{m.name}</div>
                          <div className="text-[11px] text-neutral-400 font-mono">{m.symbol || '—'}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-neutral-600 dark:text-neutral-300">{m.category_group || 'Ogólne'}</div>
                          {m.rack_location && <div className="text-[10px] text-neutral-400">Strefa: {m.rack_location}</div>}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-neutral-500">
                          {fmtNum(m.delivered_qty)} {m.unit}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-neutral-500">
                          {fmtNum(m.issued_qty)} {m.unit}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className={`inline-flex items-center px-3 py-1 rounded-full font-extrabold text-sm ${
                            m.on_hand > 0
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : m.on_hand < 0
                                ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
                          }`}>
                            {fmtNum(m.on_hand)} {m.unit}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Link
                              to={`/baza/map?focus=material-${m.id}`}
                              className="p-1.5 rounded-lg text-neutral-400 hover:text-amber-500 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                              title="Pokaż lokalizację na Mapie 2D"
                            >
                              <MapPin size={14} />
                            </Link>
                            {canWrite && (
                              <>
                                <button
                                  onClick={() => addToCart(m, 'delivery')}
                                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 cursor-pointer"
                                >
                                  + Przyjmij
                                </button>
                                <button
                                  onClick={() => addToCart(m, 'issue')}
                                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 cursor-pointer"
                                >
                                  − Wydaj WZ
                                </button>
                                <button
                                  onClick={() => {
                                    setEditingMat(m);
                                    setMatForm({
                                      name: m.name,
                                      symbol: m.symbol || '',
                                      unit: m.unit || 'szt',
                                      category_group: m.category_group || 'Pozostałe materiały',
                                      min_stock: m.min_stock || 0,
                                      manual_on_hand: m.manual_on_hand ?? '',
                                      zone_id: m.zone_id || '',
                                      comments: m.comments || ''
                                    });
                                    setMatModal(true);
                                  }}
                                  className="p-1.5 text-neutral-400 hover:text-blue-600 cursor-pointer"
                                  title="Edytuj / Inwentaryzacja"
                                >
                                  <Edit3 size={14} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ZAKŁADKA 2: PODSUMOWANIE PER BUDOWA */}
      {tab === 'sites' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className={`${cardCls} p-4 space-y-1.5 max-h-[600px] overflow-y-auto`}>
            <div className="text-xs font-extrabold uppercase text-neutral-400 px-2 pb-1">
              Wybierz budowę / obiekt ({sitesSummary.length})
            </div>
            {sitesSummary.map((s) => {
              const active = selectedSite?.site === s.site;
              return (
                <button
                  key={s.site}
                  onClick={() => setSelectedSite(s)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs flex items-center justify-between transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-white font-bold'
                      : 'hover:bg-neutral-100 dark:hover:bg-neutral-700/60 text-neutral-700 dark:text-neutral-200'
                  }`}
                >
                  <span className="truncate pr-2">{s.site}</span>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full ${active ? 'bg-white/20 text-white' : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-500'}`}>
                    {s.distinct_materials} mat.
                  </span>
                </button>
              );
            })}
          </div>

          <div className={`${cardCls} lg:col-span-2 overflow-hidden flex flex-col`}>
            {selectedSite ? (
              <>
                <div className="p-4 border-b border-neutral-200 dark:border-neutral-700 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-extrabold text-neutral-900 dark:text-white">
                      Budowa: {selectedSite.site}
                    </h2>
                    <p className="text-xs text-neutral-500">
                      Łącznie wydań: {selectedSite.operations_count} • Ostatnie wydanie: {fmtD(selectedSite.last_issue_date)}
                    </p>
                  </div>
                  {canWrite && (
                    <button
                      onClick={() => {
                        setCartMode('return');
                        setCartHeader((h) => ({ ...h, site: selectedSite.site }));
                        setCartOpen(true);
                      }}
                      className={btnSecondary}
                    >
                      <RotateCcw size={14} /> + Przyjmij zwrot z tej budowy
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto max-h-[520px]">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-neutral-50 dark:bg-neutral-900/60 text-neutral-500 uppercase border-b border-neutral-200 dark:border-neutral-700">
                      <tr>
                        <th className="px-4 py-3">Materiał</th>
                        <th className="px-4 py-3">Symbol</th>
                        <th className="px-4 py-3 text-right">Wydano netto na budowę</th>
                        <th className="px-4 py-3 text-right">Ostatni ruch</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
                      {selectedSite.materials.map((m) => (
                        <tr key={m.material_id}>
                          <td className="px-4 py-3 font-bold text-neutral-900 dark:text-white">{m.material_name}</td>
                          <td className="px-4 py-3 font-mono text-neutral-400">{m.symbol || '—'}</td>
                          <td className="px-4 py-3 text-right font-extrabold text-amber-600">
                            {fmtNum(m.net_issued)} {m.unit}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-neutral-400">{fmtD(m.last_date)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="p-12 text-center text-xs text-neutral-400">Wybierz budowę z listy po lewej stronie.</div>
            )}
          </div>
        </div>
      )}

      {/* ZAKŁADKA 3: HISTORIA RUCHÓW PZ / WZ / ZW */}
      {tab === 'history' && (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-700">
            <div className="relative max-w-md">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                value={histSearch}
                onChange={(e) => setHistSearch(e.target.value)}
                placeholder="Szukaj w historii po budowie, osobie, nr dokumentu lub materiale..."
                className={`${inputCls} pl-9`}
              />
            </div>
          </div>

          <div className="overflow-x-auto max-h-[560px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-neutral-50 dark:bg-neutral-900/60 text-neutral-500 uppercase border-b border-neutral-200 dark:border-neutral-700 sticky top-0">
                <tr>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Typ / Dokument</th>
                  <th className="px-4 py-3">Materiał</th>
                  <th className="px-4 py-3">Budowa / Kierunek</th>
                  <th className="px-4 py-3">Osoba</th>
                  <th className="px-4 py-3 text-right">Ilość</th>
                  {canWrite && <th className="px-4 py-3 text-right">Usuń</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
                {filteredMovements.map((mv) => (
                  <tr key={mv.uid} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/30">
                    <td className="px-4 py-3 font-mono text-neutral-500 whitespace-nowrap">{fmtD(mv.date)}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase ${
                        mv.kind === 'delivery'
                          ? 'bg-emerald-100 text-emerald-700'
                          : mv.kind === 'return'
                            ? 'bg-teal-100 text-teal-700'
                            : 'bg-orange-100 text-orange-700'
                      }`}>
                        {mv.kind === 'delivery' ? '+ Dostawa PZ' : mv.kind === 'return' ? '+ Zwrot ZW' : '− Wydanie WZ'}
                      </span>
                      {mv.doc_no && <div className="text-[10px] font-mono text-neutral-400 mt-0.5">{mv.doc_no}</div>}
                    </td>
                    <td className="px-4 py-3 font-bold text-neutral-900 dark:text-white">{mv.material_name}</td>
                    <td className="px-4 py-3 text-neutral-600 dark:text-neutral-300">{mv.site || '—'}</td>
                    <td className="px-4 py-3 text-neutral-500">{mv.person || '—'}</td>
                    <td className={`px-4 py-3 text-right font-extrabold ${mv.kind === 'issue' ? 'text-orange-600' : 'text-emerald-600'}`}>
                      {mv.kind === 'issue' ? '−' : '+'}{fmtNum(mv.quantity)} {mv.unit}
                    </td>
                    {canWrite && (
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={async () => {
                            if (!window.confirm('Usunąć tę operację magazynową?')) return;
                            await bApi.delete(`/warehouse/movements/${mv.kind === 'delivery' ? 'delivery' : 'issue'}/${mv.raw_id}`);
                            toast.success('Usunięto wpis');
                            loadAll();
                          }}
                          className="text-neutral-400 hover:text-red-500 p-1 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Prosty Koszyk Szybkiego Wydania WZ / Dostawy PZ / Zwrotu ZW */}
      <BazaModal
        open={cartOpen}
        onClose={() => { setCartOpen(false); setSearchParams({}); }}
        title={
          cartMode === 'delivery'
            ? '+ Szybkie Przyjęcie Dostawy (PZ)'
            : cartMode === 'return'
              ? '+ Zwrot Materiałów z Budowy (ZW)'
              : '− Szybkie Wydanie Materiałów na Budowę (WZ)'
        }
        subtitle="Dodaj jeden lub wiele materiałów naraz i zatwierdź jednym kliknięciem."
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleConfirmCart} className="space-y-4">
          <div className="flex gap-2">
            {[
              { id: 'issue', label: '− Wydanie na budowę (WZ)' },
              { id: 'delivery', label: '+ Dostawa na bazę (PZ)' },
              { id: 'return', label: '+ Zwrot z budowy (ZW)' }
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setCartMode(m.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  cartMode === m.id ? 'bg-amber-500 text-white' : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Data operacji *</label>
              <input type="date" required value={cartHeader.date} onChange={(e) => setCartHeader({ ...cartHeader, date: e.target.value })} className={inputCls} />
            </div>
            {cartMode !== 'delivery' ? (
              <>
                <div>
                  <label className={labelCls}>Budowa docelowa *</label>
                  <input
                    required
                    list="wh-sites-datalist"
                    value={cartHeader.site}
                    onChange={(e) => setCartHeader({ ...cartHeader, site: e.target.value })}
                    placeholder="np. Gierałtowice / Rybnik / ZMK"
                    className={inputCls}
                  />
                  <datalist id="wh-sites-datalist">
                    {(meta?.known_sites || []).map((s) => <option key={s} value={s} />)}
                  </datalist>
                </div>
                <div>
                  <label className={labelCls}>Kto pobiera / zdaje</label>
                  <input
                    list="wh-receivers-datalist"
                    value={cartHeader.receiver}
                    onChange={(e) => setCartHeader({ ...cartHeader, receiver: e.target.value })}
                    placeholder="np. Lach A / Pałka J"
                    className={inputCls}
                  />
                  <datalist id="wh-receivers-datalist">
                    {(meta?.known_receivers || []).map((r) => <option key={r} value={r} />)}
                  </datalist>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className={labelCls}>Numer WZ dostawcy / Faktury</label>
                  <input value={cartHeader.doc_no} onChange={(e) => setCartHeader({ ...cartHeader, doc_no: e.target.value })} placeholder="np. WZ-D 3510/2026" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Dostawca / Kontrakt</label>
                  <input value={cartHeader.supplier} onChange={(e) => setCartHeader({ ...cartHeader, supplier: e.target.value })} placeholder="np. Wimex / Alstom / KZA" className={inputCls} />
                </div>
              </>
            )}
          </div>

          {/* Dodawanie pozycji z listy rozwijanej */}
          <div>
            <label className={labelCls}>Dodaj materiał do dokumentu</label>
            <select
              value=""
              onChange={(e) => {
                const mat = materials.find((x) => String(x.id) === e.target.value);
                if (mat) addToCart(mat, cartMode);
              }}
              className={inputCls}
            >
              <option value="">+ Wybierz materiał z kartoteki, aby dodać wiersz...</option>
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} {m.symbol ? `[${m.symbol}]` : ''} — stan: {fmtNum(m.on_hand)} {m.unit}
                </option>
              ))}
            </select>
          </div>

          {/* Pozycje w koszyku */}
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {cartItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-neutral-400 border border-dashed border-neutral-300 dark:border-neutral-700 rounded-xl">
                Brak pozycji — wybierz materiał z listy powyżej lub kliknij przycisk przy materiale w tabeli.
              </div>
            ) : (
              cartItems.map((it, idx) => (
                <div key={it.material_id} className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-xs">
                  <div className="col-span-6">
                    <div className="font-bold text-neutral-900 dark:text-white">{it.name}</div>
                    <div className="text-[10px] text-neutral-400">Dostępne: {fmtNum(it.on_hand)} {it.unit}</div>
                  </div>
                  {cartMode === 'delivery' ? (
                    <div className="col-span-3">
                      <input
                        value={it.drum_code || ''}
                        onChange={(e) => setCartItems((prev) => prev.map((r, i) => (i === idx ? { ...r, drum_code: e.target.value } : r)))}
                        placeholder="Nr bębna (opcj.)"
                        className={inputCls}
                      />
                    </div>
                  ) : (
                    <div className="col-span-3">
                      <input
                        value={it.comments || ''}
                        onChange={(e) => setCartItems((prev) => prev.map((r, i) => (i === idx ? { ...r, comments: e.target.value } : r)))}
                        placeholder="Uwagi (opcj.)"
                        className={inputCls}
                      />
                    </div>
                  )}
                  <div className="col-span-2 flex items-center gap-1">
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={it.quantity}
                      onChange={(e) => setCartItems((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r)))}
                      className={inputCls}
                    />
                    <span className="font-bold text-neutral-500">{it.unit}</span>
                  </div>
                  <div className="col-span-1 text-right">
                    <button
                      type="button"
                      onClick={() => setCartItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-neutral-400 hover:text-red-500 p-1 cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCartOpen(false)} className={btnSecondary}>Zamknij</button>
            <button type="submit" className={cartMode === 'delivery' ? btnSuccess : btnPrimary}>
              Zatwierdź ({cartItems.length} poz.)
            </button>
          </div>
        </form>
      </BazaModal>

      {/* Modal nowego / edycji materiału */}
      <BazaModal
        open={matModal}
        onClose={() => setMatModal(false)}
        title={editingMat ? 'Edycja materiału / Korekta inwentaryzacyjna' : 'Dodaj nowy materiał do kartoteki'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveMaterial} className="space-y-3.5">
          <div>
            <label className={labelCls}>Nazwa materiału *</label>
            <input required value={matForm.name} onChange={(e) => setMatForm({ ...matForm, name: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Symbol / Indeks</label>
              <input value={matForm.symbol} onChange={(e) => setMatForm({ ...matForm, symbol: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Jednostka</label>
              <select value={matForm.unit} onChange={(e) => setMatForm({ ...matForm, unit: e.target.value })} className={inputCls}>
                <option value="szt">szt</option>
                <option value="mb">mb</option>
                <option value="km">km</option>
                <option value="kpl">kpl</option>
                <option value="m">m</option>
              </select>
            </div>
          </div>
          <div>
            <label className={labelCls}>Strefa na Mapie 2D Bazy</label>
            <select value={matForm.zone_id || ''} onChange={(e) => setMatForm({ ...matForm, zone_id: e.target.value })} className={inputCls}>
              <option value="">— Domyślna strefa —</option>
              {(meta?.zones || []).map((z) => (
                <option key={z.id} value={z.id}>{z.name} ({z.code})</option>
              ))}
            </select>
          </div>
          {!editingMat ? (
            <div>
              <label className={labelCls}>Ilość na start (opcjonalnie)</label>
              <input type="number" step="0.01" value={matForm.initial_delivery_qty} onChange={(e) => setMatForm({ ...matForm, initial_delivery_qty: e.target.value })} placeholder="0" className={inputCls} />
            </div>
          ) : (
            <div>
              <label className={labelCls}>Ręczna nadpiska stanu z inwentaryzacji (puste = wyliczaj automatycznie z PZ−WZ)</label>
              <input type="number" step="0.01" value={matForm.manual_on_hand ?? ''} onChange={(e) => setMatForm({ ...matForm, manual_on_hand: e.target.value })} placeholder="Automatycznie z dostaw i wydań" className={inputCls} />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMatModal(false)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnPrimary}>Zapisz</button>
          </div>
        </form>
      </BazaModal>
    </div>
  );
};

export default BazaWarehousePage;
