import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Disc, Plus, Scissors, Search, MapPin, CheckCircle2, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  bApi, useBazaMeta, cardCls, inputCls, labelCls, btnPrimary, btnSecondary, BazaModal, fmtD, fmtNum, errMsg
} from '../../components/baza/bazaCommon';

const BazaDrumsPage = () => {
  const { can, meta } = useBazaMeta();
  const canWrite = can('warehouse_write');

  const [drums, setDrums] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [addModal, setAddModal] = useState(false);
  const [form, setForm] = useState({
    drum_code: '',
    drum_type: 'bęben',
    supplier: 'Wimex',
    material_id: '',
    cable_name: '',
    initial_length: 1,
    unit: 'km',
    current_site: 'Baza Gliwice',
    return_due_date: ''
  });

  const [cutModal, setCutModal] = useState(null);
  const [cutForm, setCutForm] = useState({ cut_length: '', site: '', receiver: '', record_wz: true });

  const load = async () => {
    try {
      setLoading(true);
      const [dRes, mRes] = await Promise.all([
        bApi.get('/drums'),
        bApi.get('/warehouse/materials')
      ]);
      setDrums(dRes.data || []);
      setMaterials((mRes.data || []).filter((m) => m.category_group === 'Kable i światłowody'));
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    return drums.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return `${d.drum_code} ${d.supplier} ${d.cable_name} ${d.current_site} ${d.delivery_no || ''}`.toLowerCase().includes(q);
    });
  }, [drums, search, statusFilter]);

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      await bApi.post('/drums', form);
      toast.success('Zarejestrowano bęben kablowy');
      setAddModal(false);
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleCut = async (e) => {
    e.preventDefault();
    if (!cutModal) return;
    try {
      await bApi.post(`/drums/${cutModal.id}/cut`, cutForm);
      toast.success('Odjęto odcinek z bębna');
      setCutModal(null);
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-900 dark:text-white">
            Ewidencja Bębnów i Szpul Kablowych
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Śledzenie numerów bębnów (Wimex, Elpar, Telefonika, własne ETA), pozostałych odcinków kabli oraz tego, na której budowie leży dany bęben.
          </p>
        </div>

        {canWrite && (
          <button onClick={() => setAddModal(true)} className={btnPrimary}>
            <Plus size={15} /> Dodaj bęben / szpulę
          </button>
        )}
      </div>

      <div className={`${cardCls} p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
        <div className="relative flex-1 max-w-md">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Szukaj po kodzie bębna (np. 100T00699U, EP12), kablu lub budowie..."
            className={`${inputCls} pl-9`}
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all', label: 'Wszystkie' },
            { id: 'na_bazie', label: 'Na bazie' },
            { id: 'na_budowie', label: 'Na budowie' },
            { id: 'pusty_do_zwrotu', label: 'Pusty (do zwrotu)' },
            { id: 'zwrocony', label: 'Zwrócony' }
          ].map((st) => (
            <button
              key={st.id}
              onClick={() => setStatusFilter(st.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                statusFilter === st.id ? 'bg-amber-500 text-white' : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      <div className={`${cardCls} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-neutral-50 dark:bg-neutral-900/60 text-neutral-500 uppercase border-b border-neutral-200 dark:border-neutral-700">
              <tr>
                <th className="px-4 py-3">Kod bębna / Dostawca</th>
                <th className="px-4 py-3">Nawinięty kabel</th>
                <th className="px-4 py-3">Pozostała długość</th>
                <th className="px-4 py-3">Aktualna lokalizacja</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Akcje</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
              {loading ? (
                <tr><td colSpan="6" className="px-4 py-10 text-center text-neutral-400">Wczytywanie bębnów...</td></tr>
              ) : filtered.map((d) => {
                const init = Number(d.initial_length || 0);
                const cur = Number(d.current_length || 0);
                const pct = init > 0 ? Math.min(100, Math.round((cur / init) * 100)) : 100;

                return (
                  <tr key={d.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/30">
                    <td className="px-4 py-3">
                      <div className="font-mono font-extrabold text-neutral-900 dark:text-white text-sm flex items-center gap-1.5">
                        <Disc size={14} className="text-cyan-500" /> {d.drum_code}
                      </div>
                      <div className="text-[11px] text-neutral-400">
                        {d.supplier} {d.delivery_no ? `• WZ: ${d.delivery_no}` : ''} {d.delivery_date ? `(${fmtD(d.delivery_date)})` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold">{d.cable_name || d.material?.name || '—'}</td>
                    <td className="px-4 py-3 w-48">
                      <div className="font-extrabold text-neutral-900 dark:text-white">
                        {fmtNum(cur, 3)} / {fmtNum(init, 3)} {d.unit}
                      </div>
                      <div className="h-1.5 bg-neutral-200 dark:bg-neutral-700 rounded-full overflow-hidden mt-1">
                        <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-amber-600">{d.current_site || 'Baza Gliwice'}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        d.status === 'na_bazie'
                          ? 'bg-emerald-100 text-emerald-700'
                          : d.status === 'na_budowie'
                            ? 'bg-blue-100 text-blue-700'
                            : d.status === 'pusty_do_zwrotu'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-neutral-100 text-neutral-500'
                      }`}>
                        {d.status === 'na_bazie' ? 'Na bazie' : d.status === 'na_budowie' ? 'Na budowie' : d.status === 'pusty_do_zwrotu' ? 'Pusty (do zwrotu)' : 'Zwrócony'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <Link
                        to={`/baza/map?focus=drum-${d.id}`}
                        className="inline-flex p-1.5 rounded-lg text-neutral-400 hover:text-amber-500"
                        title="Pokaż na Mapie 2D"
                      >
                        <MapPin size={14} />
                      </Link>
                      {canWrite && d.status !== 'zwrocony' && (
                        <>
                          <button
                            onClick={() => {
                              setCutModal(d);
                              setCutForm({ cut_length: '', site: d.current_site !== 'Baza Gliwice' ? d.current_site : '', receiver: '', record_wz: true });
                            }}
                            className={btnSecondary}
                            title="Odetnij kabel z bębna"
                          >
                            <Scissors size={12} /> Odetnij
                          </button>
                          <button
                            onClick={async () => {
                              await bApi.put(`/drums/${d.id}`, { status: 'zwrocony', current_length: 0 });
                              toast.success('Oznaczono bęben jako zwrócony do dostawcy');
                              load();
                            }}
                            className="p-1.5 text-neutral-400 hover:text-emerald-600 cursor-pointer"
                            title="Oznacz bęben jako zwrócony dostawcy"
                          >
                            <CheckCircle2 size={15} />
                          </button>
                          <button
                            onClick={async () => {
                              if (!window.confirm('Usunąć ten bęben z ewidencji?')) return;
                              await bApi.delete(`/drums/${d.id}`);
                              load();
                            }}
                            className="p-1.5 text-neutral-400 hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal nowego bębna */}
      <BazaModal open={addModal} onClose={() => setAddModal(false)} title="Nowy bęben / szpula kablowa" maxWidth="max-w-md">
        <form onSubmit={handleAdd} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Kod / Numer bębna *</label>
              <input required value={form.drum_code} onChange={(e) => setForm({ ...form, drum_code: e.target.value })} placeholder="np. W100T00806L" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Właściciel / Dostawca</label>
              <input value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} placeholder="np. Wimex / Elpar / ETA" className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Powiązany kabel z magazynu</label>
            <select
              value={form.material_id}
              onChange={(e) => {
                const m = materials.find((x) => String(x.id) === e.target.value);
                setForm({ ...form, material_id: e.target.value, cable_name: m?.name || form.cable_name, unit: m?.unit || 'km' });
              }}
              className={inputCls}
            >
              <option value="">— Wybierz z kartoteki (lub wpisz niżej) —</option>
              {materials.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.symbol})</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Nazwa kabla</label>
            <input value={form.cable_name} onChange={(e) => setForm({ ...form, cable_name: e.target.value })} placeholder="np. Kabel YKSYżO 14x1" className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Długość na bębnie ({form.unit})</label>
              <input type="number" step="0.001" value={form.initial_length} onChange={(e) => setForm({ ...form, initial_length: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Termin zwrotu bębna</label>
              <input type="date" value={form.return_due_date} onChange={(e) => setForm({ ...form, return_due_date: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddModal(false)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnPrimary}>Zapisz bęben</button>
          </div>
        </form>
      </BazaModal>

      {/* Modal odcinania odcinka z bębna */}
      <BazaModal open={Boolean(cutModal)} onClose={() => setCutModal(null)} title={`Odetnij kabel z bębna ${cutModal?.drum_code || ''}`} maxWidth="max-w-md">
        <form onSubmit={handleCut} className="space-y-3.5">
          <div>
            <label className={labelCls}>Długość odciętego odcinka ({cutModal?.unit || 'km'}) *</label>
            <input type="number" step="0.001" required value={cutForm.cut_length} onChange={(e) => setCutForm({ ...cutForm, cut_length: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Na jaką budowę wydano</label>
            <input list="drum-sites" value={cutForm.site} onChange={(e) => setCutForm({ ...cutForm, site: e.target.value })} placeholder="np. Gierałtowice" className={inputCls} />
            <datalist id="drum-sites">
              {(meta?.known_sites || []).map((s) => <option key={s} value={s} />)}
            </datalist>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input type="checkbox" checked={cutForm.record_wz} onChange={(e) => setCutForm({ ...cutForm, record_wz: e.target.checked })} />
            Zaksięguj automatycznie jako wydanie magazynowe WZ
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCutModal(null)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnPrimary}>Zatwierdź odcięcie</button>
          </div>
        </form>
      </BazaModal>
    </div>
  );
};

export default BazaDrumsPage;
