import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  FileText,
  ExternalLink,
  Download,
  CheckCircle2,
  Clock,
  Send,
  Paperclip,
  MessageSquareWarning,
  RefreshCw,
  Trash2,
  Mail,
  ChevronRight,
  Image as ImageIcon,
  ArrowDownLeft,
  ArrowUpRight
} from 'lucide-react';
import toast from 'react-hot-toast';
import API_URL from '../../config';
import executiveApi, { getStoredExecToken } from '../../api/executiveAxios';
import { getUnifiedStatusBadgeClass } from './ExecutiveDataTable';

const IMAGE_EXT_REGEX = /\.(jpg|jpeg|png|gif|webp|bmp)$/i;

const isImageFile = (file) =>
  IMAGE_EXT_REGEX.test(String(file?.path || '')) || IMAGE_EXT_REGEX.test(String(file?.name || ''));

const buildExecFileUrl = (file, forceDownload = false) => {
  const token = getStoredExecToken();
  const params = new URLSearchParams({
    source: file.source || 'dashboard',
    path: file.path || ''
  });
  if (forceDownload) params.set('download', '1');
  if (token && token !== 'cookie') params.set('exec_token', token);
  return `${API_URL}/executive/file?${params.toString()}`;
};

const ExecutiveEntityDetailModal = ({
  target,
  activeRange,
  onClose,
  onNavigateEntity
}) => {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [staff, setStaff] = useState([]);
  const [lightboxImage, setLightboxImage] = useState(null);

  // Panel prośby o weryfikację
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [recipientId, setRecipientId] = useState('');
  const [verifyMessage, setVerifyMessage] = useState('');
  const [sendEmail, setSendEmail] = useState(true);
  const [attachedFile, setAttachedFile] = useState(null);
  const [sendingVerify, setSendingVerify] = useState(false);
  const fileInputRef = useRef(null);
  const verifySectionRef = useRef(null);

  const loadDetail = async (type, id) => {
    setLoading(true);
    try {
      const params = {};
      if (activeRange?.start) params.start = activeRange.start;
      if (activeRange?.end) params.end = activeRange.end;
      if (activeRange?.label) params.periodLabel = activeRange.label;

      const [detailRes, staffRes] = await Promise.all([
        executiveApi.get(`/entity/${type}/${id}`, { params }),
        staff.length > 0 ? Promise.resolve({ data: staff }) : executiveApi.get('/staff')
      ]);
      const d = detailRes.data;
      setDetail(d);
      if (Array.isArray(staffRes.data) && staff.length === 0) {
        setStaff(staffRes.data);
      }

      if (d?.suggested_recipient_id) {
        setRecipientId(String(d.suggested_recipient_id));
      } else {
        setRecipientId('');
      }
      setVerifyMessage(
        `Proszę o weryfikację poprawności i aktualności danych dla pozycji "${d?.title || ''}".`
      );
      setAttachedFile(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Nie udało się pobrać szczegółów pozycji');
      onClose?.();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (target?.type && target?.id !== undefined && target?.id !== null) {
      setVerifyOpen(Boolean(target.openVerifyImmediately));
      setLightboxImage(null);
      loadDetail(target.type, target.id);
    } else {
      setDetail(null);
    }
  }, [target?.type, target?.id, target?.openVerifyImmediately, activeRange?.start, activeRange?.end]);

  useEffect(() => {
    if (verifyOpen && verifySectionRef.current) {
      setTimeout(() => {
        verifySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 120);
    }
  }, [verifyOpen]);

  if (!target) return null;

  const selectedRecipient = staff.find((p) => String(p.id) === String(recipientId)) || null;
  const imageFiles = (detail?.files || []).filter(isImageFile);
  const documentFiles = (detail?.files || []).filter((f) => !isImageFile(f));

  const handleSendVerify = async (e) => {
    e.preventDefault();
    if (!recipientId) {
      return toast.error('Wybierz pracownika, do którego ma trafić powiadomienie');
    }
    if (!verifyMessage.trim()) {
      return toast.error('Wpisz treść wiadomości / co należy zweryfikować');
    }

    setSendingVerify(true);
    try {
      const fd = new FormData();
      fd.append('recipient_id', recipientId);
      fd.append('entity_type', detail.entity_type);
      fd.append('entity_id', String(detail.id));
      fd.append('entity_label', detail.title);
      fd.append('message', verifyMessage.trim());
      fd.append('send_email', String(Boolean(sendEmail && selectedRecipient?.email)));
      if (attachedFile) {
        fd.append('attachment', attachedFile);
      }

      const { data } = await executiveApi.post('/verify-request', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      toast.success(data.message || 'Powiadomienie zostało wysłane!', { duration: 5000 });
      setVerifyOpen(false);
      setAttachedFile(null);
      loadDetail(detail.entity_type, detail.id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd wysyłania powiadomienia');
    } finally {
      setSendingVerify(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 w-full bg-gradient-to-r from-primary-500 via-primary-600 to-amber-500 shrink-0" />

        {/* Nagłówek */}
        <div className="px-5 sm:px-6 py-4 border-b border-neutral-200 dark:border-neutral-700 flex flex-wrap items-start justify-between gap-3 shrink-0">
          {loading || !detail ? (
            <div className="flex items-center gap-2.5 py-2 text-sm text-neutral-500">
              <RefreshCw size={17} className="animate-spin text-primary-500" />
              Ładowanie szczegółów i dokumentów...
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-primary-50 text-primary-700 dark:bg-primary-900/35 dark:text-primary-300 border border-primary-200 dark:border-primary-700/60">
                    {detail.badge}
                  </span>
                  {detail.status && (
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getUnifiedStatusBadgeClass(
                        detail.status
                      )}`}
                    >
                      {detail.status}
                    </span>
                  )}
                  <span className="text-[11px] text-neutral-400">Tylko do odczytu</span>
                </div>
                <h2 className="text-base sm:text-lg font-bold text-neutral-900 dark:text-white">
                  {detail.title}
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVerifyOpen((v) => !v)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    verifyOpen
                      ? 'bg-neutral-200 dark:bg-neutral-700 text-neutral-800 dark:text-white'
                      : 'bg-primary-500 hover:bg-primary-600 text-white shadow-sm shadow-primary-500/25'
                  }`}
                >
                  <MessageSquareWarning size={15} />
                  <span>Poproś o weryfikację danych</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 rounded-xl text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </>
          )}
        </div>

        {/* Treść karty szczegółów */}
        {detail && !loading && (
          <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-6">
            {/* Formularz prośby o weryfikację — poprawiony kontrast w ciemnym motywie */}
            {verifyOpen && (
              <form
                ref={verifySectionRef}
                onSubmit={handleSendVerify}
                className="p-4 sm:p-5 rounded-2xl bg-primary-50/70 dark:bg-neutral-900 border border-primary-300 dark:border-primary-600/60 space-y-4"
              >
                <div>
                  <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                    <MessageSquareWarning size={17} className="text-primary-600 dark:text-primary-400" />
                    Wyślij zapytanie / prośbę o sprawdzenie poprawności informacji
                  </h3>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                    Pracownik otrzyma natychmiastowe powiadomienie na dzwoneczek, wiadomość prywatną na czacie (z ewentualnym załącznikiem) oraz e-mail.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                      Osoba odpowiedzialna / adresat *
                    </label>
                    <select
                      required
                      value={recipientId}
                      onChange={(e) => setRecipientId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 text-xs font-medium text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                    >
                      <option value="">— Wybierz pracownika z listy —</option>
                      {staff.map((person) => (
                        <option key={person.id} value={person.id}>
                          {person.full_name} (@{person.username})
                          {Number(person.id) === Number(detail.suggested_recipient_id) ? ' • Przypisany' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col justify-end">
                    <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                      Załącznik (PDF, zdjęcie, zrzut ekranu)
                    </label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) setAttachedFile(f);
                      }}
                    />
                    {!attachedFile ? (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-neutral-800 border border-dashed border-neutral-300 dark:border-neutral-600 hover:border-primary-500 text-xs font-medium text-neutral-700 dark:text-neutral-200 flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Paperclip size={14} className="text-primary-500" />
                        Dołącz plik do wiadomości (opcjonalnie)
                      </button>
                    ) : (
                      <div className="px-3 py-2 rounded-xl bg-white dark:bg-neutral-800 border border-primary-400 dark:border-primary-600 flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-neutral-800 dark:text-neutral-100 flex items-center gap-1.5">
                          <Paperclip size={13} className="text-primary-500 shrink-0" />
                          {attachedFile.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachedFile(null);
                            if (fileInputRef.current) fileInputRef.current.value = '';
                          }}
                          className="text-rose-500 hover:text-rose-700 p-0.5 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Treść uwagi / pytania do weryfikacji *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={verifyMessage}
                    onChange={(e) => setVerifyMessage(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 text-xs text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sendEmail && Boolean(!selectedRecipient || selectedRecipient.email)}
                      disabled={Boolean(selectedRecipient && !selectedRecipient.email)}
                      onChange={(e) => setSendEmail(e.target.checked)}
                      className="rounded text-primary-500 focus:ring-primary-500"
                    />
                    <Mail size={14} className="text-primary-500" />
                    {selectedRecipient ? (
                      selectedRecipient.email ? (
                        <span>
                          Wyślij również e-mail na adres:{' '}
                          <strong className="text-neutral-900 dark:text-white">{selectedRecipient.email}</strong>
                        </span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400">
                          Wybrany pracownik nie ma adresu e-mail w profilu (trafi na Dzwoneczek i Czat)
                        </span>
                      )
                    ) : (
                      <span>Wyślij dodatkowo powiadomienie e-mail (jeśli pracownik ma adres w profilu)</span>
                    )}
                  </label>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setVerifyOpen(false)}
                      className="px-3.5 py-2 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 text-xs font-semibold text-neutral-700 dark:text-neutral-200 cursor-pointer"
                    >
                      Anuluj
                    </button>
                    <button
                      type="submit"
                      disabled={sendingVerify}
                      className="px-4 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <Send size={13} />
                      {sendingVerify ? 'Wysyłanie...' : 'Wyślij powiadomienie'}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Siatka parametrów */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {(detail.fields || []).map((f) => (
                <div
                  key={f.label}
                  className="p-3.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200/80 dark:border-neutral-700/80"
                >
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                    {f.label}
                  </div>
                  <div className="text-xs sm:text-sm font-semibold text-neutral-900 dark:text-neutral-100 mt-1 break-words">
                    {f.value || '—'}
                  </div>
                </div>
              ))}
            </div>

            {/* Checklista kompletności dokumentacji */}
            {detail.checklist && detail.checklist.length > 0 && (
              <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-700">
                <div className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-2.5">
                  Status wymaganej dokumentacji
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {detail.checklist.map((item) => (
                    <div
                      key={item.label}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
                        item.ok
                          ? 'bg-emerald-50 dark:bg-emerald-900/30 border-emerald-200 dark:border-emerald-700/60 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-50 dark:bg-amber-900/30 border-amber-200 dark:border-amber-700/60 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {item.ok ? <CheckCircle2 size={14} /> : <Clock size={14} />}
                      {item.label}: {item.ok ? 'Załączono / Potwierdzono' : 'Brak'}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* PEŁNA KONWERSACJA E-MAIL (dla Zapytań ofertowych) */}
            {detail.conversation && detail.conversation.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                  <Mail size={14} className="text-primary-500" />
                  Korespondencja w wątku ({detail.conversation.length})
                </h3>
                <div className="space-y-3">
                  {detail.conversation.map((msg) => {
                    const isOutbound = msg.direction === 'outbound';
                    const isNote = msg.direction === 'internal_note';
                    return (
                      <div
                        key={msg.id}
                        className={`p-4 rounded-xl border text-xs sm:text-sm ${
                          isNote
                            ? 'bg-amber-50/70 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800/50'
                            : isOutbound
                              ? 'bg-primary-50/50 dark:bg-primary-900/15 border-primary-200 dark:border-primary-800/50'
                              : 'bg-neutral-50 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-neutral-200/70 dark:border-neutral-700/70">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                isNote
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                                  : isOutbound
                                    ? 'bg-primary-100 text-primary-800 dark:bg-primary-900/50 dark:text-primary-300'
                                    : 'bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-300'
                              }`}
                            >
                              {isOutbound ? <ArrowUpRight size={11} /> : <ArrowDownLeft size={11} />}
                              {isNote ? 'Notatka wewnętrzna' : isOutbound ? 'Wysłana (ETA)' : 'Odebrana (Klient)'}
                            </span>
                            <span className="font-bold text-neutral-900 dark:text-white text-xs">
                              {msg.from_name || msg.from_email || 'Nieznany nadawca'}
                            </span>
                            {msg.from_email && msg.from_name && (
                              <span className="text-[11px] text-neutral-500">({msg.from_email})</span>
                            )}
                          </div>
                          <span className="text-[11px] text-neutral-500 font-mono">
                            {msg.sent_at ? new Date(msg.sent_at).toLocaleString('pl-PL') : '—'}
                          </span>
                        </div>

                        {msg.subject && (
                          <div className="text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-2">
                            Temat: {msg.subject}
                          </div>
                        )}

                        <div className="text-xs sm:text-sm text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed max-h-80 overflow-y-auto pr-1">
                          {msg.body_text}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* GALERIA ZDJĘĆ (Flota ETA Baza, Usterki, Załączniki graficzne) */}
            {imageFiles.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                  <ImageIcon size={14} className="text-primary-500" />
                  Galeria zdjęć ({imageFiles.length})
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {imageFiles.map((file, idx) => {
                    const url = buildExecFileUrl(file, false);
                    return (
                      <button
                        key={`${file.path}-${idx}`}
                        type="button"
                        onClick={() => setLightboxImage({ url, name: file.name, downloadUrl: buildExecFileUrl(file, true) })}
                        className="group relative rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900 aspect-[4/3] cursor-pointer text-left"
                      >
                        <img
                          src={url}
                          alt={file.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          loading="lazy"
                        />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-2">
                          <div className="text-[10px] font-semibold text-white truncate">
                            {file.name}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ZAŁĄCZONE DOKUMENTY (PDF, protokoły, deklaracje) */}
            {documentFiles.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Załączone dokumenty i pliki ({documentFiles.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {documentFiles.map((file, idx) => (
                    <div
                      key={`${file.path}-${idx}`}
                      className="p-3 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-primary-50 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400 flex items-center justify-center shrink-0">
                          <FileText size={16} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
                            {file.name}
                          </div>
                          <div className="text-[11px] text-neutral-500 truncate">
                            {file.category}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <a
                          href={buildExecFileUrl(file, false)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded-lg bg-primary-50 hover:bg-primary-100 dark:bg-primary-900/30 dark:hover:bg-primary-900/50 text-primary-700 dark:text-primary-300 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <ExternalLink size={12} />
                          Podgląd
                        </a>
                        <a
                          href={buildExecFileUrl(file, true)}
                          className="p-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300"
                          title="Pobierz"
                        >
                          <Download size={13} />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Opis / Notatki / Diagnoza */}
            {detail.notes && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Opis i notatki w systemie
                </h3>
                <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-xs sm:text-sm text-neutral-700 dark:text-neutral-200 whitespace-pre-line leading-relaxed">
                  {detail.notes}
                </div>
              </div>
            )}

            {/* Tabele powiązane */}
            {(detail.subTables || []).map((st) => (
              <div key={st.title} className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  {st.title}
                </h3>
                {st.rows.length === 0 ? (
                  <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-xs text-neutral-400">
                    Brak powiązanych pozycji.
                  </div>
                ) : (
                  <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-neutral-100 dark:bg-neutral-900 text-[11px] uppercase text-neutral-500 border-b border-neutral-200 dark:border-neutral-700">
                        <tr>
                          {st.columns.map((c) => (
                            <th key={c.key} className="px-4 py-2.5 font-semibold">
                              {c.label}
                            </th>
                          ))}
                          {st.rows.some((r) => r.entity_type) && <th className="px-4 py-2.5 text-right">Przejdź</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/70">
                        {st.rows.map((r, i) => (
                          <tr
                            key={r.id || i}
                            onClick={() => r.entity_type && onNavigateEntity?.({ type: r.entity_type, id: r.id })}
                            className={r.entity_type ? 'hover:bg-primary-50/50 dark:hover:bg-neutral-700/50 cursor-pointer' : ''}
                          >
                            {st.columns.map((c) => (
                              <td key={c.key} className="px-4 py-2.5 text-neutral-700 dark:text-neutral-200">
                                {r[c.key] ?? '—'}
                              </td>
                            ))}
                            {st.rows.some((x) => x.entity_type) && (
                              <td className="px-4 py-2.5 text-right">
                                {r.entity_type && (
                                  <span className="inline-flex items-center gap-0.5 text-primary-600 dark:text-primary-400 font-semibold">
                                    Otwórz <ChevronRight size={13} />
                                  </span>
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}

            {/* Historia weryfikacji */}
            {detail.verificationHistory && detail.verificationHistory.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-neutral-700">
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Wysłane prośby o weryfikację ({detail.verificationHistory.length})
                </h3>
                <div className="space-y-2">
                  {detail.verificationHistory.map((vh) => (
                    <div
                      key={vh.id}
                      className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-xs space-y-1"
                    >
                      <div className="font-semibold text-neutral-800 dark:text-neutral-200">
                        Do: {vh.recipient_name || vh.recipient_username} •{' '}
                        <span className="font-normal text-neutral-500">
                          od {vh.sender_name || vh.sender_username} ({new Date(vh.created_at).toLocaleString('pl-PL')})
                        </span>
                      </div>
                      <div className="text-neutral-600 dark:text-neutral-300">{vh.message}</div>
                      {vh.attachment_url && (
                        <a
                          href={buildExecFileUrl({ path: vh.attachment_url, source: 'dashboard' }, false)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-primary-600 dark:text-primary-400 font-semibold hover:underline"
                        >
                          <Paperclip size={12} />
                          {vh.attachment_name || 'Załączony plik'}
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lightbox powiększenia zdjęcia */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex flex-col items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setLightboxImage(null);
          }}
        >
          <div className="max-w-5xl max-h-[85vh] flex flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.name}
              className="max-w-full max-h-[78vh] rounded-xl object-contain shadow-2xl"
            />
            <div className="flex items-center gap-3 text-white text-xs">
              <span className="font-semibold">{lightboxImage.name}</span>
              <a
                href={lightboxImage.downloadUrl}
                className="px-3 py-1.5 rounded-lg bg-primary-500 hover:bg-primary-600 text-white font-semibold inline-flex items-center gap-1"
              >
                <Download size={13} /> Pobierz oryginał
              </a>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-white font-semibold cursor-pointer"
              >
                Zamknij
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExecutiveEntityDetailModal;
