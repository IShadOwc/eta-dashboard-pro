import fs from 'fs';
import path from 'path';
import readline from 'readline';

const BASE_DIR = 'c:/Users/Jakub Kuchorz/Desktop/dashboardeta';

function cleanVal(v) {
  let trimmed = v.trim();
  if (trimmed === 'NULL') return null;
  if ((trimmed.startsWith("'") && trimmed.endsWith("'")) || (trimmed.startsWith('"') && trimmed.endsWith('"'))) {
    trimmed = trimmed.substring(1, trimmed.length - 1);
  }
  return trimmed;
}

async function parseDumpTables(filePath, tableNames) {
  const fileStream = fs.createReadStream(filePath);
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  const tables = {};
  for (const t of tableNames) tables[t] = { columns: [], rows: [] };

  let currentTable = null;
  let inCreateTable = false;

  for await (const line of rl) {
    const trimmed = line.trim();
    const createMatch = trimmed.match(/^CREATE TABLE [`"]([^`"]+)[`"]/i);
    if (createMatch) {
      currentTable = createMatch[1];
      inCreateTable = tableNames.includes(currentTable);
      continue;
    }

    if (inCreateTable) {
      if (trimmed.startsWith(') ENGINE') || trimmed.endsWith(';')) {
        inCreateTable = false;
        continue;
      }
      const colMatch = trimmed.match(/^[`"]([^`"]+)[`"]/);
      if (colMatch) {
        tables[currentTable].columns.push(colMatch[1]);
      }
    }

    if (trimmed.startsWith('INSERT INTO')) {
      const insMatch = trimmed.match(/^INSERT INTO [`"]([^`"]+)[`"]/i);
      if (insMatch && tableNames.includes(insMatch[1])) {
        const tbl = insMatch[1];
        const valPart = trimmed.substring(trimmed.indexOf('VALUES') + 6);
        const tuples = extractTuples(valPart);
        for (const t of tuples) {
          tables[tbl].rows.push(t);
        }
      }
    }
  }

  return tables;
}

function extractTuples(str) {
  const results = [];
  let inParen = false;
  let inQuote = false;
  let quoteChar = '';
  let isEscaped = false;
  let current = '';

  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    if (isEscaped) {
      current += char;
      isEscaped = false;
      continue;
    }
    if (char === '\\') {
      current += char;
      isEscaped = true;
      continue;
    }
    if (inQuote) {
      current += char;
      if (char === quoteChar) {
        inQuote = false;
      }
      continue;
    }
    if (char === "'" || char === '"') {
      inQuote = true;
      quoteChar = char;
      current += char;
      continue;
    }
    if (char === '(' && !inParen) {
      inParen = true;
      current = '';
      continue;
    }
    if (char === ')' && inParen) {
      inParen = false;
      results.push(parseTupleValues(current));
      current = '';
      continue;
    }
    if (inParen) {
      current += char;
    }
  }

  return results;
}

function parseTupleValues(content) {
  const values = [];
  let inQuote = false;
  let quoteChar = '';
  let isEscaped = false;
  let curVal = '';

  for (let i = 0; i < content.length; i++) {
    const c = content[i];
    if (isEscaped) {
      curVal += c;
      isEscaped = false;
      continue;
    }
    if (c === '\\') {
      isEscaped = true;
      continue;
    }
    if (inQuote) {
      if (c === quoteChar) {
        inQuote = false;
      } else {
        curVal += c;
      }
      continue;
    }
    if (c === "'" || c === '"') {
      inQuote = true;
      quoteChar = c;
      continue;
    }
    if (c === ',') {
      values.push(cleanVal(curVal));
      curVal = '';
      continue;
    }
    curVal += c;
  }
  values.push(cleanVal(curVal));
  return values;
}

async function run() {
  const data = await parseDumpTables('c:/Users/Jakub Kuchorz/Desktop/dashboardeta/eta_dashboard_backup.sql', [
    'document_folders', 'documents', 'document_versions'
  ]);

  const cols = data.document_versions.columns;
  const pathIdx = cols.indexOf('file_path');
  const docIdIdx = cols.indexOf('document_id');
  const verIdx = cols.indexOf('version_number');

  let existCount = 0;
  let missingCount = 0;
  const missingFiles = [];
  const existingFiles = [];

  for (const row of data.document_versions.rows) {
    const relPath = row[pathIdx];
    if (!relPath) {
      missingCount++;
      missingFiles.push({ docId: row[docIdIdx], ver: row[verIdx], path: relPath, reason: 'Pusta ścieżka w bazie' });
      continue;
    }
    const fullPath = path.resolve(BASE_DIR, relPath);
    if (fs.existsSync(fullPath)) {
      existCount++;
      existingFiles.push({ docId: row[docIdIdx], ver: row[verIdx], path: relPath, size: fs.statSync(fullPath).size });
    } else {
      missingCount++;
      missingFiles.push({ docId: row[docIdIdx], ver: row[verIdx], path: relPath, reason: 'Plik nie istnieje pod ścieżką: ' + relPath });
    }
  }

  console.log(`\n=== WYNIKI AUDYTU WERSJI DOKUMENTÓW ===`);
  console.log(`Liczba wersji w bazie: ${data.document_versions.rows.length}`);
  console.log(`Pliki ISTNIEJĄCE na dysku: ${existCount}`);
  console.log(`Pliki BRAKUJĄCE na dysku: ${missingCount}`);
  if (existingFiles.length > 0) {
    console.log('\nPrzykłady plików ISTNIEJĄCYCH:');
    console.log(existingFiles.slice(0, 5));
  }
  if (missingFiles.length > 0) {
    console.log('\nPrzykłady plików BRAKUJĄCYCH:');
    console.log(missingFiles.slice(0, 5));
  }
}

run().catch(console.error);
