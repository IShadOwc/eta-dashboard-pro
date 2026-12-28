import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useParams, useNavigate } from 'react-router-dom';
import {
  Plus, Search, Folder as FolderIcon, FileText, ChevronRight,
  Download, Filter, ArrowUpRight, Share2, MoreHorizontal,
  CheckSquare, CheckCircle2, History, Settings, Users, Grid, List, RefreshCw, Layers, CornerUpRight, Upload, AlertCircle, Copy, Trash2, Lock, Sparkles, Link2
} from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import DocumentModal from '../components/DocumentModal';
import DocumentBulkImportModal from '../components/DocumentBulkImportModal';
import ProjectGeneratorModal from '../components/ProjectGeneratorModal';
import { motion, AnimatePresence } from 'framer-motion';
import useAuthStore from '../store/authStore';
import { getDocDisplay, getDocVersion } from '../utils/docDisplay';
import { getFoldersWithPaths, getFolderFullPath } from '../utils/folderPaths';

const DocumentsPage = () => {
  const { user, hasPermission, isMaintenanceMode } = useAuthStore();
  const { id: paramDocId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const openDocParam = paramDocId || searchParams.get('openDoc') || searchParams.get('docId');

  const [documents, setDocuments] = useState([]);
  const [folders, setFolders] = useState([]);
  const [currentFolder, setCurrentFolder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [selectedItems, setSelectedItems] = useState([]);
  const canWrite = hasPermission('documents', 'write');
  const isLocked = isMaintenanceMode && !user?.is_admin;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState(null);
  const [activeDropdown, setActiveDropdown] = useState(null);
  
  const [isBulkUploading, setIsBulkUploading] = useState(false);

  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderRequireWorkflow, setNewFolderRequireWorkflow] = useState(true);

  const [isGeneratorModalOpen, setIsGeneratorModalOpen] = useState(false);

  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [itemToMove, setItemToMove] = useState(null); // { type: 'document' | 'folder', id: number }
  const [targetFolderId, setTargetFolderId] = useState('');

  const [draggedItem, setDraggedItem] = useState(null);
  const [dragOverTargetId, setDragOverTargetId] = useState(null); // 'root', 'parent', or `f_${id}`

  const [contextMenu, setContextMenu] = useState(null);

  const handleContextMenu = (e, item, type) => {
    e.preventDefault();
    const menuWidth = 232;
    const menuHeight = type === 'document' ? 320 : 200;
    const mouseX = Math.max(8, Math.min(e.clientX - 2, window.innerWidth - menuWidth));
    const mouseY = Math.max(8, Math.min(e.clientY - 4, window.innerHeight - menuHeight));
    setContextMenu({
      mouseX,
      mouseY,
      item,
      type
    });
    setActiveDropdown(null);
  };

  const handleCloseContextMenu = () => {
    setContextMenu(null);
  };

  useEffect(() => {
    window.addEventListener('click', handleCloseContextMenu);
    return () => window.removeEventListener('click', handleCloseContextMenu);
  }, []);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [docRes, folderRes] = await Promise.all([
        api.get('/documents'),
        api.get('/documents/folders')
      ]);

      setDocuments(docRes.data);
      setFolders(folderRes.data);
      setSelectedItems([]); // reset selection on navigation
    } catch (error) {
      toast.error('Błąd pobierania danych');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (openDocParam) {
      const docIdNum = parseInt(openDocParam, 10);
      if (!isNaN(docIdNum)) {
        setSelectedDocId(docIdNum);
        setIsModalOpen(true);
      }
    }
  }, [openDocParam]);

  const handleOpenDoc = (id = null) => {
    setSelectedDocId(id);
    setIsModalOpen(true);
  };

  const handleCloseDocModal = () => {
    setIsModalOpen(false);
    setSelectedDocId(null);
    if (paramDocId) {
      navigate('/documents', { replace: true });
    } else if (searchParams.has('openDoc') || searchParams.has('docId')) {
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('openDoc');
      newParams.delete('docId');
      setSearchParams(newParams, { replace: true });
    }
  };

  const handleDownloadDoc = async (doc) => {
    try {
      const response = await api.get(`/documents/${doc.id}/download`, { responseType: 'blob' });
      let downloadFilename = '';
      const disposition = response.headers['content-disposition'];
      if (disposition) {
        const filenameMatch = disposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
        if (filenameMatch && filenameMatch[1]) {
          downloadFilename = filenameMatch[1].replace(/['"]/g, '');
        }
      }
      if (!downloadFilename) {
        downloadFilename = doc.document_number 
          ? `${doc.document_number.replace(/[\\/:*?"<>|]/g, '_')}.pdf` 
          : (doc.original_name || 'dokument');
      }
      const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', downloadFilename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      toast.error('Błąd podczas pobierania dokumentu');
    }
  };

  const handleCreateFolder = async (e) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    try {
      await api.post('/documents/folders', {
        name: newFolderName.trim(),
        parent_id: currentFolder ? currentFolder.id : null,
        require_workflow: newFolderRequireWorkflow
      });
      toast.success('Katalog utworzony');
      setNewFolderName('');
      setNewFolderRequireWorkflow(true);
      setIsFolderModalOpen(false);
      fetchData();
    } catch (error) {
      toast.error('Błąd tworzenia katalogu');
    }
  };

  const handleMoveItems = async (e) => {
    e.preventDefault();
    try {
      const destination = targetFolderId === '' ? null : targetFolderId;
      if (itemToMove) {
        if (itemToMove.type === 'document') {
           await api.put(`/documents/${itemToMove.id}`, { folder_id: destination });
        } else {
           if (destination == itemToMove.id) {
              toast.error('Nie możesz przenieść folderu do samego siebie.');
              return;
           }
           await api.put(`/documents/folders/${itemToMove.id}`, { parent_id: destination });
        }
      } else if (selectedItems.length > 0) {
        for (const key of selectedItems) {
           const id = key.split('_')[1];
           if (key.startsWith('d_')) {
              await api.put(`/documents/${id}`, { folder_id: destination });
           } else {
              if (destination != id) {
                 await api.put(`/documents/folders/${id}`, { parent_id: destination });
              }
           }
        }
        setSelectedItems([]);
      }
      
      toast.success('Przeniesiono pomyślnie');
      setIsMoveModalOpen(false);
      setItemToMove(null);
      setTargetFolderId('');
      fetchData();
    } catch (error) {
       toast.error('Błąd podczas przenoszenia');
    }
  };

  const handleBulkImport = () => {
    setIsBulkUploading(true); // Wykorzystujemy ten stan do otwarcia modala
  };

  const handleFixMetadata = async () => {
    try {
      toast.loading('Naprawianie metadanych dokumentów...', { id: 'fix-meta' });
      const res = await api.post('/documents/fix-imported-metadata');
      toast.success(res.data.message || 'Naprawiono dane', { id: 'fix-meta' });
      fetchData();
    } catch (e) {
      toast.error('Błąd podczas naprawiania metadanych', { id: 'fix-meta' });
    }
  };

  // === DRAG AND DROP ===
  const handleDragStart = (e, type, id) => {
    const item = { type, id };
    setDraggedItem(item);
    e.dataTransfer.setData('text/plain', JSON.stringify(item));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e, targetId) => {
    e.preventDefault();
    if (!draggedItem) return;
    if (draggedItem.type === 'folder' && targetId === `f_${draggedItem.id}`) return;
    setDragOverTargetId(targetId);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setDragOverTargetId(null);
  };

  const handleDrop = async (e, destinationId) => {
    e.preventDefault();
    setDragOverTargetId(null);
    if (!draggedItem) return;

    let targetParentId = null;
    if (destinationId === 'root') {
      targetParentId = null;
    } else if (destinationId === 'parent') {
      targetParentId = currentFolder ? currentFolder.parent_id : null;
    } else if (destinationId.startsWith('f_')) {
      targetParentId = parseInt(destinationId.split('_')[1]);
    }

    if (draggedItem.type === 'folder' && targetParentId === draggedItem.id) {
       toast.error('Nie możesz przenieść folderu do samego siebie.');
       setDraggedItem(null);
       return;
    }

    try {
      if (draggedItem.type === 'document') {
         await api.put(`/documents/${draggedItem.id}`, { folder_id: targetParentId });
      } else {
         await api.put(`/documents/folders/${draggedItem.id}`, { parent_id: targetParentId });
      }
      toast.success('Przeniesiono pomyślnie');
      fetchData();
    } catch (error) {
      toast.error('Błąd podczas przenoszenia');
    }
    setDraggedItem(null);
  };

  const handleDeleteFolder = async (id, name) => {
    if (window.confirm(`Czy na pewno chcesz usunąć katalog "${name}"?\nUsunięcie katalogu usunie również wszystkie dokumenty i podkatalogi wewnątrz!`)) {
      try {
        await api.delete(`/documents/folders/${id}`);
        toast.success('Katalog usunięty');
        fetchData();
      } catch (error) {
        toast.error('Błąd podczas usuwania katalogu');
      }
    }
  };

  const handleAcknowledgeUpdate = async (docId) => {
    try {
      await api.put(`/documents/${docId}/acknowledge-update`, {
        user_name: user?.full_name || user?.username || 'System'
      });
      toast.success('Powiadomienie zignorowane (oznaczono jako aktualne).');
      fetchData();
      setContextMenu(null);
    } catch (error) {
      toast.error('Błąd podczas zatwierdzania.');
    }
  };

  const handleArchiveDocument = async (id) => {
    try {
      await api.put(`/documents/${id}`, {
        status: 'ARCHIWUM',
        action_user: user?.full_name || user?.username,
        action_note: 'Dokument zarchiwizowany ręcznie'
      });
      toast.success('Dokument zarchiwizowany');
      fetchData();
    } catch (e) {
      toast.error('Błąd podczas archiwizacji');
    }
  };

  const handleUnarchiveDocument = async (id) => {
    try {
      await api.put(`/documents/${id}`, {
        status: 'SZKIC',
        unarchive: true,
        action_user: user?.full_name || user?.username,
        action_note: 'Dokument przywrócony z archiwum'
      });
      toast.success('Dokument odarchiwizowany');
      fetchData();
    } catch (e) {
      toast.error('Błąd podczas odarchiwizowywania');
    }
  };

  const navigateUp = async () => {
    if (!currentFolder) return;
    if (!currentFolder.parent_id) {
      setCurrentFolder(null);
    } else {
      try {
        const res = await api.get(`/documents/folders/${currentFolder.parent_id}`);
        setCurrentFolder(res.data);
      } catch {
        setCurrentFolder(null);
      }
    }
  };

  const toggleSelect = (id, isFolder = false) => {
    const key = `${isFolder ? 'f' : 'd'}_${id}`;
    setSelectedItems(prev =>
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    );
  };

  const toggleSelectAll = () => {
    const totalItems = folders.length + documents.length;
    if (selectedItems.length === totalItems) {
      setSelectedItems([]);
    } else {
      const fKeys = folders.map(f => `f_${f.id}`);
      const dKeys = documents.map(d => `d_${d.id}`);
      setSelectedItems([...fKeys, ...dKeys]);
    }
  };

  // Combining items for the SharePoint-like table view
  const currentParentId = currentFolder ? currentFolder.id : null;
  const isSearchActive = search.trim().length > 0;

  const filteredFolders = folders.filter(f => {
    if (isSearchActive) {
      return f.name.toLowerCase().includes(search.toLowerCase());
    }
    return f.parent_id === currentParentId;
  });

  const filteredDocuments = documents.filter(d => {
    let parsedTags = [];
    if (Array.isArray(d.tags)) parsedTags = d.tags;
    else if (typeof d.tags === 'string') {
      try { parsedTags = JSON.parse(d.tags); } catch (e) { }
    }
    
    const matchesSearch = (d.title && d.title.toLowerCase().includes(search.toLowerCase())) ||
      (d.original_name && d.original_name.toLowerCase().includes(search.toLowerCase())) ||
      (d.document_number && d.document_number.toLowerCase().includes(search.toLowerCase())) ||
      (parsedTags.some(t => typeof t === 'string' && t.toLowerCase().includes(search.toLowerCase())));

    if (isSearchActive) {
      return matchesSearch;
    }
    return d.folder_id === currentParentId;
  });

  const getStatusBadge = (status) => {
    const s = status?.toUpperCase() || 'SZKIC';
    if (s === 'SZKIC') return <span className="text-neutral-500 font-medium">{s}</span>;
    if (s.includes('WERYFIKACJ')) return <span className="text-blue-500 font-medium">Oczekuje na weryfikację</span>;
    if (s === 'ZWERYFIKOWANY') return <span className="text-purple-500 font-medium">Zweryfikowany</span>;
    if (s === 'ZATWIERDZONY') return <span className="text-emerald-500 font-medium">Zatwierdzony</span>;
    if (s === 'ODRZUCONY') return <span className="text-red-500 font-medium">Odrzucony</span>;
    if (s === 'ARCHIWUM') return <span className="text-neutral-500 font-medium line-through">Archiwum</span>;
    return <span className="text-neutral-400 font-medium">{s}</span>;
  };

  const myActionDocuments = documents.filter(doc => 
    (doc.reviewer_id === user?.id && ['ZGŁOSZONO DO WERYFIKACJI', 'DO_WERYFIKACJI'].includes(doc.status)) ||
    (doc.approver_id === user?.id && ['ZWERYFIKOWANY', 'DO_ZATWIERDZENIA'].includes(doc.status))
  );

  const foldersWithPaths = useMemo(() => getFoldersWithPaths(folders), [folders]);

  const allSelected = (folders.length + documents.length > 0) && selectedItems.length === (folders.length + documents.length);
  const someSelected = selectedItems.length > 0 && !allSelected;

  return (
    <div className="bg-neutral-50 dark:bg-[#1e1e1e] min-h-screen text-neutral-800 dark:text-neutral-200 font-sans transition-colors" onClick={() => setActiveDropdown(null)}>

      {/* 
        =================
        SHAREPOINT HEADER 
        =================
      */}
      <div className="bg-white dark:bg-[#2d2d2d] border-b border-neutral-200 dark:border-neutral-700/50 shadow-sm">
        <div className="px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="bg-blue-600 p-2 rounded shadow-sm">
              <Grid size={24} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold text-neutral-900 dark:text-white tracking-tight">Dokumenty</h1>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">Grupa prywatna • {folders.length + documents.length} elementów</p>
            </div>
          </div>

          <div className="relative w-96">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={16} />
            <input
              type="text"
              placeholder="Szukaj w bibliotece dokumentów..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-neutral-100 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white rounded-md pl-10 pr-4 py-2 text-sm focus:border-blue-500 focus:bg-white dark:focus:bg-[#1a1a1a] outline-none transition-all"
            />
          </div>
        </div>

        <div className="px-6 py-2 flex items-center gap-1 border-t border-neutral-200 dark:border-neutral-700/50 bg-neutral-50 dark:bg-[#252525]">
          {canWrite && (
            <>
              <button onClick={() => { if(!isLocked) handleOpenDoc(); }} disabled={isLocked} title={isLocked ? "Zablokowane" : ""} className={`flex items-center gap-2 px-3 py-1.5 text-sm font-medium rounded transition-colors ${isLocked ? 'text-neutral-400 cursor-not-allowed dark:text-neutral-600' : 'text-neutral-800 dark:text-white hover:bg-neutral-200/70 dark:hover:bg-neutral-700'}`}>
                {isLocked ? <Lock size={16} /> : <Plus size={16} className="text-blue-500" />} Nowy Dokument
              </button>
              <button onClick={() => { if(!isLocked) setIsFolderModalOpen(true); }} disabled={isLocked} title={isLocked ? "Zablokowane" : ""} className={`flex items-center gap-2 px-3 py-1.5 text-sm font-medium rounded transition-colors ${isLocked ? 'text-neutral-400 cursor-not-allowed dark:text-neutral-600' : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-neutral-700'}`}>
                {isLocked ? <Lock size={16} /> : <FolderIcon size={16} className="text-yellow-500" />} Nowy Katalog
              </button>
              <button onClick={() => { if(!isLocked) setIsGeneratorModalOpen(true); }} disabled={isLocked} title={isLocked ? "Zablokowane" : ""} className={`flex items-center gap-2 px-3 py-1.5 text-sm font-medium rounded transition-colors ${isLocked ? 'text-neutral-400 cursor-not-allowed dark:text-neutral-600' : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-neutral-700'}`}>
                {isLocked ? <Lock size={16} /> : <Layers size={16} className="text-purple-500" />} Kreator Projektu
              </button>
              <div className="w-[1px] h-5 bg-neutral-300 dark:bg-neutral-700 mx-2"></div>
              <button onClick={() => { if(selectedItems.length > 0) { setItemToMove(null); setIsMoveModalOpen(true); } }} className={`flex items-center gap-2 px-3 py-1.5 text-sm font-medium transition-colors rounded ${selectedItems.length > 0 ? 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-neutral-700' : 'text-neutral-400 dark:text-neutral-600 cursor-not-allowed'}`}>
                <CornerUpRight size={16} /> Przenieś
              </button>
              
              <div className="w-[1px] h-5 bg-neutral-300 dark:bg-neutral-700 mx-2"></div>
              <button onClick={handleBulkImport} className="flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 rounded transition-colors">
                <Upload size={16} /> Masowy Import
              </button>
              <div className="w-[1px] h-5 bg-neutral-300 dark:bg-neutral-700 mx-2"></div>
              <button onClick={handleFixMetadata} title="Napraw zamieniony tytuł i typ dokumentu po imporcie" className="flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/20 rounded transition-colors">
                <Sparkles size={16} /> Napraw dane z importu
              </button>
            </>
          )}
          <button onClick={fetchData} className={`flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-neutral-700 rounded transition-colors`}>
            <RefreshCw size={16} /> Synchronizuj
          </button>
        </div>
      </div>

      <div className="p-6 max-w-[1800px] mx-auto">

        {/* My Actions Section */}
        {myActionDocuments.length > 0 && (
          <div className="mb-8">
            <h2 className="text-sm font-bold text-orange-500 dark:text-orange-400 uppercase tracking-wider flex items-center gap-2 mb-4">
              <AlertCircle size={18} /> Dokumenty oczekujące na Twoją akcję
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {myActionDocuments.map(doc => (
                <motion.div
                  key={doc.id}
                  whileHover={{ y: -4, scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => handleOpenDoc(doc.id)}
                  className="bg-white dark:bg-[#2d2d2d] rounded-xl p-4 shadow-sm border border-orange-200 dark:border-orange-900/50 cursor-pointer relative overflow-hidden group transition-all"
                >
                  <div className="absolute top-0 left-0 w-1 h-full bg-gradient-to-b from-orange-400 to-orange-600"></div>
                  <div className="flex justify-between items-start mb-3">
                    <div className="flex items-center gap-2 text-xs font-mono bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-400 px-2.5 py-1 rounded-md border border-orange-100 dark:border-orange-500/20">
                      <FileText size={12} />
                      {doc.document_number || 'Brak numeru'}
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-1 bg-neutral-100 dark:bg-neutral-800 rounded text-neutral-500">
                      {doc.status}
                    </span>
                  </div>
                  <h3 className="font-semibold text-neutral-800 dark:text-neutral-100 text-sm line-clamp-2 mb-3 group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">
                    {doc.title}
                  </h3>

                  <div className="space-y-1.5 text-[11px] text-neutral-500 dark:text-neutral-400 mb-3 bg-neutral-50 dark:bg-neutral-800/50 p-2.5 rounded-lg border border-neutral-100 dark:border-neutral-800">
                    <div className="flex justify-between items-center">
                      <span>Autor:</span>
                      <span className="font-medium text-neutral-700 dark:text-neutral-300">{doc.created_by || '-'}</span>
                    </div>
                    {doc.reviewer && (
                      <div className="flex justify-between items-center">
                        <span>Weryfikator:</span>
                        <span className="font-medium text-neutral-700 dark:text-neutral-300">{doc.reviewer.full_name || doc.reviewer.username}</span>
                      </div>
                    )}
                    {doc.approver && (
                      <div className="flex justify-between items-center">
                        <span>Zatwierdzający:</span>
                        <span className="font-medium text-neutral-700 dark:text-neutral-300">{doc.approver.full_name || doc.approver.username}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-center border-t border-neutral-200 dark:border-neutral-700 mt-1.5 pt-1.5">
                      <span>Twoja rola:</span>
                      <span className="font-bold text-orange-600 dark:text-orange-400 uppercase tracking-tight text-[10px]">
                        {doc.reviewer_id === user?.id ? 'Weryfikator' : doc.approver_id === user?.id ? 'Zatwierdzający' : doc.creator_id === user?.id ? 'Autor' : 'Project Manager'}
                      </span>
                    </div>
                  </div>

                  <div className="flex justify-between text-[10px] text-neutral-400 dark:text-neutral-500 mb-3 px-1">
                    <span>Utworzono: {new Date(doc.createdAt).toLocaleDateString()}</span>
                    <span>Aktualizacja: {new Date(doc.updatedAt).toLocaleDateString()}</span>
                  </div>

                  <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 mt-auto pt-2 border-t border-neutral-100 dark:border-neutral-700/50">
                    <div className="flex items-center gap-1.5 truncate max-w-[70%]" title={getFolderFullPath(doc.folder_id, folders) || doc.folder?.name || 'Główny katalog'}>
                      <FolderIcon size={14} className="text-yellow-500 shrink-0" />
                      <span className="truncate">{getFolderFullPath(doc.folder_id, folders) || doc.folder?.name || 'Główny katalog'}</span>
                    </div>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity text-orange-500 font-medium">
                      Otwórz <ArrowUpRight size={14} />
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        )}

        {/* BREADCRUMBS as Drop Targets */}
        <div className="flex items-center gap-2 mb-6 text-xl text-neutral-700 dark:text-neutral-300">
          <button
            onClick={() => setCurrentFolder(null)}
            onDragOver={(e) => handleDragOver(e, 'root')}
            onDragLeave={handleDragLeave}
            onDrop={(e) => handleDrop(e, 'root')}
            className={`font-semibold transition-all px-2 py-1 rounded border-2 ${!currentFolder ? 'text-neutral-900 dark:text-white border-transparent' : 'hover:underline border-transparent'} ${dragOverTargetId === 'root' ? 'border-dashed border-blue-500 bg-blue-50 dark:bg-blue-900/30' : ''}`}
          >
            Dokumenty
          </button>
          {currentFolder && (
            <>
              <ChevronRight size={20} className="text-neutral-400 dark:text-neutral-500" />
              <button 
                onClick={navigateUp} 
                onDragOver={(e) => handleDragOver(e, 'parent')}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, 'parent')}
                className={`text-sm bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 px-2 py-1 rounded transition-all mr-1 border-2 ${dragOverTargetId === 'parent' ? 'border-dashed border-blue-500 bg-blue-100 dark:bg-blue-900/40' : 'border-transparent'}`}
              >
                Wróć
              </button>
              <span className="font-semibold text-neutral-900 dark:text-white px-2 py-1">{currentFolder.name}</span>
            </>
          )}
        </div>

        {/* 
          =================
          DOCUMENT LIBRARY LIST 
          =================
        */}
        <div className="bg-white dark:bg-[#242424] border border-neutral-200 dark:border-neutral-700/50 rounded-lg shadow-sm overflow-hidden">
          <div className="overflow-x-auto min-h-[500px]">
            <table className="w-full text-left border-collapse whitespace-nowrap">
              <thead className="bg-neutral-50 dark:bg-[#2d2d2d] border-b border-neutral-200 dark:border-neutral-700/50 sticky top-0 z-10">
                <tr>
                  <th className="p-3 w-10">
                    {canWrite && (
                      <div
                        onClick={toggleSelectAll}
                        className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer transition-colors ${allSelected ? 'bg-blue-600 border-blue-600' : someSelected ? 'bg-blue-600/50 border-blue-600' : 'border-neutral-400 dark:border-neutral-500 hover:border-neutral-600'}`}
                      >
                        {(allSelected || someSelected) && <CheckSquare size={12} className="text-white" />}
                      </div>
                    )}
                  </th>
                  <th className="p-3 text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-300 cursor-pointer min-w-[200px] max-w-[240px] sm:max-w-[320px] lg:max-w-[400px] sticky left-0 z-20 bg-neutral-50 dark:bg-[#2d2d2d] shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)] dark:shadow-[2px_0_6px_-2px_rgba(0,0,0,0.4)]">Nazwa / Tytuł</th>
                  <th className="p-3 text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-300 cursor-pointer">Typ dokumentu</th>
                  <th className="p-3 text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-300 cursor-pointer">Nr Ref. (Numer)</th>
                  <th className="p-3 text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-300 cursor-pointer">Właściciel / Autor</th>
                  <th className="p-3 text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-300 cursor-pointer">Wersja</th>
                  <th className="p-3 text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-300 cursor-pointer">Status</th>
                  <th className="p-3 text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-300 cursor-pointer">Modyfikacja</th>
                  <th className="p-3 w-20 text-center sticky right-0 z-20 bg-neutral-50 dark:bg-[#2d2d2d] shadow-[-2px_0_6px_-2px_rgba(0,0,0,0.08)] dark:shadow-[-2px_0_6px_-2px_rgba(0,0,0,0.4)]">Akcje</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {loading ? (
                  <tr><td colSpan="9" className="p-12 text-center"><div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto"></div></td></tr>
                ) : (filteredFolders.length === 0 && filteredDocuments.length === 0) ? (
                  <tr><td colSpan="9" className="p-12 text-center text-neutral-500 dark:text-neutral-400">Brak elementów w tym widoku.</td></tr>
                ) : (
                  <>
                    {/* Render Folders First */}
                    {filteredFolders.map(folder => {
                      const isSelected = selectedItems.includes(`f_${folder.id}`);
                      const isDragOver = dragOverTargetId === `f_${folder.id}`;
                      return (
                        <tr
                          key={`f_${folder.id}`}
                          draggable
                          onDragStart={(e) => handleDragStart(e, 'folder', folder.id)}
                          onDragOver={(e) => handleDragOver(e, `f_${folder.id}`)}
                          onDragLeave={handleDragLeave}
                          onDrop={(e) => handleDrop(e, `f_${folder.id}`)}
                          onContextMenu={(e) => handleContextMenu(e, folder, 'folder')}
                          className={`group hover:bg-neutral-100/70 dark:hover:bg-[#2d2d2d] transition-all cursor-pointer ${isSelected ? 'bg-blue-50 dark:bg-blue-900/20' : ''} ${isDragOver ? 'bg-blue-50/80 dark:bg-blue-900/40 outline outline-2 outline-blue-500 -outline-offset-2' : ''}`}
                        >
                          <td className="p-3">
                            {canWrite && (
                              <div
                                onClick={(e) => { e.stopPropagation(); toggleSelect(folder.id, true); }}
                                className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer transition-colors ${isSelected ? 'bg-blue-600 border-blue-600' : 'border-neutral-400 dark:border-neutral-600 group-hover:border-neutral-500 opacity-0 group-hover:opacity-100'}`}
                              >
                                {isSelected && <CheckSquare size={12} className="text-white" />}
                              </div>
                            )}
                          </td>
                          <td
                            className={`p-3 sticky left-0 z-10 min-w-[200px] max-w-[240px] sm:max-w-[320px] lg:max-w-[400px] shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)] dark:shadow-[2px_0_6px_-2px_rgba(0,0,0,0.4)] transition-colors ${isSelected ? 'bg-blue-50 dark:bg-[#1e2a3a]' : 'bg-white dark:bg-[#242424] group-hover:bg-neutral-100 dark:group-hover:bg-[#2d2d2d]'}`}
                            onClick={() => setCurrentFolder(folder)}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <FolderIcon size={20} className={`shrink-0 ${folder.name === 'Archiwum' ? 'text-neutral-500 fill-neutral-500/20' : folder.require_workflow === false ? 'text-emerald-500 fill-emerald-500/20' : 'text-yellow-500 fill-yellow-500/20'}`} />
                              <div className="flex flex-col min-w-0">
                                <span className="font-semibold text-blue-600 dark:text-blue-400 hover:underline truncate" title={folder.name}>{folder.name}</span>
                                {folder.name !== 'Archiwum' && folder.require_workflow === false && <span className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate">Brak wymogu weryfikacji</span>}
                              </div>
                            </div>
                          </td>
                          <td className="p-3 text-sm text-neutral-600 dark:text-neutral-400">Katalog</td>
                          <td className="p-3 text-sm text-neutral-400 dark:text-neutral-500">-</td>
                          <td className="p-3 text-sm text-neutral-600 dark:text-neutral-400">System</td>
                          <td className="p-3 text-sm text-neutral-400 dark:text-neutral-500">-</td>
                          <td className="p-3 text-sm text-neutral-400 dark:text-neutral-500">-</td>
                          <td className="p-3 text-sm text-neutral-600 dark:text-neutral-400">-</td>
                          <td className={`p-3 text-center sticky right-0 shadow-[-2px_0_6px_-2px_rgba(0,0,0,0.08)] dark:shadow-[-2px_0_6px_-2px_rgba(0,0,0,0.4)] transition-colors ${activeDropdown === `f_${folder.id}` ? 'z-30' : 'z-10'} ${isSelected ? 'bg-blue-50 dark:bg-[#1e2a3a]' : 'bg-white dark:bg-[#242424] group-hover:bg-neutral-100 dark:group-hover:bg-[#2d2d2d]'}`}>
                            <button onClick={(e) => { e.stopPropagation(); setActiveDropdown(activeDropdown === `f_${folder.id}` ? null : `f_${folder.id}`); }} className="p-1 rounded text-neutral-400 hover:text-neutral-700 dark:hover:text-white hover:bg-neutral-200/70 dark:hover:bg-neutral-700/70 transition-colors"><MoreHorizontal size={16} /></button>
                            <AnimatePresence>
                              {activeDropdown === `f_${folder.id}` && (
                                <motion.div
                                  initial={{ opacity: 0, scale: 0.95, y: -5 }}
                                  animate={{ opacity: 1, scale: 1, y: 0 }}
                                  exit={{ opacity: 0, scale: 0.95, y: -5 }}
                                  transition={{ duration: 0.15 }}
                                  className="absolute right-12 top-2 w-48 bg-white dark:bg-[#2d2d2d] border border-neutral-200 dark:border-neutral-700 rounded-md shadow-lg z-50 overflow-hidden text-left"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {canWrite && (
                                    <>
                                      <button onClick={() => { if(!isLocked) { setItemToMove({ type: 'folder', id: folder.id }); setIsMoveModalOpen(true); setActiveDropdown(null); } }} disabled={isLocked} className={`w-full text-left px-4 py-2 text-sm flex items-center gap-2 transition-colors ${isLocked ? 'text-neutral-400 cursor-not-allowed dark:text-neutral-600' : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700'}`}>{isLocked ? <Lock size={14}/> : <CornerUpRight size={14} />} Przenieś do...</button>
                                      <button onClick={() => { if(!isLocked) { handleDeleteFolder(folder.id, folder.name); setActiveDropdown(null); } }} disabled={isLocked} className={`w-full text-left px-4 py-2 text-sm flex items-center gap-2 transition-colors ${isLocked ? 'text-red-300 cursor-not-allowed dark:text-red-900/30' : 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20'}`}>{isLocked ? <Lock size={14}/> : <Trash2 size={14}/>} Usuń katalog</button>
                                    </>
                                  )}
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </td>
                        </tr>
                      );
                    })}

                    {/* Render Documents */}
                    {filteredDocuments.map(doc => {
                      const isSelected = selectedItems.includes(`d_${doc.id}`);
                      return (
                        <tr
                          key={`d_${doc.id}`}
                          draggable
                          onDragStart={(e) => handleDragStart(e, 'document', doc.id)}
                          onContextMenu={(e) => handleContextMenu(e, doc, 'document')}
                          className={`group hover:bg-neutral-100/70 dark:hover:bg-[#2d2d2d] transition-colors cursor-pointer ${isSelected ? 'bg-blue-50 dark:bg-blue-900/20' : ''} active:cursor-grabbing`}
                        >
                          <td className="p-3">
                            {canWrite && (
                              <div
                                onClick={(e) => { e.stopPropagation(); toggleSelect(doc.id, false); }}
                                className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer transition-colors ${isSelected ? 'bg-blue-600 border-blue-600' : 'border-neutral-400 dark:border-neutral-600 group-hover:border-neutral-500 opacity-0 group-hover:opacity-100'}`}
                              >
                                {isSelected && <CheckSquare size={12} className="text-white" />}
                              </div>
                            )}
                          </td>
                          <td
                            className={`p-3 sticky left-0 z-10 min-w-[200px] max-w-[240px] sm:max-w-[320px] lg:max-w-[400px] shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)] dark:shadow-[2px_0_6px_-2px_rgba(0,0,0,0.4)] transition-colors ${isSelected ? 'bg-blue-50 dark:bg-[#1e2a3a]' : 'bg-white dark:bg-[#242424] group-hover:bg-neutral-100 dark:group-hover:bg-[#2d2d2d]'}`}
                            onClick={() => handleOpenDoc(doc.id)}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <FileText size={20} className="shrink-0 text-blue-500 dark:text-blue-400" />
                              <div className="flex flex-col min-w-0">
                                <span className="font-semibold text-neutral-800 dark:text-neutral-200 hover:text-blue-600 dark:hover:text-blue-400 hover:underline transition-colors flex items-center gap-2 min-w-0">
                                  <span className="truncate" title={getDocDisplay(doc).title}>{getDocDisplay(doc).title}</span>
                                  {doc.versions?.some(v => v.status === 'pending_correction') && (
                                    <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-orange-100 text-orange-800 border border-orange-300 dark:bg-orange-900/30 dark:text-orange-400 uppercase tracking-wider" title="Oczekuje na akceptację korekty przez administratora">
                                      Korekta
                                    </span>
                                  )}
                                  {doc.needs_parent_update && (user?.preferences?.show_all_document_warnings || doc.creator_id === user?.id || doc.pm_id === user?.id || doc.created_by === user?.full_name) && (
                                    <div className="relative group/tooltip flex items-center shrink-0">
                                      <span className="inline-flex w-2 h-2 rounded-full bg-red-500 animate-pulse cursor-help"></span>
                                      <div className="absolute left-full top-1/2 -translate-y-1/2 ml-3 hidden group-hover/tooltip:block w-[280px] p-3 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs rounded-lg shadow-xl z-[99] text-center font-normal pointer-events-none whitespace-normal leading-relaxed text-balance">
                                        Ten dokument (podrzędny) może wymagać weryfikacji. Powiązany z nim dokument nadrzędny został niedawno zaktualizowany.
                                        <div className="absolute top-1/2 right-full -translate-y-1/2 border-[6px] border-transparent border-r-neutral-900 dark:border-r-white"></div>
                                      </div>
                                    </div>
                                  )}
                                </span>
                                <span className="text-[10px] text-neutral-500 truncate">{doc.project_scope}</span>
                              </div>
                            </div>
                          </td>
                          <td className="p-3 text-sm text-neutral-600 dark:text-neutral-400 truncate max-w-[200px]">
                            {getDocDisplay(doc).type || '-'}
                          </td>
                          <td className="p-3">
                            <span className="text-xs font-mono bg-neutral-100 dark:bg-[#1a1a1a] border border-neutral-300 dark:border-neutral-700 px-2 py-1 rounded text-neutral-700 dark:text-neutral-300">{doc.document_number || '-'}</span>
                          </td>
                          <td className="p-3">
                            <div className="flex items-center gap-2">
                              <div className="w-5 h-5 rounded-full bg-neutral-200 dark:bg-neutral-700 flex items-center justify-center text-[10px] font-bold text-neutral-700 dark:text-white">
                                {doc.created_by?.charAt(0).toUpperCase() || 'A'}
                              </div>
                              <span className="text-sm text-neutral-700 dark:text-neutral-300">{doc.created_by}</span>
                            </div>
                          </td>
                          <td className="p-3 text-sm font-mono text-neutral-600 dark:text-neutral-400">
                            {getDocVersion(doc)}
                          </td>
                          <td className="p-3 text-sm">
                            {getStatusBadge(doc.status)}
                          </td>
                          <td className="p-3 text-sm text-neutral-600 dark:text-neutral-400">
                            {new Date(doc.updatedAt || doc.createdAt).toLocaleDateString('pl-PL')}
                          </td>
                          <td className={`p-3 text-center sticky right-0 shadow-[-2px_0_6px_-2px_rgba(0,0,0,0.08)] dark:shadow-[-2px_0_6px_-2px_rgba(0,0,0,0.4)] transition-colors ${activeDropdown === `d_${doc.id}` ? 'z-30' : 'z-10'} ${isSelected ? 'bg-blue-50 dark:bg-[#1e2a3a]' : 'bg-white dark:bg-[#242424] group-hover:bg-neutral-100 dark:group-hover:bg-[#2d2d2d]'}`}>
                            <div className="flex items-center justify-center gap-1">
                              <button
                                onClick={(e) => { e.stopPropagation(); handleDownloadDoc(doc); }}
                                title={`Pobierz bieżącą wersję: ${getDocDisplay(doc).title}`}
                                className="p-1.5 rounded text-neutral-500 hover:text-blue-600 dark:text-neutral-400 dark:hover:text-blue-400 hover:bg-neutral-200/70 dark:hover:bg-neutral-700/70 transition-colors"
                              >
                                <Download size={15} />
                              </button>
                              <button
                                onClick={(e) => { e.stopPropagation(); setActiveDropdown(activeDropdown === `d_${doc.id}` ? null : `d_${doc.id}`); }}
                                title="Więcej akcji"
                                className="p-1.5 rounded text-neutral-400 hover:text-neutral-700 dark:hover:text-white hover:bg-neutral-200/70 dark:hover:bg-neutral-700/70 transition-colors"
                              >
                                <MoreHorizontal size={16} />
                              </button>
                            </div>
                            <AnimatePresence>
                              {activeDropdown === `d_${doc.id}` && (
                                <motion.div
                                  initial={{ opacity: 0, scale: 0.95, y: -5 }}
                                  animate={{ opacity: 1, scale: 1, y: 0 }}
                                  exit={{ opacity: 0, scale: 0.95, y: -5 }}
                                  transition={{ duration: 0.15 }}
                                  className="absolute right-20 top-2 w-52 bg-white dark:bg-[#2d2d2d] border border-neutral-200 dark:border-neutral-700 rounded-md shadow-lg z-50 overflow-hidden text-left"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button onClick={() => { handleOpenDoc(doc.id); setActiveDropdown(null); }} className="w-full text-left px-4 py-2 text-sm flex items-center gap-2 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"><FileText size={14} /> Otwórz szczegóły</button>
                                  <button onClick={() => { handleDownloadDoc(doc); setActiveDropdown(null); }} className="w-full text-left px-4 py-2 text-sm flex items-center gap-2 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"><Download size={14} /> Pobierz bieżącą wersję</button>
                                  <button onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/documents/${doc.id}`); toast.success('Skopiowano link'); setActiveDropdown(null); }} className="w-full text-left px-4 py-2 text-sm flex items-center gap-2 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"><Link2 size={14} /> Kopiuj link</button>
                                  {canWrite && (
                                    <button onClick={() => { if(!isLocked) { setItemToMove({ type: 'document', id: doc.id }); setIsMoveModalOpen(true); setActiveDropdown(null); } }} disabled={isLocked} className={`w-full text-left px-4 py-2 text-sm flex items-center gap-2 transition-colors ${isLocked ? 'text-neutral-400 cursor-not-allowed dark:text-neutral-600' : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700'}`}>{isLocked ? <Lock size={14}/> : <CornerUpRight size={14} />} Przenieś do...</button>
                                  )}
                                  {canWrite && (
                                    doc.status !== 'ARCHIWUM' ? (
                                      <button onClick={() => { if(!isLocked) { handleArchiveDocument(doc.id); setActiveDropdown(null); } }} disabled={isLocked} className={`w-full text-left px-4 py-2 text-sm flex items-center gap-2 transition-colors ${isLocked ? 'text-red-300 cursor-not-allowed dark:text-red-900/30' : 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20'}`}>{isLocked ? <Lock size={14}/> : <Trash2 size={14}/>} Zarchiwizuj dokument</button>
                                    ) : (
                                      <button onClick={() => { if(!isLocked) { handleUnarchiveDocument(doc.id); setActiveDropdown(null); } }} disabled={isLocked} className={`w-full text-left px-4 py-2 text-sm flex items-center gap-2 transition-colors ${isLocked ? 'text-emerald-300 cursor-not-allowed dark:text-emerald-900/30' : 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/20'}`}>{isLocked ? <Lock size={14}/> : <CheckSquare size={14}/>} Przywróć dokument</button>
                                    )
                                  )}
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </td>
                        </tr>
                      );
                    })}
                  </>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <DocumentModal
        isOpen={isModalOpen}
        onClose={handleCloseDocModal}
        documentId={selectedDocId}
        folderId={currentFolder ? currentFolder.id : null}
        onSuccess={fetchData}
        onSwitchDocument={setSelectedDocId}
        onSwitchFolder={setCurrentFolder}
        isReadOnly={!canWrite || isLocked}
      />

      <ProjectGeneratorModal
        isOpen={isGeneratorModalOpen}
        onClose={() => setIsGeneratorModalOpen(false)}
        onSuccess={fetchData}
        currentFolderId={currentFolder ? currentFolder.id : null}
      />

      <DocumentBulkImportModal
        isOpen={isBulkUploading}
        onClose={() => setIsBulkUploading(false)}
        folderId={currentFolder ? currentFolder.id : null}
        folders={folders}
        onSuccess={fetchData}
      />

      {/* Modal nowego folderu */}
      <AnimatePresence>
        {isFolderModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-[#242424] rounded-lg shadow-2xl p-6 w-full max-w-sm border border-neutral-200 dark:border-neutral-700"
            >
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-white mb-4">Nowy Katalog</h2>
              <form onSubmit={handleCreateFolder}>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="Wpisz nazwę katalogu..."
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white rounded px-3 py-2 mb-4 focus:border-blue-500 outline-none"
                />
                <label className="flex items-center gap-2 mb-6 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newFolderRequireWorkflow}
                    onChange={(e) => setNewFolderRequireWorkflow(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded"
                  />
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-neutral-900 dark:text-white">Wymagany proces weryfikacji</span>
                    <span className="text-xs text-neutral-500 dark:text-neutral-400">Odznacz np. dla materiałów promocyjnych, aby nie wymagać weryfikatorów.</span>
                  </div>
                </label>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setIsFolderModalOpen(false)} className="px-4 py-1.5 text-sm font-medium text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-white transition-colors">Anuluj</button>
                  <button type="submit" className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded shadow-sm transition-colors">Utwórz</button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Modal przenoszenia */}
      <AnimatePresence>
        {isMoveModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-[#242424] rounded-lg shadow-2xl p-6 w-full max-w-md border border-neutral-200 dark:border-neutral-700"
            >
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-white mb-4">Przenieś element{(!itemToMove && selectedItems.length > 1) ? 'y' : ''}</h2>
              <form onSubmit={handleMoveItems}>
                <div className="mb-6">
                  <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">Wybierz katalog docelowy</label>
                  <select
                    value={targetFolderId}
                    onChange={(e) => setTargetFolderId(e.target.value)}
                    className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white rounded px-3 py-2 focus:border-blue-500 outline-none"
                  >
                    <option value="">Główny katalog (Root)</option>
                    {foldersWithPaths.map(f => (
                      <option key={f.id} value={f.id}>
                        {f.fullPath}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => { setIsMoveModalOpen(false); setItemToMove(null); }} className="px-4 py-1.5 text-sm font-medium text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-white transition-colors">Anuluj</button>
                  <button type="submit" className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded shadow-sm transition-colors">Przenieś</button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {contextMenu !== null && (
        <div 
          className="fixed z-[100] bg-white dark:bg-neutral-800 shadow-xl rounded-lg py-1 border border-neutral-200 dark:border-neutral-700 w-56 text-sm"
          style={{ top: contextMenu.mouseY, left: contextMenu.mouseX }}
          onClick={handleCloseContextMenu}
        >
          {contextMenu.type === 'document' ? (
            <>
              <button
                className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
                onClick={() => handleOpenDoc(contextMenu.item.id)}
              >
                <FileText size={16} /> Otwórz podgląd
              </button>
              <button
                className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
                onClick={() => handleDownloadDoc(contextMenu.item)}
              >
                <Download size={16} /> Pobierz bieżącą wersję
              </button>
              <button
                className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
                onClick={() => {
                  navigator.clipboard.writeText(`${window.location.origin}/documents/${contextMenu.item.id}`);
                  toast.success('Skopiowano link');
                }}
              >
                <Link2 size={16} /> Kopiuj link
              </button>
              <button
                className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
                onClick={() => {
                  navigator.clipboard.writeText(getDocDisplay(contextMenu.item).title || contextMenu.item.title || '');
                  toast.success('Skopiowano tytuł dokumentu');
                }}
              >
                <Copy size={16} /> Kopiuj tytuł
              </button>
              <button
                className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
                onClick={() => {
                  navigator.clipboard.writeText(contextMenu.item.document_number || '-');
                  toast.success('Skopiowano numer ref.');
                }}
              >
                <Copy size={16} /> Kopiuj Numer (Ref)
              </button>
              {contextMenu.item.needs_parent_update && canWrite && (
                <button
                  className={`w-full text-left px-4 py-2 flex items-center gap-2 ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'hover:bg-amber-50 dark:hover:bg-amber-900/30 text-amber-600 dark:text-amber-500'}`}
                  onClick={() => { if(!isLocked) handleAcknowledgeUpdate(contextMenu.item.id); }}
                  disabled={isLocked}
                >
                  {isLocked ? <Lock size={16} /> : <CheckCircle2 size={16} />} Zatwierdź aktualność
                </button>
              )}
              {canWrite && (
                <>
                  <div className="h-px bg-neutral-200 dark:bg-neutral-700 my-1"></div>
                  <button
                    className={`w-full text-left px-4 py-2 flex items-center gap-2 ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300'}`}
                    onClick={() => { if(!isLocked) { setItemToMove({ type: 'document', id: contextMenu.item.id }); setIsMoveModalOpen(true); } }}
                    disabled={isLocked}
                  >
                    {isLocked ? <Lock size={16} /> : <CornerUpRight size={16} />} Przenieś...
                  </button>
                  {contextMenu.item.status !== 'ARCHIWUM' ? (
                    <button
                      className={`w-full text-left px-4 py-2 flex items-center gap-2 ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'hover:bg-red-50 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400'}`}
                      onClick={() => { if(!isLocked) handleArchiveDocument(contextMenu.item.id); }}
                      disabled={isLocked}
                    >
                      {isLocked ? <Lock size={16} /> : <Trash2 size={16} />} Zarchiwizuj dokument
                    </button>
                  ) : (
                    <button
                      className={`w-full text-left px-4 py-2 flex items-center gap-2 ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'hover:bg-emerald-50 dark:hover:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400'}`}
                      onClick={() => { if(!isLocked) handleUnarchiveDocument(contextMenu.item.id); }}
                      disabled={isLocked}
                    >
                      {isLocked ? <Lock size={16} /> : <CheckSquare size={16} />} Przywróć dokument
                    </button>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <button
                className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
                onClick={() => setCurrentFolder(contextMenu.item)}
              >
                <FolderIcon size={16} /> Otwórz katalog
              </button>
              <button
                className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
                onClick={() => {
                  navigator.clipboard.writeText(contextMenu.item.name || '');
                  toast.success('Skopiowano nazwę katalogu');
                }}
              >
                <Copy size={16} /> Kopiuj nazwę
              </button>
              {canWrite && (
                <>
                  <div className="h-px bg-neutral-200 dark:bg-neutral-700 my-1"></div>
                  <button
                    className={`w-full text-left px-4 py-2 flex items-center gap-2 ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300'}`}
                    onClick={() => { if(!isLocked) { setItemToMove({ type: 'folder', id: contextMenu.item.id }); setIsMoveModalOpen(true); } }}
                    disabled={isLocked}
                  >
                    {isLocked ? <Lock size={16} /> : <CornerUpRight size={16} />} Przenieś...
                  </button>
                  <button
                    className={`w-full text-left px-4 py-2 flex items-center gap-2 ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'hover:bg-red-50 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400'}`}
                    onClick={() => { if(!isLocked) handleDeleteFolder(contextMenu.item.id, contextMenu.item.name); }}
                    disabled={isLocked}
                  >
                    {isLocked ? <Lock size={16} /> : <Trash2 size={16} />} Usuń
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}

    </div>
  );
};

export default DocumentsPage;
