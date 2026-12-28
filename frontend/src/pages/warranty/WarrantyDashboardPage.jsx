import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  PackageCheck, AlertTriangle, Search, RefreshCw, ExternalLink,
  CheckCircle2, Cpu, Wrench, PlusCircle, ArrowRight, User
} from 'lucide-react';
import toast from 'react-hot-toast';
import useAuthStore from '../../store/authStore';
import {
  wApi, PriorityBadge, StatusBadge, fmtDate, card, btnPrimary, btnGhost
} from '../../components/warranty/common';
import { LinkProductModal } from '../../components/warranty/TicketModals';

const WarrantyDashboardPage = () => {
  const { user } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [tickets, setTickets] = useState([]);
  const [devices, setDevices] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState('ALL'); // ALL | WITH_PRODUCT | WITHOUT_PRODUCT | WITH_DASHBOARD_ISSUE
  const [onlyMine, setOnlyMine] = useState(false);
  const [linkingTicket, setLinkingTicket] = useState(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [tRes, dRes] = await Promise.all([
        wApi.get('/tickets'),
        wApi.get('/devices').catch(() => ({ data: [] }))
      ]);
      setTickets(Array.isArray(tRes.data) ? tRes.data : []);
      setDevices(Array.isArray(dRes.data) ? dRes.data : []);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Błąd pobierania zgłoszeń gwarancyjnych i powiązanych produktów');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const stats = useMemo(() => {
    const totalTickets = tickets.length;
    const withProduct = tickets.filter((t) => t.product_id || t.device_id || (t.devices && t.devices.length > 0)).length;
    const withoutProduct = totalTickets - withProduct;
    const withDashboardIssue = tickets.filter((t) => t.main_issue_id || t.main_issue_number).length;
    return { totalTickets, withProduct, withoutProduct, withDashboardIssue, totalDevices: devices.length };
  }, [tickets, devices]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      const hasProd = Boolean(t.product_id || t.device_id || (t.devices && t.devices.length > 0));
      const hasIssue = Boolean(t.main_issue_id || t.main_issue_number);

      if (filterMode === 'WITH_PRODUCT' && !hasProd) return false;
      if (filterMode === 'WITHOUT_PRODUCT' && hasProd) return false;
      if (filterMode === 'WITH_DASHBOARD_ISSUE' && !hasIssue) return false;

      if (onlyMine && user?.id) {
        const myId = Number(user.id);
        const oIds = Array.isArray(t.owner_ids) ? t.owner_ids.map(Number) : [];
        const cIds = Array.isArray(t.coordinator_ids) ? t.coordinator_ids.map(Number) : [];
        const isMine =
          Number(t.owner_id) === myId ||
          oIds.includes(myId) ||
          Number(t.coordinator_id) === myId ||
          cIds.includes(myId) ||
          Number(t.executor_id) === myId ||
          Number(t.next_action_assignee_id) === myId;
        if (!isMine) return false;
      }

      if (!q) return true;
      const devTokens = (t.devices || [])
        .flatMap((d) => [d?.name, d?.serial_number, d?.model, d?.type, d?.marker, d?.location, d?.order_number])
        .filter(Boolean)
        .join(' ');
      const searchHaystack = [
        t.ticket_number,
        t.title,
        t.description,
        t.main_issue_number,
        t.contract?.contract_number,
        t.contract?.task_name,
        t.contract?.construction_number,
        t.station_location,
        t.location_text,
        t.station,
        t.line_km,
        t.kilometer,
        t.line_number && `LK ${t.line_number}`,
        t.line_number,
        t.pkp_unit,
        t.branch,
        t.vendor?.name,
        t.reporter,
        t.contact_person,
        devTokens
      ].filter(Boolean).join(' ').toLowerCase();

      return searchHaystack.includes(q);
    });
  }, [tickets, searchQuery, filterMode, onlyMine, user]);

  return (
    <div className="space-y-5">
      {/* Nagłówek */}
      <div className="bg-white dark:bg-neutral-800 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <PackageCheck size={22} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-white">
              Podłączanie produktów ETA pod zgłoszenia gwarancyjne i Usterki Dashboardu
            </h1>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Kierunek pracy: wybierz zgłoszenie gwarancyjne (<b>GW/...</b>) → podłącz pod nie produkt z głównej bazy ETA → po zatwierdzeniu i edycji system automatycznie utworzy usterkę (<b>UST-...</b>) w głównym Dashboardzie.
            </p>
          </div>
        </div>

        <button onClick={fetchData} disabled={loading} className={btnGhost}>
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Odśwież
        </button>
      </div>

      {/* Liczniki */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          onClick={() => setFilterMode('ALL')}
          className={`${card} p-4 cursor-pointer transition-all ${filterMode === 'ALL' ? 'ring-2 ring-emerald-500' : ''}`}
        >
          <div className="text-xs text-neutral-500 font-semibold">Wszystkie sprawy GW</div>
          <div className="text-2xl font-bold text-neutral-900 dark:text-white mt-1">{stats.totalTickets}</div>
          <div className="text-[11px] text-neutral-400 mt-0.5">Zarejestrowane w module Gwarancji</div>
        </div>

        <div
          onClick={() => setFilterMode('WITHOUT_PRODUCT')}
          className={`${card} p-4 cursor-pointer transition-all ${filterMode === 'WITHOUT_PRODUCT' ? 'ring-2 ring-amber-500' : ''}`}
        >
          <div className="text-xs text-amber-600 dark:text-amber-400 font-semibold">Oczekujące na podpięcie produktu</div>
          <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">{stats.withoutProduct}</div>
          <div className="text-[11px] text-neutral-400 mt-0.5">Sprawy bez przypisanego produktu ETA</div>
        </div>

        <div
          onClick={() => setFilterMode('WITH_PRODUCT')}
          className={`${card} p-4 cursor-pointer transition-all ${filterMode === 'WITH_PRODUCT' ? 'ring-2 ring-emerald-500' : ''}`}
        >
          <div className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">Z podłączonym produktem ETA</div>
          <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{stats.withProduct}</div>
          <div className="text-[11px] text-neutral-400 mt-0.5">Powiązane z urządzeniem z bazy ETA</div>
        </div>

        <div
          onClick={() => setFilterMode('WITH_DASHBOARD_ISSUE')}
          className={`${card} p-4 cursor-pointer transition-all ${filterMode === 'WITH_DASHBOARD_ISSUE' ? 'ring-2 ring-blue-500' : ''}`}
        >
          <div className="text-xs text-blue-600 dark:text-blue-400 font-semibold">Utworzone usterki w Dashboardzie</div>
          <div className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1">{stats.withDashboardIssue}</div>
          <div className="text-[11px] text-neutral-400 mt-0.5">Powiązane ze zgłoszeniem UST-... w Dashboardzie</div>
        </div>
      </div>

      {/* Wyszukiwarka i szybki filtr Moje Sprawy */}
      <div className={`${card} p-4 flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative w-full sm:w-96">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Szukaj po: nr GW, umowie, km / kilometrażu, stacji / zabudowie, urządzeniu, S/N..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900"
            />
          </div>
          <button
            type="button"
            onClick={() => setOnlyMine((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
              onlyMine
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                : 'bg-neutral-50 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100'
            }`}
          >
            <User size={14} />
            Tylko przypisane do mnie
          </button>
        </div>
        <div className="text-xs text-neutral-500">
          Wyświetlono: <b>{filteredTickets.length}</b> z {tickets.length} spraw gwarancyjnych
        </div>
      </div>

      {/* Tabela spraw gwarancyjnych i podpiętych pod nie produktów ETA */}
      <div className={`${card} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-neutral-50 dark:bg-neutral-900/50 text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-700 text-[11px] uppercase font-bold">
                <th className="py-3 px-4">Zgłoszenie Gwarancyjne (GW)</th>
                <th className="py-3 px-4">Przedmiot i lokalizacja</th>
                <th className="py-3 px-4">Podłączony produkt z bazy ETA</th>
                <th className="py-3 px-4">Usterka w głównym Dashboardzie</th>
                <th className="py-3 px-4 text-right">Akcja</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-neutral-400">
                    Ładowanie spraw gwarancyjnych...
                  </td>
                </tr>
              ) : filteredTickets.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-neutral-400">
                    Brak zgłoszeń spełniających wybrane kryteria.
                  </td>
                </tr>
              ) : (
                filteredTickets.map((t) => {
                  const devList = t.devices || (t.primaryDevice ? [t.primaryDevice] : []);
                  const primaryDev = devList[0] || null;
                  return (
                    <tr key={t.id} className="hover:bg-neutral-50/80 dark:hover:bg-neutral-800/40">
                      <td className="py-3.5 px-4">
                        <Link
                          to={`/warranty/tickets/${t.id}`}
                          className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-400 hover:underline block"
                        >
                          {t.ticket_number}
                        </Link>
                        <div className="flex items-center gap-1.5 mt-1">
                          <StatusBadge status={t.status} />
                          <PriorityBadge priority={t.priority} />
                        </div>
                        <div className="text-[10px] text-neutral-400 mt-1">
                          Wpływ: {fmtDate(t.received_at)}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="font-semibold text-neutral-900 dark:text-white line-clamp-1">
                          {t.title || t.description}
                        </div>
                        <div className="text-[11px] text-neutral-500 mt-0.5">
                          {[t.location_text || t.station_location, t.line_km].filter(Boolean).join(' · ') || '-'}
                        </div>
                        {t.contract?.contract_number && (
                          <div className="text-[10px] text-neutral-400 mt-0.5">
                            Umowa: {t.contract.contract_number}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        {primaryDev ? (
                          <div className="space-y-0.5">
                            <div className="font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                              <Cpu size={13} className="text-emerald-600 shrink-0" />
                              {primaryDev.name}
                            </div>
                            <div className="text-[11px] text-neutral-500">
                              {primaryDev.serial_number ? `S/N: ${primaryDev.serial_number}` : ''}
                              {primaryDev.product_id ? ` (ID produktu ETA: #${primaryDev.product_id})` : ''}
                            </div>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                            <AlertTriangle size={12} /> Nie podłączono produktu ETA
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        {t.main_issue_number ? (
                          <div className="space-y-1">
                            <Link
                              to="/issues"
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-mono font-bold text-xs hover:underline"
                            >
                              <Wrench size={12} />
                              {t.main_issue_number}
                              <ExternalLink size={11} />
                            </Link>
                          </div>
                        ) : (
                          <span className="text-neutral-400 text-[11px]">
                            Brak usterki w Dashboardzie
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setLinkingTicket(t)}
                            className={btnPrimary}
                          >
                            <PlusCircle size={13} />
                            {primaryDev
                              ? (t.main_issue_number ? 'Zmień produkt / usterkę' : 'Utwórz usterkę w Dashboardzie')
                              : 'Podłącz produkt ETA → Usterka'}
                          </button>
                          <Link to={`/warranty/tickets/${t.id}`} className={btnGhost}>
                            Karta GW <ArrowRight size={13} />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {linkingTicket && (
        <LinkProductModal
          ticket={linkingTicket}
          onClose={() => setLinkingTicket(null)}
          onDone={() => {
            setLinkingTicket(null);
            fetchData();
          }}
        />
      )}
    </div>
  );
};

export default WarrantyDashboardPage;
