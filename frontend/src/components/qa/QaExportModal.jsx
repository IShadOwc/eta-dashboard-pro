import React, { useState, useEffect } from 'react';
import { X, Download, FileText } from 'lucide-react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { RESULT_BADGE, STATUS_BADGE } from './qaHelpers';

const QaExportModal = ({ project, onClose }) => {
  const [opts, setOpts] = useState({
    include_runs_summary: true,
    include_requirements: true,
    include_catalog: true,
    include_runs: true,
    only_latest_runs: false,
    include_defects_summary: true,
    include_defects: true,
    only_open_defects: false,
    include_history: true,
    include_attachments: true,
    include_changelog: true,
    include_audit: false,
  });
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api.post(`/tests/qa/projects/${project.id}/report/preview`, { options: opts })
      .then((res) => { if (active) setPreview(res.data); })
      .catch(() => { if (active) toast.error('Błąd ładowania podglądu'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [project.id, opts]);

  const toggle = (k) => setOpts((o) => ({ ...o, [k]: !o[k] }));

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const res = await api.post(`/tests/qa/projects/${project.id}/report/docx`, { options: opts }, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      const proj = (project.project_name || project.name || 'Raport').replace(/\s+/g, '_');
      a.href = url;
      a.download = `Raport_Testow_${proj}_${new Date().toISOString().slice(0, 10)}.docx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Wygenerowano raport .docx');
    } catch {
      toast.error('Błąd generowania raportu .docx');
    } finally {
      setDownloading(false);
    }
  };

  const badgeClass = (val) => RESULT_BADGE[val] || STATUS_BADGE[val] || '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-[#242424] rounded-xl shadow-2xl border border-neutral-200 dark:border-neutral-700 w-full max-w-6xl h-[88vh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-700 flex items-center justify-between bg-neutral-50 dark:bg-[#2a2a2a]">
          <div className="flex items-center gap-2">
            <FileText size={18} className="text-orange-500" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Podgląd i eksport dokumentu (.docx)</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded text-neutral-400 hover:text-neutral-700 dark:hover:text-white">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
          {/* Sidebar options */}
          <div className="w-full md:w-64 border-b md:border-b-0 md:border-r border-neutral-200 dark:border-neutral-700 p-4 flex flex-col gap-3 overflow-y-auto text-xs bg-neutral-50/70 dark:bg-[#202020]">
            <div>
              <div className="text-[11px] font-bold uppercase text-neutral-500 mb-1.5">Przebieg i pokrycie</div>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={opts.include_runs_summary} onChange={() => toggle('include_runs_summary')} /> Podsumowanie przebiegu</label>
                <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={opts.include_requirements} onChange={() => toggle('include_requirements')} /> Macierz pokrycia wymagań</label>
                <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={opts.include_catalog} onChange={() => toggle('include_catalog')} /> Zestawienie przypadków</label>
                <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={opts.include_runs} onChange={() => toggle('include_runs')} /> Przebieg testów</label>
                <label className="flex items-center gap-2 pl-5 text-neutral-500 cursor-pointer"><input type="checkbox" checked={opts.only_latest_runs} onChange={() => toggle('only_latest_runs')} /> Tylko najnowsze podejście</label>
              </div>
            </div>

            <div>
              <div className="text-[11px] font-bold uppercase text-neutral-500 mb-1.5">Rejestr defektów</div>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={opts.include_defects_summary} onChange={() => toggle('include_defects_summary')} /> Podsumowanie defektów</label>
                <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={opts.include_defects} onChange={() => toggle('include_defects')} /> Lista defektów</label>
                <label className="flex items-center gap-2 pl-5 text-neutral-500 cursor-pointer"><input type="checkbox" checked={opts.only_open_defects} onChange={() => toggle('only_open_defects')} /> Tylko otwarte</label>
                <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={opts.include_history} onChange={() => toggle('include_history')} /> Historia iteracji (Re-openy)</label>
              </div>
            </div>

            <div>
              <div className="text-[11px] font-bold uppercase text-neutral-500 mb-1.5">Dodatkowe</div>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={opts.include_attachments} onChange={() => toggle('include_attachments')} /> Załączniki (screeny / logi)</label>
                <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={opts.include_changelog} onChange={() => toggle('include_changelog')} /> Changelog PLC A / B</label>
                <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={opts.include_audit} onChange={() => toggle('include_audit')} /> Audyt spójności</label>
              </div>
            </div>

            <div className="text-[11px] text-neutral-500 pt-2 border-t border-neutral-200 dark:border-neutral-700">
              {loading ? 'Odświeżanie podglądu...' : `Sekcji / tabel w raporcie: ${preview?.table_count ?? 0}`}
            </div>

            <div className="mt-auto space-y-2 pt-2">
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownload}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold shadow-sm disabled:opacity-50"
              >
                <Download size={14} /> {downloading ? 'Generowanie...' : 'Pobierz dokument .docx'}
              </button>
              <button type="button" onClick={onClose} className="w-full px-3 py-1.5 rounded-lg bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200 font-medium">
                Zamknij
              </button>
            </div>
          </div>

          {/* Live preview pane */}
          <div className="flex-1 overflow-y-auto p-6 bg-neutral-100 dark:bg-[#161616]">
            <div className="max-w-4xl mx-auto bg-white dark:bg-[#222] rounded-lg shadow border border-neutral-200 dark:border-neutral-700 p-6 space-y-6">
              <div className="border-b border-neutral-200 dark:border-neutral-700 pb-4 text-center">
                <div className="text-lg font-bold text-[#385723] dark:text-emerald-400">
                  {project.project_name || project.name} – Raport Testów Oprogramowania PLC
                </div>
                <div className="text-xs text-neutral-500 mt-1">
                  {project.document_number || 'Brak numeru dokumentu'} {project.doc_version ? `(${project.doc_version})` : ''} • {project.classification || 'Poufne'}
                </div>
              </div>

              {(preview?.sections || []).length === 0 ? (
                <div className="text-center py-10 text-xs text-neutral-400">Zaznacz przynajmniej jedną sekcję po lewej stronie.</div>
              ) : (preview.sections || []).map((sec, sIdx) => (
                <div key={sIdx} className="space-y-1.5">
                  <h4 className="text-sm font-bold text-[#385723] dark:text-emerald-400">{sec.title}</h4>
                  <div className="overflow-x-auto border border-neutral-300 dark:border-neutral-700 rounded">
                    <table className="w-full text-[11px] border-collapse">
                      <thead className="bg-[#f2f5ef] dark:bg-neutral-800">
                        <tr>
                          {sec.headers.map((h, i) => (
                            <th key={i} className="px-2 py-1.5 text-left font-bold text-[#385723] dark:text-emerald-300 border-b border-neutral-300 dark:border-neutral-700">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                        {sec.rows.length === 0 ? (
                          <tr><td colSpan={sec.headers.length} className="px-2 py-3 text-center text-neutral-400">Brak danych</td></tr>
                        ) : sec.rows.map((r, rIdx) => (
                          <tr key={rIdx}>
                            {r.map((cell, cIdx) => {
                              const bc = cIdx === sec.badge_col ? badgeClass(cell) : '';
                              return (
                                <td key={cIdx} className="px-2 py-1.5 align-top whitespace-pre-wrap text-neutral-800 dark:text-neutral-200">
                                  {bc ? (
                                    <span className={`inline-flex px-1.5 py-0.5 rounded-full text-[10px] font-semibold border ${bc}`}>{cell}</span>
                                  ) : cell}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="text-[10px] italic text-center text-neutral-500">{sec.caption}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default QaExportModal;
