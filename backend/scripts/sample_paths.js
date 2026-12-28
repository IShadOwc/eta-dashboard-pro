import fs from 'fs';
import readline from 'readline';

async function sampleFilePaths() {
  const fileStream = fs.createReadStream('c:/Users/Jakub Kuchorz/Desktop/dashboardeta/eta_dashboard_backup.sql');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  let inDocs = false;
  let inVersions = false;
  let inProducts = false;
  const docSamples = [];
  const versionSamples = [];
  const productSamples = [];

  for await (const line of rl) {
    if (line.includes('INSERT INTO `documents`')) {
      docSamples.push(line.slice(0, 500));
    }
    if (line.includes('INSERT INTO `document_versions`')) {
      versionSamples.push(line.slice(0, 500));
    }
    if (line.includes('INSERT INTO `eta_products`')) {
      productSamples.push(line.slice(0, 500));
    }
  }

  console.log('DOCUMENTS INSERT SAMPLES:');
  docSamples.slice(0, 2).forEach(s => console.log(s));
  console.log('\nDOCUMENT VERSIONS INSERT SAMPLES:');
  versionSamples.slice(0, 2).forEach(s => console.log(s));
  console.log('\nETA PRODUCTS INSERT SAMPLES:');
  productSamples.slice(0, 2).forEach(s => console.log(s));
}

sampleFilePaths();
