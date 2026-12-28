import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { LayoutDashboard, Inbox, Siren, AlarmClockOff, CalendarClock, Factory, ClipboardCheck, RefreshCw, Plus, UserX, ShieldAlert } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import NewTicketModal from '../../components/warranty/NewTicketModal';
import WarrantyPanelWorkspace from '../../components/warranty/WarrantyPanelWorkspace';
import WarrantyPanelSimple from '../../components/warranty/WarrantyPanelSimple';
import WarrantyPanelBoard from '../../components/warranty/WarrantyPanelBoard';
import WarrantyPanelCompact from '../../components/warranty/WarrantyPanelCompact';
import WarrantyPanelGuided from '../../components/warranty/WarrantyPanelGuided';
import { useWarrantyUiMode } from '../../components/warranty/warrantyUiModes';
import { useWarrantyMeta, PageHeader, PriorityBadge, StatusBadge, FlagChips, Empty, card, btnPrimary, btnGhost, fmtDT, fmtD, relTime, errMsg } from '../../components/warranty/common';

const Counter = ({ icon: Icon, label, value, hint, tone = 'neutral', onClick }) => {
  const tones = {
    neutral: 'text-neutral-900 dark:text-white', red: 'text-red-600 dark:text-red-400', amber: 'text-amber-600 dark:text-amber-400',
    blue: 'text-blue-600 dark:text-blue-400', emerald: 'text-emerald-600 dark:text-emerald-400', violet: 'text-violet-600 dark:text-violet-400'
  };
  const ring = value > 0 && tone === 'red' ? 'border-red-300 dark:border-red-800/60 bg-red-50/40 dark:bg-red-950/10' : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800';
  return (
    <button onClick={onClick} className={`text-left p-4 rounded-2xl border ${ring} hover:shadow-md hover:-translate-y-0.5 transition-all`}>
      <div className="flex items-center justify-between text-neutral-500"><span className="text-xs font-semibold">{label}</span><Icon size={18} className={tones[tone]} /></div>
      <div className={`text-3xl font-bold mt-2 ${tones[tone]}`}>{value}</div>
      <span className="text-[11px] text-neutral-400 mt-1 block">{hint}</span>
    </button>
  );
};

