import React, { useEffect, useState, useCallback } from 'react';
import { Building2, Plus, Search, ShieldCheck, Mail, Phone, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import {
  useWarrantyMeta, PageHeader, Modal, Field, Empty, card, inputCls, btnPrimary, btnGhost, fmtD, toDateInput, errMsg
} from '../../components/warranty/common';

const emptyVendor = { name: '', type: 'producent', contact_person: '', email: '', phone: '', service_contact: '', complaint_rules: '', notes: '', active: true };
const emptyGuarantee = { contract_id: '', scope: '', start_date: '', end_date: '', claim_rules: '', response_hours: '', fix_days: '', notes: '' };

const VendorModal = ({ vendorId, meta, me, onClose, onSaved }) => {
  const [v, setV] = useState(vendorId ? null : { ...emptyVendor });
  const [tab, setTab] = useState('data');
  const [saving, setSaving] = useState(false);
  const [gForm, setGForm] = useState({ ...emptyGuarantee });
  const [showAddG, setShowAddG] = useState(false);

  const load = useCallback(async () => {
    if (!vendorId) return;
    try {
      const { data } = await api.get('/warranty/vendors');
      const found = data.find((x) => x.id === Number(vendorId));
      if (found) setV(found);
    } catch (e) {
      toast.error(errMsg(e));
    }
  }, [vendorId]);

  useEffect(() => { load(); }, [load]);

  if (!v) return <Modal title="Producent" onClose={onClose}><Empty>Ładowanie...</Empty></Modal>;

  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const setG = (k) => (e) => setGForm({ ...gForm, [k]: e.target.value });
  const canEdit = me.perms.vendor_write;

  const save = async () => {
    if (!v.name.trim()) return toast.error('Nazwa jest wymagana');
    setSaving(true);
    try {
      const body = { ...v };
      delete body.guarantees;
      const { data } = vendorId
        ? await api.put(`/warranty/vendors/${vendorId}`, body)
        : await api.post('/warranty/vendors', body);
      toast.success('Zapisano producenta');
      onSaved(data, !vendorId);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const addGuarantee = async () => {
    try {
      await api.post(`/warranty/vendors/${vendorId}/guarantees`, {
        ...gForm,
        contract_id: gForm.contract_id || null,
        response_hours: gForm.response_hours || null,
        fix_days: gForm.fix_days || null
      });
      toast.success('Dodano odrębną gwarancję dostawcy');
      setGForm({ ...emptyGuarantee });
      setShowAddG(false);
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <Modal
      wide
      title={vendorId ? `Dostawca: ${v.name}` : 'Nowy producent / podwykonawca'}
      onClose={onClose}
      footer={
        canEdit && tab === 'data' ? (
          <>
            <button className={btnGhost} onClick={onClose}>Zamknij</button>
            <button className={btnPrimary} onClick={save} disabled={saving}><Save size={14} /> Zapisz</button>
          </>
        ) : (
          <button className={btnGhost} onClick={onClose}>Zamknij</button>
        )
      }
    >
      {vendorId && (
        <div className="flex gap-1 mb-4 border-b border-neutral-100 dark:border-neutral-700">
          {[
            ['data', 'Dane podstawowe i serwis'],
            ['guarantees', `Odrębne gwarancje dostawcy (${v.guarantees?.length || 0})`]
          ].map(([k, l]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`px-3 py-2 text-xs font-semibold border-b-2 ${
                tab === k ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400' : 'border-transparent text-neutral-500'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      )}

      {tab === 'data' && (
        <fieldset disabled={!canEdit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Nazwa firmy / dostawcy *">
              <input className={inputCls} value={v.name} onChange={set('name')} />
            </Field>
            <Field label="Typ">
              <select className={inputCls} value={v.type} onChange={set('type')}>
                <option value="producent">Producent</option>
                <option value="podwykonawca">Podwykonawca</option>
              </select>
            </Field>
            <Field label="Osoba kontaktowa">
              <input className={inputCls} value={v.contact_person || ''} onChange={set('contact_person')} />
            </Field>
            <Field label="E-mail (do reklamacji i ponagleń)">
              <input className={inputCls} type="email" value={v.email || ''} onChange={set('email')} />
            </Field>
            <Field label="Telefon">
              <input className={inputCls} value={v.phone || ''} onChange={set('phone')} />
            </Field>
            <Field label="Status">
              <select className={inputCls} value={v.active ? '1' : '0'} onChange={(e) => setV({ ...v, active: e.target.value === '1' })}>
                <option value="1">Aktywny</option>
                <option value="0">Nieaktywny</option>
              </select>
            </Field>
          </div>
          <Field label="Kontakt do serwisu i procedura zgłoszeniowa">
            <textarea rows={3} className={inputCls} value={v.service_contact || ''} onChange={set('service_contact')} placeholder="Dane infolinii, portal serwisowy, wymagany format zgłoszenia..." />
          </Field>
          <Field label="Zasady reklamacji">
            <textarea rows={3} className={inputCls} value={v.complaint_rules || ''} onChange={set('complaint_rules')} placeholder="Warunki przyjęcia, ograniczenia, terminy..." />
          </Field>
          <Field label="Uwagi wewnętrzne">
            <textarea rows={2} className={inputCls} value={v.notes || ''} onChange={set('notes')} />
          </Field>
        </fieldset>
      )}

      {tab === 'guarantees' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 p-3 text-[11px] text-neutral-600 dark:text-neutral-300">
            Gwarancja producenta lub podwykonawcy ma <b>odrębny okres, zasady reklamacji oraz czas reakcji</b>. Nie należy jej utożsamiać z gwarancją ETA wobec PKP PLK.
          </div>

          {!v.guarantees?.length ? (
            <Empty>Brak zdefiniowanych odrębnych gwarancji dla tego dostawcy.</Empty>
          ) : (
            <div className="space-y-2">
              {(v.guarantees || []).map((g) => (
                <div key={g.id} className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-neutral-900 dark:text-white">{g.scope || 'Gwarancja ogólna'}</span>
                    <span className="text-[11px] text-neutral-400">{fmtD(g.start_date)} – {fmtD(g.end_date)}</span>
                  </div>
                  <div className="text-[11px] text-neutral-500">
                    Czas odp.: <b>{g.response_hours ? `${g.response_hours}h` : '-'}</b> · Czas usunięcia wady: <b>{g.fix_days ? `${g.fix_days} dni` : '-'}</b>
                  </div>
                  {g.claim_rules && <div className="text-[11px] text-neutral-600 dark:text-neutral-300 italic">{g.claim_rules}</div>}
                </div>
              ))}
            </div>
          )}

          {canEdit && !showAddG && (
            <button className={btnGhost} onClick={() => setShowAddG(true)}>
              <Plus size={14} /> Dodaj odrębną gwarancję
            </button>
          )}

          {canEdit && showAddG && (
            <div className="rounded-xl border border-dashed border-neutral-300 dark:border-neutral-600 p-3 space-y-3">
              <div className="text-xs font-bold">Nowa gwarancja producenta / podwykonawcy</div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Powiązany kontrakt (opcjonalnie)">
                  <select className={inputCls} value={gForm.contract_id} onChange={setG('contract_id')}>
                    <option value="">- Ogólna dla wszystkich -</option>
                    {(meta?.contracts || []).map((c) => (
                      <option key={c.id} value={c.id}>{c.contract_number}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Zakres / czego dotyczy">
                  <input className={inputCls} placeholder="np. Moduły zasilaczy, roboty teletechniczne" value={gForm.scope} onChange={setG('scope')} />
                </Field>
                <Field label="Początek gwarancji">
                  <input type="date" className={inputCls} value={gForm.start_date} onChange={setG('start_date')} />
                </Field>
                <Field label="Koniec gwarancji">
                  <input type="date" className={inputCls} value={gForm.end_date} onChange={setG('end_date')} />
                </Field>
                <Field label="Deklarowany czas odpowiedzi (godziny)">
                  <input type="number" className={inputCls} value={gForm.response_hours} onChange={setG('response_hours')} />
                </Field>
                <Field label="Deklarowany czas naprawy (dni)">
                  <input type="number" className={inputCls} value={gForm.fix_days} onChange={setG('fix_days')} />
                </Field>
              </div>
              <Field label="Zasady reklamacji">
                <textarea rows={2} className={inputCls} value={gForm.claim_rules} onChange={setG('claim_rules')} />
              </Field>
              <div className="flex justify-end gap-2">
                <button className={btnGhost} onClick={() => setShowAddG(false)}>Anuluj</button>
                <button className={btnPrimary} onClick={addGuarantee}><Plus size={14} /> Zapisz gwarancję</button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};

const WarrantyVendorsPage = () => {
  const { me, meta, reload: reloadMeta } = useWarrantyMeta();
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/warranty/vendors');
      setRows(data);
    } catch (e) {
      toast.error(errMsg(e));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (!me || !meta) return <Empty>Ładowanie...</Empty>;

  const filtered = rows.filter((r) => {
    if (!q) return true;
    const l = q.toLowerCase();
    return (
      r.name?.toLowerCase().includes(l) ||
      r.contact_person?.toLowerCase().includes(l) ||
      r.email?.toLowerCase().includes(l) ||
      r.phone?.toLowerCase().includes(l)
    );
  });

  return (
    <div className="space-y-4">
      <PageHeader
        icon={Building2}
        title="Producenci i podwykonawcy"
        subtitle="Rozdzielenie odpowiedzialności ETA od obowiązków producentów: osobne okresy gwarancji, kontakty do serwisu i zasady reklamacji"
        actions={
          me.perms.vendor_write && (
            <button className={btnPrimary} onClick={() => setEdit('new')}>
              <Plus size={15} /> Nowy producent / podwykonawca
            </button>
          )
        }
      />

      <div className={`${card} p-4`}>
        <div className="relative max-w-md">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            className={`${inputCls} pl-9`}
            placeholder="Szukaj po nazwie, osobie, mailu, telefonie..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>

      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="bg-neutral-50/70 dark:bg-neutral-900/40 text-neutral-500 uppercase text-[10px] font-bold">
              {['Firma / Dostawca', 'Typ', 'Kontakt', 'Gwarancje dostawcy', 'Sprawy', ''].map((h) => (
                <th key={h} className="py-2.5 px-4">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
            {!Array.isArray(filtered) || !filtered.length ? (
              <tr><td colSpan={6}><Empty>Brak podmiotów spełniających kryteria</Empty></td></tr>
            ) : (
              filtered.map((v) => (
                <tr
                  key={v.id}
                  className="hover:bg-neutral-50/80 dark:hover:bg-neutral-700/30 cursor-pointer"
                  onClick={() => setEdit(v.id)}
                >
                  <td className="py-3 px-4 font-bold text-neutral-900 dark:text-white">
                    {v.name}
                    {!v.active && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-neutral-200 text-neutral-600">Nieaktywny</span>}
                  </td>
                  <td className="py-3 px-4 capitalize">{v.type}</td>
                  <td className="py-3 px-4">
                    <div>{v.contact_person || '-'}</div>
                    <div className="text-[11px] text-neutral-400 flex items-center gap-2 mt-0.5">
                      {v.email && <span className="flex items-center gap-1"><Mail size={11} /> {v.email}</span>}
                      {v.phone && <span className="flex items-center gap-1"><Phone size={11} /> {v.phone}</span>}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1 font-semibold text-neutral-700 dark:text-neutral-300">
                      <ShieldCheck size={14} className="text-emerald-600" /> {v.guarantees?.length || 0}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <b>{v.tickets_open}</b> otwartych <span className="text-neutral-400">/ {v.tickets_total}</span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button className="text-[11px] font-semibold text-emerald-600 hover:underline">
                      Szczegóły
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {edit && (
        <VendorModal
          vendorId={edit === 'new' ? null : edit}
          meta={meta}
          me={me}
          onClose={() => setEdit(null)}
          onSaved={() => {
            reloadMeta();
            load();
            setEdit(null);
          }}
        />
      )}
    </div>
  );
};

export default WarrantyVendorsPage;
