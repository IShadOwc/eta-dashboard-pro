import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Shield, Users, Settings, Plus, Edit, Trash2, Key, CheckCircle, XCircle, Activity, AlertTriangle, ToggleLeft, ToggleRight, Mail, Clock, Wrench, RefreshCw, BarChart3, Send, Eye, AlertCircle, Info, Search, Filter, Database } from 'lucide-react';
import axios from 'axios';
import { toast } from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import AdminBIReportHub from '../components/AdminBIReportHub';
import AdminTrashTab from '../components/AdminTrashTab';
import AdminModuleUsersPanel from '../components/AdminModuleUsersPanel';
import MicrosoftMailTesterCard from '../components/MicrosoftMailTesterCard';
import useFeatureBadgeStore, { NEW_FEATURE_IDS } from '../store/featureBadgeStore';
import API_URL from '../config';
import {
  SYSTEMS_META,
  DASHBOARD_PAGES,
  RCP_PAGES,
  WARRANTY_PAGES,
  BAZA_PAGES,
  RCP_ROLES,
  WARRANTY_ROLES,
  BAZA_ROLES,
  parsePermissions,
  hasSystemAccess
} from '../utils/accessConfig';

const AdminPage = () => {
  const { user } = useAuthStore();
  const isSuperAdmin = Number(user?.id) === 1;
  const { isNew, markAsViewed } = useFeatureBadgeStore();
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loginHistory, setLoginHistory] = useState([]);
  const [errors, setErrors] = useState([]);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('users'); // 'users', 'logs', 'settings', 'errors', 'security', 'reports', 'emails'
  
  // Email logs states
  const [emailLogs, setEmailLogs] = useState([]);
  const [emailStats, setEmailStats] = useState({ total: 0, sent: 0, opened: 0, failed: 0, lastSentAt: null });
  const [emailSearch, setEmailSearch] = useState('');
  const [emailModuleFilter, setEmailModuleFilter] = useState('all');
  const [emailStatusFilter, setEmailStatusFilter] = useState('all');
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailPage, setEmailPage] = useState(1);
  const [emailTotalPages, setEmailTotalPages] = useState(1);
  const [testEmailAddress, setTestEmailAddress] = useState('');
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [selectedEmailDetail, setSelectedEmailDetail] = useState(null);

  // Security / Login history states
  const [securityPage, setSecurityPage] = useState(1);
  const [securityLimit, setSecurityLimit] = useState(25);
  const [securityTotal, setSecurityTotal] = useState(0);
  const [securityTotalPages, setSecurityTotalPages] = useState(1);
  const [securitySearch, setSecuritySearch] = useState('');
  const [securityLoading, setSecurityLoading] = useState(false);

  // Diagnostics / Client errors states
  const [errorPage, setErrorPage] = useState(1);
  const [errorLimit, setErrorLimit] = useState(25);
  const [errorTotal, setErrorTotal] = useState(0);
  const [errorTotalPages, setErrorTotalPages] = useState(1);
  const [errorSearch, setErrorSearch] = useState('');
  const [errorLoading, setErrorLoading] = useState(false);

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('add'); // 'add' or 'edit'
  const [permSystemTab, setPermSystemTab] = useState('dashboard');
  const [formData, setFormData] = useState({
    id: null,
    username: '',
    email: '',
    password: '',
    full_name: '',
    is_admin: false,
    is_executive: false,
    is_chat_enabled: true,
    rcp_role: 'user',
    warranty_role: 'brak_dostepu',
    baza_role: 'brak_dostepu',
    permissions: {}
  });

  const resources = [
    { id: 'clients', name: 'Klienci' },
    { id: 'orders', name: 'Zamówienia' },
    { id: 'map', name: 'Mapa' },
    { id: 'components', name: 'Komponenty' },
    { id: 'products', name: 'Produkty' },
    { id: 'issues', name: 'Usterki' },
    { id: 'documents', name: 'Dokumenty' },
    { id: 'tests', name: 'Testy' },
    { id: 'software', name: 'Oprogramowanie' },
    { id: 'server', name: 'Serwer' },
    { id: 'deliveries', name: 'Wysyłki' },
    { id: 'rcp_reports', name: 'RCP: Raporty i skany' },
  ];

  const fetchSecurity = async () => {
    try {
      setSecurityLoading(true);
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      const res = await axios.get(`${API_URL}/admin/login-history`, {
        headers,
        params: {
          page: securityPage,
          limit: securityLimit,
          search: securitySearch
        }
      });
      if (res.data && res.data.history) {
        setLoginHistory(res.data.history);
        setSecurityTotal(res.data.total || 0);
        setSecurityTotalPages(res.data.totalPages || 1);
      } else if (Array.isArray(res.data)) {
        setLoginHistory(res.data);
        setSecurityTotal(res.data.length);
        setSecurityTotalPages(1);
      }
    } catch (err) {
      console.error('Błąd pobierania historii logowań:', err);
    } finally {
      setSecurityLoading(false);
    }
  };

  const handleClearSecurityHistory = async () => {
    if (!window.confirm('Czy na pewno chcesz usunąć całą historię logowań użytkowników?')) return;
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.delete(`${API_URL}/admin/login-history`, { headers });
      toast.success('Historia logowań została wyczyszczona');
      setSecurityPage(1);
      fetchSecurity();
    } catch (err) {
      toast.error('Błąd czyszczenia historii logowań');
    }
  };

  const handleResetUser2fa = async (u) => {
    if (!window.confirm(`Czy na pewno chcesz zresetować i wyłączyć 2FA dla użytkownika @${u.username}?`)) return;
    try {
      await axios.post(`${API_URL}/admin/users/${u.id}/reset-2fa`);
      toast.success(`Zresetowano 2FA dla @${u.username}`);
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd resetowania 2FA');
    }
  };

  const handleUnlockUser = async (u) => {
    try {
      await axios.post(`${API_URL}/admin/users/${u.id}/unlock`);
      toast.success(`Odblokowano konto @${u.username}`);
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd odblokowywania konta');
    }
  };

  const fetchDiagnostics = async () => {
    try {
      setErrorLoading(true);
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      const res = await axios.get(`${API_URL}/admin/client-errors`, {
        headers,
        params: {
          page: errorPage,
          limit: errorLimit,
          search: errorSearch
        }
      });
      if (res.data && res.data.errors) {
        setErrors(res.data.errors);
        setErrorTotal(res.data.total || 0);
        setErrorTotalPages(res.data.totalPages || 1);
      } else if (Array.isArray(res.data)) {
        setErrors(res.data);
        setErrorTotal(res.data.length);
        setErrorTotalPages(1);
      }
    } catch (err) {
      console.error('Błąd pobierania diagnostyki:', err);
    } finally {
      setErrorLoading(false);
    }
  };

  const fetchData = async () => {
    try {
      setLoading(true);
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      const [usersRes, logsRes, setsRes, bazaRolesRes] = await Promise.all([
        axios.get(`${API_URL}/admin/users`, { headers }),
        axios.get(`${API_URL}/admin/logs`, { headers }),
        axios.get(`${API_URL}/admin/settings`, { headers }),
        axios.get(`${API_URL}/baza/roles`, { headers }).catch(() => ({ data: [] }))
      ]);

      const bazaRoleMap = new Map(
        (Array.isArray(bazaRolesRes?.data) ? bazaRolesRes.data : []).map((r) => [Number(r.id), r.role])
      );

      const mergedUsers = (usersRes.data || []).map((u) => {
        const rawP = parsePermissions(u.permissions);
        const fromBazaApi = bazaRoleMap.get(Number(u.id));
        const resolvedBazaRole = u.is_admin
          ? 'administrator'
          : (fromBazaApi && fromBazaApi !== 'brak_dostepu'
              ? fromBazaApi
              : (u.baza_role && u.baza_role !== 'brak_dostepu'
                  ? u.baza_role
                  : (rawP._baza_role || fromBazaApi || u.baza_role || 'brak_dostepu')));
        return { ...u, baza_role: resolvedBazaRole };
      });

      setUsers(mergedUsers);
      setLogs(logsRes.data);
      setSettings(setsRes.data);
      fetchSecurity();
      fetchDiagnostics();
    } catch (error) {
      toast.error('Błąd pobierania danych administracyjnych');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user && user.is_admin) {
      fetchData();
    }
  }, [user]);

  const fetchEmailLogs = async () => {
    try {
      setEmailLoading(true);
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      const [logsRes, statsRes] = await Promise.all([
        axios.get(`${API_URL}/admin/email-logs`, {
          headers,
          params: {
            page: emailPage,
            limit: 20,
            status: emailStatusFilter,
            module: emailModuleFilter,
            search: emailSearch
          }
        }),
        axios.get(`${API_URL}/admin/email-stats`, { headers })
      ]);
      setEmailLogs(logsRes.data.logs || []);
      setEmailTotalPages(logsRes.data.totalPages || 1);
      setEmailStats(statsRes.data || { total: 0, sent: 0, opened: 0, failed: 0 });
    } catch (err) {
      console.error('Błąd pobierania logów e-mail:', err);
      toast.error('Błąd pobierania dziennika e-mail');
    } finally {
      setEmailLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'emails' && user && user.is_admin) {
      fetchEmailLogs();
    }
  }, [activeTab, emailPage, emailStatusFilter, emailModuleFilter]);

  useEffect(() => {
    if (activeTab === 'security' && user?.is_admin) {
      fetchSecurity();
    }
  }, [activeTab, securityPage, securityLimit]);

  useEffect(() => {
    if (activeTab === 'errors' && user?.is_admin) {
      fetchDiagnostics();
    }
  }, [activeTab, errorPage, errorLimit]);

  const handleSendTestEmail = async (e) => {
    e.preventDefault();
    const target = testEmailAddress.trim() || user?.email;
    if (!target) return toast.error('Podaj adres e-mail');

    try {
      setSendingTestEmail(true);
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      const res = await axios.post(`${API_URL}/admin/test-email`, { email: target }, { headers });
      toast.success(res.data.message || 'Wysłano testowy e-mail!');
      setTestEmailAddress('');
      fetchEmailLogs();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd wysyłania e-maila testowego');
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleClearEmailLogs = async () => {
    if (!window.confirm('Czy na pewno chcesz wyczyścić historię wysyłki wiadomości e-mail?')) return;
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.delete(`${API_URL}/admin/email-logs/clear`, { headers });
      toast.success('Historia wysyłki e-maili została wyczyszczona');
      fetchEmailLogs();
    } catch (err) {
      toast.error('Błąd czyszczenia historii');
    }
  };

  const getModuleBadge = (mod) => {
    const map = {
      documents: { label: 'Dokumenty', color: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 border-sky-200 dark:border-sky-800' },
      issues: { label: 'Usterki', color: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800' },
      software: { label: 'Oprogramowanie', color: 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 border-purple-200 dark:border-purple-800' },
      chat: { label: 'Czat', color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' },
      orders: { label: 'Zamówienia', color: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800' },
      products: { label: 'Produkty', color: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800' },
      calendar: { label: 'Kalendarz', color: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950/60 dark:text-yellow-300 border-yellow-200 dark:border-yellow-800' },
      system: { label: 'System', color: 'bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700' }
    };
    const c = map[mod] || map.system;
    return (
      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${c.color}`}>
        {c.label}
      </span>
    );
  };

  const buildDefaultPermissions = (userObj = null) => {
    const raw = parsePermissions(userObj?.permissions);
    const rcpRole = userObj?.rcp_role || 'user';
    const wRole = userObj?.warranty_role || 'brak_dostepu';
    const bRole = userObj?.baza_role || raw._baza_role || (raw._systems?.baza === true ? 'podglad' : 'brak_dostepu');

    const _systems = {
      dashboard: raw._systems?.dashboard !== undefined ? raw._systems.dashboard : true,
      rcp: raw._systems?.rcp !== undefined ? raw._systems.rcp : (userObj ? userObj.rcp_is_active !== false : true),
      warranty: raw._systems?.warranty !== undefined ? raw._systems.warranty : (userObj ? wRole !== 'brak_dostepu' : false),
      baza: raw._systems?.baza !== undefined ? raw._systems.baza : (userObj ? bRole !== 'brak_dostepu' : false),
    };

    const dashPages = {};
    const resourceDefaults = {};
    DASHBOARD_PAGES.forEach((p) => {
      if (raw._pages?.dashboard && typeof raw._pages.dashboard[p.id] === 'boolean') {
        dashPages[p.id] = raw._pages.dashboard[p.id];
      } else if (p.resource && raw[p.resource] && typeof raw[p.resource].read === 'boolean') {
        dashPages[p.id] = !!raw[p.resource].read;
      } else {
        // Domyślnie pozwól widzieć każdą stronę poza administracyjnymi
        dashPages[p.id] = !p.adminOnlyDefault;
        if (p.resource && !raw[p.resource]) {
          resourceDefaults[p.resource] = { read: true, write: false };
        }
      }
    });

    const rcpPages = {};
    RCP_PAGES.forEach((p) => {
      if (raw._pages?.rcp && typeof raw._pages.rcp[p.id] === 'boolean') {
        rcpPages[p.id] = raw._pages.rcp[p.id];
      } else if (p.adminOnlyDefault) {
        rcpPages[p.id] = rcpRole === 'admin';
      } else {
        rcpPages[p.id] = true;
      }
    });

    const warrantyPages = {};
    WARRANTY_PAGES.forEach((p) => {
      if (raw._pages?.warranty && typeof raw._pages.warranty[p.id] === 'boolean') {
        warrantyPages[p.id] = raw._pages.warranty[p.id];
      } else if (p.adminOnlyDefault) {
        warrantyPages[p.id] = ['administrator', 'koordynator'].includes(wRole);
      } else {
        warrantyPages[p.id] = true;
      }
    });

    const bazaPages = {};
    BAZA_PAGES.forEach((p) => {
      if (raw._pages?.baza && typeof raw._pages.baza[p.id] === 'boolean') {
        bazaPages[p.id] = raw._pages.baza[p.id];
      } else if (p.adminOnlyDefault) {
        bazaPages[p.id] = ['administrator', 'koordynator'].includes(bRole);
      } else {
        bazaPages[p.id] = true;
      }
    });

    return {
      ...resourceDefaults,
      ...raw,
      _systems,
      _pages: {
        dashboard: dashPages,
        rcp: rcpPages,
        warranty: warrantyPages,
        baza: bazaPages,
      },
    };
  };

  const handleOpenModal = (mode, userObj = null) => {
    setModalMode(mode);
    setPermSystemTab('dashboard');
    if (mode === 'edit' && userObj) {
      const rawPerms = parsePermissions(userObj.permissions);
      const effectiveBRole = userObj.baza_role && userObj.baza_role !== 'brak_dostepu'
        ? userObj.baza_role
        : (rawPerms._baza_role || (rawPerms._systems?.baza === true ? 'podglad' : 'brak_dostepu'));
      setFormData({
        id: userObj.id,
        username: userObj.username,
        email: userObj.email || '',
        password: '', // nie pokazujemy hasła
        full_name: userObj.full_name || '',
        is_admin: userObj.is_admin || false,
        is_executive: Number(userObj.id) === 1 ? true : Boolean(userObj.is_executive),
        rcp_role: userObj.rcp_role || 'user',
        warranty_role: userObj.warranty_role || 'brak_dostepu',
        baza_role: effectiveBRole,
        permissions: buildDefaultPermissions({ ...userObj, baza_role: effectiveBRole }),
        is_chat_enabled: userObj.is_chat_enabled !== false
      });
    } else {
      setFormData({
        id: null,
        username: '',
        email: '',
        password: '',
        full_name: '',
        is_admin: false,
        is_executive: false,
        rcp_role: 'user',
        warranty_role: 'brak_dostepu',
        baza_role: 'brak_dostepu',
        permissions: buildDefaultPermissions(null),
        is_chat_enabled: true
      });
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setFormData({
      id: null,
      username: '',
      email: '',
      password: '',
      full_name: '',
      is_admin: false,
      is_executive: false,
      rcp_role: 'user',
      warranty_role: 'brak_dostepu',
      baza_role: 'brak_dostepu',
      permissions: {},
      is_chat_enabled: true
    });
  };

  const handleSelectAllPermissions = () => {
    setFormData((prev) => {
      const next = { ...prev.permissions };
      const sysMeta = SYSTEMS_META.find((s) => s.id === permSystemTab);
      if (!sysMeta) return prev;
      const nextSysPages = { ...(next._pages?.[permSystemTab] || {}) };
      sysMeta.pages.forEach((p) => {
        nextSysPages[p.id] = true;
        if (p.resource) {
          next[p.resource] = { read: true, write: !!p.hasWrite };
        }
      });
      return {
        ...prev,
        permissions: {
          ...next,
          _systems: { ...(next._systems || {}), [permSystemTab]: true },
          _pages: { ...(next._pages || {}), [permSystemTab]: nextSysPages },
        },
      };
    });
  };

  const handleReadOnlyPermissions = () => {
    setFormData((prev) => {
      const next = { ...prev.permissions };
      const sysMeta = SYSTEMS_META.find((s) => s.id === permSystemTab);
      if (!sysMeta) return prev;
      const nextSysPages = { ...(next._pages?.[permSystemTab] || {}) };
      sysMeta.pages.forEach((p) => {
        nextSysPages[p.id] = !p.adminOnlyDefault;
        if (p.resource) {
          next[p.resource] = { read: true, write: false };
        }
      });
      return {
        ...prev,
        permissions: {
          ...next,
          _systems: { ...(next._systems || {}), [permSystemTab]: true },
          _pages: { ...(next._pages || {}), [permSystemTab]: nextSysPages },
        },
      };
    });
  };

  const handleClearPermissions = () => {
    setFormData((prev) => {
      const next = { ...prev.permissions };
      const sysMeta = SYSTEMS_META.find((s) => s.id === permSystemTab);
      if (!sysMeta) return prev;
      const nextSysPages = {};
      sysMeta.pages.forEach((p) => {
        nextSysPages[p.id] = false;
        if (p.resource) {
          next[p.resource] = { read: false, write: false };
        }
      });
      return {
        ...prev,
        permissions: {
          ...next,
          _pages: { ...(next._pages || {}), [permSystemTab]: nextSysPages },
        },
      };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      const bazaSysEnabled = formData.is_admin ? true : (formData.permissions?._systems?.baza !== false);
      const effectiveBazaRole = formData.is_admin
        ? 'administrator'
        : !bazaSysEnabled
          ? 'brak_dostepu'
          : (formData.baza_role && formData.baza_role !== 'brak_dostepu' ? formData.baza_role : 'podglad');

      const nextPermissions = {
        ...(formData.permissions || {}),
        _baza_role: effectiveBazaRole,
        _systems: {
          ...(formData.permissions?._systems || {}),
          baza: effectiveBazaRole !== 'brak_dostepu',
        },
      };

      if (modalMode === 'add') {
        if (!formData.username || !formData.password) {
          return toast.error('Login i hasło są wymagane');
        }
        const createPayload = { ...formData, baza_role: effectiveBazaRole, permissions: nextPermissions };
        if (!isSuperAdmin) delete createPayload.is_executive;
        const createRes = await axios.post(
          `${API_URL}/admin/users`,
          createPayload,
          { headers }
        );
        if (createRes.data?.id && !formData.is_admin) {
          await axios.put(`${API_URL}/baza/roles/${createRes.data.id}`, { role: effectiveBazaRole }, { headers }).catch(() => {});
        }
        toast.success('Użytkownik został utworzony');
      } else if (modalMode === 'edit') {
        const payload = { ...formData, baza_role: effectiveBazaRole, permissions: nextPermissions };
        if (!payload.password) delete payload.password;
        if (!isSuperAdmin) delete payload.is_executive;

        await axios.put(`${API_URL}/admin/users/${formData.id}`, payload, { headers });
        if (!formData.is_admin) {
          await axios.put(`${API_URL}/baza/roles/${formData.id}`, { role: effectiveBazaRole }, { headers }).catch(() => {});
        }
        toast.success('Użytkownik został zaktualizowany');
      }

      handleCloseModal();
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Wystąpił błąd');
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Czy na pewno chcesz trwale usunąć tego użytkownika? Tej operacji nie można cofnąć.')) {
      try {
        await axios.delete(`${API_URL}/admin/users/${id}`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
        toast.success('Użytkownik usunięty');
        fetchData();
      } catch (error) {
        toast.error(error.response?.data?.message || 'Błąd usuwania użytkownika');
      }
    }
  };

  const toggleMaintenanceMode = async () => {
    const isCurrentlyOn = settings['maintenance_mode'] === 'true';
    const confirmMessage = isCurrentlyOn 
      ? 'Czy na pewno chcesz wyłączyć Tryb Konserwacji? System będzie znowu dostępny dla wszystkich.'
      : 'Czy na pewno chcesz WŁĄCZYĆ Tryb Konserwacji? Zwykli użytkownicy natychmiast stracą dostęp do aplikacji.';
      
    if (window.confirm(confirmMessage)) {
      try {
        const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
        await axios.put(`${API_URL}/admin/settings/maintenance_mode`, { value: isCurrentlyOn ? 'false' : 'true' }, { headers });
        toast.success(isCurrentlyOn ? 'Tryb konserwacji wyłączony' : 'Tryb konserwacji WŁĄCZONY');
        fetchData();
      } catch (err) {
        toast.error('Błąd zmiany trybu konserwacji');
      }
    }
  };

  const [isBroadcasting, setIsBroadcasting] = useState(false);

  const handleBroadcastUpdate = async () => {
    try {
      setIsBroadcasting(true);
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      await axios.post(`${API_URL}/system/broadcast-update`, {}, { headers });
      toast.success('Wysłano powiadomienie o aktualizacji do wszystkich użytkowników!');
    } catch {
      toast.error('Błąd wysyłania powiadomienia o aktualizacji');
    } finally {
      setIsBroadcasting(false);
    }
  };

  const handleClearErrors = async () => {
    if (window.confirm('Czy na pewno chcesz usunąć wszystkie zanotowane logi błędów?')) {
      try {
        const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
        await axios.delete(`${API_URL}/admin/client-errors`, { headers });
        toast.success('Logi błędów zostały wyczyszczone');
        fetchData();
      } catch (error) {
        toast.error('Błąd podczas usuwania logów');
      }
    }
  };

  if (!user) {
    return (
      <div className="p-8 max-w-2xl mx-auto text-center mt-20 bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
        <Shield size={56} className="mx-auto text-primary-500 mb-4" />
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mb-2">Wymagana sesja główna Dashboard</h1>
        <p className="text-neutral-500 dark:text-neutral-400 text-sm mb-6">
          Panel Administratora korzysta z głównego API zarządzania użytkownikami. Zaloguj się do sesji głównej, aby kontynuować.
        </p>
        <Link
          to="/login?app=dashboard"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium transition-colors"
        >
          Zaloguj się do Dashboard
        </Link>
      </div>
    );
  }

  if (!user?.is_admin) {
    return (
      <div className="p-8 max-w-7xl mx-auto text-center mt-20">
        <Shield size={64} className="mx-auto text-red-500 mb-6" />
        <h1 className="text-3xl font-bold text-neutral-900 dark:text-neutral-100 mb-2">Brak Dostępu</h1>
        <p className="text-neutral-500 dark:text-neutral-400 text-lg">Ta strona jest dostępna tylko dla administratorów systemu.</p>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-3">
          <Shield className="text-primary-500" size={28} />
          Panel Administratora
        </h1>
        <p className="text-neutral-500 dark:text-neutral-400 mt-2">
          Zarządzaj dostępem do systemu, konfiguracją i logami bezpieczeństwa.
        </p>
      </div>

      <div className="flex border-b border-neutral-200 dark:border-neutral-700 mb-6 overflow-x-auto">
        <button
          className={`pb-4 px-6 font-medium text-sm border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'users' 
              ? 'border-primary-500 text-primary-600 dark:text-primary-400' 
              : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
          }`}
          onClick={() => setActiveTab('users')}
        >
          <div className="flex items-center gap-2"><Users size={18} /> Użytkownicy</div>
        </button>
        <button
          className={`pb-4 px-6 font-medium text-sm border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'logs' 
              ? 'border-primary-500 text-primary-600 dark:text-primary-400' 
              : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
          }`}
          onClick={() => setActiveTab('logs')}
        >
          <div className="flex items-center gap-2"><Activity size={18} /> Logi Aktywności</div>
        </button>
        <button
          className={`pb-4 px-6 font-medium text-sm border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'settings' 
              ? 'border-primary-500 text-primary-600 dark:text-primary-400' 
              : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
          }`}
          onClick={() => setActiveTab('settings')}
        >
          <div className="flex items-center gap-2"><Settings size={18} /> Ustawienia</div>
        </button>
        <button
          className={`pb-4 px-6 font-medium text-sm border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'errors' 
              ? 'border-primary-500 text-primary-600 dark:text-primary-400' 
              : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
          }`}
          onClick={() => setActiveTab('errors')}
        >
          <div className="flex items-center gap-2"><AlertTriangle size={18} /> Diagnostyka (Błędy)</div>
        </button>
        <button
          className={`pb-4 px-6 font-medium text-sm border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'security' 
              ? 'border-primary-500 text-primary-600 dark:text-primary-400' 
              : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
          }`}
          onClick={() => setActiveTab('security')}
        >
          <div className="flex items-center gap-2"><Shield size={18} /> Bezpieczeństwo</div>
        </button>
        <button
          className={`pb-4 px-6 font-medium text-sm border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'reports' 
              ? 'border-primary-500 text-primary-600 dark:text-primary-400' 
              : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
          }`}
          onClick={() => {
            markAsViewed(NEW_FEATURE_IDS.TAB_ADMIN_REPORTS);
            setActiveTab('reports');
          }}
        >
          <div className="flex items-center gap-2">
            <BarChart3 size={18} />
            Raporty & Power BI
            {isNew(NEW_FEATURE_IDS.TAB_ADMIN_REPORTS) && (
              <span className="text-[10px] font-bold uppercase tracking-wider bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300 px-2 py-0.5 rounded-full">
                Nowość
              </span>
            )}
          </div>
        </button>
        <button
          className={`pb-4 px-6 font-medium text-sm border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'emails' 
              ? 'border-primary-500 text-primary-600 dark:text-primary-400' 
              : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
          }`}
          onClick={() => setActiveTab('emails')}
        >
          <div className="flex items-center gap-2">
            <Mail size={18} />
            Dziennik E-mail
          </div>
        </button>
        <button
          className={`pb-4 px-6 font-medium text-sm border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'trash' 
              ? 'border-primary-500 text-primary-600 dark:text-primary-400' 
              : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
          }`}
          onClick={() => setActiveTab('trash')}
        >
          <div className="flex items-center gap-2">
            <Trash2 size={18} />
            Kosz i Odzyskiwanie
          </div>
        </button>
      </div>

      {activeTab === 'users' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {isSuperAdmin ? (
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="/zarzad"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-primary-50 hover:bg-primary-100 dark:bg-primary-900/30 dark:hover:bg-primary-900/50 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-800 py-2 px-4 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors"
                >
                  <BarChart3 size={15} /> Otwórz Panel Zarządu (/zarzad)
                </a>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(`${window.location.origin}/zarzad/login`);
                    toast.success('Skopiowano link logowania Panelu Zarządu');
                  }}
                  className="bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 py-2 px-3 rounded-lg text-xs font-medium transition-colors"
                >
                  Kopiuj link /zarzad/login
                </button>
              </div>
            ) : <div />}
            <button
              onClick={() => handleOpenModal('add')}
              className="bg-primary-600 hover:bg-primary-700 text-white py-2.5 px-5 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors shadow-sm"
            >
              <Plus size={18} /> Dodaj użytkownika
            </button>
          </div>

          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-neutral-500 dark:text-neutral-400 uppercase bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-700">
                  <tr>
                    <th className="px-6 py-4">Imię i Nazwisko / Login</th>
                    <th className="px-6 py-4">Email</th>
                    <th className="px-6 py-4">Typ Konta</th>
                    <th className="px-6 py-4">Ostatnie logowanie</th>
                    <th className="px-6 py-4 text-right">Akcje</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan="5" className="px-6 py-8 text-center text-neutral-500">Ładowanie...</td></tr>
                  ) : users.length === 0 ? (
                    <tr><td colSpan="5" className="px-6 py-8 text-center text-neutral-500">Brak użytkowników</td></tr>
                  ) : (
                    users.map((u) => (
                      <tr key={u.id} className="border-b border-neutral-100 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                        <td className="px-6 py-4">
                          <div className="font-medium text-neutral-900 dark:text-neutral-100">{u.full_name || '—'}</div>
                          <div className="text-neutral-500">@{u.username}</div>
                        </td>
                        <td className="px-6 py-4 text-neutral-600 dark:text-neutral-300">
                          {u.email ? <a href={`mailto:${u.email}`} className="hover:underline">{u.email}</a> : '—'}
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {u.is_admin ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 border border-red-200 dark:border-red-800">
                                <Shield size={12} /> Administrator
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-neutral-100 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-600">
                                <Users size={12} /> Pracownik
                              </span>
                            )}
                            {hasSystemAccess(u, 'dashboard') && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                Dashboard
                              </span>
                            )}
                            {(u.is_admin || (hasSystemAccess(u, 'rcp') && u.rcp_is_active !== false)) && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
                                RCP{!u.is_admin && u.rcp_role && u.rcp_role !== 'user' ? ` (${u.rcp_role})` : ''}
                              </span>
                            )}
                            {(u.is_admin || (hasSystemAccess(u, 'warranty') && u.warranty_role && u.warranty_role !== 'brak_dostepu')) && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                Gwarancje{!u.is_admin && u.warranty_role ? ` (${u.warranty_role})` : ''}
                              </span>
                            )}
                            {(u.is_admin || (hasSystemAccess(u, 'baza') && u.baza_role && u.baza_role !== 'brak_dostepu')) && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                ETA Baza{!u.is_admin && u.baza_role ? ` (${u.baza_role})` : ''}
                              </span>
                            )}
                            {isSuperAdmin && (Number(u.id) === 1 || u.is_executive) && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-primary-100 text-primary-800 dark:bg-primary-900/40 dark:text-primary-300 border border-primary-300/70 dark:border-primary-700">
                                <BarChart3 size={11} /> Panel Zarządu
                              </span>
                            )}
                            {u.two_factor_enabled && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                                <Key size={11} /> 2FA
                              </span>
                            )}
                            {u.locked_until && new Date(u.locked_until) > new Date() && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                                <AlertTriangle size={11} /> Zablokowane
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4 text-neutral-500 dark:text-neutral-400">
                          {u.last_login ? new Date(u.last_login).toLocaleString() : 'Nigdy'}
                        </td>
                        <td className="px-6 py-4 text-right space-x-2">
                          {u.locked_until && new Date(u.locked_until) > new Date() && (
                            <button
                              onClick={() => handleUnlockUser(u)}
                              className="inline-flex items-center justify-center px-2.5 h-8 rounded-md bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 hover:bg-amber-200 text-xs font-semibold transition-colors"
                              title="Odblokuj konto"
                            >
                              Odblokuj
                            </button>
                          )}
                          {u.two_factor_enabled && (
                            <button
                              onClick={() => handleResetUser2fa(u)}
                              className="inline-flex items-center justify-center px-2.5 h-8 rounded-md bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100 text-xs font-semibold transition-colors"
                              title="Resetuj 2FA (np. zgubiony telefon)"
                            >
                              Reset 2FA
                            </button>
                          )}
                          <button
                            onClick={() => handleOpenModal('edit', u)}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-600 transition-colors"
                            title="Edytuj"
                          >
                            <Edit size={16} />
                          </button>
                          <button
                            onClick={() => handleDelete(u.id)}
                            disabled={user.id === u.id}
                            className={`inline-flex items-center justify-center w-8 h-8 rounded-md transition-colors ${
                              user.id === u.id 
                                ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-400 cursor-not-allowed'
                                : 'bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40'
                            }`}
                            title={user.id === u.id ? "Nie możesz usunąć siebie" : "Usuń"}
                          >
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'logs' && (
        <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-neutral-500 dark:text-neutral-400 uppercase bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-700">
                <tr>
                  <th className="px-6 py-4">Data i Czas</th>
                  <th className="px-6 py-4">Użytkownik</th>
                  <th className="px-6 py-4">Akcja</th>
                  <th className="px-6 py-4">Szczegóły</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan="4" className="px-6 py-8 text-center text-neutral-500">Ładowanie...</td></tr>
                ) : logs.length === 0 ? (
                  <tr><td colSpan="4" className="px-6 py-8 text-center text-neutral-500">Brak logów w systemie</td></tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="border-b border-neutral-100 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap text-neutral-500"><Clock size={14} className="inline mr-2" />{new Date(log.createdAt).toLocaleString()}</td>
                      <td className="px-6 py-4 font-medium">{log.user ? `${log.user.full_name || log.user.username}` : 'System'}</td>
                      <td className="px-6 py-4"><span className="px-2 py-1 bg-neutral-100 dark:bg-neutral-700 rounded text-xs font-mono">{log.action}</span></td>
                      <td className="px-6 py-4 text-neutral-600 dark:text-neutral-400">{log.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'settings' && (
        <div className="max-w-4xl space-y-6">
          <AdminModuleUsersPanel users={users} settings={settings} onSaved={fetchData} />

          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm p-6">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Wrench className="text-orange-500" size={20} /> Tryb Konserwacji (Maintenance Mode)
                </h3>
                <p className="text-neutral-500 mt-2 max-w-xl text-sm">
                  Gdy ten tryb jest włączony, wszyscy pracownicy oprócz Administratorów stracą dostęp do aplikacji i zobaczą komunikat o trwających pracach serwisowych.
                </p>
              </div>
              <button 
                onClick={toggleMaintenanceMode}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                  settings['maintenance_mode'] === 'true' 
                    ? 'bg-red-100 text-red-700 hover:bg-red-200 dark:bg-red-900/30 dark:text-red-400 dark:hover:bg-red-900/50' 
                    : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-600'
                }`}
              >
                {settings['maintenance_mode'] === 'true' ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}
                {settings['maintenance_mode'] === 'true' ? 'Tryb WŁĄCZONY' : 'Tryb WYŁĄCZONY'}
              </button>
            </div>
          </div>
          
          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm p-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <h3 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <RefreshCw className="text-amber-500" size={20} /> Powiadomienie o aktualizacji (Update Broadcast)
                </h3>
                <p className="text-neutral-500 mt-2 max-w-xl text-sm">
                  Wysyła w czasie rzeczywistym komunikat do wszystkich aktywnych użytkowników informujący o wdrożeniu nowej wersji oraz prośbę o naciśnięcie klawisza F5.
                </p>
              </div>
              <button 
                onClick={handleBroadcastUpdate}
                disabled={isBroadcasting}
                className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-medium rounded-lg text-sm transition-all flex items-center gap-2 shrink-0 shadow-sm cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={16} className={isBroadcasting ? "animate-spin" : ""} />
                Powiadom wszystkich o aktualizacji
              </button>
            </div>
          </div>
          
          <MicrosoftMailTesterCard onEmailSent={() => fetchEmailLogs()} />
        </div>
      )}

      {activeTab === 'errors' && (
        <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm overflow-hidden">
          {/* Header & info */}
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-700 bg-red-50 dark:bg-red-900/10 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h3 className="font-semibold text-neutral-900 dark:text-neutral-100 text-base">
                  Diagnostyka Aplikacji (Błędy Klienta)
                </h3>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                  Lista cichych błędów frontend zgłoszonych automatycznie przez przeglądarki użytkowników.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end md:self-auto">
              <button
                type="button"
                onClick={fetchDiagnostics}
                disabled={errorLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 rounded-lg text-sm font-medium text-neutral-700 dark:text-neutral-300 transition-colors shadow-sm"
                title="Odśwież"
              >
                <RefreshCw size={14} className={errorLoading ? "animate-spin" : ""} />
                Odśwież
              </button>
              <button
                type="button"
                onClick={handleClearErrors}
                className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shadow-sm"
              >
                <Trash2 size={15} /> Wyczyść pamięć diagnostyki
              </button>
            </div>
          </div>

          {/* Filtry i selektor limitu */}
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-800/40 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                value={errorSearch}
                onChange={(e) => setErrorSearch(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { setErrorPage(1); fetchDiagnostics(); } }}
                placeholder="Szukaj po treści błędu, adresie URL lub użytkowniku..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-primary-500 dark:text-white"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => { setErrorPage(1); fetchDiagnostics(); }}
                className="px-3 py-1.5 bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 rounded-lg text-sm font-medium text-neutral-700 dark:text-neutral-300 transition-colors"
              >
                Szukaj
              </button>
              <div className="flex items-center gap-1.5 text-xs text-neutral-500 shrink-0">
                <span>Pokaż:</span>
                <select
                  value={errorLimit}
                  onChange={(e) => { setErrorLimit(Number(e.target.value)); setErrorPage(1); }}
                  className="px-2.5 py-1.5 text-sm bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg font-medium dark:text-white"
                >
                  <option value={5}>5 wpisów</option>
                  <option value={10}>10 wpisów</option>
                  <option value={25}>25 wpisów</option>
                  <option value={50}>50 wpisów</option>
                  <option value={100}>100 wpisów</option>
                </select>
              </div>
            </div>
          </div>

          {/* Tabela błędów */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-neutral-500 dark:text-neutral-400 uppercase bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-700">
                <tr>
                  <th className="px-6 py-4">Data i Czas</th>
                  <th className="px-6 py-4">Użytkownik</th>
                  <th className="px-6 py-4">Adres URL</th>
                  <th className="px-6 py-4">Błąd</th>
                </tr>
              </thead>
              <tbody>
                {errorLoading ? (
                  <tr><td colSpan="4" className="px-6 py-8 text-center text-neutral-500"><RefreshCw size={20} className="animate-spin mx-auto mb-2 text-primary-500" />Ładowanie diagnostyki...</td></tr>
                ) : errors.length === 0 ? (
                  <tr><td colSpan="4" className="px-6 py-8 text-center text-green-600">Brak zanotowanych błędów. Aplikacja działa stabilnie!</td></tr>
                ) : (
                  errors.map((err) => (
                    <tr key={err.id} className="border-b border-neutral-100 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap text-neutral-500 text-xs font-mono"><Clock size={13} className="inline mr-1.5 text-neutral-400" />{new Date(err.createdAt).toLocaleString('pl-PL')}</td>
                      <td className="px-6 py-4 font-medium">{err.user ? `@${err.user.username}` : 'Nieznany'}</td>
                      <td className="px-6 py-4 font-mono text-xs text-neutral-500">{err.url}</td>
                      <td className="px-6 py-4">
                        <div className="text-red-600 dark:text-red-400 font-medium mb-1">{err.error_message}</div>
                        {err.error_stack && (
                          <details className="text-xs text-neutral-500 bg-neutral-100 dark:bg-neutral-900 p-2 rounded">
                            <summary className="cursor-pointer font-medium mb-1">Pokaż szczegóły (Stack Trace)</summary>
                            <pre className="whitespace-pre-wrap overflow-x-auto mt-2">{err.error_stack}</pre>
                          </details>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Paginacja */}
          <div className="p-4 border-t border-neutral-200 dark:border-neutral-700 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-neutral-500">
            <div>
              Łącznie: <strong>{errorTotal}</strong> wpisów {errorTotalPages > 1 && `(Strona ${errorPage} z ${errorTotalPages})`}
            </div>
            {errorTotalPages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  disabled={errorPage <= 1}
                  onClick={() => setErrorPage(prev => Math.max(prev - 1, 1))}
                  className="px-3 py-1.5 bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 disabled:opacity-40 rounded-md font-medium text-neutral-700 dark:text-neutral-300 transition-colors"
                >
                  Poprzednia
                </button>
                <span className="font-semibold px-2">{errorPage} / {errorTotalPages}</span>
                <button
                  disabled={errorPage >= errorTotalPages}
                  onClick={() => setErrorPage(prev => Math.min(prev + 1, errorTotalPages))}
                  className="px-3 py-1.5 bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 disabled:opacity-40 rounded-md font-medium text-neutral-700 dark:text-neutral-300 transition-colors"
                >
                  Następna
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'security' && (
        <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm overflow-hidden">
          {/* Header */}
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/50 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <h3 className="text-lg font-medium text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                <Shield className="text-primary-500" size={20} />
                Historia Logowań Użytkowników
              </h3>
              <p className="text-sm text-neutral-500 mt-0.5">Rejestr sesji z adresami IP i identyfikatorami przeglądarek.</p>
            </div>

            <div className="flex items-center gap-2 self-end md:self-auto">
              <button
                type="button"
                onClick={fetchSecurity}
                disabled={securityLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 rounded-lg text-sm font-medium text-neutral-700 dark:text-neutral-300 transition-colors shadow-sm"
                title="Odśwież"
              >
                <RefreshCw size={14} className={securityLoading ? "animate-spin" : ""} />
                Odśwież
              </button>
              <button
                type="button"
                onClick={handleClearSecurityHistory}
                className="px-3.5 py-1.5 bg-neutral-100 dark:bg-neutral-700 hover:bg-red-100 dark:hover:bg-red-900/30 text-neutral-700 hover:text-red-700 dark:text-neutral-300 dark:hover:text-red-400 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shadow-sm border border-neutral-200 dark:border-neutral-600"
              >
                <Trash2 size={15} /> Wyczyść historię logowań
              </button>
            </div>
          </div>

          {/* Filtry i selektor limitu */}
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-800/40 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                value={securitySearch}
                onChange={(e) => setSecuritySearch(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { setSecurityPage(1); fetchSecurity(); } }}
                placeholder="Szukaj po użytkowniku lub adresie IP..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-primary-500 dark:text-white"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => { setSecurityPage(1); fetchSecurity(); }}
                className="px-3 py-1.5 bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 rounded-lg text-sm font-medium text-neutral-700 dark:text-neutral-300 transition-colors"
              >
                Szukaj
              </button>
              <div className="flex items-center gap-1.5 text-xs text-neutral-500 shrink-0">
                <span>Pokaż:</span>
                <select
                  value={securityLimit}
                  onChange={(e) => { setSecurityLimit(Number(e.target.value)); setSecurityPage(1); }}
                  className="px-2.5 py-1.5 text-sm bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg font-medium dark:text-white"
                >
                  <option value={5}>5 wpisów</option>
                  <option value={10}>10 wpisów</option>
                  <option value={25}>25 wpisów</option>
                  <option value={50}>50 wpisów</option>
                  <option value={100}>100 wpisów</option>
                </select>
              </div>
            </div>
          </div>

          {/* Tabela logowań */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-neutral-500 dark:text-neutral-400 uppercase bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-700">
                <tr>
                  <th className="px-6 py-4">Data Logowania</th>
                  <th className="px-6 py-4">Użytkownik</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4">Adres IP</th>
                  <th className="px-6 py-4">Przeglądarka / Urządzenie</th>
                </tr>
              </thead>
              <tbody>
                {securityLoading ? (
                  <tr><td colSpan="5" className="px-6 py-8 text-center text-neutral-500"><RefreshCw size={20} className="animate-spin mx-auto mb-2 text-primary-500" />Ładowanie historii logowań...</td></tr>
                ) : loginHistory.length === 0 ? (
                  <tr><td colSpan="5" className="px-6 py-8 text-center text-neutral-500">Brak zarejestrowanych logowań.</td></tr>
                ) : (
                  loginHistory.map((log) => (
                    <tr key={log.id} className="border-b border-neutral-100 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap text-neutral-500 text-xs font-mono">
                        <Clock size={13} className="inline mr-1.5 text-neutral-400" />
                        {new Date(log.login_time).toLocaleString('pl-PL')}
                      </td>
                      <td className="px-6 py-4 font-medium text-neutral-900 dark:text-neutral-100">
                        {log.user ? log.user.full_name || log.user.username : (log.username_attempted || 'Nieznany')}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {(!log.status || log.status === 'SUCCESS') ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                            Udane
                          </span>
                        ) : log.status === 'LOCKED_OUT' || log.status === 'FAILED_LOCKOUT' ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                            Blokada konta
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400">
                            {log.status === 'FAILED_2FA' ? 'Błędny kod 2FA' : 'Błędne hasło'}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 font-mono text-neutral-600 dark:text-neutral-400">{log.ip_address || 'Nieznany'}</td>
                      <td className="px-6 py-4 text-neutral-500 break-words whitespace-normal text-xs leading-relaxed">
                        {log.user_agent || 'Nieznane urządzenie'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Paginacja */}
          <div className="p-4 border-t border-neutral-200 dark:border-neutral-700 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-neutral-500">
            <div>
              Łącznie: <strong>{securityTotal}</strong> sesji {securityTotalPages > 1 && `(Strona ${securityPage} z ${securityTotalPages})`}
            </div>
            {securityTotalPages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  disabled={securityPage <= 1}
                  onClick={() => setSecurityPage(prev => Math.max(prev - 1, 1))}
                  className="px-3 py-1.5 bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 disabled:opacity-40 rounded-md font-medium text-neutral-700 dark:text-neutral-300 transition-colors"
                >
                  Poprzednia
                </button>
                <span className="font-semibold px-2">{securityPage} / {securityTotalPages}</span>
                <button
                  disabled={securityPage >= securityTotalPages}
                  onClick={() => setSecurityPage(prev => Math.min(prev + 1, securityTotalPages))}
                  className="px-3 py-1.5 bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 disabled:opacity-40 rounded-md font-medium text-neutral-700 dark:text-neutral-300 transition-colors"
                >
                  Następna
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'reports' && (
        <AdminBIReportHub />
      )}

      {activeTab === 'trash' && (
        <AdminTrashTab />
      )}

      {activeTab === 'emails' && (
        <div className="space-y-6">
          <MicrosoftMailTesterCard onEmailSent={() => fetchEmailLogs()} />

          {/* Info Card / Wprowadzenie */}
          <div className="bg-gradient-to-r from-orange-950/30 to-amber-950/20 border border-orange-200 dark:border-orange-800/60 rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-lg bg-orange-500/10 dark:bg-orange-500/20 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5">
                <Info size={22} />
              </div>
              <div>
                <h3 className="font-semibold text-neutral-900 dark:text-neutral-100 text-sm sm:text-base">
                  Monitoring i Dziennik Wysyłki Wiadomości E-mail
                </h3>
                <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 mt-1 max-w-2xl leading-relaxed">
                  System rejestruje każdą próbę wysyłki przez pocztę firmową <strong>Microsoft Exchange Online (Graph API)</strong>. 
                  Status <strong>Wysłano</strong> oznacza akceptację wiadomości przez serwer pocztowy z unikalnym ID. 
                  Status <strong>Odczytano</strong> pojawia się, gdy odbiorca otworzy maila w swoim programie pocztowym.
                </p>
              </div>
            </div>
            {emailStats.lastSentAt && (
              <div className="text-right shrink-0 border-t md:border-t-0 pt-2 md:pt-0 border-orange-200/50 dark:border-orange-800/40">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">Ostatnia wysyłka</div>
                <div className="text-xs sm:text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                  {new Date(emailStats.lastSentAt).toLocaleString('pl-PL')}
                </div>
              </div>
            )}
          </div>

          {/* Statystyki KPI */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Łącznie prób wysyłki</p>
                <h4 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mt-1">{emailStats.total}</h4>
              </div>
              <div className="w-12 h-12 rounded-xl bg-neutral-100 dark:bg-neutral-700/60 flex items-center justify-center text-neutral-600 dark:text-neutral-300">
                <Mail size={22} />
              </div>
            </div>

            <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Wysłane (SMTP 250 OK)</p>
                <h4 className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{emailStats.sent}</h4>
              </div>
              <div className="w-12 h-12 rounded-xl bg-emerald-100 dark:bg-emerald-950/40 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <CheckCircle size={22} />
              </div>
            </div>

            <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Potwierdzone otwarcia</p>
                <h4 className="text-2xl font-bold text-purple-600 dark:text-purple-400 mt-1">{emailStats.opened}</h4>
              </div>
              <div className="w-12 h-12 rounded-xl bg-purple-100 dark:bg-purple-950/40 flex items-center justify-center text-purple-600 dark:text-purple-400">
                <Eye size={22} />
              </div>
            </div>

            <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Błędy doręczenia</p>
                <h4 className="text-2xl font-bold text-red-600 dark:text-red-400 mt-1">{emailStats.failed}</h4>
              </div>
              <div className="w-12 h-12 rounded-xl bg-red-100 dark:bg-red-950/40 flex items-center justify-center text-red-600 dark:text-red-400">
                <AlertCircle size={22} />
              </div>
            </div>
          </div>

          {/* Narzędzia szybkiego testu i akcje */}
          <div className="bg-white dark:bg-neutral-800 p-4 sm:p-5 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
            <form onSubmit={handleSendTestEmail} className="flex-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="email"
                  value={testEmailAddress}
                  onChange={(e) => setTestEmailAddress(e.target.value)}
                  placeholder="Wpisz adres e-mail do testu (np. twoj@etagliwice.pl)..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-primary-500 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={sendingTestEmail}
                className="bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                {sendingTestEmail ? <RefreshCw size={15} className="animate-spin" /> : <Send size={15} />}
                Wyślij testowy e-mail
              </button>
            </form>

            <div className="flex items-center gap-2 self-end md:self-center">
              <button
                type="button"
                onClick={fetchEmailLogs}
                disabled={emailLoading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-neutral-700 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 rounded-lg transition-colors"
                title="Odśwież historię"
              >
                <RefreshCw size={15} className={emailLoading ? 'animate-spin' : ''} />
                Odśwież
              </button>
              <button
                type="button"
                onClick={handleClearEmailLogs}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/50 border border-red-200 dark:border-red-800 rounded-lg transition-colors"
                title="Wyczyść dziennik"
              >
                <Trash2 size={15} />
                Wyczyść
              </button>
            </div>
          </div>

          {/* Filtry i wyszukiwarka */}
          <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                value={emailSearch}
                onChange={(e) => setEmailSearch(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { setEmailPage(1); fetchEmailLogs(); } }}
                placeholder="Szukaj po odbiorcy, adresie e-mail lub temacie..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-primary-500 dark:text-white"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={emailModuleFilter}
                onChange={(e) => { setEmailModuleFilter(e.target.value); setEmailPage(1); }}
                className="px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-primary-500 dark:text-white"
              >
                <option value="all">Wszystkie moduły</option>
                <option value="documents">Dokumenty</option>
                <option value="issues">Usterki</option>
                <option value="software">Oprogramowanie</option>
                <option value="chat">Czat</option>
                <option value="orders">Zamówienia</option>
                <option value="products">Produkty</option>
                <option value="calendar">Kalendarz</option>
                <option value="system">System / Test</option>
              </select>

              <select
                value={emailStatusFilter}
                onChange={(e) => { setEmailStatusFilter(e.target.value); setEmailPage(1); }}
                className="px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-primary-500 dark:text-white"
              >
                <option value="all">Wszystkie statusy</option>
                <option value="SENT">Wysłano (SMTP OK)</option>
                <option value="OPENED">Odczytano</option>
                <option value="FAILED">Błąd doręczenia</option>
              </select>

              <button
                type="button"
                onClick={() => { setEmailPage(1); fetchEmailLogs(); }}
                className="px-3.5 py-2 text-sm bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 rounded-lg font-medium text-neutral-700 dark:text-neutral-200 transition-colors"
              >
                Szukaj
              </button>
            </div>
          </div>

          {/* Tabela Logów */}
          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-neutral-500 dark:text-neutral-400 uppercase bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-700">
                  <tr>
                    <th className="px-6 py-4">Data i Czas</th>
                    <th className="px-6 py-4">Odbiorca</th>
                    <th className="px-6 py-4">Moduł</th>
                    <th className="px-6 py-4">Temat wiadomości</th>
                    <th className="px-6 py-4">Status doręczenia</th>
                    <th className="px-6 py-4 text-right">Szczegóły</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {emailLoading ? (
                    <tr>
                      <td colSpan="6" className="px-6 py-12 text-center text-neutral-500 dark:text-neutral-400">
                        <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-primary-500" />
                        Ładowanie historii e-maili...
                      </td>
                    </tr>
                  ) : emailLogs.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="px-6 py-12 text-center text-neutral-500 dark:text-neutral-400">
                        <Mail size={32} className="mx-auto mb-2 opacity-40" />
                        Brak wiadomości e-mail w historii dla wybranych filtrów.
                      </td>
                    </tr>
                  ) : (
                    emailLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-neutral-50/80 dark:hover:bg-neutral-800/50 transition-colors">
                        <td className="px-6 py-4 whitespace-nowrap text-neutral-600 dark:text-neutral-400 text-xs">
                          <div className="flex items-center gap-1.5 font-mono">
                            <Clock size={13} className="text-neutral-400" />
                            {new Date(log.sent_at).toLocaleString('pl-PL')}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="font-medium text-neutral-900 dark:text-neutral-100">
                            {log.recipient_name || log.recipient_email}
                          </div>
                          {log.recipient_name && log.recipient_email && (
                            <div className="text-xs text-neutral-500">{log.recipient_email}</div>
                          )}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          {getModuleBadge(log.module)}
                        </td>
                        <td className="px-6 py-4 font-medium text-neutral-800 dark:text-neutral-200 max-w-xs truncate" title={log.subject}>
                          {log.subject}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          {log.status === 'OPENED' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                              <Eye size={13} />
                              Odczytano {log.opened_at && `(${new Date(log.opened_at).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })})`}
                            </span>
                          ) : log.status === 'SENT' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              <CheckCircle size={13} />
                              Wysłano (SMTP OK)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300 border border-red-200 dark:border-red-800" title={log.error_message || 'Błąd wysyłki'}>
                              <AlertCircle size={13} />
                              Błąd wysyłki
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedEmailDetail(log)}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 text-neutral-600 dark:text-neutral-300 transition-colors"
                            title="Pokaż szczegóły techniczne"
                          >
                            <Info size={16} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Paginacja */}
            {emailTotalPages > 1 && (
              <div className="px-6 py-4 border-t border-neutral-200 dark:border-neutral-700 flex items-center justify-between text-xs text-neutral-500">
                <span>Strona {emailPage} z {emailTotalPages}</span>
                <div className="flex gap-2">
                  <button
                    disabled={emailPage <= 1}
                    onClick={() => setEmailPage(prev => Math.max(prev - 1, 1))}
                    className="px-3 py-1.5 bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 disabled:opacity-40 rounded-md font-medium text-neutral-700 dark:text-neutral-300 transition-colors"
                  >
                    Poprzednia
                  </button>
                  <button
                    disabled={emailPage >= emailTotalPages}
                    onClick={() => setEmailPage(prev => Math.min(prev + 1, emailTotalPages))}
                    className="px-3 py-1.5 bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 disabled:opacity-40 rounded-md font-medium text-neutral-700 dark:text-neutral-300 transition-colors"
                  >
                    Następna
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Modal Szczegółów Technicznych E-maila */}
          {selectedEmailDetail && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
              <div className="bg-white dark:bg-neutral-800 rounded-xl w-full max-w-lg shadow-2xl relative border border-neutral-200 dark:border-neutral-700 my-auto">
                <div className="p-5 border-b border-neutral-200 dark:border-neutral-700 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Mail size={18} className="text-primary-500" />
                    <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                      Szczegóły Wiadomości E-mail
                    </h3>
                  </div>
                  <button
                    onClick={() => setSelectedEmailDetail(null)}
                    className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                  >
                    ✕
                  </button>
                </div>

                <div className="p-5 space-y-4 text-sm">
                  <div>
                    <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider block mb-1">Temat</span>
                    <div className="font-medium text-neutral-900 dark:text-neutral-100 bg-neutral-50 dark:bg-neutral-900 p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700">
                      {selectedEmailDetail.subject}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider block mb-1">Odbiorca</span>
                      <div className="text-neutral-800 dark:text-neutral-200">
                        {selectedEmailDetail.recipient_name || 'Brak nazwy'}
                      </div>
                      <div className="text-xs text-neutral-500">{selectedEmailDetail.recipient_email}</div>
                    </div>
                    <div>
                      <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider block mb-1">Moduł</span>
                      <div>{getModuleBadge(selectedEmailDetail.module)}</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-neutral-100 dark:border-neutral-700/60">
                    <div>
                      <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider block mb-1">Czas wysłania</span>
                      <div className="text-xs font-mono text-neutral-700 dark:text-neutral-300">
                        {new Date(selectedEmailDetail.sent_at).toLocaleString('pl-PL')}
                      </div>
                    </div>
                    <div>
                      <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider block mb-1">Czas otwarcia</span>
                      <div className="text-xs font-mono text-neutral-700 dark:text-neutral-300">
                        {selectedEmailDetail.opened_at ? new Date(selectedEmailDetail.opened_at).toLocaleString('pl-PL') : 'Jeszcze nie odczytano'}
                      </div>
                    </div>
                  </div>

                  {selectedEmailDetail.message_id && (
                    <div className="pt-2 border-t border-neutral-100 dark:border-neutral-700/60">
                      <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider block mb-1">Identyfikator SMTP (Message-ID)</span>
                      <div className="text-xs font-mono bg-neutral-100 dark:bg-neutral-900 p-2 rounded border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 break-all">
                        {selectedEmailDetail.message_id}
                      </div>
                    </div>
                  )}

                  {selectedEmailDetail.error_message && (
                    <div className="pt-2 border-t border-neutral-100 dark:border-neutral-700/60">
                      <span className="text-xs font-semibold text-red-500 uppercase tracking-wider block mb-1">Komunikat błędu</span>
                      <div className="text-xs bg-red-50 dark:bg-red-950/40 p-2.5 rounded border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 break-words">
                        {selectedEmailDetail.error_message}
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-4 border-t border-neutral-200 dark:border-neutral-700 flex justify-end">
                  <button
                    onClick={() => setSelectedEmailDetail(null)}
                    className="px-4 py-2 bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 rounded-lg text-sm font-medium text-neutral-700 dark:text-neutral-300 transition-colors"
                  >
                    Zamknij
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white dark:bg-neutral-800 rounded-xl w-full max-w-3xl shadow-2xl relative my-auto max-h-[92vh] flex flex-col">
            <div className="p-6 border-b border-neutral-200 dark:border-neutral-700 shrink-0">
              <h2 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">
                {modalMode === 'add' ? 'Dodaj Nowego Użytkownika' : 'Edycja Użytkownika'}
              </h2>
            </div>
            
            <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
              <div>
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">Imię i Nazwisko</label>
                <input
                  type="text"
                  value={formData.full_name}
                  onChange={(e) => setFormData({...formData, full_name: e.target.value})}
                  className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 dark:text-white"
                  placeholder="Jan Kowalski"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">Adres E-mail</label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({...formData, email: e.target.value})}
                  className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 dark:text-white"
                  placeholder="jan@firma.pl"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">Login (Username) *</label>
                <input
                  type="text"
                  required={modalMode === 'add'}
                  disabled={modalMode === 'edit'}
                  value={formData.username}
                  onChange={(e) => setFormData({...formData, username: e.target.value})}
                  className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 dark:text-white disabled:opacity-60"
                  placeholder="jkowalski"
                />
                {modalMode === 'edit' && <p className="text-xs text-neutral-500 mt-1">Loginu nie można zmienić.</p>}
              </div>

              <div>
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Hasło {modalMode === 'edit' && '(zostaw puste by nie zmieniać)'} {modalMode === 'add' && '*'}
                </label>
                <input
                  type="password"
                  name="admin_set_user_password_ignore"
                  autoComplete="new-password"
                  readOnly={modalMode === 'edit'}
                  onFocus={(e) => e.target.removeAttribute('readonly')}
                  required={modalMode === 'add'}
                  value={formData.password}
                  onChange={(e) => setFormData({...formData, password: e.target.value})}
                  className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 dark:text-white"
                  placeholder={modalMode === 'edit' ? 'Kliknij, aby nadać nowe hasło' : '••••••••'}
                />
              </div>

              <div className="flex flex-col gap-3 pt-2">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="isAdmin"
                    checked={formData.is_admin}
                    onChange={(e) => setFormData({...formData, is_admin: e.target.checked})}
                    className="w-4 h-4 text-primary-600 bg-neutral-100 border-neutral-300 rounded focus:ring-primary-500 focus:ring-2"
                  />
                  <label htmlFor="isAdmin" className="text-sm font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                    Nadaj uprawnienia Administratora <Shield size={14} className="text-red-500" />
                  </label>
                </div>

                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="isChatEnabled"
                    checked={formData.is_chat_enabled}
                    onChange={(e) => setFormData({...formData, is_chat_enabled: e.target.checked})}
                    className="w-4 h-4 text-primary-600 bg-neutral-100 border-neutral-300 rounded focus:ring-primary-500 focus:ring-2"
                  />
                  <label htmlFor="isChatEnabled" className="text-sm font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                    Pokazuj tego użytkownika na czacie (Chat)
                  </label>
                </div>

                {isSuperAdmin && (
                  <div className="mt-1 p-3.5 rounded-xl bg-primary-50/70 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800/70 flex items-start gap-3">
                    <input
                      type="checkbox"
                      id="isExecutive"
                      disabled={Number(formData.id) === 1}
                      checked={Number(formData.id) === 1 ? true : Boolean(formData.is_executive)}
                      onChange={(e) => setFormData({ ...formData, is_executive: e.target.checked })}
                      className="mt-0.5 w-4 h-4 text-primary-600 bg-white border-primary-300 rounded focus:ring-primary-500 focus:ring-2 disabled:opacity-60"
                    />
                    <label htmlFor="isExecutive" className="text-xs sm:text-sm text-neutral-800 dark:text-neutral-200">
                      <span className="font-semibold flex items-center gap-1.5">
                        Dostęp do Panelu Zarządu (/zarzad)
                        <BarChart3 size={14} className="text-primary-600 dark:text-primary-400" />
                      </span>
                      <span className="block text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                        {Number(formData.id) === 1
                          ? 'Główny Administrator (ID 1) posiada stały dostęp. Ta opcja jest ukryta przed wszystkimi innymi administratorami.'
                          : 'Uprawnia do osobnego logowania pod adresem /zarzad/login. To ustawienie widzi wyłącznie Administrator ID 1.'}
                      </span>
                    </label>
                  </div>
                )}
              </div>

              {!formData.is_admin && (() => {
                const activeSys = SYSTEMS_META.find((s) => s.id === permSystemTab) || SYSTEMS_META[0];
                const sysEnabled = formData.permissions?._systems?.[activeSys.id] !== false;
                const sysPages = formData.permissions?._pages?.[activeSys.id] || {};

                return (
                  <div className="pt-4 border-t border-neutral-200 dark:border-neutral-700 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                          Dostęp do systemów, role i widoczność stron
                        </h3>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          Wybierz system, określ dostęp, rolę oraz konkretne strony widoczne dla użytkownika.
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleSelectAllPermissions}
                          className="text-xs px-2.5 py-1 bg-primary-50 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400 hover:bg-primary-100 dark:hover:bg-primary-900/50 rounded font-medium transition-colors"
                        >
                          Zaznacz wszystko
                        </button>
                        <button
                          type="button"
                          onClick={handleReadOnlyPermissions}
                          className="text-xs px-2.5 py-1 bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded font-medium transition-colors"
                        >
                          Tylko odczyt
                        </button>
                        <button
                          type="button"
                          onClick={handleClearPermissions}
                          className="text-xs px-2.5 py-1 bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded font-medium transition-colors"
                        >
                          Wyczyść
                        </button>
                      </div>
                    </div>

                    {/* Zakładki systemów */}
                    <div className="flex flex-wrap gap-2">
                      {SYSTEMS_META.map((sys) => {
                        const enabled = formData.permissions?._systems?.[sys.id] !== false;
                        const active = permSystemTab === sys.id;
                        return (
                          <button
                            key={sys.id}
                            type="button"
                            onClick={() => setPermSystemTab(sys.id)}
                            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                              active
                                ? 'bg-primary-50 dark:bg-primary-900/30 border-primary-500 text-primary-700 dark:text-primary-300'
                                : 'bg-neutral-50 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                            }`}
                          >
                            <span>{sys.icon}</span>
                            <span>{sys.name}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] ${
                                enabled
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                                  : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                              }`}
                            >
                              {enabled ? 'ON' : 'OFF'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Ustawienia wybranego systemu */}
                    <div className="p-4 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <label className="flex items-center gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={sysEnabled}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setFormData((prev) => ({
                                ...prev,
                                ...(activeSys.id === 'warranty' && !checked ? { warranty_role: 'brak_dostepu' } : {}),
                                ...(activeSys.id === 'warranty' && checked && prev.warranty_role === 'brak_dostepu' ? { warranty_role: 'serwisant' } : {}),
                                ...(activeSys.id === 'baza' && !checked ? { baza_role: 'brak_dostepu' } : {}),
                                ...(activeSys.id === 'baza' && checked && prev.baza_role === 'brak_dostepu' ? { baza_role: 'podglad' } : {}),
                                permissions: {
                                  ...prev.permissions,
                                  _systems: {
                                    ...(prev.permissions?._systems || {}),
                                    [activeSys.id]: checked,
                                  },
                                },
                              }));
                            }}
                            className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500"
                          />
                          <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                            Dostęp do systemu {activeSys.name}
                          </span>
                        </label>

                        {activeSys.id === 'rcp' && (
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Rola w RCP:</span>
                            <select
                              value={formData.rcp_role || 'user'}
                              onChange={(e) => setFormData((prev) => ({ ...prev, rcp_role: e.target.value }))}
                              className="px-2.5 py-1.5 text-xs bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 rounded-lg dark:text-white"
                            >
                              {RCP_ROLES.map((r) => (
                                <option key={r.id} value={r.id}>{r.label}</option>
                              ))}
                            </select>
                          </div>
                        )}

                        {activeSys.id === 'warranty' && (
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Rola w Gwarancjach:</span>
                            <select
                              value={formData.warranty_role || 'brak_dostepu'}
                              onChange={(e) => {
                                const newRole = e.target.value;
                                setFormData((prev) => ({
                                  ...prev,
                                  warranty_role: newRole,
                                  permissions: {
                                    ...prev.permissions,
                                    _systems: {
                                      ...(prev.permissions?._systems || {}),
                                      warranty: newRole !== 'brak_dostepu',
                                    },
                                  },
                                }));
                              }}
                              className="px-2.5 py-1.5 text-xs bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 rounded-lg dark:text-white"
                            >
                              {WARRANTY_ROLES.map((r) => (
                                <option key={r.id} value={r.id}>{r.label}</option>
                              ))}
                            </select>
                          </div>
                        )}

                        {activeSys.id === 'baza' && (
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Rola w ETA Baza:</span>
                            <select
                              value={formData.baza_role || 'brak_dostepu'}
                              onChange={(e) => {
                                const newRole = e.target.value;
                                setFormData((prev) => ({
                                  ...prev,
                                  baza_role: newRole,
                                  permissions: {
                                    ...prev.permissions,
                                    _systems: {
                                      ...(prev.permissions?._systems || {}),
                                      baza: newRole !== 'brak_dostepu',
                                    },
                                  },
                                }));
                              }}
                              className="px-2.5 py-1.5 text-xs bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 rounded-lg dark:text-white"
                            >
                              {BAZA_ROLES.map((r) => (
                                <option key={r.id} value={r.id}>{r.label}</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>

                      {sysEnabled ? (
                        <div className="bg-white dark:bg-neutral-800 rounded-lg border border-neutral-200 dark:border-neutral-700 overflow-hidden">
                          <table className="w-full text-sm text-left">
                            <thead className="bg-neutral-100 dark:bg-neutral-700/60 text-neutral-600 dark:text-neutral-300 text-xs uppercase">
                              <tr>
                                <th className="px-4 py-2 font-medium">Strona / Moduł</th>
                                <th className="px-4 py-2 font-medium text-center">Widoczna strona (Odczyt)</th>
                                <th className="px-4 py-2 font-medium text-center">Edycja / Zapis (Write)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                              {activeSys.pages.map((page) => {
                                const isVisible = !!sysPages[page.id];
                                const canWrite = page.resource ? !!formData.permissions?.[page.resource]?.write : false;
                                return (
                                  <tr key={page.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/30">
                                    <td className="px-4 py-2">
                                      <div className="font-medium text-neutral-800 dark:text-neutral-200">{page.name}</div>
                                      {page.path && <div className="text-[11px] text-neutral-400">{page.path}</div>}
                                    </td>
                                    <td className="px-4 py-2 text-center">
                                      <input
                                        type="checkbox"
                                        checked={isVisible}
                                        onChange={(e) => {
                                          const isChecked = e.target.checked;
                                          setFormData((prev) => {
                                            const nextPerms = { ...prev.permissions };
                                            const nextPages = { ...(nextPerms._pages?.[activeSys.id] || {}), [page.id]: isChecked };
                                            if (page.resource) {
                                              nextPerms[page.resource] = {
                                                ...(nextPerms[page.resource] || {}),
                                                read: isChecked,
                                                write: isChecked ? (nextPerms[page.resource]?.write || false) : false,
                                              };
                                            }
                                            return {
                                              ...prev,
                                              permissions: {
                                                ...nextPerms,
                                                _pages: {
                                                  ...(nextPerms._pages || {}),
                                                  [activeSys.id]: nextPages,
                                                },
                                              },
                                            };
                                          });
                                        }}
                                        className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500"
                                      />
                                    </td>
                                    <td className="px-4 py-2 text-center">
                                      {page.hasWrite && page.resource ? (
                                        <input
                                          type="checkbox"
                                          checked={canWrite}
                                          onChange={(e) => {
                                            const isChecked = e.target.checked;
                                            setFormData((prev) => {
                                              const nextPerms = { ...prev.permissions };
                                              const nextPages = { ...(nextPerms._pages?.[activeSys.id] || {}) };
                                              if (isChecked) nextPages[page.id] = true;
                                              nextPerms[page.resource] = {
                                                ...(nextPerms[page.resource] || {}),
                                                write: isChecked,
                                                read: isChecked ? true : (nextPerms[page.resource]?.read || false),
                                              };
                                              return {
                                                ...prev,
                                                permissions: {
                                                  ...nextPerms,
                                                  _pages: {
                                                    ...(nextPerms._pages || {}),
                                                    [activeSys.id]: nextPages,
                                                  },
                                                },
                                              };
                                            });
                                          }}
                                          className="w-4 h-4 text-primary-600 bg-white border-neutral-300 rounded focus:ring-primary-500"
                                        />
                                      ) : (
                                        <span className="text-xs text-neutral-400">—</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                          Dostęp do systemu <strong>{activeSys.name}</strong> jest wyłączony dla tego użytkownika.
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="pt-4 flex justify-end gap-3 border-t border-neutral-200 dark:border-neutral-700 mt-6">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors"
                >
                  Anuluj
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg transition-colors shadow-sm"
                >
                  {modalMode === 'add' ? 'Zapisz i Utwórz' : 'Zapisz Zmiany'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};

export default AdminPage;
