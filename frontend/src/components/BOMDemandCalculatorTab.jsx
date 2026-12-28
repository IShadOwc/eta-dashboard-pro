import React, { useState, useEffect } from 'react';
import { 
  Calculator, Package, AlertTriangle, CheckCircle, Boxes, ArrowRight, 
  Truck, Search, Download, Plus, Trash2, RefreshCw, ShoppingCart, 
  ShieldAlert, Layers, ExternalLink, Calendar, Info, Check, AlertOctagon
} from 'lucide-react';
import * as XLSX from 'xlsx';
import api from '../api/axios';
import toast from 'react-hot-toast';

const BOMDemandCalculatorTab = ({ initialTemplateId = null }) => {
  const [templates, setTemplates] = useState([]);
  const [templatesLoading, setTemplatesLoading] = useState(true);

  // Lista pozycji planu produkcyjnego: [{ template_id, quantity }]
  const [plans, setPlans] = useState([
    { template_id: initialTemplateId || '', quantity: 1 }
  ]);

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  // Filtry tabeli
  const [activeFilter, setActiveFilter] = useState('all'); // 'all', 'shortages', 'available'
  const [searchTerm, setSearchTerm] = useState('');

  // Modal tworzenia nowej dostawy dla braków
  const [isDeliveryModalOpen, setIsDeliveryModalOpen] = useState(false);
  const [deliverySupplier, setDeliverySupplier] = useState('TME');
  const [deliveryDate, setDeliveryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().split('T')[0];
  });
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [creatingDelivery, setCreatingDelivery] = useState(false);

  // Pobierz szablony BOM przy starcie
  useEffect(() => {
    const fetchTemplates = async () => {
      try {
        setTemplatesLoading(true);
        const res = await api.get('/bom-templates');
        setTemplates(res.data || []);
        if (res.data?.length > 0) {
          setPlans([{ template_id: initialTemplateId || res.data[0].id, quantity: 1 }]);
        }
      } catch (err) {
        console.error('Błąd pobierania szablonów BOM:', err);
        toast.error('Nie udało się pobrać szablonów BOM');
      } finally {
        setTemplatesLoading(false);
      }
    };
    fetchTemplates();
  }, [initialTemplateId]);

  // Obsługa dodawania/usuwania pozycji z planu produkcyjnego
  const handleAddPlanItem = () => {
    const firstAvailable = templates[0]?.id || '';
    setPlans(prev => [...prev, { template_id: firstAvailable, quantity: 1 }]);
  };

  const handleRemovePlanItem = (index) => {
    if (plans.length <= 1) return;
    setPlans(prev => prev.filter((_, i) => i !== index));
  };

  const handlePlanChange = (index, field, value) => {
    setPlans(prev => {
      const updated = [...prev];
      updated[index] = {
        ...updated[index],
        [field]: field === 'quantity' ? Math.max(1, parseInt(value) || 1) : value
      };
      return updated;
    });
  };

  // Uruchomienie kalkulacji zapotrzebowania MRP
  const handleCalculate = async () => {
    const validPlans = plans.filter(p => p.template_id && p.quantity > 0);
    if (validPlans.length === 0) {
      return toast.error('Wybierz przynajmniej jeden szablon BOM oraz podaj ilość');
    }

    try {
      setLoading(true);
      const res = await api.post('/bom-templates/calculate-demand', { plans: validPlans });
      setResult(res.data);

      if (res.data?.summary?.shortage_components_count > 0) {
        toast(`Wykryto ${res.data.summary.shortage_components_count} brakujących pozycji!`, {
          icon: '⚠️',
          style: { background: '#f59e0b', color: '#fff' }
        });
      } else {
        toast.success('Wszystkie komponenty są w pełni dostępne w magazynie!');
      }
    } catch (err) {
      console.error('Błąd kalkulacji zapotrzebowania:', err);
      toast.error(err.response?.data?.message || 'Błąd podczas przeliczania zapotrzebowania');
    } finally {
      setLoading(false);
    }
  };

  // Eksport wyników kalkulacji do Excela (.xlsx)
  const handleExportExcel = () => {
    if (!result || !result.items || result.items.length === 0) {
      return toast.error('Brak danych do eksportu');
    }

    try {
      const excelRows = result.items.map(item => ({
        'Indeks / Kod': item.index_code,
        'Nazwa Komponentu': item.name,
        'Kategoria': item.category,
        'Jednostka': item.unit,
        'Wymagane na partię': item.required_quantity,
        'Stan bieżący w magazynie': item.current_stock,
        'Stan minimalny': item.min_stock,
        'Bilans po montażu': item.balance,
        'Brak (Deficyt)': item.deficit > 0 ? item.deficit : 0,
        'Oczekujące dostawy': item.incoming_stock,
        'Status dostępności': item.status
      }));

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(excelRows);
      XLSX.utils.book_append_sheet(wb, ws, 'Zapotrzebowanie_BOM_MRP');

      const dateStr = new Date().toISOString().substring(0, 10);
      XLSX.writeFile(wb, `Zapotrzebowanie_BOM_MRP_${dateStr}.xlsx`);
      toast.success('Wyeksportowano zestawienie zapotrzebowania do pliku Excel!');
    } catch (err) {
      console.error('Błąd eksportu Excel:', err);
      toast.error('Błąd generowania pliku Excel');
    }
  };

  // Utworzenie oczekującej dostawy dla brakujących komponentów
  const handleCreateShortageDelivery = async () => {
    if (!result?.shortages || result.shortages.length === 0) {
      return toast.error('Brak komponentów oznaczonych jako deficytowe');
    }

    try {
      setCreatingDelivery(true);
      const deliveryPayload = {
        supplier_name: deliverySupplier || 'Zaopatrzenie MRP',
        expected_date: deliveryDate,
        notes: deliveryNotes || `Automatyczne zamówienie braków MRP (${result.plans?.map(p => `${p.quantity}x ${p.template_name}`).join(', ')})`,
        items: result.shortages.map(s => ({
          component_id: s.component_id,
          quantity: s.deficit
        }))
      };

      await api.post('/deliveries', deliveryPayload);
      toast.success(`Utworzono oczekującą dostawę z ${result.shortages.length} brakującymi pozycjami!`);
      setIsDeliveryModalOpen(false);

      // Odśwież kalkulację, aby uwzględniła nową dostawę
      setTimeout(() => {
        handleCalculate();
      }, 300);
    } catch (err) {
      console.error('Błąd tworzenia dostawy dla braków:', err);
      toast.error('Nie udało się utworzyć dostawy');
    } finally {
      setCreatingDelivery(false);
    }
  };

  // Filtrowanie wyświetlanych w tabeli pozycji
  const filteredItems = (result?.items || []).filter(item => {
    if (activeFilter === 'shortages' && !item.is_shortage) return false;
    if (activeFilter === 'available' && item.is_shortage) return false;

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matchesName = item.name?.toLowerCase().includes(term);
      const matchesCode = item.index_code?.toLowerCase().includes(term);
      const matchesCat = item.category?.toLowerCase().includes(term);
      return matchesName || matchesCode || matchesCat;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* KARTA KONFIGURACJI ZAPOTRZEBOWANIA */}
      <div className="bg-white dark:bg-neutral-800 p-6 rounded-3xl border border-neutral-200/80 dark:border-neutral-700/80 shadow-sm space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-neutral-100 dark:border-neutral-700/60">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-primary-600 text-white rounded-2xl shadow-sm">
              <Calculator size={24} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                Kalkulator Zapotrzebowania Materiałowego (MRP)
                <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-primary-50 text-primary-700 dark:bg-primary-950/60 dark:text-primary-300 border border-primary-200 dark:border-primary-800">
                  BOM Engine
                </span>
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Wybierz wyroby oraz planowane ilości, aby sprawdzić dostępność części w magazynie i natychmiast wykryć braki
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleAddPlanItem}
              className="px-3.5 py-2 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-200 rounded-xl font-semibold text-xs flex items-center gap-1.5 transition-all"
            >
              <Plus size={15} /> Dodaj kolejny wyrób do partii
            </button>
          </div>
        </div>

        {/* LISTA WYROBÓW W PLANIE */}
        <div className="space-y-3">
          <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider block">
            Planowana Partia Produkcyjna:
          </label>

          {plans.map((planItem, idx) => (
            <div 
              key={idx}
              className="flex flex-col sm:flex-row sm:items-center gap-3 p-3.5 bg-neutral-50 dark:bg-neutral-900/60 rounded-2xl border border-neutral-200/60 dark:border-neutral-700/50"
            >
              <span className="text-xs font-bold text-neutral-400 dark:text-neutral-500 w-6 text-center">
                #{idx + 1}
              </span>

              {/* Wybór Szablonu BOM */}
              <div className="flex-1">
                <select
                  value={planItem.template_id}
                  onChange={(e) => handlePlanChange(idx, 'template_id', e.target.value)}
                  disabled={templatesLoading}
                  className="w-full px-3.5 py-2.5 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl text-xs font-semibold text-neutral-900 dark:text-white outline-none focus:ring-2 focus:ring-primary-500 transition-all"
                >
                  <option value="">-- Wybierz strukturę / szablon BOM wyrobu --</option>
                  {templates.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.items?.length || 0} podzespołów głównych)
                    </option>
                  ))}
                </select>
              </div>

              {/* Wybór Ilości */}
              <div className="flex items-center gap-2">
                <span className="text-xs text-neutral-500 font-medium">Ilość:</span>
                <input
                  type="number"
                  min="1"
                  value={planItem.quantity}
                  onChange={(e) => handlePlanChange(idx, 'quantity', e.target.value)}
                  className="w-20 px-3 py-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl text-xs font-bold text-center text-neutral-900 dark:text-white outline-none focus:ring-2 focus:ring-primary-500"
                />
                <span className="text-xs font-bold text-neutral-500">szt.</span>

                {/* Szybkie przyciski ilości */}
                <div className="flex items-center gap-1">
                  {[1, 5, 10].map(q => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handlePlanChange(idx, 'quantity', q)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                        planItem.quantity === q
                          ? 'bg-primary-600 text-white'
                          : 'bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-300'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              {/* Usunięcie pozycji */}
              {plans.length > 1 && (
                <button
                  onClick={() => handleRemovePlanItem(idx)}
                  className="p-2 text-neutral-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition-colors self-end sm:self-auto"
                  title="Usuń pozycję z planu"
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* PRZYCISK URUCHOMIENIA KALKULACJI */}
        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-neutral-500 dark:text-neutral-400">
            Kalkulator rekurencyjnie przelicza wszystkie poziomy złożeń i porównuje ze stanami w magazynie.
          </span>

          <button
            onClick={handleCalculate}
            disabled={loading || templatesLoading}
            className="px-6 py-3 bg-primary-600 hover:bg-primary-700 text-white rounded-2xl font-bold text-sm flex items-center gap-2 shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
          >
            {loading ? <RefreshCw size={18} className="animate-spin" /> : <Calculator size={18} />}
            {loading ? 'Przeliczanie zapotrzebowania...' : 'Przelicz Dostępność Magazynową'}
          </button>
        </div>
      </div>

      {/* WYNIKI KALKULACJI */}
      {result && (
        <div className="space-y-6">
          {/* PULPIT WSKAŹNIKÓW GOTOWOŚCI (KPI) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* KPI 1: Gotowość do produkcji */}
            <div className={`p-5 rounded-2xl border shadow-sm transition-all ${
              result.summary?.can_produce 
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800' 
                : 'bg-white dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700'
            }`}>
              <div className="flex items-center justify-between text-neutral-500">
                <span className="text-[11px] font-bold uppercase tracking-wider">Gotowość do Produkcji</span>
                {result.summary?.can_produce ? (
                  <CheckCircle size={20} className="text-emerald-500" />
                ) : (
                  <AlertTriangle size={20} className="text-amber-500" />
                )}
              </div>
              <div className="mt-2 text-3xl font-black text-neutral-900 dark:text-white">
                {result.summary?.readiness_percentage}%
              </div>
              <div className="w-full bg-neutral-200 dark:bg-neutral-700 rounded-full h-2 mt-2 overflow-hidden">
                <div 
                  className={`h-2 rounded-full transition-all ${
                    result.summary?.can_produce ? 'bg-emerald-500' : (result.summary?.readiness_percentage > 50 ? 'bg-amber-500' : 'bg-rose-500')
                  }`}
                  style={{ width: `${result.summary?.readiness_percentage}%` }}
                ></div>
              </div>
              <div className={`text-[11px] mt-2 font-semibold ${result.summary?.can_produce ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                {result.summary?.can_produce ? '✓ Wszystkie części na stanie' : `⚠️ Braki blokujące montaż: ${result.summary?.shortage_components_count}`}
              </div>
            </div>

            {/* KPI 2: Wymagane pozycje BOM */}
            <div className="bg-white dark:bg-neutral-800 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
              <div className="flex items-center justify-between text-neutral-500">
                <span className="text-[11px] font-bold uppercase tracking-wider">Indeksy w Złożeniu</span>
                <Boxes size={18} className="text-primary-500" />
              </div>
              <div className="mt-2 text-3xl font-black text-neutral-900 dark:text-white">
                {result.summary?.total_distinct_components}
              </div>
              <div className="text-[11px] text-neutral-400 font-medium mt-3">
                Unikalnych podzespołów w strukturze partii
              </div>
            </div>

            {/* KPI 3: Pozycje w 100% dostępne */}
            <div className="bg-white dark:bg-neutral-800 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
              <div className="flex items-center justify-between text-neutral-500">
                <span className="text-[11px] font-bold uppercase tracking-wider">Zabezpieczone w 100%</span>
                <Check size={18} className="text-emerald-500" />
              </div>
              <div className="mt-2 text-3xl font-black text-emerald-600 dark:text-emerald-400">
                {result.summary?.ready_components_count}
              </div>
              <div className="text-[11px] text-neutral-400 font-medium mt-3">
                Części z wystarczającym zapasem magazynowym
              </div>
            </div>

            {/* KPI 4: Braki materiałowe */}
            <div className={`p-5 rounded-2xl border shadow-sm ${
              result.summary?.shortage_components_count > 0 
                ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800' 
                : 'bg-white dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700'
            }`}>
              <div className="flex items-center justify-between text-neutral-500">
                <span className="text-[11px] font-bold uppercase tracking-wider">Braki (Deficyt)</span>
                <ShieldAlert size={18} className={result.summary?.shortage_components_count > 0 ? "text-rose-500" : "text-neutral-400"} />
              </div>
              <div className={`mt-2 text-3xl font-black ${result.summary?.shortage_components_count > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-neutral-900 dark:text-white'}`}>
                {result.summary?.shortage_components_count}
              </div>
              <div className={`text-[11px] font-medium mt-3 ${result.summary?.shortage_components_count > 0 ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-neutral-400'}`}>
                {result.summary?.shortage_components_count > 0 ? 'Wymaga zamówienia do zaopatrzenia' : 'Brak deficytów'}
              </div>
            </div>
          </div>

          {/* PASEK AKCJI DLA BRAKÓW */}
          {result.summary?.shortage_components_count > 0 && (
            <div className="p-4 bg-amber-500/10 dark:bg-amber-950/25 rounded-2xl border border-amber-300/80 dark:border-amber-800/60 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-500 text-white rounded-xl">
                  <ShoppingCart size={20} />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-neutral-900 dark:text-white">
                    Wykryto {result.summary.shortage_components_count} brakujących podzespołów blokujących montaż
                  </h4>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400">
                    Możesz jednym kliknięciem wygenerować zapotrzebowanie materiałowe i utworzyć nową dostawę w magazynie
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsDeliveryModalOpen(true)}
                  className="px-4 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-xl font-bold text-xs flex items-center gap-2 shadow-md transition-all"
                >
                  <Truck size={15} /> Utwórz Oczekującą Dostawę dla Braków
                </button>
              </div>
            </div>
          )}

          {/* TABELA ZESTAWIENIA KOMPONENTÓW */}
          <div className="bg-white dark:bg-neutral-800 p-6 rounded-3xl border border-neutral-200/80 dark:border-neutral-700/80 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-neutral-100 dark:border-neutral-700">
              {/* Filtry zakładek */}
              <div className="flex items-center gap-1.5 bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl">
                <button
                  onClick={() => setActiveFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    activeFilter === 'all'
                      ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white shadow-sm'
                      : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  Wszystkie pozycje ({result.items.length})
                </button>
                <button
                  onClick={() => setActiveFilter('shortages')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    activeFilter === 'shortages'
                      ? 'bg-rose-500 text-white shadow-sm'
                      : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  Tylko braki ({result.shortages.length})
                </button>
                <button
                  onClick={() => setActiveFilter('available')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    activeFilter === 'available'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  Dostępne ({result.summary.ready_components_count})
                </button>
              </div>

              {/* Szukaj i eksport */}
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                  <input
                    type="text"
                    placeholder="Filtruj komponenty..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-8 pr-3 py-1.5 bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl text-xs text-neutral-800 dark:text-neutral-200 outline-none focus:ring-1 focus:ring-primary-500 w-44 sm:w-56"
                  />
                </div>

                <button
                  onClick={handleExportExcel}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold text-xs flex items-center gap-1.5 transition-colors"
                  title="Pobierz arkusz Excel"
                >
                  <Download size={14} /> Eksportuj .xlsx
                </button>
              </div>
            </div>

            {/* TABELA */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-100 dark:border-neutral-700/60 text-neutral-400 dark:text-neutral-500 uppercase tracking-wider text-[10px]">
                    <th className="py-3 px-3">Komponent / Indeks</th>
                    <th className="py-3 px-3">Kategoria</th>
                    <th className="py-3 px-3 text-right">Zapotrzebowanie</th>
                    <th className="py-3 px-3 text-right">Stan Magazynu</th>
                    <th className="py-3 px-3 text-right">Bilans po montażu</th>
                    <th className="py-3 px-3 text-center">W Drodze (Dostawy)</th>
                    <th className="py-3 px-3 text-center">Status Dostępności</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/40">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="py-8 text-center text-neutral-400 italic">
                        Brak pozycji spełniających kryteria wyszukiwania
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => (
                      <tr 
                        key={item.component_id}
                        className={`hover:bg-neutral-50 dark:hover:bg-neutral-750/30 transition-colors ${
                          item.is_shortage ? 'bg-rose-50/30 dark:bg-rose-950/10' : ''
                        }`}
                      >
                        <td className="py-3 px-3">
                          <div className="font-bold text-neutral-900 dark:text-white">
                            {item.name}
                          </div>
                          <div className="text-[11px] text-neutral-400 font-mono mt-0.5">
                            Kod: {item.index_code}
                          </div>
                        </td>

                        <td className="py-3 px-3 text-neutral-500">
                          <span className="px-2 py-0.5 bg-neutral-100 dark:bg-neutral-900 rounded-md text-[10px]">
                            {item.category}
                          </span>
                        </td>

                        <td className="py-3 px-3 text-right font-bold text-neutral-900 dark:text-white">
                          {item.required_quantity} <span className="font-normal text-neutral-400">{item.unit}</span>
                        </td>

                        <td className="py-3 px-3 text-right font-medium text-neutral-700 dark:text-neutral-300">
                          {item.current_stock} <span className="text-[10px] text-neutral-400">(min: {item.min_stock})</span>
                        </td>

                        <td className="py-3 px-3 text-right font-bold">
                          <span className={`px-2 py-0.5 rounded-lg text-xs ${
                            item.balance < 0 
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 font-black' 
                              : (item.stock_after_production < item.min_stock 
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' 
                                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300')
                          }`}>
                            {item.balance > 0 ? `+${item.balance}` : item.balance} {item.unit}
                          </span>
                        </td>

                        <td className="py-3 px-3 text-center">
                          {item.incoming_stock > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 rounded-md font-bold text-[11px]">
                              <Truck size={12} /> +{item.incoming_stock} {item.unit}
                            </span>
                          ) : (
                            <span className="text-neutral-400">-</span>
                          )}
                        </td>

                        <td className="py-3 px-3 text-center">
                          {item.is_shortage ? (
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold text-[10px] ${
                              item.covered_by_incoming 
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                            }`}>
                              {item.covered_by_incoming ? 'W drodze z dostawy' : `BRAK: ${item.deficit} ${item.unit}`}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 rounded-full font-bold text-[10px]">
                              <CheckCircle size={11} /> Dostępny
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: TWORZENIE DOSTAWY DLA BRAKÓW */}
      {isDeliveryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-neutral-800 rounded-3xl border border-neutral-200 dark:border-neutral-700 shadow-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-700 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-primary-100 text-primary-700 dark:bg-primary-950/70 dark:text-primary-400 rounded-xl">
                  <Truck size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                    Utwórz Oczekującą Dostawę (Zamówienie MRP)
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Generowanie zamówienia dla {result?.shortages?.length || 0} brakujących podzespołów
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsDeliveryModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-neutral-700 dark:text-neutral-300 block mb-1">
                  Dostawca / Źródło:
                </label>
                <select
                  value={deliverySupplier}
                  onChange={(e) => setDeliverySupplier(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl font-semibold text-neutral-800 dark:text-neutral-200 outline-none"
                >
                  <option value="TME">TME</option>
                  <option value="DigiKey">DigiKey</option>
                  <option value="Farnell">Farnell</option>
                  <option value="Mouser">Mouser</option>
                  <option value="TEST">TEST</option>
                  <option value="Inny dostawca">Inny dostawca</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-neutral-700 dark:text-neutral-300 block mb-1">
                  Oczekiwana data doręczenia:
                </label>
                <input
                  type="date"
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl font-semibold text-neutral-800 dark:text-neutral-200 outline-none"
                />
              </div>

              <div>
                <label className="font-semibold text-neutral-700 dark:text-neutral-300 block mb-1">
                  Notatki do zamówienia:
                </label>
                <textarea
                  rows="2"
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  placeholder="np. Zamówienie komponentów pod produkcję zlecenia..."
                  className="w-full px-3.5 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl text-neutral-800 dark:text-neutral-200 outline-none resize-none"
                ></textarea>
              </div>

              {/* Podgląd pozycji do zamówienia */}
              <div className="pt-2 border-t border-neutral-100 dark:border-neutral-700">
                <span className="font-bold text-neutral-700 dark:text-neutral-300 block mb-1.5">
                  Pozycje objęte zamówieniem ({result?.shortages?.length || 0}):
                </span>
                <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                  {result?.shortages?.map(s => (
                    <div key={s.component_id} className="p-2 bg-neutral-50 dark:bg-neutral-900 rounded-lg border border-neutral-200 dark:border-neutral-700 flex items-center justify-between text-[11px]">
                      <span className="font-medium text-neutral-800 dark:text-neutral-200 truncate max-w-[260px]">
                        {s.name} ({s.index_code})
                      </span>
                      <span className="font-bold text-rose-600 dark:text-rose-400">
                        +{s.deficit} {s.unit}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-100 dark:border-neutral-700">
              <button
                onClick={() => setIsDeliveryModalOpen(false)}
                className="px-4 py-2 bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-800 dark:text-neutral-200 rounded-xl font-semibold transition-colors text-xs"
              >
                Anuluj
              </button>
              <button
                onClick={handleCreateShortageDelivery}
                disabled={creatingDelivery}
                className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md transition-all disabled:opacity-50"
              >
                {creatingDelivery ? <RefreshCw size={14} className="animate-spin" /> : <Check size={14} />}
                {creatingDelivery ? 'Tworzenie dostawy...' : 'Zatwierdź i Utwórz Dostawę'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BOMDemandCalculatorTab;
