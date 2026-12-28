import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  FileText,
  FileSpreadsheet,
  CheckSquare,
  Square,
  Search,
  Layers,
  Sparkles,
  RefreshCw,
  Archive,
  Lock,
  ExternalLink,
  Download,
  Trash2
} from 'lucide-react';
import toast from 'react-hot-toast';
import API_URL from '../../config';
import executiveApi, { getStoredExecToken } from '../../api/executiveAxios';
import {
  exportCustomExecutivePdf,
  exportCustomExecutiveWorkbook
} from './executiveExportUtils';

const SECTION_ITEMS = [
  { id: 'kpi', label: 'Podsumowanie KPI (8 wskaźników + trendy %)' },
  { id: 'charts', label: 'Diagramy i rozkłady przekrojowe (PDF)' },
  { id: 'orders', label: 'Wykaz Zleceń produkcyjnych' },
  { id: 'products', label: 'Wyprodukowane urządzenia / produkty' },
  { id: 'inquiries', label: 'Zapytania ofertowe (Sprzedaż)' },
  { id: 'issues', label: 'Jakość i Usterki produkcyjne' },
  { id: 'rcp', label: 'Zespół i Projekty (RCP)' },
  { id: 'warranty', label: 'Serwis i Gwarancje (SLA, koszty)' },
  { id: 'fleet', label: 'Flota i Mobilność (ETA Baza)' },
  { id: 'finance', label: 'Finanse i Wyceny zarządcze' }
];

const ENTITY_CATEGORIES = [
  { id: 'order', label: 'Zlecenia', listKey: 'orders', getLabel: (r) => `${r.order_number} — ${r.name}`, getSub: (r) => `${r.client_name} • ${r.status}` },
  { id: 'product', label: 'Produkty', listKey: 'products', getLabel: (r) => `${r.name} (${r.serial_number})`, getSub: (r) => `${r.order_number} • ${r.status}` },
  { id: 'inquiry', label: 'Zapytania', listKey: 'inquiries', getLabel: (r) => `${r.ticket_number} — ${r.subject}`, getSub: (r) => `${r.sender_name} • ${r.status}` },
  { id: 'issue', label: 'Usterki', listKey: 'issues', getLabel: (r) => `${r.issue_number} — ${r.location}`, getSub: (r) => `${r.priority} • ${r.status}` },
  { id: 'rcp_project', label: 'Projekty RCP', listKey: 'rcpProjects', getLabel: (r) => r.name, getSub: (r) => `${r.hours} h • ${r.workers} os.` },
  { id: 'warranty_ticket', label: 'Gwarancje', listKey: 'warrantyTickets', getLabel: (r) => `${r.ticket_number} — ${r.title}`, getSub: (r) => `${r.vendor_name} • ${r.status}` },
  { id: 'fleet_vehicle', label: 'Flota', listKey: 'fleetVehicles', getLabel: (r) => `${r.name} (${r.plate_number})`, getSub: (r) => `${r.type_label} • ${r.status}` }
];

const formatBytes = (bytes) => {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
};

const buildArchiveDownloadUrl = (reportId, inline = false) => {
  const token = getStoredExecToken();
  const params = new URLSearchParams();
  if (inline) params.set('inline', '1');
  if (token && token !== 'cookie') params.set('exec_token', token);
  const qs = params.toString();
  return `${API_URL}/executive/reports/${reportId}/download${qs ? `?${qs}` : ''}`;
};

