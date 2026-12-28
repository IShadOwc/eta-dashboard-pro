import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  Mail, Paperclip, ExternalLink, Eye, Download, Link2, Plus, Search, X, FileText, Cpu
} from 'lucide-react';
import API_URL from '../../config';
import useAuthStore from '../../store/authStore';
import { hasPageAccess } from '../../utils/accessConfig';
import {
  AttachmentPreviewModal,
  formatBytes,
  buildAttachmentUrl,
  isPreviewableMime
} from './InquiryModals';

const getAuthHeaders = () => {
  const token = localStorage.getItem('token');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const OrderInquiriesTab = ({ order, onCloseModal }) => {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const canOpenInquiries = hasPageAccess(user, 'dashboard', 'inquiries', false);

  const [threads, setThreads] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [previewAtt, setPreviewAtt] = useState(null);

  // Szybkie podpinanie istniejącego wątku (dla uprawnionych)
  const [showLinker, setShowLinker] = useState(false);
  const [allThreads, setAllThreads] = useState([]);
  const [linkSearch, setLinkSearch] = useState('');

  const fetchOrderInquiries = useCallback(async () => {
    if (!order?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data } = await axios.get(`${API_URL}/inquiries/by-order/${order.id}`, {
        headers: getAuthHeaders()
      });
      setThreads(data.threads || []);
      setAttachments(data.attachments || []);
    } catch {
      setThreads([]);
      setAttachments([]);
    } finally {
      setLoading(false);
    }
  }, [order?.id]);

  useEffect(() => {
    fetchOrderInquiries();
  }, [fetchOrderInquiries]);

  const openLinker = async () => {
    setShowLinker(true);
    try {
      const { data } = await axios.get(`${API_URL}/inquiries`, {
        headers: getAuthHeaders()
      });
      setAllThreads(data.threads || []);
    } catch {
      toast.error('Nie udało się pobrać listy zapytań.');
    }
  };

  const handleLinkThread = async (threadId) => {
    try {
      await axios.post(
        `${API_URL}/inquiries/${threadId}/orders`,
        { order_id: order.id },
        { headers: getAuthHeaders() }
      );
      toast.success('Powiązano wątek mailowy z zamówieniem.');
      setShowLinker(false);
      fetchOrderInquiries();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd podpinania wątku.');
    }
  };

  const handleUnlinkThread = async (threadId) => {
    try {
      await axios.delete(`${API_URL}/inquiries/${threadId}/orders/${order.id}`, {
        headers: getAuthHeaders()
      });
      toast.success('Odpięto wątek od zamówienia.');
      fetchOrderInquiries();
    } catch {
      toast.error('Błąd odpinania wątku.');
    }
  };

  if (!order?.id) {
    return (
      <div className="p-8 text-center text-sm text-neutral-500 dark:text-neutral-400">
        Zapisz najpierw zamówienie, aby powiązać je z korespondencją mailową.
      </div>
    );
  }

  const orderYear = order.order_date ? Number(String(order.order_date).slice(0, 4)) : null;
  const linkedIds = new Set(threads.map((t) => t.id));
  const candidateThreads = allThreads.filter((t) => {
    if (linkedIds.has(t.id)) return false;
    if (!linkSearch.trim()) return true;
    const q = linkSearch.trim().toLowerCase();
    return (
      String(t.ticket_number || '').toLowerCase().includes(q) ||
      String(t.subject || '').toLowerCase().includes(q) ||
      String(t.sender_name || t.sender_email || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-center gap-2">
            <Mail size={16} className="text-primary-500" />
            Powiązana korespondencja ofertowa ({threads.length})
          </h4>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Historia zapytań mailowych i wszystkie dokumenty/pliki z ofert powiązanych z tym zamówieniem.
          </p>
        </div>

        {canOpenInquiries && (
          <button
            type="button"
            onClick={openLinker}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-primary-600 hover:bg-primary-700 text-white flex items-center gap-1.5"
          >
            <Link2 size={13} /> Podepnij wątek mailowy
          </button>
        )}
      </div>

      {showLinker && (
        <div className="p-3.5 rounded-xl border border-primary-200 dark:border-primary-800 bg-primary-50/40 dark:bg-primary-950/20 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-primary-700 dark:text-primary-300">
              Wybierz wątek z zapytań ofertowych
            </span>
            <button type="button" onClick={() => setShowLinker(false)} className="text-neutral-400 hover:text-neutral-600">
              <X size={15} />
            </button>
          </div>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={linkSearch}
              onChange={(e) => setLinkSearch(e.target.value)}
              placeholder="Szukaj po numerze ZAP/..., temacie lub nadawcy..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
            />
          </div>
          <div className="max-h-48 overflow-y-auto space-y-1.5">
            {candidateThreads.length === 0 ? (
              <div className="text-xs text-neutral-500 py-3 text-center">Brak dostępnych wątków do podpięcia.</div>
            ) : (
              candidateThreads.slice(0, 25).map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-neutral-800 dark:text-white truncate">
                      {t.ticket_number} — {t.subject}
                    </div>
                    <div className="text-[11px] text-neutral-500 truncate">
                      {t.sender_name || t.sender_email}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleLinkThread(t.id)}
                    className="ml-2 px-2.5 py-1 rounded bg-primary-600 text-white text-[11px] font-medium shrink-0"
                  >
                    Podepnij
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {loading ? (
        <div className="py-8 text-center text-sm text-neutral-400">Ładowanie korespondencji...</div>
      ) : threads.length === 0 ? (
        <div className="p-6 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 text-center space-y-1.5">
          <Mail size={24} className="mx-auto text-neutral-300 dark:text-neutral-600" />
          <div className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
            Brak powiązanych wątków mailowych
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
            {orderYear && orderYear < 2027
              ? 'To zamówienie pochodzi sprzed 2027 r. (sprzed wdrożenia modułu pocztowego), ale w razie potrzeby nadal możesz ręcznie podpiąć wątek.'
              : 'Gdy to zamówienie zostanie powiązane z zapytaniem ofertowym, cała historia maili oraz załączniki pojawią się tutaj automatycznie.'}
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-2.5">
            {threads.map((t) => (
              <div
                key={t.id}
                className="p-3.5 rounded-xl bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono font-bold text-primary-600 dark:text-primary-400">
                      {t.ticket_number}
                    </span>
                    <span className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
                      {t.subject}
                    </span>
                  </div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    Nadawca: {t.sender_name || t.sender_email || 'Brak'}
                  </div>
                  {t.device_tags?.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {t.device_tags.map((tag) => (
                        <span
                          key={tag.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                        >
                          <Cpu size={10} /> {tag.device_code}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {canOpenInquiries && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onCloseModal?.();
                          navigate(`/inquiries?thread=${t.id}`);
                        }}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 hover:bg-primary-100 flex items-center gap-1.5"
                      >
                        Otwórz wątek <ExternalLink size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUnlinkThread(t.id)}
                        className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-500 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                        title="Odepnij wątek od zamówienia"
                      >
                        <X size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Zbiorcza lista wszystkich plików z powiązanych maili */}
          <div className="pt-2 space-y-2.5">
            <h5 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
              <FileText size={13} /> Dokumenty i pliki z korespondencji ({attachments.length})
            </h5>
            {attachments.length === 0 ? (
              <div className="text-xs text-neutral-400">Brak załączników w powiązanych wiadomościach.</div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Paperclip size={14} className="text-primary-500 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-medium text-neutral-800 dark:text-neutral-100 truncate">
                          {att.original_name}
                        </div>
                        <div className="text-[10px] text-neutral-400 truncate">
                          {formatBytes(att.size_bytes)}
                          {att.message?.from_name ? ` • ${att.message.from_name}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {isPreviewableMime(att.mime_type, att.original_name) && (
                        <button
                          type="button"
                          onClick={() => setPreviewAtt(att)}
                          className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300"
                          title="Podgląd"
                        >
                          <Eye size={13} />
                        </button>
                      )}
                      <a
                        href={buildAttachmentUrl(att.id, false)}
                        className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300"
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
        </>
      )}

      <AttachmentPreviewModal attachment={previewAtt} onClose={() => setPreviewAtt(null)} />
    </div>
  );
};

export default OrderInquiriesTab;
