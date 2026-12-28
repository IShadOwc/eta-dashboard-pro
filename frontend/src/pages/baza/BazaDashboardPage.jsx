import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Car, Construction, Caravan, AlertTriangle, CalendarClock, Droplets, Package,
  Disc, Map as MapIcon, Wrench, ArrowRight, Plus, Calendar, ShieldCheck, RefreshCw
} from 'lucide-react';
import toast from 'react-hot-toast';
import { bApi, cardCls, btnPrimary, btnSecondary, fmtD, fmtNum, errMsg } from '../../components/baza/bazaCommon';

const BazaDashboardPage = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      setLoading(true);
      const res = await bApi.get('/dashboard');
      setData(res.data);
    } catch (e) {
      toast.error(errMsg(e, 'Nie udało się załadować pulpitu ETA Baza'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-24 text-neutral-400 text-sm gap-2">
        <RefreshCw size={18} className="animate-spin text-amber-500" /> Ładowanie danych ETA Baza...
      </div>
    );
  }

  const k = data?.kpis || {};

  return (
    <div className="space-y-6">
      {/* Nagłówek i szybkie skróty */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-900 dark:text-white tracking-tight">
            Pulpit Operacyjny ETA Baza
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Centrum zarządzania flotą samochodową, maszynami ciężkimi, warsztatem, rozlewem beczek oraz uproszczonym magazynem.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/baza/warehouse?quick=wz" className={btnPrimary}>
            <Package size={15} /> Szybkie Wydanie WZ
          </Link>
          <Link to="/baza/reservations?new=1" className={btnSecondary}>
            <CalendarClock size={15} /> Rezerwuj pojazd / maszynę
          </Link>
          <Link to="/baza/barrels" className={btnSecondary}>
            <Droplets size={15} /> Rozlew z beczek
          </Link>
          <Link to="/baza/map" className={btnSecondary}>
            <MapIcon size={15} /> Mapa 2D Bazy
          </Link>
        </div>
      </div>

      {/* Kafelki KPI */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <Link to="/baza/fleet?tab=car" className={`${cardCls} p-4 hover:border-blue-400 transition-colors`}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-neutral-400 uppercase">Samochody</span>
            <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400">
              <Car size={17} />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-neutral-900 dark:text-white">{k.cars_count || 0}</div>
          <div className="text-[11px] text-neutral-500 mt-0.5">Osobowe, dostawcze i ciężarowe</div>
        </Link>

        <Link to="/baza/fleet?tab=heavy_machinery" className={`${cardCls} p-4 hover:border-orange-400 transition-colors`}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-neutral-400 uppercase">Maszyny ciężkie</span>
            <div className="p-2 rounded-xl bg-orange-50 dark:bg-orange-950/50 text-orange-600 dark:text-orange-400">
              <Construction size={17} />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-neutral-900 dark:text-white">{k.heavy_count || 0}</div>
          <div className="text-[11px] text-neutral-500 mt-0.5">Koparki Kubota, ładowarki (mth)</div>
        </Link>

        <Link to="/baza/fleet?tab=other" className={`${cardCls} p-4 hover:border-cyan-400 transition-colors`}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-neutral-400 uppercase">Przyczepy i inne</span>
            <div className="p-2 rounded-xl bg-cyan-50 dark:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400">
              <Caravan size={17} />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-neutral-900 dark:text-white">{k.other_count || 0}</div>
          <div className="text-[11px] text-neutral-500 mt-0.5">Lawety, przyczepy, sprężarki</div>
        </Link>

        <Link to="/baza/calendar" className={`${cardCls} p-4 hover:border-red-400 transition-colors`}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-neutral-400 uppercase">Alerty Floty</span>
            <div className="p-2 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400">
              <AlertTriangle size={17} />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-neutral-900 dark:text-white">{k.fleet_alerts_count || 0}</div>
          <div className="text-[11px] text-neutral-500 mt-0.5">Przeglądy, polisy OC, interwały oleju</div>
        </Link>

        <Link to="/baza/barrels" className={`${cardCls} p-4 hover:border-purple-400 transition-colors`}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-neutral-400 uppercase">Beczki w warsztacie</span>
            <div className="p-2 rounded-xl bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400">
              <Droplets size={17} />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-neutral-900 dark:text-white">{k.barrels_count || 0}</div>
          <div className="text-[11px] text-neutral-500 mt-0.5">
            {k.low_barrels_count > 0 ? `${k.low_barrels_count} kończy się!` : 'Wszystkie stany w normie'}
          </div>
        </Link>

        <Link to="/baza/warehouse" className={`${cardCls} p-4 hover:border-emerald-400 transition-colors`}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-neutral-400 uppercase">Magazyn & Bębny</span>
            <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">
              <Package size={17} />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-neutral-900 dark:text-white">
            {k.materials_in_stock || 0} <span className="text-xs font-medium text-neutral-400">/ {k.materials_total || 0}</span>
          </div>
          <div className="text-[11px] text-neutral-500 mt-0.5">{k.drums_active || 0} aktywnych bębnów kablowych</div>
        </Link>
      </div>

      {/* Środkowy rząd: Alerty floty + Podgląd beczek + Aktywne rezerwacje */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Alerty przeglądów / OC / oleju */}
        <div className={`${cardCls} p-5 flex flex-col`}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <AlertTriangle size={16} className="text-amber-500" /> Pilne terminy i interwały floty
            </h2>
            <Link to="/baza/calendar" className="text-xs font-semibold text-amber-600 hover:underline flex items-center gap-1">
              Kalendarz <ArrowRight size={13} />
            </Link>
          </div>
          <div className="space-y-2 flex-1 overflow-y-auto max-h-72">
            {(data?.fleetAlerts || []).length === 0 ? (
              <div className="py-10 text-center text-xs text-emerald-600 dark:text-emerald-400 flex flex-col items-center gap-2">
                <ShieldCheck size={28} /> Brak przekroczonych przeglądów ani wymian oleju!
              </div>
            ) : (
              data.fleetAlerts.map((a, idx) => (
                <Link
                  key={`${a.car_id}-${a.kind}-${idx}`}
                  to={`/baza/fleet?vehicle=${a.car_id}`}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs transition-colors ${
                    a.severity === 'overdue'
                      ? 'bg-red-50/80 dark:bg-red-950/30 border-red-200 dark:border-red-900/50 hover:bg-red-100/70'
                      : 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200/80 dark:border-amber-800/40 hover:bg-amber-100/60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-neutral-900 dark:text-white truncate">
                      {a.vehicle_label} {a.plate_number ? `(${a.plate_number})` : ''}
                    </div>
                    <div className={a.severity === 'overdue' ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-amber-700 dark:text-amber-300'}>
                      {a.label}
                    </div>
                  </div>
                  <ArrowRight size={14} className="text-neutral-400 shrink-0" />
                </Link>
              ))
            )}
          </div>
        </div>

        {/* Poziomy beczek warsztatowych */}
        <div className={`${cardCls} p-5 flex flex-col`}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <Droplets size={16} className="text-purple-500" /> Stan beczek i płynów
            </h2>
            <Link to="/baza/barrels" className="text-xs font-semibold text-amber-600 hover:underline flex items-center gap-1">
              Rozlew <ArrowRight size={13} />
            </Link>
          </div>
          <div className="space-y-3 flex-1 overflow-y-auto max-h-72">
            {(data?.barrels || []).slice(0, 6).map((b) => {
              const pct = b.fill_pct || 0;
              const isLow = pct <= 20;
              return (
                <div key={b.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200 truncate pr-2">{b.name}</span>
                    <span className={`font-bold whitespace-nowrap ${isLow ? 'text-red-600' : 'text-neutral-600 dark:text-neutral-300'}`}>
                      {fmtNum(b.quantity, 1)} / {fmtNum(b.initial_capacity, 0)} L ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-neutral-100 dark:bg-neutral-700 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isLow ? 'bg-red-500' : pct <= 45 ? 'bg-amber-500' : 'bg-purple-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Rezerwacje i wyjazdy na budowy */}
        <div className={`${cardCls} p-5 flex flex-col`}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <CalendarClock size={16} className="text-indigo-500" /> Aktywne i nadchodzące wyjazdy
            </h2>
            <Link to="/baza/reservations" className="text-xs font-semibold text-amber-600 hover:underline flex items-center gap-1">
              Wszystkie <ArrowRight size={13} />
            </Link>
          </div>
          <div className="space-y-2 flex-1 overflow-y-auto max-h-72">
            {(data?.activeReservations || []).length === 0 ? (
              <div className="py-10 text-center text-xs text-neutral-400">
                Brak zaplanowanych rezerwacji. Kliknij „Rezerwuj pojazd / maszynę”, aby przypisać wyjazd na budowę.
              </div>
            ) : (
              data.activeReservations.map((rv) => (
                <div key={rv.id} className="p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200/70 dark:border-neutral-700 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-neutral-900 dark:text-white">
                      {rv.car ? `${rv.car.brand} ${rv.car.model} (${rv.car.plate_number || ''})` : `Pojazd #${rv.car_id}`}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      rv.status === 'active'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
                    }`}>
                      {rv.status === 'active' ? 'W trasie / na budowie' : 'Zarezerwowany'}
                    </span>
                  </div>
                  <div className="text-neutral-500 mt-1 flex items-center justify-between">
                    <span>{rv.driver_name}{rv.site ? ` → ${rv.site}` : ''}</span>
                    <span>{fmtD(rv.start_date)} – {fmtD(rv.end_date)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Dolny rząd: Ostatnie naprawy floty + Ostatnie ruchy magazynowe */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className={`${cardCls} p-5`}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <Wrench size={16} className="text-sky-500" /> Ostatnie raporty napraw i serwisów
            </h2>
            <Link to="/baza/parts" className="text-xs font-semibold text-amber-600 hover:underline">
              Katalog części →
            </Link>
          </div>
          <div className="divide-y divide-neutral-100 dark:divide-neutral-700/60 text-xs">
            {(data?.recentRepairs || []).map((h) => (
              <div key={h.id} className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link to={`/baza/fleet?vehicle=${h.car_id}`} className="font-bold text-neutral-900 dark:text-white hover:text-amber-600">
                    {h.car ? `${h.car.brand} ${h.car.model} (${h.car.plate_number || ''})` : `Pojazd #${h.car_id}`}
                  </Link>
                  <div className="text-neutral-500 mt-0.5">{h.title || 'Serwis'}</div>
                  {h.items && h.items.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {h.items.slice(0, 4).map((it) => (
                        <span key={it.id} className="px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-700/70 text-[10px] font-medium text-neutral-700 dark:text-neutral-300">
                          {it.catalog_number ? `${it.catalog_number} • ` : ''}{it.name.slice(0, 28)}
                        </span>
                      ))}
                      {h.items.length > 4 && (
                        <span className="text-[10px] text-neutral-400 self-center">+{h.items.length - 4} poz.</span>
                      )}
                    </div>
                  )}
                </div>
                <div className="text-right shrink-0 text-neutral-400">
                  <div>{fmtD(h.event_date)}</div>
                  {h.mileage > 0 && (
                    <div className="font-mono text-[11px]">{fmtNum(h.mileage, 0)} {h.car?.meter_unit || 'km'}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className={`${cardCls} p-5`}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <Package size={16} className="text-emerald-500" /> Ostatnie operacje magazynowe (PZ / WZ)
            </h2>
            <Link to="/baza/warehouse" className="text-xs font-semibold text-amber-600 hover:underline">
              Otwórz magazyn →
            </Link>
          </div>
          <div className="divide-y divide-neutral-100 dark:divide-neutral-700/60 text-xs">
            {(data?.recentMovements || []).map((m) => (
              <div key={m.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                      m.kind === 'delivery'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : m.kind === 'return'
                          ? 'bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300'
                          : 'bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300'
                    }`}>
                      {m.kind === 'delivery' ? '+ PZ' : m.kind === 'return' ? '+ ZW' : '− WZ'}
                    </span>
                    <span className="font-bold text-neutral-900 dark:text-white truncate">{m.material_name}</span>
                  </div>
                  <div className="text-neutral-500 mt-0.5 truncate">
                    {m.site ? `Budowa: ${m.site}` : ''}{m.person ? ` • ${m.person}` : ''}{m.doc_no ? ` • ${m.doc_no}` : ''}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className={`font-extrabold ${m.kind === 'issue' ? 'text-orange-600' : 'text-emerald-600'}`}>
                    {m.kind === 'issue' ? '−' : '+'}{fmtNum(m.quantity)} {m.unit}
                  </div>
                  <div className="text-[11px] text-neutral-400">{fmtD(m.date)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default BazaDashboardPage;
