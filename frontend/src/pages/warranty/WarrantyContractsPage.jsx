import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { FileSignature, Plus, Search, Timer, Trash2, Save, FileBarChart } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import {
  useWarrantyMeta, PageHeader, Modal, Field, Empty, card, inputCls, btnPrimary, btnGhost, fmtD, toDateInput, errMsg
} from '../../components/warranty/common';

const emptyContract = { contract_number: '', task_name: '', construction_number: '', pkp_unit: '', client_id: '', eta_warranty_start: '', eta_warranty_end: '', obligations: '', required_documents: '', notes: '', status: 'aktywny' };

const SlaEditor = ({ contract, meta, canEdit, reload }) => {
  const blank = { kind: 'confirmation', label: '', duration: 24, unit: 'hours', start_event: 'received', priority: '', warn_before_hours: '', escalation_user_id: '', escalation_after_hours: '' };
  const [f, setF] = useState(blank);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const kindLabel = (k) => meta?.timer_kinds?.[k] || k;
  const add = async () => {
    if (!f.label.trim() && !f.kind) return toast.error('Podaj nazwę terminu');
    try {
      await api.post(`/warranty/contracts/${contract.id}/sla-rules`, { ...f, label: f.label || kindLabel(f.kind), priority: f.priority || null, escalation_user_id: f.escalation_user_id || null, escalation_after_hours: f.escalation_after_hours === '' ? null : f.escalation_after_hours });
      toast.success('Dodano termin umowny'); setF(blank); reload();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const toggle = async (r) => { try { await api.put(`/warranty/sla-rules/${r.id}`, { active: !r.active }); reload(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div className="space-y-3">
      <p className="text-[11px] text-neutral-500">Terminy konfigurowane są dla każdego kontraktu osobno: rodzaj, długość, jednostka (godziny / dni kalendarzowe / dni robocze), moment startu, priorytet, progi powiadomień i eskalacja. System nie narzuca jednego terminu dla wszystkich umów.</p>
      {!contract.sla_rules?.length ? <Empty>Brak zdefiniowanych terminów - zgłoszenia tego kontraktu nie będą miały uruchamianych zegarów.</Empty> : (
        <div className="overflow-x-auto"><table className="w-full text-xs text-left">
          <thead><tr className="text-[10px] uppercase text-neutral-400"><th className="py-1.5 pr-2">Termin</th><th className="pr-2">Długość</th><th className="pr-2">Start</th><th className="pr-2">Priorytet</th><th className="pr-2">Powiadomienia (h przed)</th><th className="pr-2">Eskalacja</th><th></th></tr></thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
            {(contract.sla_rules || []).map((r) => (
              <tr key={r.id} className={r.active ? '' : 'opacity-40'}>
                <td className="py-2 pr-2 font-semibold">{r.label}<div className="text-[10px] text-neutral-400 font-normal">{kindLabel(r.kind)}</div></td>
                <td className="pr-2">{r.duration} {meta?.units?.[r.unit] || r.unit}</td><td className="pr-2">{meta?.start_events?.[r.start_event] || r.start_event}</td>
                <td className="pr-2">{r.priority || 'wszystkie'}</td><td className="pr-2">{r.warn_before_hours?.length ? r.warn_before_hours.join(', ') : 'domyślnie (25%)'}</td>
                <td className="pr-2">{r.escalation_user_id ? `${(meta?.users || []).find((u) => u.id === r.escalation_user_id)?.name || '#' + r.escalation_user_id}${r.escalation_after_hours ? ` po ${r.escalation_after_hours} h` : ' od razu'}` : '-'}</td>
                <td>{canEdit && <button className="text-[11px] text-neutral-500 hover:text-red-500" onClick={() => toggle(r)}>{r.active ? 'Wyłącz' : 'Włącz'}</button>}</td>
              </tr>
            ))}
          </tbody></table></div>
      )}
      {canEdit && (
        <div className="rounded-xl border border-dashed border-neutral-300 dark:border-neutral-600 p-3 grid grid-cols-2 md:grid-cols-4 gap-2 items-end">
          <Field label="Rodzaj"><select className={inputCls} value={f.kind} onChange={set('kind')}>{Object.entries(meta?.timer_kinds || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Nazwa (opcjonalnie)"><input className={inputCls} value={f.label} onChange={set('label')} /></Field>
          <Field label="Długość"><input type="number" min="1" className={inputCls} value={f.duration} onChange={set('duration')} /></Field>
          <Field label="Jednostka"><select className={inputCls} value={f.unit} onChange={set('unit')}>{Object.entries(meta?.units || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Początek biegu"><select className={inputCls} value={f.start_event} onChange={set('start_event')}>{Object.entries(meta?.start_events || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Priorytet"><select className={inputCls} value={f.priority} onChange={set('priority')}><option value="">wszystkie</option><option>P1</option><option>P2</option><option>P3</option></select></Field>
          <Field label="Powiadom (h przed, np. 24,4)"><input className={inputCls} value={f.warn_before_hours} onChange={set('warn_before_hours')} /></Field>
          <div />
          <Field label="Eskalacja do"><select className={inputCls} value={f.escalation_user_id} onChange={set('escalation_user_id')}><option value="">- brak -</option>{(meta?.users || []).map((u) => <option key={u.id} value={u.id}>{u.name || u.full_name || u.username}</option>)}</select></Field>
          <Field label="Po ilu h od przekroczenia"><input type="number" min="0" className={inputCls} placeholder="0 = od razu" value={f.escalation_after_hours} onChange={set('escalation_after_hours')} /></Field>
          <div className="col-span-2 flex justify-end"><button className={btnPrimary} onClick={add}><Plus size={14} /> Dodaj termin</button></div>
        </div>
      )}
    </div>
  );
};

const ContractModal = ({ contractId, initialData, meta, me, onClose, onSaved }) => {
  const [c, setC] = useState(() => {
    if (!contractId) return { ...emptyContract };
    if (initialData) {
      return {
        ...initialData,
        sla_rules: initialData.sla_rules || initialData.slaRules || [],
        vendor_guarantees: initialData.vendor_guarantees || initialData.vendorGuarantees || [],
        devices: initialData.devices || [],
        eta_warranty_start: toDateInput(initialData.eta_warranty_start),
        eta_warranty_end: toDateInput(initialData.eta_warranty_end)
      };
    }
    return null;
  });
  const [tab, setTab] = useState('data');
  const [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    if (!contractId) return;
    try {
      const { data } = await api.get(`/warranty/contracts/${contractId}`);
      setC({
        ...data,
        sla_rules: data.sla_rules || data.slaRules || [],
        vendor_guarantees: data.vendor_guarantees || data.vendorGuarantees || [],
        devices: data.devices || [],
        eta_warranty_start: toDateInput(data.eta_warranty_start),
        eta_warranty_end: toDateInput(data.eta_warranty_end)
      });
    } catch (e) {
      // Fallback: jeśli serwer nie został zrestartowany i zwrócił 404 dla /contracts/:id, pobierz z listy
      try {
        const { data: list } = await api.get('/warranty/contracts');
        const found = (list || []).find((x) => String(x.id) === String(contractId));
        if (found) {
          setC({
            ...found,
            sla_rules: found.sla_rules || found.slaRules || [],
            vendor_guarantees: found.vendor_guarantees || found.vendorGuarantees || [],
            devices: found.devices || [],
            eta_warranty_start: toDateInput(found.eta_warranty_start),
            eta_warranty_end: toDateInput(found.eta_warranty_end)
          });
          return;
        }
      } catch (fallbackErr) {}
      if (!initialData) {
        toast.error(errMsg(e));
      }
    }
  }, [contractId, initialData]);
  useEffect(() => { load(); }, [load]);
  if (!c) return <Modal title="Kontrakt" onClose={onClose}><Empty>Ładowanie...</Empty></Modal>;
  const set = (k) => (e) => setC({ ...c, [k]: e.target.value });
  const canEdit = me.perms.contract_write;
  const save = async () => {
    if (!c.contract_number.trim()) return toast.error('Numer umowy jest wymagany');
    setSaving(true);
    try {
      const body = { ...c }; delete body.sla_rules; delete body.devices; delete body.vendor_guarantees; delete body.client;
      const { data } = contractId ? await api.put(`/warranty/contracts/${contractId}`, body) : await api.post('/warranty/contracts', body);
      toast.success('Zapisano kontrakt'); onSaved(data, !contractId);
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };
  return (
    <Modal wide title={contractId ? `Kontrakt ${c.contract_number}` : 'Nowy kontrakt'} onClose={onClose}
      footer={canEdit && tab === 'data' ? <><button className={btnGhost} onClick={onClose}>Zamknij</button><button className={btnPrimary} onClick={save} disabled={saving}><Save size={14} /> Zapisz</button></> : <button className={btnGhost} onClick={onClose}>Zamknij</button>}>
      {contractId && (
        <div className="flex gap-1 mb-4 border-b border-neutral-100 dark:border-neutral-700">
          {[['data', 'Dane i gwarancja ETA'], ['sla', `Terminy umowne (${(c.sla_rules || c.slaRules || []).filter((r) => r.active).length || 0})`], ['vendors', `Gwarancje dostawców (${(c.vendor_guarantees || []).length || 0})`], ['devices', `Urządzenia (${(c.devices || []).length || 0})`]].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`px-3 py-2 text-xs font-semibold border-b-2 ${tab === k ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400' : 'border-transparent text-neutral-500'}`}>{l}</button>
          ))}
        </div>
      )}
      {tab === 'data' && (
        <fieldset disabled={!canEdit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Numer umowy *"><input className={inputCls} value={c.contract_number} onChange={set('contract_number')} /></Field>
            <Field label="Numer budowy (w numerze GW)"><input className={inputCls} value={c.construction_number || ''} onChange={set('construction_number')} /></Field>
            <Field label="Status"><select className={inputCls} value={c.status} onChange={set('status')}><option value="aktywny">aktywny</option><option value="zakończony">zakończony</option><option value="archiwalny">archiwalny</option></select></Field>
            <Field label="Nazwa zadania" className="sm:col-span-2"><input className={inputCls} value={c.task_name || ''} onChange={set('task_name')} /></Field>
            <Field label="Jednostka PKP PLK"><input className={inputCls} value={c.pkp_unit || ''} onChange={set('pkp_unit')} /></Field>
            <Field label="Gwarancja ETA: początek ochrony"><input type="date" className={inputCls} value={c.eta_warranty_start || ''} onChange={set('eta_warranty_start')} /></Field>
            <Field label="Gwarancja ETA: koniec ochrony"><input type="date" className={inputCls} value={c.eta_warranty_end || ''} onChange={set('eta_warranty_end')} /></Field>
          </div>
          <Field label="Obowiązki wynikające z umowy z klientem / PKP PLK"><textarea rows={3} className={inputCls} value={c.obligations || ''} onChange={set('obligations')} /></Field>
          <Field label="Dokumenty wymagane przy zamknięciu zgłoszenia"><textarea rows={2} className={inputCls} value={c.required_documents || ''} onChange={set('required_documents')} /></Field>
          <Field label="Uwagi"><textarea rows={2} className={inputCls} value={c.notes || ''} onChange={set('notes')} /></Field>
          {!canEdit && <p className="text-[11px] text-neutral-400">Edycja kontraktów: administrator lub kierownik kontraktu.</p>}
        </fieldset>
      )}
      {tab === 'sla' && <SlaEditor contract={c} meta={meta} canEdit={me.perms.sla_admin} reload={load} />}
      {tab === 'vendors' && (!(c.vendor_guarantees || []).length ? <Empty>Brak gwarancji dostawców powiązanych z tym kontraktem (dodasz je w zakładce Producenci).</Empty> : (
        <ul className="divide-y divide-neutral-100 dark:divide-neutral-700/60">{(c.vendor_guarantees || []).map((g) => <li key={g.id} className="py-2 text-xs"><b>{g.vendor?.name}</b> · {g.scope || '-'} · {fmtD(g.start_date)} – {fmtD(g.end_date)}</li>)}</ul>
      ))}
      {tab === 'devices' && (!(c.devices || []).length ? <Empty>Brak urządzeń w kontrakcie</Empty> : (
        <ul className="divide-y divide-neutral-100 dark:divide-neutral-700/60">{(c.devices || []).map((d) => <li key={d.id} className="py-2 text-xs"><b>{d.name}</b> <span className="text-neutral-400">{d.serial_number ? `SN ${d.serial_number}` : ''} {d.location ? `· ${d.location}` : ''}</span></li>)}</ul>
      ))}
    </Modal>
  );
};

const WarrantyContractsPage = () => {
  const { me, meta, reload: reloadMeta } = useWarrantyMeta();
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('aktywny');
  const [edit, setEdit] = useState(null);
  const load = useCallback(async () => { try { setRows((await api.get('/warranty/contracts', { params: { q: q || undefined, status } })).data); } catch (e) { toast.error(errMsg(e)); } }, [q, status]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  if (!me || !meta) return <Empty>Ładowanie...</Empty>;
  const today = new Date().setHours(0, 0, 0, 0);
  return (
    <div className="space-y-4">
      <PageHeader icon={FileSignature} title="Kontrakty i gwarancje ETA" subtitle="Okres ochrony, obowiązki z umowy i konfigurowalne terminy obsługi dla każdego kontraktu"
        actions={me.perms.contract_write && <button className={btnPrimary} onClick={() => setEdit('new')}><Plus size={15} /> Nowy kontrakt</button>} />
      <div className={`${card} p-4 flex flex-wrap gap-2`}>
        <div className="relative flex-1 min-w-60"><Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" /><input className={`${inputCls} pl-9`} placeholder="Szukaj: numer umowy, zadanie, jednostka, numer budowy..." value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className={`${inputCls} w-44`} value={status} onChange={(e) => setStatus(e.target.value)}><option value="aktywny">Aktywne</option><option value="zakończony">Zakończone</option><option value="archiwalny">Archiwalne</option><option value="all">Wszystkie</option></select>
      </div>
      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-xs text-left">
          <thead><tr className="bg-neutral-50/70 dark:bg-neutral-900/40 text-neutral-500 uppercase text-[10px] font-bold">{['Umowa', 'Zadanie / jednostka', 'Gwarancja ETA', 'Terminy SLA', 'Zgłoszenia', ''].map((h) => <th key={h} className="py-2.5 px-4">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
            {!Array.isArray(rows) || !rows.length ? <tr><td colSpan={6}><Empty>Brak kontraktów</Empty></td></tr> : rows.map((c) => {
              const end = c.eta_warranty_end ? new Date(c.eta_warranty_end).getTime() : null;
              const left = end ? Math.ceil((end - today) / 86400000) : null;
              return (
                <tr key={c.id} className="hover:bg-neutral-50/80 dark:hover:bg-neutral-700/30 cursor-pointer" onClick={() => setEdit(c.id)}>
                  <td className="py-3 px-4"><div className="font-bold text-neutral-900 dark:text-white">{c.contract_number}</div><div className="text-[10px] text-neutral-400">{c.construction_number ? `budowa ${c.construction_number}` : ''}</div></td>
                  <td className="py-3 px-4"><div>{c.task_name || '-'}</div><div className="text-[11px] text-neutral-400">{c.pkp_unit}</div></td>
                  <td className="py-3 px-4">{fmtD(c.eta_warranty_start)} – {fmtD(c.eta_warranty_end)}{left !== null && <div className={`text-[11px] font-semibold ${left < 0 ? 'text-neutral-400' : left <= 60 ? 'text-amber-600' : 'text-emerald-600'}`}>{left < 0 ? `wygasła ${-left} dni temu` : `pozostało ${left} dni`}</div>}</td>
                  <td className="py-3 px-4"><span className="inline-flex items-center gap-1 text-neutral-600 dark:text-neutral-300"><Timer size={13} /> {c.sla_rules?.length || 0}</span></td>
                  <td className="py-3 px-4"><b>{c.tickets_open}</b> otwartych <span className="text-neutral-400">/ {c.tickets_total}</span></td>
                  <td className="py-3 px-4 text-right"><Link onClick={(e) => e.stopPropagation()} to={`/warranty/reports?type=contract&contract_id=${c.id}`} className="text-[11px] font-semibold text-emerald-600 hover:underline inline-flex items-center gap-1"><FileBarChart size={12} /> Raport</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {edit && (
        <ContractModal
          contractId={edit === 'new' ? null : edit}
          initialData={edit === 'new' ? null : rows.find(r => r.id === edit)}
          meta={meta}
          me={me}
          onClose={() => setEdit(null)}
          onSaved={(data, isNew) => { reloadMeta(); load(); if (isNew) setEdit(data.id); else setEdit(null); }}
        />
      )}
    </div>
  );
};

export default WarrantyContractsPage;
