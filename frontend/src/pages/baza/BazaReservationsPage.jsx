import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CalendarClock, Plus, Play, CheckCircle2, XCircle, AlertTriangle, Wrench
} from 'lucide-react';
import toast from 'react-hot-toast';
import useAuthStore from '../../store/authStore';
import {
  bApi, useBazaMeta, cardCls, inputCls, labelCls, btnPrimary, btnSecondary,
  btnSuccess, VehicleTypeBadge, BazaModal, fmtDT, fmtNum, errMsg
} from '../../components/baza/bazaCommon';

const BazaReservationsPage = () => {
  const { user } = useAuthStore();
  const { can, meta } = useBazaMeta();
  const canReserve = can('reservation_write');
  const canFleetWrite = can('fleet_write');
  const [searchParams, setSearchParams] = useSearchParams();

  const [reservations, setReservations] = useState([]);
  const [issues, setIssues] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('reservations'); // 'reservations' | 'issues'

  const [showNewModal, setShowNewModal] = useState(searchParams.get('new') === '1');
  const [returnModal, setReturnModal] = useState(null); // reservation object
  const [endMileage, setEndMileage] = useState('');

  const [issueModal, setIssueModal] = useState(false);
  const [issueForm, setIssueForm] = useState({ car_id: '', title: '', description: '', priority: 'normal' });

  const today = new Date().toISOString().slice(0, 16);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 16);

  const [form, setForm] = useState({
    car_id: '',
    driver_name: user?.full_name || user?.username || '',
    site: '',
    purpose: '',
    start_date: today,
    end_date: tomorrow,
    notes: ''
  });

  const load = async () => {
    try {
      setLoading(true);
      const [rRes, iRes, vRes] = await Promise.all([
        bApi.get('/reservations'),
        bApi.get('/vehicle-issues'),
        bApi.get('/vehicles')
      ]);
      setReservations(rRes.data || []);
      setIssues(iRes.data || []);
      setVehicles((vRes.data || []).filter((v) => v.status !== 'inactive'));
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreateReservation = async (e) => {
    e.preventDefault();
    try {
      await bApi.post('/reservations', form);
      toast.success('Zarezerwowano pojazd / maszynę (termin dodany do kalendarza)');
      setShowNewModal(false);
      setSearchParams({});
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleStartTrip = async (rv) => {
    try {
      await bApi.put(`/reservations/${rv.id}`, { status: 'active' });
      toast.success('Rozpoczęto wyjazd — zaktualizowano lokalizację pojazdu');
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleCompleteTrip = async (e) => {
    e.preventDefault();
    if (!returnModal) return;
    try {
      await bApi.put(`/reservations/${returnModal.id}`, {
        status: 'completed',
        end_mileage: endMileage || returnModal.car?.mileage || null,
        return_site: 'Baza Gliwice'
      });
      toast.success('Zakończono wyjazd i zaktualizowano stan licznika');
      setReturnModal(null);
      setEndMileage('');
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleCancel = async (rv) => {
    if (!window.confirm('Anulować tę rezerwację?')) return;
    try {
      await bApi.put(`/reservations/${rv.id}`, { status: 'cancelled' });
      toast.success('Rezerwacja anulowana');
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleCreateIssue = async (e) => {
    e.preventDefault();
    try {
      await bApi.post('/vehicle-issues', issueForm);
      toast.success('Zgłoszono usterkę do warsztatu');
      setIssueModal(false);
      setIssueForm({ car_id: '', title: '', description: '', priority: 'normal' });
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
            Rezerwacje Pojazdów, Maszyn i Zgłoszenia Usterek
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Planuj wyjazdy samochodów, transport koparek i przyczep na budowy bez kolizji terminów oraz zgłaszaj usterki bezpośrednio do mechanika.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canReserve && (
            <>
              <button onClick={() => setIssueModal(true)} className={btnSecondary}>
                <AlertTriangle size={15} className="text-amber-500" /> Zgłoś usterkę w pojeździe
              </button>
              <button onClick={() => setShowNewModal(true)} className={btnPrimary}>
                <Plus size={15} /> Nowa rezerwacja pojazdu / maszyny
              </button>
            </>
          )}
        </div>
      </div>

      {/* Przełącznik zakładek */}
      <div className="flex gap-2">
        <button
          onClick={() => setTab('reservations')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'reservations' ? 'bg-amber-500 text-white' : 'bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700'
          }`}
        >
          <CalendarClock size={15} /> Rezerwacje i wyjazdy ({reservations.filter((r) => r.status !== 'cancelled').length})
        </button>
        <button
          onClick={() => setTab('issues')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'issues' ? 'bg-amber-500 text-white' : 'bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700'
          }`}
        >
          <Wrench size={15} /> Zgłoszone usterki kierowców ({issues.filter((i) => i.status !== 'resolved').length})
        </button>
      </div>

      {tab === 'reservations' ? (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-neutral-50 dark:bg-neutral-900/60 text-neutral-500 uppercase border-b border-neutral-200 dark:border-neutral-700">
                <tr>
                  <th className="px-4 py-3">Pojazd / Maszyna</th>
                  <th className="px-4 py-3">Kierowca / Operator</th>
                  <th className="px-4 py-3">Budowa / Cel</th>
                  <th className="px-4 py-3">Termin od – do</th>
                  <th className="px-4 py-3">Licznik</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Obsługa dyspozytorska</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
                {loading ? (
                  <tr><td colSpan="7" className="px-4 py-10 text-center text-neutral-400">Ładowanie rezerwacji...</td></tr>
                ) : reservations.length === 0 ? (
                  <tr><td colSpan="7" className="px-4 py-10 text-center text-neutral-400">Brak rezerwacji. Kliknij „Nowa rezerwacja pojazdu / maszyny”.</td></tr>
                ) : (
                  reservations.map((rv) => (
                    <tr key={rv.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/30">
                      <td className="px-4 py-3">
                        <div className="font-bold text-neutral-900 dark:text-white">
                          {rv.car ? `${rv.car.brand} ${rv.car.model}` : `Pojazd #${rv.car_id}`}
                          {rv.car?.plate_number ? ` (${rv.car.plate_number})` : ''}
                        </div>
                        <div className="mt-1"><VehicleTypeBadge type={rv.car?.vehicle_type || 'car'} /></div>
                      </td>
                      <td className="px-4 py-3 font-semibold">{rv.driver_name}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-amber-600">{rv.site || 'Wyjazd służbowy'}</div>
                        {rv.purpose && <div className="text-neutral-400">{rv.purpose}</div>}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px]">
                        <div>Od: {fmtDT(rv.start_date)}</div>
                        <div>Do: {fmtDT(rv.end_date)}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        {rv.start_mileage ? `${fmtNum(rv.start_mileage, 0)}` : '—'}
                        {rv.end_mileage ? ` → ${fmtNum(rv.end_mileage, 0)} ${rv.car?.meter_unit || 'km'}` : ''}
                      </td>
                      <td className="px-4 py-3">
                        {rv.status === 'active' ? (
                          <span className="px-2.5 py-1 rounded-full font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">W trasie / wydany</span>
                        ) : rv.status === 'reserved' ? (
                          <span className="px-2.5 py-1 rounded-full font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">Zarezerwowany</span>
                        ) : rv.status === 'completed' ? (
                          <span className="px-2.5 py-1 rounded-full font-bold bg-neutral-100 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300">Zwrócony</span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full font-bold bg-red-100 text-red-600">Anulowana</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5">
                        {rv.status === 'reserved' && (
                          <>
                            <button onClick={() => handleStartTrip(rv)} className={btnSuccess} title="Wydaj pojazd / rozpocznij wyjazd">
                              <Play size={12} /> Wydaj
                            </button>
                            <button onClick={() => handleCancel(rv)} className={btnSecondary} title="Anuluj">
                              <XCircle size={13} />
                            </button>
                          </>
                        )}
                        {rv.status === 'active' && (
                          <button
                            onClick={() => {
                              setReturnModal(rv);
                              setEndMileage(rv.car?.mileage || '');
                            }}
                            className={btnPrimary}
                          >
                            <CheckCircle2 size={13} /> Zwrot na bazę
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {issues.length === 0 ? (
            <div className={`${cardCls} p-10 text-center text-xs text-neutral-400 md:col-span-2`}>
              Brak zgłoszonych usterek w pojazdach i maszynach.
            </div>
          ) : (
            issues.map((iss) => (
              <div key={iss.id} className={`${cardCls} p-4 flex flex-col justify-between gap-3`}>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-sm text-neutral-900 dark:text-white">
                      {iss.car ? `${iss.car.brand} ${iss.car.model} (${iss.car.plate_number || ''})` : `Pojazd #${iss.car_id}`}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      iss.status === 'resolved'
                        ? 'bg-emerald-100 text-emerald-700'
                        : iss.priority === 'critical' || iss.priority === 'high'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-800'
                    }`}>
                      {iss.status === 'resolved' ? 'Rozwiązane' : `Priorytet: ${iss.priority}`}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-neutral-800 dark:text-neutral-200 mt-1.5">{iss.title}</div>
                  {iss.description && <p className="text-xs text-neutral-500 mt-1">{iss.description}</p>}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-neutral-100 dark:border-neutral-700 text-[11px] text-neutral-400">
                  <span>Zgłosił: {iss.reported_by_name || 'Kierowca'} • {fmtDT(iss.created_at)}</span>
                  {canFleetWrite && iss.status !== 'resolved' && (
                    <button
                      onClick={async () => {
                        await bApi.put(`/vehicle-issues/${iss.id}`, { status: 'resolved' });
                        toast.success('Oznaczono usterkę jako usuniętą');
                        load();
                      }}
                      className={btnSuccess}
                    >
                      <CheckCircle2 size={12} /> Oznacz jako naprawione
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Modal nowej rezerwacji */}
      <BazaModal
        open={showNewModal}
        onClose={() => { setShowNewModal(false); setSearchParams({}); }}
        title="Rezerwacja pojazdu, maszyny ciężkiej lub przyczepy"
        subtitle="System automatycznie sprawdzi dostępność w wybranym przedziale czasu."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreateReservation} className="space-y-3.5">
          <div>
            <label className={labelCls}>Wybierz pojazd / koparkę / przyczepę *</label>
            <select
              required
              value={form.car_id}
              onChange={(e) => setForm({ ...form, car_id: e.target.value })}
              className={inputCls}
            >
              <option value="">— Wybierz z listy —</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  [{v.vehicle_type === 'heavy_machinery' ? 'MASZYNA' : v.vehicle_type === 'other' ? 'PRZYCZEPA' : 'AUTO'}] {v.brand} {v.model} {v.plate_number ? `(${v.plate_number})` : ''} — {v.current_site || 'Baza'}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Kierowca / Operator *</label>
              <input required value={form.driver_name} onChange={(e) => setForm({ ...form, driver_name: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Budowa / Miejsce docelowe</label>
              <input
                list="res-sites-list"
                value={form.site}
                onChange={(e) => setForm({ ...form, site: e.target.value })}
                placeholder="np. Gierałtowice / Rybnik / LOT A"
                className={inputCls}
              />
              <datalist id="res-sites-list">
                {(meta?.known_sites || []).map((s) => <option key={s} value={s} />)}
              </datalist>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Od kiedy *</label>
              <input type="datetime-local" required value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Do kiedy *</label>
              <input type="datetime-local" required value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Cel wyjazdu / uwagi</label>
            <input value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} placeholder="np. Dowóz bębnów kablowych / Prace ziemne" className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNewModal(false)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnPrimary}>Zarezerwuj termin</button>
          </div>
        </form>
      </BazaModal>

      {/* Modal zwrotu pojazdu */}
      <BazaModal
        open={Boolean(returnModal)}
        onClose={() => setReturnModal(null)}
        title="Zwrot pojazdu / maszyny na bazę"
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleCompleteTrip} className="space-y-3.5">
          <div>
            <label className={labelCls}>Stan licznika przy zwrocie ({returnModal?.car?.meter_unit || 'km'})</label>
            <input type="number" value={endMileage} onChange={(e) => setEndMileage(e.target.value)} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReturnModal(null)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnSuccess}>Zatwierdź zwrot</button>
          </div>
        </form>
      </BazaModal>

      {/* Modal zgłoszenia usterki */}
      <BazaModal
        open={issueModal}
        onClose={() => setIssueModal(false)}
        title="Zgłoś usterkę lub brak w pojeździe / maszynie"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateIssue} className="space-y-3.5">
          <div>
            <label className={labelCls}>Pojazd / Maszyna *</label>
            <select required value={issueForm.car_id} onChange={(e) => setIssueForm({ ...issueForm, car_id: e.target.value })} className={inputCls}>
              <option value="">— Wybierz —</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>{v.brand} {v.model} ({v.plate_number || 'brak nr'})</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Krótki tytuł usterki *</label>
            <input required value={issueForm.title} onChange={(e) => setIssueForm({ ...issueForm, title: e.target.value })} placeholder="np. Bicie przy hamowaniu / Wyciek z siłownika" className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Priorytet</label>
            <select value={issueForm.priority} onChange={(e) => setIssueForm({ ...issueForm, priority: e.target.value })} className={inputCls}>
              <option value="low">Niski (przy okazji serwisu)</option>
              <option value="normal">Normalny</option>
              <option value="high">Wysoki (pilne)</option>
              <option value="critical">Krytyczny (pojazd unieruchomiony!)</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Opis szczegółowy</label>
            <textarea rows={3} value={issueForm.description} onChange={(e) => setIssueForm({ ...issueForm, description: e.target.value })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setIssueModal(false)} className={btnSecondary}>Anuluj</button>
            <button type="submit" className={btnPrimary}>Wyślij zgłoszenie</button>
          </div>
        </form>
      </BazaModal>
    </div>
  );
};

export default BazaReservationsPage;
