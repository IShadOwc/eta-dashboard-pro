import React, { useState, useEffect } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  X, Mail, Paperclip, Upload, Trash2, CheckCircle2, AlertCircle,
  ShoppingCart, Link2, Search, Settings, Cpu, Plus, Eye, Download, RefreshCw, MapPin, ExternalLink
} from 'lucide-react';
import API_URL from '../../config';

const getAuthHeaders = () => {
  const token = localStorage.getItem('token');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export const formatBytes = (bytes = 0) => {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
};

export const buildAttachmentUrl = (attId, inline = false) => {
  const token = localStorage.getItem('token');
  const q = new URLSearchParams();
  if (inline) q.set('inline', '1');
  if (token) q.set('token', token);
  return `${API_URL}/inquiries/attachments/${attId}?${q.toString()}`;
};

export const isPreviewableMime = (mime = '', name = '') => {
  const m = String(mime || '').toLowerCase();
  const n = String(name || '').toLowerCase();
  return (
    m.startsWith('image/') ||
    m === 'application/pdf' ||
    n.endsWith('.pdf') ||
    /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(n)
  );
};

// ============================================================
// 1. MODAL: Nowy wątek (zapytanie / nowa wiadomość / test lokalny)
// ============================================================
export const NewInquiryModal = ({ open, onClose, clients = [], deviceCatalog = [], mailboxConfigured, onCreated }) => {
  const [direction, setDirection] = useState('inbound');
  const [subject, setSubject] = useState('');
  const [senderName, setSenderName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [clientId, setClientId] = useState('');
  const [priority, setPriority] = useState('normalny');
  const [replyAsMode, setReplyAsMode] = useState('user_signature');
  const [bodyText, setBodyText] = useState('');
  const [selectedDevices, setSelectedDevices] = useState([]);
  const [files, setFiles] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const toggleDevice = (code) => {
    setSelectedDevices((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleClientPick = (id) => {
    setClientId(id);
    const c = clients.find((item) => String(item.id) === String(id));
    if (c) {
      if (!senderName) setSenderName(c.company_name || c.name || '');
      if (!senderEmail && c.email) setSenderEmail(c.email);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!subject.trim()) return toast.error('Podaj temat zapytania.');
    if (!bodyText.trim() && files.length === 0) return toast.error('Wpisz treść lub dodaj załącznik.');

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('direction', direction);
      fd.append('subject', subject.trim());
      fd.append('sender_name', senderName.trim());
      fd.append('sender_email', senderEmail.trim());
      if (clientId) fd.append('client_id', clientId);
      fd.append('priority', priority);
      fd.append('reply_as_mode', replyAsMode);
      fd.append('body_text', bodyText);
      if (selectedDevices.length > 0) fd.append('device_codes', selectedDevices.join(','));
      files.forEach((f) => fd.append('attachments', f));

      const { data } = await axios.post(`${API_URL}/inquiries`, fd, {
        headers: { ...getAuthHeaders(), 'Content-Type': 'multipart/form-data' }
      });

      toast.success(`Utworzono wątek ${data.ticket_number}`);
      if (direction === 'outbound' && !data.mailbox_configured) {
        toast('Zapisano lokalnie — skrzynka Exchange nie jest jeszcze podłączona.', { icon: 'ℹ️' });
      }
      onCreated?.(data.id);
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Nie udało się utworzyć wątku.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
      <div className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-700 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-700">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary-100 dark:bg-primary-900/40 text-primary-600 dark:text-primary-400 flex items-center justify-center">
              <Mail size={18} />
            </div>
            <div>
              <h3 className="font-semibold text-neutral-900 dark:text-white">Nowy wątek ofertowy</h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Rejestracja zapytania (np. telefonicznego / testowego) lub wysłanie nowej oferty
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 bg-neutral-100 dark:bg-neutral-900 rounded-xl">
            <button
              type="button"
              onClick={() => setDirection('inbound')}
              className={`py-2 px-3 rounded-lg text-sm font-medium transition-all ${
                direction === 'inbound'
                  ? 'bg-white dark:bg-neutral-800 text-primary-600 dark:text-primary-400 shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              Przychodzące zapytanie (od klienta)
            </button>
            <button
              type="button"
              onClick={() => setDirection('outbound')}
              className={`py-2 px-3 rounded-lg text-sm font-medium transition-all ${
                direction === 'outbound'
                  ? 'bg-white dark:bg-neutral-800 text-primary-600 dark:text-primary-400 shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              Wychodząca wiadomość (do klienta)
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Klient z bazy (opcjonalnie)
              </label>
              <select
                value={clientId}
                onChange={(e) => handleClientPick(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
              >
                <option value="">— Auto-dopasuj po e-mailu —</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name || c.name} {c.email ? `(${c.email})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Priorytet
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
              >
                <option value="niski">Niski</option>
                <option value="normalny">Normalny</option>
                <option value="wysoki">Wysoki</option>
                <option value="pilny">Pilny</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                {direction === 'inbound' ? 'Nazwa nadawcy / firmy' : 'Nazwa odbiorcy'}
              </label>
              <input
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="np. Jan Kowalski / PKP PLK"
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Adres e-mail
              </label>
              <input
                type="email"
                value={senderEmail}
                onChange={(e) => setSenderEmail(e.target.value)}
                placeholder="np. jan.kowalski@firma.pl"
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
              Temat zapytania *
            </label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="np. Zapytanie ofertowe: EZP-1 + EDFR-10 dla linii 137"
              className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
            />
          </div>

          {direction === 'outbound' && (
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Tryb wysyłki {!mailboxConfigured && '(skrzynka niepodłączona — zapis lokalny)'}
              </label>
              <select
                value={replyAsMode}
                onChange={(e) => setReplyAsMode(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
              >
                <option value="user_signature">Ze skrzynki ofertowej z moim podpisem i Reply-To</option>
                <option value="mailbox">Bezpośrednio ze wspólnej skrzynki ofertowej</option>
                <option value="user_mailbox">Bezpośrednio z mojego konta Exchange (wymaga SendAs)</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
              Treść wiadomości *
            </label>
            <textarea
              rows={5}
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              placeholder="System automatycznie wykryje urządzenia z treści i nazw plików (np. EZP-1, EDFR-10, EGSL)..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 resize-y"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1.5">
              Ręczne tagi urządzeń (opcjonalne — wykrywanie działa też automatycznie)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {deviceCatalog.slice(0, 14).map((d) => {
                const active = selectedDevices.includes(d.device_code);
                return (
                  <button
                    key={d.device_code}
                    type="button"
                    onClick={() => toggleDevice(d.device_code)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-primary-600 text-white border-primary-600'
                        : 'bg-neutral-50 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:border-primary-400'
                    }`}
                  >
                    {d.device_code}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1.5">
              Załączniki (PDF, DWG, XLSX, obrazy...)
            </label>
            <label className="flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed border-neutral-300 dark:border-neutral-600 rounded-xl cursor-pointer hover:border-primary-500 transition-colors text-sm text-neutral-600 dark:text-neutral-300">
              <Upload size={16} />
              <span>Wybierz pliki z dysku</span>
              <input
                type="file"
                multiple
                className="hidden"
                onChange={(e) => setFiles((prev) => [...prev, ...Array.from(e.target.files || [])])}
              />
            </label>
            {files.length > 0 && (
              <div className="mt-2 space-y-1">
                {files.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-900 text-xs"
                  >
                    <span className="truncate flex items-center gap-1.5">
                      <Paperclip size={12} /> {f.name} ({formatBytes(f.size)})
                    </span>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-rose-500 hover:text-rose-600 ml-2"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-700">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700"
            >
              Anuluj
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-primary-600 hover:bg-primary-700 text-white disabled:opacity-50"
            >
              {submitting ? 'Zapisywanie...' : direction === 'outbound' ? 'Utwórz i wyślij' : 'Utwórz wątek'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================
// 2. MODAL: Utwórz zamówienie z zapytania (N:M — można wiele!)
// ============================================================
export const CreateOrderFromInquiryModal = ({ open, onClose, thread, clients = [], onCreated }) => {
  const defaultDevice = thread?.device_tags?.[0]?.device_code || '';
  const [name, setName] = useState(defaultDevice);
  const [orderNumber, setOrderNumber] = useState('');
  const [commissionNumber, setCommissionNumber] = useState('');
  const [orderDate, setOrderDate] = useState(new Date().toISOString().slice(0, 10));
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [clientId, setClientId] = useState(thread?.client_id || '');
  const [recipientId, setRecipientId] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open && thread) {
      setName(thread.device_tags?.[0]?.device_code || '');
      setClientId(thread.client_id || '');
      setRecipientId('');
      setNotes('');
      setOrderNumber('');
      setCommissionNumber('');
      setCity(thread.client?.city || '');
      setAddress('');
    }
  }, [open, thread]);

  if (!open || !thread) return null;

  const fullAddressQuery = [address, city].map((s) => String(s || '').trim()).filter(Boolean).join(', ');
  const mapsUrl = fullAddressQuery
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddressQuery)}`
    : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || !orderNumber.trim()) {
      return toast.error('Podaj nazwę urządzenia oraz numer zamówienia.');
    }
    setSubmitting(true);
    try {
      const { data } = await axios.post(
        `${API_URL}/inquiries/${thread.id}/create-order`,
        {
          name: name.trim(),
          order_number: orderNumber.trim(),
          commission_number: commissionNumber.trim() || null,
          order_date: orderDate,
          city: city.trim() || null,
          address: address.trim() || null,
          client_id: clientId ? Number(clientId) : null,
          recipient_id: recipientId ? Number(recipientId) : null,
          notes: notes.trim() || null
        },
        { headers: getAuthHeaders() }
      );
      toast.success(`Utworzono i podpięto zamówienie ${data.order.order_number}`);
      onCreated?.(data.order);
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd tworzenia zamówienia.');
    } finally {
      setSubmitting(false);
    }
  };

  const clientList = clients.filter((c) => c.type !== 'odbiorca');
  const recipientList = clients.filter((c) => c.type === 'odbiorca');
  const effectiveClients = clientList.length > 0 ? clientList : clients;
  const effectiveRecipients = recipientList.length > 0 ? recipientList : clients;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
      <div className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-700 w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-700">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <ShoppingCart size={18} />
            </div>
            <div>
              <h3 className="font-semibold text-neutral-900 dark:text-white">Utwórz zamówienie z zapytania</h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Możesz dodać wiele osobnych zamówień do jednego wątku (np. EZP-1 i EDFR-10)
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-3.5">
          {thread.device_tags?.length > 0 && (
            <div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400 mb-1">Szybki wybór z wykrytych urządzeń:</div>
              <div className="flex flex-wrap gap-1.5">
                {thread.device_tags.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setName(t.device_code)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                      name === t.device_code
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-neutral-100 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    {t.device_code}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Nazwa urządzenia / zamówienia *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="np. EZP-1"
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Numer zamówienia *
              </label>
              <input
                type="text"
                required
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="np. ZAM/2027/001"
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Numer zlecenia
              </label>
              <input
                type="text"
                value={commissionNumber}
                onChange={(e) => setCommissionNumber(e.target.value)}
                placeholder="opcjonalnie"
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Data zamówienia
              </label>
              <input
                type="date"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">Klient (Zamawiający)</label>
              <select
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
              >
                <option value="">— Wybierz klienta —</option>
                {effectiveClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name || c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">Odbiorca</label>
              <select
                value={recipientId}
                onChange={(e) => setRecipientId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
              >
                <option value="">— Wybierz odbiorcę (opcjonalnie) —</option>
                {effectiveRecipients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name || c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">Miasto</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="np. Gliwice"
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300">Dokładny adres</label>
                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-medium text-primary-600 dark:text-primary-400 hover:underline flex items-center gap-1"
                  >
                    <MapPin size={11} /> Google Maps <ExternalLink size={10} />
                  </a>
                )}
              </div>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="np. ul. Jasna 14, 44-100"
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">Uwagi</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Opcjonalne uwagi do zamówienia..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 resize-y"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-700">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600"
            >
              Anuluj
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
            >
              {submitting ? 'Tworzenie...' : 'Utwórz i podepnij'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================
// 3. MODAL: Podepnij istniejące zamówienie (N:M)
// ============================================================
export const LinkExistingOrderModal = ({ open, onClose, threadId, alreadyLinkedIds = [], onLinked }) => {
  const [orders, setOrders] = useState([]);
  const [search, setSearch] = useState('');
  const [onlyFrom2027, setOnlyFrom2027] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    axios
      .get(`${API_URL}/orders`, { headers: getAuthHeaders() })
      .then((res) => setOrders(Array.isArray(res.data) ? res.data : res.data?.orders || []))
      .catch(() => toast.error('Nie udało się pobrać listy zamówień.'))
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const filtered = orders.filter((o) => {
    if (alreadyLinkedIds.includes(o.id)) return false;
    if (onlyFrom2027) {
      const yr = o.order_date ? Number(String(o.order_date).slice(0, 4)) : 0;
      if (yr < 2027) return false;
    }
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      String(o.order_number || '').toLowerCase().includes(q) ||
      String(o.name || '').toLowerCase().includes(q) ||
      String(o.city || '').toLowerCase().includes(q) ||
      String(o.client?.name || o.client?.company_name || '').toLowerCase().includes(q)
    );
  });

  const handleLink = async (orderId) => {
    try {
      await axios.post(
        `${API_URL}/inquiries/${threadId}/orders`,
        { order_id: orderId },
        { headers: getAuthHeaders() }
      );
      toast.success('Powiązano zamówienie z wątkiem.');
      onLinked?.();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd podpinania zamówienia.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
      <div className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-700 w-full max-w-lg max-h-[80vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-700">
          <div className="flex items-center gap-2">
            <Link2 size={18} className="text-primary-600" />
            <h3 className="font-semibold text-neutral-900 dark:text-white">Podepnij istniejące zamówienie</h3>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700">
            <X size={18} />
          </button>
        </div>

        <div className="p-4 border-b border-neutral-200 dark:border-neutral-700 space-y-2">
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Szukaj po numerze, urządzeniu, mieście, kliencie..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyFrom2027}
              onChange={(e) => setOnlyFrom2027(e.target.checked)}
              className="rounded"
            />
            Pokaż tylko zamówienia od 2027 r.
          </label>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {loading ? (
            <div className="text-center py-8 text-sm text-neutral-400">Ładowanie zamówień...</div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-8 text-sm text-neutral-400">Brak pasujących zamówień.</div>
          ) : (
            filtered.slice(0, 60).map((o) => (
              <div
                key={o.id}
                className="flex items-center justify-between p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:border-primary-400 transition-colors"
              >
                <div className="min-w-0">
                  <div className="font-medium text-sm text-neutral-900 dark:text-white truncate">
                    {o.order_number} — {o.name}
                  </div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                    {o.order_date || 'brak daty'} {o.city ? `• ${o.city}` : ''} {o.status ? `• ${o.status}` : ''}
                  </div>
                </div>
                <button
                  onClick={() => handleLink(o.id)}
                  className="ml-3 px-3 py-1.5 text-xs font-medium rounded-lg bg-primary-600 hover:bg-primary-700 text-white shrink-0"
                >
                  Podepnij
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================
// 4. MODAL: Konfiguracja skrzynki Exchange + Słownik urządzeń (Admin)
// ============================================================
export const InquirySettingsModal = ({ open, onClose, deviceRules = [], onUpdated }) => {
  const [tab, setTab] = useState('mailbox');
  const [cfg, setCfg] = useState({ tenantId: '', clientId: '', clientSecret: '', mailbox: '', hasSecret: false });
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const [newRuleCode, setNewRuleCode] = useState('');
  const [newRuleKeywords, setNewRuleKeywords] = useState('');
  const [newRuleColor, setNewRuleColor] = useState('blue');

  useEffect(() => {
    if (!open) return;
    axios
      .get(`${API_URL}/inquiries/config`, { headers: getAuthHeaders() })
      .then((res) => setCfg({ ...res.data, clientSecret: '' }))
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const saveConfig = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await axios.put(`${API_URL}/inquiries/config`, cfg, { headers: getAuthHeaders() });
      toast.success('Zapisano konfigurację skrzynki ofertowej.');
      onUpdated?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd zapisu konfiguracji.');
    } finally {
      setSaving(false);
    }
  };

  const testConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const { data } = await axios.post(`${API_URL}/inquiries/config/test`, cfg, {
        headers: getAuthHeaders()
      });
      setTestResult({ ok: true, msg: `Połączono z ${data.mailbox}! Wiadomości w próbce: ${data.sampleCount}` });
    } catch (err) {
      setTestResult({ ok: false, msg: err.response?.data?.message || err.message });
    } finally {
      setTesting(false);
    }
  };

  const addRule = async (e) => {
    e.preventDefault();
    if (!newRuleCode.trim()) return;
    try {
      await axios.post(
        `${API_URL}/inquiries/device-rules`,
        {
          device_code: newRuleCode.trim(),
          display_name: newRuleCode.trim(),
          keywords: newRuleKeywords.trim() || newRuleCode.trim(),
          color: newRuleColor
        },
        { headers: getAuthHeaders() }
      );
      setNewRuleCode('');
      setNewRuleKeywords('');
      toast.success('Dodano regułę wykrywania urządzenia.');
      onUpdated?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd dodawania reguły.');
    }
  };

  const deleteRule = async (id) => {
    try {
      await axios.delete(`${API_URL}/inquiries/device-rules/${id}`, { headers: getAuthHeaders() });
      toast.success('Usunięto regułę.');
      onUpdated?.();
    } catch {
      toast.error('Nie udało się usunąć reguły.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
      <div className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-700 w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-700">
          <div className="flex items-center gap-2">
            <Settings size={18} className="text-primary-600" />
            <h3 className="font-semibold text-neutral-900 dark:text-white">Ustawienia modułu Zapytania ofertowe</h3>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700">
            <X size={18} />
          </button>
        </div>

        <div className="flex border-b border-neutral-200 dark:border-neutral-700 px-5 pt-2 gap-4">
          <button
            onClick={() => setTab('mailbox')}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors ${
              tab === 'mailbox'
                ? 'border-primary-600 text-primary-600 dark:text-primary-400'
                : 'border-transparent text-neutral-500'
            }`}
          >
            Skrzynka Microsoft 365 (Exchange)
          </button>
          <button
            onClick={() => setTab('devices')}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors ${
              tab === 'devices'
                ? 'border-primary-600 text-primary-600 dark:text-primary-400'
                : 'border-transparent text-neutral-500'
            }`}
          >
            Słownik wykrywania urządzeń
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'mailbox' ? (
            <form onSubmit={saveConfig} className="space-y-4">
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 text-xs text-blue-800 dark:text-blue-300">
                Wpisz dane aplikacji Microsoft Entra ID (Graph API) dla nowej skrzynki ofertowej, gdy będą gotowe. Wymagane uprawnienia aplikacji: <strong>Mail.Read</strong>, <strong>Mail.ReadWrite</strong>, <strong>Mail.Send</strong>.
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Adres skrzynki e-mail (Mailbox)
                </label>
                <input
                  type="email"
                  value={cfg.mailbox}
                  onChange={(e) => setCfg({ ...cfg, mailbox: e.target.value })}
                  placeholder="np. oferty@etagliwice.pl"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">Tenant ID</label>
                  <input
                    type="text"
                    value={cfg.tenantId}
                    onChange={(e) => setCfg({ ...cfg, tenantId: e.target.value })}
                    placeholder="UUID dzierżawy Entra ID"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">Client ID</label>
                  <input
                    type="text"
                    value={cfg.clientId}
                    onChange={(e) => setCfg({ ...cfg, clientId: e.target.value })}
                    placeholder="UUID aplikacji Azure"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Client Secret (Value) {cfg.hasSecret && <span className="text-emerald-600">(zapisany — zostaw puste, aby nie zmieniać)</span>}
                </label>
                <input
                  type="password"
                  value={cfg.clientSecret}
                  onChange={(e) => setCfg({ ...cfg, clientSecret: e.target.value })}
                  placeholder="Wartość sekretu klienta"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 font-mono"
                />
              </div>

              {testResult && (
                <div
                  className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
                    testResult.ok
                      ? 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                      : 'bg-rose-50 dark:bg-rose-900/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                  }`}
                >
                  {testResult.ok ? <CheckCircle2 size={15} className="shrink-0 mt-0.5" /> : <AlertCircle size={15} className="shrink-0 mt-0.5" />}
                  <span>{testResult.msg}</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={testConnection}
                  disabled={testing}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-neutral-300 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-700 flex items-center gap-1.5"
                >
                  <RefreshCw size={14} className={testing ? 'animate-spin' : ''} />
                  {testing ? 'Testowanie...' : 'Testuj połączenie'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-primary-600 hover:bg-primary-700 text-white"
                >
                  {saving ? 'Zapisywanie...' : 'Zapisz dane skrzynki'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                System automatycznie taguje maile na podstawie poniższych reguł oraz nazw urządzeń obecnych w bazie Produktów (dlatego nowe produkty w przyszłości będą również obsługiwane).
              </p>
              <form onSubmit={addRule} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700">
                <div className="md:col-span-3">
                  <label className="block text-[11px] text-neutral-500 mb-1">Kod urządzenia</label>
                  <input
                    type="text"
                    value={newRuleCode}
                    onChange={(e) => setNewRuleCode(e.target.value)}
                    placeholder="np. EZP-2"
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800"
                  />
                </div>
                <div className="md:col-span-5">
                  <label className="block text-[11px] text-neutral-500 mb-1">Słowa kluczowe / aliasy (po przecinku)</label>
                  <input
                    type="text"
                    value={newRuleKeywords}
                    onChange={(e) => setNewRuleKeywords(e.target.value)}
                    placeholder="np. EZP-2, EZP2, EZP 2"
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] text-neutral-500 mb-1">Kolor</label>
                  <select
                    value={newRuleColor}
                    onChange={(e) => setNewRuleColor(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800"
                  >
                    <option value="blue">Niebieski</option>
                    <option value="emerald">Zielony</option>
                    <option value="purple">Fioletowy</option>
                    <option value="amber">Bursztynowy</option>
                    <option value="rose">Różowy</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <button
                    type="submit"
                    className="w-full py-1.5 px-3 text-xs font-medium rounded-lg bg-primary-600 hover:bg-primary-700 text-white flex items-center justify-center gap-1"
                  >
                    <Plus size={14} /> Dodaj
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {deviceRules.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between p-3 rounded-xl border border-neutral-200 dark:border-neutral-700"
                  >
                    <div>
                      <div className="font-medium text-sm text-neutral-900 dark:text-white flex items-center gap-2">
                        <Cpu size={14} className="text-primary-500" /> {r.device_code}
                      </div>
                      <div className="text-xs text-neutral-500 mt-0.5">
                        Słowa kluczowe: {(r.keywords || []).join(', ')}
                      </div>
                    </div>
                    <button
                      onClick={() => deleteRule(r.id)}
                      className="p-1.5 text-neutral-400 hover:text-rose-600 rounded-lg"
                      title="Usuń regułę"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================
// 5. MODAL: Podgląd załącznika (PDF / Obraz)
// ============================================================
export const AttachmentPreviewModal = ({ attachment, onClose }) => {
  if (!attachment) return null;
  const url = buildAttachmentUrl(attachment.id, true);
  const downloadUrl = buildAttachmentUrl(attachment.id, false);
  const isPdf =
    String(attachment.mime_type || '').toLowerCase() === 'application/pdf' ||
    String(attachment.original_name || '').toLowerCase().endsWith('.pdf');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-700 w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-200 dark:border-neutral-700">
          <div className="flex items-center gap-2 min-w-0">
            <Eye size={16} className="text-primary-500 shrink-0" />
            <span className="font-medium text-sm truncate text-neutral-900 dark:text-white">
              {attachment.original_name}
            </span>
            <span className="text-xs text-neutral-400 shrink-0">({formatBytes(attachment.size_bytes)})</span>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={downloadUrl}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-primary-600 hover:bg-primary-700 text-white flex items-center gap-1.5"
            >
              <Download size={13} /> Pobierz
            </a>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800">
              <X size={18} />
            </button>
          </div>
        </div>
        <div className="flex-1 bg-neutral-100 dark:bg-neutral-950 flex items-center justify-center overflow-auto p-2">
          {isPdf ? (
            <iframe src={url} title={attachment.original_name} className="w-full h-full rounded-lg border-0 bg-white" />
          ) : (
            <img src={url} alt={attachment.original_name} className="max-w-full max-h-full object-contain rounded-lg shadow-md" />
          )}
        </div>
      </div>
    </div>
  );
};
