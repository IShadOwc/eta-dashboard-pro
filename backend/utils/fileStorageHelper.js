import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import logger from './logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const UPLOADS_ROOT = path.resolve(__dirname, '../uploads');
export const ORDERS_UPLOADS_DIR = path.join(UPLOADS_ROOT, 'orders');
export const PRODUCTS_UPLOADS_DIR = path.join(UPLOADS_ROOT, 'products');
export const ISSUES_UPLOADS_DIR = path.join(UPLOADS_ROOT, 'issues');
export const SOFTWARE_UPLOADS_DIR = path.join(UPLOADS_ROOT, 'software');
export const QA_UPLOADS_DIR = path.join(UPLOADS_ROOT, 'qa_tests');

for (const dir of [UPLOADS_ROOT, ORDERS_UPLOADS_DIR, PRODUCTS_UPLOADS_DIR, ISSUES_UPLOADS_DIR, SOFTWARE_UPLOADS_DIR, QA_UPLOADS_DIR]) {
  if (!fs.existsSync(dir)) {
    try { fs.mkdirSync(dir, { recursive: true }); } catch {}
  }
}

/**
 * Naprawia błędnie zdekodowane polskie znaki (mojibake UTF-8 odczytane jako latin1 / Windows-1252,
 * np. "NowySÄ…cz" -> "NowySącz", "ProtokÃ³Å_przekazania" -> "Protokół_przekazania", "moduÅ_" -> "moduł_").
 */
export function fixMojibake(input) {
  if (!input || typeof input !== 'string') return '';
  let s = input;

  // 1. Jawne mapowanie najczęstszych sekwencji mojibake (zarówno z Windows-1252 jak i z utraconym drugim bajtem C1)
  const explicitPairs = [
    // Małe litery
    ['Ä…', 'ą'], ['Ä\u0085', 'ą'],
    ['Ä‡', 'ć'], ['Ä\u0087', 'ć'],
    ['Ä™', 'ę'], ['Ä\u0099', 'ę'],
    ['Å‚', 'ł'], ['Å\u0082', 'ł'],
    ['Å„', 'ń'], ['Å\u0084', 'ń'],
    ['Ã³', 'ó'], ['Ã\u00b3', 'ó'],
    ['Å›', 'ś'], ['Å\u009b', 'ś'],
    ['Åº', 'ź'], ['Å\u00ba', 'ź'],
    ['Å¼', 'ż'], ['Å\u00bc', 'ż'],
    // Wielkie litery
    ['Ä„', 'Ą'], ['Ä\u0084', 'Ą'],
    ['Ä†', 'Ć'], ['Ä\u0086', 'Ć'],
    ['Ä˜', 'Ę'], ['Ä\u0098', 'Ę'],
    ['Å\u0081', 'Ł'],
    ['Åƒ', 'Ń'], ['Å\u0083', 'Ń'],
    ['Ã“', 'Ó'], ['Ã\u0093', 'Ó'],
    ['Åš', 'Ś'], ['Å\u009a', 'Ś'],
    ['Å¹', 'Ź'], ['Å\u00b9', 'Ź'],
    ['Å»', 'Ż'], ['Å\u00bb', 'Ż'],
    // Podwójnie zakodowane lub uszkodzone sekwencje z __
    ['zam__wienie', 'zamowienie'],
    ['zam__wienia', 'zamowienia'],
    ['zdj__cia', 'zdjecia'],
  ];

  for (const [bad, good] of explicitPairs) {
    if (s.includes(bad)) {
      s = s.split(bad).join(good);
    }
  }

  // 2. Próba konwersji bufora latin1 -> utf8 dla pozostałych sekwencji dwubajtowych UTF-8 w zakresie latin1
  if (/[\u00c2-\u00df][\u0080-\u00bf]/.test(s)) {
    try {
      const converted = Buffer.from(s, 'latin1').toString('utf8');
      if (!converted.includes('\uFFFD')) {
        s = converted;
      }
    } catch {}
  }

  // 3. Naprawa przypadków, gdzie drugi bajt 'ł' (0x82 w UTF-8: C5 82 -> 'Å' + 0x82) został wycięty lub sklejony z '_'
  // W języku polskim znak 'Å' nie występuje samodzielnie; np. "moduÅ_" -> "moduł_", "ProtokoÅ_" -> "Protokoł_"
  if (s.includes('Å')) {
    s = s.replace(/Å(?=[_\-.\s]|$|[A-Za-z0-9])/g, 'ł');
  }
  if (s.includes('Ä')) {
    s = s.replace(/Ä(?=[_\-.\s]|$|[A-Za-z0-9])/g, 'ą');
  }

  return s;
}

/**
 * Zamienia polskie znaki diakrytyczne na bezpieczne odpowiedniki ASCII (a, c, e, l, n, o, s, z).
 */
