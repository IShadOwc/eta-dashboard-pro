import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Wrench, Search, Plus, Minus, History, PackageCheck, Trash2, Edit3, ExternalLink
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  bApi, useBazaMeta, cardCls, inputCls, labelCls, btnPrimary, btnSecondary, BazaModal, fmtD, fmtNum, errMsg
} from '../../components/baza/bazaCommon';

const PART_CATEGORIES = [
  'Wszystkie',
  'Filtry',
  'Układ hamulcowy',
  'Rozrząd i napęd',
  'Zawieszenie i układ jezdny',
  'Elektryka i osprzęt silnika',
  'Wycieraczki i nadwozie',
  'Części Samochodowe'
];

const BazaPartsPage = () => {
  const { can } = useBazaMeta();
  const canWrite = can('parts_write');

  const [tab, setTab] = useState('catalog'); // 'catalog' | 'usage'
  const [parts, setParts] = useState([]);
  const [usageHistory, setUsageHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Wszystkie');
  const [onlyInStock, setOnlyInStock] = useState(false);

  const [usageSearch, setUsageSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({
    name: '',
    catalog_number: '',
    category: 'Filtry',
    compatible_cars: '',
    quantity: 1,
    unit: 'szt',
    min_quantity_alert: 2,
    location: 'Warsztat - Regał A',
    unit_price: 0
  });

  const loadCatalog = async () => {
    try {
      setLoading(true);
      const res = await bApi.get('/parts');
      setParts(res.data || []);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  };

  const loadUsage = async (q = usageSearch) => {
    try {
      setLoading(true);
      const res = await bApi.get(`/parts/usage-history?limit=300&search=${encodeURIComponent(q || '')}`);
      setUsageHistory(res.data || []);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCatalog();
    loadUsage('');
  }, []);

  const filteredParts = useMemo(() => {
    return parts.filter((p) => {
      if (onlyInStock && Number(p.quantity || 0) <= 0) return false;
      if (category !== 'Wszystkie' && p.category !== category) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.catalog_number || '').toLowerCase().includes(q) ||
        String(p.compatible_cars || '').toLowerCase().includes(q)
      );
    });
  }, [parts, search, category, onlyInStock]);

  const handleQuickAdjust = async (part, delta) => {
    try {
      await bApi.post(`/parts/${part.id}/adjust`, { delta });
      setParts((prev) =>
        prev.map((p) =>
          p.id === part.id ? { ...p, quantity: Math.max(0, +(Number(p.quantity || 0) + delta).toFixed(2)) } : p
        )
      );
      toast.success(`${delta > 0 ? 'Dodano' : 'Wydano'} ${Math.abs(delta)} ${part.unit}: ${part.name}`);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const openAdd = () => {
    setEditingId(null);
    setForm({
      name: '',
      catalog_number: '',
      category: 'Filtry',
      compatible_cars: '',
      quantity: 1,
      unit: 'szt',
      min_quantity_alert: 2,
      location: 'Warsztat - Regał A',
      unit_price: 0
    });
    setModalOpen(true);
  };

  const openEdit = (p) => {
    setEditingId(p.id);
    setForm({
      name: p.name || '',
      catalog_number: p.catalog_number || '',
      category: p.category || 'Filtry',
      compatible_cars: p.compatible_cars || '',
      quantity: p.quantity || 0,
      unit: p.unit || 'szt',
      min_quantity_alert: p.min_quantity_alert ?? 2,
      location: p.location || 'Warsztat',
      unit_price: p.unit_price || 0
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editingId) {
        await bApi.put(`/parts/${editingId}`, form);
        toast.success('Zaktualizowano część samochodową');
      } else {
        await bApi.post('/parts', form);
        toast.success('Dodano część do katalogu warsztatowego');
      }
      setModalOpen(false);
      loadCatalog();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleDelete = async (p) => {
    if (!window.confirm(`Usunąć część "${p.name}" z katalogu?`)) return;
    try {
      await bApi.delete(`/parts/${p.id}`);
      toast.success('Usunięto pozycję');
      loadCatalog();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-900 dark:text-white">
            Części Samochodowe i Zestawienie Napraw
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Wszystkie filtry i części z dawnych opisów napraw zostały rozbite na ustrukturyzowany katalog z kodami katalogowymi i przypisaniem do modeli aut i koparek.
          </p>
        </div>

        {canWrite && (
          <button onClick={openAdd} className={btnPrimary}>
            <Plus size={15} /> Dodaj część do warsztatu
          </button>
        )}
      </div>

      {/* Przełącznik trybu */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setTab('catalog')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'catalog' ? 'bg-amber-500 text-white' : 'bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700'
          }`}
        >
          <PackageCheck size={15} /> Katalog części i stany na półce ({parts.length})
        </button>
        <button
          onClick={() => setTab('usage')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'usage' ? 'bg-amber-500 text-white' : 'bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700'
          }`}
        >
          <History size={15} /> Gdzie i kiedy zamontowano (Wyszukiwarka po naprawach)
        </button>
      </div>

      {tab === 'catalog' ? (
        <>
          <div className={`${cardCls} p-4 space-y-3`}>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Szukaj po numerze katalogowym (np. OE 688/3, OP 557), nazwie lub modelu auta..."
                  className={`${inputCls} pl-9`}
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyInStock}
                  onChange={(e) => setOnlyInStock(e.target.checked)}
                  className="rounded border-neutral-300 text-amber-500"
                />
                Pokaż tylko części dostępne fizycznie na półce (&gt; 0 szt.)
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {PART_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    category === cat
                      ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900'
                      : 'bg-neutral-100 dark:bg-neutral-700/70 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200'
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
                    <th className="px-4 py-3">Nazwa części</th>
                    <th className="px-4 py-3">Kod katalogowy</th>
                    <th className="px-4 py-3">Pasuje do pojazdów / maszyn</th>
                    <th className="px-4 py-3">Użycia w naprawach</th>
                    <th className="px-4 py-3">Stan warsztatowy</th>
                    <th className="px-4 py-3 text-right">Szybki stan / Edycja</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
                  {filteredParts.map((p) => {
                    const qty = Number(p.quantity || 0);
                    return (
                      <tr key={p.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/30">
                        <td className="px-4 py-3">
                          <div className="font-bold text-neutral-900 dark:text-white">{p.name}</div>
                          <div className="text-[11px] text-neutral-400">{p.category}{p.location ? ` • ${p.location}` : ''}</div>
                        </td>
                        <td className="px-4 py-3">
                          {p.catalog_number ? (
                            <button
                              type="button"
                              onClick={() => {
                                setUsageSearch(p.catalog_number);
                                setTab('usage');
                                loadUsage(p.catalog_number);
                              }}
                              className="px-2 py-1 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 font-mono font-bold hover:underline cursor-pointer"
                              title="Kliknij, aby zobaczyć w jakich autach użyto tej części"
                            >
                              {p.catalog_number}
                            </button>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          <span className="text-neutral-600 dark:text-neutral-300 line-clamp-2">
                            {p.compatible_cars || '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-semibold text-neutral-500">
                          {p.times_used_in_fleet > 0 ? `${p.times_used_in_fleet}× w historii` : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`px-2.5 py-1 rounded-full font-extrabold ${
                            qty > 0
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
                          }`}>
                            {fmtNum(qty)} {p.unit}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canWrite && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                onClick={() => handleQuickAdjust(p, -1)}
                                disabled={qty <= 0}
                                className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-orange-50 hover:text-orange-600 disabled:opacity-40 cursor-pointer"
                                title="Wydaj 1 szt. do warsztatu"
                              >
                                <Minus size={13} />
                              </button>
                              <button
                                onClick={() => handleQuickAdjust(p, 1)}
                                className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-emerald-50 hover:text-emerald-600 cursor-pointer"
                                title="Przyjmij +1 szt. na stan"
                              >
                                <Plus size={13} />
                              </button>
                              <button onClick={() => openEdit(p)} className="p-1.5 text-neutral-400 hover:text-blue-600 cursor-pointer">
                                <Edit3 size={14} />
                              </button>
                              <button onClick={() => handleDelete(p)} className="p-1.5 text-neutral-400 hover:text-red-600 cursor-pointer">
                                <Trash2 size={14} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="space-y-4">
          <div className={`${cardCls} p-4 flex flex-col sm:flex-row gap-2.5`}>
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                value={usageSearch}
                onChange={(e) => setUsageSearch(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') loadUsage(usageSearch); }}
                placeholder="Wpisz kod części (np. OE 688/3, GDB 2379, CT1168) lub nazwę (np. Rozrząd, Akumulator)..."
                className={`${inputCls} pl-9`}
              />
            </div>
            <button onClick={() => loadUsage(usageSearch)} className={btnPrimary}>Szukaj w naprawach</button>
            {usageSearch && (
              <button onClick={() => { setUsageSearch(''); loadUsage(''); }} className={btnSecondary}>Wyczyść</button>
            )}
          </div>

          <div className={`${cardCls} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-neutral-50 dark:bg-neutral-900/60 text-neutral-500 uppercase border-b border-neutral-200 dark:border-neutral-700">
                  <tr>
                    <th className="px-4 py-3">Data montażu</th>
                    <th className="px-4 py-3">Pojazd / Maszyna</th>
                    <th className="px-4 py-3">Zamontowana część / płyn</th>
                    <th className="px-4 py-3">Kod katalogowy</th>
                    <th className="px-4 py-3">Ilość</th>
                    <th className="px-4 py-3">Stan licznika</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
                  {usageHistory.map((it) => {
                    const car = it.history?.car;
                    return (
                      <tr key={it.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/30">
                        <td className="px-4 py-3 font-mono text-neutral-500">{fmtD(it.history?.event_date)}</td>
                        <td className="px-4 py-3">
                          {car ? (
                            <Link to={`/baza/fleet?vehicle=${car.id}`} className="font-bold text-neutral-900 dark:text-white hover:text-amber-600 inline-flex items-center gap-1">
                              {car.brand} {car.model} {car.plate_number ? `(${car.plate_number})` : ''} <ExternalLink size={11} />
                            </Link>
                          ) : `Pojazd #${it.car_id}`}
                        </td>
                        <td className="px-4 py-3 font-semibold">{it.name}</td>
                        <td className="px-4 py-3">
                          {it.catalog_number ? (
                            <span className="px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-700 font-mono font-bold text-blue-700 dark:text-blue-300">
                              {it.catalog_number}
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-3 font-bold">{fmtNum(it.quantity)} {it.unit}</td>
                        <td className="px-4 py-3 font-mono">
                          {it.history?.mileage > 0 ? `${fmtNum(it.history.mileage, 0)} ${car?.meter_unit || 'km'}` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal dodawania / edycji części */}
      <BazaModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edycja części warsztatowej' : 'Nowa część samochodowa / maszynowa'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className={labelCls}>Nazwa części *</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="np. Filtr oleju silnikowego" className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Numer katalogowy</label>
              <input value={form.catalog_number} onChange={(e) => setForm({ ...form, catalog_number: e.target.value })} placeholder="np. OE 688/3 / HU 6022z" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Kategoria</label>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls}>
                {PART_CATEGORIES.filter((c) => c !== 'Wszystkie').map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className={labelCls}>Kompatybilne samochody / koparki</label>
            <input value={form.compatible_cars} onChange={(e) => setForm({ ...form, compatible_cars: e.target.value })} placeholder="np. VW Crafter, Skoda Octavia, Kubota KX030-4" className={inputCls} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Ilość na stanie</label>
              <input type="number" step="0.1" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Jednostka</label>
              <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className={inputCls}>
                <option value="szt">szt</option>
                <option value="kpl">kpl</option>
                <option value="opak">opak</option>
                <option value="m">m</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Regał / Półka</label>
              <input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnPrimary}>Zapisz</button>
          </div>
        </form>
      </BazaModal>
    </div>
  );
};

export default BazaPartsPage;
