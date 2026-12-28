import JSZip from 'jszip';
import toast from 'react-hot-toast';
import executiveApi from '../../api/executiveAxios';

export const formatPLN = (val) => {
  const num = Number(val) || 0;
  return new Intl.NumberFormat('pl-PL', {
    style: 'currency',
    currency: 'PLN',
    maximumFractionDigits: 0
  }).format(num);
};

export const formatNumber = (val, decimals = 0) => {
  const num = Number(val) || 0;
  return new Intl.NumberFormat('pl-PL', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(num);
};

const triggerBlobDownload = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
};

const archiveReportOnServer = async (blob, meta) => {
  try {
    const fd = new FormData();
    fd.append('file', blob, meta.filename);
    fd.append('title', meta.title || 'Sprawozdanie Zarządcze ETA');
    fd.append('format', meta.format || 'pdf');
    fd.append('filename', meta.filename);
    if (meta.periodLabel) fd.append('period_label', meta.periodLabel);
    if (meta.compareLabel) fd.append('compare_label', meta.compareLabel);
    fd.append('sections_count', String(meta.sectionsCount || 0));
    fd.append('detail_count', String(meta.detailCount || 0));

    await executiveApi.post('/reports', fd, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return true;
  } catch (err) {
    console.warn('[Archive Report Warning]', err?.message);
    return false;
  }
};

const xmlEscape = (val) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const colIndexToLetter = (colIdx0) => {
  let letter = '';
  let n = colIdx0 + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
};

/**
 * Generator natywnego, stylowego skoroszytu Excel (.xlsx / OOXML) w kolorystyce ETA.
 */
const buildStyledWorkbookBlob = async (sheets) => {
  const zip = new JSZip();

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="#,##0&quot; zł&quot;"/>
    <numFmt numFmtId="165" formatCode="#,##0.##"/>
  </numFmts>
  <fonts count="6">
    <font><sz val="10"/><color rgb="FF171717"/><name val="Calibri"/></font>
    <font><b/><sz val="13"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF9E3D0D"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF171717"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFC74D06"/><name val="Calibri"/></font>
  </fonts>
  <fills count="6">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF06406"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFF4EB"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF262626"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFAFAFA"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="3">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFE5E5E5"/></left>
      <right style="thin"><color rgb="FFE5E5E5"/></right>
      <top style="thin"><color rgb="FFE5E5E5"/></top>
      <bottom style="thin"><color rgb="FFE5E5E5"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FF404040"/></left>
      <right style="thin"><color rgb="FF404040"/></right>
      <top style="medium"><color rgb="FFFF7F1F"/></top>
      <bottom style="medium"><color rgb="FFFF7F1F"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="13">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="4" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="4" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;

  const usedNames = new Set();
  const makeUniqueSheetName = (raw, fallbackIdx) => {
    const base = String(raw || `Arkusz ${fallbackIdx}`)
      .replace(/[\\/?*[\]:]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 28) || `Arkusz ${fallbackIdx}`;
    let candidate = base;
    let counter = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      candidate = `${base.slice(0, 25)} ${counter}`;
      counter += 1;
    }
    usedNames.add(candidate.toLowerCase());
    return candidate;
  };

  const sheetEntries = [];
  const wbSheetsXml = [];
  const wbRelsXml = [];
  const contentOverrides = [];

  sheets.forEach((sheet, sheetIdx) => {
    const sheetNum = sheetIdx + 1;
    const safeName = makeUniqueSheetName(sheet.name, sheetNum);
    const cols = sheet.columns || [];
    const colCount = Math.max(1, cols.length);
    const lastColLetter = colIndexToLetter(colCount - 1);

    const colWidths = cols.map((col, ci) => {
      let maxLen = String(col.label || '').length + 4;
      (sheet.rows || []).slice(0, 150).forEach((r) => {
        const vals = r?._section ? r.values : r;
        const val = vals[ci];
        const strLen = String(val ?? '').length + 3;
        if (strLen > maxLen) maxLen = strLen;
      });
      return Math.min(54, Math.max(col.minWidth || 14, maxLen));
    });

    const colsXml = `<cols>${colWidths
      .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
      .join('')}</cols>`;

    const rowsXmlParts = [];

    rowsXmlParts.push(
      `<row r="1" ht="30" customHeight="1"><c r="A1" t="inlineStr" s="1"><is><t>${xmlEscape(
        sheet.bannerTitle || `ETA — ${safeName}`
      )}</t></is></c></row>`
    );

    rowsXmlParts.push(
      `<row r="2" ht="21" customHeight="1"><c r="A2" t="inlineStr" s="2"><is><t>${xmlEscape(
        sheet.subtitle || `Wygenerowano: ${new Date().toLocaleString('pl-PL')}`
      )}</t></is></c></row>`
    );

    rowsXmlParts.push('<row r="3" ht="8" customHeight="1"/>');

    const headerCells = cols
      .map((col, ci) => {
        const ref = `${colIndexToLetter(ci)}4`;
        return `<c r="${ref}" t="inlineStr" s="3"><is><t>${xmlEscape(col.label)}</t></is></c>`;
      })
      .join('');
    rowsXmlParts.push(`<row r="4" ht="25" customHeight="1">${headerCells}</row>`);

    const dataRows = sheet.rows || [];
    dataRows.forEach((rowArr, ri) => {
      const excelRowNum = 5 + ri;
      const isZebra = ri % 2 === 1;
      const isSectionRow = Boolean(rowArr?._section);
      const values = isSectionRow ? rowArr.values : rowArr;

      const cells = cols
        .map((col, ci) => {
          const ref = `${colIndexToLetter(ci)}${excelRowNum}`;
          const rawVal = values[ci];
          const type = col.type || 'text';

          if (isSectionRow) {
            return `<c r="${ref}" t="inlineStr" s="2"><is><t>${xmlEscape(rawVal ?? '')}</t></is></c>`;
          }

          if (type === 'currency' && rawVal !== null && rawVal !== undefined && !Number.isNaN(Number(rawVal))) {
            return `<c r="${ref}" s="${isZebra ? 9 : 8}"><v>${Number(rawVal)}</v></c>`;
          }
          if (type === 'number' && rawVal !== null && rawVal !== undefined && !Number.isNaN(Number(rawVal))) {
            return `<c r="${ref}" s="${isZebra ? 11 : 10}"><v>${Number(rawVal)}</v></c>`;
          }
          const styleId =
            type === 'badge'
              ? 12
              : type === 'bold'
                ? isZebra
                  ? 7
                  : 6
                : isZebra
                  ? 5
                  : 4;
          const display = rawVal === null || rawVal === undefined || rawVal === '' ? '—' : String(rawVal);
          return `<c r="${ref}" t="inlineStr" s="${styleId}"><is><t>${xmlEscape(display)}</t></is></c>`;
        })
        .join('');
      rowsXmlParts.push(`<row r="${excelRowNum}" ht="${isSectionRow ? 22 : 20}" customHeight="1">${cells}</row>`);
    });

    const lastRowNum = Math.max(4, 4 + dataRows.length);
    const mergeXml =
      colCount > 1
        ? `<mergeCells count="2"><mergeCell ref="A1:${lastColLetter}1"/><mergeCell ref="A2:${lastColLetter}2"/></mergeCells>`
        : '';

    const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="20"/>
  ${colsXml}
  <sheetData>${rowsXmlParts.join('')}</sheetData>
  ${sheet.disableAutoFilter ? '' : `<autoFilter ref="A4:${lastColLetter}${lastRowNum}"/>`}
  ${mergeXml}
</worksheet>`;

    sheetEntries.push({ path: `xl/worksheets/sheet${sheetNum}.xml`, xml: sheetXml });
    wbSheetsXml.push(`<sheet name="${xmlEscape(safeName)}" sheetId="${sheetNum}" r:id="rId${sheetNum}"/>`);
    wbRelsXml.push(
      `<Relationship Id="rId${sheetNum}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sheetNum}.xml"/>`
    );
    contentOverrides.push(
      `<Override PartName="/xl/worksheets/sheet${sheetNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    );
  });

  const stylesRelId = `rId${sheets.length + 1}`;
  wbRelsXml.push(
    `<Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
  );

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${contentOverrides.join('\n  ')}
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${wbSheetsXml.join('')}</sheets>
</workbook>`
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${wbRelsXml.join('\n  ')}
</Relationships>`
  );

  zip.file('xl/styles.xml', stylesXml);
  sheetEntries.forEach((entry) => zip.file(entry.path, entry.xml));

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
};

export const exportDrilldownToExcel = async (title, columns, rows) => {
  try {
    const safeName = String(title || 'Zestawienie')
      .replace(/[\\/?*[\]:]/g, '')
      .slice(0, 30) || 'Dane';
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `ETA_Zarzad_${safeName.replace(/\s+/g, '_')}_${dateStamp}.xlsx`;

    const blob = await buildStyledWorkbookBlob([
      {
        name: safeName,
        bannerTitle: `ETA PANEL ZARZĄDU — ${title || 'ZESTAWIENIE'}`,
        subtitle: `Wygenerowano: ${new Date().toLocaleString('pl-PL')} • Liczba pozycji: ${(rows || []).length}`,
        columns: columns.map((col, idx) => ({
          label: col.label,
          type: idx === 0 ? 'bold' : col.key === 'status' ? 'badge' : 'text'
        })),
        rows: (rows || []).map((r) =>
          columns.map((col) => {
            const raw = col.exportValue ? col.exportValue(r) : r[col.key];
            return raw === null || raw === undefined ? '—' : raw;
          })
        )
      }
    ]);
    triggerBlobDownload(blob, filename);
    toast.success('Pobrano sprawozdanie Excel (.xlsx)');
  } catch (err) {
    console.error('Excel export error:', err);
    toast.error('Nie udało się wygenerować pliku Excel');
  }
};

export const exportCustomExecutiveWorkbook = async (data, options = {}) => {
  if (!data) return false;
  const {
    title = 'Sprawozdanie Zarządcze ETA',
    introNote = '',
    saveToArchive = true,
    sections = {
      kpi: true,
      orders: true,
      products: true,
      inquiries: true,
      issues: true,
      rcp: true,
      warranty: true,
      fleet: true,
      finance: true
    },
    detailedEntities = []
  } = options;

  try {
    const { kpis, drilldowns, range } = data;
    const rangeSubtitle = `Okres analizy: ${range?.label || '—'}${range?.prevLabel ? ` • Porównanie: ${range.prevLabel}` : ''} • Wygenerowano: ${new Date().toLocaleString('pl-PL')}`;
    const dateStamp = new Date().toISOString().slice(0, 10);
    const sheets = [];

    if (sections.kpi) {
      const kpiRows = [];
      if (introNote?.trim()) {
        kpiRows.push({ _section: true, values: ['Notatka Zarządu', introNote.trim(), '', ''] });
      }
      kpiRows.push(
        ['Dashboard ETA', 'Zlecenia w okresie', kpis.ordersPeriod.value, kpis.ordersPeriod.deltaPct !== null ? `${kpis.ordersPeriod.deltaPct}%` : '—'],
        ['Dashboard ETA', 'Aktywne zlecenia w toku', kpis.ordersPeriod.activeTotal, 'Stan bieżący'],
        ['Dashboard ETA', 'Wyprodukowane urządzenia / produkty', kpis.productsPeriod.value, kpis.productsPeriod.deltaPct !== null ? `${kpis.productsPeriod.deltaPct}%` : '—'],
        ['Dashboard ETA', 'Gotowość dokumentacji odbiorowej', `${kpis.productsPeriod.docReadyPct}%`, 'Kompletność'],
        ['Sprzedaż ETA', 'Zapytania ofertowe (konwersja)', `${kpis.inquiriesPeriod.value} (${kpis.inquiriesPeriod.conversionPct}%)`, kpis.inquiriesPeriod.deltaPct !== null ? `${kpis.inquiriesPeriod.deltaPct}%` : '—'],
        ['Jakość ETA', 'Usterki produkcyjne (otwarte obecnie)', `${kpis.qualityIssues.value} (otwarte: ${kpis.qualityIssues.openNow})`, kpis.qualityIssues.deltaPct !== null ? `${kpis.qualityIssues.deltaPct}%` : '—'],
        ['System RCP', 'Produktywne roboczogodziny zespołu', `${formatNumber(kpis.workforceRcp.hoursPeriod, 1)} h`, kpis.workforceRcp.deltaPct !== null ? `${kpis.workforceRcp.deltaPct}%` : '—'],
        ['Serwis i Gwarancje', 'Zgłoszenia gwarancyjne / Zgodność SLA', `${kpis.warrantySla.ticketsPeriod} (SLA: ${kpis.warrantySla.slaCompliancePct}%)`, kpis.warrantySla.deltaPct !== null ? `${kpis.warrantySla.deltaPct}%` : '—'],
        ['Flota ETA Baza', 'Gotowość operacyjna floty / Wyjazdy', `${kpis.fleetMobility.operationalCount}/${kpis.fleetMobility.totalFleet} (${kpis.fleetMobility.readinessPct}%) • ${kpis.fleetMobility.tripsPeriod} wyj.`, kpis.fleetMobility.tripsDeltaPct !== null ? `${kpis.fleetMobility.tripsDeltaPct}%` : '—'],
        ['Finanse Zarządcze', 'Wycena przychodów ze zleceń', formatPLN(kpis.financeExecutive.revenuePeriod), kpis.financeExecutive.revenueDeltaPct !== null ? `${kpis.financeExecutive.revenueDeltaPct}%` : '—'],
        ['Finanse Zarządcze', 'Zarejestrowane koszty operacyjne łącznie', formatPLN(kpis.financeExecutive.recordedCostsPeriod), 'Flota + Gwarancje + Wyceny']
      );

      sheets.push({
        name: 'Podsumowanie KPI',
        bannerTitle: `${title.toUpperCase()} — PODSUMOWANIE KPI`,
        subtitle: rangeSubtitle,
        columns: [
          { label: 'Obszar / System', type: 'bold', minWidth: 24 },
          { label: 'Wskaźnik zarządczy', type: 'text', minWidth: 34 },
          { label: 'Wartość bieżąca', type: 'bold', minWidth: 22 },
          { label: 'Zmiana % / Kontekst', type: 'badge', minWidth: 22 }
        ],
        rows: kpiRows
      });
    }

    if (sections.orders) {
      sheets.push({
        name: 'Zlecenia',
        bannerTitle: 'ETA — WYKAZ ZLECEŃ PRODUKCYJNYCH',
        subtitle: rangeSubtitle,
        columns: [
          { label: 'Nr zlecenia', type: 'bold', minWidth: 18 },
          { label: 'Nazwa zadania', type: 'text', minWidth: 32 },
          { label: 'Klient', type: 'text', minWidth: 26 },
          { label: 'Lokalizacja', type: 'text', minWidth: 18 },
          { label: 'Status', type: 'badge', minWidth: 18 },
          { label: 'Data', type: 'text', minWidth: 13 },
          { label: 'Wartość netto (wycena)', type: 'currency', minWidth: 20 },
          { label: 'Koszt szacowany', type: 'currency', minWidth: 18 }
        ],
        rows: (drilldowns.orders || []).map((o) => [
          o.order_number, o.name, o.client_name, o.city, o.status, o.date || '—', o.net_value || 0, o.estimated_cost || 0
        ])
      });
    }

    if (sections.products) {
      sheets.push({
        name: 'Produkcja',
        bannerTitle: 'ETA — WYPRODUKOWANE I REALIZOWANE URZĄDZENIA',
        subtitle: rangeSubtitle,
        columns: [
          { label: 'Model urządzenia', type: 'bold', minWidth: 24 },
          { label: 'Nr seryjny', type: 'text', minWidth: 18 },
          { label: 'Zlecenie', type: 'text', minWidth: 18 },
          { label: 'Klient', type: 'text', minWidth: 24 },
          { label: 'Status', type: 'badge', minWidth: 18 },
          { label: 'Dokumentacja', type: 'text', minWidth: 16 },
          { label: 'Data', type: 'text', minWidth: 13 }
        ],
        rows: (drilldowns.products || []).map((p) => [
          p.name, p.serial_number, p.order_number, p.client_name, p.status, p.doc_ready ? 'Kompletna' : 'W uzupełnieniu', p.date || '—'
        ])
      });
    }

    if (sections.inquiries) {
      sheets.push({
        name: 'Zapytania ofertowe',
        bannerTitle: 'ETA — REJESTR ZAPYTAŃ OFERTOWYCH',
        subtitle: rangeSubtitle,
        columns: [
          { label: 'Numer', type: 'bold', minWidth: 18 },
          { label: 'Temat zapytania', type: 'text', minWidth: 36 },
          { label: 'Kontrahent', type: 'text', minWidth: 24 },
          { label: 'Etap lejka', type: 'badge', minWidth: 18 },
          { label: 'Priorytet', type: 'text', minWidth: 14 },
          { label: 'Data wpływu', type: 'text', minWidth: 13 }
        ],
        rows: (drilldowns.inquiries || []).map((inq) => [
          inq.ticket_number, inq.subject, inq.sender_name, inq.status, inq.priority, inq.date || '—'
        ])
      });
    }

    if (sections.issues) {
      sheets.push({
        name: 'Jakość i Usterki',
        bannerTitle: 'ETA — ZGŁOSZENIA JAKOŚCIOWE I USTERKI',
        subtitle: rangeSubtitle,
        columns: [
          { label: 'Nr usterki', type: 'bold', minWidth: 16 },
          { label: 'Priorytet', type: 'text', minWidth: 14 },
          { label: 'Status', type: 'badge', minWidth: 18 },
          { label: 'Lokalizacja', type: 'text', minWidth: 22 },
          { label: 'Serwisant', type: 'text', minWidth: 20 },
          { label: 'Opis', type: 'text', minWidth: 36 },
          { label: 'Data zgłoszenia', type: 'text', minWidth: 14 }
        ],
        rows: (drilldowns.issues || []).map((iss) => [
          iss.issue_number, iss.priority, iss.status, iss.location, iss.assigned_to || '—', iss.description, iss.date || '—'
        ])
      });
    }

    if (sections.rcp) {
      sheets.push({
        name: 'Projekty RCP',
        bannerTitle: 'ETA RCP — ALOKACJA ROBOCZOGODZIN ZESPOŁU W PROJEKTACH',
        subtitle: rangeSubtitle,
        columns: [
          { label: 'Projekt / Zadanie', type: 'bold', minWidth: 34 },
          { label: 'Klient / Obszar', type: 'text', minWidth: 22 },
          { label: 'Roboczogodziny', type: 'number', minWidth: 16 },
          { label: 'Zaangażowane osoby', type: 'number', minWidth: 18 },
          { label: 'Udział %', type: 'badge', minWidth: 14 },
          { label: 'Status', type: 'text', minWidth: 14 }
        ],
        rows: (drilldowns.rcpProjects || []).map((p) => [
          p.name, p.client || '—', p.hours, p.workers, `${p.sharePct}%`, p.status || 'aktywny'
        ])
      });
    }

    if (sections.warranty) {
      sheets.push({
        name: 'Gwarancje',
        bannerTitle: 'ETA — REJESTR ZGŁOSZEŃ GWARANCYJNYCH I SLA',
        subtitle: rangeSubtitle,
        columns: [
          { label: 'Nr zgłoszenia', type: 'bold', minWidth: 18 },
          { label: 'Przedmiot', type: 'text', minWidth: 30 },
          { label: 'Kontrakt', type: 'text', minWidth: 18 },
          { label: 'Producent', type: 'text', minWidth: 22 },
          { label: 'Priorytet', type: 'text', minWidth: 12 },
          { label: 'Status', type: 'badge', minWidth: 16 },
          { label: 'SLA', type: 'text', minWidth: 14 },
          { label: 'Koszt serwisu', type: 'currency', minWidth: 16 },
          { label: 'Data wpływu', type: 'text', minWidth: 13 }
        ],
        rows: (drilldowns.warrantyTickets || []).map((t) => [
          t.ticket_number, t.title, t.contract_number, t.vendor_name, t.priority, t.status, t.sla_breached ? 'Przekroczone' : 'W normie', t.service_cost || 0, t.date || '—'
        ])
      });
    }

    if (sections.fleet) {
      sheets.push({
        name: 'Flota ETA Baza',
        bannerTitle: 'ETA BAZA — ZESTAWIENIE FLOTY I SPRZĘTU',
        subtitle: rangeSubtitle,
        columns: [
          { label: 'Pojazd / Maszyna', type: 'bold', minWidth: 26 },
          { label: 'Nr rejestracyjny', type: 'bold', minWidth: 16 },
          { label: 'Kategoria', type: 'text', minWidth: 18 },
          { label: 'Status operacyjny', type: 'badge', minWidth: 18 },
          { label: 'Przebieg (km)', type: 'number', minWidth: 15 },
          { label: 'Lokalizacja', type: 'text', minWidth: 20 },
          { label: 'Badanie tech. do', type: 'text', minWidth: 16 },
          { label: 'Polisa OC/AC do', type: 'text', minWidth: 16 }
        ],
        rows: (drilldowns.fleetVehicles || []).map((v) => [
          v.name, v.plate_number, v.type_label, v.status, v.mileage || 0, v.current_site, v.next_inspection_date, v.insurance_expiry
        ])
      });
    }

    if (sections.finance) {
      sheets.push({
        name: 'Finanse i Wyceny',
        bannerTitle: 'ETA — SKONSOLIDOWANE FINANSE I WYCENY ZARZĄDCZE (12 MIES.)',
        subtitle: rangeSubtitle,
        columns: [
          { label: 'Miesiąc', type: 'bold', minWidth: 16 },
          { label: 'Przychód (wyceny)', type: 'currency', minWidth: 20 },
          { label: 'Koszty łącznie', type: 'currency', minWidth: 20 },
          { label: 'Wynik netto', type: 'currency', minWidth: 20 }
        ],
        rows: (data.charts?.financeMonthlyTrend || []).map((m) => [
          m.month, m.revenue || 0, m.costs || 0, m.margin || 0
        ])
      });
    }

    (detailedEntities || []).forEach((ent, idx) => {
      const detailRows = [];
      detailRows.push({ _section: true, values: ['1. Parametry szczegółowe', '', '', ''] });
      (ent.fields || []).forEach((f) => {
        detailRows.push([f.label, f.value || '—', '', '']);
      });

      if (ent.checklist && ent.checklist.length > 0) {
        detailRows.push({ _section: true, values: ['2. Status wymaganej dokumentacji', '', '', ''] });
        ent.checklist.forEach((c) => {
          detailRows.push([c.label, c.ok ? 'Załączono / Potwierdzono' : 'Brak', '', '']);
        });
      }

      if (ent.files && ent.files.length > 0) {
        detailRows.push({ _section: true, values: [`3. Załączone dokumenty i pliki (${ent.files.length})`, '', '', ''] });
        ent.files.forEach((f) => {
          detailRows.push([f.category || 'Plik', f.name, f.source || '', '']);
        });
      }

      if (ent.notes) {
        detailRows.push({ _section: true, values: ['Opis i notatki w systemie', '', '', ''] });
        detailRows.push(['Treść', ent.notes, '', '']);
      }

      if (ent.conversation && ent.conversation.length > 0) {
        detailRows.push({ _section: true, values: [`Korespondencja w wątku (${ent.conversation.length})`, 'Nadawca', 'Data', 'Treść wiadomości'] });
        ent.conversation.forEach((m) => {
          detailRows.push([
            m.direction === 'outbound' ? 'Wysłana (ETA)' : m.direction === 'internal_note' ? 'Notatka wewn.' : 'Odebrana',
            m.from_name || m.from_email || '—',
            m.sent_at ? new Date(m.sent_at).toLocaleString('pl-PL') : '—',
            String(m.body_text || '').slice(0, 600)
          ]);
        });
      }

      (ent.subTables || []).forEach((st) => {
        detailRows.push({ _section: true, values: [st.title, '', '', ''] });
        if (st.rows.length > 0) {
          detailRows.push(st.columns.slice(0, 4).map((c) => c.label));
          st.rows.forEach((r) => {
            const vals = st.columns.slice(0, 4).map((c) => r[c.key] ?? '—');
            while (vals.length < 4) vals.push('');
            detailRows.push(vals);
          });
        }
      });

      sheets.push({
        name: `Karta ${idx + 1} ${String(ent.title || '').slice(0, 18)}`,
        bannerTitle: `KARTA SZCZEGÓŁOWA: ${ent.title}`,
        subtitle: `${ent.badge || ''} • Status: ${ent.status || '—'} • ${rangeSubtitle}`,
        disableAutoFilter: true,
        columns: [
          { label: 'Parametr / Pole', type: 'bold', minWidth: 28 },
          { label: 'Wartość / Szczegóły', type: 'text', minWidth: 42 },
          { label: 'Informacje dodatkowe', type: 'text', minWidth: 24 },
          { label: 'Uwagi / Treść', type: 'text', minWidth: 36 }
        ],
        rows: detailRows
      });
    });

    if (sheets.length === 0) {
      toast.error('Zaznacz przynajmniej jedną sekcję lub pozycję do sprawozdania');
      return false;
    }

    const filename = `Sprawozdanie_Zarzadcze_ETA_${dateStamp}.xlsx`;
    const blob = await buildStyledWorkbookBlob(sheets);
    triggerBlobDownload(blob, filename);

    let archived = false;
    if (saveToArchive) {
      archived = await archiveReportOnServer(blob, {
        title,
        format: 'xlsx',
        filename,
        periodLabel: range?.label,
        compareLabel: range?.prevLabel,
        sectionsCount: Object.values(sections).filter(Boolean).length,
        detailCount: detailedEntities.length
      });
    }

    toast.success(
      archived
        ? 'Pobrano sprawozdanie Excel i zapisano w zaszyfrowanym Archiwum'
        : 'Pobrano sprawozdanie Excel (.xlsx)'
    );
    return true;
  } catch (err) {
    console.error('Workbook export error:', err);
    toast.error('Nie udało się wygenerować sprawozdania Excel');
    return false;
  }
};

const escapeHtml = (str) =>
  String(str ?? '—')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const renderDeltaPillHtml = (delta, invert = false) => {
  if (delta === null || delta === undefined) return '';
  const n = Number(delta);
  if (n === 0) {
    return '<span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:9.5px;font-weight:700;background:#f4f4f5;color:#52525b;">0%</span>';
  }
  const pos = n > 0;
  const good = invert ? !pos : pos;
  const bg = good ? '#dcfce7' : '#ffe4e6';
  const fg = good ? '#15803d' : '#be123c';
  return `<span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:9.5px;font-weight:700;background:${bg};color:${fg};">${pos ? `+${n}%` : `${n}%`}</span>`;
};

const renderBarsHtml = (items, labelKey, valueKey, unit = '', barColor = '#ff7f1f') => {
  if (!items || items.length === 0) {
    return '<div style="font-size:10.5px;color:#737373;padding:6px 0;">Brak danych w wybranym okresie.</div>';
  }
  const maxVal = Math.max(1, ...items.map((x) => Number(x[valueKey]) || 0));
  return items
    .slice(0, 6)
    .map((item) => {
      const val = Number(item[valueKey]) || 0;
      const pct = Math.max(4, Math.round((val / maxVal) * 100));
      return `
        <table style="width:100%;border-collapse:collapse;margin-bottom:6px;">
          <tr>
            <td style="font-size:10px;font-weight:600;color:#262626;padding:0 8px 3px 0;line-height:1.3;">${escapeHtml(item[labelKey])}</td>
            <td style="font-size:10px;font-weight:700;color:#171717;text-align:right;white-space:nowrap;padding:0 0 3px 8px;line-height:1.3;">${formatNumber(val)}${unit}</td>
          </tr>
          <tr>
            <td colspan="2" style="padding:0;">
              <div style="height:7px;width:100%;background:#f4f4f5;border-radius:4px;">
                <div style="height:7px;width:${pct}%;background:${barColor};border-radius:4px;"></div>
              </div>
            </td>
          </tr>
        </table>
      `;
    })
    .join('');
};

const renderPdfTableSection = (title, columns, rows, { forcePageBreak = false, emptyText = 'Brak danych w wybranym okresie.' } = {}) => {
  const hasCountAlready = /\(\d+\)\s*$/.test(String(title || '').trim());
  const displayTitle = hasCountAlready ? title : `${title} (${rows.length})`;
  const isCompact = rows.length <= 10;

  return `
    <div class="${forcePageBreak ? 'pdf-page-break ' : ''}${isCompact ? 'pdf-no-break' : ''}" style="border:1px solid #e5e5e5;border-radius:10px;overflow:hidden;margin-bottom:14px;background:#ffffff;">
      <div class="pdf-no-break" style="background:#fff8f3;padding:8px 14px;border-bottom:1px solid #fed7aa;font-size:11.5px;font-weight:800;color:#9e3d0d;">
        ${escapeHtml(displayTitle)}
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:9.8px;text-align:left;">
        <thead>
          <tr style="background:#fafafa;border-bottom:1px solid #e5e5e5;color:#52525b;text-transform:uppercase;font-size:8.8px;">
            ${columns.map((c) => `<th style="padding:6px 8px;">${escapeHtml(c.label)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${
            rows.length === 0
              ? `<tr><td colspan="${columns.length}" style="padding:11px;text-align:center;color:#737373;">${escapeHtml(emptyText)}</td></tr>`
              : rows
                  .slice(0, 35)
                  .map(
                    (r, idx) => `
                    <tr class="pdf-no-break" style="border-bottom:1px solid #f0f0f0;background:${idx % 2 === 1 ? '#fafafa' : '#ffffff'};">
                      ${columns
                        .map((c, ci) => {
                          const val = c.render ? c.render(r) : r[c.key];
                          const weight = ci === 0 ? 'font-weight:700;color:#171717;' : 'color:#262626;';
                          const accent = c.key === 'status' ? 'font-weight:700;color:#c74d06;' : '';
                          return `<td style="padding:5.5px 8px;${weight}${accent}">${escapeHtml(val ?? '—')}</td>`;
                        })
                        .join('')}
                    </tr>`
                  )
                  .join('')
          }
        </tbody>
      </table>
    </div>
  `;
};

const renderDetailedEntityPageHtml = (ent, logoUrl) => {
  // Grupuj pola po 3 w osobne wiersze pdf-no-break, aby żaden kafelek parametru nie został przecięty w połowie
  const fieldRows = [];
  const fields = ent.fields || [];
  for (let i = 0; i < fields.length; i += 3) {
    fieldRows.push(fields.slice(i, i + 3));
  }

  return `
    <div class="pdf-page-break" style="padding-top:2px;">
      <div class="pdf-no-break">
        <div style="height:5px;width:100%;background:linear-gradient(90deg,#ff7f1f,#f06406,#f59e0b);border-radius:4px;margin-bottom:12px;"></div>

        <div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:10px;border-bottom:2px solid #ffeede;margin-bottom:14px;">
          <div>
            <div style="font-size:9px;font-weight:800;letter-spacing:1.2px;text-transform:uppercase;color:#f06406;">
              KARTA SZCZEGÓŁOWA • ${escapeHtml(ent.badge || '')}
            </div>
            <div style="font-size:17px;font-weight:800;color:#171717;margin-top:2px;">
              ${escapeHtml(ent.title)}
            </div>
          </div>
          <div style="text-align:right;">
            <img src="${logoUrl}" alt="ETA" crossorigin="anonymous" style="height:26px;width:auto;object-fit:contain;margin-bottom:4px;" onerror="this.style.display='none'" />
            ${
              ent.status
                ? `<div style="display:inline-block;padding:2px 9px;border-radius:999px;background:#fff4eb;border:1px solid #fed7aa;color:#c74d06;font-size:9.5px;font-weight:700;">Status: ${escapeHtml(ent.status)}</div>`
                : ''
            }
          </div>
        </div>
      </div>

      <!-- Parametry w nieprzecinających się wierszach po 3 -->
      <div style="margin-bottom:12px;">
        ${fieldRows
          .map(
            (rowFields) => `
            <div class="pdf-no-break" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:8px;">
              ${rowFields
                .map(
                  (f) => `
                  <div style="border:1px solid #e5e5e5;background:#fafafa;border-radius:8px;padding:7px 10px;">
                    <div style="font-size:8px;font-weight:700;text-transform:uppercase;color:#737373;margin-bottom:2px;">${escapeHtml(f.label)}</div>
                    <div style="font-size:10.5px;font-weight:700;color:#171717;word-break:break-word;line-height:1.35;">${escapeHtml(f.value || '—')}</div>
                  </div>`
                )
                .join('')}
            </div>`
          )
          .join('')}
      </div>

      ${
        ent.checklist && ent.checklist.length > 0
          ? `
          <div class="pdf-no-break" style="border:1px solid #e5e5e5;border-radius:8px;padding:9px 12px;margin-bottom:12px;background:#ffffff;">
            <div style="font-size:9px;font-weight:800;text-transform:uppercase;color:#52525b;margin-bottom:6px;">Status wymaganej dokumentacji</div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;">
              ${ent.checklist
                .map(
                  (c) => `
                  <span style="padding:3px 9px;border-radius:6px;font-size:9.5px;font-weight:700;background:${c.ok ? '#dcfce7' : '#fef3c7'};color:${c.ok ? '#15803d' : '#b45309'};">
                    ${c.ok ? '✓' : '○'} ${escapeHtml(c.label)}: ${c.ok ? 'Kompletne' : 'Brak'}
                  </span>`
                )
                .join('')}
            </div>
          </div>`
          : ''
      }

      ${
        ent.files && ent.files.length > 0
          ? `
          <div class="pdf-no-break" style="border:1px solid #e5e5e5;border-radius:8px;padding:9px 12px;margin-bottom:12px;background:#ffffff;">
            <div style="font-size:9px;font-weight:800;text-transform:uppercase;color:#52525b;margin-bottom:5px;">Załączone pliki i dokumenty (${ent.files.length})</div>
            <div style="font-size:9.8px;color:#262626;line-height:1.55;">
              ${ent.files.map((f) => `• <strong>${escapeHtml(f.category)}:</strong> ${escapeHtml(f.name)}`).join('<br/>')}
            </div>
          </div>`
          : ''
      }

      ${
        ent.notes
          ? `
          <div class="pdf-no-break" style="border:1px solid #fed7aa;background:#fffaf5;border-radius:8px;padding:9px 12px;margin-bottom:12px;">
            <div style="font-size:9px;font-weight:800;text-transform:uppercase;color:#9e3d0d;margin-bottom:4px;">Opis i notatki</div>
            <div style="font-size:10px;color:#262626;white-space:pre-line;line-height:1.45;">${escapeHtml(ent.notes)}</div>
          </div>`
          : ''
      }

      ${
        ent.conversation && ent.conversation.length > 0
          ? `
          <div style="margin-bottom:12px;">
            <div style="font-size:10.5px;font-weight:800;color:#9e3d0d;margin-bottom:6px;">Korespondencja e-mail (${ent.conversation.length})</div>
            ${ent.conversation
              .slice(0, 8)
              .map(
                (m) => `
                <div class="pdf-no-break" style="border:1px solid #e5e5e5;border-left:3px solid ${m.direction === 'outbound' ? '#ff7f1f' : '#3b82f6'};border-radius:6px;padding:8px 10px;margin-bottom:8px;background:#fafafa;">
                  <div style="font-size:9.2px;font-weight:700;color:#171717;margin-bottom:3px;">
                    ${m.direction === 'outbound' ? 'Wysłana (ETA)' : m.direction === 'internal_note' ? 'Notatka wewn.' : 'Odebrana'} • ${escapeHtml(m.from_name || m.from_email || '—')} • ${m.sent_at ? new Date(m.sent_at).toLocaleString('pl-PL') : ''}
                  </div>
                  <div style="font-size:9.8px;color:#262626;white-space:pre-line;line-height:1.4;">${escapeHtml(String(m.body_text || '').slice(0, 700))}</div>
                </div>`
              )
              .join('')}
          </div>`
          : ''
      }

      ${(ent.subTables || [])
        .map((st) => renderPdfTableSection(st.title, st.columns, st.rows))
        .join('')}
    </div>
  `;
};

export const exportCustomExecutivePdf = async (data, user, options = {}) => {
  if (!data) return false;
  const {
    title = 'Zintegrowane Sprawozdanie Zarządcze ETA',
    introNote = '',
    saveToArchive = true,
    sections = {
      kpi: true,
      charts: true,
      orders: true,
      products: true,
      inquiries: false,
      issues: false,
      rcp: true,
      warranty: true,
      fleet: true,
      finance: false
    },
    detailedEntities = []
  } = options;

  const toastId = toast.loading('Generowanie sprawozdania PDF...');

  try {
    const { kpis, charts, drilldowns, range } = data;
    const nowStr = new Date().toLocaleString('pl-PL');
    const authorStr = user?.full_name || user?.username || 'Zarząd ETA';
    const logoUrl = `${window.location.origin}/ETA-logo.png`;

    const kpiCards = [
      {
        title: 'Zlecenia w okresie',
        value: formatNumber(kpis.ordersPeriod.value),
        delta: renderDeltaPillHtml(kpis.ordersPeriod.deltaPct),
        sub: `Aktywne w toku: ${kpis.ordersPeriod.activeTotal} • Zakończone: ${kpis.ordersPeriod.completedPeriod}`
      },
      {
        title: 'Wyprodukowane urządzenia',
        value: formatNumber(kpis.productsPeriod.value),
        delta: renderDeltaPillHtml(kpis.productsPeriod.deltaPct),
        sub: `Gotowość dokumentacji: ${kpis.productsPeriod.docReadyPct}%`
      },
      {
        title: 'Zapytania ofertowe',
        value: formatNumber(kpis.inquiriesPeriod.value),
        delta: renderDeltaPillHtml(kpis.inquiriesPeriod.deltaPct),
        sub: `Konwersja: ${kpis.inquiriesPeriod.conversionPct}% (${kpis.inquiriesPeriod.wonCount} wygr.)`
      },
      {
        title: 'Jakość i usterki',
        value: `${kpis.qualityIssues.openNow} otw.`,
        delta: renderDeltaPillHtml(kpis.qualityIssues.deltaPct, true),
        sub: `W okresie: ${kpis.qualityIssues.value} • Rozwiązane: ${kpis.qualityIssues.resolutionRatePct}%`
      },
      {
        title: 'Zaangażowanie zespołu (RCP)',
        value: `${formatNumber(kpis.workforceRcp.hoursPeriod, 0)} h`,
        delta: renderDeltaPillHtml(kpis.workforceRcp.deltaPct),
        sub: `Aktywni dziś: ${kpis.workforceRcp.activeToday} os. • Śr. ${kpis.workforceRcp.avgHoursPerWorker} h/os.`
      },
      {
        title: 'Serwis gwarancyjny i SLA',
        value: `${kpis.warrantySla.slaCompliancePct}% SLA`,
        delta: renderDeltaPillHtml(kpis.warrantySla.deltaPct, true),
        sub: `Zgłoszenia: ${kpis.warrantySla.ticketsPeriod} (otw.: ${kpis.warrantySla.openNow}) • Kontrakty: ${kpis.warrantySla.activeContracts}`
      },
      {
        title: 'Gotowość floty (ETA Baza)',
        value: `${kpis.fleetMobility.readinessPct}%`,
        delta: renderDeltaPillHtml(kpis.fleetMobility.tripsDeltaPct),
        sub: `Sprawne: ${kpis.fleetMobility.operationalCount}/${kpis.fleetMobility.totalFleet} • Wyjazdy: ${kpis.fleetMobility.tripsPeriod}`
      },
      {
        title: 'Finanse i wyceny zarządcze',
        value: formatPLN(kpis.financeExecutive.revenuePeriod),
        delta: renderDeltaPillHtml(kpis.financeExecutive.revenueDeltaPct),
        sub: `Zarejestrowane koszty: ${formatPLN(kpis.financeExecutive.recordedCostsPeriod)}`
      }
    ];

    const bodyParts = [];

    if (introNote?.trim()) {
      bodyParts.push(`
        <div class="pdf-no-break" style="border:1px solid #fed7aa;border-left:4px solid #f06406;background:#fffaf5;border-radius:8px;padding:9px 14px;margin-bottom:14px;font-size:10.5px;color:#262626;line-height:1.45;">
          <strong style="color:#9e3d0d;display:block;margin-bottom:2px;">Komentarz wprowadzający:</strong>
          ${escapeHtml(introNote.trim())}
        </div>
      `);
    }

    if (sections.kpi) {
      bodyParts.push(`
        <div class="pdf-no-break" style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:14px;">
          ${kpiCards
            .map(
              (c) => `
              <div style="border:1px solid #fed7aa;background:#fffaf5;border-radius:10px;padding:9px 11px;">
                <div style="font-size:9.5px;font-weight:700;color:#737373;margin-bottom:3px;">${escapeHtml(c.title)}</div>
                <div style="display:flex;align-items:baseline;gap:6px;margin-bottom:3px;">
                  <span style="font-size:16px;font-weight:800;color:#171717;">${escapeHtml(c.value)}</span>
                  ${c.delta}
                </div>
                <div style="font-size:9px;color:#52525b;">${escapeHtml(c.sub)}</div>
              </div>`
            )
            .join('')}
        </div>
      `);
    }

    if (sections.charts) {
      bodyParts.push(`
        <div class="pdf-no-break" style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:10px;">
          <div style="border:1px solid #e5e5e5;border-radius:10px;padding:10px 13px;background:#ffffff;">
            <div style="font-size:11px;font-weight:800;color:#171717;margin-bottom:2px;">Struktura Zleceń wg Statusu</div>
            <div style="font-size:9px;color:#737373;margin-bottom:8px;">Rozkład portfela zamówień w analizowanym okresie</div>
            ${renderBarsHtml(charts.ordersByStatus, 'name', 'value', ' szt.', '#ff7f1f')}
          </div>

          <div style="border:1px solid #e5e5e5;border-radius:10px;padding:10px 13px;background:#ffffff;">
            <div style="font-size:11px;font-weight:800;color:#171717;margin-bottom:2px;">Top Projekty wg Zaangażowania Zespołu (RCP)</div>
            <div style="font-size:9px;color:#737373;margin-bottom:8px;">Alokacja roboczogodzin produkcyjno-projektowych</div>
            ${renderBarsHtml(charts.topRcpProjects, 'name', 'hours', ' h', '#f06406')}
          </div>
        </div>

        <div class="pdf-no-break" style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:14px;">
          <div style="border:1px solid #e5e5e5;border-radius:10px;padding:10px 13px;background:#ffffff;">
            <div style="font-size:11px;font-weight:800;color:#171717;margin-bottom:2px;">Serwis Gwarancyjny wg Producentów / Dostawców</div>
            <div style="font-size:9px;color:#737373;margin-bottom:8px;">Rozkład interwencji gwarancyjnych</div>
            ${renderBarsHtml(charts.warrantyByVendor, 'name', 'count', ' zgł.', '#10b981')}
          </div>

          <div style="border:1px solid #e5e5e5;border-radius:10px;padding:10px 13px;background:#ffffff;">
            <div style="font-size:11px;font-weight:800;color:#171717;margin-bottom:2px;">Struktura Floty i Sprzętu (ETA Baza)</div>
            <div style="font-size:9px;color:#737373;margin-bottom:8px;">Zasoby mobilne firmy wg kategorii</div>
            ${renderBarsHtml(charts.fleetByType, 'name', 'value', ' jedn.', '#3b82f6')}
          </div>
        </div>
      `);
    }

    const hasTables =
      sections.orders || sections.products || sections.inquiries || sections.issues || sections.rcp || sections.warranty || sections.fleet || sections.finance;

    if (hasTables && (sections.kpi || sections.charts)) {
      bodyParts.push('<div class="pdf-page-break"></div>');
    }

    if (sections.orders) {
      bodyParts.push(
        renderPdfTableSection(
          'Wykaz Zleceń Produkcyjnych',
          [
            { key: 'order_number', label: 'Nr zlecenia' },
            { key: 'name', label: 'Nazwa zadania' },
            { key: 'client_name', label: 'Klient' },
            { key: 'city', label: 'Lokalizacja' },
            { key: 'status', label: 'Status' },
            { key: 'date', label: 'Data' }
          ],
          drilldowns.orders || []
        )
      );
    }

    if (sections.products) {
      bodyParts.push(
        renderPdfTableSection(
          'Wyprodukowane i Realizowane Urządzenia',
          [
            { key: 'name', label: 'Model / Urządzenie' },
            { key: 'serial_number', label: 'Nr seryjny' },
            { key: 'order_number', label: 'Zlecenie' },
            { key: 'client_name', label: 'Klient' },
            { key: 'status', label: 'Status' },
            { key: 'doc_ready', label: 'Dokumentacja', render: (r) => (r.doc_ready ? 'Kompletna' : 'W toku') }
          ],
          drilldowns.products || []
        )
      );
    }

    if (sections.inquiries) {
      bodyParts.push(
        renderPdfTableSection(
          'Zapytania Ofertowe (Sprzedaż)',
          [
            { key: 'ticket_number', label: 'Numer' },
            { key: 'subject', label: 'Temat zapytania' },
            { key: 'sender_name', label: 'Kontrahent' },
            { key: 'status', label: 'Etap' },
            { key: 'date', label: 'Data' }
          ],
          drilldowns.inquiries || []
        )
      );
    }

    if (sections.issues) {
      bodyParts.push(
        renderPdfTableSection(
          'Zgłoszenia Jakościowe i Usterki',
          [
            { key: 'issue_number', label: 'Nr usterki' },
            { key: 'priority', label: 'Priorytet' },
            { key: 'status', label: 'Status' },
            { key: 'location', label: 'Lokalizacja' },
            { key: 'assigned_to', label: 'Serwisant' },
            { key: 'date', label: 'Data' }
          ],
          drilldowns.issues || []
        )
      );
    }

    if (sections.rcp) {
      bodyParts.push(
        renderPdfTableSection(
          'Zaangażowanie Zespołu w Projektach (RCP)',
          [
            { key: 'name', label: 'Projekt / Zadanie' },
            { key: 'client', label: 'Klient / Obszar' },
            { key: 'hours', label: 'Roboczogodziny', render: (r) => `${r.hours} h` },
            { key: 'workers', label: 'Osoby' },
            { key: 'sharePct', label: 'Udział %', render: (r) => `${r.sharePct}%` },
            { key: 'status', label: 'Status' }
          ],
          drilldowns.rcpProjects || []
        )
      );
    }

    if (sections.warranty) {
      bodyParts.push(
        renderPdfTableSection(
          'Serwis Gwarancyjny i Zgłoszenia SLA',
          [
            { key: 'ticket_number', label: 'Nr zgłoszenia' },
            { key: 'title', label: 'Przedmiot' },
            { key: 'contract_number', label: 'Kontrakt' },
            { key: 'vendor_name', label: 'Producent' },
            { key: 'status', label: 'Status' },
            { key: 'sla_breached', label: 'SLA', render: (r) => (r.sla_breached ? 'Przekroczone' : 'W normie') }
          ],
          drilldowns.warrantyTickets || []
        )
      );
    }

    if (sections.fleet) {
      bodyParts.push(
        renderPdfTableSection(
          'Wykaz Floty i Sprzętu (ETA Baza)',
          [
            { key: 'name', label: 'Pojazd / Maszyna' },
            { key: 'plate_number', label: 'Nr rej.' },
            { key: 'type_label', label: 'Kategoria' },
            { key: 'status', label: 'Status' },
            { key: 'current_site', label: 'Lokalizacja' },
            { key: 'next_inspection_date', label: 'Badanie tech.' }
          ],
          drilldowns.fleetVehicles || [],
          { forcePageBreak: (drilldowns.fleetVehicles || []).length > 10 }
        )
      );
    }

    if (sections.finance) {
      bodyParts.push(
        renderPdfTableSection(
          'Zestawienie Finansowe i Wyceny Zarządcze (12 mies.)',
          [
            { key: 'month', label: 'Miesiąc' },
            { key: 'revenue', label: 'Przychody (wyceny)', render: (r) => formatPLN(r.revenue) },
            { key: 'costs', label: 'Koszty łącznie', render: (r) => formatPLN(r.costs) },
            { key: 'margin', label: 'Wynik netto', render: (r) => formatPLN(r.margin) }
          ],
          charts.financeMonthlyTrend || [],
          { forcePageBreak: true }
        )
      );
    }

    const detailPagesHtml = (detailedEntities || [])
      .map((ent) => renderDetailedEntityPageHtml(ent, logoUrl))
      .join('');

    const reportHtml = `
      <div id="eta-executive-pdf-root" style="width:1040px;padding:16px 22px;background:#ffffff;color:#171717;font-family:'Segoe UI',Arial,sans-serif;box-sizing:border-box;">
        <div class="pdf-no-break">
          <div style="height:5px;width:100%;background:linear-gradient(90deg,#ff7f1f,#f06406,#f59e0b);border-radius:5px;margin-bottom:12px;"></div>
          <div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:12px;border-bottom:2px solid #ffeede;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:12px;">
              <img src="${logoUrl}" alt="ETA" crossorigin="anonymous" style="height:36px;width:auto;object-fit:contain;" onerror="this.style.display='none'" />
              <div>
                <div style="font-size:9.5px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase;color:#f06406;">
                  SPRAWOZDANIE ZARZĄDCZE • ETA
                </div>
                <div style="font-size:18px;font-weight:800;color:#171717;margin-top:2px;">
                  ${escapeHtml(title)}
                </div>
              </div>
            </div>
            <div style="text-align:right;font-size:10px;color:#52525b;line-height:1.45;">
              <div><strong style="color:#171717;">Okres analizy:</strong> ${escapeHtml(range?.label || '—')}</div>
              ${range?.prevLabel ? `<div><strong style="color:#171717;">Baza porównania:</strong> ${escapeHtml(range.prevLabel)}</div>` : ''}
              <div><strong style="color:#171717;">Wygenerowano:</strong> ${escapeHtml(nowStr)} (${escapeHtml(authorStr)})</div>
            </div>
          </div>
        </div>

        ${bodyParts.join('')}
        ${detailPagesHtml}

        <div class="pdf-no-break" style="display:flex;justify-content:space-between;font-size:9px;color:#a3a3a3;padding-top:10px;margin-top:12px;border-top:1px solid #f4f4f5;">
          <span>Dokument poufny — Wyłącznie do użytku wewnętrznego Zarządu ETA</span>
          <span>ETA Dashboard • System RCP • Moduł Gwarancji • ETA Baza</span>
        </div>
      </div>
    `;

    const html2pdfModule = await import('html2pdf.js');
    const html2pdf = html2pdfModule.default || html2pdfModule;
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `Sprawozdanie_Zarzadcze_ETA_${dateStamp}.pdf`;

    const pdfBlob = await html2pdf()
      .set({
        margin: [6, 6, 6, 6],
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          backgroundColor: '#ffffff',
          windowWidth: 1080,
          onclone: (clonedDoc) => {
            clonedDoc.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => node.remove());
            clonedDoc.body.style.background = '#ffffff';
            clonedDoc.body.style.margin = '0';
          }
        },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' },
        pagebreak: {
          mode: ['css', 'legacy'],
          before: '.pdf-page-break',
          avoid: ['.pdf-no-break', 'tr', 'thead']
        }
      })
      .from(reportHtml, 'string')
      .outputPdf('blob');

    triggerBlobDownload(pdfBlob, filename);

    let archived = false;
    if (saveToArchive) {
      archived = await archiveReportOnServer(pdfBlob, {
        title,
        format: 'pdf',
        filename,
        periodLabel: range?.label,
        compareLabel: range?.prevLabel,
        sectionsCount: Object.values(sections).filter(Boolean).length,
        detailCount: detailedEntities.length
      });
    }

    toast.success(
      archived
        ? 'Pobrano sprawozdanie PDF i zapisano w zaszyfrowanym Archiwum'
        : 'Pobrano sprawozdanie PDF',
      { id: toastId }
    );
    return true;
  } catch (err) {
    console.error('PDF export error:', err);
    toast.error('Nie udało się wygenerować sprawozdania PDF.', { id: toastId });
    return false;
  }
};
