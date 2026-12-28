import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { AlertTriangle } from 'lucide-react';
import api from '../../api/axios';
import DevicePicker from './DevicePicker';
import { Modal, Field, inputCls, btnPrimary, btnGhost, errMsg, toLocalInput } from './common';

const NewTicketModal = ({ meta, canManage, onClose, onCreated }) => {
  const [f, setF] = useState({
    priority: 'P3', channel: 'email', received_at: toLocalInput(new Date()), occurred_at: '', contract_id: '', vendor_id: '',
    owner_id: '', reporter: '', contact_person: '', pkp_unit: '', location_text: '', line_number: '', kilometer: '', station: '',
    branch: '', title: '', description: '', traffic_impact: ''
  });
  const [deviceIds, setDeviceIds] = useState([]);
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const critical = f.priority === 'P1';

  const onContract = (e) => {
    const id = e.target.value;
    const c = meta.contracts.find((x) => String(x.id) === id);
    setF({ ...f, contract_id: id, pkp_unit: c?.pkp_unit || f.pkp_unit });
  };

  const submit = async () => {
    if (!critical && !f.title.trim() && !f.description.trim()) return toast.error('Podaj tytuł lub opis zgłoszenia');
    setSaving(true);
    try {
      const body = { ...f, device_ids: deviceIds };
      Object.keys(body).forEach((k) => { if (body[k] === '') delete body[k]; });
      const { data } = await api.post('/warranty/tickets', body);
      toast.success(`Zarejestrowano zgłoszenie ${data.ticket_number}`);
      onCreated(data);
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  return (
    <Modal
      wide title="Nowe zgłoszenie gwarancyjne" onClose={onClose}
      footer={<><button className={btnGhost} onClick={onClose}>Anuluj</button><button className={btnPrimary} onClick={submit} disabled={saving}>{saving ? 'Zapisywanie...' : 'Zarejestruj zgłoszenie'}</button></>}
    >
      <div className="space-y-4">
        <div className={`rounded-xl p-3 text-xs border ${critical ? 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/30 dark:border-red-800/50 dark:text-red-300' : 'bg-neutral-50 border-neutral-200 text-neutral-600 dark:bg-neutral-900 dark:border-neutral-700 dark:text-neutral-300'}`}>
          {critical
            ? <span className="flex items-start gap-2"><AlertTriangle size={14} className="mt-0.5 shrink-0" /> Awaria krytyczna (P1): brak dodatkowych danych nie blokuje rejestracji. Wskazane osoby zostaną niezwłocznie powiadomione - resztę uzupełnisz później.</span>
            : 'Numer sprawy (GW/rok/nr budowy/nr) nadawany jest automatycznie po wybraniu kontraktu. Terminy SLA uruchomią się zgodnie z konfiguracją kontraktu.'}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Priorytet (wewnętrzny ETA)">
            <select className={inputCls} value={f.priority} onChange={set('priority')}>
              {Object.entries(meta?.priorities || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Kanał zgłoszenia">
            <select className={inputCls} value={f.channel} onChange={set('channel')}>
              {(meta?.channels || []).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Data i godzina wpływu"><input type="datetime-local" className={inputCls} value={f.received_at} onChange={set('received_at')} /></Field>
          <Field label="Data i godzina wystąpienia"><input type="datetime-local" className={inputCls} value={f.occurred_at} onChange={set('occurred_at')} /></Field>
          <Field label="Kontrakt / umowa">
            <select className={inputCls} value={f.contract_id} onChange={onContract}>
              <option value="">- brak / do ustalenia -</option>
              {(meta?.contracts || []).filter((c) => c.status === 'aktywny').map((c) => <option key={c.id} value={c.id}>{c.contract_number}{c.task_name ? ` · ${c.task_name}` : ''}</option>)}
            </select>
          </Field>
          <Field label="Producent / podwykonawca">
            <select className={inputCls} value={f.vendor_id} onChange={set('vendor_id')}>
              <option value="">- brak -</option>
              {(meta?.vendors || []).filter((v) => v.active !== false && v.is_active !== false).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </Field>
          <Field label="Zgłaszający"><input className={inputCls} value={f.reporter} onChange={set('reporter')} /></Field>
          <Field label="Osoba kontaktowa"><input className={inputCls} value={f.contact_person} onChange={set('contact_person')} /></Field>
          <Field label="Jednostka PKP PLK"><input className={inputCls} value={f.pkp_unit} onChange={set('pkp_unit')} /></Field>
          <Field label="Miejsce / obiekt"><input className={inputCls} value={f.location_text} onChange={set('location_text')} /></Field>
          <Field label="Linia kolejowa (LK)"><input className={inputCls} value={f.line_number} onChange={set('line_number')} /></Field>
          <Field label="Kilometr"><input className={inputCls} value={f.kilometer} onChange={set('kilometer')} /></Field>
          <Field label="Posterunek"><input className={inputCls} value={f.station} onChange={set('station')} /></Field>
          <Field label="Branża"><input className={inputCls} value={f.branch} onChange={set('branch')} placeholder="np. srk, telekomunikacja" /></Field>
          {canManage && (
            <Field label="Właściciel sprawy">
              <select className={inputCls} value={f.owner_id} onChange={set('owner_id')}>
                <option value="">- nieprzydzielone -</option>
                {(meta?.users || []).map((u) => <option key={u.id} value={u.id}>{u.name || u.full_name || u.username}</option>)}
              </select>
            </Field>
          )}
        </div>

        <Field label="Tytuł zgłoszenia"><input className={inputCls} value={f.title} onChange={set('title')} placeholder="Krótki opis usterki" /></Field>
        <Field label="Opis objawów"><textarea rows={3} className={inputCls} value={f.description} onChange={set('description')} /></Field>
        <Field label="Wpływ na ruch / eksploatację"><input className={inputCls} value={f.traffic_impact} onChange={set('traffic_impact')} /></Field>

        <Field label="Urządzenia, których dotyczy zgłoszenie">
          <DevicePicker contractId={f.contract_id} vendors={meta?.vendors || []} selected={deviceIds} onChange={setDeviceIds} />
        </Field>
      </div>
    </Modal>
  );
};

export default NewTicketModal;
