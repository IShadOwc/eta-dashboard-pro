import React, { useState, useEffect, useCallback } from 'react';
import { Bug, CheckCircle2, Wrench, ExternalLink, UserCheck, MessageSquare } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../../store/authStore';
import { STATUS_BADGE, isClosedStatus } from './qaHelpers';
import QaTicketThread from './QaTicketThread';

const SoftwareQaTicketsTab = ({ softwareProjectId, onCountChange }) => {
  const { user } = useAuthStore();
  const [data, setData] = useState({ projects: [], defects: [] });
  const [loading, setLoading] = useState(true);
  const [onlyMine, setOnlyMine] = useState(false);
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [retestId, setRetestId] = useState(null);
  const [devNote, setDevNote] = useState('');
  const [openThreadId, setOpenThreadId] = useState(null);

  const load = useCallback(async () => {
    if (!softwareProjectId) return;
    try {
      const res = await api.get(`/tests/qa/software-projects/${softwareProjectId}/qa-defects`);
      const payload = res.data || { projects: [], defects: [] };
      setData(payload);
      if (onCountChange) {
        const openCnt = (payload.defects || []).filter((d) => !isClosedStatus(d.status)).length;
        onCountChange(openCnt);
      }
    } catch {
      setData({ projects: [], defects: [] });
    } finally {
      setLoading(false);
    }
  }, [softwareProjectId, onCountChange]);

  useEffect(() => {
    load();
  }, [load]);

  const myNames = [user?.full_name, user?.username].filter(Boolean).map((s) => s.toLowerCase());
  const isMine = (d) => {
    const a = String(d.assignee || '').toLowerCase();
    return myNames.some((n) => a.includes(n));
  };

  const filtered = (data.defects || []).filter((d) => {
    if (onlyOpen && isClosedStatus(d.status)) return false;
    if (onlyMine && !isMine(d)) return false;
    return true;
  });

  const startRepair = async (d) => {
    try {
      await api.put(`/tests/qa/defects/${d.id}`, { status: 'W naprawie' });
      toast.success(`Defekt #${d.defect_number} oznaczono jako "W naprawie"`);
      load();
    } catch {
      toast.error('Błąd zmiany statusu');
    }
  };

  const submitRetest = async (d) => {
    try {
      await api.post(`/tests/qa/defects/${d.id}/mark-retest`, { dev_note: devNote });
      toast.success(`Defekt #${d.defect_number} przekazano do retestu`);
      setRetestId(null);
      setDevNote('');
      load();
    } catch {
      toast.error('Błąd oznaczania do retestu');
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="w-7 h-7 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <Bug size={18} className="text-orange-500" />
            Zgłoszenia z Testów QA
          </h3>
          {data.projects.length > 0 ? (
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Powiązane projekty testowe: {data.projects.map((p) => p.name).join(', ')}
            </p>
          ) : (
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Żaden projekt QA nie jest jeszcze powiązany z tym oprogramowaniem (ustaw powiązanie w Testy → Ustawienia dokumentu).
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setOnlyMine(!onlyMine)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium border transition-colors ${
              onlyMine
                ? 'bg-orange-500 text-white border-orange-500'
                : 'bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 border-neutral-300 dark:border-neutral-700'
            }`}
          >
            <UserCheck size={13} /> Moje zadania
          </button>
          <button
            type="button"
            onClick={() => setOnlyOpen(!onlyOpen)}
            className={`px-3 py-1.5 rounded-lg font-medium border transition-colors ${
              onlyOpen
                ? 'bg-orange-50 text-orange-700 border-orange-300 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800'
                : 'bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 border-neutral-300 dark:border-neutral-700'
            }`}
          >
            {onlyOpen ? 'Tylko otwarte' : 'Wszystkie'}
          </button>
          <Link
            to="/tests"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:text-orange-600 border border-neutral-200 dark:border-neutral-700"
          >
            <ExternalLink size={13} /> Otwórz Testy
          </Link>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-12 text-xs text-neutral-400 bg-white dark:bg-neutral-800/60 rounded-xl border border-neutral-200 dark:border-neutral-700">
          Brak zgłoszeń QA spełniających wybrane filtry.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((d) => {
            const closed = isClosedStatus(d.status);
            return (
              <div
                key={d.id}
                className={`p-4 rounded-xl bg-white dark:bg-[#222225] border border-neutral-200 dark:border-neutral-700/80 border-l-4 space-y-2.5 ${
                  closed ? 'opacity-60 border-l-neutral-400' : d.defect_type === 'Usterka' ? 'border-l-red-500' : 'border-l-orange-400'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-neutral-900 dark:text-white">#{d.defect_number}</span>
                    <span className="px-2 py-0.5 rounded font-mono font-bold bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200">
                      {d.test_case}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full font-semibold border ${STATUS_BADGE[d.status] || ''}`}>
                      {d.status}
                    </span>
                    {d.target_plc && (
                      <span className="px-1.5 py-0.5 rounded bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 font-semibold">
                        {d.target_plc}
                      </span>
                    )}
                    <span className="text-neutral-400">{d.qa_project_name}</span>
                  </div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    Przypisano: <strong className="text-neutral-800 dark:text-neutral-200">{d.assignee || 'Nieprzypisano'}</strong>
                  </div>
                </div>

                <p className="text-sm text-neutral-800 dark:text-neutral-100 whitespace-pre-line leading-relaxed">
                  {d.description}
                </p>

                {d.dev_note && (
                  <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800/60 text-xs text-violet-800 dark:text-violet-200">
                    <MessageSquare size={13} className="shrink-0 mt-0.5" />
                    <span><strong>Notatka z naprawy:</strong> {d.dev_note}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800 text-xs">
                  <div className="flex items-center gap-3 text-neutral-400">
                    <span>Wykryto: {d.det_a_num ? `A v${d.det_a_num}` : '—'} / {d.det_b_num ? `B v${d.det_b_num}` : '—'} ({d.reported_date || '—'})</span>
                    <button
                      type="button"
                      onClick={() => setOpenThreadId(openThreadId === d.id ? null : d.id)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold border transition-colors ${
                        openThreadId === d.id
                          ? 'bg-orange-500 text-white border-orange-500'
                          : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-neutral-700 hover:border-orange-400'
                      }`}
                    >
                      <MessageSquare size={11} /> Konwersacja ({d.comment_count || 0})
                    </button>
                  </div>
                  {!closed && (
                    <div className="flex items-center gap-2">
                      {d.status !== 'W naprawie' && d.status !== 'Do retestu' && (
                        <button
                          type="button"
                          onClick={() => startRepair(d)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-50 text-orange-700 border border-orange-200 hover:bg-orange-100 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800 font-semibold"
                        >
                          <Wrench size={12} /> Rozpocznij naprawę
                        </button>
                      )}
                      {d.status !== 'Do retestu' && (
                        <button
                          type="button"
                          onClick={() => { setRetestId(retestId === d.id ? null : d.id); setDevNote(d.dev_note || ''); }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold"
                        >
                          <CheckCircle2 size={12} /> Oznacz jako naprawione (Do retestu)
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {openThreadId === d.id && (
                  <div className="pt-2">
                    <QaTicketThread defectId={d.id} canWrite={true} onChanged={load} />
                  </div>
                )}

                {retestId === d.id && (
                  <div className="pt-2 flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={devNote}
                      onChange={(e) => setDevNote(e.target.value)}
                      placeholder="Krótki opis co zostało poprawione / w jakiej wersji..."
                      className="flex-1 min-w-[220px] px-3 py-1.5 text-xs rounded-lg bg-neutral-50 dark:bg-[#1a1a1c] border border-neutral-300 dark:border-neutral-700"
                    />
                    <button type="button" onClick={() => submitRetest(d)} className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white">
                      Wyślij do retestu
                    </button>
                    <button type="button" onClick={() => setRetestId(null)} className="px-2.5 py-1.5 text-xs rounded-lg text-neutral-500">
                      Anuluj
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default SoftwareQaTicketsTab;
