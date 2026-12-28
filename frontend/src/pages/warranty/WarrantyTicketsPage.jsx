import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ListChecks, Plus, Search, Download, RefreshCw, X, ShieldAlert, Clock, User } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import { useUIStore } from '../../store/uiStore';
import useAuthStore from '../../store/authStore';
import NewTicketModal from '../../components/warranty/NewTicketModal';
import WarrantyTicketsWorkspace from '../../components/warranty/WarrantyTicketsWorkspace';
import WarrantyTicketsSimple from '../../components/warranty/WarrantyTicketsSimple';
import WarrantyTicketsBoard from '../../components/warranty/WarrantyTicketsBoard';
import WarrantyTicketsCompact from '../../components/warranty/WarrantyTicketsCompact';
import WarrantyTicketsGuided from '../../components/warranty/WarrantyTicketsGuided';
import { useWarrantyUiMode } from '../../components/warranty/warrantyUiModes';
import { useWarrantyMeta, PageHeader, PriorityBadge, StatusBadge, FlagChips, TimerPill, Empty, card, inputCls, btnPrimary, btnGhost, fmtDT, errMsg } from '../../components/warranty/common';

const KEYS = ['q', 'status', 'priority', 'contract_id', 'contract', 'vendor_id', 'owner_id', 'unit', 'line', 'km', 'location', 'branch', 'flag', 'date_from', 'date_to', 'open', 'overdue', 'mine', 'device_id', 'ids'];

