import fs from 'fs';
import readline from 'readline';

async function getTableColumns(filePath, targetTables) {
  const fileStream = fs.createReadStream(filePath);
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  const tables = {};
  let currentTable = null;
  let inCreateTable = false;

  for await (const line of rl) {
    const trimmed = line.trim();
    const createMatch = trimmed.match(/^CREATE TABLE [`"]([^`"]+)[`"]/i);
    if (createMatch) {
      currentTable = createMatch[1];
      if (targetTables.includes(currentTable)) {
        tables[currentTable] = [];
        inCreateTable = true;
      } else {
        inCreateTable = false;
      }
      continue;
    }

    if (inCreateTable) {
      if (trimmed.startsWith(') ENGINE') || trimmed.endsWith(';')) {
        inCreateTable = false;
        continue;
      }
      const colMatch = trimmed.match(/^[`"]([^`"]+)[`"]\s+([A-Za-z0-9_()]+)(.*)/);
      if (colMatch) {
        tables[currentTable].push({
          name: colMatch[1],
          type: colMatch[2],
          definition: trimmed.replace(/,$/, '')
        });
      }
    }
  }
  return tables;
}

async function run() {
  const dashCols = await getTableColumns('c:/Users/Jakub Kuchorz/Desktop/dashboardeta/eta_dashboard_backup.sql', [
    'documents', 'document_folders', 'document_versions', 'eta_products', 'orders', 'clients', 'components'
  ]);
  for (const [tbl, cols] of Object.entries(dashCols)) {
    console.log(`\n=== ${tbl} ===`);
    cols.forEach(c => console.log(`  ${c.name} (${c.type})`));
  }
}

run();
