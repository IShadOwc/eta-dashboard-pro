import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  X, AlertCircle, Calendar, Wrench, FileText, CheckCircle, 
  Trash2, Plus, Paperclip, Printer, User, MapPin, Tag, Clock,
  Navigation, ExternalLink, Map, Maximize2, Check, Eye, Edit2
} from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import GlobalDeleteConfirmationModal from './GlobalDeleteConfirmationModal';
import API_URL from '../config';

const API_BASE = API_URL.startsWith('http') ? API_URL.replace(/\/api\/?$/, '') : '';

const STATUS_OPTIONS = [
  'Nowe zgłoszenie',
  'Przyjęte',
  'Oczekuje na części',
  'W trakcie naprawy',
  'Zakończone',
  'Zamknięte'
];

const PRIORITY_OPTIONS = ['Niski', 'Normalny', 'Wysoki', 'Krytyczny'];

const IssueModal = ({ isOpen, onClose, issueId, onSuccess, isReadOnly = false, initialMode = 'view', defaultProductId = null }) => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('general');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const effectiveReadOnly = isReadOnly || !isEditing;

  // Lists for selectors
  const [products, setProducts] = useState([]);
  const [clients, setClients] = useState([]);
  const [users, setUsers] = useState([]);
  const [availableSerials, setAvailableSerials] = useState([]);
  const [productBOM, setProductBOM] = useState([]);

  // Source info from order
  const [sourceOrderInfo, setSourceOrderInfo] = useState(null);

  // Form state
  const [formData, setFormData] = useState({
    issue_number: '',
    product_id: '',
    client_id: '',
    component_id: '',
    component_serial_id: '',
    replacement_serial_id: '',
    status: 'Nowe zgłoszenie',
    priority: 'Normalny',
    description: '',
    diagnosis: '',
    solution: '',
    reported_by: '',
    assigned_to: '',
    assigned_to_id: '',
    reported_at: new Date().toISOString().split('T')[0],
    planned_visit_date: '',
    repair_date: '',
    location: '',
    marker: '',
    coordinate_x: '',
    coordinate_y: '',
    service_notes: ''
  });

  // Visits & Attachments
  const [visits, setVisits] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [newVisit, setNewVisit] = useState({
    visit_date: new Date().toISOString().split('T')[0],
    technicians: [], // array of names
    technicianText: '',
    status: 'Zaplanowany',
    description: '',
    diagnosis: '',
    solution: '',
    purpose: ''
  });
  const [showAddVisit, setShowAddVisit] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadVisitId, setUploadVisitId] = useState('');
  
  const [showVisitDeleteModal, setShowVisitDeleteModal] = useState(null);
  const [showAttachmentDeleteModal, setShowAttachmentDeleteModal] = useState(null);

  // Lightbox ("prawie fullscreen")
  const [lightboxImage, setLightboxImage] = useState(null);

  // Protocol ref for print
  const protocolPrintRef = useRef(null);

  // Load products, clients & users on mount
  useEffect(() => {
    if (isOpen) {
      fetchInitialData();
    }
  }, [isOpen]);

  const fetchInitialData = async () => {
    try {
      const [pRes, cRes, uRes] = await Promise.all([
        api.get('/products'),
        api.get('/clients'),
        api.get('/auth/users?module=issues').catch(() => ({ data: [] }))
      ]);
      setProducts(pRes.data || []);
      setClients(cRes.data || []);
      setUsers(uRes.data || []);
    } catch (err) {
      console.error('Błąd wczytywania danych podstawowych:', err);
    }
  };

  // Load issue details if issueId provided
  useEffect(() => {
    if (isOpen) {
      if (issueId) {
        setIsEditing(initialMode === 'edit');
        fetchIssueDetails(issueId);
      } else {
        setIsEditing(true);
        resetForm();
      }
      setActiveTab('general');
      setShowAddVisit(false);
      setLightboxImage(null);
    }
  }, [isOpen, issueId, initialMode]);

  // Auto-select product if defaultProductId provided for new issue
  useEffect(() => {
    if (isOpen && !issueId && defaultProductId && products.length > 0) {
      const prod = products.find(p => String(p.id) === String(defaultProductId));
      if (prod && String(formData.product_id) !== String(defaultProductId)) {
        handleProductChange({ target: { value: String(defaultProductId) } });
      }
    }
  }, [isOpen, issueId, defaultProductId, products, formData.product_id]);

  const resetForm = () => {
    setFormData({
      issue_number: '',
      product_id: '',
      client_id: '',
      component_id: '',
      component_serial_id: '',
      replacement_serial_id: '',
      status: 'Nowe zgłoszenie',
      priority: 'Normalny',
      description: '',
      diagnosis: '',
      solution: '',
      reported_by: '',
      assigned_to: '',
      assigned_to_id: '',
      reported_at: new Date().toISOString().split('T')[0],
      planned_visit_date: '',
      repair_date: '',
      location: '',
      marker: '',
      coordinate_x: '',
      coordinate_y: '',
      service_notes: ''
    });
    setVisits([]);
    setAttachments([]);
    setProductBOM([]);
    setAvailableSerials([]);
    setSourceOrderInfo(null);
  };

  const fetchIssueDetails = async (id) => {
    setLoading(true);
    try {
      const res = await api.get(`/issues/${id}`);
      const data = res.data;
      setFormData({
        issue_number: data.issue_number || '',
        product_id: data.product_id ? String(data.product_id) : '',
        client_id: data.client_id ? String(data.client_id) : '',
        component_id: data.component_id ? String(data.component_id) : '',
        component_serial_id: data.component_serial_id ? String(data.component_serial_id) : '',
        replacement_serial_id: data.replacement_serial_id ? String(data.replacement_serial_id) : '',
        status: data.status || 'Nowe zgłoszenie',
        priority: data.priority || 'Normalny',
        description: data.description || '',
        diagnosis: data.diagnosis || '',
        solution: data.solution || '',
        reported_by: data.reported_by || '',
        assigned_to: data.assigned_to || '',
        assigned_to_id: data.assigned_to_id ? String(data.assigned_to_id) : '',
        reported_at: data.reported_at ? data.reported_at.split('T')[0] : '',
        planned_visit_date: data.planned_visit_date || '',
        repair_date: data.repair_date || '',
        location: data.location || '',
        marker: data.marker || '',
        coordinate_x: data.product?.coordinate_x || '',
        coordinate_y: data.product?.coordinate_y || '',
        service_notes: data.service_notes || ''
      });
      setVisits(data.visits || []);
      setAttachments(data.attachments || []);

      if (data.product_id) {
        loadProductBOM(data.product_id);
      }
      if (data.component_id) {
        loadAvailableSerials(data.component_id);
      }
    } catch (err) {
      toast.error('Błąd pobierania szczegółów zgłoszenia');
    } finally {
      setLoading(false);
    }
  };

  // Load product BOM directly from dedicated BOM endpoint
  const loadProductBOM = async (prodId) => {
    if (!prodId) {
      setProductBOM([]);
      return;
    }
    try {
      const res = await api.get(`/products/${prodId}/bom`);
      if (res.data && Array.isArray(res.data) && res.data.length > 0) {
        setProductBOM(res.data);
      } else {
        // Fallback to product endpoint
        const pRes = await api.get(`/products/${prodId}`);
        setProductBOM(pRes.data?.bom_items || []);
      }
    } catch (err) {
      console.error('Błąd wczytywania BOM produktu:', err);
      // Fallback
      try {
        const pRes = await api.get(`/products/${prodId}`);
        setProductBOM(pRes.data?.bom_items || []);
      } catch (e) {
        setProductBOM([]);
      }
    }
  };

  // Load available serials when component selected
  const loadAvailableSerials = async (compId) => {
    if (!compId) {
      setAvailableSerials([]);
      return;
    }
    try {
      const res = await api.get(`/components/${compId}/serials?status=dostepny`);
      setAvailableSerials(res.data || []);
    } catch (err) {
      console.error('Błąd pobierania wolnych numerów seryjnych:', err);
    }
  };

  const handleProductChange = (e) => {
    const prodId = e.target.value;
    const prod = products.find(p => String(p.id) === String(prodId));

    // Klient zczytywany z powiązanego zamówienia, lub bezpośrednio z produktu
    const orderClient = prod?.order?.client || prod?.order?.recipient;
    const resolvedClientId = prod?.order?.client_id || prod?.order?.recipient_id || prod?.client_id || '';
    
    if (prod?.order) {
      setSourceOrderInfo({
        order_number: prod.order.order_number,
        client_name: orderClient?.company_name || orderClient?.name || 'Klient z zamówienia'
      });
    } else {
      setSourceOrderInfo(null);
    }

    const resolvedLocation = [
      prod?.order?.city || prod?.city,
      prod?.order?.address || prod?.address
    ].filter(Boolean).join(', ');

    const coordX = prod?.order?.coordinate_x || prod?.coordinate_x || '';
    const coordY = prod?.order?.coordinate_y || prod?.coordinate_y || '';

    setFormData(prev => ({
      ...prev,
      product_id: prodId,
      client_id: resolvedClientId ? String(resolvedClientId) : prev.client_id,
      marker: prod?.name || prev.marker,
      location: resolvedLocation || prev.location,
      coordinate_x: coordX,
      coordinate_y: coordY,
      component_id: '',
      component_serial_id: '',
      replacement_serial_id: ''
    }));

    loadProductBOM(prodId);
  };

  const handleComponentChange = (e) => {
    const compId = e.target.value;
    setFormData(prev => ({
      ...prev,
      component_id: compId,
      component_serial_id: '',
      replacement_serial_id: ''
    }));
    loadAvailableSerials(compId);
  };

  const handleSave = async () => {
    if (!formData.description && !formData.product_id) {
      toast.error('Wskaż produkt lub wprowadź opis zgłoszenia');
      return;
    }

    const sanitizeDate = (val) => {
      if (!val || val === '' || val === 'Invalid date' || val === 'Invalid Date' || val === '0000-00-00') {
        return null;
      }
      const d = new Date(val);
      if (isNaN(d.getTime())) return null;
      return typeof val === 'string' && val.includes('T') ? val.split('T')[0] : val;
    };

    setSaving(true);
    try {
      const payload = {
        ...formData,
        product_id: formData.product_id ? parseInt(formData.product_id) : null,
        client_id: formData.client_id ? parseInt(formData.client_id) : null,
        component_id: formData.component_id ? parseInt(formData.component_id) : null,
        component_serial_id: formData.component_serial_id ? parseInt(formData.component_serial_id) : null,
        replacement_serial_id: formData.replacement_serial_id ? parseInt(formData.replacement_serial_id) : null,
        assigned_to_id: formData.assigned_to_id ? parseInt(formData.assigned_to_id) : null,
        reported_at: sanitizeDate(formData.reported_at) || new Date().toISOString().split('T')[0],
        planned_visit_date: sanitizeDate(formData.planned_visit_date),
        repair_date: sanitizeDate(formData.repair_date),
      };

      if (issueId) {
        await api.put(`/issues/${issueId}`, payload);
        toast.success('Zgłoszenie zaktualizowane');
      } else {
        const res = await api.post('/issues', payload);
        toast.success('Utworzono nowe zgłoszenie');
      }
      onSuccess();
      onClose();
    } catch (err) {
      toast.error('Błąd zapisu zgłoszenia: ' + (err.response?.data?.error || err.message));
    } finally {
      setSaving(false);
    }
  };

  // Google Maps navigation link
  const openGoogleMaps = () => {
    let destination = '';
    if (formData.coordinate_x && formData.coordinate_y) {
      destination = `${formData.coordinate_x},${formData.coordinate_y}`;
    } else if (formData.location) {
      destination = encodeURIComponent(formData.location);
    } else {
      toast.error('Brak współrzędnych ani adresu dla tego produktu');
      return;
    }

    window.open(`https://www.google.com/maps/dir/?api=1&destination=${destination}`, '_blank');
  };

  // ETA internal map navigation
  const openInternalMap = () => {
    onClose();
    navigate('/map');
  };

  // Toggle technician in new visit
  const toggleTechnicianForVisit = (techName) => {
    setNewVisit(prev => {
      const exists = prev.technicians.includes(techName);
      const nextTechs = exists 
        ? prev.technicians.filter(t => t !== techName)
        : [...prev.technicians, techName];
      return {
        ...prev,
        technicians: nextTechs
      };
    });
  };

  const handleAddVisit = async () => {
    if (!issueId) {
      toast.error('Najpierw zapisz zgłoszenie, aby dodać wizytę');
      return;
    }

    const techString = [
      ...newVisit.technicians,
      newVisit.technicianText.trim()
    ].filter(Boolean).join(', ');

    if (!techString) {
      toast.error('Wskaż co najmniej jednego technika / serwisanta');
      return;
    }

    try {
      const res = await api.post(`/issues/${issueId}/visits`, {
        visit_date: newVisit.visit_date,
        technician: techString,
        status: newVisit.status,
        description: newVisit.description,
        diagnosis: newVisit.diagnosis,
        solution: newVisit.solution,
        purpose: newVisit.purpose
      });
      setVisits(prev => [...prev, res.data]);
      setShowAddVisit(false);
      setNewVisit({
        visit_date: new Date().toISOString().split('T')[0],
        technicians: [],
        technicianText: '',
        status: 'Zaplanowany',
        description: '',
        diagnosis: '',
        solution: '',
        purpose: ''
      });
      toast.success('Wizyta została zaplanowana');
    } catch (err) {
      toast.error('Błąd dodawania wizyty');
    }
  };

  const handleDeleteVisit = async () => {
    if (!showVisitDeleteModal) return;
    try {
      await api.delete(`/issues/${issueId}/visits/${showVisitDeleteModal}`);
      setVisits(prev => prev.filter(v => v.id !== showVisitDeleteModal));
      toast.success('Wizyta usunięta');
    } catch (err) {
      toast.error('Błąd usuwania wizyty');
    } finally {
      setShowVisitDeleteModal(null);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!issueId) {
      toast.error('Najpierw zapisz zgłoszenie, aby dodać załącznik');
      return;
    }

    setUploadingFile(true);
    const toastId = toast.loading('Przesyłanie pliku...');
    try {
      const uploadData = new FormData();
      uploadData.append('file', file);

      const upRes = await api.post('/upload', uploadData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      const filePath = upRes.data.filePath;
      const attRes = await api.post(`/issues/${issueId}/attachments`, {
        file_path: filePath,
        original_name: file.name,
        file_type: file.type.includes('image') ? 'zdjęcie' : 'dokument',
        visit_id: uploadVisitId ? parseInt(uploadVisitId) : null
      });

      setAttachments(prev => [...prev, attRes.data]);
      toast.success('Plik dodany', { id: toastId });
    } catch (err) {
      toast.error('Błąd przesyłania załącznika', { id: toastId });
    } finally {
      setUploadingFile(false);
    }
  };

  const handleDeleteAttachment = async () => {
    if (!showAttachmentDeleteModal) return;
    try {
      await api.delete(`/issues/${issueId}/attachments/${showAttachmentDeleteModal}`);
      setAttachments(prev => prev.filter(a => a.id !== showAttachmentDeleteModal));
      toast.success('Załącznik usunięty');
    } catch (err) {
      toast.error('Błąd usuwania załącznika');
    } finally {
      setShowAttachmentDeleteModal(null);
    }
  };

  // Print Protocol handler
  const handlePrintProtocol = () => {
    const printContent = protocolPrintRef.current;
    if (!printContent) return;

    // Collect all stylesheets from main document
    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map(el => el.outerHTML)
      .join('\n');

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Protokół Serwisowy - ${formData.issue_number || 'ETA'}</title>
          <base href="${window.location.origin}/" />
          ${styles}
          <style>
            @page {
              size: A4 portrait;
              margin: 12mm 15mm;
            }
            *, *::before, *::after {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
              color-adjust: exact !important;
              box-sizing: border-box !important;
            }
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif !important;
              padding: 0 !important;
              margin: 0 !important;
              background: #ffffff !important;
              color: #0f172a !important;
              font-size: 11.5px !important;
              line-height: 1.45 !important;
              -webkit-font-smoothing: antialiased !important;
            }
            .protocol-container {
              width: 100% !important;
              background: #ffffff !important;
              border: 1px solid #cbd5e1 !important;
              border-radius: 12px !important;
              padding: 24px 28px !important;
              margin: 0 !important;
              box-shadow: none !important;
            }
            .protocol-header {
              display: flex !important;
              justify-content: space-between !important;
              align-items: flex-start !important;
              border-bottom: 2.5px solid #ea580c !important;
              padding-bottom: 14px !important;
              margin-bottom: 18px !important;
            }
            .protocol-title {
              font-size: 19px !important;
              font-weight: 800 !important;
              color: #0f172a !important;
              letter-spacing: -0.5px !important;
            }
            .protocol-subtitle {
              font-size: 11.5px !important;
              color: #64748b !important;
              margin-top: 4px !important;
            }
            .protocol-company-info {
              display: flex !important;
              align-items: center !important;
              gap: 12px !important;
              text-align: right !important;
            }
            .protocol-company-details {
              display: flex !important;
              flex-direction: column !important;
              gap: 1px !important;
            }
            .protocol-company-name {
              font-size: 13px !important;
              font-weight: 700 !important;
              color: #0f172a !important;
            }
            .protocol-company-address {
              font-size: 11px !important;
              color: #64748b !important;
            }
            .protocol-company-date {
              font-size: 11px !important;
              color: #64748b !important;
              margin-top: 2px !important;
            }
            .protocol-logo {
              height: 40px !important;
              width: auto !important;
              object-fit: contain !important;
            }
            .protocol-grid {
              display: grid !important;
              grid-template-columns: 1fr 1fr !important;
              gap: 14px !important;
              margin-bottom: 14px !important;
              width: 100% !important;
            }
            .protocol-card {
              background-color: #f8fafc !important;
              border: 1px solid #e2e8f0 !important;
              border-radius: 8px !important;
              padding: 12px 14px !important;
            }
            .protocol-card-title {
              font-size: 10px !important;
              font-weight: 700 !important;
              text-transform: uppercase !important;
              color: #c2410c !important;
              margin-bottom: 4px !important;
              letter-spacing: 0.5px !important;
            }
            .protocol-card-main {
              font-weight: 700 !important;
              color: #0f172a !important;
              font-size: 12px !important;
              margin-bottom: 2px !important;
            }
            .protocol-card-text {
              font-size: 11px !important;
              color: #475569 !important;
              line-height: 1.4 !important;
            }
            .protocol-sections {
              display: flex !important;
              flex-direction: column !important;
              gap: 12px !important;
              margin-bottom: 24px !important;
            }
            .protocol-section-box {
              background-color: #ffffff !important;
              border: 1px solid #e2e8f0 !important;
              border-radius: 8px !important;
              padding: 12px 14px !important;
            }
            .protocol-section-title {
              font-size: 10px !important;
              font-weight: 700 !important;
              text-transform: uppercase !important;
              color: #64748b !important;
              margin-bottom: 4px !important;
              letter-spacing: 0.5px !important;
            }
            .protocol-section-content {
              font-size: 11.5px !important;
              color: #1e293b !important;
              white-space: pre-wrap !important;
              line-height: 1.45 !important;
            }
            .protocol-signatures {
              margin-top: 40px !important;
              display: flex !important;
              justify-content: space-between !important;
              padding: 0 24px !important;
            }
            .protocol-sig-box {
              width: 200px !important;
              text-align: center !important;
              border-top: 1px dashed #94a3b8 !important;
              padding-top: 8px !important;
              font-size: 11px !important;
              color: #64748b !important;
              line-height: 1.4 !important;
            }
            .protocol-sig-person {
              font-weight: 700 !important;
              color: #0f172a !important;
              margin-top: 3px !important;
              font-size: 11.5px !important;
            }
          </style>
        </head>
        <body>
          ${printContent.outerHTML}
        </body>
      </html>
    `);
    doc.close();

    const triggerPrint = () => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } catch (err) {
        console.error('Błąd drukowania:', err);
      } finally {
        setTimeout(() => {
          if (document.body.contains(iframe)) {
            document.body.removeChild(iframe);
          }
        }, 1500);
      }
    };

    // Poczekaj na załadowanie ewentualnych obrazów
    const images = iframe.contentWindow.document.querySelectorAll('img');
    if (images.length > 0) {
      let loaded = 0;
      images.forEach(img => {
        if (img.complete) {
          loaded++;
        } else {
          img.onload = () => {
            loaded++;
            if (loaded === images.length) triggerPrint();
          };
          img.onerror = () => {
            loaded++;
            if (loaded === images.length) triggerPrint();
          };
        }
      });
      if (loaded === images.length) {
        setTimeout(triggerPrint, 250);
      }
    } else {
      setTimeout(triggerPrint, 250);
    }
  };

  const selectedProduct = products.find(p => String(p.id) === String(formData.product_id));
  const selectedClient = clients.find(c => String(c.id) === String(formData.client_id));

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div 
            key="issue-modal-backdrop" 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto" 
            onClick={(e) => { if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) onClose(); }}
          >
      <motion.div onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-700 w-full max-w-4xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-neutral-100 dark:border-neutral-700 flex items-center justify-between bg-neutral-50/50 dark:bg-neutral-800/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary-50 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400 flex items-center justify-center">
              <Wrench size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  {issueId ? (
                    <>
                      Zgłoszenie: <span className="text-primary-600 dark:text-primary-400">{formData.issue_number || `#${issueId}`}</span>
                    </>
                  ) : (
                    'Nowe Zgłoszenie Serwisowe'
                  )}
                </h2>
                {issueId ? (
                  effectiveReadOnly ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-neutral-200/70 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 border border-neutral-300 dark:border-neutral-600">
                      <Eye size={12} />
                      Podgląd
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                      <Edit2 size={12} />
                      Tryb edycji
                    </span>
                  )
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                    <Plus size={12} />
                    Nowe zgłoszenie
                  </span>
                )}
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                {selectedProduct ? `${selectedProduct.name} (${selectedProduct.marker || 'Brak wyróżnika'})` : 'Wprowadź szczegóły zgłoszenia awarii'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Tabs Navigation */}
        <div className="flex border-b border-neutral-200 dark:border-neutral-700 px-6 bg-white dark:bg-neutral-800 gap-2 overflow-x-auto">
          {[
            { id: 'general', label: 'Dane usterki', icon: <AlertCircle size={16} /> },
            { id: 'components', label: `Części i BOM (${productBOM.length})`, icon: <Tag size={16} /> },
            { id: 'visits', label: `Wizyty (${visits.length})`, icon: <Calendar size={16} /> },
            { id: 'attachments', label: `Załączniki (${attachments.length})`, icon: <Paperclip size={16} /> },
            { id: 'protocol', label: 'Protokół Serwisowy', icon: <FileText size={16} /> }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 py-3 px-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'border-primary-600 text-primary-600 dark:text-primary-400 dark:border-primary-400'
                  : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading ? (
            <div className="py-12 text-center text-neutral-500">Wczytywanie danych zgłoszenia...</div>
          ) : (
            <>
              {/* TAB 1: DANE OGÓLNE */}
              {activeTab === 'general' && (
                <div className="space-y-5">
                  {/* Status life-cycle automation notice */}
                  {formData.product_id && (
                    <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
                      <AlertCircle size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                      <div>
                        <span className="font-semibold">Automatyczny cykl serwisowy:</span> Aktywne zgłoszenie automatycznie przestawia produkt w status <span className="font-semibold px-1.5 py-0.5 rounded bg-amber-200/60 dark:bg-amber-900/60 text-amber-900 dark:text-amber-100">Serwis</span>. Po zmianie statusu na <span className="font-semibold px-1.5 py-0.5 rounded bg-emerald-200/60 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-100">Zakończone</span> lub <span className="font-semibold px-1.5 py-0.5 rounded bg-neutral-200/60 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100">Zamknięte</span> urządzenie automatycznie powraca do <span className="font-semibold px-1.5 py-0.5 rounded bg-emerald-200/60 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-100">Zainstalowane</span>.
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Wybór Produktu */}
                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase mb-1">
                        Produkt / Urządzenie
                      </label>
                      <select
                        value={formData.product_id}
                        onChange={handleProductChange}
                        disabled={effectiveReadOnly}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-neutral-50 dark:bg-neutral-900 focus:ring-2 focus:ring-primary-500 outline-none font-medium disabled:opacity-90 disabled:bg-neutral-100/70 dark:disabled:bg-neutral-900/60 disabled:text-neutral-900 dark:disabled:text-neutral-100 disabled:cursor-default"
                      >
                        <option value="">Wybierz produkt z bazy...</option>
                        {products.map((p, index) => (
                          <option key={`prod-${p.id}-${index}`} value={p.id}>
                            {p.name} {p.serial_number ? `(SN: ${p.serial_number})` : ''} {p.marker ? `[${p.marker}]` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Wybór Klienta (Zczytywany z zamówienia) */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase">
                          Klient / Zleceniodawca
                        </label>
                        {sourceOrderInfo && (
                          <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                            Zczytano z zamówienia #{sourceOrderInfo.order_number}
                          </span>
                        )}
                      </div>
                      <select
                        value={formData.client_id}
                        onChange={(e) => setFormData(prev => ({ ...prev, client_id: e.target.value }))}
                        disabled={effectiveReadOnly}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-neutral-50 dark:bg-neutral-900 focus:ring-2 focus:ring-primary-500 outline-none disabled:opacity-90 disabled:bg-neutral-100/70 dark:disabled:bg-neutral-900/60 disabled:text-neutral-900 dark:disabled:text-neutral-100 disabled:cursor-default"
                      >
                        <option value="">Wybierz klienta...</option>
                        {clients.map((c, index) => (
                          <option key={`client-${c.id}-${index}`} value={c.id}>
                            {c.company_name || c.name} {c.city ? `(${c.city})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Status & Priorytet */}
                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase mb-1">
                        Status Zgłoszenia
                      </label>
                      <select
                        value={formData.status}
                        onChange={(e) => setFormData(prev => ({ ...prev, status: e.target.value }))}
                        disabled={effectiveReadOnly}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-neutral-50 dark:bg-neutral-900 focus:ring-2 focus:ring-primary-500 outline-none font-medium disabled:opacity-90 disabled:bg-neutral-100/70 dark:disabled:bg-neutral-900/60 disabled:text-neutral-900 dark:disabled:text-neutral-100 disabled:cursor-default"
                      >
                        {STATUS_OPTIONS.map((st, index) => (
                          <option key={`status-${st}-${index}`} value={st}>{st}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase mb-1">
                        Priorytet
                      </label>
                      <select
                        value={formData.priority}
                        onChange={(e) => setFormData(prev => ({ ...prev, priority: e.target.value }))}
                        disabled={effectiveReadOnly}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-neutral-50 dark:bg-neutral-900 focus:ring-2 focus:ring-primary-500 outline-none font-medium disabled:opacity-90 disabled:bg-neutral-100/70 dark:disabled:bg-neutral-900/60 disabled:text-neutral-900 dark:disabled:text-neutral-100 disabled:cursor-default"
                      >
                        {PRIORITY_OPTIONS.map((pr, index) => (
                          <option key={`priority-${pr}-${index}`} value={pr}>{pr}</option>
                        ))}
                      </select>
                    </div>

                    {/* Zgłaszający & Przypisany Serwisant (wybór z users) */}
                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase mb-1">
                        Zgłaszający (Kontakt / Imię)
                      </label>
                      <input
                        type="text"
                        value={formData.reported_by}
                        onChange={(e) => setFormData(prev => ({ ...prev, reported_by: e.target.value }))}
                        disabled={effectiveReadOnly}
                        placeholder="np. Jan Kowalski (tel. 500 100 200)"
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-neutral-50 dark:bg-neutral-900 focus:ring-2 focus:ring-primary-500 outline-none disabled:opacity-90 disabled:bg-neutral-100/70 dark:disabled:bg-neutral-900/60 disabled:text-neutral-900 dark:disabled:text-neutral-100 disabled:cursor-default"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase mb-1">
                        Przypisany Serwisant (Użytkownik)
                      </label>
                      <select
                        value={formData.assigned_to_id || ''}
                        onChange={(e) => {
                          const selectedId = e.target.value;
                          if (!selectedId) {
                            setFormData(prev => ({ ...prev, assigned_to_id: '', assigned_to: '' }));
                          } else {
                            const user = users.find(u => String(u.id) === selectedId);
                            setFormData(prev => ({ 
                              ...prev, 
                              assigned_to_id: selectedId, 
                              assigned_to: user ? (user.full_name || user.username) : '' 
                            }));
                          }
                        }}
                        disabled={effectiveReadOnly}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-neutral-50 dark:bg-neutral-900 focus:ring-2 focus:ring-primary-500 outline-none font-medium disabled:opacity-90 disabled:bg-neutral-100/70 dark:disabled:bg-neutral-900/60 disabled:text-neutral-900 dark:disabled:text-neutral-100 disabled:cursor-default"
                      >
                        <option value="">Nieprzypisany</option>
                        {users.map((u, index) => {
                          const displayName = u.full_name || u.username;
                          return (
                            <option key={`user-${u.id}-${index}`} value={u.id}>
                              {displayName} {u.full_name ? `(@${u.username})` : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {/* Daty */}
                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase mb-1">
                        Data zgłoszenia
                      </label>
                      <input
                        type="date"
                        value={formData.reported_at}
                        onChange={(e) => setFormData(prev => ({ ...prev, reported_at: e.target.value }))}
                        disabled={effectiveReadOnly}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-neutral-50 dark:bg-neutral-900 focus:ring-2 focus:ring-primary-500 outline-none disabled:opacity-90 disabled:bg-neutral-100/70 dark:disabled:bg-neutral-900/60 disabled:text-neutral-900 dark:disabled:text-neutral-100 disabled:cursor-default"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase mb-1">
                        Planowana wizyta / wyjazd
                      </label>
                      <input
                        type="date"
                        value={formData.planned_visit_date}
                        onChange={(e) => setFormData(prev => ({ ...prev, planned_visit_date: e.target.value }))}
                        disabled={effectiveReadOnly}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-neutral-50 dark:bg-neutral-900 focus:ring-2 focus:ring-primary-500 outline-none disabled:opacity-90 disabled:bg-neutral-100/70 dark:disabled:bg-neutral-900/60 disabled:text-neutral-900 dark:disabled:text-neutral-100 disabled:cursor-default"
                      />
                    </div>
                  </div>

                  {/* Lokalizacja z przyciskami map i nawigacji Google */}
                  <div className="p-4 border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50/70 dark:bg-neutral-900/40 space-y-3">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase flex items-center gap-1.5">
                        <MapPin size={14} className="text-primary-600" />
                        Lokalizacja i nawigacja do obiektu
                      </label>

                      {/* Przyciski Mapy */}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={openInternalMap}
                          className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 transition-colors shadow-sm"
                        >
                          <Map size={13} />
                          Otwórz mapę ETA
                        </button>
                        <button
                          type="button"
                          onClick={openGoogleMaps}
                          className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300 border border-primary-200 dark:border-primary-800 hover:bg-primary-100 transition-colors shadow-sm"
                        >
                          <Navigation size={13} />
                          Trasa w Google Maps
                          <ExternalLink size={11} />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <input
                          type="text"
                          value={formData.location}
                          onChange={(e) => setFormData(prev => ({ ...prev, location: e.target.value }))}
                          disabled={effectiveReadOnly}
                          placeholder="Adres, stacja lub nastawnia..."
                          className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 focus:ring-2 focus:ring-primary-500 outline-none disabled:opacity-90 disabled:bg-neutral-100/70 dark:disabled:bg-neutral-900/60 disabled:text-neutral-900 dark:disabled:text-neutral-100 disabled:cursor-default"
                        />
                      </div>
                      <div>
                        <input
                          type="text"
                          value={formData.marker}
                          onChange={(e) => setFormData(prev => ({ ...prev, marker: e.target.value }))}
                          disabled={effectiveReadOnly}
                          placeholder="Wyróżnik / Obiekt (np. ZK-12)"
                          className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 focus:ring-2 focus:ring-primary-500 outline-none disabled:opacity-90 disabled:bg-neutral-100/70 dark:disabled:bg-neutral-900/60 disabled:text-neutral-900 dark:disabled:text-neutral-100 disabled:cursor-default"
                        />
                      </div>
                    </div>

                    {(formData.coordinate_x || formData.coordinate_y) && (
                      <div className="text-[11px] text-neutral-500 font-mono flex items-center gap-2">
                        <span>Współrzędne GPS:</span>
                        <span className="bg-neutral-200 dark:bg-neutral-800 px-1.5 py-0.5 rounded">
                          {formData.coordinate_x}, {formData.coordinate_y}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Opis usterki */}
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase mb-1">
                      Opis zgłaszanej usterki / objawy
                    </label>
                    <textarea
                      rows={4}
                      value={formData.description}
                      onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                      disabled={effectiveReadOnly}
                      placeholder="Dokładny opis zgłoszonej awarii..."
                      className="w-full px-3.5 py-2.5 text-sm leading-relaxed border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-900 focus:ring-2 focus:ring-primary-500 focus:bg-white dark:focus:bg-neutral-800 outline-none transition-colors disabled:opacity-95 disabled:bg-neutral-100/70 dark:disabled:bg-neutral-900/60 disabled:text-neutral-900 dark:disabled:text-neutral-100 disabled:cursor-default resize-y min-h-[95px]"
                    />
                  </div>

                  {/* Diagnoza i Rozwiązanie */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase">
                          Diagnoza techniczna
                        </label>
                        <span className="text-[11px] text-neutral-400">Ustalenia i przyczyny</span>
                      </div>
                      <textarea
                        rows={6}
                        value={formData.diagnosis}
                        onChange={(e) => setFormData(prev => ({ ...prev, diagnosis: e.target.value }))}
                        disabled={effectiveReadOnly}
                        placeholder="Ustalenia serwisanta po weryfikacji awarii, logów i pomiarów..."
                        className="w-full px-3.5 py-2.5 text-sm leading-relaxed border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-900 focus:ring-2 focus:ring-primary-500 focus:bg-white dark:focus:bg-neutral-800 outline-none transition-colors disabled:opacity-95 disabled:bg-neutral-100/70 dark:disabled:bg-neutral-900/60 disabled:text-neutral-900 dark:disabled:text-neutral-100 disabled:cursor-default resize-y min-h-[140px]"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase">
                          Zastosowane rozwiązanie / naprawa
                        </label>
                        <span className="text-[11px] text-neutral-400">Wykonane czynności</span>
                      </div>
                      <textarea
                        rows={6}
                        value={formData.solution}
                        onChange={(e) => setFormData(prev => ({ ...prev, solution: e.target.value }))}
                        disabled={effectiveReadOnly}
                        placeholder="Opis wykonanych czynności naprawczych, wymienionych części, zaleceń..."
                        className="w-full px-3.5 py-2.5 text-sm leading-relaxed border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-900 focus:ring-2 focus:ring-primary-500 focus:bg-white dark:focus:bg-neutral-800 outline-none transition-colors disabled:opacity-95 disabled:bg-neutral-100/70 dark:disabled:bg-neutral-900/60 disabled:text-neutral-900 dark:disabled:text-neutral-100 disabled:cursor-default resize-y min-h-[140px]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: CZĘŚCI I BOM */}
              {activeTab === 'components' && (
                <div className="space-y-6">
                  <div className="p-4 bg-primary-50/40 dark:bg-primary-950/20 border border-primary-200/60 dark:border-primary-800/40 rounded-xl text-sm text-neutral-700 dark:text-neutral-300 flex items-center justify-between">
                    <div>
                      W tej sekcji możesz wskazać konkretną część z zestawienia BOM produktu, która uległa uszkodzeniu oraz zarejestrować wydanie nowej części zamiennej (z numerem seryjnym).
                    </div>
                    {formData.product_id && (
                      <button
                        type="button"
                        onClick={() => loadProductBOM(formData.product_id)}
                        className="px-3 py-1.5 text-xs font-medium text-primary-600 dark:text-primary-400 bg-white dark:bg-neutral-800 border border-primary-200 dark:border-primary-800 rounded-lg hover:bg-primary-50 whitespace-nowrap"
                      >
                        Odśwież BOM ({productBOM.length})
                      </button>
                    )}
                  </div>

                  {/* Lista komponentów przypisanych do produktu */}
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-500 mb-2">
                      Komponenty zainstalowane w urządzeniu ({productBOM.length})
                    </h4>

                    {productBOM.length === 0 ? (
                      <div className="p-6 text-center text-xs text-neutral-400 border border-dashed border-neutral-200 dark:border-neutral-700 rounded-xl">
                        {formData.product_id 
                          ? 'Ten produkt nie posiada jeszcze zdefiniowanych komponentów w BOM. Możesz wskazać komponent ręcznie poniżej.'
                          : 'Wybierz produkt w pierwszej zakładce, aby załadować listę jego komponentów.'}
                      </div>
                    ) : (
                      <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden shadow-sm">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400">
                            <tr>
                              <th className="p-3">Komponent</th>
                              <th className="p-3">Kod indeksu</th>
                              <th className="p-3">Ilość</th>
                              <th className="p-3">Zainstalowany S/N</th>
                              <th className="p-3 text-right">Wskazanie</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                            {productBOM.map((item, index) => {
                              const isSelected = String(formData.component_id) === String(item.component_id) && 
                                                 String(formData.component_serial_id || '') === String(item.component_serial_id || '');

                              return (
                                <tr 
                                  key={`bom-${item.id}-${index}`} 
                                  className={`transition-colors ${
                                    isSelected 
                                      ? 'bg-amber-500/15 dark:bg-amber-500/20 font-semibold' 
                                      : 'hover:bg-neutral-100/80 dark:hover:bg-neutral-800'
                                  }`}
                                >
                                  <td className="p-3 font-medium text-neutral-900 dark:text-neutral-100">
                                    {item.component?.name || `Komponent #${item.component_id}`}
                                  </td>
                                  <td className="p-3 font-mono text-neutral-500 dark:text-neutral-400">
                                    {item.component?.index_code || '-'}
                                  </td>
                                  <td className="p-3 text-neutral-700 dark:text-neutral-300">{item.quantity} szt.</td>
                                  <td className="p-3 font-mono text-neutral-800 dark:text-neutral-200">
                                    {item.serial?.serial_number || item.serial_number || '-'}
                                  </td>
                                  <td className="p-3 text-right">
                                    <button
                                      type="button"
                                      disabled={effectiveReadOnly}
                                      onClick={() => {
                                        if (effectiveReadOnly) return;
                                        setFormData(prev => ({
                                          ...prev,
                                          component_id: String(item.component_id),
                                          component_serial_id: item.component_serial_id ? String(item.component_serial_id) : ''
                                        }));
                                        loadAvailableSerials(item.component_id);
                                        toast.success(`Wskazano ${item.component?.name || 'część'} do zgłoszenia`);
                                      }}
                                      className={`px-3 py-1 text-xs rounded-lg transition-all cursor-pointer font-semibold ${
                                        isSelected 
                                          ? 'bg-primary-600 hover:bg-primary-700 text-white shadow-sm' 
                                          : 'text-primary-600 dark:text-primary-400 hover:text-primary-700 hover:bg-primary-50 dark:hover:bg-neutral-800'
                                      } disabled:opacity-50 disabled:cursor-not-allowed`}
                                    >
                                      {isSelected ? 'Wybrano' : 'Wskaż usterkę'}
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Wybór wadliwego komponentu i wymiany */}
                  <div className="p-5 border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50/50 dark:bg-neutral-900/40 space-y-4">
                    <h4 className="text-sm font-bold text-neutral-800 dark:text-neutral-200">
                      Wymiana części w ramach zgłoszenia
                    </h4>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Komponent uszkodzony */}
                      <div>
                        <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase mb-1">
                          Wadliwy komponent
                        </label>
                        <select
                          value={formData.component_id}
                          onChange={handleComponentChange}
                          disabled={effectiveReadOnly}
                          className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 outline-none disabled:opacity-90 disabled:bg-neutral-100/70 dark:disabled:bg-neutral-900/60 disabled:text-neutral-900 dark:disabled:text-neutral-100 disabled:cursor-default"
                        >
                          <option value="">Brak wskazania konkretnej części...</option>
                          {productBOM.map((b, index) => (
                            <option key={`comp-bom-${b.component_id}-${index}`} value={b.component_id}>
                              {b.component?.name || `Komponent #${b.component_id}`}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Nowy numer seryjny do wstawienia */}
                      <div>
                        <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase mb-1">
                          Nowa część zamienna (S/N z magazynu)
                        </label>
                        <select
                          value={formData.replacement_serial_id}
                          onChange={(e) => setFormData(prev => ({ ...prev, replacement_serial_id: e.target.value }))}
                          disabled={!formData.component_id || effectiveReadOnly}
                          className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 outline-none disabled:opacity-90 disabled:bg-neutral-100/70 dark:disabled:bg-neutral-900/60 disabled:text-neutral-900 dark:disabled:text-neutral-100 disabled:cursor-default"
                        >
                          <option value="">Wybierz dostępny numer seryjny...</option>
                          {availableSerials.map((s, index) => (
                            <option key={`avail-serial-${s.id}-${index}`} value={s.id}>
                              {s.serial_number} (status: {s.status})
                            </option>
                          ))}
                        </select>
                        <p className="text-xs text-neutral-500 mt-1">
                          Wybrany numer seryjny zostanie automatycznie zarejestrowany i oznaczony jako zużyty w magazynie.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: WIZYTY SERWISOWE */}
              {activeTab === 'visits' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-neutral-800 dark:text-neutral-200">
                        Harmonogram i historia wyjazdów serwisowych
                      </h4>
                      <p className="text-xs text-neutral-500">Zarządzaj wizytami techników na obiekcie (możliwość wyboru kilku osób)</p>
                    </div>
                    {issueId && !isReadOnly && (
                      <button
                        type="button"
                        onClick={() => setShowAddVisit(!showAddVisit)}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors"
                      >
                        <Plus size={14} />
                        Zaplanuj wizytę
                      </button>
                    )}
                  </div>

                  {!issueId && (
                    <div className="p-4 bg-amber-50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/40 rounded-xl text-xs">
                      Najpierw zapisz zgłoszenie, aby móc planować i zarządzać wizytami serwisowymi.
                    </div>
                  )}

                  {/* Formularz dodawania wizyty */}
                  {showAddVisit && (
                    <div className="p-4 border border-primary-200 dark:border-primary-800/60 bg-primary-50/20 dark:bg-primary-950/20 rounded-xl space-y-3">
                      <h5 className="text-xs font-bold uppercase tracking-wider text-primary-700 dark:text-primary-400">
                        Nowa wizyta serwisowa
                      </h5>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Data</label>
                          <input
                            type="date"
                            value={newVisit.visit_date}
                            onChange={(e) => setNewVisit(prev => ({ ...prev, visit_date: e.target.value }))}
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-white dark:bg-neutral-800"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Status wizyty</label>
                          <select
                            value={newVisit.status}
                            onChange={(e) => setNewVisit(prev => ({ ...prev, status: e.target.value }))}
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-white dark:bg-neutral-800"
                          >
                            <option value="Zaplanowany">Zaplanowany</option>
                            <option value="W trakcie">W trakcie</option>
                            <option value="Zakończony">Zakończony</option>
                          </select>
                        </div>
                      </div>

                      {/* Wybór techników z listy użytkowników */}
                      <div>
                        <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                          Technicy / Serwisanci (wybierz jedną lub więcej osób)
                        </label>
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {users.map((u, index) => {
                            const name = u.full_name || u.username;
                            const isSelected = newVisit.technicians.includes(name);

                            return (
                              <button
                                key={`visit-user-${u.id}-${index}`}
                                type="button"
                                onClick={() => toggleTechnicianForVisit(name)}
                                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs transition-colors ${
                                  isSelected
                                    ? 'bg-primary-600 text-white font-medium'
                                    : 'bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100'
                                }`}
                              >
                                {isSelected && <Check size={12} />}
                                <span>{name}</span>
                              </button>
                            );
                          })}
                        </div>
                        <input
                          type="text"
                          value={newVisit.technicianText}
                          onChange={(e) => setNewVisit(prev => ({ ...prev, technicianText: e.target.value }))}
                          placeholder="Dodatkowe osoby lub serwis zewnętrzny (opcjonalnie)..."
                          className="w-full px-3 py-1.5 text-xs border rounded-lg bg-white dark:bg-neutral-800"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Cel wyjazdu</label>
                        <input
                          type="text"
                          value={newVisit.purpose}
                          onChange={(e) => setNewVisit(prev => ({ ...prev, purpose: e.target.value }))}
                          placeholder="Np. Naprawa uszkodzonego modułu, Przegląd okresowy..."
                          className="w-full px-3 py-1.5 text-xs border rounded-lg bg-white dark:bg-neutral-800"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Notatka / Zadanie</label>
                        <input
                          type="text"
                          value={newVisit.description}
                          onChange={(e) => setNewVisit(prev => ({ ...prev, description: e.target.value }))}
                          placeholder="Dodatkowe informacje..."
                          className="w-full px-3 py-1.5 text-xs border rounded-lg bg-white dark:bg-neutral-800"
                        />
                      </div>
                      <div className="flex justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setShowAddVisit(false)}
                          className="px-3 py-1.5 text-xs text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-700 rounded-lg"
                        >
                          Anuluj
                        </button>
                        <button
                          type="button"
                          onClick={handleAddVisit}
                          className="px-3 py-1.5 text-xs bg-primary-600 text-white rounded-lg hover:bg-primary-700 font-medium"
                        >
                          Zapisz wizytę
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Lista wizyt */}
                  {visits.length === 0 ? (
                    <div className="p-8 text-center text-xs text-neutral-400 border border-dashed border-neutral-200 dark:border-neutral-700 rounded-xl">
                      Brak zarejestrowanych wizyt serwisowych dla tego zgłoszenia.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {visits.map((v, index) => (
                        <div
                          key={`visit-hist-${v.id}-${index}`}
                          className="p-3 border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-neutral-800 flex items-center justify-between text-xs"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-neutral-800 dark:text-neutral-200">{v.technician}</span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300">
                                {v.status}
                              </span>
                              <span className="text-neutral-400">{v.visit_date}</span>
                            </div>
                            {v.purpose && <p className="text-primary-600 dark:text-primary-400 font-medium">Cel: {v.purpose}</p>}
                            {v.description && <p className="text-neutral-600 dark:text-neutral-400">{v.description}</p>}
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowVisitDeleteModal(v.id)}
                            className="p-1.5 text-neutral-400 hover:text-red-600 transition-colors"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: ZAŁĄCZNIKI */}
              {activeTab === 'attachments' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-neutral-800 dark:text-neutral-200">
                        Dokumentacja fotograficzna i załączniki
                      </h4>
                      <p className="text-xs text-neutral-500">Kliknij na zdjęcie, aby powiększyć (in-page fullscreen)</p>
                    </div>
                    {issueId && !isReadOnly && (
                      <div className="flex items-center gap-2">
                        <select
                          value={uploadVisitId}
                          onChange={(e) => setUploadVisitId(e.target.value)}
                          className="px-2 py-1.5 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg bg-neutral-50 dark:bg-neutral-900 outline-none max-w-[150px]"
                        >
                          <option value="">Do zgłoszenia</option>
                          {visits.map((v, index) => (
                            <option key={`visit-opt-${v.id}-${index}`} value={v.id}>Wizyta: {v.visit_date}</option>
                          ))}
                        </select>
                        <label className="cursor-pointer flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors">
                          <Plus size={14} />
                          Dodaj plik / zdjęcie
                          <input
                            type="file"
                            onChange={handleFileUpload}
                            disabled={uploadingFile}
                            className="hidden"
                          />
                        </label>
                      </div>
                    )}
                  </div>

                  {!issueId && (
                    <div className="p-4 bg-amber-50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/40 rounded-xl text-xs">
                      Najpierw zapisz zgłoszenie, aby dodawać zdjęcia i załączniki.
                    </div>
                  )}

                  {attachments.length === 0 ? (
                    <div className="p-8 text-center text-xs text-neutral-400 border border-dashed border-neutral-200 dark:border-neutral-700 rounded-xl">
                      Brak załączników.
                    </div>
                  ) : (
                    <div className="space-y-6">
                      {[null, ...visits.map(v => v.id)].map((vId, vIndex) => {
                        const visitAttachments = attachments.filter(a => a.visit_id === vId || (vId === null && !a.visit_id));
                        if (visitAttachments.length === 0) return null;

                        const visit = vId ? visits.find(v => v.id === vId) : null;
                        
                        return (
                          <div key={vId || `general-visit-${vIndex}`}>
                            <h5 className="text-xs font-bold uppercase tracking-wider text-neutral-500 mb-3 border-b border-neutral-200 dark:border-neutral-700 pb-1">
                              {visit ? `Załączniki: Wizyta z dnia ${visit.visit_date}` : 'Załączniki ogólne (Zgłoszenie)'}
                            </h5>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                              {visitAttachments.map((att, aIndex) => {
                                const isImg = att.file_path && (att.file_path.endsWith('.jpg') || att.file_path.endsWith('.png') || att.file_path.endsWith('.jpeg') || att.file_path.endsWith('.webp'));
                                const url = att.file_path?.startsWith('http') ? att.file_path : `${API_BASE}${att.file_path}`;

                                return (
                                  <div
                                    key={`att-${att.id}-${aIndex}`}
                                    className="p-3 border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-900/50 flex flex-col justify-between group relative overflow-hidden"
                                  >
                                    {isImg ? (
                                      <div
                                        onClick={() => setLightboxImage({ url, name: att.original_name })}
                                        className="w-full h-28 rounded-lg overflow-hidden mb-2 bg-neutral-200 dark:bg-neutral-800 flex items-center justify-center cursor-pointer group-hover:opacity-90 relative"
                                      >
                                        <img src={url} alt={att.original_name} className="w-full h-full object-cover" />
                                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity">
                                          <Maximize2 size={20} />
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="w-full h-28 rounded-lg bg-neutral-200/50 dark:bg-neutral-800 flex items-center justify-center mb-2 text-neutral-400">
                                        <FileText size={32} />
                                      </div>
                                    )}

                                    <div className="text-xs truncate font-medium text-neutral-800 dark:text-neutral-200" title={att.original_name}>
                                      {att.original_name}
                                    </div>

                                    <div className="flex items-center justify-between mt-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                                      <a
                                        href={url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-[11px] text-primary-600 hover:underline flex items-center gap-1"
                                      >
                                        <span>Pełny ekran</span>
                                        <ExternalLink size={10} />
                                      </a>
                                      {!isReadOnly && (
                                        <button
                                          type="button"
                                          onClick={() => setShowAttachmentDeleteModal(att.id)}
                                          className="text-red-500 hover:text-red-600 transition-colors"
                                          title="Usuń"
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 5: PROTOKÓŁ SERWISOWY */}
              {activeTab === 'protocol' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-neutral-800 dark:text-neutral-200">
                        Podgląd Protokołu Serwisowego
                      </h4>
                      <p className="text-xs text-neutral-500">Gotowy do druku i podpisu dokument z wykonanych prac</p>
                    </div>
                    <button
                      type="button"
                      onClick={handlePrintProtocol}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors shadow-sm"
                    >
                      <Printer size={15} />
                      Drukuj / Pobierz PDF
                    </button>
                  </div>

                  {/* Kontener protokołu do wydruku */}
                  <div
                    ref={protocolPrintRef}
                    className="protocol-container p-8 border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-neutral-800 text-slate-900 dark:text-neutral-100 shadow-sm text-xs space-y-6"
                  >
                    {/* Header protokołu */}
                    <div className="protocol-header flex justify-between items-start border-b-2 border-primary-600 pb-4">
                      <div className="protocol-header-left">
                        <div className="protocol-title text-xl font-bold text-slate-900 dark:text-white tracking-tight">PROTOKÓŁ SERWISOWY</div>
                        <div className="protocol-subtitle text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
                          Nr zgłoszenia: <span className="font-semibold text-slate-800 dark:text-neutral-200">{formData.issue_number || `#${issueId || 'NOWE'}`}</span>
                        </div>
                      </div>
                      <div className="protocol-company-info flex items-center gap-3 text-right">
                        <div className="protocol-company-details">
                          <div className="protocol-company-name font-bold text-slate-900 dark:text-white">ETA Gliwice Sp. z o.o.</div>
                          <div className="protocol-company-address text-slate-500 dark:text-neutral-400">ul. Jasna 14, 44-100 Gliwice</div>
                          <div className="protocol-company-date text-slate-500 dark:text-neutral-400">Data wystawienia: {new Date().toLocaleDateString('pl-PL')}</div>
                        </div>
                        <img 
                          src="/ETA-logo-small.png" 
                          alt="ETA Logo" 
                          className="protocol-logo h-10 w-auto object-contain"
                          onError={(e) => { e.target.style.display = 'none'; }}
                        />
                      </div>
                    </div>

                    {/* Klient i Urządzenie */}
                    <div className="protocol-grid grid grid-cols-2 gap-4">
                      <div className="protocol-card p-3 bg-slate-50 dark:bg-neutral-700/30 border border-slate-200 dark:border-neutral-700 rounded-lg">
                        <div className="protocol-card-title text-[10px] uppercase font-bold text-primary-700 dark:text-primary-400 mb-1">Zleceniodawca / Klient</div>
                        <div className="protocol-card-main font-semibold text-slate-900 dark:text-neutral-100">{selectedClient?.company_name || selectedClient?.name || 'Brak danych'}</div>
                        <div className="protocol-card-text text-slate-600 dark:text-neutral-300">{selectedClient?.city} {selectedClient?.address}</div>
                        {selectedClient?.nip && <div className="protocol-card-text text-slate-500 dark:text-neutral-400 mt-0.5">NIP: {selectedClient.nip}</div>}
                        {sourceOrderInfo && (
                          <div className="protocol-card-text text-[11px] text-slate-500 dark:text-neutral-400 mt-1">Zamówienie: {sourceOrderInfo.order_number}</div>
                        )}
                      </div>

                      <div className="protocol-card p-3 bg-slate-50 dark:bg-neutral-700/30 border border-slate-200 dark:border-neutral-700 rounded-lg">
                        <div className="protocol-card-title text-[10px] uppercase font-bold text-primary-700 dark:text-primary-400 mb-1">Dane Urządzenia</div>
                        <div className="protocol-card-main font-semibold text-slate-900 dark:text-neutral-100">{selectedProduct?.name || 'Urządzenie ETA'}</div>
                        <div className="protocol-card-text text-slate-600 dark:text-neutral-300">S/N: {selectedProduct?.serial_number || '-'} | Wyróżnik: {formData.marker || selectedProduct?.marker || '-'}</div>
                        <div className="protocol-card-text text-slate-500 dark:text-neutral-400 mt-0.5">Lokalizacja: {formData.location || selectedProduct?.city || '-'}</div>
                      </div>
                    </div>

                    {/* Szczegóły prac */}
                    <div className="protocol-sections space-y-3">
                      <div className="protocol-section-box p-3 border border-slate-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800">
                        <div className="protocol-section-title text-[10px] uppercase font-bold text-slate-500 dark:text-neutral-400 mb-0.5">Opis usterki</div>
                        <div className="protocol-section-content text-slate-800 dark:text-neutral-200">{formData.description || 'Brak opisu'}</div>
                      </div>

                      <div className="protocol-section-box p-3 border border-slate-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800">
                        <div className="protocol-section-title text-[10px] uppercase font-bold text-slate-500 dark:text-neutral-400 mb-0.5">Diagnoza techniczna</div>
                        <div className="protocol-section-content text-slate-800 dark:text-neutral-200">{formData.diagnosis || 'Czynności diagnostyczne w toku'}</div>
                      </div>

                      <div className="protocol-section-box p-3 border border-slate-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800">
                        <div className="protocol-section-title text-[10px] uppercase font-bold text-slate-500 dark:text-neutral-400 mb-0.5">Wykonane czynności / Rozwiązanie</div>
                        <div className="protocol-section-content text-slate-800 dark:text-neutral-200">{formData.solution || 'Brak wpisu o rozwiązaniu'}</div>
                      </div>

                      {productBOM && productBOM.length > 0 && (
                        <div className="protocol-section-box p-3 border border-slate-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800">
                          <div className="protocol-section-title text-[10px] uppercase font-bold text-slate-500 dark:text-neutral-400 mb-1.5">Wymienione / Użyte części (BOM)</div>
                          <div className="space-y-1 text-slate-800 dark:text-neutral-200">
                            {productBOM.map((part, idx) => (
                              <div key={idx} className="flex justify-between text-[11px] py-0.5 border-b border-slate-100 dark:border-neutral-700/50 last:border-0">
                                <span>{part.name || part.component_name}</span>
                                <span className="text-slate-500 font-mono">Ilość: {part.quantity || 1} {part.unit || 'szt.'}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {visits && visits.length > 0 && (
                        <div className="protocol-section-box p-3 border border-slate-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800">
                          <div className="protocol-section-title text-[10px] uppercase font-bold text-slate-500 dark:text-neutral-400 mb-1.5">Wizyty serwisowe ({visits.length})</div>
                          <div className="space-y-1 text-slate-800 dark:text-neutral-200">
                            {visits.map((v, idx) => (
                              <div key={idx} className="flex justify-between text-[11px] py-0.5 border-b border-slate-100 dark:border-neutral-700/50 last:border-0">
                                <span>{v.visit_date} - {v.description || 'Wizyta serwisowa'}</span>
                                <span className="text-slate-500">{v.technician || v.assigned_to || ''}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Podpisy */}
                    <div className="protocol-signatures pt-10 flex justify-between px-6">
                      <div className="protocol-sig-box text-center w-48 border-t border-dashed border-slate-400 pt-2 text-[11px] text-slate-500">
                        Podpis i pieczęć Serwisanta<br />
                        <span className="protocol-sig-person font-semibold text-slate-700 dark:text-neutral-300">{formData.assigned_to || ''}</span>
                      </div>
                      <div className="protocol-sig-box text-center w-48 border-t border-dashed border-slate-400 pt-2 text-[11px] text-slate-500">
                        Podpis i pieczęć Klienta
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-neutral-100 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-800/50 flex justify-between items-center">
          <div className="text-xs text-neutral-500">
            {issueId && (
              <span>ID zgłoszenia: <span className="font-mono">{issueId}</span></span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {effectiveReadOnly ? (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors"
                >
                  Zamknij
                </button>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors shadow-sm"
                  >
                    <Edit2 size={15} />
                    Edytuj zgłoszenie
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (issueId) {
                      setIsEditing(false);
                      fetchIssueDetails(issueId);
                    } else {
                      onClose();
                    }
                  }}
                  className="px-4 py-2 text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors"
                >
                  {issueId ? 'Anuluj edycję' : 'Anuluj'}
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="flex items-center gap-2 px-5 py-2 text-sm font-medium bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors shadow-sm disabled:opacity-50"
                >
                  <CheckCircle size={16} />
                  {saving ? 'Zapisywanie...' : issueId ? 'Zapisz zmiany' : 'Utwórz zgłoszenie'}
                </button>
              </>
            )}
          </div>
        </div>
      </motion.div>

      {/* Lightbox / Prawie fullscreen dla zdjęć */}
      <AnimatePresence>
        {lightboxImage && (
          <motion.div onClick={(e) => e.stopPropagation()}
            key="issue-lightbox-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 z-60 bg-black/85 backdrop-blur-md flex flex-col items-center justify-center p-4"
          >
            <div 
              onClick={(e) => e.stopPropagation()} 
              className="relative max-w-5xl max-h-[90vh] flex flex-col items-center"
            >
              <div className="w-full flex items-center justify-between pb-3 text-white">
                <span className="text-sm font-medium truncate max-w-md">{lightboxImage.name}</span>
                <div className="flex items-center gap-3">
                  <a
                    href={lightboxImage.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors"
                  >
                    <span>100% Pełny ekran</span>
                    <ExternalLink size={12} />
                  </a>
                  <button
                    onClick={() => setLightboxImage(null)}
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              <img
                src={lightboxImage.url}
                alt={lightboxImage.name}
                className="max-w-full max-h-[80vh] object-contain rounded-xl shadow-2xl border border-white/10"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      </motion.div>
      )}
      </AnimatePresence>

      <GlobalDeleteConfirmationModal
        isOpen={showVisitDeleteModal !== null}
        onClose={() => setShowVisitDeleteModal(null)}
        onConfirm={handleDeleteVisit}
        title="Usuwanie wizyty"
        itemName="Wybrana wizyta"
        entityType="issue-visits"
        entityId={showVisitDeleteModal}
      />

      <GlobalDeleteConfirmationModal
        isOpen={showAttachmentDeleteModal !== null}
        onClose={() => setShowAttachmentDeleteModal(null)}
        onConfirm={handleDeleteAttachment}
        title="Usuwanie załącznika"
        itemName="Wybrany załącznik"
        entityType="issue-attachments"
        entityId={showAttachmentDeleteModal}
      />
    </>
  );
};

export default IssueModal;
