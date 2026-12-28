// Wspólne helpery i style dla modułu QA (Testy)

export const QA_RESULTS = ['Pozytywny', 'Negatywny', 'Ponowić', 'W trakcie'];
export const QA_DEFECT_TYPES = ['Usterka', 'Spostrzeżenie'];
export const QA_DEFECT_STATUSES = ['Nowy', 'Przydzielony', 'W naprawie', 'Do retestu', 'Zamknięty', 'Zamknięty (z uwagą)'];
export const CLOSED_STATUSES = ['Zamknięty', 'Zamknięty (z uwagą)'];
export const OPT_CLS = 'bg-white text-neutral-900 dark:bg-[#242428] dark:text-neutral-100';

export const isClosedStatus = (st) => CLOSED_STATUSES.includes(st);

export const todayStr = () => new Date().toISOString().slice(0, 10);
export const nowDateTimeStr = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const toDateTimeInput = (val) => {
  if (!val) return '';
  const s = String(val).trim().replace(' ', 'T');
  return s.length === 10 ? `${s}T00:00` : s.slice(0, 16);
};
export const fromDateTimeInput = (val) => (val ? String(val).replace('T', ' ').slice(0, 16) : '');
export const offsetDateStr = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};
export const offsetDateTimeStr = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const RESULT_BADGE = {
  Pozytywny: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  Negatywny: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 border-red-200 dark:border-red-800',
  'Ponowić': 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  'W trakcie': 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border-blue-200 dark:border-blue-800',
  'Nie wykonano': 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700',
};

export const STATUS_BADGE = {
  Nowy: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 border-red-200 dark:border-red-800',
  Przydzielony: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  'W naprawie': 'bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300 border-orange-200 dark:border-orange-800',
  'Do retestu': 'bg-violet-100 text-violet-800 dark:bg-violet-950/50 dark:text-violet-300 border-violet-200 dark:border-violet-800',
  'Zamknięty': 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  'Zamknięty (z uwagą)': 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300 border-sky-200 dark:border-sky-800',
};

export const fmtBytes = (b) => {
  if (!b) return '';
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1048576).toFixed(2)} MB`;
};

export const isImageFile = (name, mime) =>
  (mime || '').startsWith('image/') || /\.(png|jpe?g|gif|bmp|webp)$/i.test(name || '');

export const fmtPairKey = (aNum, bNum) => {
  if (!aNum && !bNum) return '';
  return [aNum ? `A v${aNum}` : '', bNum ? `B v${bNum}` : ''].filter(Boolean).join(' / ');
};

export const parseDefectDocs = (d) => {
  const rawLines = String(d?.document_ref || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const spec = String(d?.test_spec || '').trim();
  if (spec && !rawLines.some((l) => l.includes('T-2020091007') || l.toLowerCase().includes('specyfikacja'))) {
    const specLabel = /^v?\d+$/i.test(spec)
      ? `T-2020091007v${spec.replace(/^v/i, '')} Sowa - Specyfikacja Testów Oprogramowania PLC`
      : spec;
    rawLines.unshift(specLabel);
  }
  return [...new Set(rawLines)];
};

export const qaApiUrl = (subpath) => {
  const base = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');
  const token = localStorage.getItem('token') || '';
  const sep = subpath.includes('?') ? '&' : '?';
  return `${base}/tests/qa${subpath}${token ? `${sep}token=${encodeURIComponent(token)}` : ''}`;
};

// Rekursywny odczyt upuszczonych folderów (drag & drop)
const readAllDirEntries = (dirReader) => new Promise((resolve) => {
  const entries = [];
  const readNext = () => {
    dirReader.readEntries((batch) => {
      if (!batch.length) resolve(entries);
      else { entries.push(...batch); readNext(); }
    }, () => resolve(entries));
  };
  readNext();
});

export const traverseEntry = async (entry, prefix = '') => {
  if (entry.isFile) {
    return new Promise((resolve) => {
      entry.file(
        (file) => resolve([{ file, relPath: prefix ? `${prefix}/${file.name}` : file.name }]),
        () => resolve([]),
      );
    });
  }
  if (entry.isDirectory) {
    const entries = await readAllDirEntries(entry.createReader());
    const subPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
    const out = [];
    for (const child of entries) {
      out.push(...(await traverseEntry(child, subPrefix)));
    }
    return out;
  }
  return [];
};

export const sortList = (arr, { key, dir }) => {
  if (!key) return arr;
  return [...arr].sort((a, b) => {
    const va = a[key] ?? '';
    const vb = b[key] ?? '';
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
    return String(va).localeCompare(String(vb), 'pl', { numeric: true }) * dir;
  });
};
