import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Settings, Users, FileCode2, ShieldAlert, History, Check, Save, ArrowLeft, Search, Mail, RefreshCw, Send, Copy, DatabaseBackup, Download, UploadCloud } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import {
  useWarrantyMeta, PageHeader, Empty, card, inputCls, btnGhost, btnPrimary, fmtDT, errMsg, formatUserName, AUDIT_ACTION_LABELS, downloadFile
} from '../../components/warranty/common';

const WarrantyAdminPage = () => {
  const { me, meta, can, reload: reloadMeta } = useWarrantyMeta();
  const canAdmin = (can && can('roles_admin')) || me?.is_admin;
  const [tab, setTab] = useState('roles');

  // Roles
  const [rolesUsers, setRolesUsers] = useState([]);
  const [rolesSaving, setRolesSaving] = useState(false);
  const [roleSearch, setRoleSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all'); // 'all' | 'active' | 'blocked'

  // Templates
  const [templates, setTemplates] = useState([]);
  const [selectedTpl, setSelectedTpl] = useState(null);
  const [tplEdit, setTplEdit] = useState({ name: '', subject: '', body: '' });

  // Errors log
  const [errors, setErrors] = useState([]);

  // Audit
  const [auditLogs, setAuditLogs] = useState([]);

  // File integrity
  const [integrity, setIntegrity] = useState(null);
  const [integrityChecking, setIntegrityChecking] = useState(false);

  // Backup & Restore
  const [backupMeta, setBackupMeta] = useState(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreResult, setRestoreResult] = useState(null);

  // Email integration (SMTP / IMAP)
  const [emailStatus, setEmailStatus] = useState(null);
  const [emailHistory, setEmailHistory] = useState([]);
  const [emailBusy, setEmailBusy] = useState(false);

  const loadEmailInfo = useCallback(async () => {
    setEmailBusy(true);
    try {
      const [st, hist] = await Promise.all([
        api.get('/warranty/email/status'),
        api.get('/warranty/email/history?limit=100')
      ]);
      setEmailStatus(st.data);
      setEmailHistory(hist.data);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setEmailBusy(false);
    }
  }, []);

  const syncEmailNow = async (createNewForAll = false) => {
    setEmailBusy(true);
    try {
      const { data } = await api.post('/warranty/email/sync', { limit: 25, createNewForAll });
      const createdCnt = Array.isArray(data.createdTickets) ? data.createdTickets.length : (data.createdTickets || 0);
      const updatedCnt = Array.isArray(data.updatedTickets) ? data.updatedTickets.length : (data.attachedEvents || 0);
      toast.success(`Sprawdzono skrzynkę IMAP (${data.checked || 0} wiadomości): nowe zgłoszenia: ${createdCnt}, podpięte maile: ${updatedCnt}`);
      await loadEmailInfo();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setEmailBusy(false);
    }
  };

  const sendTestEmail = async (mode = 'new_ticket') => {
    setEmailBusy(true);
    try {
      const { data } = await api.post('/warranty/email/test-send', { mode });
      if (data.sent) {
        toast.success(`Wysłano testowy e-mail (${data.subject}) na ${data.to}`);
      } else {
        toast.error(`Błąd wysyłki: ${data.reason || 'nieznany'}`);
      }
      await loadEmailInfo();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setEmailBusy(false);
    }
  };

  const loadRoles = useCallback(async () => {
    try {
      const { data } = await api.get('/warranty/roles');
      setRolesUsers(data);
    } catch (e) {
      toast.error(errMsg(e));
    }
  }, []);

  const loadTemplates = useCallback(async () => {
    try {
      const { data } = await api.get('/warranty/templates');
      setTemplates(data);
      if (data.length > 0 && !selectedTpl) {
        setSelectedTpl(data[0]);
        setTplEdit({ name: data[0].name, subject: data[0].subject, body: data[0].body });
      }
    } catch (e) {
      toast.error(errMsg(e));
    }
  }, [selectedTpl]);

  const loadErrors = useCallback(async () => {
    try {
      const { data } = await api.get('/warranty/errors?all=1');
      setErrors(data);
    } catch (e) {
      toast.error(errMsg(e));
    }
  }, []);

  const loadAudit = useCallback(async () => {
    try {
      const { data } = await api.get('/warranty/audit');
      setAuditLogs(data);
    } catch (e) {
      toast.error(errMsg(e));
    }
  }, []);

  const checkIntegrity = async () => {
    setIntegrityChecking(true);
    try {
      const { data } = await api.get('/warranty/integrity');
      setIntegrity(data);
      toast.success('Sprawdzono sumy kontrolne plików');
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setIntegrityChecking(false);
    }
  };

  const loadBackupInfo = useCallback(async () => {
    setBackupBusy(true);
    try {
      const { data } = await api.get('/warranty/backup');
      setBackupMeta(data?.meta || null);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBackupBusy(false);
    }
  }, []);

  const handleDownloadBackup = async () => {
    try {
      const fname = `eta_warranty_backup_${new Date().toISOString().slice(0, 10)}.json`;
      await downloadFile('/warranty/backup?download=1', fname);
      toast.success('Pobrano pełną kopię zapasową modułu Gwarancji');
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const handleRestoreBackupFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setBackupBusy(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const { data } = await api.post('/warranty/restore', parsed);
      setRestoreResult(data?.restoredCounts || {});
      toast.success(data?.message || 'Odtworzono dane z kopii zapasowej');
      loadBackupInfo();
      reloadMeta();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBackupBusy(false);
    }
  };

  useEffect(() => {
    if (tab === 'roles') loadRoles();
    if (tab === 'templates') loadTemplates();
    if (tab === 'errors') loadErrors();
    if (tab === 'audit') loadAudit();
    if (tab === 'integrity') checkIntegrity();
    if (tab === 'backup') loadBackupInfo();
    if (tab === 'email') {
      loadEmailInfo();
      const iv = setInterval(() => {
        loadEmailInfo();
      }, 15000);
      return () => clearInterval(iv);
    }
  }, [tab, loadRoles, loadTemplates, loadErrors, loadAudit, loadEmailInfo, loadBackupInfo]);

  const handleRoleChange = async (userId, role) => {
    try {
      await api.put(`/warranty/roles/${userId}`, { role });
      toast.success('Zaktualizowano rolę');
      loadRoles();
      reloadMeta();
      try {
        sessionStorage.removeItem(`warranty_access_${userId}`);
        window.dispatchEvent(new Event('warranty_access_changed'));
      } catch (err) {}
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const handleSaveTemplate = async () => {
    if (!selectedTpl) return;
    try {
      await api.put(`/warranty/templates/${selectedTpl.key}`, tplEdit);
      toast.success('Zapisano szablon');
      loadTemplates();
      reloadMeta();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const handleResolveError = async (errId) => {
    try {
      await api.post(`/warranty/errors/${errId}/resolve`);
      toast.success('Oznaczono błąd jako rozwiązany');
      loadErrors();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const filteredRolesUsers = useMemo(() => {
    return (Array.isArray(rolesUsers) ? rolesUsers : []).filter((u) => {
      const q = roleSearch.toLowerCase().trim();
      const matchesSearch = !q ||
        (u.name || '').toLowerCase().includes(q) ||
        (u.full_name || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q);
      if (!matchesSearch) return false;
      if (roleFilter === 'blocked') return u.role === 'brak_dostepu';
      if (roleFilter === 'active') return u.role !== 'brak_dostepu';
      return true;
    });
  }, [rolesUsers, roleSearch, roleFilter]);

  const blockedCount = useMemo(() => (Array.isArray(rolesUsers) ? rolesUsers : []).filter(u => u.role === 'brak_dostepu').length, [rolesUsers]);
  const activeCount = useMemo(() => (Array.isArray(rolesUsers) ? rolesUsers : []).filter(u => u.role !== 'brak_dostepu').length, [rolesUsers]);

  if (!canAdmin) {
    return (
      <div className="max-w-md mx-auto my-12 bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 p-8 text-center shadow-xs">
        <div className="w-14 h-14 mx-auto mb-3 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center">
          <ShieldAlert size={28} />
        </div>
        <h2 className="text-base font-bold text-neutral-900 dark:text-white mb-1">
          Brak uprawnień administracyjnych
        </h2>
        <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-5">
          Zakładka Administracja i role jest dostępna wyłącznie dla Administratorów oraz Koordynatorów modułu Gwarancji.
        </p>
        <Link to="/warranty" className={btnGhost}>
          <ArrowLeft size={14} /> Wróć do panelu
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        icon={Settings}
        title="Administracja modułu Gwarancji"
        subtitle="Uprawnienia i role, szablony pism formalnych, dziennik błędów importu oraz kontrola integralności plików"
      />

      {/* Tabs */}
      <div className="flex gap-2 border-b border-neutral-200 dark:border-neutral-700 pb-2 overflow-x-auto">
        {[
          ['roles', 'Role i uprawnienia', Users],
          ['email', 'Poczta E-mail (SMTP / IMAP)', Mail],
          ['templates', 'Szablony pism', FileCode2],
          ['backup', 'Kopia zapasowa (Backup & Restore)', DatabaseBackup],
          ['errors', `Dziennik błędów (${errors.filter((e) => !e.resolved).length})`, ShieldAlert],
          ['integrity', 'Integralność załączników', ShieldAlert],
          ['audit', 'Dziennik zdarzeń audytowych', History]
        ].map(([key, label, Icon]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl transition-colors whitespace-nowrap ${
              tab === key
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {/* Tab: Role */}
      {tab === 'roles' && (
        <div className={`${card} p-5 space-y-4`}>
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div className="text-xs text-neutral-500">
              Zarządzaj dostępem do modułu Gwarancji. Możesz nadać role operacyjne lub wybrać <b className="text-red-600">Brak dostępu (zablokowany)</b>, aby całkowicie odciąć użytkownika od modułu.
            </div>
            {blockedCount > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300 border border-red-200 dark:border-red-800 shrink-0">
                <ShieldAlert size={14} /> Zablokowanych kont: {blockedCount}
              </span>
            )}
          </div>

          {/* Filtry wyszukiwania użytkowników */}
          <div className="flex flex-col sm:flex-row gap-2 items-center justify-between pt-1">
            <div className="relative w-full sm:w-72">
              <Search size={14} className="absolute left-3 top-2.5 text-neutral-400" />
              <input
                className={`${inputCls} pl-9`}
                placeholder="Szukaj użytkownika..."
                value={roleSearch}
                onChange={(e) => setRoleSearch(e.target.value)}
              />
            </div>
            <div className="flex gap-1.5 text-xs w-full sm:w-auto">
              {[
                ['all', `Wszyscy (${rolesUsers.length})`],
                ['active', `Aktywni (${activeCount})`],
                ['blocked', `Zablokowani (${blockedCount})`]
              ].map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setRoleFilter(k)}
                  className={`px-3 py-1.5 rounded-xl font-semibold transition-colors ${
                    roleFilter === k
                      ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 shadow-xs'
                      : 'border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-neutral-50/70 dark:bg-neutral-900/40 text-neutral-500 uppercase text-[10px] font-bold">
                  <th className="py-2.5 px-4">Użytkownik</th>
                  <th className="py-2.5 px-4">Login</th>
                  <th className="py-2.5 px-4">Aktualna rola w Gwarancjach</th>
                  <th className="py-2.5 px-4">Zmień rolę</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
                {!filteredRolesUsers.length ? (
                  <tr><td colSpan={4}><Empty>Brak użytkowników spełniających kryteria.</Empty></td></tr>
                ) : (
                  filteredRolesUsers.map((u) => {
                  const isBlocked = u.role === 'brak_dostepu';
                  return (
                    <tr key={u.id} className={`hover:bg-neutral-50/80 dark:hover:bg-neutral-700/30 ${isBlocked ? 'bg-red-50/40 dark:bg-red-950/20' : ''}`}>
                      <td className="py-2.5 px-4 font-bold text-neutral-900 dark:text-white">
                        {u.name || u.full_name || u.username} {u.is_admin && <span className="ml-1 text-[10px] px-1.5 py-0.2 rounded bg-amber-100 text-amber-800">Admin systemowy</span>}
                      </td>
                      <td className="py-2.5 px-4 text-neutral-500">{u.username}</td>
                      <td className="py-2.5 px-4">
                        {isBlocked ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300 border border-red-200 dark:border-red-800">
                            <ShieldAlert size={12} /> Brak dostępu (zablokowany)
                          </span>
                        ) : (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {meta?.roles?.[u.role] || (u.is_admin ? 'Administrator' : 'Brak dostępu')}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4">
                        <select
                          className={`${inputCls} w-60 ${isBlocked ? 'border-red-300 dark:border-red-700 text-red-600 font-bold' : ''}`}
                          value={u.role || 'brak_dostepu'}
                          disabled={u.is_admin}
                          onChange={(e) => handleRoleChange(u.id, e.target.value)}
                        >
                          <option value="brak_dostepu">Brak dostępu (zablokowany)</option>
                          <option value="koordynator">Koordynator gwarancji</option>
                          <option value="kierownik">Kierownik kontraktu</option>
                          <option value="serwisant">Serwisant</option>
                          <option value="kierownictwo">Kierownictwo</option>
                          <option value="administrator">Administrator</option>
                        </select>
                      </td>
                    </tr>
                  );
                }))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab: Szablony pism */}
      {tab === 'templates' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className={`${card} p-3 space-y-1`}>
            <div className="text-xs font-bold px-2 py-1 text-neutral-500 uppercase">Wybierz szablon pisma</div>
            {(Array.isArray(templates) ? templates : []).map((tpl) => (
              <button
                key={tpl.key}
                onClick={() => {
                  setSelectedTpl(tpl);
                  setTplEdit({ name: tpl.name, subject: tpl.subject, body: tpl.body });
                }}
                className={`w-full text-left px-3 py-2 text-xs rounded-xl font-medium transition-colors ${
                  selectedTpl?.key === tpl.key
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold'
                    : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700'
                }`}
              >
                <div>{tpl.name}</div>
                <div className="text-[10px] text-neutral-400">{tpl.audience === 'vendor' ? 'Do producenta / podwykonawcy' : 'Do PKP PLK'}</div>
              </button>
            ))}
          </div>

          <div className={`${card} md:col-span-2 p-5 space-y-3`}>
            {selectedTpl ? (
              <>
                <div className="flex justify-between items-center">
                  <h3 className="text-sm font-bold">Edycja szablonu: {selectedTpl.name}</h3>
                  <button className={btnPrimary} onClick={handleSaveTemplate}>
                    <Save size={14} /> Zapisz szablon
                  </button>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-neutral-500">Tytuł szablonu</label>
                  <input
                    className={inputCls}
                    value={tplEdit.name}
                    onChange={(e) => setTplEdit({ ...tplEdit, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-neutral-500">Domyślny temat</label>
                  <input
                    className={inputCls}
                    value={tplEdit.subject}
                    onChange={(e) => setTplEdit({ ...tplEdit, subject: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-neutral-500">Treść pisma (znaczniki: {'{{ticket_number}}, {{device}}, {{location}}, {{owner}}'} itp.)</label>
                  <textarea
                    rows={12}
                    className={`${inputCls} font-mono`}
                    value={tplEdit.body}
                    onChange={(e) => setTplEdit({ ...tplEdit, body: e.target.value })}
                  />
                </div>
              </>
            ) : (
              <Empty>Wybierz szablon z listy po lewej stronie.</Empty>
            )}
          </div>
        </div>
      )}

      {/* Tab: Dziennik błędów */}
      {tab === 'errors' && (
        <div className={`${card} p-5 space-y-3`}>
          <div className="text-xs text-neutral-500">
            Dziennik nieudanych importów e-maili i błędów powiadomień, aby żadne zgłoszenie nie zostało przeoczone.
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-neutral-50/70 dark:bg-neutral-900/40 text-neutral-500 uppercase text-[10px] font-bold">
                  <th className="py-2.5 px-4">Data</th>
                  <th className="py-2.5 px-4">Typ błędu</th>
                  <th className="py-2.5 px-4">Treść błędu / komunikat</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Akcja</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
                {!Array.isArray(errors) || !errors.length ? (
                  <tr><td colSpan={5}><Empty>Brak zarejestrowanych błędów. Wszystkie operacje przebiegły pomyślnie.</Empty></td></tr>
                ) : (
                  errors.map((e) => (
                    <tr key={e.id} className="hover:bg-neutral-50/80 dark:hover:bg-neutral-700/30">
                      <td className="py-2.5 px-4 text-neutral-400 whitespace-nowrap">{fmtDT(e.created_at)}</td>
                      <td className="py-2.5 px-4 uppercase font-bold text-red-600">{e.kind}</td>
                      <td className="py-2.5 px-4 text-neutral-800 dark:text-neutral-200">{e.message}</td>
                      <td className="py-2.5 px-4">
                        {e.resolved ? (
                          <span className="text-emerald-600 font-bold">Rozwiązany ({fmtDT(e.resolved_at)})</span>
                        ) : (
                          <span className="text-red-600 font-bold">Wymaga uwagi</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {!e.resolved && (
                          <button className={btnGhost} onClick={() => handleResolveError(e.id)}>
                            <Check size={12} /> Oznacz jako rozwiązany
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
      )}

      {/* Tab: Integralność plików */}
      {tab === 'integrity' && (
        <div className={`${card} p-5 space-y-4`}>
          <div className="flex justify-between items-center">
            <div>
              <h3 className="text-sm font-bold">Weryfikacja sum kontrolnych (SHA-256) załączników</h3>
              <p className="text-xs text-neutral-500">
                Sprawdzenie, czy żaden protokół, pomiar lub zdjęcie nie zostały usunięte ani zmodyfikowane na dysku.
              </p>
            </div>
            <button className={btnPrimary} onClick={checkIntegrity} disabled={integrityChecking}>
              {integrityChecking ? 'Sprawdzanie...' : 'Uruchom weryfikację'}
            </button>
          </div>

          {integrity && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-700">
                  <div className="text-xs text-neutral-400">Sprawdzonych plików</div>
                  <div className="text-xl font-bold">{integrity.checked}</div>
                </div>
                <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/20">
                  <div className="text-xs text-emerald-700 dark:text-emerald-300">Prawidłowe sumy kontrolne</div>
                  <div className="text-xl font-bold text-emerald-600">{integrity.ok}</div>
                </div>
                <div className="p-3 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/20">
                  <div className="text-xs text-red-700 dark:text-red-300">Wykryte niezgodności</div>
                  <div className="text-xl font-bold text-red-600">{integrity.problems.length}</div>
                </div>
              </div>

              {integrity.problems.length > 0 && (
                <div className="border border-red-300 rounded-xl p-3 bg-red-50/50 dark:bg-red-950/20">
                  <div className="text-xs font-bold text-red-700 dark:text-red-400 mb-2">Pliki z problemami:</div>
                  <ul className="text-xs space-y-1">
                    {integrity.problems.map((p, idx) => (
                      <li key={idx} className="text-red-600">
                        Załącznik #{p.id} ({p.name}) [Sprawa #{p.ticket_id}]: <b>{p.problem}</b>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab: Dziennik zdarzeń audytowych */}
      {tab === 'audit' && (
        <div className={`${card} p-5 space-y-3`}>
          <div className="text-xs text-neutral-500">
            Ślad rewizyjny systemu: rejestr zdarzeń pokazujący kto, co i kiedy zmienił. Brak możliwości cichego nadpisania historii.
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-neutral-50/70 dark:bg-neutral-900/40 text-neutral-500 uppercase text-[10px] font-bold">
                  <th className="py-2.5 px-4">Czas</th>
                  <th className="py-2.5 px-4">Użytkownik</th>
                  <th className="py-2.5 px-4">Obiekt</th>
                  <th className="py-2.5 px-4">Operacja</th>
                  <th className="py-2.5 px-4">Szczegóły zmian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60 font-mono text-[11px]">
                {!Array.isArray(auditLogs) || !auditLogs.length ? (
                  <tr><td colSpan={5}><Empty>Brak zdarzeń audytowych</Empty></td></tr>
                ) : (
                  auditLogs.map((a) => (
                    <tr key={a.id} className="hover:bg-neutral-50/80 dark:hover:bg-neutral-700/30">
                      <td className="py-2 px-4 text-neutral-400 whitespace-nowrap">{fmtDT(a.created_at)}</td>
                      <td className="py-2 px-4 font-bold">{a.user ? formatUserName(a.user, meta?.users) : 'system'}</td>
                      <td className="py-2 px-4">{a.entity} {a.ticket_id ? `(sprawa #${a.ticket_id})` : ''}</td>
                      <td className="py-2 px-4 uppercase text-emerald-700 dark:text-emerald-400">{AUDIT_ACTION_LABELS[a.action] || a.action}</td>
                      <td className="py-2 px-4 text-neutral-600 dark:text-neutral-300 break-all">{JSON.stringify(a.changes)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab: Integracja Poczty E-mail (SMTP / IMAP) */}
      {tab === 'email' && (
        <div className="space-y-4">
          <div className={`${card} p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
                  Integracja ze skrzynką pocztową: <span className="text-emerald-600">serwis@etagliwice.pl</span>
                </h3>
                <p className="text-xs text-neutral-500">
                  Automatyczny odbiór zgłoszeń i korespondencji po numerze sprawy GW (IMAP SSL 993) oraz wysyłka pism i powiadomień (SMTP SSL 465).
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className={btnGhost} disabled={emailBusy} onClick={() => loadEmailInfo()}>
                  <RefreshCw size={14} className={emailBusy ? 'animate-spin' : ''} /> Odśwież status
                </button>
                <button className={btnGhost} disabled={emailBusy} onClick={() => sendTestEmail('new_ticket')}>
                  <Send size={14} /> Wyślij testowe zgłoszenie (SMTP)
                </button>
                <button className={btnPrimary} disabled={emailBusy} onClick={() => syncEmailNow(false)}>
                  <Mail size={14} /> Pobierz maile z IMAP teraz
                </button>
              </div>
            </div>

            {emailStatus && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-900/30">
                  <div className="text-[11px] font-bold uppercase text-neutral-400">Serwer wychodzący (SMTP)</div>
                  <div className="text-sm font-bold mt-1 flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${emailStatus.smtp?.ok ? 'bg-emerald-500' : 'bg-red-500'}`} />
                    {emailStatus.smtp?.host}:{emailStatus.smtp?.port} (SSL)
                  </div>
                  <div className="text-xs text-neutral-500 mt-1">
                    Konto: <b>{emailStatus.email || emailStatus.smtp?.user || 'serwis@etagliwice.pl'}</b> · {emailStatus.smtp?.ok ? (emailStatus.smtp?.message || 'Połączono poprawnie') : (emailStatus.smtp?.error || emailStatus.smtp?.message || 'Błąd połączenia')}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-900/30">
                  <div className="text-[11px] font-bold uppercase text-neutral-400">Serwer przychodzący (IMAP)</div>
                  <div className="text-sm font-bold mt-1 flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${emailStatus.imap?.ok ? 'bg-emerald-500' : 'bg-red-500'}`} />
                    {emailStatus.imap?.host}:{emailStatus.imap?.port} (SSL)
                  </div>
                  <div className="text-xs text-neutral-500 mt-1">
                    Wiadomości w INBOX: <b>{emailStatus.imap?.totalMessages ?? emailStatus.imap?.messagesInInbox ?? '-'}</b> · Przetworzonych w bazie: <b>{emailStatus.totalSyncedMessages ?? 0}</b>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/50 dark:bg-emerald-950/20">
                  <div className="text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-300">Zasada bezpieczeństwa</div>
                  <div className="text-xs text-emerald-900 dark:text-emerald-200 mt-1">
                    System automatycznie <b>przypisuje maile z numerem GW/...</b> do historii sprawy wraz z załącznikami (SHA-256) oraz rejestruje nowe zgłoszenia bez utraty danych.
                  </div>
                </div>
              </div>
            )}

            {/* Ściągawka jak tytułować maile */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 p-4 bg-neutral-50/60 dark:bg-neutral-900/40 space-y-2.5">
              <div className="text-xs font-bold text-neutral-800 dark:text-neutral-100">
                Zasady tytułowania wiadomości wysyłanych na <span className="text-emerald-600 font-mono">serwis@etagliwice.pl</span>:
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 space-y-1.5">
                  <div className="font-bold text-emerald-700 dark:text-emerald-400">1. Dopisanie korespondencji do istniejącej sprawy (PKP PLK / Producent)</div>
                  <div className="text-neutral-600 dark:text-neutral-300">
                    Wystarczy, że w temacie (w dowolnym miejscu) znajdzie się numer sprawy <b>GW/...</b>:
                  </div>
                  <div className="font-mono text-[11px] bg-neutral-100 dark:bg-neutral-900 px-2.5 py-1.5 rounded select-all">
                    Re: [GW/2026/0045] Diagnoza producenta i protokół pomiarów
                  </div>
                  <div className="font-mono text-[11px] bg-neutral-100 dark:bg-neutral-900 px-2.5 py-1.5 rounded select-all">
                    GW/BUD-12/2026/0003 - potwierdzenie usunięcia usterki
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 space-y-1.5">
                  <div className="font-bold text-blue-700 dark:text-blue-400">2. Automatyczne założenie nowego zgłoszenia z e-maila</div>
                  <div className="text-neutral-600 dark:text-neutral-300">
                    Użyj znacznika <b>[ZGŁOSZENIE]</b> (lub słów <i>Zgłoszenie / Awaria / Usterka / Reklamacja</i>) oraz opcjonalnie priorytetu <b>[P1]</b>/<b>[P2]</b>/<b>[P3]</b>, umowy i lokalizacji:
                  </div>
                  <div className="font-mono text-[11px] bg-neutral-100 dark:bg-neutral-900 px-2.5 py-1.5 rounded select-all">
                    [ZGŁOSZENIE][P1][LK 131 km 14.200] Awaria zegara peronowego - stacja Chorzów
                  </div>
                  <div className="font-mono text-[11px] bg-neutral-100 dark:bg-neutral-900 px-2.5 py-1.5 rounded select-all">
                    [ZGŁOSZENIE][P2][UMOWA: NR-12/2025] Usterka kasownika w peronie 2
                  </div>
                </div>
              </div>
            </div>

            {/* Historia zsynchronizowanych maili */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-neutral-700 dark:text-neutral-200">
                  Ostatnio zsynchronizowane wiadomości ({emailHistory.length})
                </div>
                <button
                  onClick={loadEmailInfo}
                  disabled={emailBusy}
                  className="px-2.5 py-1 text-[11px] rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 flex items-center gap-1.5 font-medium text-neutral-600 dark:text-neutral-300 transition-colors"
                  title="Odśwież listę wiadomości"
                >
                  <RefreshCw size={12} className={emailBusy ? 'animate-spin' : ''} />
                  Odśwież
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-neutral-50/70 dark:bg-neutral-900/40 text-neutral-500 uppercase text-[10px] font-bold">
                      <th className="py-2 px-3">Data</th>
                      <th className="py-2 px-3">Kierunek</th>
                      <th className="py-2 px-3">Nadawca / Odbiorca</th>
                      <th className="py-2 px-3">Temat</th>
                      <th className="py-2 px-3">Akcja systemu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
                    {!emailHistory.length ? (
                      <tr><td colSpan={5}><Empty>Brak zsynchronizowanych wiadomości w rejestrze.</Empty></td></tr>
                    ) : (
                      emailHistory.map((m) => {
                        const actionLabel =
                          m.action_taken === 'sent_notification' ? 'Powiadomienie SLA/system' :
                          m.action_taken === 'sent_vendor_nudge' ? 'Ponaglenie producenta' :
                          m.action_taken === 'sent_smtp' ? 'Wysłano pismo formalne' :
                          m.action_taken === 'reply_smtp' ? 'Odpowiedź e-mail' :
                          m.action_taken === 'sent_smtp_test' ? 'Test SMTP' :
                          m.action_taken === 'created_ticket' ? 'Nowe zgłoszenie' :
                          m.action_taken === 'attached_to_existing' ? 'Dołączono do sprawy' :
                          m.action_taken === 'oczekuje_w_skrzynce' ? 'Oczekuje w skrzynce' :
                          m.action_taken;

                        return (
                          <tr key={m.id} className="hover:bg-neutral-50/80 dark:hover:bg-neutral-700/30">
                            <td className="py-2 px-3 text-neutral-400 whitespace-nowrap">{fmtDT(m.received_at || m.created_at)}</td>
                            <td className="py-2 px-3">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${m.direction === 'in' ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'}`}>
                                {m.direction === 'in' ? 'Przychodzący (IMAP)' : 'Wychodzący (SMTP)'}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-neutral-600 dark:text-neutral-300 truncate max-w-[200px]" title={m.direction === 'in' ? m.from_address : m.to_address}>
                              {m.direction === 'in' ? m.from_address : m.to_address}
                            </td>
                            <td className="py-2 px-3 font-semibold text-neutral-800 dark:text-neutral-100">{m.subject}</td>
                            <td className="py-2 px-3">
                              {m.ticket_id ? (
                                <Link to={`/warranty/tickets/${m.ticket_id}`} className="text-emerald-600 hover:underline font-bold inline-flex items-center gap-1">
                                  <span>Sprawa {m.ticket_number ? m.ticket_number : `#${m.ticket_id}`}</span>
                                  <span className="text-[10px] font-normal text-neutral-500">({actionLabel})</span>
                                </Link>
                              ) : (
                                <span className="text-neutral-500">{actionLabel}</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* KOPIA ZAPASOWA (BACKUP & RESTORE) */}
      {tab === 'backup' && (
        <div className={`${card} p-5 space-y-5`}>
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-100 dark:border-neutral-700 pb-4">
            <div>
              <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                <DatabaseBackup size={16} className="text-emerald-600" />
                Pełna kopia zapasowa i odtwarzanie danych modułu Gwarancji (Backup &amp; Restore)
              </h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                Zgodnie z wymogiem prospektu funkcjonalnego możesz w jednym kliknięciu pobrać pełny zrzut bazy <code className="font-mono">eta_warranty</code> (kontrakty, reguły SLA, dostawcy, gwarancje, urządzenia, zgłoszenia GW, historia zdarzeń, zegary, pisma, wymiany komponentów, metadane załączników) oraz odtworzyć dane z pliku <code className="font-mono">.json</code>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button className={btnGhost} onClick={loadBackupInfo} disabled={backupBusy}>
                <RefreshCw size={14} className={backupBusy ? 'animate-spin' : ''} /> Odśwież stan bazy
              </button>
              <button className={btnPrimary} onClick={handleDownloadBackup} disabled={backupBusy}>
                <Download size={14} /> Pobierz pełną kopię zapasową (.JSON)
              </button>
              <label className={`${btnGhost} cursor-pointer`}>
                <UploadCloud size={14} /> Wgraj i odtwórz z pliku (.JSON)
                <input type="file" accept=".json,application/json" className="hidden" onChange={handleRestoreBackupFile} disabled={backupBusy} />
              </label>
            </div>
          </div>

          {backupMeta?.counts && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-neutral-700 dark:text-neutral-200">
                Aktualna zawartość bazy danych modułu Gwarancji objęta kopią zapasową:
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 text-center">
                {[
                  ['Kontrakty i umowy', backupMeta.counts.contracts],
                  ['Reguły SLA', backupMeta.counts.slaRules],
                  ['Dostawcy i producenci', backupMeta.counts.vendors],
                  ['Gwarancje dostawców', backupMeta.counts.vendorGuarantees],
                  ['Zarejestrowane urządzenia', backupMeta.counts.devices],
                  ['Zgłoszenia GW', backupMeta.counts.tickets],
                  ['Zdarzenia i korespondencja', backupMeta.counts.events],
                  ['Zegary i liczniki SLA', backupMeta.counts.timers],
                  ['Metadane załączników', backupMeta.counts.attachments],
                  ['Wymiany komponentów BOM', backupMeta.counts.componentSwaps]
                ].map(([label, val], idx) => (
                  <div key={idx} className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50/70 dark:bg-neutral-900/40">
                    <div className="text-[11px] text-neutral-500 font-medium">{label}</div>
                    <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">{val ?? 0}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {restoreResult && (
            <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <Check size={14} /> Pomyślnie odtworzono dane z wgranego pliku kopii zapasowej:
              </div>
              <div>
                Zsynchronizowano rekordy: Kontrakty ({restoreResult.contracts || 0}), Zgłoszenia GW ({restoreResult.tickets || 0}), Urządzenia ({restoreResult.devices || 0}), Dostawcy ({restoreResult.vendors || 0}), Zdarzenia ({restoreResult.events || 0}), Zegary SLA ({restoreResult.timers || 0}).
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default WarrantyAdminPage;
