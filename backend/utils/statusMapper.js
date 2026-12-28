/**
 * Mapowanie statusów zamówienia (1-8 lub string) na statusy produktu (1-5):
 * 
 * Zamówienie:
 * 1 - Otwarty                  -> 1 - W Produkcji
 * 2 - Potwierdzony             -> 1 - W Produkcji
 * 3 - W trakcie realizacji     -> 1 - W Produkcji
 * 4 - Wyprodukowany            -> 2 - Gotowe (Magazyn)
 * 5 - Wysłano                  -> 3 - Wysłane
 * 6 - Dostarczone              -> 4 - Zainstalowane
 * 7 - Anulowany                -> 1 - W Produkcji (lub 2 jeśli magazyn)
 * 8 - Zakończony               -> 4 - Zainstalowane
 */
export function mapOrderStatusToProductStatus(orderStatus, hasReceiptDate = false, hasDeliveryDate = false, isStock = false) {
  if (hasReceiptDate) return 'Zainstalowane';
  const s = String(orderStatus ?? '').trim();
  const lower = s.toLowerCase();

  if (lower === '8' || lower === 'zakończony' || lower.includes('zakończon')) return 'Zakończony';
  if (lower === '6' || lower === 'dostarczone' || lower.includes('dostarczon') || lower.includes('zainstalowan') || lower.includes('odebran')) return 'Zainstalowane';
  if (lower === '5' || lower === 'wysłano' || lower.includes('wysłan') || hasDeliveryDate) return 'Wysłano';
  if (lower === '4' || lower === 'wyprodukowany' || lower.includes('wyprodukowan') || isStock) return 'Wyprodukowany';
  if (lower === '3' || lower === 'w trakcie realizacji' || lower.includes('realizacj')) return 'W trakcie realizacji';
  if (lower === '2' || lower === 'potwierdzony' || lower.includes('potwierdzon')) return 'Potwierdzony';
  if (lower === '1' || lower === 'otwarty' || lower.includes('otwart')) return 'Otwarty';
  if (lower === '7' || lower === 'anulowany' || lower.includes('anulowan')) return 'Anulowany';

  return s || 'W trakcie realizacji';
}

export const PRODUCT_STATUS_NAMES = {
  1: 'W Produkcji',
  2: 'Gotowe (Magazyn)',
  3: 'Wysłane',
  4: 'Zainstalowane',
  5: 'Serwis'
};

export const ORDER_STATUS_MAP = {
  '1': 'Otwarty',
  '2': 'Potwierdzony',
  '3': 'W trakcie realizacji',
  '4': 'Wyprodukowany',
  '5': 'Wysłano',
  '6': 'Dostarczone',
  '7': 'Anulowany',
  '8': 'Zakończony'
};
