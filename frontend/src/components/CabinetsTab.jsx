import React, { useState, useEffect } from 'react';
import { Plus, Settings, Trash2, Box, X, Search, ChevronRight } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSearchParams } from 'react-router-dom';
import api from '../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import GlobalDeleteConfirmationModal from './GlobalDeleteConfirmationModal';

const CabinetsTab = ({ components, canWrite, isLocked }) => {
  const [cabinets, setCabinets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeCabinet, setActiveCabinet] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(null);

  const [showNewCabinet, setShowNewCabinet] = useState(false);
  const [newCabinetName, setNewCabinetName] = useState('');
  const [newCabinetRows, setNewCabinetRows] = useState(5);
  const [newCabinetCols, setNewCabinetCols] = useState(4);

  const [selectedCell, setSelectedCell] = useState(null); // { row, col }
  const [searchTerm, setSearchTerm] = useState(''); // Local search for adding
  const [globalSearchTerm, setGlobalSearchTerm] = useState(''); // Global search for finding components
  const [assignModalData, setAssignModalData] = useState(null); // Modal for serialized items
  const searchInputRef = React.useRef(null);
  const [searchParams, setSearchParams] = useSearchParams();

  // Odbieranie query paramu z globalnej wyszukiwarki
  useEffect(() => {
    const term = searchParams.get('cabinetSearch');
    if (term) {
      setGlobalSearchTerm(term);
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('cabinetSearch');
      setSearchParams(newParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    fetchCabinets();

    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const fetchCabinets = async () => {
    try {
      const res = await api.get('/cabinets');
      setCabinets(res.data);
      if (res.data.length > 0 && !activeCabinet) {
        setActiveCabinet(res.data[0]);
      } else if (activeCabinet) {
        // Refresh active cabinet
        const updated = res.data.find(c => c.id === activeCabinet.id);
        if (updated) setActiveCabinet(updated);
      }
    } catch (err) {
      toast.error('Błąd pobierania szafek');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateCabinet = async () => {
    if (!newCabinetName.trim()) return;
    try {
      const res = await api.post('/cabinets', {
        name: newCabinetName,
        rows: parseInt(newCabinetRows),
        columns: parseInt(newCabinetCols)
      });
      setCabinets([...cabinets, res.data]);
      setActiveCabinet(res.data);
      setShowNewCabinet(false);
      setNewCabinetName('');
      toast.success('Szafka utworzona');
    } catch (err) {
      toast.error('Błąd tworzenia szafki');
    }
  };

  const handleDeleteCabinet = async () => {
    if (!showDeleteModal) return;
    try {
      await api.delete(`/cabinets/${showDeleteModal.id}`);
      setCabinets(cabinets.filter(c => c.id !== showDeleteModal.id));
      if (activeCabinet?.id === showDeleteModal.id) {
        setActiveCabinet(null);
      }
      toast.success('Usunięto szafkę');
    } catch (err) {
      toast.error('Błąd usuwania');
    } finally {
      setShowDeleteModal(null);
    }
  };

  const handleAssignComponent = async (componentId, quantity, serialIds = null) => {
    if (!activeCabinet || !selectedCell) return;
    try {
      await api.post(`/cabinets/${activeCabinet.id}/locations`, {
        row: selectedCell.row,
        column: selectedCell.col,
        component_id: componentId,
        quantity: parseInt(quantity),
        serialIds
      });
      toast.success('Zaktualizowano przypisanie');
      fetchCabinets();
      setAssignModalData(null);
      // Don't close selectedCell so user can add more or adjust
    } catch (err) {
      toast.error('Błąd przypisywania');
    }
  };

  const openAssignModal = async (comp, inputQtyStr) => {
    const inputQty = parseInt(inputQtyStr) || 0;
    
    // Oblicz przypisane do tej pory z innych komórek
    let assignedCount = 0;
    cabinets.forEach(c => {
      c.locations?.forEach(l => {
        if (l.component_id === comp.id) assignedCount += l.quantity;
      });
    });

    const locInCell = selectedCell.locations?.find(l => l.component_id === comp.id);
    const qtyInCell = locInCell ? locInCell.quantity : 0;
    const currentAssignedSerials = locInCell?.serials || [];

    if (comp.is_serialized) {
      try {
        const res = await api.get(`/cabinets/components/${comp.id}/available-serials`);
        const availableSerials = res.data;
        setAssignModalData({
          comp,
          qty: inputQty,
          availableSerials,
          currentAssignedSerials,
          selectedSerials: currentAssignedSerials.map(s => s.id) // initialize with currently assigned to this cell
        });
      } catch(err) {
        toast.error('Błąd pobierania nr seryjnych');
      }
    } else {
      // Normal assign - Walidacja ilości
      const unassignedStock = (comp.current_stock || 0) - assignedCount;
      const diff = inputQty - qtyInCell;
      if (diff > unassignedStock) {
        toast.error(`Niewystarczająca wolna ilość (dostępne do rozmieszczenia: ${unassignedStock})`);
        return;
      }
      handleAssignComponent(comp.id, inputQty, null);
    }
  };

  const handleClearCell = async () => {
    if (!activeCabinet || !selectedCell) return;
    try {
      await api.delete(`/cabinets/${activeCabinet.id}/locations/${selectedCell.row}/${selectedCell.col}`);
      toast.success('Wyczyszczono komórkę');
      fetchCabinets();
    } catch (err) {
      toast.error('Błąd czyszczenia');
    }
  };

  const filteredComponents = components.filter(c => 
    c.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    c.index_code.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getCellLetter = (col) => String.fromCharCode(64 + col); // 1->A, 2->B...

  const searchResults = React.useMemo(() => {
    if (!globalSearchTerm.trim()) return [];
    const term = globalSearchTerm.toLowerCase();
    const results = [];
    cabinets.forEach(cab => {
      const cabinetMatches = cab.name.toLowerCase().includes(term);

      cab.locations?.forEach(loc => {
        const matchingSerials = loc.serials?.filter(s => s.serial_number.toLowerCase().includes(term)) || [];
        
        if (
          cabinetMatches ||
          loc.component?.name.toLowerCase().includes(term) ||
          loc.component?.index_code.toLowerCase().includes(term) ||
          matchingSerials.length > 0
        ) {
          results.push({
            cabinet: cab,
            location: loc,
            cellName: `${getCellLetter(loc.column)}${loc.row}`,
            matchingSerials: cabinetMatches && matchingSerials.length === 0 ? [] : matchingSerials
          });
        }
      });
    });
    return results;
  }, [globalSearchTerm, cabinets]);

  if (loading) {
    return <div className="p-8 text-center text-neutral-500">Ładowanie szafek...</div>;
  }

  return (
    <div className="flex flex-col md:flex-row gap-6 h-[calc(100vh-250px)] min-h-[600px]">
      
      {/* Pasek Szafek (Lewy) */}
      <div className="w-full md:w-64 flex flex-col gap-3">
        {/* Wyszukiwarka Gdzie Jest Komponent */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={16} />
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Znajdź komponent... (Ctrl+K)"
            value={globalSearchTerm}
            onChange={(e) => setGlobalSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl text-sm focus:ring-2 focus:ring-primary-500 outline-none text-neutral-800 dark:text-neutral-200"
          />
          {globalSearchTerm && (
            <button 
              onClick={() => setGlobalSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {canWrite && (
          <button 
            onClick={() => { if(!isLocked) setShowNewCabinet(true); }}
            disabled={isLocked}
            title={isLocked ? "Tryb konserwacji: Zablokowane" : "Nowa Szafka"}
            className={`w-full py-2 px-4 rounded-xl flex justify-center items-center gap-2 font-medium transition-colors text-sm ${isLocked ? 'bg-neutral-300 text-neutral-500 cursor-not-allowed dark:bg-neutral-800 dark:text-neutral-500' : 'bg-primary-600 hover:bg-primary-700 text-white'}`}
          >
            <Plus size={16} /> Nowa Szafka
          </button>
        )}

        <div className="flex flex-col gap-2 overflow-y-auto pr-1 pb-4 flex-1">
          {globalSearchTerm.trim() !== '' ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2">Wyniki wyszukiwania ({searchResults.length})</p>
              {searchResults.length > 0 ? (
                searchResults.map((res, idx) => (
                  <div 
                    key={`${res.cabinet.id}-${res.location.id}-${idx}`}
                    onClick={() => {
                      setActiveCabinet(res.cabinet);
                      // Znajdź wszystkie locations w tej komórce dla wyświetlenia
                      const cellLocations = res.cabinet.locations?.filter(l => l.row === res.location.row && l.column === res.location.column) || [];
                      setSelectedCell({ row: res.location.row, col: res.location.column, name: res.cellName, locations: cellLocations });
                      setGlobalSearchTerm('');
                    }}
                    className="p-3 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl cursor-pointer hover:border-primary-400 dark:hover:border-primary-500 transition-colors"
                  >
                    <p className="font-semibold text-sm text-neutral-800 dark:text-neutral-200 truncate">{res.location.component?.name}</p>
                    <p className="text-[10px] text-neutral-500 mb-2">{res.location.component?.index_code}</p>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-primary-600 dark:text-primary-400 font-medium">
                        {res.cabinet.name} ({res.cellName})
                      </span>
                      <span className="font-bold bg-neutral-100 dark:bg-neutral-900 px-2 py-0.5 rounded text-neutral-700 dark:text-neutral-300">
                        {res.location.quantity} szt.
                      </span>
                    </div>
                    {res.matchingSerials?.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-neutral-100 dark:border-neutral-700 flex flex-wrap gap-1">
                        {res.matchingSerials.map(ms => (
                          <span key={ms.id} className="text-[10px] bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300 px-1.5 py-0.5 rounded font-mono">
                            {ms.serial_number}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-sm text-neutral-500 text-center py-4">Nie znaleziono w żadnej szafce.</p>
              )}
            </div>
          ) : (
            <>
              <p className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-1 mt-2">Szafki</p>
              {cabinets.map(cab => (
                <div 
                  key={cab.id}
                  onClick={() => { setActiveCabinet(cab); setSelectedCell(null); }}
                  className={`p-3 rounded-xl border cursor-pointer transition-all flex justify-between items-center ${
                    activeCabinet?.id === cab.id 
                      ? 'bg-primary-50 border-primary-200 dark:bg-primary-900/20 dark:border-primary-800' 
                      : 'bg-white border-neutral-200 hover:border-primary-300 dark:bg-neutral-800 dark:border-neutral-700'
                  }`}
                >
                  <div>
                    <p className={`font-semibold text-sm ${activeCabinet?.id === cab.id ? 'text-primary-700 dark:text-primary-400' : 'text-neutral-700 dark:text-neutral-300'}`}>
                      {cab.name}
                    </p>
                    <p className="text-xs text-neutral-500">
                      {cab.rows} rzędów, {cab.columns} kolumn
                    </p>
                  </div>
                  <ChevronRight size={16} className={activeCabinet?.id === cab.id ? 'text-primary-500' : 'text-neutral-400'} />
                </div>
              ))}
              {cabinets.length === 0 && !showNewCabinet && (
                <p className="text-sm text-neutral-500 text-center mt-4">Brak szafek w magazynie.</p>
              )}
            </>
          )}
        </div>
      </div>

      {/* Główny Widok Szafki */}
      <div className="flex-1 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl flex overflow-hidden relative">
        
        {showNewCabinet ? (
          <div className="p-8 w-full max-w-md mx-auto">
            <h2 className="text-xl font-bold mb-6 text-neutral-800 dark:text-white">Kreator nowej szafki</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">Nazwa szafki</label>
                <input 
                  type="text" value={newCabinetName} onChange={(e) => setNewCabinetName(e.target.value)}
                  className="w-full px-4 py-2 bg-neutral-50 border border-neutral-300 rounded-lg dark:bg-neutral-900 dark:border-neutral-600 dark:text-white"
                  placeholder="np. Szafka Narzędziowa A"
                />
              </div>
              <div className="flex gap-4">
                <div className="flex-1">
                  <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">Ilość Rzędów (Wysokość)</label>
                  <input 
                    type="number" min="1" max="20" value={newCabinetRows} onChange={(e) => setNewCabinetRows(e.target.value)}
                    className="w-full px-4 py-2 bg-neutral-50 border border-neutral-300 rounded-lg dark:bg-neutral-900 dark:border-neutral-600 dark:text-white"
                  />
                </div>
                <div className="flex-1">
                  <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">Ilość Kolumn (Szerokość)</label>
                  <input 
                    type="number" min="1" max="20" value={newCabinetCols} onChange={(e) => setNewCabinetCols(e.target.value)}
                    className="w-full px-4 py-2 bg-neutral-50 border border-neutral-300 rounded-lg dark:bg-neutral-900 dark:border-neutral-600 dark:text-white"
                  />
                </div>
              </div>
              <div className="flex gap-3 pt-4">
                <button 
                  onClick={() => setShowNewCabinet(false)}
                  className="flex-1 py-2 px-4 bg-neutral-200 text-neutral-700 rounded-lg hover:bg-neutral-300 dark:bg-neutral-700 dark:text-neutral-200"
                >
                  Anuluj
                </button>
                <button 
                  onClick={handleCreateCabinet}
                  className="flex-1 py-2 px-4 bg-primary-600 text-white rounded-lg hover:bg-primary-700"
                >
                  Utwórz
                </button>
              </div>
            </div>
          </div>
        ) : activeCabinet ? (
          <div className="flex w-full h-full">
            {/* Siatka wizualna */}
            <div className="flex-1 p-6 overflow-auto flex flex-col items-center bg-neutral-50 dark:bg-neutral-900/50">
              <div className="flex justify-between w-full max-w-4xl mb-6">
                <h2 className="text-2xl font-bold text-neutral-800 dark:text-white flex items-center gap-2">
                  <Box className="text-primary-500" /> {activeCabinet.name}
                </h2>
                {canWrite && (
                  <button 
                    onClick={() => { if(!isLocked) setShowDeleteModal(activeCabinet); }}
                    disabled={isLocked}
                    className={`p-2 rounded transition-colors ${isLocked ? 'text-neutral-300 cursor-not-allowed dark:text-neutral-600' : 'text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20'}`}
                    title={isLocked ? "Tryb konserwacji: Zablokowane" : "Usuń szafkę"}
                  >
                    <Trash2 size={20} />
                  </button>
                )}
              </div>

              {/* Rysowanie szafki */}
              <div 
                className="bg-neutral-300 dark:bg-neutral-800 border-[8px] border-neutral-400 dark:border-neutral-700 rounded-lg p-2 shadow-2xl relative"
                style={{
                  display: 'grid',
                  gridTemplateRows: `repeat(${activeCabinet.rows}, minmax(80px, 1fr))`,
                  gridTemplateColumns: `repeat(${activeCabinet.columns}, minmax(100px, 1fr))`,
                  gap: '6px'
                }}
              >
                {/* Generowanie komórek siatki */}
                {Array.from({ length: activeCabinet.rows }).map((_, rIdx) => {
                  const row = rIdx + 1;
                  return Array.from({ length: activeCabinet.columns }).map((_, cIdx) => {
                    const col = cIdx + 1;
                    const cellName = `${getCellLetter(col)}${row}`;
                    const isSelected = selectedCell?.row === row && selectedCell?.col === col;
                    
                    // Znajdź co jest w tej komórce
                    const locations = activeCabinet.locations?.filter(loc => loc.row === row && loc.column === col) || [];
                    const itemCount = locations.reduce((sum, loc) => sum + loc.quantity, 0);
                    const uniqueItems = locations.length;

                    return (
                      <div 
                        key={`${row}-${col}`}
                        onClick={() => setSelectedCell({ row, col, name: cellName, locations })}
                        className={`relative rounded-md flex flex-col justify-between p-2 cursor-pointer transition-all border-b-[6px] ${
                          isSelected 
                            ? 'bg-primary-50 border-primary-500 ring-2 ring-primary-400 dark:bg-primary-900/40 z-10' 
                            : locations.length > 0
                              ? 'bg-white border-neutral-300 hover:bg-neutral-50 dark:bg-neutral-700 dark:border-neutral-600 dark:hover:bg-neutral-600'
                              : 'bg-neutral-200 border-neutral-300 hover:bg-neutral-100 dark:bg-neutral-800 dark:border-neutral-700 dark:hover:bg-neutral-700/80'
                        }`}
                      >
                        <div className="flex justify-between items-start">
                          <span className={`text-xs font-bold ${isSelected ? 'text-primary-700 dark:text-primary-300' : 'text-neutral-500 dark:text-neutral-400'}`}>
                            {cellName}
                          </span>
                          {uniqueItems > 0 && (
                            <span className="w-5 h-5 rounded-full bg-blue-500 text-white text-[10px] flex items-center justify-center font-bold shadow-sm">
                              {uniqueItems}
                            </span>
                          )}
                        </div>
                        
                        <div className="mt-2 flex-1 flex items-end">
                          {itemCount > 0 ? (
                            <div className="w-full text-center">
                              <Box size={18} className="mx-auto text-neutral-500 mb-1" />
                              <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 leading-none">
                                Σ: {itemCount} szt.
                              </span>
                            </div>
                          ) : (
                            <div className="w-full text-center text-neutral-400 dark:text-neutral-600">
                              <Plus size={16} className="mx-auto opacity-50" />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  });
                })}
              </div>
            </div>

            {/* Panel Boczny (Zarządzanie Półką) */}
            <AnimatePresence>
              {selectedCell && (
                <motion.div 
                  initial={{ width: 0, opacity: 0 }}
                  animate={{ width: 320, opacity: 1 }}
                  exit={{ width: 0, opacity: 0 }}
                  className="border-l border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 flex flex-col shadow-[-10px_0_15px_-5px_rgba(0,0,0,0.05)]"
                >
                  <div className="p-4 border-b border-neutral-100 dark:border-neutral-700 flex justify-between items-center bg-neutral-50 dark:bg-neutral-900/50">
                    <h3 className="font-bold text-lg text-neutral-800 dark:text-white flex items-center gap-2">
                      Półka {selectedCell.name}
                    </h3>
                    <button onClick={() => setSelectedCell(null)} className="text-neutral-400 hover:text-neutral-600">
                      <X size={20} />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4">
                    {/* Zawartość Półki */}
                    <div className="mb-6">
                      <h4 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-3">Obecna zawartość</h4>
                      {selectedCell.locations?.length > 0 ? (
                        <div className="space-y-3">
                          {selectedCell.locations.map(loc => (
                            <div key={loc.id} className="bg-white dark:bg-neutral-800 p-4 rounded-xl border-2 border-neutral-200 dark:border-neutral-700 relative group shadow-sm hover:border-primary-300 dark:hover:border-primary-600 transition-colors">
                              <p className="font-bold text-base text-neutral-900 dark:text-white pr-8 break-words leading-tight">
                                {loc.component?.name}
                              </p>
                              <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">{loc.component?.index_code}</p>
                              
                              <div className="mt-3 flex items-center justify-between">
                                <span className="text-xl font-black text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/20 px-3 py-1 rounded-lg">
                                  {loc.quantity} szt.
                                </span>
                                {canWrite && !isLocked && (
                                  <button 
                                    onClick={() => handleAssignComponent(loc.component_id, 0)}
                                    className="text-sm font-medium text-red-500 hover:text-red-700 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/40 px-3 py-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-all"
                                  >
                                    Usuń
                                  </button>
                                )}
                              </div>
                              
                              {loc.serials && loc.serials.length > 0 && (
                                <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-neutral-700 flex flex-wrap gap-2">
                                  {loc.serials.map(s => (
                                    <span key={s.id} className="text-xs bg-neutral-100 text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 px-2 py-1 rounded-md font-mono font-medium border border-neutral-200 dark:border-neutral-700 shadow-sm">
                                      {s.serial_number}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                          {canWrite && !isLocked && (
                            <button 
                              onClick={handleClearCell}
                              className="w-full text-xs py-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded font-medium mt-2"
                            >
                              Wyczyść całą półkę
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="text-center py-6 text-sm text-neutral-400 border border-dashed border-neutral-200 dark:border-neutral-700 rounded-lg">
                          Półka jest pusta
                        </div>
                      )}
                    </div>

                    {/* Dodawanie do półki */}
                    {canWrite && (
                      <div className="border-t border-neutral-100 dark:border-neutral-700 pt-6">
                        <h4 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-3">Dodaj lub zmodyfikuj</h4>
                        <div className="relative mb-3">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" size={16} />
                          <input
                            type="text"
                            placeholder="Szukaj komponentu..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-9 pr-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg text-neutral-800 dark:text-neutral-200 focus:ring-1 focus:ring-primary-500 outline-none"
                          />
                        </div>
                        
                        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                          {filteredComponents.slice(0, 10).map(comp => (
                            <div key={comp.id} className="p-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded flex flex-col gap-2">
                              <div>
                                <p className="text-xs font-semibold text-neutral-800 dark:text-neutral-200 truncate">{comp.name}</p>
                                <p className="text-[10px] text-neutral-500">{comp.index_code}</p>
                              </div>
                              <div className="flex gap-2">
                                <input 
                                  type="number" 
                                  min="1"
                                  placeholder="Ilość" 
                                  id={`qty-${comp.id}`}
                                  className="w-16 px-2 py-1 text-xs border border-neutral-300 dark:border-neutral-600 rounded bg-neutral-50 dark:bg-neutral-900 dark:text-white"
                                />
                                <button 
                                  onClick={() => {
                                    if(isLocked) return;
                                    const qty = document.getElementById(`qty-${comp.id}`).value;
                                    if(qty !== '') openAssignModal(comp, qty);
                                  }}
                                  disabled={isLocked}
                                  className={`flex-1 text-xs font-medium rounded transition-colors ${isLocked ? 'bg-neutral-200 text-neutral-400 cursor-not-allowed dark:bg-neutral-700 dark:text-neutral-500' : 'bg-primary-50 hover:bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:hover:bg-primary-900/50 dark:text-primary-400'}`}
                                >
                                  Zapisz
                                </button>
                              </div>
                            </div>
                          ))}
                          {filteredComponents.length === 0 && (
                            <p className="text-xs text-center text-neutral-500 py-2">Brak wyników</p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ) : (
          <div className="flex w-full h-full items-center justify-center text-neutral-400">
            Wybierz szafkę z listy po lewej
          </div>
        )}

      </div>

      {/* MODAL NUMERÓW SERYJNYCH */}
      <AnimatePresence>
        {assignModalData && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-neutral-800 rounded-2xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="p-5 border-b border-neutral-200 dark:border-neutral-700 flex justify-between items-center">
                <h2 className="text-xl font-bold text-neutral-800 dark:text-white">
                  Przypisz Numery Seryjne
                </h2>
                <button onClick={() => setAssignModalData(null)} className="text-neutral-500 hover:text-neutral-700">
                  <X size={20} />
                </button>
              </div>
              <div className="p-5 overflow-y-auto flex-1">
                <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-4">
                  Komponent: <strong>{assignModalData.comp.name}</strong> jest seryjny. Wybierz z dostępnych numerów, które chcesz położyć na tej półce.
                </p>
                
                <div className="space-y-2">
                  <p className="font-semibold text-sm mb-2 text-neutral-800 dark:text-neutral-200">Dostępne i już przypisane do tej półki:</p>
                  
                  {assignModalData.currentAssignedSerials.map(sn => (
                    <label key={sn.id} className="flex items-center gap-3 p-3 bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 rounded-lg cursor-pointer">
                      <input 
                        type="checkbox" 
                        className="w-4 h-4 rounded text-primary-600 focus:ring-primary-500"
                        checked={assignModalData.selectedSerials.includes(sn.id)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setAssignModalData(prev => ({
                            ...prev,
                            selectedSerials: checked 
                              ? [...prev.selectedSerials, sn.id] 
                              : prev.selectedSerials.filter(id => id !== sn.id)
                          }));
                        }}
                      />
                      <span className="text-sm font-medium text-primary-800 dark:text-primary-300">
                        {sn.serial_number} <span className="text-xs text-primary-500">(już na półce)</span>
                      </span>
                    </label>
                  ))}

                  {assignModalData.availableSerials.map(sn => (
                    <label key={sn.id} className="flex items-center gap-3 p-3 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 rounded-lg cursor-pointer">
                      <input 
                        type="checkbox" 
                        className="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 bg-neutral-100 border-neutral-300"
                        checked={assignModalData.selectedSerials.includes(sn.id)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setAssignModalData(prev => ({
                            ...prev,
                            selectedSerials: checked 
                              ? [...prev.selectedSerials, sn.id] 
                              : prev.selectedSerials.filter(id => id !== sn.id)
                          }));
                        }}
                      />
                      <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{sn.serial_number}</span>
                    </label>
                  ))}
                  
                  {assignModalData.currentAssignedSerials.length === 0 && assignModalData.availableSerials.length === 0 && (
                    <div className="mt-4 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
                      <p className="text-sm text-red-600 dark:text-red-400 mb-2">Brak dostępnych wolnych numerów seryjnych dla tego komponentu.</p>
                      <p className="text-sm font-bold text-red-700 dark:text-red-300">
                        Aby przypisać ten komponent do szafki, najpierw dodaj i przyjmij dostawę w zakładce "Dostawy" podając numery seryjne!
                      </p>
                    </div>
                  )}
                </div>
              </div>
              <div className="p-5 border-t border-neutral-200 dark:border-neutral-700 flex justify-between items-center bg-neutral-50 dark:bg-neutral-900/50">
                <div className="text-sm font-medium text-neutral-600 dark:text-neutral-400">
                  Wybrano: <span className={assignModalData.selectedSerials.length !== assignModalData.qty ? "text-red-500 font-bold" : "text-green-600 dark:text-green-400 font-bold"}>{assignModalData.selectedSerials.length}</span> / {assignModalData.qty}
                </div>
                <div className="flex gap-3">
                  <button 
                    onClick={() => setAssignModalData(null)}
                    className="px-4 py-2 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg transition-colors"
                  >
                    Anuluj
                  </button>
                  <button 
                    disabled={assignModalData.selectedSerials.length !== assignModalData.qty}
                    onClick={() => {
                      // Wybrana ilość to po prostu liczba zaznaczonych numerów seryjnych
                      handleAssignComponent(assignModalData.comp.id, assignModalData.selectedSerials.length, assignModalData.selectedSerials);
                    }}
                    className={`px-6 py-2 rounded-lg transition-colors shadow-lg flex items-center gap-2 ${assignModalData.selectedSerials.length !== assignModalData.qty ? 'bg-neutral-400 text-neutral-200 cursor-not-allowed shadow-none' : 'bg-primary-600 hover:bg-primary-700 text-white shadow-primary-500/30'}`}
                  >
                    Zapisz przypisanie
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {activeCabinet && (
        <GlobalDeleteConfirmationModal
          isOpen={showDeleteModal !== null}
          onClose={() => setShowDeleteModal(null)}
          onConfirm={handleDeleteCabinet}
          title="Usuwanie szafki"
          itemName={showDeleteModal?.name || "Wybrana szafka"}
          entityType="cabinets"
          entityId={showDeleteModal?.id}
        />
      )}
    </div>
  );
};

export default CabinetsTab;
