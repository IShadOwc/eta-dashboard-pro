import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  Mail, Search, RefreshCw, Plus, Settings, Paperclip, Send, StickyNote,
  Building2, UserPlus, Cpu, ShoppingCart, Link2, Users, FileText, Download,
  Eye, X, CheckCircle2, AlertTriangle, Clock, PanelRightClose, PanelRightOpen,
  PanelLeftClose, PanelLeftOpen, ExternalLink, Trash2, Inbox, Filter, Sparkles,
  ChevronDown, ChevronLeft, Info, Reply
} from 'lucide-react';
import API_URL from '../config';
import useAuthStore from '../store/authStore';
import {
  NewInquiryModal,
  CreateOrderFromInquiryModal,
  LinkExistingOrderModal,
  InquirySettingsModal,
  AttachmentPreviewModal,
  formatBytes,
  buildAttachmentUrl,
  isPreviewableMime
} from '../components/inquiries/InquiryModals';

const getAuthHeaders = () => {
  const token = localStorage.getItem('token');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const STATUS_BADGES = {
  nowe: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  wycena: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  oferta_wyslana: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
  negocjacje: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
  zamowienie: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  odrzucone: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
  nie_dotyczy: 'bg-neutral-200 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300'
};

const STATUS_LABELS = {
  nowe: 'Nowe',
  wycena: 'Wycena',
  oferta_wyslana: 'Oferta wysłana',
  negocjacje: 'Negocjacje',
  zamowienie: 'Zamówienie',
  odrzucone: 'Odrzucone',
  nie_dotyczy: 'Nie dotyczy'
};

const DEFAULT_STATUSES = [
  { id: 'nowe', label: 'Nowe zapytanie' },
  { id: 'wycena', label: 'Wycena w toku' },
  { id: 'oferta_wyslana', label: 'Oferta wysłana' },
  { id: 'negocjacje', label: 'Negocjacje' },
  { id: 'zamowienie', label: 'Zamówienie' },
  { id: 'odrzucone', label: 'Odrzucone' },
  { id: 'nie_dotyczy', label: 'Nie dotyczy / Spam' }
];

const DEFAULT_ROLES = [
  { id: 'opiekun', label: 'Opiekun sprawy' },
  { id: 'handlowiec', label: 'Handlowiec' },
  { id: 'technik', label: 'Technik' },
  { id: 'monter', label: 'Monter' },
  { id: 'obserwator', label: 'Obserwator' }
];

const PRIORITY_BADGES = {
  pilny: { label: 'Pilny', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300 border border-rose-300 dark:border-rose-700', dot: 'bg-rose-500' },
  wysoki: { label: 'Wysoki', cls: 'bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300 border border-orange-300 dark:border-orange-700', dot: 'bg-orange-500' },
  normalny: { label: 'Normalny', cls: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400', dot: 'bg-neutral-400' },
  niski: { label: 'Niski', cls: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400', dot: 'bg-slate-400' }
};

const TAG_COLORS = {
  blue: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800',
  purple: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-900/30 dark:text-purple-300 dark:border-purple-800',
  amber: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800',
  rose: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-800',
  slate: 'bg-neutral-100 text-neutral-700 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700'
};

const formatDateShort = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const formatDateTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleString('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const InquiriesPage = () => {
  const { user, socket } = useAuthStore();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isAdmin = Boolean(user?.is_admin || user?.username === 'admin');
  const isAllowedTester = Number(user?.id) === 1;

  const [meta, setMeta] = useState(null);
  const [threads, setThreads] = useState([]);
  const [statusCounts, setStatusCounts] = useState({});
  const [loadingList, setLoadingList] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [runningDryTest, setRunningDryTest] = useState(false);

  // Filtry listy
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [deviceFilter, setDeviceFilter] = useState('all');
  const [mineOnly, setMineOnly] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);

  // Responsywny layout (laptop vs duży monitor)
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1600,
    height: typeof window !== 'undefined' ? window.innerHeight : 900
  }));
  const isWideDesktop = viewport.width >= 1536;
  const isCompactScreen = viewport.width < 1536 || viewport.height < 860;
  const isNarrowScreen = viewport.width < 1024;

  // Wybrany wątek
  const [selectedId, setSelectedId] = useState(() => {
    const q = searchParams.get('thread');
    return q ? Number(q) : null;
  });
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [showContextPanel, setShowContextPanel] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1536 : true
  );
  const [showListPanel, setShowListPanel] = useState(true);
  const [showExtraFilters, setShowExtraFilters] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1536 : true
  );

  // Kompozytor odpowiedzi / notatki
  const [composerOpen, setComposerOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1536 && window.innerHeight >= 860 : true
  );
  const [showReplyModeInfo, setShowReplyModeInfo] = useState(false);
  const [composerMode, setComposerMode] = useState('reply'); // reply | internal_note
  const [replyText, setReplyText] = useState('');
  const [replyToEmail, setReplyToEmail] = useState('');
  const [replyCc, setReplyCc] = useState('');
  const [replyAsMode, setReplyAsMode] = useState('user_signature');
  const [replyFiles, setReplyFiles] = useState([]);
  const [sendingReply, setSendingReply] = useState(false);
  const replyTextareaRef = useRef(null);

  useEffect(() => {
    const onResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const openComposer = (mode) => {
    setComposerMode(mode);
    setComposerOpen(true);
    setTimeout(() => replyTextareaRef.current?.focus(), 60);
  };

  // Szybkie formularze w panelu bocznym
  const [addingTag, setAddingTag] = useState(false);
  const [customTagInput, setCustomTagInput] = useState('');
  const [assignUserId, setAssignUserId] = useState('');
  const [assignRole, setAssignRole] = useState('opiekun');
  const [showApproveClientForm, setShowApproveClientForm] = useState(false);
  const [tempClientName, setTempClientName] = useState('');
  const [tempClientEmail, setTempClientEmail] = useState('');
  const [tempClientCity, setTempClientCity] = useState('');

  // Modale
  const [showNewModal, setShowNewModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showCreateOrderModal, setShowCreateOrderModal] = useState(false);
  const [showLinkOrderModal, setShowLinkOrderModal] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState(null);

  const messagesEndRef = useRef(null);

  const fetchMeta = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API_URL}/inquiries/meta`, { headers: getAuthHeaders() });
      setMeta(data);
    } catch (err) {
      if (err.response?.status === 403) {
        toast.error('Brak dostępu do modułu Zapytania ofertowe.');
      }
    }
  }, []);

  const fetchThreads = useCallback(async () => {
    setLoadingList(true);
    try {
      const params = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      if (statusFilter === 'nie_dotyczy') params.includeSpam = 'true';
      if (deviceFilter !== 'all') params.device = deviceFilter;
      if (mineOnly) params.mine = 'true';
      if (unreadOnly) params.unreadOnly = 'true';
      if (search.trim()) params.search = search.trim();

      const { data } = await axios.get(`${API_URL}/inquiries`, {
        headers: getAuthHeaders(),
        params
      });
      setThreads(data.threads || []);
      setStatusCounts(data.statusCounts || {});
    } catch (err) {
      if (err.response?.status !== 403) {
        toast.error('Błąd pobierania listy zapytań.');
      }
    } finally {
      setLoadingList(false);
    }
  }, [statusFilter, deviceFilter, mineOnly, unreadOnly, search]);

  const fetchDetail = useCallback(async (id, { silent = false } = {}) => {
    if (!id) {
      setDetail(null);
      return;
    }
    if (!silent) setLoadingDetail(true);
    try {
      const { data } = await axios.get(`${API_URL}/inquiries/${id}`, {
        headers: getAuthHeaders()
      });
      setDetail(data);
      setReplyToEmail(data.thread?.sender_email || '');
      // Wyzeruj licznik nieprzeczytanych na liście po otwarciu
      setThreads((prev) => prev.map((t) => (t.id === id ? { ...t, unread_count: 0 } : t)));
    } catch {
      toast.error('Nie udało się załadować szczegółów wątku.');
    } finally {
      if (!silent) setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    fetchMeta();
  }, [fetchMeta]);

  // Automatyczne odświeżanie listy co 25s (bez konieczności klikania Synchronizuj)
  useEffect(() => {
    const interval = setInterval(() => {
      if (!document.hidden && navigator.onLine !== false) {
        fetchThreads();
        if (selectedId) fetchDetail(selectedId, { silent: true });
      }
    }, 25000);
    return () => clearInterval(interval);
  }, [fetchThreads, fetchDetail, selectedId]);

  useEffect(() => {
    const t = setTimeout(fetchThreads, 180);
    return () => clearTimeout(t);
  }, [fetchThreads]);

  useEffect(() => {
    if (selectedId) {
      fetchDetail(selectedId);
      setSearchParams({ thread: String(selectedId) }, { replace: true });
    }
  }, [selectedId, fetchDetail, setSearchParams]);

  // Real-time odświeżanie przez Socket.IO
  useEffect(() => {
    if (!socket) return;
    const onUpdated = (payload) => {
      fetchThreads();
      if (selectedId && (!payload?.threadId || Number(payload.threadId) === Number(selectedId))) {
        fetchDetail(selectedId, { silent: true });
      }
    };
    socket.on('inquiry_updated', onUpdated);
    return () => socket.off('inquiry_updated', onUpdated);
  }, [socket, fetchThreads, fetchDetail, selectedId]);

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      const { data } = await axios.post(`${API_URL}/inquiries/sync`, {}, { headers: getAuthHeaders() });
      if (data.configured === false) {
        toast('Skrzynka ofertowa nie jest jeszcze skonfigurowana.', { icon: '⚙️' });
      } else if (data.success) {
        toast.success(
          data.importedCount > 0
            ? `Pobrano ${data.importedCount} nowych wiadomości!`
            : 'Skrzynka jest aktualna (brak nowych maili).'
        );
        fetchThreads();
        if (selectedId) fetchDetail(selectedId, { silent: true });
      } else if (data.error) {
        toast.error(`Błąd synchronizacji: ${data.error}`);
      }
      fetchMeta();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd synchronizacji.');
    } finally {
      setSyncing(false);
    }
  };

  const handleRunDryTest = async () => {
    setRunningDryTest(true);
    try {
      const { data } = await axios.post(`${API_URL}/inquiries/dry-test`, {}, { headers: getAuthHeaders() });
      toast.success(`Utworzono dry-test ${data.ticket_number} (zaszyfrowany PDF + EZP-1 & EDFR-10)`);
      await fetchThreads();
      setSelectedId(data.id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd uruchamiania dry-testu.');
    } finally {
      setRunningDryTest(false);
    }
  };

  const handleClearDryTests = async () => {
    if (!window.confirm('Usunąć wszystkie wątki utworzone przez Dry-test (wraz z ich plikami)?')) return;
    try {
      const { data } = await axios.delete(`${API_URL}/inquiries/dry-test`, { headers: getAuthHeaders() });
      toast.success(`Usunięto ${data.removed || 0} wątków testowych.`);
      setSelectedId(null);
      setDetail(null);
      fetchThreads();
    } catch {
      toast.error('Nie udało się usunąć wątków testowych.');
    }
  };

  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!selectedId) return;
    if (!replyText.trim() && replyFiles.length === 0) {
      return toast.error('Wpisz treść lub dołącz plik.');
    }

    setSendingReply(true);
    try {
      const fd = new FormData();
      fd.append('mode', composerMode);
      fd.append('body_text', replyText);
      if (composerMode === 'reply') {
        fd.append('to_email', replyToEmail);
        fd.append('cc_emails', replyCc);
        fd.append('reply_as_mode', replyAsMode);
      }
      replyFiles.forEach((f) => fd.append('attachments', f));

      const { data } = await axios.post(`${API_URL}/inquiries/${selectedId}/reply`, fd, {
        headers: { ...getAuthHeaders(), 'Content-Type': 'multipart/form-data' }
      });

      setReplyText('');
      setReplyFiles([]);
      if (isCompactScreen) {
        setComposerOpen(false);
      }
      if (composerMode === 'internal_note') {
        toast.success('Dodano notatkę wewnętrzną.');
      } else if (data.delivery_status === 'sent') {
        toast.success('Wysłano odpowiedź e-mail.');
      } else if (data.delivery_status === 'failed') {
        toast.error(`Zapisano w wątku, ale wysyłka Exchange nie powiodła się: ${data.delivery_error}`);
      } else {
        toast('Zapisano odpowiedź lokalnie (skrzynka Exchange czeka na podłączenie).', { icon: 'ℹ️' });
      }

      await fetchDetail(selectedId, { silent: true });
      fetchThreads();
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Nie udało się wysłać wiadomości.');
    } finally {
      setSendingReply(false);
    }
  };

  const updateThreadField = async (patch) => {
    if (!selectedId) return;
    try {
      await axios.patch(`${API_URL}/inquiries/${selectedId}`, patch, { headers: getAuthHeaders() });
      await fetchDetail(selectedId, { silent: true });
      fetchThreads();
    } catch {
      toast.error('Nie udało się zaktualizować wątku.');
    }
  };

  const handleAddTag = async (code) => {
    const clean = String(code || '').trim();
    if (!clean || !selectedId) return;
    const catEntry = meta?.deviceCatalog?.find((d) => d.device_code.toLowerCase() === clean.toLowerCase());
    try {
      await axios.post(
        `${API_URL}/inquiries/${selectedId}/tags`,
        { device_code: catEntry?.device_code || clean, color: catEntry?.color || 'blue' },
        { headers: getAuthHeaders() }
      );
      setCustomTagInput('');
      setAddingTag(false);
      fetchDetail(selectedId, { silent: true });
      fetchThreads();
    } catch {
      toast.error('Błąd dodawania tagu.');
    }
  };

  const handleRemoveTag = async (tagId) => {
    try {
      await axios.delete(`${API_URL}/inquiries/${selectedId}/tags/${tagId}`, { headers: getAuthHeaders() });
      fetchDetail(selectedId, { silent: true });
      fetchThreads();
    } catch {
      toast.error('Błąd usuwania tagu.');
    }
  };

  const handleAssignParticipant = async () => {
    if (!assignUserId || !selectedId) return;
    try {
      await axios.post(
        `${API_URL}/inquiries/${selectedId}/participants`,
        { user_id: Number(assignUserId), role: assignRole },
        { headers: getAuthHeaders() }
      );
      setAssignUserId('');
      toast.success('Przypisano osobę do sprawy.');
      fetchDetail(selectedId, { silent: true });
      fetchThreads();
    } catch {
      toast.error('Nie udało się przypisać użytkownika.');
    }
  };

  const handleRemoveParticipant = async (participantId) => {
    try {
      await axios.delete(`${API_URL}/inquiries/${selectedId}/participants/${participantId}`, {
        headers: getAuthHeaders()
      });
      fetchDetail(selectedId, { silent: true });
      fetchThreads();
    } catch {
      toast.error('Błąd usuwania uczestnika.');
    }
  };

  const handleUnlinkOrder = async (orderId) => {
    try {
      await axios.delete(`${API_URL}/inquiries/${selectedId}/orders/${orderId}`, {
        headers: getAuthHeaders()
      });
      toast.success('Odpięto zamówienie.');
      fetchDetail(selectedId, { silent: true });
      fetchThreads();
    } catch {
      toast.error('Błąd odpinania zamówienia.');
    }
  };

  const handleQuickCreateClient = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (!selectedId) return;
    try {
      const { data } = await axios.post(
        `${API_URL}/inquiries/${selectedId}/create-client`,
        {
          name: tempClientName.trim() || activeThread?.sender_name || activeThread?.sender_email,
          company_name: tempClientName.trim() || activeThread?.sender_name || activeThread?.sender_email,
          email: tempClientEmail.trim() || activeThread?.sender_email,
          city: tempClientCity.trim() || null
        },
        { headers: getAuthHeaders() }
      );
      toast.success(`Zatwierdzono i dodano klienta "${data.client.name}" do bazy.`);
      setShowApproveClientForm(false);
      fetchMeta();
      fetchDetail(selectedId, { silent: true });
      fetchThreads();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd tworzenia klienta.');
    }
  };

  const handleOpenInOutlook = () => {
    if (!activeThread) return;
    const to = encodeURIComponent(replyToEmail || activeThread.sender_email || '');
    const subj = encodeURIComponent(
      activeThread.subject?.startsWith('Re:') ? activeThread.subject : `Re: ${activeThread.subject || ''}`
    );
    const body = encodeURIComponent(replyText || '');
    const params = [`subject=${subj}`, `body=${body}`];
    if (replyCc && replyCc.trim()) {
      params.push(`cc=${encodeURIComponent(replyCc.trim())}`);
    }
    const mailtoUrl = `mailto:${to}?${params.join('&')}`;
    const link = document.createElement('a');
    link.href = mailtoUrl;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (replyFiles.length > 0) {
      toast('Uwaga: protokół mailto nie przekazuje automatycznie załączników — przeciągnij pliki ręcznie w oknie aplikacji Outlook.', { icon: '📎', duration: 6000 });
    }
  };

  const activeThread = detail?.thread;
  const mailboxConfigured = Boolean(meta?.mailbox?.configured);
  const topDevices = (meta?.deviceCatalog || []).slice(0, 6);
  const hasDryTests = threads.some((t) => t.mailbox_address === 'dry-test@local');
  const activeExtraFiltersCount =
    (mineOnly ? 1 : 0) + (unreadOnly ? 1 : 0) + (deviceFilter !== 'all' ? 1 : 0);
  const hasDraft = Boolean(replyText.trim() || replyFiles.length > 0);
  const isListVisible = isNarrowScreen ? !selectedId : showListPanel || !selectedId;
  const isThreadVisible = !isNarrowScreen || Boolean(selectedId);

  if (user && !isAllowedTester) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-8">
        <AlertTriangle size={36} className="text-amber-500 mb-3" />
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">
          Moduł Zapytania ofertowe jest obecnie w trybie testowym
        </h2>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1 max-w-md">
          Dostęp do tego widoku jest tymczasowo ograniczony.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100dvh-5.75rem)] -my-4 -mx-3 sm:-mx-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-xs overflow-hidden">
      {/* Górny pasek narzędzi */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 xl:px-4 py-2 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-neutral-900/90 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-primary-600 text-white flex items-center justify-center shadow-xs">
              <Mail size={16} />
            </div>
            <div>
              <h1 className="text-sm font-bold text-neutral-900 dark:text-white leading-tight">
                Zapytania ofertowe
              </h1>
              <div className="flex items-center gap-1.5 text-[11px]">
                {mailboxConfigured ? (
                  <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    {meta?.mailbox?.address}
                  </span>
                ) : (
                  <span className="text-amber-600 dark:text-amber-400 flex items-center gap-1">
                    <AlertTriangle size={11} />
                    Skrzynka Exchange niepodłączona (tryb lokalny / testowy)
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleRunDryTest}
            disabled={runningDryTest}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/30 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-200 flex items-center gap-1.5 transition-colors"
            title="Symuluj przychodzący mail z zaszyfrowanym załącznikiem PDF i urządzeniami EZP-1 + EDFR-10"
          >
            <Sparkles size={13} className={runningDryTest ? 'animate-spin' : ''} />
            <span>Dry-test</span>
          </button>

          {hasDryTests && (
            <button
              onClick={handleClearDryTests}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 flex items-center gap-1 transition-colors"
              title="Usuń wszystkie wątki utworzone przez Dry-test"
            >
              <Trash2 size={13} />
              <span className="hidden md:inline">Wyczyść testy</span>
            </button>
          )}

          <button
            onClick={handleManualSync}
            disabled={syncing}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 flex items-center gap-1.5 transition-colors"
            title="Sprawdź nowe wiadomości ze skrzynki Exchange"
          >
            <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">Synchronizuj</span>
          </button>

          <button
            onClick={() => setShowNewModal(true)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-primary-600 hover:bg-primary-700 text-white flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Plus size={14} />
            <span>Nowy wątek</span>
          </button>

          {isAdmin && (
            <button
              onClick={() => setShowSettingsModal(true)}
              className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300"
              title="Konfiguracja skrzynki Exchange i reguł urządzeń"
            >
              <Settings size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Główny układ responsywny (3 kolumny na dużym monitorze, uproszczony widok na laptopie) */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {/* KOLUMNA 1: Lista wątków */}
        {isListVisible && (
        <div className="w-full lg:w-72 xl:w-80 2xl:w-96 shrink-0 border-r border-neutral-200 dark:border-neutral-800 flex flex-col bg-neutral-50/40 dark:bg-neutral-900/50">
          {/* Wyszukiwarka i filtry */}
          <div className="p-2.5 2xl:p-3 space-y-2 border-b border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Szukaj po numerze, kliencie, temacie..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 focus:outline-none focus:ring-2 focus:ring-primary-500/30"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowExtraFilters((v) => !v)}
                className={`px-2 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 shrink-0 transition-colors ${
                  showExtraFilters || activeExtraFiltersCount > 0
                    ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                    : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:border-primary-400'
                }`}
                title="Pokaż / ukryj dodatkowe filtry (Moje, Nieprzeczytane, Urządzenia)"
              >
                <Filter size={13} />
                {activeExtraFiltersCount > 0 && (
                  <span className="px-1 min-w-[16px] h-4 rounded-full bg-primary-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {activeExtraFiltersCount}
                  </span>
                )}
              </button>
            </div>

            {/* Pigułki statusów */}
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
              {[
                { id: 'all', label: 'Wszystkie' },
                { id: 'nowe', label: `Nowe${statusCounts.nowe ? ` (${statusCounts.nowe})` : ''}` },
                { id: 'wycena', label: 'Wycena' },
                { id: 'oferta_wyslana', label: 'Oferty' },
                { id: 'zamowienie', label: 'Zamówienia' },
                { id: 'nie_dotyczy', label: 'Spam' }
              ].map((st) => (
                <button
                  key={st.id}
                  onClick={() => setStatusFilter(st.id)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                    statusFilter === st.id
                      ? 'bg-primary-600 text-white'
                      : 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 hover:border-primary-400'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            {/* Filtry urządzeń i Moje/Nieprzeczytane (zwijane na mniejszych ekranach) */}
            {showExtraFilters ? (
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                <button
                  onClick={() => setMineOnly((v) => !v)}
                  className={`px-2 py-0.5 rounded-full text-[11px] border transition-colors ${
                    mineOnly
                      ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 border-transparent font-medium'
                      : 'bg-white dark:bg-neutral-800 text-neutral-500 border-neutral-200 dark:border-neutral-700'
                  }`}
                >
                  Moje
                </button>
                <button
                  onClick={() => setUnreadOnly((v) => !v)}
                  className={`px-2 py-0.5 rounded-full text-[11px] border transition-colors ${
                    unreadOnly
                      ? 'bg-blue-600 text-white border-transparent font-medium'
                      : 'bg-white dark:bg-neutral-800 text-neutral-500 border-neutral-200 dark:border-neutral-700'
                  }`}
                >
                  Nieprzecz.
                </button>
                {topDevices.map((d) => (
                  <button
                    key={d.device_code}
                    onClick={() => setDeviceFilter((cur) => (cur === d.device_code ? 'all' : d.device_code))}
                    className={`px-2 py-0.5 rounded-full text-[11px] border transition-colors ${
                      deviceFilter === d.device_code
                        ? 'bg-primary-600 text-white border-primary-600 font-medium'
                        : 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:border-primary-400'
                    }`}
                  >
                    {d.device_code}
                  </button>
                ))}
              </div>
            ) : activeExtraFiltersCount > 0 ? (
              <div className="flex flex-wrap items-center gap-1">
                {mineOnly && (
                  <button
                    onClick={() => setMineOnly(false)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-neutral-900 dark:bg-white text-white dark:text-neutral-900"
                  >
                    Moje <X size={10} />
                  </button>
                )}
                {unreadOnly && (
                  <button
                    onClick={() => setUnreadOnly(false)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-600 text-white"
                  >
                    Nieprzecz. <X size={10} />
                  </button>
                )}
                {deviceFilter !== 'all' && (
                  <button
                    onClick={() => setDeviceFilter('all')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-primary-600 text-white"
                  >
                    {deviceFilter} <X size={10} />
                  </button>
                )}
              </div>
            ) : null}
          </div>

          {/* Scrollowalna lista wątków */}
          <div className="flex-1 overflow-y-auto divide-y divide-neutral-200/70 dark:divide-neutral-800">
            {loadingList ? (
              <div className="p-8 text-center text-xs text-neutral-400">Ładowanie zapytań...</div>
            ) : threads.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <Inbox size={28} className="mx-auto text-neutral-300 dark:text-neutral-600" />
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Brak wątków spełniających kryteria.
                </p>
                <button
                  onClick={() => setShowNewModal(true)}
                  className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline"
                >
                  + Dodaj pierwsze zapytanie
                </button>
              </div>
            ) : (
              threads.map((t) => {
                const isSelected = Number(selectedId) === Number(t.id);
                const isUnread = Number(t.unread_count || 0) > 0;
                return (
                  <button
                    key={t.id}
                    onClick={() => setSelectedId(t.id)}
                    className={`w-full text-left p-3 transition-colors relative ${
                      isSelected
                        ? 'bg-primary-50/90 dark:bg-primary-900/25 border-l-3 border-l-primary-600'
                        : 'hover:bg-white dark:hover:bg-neutral-800/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        {isUnread && <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />}
                        <span className="text-[11px] font-mono font-semibold text-neutral-500 dark:text-neutral-400">
                          {t.ticket_number}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${STATUS_BADGES[t.status] || STATUS_BADGES.nowe}`}>
                          {STATUS_LABELS[t.status] || t.status}
                        </span>
                        {t.priority && t.priority !== 'normalny' && (
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold flex items-center gap-1 ${PRIORITY_BADGES[t.priority]?.cls || ''}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${PRIORITY_BADGES[t.priority]?.dot || 'bg-neutral-400'}`} />
                            {PRIORITY_BADGES[t.priority]?.label || t.priority}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-neutral-400 shrink-0">
                        {formatDateShort(t.last_message_at || t.created_at)}
                      </span>
                    </div>

                    <div className={`text-xs truncate ${isUnread ? 'font-bold text-neutral-900 dark:text-white' : 'font-semibold text-neutral-800 dark:text-neutral-100'}`}>
                      {t.client?.company_name || t.client?.name || t.sender_name || t.sender_email || 'Nieznany nadawca'}
                    </div>
                    <div className={`text-xs truncate mt-0.5 ${isUnread ? 'font-semibold text-neutral-800 dark:text-neutral-200' : 'text-neutral-700 dark:text-neutral-300'}`}>
                      {t.subject}
                    </div>
                    {t.last_message_preview && (
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 line-clamp-1 mt-0.5">
                        {t.last_message_preview}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 mt-2">
                      <div className="flex flex-wrap gap-1 min-w-0">
                        {(t.device_tags || []).slice(0, 3).map((tag) => (
                          <span
                            key={tag.id}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${TAG_COLORS[tag.color] || TAG_COLORS.blue}`}
                          >
                            {tag.device_code}
                          </span>
                        ))}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-neutral-400 shrink-0">
                        {t.attachments_count > 0 && (
                          <span className="flex items-center gap-0.5" title="Liczba załączników">
                            <Paperclip size={10} /> {t.attachments_count}
                          </span>
                        )}
                        {(t.order_links || []).length > 0 && (
                          <span className="flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-medium" title="Powiązane zamówienia">
                            <ShoppingCart size={10} /> {t.order_links.length}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
        )}

        {/* KOLUMNA 2: Konwersacja i Kompozytor */}
        {isThreadVisible && (
        <div className="flex-1 flex flex-col min-w-0 bg-white dark:bg-neutral-900">
          {!selectedId ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <div className="w-14 h-14 rounded-2xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-neutral-400 mb-3">
                <Mail size={26} />
              </div>
              <h2 className="text-base font-semibold text-neutral-800 dark:text-neutral-200">
                Wybierz zapytanie z listy po lewej
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-sm mt-1">
                Zobaczysz tu całą historię korespondencji, załączniki z każdej wiadomości, wykryte urządzenia oraz powiązania z zamówieniami.
              </p>
            </div>
          ) : loadingDetail && !activeThread ? (
            <div className="flex-1 flex items-center justify-center text-sm text-neutral-400">
              Ładowanie konwersacji...
            </div>
          ) : activeThread ? (
            <>
              {/* Nagłówek wątku */}
              <div className="px-3.5 xl:px-5 py-2.5 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shrink-0 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    {isNarrowScreen ? (
                      <button
                        type="button"
                        onClick={() => setSelectedId(null)}
                        className="mt-0.5 px-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-medium text-neutral-600 dark:text-neutral-300 flex items-center gap-1 shrink-0"
                        title="Wróć do listy zapytań"
                      >
                        <ChevronLeft size={14} /> Lista
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowListPanel((v) => !v)}
                        className="mt-0.5 p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 shrink-0 transition-colors"
                        title={showListPanel ? 'Ukryj listę wątków (tryb pełnej szerokości)' : 'Pokaż listę wątków'}
                      >
                        {showListPanel ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
                      </button>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                        <span className="text-xs font-mono font-bold text-primary-600 dark:text-primary-400">
                          {activeThread.ticket_number}
                        </span>
                        <select
                          value={activeThread.status}
                          onChange={(e) => updateThreadField({ status: e.target.value })}
                          className={`text-xs font-medium px-2 py-0.5 rounded-md border-0 cursor-pointer ${STATUS_BADGES[activeThread.status] || STATUS_BADGES.nowe}`}
                        >
                          {(meta?.statuses?.length ? meta.statuses : DEFAULT_STATUSES).map((s) => (
                            <option key={s.id} value={s.id} className="bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white">
                              {s.label}
                            </option>
                          ))}
                        </select>
                        <select
                          value={activeThread.priority}
                          onChange={(e) => updateThreadField({ priority: e.target.value })}
                          className="text-xs px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border-0 cursor-pointer"
                        >
                          <option value="niski">Priorytet: Niski</option>
                          <option value="normalny">Priorytet: Normalny</option>
                          <option value="wysoki">Priorytet: Wysoki</option>
                          <option value="pilny">Priorytet: Pilny</option>
                        </select>
                      </div>
                      <h2
                        className="text-sm font-bold text-neutral-900 dark:text-white line-clamp-2 leading-snug mt-1"
                        title={activeThread.subject}
                      >
                        {activeThread.subject}
                      </h2>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowContextPanel((v) => !v)}
                    className={`relative px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 shrink-0 transition-colors ${
                      showContextPanel
                        ? 'border-primary-300 dark:border-primary-700 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                        : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200'
                    }`}
                    title={showContextPanel ? 'Ukryj panel szczegółów' : 'Pokaż szczegóły sprawy (klient, urządzenia, zamówienia, pliki)'}
                  >
                    {!showContextPanel && !activeThread.client && (
                      <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" title="Klient tymczasowy do zatwierdzenia" />
                    )}
                    {showContextPanel ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
                    <span className="hidden sm:inline">Szczegóły</span>
                  </button>
                </div>

                {/* Skrót kontekstu sprawy (widoczny gdy panel szczegółów jest zwinięty) */}
                {!showContextPanel && (
                  <div className="flex items-center gap-1.5 flex-wrap pt-1.5 border-t border-neutral-100 dark:border-neutral-800/80 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setShowContextPanel(true)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border transition-colors ${
                        activeThread.client
                          ? 'bg-neutral-50 dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:border-primary-400'
                          : 'bg-amber-50 dark:bg-amber-900/30 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                      }`}
                      title={activeThread.client ? 'Klient przypisany do sprawy' : 'Klient tymczasowy — kliknij, aby zatwierdzić lub powiązać'}
                    >
                      <Building2 size={11} />
                      <span className="font-medium max-w-[180px] truncate">
                        {activeThread.client
                          ? activeThread.client.company_name || activeThread.client.name
                          : `${activeThread.sender_name || activeThread.sender_email || 'Nadawca'} (tymczasowy)`}
                      </span>
                    </button>

                    {(activeThread.device_tags || []).slice(0, 4).map((tag) => (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => setShowContextPanel(true)}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${TAG_COLORS[tag.color] || TAG_COLORS.blue}`}
                      >
                        {tag.device_code}
                      </button>
                    ))}
                    {(activeThread.device_tags || []).length > 4 && (
                      <button
                        type="button"
                        onClick={() => setShowContextPanel(true)}
                        className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-neutral-100 dark:bg-neutral-800 text-neutral-500"
                      >
                        +{activeThread.device_tags.length - 4}
                      </button>
                    )}

                    {(activeThread.order_links?.length || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowContextPanel(true)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-medium"
                      >
                        <ShoppingCart size={10} /> Zamówienia: {activeThread.order_links.length}
                      </button>
                    )}

                    {(detail?.allAttachments?.length || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowContextPanel(true)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 font-medium"
                      >
                        <Paperclip size={10} /> Pliki: {detail.allAttachments.length}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Historia wiadomości */}
              <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 2xl:p-5 space-y-3 2xl:space-y-4 bg-neutral-50/50 dark:bg-neutral-950/30">
                {(activeThread.messages || []).map((msg) => {
                  const isNote = msg.direction === 'internal_note';
                  const isOutbound = msg.direction === 'outbound';
                  return (
                    <div
                      key={msg.id}
                      className={`rounded-2xl border p-3.5 sm:p-4 shadow-2xs transition-all ${
                        isNote
                          ? 'bg-amber-50/90 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70'
                          : isOutbound
                          ? 'bg-primary-50/40 dark:bg-primary-950/20 border-primary-200/70 dark:border-primary-900/60 xl:ml-4'
                          : 'bg-white dark:bg-neutral-800/90 border-neutral-200 dark:border-neutral-700 xl:mr-4'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                              isNote
                                ? 'bg-amber-200 text-amber-800 dark:bg-amber-900 dark:text-amber-200'
                                : isOutbound
                                ? 'bg-primary-600 text-white'
                                : 'bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200'
                            }`}
                          >
                            {isNote ? <StickyNote size={13} /> : (msg.from_name || msg.from_email || '?').charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-semibold text-neutral-900 dark:text-white">
                                {msg.from_name || msg.from_email || 'Nieznany'}
                              </span>
                              {isNote && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-200/80 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200">
                                  Notatka wewnętrzna (niewidoczna dla klienta)
                                </span>
                              )}
                              {isOutbound && msg.delivery_status === 'local_only' && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
                                  Zapis lokalny
                                </span>
                              )}
                              {isOutbound && msg.delivery_status === 'sent' && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 flex items-center gap-0.5">
                                  <CheckCircle2 size={10} /> Wysłano
                                </span>
                              )}
                              {isOutbound && msg.delivery_status === 'failed' && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] bg-rose-100 text-rose-700" title={msg.delivery_error}>
                                  Błąd wysyłki
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                              {msg.from_email}
                              {!isNote && msg.to_emails?.length > 0 && ` → ${msg.to_emails.join(', ')}`}
                            </div>
                          </div>
                        </div>
                        <span className="text-[11px] text-neutral-400 shrink-0 flex items-center gap-1">
                          <Clock size={11} /> {formatDateTime(msg.sent_at)}
                        </span>
                      </div>

                      <div className="text-sm text-neutral-800 dark:text-neutral-100 whitespace-pre-wrap leading-relaxed break-words">
                        {msg.body_text || '(Brak treści tekstowej)'}
                      </div>

                      {/* Załączniki wiadomości */}
                      {msg.attachments?.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-neutral-200/70 dark:border-neutral-700/70 flex flex-wrap gap-2">
                          {msg.attachments.map((att) => (
                            <div
                              key={att.id}
                              className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-xs max-w-xs"
                            >
                              <Paperclip size={13} className="text-primary-500 shrink-0" />
                              <div className="min-w-0">
                                <div className="font-medium truncate text-neutral-800 dark:text-neutral-200">
                                  {att.original_name}
                                </div>
                                <div className="text-[10px] text-neutral-400">{formatBytes(att.size_bytes)}</div>
                              </div>
                              <div className="flex items-center gap-1 ml-1 shrink-0">
                                {isPreviewableMime(att.mime_type, att.original_name) && (
                                  <button
                                    onClick={() => setPreviewAttachment(att)}
                                    className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 hover:text-primary-600"
                                    title="Podgląd"
                                  >
                                    <Eye size={13} />
                                  </button>
                                )}
                                <a
                                  href={buildAttachmentUrl(att.id, false)}
                                  className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 hover:text-primary-600"
                                  title="Pobierz"
                                >
                                  <Download size={13} />
                                </a>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Dolny kompozytor odpowiedzi / notatki (zwijany na mniejszych ekranach dla wygody czytania) */}
              {!composerOpen ? (
                <div className="border-t border-neutral-200 dark:border-neutral-800 px-3.5 xl:px-5 py-2.5 bg-white dark:bg-neutral-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => openComposer('reply')}
                      className="px-3.5 py-1.5 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition-colors"
                    >
                      <Reply size={13} />
                      <span>Odpowiedz klientowi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openComposer('internal_note')}
                      className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-200 text-xs font-medium flex items-center gap-1.5 transition-colors"
                    >
                      <StickyNote size={13} />
                      <span>Notatka wewnętrzna</span>
                    </button>
                    {hasDraft && (
                      <span className="text-[11px] font-medium text-primary-600 dark:text-primary-400">
                        • Masz niezapisany szkic
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleOpenInOutlook}
                    className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 flex items-center gap-1 transition-colors"
                    title="Otwiera domyślną aplikację pocztową (Outlook desktop) z wypełnionym odbiorcą i tematem"
                  >
                    <ExternalLink size={12} />
                    <span>Otwórz w Outlook</span>
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleSendReply}
                  className={`border-t border-neutral-200 dark:border-neutral-800 p-3 xl:p-3.5 space-y-2 shrink-0 ${
                    composerMode === 'internal_note'
                      ? 'bg-amber-50/50 dark:bg-amber-950/20'
                      : 'bg-white dark:bg-neutral-900'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setComposerMode('reply')}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                          composerMode === 'reply'
                            ? 'bg-white dark:bg-neutral-700 text-primary-600 dark:text-primary-400 shadow-2xs'
                            : 'text-neutral-500'
                        }`}
                      >
                        <Mail size={12} /> Odpowiedz klientowi
                      </button>
                      <button
                        type="button"
                        onClick={() => setComposerMode('internal_note')}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                          composerMode === 'internal_note'
                            ? 'bg-amber-500 text-white shadow-2xs'
                            : 'text-neutral-500'
                        }`}
                      >
                        <StickyNote size={12} /> Notatka wewnętrzna
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {composerMode === 'reply' && (
                        <>
                          <select
                            value={replyAsMode}
                            onChange={(e) => setReplyAsMode(e.target.value)}
                            className="text-[11px] px-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 max-w-[260px] sm:max-w-none"
                          >
                            <option value="user_signature">Z oferty@ + podpis {user?.full_name || user?.username} (Reply-To mój)</option>
                            <option value="mailbox">Ze wspólnej skrzynki (oferty@etagliwice.pl)</option>
                            <option value="user_mailbox">Bezpośrednio z mojego konta Exchange (wymaga SendAs)</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => setShowReplyModeInfo((v) => !v)}
                            className={`p-1 rounded-lg border transition-colors ${
                              showReplyModeInfo
                                ? 'border-primary-400 bg-primary-50 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400'
                                : 'border-neutral-200 dark:border-neutral-700 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
                            }`}
                            title="Jak działa wybrany tryb wysyłki?"
                          >
                            <Info size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={handleOpenInOutlook}
                            className="px-2 py-1 text-[11px] font-medium rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 flex items-center gap-1"
                            title="Otwiera domyślną aplikację pocztową (Outlook desktop) z wypełnionym odbiorcą, tematem i treścią"
                          >
                            <ExternalLink size={11} />
                            <span className="hidden sm:inline">Outlook</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => setComposerOpen(false)}
                        className="px-2 py-1 rounded-lg text-[11px] font-medium text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 flex items-center gap-1 transition-colors"
                        title="Zwiń pole odpowiedzi, aby powiększyć widok wiadomości"
                      >
                        <ChevronDown size={14} />
                        <span className="hidden sm:inline">Zwiń</span>
                      </button>
                    </div>
                  </div>

                  {composerMode === 'reply' && showReplyModeInfo && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-neutral-100/80 dark:bg-neutral-800/80 border border-neutral-200/70 dark:border-neutral-700/70 text-[11px] text-neutral-600 dark:text-neutral-300 leading-snug">
                      {replyAsMode === 'user_signature' && (
                        <>
                          <strong className="text-neutral-800 dark:text-neutral-100">Podpis + Reply-To:</strong> wysyła ze skrzynki{' '}
                          <span className="font-mono">oferty@etagliwice.pl</span>, dodaje Twój podpis na dole i ustawia{' '}
                          <strong>Reply-To</strong> na Twój adres e-mail (odpowiedź klienta trafi bezpośrednio na Twoją skrzynkę).
                        </>
                      )}
                      {replyAsMode === 'mailbox' && (
                        <>
                          <strong className="text-neutral-800 dark:text-neutral-100">Wspólna skrzynka:</strong> wysyła czysto jako{' '}
                          <span className="font-mono">oferty@etagliwice.pl</span> bez indywidualnego podpisu — odpowiedź klienta wróci automatycznie do tego wątku w Dashboardzie.
                        </>
                      )}
                      {replyAsMode === 'user_mailbox' && (
                        <>
                          <strong className="text-neutral-800 dark:text-neutral-100">Moje konto Exchange:</strong> wysyła bezpośrednio z Twojego adresu przez serwer (wymaga uprawnienia <em>SendAs</em> od IT). Przycisk <em>Outlook</em> uruchamia lokalny program Outlook z wypełnioną treścią.
                        </>
                      )}
                    </div>
                  )}

                  {composerMode === 'reply' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={replyToEmail}
                        onChange={(e) => setReplyToEmail(e.target.value)}
                        placeholder="Do: email@klienta.pl"
                        className="px-2.5 py-1 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800"
                      />
                      <input
                        type="text"
                        value={replyCc}
                        onChange={(e) => setReplyCc(e.target.value)}
                        placeholder="DW / CC (opcjonalnie, po przecinku)"
                        className="px-2.5 py-1 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800"
                      />
                    </div>
                  )}

                  <textarea
                    ref={replyTextareaRef}
                    rows={isCompactScreen ? 3 : 5}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={
                      composerMode === 'internal_note'
                        ? 'Wpisz notatkę dla zespołu (opiekun, monter, technik) — klient tego nie zobaczy...'
                        : 'Napisz odpowiedź do klienta...'
                    }
                    className="w-full min-h-[80px] 2xl:min-h-[120px] max-h-[260px] px-3 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 focus:outline-none focus:ring-2 focus:ring-primary-500/30 resize-y leading-relaxed"
                  />

                  {replyFiles.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {replyFiles.map((f, idx) => (
                        <span
                          key={`${f.name}-${idx}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-xs"
                        >
                          <Paperclip size={11} /> {f.name}
                          <button
                            type="button"
                            onClick={() => setReplyFiles((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-rose-500 hover:text-rose-600"
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between">
                    <label className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs text-neutral-600 dark:text-neutral-300 cursor-pointer flex items-center gap-1.5">
                      <Paperclip size={13} /> Dołącz pliki
                      <input
                        type="file"
                        multiple
                        className="hidden"
                        onChange={(e) => setReplyFiles((prev) => [...prev, ...Array.from(e.target.files || [])])}
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={sendingReply}
                      className={`px-4 py-1.5 rounded-lg text-xs font-semibold text-white flex items-center gap-1.5 disabled:opacity-50 ${
                        composerMode === 'internal_note'
                          ? 'bg-amber-600 hover:bg-amber-700'
                          : 'bg-primary-600 hover:bg-primary-700'
                      }`}
                    >
                      <Send size={13} />
                      {sendingReply
                        ? 'Wysyłanie...'
                        : composerMode === 'internal_note'
                        ? 'Dodaj notatkę'
                        : 'Wyślij odpowiedź'}
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : null}
        </div>
        )}

        {/* KOLUMNA 3: Panel kontekstowy sprawy (dokowany na dużym ekranie, szuflada na laptopie) */}
        {activeThread && showContextPanel && (
          <>
            {!isWideDesktop && (
              <div
                onClick={() => setShowContextPanel(false)}
                className="absolute inset-0 z-20 bg-black/35 backdrop-blur-[1px]"
              />
            )}
            <div
              className={`${
                isWideDesktop
                  ? 'w-80 shrink-0 border-l border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/60'
                  : 'absolute inset-y-0 right-0 z-30 w-80 max-w-[92vw] border-l border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-2xl'
              } flex flex-col overflow-hidden`}
            >
              {!isWideDesktop && (
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 shrink-0">
                  <span className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-200">
                    Szczegóły sprawy
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowContextPanel(false)}
                    className="p-1 rounded-lg hover:bg-neutral-200/70 dark:hover:bg-neutral-800 text-neutral-500"
                    title="Zamknij panel szczegółów"
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
              <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {/* SEKCJA 1: Klient */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-neutral-500 uppercase tracking-wider">
                <span className="flex items-center gap-1.5"><Building2 size={13} /> Klient</span>
              </div>
              {activeThread.client ? (
                <div className="p-3 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-sm text-neutral-900 dark:text-white truncate">
                      {activeThread.client.company_name || activeThread.client.name}
                    </div>
                    <button
                      onClick={() => updateThreadField({ client_id: null })}
                      className="text-neutral-400 hover:text-rose-500"
                      title="Odepnij klienta"
                    >
                      <X size={13} />
                    </button>
                  </div>
                  {activeThread.client.email && (
                    <div className="text-xs text-neutral-500 truncate">{activeThread.client.email}</div>
                  )}
                  {activeThread.client.city && (
                    <div className="text-xs text-neutral-400">{activeThread.client.city}</div>
                  )}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-amber-50/40 dark:bg-amber-950/20 border border-dashed border-amber-300 dark:border-amber-800/70 space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300">
                      Klient tymczasowy (do zatwierdzenia)
                    </span>
                  </div>
                  <div className="text-xs text-neutral-700 dark:text-neutral-200">
                    <div className="font-semibold truncate">{activeThread.sender_name || 'Nieznany nadawca'}</div>
                    {activeThread.sender_email && (
                      <div className="text-[11px] text-neutral-500 truncate">{activeThread.sender_email}</div>
                    )}
                  </div>
                  {detail?.suggestedClient && (
                    <button
                      onClick={() => updateThreadField({ client_id: detail.suggestedClient.id })}
                      className="w-full py-1.5 px-2.5 text-xs font-medium rounded-lg bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center gap-1.5"
                    >
                      <Sparkles size={12} /> Powiąż sugerowanego: {detail.suggestedClient.company_name || detail.suggestedClient.name}
                    </button>
                  )}
                  <select
                    value=""
                    onChange={(e) => e.target.value && updateThreadField({ client_id: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900"
                  >
                    <option value="">Powiąż z istniejącym klientem...</option>
                    {(meta?.clients || []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.company_name || c.name}
                      </option>
                    ))}
                  </select>
                  {!showApproveClientForm ? (
                    <button
                      onClick={() => {
                        setTempClientName(activeThread.sender_name || '');
                        setTempClientEmail(activeThread.sender_email || '');
                        setTempClientCity('');
                        setShowApproveClientForm(true);
                      }}
                      className="w-full py-1.5 px-2.5 text-xs font-medium rounded-lg bg-primary-600 hover:bg-primary-700 text-white flex items-center justify-center gap-1.5"
                    >
                      <UserPlus size={12} /> Zatwierdź i dodaj do bazy Klientów
                    </button>
                  ) : (
                    <form onSubmit={handleQuickCreateClient} className="space-y-1.5 pt-1 border-t border-amber-200 dark:border-amber-800/50">
                      <input
                        type="text"
                        required
                        value={tempClientName}
                        onChange={(e) => setTempClientName(e.target.value)}
                        placeholder="Nazwa firmy / klienta *"
                        className="w-full px-2 py-1 text-xs rounded border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
                      />
                      <input
                        type="email"
                        value={tempClientEmail}
                        onChange={(e) => setTempClientEmail(e.target.value)}
                        placeholder="E-mail"
                        className="w-full px-2 py-1 text-xs rounded border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
                      />
                      <input
                        type="text"
                        value={tempClientCity}
                        onChange={(e) => setTempClientCity(e.target.value)}
                        placeholder="Miasto (opcjonalnie)"
                        className="w-full px-2 py-1 text-xs rounded border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
                      />
                      <div className="flex gap-1">
                        <button
                          type="submit"
                          className="flex-1 py-1 text-xs font-medium rounded bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          Zatwierdź do bazy
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowApproveClientForm(false)}
                          className="px-2 py-1 text-xs rounded border border-neutral-300 dark:border-neutral-600"
                        >
                          Anuluj
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>

            {/* SEKCJA 2: Wykryte i przypisane urządzenia */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-neutral-500 uppercase tracking-wider">
                <span className="flex items-center gap-1.5"><Cpu size={13} /> Urządzenia</span>
                <button
                  onClick={() => setAddingTag((v) => !v)}
                  className="text-primary-600 dark:text-primary-400 hover:underline text-[11px] normal-case font-medium"
                >
                  + Dodaj
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(activeThread.device_tags || []).length === 0 ? (
                  <span className="text-xs text-neutral-400">Brak wykrytych urządzeń</span>
                ) : (
                  activeThread.device_tags.map((tag) => (
                    <span
                      key={tag.id}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border ${TAG_COLORS[tag.color] || TAG_COLORS.blue}`}
                    >
                      {tag.device_code}
                      {tag.source === 'auto' && <span className="text-[9px] opacity-60">auto</span>}
                      <button onClick={() => handleRemoveTag(tag.id)} className="hover:opacity-70 ml-0.5">
                        <X size={11} />
                      </button>
                    </span>
                  ))
                )}
              </div>
              {addingTag && (
                <div className="p-2.5 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 space-y-2">
                  <div className="flex flex-wrap gap-1">
                    {(meta?.deviceCatalog || []).slice(0, 8).map((d) => (
                      <button
                        key={d.device_code}
                        onClick={() => handleAddTag(d.device_code)}
                        className="px-2 py-0.5 text-[11px] rounded bg-neutral-100 dark:bg-neutral-700 hover:bg-primary-100 dark:hover:bg-primary-900/40"
                      >
                        + {d.device_code}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={customTagInput}
                      onChange={(e) => setCustomTagInput(e.target.value)}
                      placeholder="Inny model..."
                      className="flex-1 px-2 py-1 text-xs rounded border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900"
                    />
                    <button
                      onClick={() => handleAddTag(customTagInput)}
                      className="px-2.5 py-1 text-xs rounded bg-primary-600 text-white"
                    >
                      OK
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* SEKCJA 3: Powiązane zamówienia (N:M) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-neutral-500 uppercase tracking-wider">
                <span className="flex items-center gap-1.5">
                  <ShoppingCart size={13} /> Zamówienia ({activeThread.order_links?.length || 0})
                </span>
              </div>

              <div className="space-y-1.5">
                {(activeThread.order_links || []).map((lnk) => (
                  <div
                    key={lnk.id}
                    className="p-2.5 rounded-xl bg-white dark:bg-neutral-800 border border-emerald-200 dark:border-emerald-900/60 flex items-center justify-between gap-2"
                  >
                    <button
                      onClick={() => navigate(`/orders/${lnk.order_id}`)}
                      className="text-left min-w-0 flex-1 group"
                    >
                      <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 group-hover:underline flex items-center gap-1 truncate">
                        {lnk.order?.order_number || `#${lnk.order_id}`}
                        <ExternalLink size={10} />
                      </div>
                      <div className="text-[11px] text-neutral-600 dark:text-neutral-300 truncate">
                        {lnk.order?.name} {lnk.order?.order_date ? `• ${lnk.order.order_date}` : ''}
                      </div>
                    </button>
                    <button
                      onClick={() => handleUnlinkOrder(lnk.order_id)}
                      className="p-1 text-neutral-400 hover:text-rose-500"
                      title="Odepnij zamówienie"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => setShowCreateOrderModal(true)}
                  className="py-1.5 px-2 text-[11px] font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center gap-1"
                >
                  <Plus size={12} /> Nowe zam.
                </button>
                <button
                  onClick={() => setShowLinkOrderModal(true)}
                  className="py-1.5 px-2 text-[11px] font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 flex items-center justify-center gap-1"
                >
                  <Link2 size={12} /> Podepnij
                </button>
              </div>
            </div>

            {/* SEKCJA 4: Zespół / Uczestnicy */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-neutral-500 uppercase tracking-wider flex items-center gap-1.5">
                <Users size={13} /> Zespół sprawy
              </div>
              <div className="space-y-1.5">
                {(activeThread.participants || []).map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-neutral-800 dark:text-neutral-100 truncate">
                        {p.user?.full_name || p.user?.username}
                      </div>
                      <div className="text-[10px] text-primary-600 dark:text-primary-400 capitalize">{p.role}</div>
                    </div>
                    <button
                      onClick={() => handleRemoveParticipant(p.id)}
                      className="text-neutral-400 hover:text-rose-500"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-1">
                <select
                  value={assignUserId}
                  onChange={(e) => setAssignUserId(e.target.value)}
                  className="flex-1 min-w-0 px-2 py-1 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800"
                >
                  <option value="">Dodaj osobę...</option>
                  {(meta?.users || []).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name || u.username}
                    </option>
                  ))}
                </select>
                <select
                  value={assignRole}
                  onChange={(e) => setAssignRole(e.target.value)}
                  className="w-28 px-1.5 py-1 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800"
                >
                  {(meta?.roles?.length ? meta.roles : DEFAULT_ROLES).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
                <button
                  onClick={handleAssignParticipant}
                  disabled={!assignUserId}
                  className="px-2 py-1 rounded-lg bg-primary-600 text-white text-xs disabled:opacity-40"
                >
                  <Plus size={13} />
                </button>
              </div>
            </div>

            {/* SEKCJA 5: Wszystkie pliki w wątku */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-neutral-500 uppercase tracking-wider flex items-center gap-1.5">
                <FileText size={13} /> Wszystkie pliki ({detail?.allAttachments?.length || 0})
              </div>
              {(detail?.allAttachments || []).length === 0 ? (
                <div className="text-xs text-neutral-400">Brak załączników w tym wątku.</div>
              ) : (
                <div className="space-y-1.5">
                  {detail.allAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate text-neutral-800 dark:text-neutral-200">
                          {att.original_name}
                        </div>
                        <div className="text-[10px] text-neutral-400">{formatBytes(att.size_bytes)}</div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {isPreviewableMime(att.mime_type, att.original_name) && (
                          <button
                            onClick={() => setPreviewAttachment(att)}
                            className="p-1 text-neutral-500 hover:text-primary-600"
                            title="Podgląd"
                          >
                            <Eye size={13} />
                          </button>
                        )}
                        <a
                          href={buildAttachmentUrl(att.id, false)}
                          className="p-1 text-neutral-500 hover:text-primary-600"
                          title="Pobierz"
                        >
                          <Download size={13} />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Modale */}
      <NewInquiryModal
        open={showNewModal}
        onClose={() => setShowNewModal(false)}
        clients={meta?.clients || []}
        deviceCatalog={meta?.deviceCatalog || []}
        mailboxConfigured={mailboxConfigured}
        onCreated={(newId) => {
          fetchThreads();
          setSelectedId(newId);
        }}
      />

      <CreateOrderFromInquiryModal
        open={showCreateOrderModal}
        onClose={() => setShowCreateOrderModal(false)}
        thread={activeThread}
        clients={meta?.clients || []}
        onCreated={() => {
          fetchDetail(selectedId, { silent: true });
          fetchThreads();
        }}
      />

      <LinkExistingOrderModal
        open={showLinkOrderModal}
        onClose={() => setShowLinkOrderModal(false)}
        threadId={activeThread?.id}
        alreadyLinkedIds={(activeThread?.order_links || []).map((l) => l.order_id)}
        onLinked={() => {
          fetchDetail(selectedId, { silent: true });
          fetchThreads();
        }}
      />

      <InquirySettingsModal
        open={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        deviceRules={meta?.deviceRules || []}
        onUpdated={() => fetchMeta()}
      />

      <AttachmentPreviewModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
    </div>
  );
};

export default InquiriesPage;
