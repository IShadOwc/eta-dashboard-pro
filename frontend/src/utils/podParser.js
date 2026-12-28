/**
 * Parser plików ProjectLibre (.pod) oraz MS Project XML (.xml)
 * Działa w całości po stronie przeglądarki (bez zapisu do bazy i bez zewnętrznych zależności).
 *
 * Pliki .pod z ProjectLibre zawierają binarny nagłówek Java Serialization,
 * a następnie pełny dokument MS Project XML (<?xml ... <Project>...</Project>).
 */

/**
 * Wyciąga fragment XML (<Project>...</Project>) z bufora binarnego (.pod) lub tekstowego (.xml).
 * @param {ArrayBuffer} buffer
 * @returns {string}
 */
export function extractXmlFromPodBuffer(buffer) {
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const text = decoder.decode(bytes);

  let startIdx = text.indexOf('<?xml');
  if (startIdx === -1) {
    startIdx = text.indexOf('<Project');
  }
  if (startIdx === -1) {
    throw new Error('Nie znaleziono struktury XML projektu wewnątrz pliku.');
  }

  const closingTag = '</Project>';
  const endIdx = text.indexOf(closingTag, startIdx);
  if (endIdx === -1) {
    throw new Error('Plik XML jest niekompletny (brak znacznika </Project>).');
  }

  return text.slice(startIdx, endIdx + closingTag.length);
}

/**
 * Pobiera tekst bezpośredniego dziecka elementu XML (niezależnie od namespace).
 */
function getChildText(el, tagName) {
  for (let i = 0; i < el.children.length; i++) {
    const child = el.children[i];
    if (child.localName === tagName || child.nodeName === tagName) {
      return (child.textContent || '').trim();
    }
  }
  return '';
}

/**
 * Pobiera wszystkie bezpośrednie dzieci o danej nazwie znacznika.
 */
function getChildrenByTag(el, tagName) {
  const result = [];
  for (let i = 0; i < el.children.length; i++) {
    const child = el.children[i];
    if (child.localName === tagName || child.nodeName === tagName) {
      result.push(child);
    }
  }
  return result;
}

/**
 * Parsuje XML projektu MS Project / ProjectLibre do formatu kompatybilnego z GanttPage.jsx.
 * @param {string} xmlString
 * @param {string} [fileName]
 */
