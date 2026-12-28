import React, { useState, useRef, useEffect, useMemo } from 'react';
import useAuthStore from '../store/authStore';
import { motion, AnimatePresence } from 'framer-motion';
import { Printer, Download, RotateCcw, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import html2pdf from 'html2pdf.js';
import {
  DECLARATION_TEMPLATE_LIST,
  detectDeclarationTemplate,
  formatDateForTemplate,
  buildEdfr10State,
  buildEgsl1State,
  DEFAULT_EGSL1_ITEM_NAME
} from '../utils/declarationTemplates';

// Wspólna klasa dla pól edytowalnych bezpośrednio na kartce A4 (identyczny styl jak w Podglądzie Protokołu)
const SHEET_INPUT_CLASS =
  'bg-transparent border border-transparent hover:border-dashed hover:border-neutral-400 focus:border-solid focus:border-primary-500 focus:ring-1 focus:ring-primary-500 rounded px-1 transition-all outline-none';

const SHEET_TEXTAREA_CLASS =
  'w-full bg-transparent border border-transparent hover:border-dashed hover:border-neutral-400 focus:border-solid focus:border-primary-500 focus:ring-1 focus:ring-primary-500 rounded p-1 transition-all outline-none';

// Automatycznie dopasowujący wysokość <textarea> na kartce A4
const AutoTextarea = ({ value, onChange, style, placeholder, className = SHEET_TEXTAREA_CLASS }) => {
  const ref = useRef(null);

  useEffect(() => {
    const adjust = () => {
      if (ref.current) {
        ref.current.style.height = 'auto';
        ref.current.style.height = `${ref.current.scrollHeight}px`;
      }
    };
    adjust();
    const raf = requestAnimationFrame(adjust);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      placeholder={placeholder}
      onChange={onChange}
      className={className}
      style={{
        overflow: 'hidden',
        resize: 'none',
        color: '#000000',
        ...style
      }}
    />
  );
};

// Automatycznie dopasowujący szerokość pikselową <input> do rzeczywistej szerokości tekstu na kartce A4
const AutoWidthInput = ({
  value,
  onChange,
  placeholder = '',
  printFallback,
  title,
  className = SHEET_INPUT_CLASS,
  style = {},
  minPx = 28
}) => {
  const mirrorRef = useRef(null);
  const [widthPx, setWidthPx] = useState(minPx);

  useEffect(() => {
    const measure = () => {
      if (mirrorRef.current) {
        const w = Math.ceil(mirrorRef.current.getBoundingClientRect().width) + 10;
        setWidthPx(Math.max(w, minPx));
      }
    };
    measure();
    const raf = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(raf);
  }, [value, placeholder, minPx, style?.fontSize, style?.fontWeight, style?.fontFamily]);

  return (
    <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'baseline' }}>
      <span
        ref={mirrorRef}
        aria-hidden="true"
        className="no-print"
        style={{
          position: 'fixed',
          top: '-9999px',
          left: '-9999px',
          visibility: 'hidden',
          whiteSpace: 'pre',
          fontFamily: style.fontFamily,
          fontSize: style.fontSize,
          fontWeight: style.fontWeight,
          fontStyle: style.fontStyle,
          letterSpacing: style.letterSpacing
        }}
      >
        {value || placeholder || ' '}
      </span>
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        data-print-fallback={printFallback}
        title={title}
        onChange={onChange}
        className={className}
        style={{
          ...style,
          width: `${widthPx}px`
        }}
      />
    </span>
  );
};

