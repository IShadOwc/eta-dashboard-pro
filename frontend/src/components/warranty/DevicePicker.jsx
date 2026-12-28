import React, { useEffect, useState } from 'react';
import { Search, Plus, PackageSearch, Check, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import { inputCls, btnGhost, errMsg } from './common';

/**
 * Wybór istniejących urządzeń lub produktów z bazy ETA do zgłoszenia.
 * Tworzenie nowych produktów jest zablokowane - wybieramy wyłącznie istniejące produkty lub urządzenia.
 */
const DevicePicker = ({ contractId, vendors = [], selected = [], onChange }) => {
  const [mode, setMode] = useState('products');
  const [q, setQ] = useState('');
  const [list, setList] = useState([]);
  const [products, setProducts] = useState([]);
  const [known, setKnown] = useState({});

  const remember = (arr) => {
    if (!Array.isArray(arr)) return;
    setKnown((k) => ({ ...k, ...Object.fromEntries(arr.map((d) => [d.id, d])) }));
  };

  useEffect(() => {
    if (mode !== 'module') return undefined;
    const t = setTimeout(async () => {
      try {
        const { data } = await api.get('/warranty/devices', { params: { q: q || undefined, contract_id: contractId || undefined } });
        setList(Array.isArray(data) ? data : []);
        remember(Array.isArray(data) ? data : []);
      } catch (e) { toast.error(errMsg(e)); }
    }, 250);
    return () => clearTimeout(t);
  }, [q, mode, contractId]);

  useEffect(() => {
    if (mode !== 'products') return undefined;
    const t = setTimeout(async () => {
      try {
        const { data } = await api.get('/warranty/source/products', { params: { q: q || undefined } });
        setProducts(Array.isArray(data) ? data : []);
      } catch (e) { toast.error(errMsg(e)); }
    }, 300);
    return () => clearTimeout(t);
  }, [q, mode]);

  const safeSelected = Array.isArray(selected) ? selected : [];

  const toggle = (id) => onChange(safeSelected.includes(id) ? safeSelected.filter((x) => x !== id) : [...safeSelected, id]);

  const importProduct = async (p) => {
    try {
      const { data } = await api.post('/warranty/devices/import-product', { product_id: p.id, contract_id: contractId || null });
      remember([data]);
      if (!safeSelected.includes(data.id)) onChange([...safeSelected, data.id]);
      toast.success(`Przypisano urządzenie: ${data.name}`);
    } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 p-3 space-y-2">
      <div className="flex gap-1.5 text-[11px] font-semibold">
        {[['products', 'Produkty ETA z bazy danych'], ['module', 'Zarejestrowane urządzenia gwarancyjne']].map(([k, l]) => (
          <button
            type="button"
            key={k}
            onClick={() => setMode(k)}
            className={`px-2.5 py-1 rounded-lg transition-colors ${mode === k ? 'bg-emerald-600 text-white' : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300'}`}
          >
            {l}
          </button>
        ))}
      </div>

      {safeSelected.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {safeSelected.map((id) => (
            <span key={id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/40">
              <ShieldCheck size={12} className="text-emerald-500" />
              {known[id]?.name || `Urządzenie #${id}`}{known[id]?.serial_number ? ` (SN: ${known[id].serial_number})` : ''}
              <button type="button" onClick={() => toggle(id)} className="hover:text-red-500 ml-1 font-bold">×</button>
            </span>
          ))}
        </div>
      )}

      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
        <input
          className={`${inputCls} pl-8`}
          placeholder="Szukaj po nazwie produktu, numerze fabrycznym, zleceniu, linii..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {mode === 'products' && (
        <div className="max-h-48 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-700">
          {(products || []).length === 0 ? (
            <div className="text-[11px] text-neutral-400 py-3 text-center flex items-center justify-center gap-1">
              <PackageSearch size={14} /> Brak produktów w bazie spełniających kryteria
            </div>
          ) : (
            (products || []).map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 py-1.5 px-2 hover:bg-neutral-50 dark:hover:bg-neutral-700/40 rounded-lg">
                <span className="text-xs">
                  <b>{p.name}</b>
                  <span className="text-neutral-400">
                    {p.serial_number ? ` · SN: ${p.serial_number}` : ''}
                    {p.order_number ? ` · zam: ${p.order_number}` : ''}
                    {p.warranty_date ? ` · gwar. do: ${p.warranty_date}` : ''}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => importProduct(p)}
                  className="flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 hover:bg-emerald-100 text-[11px] font-semibold border border-emerald-200 dark:border-emerald-800/40"
                >
                  <Plus size={12} /> {p.device_id ? 'Wybierz' : 'Przypisz'}
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {mode === 'module' && (
        <div className="max-h-48 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-700">
          {(list || []).length === 0 ? (
            <div className="text-[11px] text-neutral-400 py-3 text-center">
              Brak zarejestrowanych urządzeń{contractId ? ' w tym kontrakcie' : ''}. Przełącz na zakładkę "Produkty ETA z bazy danych", aby przypisać urządzenie.
            </div>
          ) : (
            (list || []).map((d) => (
              <button
                type="button"
                key={d.id}
                onClick={() => toggle(d.id)}
                className="w-full flex items-center justify-between gap-2 py-1.5 px-2 text-left hover:bg-neutral-50 dark:hover:bg-neutral-700/40 rounded-lg"
              >
                <span className="text-xs">
                  <b>{d.name}</b>
                  <span className="text-neutral-400">
                    {d.serial_number ? ` · SN: ${d.serial_number}` : ''}
                    {d.location ? ` · ${d.location}` : ''}
                  </span>
                </span>
                {safeSelected.includes(d.id) && <Check size={14} className="text-emerald-600" />}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default DevicePicker;