export function parseProjectXml(xmlString, fileName = '') {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');

  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error('Błąd parsowania XML: ' + parseError.textContent.slice(0, 180));
  }

  const projectEl = doc.documentElement;
  if (!projectEl || (projectEl.localName !== 'Project' && projectEl.nodeName !== 'Project')) {
    throw new Error('Nieprawidłowy plik projektu (brak elementu głównego <Project>).');
  }

  const projectName =
    getChildText(projectEl, 'Name') ||
    getChildText(projectEl, 'Title') ||
    fileName.replace(/\.(pod|xml)$/i, '') ||
    'Zaimportowany projekt';

  const projectStart = getChildText(projectEl, 'StartDate') || null;
  const projectFinish = getChildText(projectEl, 'FinishDate') || null;

  const tasksContainer = getChildrenByTag(projectEl, 'Tasks')[0];
  const taskEls = tasksContainer ? getChildrenByTag(tasksContainer, 'Task') : [];

  const resourcesContainer = getChildrenByTag(projectEl, 'Resources')[0];
  const resourceEls = resourcesContainer ? getChildrenByTag(resourcesContainer, 'Resource') : [];
  const resourcesCount = resourceEls.filter(r => {
    const uid = getChildText(r, 'UID');
    const name = getChildText(r, 'Name');
    return uid !== '0' && name && name.toLowerCase() !== 'unassigned';
  }).length;

  const tasks = [];
  const links = [];
  const validIds = new Set();

  // Stos aktywnych rodziców wg OutlineLevel: [{ level, id }]
  const parentStack = [];
  let skippedEmpty = 0;
  let linkCounter = 1;

  for (const tEl of taskEls) {
    const uid = getChildText(tEl, 'UID');
    const name = getChildText(tEl, 'Name');
    const startRaw = getChildText(tEl, 'Start');
    const finishRaw = getChildText(tEl, 'Finish');
    const outlineLevel = parseInt(getChildText(tEl, 'OutlineLevel') || '1', 10);
    const isSummary = getChildText(tEl, 'Summary') === '1';
    const isMilestone = getChildText(tEl, 'Milestone') === '1';
    const pctComplete = parseFloat(getChildText(tEl, 'PercentComplete') || '0') || 0;

    // Pomiń pusty wiersz główny (UID=0 w MS Project) lub puste separatory (np. bez nazwy i dat)
    if (uid === '0' || (!name && !startRaw && !finishRaw)) {
      skippedEmpty++;
      continue;
    }

    const startDate = startRaw ? new Date(startRaw) : (projectStart ? new Date(projectStart) : new Date());
    const finishDate = finishRaw ? new Date(finishRaw) : new Date(startDate);

    // Oblicz czas trwania w dniach kalendarzowych (minimum 1 dzień dla czytelności paska w gantt-task-react)
    const diffMs = finishDate.getTime() - startDate.getTime();
    const durationDays = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));

    // Wyznacz rodzica na podstawie OutlineLevel
    while (parentStack.length > 0 && parentStack[parentStack.length - 1].level >= outlineLevel) {
      parentStack.pop();
    }
    const parentId = parentStack.length > 0 ? parentStack[parentStack.length - 1].id : 0;

    const numericId = parseInt(uid, 10) || (tasks.length + 1);
    const progress = Math.max(0, Math.min(1, pctComplete / 100));
    const taskStatus = progress >= 1 ? 'done' : progress > 0 ? 'in_progress' : 'todo';

    tasks.push({
      id: numericId,
      text: name || `(Zadanie #${uid})`,
      start_date: startDate.toISOString(),
      duration: durationDays,
      progress,
      parent: parentId,
      type: isSummary ? 'project' : 'task',
      task_status: taskStatus,
      is_milestone: isMilestone,
      outline_level: outlineLevel,
      color: null,
      document_id: null,
      assigned_to: '',
    });

    validIds.add(numericId);

    if (isSummary) {
      parentStack.push({ level: outlineLevel, id: numericId });
    }

    // Zależności (PredecessorLink)
    const predEls = getChildrenByTag(tEl, 'PredecessorLink');
    for (const pEl of predEls) {
      const predUid = parseInt(getChildText(pEl, 'PredecessorUID'), 10);
      const linkType = getChildText(pEl, 'Type') || '1';
      if (!Number.isNaN(predUid)) {
        links.push({
          id: linkCounter++,
          source: predUid,
          target: numericId,
          type: linkType,
        });
      }
    }
  }

  // Zostaw tylko linki wskazujące na istniejące zadania
  const validLinks = links.filter(l => validIds.has(l.source) && validIds.has(l.target));

  const phasesCount = tasks.filter(t => t.type === 'project').length;
  const leafTasksCount = tasks.length - phasesCount;

  return {
    fileName,
    projectName,
    projectStart,
    projectFinish,
    data: tasks,
    links: validLinks,
    stats: {
      totalItems: tasks.length,
      phasesCount,
      tasksCount: leafTasksCount,
      linksCount: validLinks.length,
      resourcesCount,
      skippedEmpty,
    },
  };
}

/**
 * Główna funkcja: parsuje obiekt File (.pod lub .xml) wybrany przez użytkownika.
 * @param {File} file
 */
export async function parsePodOrXmlFile(file) {
  const buffer = await file.arrayBuffer();
  const xmlString = extractXmlFromPodBuffer(buffer);
  return parseProjectXml(xmlString, file.name);
}
