import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Mail, RefreshCw, Send, ExternalLink, PlusCircle, CheckCircle2,
  AlertTriangle, Paperclip, Clock, User, Search, Inbox, Tag, FileText, Eye,
  Reply, X, UploadCloud, FolderArchive, Link2, Plus, EyeOff, RotateCcw, Zap, XCircle
} from 'lucide-react';
import toast from 'react-hot-toast';
import { wApi, useWarrantyMeta, PriorityBadge, StatusBadge, fmtDate } from '../../components/warranty/common';
import { buildClientStyledEmailHtml } from '../../components/warranty/TicketTabs';

export default function WarrantyInboxPage() {
  const navigate = useNavigate();
  const { me, meta } = useWarrantyMeta();
  const [folder, setFolder] = useState('inbox'); // 'inbox' | 'sent'
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [creatingUid, setCreatingUid] = useState(null);
  const [createModalMsg, setCreateModalMsg] = useState(null);
  const [inboxData, setInboxData] = useState({
    email: 'serwis@etagliwice.pl',
    host: 'imap.iq.pl',
    totalInBox: 0,
    messages: [],
    syncSummary: null
  });
  const [sentData, setSentData] = useState({
    email: 'serwis@etagliwice.pl',
    totalSent: 0,
    messages: []
  });
  const [emailStatus, setEmailStatus] = useState(null);
  const [selectedUid, setSelectedUid] = useState(null);
  const [selectedSentId, setSelectedSentId] = useState(null);
  const [sentViewMode, setSentViewMode] = useState('html'); // 'html' | 'text'
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'unlinked' | 'linked' | 'hidden'
  const [hideAlreadyLinked, setHideAlreadyLinked] = useState(false);
  const [autoCreateUrgent, setAutoCreateUrgent] = useState(false);
  const [notifyUnassignedByEmail, setNotifyUnassignedByEmail] = useState(false);
  const [replyMessage, setReplyMessage] = useState(null);

  // Szybka wysyłka wiadomości testowej
  const [showTestComposer, setShowTestComposer] = useState(false);
  const [testSubject, setTestSubject] = useState('[ZGŁOSZENIE][P1][UMOWA: 12/2025][LK 131 km 14.200] Awaria zasilania zegara peronowego - stacja Chorzów Batory');
  const [testBody, setTestBody] = useState('Wiadomość testowa wysłana w celu weryfikacji automatycznej rejestracji zgłoszenia gwarancyjnego na skrzynce serwis@etagliwice.pl.\n\nObjawy: brak synchronizacji i zanik napięcia zasilacza zegara peronowego nr 1.');
  const [sendingTest, setSendingTest] = useState(false);

  const loadInbox = useCallback(async (withSync = true) => {
    if (withSync) setSyncing(true);
    else setLoading(true);
    try {
      const [inboxRes, sentRes, statusRes] = await Promise.all([
        wApi.get(`/email/inbox?limit=35&sync=${withSync ? '1' : '0'}`),
        wApi.get('/email/sent?limit=50').catch(() => ({ data: { messages: [] } })),
        wApi.get('/email/status').catch(() => ({ data: null }))
      ]);
      const data = inboxRes.data || { messages: [] };
      const sData = sentRes.data || { messages: [] };
      setInboxData(data);
      setSentData(sData);
      if (data.settings) {
        setAutoCreateUrgent(Boolean(data.settings.autoCreateUrgent));
        setNotifyUnassignedByEmail(Boolean(data.settings.notifyUnassignedByEmail));
        if (data.settings.hideLinkedByDefault !== undefined && !withSync) {
          setHideAlreadyLinked(Boolean(data.settings.hideLinkedByDefault));
        }
      }
      if (statusRes?.data) setEmailStatus(statusRes.data);

      if (data.messages?.length > 0 && !selectedUid) {
        setSelectedUid(data.messages[0].uid);
      }
      if (sData.messages?.length > 0 && !selectedSentId) {
        setSelectedSentId(sData.messages[0].id);
      }
      if (withSync && data.syncSummary?.createdTickets?.length > 0) {
        toast.success(`Utworzono nowe zgłoszenia z poczty: ${data.syncSummary.createdTickets.join(', ')}`);
      } else if (withSync && data.syncSummary?.updatedTickets?.length > 0) {
        toast.success(`Dopięto wiadomości do spraw: ${data.syncSummary.updatedTickets.join(', ')}`);
      }
    } catch (e) {
      toast.error(e.response?.data?.message || 'Błąd pobierania skrzynki IMAP serwis@etagliwice.pl');
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, [selectedUid, selectedSentId]);

  useEffect(() => {
    loadInbox(true);
  }, []);

  const handleOpenCreateModal = (msg) => {
    setCreateModalMsg(msg);
  };

  const handleSendTestEmail = async (e) => {
    e.preventDefault();
    setSendingTest(true);
    try {
      const { data } = await wApi.post('/email/test-send', {
        to: 'serwis@etagliwice.pl',
        subject: testSubject,
        body: testBody
      });
      if (data?.sent) {
        toast.success('Wysłano wiadomość na serwis@etagliwice.pl! Za chwilę pobierzemy ją przez IMAP...');
        setShowTestComposer(false);
        setTimeout(() => loadInbox(true), 2500);
      } else {
        toast.error(data?.reason || 'Nie udało się wysłać wiadomości testowej.');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd wysyłki SMTP');
    } finally {
      setSendingTest(false);
    }
  };

  const handleToggleHideEmail = async (msg, hide = true, e = null) => {
    if (e) e.stopPropagation();
    try {
      await wApi.post(`/email/inbox/${msg.uid}/hide`, {
        hidden: hide,
        reason: hide ? 'Ukryto z widoku na stronie skrzynki' : null,
        messageId: msg.messageId,
        subject: msg.subject,
        from: msg.from || msg.fromEmail,
        date: msg.date
      });
      setInboxData((prev) => ({
        ...prev,
        messages: (prev.messages || []).map((m) =>
          m.uid === msg.uid ? { ...m, isHidden: hide } : m
        )
      }));
      toast.success(
        hide
          ? 'Wiadomość została ukryta z widoku na stronie (nie usunięto z serwera pocztowego)'
          : 'Przywrócono wiadomość do głównego widoku skrzynki'
      );
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd zmiany widoczności wiadomości');
    }
  };

  const handleToggleAutoCreateUrgent = async (nextVal) => {
    setAutoCreateUrgent(nextVal);
    try {
      await wApi.put('/email/settings', { autoCreateUrgent: nextVal });
      toast.success(
        nextVal
          ? 'Włączono automatyczne zakładanie spraw GW dla pilnych maili [ZGŁOSZENIE] / [P1]'
          : 'Wyłączono auto-tworzenie (nowe maile oczekują na weryfikację w skrzynce)'
      );
    } catch (err) {
      toast.error('Nie udało się zapisać ustawienia automatyzacji');
    }
  };

  const handleToggleNotifyUnassigned = async (nextVal) => {
    setNotifyUnassignedByEmail(nextVal);
    try {
      await wApi.put('/email/settings', { notifyUnassignedByEmail: nextVal });
      toast.success(
        nextVal
          ? 'Włączono powiadomienia e-mail o nieprzypisanych sprawach (dla koordynatorów)'
          : 'Wyłączono e-maile o nieprzypisanych (alerty trafiają tylko do Dzwoneczka w aplikacji)'
      );
    } catch (err) {
      toast.error('Nie udało się zapisać ustawienia powiadomień e-mail');
    }
  };

  const messages = inboxData.messages || [];
  const activeMessagesCount = messages.filter((m) => !m.isHidden).length;
  const hiddenMessagesCount = messages.filter((m) => m.isHidden).length;
  const unlinkedActiveCount = messages.filter((m) => !m.isHidden && !m.linkedTicket).length;
  const linkedActiveCount = messages.filter((m) => !m.isHidden && m.linkedTicket).length;

  const filteredMessages = messages.filter((m) => {
    if (filterMode === 'hidden') {
      if (!m.isHidden) return false;
    } else {
      if (m.isHidden) return false;
      if (hideAlreadyLinked && m.linkedTicket) return false;
      if (filterMode === 'linked' && !m.linkedTicket) return false;
      if (filterMode === 'unlinked' && m.linkedTicket) return false;
    }
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      String(m.subject || '').toLowerCase().includes(q) ||
      String(m.from || '').toLowerCase().includes(q) ||
      String(m.textBody || '').toLowerCase().includes(q) ||
      String(m.linkedTicket?.ticket_number || '').toLowerCase().includes(q)
    );
  });

  const sentMessages = sentData.messages || [];
  const filteredSentMessages = sentMessages.filter((m) => {
    if (filterMode === 'linked' && !m.linkedTicket) return false;
    if (filterMode === 'unlinked' && m.linkedTicket) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      String(m.subject || '').toLowerCase().includes(q) ||
      String(m.to || '').toLowerCase().includes(q) ||
      String(m.textBody || '').toLowerCase().includes(q) ||
      String(m.linkedTicket?.ticket_number || '').toLowerCase().includes(q)
    );
  });

  const selectedMessage = filteredMessages.find((m) => m.uid === selectedUid) || filteredMessages[0] || null;
  const isSelectedUnassigned = selectedMessage
    ? !selectedMessage.linkedTicket && !selectedMessage.isHidden && !selectedMessage.analysis?.isSystemBounce
    : false;
  const selectedSent = filteredSentMessages.find((m) => m.id === selectedSentId) || filteredSentMessages[0] || null;

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-[1600px] mx-auto">
      {/* Komunikat o migracji poczty na Microsoft Exchange */}
      <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 border border-amber-200 dark:border-amber-700/60 flex items-center justify-center text-amber-700 dark:text-amber-300 shrink-0 mt-0.5">
            <AlertTriangle size={20} />
          </div>
          <div>
            <h2 className="text-sm font-bold text-amber-900 dark:text-amber-200">
              Trwa przygotowanie migracji poczty z IMAP na Microsoft Exchange
            </h2>
            <p className="text-xs text-amber-800/90 dark:text-amber-300/90 mt-1 leading-relaxed">
              Przepraszamy za tymczasowe utrudnienia w działaniu skrzynki pocztowej. Integracja e-mail zostanie wkrótce w pełni uruchomiona po zakończeniu migracji systemu pocztowego na Microsoft Exchange. Do tego czasu prosimy o korzystanie z <b>ręcznego wprowadzania zgłoszeń</b> w rejestrze.
            </p>
          </div>
        </div>
        <Link
          to="/warranty/tickets"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-xs transition-colors shrink-0"
        >
          <PlusCircle size={15} />
          Przejdź do rejestru zgłoszeń
        </Link>
      </div>

      {/* Nagłówek strony podglądu skrzynki */}
      <div className="bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <Mail size={24} />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl font-bold text-neutral-900 dark:text-white">
                  Skrzynka pocztowa Gwarancji: {inboxData.email || 'serwis@etagliwice.pl'}
                </h1>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-300/60">
                  Odebrane IMAP + Wysłane SMTP (Widok 1:1)
                </span>
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                Przeglądaj wiadomości przychodzące na <b>{inboxData.host || 'imap.iq.pl'}:993</b> oraz wiadomości wychodzące z systemu (wraz z podglądem 1:1 jak wygląda wysłany e-mail u odbiorcy).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              onClick={() => setShowTestComposer((v) => !v)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-800 dark:text-neutral-100 transition-colors"
            >
              <Send size={15} />
              Wyślij test na serwis@etagliwice.pl
            </button>
            <button
              onClick={() => loadInbox(true)}
              disabled={syncing}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white shadow-xs transition-colors"
            >
              <RefreshCw size={15} className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Synchronizacja...' : 'Odśwież skrzynkę'}
            </button>
          </div>
        </div>

        {/* Przełącznik folderów: Odebrane (INBOX) vs Wysłane (SMTP) */}
        <div className="flex flex-wrap items-center justify-between gap-3 mt-4 pt-4 border-t border-neutral-100 dark:border-neutral-700/70">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFolder('inbox')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${folder === 'inbox'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                }`}
            >
              <Inbox size={15} />
              Odebrane na skrzynkę (INBOX: {messages.length})
            </button>
            <button
              type="button"
              onClick={() => setFolder('sent')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${folder === 'sent'
                ? 'bg-orange-600 text-white shadow-sm'
                : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                }`}
            >
              <Send size={15} />
              Wysłane z systemu (SMTP: {sentMessages.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="px-3 py-1.5 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 flex items-center gap-1.5">
              IMAP 993:
              <b className={emailStatus?.imap?.ok !== false ? 'text-emerald-600' : 'text-red-600'}>
                {emailStatus?.imap?.ok !== false ? 'Połączono' : 'Błąd'}
              </b>
            </span>
            <span className="px-3 py-1.5 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 flex items-center gap-1.5">
              SMTP 465:
              <b className={emailStatus?.smtp?.ok !== false ? 'text-emerald-600' : 'text-red-600'}>
                {emailStatus?.smtp?.ok !== false ? 'Połączono' : 'Błąd'}
              </b>
            </span>
          </div>
        </div>

        {/* Rozwijany formularz wysyłki wiadomości testowej */}
        {showTestComposer && (
          <form onSubmit={handleSendTestEmail} className="mt-4 p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                Wyślij wiadomość testową na skrzynkę serwis@etagliwice.pl
              </h3>
              <button
                type="button"
                onClick={() => setShowTestComposer(false)}
                className="text-xs text-neutral-500 hover:text-neutral-800 dark:hover:text-white"
              >
                Zamknij
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Temat wiadomości (możesz użyć tagów [ZGŁOSZENIE], [P1], [UMOWA: ...], [LK ... km ...] lub numeru GW/...):
                </label>
                <input
                  type="text"
                  value={testSubject}
                  onChange={(e) => setTestSubject(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Treść wiadomości:
                </label>
                <textarea
                  rows={3}
                  value={testBody}
                  onChange={(e) => setTestBody(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900"
                  required
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="submit"
                disabled={sendingTest}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
              >
                <Send size={14} />
                {sendingTest ? 'Wysyłanie przez SMTP...' : 'Wyślij wiadomość teraz'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Pasek filtrów, automatyzacji i wyszukiwania */}
      <div className="bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 p-3.5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(folder === 'inbox'
              ? [
                  { id: 'all', label: `Wszystkie aktywne (${activeMessagesCount})` },
                  { id: 'unlinked', label: `Do obsłużenia / Nowe (${unlinkedActiveCount})` },
                  { id: 'linked', label: `Powiązane ze sprawą GW (${linkedActiveCount})` },
                  { id: 'hidden', label: `Ukryte z widoku (${hiddenMessagesCount})`, icon: EyeOff }
                ]
              : [
                  { id: 'all', label: `Wszystkie wysłane (${sentMessages.length})` },
                  { id: 'linked', label: `Powiązane ze sprawą GW (${sentMessages.filter((m) => m.linkedTicket).length})` },
                  { id: 'unlinked', label: `Pozostałe / Testowe (${sentMessages.filter((m) => !m.linkedTicket).length})` }
                ]
            ).map((tab) => {
              const TabIcon = tab.icon;
              const isActive = filterMode === tab.id;
              let activeTabClasses = 'bg-emerald-600 text-white shadow-xs';
              if (tab.id === 'unlinked') {
                activeTabClasses = 'bg-amber-600 text-white shadow-xs';
              } else if (tab.id === 'hidden') {
                activeTabClasses = 'bg-neutral-700 text-white shadow-xs';
              }
              return (
                <button
                  key={tab.id}
                  onClick={() => setFilterMode(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                    isActive
                      ? activeTabClasses
                      : tab.id === 'unlinked' && unlinkedActiveCount > 0
                        ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800 hover:bg-amber-100'
                        : 'bg-neutral-50 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  {TabIcon && <TabIcon size={13} />}
                  {tab.id === 'unlinked' && unlinkedActiveCount > 0 && !isActive && (
                    <span className="w-2 h-2 rounded-full bg-amber-500 inline-block animate-pulse shrink-0" />
                  )}
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-80">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Szukaj po temacie, adresacie, treści lub nr GW..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900"
            />
          </div>
        </div>

        {/* Dodatkowe przełączniki wygody (ukrywanie już zarejestrowanych + auto-tworzenie dla pilnych [ZGŁOSZENIE]/[P1]) */}
        {folder === 'inbox' && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-neutral-100 dark:border-neutral-700/70 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer text-neutral-700 dark:text-neutral-300 font-medium select-none">
              <input
                type="checkbox"
                checked={hideAlreadyLinked}
                onChange={(e) => setHideAlreadyLinked(e.target.checked)}
                className="rounded text-emerald-600 focus:ring-emerald-500"
              />
              <span>Ukryj z listy wiadomości, które mają już utworzoną sprawę GW</span>
            </label>

            <div className="flex flex-wrap items-center gap-2.5">
              <label
                className="inline-flex items-center gap-2 cursor-pointer px-3 py-1 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 text-blue-900 dark:text-blue-200 font-semibold select-none"
                title="Gdy włączone, koordynatorzy otrzymają e-mail gdy sprawa wpłynie bez przypisanego opiekuna. Gdy wyłączone, e-maile otrzymują wyłącznie osoby bezpośrednio przypisane do danego wpisu (a nieprzypisane sprawy trafiają tylko do Dzwoneczka w aplikacji)."
              >
                <input
                  type="checkbox"
                  checked={notifyUnassignedByEmail}
                  onChange={(e) => handleToggleNotifyUnassigned(e.target.checked)}
                  className="rounded text-blue-600 focus:ring-blue-500"
                />
                <Mail size={13} className="text-blue-600 dark:text-blue-400" />
                <span>E-maile o nieprzypisanych sprawach (koordynatorzy)</span>
              </label>

              <label
                className="inline-flex items-center gap-2 cursor-pointer px-3 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 font-semibold select-none"
                title="Gdy włączone, nowe wiadomości z jawnym tagiem [ZGŁOSZENIE] lub [P1] automatycznie zakładają sprawę GW i uruchamiają zegar SLA podczas synchronizacji"
              >
                <input
                  type="checkbox"
                  checked={autoCreateUrgent}
                  onChange={(e) => handleToggleAutoCreateUrgent(e.target.checked)}
                  className="rounded text-amber-600 focus:ring-amber-500"
                />
                <Zap size={13} className="text-amber-600 dark:text-amber-400" />
                <span>Automatycznie zakładaj sprawę GW dla [ZGŁOSZENIE]/[P1]</span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* WIDOK 1: ODEBRANE (INBOX) */}
      {loading ? (
        <div className="bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 p-12 text-center">
          <RefreshCw size={28} className="animate-spin mx-auto text-emerald-500 mb-3" />
          <p className="text-sm font-medium text-neutral-600 dark:text-neutral-300">
            Łączenie z serwerem pocztowym i pobieranie wiadomości...
          </p>
        </div>
      ) : folder === 'sent' ? (
        /* WIDOK 2: WYSŁANE Z SYSTEMU (SMTP) Z PODGLĄDEM 1:1 JAK WYGLĄDA MAIL */
        filteredSentMessages.length === 0 ? (
          <div className="bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 p-12 text-center">
            <Send size={36} className="mx-auto text-neutral-400 mb-2" />
            <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">Brak wysłanych wiadomości spełniających kryteria</p>
            <p className="text-xs text-neutral-500 mt-1">Wszystkie potwierdzenia przyjęcia oraz pisma wysłane z kart spraw pojawiają się tutaj automatycznie.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Lista wysłanych maili po lewej */}
            <div className="lg:col-span-5 bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 overflow-hidden shadow-xs divide-y divide-neutral-100 dark:divide-neutral-700/70 max-h-[78vh] overflow-y-auto">
              {filteredSentMessages.map((msg) => {
                const isSelected = selectedSent?.id === msg.id;
                return (
                  <div
                    key={msg.id}
                    onClick={() => setSelectedSentId(msg.id)}
                    className={`p-4 cursor-pointer transition-colors ${isSelected
                      ? 'bg-orange-50/70 dark:bg-orange-950/30 border-l-4 border-l-orange-500'
                      : 'hover:bg-neutral-50 dark:hover:bg-neutral-700/40'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-2 min-w-0">
                        {msg.action_taken === 'error' || msg.error_message ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300 border border-red-300/60">
                            <XCircle size={11} /> BŁĄD WYSYŁKI SMTP
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300/60">
                            <CheckCircle2 size={11} /> WYSŁANO POPRAWNIE (SMTP)
                          </span>
                        )}
                        <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 truncate">
                          Do: {msg.to || 'Odbiorca'}
                        </span>
                      </div>
                      <span className="text-[11px] text-neutral-400 whitespace-nowrap flex items-center gap-1">
                        <Clock size={11} />
                        {msg.date ? fmtDate(msg.date) : '-'}
                      </span>
                    </div>

                    <div className="text-xs font-bold text-neutral-900 dark:text-white line-clamp-2 mb-1.5">
                      {msg.subject}
                    </div>

                    {msg.error_message && (
                      <div className="text-[11px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 px-2.5 py-1 rounded-lg mb-1.5 font-medium">
                        Powód błędu SMTP: {msg.error_message}
                      </div>
                    )}

                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 line-clamp-2 mb-2">
                      {msg.textBody || '(Wiadomość HTML)'}
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[10px] px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
                        {msg.action_taken === 'sent_smtp' || msg.action_taken === 'sent_draft'
                          ? 'Oficjalne pismo / potwierdzenie z karty sprawy'
                          : msg.action_taken === 'reply_smtp'
                            ? 'Odpowiedź bezpośrednia ze Skrzynki e-mail'
                            : msg.action_taken === 'sent_smtp_test'
                              ? 'Wiadomość testowa SMTP'
                              : 'Wiadomość wychodząca SMTP'}
                      </span>

                      {msg.linkedTicket && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">
                          <CheckCircle2 size={12} />
                          {msg.linkedTicket.ticket_number}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Podgląd 1:1 wysłanego maila po prawej */}
            {selectedSent && (
              <div className="lg:col-span-7 bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 p-5 shadow-xs space-y-4">
                {/* Pasek nagłówkowy wzorowany na programie pocztowym */}
                <div className="rounded-xl bg-neutral-900 text-white p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-full bg-orange-600 flex items-center justify-center font-bold text-sm">
                        E
                      </div>
                      <div>
                        <div className="text-xs font-bold">ETA Gwarancje &lt;{selectedSent.from || 'serwis@etagliwice.pl'}&gt;</div>
                        <div className="text-[11px] text-neutral-300">
                          Do: <b className="text-white">{selectedSent.to || '-'}</b>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {selectedSent.action_taken === 'error' || selectedSent.error_message ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-red-600 text-white">
                          <XCircle size={13} /> Błąd wysyłki SMTP
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 text-white">
                          <CheckCircle2 size={13} /> Wysłano poprawnie (SMTP 250 OK)
                        </span>
                      )}
                      <span className="text-[11px] text-neutral-300">
                        {selectedSent.date ? fmtDate(selectedSent.date) : '-'}
                      </span>
                      {selectedSent.linkedTicket && (
                        <Link
                          to={`/warranty/tickets/${selectedSent.linkedTicket.id}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-orange-600 hover:bg-orange-700 text-white"
                        >
                          Sprawa {selectedSent.linkedTicket.ticket_number} <ExternalLink size={12} />
                        </Link>
                      )}
                    </div>
                  </div>
                  <div className="text-sm font-bold pt-1 border-t border-neutral-700/80">
                    {selectedSent.subject}
                  </div>
                </div>

                {/* Przełącznik trybu podglądu: Wygląd graficzny 1:1 (HTML) vs Zwykły tekst */}
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-neutral-700 dark:text-neutral-200 flex items-center gap-1.5">
                    <Eye size={14} className="text-orange-600" />
                    Widok wysłanej wiadomości (identyczny jak u odbiorcy):
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSentViewMode('html')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold ${
                        sentViewMode === 'html'
                          ? 'bg-orange-600 text-white'
                          : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300'
                      }`}
                    >
                      <Eye size={13} />
                      Wygląd e-maila (HTML 1:1)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSentViewMode('text')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold ${
                        sentViewMode === 'text'
                          ? 'bg-orange-600 text-white'
                          : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300'
                      }`}
                    >
                      <FileText size={13} />
                      Surowy tekst
                    </button>
                  </div>
                </div>

                {sentViewMode === 'html' && selectedSent.htmlBody ? (
                  <iframe
                    title={`Wysłany e-mail ${selectedSent.id}`}
                    srcDoc={selectedSent.htmlBody}
                    className="w-full h-[540px] rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-neutral-100 shadow-inner"
                  />
                ) : (
                  <pre className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-xs font-sans whitespace-pre-wrap text-neutral-800 dark:text-neutral-100 leading-relaxed max-h-[520px] overflow-y-auto">
                    {selectedSent.textBody || '(Brak treści tekstowej)'}
                  </pre>
                )}
              </div>
            )}
          </div>
        )
      ) : filteredMessages.length === 0 ? (
        <div className="bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 p-12 text-center">
          <Inbox size={36} className="mx-auto text-neutral-400 mb-2" />
          <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">Brak wiadomości spełniających kryteria</p>
          <p className="text-xs text-neutral-500 mt-1">Kliknij „Odśwież skrzynkę”, aby pobrać najnowsze wiadomości z serwera.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Lista wiadomości po lewej */}
          <div className="lg:col-span-5 bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 overflow-hidden shadow-xs divide-y divide-neutral-100 dark:divide-neutral-700/70 max-h-[75vh] overflow-y-auto">
            {filteredMessages.map((msg) => {
              const isSelected = selectedMessage?.uid === msg.uid;
              const isLinked = !!msg.linkedTicket;
              const isHidden = !!msg.isHidden;
              const isBounce = !!msg.analysis?.isSystemBounce;
              const isUnassigned = !isLinked && !isHidden && !isBounce;

              let cardClasses = 'p-4 cursor-pointer transition-all border-l-4 ';
              if (isSelected) {
                if (isUnassigned) {
                  cardClasses += 'bg-amber-500/15 dark:bg-amber-500/20 border-l-amber-500 ring-1 ring-amber-500/40';
                } else if (isLinked) {
                  cardClasses += 'bg-emerald-50/70 dark:bg-emerald-950/30 border-l-emerald-500 ring-1 ring-emerald-500/30';
                } else {
                  cardClasses += 'bg-neutral-100/70 dark:bg-neutral-700/50 border-l-neutral-400';
                }
              } else {
                if (isUnassigned) {
                  cardClasses += 'bg-amber-50/50 dark:bg-amber-950/25 border-l-amber-500 hover:bg-amber-100/60 dark:hover:bg-amber-900/35 shadow-xs';
                } else if (isHidden) {
                  cardClasses += 'opacity-60 bg-neutral-50/50 dark:bg-neutral-900/30 border-l-transparent hover:bg-neutral-100/50';
                } else {
                  cardClasses += 'border-l-transparent hover:bg-neutral-50 dark:hover:bg-neutral-700/40';
                }
              }

              return (
                <div
                  key={msg.uid}
                  onClick={() => setSelectedUid(msg.uid)}
                  className={cardClasses}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
                        UID #{msg.uid}
                      </span>
                      {isUnassigned && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-500 text-white shadow-xs">
                          <AlertTriangle size={10} /> Nowe
                        </span>
                      )}
                      <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 truncate">
                        {msg.from || msg.fromEmail || 'Nieznany nadawca'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] text-neutral-400 whitespace-nowrap flex items-center gap-1">
                        <Clock size={11} />
                        {msg.date ? fmtDate(msg.date) : '-'}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleToggleHideEmail(msg, !msg.isHidden, e)}
                        title={
                          msg.isHidden
                            ? 'Przywróć wiadomość do głównego widoku skrzynki'
                            : 'Ukryj wiadomość z widoku na stronie (nie usuwa maila z serwera pocztowego)'
                        }
                        className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                      >
                        {msg.isHidden ? <RotateCcw size={13} /> : <EyeOff size={13} />}
                      </button>
                    </div>
                  </div>

                  <div className="text-xs font-bold text-neutral-900 dark:text-white line-clamp-2 mb-2">
                    {msg.subject}
                  </div>

                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 line-clamp-2 mb-2.5">
                    {msg.textBody || '(Brak treści tekstowej)'}
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {msg.analysis?.priority && <PriorityBadge priority={msg.analysis.priority} />}
                      {msg.analysis?.ticketNumber && (
                        <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                          Wykryto: {msg.analysis.ticketNumber}
                        </span>
                      )}
                      {msg.attachments?.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
                          <Paperclip size={10} /> {msg.attachments.length}
                        </span>
                      )}
                      {Array.isArray(msg.outgoingReplies) && msg.outgoingReplies.length > 0 && (
                        msg.outgoingReplies.some((r) => r.success) ? (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                            title={`Wysłano poprawnie odpowiedź/pismo SMTP (${msg.outgoingReplies.filter((r) => r.success).length})`}
                          >
                            <CheckCircle2 size={10} /> Odpowiedź SMTP wysłana
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300 border border-red-200 dark:border-red-800"
                            title="Ostatnia próba wysyłki odpowiedzi SMTP zakończyła się błędem"
                          >
                            <XCircle size={10} /> Błąd wysyłki SMTP
                          </span>
                        )
                      )}
                    </div>

                    {msg.isHidden ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
                        <EyeOff size={10} /> Ukryta z widoku
                      </span>
                    ) : msg.linkedTicket ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">
                        <CheckCircle2 size={12} />
                        {msg.linkedTicket.ticket_number}
                      </span>
                    ) : msg.analysis?.isSystemBounce ? (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-700 text-neutral-500">
                        Automat / Zwrotka
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-500 text-white dark:bg-amber-500 dark:text-neutral-950 shadow-xs">
                        <AlertTriangle size={12} className="shrink-0" />
                        Do obsłużenia / Nowe
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Szczegóły wybranej wiadomości po prawej */}
          {selectedMessage && (
            <div className="lg:col-span-7 bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 p-5 shadow-xs space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-neutral-100 dark:border-neutral-700">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-lg bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200">
                      IMAP UID #{selectedMessage.uid}
                    </span>
                    {selectedMessage.analysis?.priority && (
                      <PriorityBadge priority={selectedMessage.analysis.priority} />
                    )}
                    {selectedMessage.linkedTicket ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300">
                        <CheckCircle2 size={12} />
                        Powiązane: {selectedMessage.linkedTicket.ticket_number}
                      </span>
                    ) : selectedMessage.isHidden ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
                        <EyeOff size={12} /> Ukryte z widoku
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500 text-white shadow-xs">
                        <AlertTriangle size={12} /> Nowe / Oczekuje na przypisanie
                      </span>
                    )}
                    {selectedMessage.syncRecord?.action_taken && selectedMessage.syncRecord.action_taken !== 'oczekuje_w_skrzynce' && (
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                        Akcja systemu: {selectedMessage.syncRecord.action_taken}
                      </span>
                    )}
                  </div>
                  <h2 className="text-base font-bold text-neutral-900 dark:text-white pt-1">
                    {selectedMessage.subject}
                  </h2>
                </div>

                {/* Przycisk przejścia do zgłoszenia lub ręcznego utworzenia zgłoszenia + Odpowiedź + Ukrycie z widoku */}
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleToggleHideEmail(selectedMessage, !selectedMessage.isHidden)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                    title="Wyłącza mail z widoku tutaj na stronie (np. testowy, błędny lub już wprowadzony), bez usuwania go z serwera pocztowego"
                  >
                    {selectedMessage.isHidden ? <RotateCcw size={14} /> : <EyeOff size={14} />}
                    {selectedMessage.isHidden ? 'Przywróć do widoku' : 'Ukryj z widoku'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setReplyMessage(selectedMessage)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-orange-600 hover:bg-orange-700 text-white shadow-xs transition-colors"
                  >
                    <Reply size={14} />
                    Odpowiedz na e-mail
                  </button>

                  {selectedMessage.linkedTicket ? (
                    <Link
                      to={`/warranty/tickets/${selectedMessage.linkedTicket.id}`}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors"
                    >
                      <ExternalLink size={14} />
                      Otwórz sprawę {selectedMessage.linkedTicket.ticket_number}
                    </Link>
                  ) : (
                    <button
                      onClick={() => handleOpenCreateModal(selectedMessage)}
                      disabled={creatingUid === selectedMessage.uid}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white shadow-xs transition-colors"
                    >
                      <PlusCircle size={15} />
                      Utwórz zgłoszenie GW z tego maila (weryfikacja i edycja)
                    </button>
                  )}
                </div>
              </div>

              {/* Baner informacyjny dla nieprzypisanej wiadomości */}
              {isSelectedUnassigned && (
                <div className="p-4 rounded-xl bg-amber-500/10 border-2 border-amber-500/40 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                      <AlertTriangle size={22} />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                        <span>Nowe zgłoszenie do obsłużenia</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500 text-white font-extrabold uppercase tracking-wider">
                          Brak sprawy GW
                        </span>
                      </div>
                      <div className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                        Ta wiadomość czeka w skrzynce na zarejestrowanie jako nowa sprawa lub powiązanie z istniejącym numerem GW.
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => handleOpenCreateModal(selectedMessage)}
                    disabled={creatingUid === selectedMessage.uid}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-xs transition-colors shrink-0"
                  >
                    <PlusCircle size={15} />
                    Utwórz zgłoszenie GW z tego maila
                  </button>
                </div>
              )}

              {/* Status wysłanych odpowiedzi / potwierdzeń SMTP dla tej wiadomości lub sprawy */}
              {Array.isArray(selectedMessage.outgoingReplies) && selectedMessage.outgoingReplies.length > 0 && (
                <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-700 space-y-2">
                  <div className="text-xs font-bold text-neutral-700 dark:text-neutral-200 flex items-center gap-1.5">
                    <Send size={13} className="text-orange-500" />
                    Status wysłanych odpowiedzi i pism SMTP ({selectedMessage.outgoingReplies.length}):
                  </div>
                  <div className="space-y-1.5">
                    {selectedMessage.outgoingReplies.map((rep) => (
                      <div
                        key={rep.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200/80 dark:border-neutral-700 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {rep.success ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 shrink-0">
                              <CheckCircle2 size={11} /> Wysłano poprawnie (SMTP)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300 shrink-0">
                              <XCircle size={11} /> Błąd wysyłki SMTP
                            </span>
                          )}
                          <span className="font-semibold truncate text-neutral-800 dark:text-neutral-200">{rep.subject}</span>
                          <span className="text-[11px] text-neutral-400 truncate">→ {rep.to_address}</span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-neutral-400">
                          {rep.error_message && <span className="text-red-500 font-semibold">{rep.error_message}</span>}
                          <span>{rep.received_at ? fmtDate(rep.received_at) : ''}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Metadane nadawcy / odbiorcy */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-neutral-50 dark:bg-neutral-900/50 p-3.5 rounded-xl border border-neutral-200/70 dark:border-neutral-700">
                <div>
                  <span className="text-neutral-400 block text-[10px] uppercase font-bold">Od (Nadawca):</span>
                  <span className="font-semibold text-neutral-800 dark:text-neutral-100 flex items-center gap-1.5 mt-0.5">
                    <User size={13} className="text-emerald-500" />
                    {selectedMessage.from || selectedMessage.fromEmail || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-neutral-400 block text-[10px] uppercase font-bold">Data wpływu na serwer:</span>
                  <span className="font-semibold text-neutral-800 dark:text-neutral-100 flex items-center gap-1.5 mt-0.5">
                    <Clock size={13} className="text-emerald-500" />
                    {selectedMessage.date ? fmtDate(selectedMessage.date) : '-'}
                  </span>
                </div>
                <div>
                  <span className="text-neutral-400 block text-[10px] uppercase font-bold">Do (Odbiorca):</span>
                  <span className="font-medium text-neutral-700 dark:text-neutral-300 mt-0.5 block">
                    {selectedMessage.to || 'serwis@etagliwice.pl'}
                  </span>
                </div>
                <div>
                  <span className="text-neutral-400 block text-[10px] uppercase font-bold">Message-ID:</span>
                  <span className="font-mono text-[11px] text-neutral-500 truncate block mt-0.5">
                    {selectedMessage.messageId || '-'}
                  </span>
                </div>
              </div>

              {/* Wynik automatycznej analizy parsera (Tagi wyodrębnione z tematu i treści) */}
              <div className="p-3.5 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/70 dark:border-blue-800/50 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-blue-800 dark:text-blue-300">
                  <Tag size={14} />
                  Dane automatycznie rozpoznane przez parser zgłoszeń z tematu i treści:
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1">
                  <div className="bg-white dark:bg-neutral-800 p-2 rounded-lg border border-blue-100 dark:border-neutral-700">
                    <span className="text-[10px] text-neutral-400 block">Wykryty nr GW:</span>
                    <span className="font-mono font-bold text-neutral-800 dark:text-neutral-100">
                      {selectedMessage.analysis?.ticketNumber || 'Nowe zgłoszenie'}
                    </span>
                  </div>
                  <div className="bg-white dark:bg-neutral-800 p-2 rounded-lg border border-blue-100 dark:border-neutral-700">
                    <span className="text-[10px] text-neutral-400 block">Rozpoznany priorytet:</span>
                    <span className="font-bold text-neutral-800 dark:text-neutral-100">
                      {selectedMessage.analysis?.priority || 'P3'}
                    </span>
                  </div>
                  <div className="bg-white dark:bg-neutral-800 p-2 rounded-lg border border-blue-100 dark:border-neutral-700">
                    <span className="text-[10px] text-neutral-400 block">Wskazówka umowy / budowy:</span>
                    <span className="font-bold text-neutral-800 dark:text-neutral-100">
                      {selectedMessage.analysis?.contractHint || 'Brak'}
                    </span>
                  </div>
                  <div className="bg-white dark:bg-neutral-800 p-2 rounded-lg border border-blue-100 dark:border-neutral-700">
                    <span className="text-[10px] text-neutral-400 block">Lokalizacja / LK / km:</span>
                    <span className="font-bold text-neutral-800 dark:text-neutral-100">
                      {[
                        selectedMessage.analysis?.lineNumber && `LK ${selectedMessage.analysis.lineNumber}`,
                        selectedMessage.analysis?.kilometer && `km ${selectedMessage.analysis.kilometer}`,
                        selectedMessage.analysis?.locationHint
                      ].filter(Boolean).join(', ') || 'Brak'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Powiązana karta sprawy GW (jeśli istnieje) */}
              {selectedMessage.linkedTicket && (
                <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-3 flex-wrap">
                  <div className="space-y-0.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      Powiązana karta sprawy w module Gwarancji
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold font-mono text-neutral-900 dark:text-white">
                        {selectedMessage.linkedTicket.ticket_number}
                      </span>
                      <StatusBadge status={selectedMessage.linkedTicket.status} />
                      <PriorityBadge priority={selectedMessage.linkedTicket.priority} />
                      <span className="text-xs text-neutral-600 dark:text-neutral-300">
                        {selectedMessage.linkedTicket.title}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => navigate(`/warranty/tickets/${selectedMessage.linkedTicket.id}`)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    Przejdź do karty sprawy <ExternalLink size={13} />
                  </button>
                </div>
              )}

              {/* Treść wiadomości w ramce klienta pocztowego */}
              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-700 overflow-hidden">
                <div className="bg-neutral-900 text-white px-4 py-3 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-full bg-emerald-600 flex items-center justify-center font-bold text-xs">
                      {(selectedMessage.from || 'N').charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="font-bold">{selectedMessage.from || selectedMessage.fromEmail}</div>
                      <div className="text-[10px] text-neutral-300">Do: {selectedMessage.to || 'serwis@etagliwice.pl'}</div>
                    </div>
                  </div>
                  <span className="text-[11px] text-neutral-300">{selectedMessage.date ? fmtDate(selectedMessage.date) : ''}</span>
                </div>
                <pre className="p-5 bg-white dark:bg-neutral-900 text-xs font-sans whitespace-pre-wrap text-neutral-800 dark:text-neutral-100 leading-relaxed max-h-[380px] overflow-y-auto">
                  {selectedMessage.textBody || '(Brak treści tekstowej w wiadomości)'}
                </pre>
              </div>

              {/* Załączniki w wiadomości */}
              {selectedMessage.attachments?.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-600 dark:text-neutral-300 mb-2">
                    <Paperclip size={14} />
                    Załączniki w wiadomości ({selectedMessage.attachments.length}):
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedMessage.attachments.map((att, idx) => (
                      <div
                        key={idx}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-700 text-xs text-neutral-800 dark:text-neutral-200"
                      >
                        <Paperclip size={12} className="text-emerald-500" />
                        <span className="font-medium">{att.filename}</span>
                        <span className="text-[10px] text-neutral-400">
                          ({Math.round((att.size || 0) / 1024)} KB)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Modal odpowiedzi na e-mail */}
      {replyMessage && (
        <InboxReplyModal
          message={replyMessage}
          onClose={() => setReplyMessage(null)}
          onSuccess={() => {
            setReplyMessage(null);
            loadInbox(true);
          }}
        />
      )}

      {/* Modal weryfikacji i edycji danych przed utworzeniem zgłoszenia z e-maila */}
      {createModalMsg && (
        <CreateTicketFromEmailModal
          message={createModalMsg}
          meta={meta}
          me={me}
          onClose={() => setCreateModalMsg(null)}
          onCreated={async (ticket) => {
            setCreateModalMsg(null);
            await loadInbox(false);
            if (ticket?.id) {
              navigate(`/warranty/tickets/${ticket.id}`);
            }
          }}
        />
      )}
    </div>
  );
}

function CreateTicketFromEmailModal({ message, meta, me, onClose, onCreated }) {
  const analysis = message.analysis || {};
  const [mode, setMode] = useState(analysis.ticketNumber ? 'attach' : 'new'); // 'new' | 'attach'
  const [existingTickets, setExistingTickets] = useState([]);
  const [devices, setDevices] = useState([]);
  const [selectedExistingTicketNo, setSelectedExistingTicketNo] = useState(analysis.ticketNumber || '');
  const [submitting, setSubmitting] = useState(false);

  const currentUserId = me?.id || me?.user?.id || '';
  const currentUserName = (me?.full_name && me?.full_name.trim()) || (me?.user?.full_name && me?.user?.full_name.trim()) || me?.name || me?.user?.name || '';
  const currentUserLogin = me?.username || me?.user?.username || '';
  const currentUserDisplay = (currentUserName && currentUserName !== currentUserLogin)
    ? `${currentUserName} (${currentUserLogin})`
    : (currentUserName || currentUserLogin || 'ja');

  const [form, setForm] = useState({
    title: analysis.cleanTitle || message.subject || '',
    priority: analysis.priority || 'P3',
    contract_id: '',
    device_id: '',
    product_id: '',
    station_location: analysis.locationHint || analysis.stationName || '',
    line_number: analysis.lineNumber || '',
    kilometer: analysis.kilometer || '',
    branch: analysis.branch || '',
    traffic_impact: analysis.trafficImpact || '',
    reporter: analysis.reporter || message.from || message.fromEmail || '',
    contact_person: analysis.contactPerson || message.from || '',
    pkp_unit: analysis.pkpUnit || '',
    owner_id: currentUserId ? String(currentUserId) : '',
    description: analysis.cleanBody || message.textBody || ''
  });

  useEffect(() => {
    if (currentUserId && !form.owner_id) {
      setForm((prev) => ({ ...prev, owner_id: String(currentUserId) }));
    }
  }, [currentUserId]);

  useEffect(() => {
    // Spróbuj dopasować umowę po wskazówce contractHint
    if (analysis.contractHint && Array.isArray(meta?.contracts)) {
      const hint = String(analysis.contractHint).toLowerCase();
      const matched = meta.contracts.find(
        (c) =>
          String(c.contract_number || '').toLowerCase().includes(hint) ||
          String(c.construction_number || '').toLowerCase().includes(hint) ||
          String(c.task_name || '').toLowerCase().includes(hint)
      );
      if (matched) {
        setForm((prev) => ({
          ...prev,
          contract_id: String(matched.id),
          pkp_unit: prev.pkp_unit || matched.pkp_unit || ''
        }));
      }
    }

    // Pobierz listę urządzeń/produktów oraz otwartych zgłoszeń (do ewentualnego podpięcia)
    wApi.get('/devices').then((res) => {
      const list = Array.isArray(res.data) ? res.data : [];
      setDevices(list);
      if (analysis.serialNumber || analysis.deviceHint) {
        const sn = String(analysis.serialNumber || '').toLowerCase();
        const dh = String(analysis.deviceHint || '').toLowerCase();
        const dev = list.find(
          (d) =>
            (sn && String(d.serial_number || '').toLowerCase().includes(sn)) ||
            (dh && String(d.name || '').toLowerCase().includes(dh))
        );
        if (dev) {
          setForm((prev) => ({
            ...prev,
            device_id: String(dev.id),
            product_id: dev.product_id ? String(dev.product_id) : prev.product_id,
            contract_id: prev.contract_id || (dev.contract_id ? String(dev.contract_id) : '')
          }));
        }
      }
    }).catch(() => { });

    wApi.get('/tickets').then((res) => {
      if (Array.isArray(res.data)) setExistingTickets(res.data.slice(0, 100));
    }).catch(() => { });
  }, [analysis.contractHint, analysis.serialNumber, analysis.deviceHint, meta?.contracts]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (mode === 'attach' && !selectedExistingTicketNo) {
      return toast.error('Wybierz istniejące zgłoszenie GW, do którego chcesz dopiąć tę wiadomość.');
    }
    if (mode === 'new' && !form.title.trim() && !form.description.trim()) {
      return toast.error('Podaj tytuł lub opis zgłoszenia.');
    }

    setSubmitting(true);
    try {
      const payload = mode === 'attach'
        ? { attach_to_ticket_number: selectedExistingTicketNo }
        : {
          ...form,
          contract_id: form.contract_id ? Number(form.contract_id) : null,
          device_id: form.device_id ? Number(form.device_id) : null,
          product_id: form.product_id ? Number(form.product_id) : null,
          owner_id: form.owner_id ? Number(form.owner_id) : null
        };

      const { data } = await wApi.post(`/email/inbox/${message.uid}/create-ticket`, payload);
      if (data?.ticket) {
        toast.success(
          mode === 'attach'
            ? `Dopięto wiadomość e-mail do sprawy ${data.ticket.ticket_number}`
            : `Utworzono nowe zgłoszenie gwarancyjne: ${data.ticket.ticket_number}`
        );
        onCreated(data.ticket);
      } else {
        toast.error('Nie udało się przetworzyć wiadomości e-mail.');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd tworzenia zgłoszenia z e-maila');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between bg-emerald-50/70 dark:bg-emerald-950/30">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center text-white shadow-xs">
              <PlusCircle size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
                Rejestracja zgłoszenia z wiadomości e-mail (UID #{message.uid})
              </h3>
              <p className="text-[11px] text-neutral-600 dark:text-neutral-300">
                Pola zostały automatycznie wypełnione przez parser. Zweryfikuj je i popraw przed utworzeniem sprawy, jeśli nadawca błędnie sformatował wiadomość.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Lewa kolumna: Edytowalny formularz zgłoszenia */}
            <div className="lg:col-span-7 space-y-4">
              {/* Wybór trybu: Nowe zgłoszenie vs Dopięcie do istniejącej sprawy */}
              <div className="flex items-center gap-2 p-1.5 rounded-xl bg-neutral-100 dark:bg-neutral-800">
                <button
                  type="button"
                  onClick={() => setMode('new')}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 ${
                    mode === 'new'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/60'
                  }`}
                >
                  <Plus size={14} />
                  Utwórz nowe zgłoszenie GW
                </button>
                <button
                  type="button"
                  onClick={() => setMode('attach')}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 ${
                    mode === 'attach'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/60'
                  }`}
                >
                  <Link2 size={14} />
                  Dopnij do istniejącego zgłoszenia GW
                </button>
              </div>

              {mode === 'attach' ? (
                <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20 space-y-3">
                  <label className="block text-xs font-bold text-blue-900 dark:text-blue-200">
                    Wybierz istniejące zgłoszenie gwarancyjne, do którego należy dopiąć ten e-mail oraz jego załączniki:
                  </label>
                  <select
                    value={selectedExistingTicketNo}
                    onChange={(e) => setSelectedExistingTicketNo(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs font-semibold"
                    required
                  >
                    <option value="">— Wybierz sprawę GW z listy —</option>
                    {existingTickets.map((t) => (
                      <option key={t.id} value={t.ticket_number}>
                        {t.ticket_number} · [{t.priority}] {t.title} ({t.station_location || t.station || 'brak stacji'})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="sm:col-span-3">
                      <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300 block mb-1">
                        Tytuł / Przedmiot zgłoszenia *
                      </label>
                      <input
                        type="text"
                        value={form.title}
                        onChange={(e) => setForm({ ...form, title: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs font-semibold"
                        required
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300 block mb-1">
                        Priorytet *
                      </label>
                      <select
                        value={form.priority}
                        onChange={(e) => setForm({ ...form, priority: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs font-bold"
                      >
                        <option value="P1">P1 — Krytyczny</option>
                        <option value="P2">P2 — Wysoki</option>
                        <option value="P3">P3 — Standardowy</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300 block mb-1">
                        Kontrakt / Umowa (rozpoznano: {analysis.contractHint || 'brak'})
                      </label>
                      <select
                        value={form.contract_id}
                        onChange={(e) => {
                          const cid = e.target.value;
                          const cObj = (meta?.contracts || []).find((c) => String(c.id) === String(cid));
                          setForm({
                            ...form,
                            contract_id: cid,
                            pkp_unit: form.pkp_unit || cObj?.pkp_unit || ''
                          });
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs"
                      >
                        <option value="">— Auto / Utwórz na podstawie wskazówki ({analysis.contractHint || 'brak'}) —</option>
                        {(meta?.contracts || []).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.contract_number} — {c.task_name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300 block mb-1">
                        Urządzenie / Produkt ETA (S/N z maila: {analysis.serialNumber || 'brak'})
                      </label>
                      <select
                        value={form.device_id}
                        onChange={(e) => {
                          const did = e.target.value;
                          const dObj = devices.find((d) => String(d.id) === String(did));
                          setForm({
                            ...form,
                            device_id: did,
                            product_id: dObj?.product_id ? String(dObj.product_id) : form.product_id,
                            station_location: form.station_location || dObj?.station_location || ''
                          });
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs"
                      >
                        <option value="">— Auto-dopasowanie / Brak —</option>
                        {devices.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name} {d.serial_number ? `(S/N: ${d.serial_number})` : ''} {d.station_location ? `· ${d.station_location}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300 block mb-1">
                        Stacja / Obiekt / Lokalizacja
                      </label>
                      <input
                        type="text"
                        value={form.station_location}
                        onChange={(e) => setForm({ ...form, station_location: e.target.value })}
                        placeholder="np. Gliwice, nastawnia GLB"
                        className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300 block mb-1">
                        Linia kolejowa (LK)
                      </label>
                      <input
                        type="text"
                        value={form.line_number}
                        onChange={(e) => setForm({ ...form, line_number: e.target.value })}
                        placeholder="np. 137"
                        className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300 block mb-1">
                        Kilometraż (km)
                      </label>
                      <input
                        type="text"
                        value={form.kilometer}
                        onChange={(e) => setForm({ ...form, kilometer: e.target.value })}
                        placeholder="np. 24.450"
                        className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300 block mb-1">
                        Zgłaszający (e-mail / instytucja)
                      </label>
                      <input
                        type="text"
                        value={form.reporter}
                        onChange={(e) => setForm({ ...form, reporter: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300 block mb-1">
                        Osoba kontaktowa / telefon
                      </label>
                      <input
                        type="text"
                        value={form.contact_person}
                        onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300 block mb-1">
                        Jednostka PKP PLK (IZ / ISE)
                      </label>
                      <input
                        type="text"
                        value={form.pkp_unit}
                        onChange={(e) => setForm({ ...form, pkp_unit: e.target.value })}
                        placeholder="np. IZ Sosnowiec"
                        className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300 block mb-1">
                        Branża
                      </label>
                      <input
                        type="text"
                        value={form.branch}
                        onChange={(e) => setForm({ ...form, branch: e.target.value })}
                        placeholder="np. Automatyka (SRK) / Teletechnika"
                        className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300 block mb-1">
                        Wpływ na ruch kolejowy
                      </label>
                      <input
                        type="text"
                        value={form.traffic_impact}
                        onChange={(e) => setForm({ ...form, traffic_impact: e.target.value })}
                        placeholder="np. Brak utrudnień / Zagrożenie"
                        className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300 block mb-1">
                        Właściciel sprawy w ETA
                      </label>
                      <select
                        value={form.owner_id}
                        onChange={(e) => setForm({ ...form, owner_id: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs font-medium"
                      >
                        {currentUserId && (
                          <option value={String(currentUserId)}>
                            Przypisz do mnie: {currentUserDisplay}
                          </option>
                        )}
                        <option value="">— Brak przypisania (nieprzypisane) —</option>
                        {(meta?.users || []).filter((u) => String(u.id) !== String(currentUserId)).map((u) => {
                          const uFull = (u.full_name && u.full_name.trim()) || u.name;
                          const uLogin = u.username;
                          const label = (uFull && uFull !== uLogin)
                            ? `${uFull} (${uLogin})`
                            : (uFull || uLogin);
                          return (
                            <option key={u.id} value={String(u.id)}>
                              {label}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300 block mb-1">
                      Opis usterki / Treść zgłoszenia *
                    </label>
                    <textarea
                      rows={6}
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      className="w-full p-3 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs leading-relaxed"
                      required
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Prawa kolumna: Podgląd oryginalnej wiadomości e-mail */}
            <div className="lg:col-span-5 flex flex-col space-y-3 bg-neutral-50 dark:bg-neutral-800/50 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-700">
              <div className="text-xs font-bold text-neutral-700 dark:text-neutral-200 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5"><Mail size={13} className="text-emerald-600" /> Oryginalna wiadomość e-mail</span>
                <span className="text-[11px] font-normal text-neutral-400">{message.date ? fmtDate(message.date) : ''}</span>
              </div>
              <div className="text-xs space-y-1 bg-white dark:bg-neutral-900 p-3 rounded-xl border border-neutral-200 dark:border-neutral-700">
                <div><span className="text-neutral-400">Od:</span> <b className="text-neutral-800 dark:text-neutral-100">{message.from || message.fromEmail}</b></div>
                <div><span className="text-neutral-400">Temat:</span> <b className="text-neutral-800 dark:text-neutral-100">{message.subject}</b></div>
              </div>
              <div className="flex-1">
                <span className="text-[10px] uppercase font-bold text-neutral-400 block mb-1">Pełna treść wiadomości:</span>
                <pre className="p-3 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-xs font-sans whitespace-pre-wrap text-neutral-700 dark:text-neutral-200 max-h-[310px] overflow-y-auto leading-relaxed">
                  {message.textBody || '(Brak treści tekstowej)'}
                </pre>
              </div>
              {message.attachments?.length > 0 && (
                <div>
                  <span className="text-[10px] uppercase font-bold text-neutral-400 block mb-1">
                    Załączniki, które zostaną automatycznie podpięte ({message.attachments.length}):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {message.attachments.map((att, idx) => (
                      <span key={idx} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-[11px]">
                        <Paperclip size={11} className="text-emerald-500" />
                        {att.filename}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 mt-6 pt-4 border-t border-neutral-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200"
            >
              Anuluj
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 shadow-sm"
            >
              <CheckCircle2 size={15} />
              {submitting
                ? 'Zapisywanie zgłoszenia...'
                : mode === 'attach'
                  ? 'Dopnij wiadomość do wybranej sprawy'
                  : 'Zatwierdź i utwórz zgłoszenie GW'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function InboxReplyModal({ message, onClose, onSuccess }) {
  const [to, setTo] = useState(message.fromEmail || message.from || '');
  const [subject, setSubject] = useState(message.subject?.startsWith('Re:') ? message.subject : `Re: ${message.subject || ''}`);
  const [body, setBody] = useState(`Dzień dobry,\n\nw nawiązaniu do przesłanej korespondencji...\n\nZ poważaniem,\nZespół Obsługi Gwarancji ETA Sp. z o.o.\nul. Jasna 14, 44-100 Gliwice\n\n--- Zarejestrowana treść zgłoszenia ---\n${message.textBody || ''}`);

  const [selectedTicketAttIds, setSelectedTicketAttIds] = useState([]);
  const [newFiles, setNewFiles] = useState([]);
  const [showPicker, setShowPicker] = useState(false);
  const [sending, setSending] = useState(false);
  const fileInputRef = useRef(null);

  const ticket = message.linkedTicket || null;
  const ticketAttachments = ticket?.attachments || [];

  const combinedAtts = [
    ...ticketAttachments.filter((a) => selectedTicketAttIds.includes(a.id)).map((a) => ({
      name: a.original_name,
      size: a.file_size,
      isTicket: true,
      id: a.id
    })),
    ...newFiles.map((f, idx) => ({
      name: f.name,
      size: f.size,
      isTicket: false,
      idx
    }))
  ];

  const handleSend = async (e) => {
    e.preventDefault();
    if (!to.trim()) return toast.error('Podaj adres odbiorcy');
    if (!subject.trim()) return toast.error('Podaj temat');
    if (!body.trim()) return toast.error('Treść wiadomości nie może być pusta');

    setSending(true);
    try {
      if (newFiles.length > 0) {
        const fd = new FormData();
        fd.append('to', to.trim());
        fd.append('subject', subject.trim());
        fd.append('body', body);
        if (ticket?.id) fd.append('ticket_id', ticket.id);
        if (message.uid) fd.append('in_reply_to_uid', message.uid);
        fd.append('attachment_ids', JSON.stringify(selectedTicketAttIds));
        newFiles.forEach((f) => fd.append('files', f));
        await wApi.post('/email/reply', fd);
      } else {
        await wApi.post('/email/reply', {
          to: to.trim(),
          subject: subject.trim(),
          body,
          ticket_id: ticket?.id || null,
          in_reply_to_uid: message.uid || null,
          attachment_ids: selectedTicketAttIds
        });
      }
      toast.success(`Wysłano odpowiedź do ${to}` + (combinedAtts.length > 0 ? ` (z ${combinedAtts.length} załącznikami)` : ''));
      onSuccess();
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Błąd wysyłki');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between bg-neutral-50 dark:bg-neutral-800/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-orange-600 flex items-center justify-center text-white">
              <Reply size={16} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Odpowiedz na wiadomość e-mail</h3>
              <p className="text-[11px] text-neutral-500">Wysyłka przez oficjalne konto SMTP serwis@etagliwice.pl</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSend} className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] uppercase font-bold text-neutral-500 block mb-1">Do (Odbiorca):</label>
              <input
                type="email"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs font-semibold"
                placeholder="np. klient@pkp.pl"
                required
              />
            </div>
            <div>
              <label className="text-[10px] uppercase font-bold text-neutral-500 block mb-1">Temat:</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs font-semibold"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label className="text-[10px] uppercase font-bold text-neutral-500 block mb-1">Treść odpowiedzi:</label>
              <textarea
                rows={12}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="w-full p-3 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs font-mono leading-relaxed"
                required
              />
            </div>
            <div>
              <label className="text-[10px] uppercase font-bold text-orange-600 dark:text-orange-400 block mb-1 flex items-center gap-1.5">
                <Eye size={12} className="text-orange-600" /> Podgląd graficzny wysyłanego e-maila:
              </label>
              <iframe
                title="Podgląd odpowiedzi"
                srcDoc={buildClientStyledEmailHtml({ subject, body, ticket, attachments: combinedAtts })}
                className="w-full h-[280px] rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900 shadow-inner"
              />
            </div>
          </div>

          {/* Sekcja załączników */}
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50/70 dark:bg-neutral-900/40 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Paperclip size={15} className="text-orange-600 dark:text-orange-400" />
                <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
                  Załączniki do korespondencji ({combinedAtts.length})
                </span>
              </div>
              <div className="flex items-center gap-2">
                {ticketAttachments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPicker(!showPicker)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-100"
                  >
                    <FolderArchive size={13} />
                    {showPicker ? 'Ukryj dokumenty sprawy' : `Wybierz z dokumentów sprawy (${ticketAttachments.length})`}
                  </button>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      setNewFiles((prev) => [...prev, ...Array.from(e.target.files)]);
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-100"
                >
                  <UploadCloud size={13} />
                  Dodaj plik z dysku
                </button>
              </div>
            </div>

            {showPicker && ticketAttachments.length > 0 && (
              <div className="p-2.5 rounded-lg border border-orange-200 dark:border-orange-800 bg-orange-50/50 dark:bg-orange-950/20 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto">
                {ticketAttachments.map((att) => {
                  const isChecked = selectedTicketAttIds.includes(att.id);
                  return (
                    <label key={att.id} className="flex items-center gap-2 p-1.5 rounded-md bg-white dark:bg-neutral-800 border text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => {
                          setSelectedTicketAttIds((prev) =>
                            isChecked ? prev.filter((id) => id !== att.id) : [...prev, att.id]
                          );
                        }}
                        className="rounded text-emerald-600"
                      />
                      <span className="truncate flex-1 font-medium">{att.original_name}</span>
                      <span className="text-[10px] text-neutral-400 capitalize">{att.category || 'załącznik'}</span>
                    </label>
                  );
                })}
              </div>
            )}

            {combinedAtts.length > 0 ? (
              <div className="flex flex-wrap gap-2 pt-1">
                {combinedAtts.map((att, i) => (
                  <div key={i} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs">
                    <FileText size={13} className="text-emerald-600" />
                    <span className="font-semibold max-w-[200px] truncate">{att.name}</span>
                    {att.size && <span className="text-[10px] text-neutral-400">({(att.size / 1024).toFixed(1)} KB)</span>}
                    <span className={`text-[9px] px-1 py-0.2 rounded font-bold ${att.isTicket ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'}`}>
                      {att.isTicket ? 'Ze sprawy' : 'Nowy'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (att.isTicket) {
                          setSelectedTicketAttIds((prev) => prev.filter((id) => id !== att.id));
                        } else {
                          setNewFiles((prev) => prev.filter((_, idx) => idx !== att.idx));
                        }
                      }}
                      className="text-neutral-400 hover:text-red-500 ml-1"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-neutral-400 italic">Brak załączników wybranych do tej odpowiedzi.</p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200"
            >
              Anuluj
            </button>
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-bold bg-orange-600 hover:bg-orange-700 text-white disabled:opacity-50 shadow-sm"
            >
              <Send size={14} />
              {sending ? 'Wysyłanie przez SMTP...' : 'Wyślij odpowiedź teraz'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

