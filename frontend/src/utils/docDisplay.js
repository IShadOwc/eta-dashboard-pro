// Wyświetlanie tytułu i typu dokumentu z uwzględnieniem starych importów (legacy),
// w których pola `title` i `document_type` zostały zapisane odwrotnie.
// Funkcja działa WYŁĄCZNIE na poziomie wyświetlania – nie modyfikuje danych w bazie.

// Standardowy typ ma format "T - Dokumenty techniczne" (prefiks literowy + myślnik).
const STANDARD_TYPE_REGEX = /^[A-Z]{1,3}\s+-\s+/;

export const isStandardDocType = (type) => STANDARD_TYPE_REGEX.test((type || '').trim());

/**
 * Zwraca { title, type } do wyświetlenia.
 * Jeśli `document_type` nie jest standardowym typem (np. zawiera pełną nazwę dokumentu),
 * traktujemy rekord jako legacy i zamieniamy wartości miejscami.
 */
export const getDocDisplay = (doc) => {
  if (!doc) return { title: '', type: '' };
  const rawTitle = doc.title || '';
  const rawType = (doc.document_type || '').trim();

  if (rawType && !isStandardDocType(rawType)) {
    return { title: rawType, type: rawTitle, swapped: true };
  }
  return { title: rawTitle, type: rawType, swapped: false };
};

const parseVersionNumber = (verStr) => {
  if (!verStr || typeof verStr !== 'string') return -1;
  const match = verStr.trim().match(/^v?(\d+(?:\.\d+)?)$/i);
  return match ? parseFloat(match[1]) : -1;
};

const extractVersionFromText = (text) => {
  if (!text || typeof text !== 'string') return null;
  // Szukaj sufiksu wersji np. P-2026091500v02 lub _v02 / .v02
  const match = text.trim().match(/(?:[A-Z]+-\d{6,12}|[_\-.])(v\d{2,3})(?:$|[.\-_])/i) || text.trim().match(/(v\d{2,3})$/i);
  if (match && match[1]) {
    const num = match[1].substring(1);
    return `v${num.padStart(2, '0')}`;
  }
  return null;
};

/**
 * Zwraca faktyczną, aktualną wersję dokumentu (np. 'v02') na podstawie:
 * 1) najnowszej wersji w historii `doc.versions` (posortowanej od najnowszej),
 * 2) pola `doc.current_version`,
 * 3) sufiksu wersji w `doc.document_number` (np. P-2026091500v02) lub nazwie pliku.
 */
export const getDocVersion = (doc) => {
  if (!doc) return 'v00';

  // 1. Najnowsza wersja z tablicy doc.versions (posortowana malejąco po dacie utworzenia i ID)
  let latestVerStr = null;
  if (Array.isArray(doc.versions) && doc.versions.length > 0) {
    const sorted = [...doc.versions].sort((a, b) => {
      const timeDiff = new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      if (timeDiff !== 0) return timeDiff;
      return (b.id || 0) - (a.id || 0);
    });
    // Preferuj wersje nieodrzucone jako korekta (chyba że wszystkie mają status rejected)
    const activeVersions = sorted.filter(v => v.status !== 'rejected');
    const pool = activeVersions.length > 0 ? activeVersions : sorted;
    latestVerStr = (pool[0]?.version_string || '').trim() || null;

    // Jeśli kilka wersji ma ten sam timestamp (np. z migracji), sprawdź najwyższy numer wersji w puli
    for (const v of pool) {
      const vStr = (v.version_string || '').trim();
      if (parseVersionNumber(vStr) > parseVersionNumber(latestVerStr)) {
        latestVerStr = vStr;
      }
    }
  }

  // 2. Pole current_version z rekordu dokumentu
  const curVerStr = (doc.current_version || '').trim() || null;

  // 3. Wersja zaszyta w numerze dokumentu (np. T-2025031200v03)
  const docNumVerStr = extractVersionFromText(doc.document_number);

  // 4. Wersja zaszyta w ścieżce / nazwie pliku
  const fileVerStr = extractVersionFromText(doc.original_name) || extractVersionFromText(doc.file_path);

  const candidates = [latestVerStr, curVerStr, docNumVerStr, fileVerStr].filter(Boolean);
  if (candidates.length === 0) return 'v00';

  // Jeśli mamy wersję z historii i nie jest to domyślne 'v00', sprawdź czy numer dokumentu / current_version nie wskazuje wyższej wersji
  let best = latestVerStr || curVerStr || docNumVerStr || fileVerStr || 'v00';
  let bestNum = parseVersionNumber(best);

  for (const cand of candidates) {
    const candNum = parseVersionNumber(cand);
    if (best.toLowerCase() === 'v00' && cand.toLowerCase() !== 'v00') {
      best = cand;
      bestNum = candNum;
    } else if (candNum > bestNum) {
      best = cand;
      bestNum = candNum;
    }
  }

  return best || 'v00';
};

