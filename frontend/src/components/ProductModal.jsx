import React, { useState, useEffect, useRef } from 'react';

import useAuthStore from '../store/authStore';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Save, AlertCircle, MapPin, Plus, Trash2, HardDrive, Hash, Check, CheckCircle2, ShieldCheck, Wrench, Clock, Eye, Edit2, AlertTriangle, Loader, UploadCloud, File, Download, FolderArchive } from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import ComponentModal from './ComponentModal';
import IssueModal from './IssueModal';
import API_URL from '../config';
import { uploadFileChunked, formatBytes, formatSeconds } from '../utils/chunkedUpload';

const API_BASE = API_URL.startsWith('http') ? API_URL.replace(/\/api\/?$/, '') : '';

const ProductModal = ({ isOpen, onClose, product, onSuccess, isReadOnly = false, initialTab = 'main' }) => {
  const { user } = useAuthStore();
  const isAdmin = !!user?.is_admin;

  const [formData, setFormData] = useState({
    name: 'EDFR-10', // Domyślny z listy
    circuit_names: '', // Dla EDFR-10
    serial_number: '',
    status: 'W trakcie realizacji',
    production_date: '',
    delivery_sent_date: '',
    receipt_date: '',
    warranty_date: '',
    order_number: '',
    order_item_number: '',
    line_number: '',
    kilometer: '',
    marker: '',
    address: '',
    city: '',
    coordinate_x: '',
    coordinate_y: '',
    description: '',
    software_version: '',
    pdf_path: '', // Dokumentacja techniczna
    soft_path: '', // Pliki konfiguracyjne
    conformity_declaration_path: '', // Deklaracja zgodności
    handover_protocol: '', // Protokół zdawczo-odbiorczy
    photos: '', // Zdjęcia
    screenshots: '', // Screenshoty
  });

  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState(initialTab); // 'main', 'location', 'dates', 'files', 'bom'
  const [warrantyPeriod, setWarrantyPeriod] = useState('custom'); // '2', '3', '5', 'custom'
  const [uploadingField, setUploadingField] = useState(null);
  const [uploadProgress, setUploadProgress] = useState({
    percent: 0,
    loadedBytes: 0,
    totalBytes: 0,
    speed: 0,
    eta: 0,
    currentFile: '',
    currentFileIndex: 0,
    totalFiles: 0
  });
  const [uploadingFilesQueue, setUploadingFilesQueue] = useState([]);
  const [downloadingCategory, setDownloadingCategory] = useState(null);
  const abortControllerRef = useRef(null);
  const [fullscreenImage, setFullscreenImage] = useState(null);
  const [bomItems, setBomItems] = useState([]);
  const [catalogComponents, setCatalogComponents] = useState([]);
  const [loadingBom, setLoadingBom] = useState(false);
  
  // Memoized options to drastically improve rendering performance when switching tabs
  const catalogOptions = React.useMemo(() => {
    return catalogComponents.map(comp => (
      <option key={comp.id} value={comp.id}>{comp.name} {comp.index_code ? `(${comp.index_code})` : ''}</option>
    ));
  }, [catalogComponents]);

  const [nextSerialPreview, setNextSerialPreview] = useState('');
  
  const [templates, setTemplates] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState('');
  
  const [availableSerials, setAvailableSerials] = useState([]);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);
  const [isComponentModalOpen, setIsComponentModalOpen] = useState(false);

  // Usterki & Serwis (Service history)
  const [productIssues, setProductIssues] = useState([]);
  const [loadingIssues, setLoadingIssues] = useState(false);
  const [serviceIssueModalOpen, setServiceIssueModalOpen] = useState(false);
  const [selectedServiceIssueId, setSelectedServiceIssueId] = useState(null);
  const [serviceIssueModalMode, setServiceIssueModalMode] = useState('view');

  const fetchProductIssues = async () => {
    if (!product?.id) return;
    setLoadingIssues(true);
    try {
      const res = await api.get('/issues');
      const filtered = (res.data || []).filter(i => String(i.product_id) === String(product.id));
      setProductIssues(filtered);
    } catch (err) {
      console.error('Błąd pobierania usterek produktu:', err);
    } finally {
      setLoadingIssues(false);
    }
  };

  useEffect(() => {
    if (isOpen && product?.id) {
      fetchProductIssues();
    } else {
      setProductIssues([]);
    }
  }, [isOpen, product?.id]);

  // Opcje urządzeń
  const deviceTypes = ['EDFR-10', 'EZP-1', 'EZP-2', 'EZP-3', 'EZR-1', 'Szafa sterownicza', 'Inne'];

  const handleFilesUploadList = async (filesList, fieldName) => {
    const selectedFiles = Array.from(filesList || []);
    if (selectedFiles.length === 0) return;

    if (uploadingField) {
      toast.error('Poczekaj na zakończenie trwającego przesyłania plików');
      return;
    }

    setUploadingField(fieldName);
    abortControllerRef.current = new AbortController();

    const totalBytesAll = selectedFiles.reduce((acc, f) => acc + (f.size || 0), 0);
    let accumulatedBytes = 0;
    const overallStartTime = Date.now();

    setUploadingFilesQueue(
      selectedFiles.map(f => ({
        name: f.name,
        size: f.size,
        status: 'pending',
        percent: 0
      }))
    );

    setUploadProgress({
      percent: 0,
      loadedBytes: 0,
      totalBytes: totalBytesAll,
      speed: 0,
      eta: 0,
      currentFile: selectedFiles[0]?.name || '',
      currentFileIndex: 0,
      totalFiles: selectedFiles.length
    });

    const uploadedPaths = [];

    try {
      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];

        setUploadingFilesQueue(prev =>
          prev.map((item, idx) => (idx === i ? { ...item, status: 'uploading', percent: 0 } : item))
        );

        setUploadProgress(prev => ({
          ...prev,
          currentFile: file.name,
          currentFileIndex: i,
          totalFiles: selectedFiles.length
        }));

        const queryParams = new URLSearchParams({
          targetType: 'product',
          productId: product?.id ? String(product.id) : '',
          productName: formData.name || product?.name || '',
          fieldName: fieldName || ''
        }).toString();

        const uploadedRecord = await uploadFileChunked(file, {
          endpoint: `/upload/chunk?${queryParams}`,
          signal: abortControllerRef.current?.signal,
          onProgress: ({ loadedBytes, percent }) => {
            const overallLoaded = accumulatedBytes + loadedBytes;
            const overallPct = totalBytesAll > 0 ? Math.round((overallLoaded / totalBytesAll) * 100) : percent;
            const elapsedSec = Math.max(0.1, (Date.now() - overallStartTime) / 1000);
            const overallSpeed = overallLoaded / elapsedSec;
            const overallEta = overallSpeed > 0 ? Math.max(0, (totalBytesAll - overallLoaded) / overallSpeed) : 0;

            setUploadProgress({
              percent: Math.min(99, overallPct),
              loadedBytes: overallLoaded,
              totalBytes: totalBytesAll,
              speed: overallSpeed,
              eta: overallEta,
              currentFile: file.name,
              currentFileIndex: i,
              totalFiles: selectedFiles.length
            });

            setUploadingFilesQueue(prev =>
              prev.map((item, idx) => (idx === i ? { ...item, status: 'uploading', percent } : item))
            );
          }
        });

        accumulatedBytes += file.size;
        const rawPath = uploadedRecord?.file_path || '';
        const newPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
        if (newPath && newPath !== '/') {
          uploadedPaths.push(newPath);
        }

        setUploadingFilesQueue(prev =>
          prev.map((item, idx) => (idx === i ? { ...item, status: 'completed', percent: 100 } : item))
        );
      }

      if (uploadedPaths.length > 0) {
        setFormData(prev => {
          let updatedDoc = { ...(prev.documentation_status || {}) };
          if (fieldName === 'pdf_path') updatedDoc.fat_protocol = true;
          if (fieldName === 'soft_path') updatedDoc.config_files = true;
          if (fieldName === 'conformity_declaration_path') updatedDoc.conformity_declaration = true;
          if (fieldName === 'handover_protocol') updatedDoc.handover_protocol = true;

          const existingPaths = (prev[fieldName] || '')
            .split(',')
            .map(p => p.trim())
            .filter(Boolean);
          const mergedPaths = [...existingPaths, ...uploadedPaths].join(',');

          return {
            ...prev,
            [fieldName]: mergedPaths,
            documentation_status: updatedDoc
          };
        });
      }

      setUploadProgress(prev => ({
        ...prev,
        percent: 100,
        loadedBytes: totalBytesAll,
        eta: 0
      }));

      toast.success(
        uploadedPaths.length === 1
          ? 'Plik przesłany pomyślnie'
          : `Przesłano pomyślnie ${uploadedPaths.length} plików`
      );
    } catch (error) {
      if (abortControllerRef.current?.signal?.aborted) {
        toast('Przesyłanie plików zostało przerwane');
      } else {
        toast.error(error?.message || 'Błąd podczas przesyłania plików');
      }
    } finally {
      setUploadingField(null);
      setUploadingFilesQueue([]);
    }
  };

  const handleFileUpload = async (e, fieldName) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    await handleFilesUploadList(files, fieldName);
    e.target.value = null; // Zresetuj input po uploadzie
  };

  const handleCancelUpload = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  };

  const handleToggleDoc = (key) => {
    if (!isAdmin || isReadOnly) return;
    setFormData(prev => ({
      ...prev,
      documentation_status: {
        ...(prev.documentation_status || {}),
        [key]: !prev.documentation_status?.[key]
      }
    }));
  };

  const removeFile = (fieldName, filePathToRemove) => {
    setFormData(prev => {
      const paths = (prev[fieldName] || '')
        .split(',')
        .map(p => p.trim())
        .filter(p => p && p !== filePathToRemove);
      return { ...prev, [fieldName]: paths.join(',') };
    });
  };

  const PRODUCT_FILE_FIELDS = [
    { id: 'pdf_path', label: 'Protokół FAT / Dok. techniczna', isMulti: true },
    { id: 'soft_path', label: 'Pliki konfiguracyjne (ZIP / repo / konfigi)', isMulti: true },
    { id: 'conformity_declaration_path', label: 'Deklaracja zgodności', isMulti: true },
    { id: 'handover_protocol', label: 'Protokół zdawczo‑odbiorczy', isMulti: true },
    { id: 'photos', label: 'Zdjęcia', isMulti: true },
    { id: 'screenshots', label: 'Screenshoty', isMulti: true },
  ];

  const splitFilePaths = (val) => {
    if (!val || typeof val !== 'string') return [];
    const sep = val.includes('|') ? '|' : ',';
    return val.split(sep).map(p => p.trim()).filter(Boolean);
  };

  const formatFileCountPl = (count) => {
    if (count === 1) return '1 plik';
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) {
      return `${count} pliki`;
    }
    return `${count} plików`;
  };

  const totalFilesCount = PRODUCT_FILE_FIELDS.reduce(
    (sum, field) => sum + splitFilePaths(formData[field.id]).length,
    0
  );
  const nonEmptyCategoriesCount = PRODUCT_FILE_FIELDS.filter(
    (field) => splitFilePaths(formData[field.id]).length > 0
  ).length;

  const handleDownloadFiles = async (category = 'all', categoryLabel = 'wszystkie pliki') => {
    if (!product?.id) {
      toast.error('Zapisz najpierw produkt, aby pobrać paczkę plików ZIP.');
      return;
    }
    if (downloadingCategory) return;

    const relevantFields = category === 'all' ? PRODUCT_FILE_FIELDS.map(f => f.id) : [category];
    const hasUnsavedChanges = relevantFields.some(
      (fieldId) => (formData[fieldId] || '') !== (product[fieldId] || '')
    );
    if (hasUnsavedChanges) {
      toast('Paczka zawiera aktualnie zapisane pliki — zapisz produkt, aby uwzględnić ostatnie zmiany.', { icon: 'ℹ️' });
    }

    setDownloadingCategory(category);
    try {
      const response = await api.get(`/products/${product.id}/download-files`, {
        params: { category },
        responseType: 'blob'
      });

      let filename = `produkt_${product.id}_${category === 'all' ? 'pliki' : category}.zip`;
      const disposition = response.headers?.['content-disposition'];
      if (disposition) {
        const match = disposition.match(/filename\*?=(?:UTF-8'')?["']?([^"';\n]+)["']?/i);
        if (match && match[1]) {
          try {
            filename = decodeURIComponent(match[1]);
          } catch {
            filename = match[1];
          }
        }
      }

      const blobUrl = window.URL.createObjectURL(new Blob([response.data], { type: 'application/zip' }));
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);

      toast.success(
        category === 'all'
          ? 'Pobrano pełny pakiet plików produktu (ZIP)'
          : `Pobrano pliki z kategorii: ${categoryLabel}`
      );
    } catch (error) {
      let errMsg = 'Nie udało się pobrać archiwum ZIP';
      if (error.response?.data instanceof Blob) {
        try {
          const text = await error.response.data.text();
          const parsed = JSON.parse(text);
          if (parsed?.message) errMsg = parsed.message;
        } catch {}
      } else if (error.response?.data?.message) {
        errMsg = error.response.data.message;
      }
      toast.error(errMsg);
    } finally {
      setDownloadingCategory(null);
    }
  };

  useEffect(() => {
    if (product) {
      setFormData({
        name: product.name || 'EDFR-10',
        circuit_names: product.circuit_names || '',
        serial_number: product.serial_number || '',
        status: (() => {
          let s = product.status;
          if (s === 1 || s === '1') return 'W trakcie realizacji';
          if (s === 2 || s === '2') return 'Potwierdzony';
          if (s === 3 || s === '3') return 'Wysłano';
          if (s === 4 || s === '4') return 'Zainstalowane';
          if (s === 5 || s === '5') return 'Serwis';
          return s || 'W trakcie realizacji';
        })(),
        production_date: (product.production_date && product.production_date !== '0000-00-00') ? product.production_date : '',
        delivery_sent_date: (product.delivery_sent_date && product.delivery_sent_date !== '0000-00-00') ? product.delivery_sent_date : '',
        receipt_date: (product.receipt_date && product.receipt_date !== '0000-00-00') ? product.receipt_date : '',
        warranty_date: (product.warranty_date && product.warranty_date !== '0000-00-00') ? product.warranty_date : '',
        order_number: product.order_number || '',
        order_item_number: product.order_item_number || '',
        line_number: product.line_number || '',
        kilometer: product.kilometer || '',
        marker: product.marker || '',
        address: product.address || '',
        city: product.city || '',
        coordinate_x: product.coordinate_x || '',
        coordinate_y: product.coordinate_y || '',
        description: product.description || '',
        software_version: product.software_version || '',
        pdf_path: product.pdf_path || '',
        soft_path: product.soft_path || '',
        conformity_declaration_path: product.conformity_declaration_path || '',
        handover_protocol: product.handover_protocol || '',
        photos: product.photos || '',
        screenshots: product.screenshots || '',
        documentation_status: product.documentation_status || {
          fat_protocol: !!product.pdf_path,
          config_files: !!product.soft_path,
          conformity_declaration: !!product.conformity_declaration_path,
          handover_protocol: !!product.handover_protocol
        }
      });
      setWarrantyPeriod('custom');
      fetchBom(product.id);
    } else {
      setFormData({
        name: 'EDFR-10',
        circuit_names: '',
        serial_number: '',
        status: 1,
        production_date: '',
        delivery_sent_date: '',
        receipt_date: '',
        warranty_date: '',
        order_number: '',
        order_item_number: '',
        line_number: '',
        kilometer: '',
        marker: '',
        address: '',
        city: '',
        coordinate_x: '',
        coordinate_y: '',
        description: '',
        software_version: '',
        pdf_path: '',
        soft_path: '',
        conformity_declaration_path: '',
        handover_protocol: '',
        photos: '',
        screenshots: '',
        documentation_status: {
          fat_protocol: false,
          config_files: false,
          conformity_declaration: false,
          handover_protocol: false
        }
      });
      setWarrantyPeriod('custom');
      setBomItems([]);
    }
    fetchCatalogComponents();
    fetchTemplates();
    fetchAvailableSerials();
    setActiveTab(initialTab);
  }, [product, isOpen, initialTab]);

  useEffect(() => {
    // Debounce na fetch następnego numeru seryjnego
    if (product || isReadOnly || !formData.name) {
      setNextSerialPreview('');
      return;
    }
    
    const timeout = setTimeout(async () => {
      try {
        const res = await api.get(`/products/next-serial?marker=${encodeURIComponent(formData.name)}`);
        if (res.data && res.data.next_serial) {
          setNextSerialPreview(res.data.next_serial);
        } else {
          setNextSerialPreview('');
        }
      } catch (err) {
        setNextSerialPreview('');
      }
    }, 500);

    return () => clearTimeout(timeout);
  }, [formData.name, product, isReadOnly]);

  const fetchAvailableSerials = async () => {
    try {
      const response = await api.get('/components/available-serials');
      setAvailableSerials(response.data);
    } catch (error) {
      console.error('Błąd pobierania dostępnych numerów seryjnych', error);
    }
  };

  const fetchCatalogComponents = async () => {
    try {
      const response = await api.get('/components');
      setCatalogComponents(response.data);
    } catch (error) {
      console.error('Błąd pobierania komponentów', error);
    }
  };

  const fetchTemplates = async () => {
    try {
      const response = await api.get('/bom-templates');
      setTemplates(response.data);
    } catch (error) {
      console.error('Błąd pobierania szablonów', error);
    }
  };

  const fetchBom = async (productId) => {
    setLoadingBom(true);
    try {
      const response = await api.get(`/products/${productId}/bom`);
      setBomItems(response.data.map(item => ({
        id: item.id,
        component_id: item.component_id,
        quantity: item.quantity,
        component_serial_id: item.component_serial_id,
        component_serial_number: item.serial ? item.serial.serial_number : '',
        additional_info: item.additional_info || '',
        warranty_end_date: item.serial && item.serial.warranty_end_date ? item.serial.warranty_end_date.substring(0, 10) : ''
      })));
    } catch (error) {
      console.error('Błąd pobierania BOM', error);
    } finally {
      setLoadingBom(false);
    }
  };

  const handleAddBomItem = () => {
    setBomItems([...bomItems, { component_id: '', quantity: 1, component_serial_number: '', additional_info: '', warranty_end_date: '' }]);
  };

  const handleBomItemChange = (index, field, value) => {
    const newItems = [...bomItems];
    newItems[index][field] = value;
    
    // Jeśli wybierze komponent, zresetuj numer seryjny i datę, bo to nowa kategoria
    if (field === 'component_id') {
       newItems[index]['component_serial_number'] = '';
       newItems[index]['warranty_end_date'] = '';
       const comp = catalogComponents.find(c => c.id === parseInt(value));
       if (comp && comp.is_serialized) {
           newItems[index]['quantity'] = 1;
       }
    }
    
    setBomItems(newItems);
  };

  const handleRemoveBomItem = (index) => {
    const newItems = [...bomItems];
    newItems.splice(index, 1);
    setBomItems(newItems);
  };

  const handleLoadTemplate = async () => {
    if (!selectedTemplate) return;
    try {
      const response = await api.get(`/bom-templates/${selectedTemplate}/flatten`);
      if (response.data) {
        let templateItems = [];
        
        for (const item of response.data) {
          const comp = catalogComponents.find(c => c.id === parseInt(item.component_id));
          const isSerialized = comp ? comp.is_serialized : false;
          
          if (isSerialized && item.quantity > 1) {
            // Rozbijamy zserializowane pozycje na osobne wiersze o ilości 1
            for (let i = 0; i < item.quantity; i++) {
               templateItems.push({
                 component_id: item.component_id,
                 quantity: 1,
                 component_serial_number: '',
                 additional_info: '',
                 warranty_end_date: ''
               });
            }
          } else {
            templateItems.push({
               component_id: item.component_id,
               quantity: item.quantity,
               component_serial_number: '',
               additional_info: '',
               warranty_end_date: ''
            });
          }
        }
        
        // Zastąp, lub połącz z obecnymi. Zróbmy dodawanie:
        setBomItems([...bomItems, ...templateItems]);
        toast.success(`Wczytano ${templateItems.length} pozycji z szablonu`);
      }
    } catch (error) {
      toast.error('Błąd podczas wczytywania szablonu');
    }
  };

  // Obsługa automatycznego liczenia gwarancji
  useEffect(() => {
    if (warrantyPeriod !== 'custom' && formData.receipt_date) {
      const receipt = new Date(formData.receipt_date);
      receipt.setFullYear(receipt.getFullYear() + parseInt(warrantyPeriod));
      setFormData(prev => ({ ...prev, warranty_date: receipt.toISOString().split('T')[0] }));
    }
  }, [warrantyPeriod, formData.receipt_date]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleMapPositionChange = (pos) => {
    if (pos) {
      setFormData(prev => ({
        ...prev,
        coordinate_x: pos[0].toFixed(6),
        coordinate_y: pos[1].toFixed(6)
      }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    
    const payload = { ...formData };
    ['kilometer', 'coordinate_x', 'coordinate_y', 'order_id', 'client_id', 'project_id', 'parent_id'].forEach(field => {
      if (payload[field] === '') payload[field] = null;
    });
    ['production_date', 'delivery_sent_date', 'receipt_date', 'warranty_date'].forEach(field => {
      if (payload[field] === '' || payload[field] === '0000-00-00') payload[field] = null;
    });
    if (payload.status === '') {
      payload.status = null;
    }

    try {
      if (product) {
        await api.put(`/products/${product.id}`, payload);
        await api.post(`/products/${product.id}/bom`, { items: bomItems });
        toast.success('Produkt i BOM zaktualizowany');
      } else {
        const response = await api.post('/products', payload);
        if (response.data?.product?.id || response.data?.id) {
          const newId = response.data?.product?.id || response.data?.id;
          await api.post(`/products/${newId}/bom`, { items: bomItems });
        }
        toast.success('Produkt i BOM dodany pomyślnie');
      }
      onSuccess();
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Wystąpił błąd podczas zapisywania');
    } finally {
      setLoading(false);
    }
  };

  const activeIssues = productIssues.filter(i => i.status !== 'Zakończone' && i.status !== 'Zamknięte');
  const activeIssuesCount = activeIssues.length;

  const tabs = [
    { id: 'main', label: 'Dane Główne' },
    { id: 'bom', label: 'BOM (Części)' },
    { id: 'location', label: 'Lokalizacja & Linia' },
    { id: 'dates', label: 'Daty & Gwarancja' },
    { id: 'files', label: 'Dodatkowe & Pliki' },
    ...(product?.id ? [{ 
      id: 'service', 
      label: 'Usterki & Serwis', 
      badge: activeIssuesCount > 0 ? activeIssuesCount : (productIssues.length > 0 ? String(productIssues.length) : null),
      badgeColor: activeIssuesCount > 0 ? 'bg-amber-500 text-white' : 'bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300'
    }] : []),
  ];

  const mapPosition = formData.coordinate_x && formData.coordinate_y 
    ? [parseFloat(formData.coordinate_x), parseFloat(formData.coordinate_y)] 
    : null;
    
  const defaultMapCenter = [52.2297, 21.0122]; // Warszawa domyślnie

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div 
            key="product-modal-backdrop" 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/60 backdrop-blur-sm" 
            onClick={(e) => { if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) onClose(); }}
          >
          <motion.div onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh] sm:max-h-[85vh] border border-neutral-200 dark:border-neutral-700"
          >
            <div className="flex items-center justify-between p-5 sm:p-6 border-b border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/80">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
                {isReadOnly 
                  ? `${product?.name || 'Produkt'} ${product?.serial_number ? `(${product.serial_number})` : ''}`
                  : product 
                    ? 'Edytuj Produkt' 
                    : 'Dodaj Nowy Produkt'
                }
              </h2>
              {!isReadOnly && (
                <p className="text-sm text-neutral-500 mt-1">SN: {product?.serial_number ? product.serial_number : (nextSerialPreview ? <span className="font-semibold text-primary-600 dark:text-primary-400">Wygeneruje się: {nextSerialPreview}</span> : 'Wygeneruje się automatycznie po zapisie')}</p>
              )}
            </div>
            <button
              onClick={onClose}
              className="p-2 text-neutral-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-colors"
            >
              <X size={24} />
            </button>
          </div>

          <div className="flex flex-wrap border-b border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-4 sm:px-6 pt-2">
            {tabs.map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
                  activeTab === tab.id 
                    ? 'border-primary-500 text-primary-600 dark:text-primary-400' 
                    : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 hover:border-neutral-300'
                }`}
              >
                <span>{tab.label}</span>
                {tab.badge && (
                  <span className={`px-2 py-0.5 text-xs rounded-full font-bold ${tab.badgeColor || 'bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300'}`}>
                    {tab.badge}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="p-4 sm:p-6 overflow-y-auto flex-1 bg-white dark:bg-neutral-800 custom-scrollbar">
            <form id="product-form" onSubmit={handleSubmit} className="h-full">
              <fieldset disabled={isReadOnly} className="space-y-6">
              
              {/* ZAKŁADKA GŁÓWNA */}
              <div className={activeTab === 'main' ? 'block' : 'hidden'}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="space-y-1">
                    <label className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Nazwa urządzenia / Wyróżnik *</label>
                    <input
                      list="device-types"
                      name="name"
                      required
                      value={formData.name}
                      onChange={handleChange}
                      placeholder="Wybierz lub wpisz nowy wyróżnik"
                      className="w-full px-4 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all"
                    />
                    <datalist id="device-types">
                      {deviceTypes.map((t, idx) => <option key={t || `empty-${idx}`} value={t} />)}
                    </datalist>
                  </div>

                  <div className="space-y-1">
                    <label className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Numer Seryjny</label>
                    <input
                      type="text"
                      name="serial_number"
                      value={formData.serial_number}
                      onChange={handleChange}
                      disabled={!product}
                      className="w-full px-4 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-100 dark:bg-neutral-900 text-neutral-500 dark:text-neutral-400 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:cursor-not-allowed"
                      placeholder={product ? '' : (nextSerialPreview ? `Auto: ${nextSerialPreview}` : 'Auto-generowany z bazy (XXX/Rok)')}
                    />
                  </div>

                  <AnimatePresence>
                    {formData.name === 'EDFR-10' && (
                      <motion.div onClick={(e) => e.stopPropagation()} 
                        initial={{ opacity: 0, height: 0, overflow: 'hidden' }}
                        animate={{ opacity: 1, height: 'auto', overflow: 'visible' }}
                        exit={{ opacity: 0, height: 0, overflow: 'hidden' }}
                        className="space-y-1 md:col-span-2 pt-2"
                      >
                        <label className="text-sm font-semibold text-primary-700 dark:text-primary-400">Nazwy obwodów (Specyficzne dla EDFR-10)</label>
                        <textarea
                          name="circuit_names"
                          value={formData.circuit_names}
                          onChange={handleChange}
                          rows={2}
                          className="w-full px-4 py-2.5 rounded-lg border border-primary-200 dark:border-primary-800 bg-primary-50/50 dark:bg-primary-900/10 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all"
                          placeholder="Np. Obwód 1, Obwód 2..."
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="space-y-1">
                    <label className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Status</label>
                    <select
                      name="status"
                      value={formData.status || 'W trakcie realizacji'}
                      onChange={(e) => setFormData(prev => ({ ...prev, status: e.target.value }))}
                      className="w-full px-4 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all font-medium"
                    >
                      <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="Otwarty">Otwarty</option>
                      <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="Potwierdzony">Potwierdzony</option>
                      <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="W trakcie realizacji">W trakcie realizacji</option>
                      <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="Wyprodukowany">Wyprodukowany</option>
                      <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="Wysłano">Wysłano</option>
                      <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="Dostarczone">Dostarczone</option>
                      <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="Zainstalowane">Zainstalowane</option>
                      <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="Serwis">Serwis</option>
                      <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="Anulowany">Anulowany</option>
                      <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="Zakończony">Zakończony</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Nr Zlecenia</label>
                    <input
                      type="text"
                      name="order_number"
                      value={formData.order_number}
                      onChange={handleChange}
                      className="w-full px-4 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all"
                    />
                  </div>
                </div>
              </div>

              {/* ZAKŁADKA LOKALIZACJA I MAPA */}
              <div className={activeTab === 'location' ? 'block' : 'hidden'}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="space-y-1">
                    <label className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Numer Linii (Line Number)</label>
                    <input
                      type="text"
                      name="line_number"
                      value={formData.line_number}
                      onChange={handleChange}
                      className="w-full px-4 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Pikietaż (Kilometer)</label>
                    <input
                      type="number"
                      step="0.01"
                      name="kilometer"
                      value={formData.kilometer}
                      onChange={handleChange}
                      className="w-full px-4 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Kod pocztowy</label>
                    <input
                      type="text"
                      name="marker"
                      value={formData.marker}
                      onChange={handleChange}
                      className="w-full px-4 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Miasto instalacji</label>
                    <input
                      type="text"
                      name="city"
                      value={formData.city}
                      onChange={handleChange}
                      className="w-full px-4 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none"
                    />
                  </div>
                  <div className="space-y-1 md:col-span-2">
                    <label className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Dokładny Adres</label>
                    <input
                      type="text"
                      name="address"
                      value={formData.address}
                      onChange={handleChange}
                      className="w-full px-4 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none"
                    />
                  </div>

                  </div>
                </div>

              {/* ZAKŁADKA DATY */}
              <div className={activeTab === 'dates' ? 'block' : 'hidden'}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="space-y-1">
                    <label className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Data Produkcji</label>
                    <input
                      type="date"
                      name="production_date"
                      value={formData.production_date}
                      onChange={handleChange}
                      className="w-full px-4 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Data Wysyłki</label>
                    <input
                      type="date"
                      name="delivery_sent_date"
                      value={formData.delivery_sent_date}
                      onChange={handleChange}
                      className="w-full px-4 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Data Odbioru (Start Gwarancji)</label>
                    <input
                      type="date"
                      name="receipt_date"
                      value={formData.receipt_date}
                      onChange={handleChange}
                      className="w-full px-4 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none"
                    />
                  </div>

                  <div className="space-y-1 bg-neutral-50 dark:bg-neutral-900/50 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 md:col-span-2 mt-2">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Okres Gwarancji</label>
                        <select
                          value={warrantyPeriod}
                          onChange={(e) => setWarrantyPeriod(e.target.value)}
                          className="w-full px-4 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none mt-1"
                        >
                          <option value="custom">Własna data / Brak</option>
                          <option value="2">2 lata (od Daty Odbioru)</option>
                          <option value="3">3 lata (od Daty Odbioru)</option>
                          <option value="5">5 lat (od Daty Odbioru)</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Koniec Gwarancji</label>
                        <input
                          type="date"
                          name="warranty_date"
                          value={formData.warranty_date}
                          onChange={handleChange}
                          className="w-full px-4 py-2.5 mt-1 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-900/10 text-red-900 dark:text-red-100 focus:ring-2 focus:ring-red-500 outline-none font-bold"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* ZAKŁADKA BOM */}
              <div className={activeTab === 'bom' ? 'block' : 'hidden'}>
                <div className="space-y-6">
                  <div className="bg-indigo-50 dark:bg-indigo-900/20 text-indigo-800 dark:text-indigo-400 p-4 rounded-xl flex gap-3 text-sm">
                    <Hash className="flex-shrink-0" size={20} />
                    <p>Konfiguracja BOM pozwala na przypisanie części do wyprodukowanego urządzenia. Po zapisaniu wybrane ilości zostaną <b>automatycznie odjęte</b> ze stanów magazynowych. Dla części serializowanych wprowadź dokładny, pobrany numer seryjny z puli "w magazynie", aby oznaczyć go jako zużyty.</p>
                  </div>
                  
                  {!isReadOnly && (
                    <div className="flex flex-col sm:flex-row gap-4 items-end mb-4">
                      <div className="flex-1 w-full sm:max-w-xs">
                        <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Załaduj z Szablonu</label>
                        <div className="flex gap-2">
                          <select
                            value={selectedTemplate}
                            onChange={(e) => setSelectedTemplate(e.target.value)}
                            className="flex-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-sm outline-none focus:ring-2 focus:ring-indigo-500/20"
                          >
                            <option value="">-- Wybierz szablon --</option>
                            {templates.map(t => (
                              <option key={t.id} value={t.id}>{t.name}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={handleLoadTemplate}
                            disabled={!selectedTemplate}
                            className="px-4 py-2 bg-indigo-100 hover:bg-indigo-200 text-indigo-700 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 dark:text-indigo-400 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                          >
                            Wczytaj
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="relative pl-4 sm:pl-6 before:absolute before:inset-y-0 before:left-[7px] sm:before:left-[15px] before:w-px before:bg-primary-200 dark:before:bg-primary-900/50 space-y-4">
                    {loadingBom ? (
                      <div className="p-6 text-center text-neutral-500 ml-4">Ładowanie schematu BOM...</div>
                    ) : bomItems.length === 0 ? (
                      <div className="p-8 text-center text-neutral-500 ml-4 border border-dashed border-neutral-300 dark:border-neutral-700 rounded-2xl bg-neutral-50/50 dark:bg-neutral-800/30">
                        Brak przypisanych części do tego urządzenia.
                      </div>
                    ) : (
                      bomItems.map((item, index) => {
                        const selectedComp = catalogComponents.find(c => c.id === parseInt(item.component_id));
                        const isSerialized = selectedComp ? selectedComp.is_serialized : false;
                        
                        return (
                          <div key={index} className="relative z-10 flex flex-col gap-3 bg-neutral-50/50 dark:bg-neutral-800/40 p-3.5 sm:p-4 rounded-xl border border-neutral-200 dark:border-neutral-700/60 shadow-sm ml-4 sm:ml-6 group">
                            {/* Connector Lines */}
                            <div className="absolute top-6 -left-4 sm:-left-6 w-4 sm:w-6 h-px bg-primary-200 dark:bg-primary-900/50"></div>
                            <div className="absolute top-6 -left-[21px] sm:-left-[29px] w-3 sm:w-4 h-3 sm:h-4 rounded-full bg-white dark:bg-neutral-900 border-2 border-primary-400 dark:border-primary-600 transform -translate-y-1/2 flex items-center justify-center shadow-sm">
                              <div className="w-1 h-1 sm:w-1.5 sm:h-1.5 bg-primary-500 rounded-full"></div>
                            </div>
                            
                            <div className="flex flex-col sm:flex-row gap-3">
                              {/* Component Selection */}
                              <div className="flex-[3]">
                                <label className="block text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1">Komponent</label>
                                <select 
                                  value={item.component_id}
                                  onChange={(e) => handleBomItemChange(index, 'component_id', e.target.value)}
                                  disabled={isReadOnly}
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-sm outline-none focus:ring-2 focus:ring-primary-500/20"
                                  required
                                >
                                  <option value="">-- Wybierz komponent --</option>
                                  {catalogOptions}
                                </select>
                              </div>

                              {/* Quantity */}
                              <div className="w-full sm:w-24 shrink-0">
                                <label className="block text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1">Ilość</label>
                                <input 
                                  type="number" 
                                  min="1"
                                  max={isSerialized ? "1" : undefined}
                                  value={item.quantity}
                                  onChange={(e) => {
                                    let val = parseInt(e.target.value);
                                    if (isSerialized) val = 1;
                                    handleBomItemChange(index, 'quantity', val);
                                  }}
                                  disabled={isReadOnly || isSerialized}
                                  className={`w-full px-2.5 py-1.5 rounded-lg border bg-white dark:bg-neutral-900 text-sm outline-none text-center font-medium ${
                                    isSerialized 
                                      ? 'border-neutral-200 dark:border-neutral-700 opacity-70 cursor-not-allowed'
                                      : 'border-neutral-300 dark:border-neutral-600 focus:ring-2 focus:ring-primary-500/20'
                                  }`}
                                  required
                                />
                              </div>

                              {/* Actions */}
                              {!isReadOnly && (
                                <div className="flex items-end pb-0.5 justify-end sm:justify-start">
                                  <button 
                                    type="button" 
                                    onClick={() => handleRemoveBomItem(index)}
                                    className="text-neutral-400 hover:text-red-500 p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                                    title="Usuń z BOM"
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </div>
                              )}
                            </div>

                            <div className="flex flex-col lg:flex-row gap-3">
                              {/* Serial & Warranty */}
                              {isSerialized ? (
                                <>
                                  <div className="flex-[1.5] relative">
                                    <label className="block text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1">Numer Seryjny</label>
                                    <input 
                                      type="text"
                                      list={`sn-list-${index}`}
                                      value={item.component_serial_number || ''}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        handleBomItemChange(index, 'component_serial_number', val);
                                        
                                        // Zczytywanie gwarancji
                                        const foundSerial = availableSerials.find(s => s.serial_number === val && s.component_id === parseInt(item.component_id));
                                        if (foundSerial && foundSerial.warranty_end_date) {
                                           const dateObj = new Date(foundSerial.warranty_end_date);
                                           const dateStr = dateObj.toISOString().split('T')[0];
                                           handleBomItemChange(index, 'warranty_end_date', dateStr);
                                        }
                                      }}
                                      onBlur={async (e) => {
                                        const val = e.target.value.trim();
                                        if (val && !availableSerials.find(s => s.serial_number === val)) {
                                          try {
                                            await api.post(`/components/${item.component_id}/serials`, { serial_number: val });
                                            await fetchAvailableSerials();
                                            toast.success('Dodano nowy numer seryjny do bazy');
                                          } catch (err) { toast.error('Błąd zapisu numeru seryjnego'); }
                                        }
                                      }}
                                      onKeyDown={async (e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          const val = e.target.value.trim();
                                          if (val && !availableSerials.find(s => s.serial_number === val)) {
                                            try {
                                              await api.post(`/components/${item.component_id}/serials`, { serial_number: val });
                                              await fetchAvailableSerials();
                                              toast.success('Dodano nowy numer seryjny do bazy');
                                            } catch (err) { toast.error('Błąd zapisu numeru seryjnego'); }
                                          }
                                        }
                                      }}
                                      disabled={isReadOnly || !item.component_id}
                                      placeholder="Wpisz lub wybierz..."
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-primary-300 dark:border-primary-700 bg-white dark:bg-neutral-900 text-sm outline-none focus:ring-2 focus:ring-primary-500/20"
                                      required={isSerialized}
                                    />
                                    <datalist id={`sn-list-${index}`}>
                                      {availableSerials.filter(s => s.component_id === parseInt(item.component_id)).map(s => (
                                        <option key={s.id} value={s.serial_number} />
                                      ))}
                                    </datalist>
                                  </div>
                                  <div className="flex-1">
                                    <label className="block text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1">Gwarancja do</label>
                                    <input 
                                      type="date"
                                      value={item.warranty_end_date || ''}
                                      onChange={(e) => handleBomItemChange(index, 'warranty_end_date', e.target.value)}
                                      disabled={isReadOnly || !item.component_id}
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-sm outline-none focus:ring-2 focus:ring-primary-500/20"
                                    />
                                  </div>
                                </>
                              ) : (
                                <div className="flex-[2.5] flex items-end">
                                  <div className="w-full h-[34px] px-3 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-700 bg-neutral-100/50 dark:bg-neutral-800/30 text-neutral-400 text-xs flex items-center justify-center">
                                    Część nieserializowana (brak numeru i gwarancji)
                                  </div>
                                </div>
                              )}

                              {/* Additional Info */}
                              <div className="flex-[2.5]">
                                <label className="block text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1">Dodatkowe informacje</label>
                                <input 
                                  type="text"
                                  placeholder=""
                                  value={item.additional_info || ''}
                                  onChange={(e) => handleBomItemChange(index, 'additional_info', e.target.value)}
                                  disabled={isReadOnly}
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-sm outline-none focus:ring-2 focus:ring-primary-500/20"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                  {!isReadOnly && (
                    <div className="flex gap-4 items-center mt-2">
                      <button 
                        type="button"
                        onClick={handleAddBomItem}
                        className="text-sm font-medium text-primary-600 dark:text-primary-400 hover:underline flex items-center gap-1"
                      >
                        <Plus size={16} /> Dodaj kolejną część
                      </button>
                      <button 
                        type="button"
                        onClick={() => setIsComponentModalOpen(true)}
                        className="text-sm font-medium text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
                      >
                        <Plus size={16} /> Utwórz nowy komponent (do bazy)
                      </button>
                    </div>
                  )}
                </div>
              </div>

              </fieldset>

              {/* ZAKŁADKA PLIKI I OPIS */}
              <div className={activeTab === 'files' ? 'block' : 'hidden'}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  
                  {/* Status Skompletowania Dokumentacji */}
                  <div className="md:col-span-2 bg-gradient-to-r from-neutral-50 to-indigo-50/30 dark:from-neutral-800/60 dark:to-indigo-950/20 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700/80 shadow-sm">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                      <div>
                        <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                          <CheckCircle2 size={16} className="text-emerald-500" />
                          Skompletowanie dokumentacji urządzenia
                        </h4>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                          Status jest wyliczany automatycznie na podstawie załączonych plików. {isAdmin && 'Jako administrator możesz pominąć brak pliku.'}
                        </p>
                      </div>
                      <div className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300">
                        {[
                          { key: 'fat_protocol', pathField: 'pdf_path' },
                          { key: 'config_files', pathField: 'soft_path' },
                          { key: 'conformity_declaration', pathField: 'conformity_declaration_path' },
                          { key: 'handover_protocol', pathField: 'handover_protocol' }
                        ].filter(d => !!formData[d.pathField] || !!formData.documentation_status?.[d.key]).length} / 4 ukończone
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {[
                        { key: 'fat_protocol', label: 'Protokół FAT', pathField: 'pdf_path' },
                        { key: 'config_files', label: 'Pliki konfiguracyjne', pathField: 'soft_path' },
                        { key: 'conformity_declaration', label: 'Deklaracja zgodności', pathField: 'conformity_declaration_path' },
                        { key: 'handover_protocol', label: 'Protokół zdawczo-odbiorczy', pathField: 'handover_protocol' }
                      ].map(doc => {
                        const hasFile = !!formData[doc.pathField];
                        const isOverridden = !hasFile && !!formData.documentation_status?.[doc.key];
                        const isSatisfied = hasFile || isOverridden;

                        return (
                          <div
                            key={doc.key}
                            className={`flex items-center justify-between p-2.5 rounded-lg border transition-all ${
                              hasFile
                                ? 'bg-emerald-50/80 border-emerald-300 dark:bg-emerald-950/30 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                                : isOverridden
                                ? 'bg-purple-50/80 border-purple-300 dark:bg-purple-950/30 dark:border-purple-800 text-purple-900 dark:text-purple-200'
                                : 'bg-white dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 text-xs font-medium">
                              <div
                                className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                                  hasFile
                                    ? 'bg-emerald-600 text-white'
                                    : isOverridden
                                    ? 'bg-purple-600 text-white'
                                    : 'border border-neutral-300 dark:border-neutral-600 bg-neutral-100 dark:bg-neutral-800 text-transparent'
                                }`}
                              >
                                {isSatisfied && <Check size={12} strokeWidth={3} />}
                              </div>
                              <span>{doc.label}</span>
                            </div>

                            <div className="flex items-center gap-2">
                              {hasFile ? (
                                <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 font-semibold">
                                  Plik wgrany
                                </span>
                              ) : isOverridden ? (
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[10px] px-2 py-0.5 rounded bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 font-semibold flex items-center gap-1">
                                    <ShieldCheck size={11} /> Pominięto
                                  </span>
                                  {isAdmin && !isReadOnly && (
                                    <button
                                      type="button"
                                      onClick={() => handleToggleDoc(doc.key)}
                                      className="text-[10px] text-neutral-500 hover:text-red-600 underline"
                                    >
                                      Cofnij
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <>
                                  {isAdmin && !isReadOnly ? (
                                    <button
                                      type="button"
                                      onClick={() => handleToggleDoc(doc.key)}
                                      className="text-[10px] px-2 py-0.5 rounded bg-neutral-100 hover:bg-purple-100 text-neutral-600 hover:text-purple-700 dark:bg-neutral-700 dark:hover:bg-purple-900/40 dark:text-neutral-300 font-medium transition-colors"
                                    >
                                      Pomiń (Admin)
                                    </button>
                                  ) : (
                                    <span className="text-[10px] text-neutral-400 italic">
                                      Brak pliku
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Pakiet pobierania wszystkich plików (ZIP) */}
                  <div className="md:col-span-2 bg-neutral-50 dark:bg-neutral-900/70 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-primary-50 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400 border border-primary-200/70 dark:border-primary-800/60 flex items-center justify-center shrink-0">
                        <FolderArchive size={20} />
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                          Pełny pakiet plików produktu (ZIP)
                        </h4>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 leading-relaxed">
                          {totalFilesCount > 0 ? (
                            <>
                              Łącznie <span className="font-semibold text-neutral-800 dark:text-neutral-200">{formatFileCountPl(totalFilesCount)}</span> w {nonEmptyCategoriesCount} {nonEmptyCategoriesCount === 1 ? 'kategorii' : 'kategoriach'} — uporządkowane w podfolderach (Dokumentacja, Konfiguracje, Deklaracje, Protokoły, Zdjęcia, Screenshoty).
                            </>
                          ) : (
                            'Brak załączonych plików do pobrania dla tego produktu.'
                          )}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!product?.id || totalFilesCount === 0 || !!downloadingCategory}
                      onClick={() => handleDownloadFiles('all', 'wszystkie pliki')}
                      title={!product?.id ? 'Zapisz najpierw produkt, aby pobrać paczkę ZIP' : 'Pobierz wszystkie pliki produktu w uporządkowanym archiwum ZIP'}
                      className="px-4 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold transition-all shadow-sm flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                    >
                      {downloadingCategory === 'all' ? (
                        <>
                          <Loader size={15} className="animate-spin" />
                          <span>Pakowanie ZIP...</span>
                        </>
                      ) : (
                        <>
                          <Download size={15} />
                          <span>Pobierz wszystko (ZIP)</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="space-y-1">
                    <label className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Wersja Oprogramowania</label>
                    <input
                      type="text"
                      name="software_version"
                      value={formData.software_version}
                      onChange={handleChange}
                      disabled={isReadOnly}
                      placeholder="np. v2.1.4"
                      className="w-full px-4 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none disabled:opacity-60"
                    />
                  </div>
                  <div className="hidden md:block"></div>

                  {PRODUCT_FILE_FIELDS.map(field => {
                    const existingFiles = splitFilePaths(formData[field.id]);
                    const isUploadingThisField = uploadingField === field.id;
                    const isDownloadingThisField = downloadingCategory === field.id;

                    return (
                      <div
                        key={field.id}
                        onDragOver={(e) => {
                          if (!isReadOnly) e.preventDefault();
                        }}
                        onDrop={(e) => {
                          if (isReadOnly) return;
                          e.preventDefault();
                          if (e.dataTransfer?.files?.length > 0) {
                            handleFilesUploadList(e.dataTransfer.files, field.id);
                          }
                        }}
                        className={`space-y-2.5 bg-neutral-50 dark:bg-neutral-900/50 p-3.5 rounded-xl border transition-colors ${
                          isUploadingThisField
                            ? 'border-orange-400 dark:border-orange-500 ring-2 ring-orange-500/20'
                            : 'border-neutral-200 dark:border-neutral-700 hover:border-orange-300 dark:hover:border-orange-700/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <label className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
                            {field.label}
                          </label>
                          {existingFiles.length > 0 && (
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                {formatFileCountPl(existingFiles.length)}
                              </span>
                              {product?.id && (
                                <button
                                  type="button"
                                  disabled={!!downloadingCategory}
                                  onClick={() => handleDownloadFiles(field.id, field.label)}
                                  title={`Pobierz wszystkie pliki z kategorii: ${field.label}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary-50 hover:bg-primary-100 dark:bg-primary-900/30 dark:hover:bg-primary-900/50 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-800 transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                  {isDownloadingThisField ? (
                                    <Loader size={11} className="animate-spin" />
                                  ) : (
                                    <Download size={11} />
                                  )}
                                  <span>Pobierz ZIP</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {!isReadOnly && (
                          <div className="flex items-center gap-3">
                            <input
                              type="file"
                              multiple={field.isMulti}
                              disabled={!!uploadingField}
                              onChange={(e) => handleFileUpload(e, field.id)}
                              className="block w-full text-sm text-neutral-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100 dark:file:bg-primary-900/20 dark:file:text-primary-400 cursor-pointer disabled:opacity-50"
                            />
                          </div>
                        )}

                        {/* Pasek postępu wgrywania (styl Oprogramowanie) */}
                        {isUploadingThisField && (
                          <div className="p-3.5 bg-white dark:bg-neutral-900/90 rounded-xl border border-orange-200 dark:border-orange-900/50 shadow-xs space-y-2.5">
                            <div className="flex items-center justify-between text-xs">
                              <div className="flex items-center gap-2 truncate pr-2">
                                <Loader size={15} className="animate-spin text-orange-500 shrink-0" />
                                <span className="font-semibold text-neutral-800 dark:text-neutral-200 truncate">
                                  Wgrywanie: {uploadProgress.currentFile || 'Przygotowywanie...'} ({uploadProgress.currentFileIndex + 1}/{uploadProgress.totalFiles})
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-mono font-bold text-sm text-orange-600 dark:text-orange-400">
                                  {uploadProgress.percent}%
                                </span>
                                <button
                                  type="button"
                                  onClick={handleCancelUpload}
                                  className="px-2 py-0.5 text-[11px] font-semibold rounded bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 transition-colors"
                                >
                                  Przerwij
                                </button>
                              </div>
                            </div>

                            {/* Pomarańczowy pasek postępu */}
                            <div className="w-full bg-neutral-200 dark:bg-neutral-700 rounded-full h-2.5 overflow-hidden shadow-inner">
                              <div
                                className="h-2.5 rounded-full bg-orange-500 transition-all duration-300 relative"
                                style={{ width: `${uploadProgress.percent}%` }}
                              >
                                <div className="absolute inset-0 bg-white/20 animate-pulse" />
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                              <span>
                                Przesłano: {formatBytes(uploadProgress.loadedBytes)} / {formatBytes(uploadProgress.totalBytes)}
                              </span>
                              <div className="flex items-center gap-2.5">
                                {uploadProgress.speed > 0 && (
                                  <span className="text-orange-600 dark:text-orange-400 font-semibold">
                                    {formatBytes(uploadProgress.speed)}/s
                                  </span>
                                )}
                                {uploadProgress.eta > 0 && (
                                  <span>
                                    Pozostało: ~{formatSeconds(uploadProgress.eta)}
                                  </span>
                                )}
                              </div>
                            </div>

                            {uploadingFilesQueue.length > 1 && (
                              <div className="pt-1.5 border-t border-neutral-100 dark:border-neutral-800 space-y-1 max-h-32 overflow-y-auto">
                                {uploadingFilesQueue.map((qf, qIdx) => (
                                  <div key={qIdx} className="flex items-center justify-between text-[11px] gap-2 py-0.5">
                                    <span className="truncate text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                                      {qf.status === 'completed' ? (
                                        <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                                      ) : qf.status === 'uploading' ? (
                                        <Loader size={13} className="animate-spin text-orange-500 shrink-0" />
                                      ) : (
                                        <File size={13} className="text-neutral-400 shrink-0" />
                                      )}
                                      <span className="truncate">{qf.name}</span>
                                    </span>
                                    <span className="font-mono text-neutral-500 shrink-0">
                                      {qf.status === 'completed' ? 'Wgrano' : qf.status === 'uploading' ? `${qf.percent}%` : 'Oczekuje'}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {existingFiles.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {existingFiles.map((filePath, idx) => {
                              const isImage = filePath.match(/\.(jpeg|jpg|gif|png|webp)$/i);
                              const fileUrl = filePath.startsWith('http') ? filePath : `${API_BASE}${filePath}`;

                              if (isImage) {
                                return (
                                  <div key={`${filePath}-${idx}`} className="relative group w-20 h-20 rounded-lg overflow-hidden border border-neutral-300 dark:border-neutral-600 shadow-sm shrink-0">
                                    <img
                                      src={fileUrl}
                                      alt=""
                                      className="w-full h-full object-cover cursor-pointer hover:scale-110 transition-transform"
                                      onClick={(e) => { e.stopPropagation(); setFullscreenImage(fileUrl); }}
                                    />
                                    {!isReadOnly && (
                                      <button
                                        type="button"
                                        onClick={() => removeFile(field.id, filePath)}
                                        className="absolute top-1 right-1 bg-red-500/80 hover:bg-red-600 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                                      >
                                        <X size={14} />
                                      </button>
                                    )}
                                  </div>
                                );
                              }

                              return (
                                <div key={`${filePath}-${idx}`} className="text-xs text-neutral-500 flex items-center justify-between w-full bg-white dark:bg-neutral-800 p-2 rounded-lg border border-neutral-200 dark:border-neutral-700">
                                  <span className="truncate max-w-[240px] flex items-center gap-1.5" title={filePath}>
                                    <File size={14} className="text-primary-500 shrink-0" />
                                    <a href={fileUrl} target="_blank" rel="noreferrer" className="text-primary-600 dark:text-primary-400 hover:underline font-medium truncate">
                                      {filePath.split('/').pop()}
                                    </a>
                                  </span>
                                  {!isReadOnly && (
                                    <button
                                      type="button"
                                      onClick={() => removeFile(field.id, filePath)}
                                      className="text-red-500 hover:text-red-600 hover:underline ml-2 shrink-0 font-medium"
                                    >
                                      Usuń
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}

                </div>
              </div>

              {/* ZAKŁADKA USTERKI & SERWIS */}
              {product?.id && (
                <div className={activeTab === 'service' ? 'block space-y-6 pt-2' : 'hidden'}>
                  {/* Service status health banner */}
                  <div className={`p-4 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${
                    formData.status === 'Serwis' || activeIssuesCount > 0
                      ? 'bg-amber-50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/60'
                      : 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/60'
                  }`}>
                    <div className="flex items-start gap-3">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        formData.status === 'Serwis' || activeIssuesCount > 0
                          ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400'
                          : 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400'
                      }`}>
                        {formData.status === 'Serwis' || activeIssuesCount > 0 ? (
                          <Wrench size={20} />
                        ) : (
                          <CheckCircle2 size={20} />
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-bold text-neutral-900 dark:text-white">
                            {formData.status === 'Serwis' || activeIssuesCount > 0
                              ? 'Urządzenie w trybie serwisowym'
                              : 'Urządzenie sprawne / brak aktywnych usterek'}
                          </h4>
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                            formData.status === 'Serwis' || activeIssuesCount > 0
                              ? 'bg-amber-200/80 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200'
                              : 'bg-emerald-200/80 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200'
                          }`}>
                            Status: {formData.status || 'Zainstalowane'}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                          {formData.status === 'Serwis' || activeIssuesCount > 0
                            ? `To urządzenie posiada ${activeIssuesCount} ${activeIssuesCount === 1 ? 'otwarte zgłoszenie serwisowe' : 'otwartych zgłoszeń serwisowych'}. Zakończenie zgłoszeń automatycznie przestawi status urządzenia na "Zainstalowane".`
                            : 'Zgłoszenie nowej usterki dla tego urządzenia automatycznie zmieni jego status na "Serwis".'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedServiceIssueId(null);
                        setServiceIssueModalMode('edit');
                        setServiceIssueModalOpen(true);
                      }}
                      className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Plus size={15} />
                      Zgłoś Usterkę dla tego urządzenia
                    </button>
                  </div>

                  {/* Issues List */}
                  <div className="bg-neutral-50 dark:bg-neutral-900/60 rounded-xl border border-neutral-200 dark:border-neutral-700/80 overflow-hidden">
                    <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-700/80 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider">
                          Historia Zgłoszeń i Serwisów
                        </span>
                        <span className="text-xs font-medium text-neutral-500">
                          ({productIssues.length})
                        </span>
                      </div>
                      {loadingIssues && (
                        <div className="flex items-center gap-2 text-xs text-neutral-500">
                          <div className="w-3.5 h-3.5 border-2 border-primary-500 border-t-transparent rounded-full animate-spin"></div>
                          <span>Odświeżanie...</span>
                        </div>
                      )}
                    </div>

                    {loadingIssues && productIssues.length === 0 ? (
                      <div className="py-12 text-center text-xs text-neutral-500">
                        Pobieranie historii serwisowej...
                      </div>
                    ) : productIssues.length === 0 ? (
                      <div className="py-12 px-4 text-center">
                        <div className="w-12 h-12 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-400 mx-auto flex items-center justify-center mb-3">
                          <Wrench size={24} />
                        </div>
                        <h5 className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 mb-1">
                          Brak zgłoszeń serwisowych
                        </h5>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-sm mx-auto mb-4">
                          Dla tego urządzenia nie zarejestrowano jeszcze żadnych usterek ani prac serwisowych.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedServiceIssueId(null);
                            setServiceIssueModalMode('edit');
                            setServiceIssueModalOpen(true);
                          }}
                          className="px-4 py-2 bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus size={14} />
                          Zarejestruj pierwsze zgłoszenie
                        </button>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-neutral-200 dark:border-neutral-700/80 bg-neutral-100/60 dark:bg-neutral-800/50 text-neutral-500 dark:text-neutral-400 font-semibold uppercase tracking-wider text-[11px]">
                              <th className="py-2.5 px-4">Nr zgłoszenia</th>
                              <th className="py-2.5 px-3">Status</th>
                              <th className="py-2.5 px-3">Priorytet</th>
                              <th className="py-2.5 px-3">Data zgłoszenia</th>
                              <th className="py-2.5 px-3">Opis usterki</th>
                              <th className="py-2.5 px-3">Zgłaszający / Serwisant</th>
                              <th className="py-2.5 px-4 text-right">Akcje</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-200/60 dark:divide-neutral-700/60 text-neutral-700 dark:text-neutral-300">
                            {productIssues.map(issue => {
                              const isOpenIssue = issue.status !== 'Zakończone' && issue.status !== 'Zamknięte';
                              const statusStyles = {
                                'Nowe zgłoszenie': 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800',
                                'Przyjęte': 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-300 dark:border-indigo-800',
                                'Oczekuje na części': 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800',
                                'W trakcie naprawy': 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-900/30 dark:text-orange-300 dark:border-orange-800',
                                'Zakończone': 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800',
                                'Zamknięte': 'bg-neutral-100 text-neutral-700 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700'
                              }[issue.status] || 'bg-neutral-100 text-neutral-600 border-neutral-200';

                              const priorityStyles = {
                                'Krytyczny': 'bg-red-50 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800 font-bold',
                                'Wysoki': 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-800',
                                'Normalny': 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700',
                                'Niski': 'bg-neutral-50 text-neutral-500 border-neutral-200 dark:bg-neutral-800/60 dark:text-neutral-400 dark:border-neutral-700'
                              }[issue.priority] || 'bg-neutral-50 text-neutral-600 border-neutral-200';

                              return (
                                <tr 
                                  key={issue.id} 
                                  className={`hover:bg-neutral-100/60 dark:hover:bg-neutral-800/40 transition-colors ${
                                    isOpenIssue ? 'bg-amber-50/20 dark:bg-amber-950/5' : ''
                                  }`}
                                >
                                  <td className="py-2.5 px-4 font-mono font-bold text-neutral-900 dark:text-white">
                                    {issue.issue_number || `#${issue.id}`}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusStyles}`}>
                                      {issue.status}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${priorityStyles}`}>
                                      {issue.priority || 'Normalny'}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-neutral-500 whitespace-nowrap">
                                    {issue.reported_at ? new Date(issue.reported_at).toLocaleDateString('pl-PL') : '---'}
                                  </td>
                                  <td className="py-2.5 px-3 max-w-xs truncate" title={issue.description}>
                                    {issue.description || <span className="italic text-neutral-400">Brak opisu</span>}
                                  </td>
                                  <td className="py-2.5 px-3 whitespace-nowrap">
                                    <div className="font-medium text-neutral-800 dark:text-neutral-200">
                                      {issue.reported_by || '---'}
                                    </div>
                                    {issue.assigned_to && (
                                      <div className="text-[10px] text-neutral-400">
                                        Serwisant: {issue.assigned_to}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-4 text-right">
                                    <div className="flex items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedServiceIssueId(issue.id);
                                          setServiceIssueModalMode('view');
                                          setServiceIssueModalOpen(true);
                                        }}
                                        title="Podgląd zgłoszenia"
                                        className="p-1.5 rounded-lg hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300 transition-colors cursor-pointer"
                                      >
                                        <Eye size={15} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedServiceIssueId(issue.id);
                                          setServiceIssueModalMode('edit');
                                          setServiceIssueModalOpen(true);
                                        }}
                                        title="Edycja zgłoszenia"
                                        className="p-1.5 rounded-lg hover:bg-neutral-200 dark:hover:bg-neutral-700 text-primary-600 dark:text-primary-400 transition-colors cursor-pointer"
                                      >
                                        <Edit2 size={15} />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </form>
          </div>

          <div className="p-4 sm:p-6 border-t border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/80 flex justify-end gap-3 rounded-b-2xl relative z-20">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2.5 rounded-lg font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors"
            >
              {isReadOnly ? 'Zamknij' : 'Anuluj'}
            </button>
            {!isReadOnly && (
              <button
                type="submit"
                form="product-form"
                disabled={loading}
                className="px-6 py-2.5 rounded-lg font-medium bg-primary-600 hover:bg-primary-700 text-white transition-colors disabled:opacity-50 flex items-center gap-2 shadow-sm"
              >
                <Save size={18} />
                {loading ? 'Zapisywanie...' : 'Zapisz Produkt'}
              </button>
            )}
          </div>
        </motion.div>
        </motion.div>
        )}
      </AnimatePresence>
      
      {/* Lightbox dla obrazków */}
      <AnimatePresence>
        {fullscreenImage && (
          <motion.div onClick={(e) => e.stopPropagation()}
            key="product-lightbox-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setFullscreenImage(null)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4 cursor-pointer"
          >
            <button 
              onClick={() => setFullscreenImage(null)}
              className="absolute top-4 right-4 text-white hover:text-neutral-300 p-2"
            >
              <X size={32} />
            </button>
            <img 
              src={fullscreenImage} 
              alt="Fullscreen" 
              className="max-w-full max-h-full object-contain cursor-default"
              onClick={(e) => e.stopPropagation()} 
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal do tworzenia nowych komponentów w bazie z poziomu Produktu */}
      <ComponentModal
        isOpen={isComponentModalOpen}
        onClose={() => setIsComponentModalOpen(false)}
        componentData={null}
        onSuccess={() => {
          fetchCatalogComponents();
          setIsComponentModalOpen(false);
        }}
      />

      {/* Modal Zgłoszenia Usterki powiązany z produktem */}
      {serviceIssueModalOpen && (
        <IssueModal
          isOpen={serviceIssueModalOpen}
          onClose={() => {
            setServiceIssueModalOpen(false);
            setSelectedServiceIssueId(null);
          }}
          issueId={selectedServiceIssueId}
          defaultProductId={product?.id}
          initialMode={serviceIssueModalMode}
          onSuccess={async () => {
            await fetchProductIssues();
            try {
              const pRes = await api.get(`/products/${product.id}`);
              if (pRes.data) {
                setFormData(prev => ({ ...prev, status: pRes.data.status }));
              }
            } catch (e) {}
            onSuccess?.();
          }}
        />
      )}
    </>
  );
};

export default ProductModal;
