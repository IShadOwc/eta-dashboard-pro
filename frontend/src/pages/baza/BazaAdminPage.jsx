import React, { useEffect, useState } from 'react';
import { Shield, ShieldAlert, Users, History, Search, CheckCircle2, Lock } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  bApi, useBazaMeta, resetBazaMeta, cardCls, inputCls, btnSecondary, fmtDT, errMsg
} from '../../components/baza/bazaCommon';
import { BAZA_ROLES } from '../../utils/accessConfig';

const BazaAdminPage = () => {
  const { me, can, reload } = useBazaMeta();
  const canAdmin = me?.is_admin || can('roles_admin');

  const [tab, setTab] = useState('roles'); // 'roles' | 'audit'
  const [users, setUsers] = useState([]);
  const [audits, setAudits] = useState([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'); // 'all' | 'active' | 'blocked'
  const [savingId, setSavingId] = useState(null);

  const loadRoles = async () => {
    try {
      const res = await bApi.get('/roles');
      setUsers(res.data || []);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const loadAudit = async () => {
    try {
      const res = await bApi.get('/audit');
      setAudits(res.data || []);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  useEffect(() => {
    if (canAdmin) {
      loadRoles();
      loadAudit();
    }
  }, [canAdmin]);

  const handleRoleChange = async (userObj, newRole) => {
    try {
      setSavingId(userObj.id);
      await bApi.put(`/roles/${userObj.id}`, { role: newRole });
      toast.success(
        newRole === 'brak_dostepu'
          ? `Zablokowano widok modułu ETA Baza dla @${userObj.username}`
          : `Zaktualizowano rolę @${userObj.username} → ${newRole}`
      );
      resetBazaMeta();
      window.dispatchEvent(new Event('baza_access_changed'));
      await loadRoles();
      await reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSavingId(null);
    }
  };

  if (!canAdmin) {
    return (
      <div className={`${cardCls} p-10 text-center max-w-lg mx-auto my-12`}>
        <ShieldAlert size={42} className="mx-auto text-red-500 mb-3" />
        <h2 className="text-lg font-bold">Brak uprawnień administracyjnych</h2>
        <p className="text-xs text-neutral-500 mt-1">Zarządzanie rolami i blokowaniem widoku wymaga roli Koordynatora lub Administratora.</p>
      </div>
    );
  }

  const filteredUsers = users.filter((u) => {
    if (filter === 'active' && u.blocked) return false;
    if (filter === 'blocked' && !u.blocked) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      String(u.username || '').toLowerCase().includes(q) ||
      String(u.full_name || '').toLowerCase().includes(q) ||
      String(u.email || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-900 dark:text-white flex items-center gap-2.5">
            <Shield size={24} className="text-amber-500" /> Administracja i Blokowanie Widoku — ETA Baza
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Nadawaj uprawnienia (Magazynier, Mechanik, Koordynator, Podgląd) lub natychmiast zablokuj dostęp do modułu wybranym użytkownikom — dokładnie tak jak w module Gwarancji. Widoczność pojedynczych zakładek skonfigurujesz także w głównym Panelu Admina.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => setTab('roles')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              tab === 'roles' ? 'bg-amber-500 text-white' : 'bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700'
            }`}
          >
            <Users size={14} /> Role i blokady ({users.length})
          </button>
          <button
            onClick={() => { setTab('audit'); loadAudit(); }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              tab === 'audit' ? 'bg-amber-500 text-white' : 'bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700'
            }`}
          >
            <History size={14} /> Dziennik operacji
          </button>
        </div>
      </div>

      {tab === 'roles' ? (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-700 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Szukaj użytkownika po nazwisku lub loginie..."
                className={`${inputCls} pl-9`}
              />
            </div>
            <div className="flex items-center gap-1.5">
              {[
                { id: 'all', label: 'Wszyscy' },
                { id: 'active', label: 'Z dostępem' },
                { id: 'blocked', label: 'Zablokowani' }
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    filter === f.id ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900' : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-neutral-50 dark:bg-neutral-900/60 text-neutral-500 uppercase border-b border-neutral-200 dark:border-neutral-700">
                <tr>
                  <th className="px-5 py-3">Użytkownik</th>
                  <th className="px-5 py-3">Status dostępu</th>
                  <th className="px-5 py-3">Rola w module ETA Baza</th>
                  <th className="px-5 py-3 text-right">Szybka blokada / odblokowanie</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-neutral-50/70 dark:hover:bg-neutral-700/30">
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-neutral-900 dark:text-white">{u.full_name || u.username}</div>
                      <div className="text-neutral-400">@{u.username}{u.email ? ` • ${u.email}` : ''}</div>
                    </td>
                    <td className="px-5 py-3.5">
                      {u.blocked ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300">
                          <Lock size={12} /> Widok zablokowany
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                          <CheckCircle2 size={12} /> Aktywny dostęp
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      {u.is_admin ? (
                        <span className="font-bold text-amber-600">Administrator globalny (pełny dostęp)</span>
                      ) : (
                        <select
                          disabled={savingId === u.id}
                          value={u.role}
                          onChange={(e) => handleRoleChange(u, e.target.value)}
                          className={`${inputCls} max-w-[260px]`}
                        >
                          {BAZA_ROLES.map((r) => (
                            <option key={r.id} value={r.id}>{r.label}</option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {!u.is_admin && (
                        u.blocked ? (
                          <button
                            disabled={savingId === u.id}
                            onClick={() => handleRoleChange(u, 'podglad')}
                            className={btnSecondary}
                          >
                            Odblokuj (Podgląd)
                          </button>
                        ) : (
                          <button
                            disabled={savingId === u.id}
                            onClick={() => handleRoleChange(u, 'brak_dostepu')}
                            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-950/40 dark:text-red-300 border border-red-200 dark:border-red-800/50 transition-colors cursor-pointer"
                          >
                            Zablokuj dostęp
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-neutral-50 dark:bg-neutral-900/60 text-neutral-500 uppercase border-b border-neutral-200 dark:border-neutral-700">
                <tr>
                  <th className="px-5 py-3">Data</th>
                  <th className="px-5 py-3">Użytkownik</th>
                  <th className="px-5 py-3">Operacja</th>
                  <th className="px-5 py-3">Szczegóły</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
                {audits.map((a) => (
                  <tr key={a.id}>
                    <td className="px-5 py-3 whitespace-nowrap font-mono text-neutral-500">{fmtDT(a.created_at)}</td>
                    <td className="px-5 py-3 font-semibold">{a.user_name}</td>
                    <td className="px-5 py-3 font-bold text-amber-600">{a.action}</td>
                    <td className="px-5 py-3 text-neutral-500 font-mono text-[11px]">
                      {a.details ? JSON.stringify(a.details) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default BazaAdminPage;
