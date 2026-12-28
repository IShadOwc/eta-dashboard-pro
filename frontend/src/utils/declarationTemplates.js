// Konfiguracja i funkcje pomocnicze dla generatora Deklaracji Zgodności (EDFR-10, EGSL-1 i przyszłych typów)

export const DECLARATION_TEMPLATE_LIST = [
  {
    id: 'EDFR-10',
    label: 'EDFR-10 — Deklaracja zgodności z typem',
    shortLabel: 'EDFR-10',
    description: 'Moduł zerowania typu EDFR-10 (PKP PLK)'
  },
  {
    id: 'EGSL-1',
    label: 'EGSL-1 — Deklaracja zgodności',
    shortLabel: 'EGSL-1',
    description: 'Szafa Licznika Osi Frauscher EGSL-1'
  }
];

/**
 * Formatuje datę YYYY-MM-DD (lub obiekt Date) zgodnie ze stylem danego szablonu:
 * - EDFR-10: DD/MM/YYYY (np. 02/10/2026)
 * - EGSL-1:  D.MM.YYYY  (np. 9.10.2026)
 */
export function formatDateForTemplate(dateInput, templateId = 'EDFR-10') {
  let year, month, day;

  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateInput.trim())) {
    const [y, m, d] = dateInput.trim().slice(0, 10).split('-').map(Number);
    year = y;
    month = m;
    day = d;
  } else {
    const dt = dateInput instanceof Date && !isNaN(dateInput.getTime()) ? dateInput : new Date();
    year = dt.getFullYear();
    month = dt.getMonth() + 1;
    day = dt.getDate();
  }

  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');

  if (templateId === 'EGSL-1') {
    return `${day}.${mm}.${year}`;
  }
  return `${dd}/${mm}/${year}`;
}

/**
 * Zwraca datę w formacie YYYY-MM-DD dla kontrolki <input type="date">
 */