const WarrantyPanelPage = () => {
  const navigate = useNavigate();
  const { me, meta, can, loading: metaLoading } = useWarrantyMeta();
  const { uiMode } = useWarrantyUiMode();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setData((await api.get('/warranty/dashboard')).data); } catch (e) { toast.error(errMsg(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); const i = setInterval(load, 60000); return () => clearInterval(i); }, [load]);

  const go = (q) => navigate(`/warranty/tickets?${q}`);
  const c = data?.counters;

  if (uiMode === 'workspace') {
    return (
      <>
        <WarrantyPanelWorkspace
          data={data}
          loading={loading}
          load={load}
          go={go}
          canWrite={can('ticket_write')}
          onNewTicket={() => setShowNew(true)}
          me={me}
          metaLoading={metaLoading}
        />
        {showNew && meta && <NewTicketModal meta={meta} canManage={can('ticket_manage')} onClose={() => setShowNew(false)} onCreated={(t) => { setShowNew(false); navigate(`/warranty/tickets/${t.id}`); }} />}
      </>
    );
  }

  if (uiMode === 'simple') {
    return (
      <>
        <WarrantyPanelSimple
          data={data}
          loading={loading}
          load={load}
          go={go}
          canWrite={can('ticket_write')}
          onNewTicket={() => setShowNew(true)}
          me={me}
          metaLoading={metaLoading}
        />
        {showNew && meta && <NewTicketModal meta={meta} canManage={can('ticket_manage')} onClose={() => setShowNew(false)} onCreated={(t) => { setShowNew(false); navigate(`/warranty/tickets/${t.id}`); }} />}
      </>
    );
  }

  if (uiMode === 'board') {
    return (
      <>
        <WarrantyPanelBoard
          data={data}
          loading={loading}
          load={load}
          go={go}
          canWrite={can('ticket_write')}
          onNewTicket={() => setShowNew(true)}
        />
        {showNew && meta && <NewTicketModal meta={meta} canManage={can('ticket_manage')} onClose={() => setShowNew(false)} onCreated={(t) => { setShowNew(false); navigate(`/warranty/tickets/${t.id}`); }} />}
      </>
    );
  }

  if (uiMode === 'compact') {
    return (
      <>
        <WarrantyPanelCompact
          data={data}
          loading={loading}
          load={load}
          go={go}
          canWrite={can('ticket_write')}
          onNewTicket={() => setShowNew(true)}
        />
        {showNew && meta && <NewTicketModal meta={meta} canManage={can('ticket_manage')} onClose={() => setShowNew(false)} onCreated={(t) => { setShowNew(false); navigate(`/warranty/tickets/${t.id}`); }} />}
      </>
    );
  }

  if (uiMode === 'guided') {
    return (
      <>
        <WarrantyPanelGuided
          data={data}
          loading={loading}
          load={load}
          go={go}
          canWrite={can('ticket_write')}
          onNewTicket={() => setShowNew(true)}
          me={me}
          metaLoading={metaLoading}
        />
        {showNew && meta && <NewTicketModal meta={meta} canManage={can('ticket_manage')} onClose={() => setShowNew(false)} onCreated={(t) => { setShowNew(false); navigate(`/warranty/tickets/${t.id}`); }} />}
      </>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        icon={LayoutDashboard} title="Panel bieżącego nadzoru"
        subtitle="Zgłoszenia wymagające działania dzisiaj - bez ręcznego przeglądania całego rejestru"
        actions={<>
          <button className={btnGhost} onClick={load} disabled={loading}><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Odśwież</button>
          {can('ticket_write') && <button className={btnPrimary} onClick={() => setShowNew(true)}><Plus size={15} /> Nowe zgłoszenie</button>}
        </>}
      />

      {!metaLoading && me && !me.role && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800/50 p-3 text-xs text-amber-800 dark:text-amber-300">
          Nie masz przypisanej roli w module Gwarancji - masz dostęp tylko do podglądu. Poproś administratora o nadanie roli (Administracja → Role).
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
        <Counter icon={Inbox} label="Otwarte" value={c?.open ?? '-'} hint={`${c?.new ?? 0} nowych`} tone="blue" onClick={() => go('open=1')} />
        <Counter icon={UserX} label="Nieprzydzielone" value={c?.unassigned ?? '-'} hint="bez właściciela" tone="amber" onClick={() => go('open=1&owner_id=none')} />
        <Counter icon={Siren} label="Krytyczne P1" value={c?.critical ?? '-'} hint="szczególny nadzór" tone="red" onClick={() => go('open=1&priority=P1')} />
        <Counter icon={AlarmClockOff} label="Po terminie" value={c?.overdue ?? '-'} hint="przekroczony termin" tone="red" onClick={() => go('overdue=1')} />
        <Counter icon={CalendarClock} label="Terminy ≤ 3 dni" value={c?.due_soon ?? '-'} hint="zbliżające się" tone="amber" onClick={() => document.getElementById('deadlines')?.scrollIntoView({ behavior: 'smooth' })} />
        <Counter icon={Factory} label="Czeka na producenta" value={c?.waiting_vendor ?? '-'} hint="zewnętrzna interwencja" tone="violet" onClick={() => go('open=1&flag=Oczekiwanie na producenta')} />
        <Counter icon={ClipboardCheck} label="Do zamknięcia" value={c?.to_close ?? '-'} hint="wymaga pisma / dokumentów" tone="emerald" onClick={() => go('status=Do zamknięcia')} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className={`${card} xl:col-span-2 overflow-hidden`}>
          <div className="px-5 py-3.5 border-b border-neutral-100 dark:border-neutral-700 flex items-center justify-between">
            <h2 className="text-sm font-bold text-neutral-900 dark:text-white">Do zrobienia dziś <span className="text-neutral-400 font-medium">({data?.today?.length ?? 0})</span></h2>
            <Link to="/warranty/tickets?open=1&mine=1" className="text-[11px] font-semibold text-emerald-600 hover:underline">Moje sprawy ({c?.mine ?? 0})</Link>
          </div>
          {loading && !data ? <Empty>Ładowanie...</Empty> : !data?.today?.length ? <Empty>Brak spraw wymagających działania dzisiaj 🎉</Empty> : (
            <ul className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
              {data.today.map((t) => (
                <li key={t.id}>
                  <Link to={`/warranty/tickets/${t.id}`} className="block px-5 py-3 hover:bg-neutral-50 dark:hover:bg-neutral-700/30 transition-colors">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">{t.ticket_number}</span>
                      <PriorityBadge p={t.priority} /><StatusBadge s={t.status} />
                      {t.overdue && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-600 text-white"><ShieldAlert size={11} /> PO TERMINIE</span>}
                      <FlagChips flags={t.aux_flags} />
                    </div>
                    <div className="text-xs text-neutral-800 dark:text-neutral-200 mt-1 truncate">{t.title || 'Bez tytułu'}{t.location_text ? <span className="text-neutral-400"> · {t.location_text}</span> : ''}</div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {t.reasons.map((r) => <span key={r} className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">{r}</span>)}
                    </div>
                    <div className="text-[11px] text-neutral-400 mt-1">Właściciel: {t.owner || 'brak'}{t.next_action ? ` · Następne działanie: ${t.next_action} (${fmtDT(t.next_action_due)})` : ''}</div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-5">
          <div className={`${card} overflow-hidden`} id="deadlines">
            <div className="px-5 py-3.5 border-b border-neutral-100 dark:border-neutral-700"><h2 className="text-sm font-bold text-neutral-900 dark:text-white">Terminy i zobowiązania (7 dni)</h2></div>
            {!data?.deadlines?.length ? <Empty>Brak terminów w najbliższym tygodniu</Empty> : (
              <ul className="max-h-[420px] overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-700/60">
                {data.deadlines.map((d, i) => (
                  <li key={i}>
                    <Link to={`/warranty/tickets/${d.ticket_id}`} className="block px-5 py-2.5 hover:bg-neutral-50 dark:hover:bg-neutral-700/30">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200 truncate">{d.label}</span>
                        <span className={`text-[10px] font-bold shrink-0 ${d.overdue ? 'text-red-600' : 'text-neutral-500'}`}>{relTime(d.due_at)}</span>
                      </div>
                      <div className="text-[11px] text-neutral-400"><span className="font-mono">{d.ticket_number}</span> · {d.type}{d.party === 'vendor' ? ' (producent)' : ''} · {fmtDT(d.due_at)}</div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className={`${card} p-5`}>
            <h2 className="text-sm font-bold text-neutral-900 dark:text-white mb-3">Otwarte wg statusu</h2>
            <div className="space-y-1.5">
              {Object.entries(data?.by_status || {}).map(([s, n]) => (
                <button key={s} onClick={() => go(`status=${encodeURIComponent(s)}`)} className="w-full flex items-center justify-between text-xs py-1 px-2 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-700/40">
                  <StatusBadge s={s} /><span className="font-bold text-neutral-700 dark:text-neutral-200">{n}</span>
                </button>
              ))}
            </div>
          </div>

          {!!data?.warranty_ending?.length && (
            <div className={`${card} p-5`}>
              <h2 className="text-sm font-bold text-neutral-900 dark:text-white mb-2">Gwarancje ETA kończące się (60 dni)</h2>
              <ul className="space-y-1.5">
                {data.warranty_ending.map((w) => (
                  <li key={w.id} className="text-xs flex justify-between gap-2"><span className="truncate text-neutral-700 dark:text-neutral-200">{w.contract_number}{w.task_name ? ` · ${w.task_name}` : ''}</span><span className="font-semibold text-amber-600 shrink-0">{fmtD(w.eta_warranty_end)}</span></li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {showNew && meta && <NewTicketModal meta={meta} canManage={can('ticket_manage')} onClose={() => setShowNew(false)} onCreated={(t) => { setShowNew(false); navigate(`/warranty/tickets/${t.id}`); }} />}
    </div>
  );
};

export default WarrantyPanelPage;