export function transliteratePolish(input) {
  if (!input || typeof input !== 'string') return '';
  const map = {
    'ą': 'a', 'ć': 'c', 'ę': 'e', 'ł': 'l', 'ń': 'n', 'ó': 'o', 'ś': 's', 'ź': 'z', 'ż': 'z',
    'Ą': 'A', 'Ć': 'C', 'Ę': 'E', 'Ł': 'L', 'Ń': 'N', 'Ó': 'O', 'Ś': 'S', 'Ź': 'Z', 'Ż': 'Z'
  };
  return fixMojibake(input)
    .replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, ch => map[ch] || ch)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Bezpieczna nazwa katalogu (np. "zamowienie_176a_RB", "produkt_15_EGSL").
 */
export function sanitizeFolderName(name, fallback = 'inne') {
  if (!name) return fallback;
  const clean = transliteratePolish(String(name))
    .replace(/[^a-zA-Z0-9_\-.]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clean || fallback;
}

/**
 * Bezpieczna nazwa pliku:
 * - naprawia krzaczki z polskimi znakami (latin1 -> utf8 -> ASCII bez ogonków)
 * - opcjonalnie usuwa prefiks timestampu multera (np. "1794483175647-")
 * - zamienia spacje i znaki specjalne na '_'
 */
export function sanitizeFileName(rawName, { stripTimestamp = true } = {}) {
  if (!rawName) return `plik_${Date.now()}`;
  let base = path.basename(String(rawName).replace(/\\/g, '/'));
  try {
    base = decodeURIComponent(base);
  } catch {}

  base = fixMojibake(base);

  let timestampPrefix = '';
  const tsMatch = base.match(/^(\d{10,14})[-_]+(.*)$/);
  if (tsMatch) {
    if (!stripTimestamp) {
      timestampPrefix = `${tsMatch[1]}-`;
    }
    base = tsMatch[2];
  }

  const ext = path.extname(base);
  const nameWithoutExt = path.basename(base, ext);

  const cleanName = transliteratePolish(nameWithoutExt)
    .replace(/[^a-zA-Z0-9_\-.]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '') || 'dokument';

  const cleanExt = transliteratePolish(ext)
    .replace(/[^a-zA-Z0-9.]+/g, '')
    .toLowerCase();

  return `${timestampPrefix}${cleanName}${cleanExt}`;
}

/**
 * Wyciąga 13-cyfrowy prefiks timestampu z nazwy pliku (jeśli istnieje).
 */
export function extractTimestampPrefix(filePathOrName) {
  if (!filePathOrName) return null;
  const base = path.basename(String(filePathOrName).replace(/\\/g, '/'));
  const m = base.match(/^(\d{10,14})[-_]/);
  return m ? m[1] : null;
}

/**
 * Dzieli wartość pola plikowego (rozdzieloną przecinkiem lub znakiem '|') na czystą tablicę ścieżek.
 */
export function splitFilePaths(rawVal) {
  if (!rawVal || typeof rawVal !== 'string') return [];
  const sep = rawVal.includes('|') ? '|' : ',';
  return rawVal
    .split(sep)
    .map(s => s.trim())
    .filter(Boolean);
}

/**
 * Zwraca unikalną, niekolizyjną nazwę pliku w docelowym katalogu (zabezpieczenie przed nadpisaniem).
 * Jeśli plik o nazwie `fileName` już istnieje na dysku lub jest zarezerwowany w `reservedLowerSet`,
 * dopisuje kolejny sufiks liczbowy (_2, _3, ...).
 */
export function resolveUniqueFileName(destDir, fileName, reservedLowerSet = null) {
  const ext = path.extname(fileName);
  const base = path.basename(fileName, ext);
  let candidate = fileName;
  let counter = 2;

  while (
    (reservedLowerSet && reservedLowerSet.has(candidate.toLowerCase())) ||
    (destDir && fs.existsSync(path.join(destDir, candidate)))
  ) {
    candidate = `${base}_${counter}${ext}`;
    counter += 1;
  }

  if (reservedLowerSet) {
    reservedLowerSet.add(candidate.toLowerCase());
  }
  return candidate;
}

/**
 * Zwraca nazwę dedykowanego folderu dla zamówienia (np. "zamowienie_176a_RB").
 */
export function getOrderFolderName(order) {
  const key = order?.order_number || order?.name || order?.id || 'nieznane';
  return sanitizeFolderName(`zamowienie_${key}`, `zamowienie_${order?.id || '0'}`);
}

/**
 * Zwraca nazwę dedykowanego folderu dla produktu (np. "produkt_12_EDFR-10").
 */
export function getProductFolderName(product) {
  const idPart = product?.id || '0';
  const namePart = product?.name || 'produkt';
  return sanitizeFolderName(`produkt_${idPart}_${namePart}`, `produkt_${idPart}`);
}

/**
 * Zwraca czytelną nazwę folderu dla projektu testów QA (np. "project_2_Sowa-Iteracja_6").
 */
export function getQaProjectFolderName(projectOrId, projectName = null) {
  const id = typeof projectOrId === 'object' && projectOrId !== null ? projectOrId.id : projectOrId;
  const rawName = typeof projectOrId === 'object' && projectOrId !== null
    ? (projectOrId.name || projectOrId.project_name || '')
    : (projectName || '');
  const idPart = id || '0';
  const normalized = String(rawName).replace(/[–—]/g, '-');
  const cleanName = sanitizeFolderName(normalized, '')
    .replace(/_+-_+/g, '-')
    .slice(0, 80)
    .replace(/^[-_.]+|[-_.]+$/g, '');
  return cleanName ? `project_${idPart}_${cleanName}` : `project_${idPart}`;
}

/**
 * Znajduje wszystkie istniejące foldery w uploads/qa_tests przypisane do danego ID projektu
 * (zarówno stary format "project_2", jak i nazwany "project_2_Sowa-Iteracja_6").
 */
export function findExistingQaProjectDirs(projectId) {
  if (!projectId || !fs.existsSync(QA_UPLOADS_DIR)) return [];
  const exact = `project_${projectId}`;
  const prefix = `project_${projectId}_`;
  try {
    return fs.readdirSync(QA_UPLOADS_DIR, { withFileTypes: true })
      .filter((e) => e.isDirectory() && (e.name === exact || e.name.startsWith(prefix)))
      .map((e) => path.join(QA_UPLOADS_DIR, e.name));
  } catch {
    return [];
  }
}

/**
 * Zwraca docelową ścieżkę folderu projektu QA i automatycznie migruje/zmienia nazwę
 * starego folderu (np. "project_2" -> "project_2_Sowa-Iteracja_6"), jeśli istnieje na dysku.
 */
export function syncQaProjectDir(project, { create = false } = {}) {
  const pid = typeof project === 'object' && project !== null ? project.id : project;
  const targetDir = path.join(QA_UPLOADS_DIR, getQaProjectFolderName(project));
  const existingDirs = findExistingQaProjectDirs(pid);

  for (const oldDir of existingDirs) {
    if (path.resolve(oldDir) === path.resolve(targetDir)) continue;
    try {
      if (!fs.existsSync(targetDir)) {
        fs.renameSync(oldDir, targetDir);
        logger.info(`[QA Storage] Zmieniono nazwę folderu: ${path.basename(oldDir)} -> ${path.basename(targetDir)}`);
      } else {
        // Scal pliki ze starego folderu do docelowego i usuń pusty stary folder
        for (const entry of fs.readdirSync(oldDir)) {
          const src = path.join(oldDir, entry);
          const dst = path.join(targetDir, entry);
          if (!fs.existsSync(dst)) fs.renameSync(src, dst);
        }
        if (fs.readdirSync(oldDir).length === 0) fs.rmdirSync(oldDir);
      }
    } catch (err) {
      logger.warn(`[QA Storage] Nie udało się przemianować ${path.basename(oldDir)} -> ${path.basename(targetDir)}: ${err.message}`);
    }
  }

  if (create && !fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  return targetDir;
}

/**
 * Rozwiązuje ścieżkę fizyczną załącznika QA (obsługuje zarówno nowy format nazwany, jak i stary "project_<id>").
 */
export function resolveQaAttachmentPath(att, project = null) {
  if (!att?.stored_name) return '';
  const pid = att.qa_project_id || project?.id;
  if (project) {
    const preferred = path.join(syncQaProjectDir(project), att.stored_name);
    if (fs.existsSync(preferred)) return preferred;
  }
  const existingDirs = findExistingQaProjectDirs(pid);
  for (const dir of existingDirs) {
    const candidate = path.join(dir, att.stored_name);
    if (fs.existsSync(candidate)) return candidate;
  }
  const fallbackDir = project
    ? path.join(QA_UPLOADS_DIR, getQaProjectFolderName(project))
    : (existingDirs[0] || path.join(QA_UPLOADS_DIR, `project_${pid}`));
  return path.join(fallbackDir, att.stored_name);
}

/**
 * Usuwa z dysku wszystkie foldery projektu QA powiązane z danym ID.
 */
export function removeQaProjectDirs(projectId) {
  for (const dir of findExistingQaProjectDirs(projectId)) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

/**
 * Określa podfolder dla pola plikowego produktu.
 */
export function getProductSubfolderForField(fieldName) {
  switch (fieldName) {
    case 'soft_path':
      return 'Config';
    case 'photos':
    case 'screenshots':
      return 'Photos';
    case 'pdf_path':
    case 'conformity_declaration_path':
    case 'handover_protocol':
    default:
      return 'Documents';
  }
}

/**
 * Wyszukuje fizyczny plik na dysku dla podanej ścieżki z bazy danych.
 * Radzi sobie z:
 * - plikami wrzuconymi luzem do /uploads/ lub /uploads/software/
 * - zepsutymi polskimi znakami (NowySÄ…cz vs NowySącz vs NowySacz)
 * - prefiksem timestampu (np. 1794483175647-...)
 */
export function findPhysicalFileForDbPath(rawUrl, extraSearchDirs = []) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let cleaned = rawUrl.trim();
  if (!cleaned) return null;

  if (/^https?:\/\//i.test(cleaned)) {
    try { cleaned = new URL(cleaned).pathname; } catch {}
  }
  cleaned = cleaned.split('?')[0].split('#')[0].replace(/\\/g, '/');

  const relFromUploads = cleaned.replace(/^\/+/, '').replace(/^api\//i, '').replace(/^uploads\//i, '');
  const rawBasename = path.basename(cleaned);
  let decodedBasename = rawBasename;
  try { decodedBasename = decodeURIComponent(rawBasename); } catch {}

  const directCandidates = [
    path.join(UPLOADS_ROOT, relFromUploads),
    path.join(UPLOADS_ROOT, decodedBasename),
    path.join(UPLOADS_ROOT, rawBasename),
    path.join(SOFTWARE_UPLOADS_DIR, decodedBasename),
    path.join(ORDERS_UPLOADS_DIR, relFromUploads.replace(/^orders\//i, '')),
    path.join(PRODUCTS_UPLOADS_DIR, relFromUploads.replace(/^products\//i, '')),
    ...extraSearchDirs.map(d => path.join(d, decodedBasename)),
    ...extraSearchDirs.map(d => path.join(d, rawBasename)),
  ];

  for (const cand of directCandidates) {
    try {
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
        return cand;
      }
    } catch {}
  }

  // Dopasowanie po unikalnym prefiksie timestampu (np. "1794483175647-") lub po znormalizowanej nazwie pliku
  const tsPrefix = extractTimestampPrefix(decodedBasename) || extractTimestampPrefix(rawBasename);
  const targetSanitizedWithTs = sanitizeFileName(decodedBasename, { stripTimestamp: false }).toLowerCase();
  const targetSanitizedNoTs = sanitizeFileName(decodedBasename, { stripTimestamp: true }).toLowerCase();

  const searchDirs = [
    ...extraSearchDirs,
    UPLOADS_ROOT,
    SOFTWARE_UPLOADS_DIR,
    ORDERS_UPLOADS_DIR,
    PRODUCTS_UPLOADS_DIR,
    ISSUES_UPLOADS_DIR,
  ];

  const visitedDirs = new Set();

  const scanDir = (dir, depth = 0) => {
    if (depth > 3 || !dir || !fs.existsSync(dir)) return null;
    const resolvedDir = path.resolve(dir);
    if (visitedDirs.has(resolvedDir) && depth > 0) return null;
    visitedDirs.add(resolvedDir);

    let entries = [];
    try {
      entries = fs.readdirSync(resolvedDir, { withFileTypes: true });
    } catch {
      return null;
    }

    // 1. Najpierw sprawdź pliki w bieżącym katalogu
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const name = entry.name;
      // Jeśli mamy 13-cyfrowy timestamp z multera, jest on unikalny dla wgranego pliku
      if (tsPrefix && (name.startsWith(`${tsPrefix}-`) || name.startsWith(`${tsPrefix}_`))) {
        return path.join(resolvedDir, name);
      }
      const entrySanitizedWithTs = sanitizeFileName(name, { stripTimestamp: false }).toLowerCase();
      const entrySanitizedNoTs = sanitizeFileName(name, { stripTimestamp: true }).toLowerCase();
      if (entrySanitizedWithTs === targetSanitizedWithTs || entrySanitizedNoTs === targetSanitizedNoTs) {
        return path.join(resolvedDir, name);
      }
    }

    // 2. Następnie przeszukaj podkatalogi
    for (const entry of entries) {
      if (entry.isDirectory() && !entry.name.startsWith('_')) {
        const found = scanDir(path.join(resolvedDir, entry.name), depth + 1);
        if (found) return found;
      }
    }
    return null;
  };

  for (const sDir of searchDirs) {
    const found = scanDir(sDir, 0);
    if (found) return found;
  }

  return null;
}

/**
 * Przenosi pojedynczy plik (lub listę plików rozdzielonych przecinkiem/pipe)
 * do docelowego podkatalogu wewnątrz /uploads/ (np. "orders/zamowienie_176a_RB"),
 * naprawia polskie znaki i usuwa prefiks timestampu.
 * Chroni przed nadpisywaniem istniejących plików — w razie kolizji nadaje unikalny sufiks (_2, _3...).
 * Zwraca zaktualizowaną ścieżkę (lub listę ścieżek rozdzieloną przecinkiem) do zapisania w bazie danych.
 */
export function relocateFileFieldToFolder(rawFieldValue, targetRelFolder, extraSearchDirs = [], onFileRelocated = null, options = {}) {
  if (!rawFieldValue || typeof rawFieldValue !== 'string' || !rawFieldValue.trim()) {
    return rawFieldValue;
  }

  const parts = splitFilePaths(rawFieldValue);
  if (parts.length === 0) return '';

  const normalizedRelFolder = targetRelFolder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const destDir = path.join(UPLOADS_ROOT, normalizedRelFolder);
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }

  const usedDestNames = options.usedDestNames || new Set();

  const updatedParts = parts.map(rawPart => {
    const foundPath = findPhysicalFileForDbPath(rawPart, [destDir, ...extraSearchDirs]);
    const sourceNameForClean = foundPath ? path.basename(foundPath) : path.basename(rawPart);
    const tsPrefix = extractTimestampPrefix(foundPath || rawPart);
    const cleanFileName = sanitizeFileName(sourceNameForClean, { stripTimestamp: true });
    let destFileName = cleanFileName;
    let destFullPath = path.join(destDir, destFileName);
    let expectedDbUrl = `/uploads/${normalizedRelFolder}/${destFileName}`;

    if (foundPath && fs.existsSync(foundPath)) {
      const resolvedSource = path.resolve(foundPath);
      const resolvedDest = path.resolve(destFullPath);

      if (resolvedSource === resolvedDest) {
        usedDestNames.add(destFileName.toLowerCase());
        if (onFileRelocated && tsPrefix) {
          onFileRelocated({
            oldPath: resolvedSource,
            newPath: resolvedDest,
            oldUrl: rawPart,
            newUrl: expectedDbUrl,
            timestampPrefix: tsPrefix,
            targetRelFolder: normalizedRelFolder
          });
        }
        return expectedDbUrl;
      }

      // Jeśli plik docelowy już istnieje lub nazwa została już użyta, nigdy go nie nadpisuj — dobierz unikalną nazwę
      if (fs.existsSync(resolvedDest) || usedDestNames.has(destFileName.toLowerCase())) {
        destFileName = resolveUniqueFileName(destDir, cleanFileName, usedDestNames);
        destFullPath = path.join(destDir, destFileName);
        expectedDbUrl = `/uploads/${normalizedRelFolder}/${destFileName}`;
      } else {
        usedDestNames.add(destFileName.toLowerCase());
      }

      const finalResolvedDest = path.resolve(destFullPath);
      try {
        try {
          fs.renameSync(resolvedSource, finalResolvedDest);
        } catch {
          fs.copyFileSync(resolvedSource, finalResolvedDest);
          try { fs.unlinkSync(resolvedSource); } catch {}
        }
        logger.info(`[FileStorage] Przeniesiono plik: ${path.relative(UPLOADS_ROOT, resolvedSource)} -> ${normalizedRelFolder}/${destFileName}`);
        if (onFileRelocated) {
          onFileRelocated({
            oldPath: resolvedSource,
            newPath: finalResolvedDest,
            oldUrl: rawPart,
            newUrl: expectedDbUrl,
            timestampPrefix: tsPrefix,
            targetRelFolder: normalizedRelFolder
          });
        }
      } catch (err) {
        logger.error(`[FileStorage] Błąd przenoszenia pliku ${resolvedSource} -> ${finalResolvedDest}: ${err.message}`);
        return rawPart;
      }
      return expectedDbUrl;
    }

    // Jeśli plik już znajduje się pod docelową ścieżką na dysku
    if (fs.existsSync(destFullPath)) {
      usedDestNames.add(destFileName.toLowerCase());
      return expectedDbUrl;
    }

    return rawPart;
  });

  return updatedParts.join(',');
}

/**
 * Porządkuje wszystkie pliki pojedynczego zamówienia (document_url, handover_protocol_url, type_declaration_url, location_url)
 * do folderu /uploads/orders/zamowienie_<numer_zamowienia>/.
 * Jeśli zmieniono numer zamówienia, przenosi też pliki ze starego folderu zamówienia.
 * Chroni przed kolizją i nadpisywaniem plików pomiędzy wszystkimi polami zamówienia.
 */
export async function organizeOrderFiles(orderInstance, oldOrderNumber = null, onFileRelocated = null) {
  if (!orderInstance) return orderInstance;

  const newFolder = getOrderFolderName(orderInstance);
  const targetRelFolder = `orders/${newFolder}`;
  const destDir = path.join(UPLOADS_ROOT, targetRelFolder);
  const extraSearchDirs = [];

  if (oldOrderNumber) {
    const oldFolder = sanitizeFolderName(`zamowienie_${oldOrderNumber}`);
    if (oldFolder !== newFolder) {
      const oldDirPath = path.join(ORDERS_UPLOADS_DIR, oldFolder);
      const newDirPath = path.join(ORDERS_UPLOADS_DIR, newFolder);
      if (fs.existsSync(oldDirPath)) {
        extraSearchDirs.push(oldDirPath);
        if (!fs.existsSync(newDirPath)) {
          try {
            fs.renameSync(oldDirPath, newDirPath);
          } catch {}
        }
      }
    }
  }

  const fileFields = ['document_url', 'handover_protocol_url', 'type_declaration_url', 'location_url'];
  const usedDestNames = new Set();

  // Zarezerwuj nazwy plików już znajdujących się w docelowym folderze zamówienia,
  // aby nowo przenoszone pliki o tej samej nazwie nie nadpisały istniejących.
  if (fs.existsSync(destDir)) {
    for (const field of fileFields) {
      const paths = splitFilePaths(orderInstance[field]);
      for (const p of paths) {
        const cleanBase = sanitizeFileName(path.basename(p), { stripTimestamp: true });
        if (fs.existsSync(path.join(destDir, cleanBase))) {
          usedDestNames.add(cleanBase.toLowerCase());
        }
      }
    }
  }

  const updates = {};

  for (const field of fileFields) {
    const currentVal = orderInstance[field];
    if (currentVal) {
      const newVal = relocateFileFieldToFolder(
        currentVal,
        targetRelFolder,
        extraSearchDirs,
        onFileRelocated,
        { usedDestNames }
      );
      if (newVal !== currentVal) {
        updates[field] = newVal;
      }
    }
  }

  if (Object.keys(updates).length > 0) {
    await orderInstance.update(updates);
  }

  return orderInstance;
}

/**
 * Porządkuje wszystkie pliki pojedynczego produktu do dedykowanych podfolderów:
 * /uploads/products/produkt_<id>_<nazwa>/Documents|Config|Photos/
 */
export async function organizeProductFiles(productInstance, oldProductName = null, onFileRelocated = null) {
  if (!productInstance) return productInstance;

  const newFolder = getProductFolderName(productInstance);
  const extraSearchDirs = [];

  if (oldProductName) {
    const oldFolder = sanitizeFolderName(`produkt_${productInstance.id}_${oldProductName}`);
    if (oldFolder !== newFolder) {
      const oldDirPath = path.join(PRODUCTS_UPLOADS_DIR, oldFolder);
      if (fs.existsSync(oldDirPath)) {
        extraSearchDirs.push(
          oldDirPath,
          path.join(oldDirPath, 'Documents'),
          path.join(oldDirPath, 'Config'),
          path.join(oldDirPath, 'Photos')
        );
      }
    }
  }

  const fileFields = [
    'pdf_path',
    'conformity_declaration_path',
    'handover_protocol',
    'soft_path',
    'photos',
    'screenshots'
  ];

  const updates = {};
  for (const field of fileFields) {
    const currentVal = productInstance[field];
    if (currentVal) {
      const subFolder = getProductSubfolderForField(field);
      const targetRelFolder = `products/${newFolder}/${subFolder}`;
      const newVal = relocateFileFieldToFolder(currentVal, targetRelFolder, extraSearchDirs, onFileRelocated);
      if (newVal !== currentVal) {
        updates[field] = newVal;
      }
    }
  }

  if (Object.keys(updates).length > 0) {
    await productInstance.update(updates);
  }

  return productInstance;
}

/**
 * Kompleksowe porządkowanie wszystkich błędnie umieszczonych plików w katalogu /uploads/
 * (uruchamiane automatycznie przy starcie serwera oraz dostępne przez endpoint administracyjny).
 */
export async function organizeAllMisplacedUploads({
  Order,
  Product,
  IssueAttachment,
  SoftwareFile,
  SoftwareProject
} = {}) {
  const summary = {
    ordersUpdated: 0,
    productsUpdated: 0,
    issuesUpdated: 0,
    softwareUpdated: 0,
    looseFilesMoved: 0,
    movedDetails: []
  };

  const relocatedByTimestamp = [];

  const recordRelocation = (entityType, entityLabel, info) => {
    summary.movedDetails.push({
      entityType,
      entityLabel,
      from: info.oldUrl,
      to: info.newUrl
    });
    if (info.timestampPrefix) {
      relocatedByTimestamp.push({
        ts: Number(info.timestampPrefix),
        targetRelFolder: info.targetRelFolder,
        entityType,
        entityLabel
      });
    }
  };

  try {
    // 1. ZAMÓWIENIA (eta_orders)
    const allOrders = Order ? await Order.findAll() : [];
    for (const order of allOrders) {
      const before = {
        document_url: order.document_url,
        handover_protocol_url: order.handover_protocol_url,
        type_declaration_url: order.type_declaration_url,
        location_url: order.location_url
      };

      await organizeOrderFiles(order, null, (info) => {
        recordRelocation('order', order.order_number || order.name || `#${order.id}`, info);
      });

      const orderTargetRel = `orders/${getOrderFolderName(order)}`;
      for (const f of ['document_url', 'handover_protocol_url', 'type_declaration_url', 'location_url']) {
        for (const p of splitFilePaths(before[f])) {
          const ts = extractTimestampPrefix(p);
          if (ts) {
            relocatedByTimestamp.push({
              ts: Number(ts),
              targetRelFolder: orderTargetRel,
              entityType: 'order',
              entityLabel: order.order_number || order.name || `#${order.id}`
            });
          }
        }
        if (before[f] !== order[f]) {
          summary.ordersUpdated++;
        }
      }
    }

    // 2. PRODUKTY (eta_products)
    const allProducts = Product ? await Product.findAll() : [];
    for (const product of allProducts) {
      const prodFields = ['pdf_path', 'conformity_declaration_path', 'handover_protocol', 'soft_path', 'photos', 'screenshots'];
      const before = {};
      for (const f of prodFields) before[f] = product[f];

      await organizeProductFiles(product, null, (info) => {
        recordRelocation('product', `${product.name} (${product.serial_number || '#' + product.id})`, info);
      });

      const prodBaseFolder = getProductFolderName(product);
      for (const f of prodFields) {
        const ts = extractTimestampPrefix(before[f]);
        if (ts) {
          relocatedByTimestamp.push({
            ts: Number(ts),
            targetRelFolder: `products/${prodBaseFolder}/${getProductSubfolderForField(f)}`,
            entityType: 'product',
            entityLabel: `${product.name} (${product.serial_number || '#' + product.id})`
          });
        }
        if (before[f] !== product[f]) {
          summary.productsUpdated++;
        }
      }
    }

    // 3. ZAŁĄCZNIKI USTEREK (issue_attachments)
    if (IssueAttachment) {
      const allAttachments = await IssueAttachment.findAll();
      for (const att of allAttachments) {
        if (!att.file_path) continue;
        const targetRelFolder = `issues/usterka_${att.issue_id}`;
        const newPath = relocateFileFieldToFolder(att.file_path, targetRelFolder, [], (info) => {
          recordRelocation('issue', `Usterka #${att.issue_id}`, info);
        });
        const cleanOrig = att.original_name ? fixMojibake(att.original_name) : att.original_name;
        if (newPath !== att.file_path || cleanOrig !== att.original_name) {
          await att.update({ file_path: newPath, original_name: cleanOrig });
          summary.issuesUpdated++;
        }
      }
    }

    // 4. PLIKI OPROGRAMOWANIA (software_files)
    if (SoftwareFile && SoftwareProject) {
      const allProjects = await SoftwareProject.findAll();
      const projMap = new Map(allProjects.map(p => [String(p.id), p]));
      const allSwFiles = await SoftwareFile.findAll();
      for (const sf of allSwFiles) {
        if (!sf.file_path) continue;
        const proj = projMap.get(String(sf.project_id));
        const projFolder = sanitizeFolderName(`projekt_${sf.project_id}_${proj?.name || 'sw'}`);
        const targetRelFolder = `software/${projFolder}`;
        const newPath = relocateFileFieldToFolder(sf.file_path, targetRelFolder, [], (info) => {
          recordRelocation('software', proj?.name || `Projekt #${sf.project_id}`, info);
        });
        const cleanOrig = sf.original_name ? fixMojibake(sf.original_name) : sf.original_name;
        if (newPath !== sf.file_path || cleanOrig !== sf.original_name) {
          await sf.update({ file_path: newPath, original_name: cleanOrig });
          summary.softwareUpdated++;
        }
      }
    }

    // 5. PORZĄDKOWANIE POZOSTAŁYCH LUŹNYCH PLIKÓW W GŁÓWNYM KATALOGU /uploads/
    if (fs.existsSync(UPLOADS_ROOT)) {
      const rootEntries = fs.readdirSync(UPLOADS_ROOT, { withFileTypes: true });
      for (const entry of rootEntries) {
        if (!entry.isFile()) continue;
        if (entry.name.startsWith('.') || entry.name.endsWith('.json')) continue;

        const fullLoosePath = path.join(UPLOADS_ROOT, entry.name);
        const cleanName = sanitizeFileName(entry.name, { stripTimestamp: true });
        const lowerClean = cleanName.toLowerCase();
        const tsStr = extractTimestampPrefix(entry.name);
        const tsNum = tsStr ? Number(tsStr) : null;

        let matchedTargetRelFolder = null;
        let matchedOrderInstance = null;
        let matchedProductInstance = null;

        // 5A. Dopasowanie po zbieżności czasu wgrania (w oknie ±3 minut od innego pliku z tego samego zamówienia/produktu)
        if (tsNum && relocatedByTimestamp.length > 0) {
          let bestMatch = null;
          let minDiff = Infinity;
          for (const rel of relocatedByTimestamp) {
            const diff = Math.abs(tsNum - rel.ts);
            if (diff <= 180000 && diff < minDiff) {
              minDiff = diff;
              bestMatch = rel;
            }
          }
          if (bestMatch) {
            matchedTargetRelFolder = bestMatch.targetRelFolder;
          }
        }

        // 5B. Dopasowanie po numerze lub nazwie zamówienia w nazwie pliku
        if (!matchedTargetRelFolder && allOrders.length > 0) {
          for (const ord of allOrders) {
            const ordCodeClean = sanitizeFolderName(ord.order_number || '', '').toLowerCase();
            const ordNameClean = sanitizeFolderName(ord.name || '', '').toLowerCase();
            const ordCityClean = sanitizeFolderName(ord.city || '', '').toLowerCase();

            if (ordCodeClean && ordCodeClean.length >= 2) {
              if (
                lowerClean.startsWith(`${ordCodeClean}_`) ||
                lowerClean.includes(`_${ordCodeClean}_`) ||
                lowerClean === `${ordCodeClean}${path.extname(lowerClean)}`
              ) {
                matchedOrderInstance = ord;
                matchedTargetRelFolder = `orders/${getOrderFolderName(ord)}`;
                break;
              }
            }
            if (ordNameClean && ordNameClean.length >= 5 && lowerClean.includes(ordNameClean)) {
              matchedOrderInstance = ord;
              matchedTargetRelFolder = `orders/${getOrderFolderName(ord)}`;
              break;
            }
            if (ordCodeClean && ordCityClean && ordCityClean.length >= 4 && lowerClean.startsWith(`${ordCodeClean}_`) && lowerClean.includes(ordCityClean)) {
              matchedOrderInstance = ord;
              matchedTargetRelFolder = `orders/${getOrderFolderName(ord)}`;
              break;
            }
          }
        }

        // 5C. Dopasowanie po nazwie / numerze seryjnym produktu
        if (!matchedTargetRelFolder && allProducts.length > 0) {
          for (const prod of allProducts) {
            const pNameClean = sanitizeFolderName(prod.name || '', '').toLowerCase();
            const snRaw = String(prod.serial_number || '').trim();
            const snParts = snRaw.split(/[\/\\_-]+/).filter(Boolean);
            const snVariant1 = snParts.join('_').toLowerCase();
            const snVariant2 = [...snParts].reverse().join('_').toLowerCase();

            const hasSnMatch = snParts.length >= 2 && (
              lowerClean.includes(snVariant1) ||
              lowerClean.includes(snVariant2)
            );

            if (hasSnMatch && pNameClean && lowerClean.includes(pNameClean)) {
              matchedProductInstance = prod;
              break;
            }
            if (hasSnMatch && (lowerClean.includes('karta_gw') || lowerClean.includes('protokol'))) {
              matchedProductInstance = prod;
              break;
            }
          }

          if (matchedProductInstance) {
            const ext = path.extname(lowerClean);
            const sub = ['.zip', '.rar', '.7z', '.bin', '.hex', '.cfg', '.conf'].includes(ext)
              ? 'Config'
              : (['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? 'Photos' : 'Documents');
            matchedTargetRelFolder = `products/${getProductFolderName(matchedProductInstance)}/${sub}`;
          }
        }

        // 5D. Dopasowanie po czasie utworzenia / ostatniej edycji zamówienia
        if (!matchedTargetRelFolder && tsNum && allOrders.length > 0) {
          let closestOrder = null;
          let minTimeDiff = Infinity;
          for (const ord of allOrders) {
            const createdMs = ord.created_at ? new Date(ord.created_at).getTime() : NaN;
            const updatedMs = ord.last_update ? new Date(ord.last_update).getTime() : NaN;
            const diff1 = !isNaN(createdMs) ? Math.abs(tsNum - createdMs) : Infinity;
            const diff2 = !isNaN(updatedMs) ? Math.abs(tsNum - updatedMs) : Infinity;
            const diff = Math.min(diff1, diff2);
            if (diff <= 30 * 60 * 1000 && diff < minTimeDiff) {
              minTimeDiff = diff;
              closestOrder = ord;
            }
          }
          if (closestOrder) {
            matchedOrderInstance = closestOrder;
            matchedTargetRelFolder = `orders/${getOrderFolderName(closestOrder)}`;
          }
        }

        if (matchedTargetRelFolder) {
          const newUrl = relocateFileFieldToFolder(fullLoosePath, matchedTargetRelFolder, [], (info) => {
            recordRelocation('loose_file', matchedTargetRelFolder, info);
          });
          summary.looseFilesMoved++;

          if (matchedOrderInstance) {
            const ordUpdates = {};
            for (const f of ['document_url', 'handover_protocol_url', 'type_declaration_url', 'location_url']) {
              const cur = matchedOrderInstance[f];
              if (cur && tsStr && cur.includes(tsStr) && cur !== newUrl) {
                ordUpdates[f] = newUrl;
              }
            }
            if (Object.keys(ordUpdates).length > 0) {
              await matchedOrderInstance.update(ordUpdates);
              summary.ordersUpdated++;
            }
          }
        }
      }
    }

    // 6. CZYSZCZENIE NAZW PLIKÓW JUŻ BĘDĄCYCH W PODFOLDERACH /uploads/orders/ ORAZ /uploads/products/
    const cleanFilesInsideSubdirs = (baseDir, maxDepth = 3, currentDepth = 0) => {
      if (!fs.existsSync(baseDir) || currentDepth > maxDepth) return;
      let entries = [];
      try {
        entries = fs.readdirSync(baseDir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const fullPath = path.join(baseDir, entry.name);
        if (entry.isDirectory()) {
          cleanFilesInsideSubdirs(fullPath, maxDepth, currentDepth + 1);
        } else if (entry.isFile() && currentDepth >= 1) {
          const cleanName = sanitizeFileName(entry.name, { stripTimestamp: true });
          if (cleanName && cleanName !== entry.name) {
            const cleanFullPath = path.join(baseDir, cleanName);
            try {
              if (!fs.existsSync(cleanFullPath)) {
                fs.renameSync(fullPath, cleanFullPath);
              } else if (fs.statSync(fullPath).size === fs.statSync(cleanFullPath).size) {
                fs.unlinkSync(fullPath);
              }
            } catch {}
          }
        }
      }
    };

    cleanFilesInsideSubdirs(ORDERS_UPLOADS_DIR, 2);
    cleanFilesInsideSubdirs(PRODUCTS_UPLOADS_DIR, 3);

    if (summary.movedDetails.length > 0 || summary.ordersUpdated > 0 || summary.productsUpdated > 0) {
      logger.success(
        `[FileStorage] Uporządkowano pliki: zamówienia=${summary.ordersUpdated}, produkty=${summary.productsUpdated}, ` +
        `usterki=${summary.issuesUpdated}, soft=${summary.softwareUpdated}, luźne=${summary.looseFilesMoved}`
      );
    }
  } catch (err) {
    logger.error(`[FileStorage] Błąd podczas porządkowania plików w /uploads/: ${err.message}`);
  }

  return summary;
}

