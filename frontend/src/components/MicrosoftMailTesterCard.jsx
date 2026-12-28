import React, { useState, useEffect } from 'react';
import {
  Mail,
  Send,
  Key,
  CheckCircle2,
  RefreshCw,
  Inbox,
  Save,
  Eye,
  EyeOff,
  LayoutDashboard,
  ShieldCheck
} from 'lucide-react';
import axios from 'axios';
import toast from 'react-hot-toast';
import API_URL from '../config';

const DEFAULT_DASHBOARD_CFG = {
  tenantId: '',
  clientId: '',
  clientSecret: '',
  mailbox: ''
};

const DEFAULT_WARRANTY_CFG = {
  tenantId: '',
  clientId: '',
  clientSecret: '',
  mailbox: ''
};

const DEFAULT_INQUIRIES_CFG = {
  tenantId: '',
  clientId: '',
  clientSecret: '',
  mailbox: ''
};

const MicrosoftMailTesterCard = ({ onEmailSent }) => {
  const [activeTarget, setActiveTarget] = useState('dashboard'); // 'dashboard' | 'warranty' | 'inquiries'
  const [mailProvider, setMailProvider] = useState('graph');
  const [configs, setConfigs] = useState({
    dashboard: DEFAULT_DASHBOARD_CFG,
    warranty: DEFAULT_WARRANTY_CFG,
    inquiries: DEFAULT_INQUIRIES_CFG
  });
  const [showSecret, setShowSecret] = useState(false);

  const [recipientEmail, setRecipientEmail] = useState('');
  const [subject, setSubject] = useState('Test poczty Microsoft Exchange (Graph API) - Dashboard ETA');
  const [customMessage, setCustomMessage] = useState('');

  const [testingToken, setTestingToken] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [testingInbox, setTestingInbox] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  const [tokenResult, setTokenResult] = useState(null);
  const [sendSuccessResult, setSendSuccessResult] = useState(null);
  const [inboxMessages, setInboxMessages] = useState(null);
  const [lastError, setLastError] = useState(null);

  useEffect(() => {
    axios
      .get(`${API_URL}/admin/microsoft-mail/config`)
      .then((res) => {
        if (res.data) {
          if (res.data.mailProvider) setMailProvider(res.data.mailProvider);
          setConfigs((prev) => ({
            dashboard: {
              ...prev.dashboard,
              ...(res.data.dashboard || {
                tenantId: res.data.tenantId,
                clientId: res.data.clientId,
                clientSecret: res.data.clientSecret,
                mailbox: res.data.mailbox
              })
            },
            warranty: {
              ...prev.warranty,
              ...(res.data.warranty || {})
            },
            inquiries: {
              ...prev.inquiries,
              ...(res.data.inquiries || {})
            }
          }));
        }
      })
      .catch(() => {});
  }, []);

  const currentConfig = configs[activeTarget];
  const updateCurrentConfig = (patch) => {
    setConfigs((prev) => ({
      ...prev,
      [activeTarget]: { ...prev[activeTarget], ...patch }
    }));
  };

  const handleSwitchTarget = (nextTarget) => {
    setActiveTarget(nextTarget);
    setTokenResult(null);
    setSendSuccessResult(null);
    setInboxMessages(null);
    setLastError(null);
    setSubject(
      nextTarget === 'warranty'
        ? 'Test poczty Microsoft Exchange (Graph API) - ETA Gwarancje'
        : nextTarget === 'inquiries'
        ? 'Test poczty Microsoft Exchange (Graph API) - ETA Zapytania ofertowe'
        : 'Test poczty Microsoft Exchange (Graph API) - Dashboard ETA'
    );
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    setLastError(null);
    try {
      const { data } = await axios.post(`${API_URL}/admin/microsoft-mail/save-config`, {
        target: activeTarget,
        ...currentConfig
      });
      toast.success(data.message || 'Zapisano konfigurację Microsoft 365');
    } catch (err) {
      const msg = err.response?.data?.message || 'Błąd zapisu konfiguracji';
      setLastError(msg);
      toast.error(msg);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestToken = async () => {
    setTestingToken(true);
    setLastError(null);
    setTokenResult(null);
    try {
      const { data } = await axios.post(`${API_URL}/admin/microsoft-mail/test-token`, {
        target: activeTarget,
        ...currentConfig
      });
      setTokenResult(data);
      toast.success(data.message || 'Uzyskano token OAuth2 z Microsoft Entra!');
    } catch (err) {
      const msg = err.response?.data?.message || 'Błąd autoryzacji OAuth2 Microsoft';
      setLastError(msg);
      toast.error('Błąd autoryzacji Microsoft Entra ID');
    } finally {
      setTestingToken(false);
    }
  };

  const handleSendTestEmail = async (e) => {
    e.preventDefault();
    if (!recipientEmail.trim()) {
      return toast.error('Podaj adres e-mail odbiorcy do testu');
    }
    setSendingEmail(true);
    setLastError(null);
    setSendSuccessResult(null);
    try {
      const { data } = await axios.post(`${API_URL}/admin/microsoft-mail/send-test`, {
        target: activeTarget,
        ...currentConfig,
        to: recipientEmail.trim(),
        subject,
        message: customMessage
      });
      setSendSuccessResult(data);
      toast.success(data.message || 'Wysłano testowy e-mail przez Microsoft Exchange!');
      try {
        if (onEmailSent) onEmailSent();
      } catch {}
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Błąd wysyłki przez Microsoft Graph API';
      setLastError(msg);
      toast.error('Nie udało się wysłać wiadomości przez Microsoft Graph');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleTestInbox = async () => {
    setTestingInbox(true);
    setLastError(null);
    setInboxMessages(null);
    try {
      const { data } = await axios.post(`${API_URL}/admin/microsoft-mail/test-inbox`, {
        target: activeTarget,
        ...currentConfig
      });
      setInboxMessages(data.messages || []);
      toast.success(data.message || 'Pobrano wiadomości ze skrzynki Microsoft 365!');
    } catch (err) {
      const msg = err.response?.data?.message || 'Błąd odczytu skrzynki Microsoft Graph';
      setLastError(msg);
      toast.error('Nie udało się odczytać skrzynki przez Graph API');
    } finally {
      setTestingInbox(false);
    }
  };

  const isWarranty = activeTarget === 'warranty';
  const isInquiries = activeTarget === 'inquiries';
  const targetLabel = isWarranty ? 'Gwarancje' : isInquiries ? 'Oferty' : 'Dashboard';

  return (
    <div className="bg-white dark:bg-neutral-800 rounded-xl border border-indigo-200 dark:border-indigo-900/60 shadow-sm p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-100 dark:border-neutral-700 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Mail className="text-indigo-600 dark:text-indigo-400" size={20} />
            <h3 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
              Poczta Microsoft 365 / Exchange Online (Graph API)
            </h3>
            <span className="px-2.5 py-0.5 text-[11px] font-bold uppercase rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
              {mailProvider !== 'smtp' ? 'Aktywny: Exchange Graph' : 'Tryb: SMTP (Fallback)'}
            </span>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Konfiguracja i testy wysyłki oraz odbioru poczty przez Microsoft Graph API osobno dla modułu <strong>Dashboard ETA</strong>, <strong>ETA Gwarancje</strong> oraz <strong>Zapytania ofertowe</strong>.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSaveConfig}
          disabled={savingConfig}
          className="px-3.5 py-2 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-800 dark:text-neutral-100 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors self-start sm:self-auto"
        >
          <Save size={14} />
          {savingConfig ? 'Zapisywanie...' : `Zapisz parametry (${targetLabel})`}
        </button>
      </div>

      {/* Przełącznik modułu: Dashboard vs Gwarancje vs Oferty */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => handleSwitchTarget('dashboard')}
          className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 border transition-colors ${
            activeTarget === 'dashboard'
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
              : 'bg-neutral-50 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800'
          }`}
        >
          <LayoutDashboard size={15} />
          Dashboard ETA ({configs.dashboard.mailbox || 'dashboard@etagliwice.pl'})
        </button>

        <button
          type="button"
          onClick={() => handleSwitchTarget('warranty')}
          className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 border transition-colors ${
            isWarranty
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
              : 'bg-neutral-50 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800'
          }`}
        >
          <ShieldCheck size={15} />
          ETA Gwarancje ({configs.warranty.mailbox || 'serwis@etagliwice.pl'})
        </button>

        <button
          type="button"
          onClick={() => handleSwitchTarget('inquiries')}
          className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 border transition-colors ${
            isInquiries
              ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
              : 'bg-neutral-50 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800'
          }`}
        >
          <Mail size={15} />
          Zapytania ofertowe ({configs.inquiries.mailbox || 'oferty@etagliwice.pl'})
        </button>
      </div>

      {/* Konfiguracja OAuth2 Microsoft Entra */}
      <form onSubmit={(e) => e.preventDefault()} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-[11px] font-semibold uppercase text-neutral-500 dark:text-neutral-400 mb-1">
            MICROSOFT_TENANT_ID
          </label>
          <input
            type="text"
            autoComplete="off"
            value={currentConfig.tenantId}
            onChange={(e) => updateCurrentConfig({ tenantId: e.target.value })}
            className="w-full px-3 py-2 text-xs font-mono bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold uppercase text-neutral-500 dark:text-neutral-400 mb-1">
            MICROSOFT_CLIENT_ID
          </label>
          <input
            type="text"
            autoComplete="off"
            value={currentConfig.clientId}
            onChange={(e) => updateCurrentConfig({ clientId: e.target.value })}
            className="w-full px-3 py-2 text-xs font-mono bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold uppercase text-neutral-500 dark:text-neutral-400 mb-1">
            MICROSOFT_CLIENT_SECRET (Value)
          </label>
          <div className="relative">
            <input
              type={showSecret ? 'text' : 'password'}
              autoComplete="new-password"
              value={currentConfig.clientSecret}
              onChange={(e) => updateCurrentConfig({ clientSecret: e.target.value })}
              className="w-full px-3 py-2 pr-8 text-xs font-mono bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100"
            />
            <button
              type="button"
              onClick={() => setShowSecret(!showSecret)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
            >
              {showSecret ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
        </div>
        <div>
          <label className="block text-[11px] font-semibold uppercase text-neutral-500 dark:text-neutral-400 mb-1">
            {isWarranty ? 'SKRZYNKA GWARANCJI' : isInquiries ? 'SKRZYNKA OFERTOWA' : 'SKRZYNKA DASHBOARDU'}
          </label>
          <input
            type="email"
            autoComplete="off"
            value={currentConfig.mailbox}
            onChange={(e) => updateCurrentConfig({ mailbox: e.target.value })}
            className="w-full px-3 py-2 text-xs font-mono bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100"
          />
        </div>
      </form>

      {/* Przyciski diagnostyki tokenu i skrzynki */}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="button"
          onClick={handleTestToken}
          disabled={testingToken}
          className="px-4 py-2 bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-50"
        >
          {testingToken ? <RefreshCw size={14} className="animate-spin" /> : <Key size={14} />}
          1. Sprawdź połączenie OAuth2 (Token Microsoft)
        </button>

        <button
          type="button"
          onClick={handleTestInbox}
          disabled={testingInbox}
          className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-50"
        >
          {testingInbox ? <RefreshCw size={14} className="animate-spin" /> : <Inbox size={14} />}
          2. Testuj odczyt skrzynki Inbox ({currentConfig.mailbox})
        </button>
      </div>

      {/* Wynik testu tokenu */}
      {tokenResult && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
          <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">{tokenResult.message}</div>
            <div className="mt-1">
              Skrzynka: <code className="font-mono font-semibold">{tokenResult.mailbox}</code> | Uprawnienia aplikacji (Roles) w tokenie:{' '}
              <code className="font-mono font-semibold">
                {tokenResult.grantedRoles?.length
                  ? tokenResult.grantedRoles.join(', ')
                  : 'Brak nadanych Application Permissions (wymagane Mail.Send / Mail.Read)'}
              </code>
            </div>
          </div>
        </div>
      )}

      {/* Wynik wysyłki maila */}
      {sendSuccessResult && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
          <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">{sendSuccessResult.message}</div>
          </div>
        </div>
      )}

      {/* Komunikat błędu diagnostycznego */}
      {lastError && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 leading-relaxed">
          <div className="font-bold mb-1">Szczegóły odpowiedzi z Microsoft Entra / Graph API:</div>
          <div className="font-mono break-words">{lastError}</div>
        </div>
      )}

      {/* Formularz wysyłki testowego maila przez Microsoft Graph */}
      <form onSubmit={handleSendTestEmail} className="pt-3 border-t border-neutral-100 dark:border-neutral-700 space-y-3">
        <div className="text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-300">
          3. Wyślij testową wiadomość z {currentConfig.mailbox} ({isWarranty ? 'ETA Gwarancje' : 'Dashboard ETA'})
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
              Adres odbiorcy
            </label>
            <input
              type="email"
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              required
              placeholder="np. jan.kowalski@etagliwice.pl"
              className="w-full px-3.5 py-2 text-sm bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
              Temat wiadomości testowej
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-white"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={sendingEmail}
              className={`w-full py-2 px-4 text-white font-semibold rounded-lg text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50 h-[38px] ${
                isWarranty ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              {sendingEmail ? <RefreshCw size={15} className="animate-spin" /> : <Send size={15} />}
              {sendingEmail
                ? 'Wysyłanie przez Exchange...'
                : `Wyślij test (${isWarranty ? 'Gwarancje' : 'Dashboard'})`}
            </button>
          </div>
        </div>
      </form>

      {/* Podgląd pobranych wiadomości z Inbox (Graph API) */}
      {inboxMessages && (
        <div className="pt-3 border-t border-neutral-100 dark:border-neutral-700 space-y-2">
          <div className="text-xs font-bold uppercase text-neutral-600 dark:text-neutral-300">
            Ostatnie wiadomości w skrzynce {currentConfig.mailbox} ({inboxMessages.length}):
          </div>
          {inboxMessages.length === 0 ? (
            <p className="text-xs text-neutral-500">Skrzynka odbiorcza w Microsoft 365 jest obecnie pusta.</p>
          ) : (
            <div className="space-y-1.5">
              {inboxMessages.map((m) => (
                <div
                  key={m.id}
                  className="p-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                      {m.subject}
                    </div>
                    <div className="text-neutral-500 truncate">
                      Od: {m.from} — {m.preview}
                    </div>
                  </div>
                  <div className="text-[11px] font-mono text-neutral-400 shrink-0">
                    {m.receivedAt ? new Date(m.receivedAt).toLocaleString('pl-PL') : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default MicrosoftMailTesterCard;