const WarrantyTicketsPage = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { user } = useAuthStore();
  const { me, meta, can } = useWarrantyMeta();
  const { uiMode } = useWarrantyUiMode();
  const { layoutWidth } = useUIStore();
  const isFullWidth = layoutWidth === 'full' || user?.preferences?.layout_width === 'full';
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [q, setQ] = useState(params.get('q') || '');

  const filters = useMemo(() => Object.fromEntries(KEYS.filter((k) => params.get(k)).map((k) => [k, params.get(k)])), [params]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = (await api.get('/warranty/tickets', { params: filters })).data;
      setRows(Array.isArray(res) ? res : (res?.tickets || []));
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [filters]);
  useEffect(() => { load(); }, [load]);

  const setFilter = (k, v) => {
    const next = new URLSearchParams(params);
    if (v === '' || v === undefined || v === null) next.delete(k); else next.set(k, v);
    setParams(next, { replace: true });
  };
  useEffect(() => { const t = setTimeout(() => { if ((params.get('q') || '') !== q) setFilter('q', q); }, 350); return () => clearTimeout(t); /* eslint-disable-next-line */ }, [q]);

  const activeCount = Object.keys(filters).filter((k) => k !== 'q').length;

  const exportCsv = () => {
    const head = ['Nr sprawy', 'Wpływ', 'Priorytet', 'Status', 'Statusy pomocnicze', 'Umowa', 'Lokalizacja', 'Urządzenia', 'Producent', 'Właściciel', 'Najbliższy termin', 'Tytuł'];
    const cell = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const list = Array.isArray(rows) ? rows : [];
    const lines = list.map((t) => [
      t.ticket_number,
      fmtDT(t.received_at),
      t.priority,
      t.status,
      (t.aux_flags || []).join(', '),
      t.contract?.contract_number,
      t.location_text,
      (t.devices || []).map((d) => d?.name).filter(Boolean).join('; '),
      t.vendor?.name,
      t.owner?.full_name || t.owner?.username,
      t.next_deadline ? `${t.next_deadline.label}: ${fmtDT(t.next_deadline.due_at)}` : '',
      t.title || t.description
    ].map(cell).join(';'));
    const blob = new Blob(['\uFEFF' + head.join(';') + '\r\n' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'zgloszenia-gwarancyjne.csv'; a.click();
  };

  if (uiMode === 'workspace') {
    return (
      <>
        <WarrantyTicketsWorkspace
          rows={rows}
          loading={loading}
          load={load}
          params={params}
          setParams={setParams}
          setFilter={setFilter}
          q={q}
          setQ={setQ}
          meta={meta}
          me={me}
          can={can}
          exportCsv={exportCsv}
          onNewTicket={() => setShowNew(true)}
          activeCount={activeCount}
        />
        {showNew && meta && (
          <NewTicketModal
            meta={meta}
            canManage={can('ticket_manage')}
            onClose={() => setShowNew(false)}
            onCreated={(t) => {
              setShowNew(false);
              load();
              setFilter('selected', String(t.id));
            }}
          />
        )}
      </>
    );
  }

  if (uiMode === 'simple') {
    return (
      <>
        <WarrantyTicketsSimple
          rows={rows}
          loading={loading}
          load={load}
          params={params}
          setParams={setParams}
          setFilter={setFilter}
          q={q}
          setQ={setQ}
          meta={meta}
          can={can}
          onNewTicket={() => setShowNew(true)}
          activeCount={activeCount}
        />
        {showNew && meta && (
          <NewTicketModal
            meta={meta}
            canManage={can('ticket_manage')}
            onClose={() => setShowNew(false)}
            onCreated={(t) => navigate(`/warranty/tickets/${t.id}`)}
          />
        )}
      </>
    );
  }

  if (uiMode === 'board') {
    return (
      <>
        <WarrantyTicketsBoard
          rows={rows}
          loading={loading}
          load={load}
          params={params}
          setParams={setParams}
          setFilter={setFilter}
          q={q}
          setQ={setQ}
          meta={meta}
          me={me}
          can={can}
          onNewTicket={() => setShowNew(true)}
          activeCount={activeCount}
        />
        {showNew && meta && (
          <NewTicketModal
            meta={meta}
            canManage={can('ticket_manage')}
            onClose={() => setShowNew(false)}
            onCreated={(t) => {
              setShowNew(false);
              load();
            }}
          />
        )}
      </>
    );
  }

  if (uiMode === 'compact') {
    return (
      <>
        <WarrantyTicketsCompact
          rows={rows}
          loading={loading}
          load={load}
          params={params}
          setParams={setParams}
          setFilter={setFilter}
          q={q}
          setQ={setQ}
          meta={meta}
          can={can}
          exportCsv={exportCsv}
          onNewTicket={() => setShowNew(true)}
          activeCount={activeCount}
        />
        {showNew && meta && (
          <NewTicketModal
            meta={meta}
            canManage={can('ticket_manage')}
            onClose={() => setShowNew(false)}
            onCreated={(t) => navigate(`/warranty/tickets/${t.id}`)}
          />
        )}
      </>
    );
  }

  if (uiMode === 'guided') {
    return (
      <>
        <WarrantyTicketsGuided
          rows={rows}
          loading={loading}
          load={load}
          params={params}
          setParams={setParams}
          setFilter={setFilter}
          q={q}
          setQ={setQ}
          meta={meta}
          can={can}
          exportCsv={exportCsv}
          onNewTicket={() => setShowNew(true)}
          activeCount={activeCount}
        />
        {showNew && meta && (
          <NewTicketModal
            meta={meta}
            canManage={can('ticket_manage')}
            onClose={() => setShowNew(false)}
            onCreated={(t) => navigate(`/warranty/tickets/${t.id}`)}
          />
        )}
      </>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        icon={ListChecks} title="Rejestr zgłoszeń" subtitle="Jeden rejestr zgłoszeń i odpowiedzialności - wyszukiwanie po numerze GW, umowie, obiekcie, opisie i treści korespondencji"
        actions={<>
          <button className={btnGhost} onClick={exportCsv}><Download size={14} /> Eksport CSV</button>
          <button className={btnGhost} onClick={load}><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /></button>
          {can('ticket_write') && <button className={btnPrimary} onClick={() => setShowNew(true)}><Plus size={15} /> Nowe zgłoszenie</button>}
        </>}
      />

      <div className={`${card} p-4 space-y-3`}>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input className={`${inputCls} pl-9`} placeholder="Szukaj: nr GW, umowa/kontrakt, km / kilometraż, stacja / zabudowa, urządzenie, S/N, opis..." value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => setFilter('mine', params.get('mine') === '1' ? '' : '1')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                params.get('mine') === '1'
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                  : 'bg-neutral-50 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700'
              }`}
            >
              <User size={14} />
              Tylko przypisane do mnie
            </button>
            <button
              type="button"
              onClick={() => setFilter('open', params.get('open') === '1' ? '' : '1')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all ${
                params.get('open') === '1'
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-neutral-50 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700'
              }`}
            >
              Tylko otwarte
            </button>
            <button
              type="button"
              onClick={() => setFilter('overdue', params.get('overdue') === '1' ? '' : '1')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all ${
                params.get('overdue') === '1'
                  ? 'bg-red-600 text-white border-red-600 shadow-xs'
                  : 'bg-neutral-50 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700'
              }`}
            >
              <Clock size={13} />
              Po terminie SLA
            </button>
          </div>
        </div>
        {meta && (
          <div className={`grid grid-cols-2 md:grid-cols-4 ${isFullWidth ? 'xl:grid-cols-8' : 'xl:grid-cols-6'} gap-2`}>
            <select className={inputCls} value={params.get('status') || ''} onChange={(e) => setFilter('status', e.target.value)}>
              <option value="">Status: wszystkie</option>{(meta.statuses || []).map((s) => <option key={s}>{s}</option>)}
            </select>
            <select className={inputCls} value={params.get('priority') || ''} onChange={(e) => setFilter('priority', e.target.value)}>
              <option value="">Priorytet: wszystkie</option>{Object.entries(meta.priorities || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select className={inputCls} value={params.get('contract_id') || ''} onChange={(e) => setFilter('contract_id', e.target.value)}>
              <option value="">Kontrakt: wszystkie</option>{(meta.contracts || []).map((c) => <option key={c.id} value={c.id}>{c.contract_number}</option>)}
            </select>
            <select className={inputCls} value={params.get('vendor_id') || ''} onChange={(e) => setFilter('vendor_id', e.target.value)}>
              <option value="">Producent: wszyscy</option>{(meta.vendors || []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
            <select className={inputCls} value={params.get('owner_id') || ''} onChange={(e) => setFilter('owner_id', e.target.value)}>
              <option value="">Właściciel: wszyscy</option><option value="none">- nieprzydzielone -</option>
              {(meta.users || []).map((u) => {
                const label = (u.full_name && u.full_name !== u.username) ? `${u.full_name} (${u.username})` : (u.full_name || u.name || u.username);
                return <option key={u.id} value={u.id}>{label}</option>;
              })}
            </select>
            <select className={inputCls} value={params.get('flag') || ''} onChange={(e) => setFilter('flag', e.target.value)}>
              <option value="">Status pomocniczy: dowolny</option>{(meta.aux_flags || []).map((f) => <option key={f}>{f}</option>)}
            </select>
            <input className={inputCls} placeholder="Jednostka (np. PKP PLK)" value={params.get('unit') || ''} onChange={(e) => setFilter('unit', e.target.value)} />
            <input className={inputCls} placeholder="Linia / LK (np. 131)" value={params.get('line') || ''} onChange={(e) => setFilter('line', e.target.value)} />
            <input className={inputCls} placeholder="Kilometraż (np. 14.250)" value={params.get('km') || ''} onChange={(e) => setFilter('km', e.target.value)} />
            <input className={inputCls} placeholder="Stacja / Zabudowa" value={params.get('location') || ''} onChange={(e) => setFilter('location', e.target.value)} />
            <input className={inputCls} placeholder="Branża" value={params.get('branch') || ''} onChange={(e) => setFilter('branch', e.target.value)} />
            <input type="date" title="Wpływ od" className={inputCls} value={params.get('date_from') || ''} onChange={(e) => setFilter('date_from', e.target.value)} />
            <input type="date" title="Wpływ do" className={inputCls} value={params.get('date_to') || ''} onChange={(e) => setFilter('date_to', e.target.value)} />
            <div className="flex items-center gap-3 text-[11px] text-neutral-600 dark:text-neutral-300 px-1">
              {[['open', 'Tylko otwarte'], ['overdue', 'Po terminie'], ['mine', 'Moje']].map(([k, l]) => (
                <label key={k} className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={params.get(k) === '1'} onChange={(e) => setFilter(k, e.target.checked ? '1' : '')} /> {l}</label>
              ))}
            </div>
          </div>
        )}
        {params.get('ids') && (
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
            <span className="font-semibold">Filtrowanie: wybrane zgłoszenia z modułu raportów / analizy</span>
            <button
              type="button"
              onClick={() => setFilter('ids', null)}
              className="ml-auto text-emerald-700 hover:text-red-600 dark:hover:text-red-400 font-bold flex items-center gap-1 text-[11px]"
            >
              <X size={12} /> Usuń filtr i pokaż wszystkie
            </button>
          </div>
        )}
        {(activeCount > 0 || q) && (
          <button className="text-[11px] font-semibold text-neutral-500 hover:text-red-500 flex items-center gap-1" onClick={() => { setQ(''); setParams({}, { replace: true }); }}><X size={12} /> Wyczyść filtry</button>
        )}
      </div>

      <div className={`${card} overflow-hidden`}>
        <div className="px-5 py-3 border-b border-neutral-100 dark:border-neutral-700 text-xs text-neutral-500">Wyników: <b className="text-neutral-800 dark:text-neutral-100">{Array.isArray(rows) ? rows.length : 0}</b></div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-neutral-50/70 dark:bg-neutral-900/40 text-neutral-500 uppercase tracking-wider text-[10px] font-bold">
                {['Sprawa', 'Zgłoszenie / lokalizacja', 'Status', 'Właściciel', 'Najbliższy termin', 'Producent'].map((h) => <th key={h} className="py-2.5 px-4">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
              {loading ? <tr><td colSpan={6}><Empty>Ładowanie...</Empty></td></tr> : !Array.isArray(rows) || rows.length === 0 ? <tr><td colSpan={6}><Empty>Brak zgłoszeń spełniających kryteria.</Empty></td></tr> : rows.map((t) => (
                <tr key={t.id} onClick={() => navigate(`/warranty/tickets/${t.id}`)} className="hover:bg-neutral-50/80 dark:hover:bg-neutral-700/30 cursor-pointer transition-colors">
                  <td className="py-3 px-4 align-top">
                    <Link onClick={(e) => e.stopPropagation()} to={`/warranty/tickets/${t.id}`} className="font-mono font-bold text-emerald-700 dark:text-emerald-400 hover:underline">{t.ticket_number}</Link>
                    <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                      <PriorityBadge p={t.priority} />
                      {t.overdue && t.is_open && <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-red-600 text-white"><ShieldAlert size={10} /> po terminie</span>}
                      {(() => {
                        const inactDays = Number(meta?.preferences?.warranty_inactivity_days) || 3;
                        const inactEnabled = meta?.preferences?.warranty_inactivity_enabled !== false;
                        const isPaused = (t.aux_flags || []).some((f) => f.includes('Oczekiwanie na producenta') || f.includes('Oczekiwanie na dokumenty'));
                        const lastDate = t.last_event_at ? new Date(t.last_event_at) : (t.updated_at ? new Date(t.updated_at) : new Date(t.received_at));
                        const diffDays = Math.floor((Date.now() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
                        if (t.is_open && inactEnabled && diffDays >= inactDays && !isPaused) {
                          return (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800" title={`Brak aktywności od ${diffDays} dni`}>
                              <Clock size={10} /> brak ruchu: {diffDays}d
                            </span>
                          );
                        }
                        return null;
                      })()}
                    </div>
                    <div className="text-[10px] text-neutral-400 mt-1">{fmtDT(t.received_at)}</div>
                  </td>
                  <td className={`py-3 px-4 align-top ${isFullWidth ? 'max-w-xl' : 'max-w-sm'}`}>
                    <div className="font-semibold text-neutral-900 dark:text-white truncate">{t.title || t.description || 'Bez tytułu'}</div>
                    <div className="text-[11px] text-neutral-500 truncate">{[t.location_text, t.line_number && `LK ${t.line_number}`, t.kilometer && `km ${t.kilometer}`].filter(Boolean).join(' · ') || '-'}</div>
                    <div className="text-[11px] text-neutral-400 truncate">{t.contract?.contract_number || 'bez kontraktu'}{(t.devices || []).length ? ` · ${(t.devices || []).map((d) => d?.name).filter(Boolean).join(', ')}` : ''}</div>
                  </td>
                  <td className="py-3 px-4 align-top"><StatusBadge s={t.status} /><div className="mt-1 flex flex-wrap gap-1"><FlagChips flags={t.aux_flags || []} /></div></td>
                  <td className="py-3 px-4 align-top text-neutral-700 dark:text-neutral-200">
                    <div className="font-medium text-xs">
                      {t.owner ? (
                        (t.owner.full_name && t.owner.full_name !== t.owner.username)
                          ? `${t.owner.full_name} (${t.owner.username})`
                          : (t.owner.full_name || t.owner.username)
                      ) : <span className="text-amber-600 font-semibold">brak</span>}
                    </div>
                    {t.coordinator && (
                      <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium truncate" title={`Koordynator: ${t.coordinator.full_name || t.coordinator.username}`}>
                        Koord: {(t.coordinator.full_name && t.coordinator.full_name !== t.coordinator.username) ? `${t.coordinator.full_name} (${t.coordinator.username})` : (t.coordinator.full_name || t.coordinator.username)}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 align-top">{t.is_open ? <TimerPill t={t.next_deadline} /> : <span className="text-neutral-400">zamknięte {fmtDT(t.closed_at)}</span>}</td>
                  <td className="py-3 px-4 align-top text-neutral-600 dark:text-neutral-300">{t.vendor?.name || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showNew && meta && <NewTicketModal meta={meta} canManage={can('ticket_manage')} onClose={() => setShowNew(false)} onCreated={(t) => navigate(`/warranty/tickets/${t.id}`)} />}
    </div>
  );
};

export default WarrantyTicketsPage;