const ExecutiveExportBuilderModal = ({ isOpen, onClose, data, user }) => {
  const [modalTab, setModalTab] = useState('builder'); // 'builder' | 'archive'
  const [reportTitle, setReportTitle] = useState('Sprawozdanie Zarządcze ETA');
  const [introNote, setIntroNote] = useState('');
  const [saveToArchive, setSaveToArchive] = useState(true);
  const [sections, setSections] = useState({
    kpi: true,
    charts: true,
    orders: true,
    products: true,
    inquiries: true,
    issues: true,
    rcp: true,
    warranty: true,
    fleet: true,
    finance: true
  });

  const [activeEntityCat, setActiveEntityCat] = useState('order');
  const [entitySearch, setEntitySearch] = useState('');
  const [selectedEntities, setSelectedEntities] = useState([]);
  const [generating, setGenerating] = useState(false);

  // Archiwum sprawozdań
  const [archiveList, setArchiveList] = useState([]);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveSearch, setArchiveSearch] = useState('');

  const fetchArchive = async () => {
    setArchiveLoading(true);
    try {
      const res = await executiveApi.get('/reports');
      setArchiveList(Array.isArray(res.data) ? res.data : []);
    } catch {
      setArchiveList([]);
    } finally {
      setArchiveLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchArchive();
    }
  }, [isOpen]);

  const currentCatMeta = ENTITY_CATEGORIES.find((c) => c.id === activeEntityCat) || ENTITY_CATEGORIES[0];

  const categoryRows = useMemo(() => {
    const raw = data?.drilldowns?.[currentCatMeta.listKey] || [];
    const q = entitySearch.trim().toLowerCase();
    if (!q) return raw.slice(0, 60);
    return raw
      .filter((r) => `${currentCatMeta.getLabel(r)} ${currentCatMeta.getSub(r)}`.toLowerCase().includes(q))
      .slice(0, 60);
  }, [data, currentCatMeta, entitySearch]);

  const filteredArchive = useMemo(() => {
    const q = archiveSearch.trim().toLowerCase();
    if (!q) return archiveList;
    return archiveList.filter(
      (r) =>
        String(r.title || '').toLowerCase().includes(q) ||
        String(r.period_label || '').toLowerCase().includes(q) ||
        String(r.author_name || '').toLowerCase().includes(q)
    );
  }, [archiveList, archiveSearch]);

  if (!isOpen || !data) return null;

  const toggleSection = (id) => setSections((prev) => ({ ...prev, [id]: !prev[id] }));

  const setAllSections = (val) => {
    const next = {};
    SECTION_ITEMS.forEach((s) => {
      next[s.id] = val;
    });
    setSections(next);
  };

  const isEntitySelected = (type, id) =>
    selectedEntities.some((e) => e.type === type && Number(e.id) === Number(id));

  const toggleEntity = (type, row) => {
    const id = row.id;
    const label = currentCatMeta.getLabel(row);
    setSelectedEntities((prev) => {
      if (prev.some((e) => e.type === type && Number(e.id) === Number(id))) {
        return prev.filter((e) => !(e.type === type && Number(e.id) === Number(id)));
      }
      if (prev.length >= 15) {
        toast.error('Możesz dołączyć maksymalnie 15 rozwiniętych kart szczegółowych.');
        return prev;
      }
      return [...prev, { type, id, label }];
    });
  };

  const fetchDetailedEntities = async () => {
    if (selectedEntities.length === 0) return [];
    const params = {};
    if (data?.range?.start) params.start = data.range.start;
    if (data?.range?.end) params.end = data.range.end;
    if (data?.range?.label) params.periodLabel = data.range.label;

    const results = await Promise.all(
      selectedEntities.map((item) =>
        executiveApi
          .get(`/entity/${item.type}/${item.id}`, { params })
          .then((res) => res.data)
          .catch(() => null)
      )
    );
    return results.filter(Boolean);
  };

  const handleExport = async (format) => {
    const anySection = Object.values(sections).some(Boolean);
    if (!anySection && selectedEntities.length === 0) {
      return toast.error('Zaznacz przynajmniej jedną sekcję lub pozycję szczegółową');
    }

    setGenerating(true);
    try {
      const detailedEntities = await fetchDetailedEntities();
      const opts = {
        title: reportTitle.trim() || 'Sprawozdanie Zarządcze ETA',
        introNote,
        saveToArchive,
        sections,
        detailedEntities
      };

      const ok =
        format === 'pdf'
          ? await exportCustomExecutivePdf(data, user, opts)
          : await exportCustomExecutiveWorkbook(data, opts);

      if (ok && saveToArchive) {
        fetchArchive();
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleDeleteArchived = async (rep) => {
    if (!window.confirm(`Czy na pewno trwale usunąć sprawozdanie „${rep.title}” z zaszyfrowanego archiwum?`)) return;
    try {
      await executiveApi.delete(`/reports/${rep.id}`);
      toast.success('Usunięto sprawozdanie z archiwum');
      setArchiveList((prev) => prev.filter((item) => item.id !== rep.id));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd usuwania sprawozdania');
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

        {/* Nagłówek + przełącznik Kreator / Archiwum */}
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-700 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary-50 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400 flex items-center justify-center">
              <Layers size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-neutral-900 dark:text-white">
                Sprawozdania Zarządcze (PDF / Excel)
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Okres: <strong>{data.range?.label}</strong> • Szyfrowane archiwum AES-256-GCM
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setModalTab('builder')}
                className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer ${
                  modalTab === 'builder'
                    ? 'bg-primary-500 text-white shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                }`}
              >
                <Sparkles size={13} />
                Nowe sprawozdanie
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalTab('archive');
                  fetchArchive();
                }}
                className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer ${
                  modalTab === 'archive'
                    ? 'bg-primary-500 text-white shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                }`}
              >
                <Archive size={13} />
                Zapisane archiwum ({archiveList.length})
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* ZAKŁADKA 1: KREATOR */}
        {modalTab === 'builder' ? (
          <>
            <div className="p-6 overflow-y-auto flex-1 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                    Tytuł sprawozdania
                  </label>
                  <input
                    type="text"
                    value={reportTitle}
                    onChange={(e) => setReportTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                    Komentarz / uwaga wprowadzająca (opcjonalnie)
                  </label>
                  <input
                    type="text"
                    value={introNote}
                    onChange={(e) => setIntroNote(e.target.value)}
                    placeholder="Np. Podsumowanie wyników przed posiedzeniem Zarządu..."
                    className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-xs text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
              </div>

              {/* Sekcje zbiorcze */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    1. Wybierz sekcje zbiorcze do sprawozdania
                  </h3>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setAllSections(true)}
                      className="text-primary-600 dark:text-primary-400 font-semibold hover:underline cursor-pointer"
                    >
                      Zaznacz wszystko
                    </button>
                    <span className="text-neutral-300 dark:text-neutral-600">|</span>
                    <button
                      type="button"
                      onClick={() => setAllSections(false)}
                      className="text-neutral-500 hover:underline cursor-pointer"
                    >
                      Odznacz wszystko
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SECTION_ITEMS.map((item) => {
                    const checked = Boolean(sections[item.id]);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => toggleSection(item.id)}
                        className={`p-3 rounded-xl border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                          checked
                            ? 'bg-primary-50/70 dark:bg-primary-900/20 border-primary-300 dark:border-primary-700 text-neutral-900 dark:text-white'
                            : 'bg-neutral-50 dark:bg-neutral-900/60 border-neutral-200 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        {checked ? (
                          <CheckSquare size={16} className="text-primary-500 shrink-0" />
                        ) : (
                          <Square size={16} className="text-neutral-400 shrink-0" />
                        )}
                        <div className="text-xs font-semibold truncate">{item.label}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Rozwinięte karty szczegółowe */}
              <div className="space-y-3 pt-2 border-t border-neutral-200 dark:border-neutral-700">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                      <Sparkles size={13} className="text-primary-500" />
                      2. Dołącz rozwinięte karty szczegółowe (osobna strona PDF / osobny arkusz Excel)
                    </h3>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Każda zaznaczona pozycja rozpocznie się na nowej, czystej stronie bez ucinania elementów.
                    </p>
                  </div>
                  {selectedEntities.length > 0 && (
                    <span className="px-2.5 py-1 rounded-full bg-primary-500 text-white text-xs font-bold">
                      Wybrano: {selectedEntities.length}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {ENTITY_CATEGORIES.map((cat) => {
                    const count = (data?.drilldowns?.[cat.listKey] || []).length;
                    const active = activeEntityCat === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setActiveEntityCat(cat.id);
                          setEntitySearch('');
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          active
                            ? 'bg-primary-500 text-white'
                            : 'bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-primary-400'
                        }`}
                      >
                        {cat.label} ({count})
                      </button>
                    );
                  })}
                </div>

                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                  <input
                    type="text"
                    value={entitySearch}
                    onChange={(e) => setEntitySearch(e.target.value)}
                    placeholder={`Szukaj w kategorii ${currentCatMeta.label}...`}
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-xs"
                  />
                </div>

                <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl max-h-44 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-700/70">
                  {categoryRows.length === 0 ? (
                    <div className="py-8 text-center text-xs text-neutral-400">
                      Brak pozycji w kategorii „{currentCatMeta.label}” dla wybranego okresu.
                    </div>
                  ) : (
                    categoryRows.map((row) => {
                      const checked = isEntitySelected(currentCatMeta.id, row.id);
                      return (
                        <button
                          key={`${currentCatMeta.id}-${row.id}`}
                          type="button"
                          onClick={() => toggleEntity(currentCatMeta.id, row)}
                          className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                            checked
                              ? 'bg-primary-50/70 dark:bg-primary-900/25'
                              : 'hover:bg-neutral-50 dark:hover:bg-neutral-700/40'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {checked ? (
                              <CheckSquare size={15} className="text-primary-500 shrink-0" />
                            ) : (
                              <Square size={15} className="text-neutral-400 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
                                {currentCatMeta.getLabel(row)}
                              </div>
                              <div className="text-[11px] text-neutral-500 truncate">
                                {currentCatMeta.getSub(row)}
                              </div>
                            </div>
                          </div>
                          {checked && (
                            <span className="text-[10px] font-bold uppercase text-primary-600 dark:text-primary-400 shrink-0">
                              + Osobna karta
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>

                {selectedEntities.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {selectedEntities.map((item) => (
                      <span
                        key={`${item.type}-${item.id}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-primary-100 dark:bg-primary-900/40 text-primary-800 dark:text-primary-200 border border-primary-300 dark:border-primary-700"
                      >
                        <span className="max-w-[220px] truncate">{item.label}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedEntities((prev) =>
                              prev.filter((x) => !(x.type === item.type && Number(x.id) === Number(item.id)))
                            )
                          }
                          className="hover:text-rose-600 cursor-pointer"
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Stopka Kreatora */}
            <div className="px-6 py-4 bg-neutral-50 dark:bg-neutral-900/70 border-t border-neutral-200 dark:border-neutral-700 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <label className="inline-flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveToArchive}
                  onChange={(e) => setSaveToArchive(e.target.checked)}
                  className="rounded text-primary-500 focus:ring-primary-500"
                />
                <Lock size={13} className="text-emerald-500" />
                <span>Zapisz kopię w zaszyfrowanym archiwum (AES-256)</span>
              </label>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => handleExport('xlsx')}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  {generating ? <RefreshCw size={14} className="animate-spin" /> : <FileSpreadsheet size={15} />}
                  Pobierz Excel (.xlsx)
                </button>
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => handleExport('pdf')}
                  className="px-4 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2 shadow-sm shadow-primary-500/25 cursor-pointer"
                >
                  {generating ? <RefreshCw size={14} className="animate-spin" /> : <FileText size={15} />}
                  Pobierz Sprawozdanie PDF
                </button>
              </div>
            </div>
          </>
        ) : (
          /* ZAKŁADKA 2: ZASZYFROWANE ARCHIWUM SPRAWOZDAŃ */
          <div className="p-6 overflow-y-auto flex-1 space-y-4">
            <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-3 text-xs text-emerald-900 dark:text-emerald-200">
              <Lock size={17} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                Wszystkie zapisane sprawozdania są <strong>szyfrowane na serwerze algorytmem AES-256-GCM</strong> i odszyfrowywane wyłącznie dla autoryzowanych sesji Panelu Zarządu.
              </span>
            </div>

            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                value={archiveSearch}
                onChange={(e) => setArchiveSearch(e.target.value)}
                placeholder="Szukaj sprawozdania po tytule, okresie lub autorze..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-xs"
              />
            </div>

            {archiveLoading ? (
              <div className="py-12 text-center text-xs text-neutral-500 flex items-center justify-center gap-2">
                <RefreshCw size={15} className="animate-spin text-primary-500" />
                Ładowanie zaszyfrowanego archiwum...
              </div>
            ) : filteredArchive.length === 0 ? (
              <div className="py-14 text-center text-xs text-neutral-400">
                Brak zapisanych sprawozdań w archiwum. Wygeneruj raport w zakładce „Nowe sprawozdanie”, aby automatycznie zapisać jego zaszyfrowaną kopię.
              </div>
            ) : (
              <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl divide-y divide-neutral-100 dark:divide-neutral-700/70">
                {filteredArchive.map((rep) => (
                  <div
                    key={rep.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-neutral-50 dark:hover:bg-neutral-900/40"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          rep.format === 'pdf'
                            ? 'bg-primary-50 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400'
                            : 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {rep.format === 'pdf' ? <FileText size={19} /> : <FileSpreadsheet size={19} />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-white truncate">
                            {rep.title}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200">
                            {rep.format}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                            <Lock size={10} /> AES-256
                          </span>
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                          Okres: <strong>{rep.period_label || '—'}</strong> • Autor: {rep.author_name || '—'} •{' '}
                          {new Date(rep.created_at).toLocaleString('pl-PL')} • {formatBytes(rep.file_size)}
                          {rep.detail_count > 0 ? ` • Karty szczegółowe: ${rep.detail_count}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {rep.format === 'pdf' && (
                        <a
                          href={buildArchiveDownloadUrl(rep.id, true)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-primary-50 hover:bg-primary-100 dark:bg-primary-900/30 dark:hover:bg-primary-900/50 text-primary-700 dark:text-primary-300 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <ExternalLink size={13} />
                          Podgląd
                        </a>
                      )}
                      <a
                        href={buildArchiveDownloadUrl(rep.id, false)}
                        className="px-3 py-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-200 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Download size={13} />
                        Pobierz
                      </a>
                      <button
                        type="button"
                        onClick={() => handleDeleteArchived(rep)}
                        className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30 cursor-pointer"
                        title="Usuń sprawozdanie z archiwum"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default ExecutiveExportBuilderModal;
