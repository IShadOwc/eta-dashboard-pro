import React, { useState, useEffect, useCallback } from 'react';
import { MessageSquare, Send, Trash2 } from 'lucide-react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../../store/authStore';

const fmtTs = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const QaTicketThread = ({ defectId, canWrite = true, onChanged }) => {
  const { user } = useAuthStore();
  const [comments, setComments] = useState([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    if (!defectId) return;
    try {
      const res = await api.get(`/tests/qa/defects/${defectId}/comments`);
      setComments(res.data || []);
    } catch {
      setComments([]);
    }
  }, [defectId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSend = async (e) => {
    e?.preventDefault?.();
    const msg = text.trim();
    if (!msg || !canWrite) return;
    setSending(true);
    try {
      await api.post(`/tests/qa/defects/${defectId}/comments`, { message: msg });
      setText('');
      await load();
      onChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd wysyłania wiadomości');
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (cid) => {
    if (!window.confirm('Usunąć tę wiadomość?')) return;
    try {
      await api.delete(`/tests/qa/defects/${defectId}/comments/${cid}`);
      await load();
      onChanged?.();
    } catch {
      toast.error('Błąd usuwania wiadomości');
    }
  };

  return (
    <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#222225] border border-neutral-200 dark:border-neutral-700/80 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase text-orange-600 dark:text-orange-400">
          <MessageSquare size={13} /> Konwersacja ticketu ({comments.length})
        </span>
        <span className="text-[10px] text-neutral-400">Widoczna w Testy i Oprogramowanie</span>
      </div>

      <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
        {comments.length === 0 ? (
          <div className="text-xs text-neutral-400 italic py-2 text-center">
            Brak wiadomości. Napisz pierwszą wiadomość w wątku (np. pytanie, status poprawki lub numer wersji).
          </div>
        ) : comments.map((c) => {
          const isOwn = user?.id && c.author_user_id === user.id;
          return (
            <div
              key={c.id}
              className={`group p-2.5 rounded-lg border text-xs ${
                isOwn
                  ? 'bg-orange-50/70 dark:bg-orange-950/25 border-orange-200/80 dark:border-orange-800/50'
                  : 'bg-white dark:bg-[#1a1a1d] border-neutral-200 dark:border-neutral-700/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="font-bold text-neutral-800 dark:text-neutral-100">{c.author_name}</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-neutral-400 tabular-nums">{fmtTs(c.createdAt)}</span>
                  {canWrite && (isOwn || user?.is_admin) && (
                    <button
                      type="button"
                      onClick={() => handleDelete(c.id)}
                      className="p-0.5 text-neutral-400 opacity-0 group-hover:opacity-100 hover:text-red-500 transition-opacity"
                      title="Usuń wiadomość"
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
              </div>
              <div className="text-neutral-700 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed">
                {c.message}
              </div>
            </div>
          );
        })}
      </div>

      {canWrite && (
        <div className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Napisz wiadomość w wątku ticketu..."
            className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#18181b] border border-neutral-300 dark:border-neutral-700 focus:border-orange-500 outline-none text-neutral-900 dark:text-white"
          />
          <button
            type="button"
            disabled={sending || !text.trim()}
            onClick={handleSend}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-orange-500 hover:bg-orange-600 text-white disabled:opacity-50 shrink-0"
          >
            <Send size={12} /> Wyślij
          </button>
        </div>
      )}
    </div>
  );
};

export default QaTicketThread;