const DeclarationPreviewModal = ({ isOpen, onClose, order, initialProduct = null }) => {
  const sheetRef = useRef(null);

  const [generating, setGenerating] = useState(false);
  const [logoDataUrl, setLogoDataUrl] = useState('/ETA-logo.png');
  const [templateType, setTemplateType] = useState('EDFR-10');
  const [selectedProductId, setSelectedProductId] = useState('');

  const [edfr, setEdfr] = useState(() => buildEdfr10State(null, null));
  const [egsl, setEgsl] = useState(() => buildEgsl1State(null, null));

  // Wczytanie logo ETA do base64 dataURL dla pewnego renderowania w PDF i druku
  useEffect(() => {
    let active = true;
    fetch('/ETA-logo.png')
      .then((res) => (res.ok ? res.blob() : Promise.reject()))
      .then((blob) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          if (active && typeof reader.result === 'string') {
            setLogoDataUrl(reader.result);
          }
        };
        reader.readAsDataURL(blob);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const orderProducts = useMemo(() => {
    return Array.isArray(order?.products) ? order.products : [];
  }, [order]);

  // Inicjalizacja danych przy otwarciu modala
  useEffect(() => {
    if (!isOpen || !order) return;

    const detected = detectDeclarationTemplate(initialProduct, order);
    setTemplateType(detected);

    const defaultProd =
      initialProduct ||
      orderProducts.find((p) =>
        String(p.name || p.marker || '')
          .toUpperCase()
          .includes(detected === 'EGSL-1' ? 'EGSL' : 'EDFR')
      ) ||
      orderProducts[0] ||
      null;

    setSelectedProductId(defaultProd?.id ? String(defaultProd.id) : '');
    setEdfr(buildEdfr10State(order, defaultProd));
    setEgsl(buildEgsl1State(order, defaultProd));
  }, [isOpen, order, initialProduct, orderProducts]);

  const handleSelectProduct = (prodIdStr) => {
    setSelectedProductId(prodIdStr);
    const found = orderProducts.find((p) => String(p.id) === String(prodIdStr)) || null;
    if (!found) return;

    const detected = detectDeclarationTemplate(found, order);
    if (
      String(found.name || found.marker || '')
        .toUpperCase()
        .match(/EDFR|EGSL/)
    ) {
      setTemplateType(detected);
    }

    setEdfr((prev) => ({
      ...prev,
      dateText: found.receipt_date
        ? formatDateForTemplate(found.receipt_date, 'EDFR-10')
        : prev.dateText,
      serialNumber: found.serial_number || '',
      objectName: found.city || found.address || prev.objectName
    }));

    setEgsl((prev) => {
      const sn = found.serial_number || '';
      const symbol = prev.items[0]?.symbol || 'EGSL-1';
      const nextItems = [
        {
          id: `prod-${found.id}`,
          name: prev.items[0]?.name || DEFAULT_EGSL1_ITEM_NAME,
          symbol,
          serialNumber: sn,
          quantity: String(found.total_items || 1)
        }
      ];
      return {
        ...prev,
        dateText: found.receipt_date
          ? formatDateForTemplate(found.receipt_date, 'EGSL-1')
          : prev.dateText,
        items: nextItems,
        declarationNumber: prev.declarationNumberManual
          ? prev.declarationNumber
          : `Nr ${symbol}/${sn || '___/____'}`
      };
    });
  };

  const handleResetDefaults = () => {
    const found =
      orderProducts.find((p) => String(p.id) === String(selectedProductId)) ||
      initialProduct ||
      null;
    if (templateType === 'EDFR-10') {
      setEdfr(buildEdfr10State(order, found));
    } else {
      setEgsl(buildEgsl1State(order, found));
    }
    toast.success('Przywrócono domyślne treści szablonu');
  };

  // Załączniki EDFR-10 (edycja bezpośrednio na kartce)
  const handleEdfrAttachmentChange = (id, field, value) => {
    setEdfr((prev) => ({
      ...prev,
      attachments: prev.attachments.map((att) =>
        att.id === id ? { ...att, [field]: value } : att
      )
    }));
  };

  const handleAddEdfrAttachment = () => {
    setEdfr((prev) => ({
      ...prev,
      attachments: [
        ...prev.attachments,
        {
          id: `edfr-att-${Date.now()}`,
          boldPart: 'T-0000000000v01 Nazwa dokumentu.',
          regularPart: 'Moduł zerowania typu EDFR-10.'
        }
      ]
    }));
  };

  const handleRemoveEdfrAttachment = (id) => {
    setEdfr((prev) => ({
      ...prev,
      attachments: prev.attachments.filter((att) => att.id !== id)
    }));
  };

  // Tabela przedmiotów EGSL-1 (edycja bezpośrednio na kartce)
  const handleEgslItemChange = (id, field, value) => {
    setEgsl((prev) => {
      const updatedItems = prev.items.map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      );
      const first = updatedItems[0];
      const nextDeclNum =
        !prev.declarationNumberManual && first
          ? `Nr ${first.symbol || 'EGSL-1'}/${first.serialNumber || '___/____'}`
          : prev.declarationNumber;

      return {
        ...prev,
        items: updatedItems,
        declarationNumber: nextDeclNum
      };
    });
  };

  const handleAddEgslItem = () => {
    setEgsl((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: `egsl-item-${Date.now()}`,
          name: DEFAULT_EGSL1_ITEM_NAME,
          symbol: 'EGSL-1',
          serialNumber: '',
          quantity: '1'
        }
      ]
    }));
  };

  const handleRemoveEgslItem = (id) => {
    setEgsl((prev) => {
      if (prev.items.length <= 1) return prev;
      return {
        ...prev,
        items: prev.items.filter((item) => item.id !== id)
      };
    });
  };

  // Zamienia wszystkie pola <input> i <textarea> na czysty tekst przy zachowaniu typografii do PDF / druku
  const createPrintableSheetHtml = () => {
    if (!sheetRef.current) return '';
    const clone = sheetRef.current.cloneNode(true);
    clone.style.boxShadow = 'none';

    const originalFields = sheetRef.current.querySelectorAll('input, textarea');
    const clonedFields = clone.querySelectorAll('input, textarea');

    clonedFields.forEach((field, idx) => {
      const orig = originalFields[idx];
      const isTextarea = orig.tagName.toLowerCase() === 'textarea';
      const fallback = orig.getAttribute('data-print-fallback') || '';
      const val = orig.value !== '' ? orig.value : fallback;

      const el = document.createElement(isTextarea || orig.dataset.block === 'true' ? 'div' : 'span');
      el.textContent = val;

      // Kopiowanie stylów typograficznych
      el.style.fontFamily = orig.style.fontFamily || 'inherit';
      el.style.fontSize = orig.style.fontSize || 'inherit';
      el.style.fontWeight = orig.style.fontWeight || 'inherit';
      el.style.fontStyle = orig.style.fontStyle || 'inherit';
      el.style.color = orig.style.color || '#000000';
      el.style.letterSpacing = orig.style.letterSpacing || 'normal';
      el.style.lineHeight = orig.style.lineHeight || 'inherit';
      el.style.textDecoration = orig.style.textDecoration || 'none';
      el.style.textAlign = orig.style.textAlign || 'inherit';
      el.style.textIndent = orig.style.textIndent || '0';

      if (isTextarea) {
        el.style.whiteSpace = 'pre-wrap';
        el.style.width = '100%';
      } else if (orig.dataset.block === 'true') {
        el.style.display = 'block';
        el.style.width = '100%';
      } else {
        el.style.display = 'inline';
        el.style.width = 'auto';
      }

      field.parentNode.replaceChild(el, field);
    });

    // Usunięcie przycisków pomocniczych (.no-print)
    clone.querySelectorAll('.no-print').forEach((el) => {
      if (el.parentNode) el.parentNode.removeChild(el);
    });

    return clone.outerHTML;
  };

  const getPrintableIframe = () => {
    return new Promise((resolve) => {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.width = '794px';
      iframe.style.height = '1120px';
      iframe.style.left = '-9999px';
      iframe.style.top = '0';
      document.body.appendChild(iframe);

      const contentHtml = createPrintableSheetHtml();

      const doc = iframe.contentWindow.document;
      doc.open();
      doc.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8" />
            <title>Deklaracja Zgodności</title>
            <style>
              @page {
                size: A4 portrait;
                margin: 0;
              }
              html, body {
                margin: 0;
                padding: 0;
                width: 794px;
                height: 1118px;
                background: #ffffff;
                color: #000000;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
              }
            </style>
          </head>
          <body>
            ${contentHtml}
          </body>
        </html>
      `);
      doc.close();

      const imgs = Array.from(doc.images || []);
      const waitImages = Promise.all(
        imgs.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise((res) => {
                img.onload = res;
                img.onerror = res;
              })
        )
      );

      waitImages.then(() => {
        setTimeout(() => resolve(iframe), 150);
      });
    });
  };

  const buildPdfFilename = () => {
    const sanitize = (str) =>
      String(str || '')
        .trim()
        .replace(/[\\/:*?"<>|\s]+/g, '_')
        .replace(/^_+|_+$/g, '');

    if (templateType === 'EDFR-10') {
      const snPart = sanitize(edfr.serialNumber) || sanitize(order?.order_number) || 'dokument';
      return `Deklaracja_Zgodnosci_EDFR-10_${snPart}.pdf`;
    }
    const snPart =
      sanitize(egsl.items[0]?.serialNumber) || sanitize(egsl.orderNumber) || 'dokument';
    return `Deklaracja_Zgodnosci_EGSL-1_${snPart}.pdf`;
  };

  const handleSavePdf = () => {
    setGenerating(true);

    setTimeout(async () => {
      let iframe = null;
      try {
        iframe = await getPrintableIframe();
        const element = iframe.contentDocument.getElementById('declaration-a4-sheet');

        const opt = {
          margin: 0,
          filename: buildPdfFilename(),
          image: { type: 'jpeg', quality: 0.99 },
          html2canvas: {
            scale: 2.5,
            useCORS: true,
            logging: false,
            width: 794,
            height: 1118,
            windowWidth: 794,
            backgroundColor: '#ffffff',
            ignoreElements: (el) => {
              if (!el || !el.tagName) return false;
              const tag = el.tagName.toUpperCase();
              return tag === 'STYLE' || (tag === 'LINK' && el.rel === 'stylesheet');
            },
            onclone: (clonedDoc) => {
              clonedDoc.querySelectorAll('style, link[rel="stylesheet"]').forEach((s) => {
                try {
                  s.remove();
                } catch (_) {}
              });
              if (clonedDoc.documentElement) {
                clonedDoc.documentElement.style.backgroundColor = '#ffffff';
                clonedDoc.documentElement.style.margin = '0';
                clonedDoc.documentElement.style.padding = '0';
              }
              if (clonedDoc.body) {
                clonedDoc.body.style.backgroundColor = '#ffffff';
                clonedDoc.body.style.margin = '0';
                clonedDoc.body.style.padding = '0';
              }
              const overlay = clonedDoc.querySelector('.html2pdf__overlay');
              if (overlay) overlay.style.opacity = '1';
              const container = clonedDoc.querySelector('.html2pdf__container');
              if (container) {
                container.style.opacity = '1';
                container.style.visibility = 'visible';
              }
              const sheet = clonedDoc.querySelector('#declaration-a4-sheet');
              if (sheet) {
                sheet.style.boxShadow = 'none';
                sheet.style.opacity = '1';
                sheet.style.visibility = 'visible';
              }
            }
          },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };

        await html2pdf().set(opt).from(element).save();
        toast.success('Plik PDF został pobrany');
        onClose();
      } catch (error) {
        console.error(error);
        toast.error('Błąd podczas generowania deklaracji');
      } finally {
        if (iframe && iframe.parentNode) {
          try {
            iframe.parentNode.removeChild(iframe);
          } catch (_) {}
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
        if (iframe && iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1500);
    } catch (error) {
      console.error(error);
      toast.error('Błąd podczas drukowania');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <AnimatePresence>
      {generating && (
        <div
          key="decl-generating-overlay"
          style={{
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
          }}
        >
          <div
            style={{
              width: '40px',
              height: '40px',
              border: '4px solid rgba(255,255,255,0.2)',
              borderTopColor: '#ffffff',
              borderRadius: '50%',
              animation: 'declSpin 1s linear infinite',
              marginBottom: '16px'
            }}
          >
            <style>{`@keyframes declSpin { to { transform: rotate(360deg); } }`}</style>
          </div>
          <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 'bold', marginBottom: '8px' }}>
            Generowanie dokumentu...
          </h3>
          <p style={{ margin: 0, fontSize: '14px', color: '#cbd5e1' }}>
            Proszę czekać, to może potrwać kilka sekund.
          </p>
        </div>
      )}

      {isOpen && order && (
        <motion.div
          key="declaration-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
          onClick={(e) => {
            if (
              e.target === e.currentTarget &&
              useAuthStore.getState().user?.preferences?.close_modals_on_click_outside
            ) {
              onClose();
            }
          }}
        >
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="bg-white dark:bg-neutral-800 rounded-2xl shadow-xl w-full max-w-5xl flex flex-col h-[95vh]"
          >
            {/* Header identyczny stylistycznie jak w Podglądzie Protokołu */}
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between p-4 border-b border-neutral-200 dark:border-neutral-700 gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-xl font-bold text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
                  <span className="border-b-2 border-primary-500 pb-1">Podgląd Deklaracji</span>
                </h2>

                {/* Przełącznik typu szablonu (EDFR-10 / EGSL-1) */}
                <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-900 p-1 rounded-lg border border-neutral-200 dark:border-neutral-700">
                  {DECLARATION_TEMPLATE_LIST.map((tpl) => {
                    const active = templateType === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setTemplateType(tpl.id)}
                        className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                          active
                            ? 'bg-orange-500 text-white shadow-sm'
                            : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-neutral-800'
                        }`}
                      >
                        {tpl.shortLabel}
                      </button>
                    );
                  })}
                </div>

                {/* Szybki wybór produktu z zamówienia (jeśli przypisano produkty) */}
                {orderProducts.length > 0 && (
                  <select
                    value={selectedProductId}
                    onChange={(e) => handleSelectProduct(e.target.value)}
                    title="Wybierz produkt z zamówienia, aby podstawić jego dane"
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 outline-none focus:ring-2 focus:ring-primary-500 cursor-pointer max-w-[230px]"
                  >
                    <option value="">Produkt: wpisz ręcznie</option>
                    {orderProducts.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.name}
                        {p.serial_number ? ` (SN: ${p.serial_number})` : ''}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={handleResetDefaults}
                  disabled={generating}
                  title="Przywróć domyślne treści szablonu"
                  className="p-1.5 rounded-lg text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors cursor-pointer"
                >
                  <RotateCcw size={16} />
                </button>
              </div>

              <div className="flex items-center gap-2 w-full lg:w-auto">
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={generating}
                  className="flex-1 lg:flex-none flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-green-500 hover:bg-green-600 text-white rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Printer size={16} />
                  Drukuj
                </button>
                <button
                  type="button"
                  onClick={handleSavePdf}
                  disabled={generating}
                  className="flex-1 lg:flex-none flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-blue-500 hover:bg-blue-600 text-white rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Download size={16} />
                  {generating ? 'Generowanie...' : 'Zapisz jako PDF'}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  disabled={generating}
                  className="flex-1 lg:flex-none flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-red-500 hover:bg-red-600 text-white rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  Zamknij
                </button>
              </div>
            </div>

            {/* Obszar roboczy z wyśrodkowaną kartką A4 (jak w Podglądzie Protokołu) */}
            <div className="flex-1 overflow-y-auto p-4 bg-neutral-100 dark:bg-neutral-900 flex justify-center">
              {templateType === 'EDFR-10' ? (
                /* ==================== KARTKA A4: EDFR-10 ==================== */
                <div
                  id="declaration-a4-sheet"
                  ref={sheetRef}
                  className="bg-white text-black shadow-sm h-max"
                  style={{
                    width: '794px',
                    minWidth: '794px',
                    height: '1118px',
                    minHeight: '1118px',
                    backgroundColor: '#ffffff',
                    color: '#111111',
                    boxSizing: 'border-box',
                    padding: '38px 54px 44px 54px',
                    display: 'flex',
                    flexDirection: 'column'
                  }}
                >
                  {/* Nagłówek PONAD ramką dokumentu: nazwa firmy po lewej + logo ETA z napisem GLIWICE po prawej */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '18px',
                      paddingLeft: '2px',
                      paddingRight: '8px'
                    }}
                  >
                    <AutoWidthInput
                      value={edfr.headerCompanyName}
                      onChange={(e) =>
                        setEdfr((p) => ({ ...p, headerCompanyName: e.target.value }))
                      }
                      style={{
                        fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                        fontSize: '21px',
                        fontStyle: 'italic',
                        fontWeight: 700,
                        color: '#766c65',
                        letterSpacing: '0.2px'
                      }}
                    />

                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center'
                      }}
                    >
                      <img
                        src={logoDataUrl}
                        alt="ETA Gliwice"
                        style={{
                          height: '38px',
                          width: 'auto',
                          objectFit: 'contain',
                          display: 'block'
                        }}
                      />
                      <input
                        type="text"
                        value={edfr.headerLogoSubtext}
                        onChange={(e) =>
                          setEdfr((p) => ({ ...p, headerLogoSubtext: e.target.value }))
                        }
                        className={SHEET_INPUT_CLASS}
                        style={{
                          fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                          fontSize: '10.5px',
                          fontWeight: 700,
                          letterSpacing: '1.3px',
                          color: '#766c65',
                          marginTop: '2px',
                          textAlign: 'center',
                          width: '90px',
                          lineHeight: 1.1
                        }}
                      />
                    </div>
                  </div>

                  {/* Podwójna ramka dokumentu */}
                  <div
                    style={{
                      border: '1.5px solid #2b2b2b',
                      padding: '2.5px',
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      boxSizing: 'border-box'
                    }}
                  >
                    <div
                      style={{
                        border: '1px solid #2b2b2b',
                        flex: 1,
                        padding: '28px 44px 36px 44px',
                        display: 'flex',
                        flexDirection: 'column',
                        boxSizing: 'border-box'
                      }}
                    >
                      {/* Miejscowość i data */}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'flex-end',
                          alignItems: 'center',
                          gap: '2px',
                          fontFamily: 'Cambria, Georgia, "Times New Roman", serif',
                          fontSize: '13px',
                          color: '#111111',
                          marginBottom: '40px'
                        }}
                      >
                        <AutoWidthInput
                          value={edfr.city}
                          placeholder="Gliwice"
                          onChange={(e) => setEdfr((p) => ({ ...p, city: e.target.value }))}
                          style={{
                            fontFamily: 'Cambria, Georgia, "Times New Roman", serif',
                            fontSize: '13px',
                            color: '#111111',
                            textAlign: 'right'
                          }}
                        />
                        <span>,</span>
                        <AutoWidthInput
                          value={edfr.dateText}
                          placeholder="DD/MM/RRRR"
                          onChange={(e) => setEdfr((p) => ({ ...p, dateText: e.target.value }))}
                          style={{
                            fontFamily: 'Cambria, Georgia, "Times New Roman", serif',
                            fontSize: '13px',
                            color: '#111111',
                            textAlign: 'center'
                          }}
                        />
                      </div>

                      {/* Tytuł główny */}
                      <div style={{ textAlign: 'center', marginBottom: '14px' }}>
                        <input
                          type="text"
                          data-block="true"
                          value={edfr.documentTitle}
                          onChange={(e) =>
                            setEdfr((p) => ({ ...p, documentTitle: e.target.value }))
                          }
                          className={`w-full ${SHEET_INPUT_CLASS}`}
                          style={{
                            fontFamily: 'Cambria, Georgia, "Times New Roman", serif',
                            fontSize: '23px',
                            fontWeight: 400,
                            letterSpacing: '0.5px',
                            color: '#111111',
                            textAlign: 'center'
                          }}
                        />
                      </div>

                      {/* Ramka z symbolem typu (EDFR-10) */}
                      <div
                        style={{
                          margin: '0 auto 26px auto',
                          border: '1px solid #111111',
                          width: '245px',
                          padding: '3px 10px',
                          textAlign: 'center'
                        }}
                      >
                        <input
                          type="text"
                          data-block="true"
                          value={edfr.typeSymbol}
                          onChange={(e) => setEdfr((p) => ({ ...p, typeSymbol: e.target.value }))}
                          className={`w-full ${SHEET_INPUT_CLASS}`}
                          style={{
                            fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                            fontSize: '13.5px',
                            fontWeight: 700,
                            color: '#111111',
                            textAlign: 'center'
                          }}
                        />
                      </div>

                      {/* Producent */}
                      <div
                        style={{
                          fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                          fontSize: '13.5px',
                          fontStyle: 'italic',
                          lineHeight: 1.38,
                          color: '#111111',
                          marginBottom: '26px'
                        }}
                      >
                        <div>
                          <AutoWidthInput
                            value={edfr.producerHeading}
                            placeholder="Producent:"
                            onChange={(e) =>
                              setEdfr((p) => ({ ...p, producerHeading: e.target.value }))
                            }
                            style={{
                              fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                              fontSize: '13.5px',
                              fontStyle: 'italic',
                              textDecoration: 'underline',
                              color: '#111111'
                            }}
                          />
                        </div>
                        <AutoTextarea
                          value={edfr.producerDetails}
                          onChange={(e) =>
                            setEdfr((p) => ({ ...p, producerDetails: e.target.value }))
                          }
                          style={{
                            fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                            fontSize: '13.5px',
                            fontStyle: 'italic',
                            lineHeight: 1.38,
                            color: '#111111'
                          }}
                        />
                      </div>

                      {/* Główna formuła z pogrubionym typem + numerem seryjnym oraz obiektem */}
                      <div
                        style={{
                          textAlign: 'center',
                          fontFamily: 'Cambria, Georgia, "Times New Roman", serif',
                          fontSize: '14.5px',
                          lineHeight: 1.46,
                          color: '#111111',
                          marginBottom: '26px'
                        }}
                      >
                        <div>
                          <input
                            type="text"
                            data-block="true"
                            value={edfr.statementIntro}
                            onChange={(e) =>
                              setEdfr((p) => ({ ...p, statementIntro: e.target.value }))
                            }
                            className={`w-full ${SHEET_INPUT_CLASS}`}
                            style={{
                              fontFamily: 'Cambria, Georgia, "Times New Roman", serif',
                              fontSize: '14.5px',
                              color: '#111111',
                              textAlign: 'center'
                            }}
                          />
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            justifyContent: 'center',
                            alignItems: 'baseline',
                            gap: '2px',
                            marginTop: '2px'
                          }}
                        >
                          <AutoWidthInput
                            value={edfr.deviceBoldPrefix}
                            onChange={(e) =>
                              setEdfr((p) => ({ ...p, deviceBoldPrefix: e.target.value }))
                            }
                            style={{
                              fontFamily: 'Cambria, Georgia, "Times New Roman", serif',
                              fontSize: '14.5px',
                              fontWeight: 700,
                              color: '#111111'
                            }}
                          />
                          <AutoWidthInput
                            value={edfr.serialNumber}
                            placeholder="007/2026"
                            printFallback="___/____"
                            onChange={(e) =>
                              setEdfr((p) => ({ ...p, serialNumber: e.target.value }))
                            }
                            title="Wpisz numer seryjny urządzenia"
                            className={`${SHEET_INPUT_CLASS} ${
                              !edfr.serialNumber ? 'border-dashed !border-orange-400 bg-orange-50/60' : ''
                            }`}
                            style={{
                              fontFamily: 'Cambria, Georgia, "Times New Roman", serif',
                              fontSize: '14.5px',
                              fontWeight: 700,
                              color: '#111111',
                              textAlign: 'center'
                            }}
                          />
                          <AutoWidthInput
                            value={edfr.objectLabel}
                            onChange={(e) =>
                              setEdfr((p) => ({ ...p, objectLabel: e.target.value }))
                            }
                            style={{
                              fontFamily: 'Cambria, Georgia, "Times New Roman", serif',
                              fontSize: '14.5px',
                              color: '#111111'
                            }}
                          />
                        </div>

                        <div style={{ marginTop: '2px' }}>
                          <input
                            type="text"
                            data-block="true"
                            value={edfr.objectName}
                            placeholder="Wpisz nazwę obiektu (np. Gromnik)"
                            data-print-fallback="...................."
                            onChange={(e) => setEdfr((p) => ({ ...p, objectName: e.target.value }))}
                            className={`w-full ${SHEET_INPUT_CLASS} ${
                              !edfr.objectName ? 'border-dashed !border-orange-400 bg-orange-50/60' : ''
                            }`}
                            style={{
                              fontFamily: 'Cambria, Georgia, "Times New Roman", serif',
                              fontSize: '14.5px',
                              color: '#111111',
                              textAlign: 'center'
                            }}
                          />
                        </div>
                      </div>

                      {/* Wprowadzenie do punktu zgodności */}
                      <div style={{ marginBottom: '14px' }}>
                        <input
                          type="text"
                          data-block="true"
                          value={edfr.clauseIntro}
                          onChange={(e) => setEdfr((p) => ({ ...p, clauseIntro: e.target.value }))}
                          className={`w-full ${SHEET_INPUT_CLASS}`}
                          style={{
                            fontFamily: 'Cambria, Georgia, "Times New Roman", serif',
                            fontSize: '13.5px',
                            color: '#111111',
                            textAlign: 'left'
                          }}
                        />
                      </div>

                      {/* Punkt z myślnikiem (PKP PLK) */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '12px',
                          fontFamily: 'Cambria, Georgia, "Times New Roman", serif',
                          fontSize: '13.5px',
                          lineHeight: 1.38,
                          color: '#111111',
                          marginBottom: '30px'
                        }}
                      >
                        <span style={{ flexShrink: 0, paddingTop: '4px' }}>–</span>
                        <AutoTextarea
                          value={edfr.conformityText}
                          onChange={(e) =>
                            setEdfr((p) => ({ ...p, conformityText: e.target.value }))
                          }
                          style={{
                            fontFamily: 'Cambria, Georgia, "Times New Roman", serif',
                            fontSize: '13.5px',
                            lineHeight: 1.38,
                            color: '#111111'
                          }}
                        />
                      </div>

                      {/* Warunki techniczne eksploatacji */}
                      <div style={{ marginBottom: '20px', lineHeight: 1.4 }}>
                        <input
                          type="text"
                          data-block="true"
                          value={edfr.conditionsHeading}
                          onChange={(e) =>
                            setEdfr((p) => ({ ...p, conditionsHeading: e.target.value }))
                          }
                          className={`w-full ${SHEET_INPUT_CLASS}`}
                          style={{
                            fontFamily: 'Cambria, Georgia, "Times New Roman", serif',
                            fontSize: '13.5px',
                            color: '#111111'
                          }}
                        />
                        <input
                          type="text"
                          data-block="true"
                          value={edfr.conditionsValue}
                          onChange={(e) =>
                            setEdfr((p) => ({ ...p, conditionsValue: e.target.value }))
                          }
                          className={`w-full ${SHEET_INPUT_CLASS}`}
                          style={{
                            fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                            fontSize: '13.5px',
                            fontStyle: 'italic',
                            color: '#111111'
                          }}
                        />
                      </div>

                      {/* Wykaz załączników */}
                      <div
                        style={{
                          fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                          fontSize: '13.5px',
                          fontStyle: 'italic',
                          lineHeight: 1.42,
                          color: '#111111'
                        }}
                      >
                        <input
                          type="text"
                          data-block="true"
                          value={edfr.attachmentsHeading}
                          onChange={(e) =>
                            setEdfr((p) => ({ ...p, attachmentsHeading: e.target.value }))
                          }
                          className={`w-full ${SHEET_INPUT_CLASS}`}
                          style={{
                            fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                            fontSize: '13.5px',
                            fontStyle: 'italic',
                            color: '#111111'
                          }}
                        />

                        {edfr.attachments.map((att) => (
                          <div
                            key={att.id}
                            className="group"
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                          >
                            <AutoWidthInput
                              value={att.boldPart}
                              onChange={(e) =>
                                handleEdfrAttachmentChange(att.id, 'boldPart', e.target.value)
                              }
                              style={{
                                fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                                fontSize: '13px',
                                fontStyle: 'italic',
                                fontWeight: 700,
                                color: '#111111'
                              }}
                            />
                            <input
                              type="text"
                              value={att.regularPart}
                              onChange={(e) =>
                                handleEdfrAttachmentChange(att.id, 'regularPart', e.target.value)
                              }
                              className={`flex-1 ${SHEET_INPUT_CLASS}`}
                              style={{
                                fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                                fontSize: '13px',
                                fontStyle: 'italic',
                                color: '#111111'
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => handleRemoveEdfrAttachment(att.id)}
                              className="no-print opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-700 p-0.5 transition-opacity cursor-pointer"
                              title="Usuń załącznik"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        ))}

                        <div className="no-print" style={{ marginTop: '6px' }}>
                          <button
                            type="button"
                            onClick={handleAddEdfrAttachment}
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-normal not-italic bg-green-500 hover:bg-green-600 text-white rounded transition-colors cursor-pointer"
                          >
                            <Plus size={12} /> Dodaj załącznik
                          </button>
                        </div>
                      </div>

                      {/* Dolna przestrzeń na pieczęcie i podpis */}
                      <div style={{ flex: 1 }} />
                    </div>
                  </div>
                </div>
              ) : (
                /* ==================== KARTKA A4: EGSL-1 ==================== */
                <div
                  id="declaration-a4-sheet"
                  ref={sheetRef}
                  className="bg-white text-black shadow-sm h-max"
                  style={{
                    width: '794px',
                    minWidth: '794px',
                    height: '1118px',
                    minHeight: '1118px',
                    backgroundColor: '#ffffff',
                    color: '#000000',
                    boxSizing: 'border-box',
                    padding: '34px 40px 36px 40px',
                    display: 'flex',
                    flexDirection: 'column'
                  }}
                >
                  {/* Podwójna ramka na całą stronę */}
                  <div
                    style={{
                      border: '1.5px solid #2b2b2b',
                      padding: '2.5px',
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      boxSizing: 'border-box'
                    }}
                  >
                    <div
                      style={{
                        border: '1px solid #2b2b2b',
                        flex: 1,
                        padding: '36px 52px 42px 52px',
                        display: 'flex',
                        flexDirection: 'column',
                        boxSizing: 'border-box',
                        fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                        color: '#000000'
                      }}
                    >
                      {/* Górny wiersz wewnątrz ramki: Logo ETA po lewej + miejscowość i data po prawej */}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          marginBottom: '6px'
                        }}
                      >
                        <img
                          src={logoDataUrl}
                          alt="ETA Gliwice"
                          style={{
                            height: '46px',
                            width: 'auto',
                            objectFit: 'contain',
                            marginLeft: '10px',
                            display: 'block'
                          }}
                        />
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '2px',
                            fontSize: '14px',
                            marginTop: '22px'
                          }}
                        >
                          <AutoWidthInput
                            value={egsl.city}
                            placeholder="Gliwice"
                            onChange={(e) => setEgsl((p) => ({ ...p, city: e.target.value }))}
                            style={{
                              fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                              fontSize: '14px',
                              color: '#000000',
                              textAlign: 'right'
                            }}
                          />
                          <span>,</span>
                          <AutoWidthInput
                            value={egsl.dateText}
                            placeholder="D.MM.RRRR"
                            onChange={(e) => setEgsl((p) => ({ ...p, dateText: e.target.value }))}
                            style={{
                              fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                              fontSize: '14px',
                              color: '#000000',
                              textAlign: 'center'
                            }}
                          />
                        </div>
                      </div>

                      {/* Wyśrodkowane dane firmy ETA Gliwice */}
                      <div style={{ marginBottom: '18px' }}>
                        <AutoTextarea
                          value={egsl.companyHeaderLines}
                          onChange={(e) =>
                            setEgsl((p) => ({ ...p, companyHeaderLines: e.target.value }))
                          }
                          style={{
                            fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                            fontSize: '14px',
                            fontWeight: 700,
                            lineHeight: 1.38,
                            textAlign: 'center',
                            color: '#000000'
                          }}
                        />
                      </div>

                      {/* Tytuł główny */}
                      <div style={{ textAlign: 'center', marginBottom: '10px' }}>
                        <input
                          type="text"
                          data-block="true"
                          value={egsl.documentTitle}
                          onChange={(e) =>
                            setEgsl((p) => ({ ...p, documentTitle: e.target.value }))
                          }
                          className={`w-full ${SHEET_INPUT_CLASS}`}
                          style={{
                            fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                            fontSize: '25px',
                            fontWeight: 400,
                            letterSpacing: '0.4px',
                            textAlign: 'center',
                            color: '#000000'
                          }}
                        />
                      </div>

                      {/* Ramka z numerem deklaracji */}
                      <div
                        style={{
                          margin: '0 auto 30px auto',
                          border: '1px solid #000000',
                          padding: '3px 20px',
                          minWidth: '280px',
                          textAlign: 'center'
                        }}
                      >
                        <input
                          type="text"
                          data-block="true"
                          value={egsl.declarationNumber}
                          onChange={(e) =>
                            setEgsl((p) => ({
                              ...p,
                              declarationNumber: e.target.value,
                              declarationNumberManual: true
                            }))
                          }
                          className={`w-full ${SHEET_INPUT_CLASS}`}
                          style={{
                            fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                            fontSize: '20px',
                            fontWeight: 400,
                            textAlign: 'center',
                            color: '#000000'
                          }}
                        />
                      </div>

                      {/* Pierwsza tabela: Zamawiający / Dostawca / Szczegóły */}
                      <table
                        style={{
                          width: '100%',
                          borderCollapse: 'collapse',
                          marginBottom: '30px',
                          fontSize: '14px',
                          lineHeight: 1.35
                        }}
                      >
                        <tbody>
                          <tr>
                            <td
                              style={{
                                border: '1px solid #000000',
                                padding: '4px 8px',
                                width: '19%',
                                verticalAlign: 'top',
                                textAlign: 'left'
                              }}
                            >
                              {egsl.buyerLabel}
                            </td>
                            <td
                              style={{
                                border: '1px solid #000000',
                                padding: '4px 8px',
                                verticalAlign: 'top',
                                textAlign: 'left'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <span>Firma:</span>
                                <input
                                  type="text"
                                  value={egsl.buyerCompany}
                                  onChange={(e) =>
                                    setEgsl((p) => ({ ...p, buyerCompany: e.target.value }))
                                  }
                                  className={`flex-1 ${SHEET_INPUT_CLASS}`}
                                  style={{
                                    fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                                    fontSize: '14px',
                                    color: '#000000'
                                  }}
                                />
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <span>Adres:</span>
                                <input
                                  type="text"
                                  value={egsl.buyerAddress}
                                  onChange={(e) =>
                                    setEgsl((p) => ({ ...p, buyerAddress: e.target.value }))
                                  }
                                  className={`flex-1 ${SHEET_INPUT_CLASS}`}
                                  style={{
                                    fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                                    fontSize: '14px',
                                    color: '#000000'
                                  }}
                                />
                              </div>
                            </td>
                          </tr>
                          <tr>
                            <td
                              style={{
                                border: '1px solid #000000',
                                padding: '4px 8px',
                                verticalAlign: 'top',
                                textAlign: 'left'
                              }}
                            >
                              {egsl.supplierLabel}
                            </td>
                            <td
                              style={{
                                border: '1px solid #000000',
                                padding: '4px 8px',
                                verticalAlign: 'top',
                                textAlign: 'left'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <span>Firma:</span>
                                <input
                                  type="text"
                                  value={egsl.supplierCompany}
                                  onChange={(e) =>
                                    setEgsl((p) => ({ ...p, supplierCompany: e.target.value }))
                                  }
                                  className={`flex-1 ${SHEET_INPUT_CLASS}`}
                                  style={{
                                    fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                                    fontSize: '14px',
                                    color: '#000000'
                                  }}
                                />
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <span>Adres:</span>
                                <input
                                  type="text"
                                  value={egsl.supplierAddress}
                                  onChange={(e) =>
                                    setEgsl((p) => ({ ...p, supplierAddress: e.target.value }))
                                  }
                                  className={`flex-1 ${SHEET_INPUT_CLASS}`}
                                  style={{
                                    fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                                    fontSize: '14px',
                                    color: '#000000'
                                  }}
                                />
                              </div>
                            </td>
                          </tr>
                          <tr>
                            <td
                              style={{
                                border: '1px solid #000000',
                                padding: '4px 8px',
                                verticalAlign: 'top',
                                textAlign: 'left'
                              }}
                            >
                              {egsl.detailsLabel}
                            </td>
                            <td
                              style={{
                                border: '1px solid #000000',
                                padding: '4px 8px',
                                verticalAlign: 'top',
                                textAlign: 'left'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <span>Nr zamówienia:</span>
                                <input
                                  type="text"
                                  value={egsl.orderNumber}
                                  placeholder="np. 169/26"
                                  data-print-fallback="—"
                                  onChange={(e) =>
                                    setEgsl((p) => ({ ...p, orderNumber: e.target.value }))
                                  }
                                  className={`flex-1 ${SHEET_INPUT_CLASS}`}
                                  style={{
                                    fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                                    fontSize: '14px',
                                    color: '#000000'
                                  }}
                                />
                              </div>
                            </td>
                          </tr>
                        </tbody>
                      </table>

                      {/* Sekcja Dotyczy + tabela przedmiotów */}
                      <div style={{ marginBottom: '24px', fontSize: '14px', lineHeight: 1.35 }}>
                        <div style={{ fontWeight: 700, marginBottom: '2px' }}>
                          {egsl.concerningHeading}
                        </div>
                        <table
                          style={{
                            width: '100%',
                            borderCollapse: 'collapse',
                            fontSize: '14px'
                          }}
                        >
                          <thead>
                            <tr>
                              <th
                                style={{
                                  border: '1px solid #000000',
                                  padding: '3px 8px',
                                  width: '28%',
                                  textAlign: 'left',
                                  fontWeight: 400
                                }}
                              >
                                Nazwa przedmiotu
                              </th>
                              <th
                                style={{
                                  border: '1px solid #000000',
                                  padding: '3px 8px',
                                  width: '24%',
                                  textAlign: 'left',
                                  fontWeight: 400
                                }}
                              >
                                Symbol
                              </th>
                              <th
                                style={{
                                  border: '1px solid #000000',
                                  padding: '3px 8px',
                                  width: '28%',
                                  textAlign: 'left',
                                  fontWeight: 400
                                }}
                              >
                                Nr fabryczny/seryjny
                              </th>
                              <th
                                style={{
                                  border: '1px solid #000000',
                                  padding: '3px 8px',
                                  width: '20%',
                                  textAlign: 'left',
                                  fontWeight: 400
                                }}
                              >
                                Ilość
                              </th>
                              {egsl.items.length > 1 && (
                                <th
                                  className="no-print"
                                  style={{
                                    border: '1px solid #000000',
                                    padding: '3px 6px',
                                    width: '36px',
                                    textAlign: 'center',
                                    fontWeight: 400
                                  }}
                                >
                                  Akcje
                                </th>
                              )}
                            </tr>
                          </thead>
                          <tbody>
                            {egsl.items.map((item) => (
                              <tr key={item.id}>
                                <td
                                  style={{
                                    border: '1px solid #000000',
                                    padding: '4px 6px',
                                    verticalAlign: 'top',
                                    textAlign: 'left'
                                  }}
                                >
                                  <AutoTextarea
                                    value={item.name}
                                    onChange={(e) =>
                                      handleEgslItemChange(item.id, 'name', e.target.value)
                                    }
                                    style={{
                                      fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                                      fontSize: '14px',
                                      lineHeight: 1.35,
                                      color: '#000000'
                                    }}
                                  />
                                </td>
                                <td
                                  style={{
                                    border: '1px solid #000000',
                                    padding: '4px 6px',
                                    verticalAlign: 'top',
                                    textAlign: 'left'
                                  }}
                                >
                                  <input
                                    type="text"
                                    data-block="true"
                                    value={item.symbol}
                                    onChange={(e) =>
                                      handleEgslItemChange(item.id, 'symbol', e.target.value)
                                    }
                                    className={`w-full ${SHEET_INPUT_CLASS}`}
                                    style={{
                                      fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                                      fontSize: '14px',
                                      color: '#000000'
                                    }}
                                  />
                                </td>
                                <td
                                  style={{
                                    border: '1px solid #000000',
                                    padding: '4px 6px',
                                    verticalAlign: 'top',
                                    textAlign: 'left'
                                  }}
                                >
                                  <input
                                    type="text"
                                    data-block="true"
                                    value={item.serialNumber}
                                    placeholder="004/2026"
                                    data-print-fallback="___/____"
                                    onChange={(e) =>
                                      handleEgslItemChange(item.id, 'serialNumber', e.target.value)
                                    }
                                    className={`w-full ${SHEET_INPUT_CLASS} ${
                                      !item.serialNumber
                                        ? 'border-dashed !border-orange-400 bg-orange-50/60'
                                        : ''
                                    }`}
                                    style={{
                                      fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                                      fontSize: '14px',
                                      color: '#000000'
                                    }}
                                  />
                                </td>
                                <td
                                  style={{
                                    border: '1px solid #000000',
                                    padding: '4px 6px',
                                    verticalAlign: 'top',
                                    textAlign: 'left'
                                  }}
                                >
                                  <input
                                    type="text"
                                    data-block="true"
                                    value={item.quantity}
                                    onChange={(e) =>
                                      handleEgslItemChange(item.id, 'quantity', e.target.value)
                                    }
                                    className={`w-full ${SHEET_INPUT_CLASS}`}
                                    style={{
                                      fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                                      fontSize: '14px',
                                      color: '#000000'
                                    }}
                                  />
                                </td>
                                {egsl.items.length > 1 && (
                                  <td
                                    className="no-print"
                                    style={{
                                      border: '1px solid #000000',
                                      padding: '4px',
                                      verticalAlign: 'top',
                                      textAlign: 'center'
                                    }}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveEgslItem(item.id)}
                                      className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                                      title="Usuń pozycję"
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>

                        <div
                          className="no-print"
                          style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px' }}
                        >
                          <button
                            type="button"
                            onClick={handleAddEgslItem}
                            className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-green-500 hover:bg-green-600 text-white rounded transition-colors cursor-pointer"
                          >
                            <Plus size={14} /> Dodaj pozycję
                          </button>
                        </div>
                      </div>

                      {/* Formuła "Na podstawie Protokołu Odbiorczego..." */}
                      <div>
                        <AutoTextarea
                          value={egsl.basisStatement}
                          onChange={(e) =>
                            setEgsl((p) => ({ ...p, basisStatement: e.target.value }))
                          }
                          style={{
                            fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                            fontSize: '14px',
                            lineHeight: 1.45,
                            textIndent: '42px',
                            color: '#000000'
                          }}
                        />
                      </div>

                      {/* Miejsce na pieczęć i czytelny podpis na dole po prawej */}
                      <div
                        style={{
                          marginTop: 'auto',
                          marginBottom: '68px',
                          alignSelf: 'flex-end',
                          width: '260px',
                          fontSize: '14px'
                        }}
                      >
                        <div style={{ textAlign: 'right', letterSpacing: '0.8px' }}>
                          {egsl.signatureDots}
                        </div>
                        <div style={{ marginTop: '6px' }}>
                          <input
                            type="text"
                            data-block="true"
                            value={egsl.signatureLabel}
                            onChange={(e) =>
                              setEgsl((p) => ({ ...p, signatureLabel: e.target.value }))
                            }
                            className={`w-full ${SHEET_INPUT_CLASS}`}
                            style={{
                              fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
                              fontSize: '14px',
                              textAlign: 'right',
                              color: '#000000'
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default DeclarationPreviewModal;
