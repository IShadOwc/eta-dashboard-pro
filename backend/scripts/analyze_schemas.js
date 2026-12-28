import fs from 'fs';
import readline from 'readline';

async function parseDump(filePath) {
  const fileStream = fs.createReadStream(filePath);
  const rl = readline.createInterface({
    input: fileStream,
    crlfDelay: Infinity
  });

  const tables = {};
  let currentTable = null;
  let inCreateTable = false;

  for await (const line of rl) {
    const trimmed = line.trim();

    const createMatch = trimmed.match(/^CREATE TABLE [`"]([^`"]+)[`"]/i);
    if (createMatch) {
      currentTable = createMatch[1];
      tables[currentTable] = { columns: [], rows: 0, sampleInserts: [] };
      inCreateTable = true;
      continue;
    }

    if (inCreateTable) {
      if (trimmed.startsWith(') ENGINE') || trimmed.endsWith(';')) {
        inCreateTable = false;
        continue;
      }
      const colMatch = trimmed.match(/^[`"]([^`"]+)[`"]\s+([A-Za-z0-9_()]+)(.*)/);
      if (colMatch) {
        tables[currentTable].columns.push({
          name: colMatch[1],
          type: colMatch[2],
          definition: trimmed.replace(/,$/, '')
        });
      }
    }

    if (trimmed.startsWith('INSERT INTO')) {
      const insMatch = trimmed.match(/^INSERT INTO [`"]([^`"]+)[`"]/i);
      if (insMatch) {
        const tbl = insMatch[1];
        if (!tables[tbl]) {
          tables[tbl] = { columns: [], rows: 0, sampleInserts: [] };
        }
        // Count entries by finding pattern ),( or counting ends
        // Quick estimate: count occurrences of '),(' + 1
        const count = (trimmed.match(/\),\(/g) || []).length + 1;
        tables[tbl].rows += count;
        if (tables[tbl].sampleInserts.length < 2) {
          tables[tbl].sampleInserts.push(trimmed.slice(0, 300) + '...');
        }
      }
    }
  }

  return tables;
}

async function main() {
  console.log('Analyzing ETA Dashboard...');
  const dash = await parseDump('c:/Users/Jakub Kuchorz/Desktop/dashboardeta/eta_dashboard_backup.sql');
  console.log('\n--- ETA DASHBOARD TABLES ---');
  for (const [t, data] of Object.entries(dash)) {
    console.log(`${t}: ${data.rows} rows, ${data.columns.length} columns`);
  }

  console.log('\nAnalyzing RCP...');
  const rcp = await parseDump('c:/Users/Jakub Kuchorz/Desktop/dashboardeta/rcp/rcp_2026-09-08_00-00.sql');
  console.log('\n--- RCP TABLES ---');
  for (const [t, data] of Object.entries(rcp)) {
    console.log(`${t}: ${data.rows} rows, ${data.columns.length} columns`);
  }
}

main().catch(console.error);