export function toIsoDateInput(dateInput) {
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateInput.trim()) && !dateInput.startsWith('0000')) {
    return dateInput.trim().slice(0, 10);
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Automatycznie rozpoznaje typ szablonu na podstawie wybranego produktu lub zamówienia.
 */
export function detectDeclarationTemplate(product, order) {
  const checkStr = (str) => {
    if (!str) return null;
    const s = String(str).toUpperCase();
    if (s.includes('EGSL')) return 'EGSL-1';
    if (s.includes('EDFR')) return 'EDFR-10';
    return null;
  };

  if (product) {
    const fromProd = checkStr(product.name) || checkStr(product.marker) || checkStr(product.description);
    if (fromProd) return fromProd;
  }

  if (Array.isArray(order?.products)) {
    for (const p of order.products) {
      const match = checkStr(p.name) || checkStr(p.marker);
      if (match) return match;
    }
  }

  const fromOrder = checkStr(order?.configuration) || checkStr(order?.name);
  if (fromOrder) return fromOrder;

  return 'EDFR-10';
}

/**
 * Buduje początkowy stan formularza dla szablonu EDFR-10.
 */
export function buildEdfr10State(order, selectedProduct) {
  const products = Array.isArray(order?.products) ? order.products : [];
  const prod =
    selectedProduct ||
    products.find((p) => String(p.name || p.marker || '').toUpperCase().includes('EDFR')) ||
    products[0] ||
    null;

  const rawDate = prod?.receipt_date || order?.reception_date || new Date();
  const isoDate = toIsoDateInput(rawDate);

  const objectCandidate =
    prod?.city ||
    order?.city ||
    prod?.address ||
    order?.address ||
    order?.name ||
    '';

  return {
    city: 'Gliwice',
    isoDate,
    dateText: formatDateForTemplate(isoDate, 'EDFR-10'),
    headerCompanyName: 'ETA Gliwice Sp. z o.o.',
    headerLogoSubtext: 'GLIWICE',
    documentTitle: 'DEKLARACJA ZGODNOŚCI Z TYPEM',
    typeSymbol: 'EDFR-10',
    producerHeading: 'Producent:',
    producerDetails: 'ETA Gliwice Sp. z o.o.\nUl. Jasna 14\n44-100 Gliwice',
    statementIntro: 'deklaruje na własną odpowiedzialność, że następujący egzemplarz urządzenia',
    deviceBoldPrefix: 'Moduł zerowania typu: EDFR-10 nr',
    serialNumber: prod?.serial_number || '',
    objectLabel: 'przeznaczony do zabudowy na obiekcie:',
    objectName: objectCandidate,
    clauseIntro: 'którego dotyczy niniejsza deklaracja:',
    conformityText:
      'jest zgodny z typem urządzenia dopuszczonym do stosowania na liniach kolejowych zarządzanych przez PKP Polskie Linie Kolejowe S.A. na podstawie dokumentu Dopuszczenie do stosowania nr. D/IST/12/2025 z dnia 19/05/2025 r.',
    conditionsHeading: 'Warunki techniczne eksploatacji:',
    conditionsValue: 'Dokumentacja techniczno-ruchowa',
    attachmentsHeading: 'Wykaz załączników:',
    attachments: [
      {
        id: 'edfr-att-1',
        boldPart: 'T-2024031100v04 Dokumentacja Techniczno – Ruchowa.',
        regularPart: 'Moduł zerowania typu EDFR-10.'
      },
      {
        id: 'edfr-att-2',
        boldPart: 'T-2024032800v01 Warunki Techniczne i Wykonania i Odbioru.',
        regularPart: 'Moduł zerowania typu EDFR-10.'
      },
      {
        id: 'edfr-att-3',
        boldPart: 'T-2022111400v06 Koncepcja.',
        regularPart: 'Moduł Zerowania typu EDFR-10.'
      }
    ]
  };
}

export const DEFAULT_EGSL1_ITEM_NAME =
  'Szafa Licznika Osi\nFrauscher\nw wykonaniu dla\nurządzeń\nprzekaźnikowych –\n2 kasety BGT';

/**
 * Buduje początkowy stan formularza dla szablonu EGSL-1.
 */
export function buildEgsl1State(order, selectedProduct) {
  const products = Array.isArray(order?.products) ? order.products : [];
  const egslProducts = products.filter((p) =>
    String(p.name || p.marker || '').toUpperCase().includes('EGSL')
  );

  const primaryProd =
    selectedProduct ||
    egslProducts[0] ||
    products[0] ||
    null;

  const rawDate = primaryProd?.receipt_date || order?.reception_date || new Date();
  const isoDate = toIsoDateInput(rawDate);

  const client = order?.client || null;
  const buyerCompany =
    client?.company_name || client?.name || 'Frauscher Polska Sp. z o.o.';
  const clientAddrParts = [client?.address, client?.city].filter(Boolean).join(', ');
  const buyerAddress =
    clientAddrParts || 'ul. Przemysłowa 10, 40-020 Katowice';

  const primarySerial = primaryProd?.serial_number || '';
  const symbol = 'EGSL-1';

  const sourceItems = selectedProduct
    ? [selectedProduct]
    : egslProducts.length > 0
      ? egslProducts
      : primaryProd
        ? [primaryProd]
        : [null];

  const items = sourceItems.map((p, idx) => ({
    id: p?.id ? `prod-${p.id}` : `item-${idx}-${Date.now()}`,
    name: DEFAULT_EGSL1_ITEM_NAME,
    symbol: symbol,
    serialNumber: p?.serial_number || '',
    quantity: String(p?.total_items || 1)
  }));

  return {
    city: 'Gliwice',
    isoDate,
    dateText: formatDateForTemplate(isoDate, 'EGSL-1'),
    companyHeaderLines:
      'ETA Gliwice Sp. z o.o.\n44-100 Gliwice, ul. Jasna 14\nTel. 32 307 07 74, biuro@etagliwice.pl',
    documentTitle: 'DEKLARACJA ZGODNOŚCI',
    declarationNumber: `Nr ${symbol}/${primarySerial || '___/____'}`,
    declarationNumberManual: false,
    buyerLabel: 'Zamawiający',
    buyerCompany,
    buyerAddress,
    supplierLabel: 'Dostawca',
    supplierCompany: 'Eta Gliwice Sp. z o.o.',
    supplierAddress: 'ul. Jasna 14, 44-100 Gliwice',
    detailsLabel: 'Szczegóły',
    orderNumber: order?.order_number || '',
    concerningHeading: 'Dotyczy:',
    items,
    basisStatement:
      'Na podstawie Protokołu Odbiorczego deklaruję zgodność szafy EGSL-1 z opisem technicznym nr dokumentu T-2019102801v03 oraz z przedmiotem zamówienia.',
    signatureDots: '.....................................................',
    signatureLabel: 'Data, czytelny podpis'
  };
}
