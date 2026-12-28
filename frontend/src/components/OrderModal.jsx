import React, { useState, useEffect, useRef } from 'react';

import useAuthStore from '../store/authStore';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Upload, File, Search, Plus, Trash2, Printer, Eye, FileText, AlertCircle, MapPin, CheckCircle2, ShieldCheck, Check, Mail, Copy } from 'lucide-react';
import OrderInquiriesTab from './inquiries/OrderInquiriesTab';
import api from '../api/axios';
import toast from 'react-hot-toast';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import ProtocolPreviewModal from './ProtocolPreviewModal';
import DeclarationPreviewModal from './DeclarationPreviewModal';
import ProductModal from './ProductModal';
import GlobalDeleteConfirmationModal from './GlobalDeleteConfirmationModal';
import { confirmSingleFileReplace } from './SingleFileReplaceModal';

// Naprawa braku ikonek Leaflet
const customIcon = new L.Icon({
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

// Komponent do wybierania punktu na mapie
const MapPicker = ({ position, setPosition, isReadOnly }) => {
  useMapEvents({
    click(e) {
      if (!isReadOnly) {
        setPosition([e.latlng.lat, e.latlng.lng]);
      }
    },
  });
  return position ? <Marker position={position} icon={customIcon} /> : null;
};

const OrderModal = ({ isOpen, onClose, order, onSuccess, readOnly }) => {
  const { user } = useAuthStore();
  const isAdmin = !!user?.is_admin;

  const [formData, setFormData] = useState({
    name: '',
    order_number: '',
    commission_number: '',
    configuration: '',
    signal_box_abbreviation: '',
    reception_date: '',
    warranty_period: '',
    warranty_date: '',
    order_date: '',
    invoice_number: '',
    notes: '',
    railway_line_number: '',
    kilometer: '',
    document_url: '',
    handover_protocol_url: '',
    type_declaration_url: '',
    client_id: '',
    recipient_id: '',
    location_url: '',
    status: 'Otwarty',
    products: [],
    city: '',
    address: '',
    coordinate_x: '',
    coordinate_y: '',
    documentation_status: {
      order_document: false,
      handover_protocol: false,
      type_declaration: false
    }
  });

  const [mapPosition, setMapPosition] = useState(null);
  const [clients, setClients] = useState([]);
  const [availableProducts, setAvailableProducts] = useState([]);
  const [selectedProductsList, setSelectedProductsList] = useState([]);
  const [showProtocolPreview, setShowProtocolPreview] = useState(false);
  const [showDeclarationPreview, setShowDeclarationPreview] = useState(false);
  const [declarationInitialProduct, setDeclarationInitialProduct] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  
  const [productSearchTerm, setProductSearchTerm] = useState('');
  const [sendingCompletionMail, setSendingCompletionMail] = useState(false);

  const handleResendCompletionEmail = async () => {
    if (!order?.id) return;
    setSendingCompletionMail(true);
    try {
      const res = await api.post(`/orders/${order.id}/send-completion-email`);
      const report = res.data?.report || [];
      const missing = report.filter(r => r.url && !r.attached);
      toast.success(res.data?.message || 'Wysłano e-mail');
      if (missing.length > 0) {
        toast.error(`Nie załączono: ${missing.map(m => `${m.key} (${m.reason})`).join(', ')}`, { duration: 10000 });
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd wysyłki e-maila');
    } finally {
      setSendingCompletionMail(false);
    }
  };
  const [activeTab, setActiveTab] = useState('general');
  const [viewProduct, setViewProduct] = useState(null);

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

  const getFileName = (url) => {
    if (!url) return '';
    try {
      const parts = url.split('/');
      const filename = decodeURIComponent(parts[parts.length - 1]);
      return filename;
    } catch {
      return 'Dokument';
    }
  };

  const removeFile = (fieldName, filePathToRemove) => {
    setFormData(prev => {
      const remaining = splitFilePaths(prev[fieldName]).filter(p => p !== filePathToRemove);
      const updatedDoc = { ...(prev.documentation_status || {}) };
      if (remaining.length === 0) {
        if (fieldName === 'document_url') updatedDoc.order_document = false;
        if (fieldName === 'handover_protocol_url') updatedDoc.handover_protocol = false;
        if (fieldName === 'type_declaration_url') updatedDoc.type_declaration = false;
      }
      return {
        ...prev,
        [fieldName]: remaining.join(','),
        documentation_status: updatedDoc
      };
    });
  };

  useEffect(() => {
    const fetchDependencies = async () => {
      try {
        const [clientsRes, productsRes] = await Promise.all([
          api.get('/clients'),
          api.get('/products')
        ]);
        setClients(clientsRes.data);
        setAvailableProducts(productsRes.data);
      } catch (error) {
        toast.error('Błąd pobierania danych powiązanych (klienci/produkty)');
      }
    };

    if (isOpen) {
      fetchDependencies();
    }
  }, [isOpen]);

  const formatDate = (dateStr) => {
    return dateStr && dateStr !== '0000-00-00' ? dateStr : '';
  };

  useEffect(() => {
    if (order) {
      let calculatedWarrantyPeriod = order.warranty_period ? String(order.warranty_period) : '';
      const recDate = formatDate(order.reception_date);
      const warDate = formatDate(order.warranty_date);

      if (!calculatedWarrantyPeriod && recDate && warDate) {
        const d1 = new Date(recDate);
        const d2 = new Date(warDate);
        if (!isNaN(d1.getTime()) && !isNaN(d2.getTime())) {
          const months = Math.round((d2.getFullYear() - d1.getFullYear()) * 12 + (d2.getMonth() - d1.getMonth()));
          if (months > 0) {
            calculatedWarrantyPeriod = String(months);
          }
        }
      }

      setFormData({
        name: order.name || '',
        order_number: order.order_number || '',
        commission_number: order.commission_number || '',
        configuration: order.configuration || '',
        signal_box_abbreviation: order.signal_box_abbreviation || '',
        reception_date: recDate,
        warranty_period: calculatedWarrantyPeriod,
        warranty_date: warDate,
        order_date: formatDate(order.order_date),
        invoice_number: order.invoice_number || '',
        notes: order.notes || '',
        railway_line_number: order.railway_line_number || '',
        kilometer: order.kilometer || '',
        document_url: order.document_url || '',
        handover_protocol_url: order.handover_protocol_url || '',
        type_declaration_url: order.type_declaration_url || '',
        client_id: order.client_id || '',
        recipient_id: order.recipient_id || '',
        location_url: order.location_url || '',
        status: order.status || 'Otwarty',
        products: order.products ? order.products.map(p => p.id) : [],
        city: order.city || '',
        address: order.address || '',
        coordinate_x: order.coordinate_x || '',
        coordinate_y: order.coordinate_y || '',
        documentation_status: order.documentation_status || {
          order_document: !!order.document_url,
          handover_protocol: !!order.handover_protocol_url,
          type_declaration: !!order.type_declaration_url
        }
      });
      if (order.coordinate_x && order.coordinate_y) {
        setMapPosition([parseFloat(order.coordinate_x), parseFloat(order.coordinate_y)]);
      } else {
        setMapPosition(null);
      }
    } else {
      setFormData({
        name: '',
        order_number: '',
        commission_number: '',
        configuration: '',
        signal_box_abbreviation: '',
        reception_date: '',
        warranty_period: '',
        warranty_date: '',
        order_date: '',
        invoice_number: '',
        notes: '',
        railway_line_number: '',
        kilometer: '',
        document_url: '',
        handover_protocol_url: '',
        type_declaration_url: '',
        client_id: '',
        recipient_id: '',
        location_url: '',
        status: 'Otwarty',
        products: [],
        documentation_status: {
          order_document: false,
          handover_protocol: false,
          type_declaration: false
        }
      });
    }
  }, [order, isOpen]);

  const handleToggleDoc = (key) => {
    if (!isAdmin || readOnly) return;
    setFormData(prev => ({
      ...prev,
      documentation_status: {
        ...(prev.documentation_status || {}),
        [key]: !prev.documentation_status?.[key]
      }
    }));
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => {
      const next = { ...prev, [name]: value };
      if (name === 'warranty_period' && value && prev.reception_date) {
        const date = new Date(prev.reception_date);
        date.setMonth(date.getMonth() + parseInt(value));
        if (!isNaN(date.getTime())) {
          next.warranty_date = date.toISOString().split('T')[0];
        }
      } else if (name === 'reception_date' && value && prev.warranty_period) {
        const date = new Date(value);
        date.setMonth(date.getMonth() + parseInt(prev.warranty_period));
        if (!isNaN(date.getTime())) {
          next.warranty_date = date.toISOString().split('T')[0];
        }
      }
      return next;
    });
  };

  const handleFileUpload = async (e, fieldName) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const orderKey = (formData.order_number || formData.name || order?.order_number || order?.name || '').trim();
    const uploadEndpoint = orderKey
      ? `/upload?targetType=order&orderNumber=${encodeURIComponent(orderKey)}&fieldName=${encodeURIComponent(fieldName)}`
      : '/upload';

    setUploading(true);
    const uploadedPaths = [];
    let failedCount = 0;

    try {
      for (const file of files) {
        const fileData = new FormData();
        fileData.append('file', file);
        try {
          const response = await api.post(uploadEndpoint, fileData, {
            headers: { 'Content-Type': 'multipart/form-data' }
          });
          if (response.data?.filePath) {
            uploadedPaths.push(response.data.filePath);
          }
        } catch (err) {
          failedCount += 1;
        }
      }

      if (uploadedPaths.length > 0) {
        setFormData(prev => {
          const updatedDoc = { ...(prev.documentation_status || {}) };
          if (fieldName === 'document_url') updatedDoc.order_document = true;
          if (fieldName === 'handover_protocol_url') updatedDoc.handover_protocol = true;
          if (fieldName === 'type_declaration_url') updatedDoc.type_declaration = true;

          const existing = splitFilePaths(prev[fieldName]);
          const merged = [...existing];
          for (const p of uploadedPaths) {
            if (!merged.includes(p)) merged.push(p);
          }

          const nextStatus = fieldName === 'handover_protocol_url' ? 'Zakończony' : prev.status;

          return {
            ...prev,
            [fieldName]: merged.join(','),
            documentation_status: updatedDoc,
            status: nextStatus
          };
        });

        if (fieldName === 'handover_protocol_url') {
          toast.success(
            uploadedPaths.length === 1
              ? 'Wgrano protokół przekazania – status zamówienia zmieniono na "Zakończony"'
              : `Wgrano ${formatFileCountPl(uploadedPaths.length)} protokołu przekazania – status zamówienia zmieniono na "Zakończony"`
          );
        } else {
          toast.success(
            uploadedPaths.length === 1
              ? 'Plik przesłany pomyślnie'
              : `Przesłano pomyślnie ${formatFileCountPl(uploadedPaths.length)}`
          );
        }
      }

      if (failedCount > 0) {
        toast.error(
          failedCount === 1
            ? 'Nie udało się przesłać 1 pliku'
            : `Nie udało się przesłać ${failedCount} plików`
        );
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const payload = {
        ...formData,
        client_id: formData.client_id ? parseInt(formData.client_id) : null,
        recipient_id: formData.recipient_id ? parseInt(formData.recipient_id) : null,
        reception_date: formData.reception_date || null,
        warranty_date: formData.warranty_date || null,
        order_date: formData.order_date || null,
        kilometer: formData.kilometer !== '' && formData.kilometer !== undefined ? formData.kilometer : null,
        warranty_period: formData.warranty_period ? parseInt(formData.warranty_period) : null,
        coordinate_x: mapPosition ? mapPosition[0] : null,
        coordinate_y: mapPosition ? mapPosition[1] : null
      };

      if (order) {
        await api.put(`/orders/${order.id}`, payload);
        toast.success('Zamówienie zaktualizowane pomyślnie!');
      } else {
        await api.post('/orders', payload);
        toast.success('Zamówienie dodane pomyślnie!');
      }
      onSuccess();
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Wystąpił błąd podczas zapisywania');
    } finally {
      setLoading(false);
    }
  };

  const addProduct = (productId) => {
    if (!formData.products.includes(productId)) {
      setFormData(prev => ({ ...prev, products: [...prev.products, productId] }));
    }
  };

  const handleDeclarationUpload = async (e, productId) => {
    const file = e.target.files[0];
    if (!file) return;

    const targetProd = availableProducts.find(p => p.id === productId);
    if (targetProd?.conformity_declaration_path) {
      const confirmed = await confirmSingleFileReplace({
        existingFile: targetProd.conformity_declaration_path,
        newFile: file,
        fieldLabel: `Deklaracja zgodności (${targetProd.name})`,
        extraFilesCount: e.target.files.length > 1 ? e.target.files.length - 1 : 0
      });
      if (!confirmed) {
        e.target.value = '';
        return;
      }
    }

    const fileData = new FormData();
    fileData.append('file', file);

    try {
      const response = await api.post('/upload', fileData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      const newUrl = response.data.filePath;

      await api.put(`/products/${productId}`, { conformity_declaration_path: newUrl });
      
      setAvailableProducts(prev => prev.map(p => p.id === productId ? { ...p, conformity_declaration_path: newUrl } : p));
      toast.success("Deklaracja zaktualizowana!");
    } catch (error) {
      toast.error("Błąd przesyłania pliku");
      console.error(error);
    } finally {
      e.target.value = '';
    }
  };

  const removeProduct = () => {
    if (showDeleteModal === null) return;
    setFormData(prev => ({ ...prev, products: prev.products.filter(id => id !== showDeleteModal) }));
    setShowDeleteModal(null);
  };

  const handleOpenProtocolPreview = () => {
    setShowProtocolPreview(true);
  };

  const handleOpenDeclarationPreview = (product = null) => {
    setDeclarationInitialProduct(product);
    setShowDeclarationPreview(true);
  };

  const filteredProducts = availableProducts.filter(p => 
    !formData.products.includes(p.id) && 
    (p.name.toLowerCase().includes(productSearchTerm.toLowerCase()) || 
    (p.serial_number && p.serial_number.toLowerCase().includes(productSearchTerm.toLowerCase())))
  );

  useEffect(() => {
    setSelectedProductsList(availableProducts.filter(p => formData.products.includes(p.id)));
  }, [formData.products, availableProducts]);

  const selectedClient = clients.find(c => c.id === parseInt(formData.client_id)) || order?.client;
  const selectedRecipient = clients.find(c => c.id === parseInt(formData.recipient_id)) || order?.recipient;
  const isClientSameAsRecipient = Boolean(formData.client_id) && String(formData.client_id) === String(formData.recipient_id);

  const handleCopyClientToRecipient = () => {
    if (readOnly || !formData.client_id) return;
    setFormData(prev => ({ ...prev, recipient_id: String(prev.client_id) }));
  };
  const resolvedOrderProducts = selectedProductsList.length > 0
    ? selectedProductsList
    : (Array.isArray(order?.products) ? order.products.filter(p => formData.products.includes(p.id)) : []);

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div 
            key="order-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" 
            onClick={(e) => { if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) onClose(); }}
          >
            <motion.div onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white dark:bg-neutral-800 rounded-2xl shadow-xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh]"
            >
          <div className="flex items-center justify-between p-6 border-b border-neutral-200 dark:border-neutral-700">
            <h2 className="text-xl font-bold text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
              {readOnly ? 'Szczegóły Zamówienia' : (order ? 'Edytuj Zamówienie' : 'Dodaj Nowe Zamówienie')}
            </h2>
            <div className="flex items-center gap-2 flex-wrap justify-end">
              {order && (
                <>
                  <button
                    type="button"
                    onClick={() => handleOpenDeclarationPreview(null)}
                    className="flex items-center gap-2 px-3 py-1.5 text-sm font-medium bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-900/50 rounded-lg transition-colors cursor-pointer"
                    title="Generuj Deklarację Zgodności"
                  >
                    <ShieldCheck size={16} />
                    Generuj Deklarację
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenProtocolPreview}
                    className="flex items-center gap-2 px-3 py-1.5 text-sm font-medium bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-300 dark:hover:bg-indigo-900/50 rounded-lg transition-colors cursor-pointer"
                    title="Generuj Protokół Przekazania"
                  >
                    <Printer size={16} />
                    Generuj Protokół
                  </button>
                </>
              )}
              <button
                onClick={onClose}
                className="p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          <div className="px-6 py-3 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-[#1e2024] flex gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('general')}
              className={`px-4 py-2 rounded font-medium text-sm transition-all ${
                activeTab === 'general'
                  ? 'bg-orange-500 text-white shadow'
                  : 'bg-white dark:bg-[#15171a] text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800'
              }`}
            >
              Informacje ogólne
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('products')}
              className={`px-4 py-2 rounded font-medium text-sm transition-all ${
                activeTab === 'products'
                  ? 'bg-orange-500 text-white shadow'
                  : 'bg-white dark:bg-[#15171a] text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800'
              }`}
            >
              Produkty ({selectedProductsList.length})
            </button>
            {order?.id && Number(user?.id) === 1 && (
              <button
                type="button"
                onClick={() => setActiveTab('inquiries')}
                className={`px-4 py-2 rounded font-medium text-sm transition-all flex items-center gap-1.5 ${
                  activeTab === 'inquiries'
                    ? 'bg-orange-500 text-white shadow'
                    : 'bg-white dark:bg-[#15171a] text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800'
                }`}
              >
                <Mail size={14} /> Korespondencja i oferty
              </button>
            )}
            <button
              type="button"
              className={`px-4 py-2 rounded font-medium text-sm transition-all bg-white dark:bg-[#15171a] text-neutral-400 border border-neutral-200 dark:border-neutral-700 opacity-50 cursor-not-allowed`}
              title="Wkrótce dostępne"
            >
              Komponenty
            </button>
          </div>

          <div className="p-6 overflow-y-auto">
            <form id="order-form" onSubmit={handleSubmit} className="space-y-6">
              
              {activeTab === 'general' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Status zamówienia</label>
                  <select disabled={readOnly} name="status" value={formData.status} onChange={handleChange} className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800 font-medium">
                    <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="Otwarty">Otwarty</option>
                    <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="Potwierdzony">Potwierdzony</option>
                    <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="W trakcie realizacji">W trakcie realizacji</option>
                    <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="Wyprodukowany">Wyprodukowany</option>
                    <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="Wysłano">Wysłano</option>
                    <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="Dostarczone">Dostarczone</option>
                    <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="Anulowany">Anulowany</option>
                    <option className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 py-1" value="Zakończony">Zakończony</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Nazwa zamówienia *</label>
                  <input disabled={readOnly} type="text" name="name" required value={formData.name} onChange={handleChange} className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800" />
                </div>
                
                <div className="space-y-1">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Numer zamówienia *</label>
                  <input disabled={readOnly} type="text" name="order_number" required value={formData.order_number} onChange={handleChange} className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800" />
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Numer zlecenia</label>
                  <input disabled={readOnly} type="text" name="commission_number" value={formData.commission_number} onChange={handleChange} className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800" />
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Skrót nastawni</label>
                  <input disabled={readOnly} type="text" name="signal_box_abbreviation" value={formData.signal_box_abbreviation} onChange={handleChange} className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800" />
                </div>

                <div className="space-y-1 md:col-span-2">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Konfiguracja</label>
                  <input disabled={readOnly} type="text" name="configuration" value={formData.configuration} onChange={handleChange} className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800" />
                </div>

                {/* Sekcja Klienta */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between min-h-[24px]">
                    <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Klient</label>
                  </div>
                  <select disabled={readOnly} name="client_id" value={formData.client_id} onChange={handleChange} className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800">
                    <option value="">Wybierz klienta</option>
                    {clients.map((c, index) => (
                      <option key={`client-opt-${c.id}-${index}`} value={c.id}>{c.name} {c.company_name ? `(${c.company_name})` : ''}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 min-h-[24px]">
                    <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Odbiorca</label>
                    {!readOnly && (
                      <button
                        type="button"
                        disabled={!formData.client_id}
                        onClick={handleCopyClientToRecipient}
                        title={
                          !formData.client_id
                            ? 'Najpierw wybierz klienta'
                            : 'Powiel klienta jako odbiorcę'
                        }
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-md border transition-colors ${
                          isClientSameAsRecipient
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                            : 'bg-neutral-50 text-neutral-600 border-neutral-200 hover:bg-primary-50 hover:text-primary-700 hover:border-primary-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-600 dark:hover:bg-primary-950/40 dark:hover:text-primary-300 dark:hover:border-primary-700'
                        } disabled:opacity-45 disabled:cursor-not-allowed`}
                      >
                        {isClientSameAsRecipient ? <Check size={12} /> : <Copy size={12} />}
                        {isClientSameAsRecipient ? 'Klient jest odbiorcą' : 'Powiel z klienta'}
                      </button>
                    )}
                  </div>
                  <select disabled={readOnly} name="recipient_id" value={formData.recipient_id} onChange={handleChange} className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800">
                    <option value="">Wybierz odbiorcę</option>
                    {clients.map((c, index) => (
                      <option key={`recipient-opt-${c.id}-${index}`} value={c.id}>{c.name} {c.company_name ? `(${c.company_name})` : ''}</option>
                    ))}
                  </select>
                </div>

                {/* Daty i Gwarancja */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Data zamówienia</label>
                  <input disabled={readOnly} type="date" name="order_date" value={formData.order_date} onChange={handleChange} className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800" />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Data odbioru</label>
                  <input disabled={readOnly} type="date" name="reception_date" value={formData.reception_date} onChange={handleChange} className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800" />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Okres gwarancji (lata)</label>
                  <select disabled={readOnly} name="warranty_period" value={formData.warranty_period} onChange={handleChange} className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800">
                    <option value="">-- wybierz --</option>
                    <option value="12">1 rok (12 mies.)</option>
                    <option value="24">2 lata (24 mies.)</option>
                    <option value="36">3 lata (36 mies.)</option>
                    <option value="48">4 lata (48 mies.)</option>
                    <option value="60">5 lat (60 mies.)</option>
                    {formData.warranty_period && !['12', '24', '36', '48', '60'].includes(String(formData.warranty_period)) && (
                      <option value={formData.warranty_period}>{formData.warranty_period} mies.</option>
                    )}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Data gwarancji</label>
                  <input disabled={readOnly} type="date" name="warranty_date" value={formData.warranty_date} onChange={handleChange} className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800" />
                </div>

                {/* Lokalizacja */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Miasto / Miejscowość</label>
                  <input disabled={readOnly} type="text" name="city" value={formData.city} onChange={handleChange} placeholder="np. Katowice" className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800" />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Adres / Obiekt</label>
                  <input disabled={readOnly} type="text" name="address" value={formData.address} onChange={handleChange} placeholder="np. ul. Kolejowa 12" className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800" />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Numer linii kolejowej</label>
                  <input disabled={readOnly} type="text" name="railway_line_number" value={formData.railway_line_number} onChange={handleChange} className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800" />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Kilometr (np. 45.20)</label>
                  <input disabled={readOnly} type="text" name="kilometer" value={formData.kilometer} onChange={handleChange} className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800" />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                    <MapPin size={16} /> Lokalizacja na mapie
                  </label>
                  <p className="text-xs text-neutral-500 mb-2">
                    {readOnly 
                      ? "Lokalizacja zapisana dla tego zamówienia."
                      : "Kliknij na mapie, aby zaznaczyć lokalizację dla całego zamówienia."}
                  </p>
                  <div className="h-64 rounded-lg overflow-hidden border border-neutral-300 dark:border-neutral-600 relative z-10">
                    <MapContainer 
                      center={mapPosition || [52.2297, 21.0122]} // Domyślnie Warszawa
                      zoom={mapPosition ? 13 : 6} 
                      style={{ height: '100%', width: '100%' }}
                      scrollWheelZoom={true}
                    >
                      <TileLayer
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                        attribution='&copy; OpenStreetMap contributors'
                      />
                      <TileLayer url="https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png" />
                      <MapPicker position={mapPosition} setPosition={setMapPosition} isReadOnly={readOnly} />
                    </MapContainer>
                  </div>
                  {mapPosition && (
                    <div className="text-xs text-neutral-500 dark:text-neutral-400">
                      Współrzędne: {mapPosition[0].toFixed(6)}, {mapPosition[1].toFixed(6)}
                      {!readOnly && (
                        <button 
                          type="button" 
                          onClick={() => setMapPosition(null)}
                          className="ml-3 text-red-500 hover:underline"
                        >
                          Wyczyść
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Faktura i Dokumenty */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Numer faktury</label>
                  <input disabled={readOnly} type="text" name="invoice_number" value={formData.invoice_number} onChange={handleChange} className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800" />
                </div>
                
                {/* Status Skompletowania Dokumentacji Zamówienia */}
                <div className="md:col-span-2 bg-gradient-to-r from-neutral-50 to-indigo-50/30 dark:from-neutral-800/60 dark:to-indigo-950/20 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700/80 shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                    <div>
                      <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                        <CheckCircle2 size={16} className="text-emerald-500" />
                        Skompletowanie dokumentacji zamówienia
                      </h4>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                        Status jest wyliczany automatycznie na podstawie załączonych plików. {isAdmin && 'Jako administrator możesz pominąć brak pliku.'}
                      </p>
                    </div>
                    <div className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300">
                      {[
                        { key: 'order_document', urlField: 'document_url' },
                        { key: 'handover_protocol', urlField: 'handover_protocol_url' },
                        { key: 'type_declaration', urlField: 'type_declaration_url' }
                      ].filter(d => splitFilePaths(formData[d.urlField]).length > 0 || !!formData.documentation_status?.[d.key]).length} / 3 ukończone
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {[
                      { key: 'order_document', label: 'Dokument zamówienia', urlField: 'document_url' },
                      { key: 'handover_protocol', label: 'Protokół przekazania', urlField: 'handover_protocol_url' },
                      { key: 'type_declaration', label: 'Deklaracja typu', urlField: 'type_declaration_url' }
                    ].map(doc => {
                      const fileCount = splitFilePaths(formData[doc.urlField]).length;
                      const hasFile = fileCount > 0;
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
                                {fileCount > 1 ? `Wgrano (${fileCount})` : 'Wgrany'}
                              </span>
                            ) : isOverridden ? (
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] px-2 py-0.5 rounded bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 font-semibold flex items-center gap-1">
                                  <ShieldCheck size={11} /> Pominięto
                                </span>
                                {isAdmin && !readOnly && (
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
                                {isAdmin && !readOnly ? (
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

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Dokument zamówienia (PDF, DOC)</label>
                    {splitFilePaths(formData.document_url).length > 0 && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
                        {formatFileCountPl(splitFilePaths(formData.document_url).length)}
                      </span>
                    )}
                  </div>
                  {!readOnly && (
                    <label className="w-full cursor-pointer flex items-center justify-center gap-2 px-4 py-2 border border-dashed border-neutral-300 dark:border-neutral-600 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors">
                      <Upload size={18} />
                      <span className="text-sm">{uploading ? 'Przesyłanie...' : 'Dodaj pliki (można wybrać wiele)'}</span>
                      <input type="file" multiple className="hidden" onChange={(e) => handleFileUpload(e, 'document_url')} disabled={uploading} />
                    </label>
                  )}
                  {splitFilePaths(formData.document_url).length > 0 ? (
                    <div className="space-y-1.5">
                      {splitFilePaths(formData.document_url).map((fileUrl, idx) => (
                        <div key={`doc-${idx}-${fileUrl}`} className="flex items-center gap-1.5 p-2 rounded-lg border border-primary-100 dark:border-primary-900/30 bg-primary-50/40 dark:bg-primary-950/20">
                          <a
                            href={fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 min-w-0 flex items-center gap-2 text-sm text-primary-600 dark:text-primary-400 hover:underline"
                            title={getFileName(fileUrl)}
                          >
                            <File size={16} className="shrink-0" />
                            <span className="truncate">{getFileName(fileUrl)}</span>
                          </a>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => removeFile('document_url', fileUrl)}
                              className="p-1 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/30 rounded transition-colors shrink-0 cursor-pointer"
                              title="Usuń plik z zamówienia"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    readOnly && <span className="text-sm text-neutral-500 px-2 py-2 block">Brak dokumentu</span>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Deklaracja typu</label>
                      {splitFilePaths(formData.type_declaration_url).length > 0 && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
                          {formatFileCountPl(splitFilePaths(formData.type_declaration_url).length)}
                        </span>
                      )}
                    </div>
                    {order && (
                      <button
                        type="button"
                        onClick={() => handleOpenDeclarationPreview(null)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-800 transition-colors cursor-pointer"
                      >
                        <ShieldCheck size={12} /> Generuj z szablonu
                      </button>
                    )}
                  </div>
                  {!readOnly && (
                    <label className="w-full cursor-pointer flex items-center justify-center gap-2 px-4 py-2 border border-dashed border-neutral-300 dark:border-neutral-600 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors">
                      <Upload size={18} />
                      <span className="text-sm">{uploading ? 'Przesyłanie...' : 'Dodaj pliki (można wybrać wiele)'}</span>
                      <input type="file" multiple className="hidden" onChange={(e) => handleFileUpload(e, 'type_declaration_url')} disabled={uploading} />
                    </label>
                  )}
                  {splitFilePaths(formData.type_declaration_url).length > 0 ? (
                    <div className="space-y-1.5">
                      {splitFilePaths(formData.type_declaration_url).map((fileUrl, idx) => (
                        <div key={`decl-${idx}-${fileUrl}`} className="flex items-center gap-1.5 p-2 rounded-lg border border-primary-100 dark:border-primary-900/30 bg-primary-50/40 dark:bg-primary-950/20">
                          <a
                            href={fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 min-w-0 flex items-center gap-2 text-sm text-primary-600 dark:text-primary-400 hover:underline"
                            title={getFileName(fileUrl)}
                          >
                            <File size={16} className="shrink-0" />
                            <span className="truncate">{getFileName(fileUrl)}</span>
                          </a>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => removeFile('type_declaration_url', fileUrl)}
                              className="p-1 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/30 rounded transition-colors shrink-0 cursor-pointer"
                              title="Usuń plik z zamówienia"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    readOnly && <span className="text-sm text-neutral-500 px-2 py-2 block">Brak deklaracji</span>
                  )}
                </div>

                <div className="space-y-2 md:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="flex items-center gap-2">
                      <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Protokół przekazania</label>
                      {splitFilePaths(formData.handover_protocol_url).length > 0 && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
                          {formatFileCountPl(splitFilePaths(formData.handover_protocol_url).length)}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
                      Wgranie oznacza status „Zakończony” + wysyłka e-mail z załącznikami
                    </span>
                  </div>
                  {!readOnly && (
                    <label className="w-full cursor-pointer flex items-center justify-center gap-2 px-4 py-2 border border-dashed border-neutral-300 dark:border-neutral-600 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors">
                      <Upload size={18} />
                      <span className="text-sm">{uploading ? 'Przesyłanie...' : 'Dodaj pliki (można wybrać wiele)'}</span>
                      <input type="file" multiple className="hidden" onChange={(e) => handleFileUpload(e, 'handover_protocol_url')} disabled={uploading} />
                    </label>
                  )}
                  {splitFilePaths(formData.handover_protocol_url).length > 0 ? (
                    <div className="space-y-1.5">
                      {splitFilePaths(formData.handover_protocol_url).map((fileUrl, idx) => (
                        <div key={`handover-${idx}-${fileUrl}`} className="flex items-center gap-1.5 p-2 rounded-lg border border-primary-100 dark:border-primary-900/30 bg-primary-50/40 dark:bg-primary-950/20">
                          <a
                            href={fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 min-w-0 flex items-center gap-2 text-sm text-primary-600 dark:text-primary-400 hover:underline"
                            title={getFileName(fileUrl)}
                          >
                            <File size={16} className="shrink-0" />
                            <span className="truncate">{getFileName(fileUrl)}</span>
                          </a>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => removeFile('handover_protocol_url', fileUrl)}
                              className="p-1 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/30 rounded transition-colors shrink-0 cursor-pointer"
                              title="Usuń plik z zamówienia"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    readOnly && <span className="text-sm text-neutral-500 px-2 py-2 block">Brak protokołu</span>
                  )}
                  {isAdmin && order?.id && splitFilePaths(order?.handover_protocol_url).length > 0 && (
                    <button
                      type="button"
                      disabled={sendingCompletionMail}
                      onClick={handleResendCompletionEmail}
                      className="mt-2 w-full text-xs font-medium px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {sendingCompletionMail ? 'Wysyłanie...' : 'Wyślij ponownie e-mail o zakończeniu (z załącznikami)'}
                    </button>
                  )}
                </div>
                </div>
              )}

              {activeTab === 'products' && (
                <div className="space-y-4">
                  <h3 className="text-md font-semibold text-neutral-800 dark:text-neutral-100">Produkty powiązane z zamówieniem</h3>
                  
                  {/* Wybrane produkty */}
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Wybrane produkty ({selectedProductsList.length}):</p>
                    {selectedProductsList.length > 0 ? (
                      <ul className="space-y-2 mb-4">
                        {selectedProductsList.map((p, idx) => (
                          <li key={`selected-product-${p.id}-${idx}`} className="flex items-center justify-between p-3 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700">
                            <div>
                              <span className="font-medium text-neutral-900 dark:text-neutral-100">{p.name}</span>
                              {p.serial_number && <span className="ml-2 text-xs text-neutral-500">SN: {p.serial_number}</span>}
                              {p.line_number && <span className="ml-2 text-xs text-neutral-500">Linia: {p.line_number}</span>}
                              {p.kilometer && <span className="ml-2 text-xs text-neutral-500">km: {p.kilometer}</span>}
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setViewProduct(p)}
                                className="p-1.5 text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded transition-colors"
                                title="Podgląd produktu"
                              >
                                <Eye size={18} />
                              </button>
                              <div className="flex items-center text-xs">
                                {p.conformity_declaration_path ? (
                                  <a href={p.conformity_declaration_path} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-blue-600 hover:text-blue-800 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 px-2 py-1 rounded transition-colors" title="Zobacz deklarację">
                                    <FileText size={14} className="shrink-0" /> <span className="truncate max-w-[120px]">{getFileName(p.conformity_declaration_path)}</span>
                                  </a>
                                ) : (
                                  <span className="text-neutral-400 dark:text-neutral-500 flex items-center gap-1 px-2 py-1" title="Brak deklaracji"><AlertCircle size={14} /> Brak</span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleOpenDeclarationPreview(p)}
                                  className="flex items-center gap-1 text-amber-700 hover:text-amber-900 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 px-2 py-1 rounded transition-colors mr-1 cursor-pointer"
                                  title="Generuj deklarację zgodności dla tego produktu"
                                >
                                  <ShieldCheck size={14} /> Generuj
                                </button>
                                {!readOnly && (
                                  <label className="cursor-pointer flex items-center gap-1 text-primary-600 hover:text-primary-800 bg-primary-50 dark:bg-primary-900/30 hover:bg-primary-100 dark:hover:bg-primary-900/50 px-2 py-1 rounded transition-colors" title="Wgraj nową deklarację">
                                    <Upload size={14} /> Wgraj
                                    <input type="file" className="hidden" onChange={(e) => handleDeclarationUpload(e, p.id)} />
                                  </label>
                                )}
                                {!readOnly && (
                                  <button type="button" onClick={() => setShowDeleteModal(p.id)} className="p-1 ml-2 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/30 rounded transition-colors" title="Usuń z wybranych">
                                    <Trash2 size={16} />
                                  </button>
                                )}
                              </div>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-neutral-500 mb-4">Brak wybranych produktów.</p>
                    )}
                  </div>

                  {/* Wyszukiwarka */}
                  {!readOnly && (
                    <div className="space-y-2">
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
                        <input
                          type="text"
                          placeholder="Szukaj produktów po nazwie lub numerze seryjnym, aby dodać..."
                          value={productSearchTerm}
                          onChange={(e) => setProductSearchTerm(e.target.value)}
                          className="w-full pl-10 pr-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all"
                        />
                      </div>
                      {productSearchTerm && (
                        <div className="max-h-48 overflow-y-auto border border-neutral-200 dark:border-neutral-700 rounded-lg shadow-sm">
                          {filteredProducts.length > 0 ? (
                            <ul className="divide-y divide-neutral-100 dark:divide-neutral-700">
                              {filteredProducts.map((p, idx) => (
                                <li key={`filtered-product-${p.id}-${idx}`} className="flex items-center justify-between p-2 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                                  <div className="text-sm">
                                    <span className="font-medium">{p.name}</span>
                                    {p.serial_number && <span className="ml-2 text-neutral-500">SN: {p.serial_number}</span>}
                                  </div>
                                  <button type="button" onClick={() => addProduct(p.id)} className="p-1 text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/30 rounded transition-colors" title="Dodaj produkt">
                                    <Plus size={16} />
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="p-4 text-sm text-center text-neutral-500">Nie znaleziono produktów.</p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Korespondencja ofertowa */}
              {activeTab === 'inquiries' && (
                <OrderInquiriesTab order={order} onCloseModal={onClose} />
              )}

              {/* Notatki */}
              {activeTab === 'general' && (
                <div className="space-y-1 md:col-span-2 pt-4">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Notatki</label>
                  <textarea disabled={readOnly} name="notes" value={formData.notes} onChange={handleChange} rows="3" className="w-full px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all disabled:opacity-70 disabled:bg-neutral-100 dark:disabled:bg-neutral-800"></textarea>
                </div>
              )}

            </form>
          </div>

          <div className="p-6 border-t border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/50 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2 rounded-lg font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors"
            >
              {readOnly ? 'Zamknij' : 'Anuluj'}
            </button>
            {!readOnly && (
              <button
                type="submit"
                form="order-form"
                disabled={loading || uploading}
                className="px-6 py-2 rounded-lg font-medium bg-primary-600 hover:bg-primary-700 text-white transition-colors disabled:opacity-50"
              >
                {loading ? 'Zapisywanie...' : 'Zapisz'}
              </button>
            )}
          </div>
          </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ProtocolPreviewModal
        isOpen={showProtocolPreview}
        onClose={() => setShowProtocolPreview(false)}
        order={{ ...formData, products: selectedProductsList, client: selectedClient, recipient: selectedRecipient }}
        onSuccess={(newUrl) => {
          setFormData(prev => {
            const existing = splitFilePaths(prev.handover_protocol_url);
            const merged = newUrl && !existing.includes(newUrl) ? [...existing, newUrl] : existing;
            return {
              ...prev,
              handover_protocol_url: merged.join(','),
              documentation_status: { ...(prev.documentation_status || {}), handover_protocol: true },
              status: 'Zakończony'
            };
          });
          toast.success('Wygenerowano protokół przekazania – status zamówienia zmieniono na "Zakończony"');
          if (onSuccess) onSuccess();
        }}
      />

      <DeclarationPreviewModal
        isOpen={showDeclarationPreview}
        onClose={() => {
          setShowDeclarationPreview(false);
          setDeclarationInitialProduct(null);
        }}
        order={{ ...formData, id: order?.id, products: resolvedOrderProducts, client: selectedClient, recipient: selectedRecipient }}
        initialProduct={declarationInitialProduct}
      />

      <GlobalDeleteConfirmationModal
        isOpen={showDeleteModal !== null}
        onClose={() => setShowDeleteModal(null)}
        onConfirm={removeProduct}
        title="Usuwanie produktu z zamówienia"
        itemName={availableProducts.find(p => p.id === showDeleteModal)?.name || "Wybrany produkt"}
        entityType="order-products"
        entityId={showDeleteModal}
      />

      {viewProduct && (
        <ProductModal
          isOpen={true}
          onClose={() => setViewProduct(null)}
          product={viewProduct}
          isReadOnly={true}
        />
      )}
    </>
  );
};

export default OrderModal;
