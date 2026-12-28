import React, { useState, useRef, useEffect } from 'react';

import useAuthStore from '../store/authStore';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Printer, Download, Trash2, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import html2pdf from 'html2pdf.js';
import api from '../api/axios';

const ProtocolPreviewModal = ({ isOpen, onClose, order, initialProducts, client, recipient, onSuccess }) => {
  const protocolRef = useRef(null);
  
  const [generating, setGenerating] = useState(false);
  
  const [sender, setSender] = useState("ETA Gliwice Sp. z o.o.\nul. Jasna 14\n44-100 Gliwice");
  const [recipientText, setRecipientText] = useState("");
  const [locationText, setLocationText] = useState("");
  const [orderDateText, setOrderDateText] = useState("");
  const [creationDateText, setCreationDateText] = useState("");
  const [items, setItems] = useState([]);

  useEffect(() => {
    if (isOpen && order) {
      const actualRecipient = recipient || order.recipient;
      const actualClient = client || order.client;
      
      setRecipientText(actualRecipient ? actualRecipient.name : (actualClient ? actualClient.name : ''));
      setLocationText(actualRecipient ? actualRecipient.name : (actualClient ? actualClient.name : ''));
      
      const initialDate = order.order_date || new Date().toISOString().split('T')[0];
      setOrderDateText(initialDate);
      setCreationDateText(initialDate);
      
      const productsToMap = initialProducts || order.products || [];
      const mappedItems = productsToMap.map((p, idx) => ({
        id: p.id || `temp-${idx}`,
        name: p.name || '',
        quantity: p.total_items || 1,
        serial_number: p.serial_number || '',
        notes: ''
      }));
      setItems(mappedItems);
    }
  }, [isOpen, order, initialProducts, client, recipient]);

  

  const handleAddItem = () => {
    setItems(prev => [...prev, {
      id: `new-${Date.now()}`,
      name: '',
      quantity: 1,
      serial_number: '',
      notes: ''
    }]);
  };

  const handleRemoveItem = (idToRemove) => {
    setItems(prev => prev.filter(item => item.id !== idToRemove));
  };

  const handleItemChange = (id, field, value) => {
    setItems(prev => prev.map(item => item.id === id ? { ...item, [field]: value } : item));
  };

  const createIframeContent = () => {
    const clone = protocolRef.current.cloneNode(true);
    
    const originalInputs = protocolRef.current.querySelectorAll('input, textarea');
    const cloneInputs = clone.querySelectorAll('input, textarea');
    
    cloneInputs.forEach((input, index) => {
      const originalInput = originalInputs[index];
      let val = originalInput.value;
      if (!val && originalInput.placeholder) {
          val = originalInput.placeholder;
      }
      
      const span = document.createElement('span');
      span.textContent = val;
      
      span.style.fontWeight = originalInput.style.fontWeight || 'normal';
      span.style.textAlign = originalInput.style.textAlign || 'left';
      span.style.width = originalInput.style.width || 'auto';
      span.style.display = 'inline-block';
      
      if (input.tagName.toLowerCase() === 'textarea') {
        span.style.whiteSpace = 'pre-wrap';
      }
      
      input.parentNode.replaceChild(span, input);
    });

    const noPrintEls = clone.querySelectorAll('.no-print');
    noPrintEls.forEach(el => el.parentNode.removeChild(el));

    const contentEditables = clone.querySelectorAll('[contenteditable]');
    contentEditables.forEach(el => {
      el.removeAttribute('contenteditable');
      el.style.outline = 'none';
    });

    return clone.innerHTML;
  };

  const getPrintableIframe = () => {
    return new Promise((resolve) => {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'absolute';
      iframe.style.width = '210mm';
      iframe.style.top = '-9999px';
      document.body.appendChild(iframe);
      
      const content = createIframeContent();
      
      const doc = iframe.contentWindow.document;
      doc.open();
      doc.write(`
        <html>
          <head>
            <style>
              body { 
                font-family: Arial, Helvetica, sans-serif; 
                color: #000; 
                background: #fff;
                font-size: 13px;
                margin: 0;
                padding: 20px;
              }
              table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
              th, td { border: 1px solid #000; padding: 6px; text-align: center; }
              th { background-color: #f3f4f6; font-weight: bold; }
              h3 { font-size: 18px; letter-spacing: 2px; font-weight: bold; margin: 0; }
              .break-avoid { break-inside: avoid; }
            </style>
          </head>
          <body>
            <div id="pdf-content">
              ${content}
            </div>
          </body>
        </html>
      `);
      doc.close();
      
      setTimeout(() => {
        resolve(iframe);
      }, 250);
    });
  };

  const handleSavePdf = () => {
    setGenerating(true);
    
    setTimeout(async () => {
      let iframe = null;
      try {
        iframe = await getPrintableIframe();
        const element = iframe.contentDocument.getElementById('pdf-content');
        
        const opt = {
          margin:       10,
          filename:     `Protokol_Przekazania_${order.order_number.replace(/\//g, '_')}.pdf`,
          image:        { type: 'jpeg', quality: 0.98 },
          html2canvas:  {
            scale: 2,
            useCORS: true,
            logging: false,
            backgroundColor: '#ffffff',
            ignoreElements: (el) => {
              if (!el || !el.tagName) return false;
              const tag = el.tagName.toUpperCase();
              return tag === 'STYLE' || (tag === 'LINK' && el.rel === 'stylesheet');
            },
            onclone: (clonedDoc) => {
              clonedDoc.querySelectorAll('style, link[rel="stylesheet"]').forEach((s) => {
                try { s.remove(); } catch (_) {}
              });
              if (clonedDoc.documentElement) {
                clonedDoc.documentElement.style.backgroundColor = '#ffffff';
                clonedDoc.documentElement.style.color = '#1f2937';
              }
              if (clonedDoc.body) {
                clonedDoc.body.style.backgroundColor = '#ffffff';
                clonedDoc.body.style.color = '#1f2937';
              }
              const overlay = clonedDoc.querySelector('.html2pdf__overlay');
              if (overlay) overlay.style.opacity = '1';
              const container = clonedDoc.querySelector('.html2pdf__container');
              if (container) {
                container.style.opacity = '1';
                container.style.visibility = 'visible';
              }
              const content = clonedDoc.querySelector('#pdf-content');
              if (content) {
                content.style.opacity = '1';
                content.style.visibility = 'visible';
              }
              const printReset = clonedDoc.createElement('style');
              printReset.textContent = `
                body { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; font-size: 13px; margin: 0; padding: 20px; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
                th, td { border: 1px solid #000; padding: 6px; text-align: center; }
                th { background-color: #f3f4f6; font-weight: bold; }
                h3 { font-size: 18px; letter-spacing: 2px; font-weight: bold; margin: 0; }
                .break-avoid { break-inside: avoid; }
              `;
              if (clonedDoc.head) {
                clonedDoc.head.appendChild(printReset);
              }
            }
          },
          jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' },
          pagebreak:    { mode: ['css', 'legacy'], avoid: ['tr', '.break-avoid'] }
        };

        await html2pdf().set(opt).from(element).save();
        
        if (iframe && iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
        toast.success("Plik PDF został pobrany");
        onClose();
      } catch (error) {
        toast.error("Błąd podczas generowania protokołu");
        console.error(error);
      } finally {
        if (iframe && iframe.parentNode) {
          try { iframe.parentNode.removeChild(iframe); } catch (_) {}
        }
        setGenerating(false);
      }
    }, 100);
  };

  const handlePrint = async () => {
    setGenerating(true);
    try {
      const iframe = await getPrintableIframe();
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      setTimeout(() => {
        document.body.removeChild(iframe);
      }, 1000);
    } catch (error) {
      console.error(error);
      toast.error("Błąd podczas drukowania");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <AnimatePresence>
      {generating && (
        <div key="generating-overlay" style={{
          position: 'fixed',
          inset: 0,
          zIndex: 999999,
          backgroundColor: '#0f172a',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#ffffff',
          fontFamily: 'system-ui, -apple-system, sans-serif'
        }}>
          <div style={{
            width: '40px', height: '40px', 
            border: '4px solid rgba(255,255,255,0.2)', 
            borderTopColor: '#ffffff',
            borderRadius: '50%',
            animation: 'spin 1s linear infinite',
            marginBottom: '16px'
          }}>
            <style id="overlay-style">{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          </div>
          <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 'bold', marginBottom: '8px' }}>
            Generowanie dokumentu...
          </h3>
          <p style={{ margin: 0, fontSize: '14px', color: '#cbd5e1' }}>
            Proszę czekać, to może potrwać kilka sekund.
          </p>
        </div>
      )}
      {(isOpen && order) && (
      <motion.div 
        key="protocol-modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" 
        onClick={(e) => { if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) onClose(); }}
      >
        <motion.div onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="bg-white dark:bg-neutral-800 rounded-2xl shadow-xl w-full max-w-5xl flex flex-col h-[95vh]"
        >
          {/* Header */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 border-b border-neutral-200 dark:border-neutral-700 gap-4">
            <h2 className="text-xl font-bold text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
              <span className="border-b-2 border-primary-500 pb-1">Podgląd Protokołu</span>
            </h2>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                onClick={handlePrint}
                disabled={generating}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-green-500 hover:bg-green-600 text-white rounded-lg transition-colors disabled:opacity-50"
              >
                <Printer size={16} />
                Drukuj
              </button>
              <button
                onClick={handleSavePdf}
                disabled={generating}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-blue-500 hover:bg-blue-600 text-white rounded-lg transition-colors disabled:opacity-50"
              >
                <Download size={16} />
                {generating ? 'Generowanie...' : 'Zapisz jako PDF'}
              </button>
              <button
                onClick={onClose}
                disabled={generating}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-red-500 hover:bg-red-600 text-white rounded-lg transition-colors disabled:opacity-50"
              >
                Zamknij
              </button>
            </div>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-4 bg-neutral-100 dark:bg-neutral-900 flex justify-center">
            
            {/* Kartka A4 (mniej więcej) */}
            <div 
              ref={protocolRef}
              className="bg-white text-black p-8 shadow-sm w-full max-w-[210mm] min-h-[297mm] h-max"
              style={{ fontFamily: 'sans-serif', boxSizing: 'border-box' }}
            >
              <div id="protocol-preview">
                {/* Header (Logo + info) */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '40px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    <h2 style={{ color: '#e03a3c', margin: 0, fontSize: '24px', fontStyle: 'italic', fontWeight: 'bold' }}>ETA Gliwice sp. z o.o.</h2>
                    
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px' }}>
                      <span>Dotyczy zamówienia {order.name} z dnia</span>
                      <input type="text" value={orderDateText} onChange={e => setOrderDateText(e.target.value)} style={{ width: '75px', textAlign: 'center' }} className="bg-transparent border border-transparent hover:border-dashed hover:border-neutral-300 focus:border-solid focus:border-primary-500 focus:ring-1 focus:ring-primary-500 rounded px-1 transition-all outline-none" />
                      <span>.</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '20px' }}>
                    <img src="/ETA-logo.png" alt="ETA Logo" style={{ height: '50px', objectFit: 'contain' }} onError={(e) => e.target.style.display = 'none'} />
                    
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px' }}>
                      <span>Gliwice,</span>
                      <input type="text" value={creationDateText} onChange={e => setCreationDateText(e.target.value)} style={{ width: '75px', textAlign: 'center' }} className="bg-transparent border border-transparent hover:border-dashed hover:border-neutral-300 focus:border-solid focus:border-primary-500 focus:ring-1 focus:ring-primary-500 rounded px-1 transition-all outline-none" />
                    </div>
                  </div>
                </div>

                <div style={{ textAlign: 'center', marginBottom: '40px' }}>
                  <h3 style={{ margin: 0, fontSize: '18px', letterSpacing: '2px', fontWeight: 'bold' }}>PROTOKÓŁ PRZEKAZANIA</h3>
                  <div style={{ margin: '5px 0 0 0', fontSize: '12px', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '4px' }}>
                    dla zamówienia nr {order.order_number} z dnia
                    <input type="text" value={orderDateText} onChange={e => setOrderDateText(e.target.value)} style={{ width: '75px', textAlign: 'center' }} className="bg-transparent border border-transparent hover:border-dashed hover:border-neutral-300 focus:border-solid focus:border-primary-500 focus:ring-1 focus:ring-primary-500 rounded px-1 transition-all outline-none" />
                    .
                  </div>
                </div>

                {/* Dane stron */}
                <div style={{ marginBottom: '25px', fontSize: '14px', lineHeight: '1.5' }}>
                  <p style={{ fontWeight: 'bold', textDecoration: 'underline', marginBottom: '4px' }}>Przekazujący:</p>
                  <textarea 
                    value={sender} 
                    onChange={e => setSender(e.target.value)}
                    rows={3}
                    style={{ fontWeight: 'bold', resize: 'vertical' }}
                    className="w-full bg-transparent border border-transparent hover:border-dashed hover:border-neutral-300 focus:border-solid focus:border-primary-500 focus:ring-1 focus:ring-primary-500 rounded p-1 transition-all outline-none"
                  />
                </div>

                <div style={{ marginBottom: '25px', fontSize: '14px', lineHeight: '1.5' }}>
                  <p style={{ fontWeight: 'bold', textDecoration: 'underline', marginBottom: '4px' }}>Odbierający:</p>
                  <input 
                    type="text" 
                    value={recipientText} 
                    onChange={e => setRecipientText(e.target.value)}
                    style={{ fontWeight: 'bold' }}
                    className="w-full bg-transparent border border-transparent hover:border-dashed hover:border-neutral-300 focus:border-solid focus:border-primary-500 focus:ring-1 focus:ring-primary-500 rounded p-1 transition-all outline-none"
                  />
                </div>

                <div style={{ marginBottom: '30px', fontSize: '14px', lineHeight: '1.5' }}>
                  <p style={{ fontWeight: 'bold', textDecoration: 'underline', marginBottom: '4px' }}>Miejsce dostarczenia materiałów:</p>
                  <input 
                    type="text" 
                    value={locationText} 
                    onChange={e => setLocationText(e.target.value)}
                    style={{ fontWeight: 'bold' }}
                    className="w-full bg-transparent border border-transparent hover:border-dashed hover:border-neutral-300 focus:border-solid focus:border-primary-500 focus:ring-1 focus:ring-primary-500 rounded p-1 transition-all outline-none"
                  />
                </div>

                {/* Tabela produktów */}
                <div style={{ marginBottom: '20px' }}>
                  <p style={{ fontWeight: 'bold', textDecoration: 'underline', marginBottom: '10px', fontSize: '14px' }}>Wykaz przekazanych materiałów:</p>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'center' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f3f4f6' }}>
                        <th style={{ border: '1px solid #000', padding: '8px', width: '8%' }}>Lp.</th>
                        <th style={{ border: '1px solid #000', padding: '8px', width: '35%' }}>Nazwa elementu</th>
                        <th style={{ border: '1px solid #000', padding: '8px', width: '12%' }}>Ilość</th>
                        <th style={{ border: '1px solid #000', padding: '8px', width: '25%' }}>Numer seryjny</th>
                        <th style={{ border: '1px solid #000', padding: '8px', width: '20%' }}>Uwagi</th>
                        <th className="no-print" style={{ border: '1px solid #000', padding: '8px', width: '40px' }}>Akcje</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.length > 0 ? items.map((p, index) => (
                        <tr key={p.id}>
                          <td style={{ border: '1px solid #000', padding: '4px 8px' }}>{index + 1}</td>
                          <td style={{ border: '1px solid #000', padding: '4px' }}>
                            <input type="text" value={p.name} onChange={e => handleItemChange(p.id, 'name', e.target.value)} style={{ textAlign: 'left' }} className="w-full bg-transparent border border-transparent hover:border-dashed hover:border-neutral-300 focus:border-solid focus:border-primary-500 focus:ring-1 focus:ring-primary-500 rounded p-1 transition-all outline-none" />
                          </td>
                          <td style={{ border: '1px solid #000', padding: '4px' }}>
                            <input type="text" value={p.quantity} onChange={e => handleItemChange(p.id, 'quantity', e.target.value)} style={{ textAlign: 'center' }} className="w-full bg-transparent border border-transparent hover:border-dashed hover:border-neutral-300 focus:border-solid focus:border-primary-500 focus:ring-1 focus:ring-primary-500 rounded p-1 transition-all outline-none" />
                          </td>
                          <td style={{ border: '1px solid #000', padding: '4px' }}>
                            <input type="text" value={p.serial_number} onChange={e => handleItemChange(p.id, 'serial_number', e.target.value)} style={{ textAlign: 'center' }} className="w-full bg-transparent border border-transparent hover:border-dashed hover:border-neutral-300 focus:border-solid focus:border-primary-500 focus:ring-1 focus:ring-primary-500 rounded p-1 transition-all outline-none" />
                          </td>
                          <td style={{ border: '1px solid #000', padding: '4px' }}>
                            <input type="text" value={p.notes} placeholder="Brak" onChange={e => handleItemChange(p.id, 'notes', e.target.value)} style={{ textAlign: 'center' }} className="w-full bg-transparent border border-transparent hover:border-dashed hover:border-neutral-300 focus:border-solid focus:border-primary-500 focus:ring-1 focus:ring-primary-500 rounded p-1 transition-all outline-none" />
                          </td>
                          <td className="no-print" style={{ border: '1px solid #000', padding: '4px' }}>
                            <button onClick={() => handleRemoveItem(p.id)} className="text-red-500 hover:text-red-700 p-1" title="Usuń pozycję">
                              <Trash2 size={16} />
                            </button>
                          </td>
                        </tr>
                      )) : (
                        <tr>
                          <td colSpan="6" style={{ border: '1px solid #000', padding: '16px' }}>Brak materiałów</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                  
                  <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
                    <button onClick={handleAddItem} className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-green-500 hover:bg-green-600 text-white rounded transition-colors">
                      <Plus size={14} /> Dodaj pozycję
                    </button>
                  </div>
                </div>

                {/* Podpisy i Stopka - trzymane razem */}
                <div className="break-avoid">
                  {/* Podpisy */}
                  <div style={{ display: 'flex', justifyContent: 'space-around', marginTop: '60px', fontSize: '14px' }}>
                    <div style={{ textAlign: 'center', width: '200px' }}>
                      <p style={{ marginBottom: '50px' }}>Przekazujący:</p>
                      <hr style={{ border: 'none', borderBottom: '1px solid #000', margin: '0 auto', width: '100%' }} />
                    </div>
                    <div style={{ textAlign: 'center', width: '200px' }}>
                      <p style={{ marginBottom: '50px' }}>Odbierający:</p>
                      <hr style={{ border: 'none', borderBottom: '1px solid #000', margin: '0 auto', width: '100%' }} />
                    </div>
                  </div>

                  <div style={{ textAlign: 'center', marginTop: '40px', fontSize: '12px', fontWeight: 'bold' }}>
                    Proszę przesłać zeskanowany, podpisany dokument na adres e-mail: jacek.stelmach@etagliwice.pl
                  </div>
                  
                  {/* FOOTER */}
                  <div className="protocol-footer" style={{ borderTop: '1px solid #000', marginTop: '20px', paddingTop: '10px', display: 'flex', fontSize: '11px', lineHeight: '1.5' }}>
                    <div style={{ flex: 1, outline: 'none' }} contentEditable suppressContentEditableWarning>
                      ETA Gliwice sp. z o.o.<br/>
                      44-100 Gliwice<br/>
                      ul. Jasna 14<br/>
                      Tel: 32 307 07 74<br/>
                      <a href="http://www.etagliwice.pl" style={{ color: '#000', textDecoration: 'none' }}>www.etagliwice.pl</a><br/>
                      <a href="mailto:biuro@etagliwice.pl" style={{ color: '#000', textDecoration: 'underline' }}>biuro@etagliwice.pl</a>
                    </div>
                    <div style={{ flex: 2, paddingLeft: '20px', outline: 'none' }} contentEditable suppressContentEditableWarning>
                      KRS: 0000414387 NIP: 631-264-51-35 REGON: 242881651<br/>
                      Kapitał zakładowy 50 000,00 zł<br/>
                      Konto BNP Paribas Bank Polska S.A.<br/>
                      nr 40 1750 0012 0000 0000 2352 8479<br/>
                      Energetyka, Telekomunikacja, Automatyka kolejowa
                    </div>
                  </div>
                </div>

              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>
      )}
    </AnimatePresence>
  );
};

export default ProtocolPreviewModal;
