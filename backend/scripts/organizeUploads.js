import { connectDB } from '../config/db.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import IssueAttachment from '../models/IssueAttachment.js';
import SoftwareFile from '../models/SoftwareFile.js';
import SoftwareProject from '../models/SoftwareProject.js';
import { organizeAllMisplacedUploads } from '../utils/fileStorageHelper.js';

async function run() {
  try {
    await connectDB();
    console.log('=== Rozpoczynanie porządkowania plików w /uploads/ ===');
    const summary = await organizeAllMisplacedUploads({
      Order,
      Product,
      IssueAttachment,
      SoftwareFile,
      SoftwareProject
    });
    console.log('=== Podsumowanie ===');
    console.log(`Zaktualizowane zamówienia: ${summary.ordersUpdated}`);
    console.log(`Zaktualizowane produkty:   ${summary.productsUpdated}`);
    console.log(`Zaktualizowane usterki:    ${summary.issuesUpdated}`);
    console.log(`Zaktualizowany soft:       ${summary.softwareUpdated}`);
    console.log(`Przeniesione luźne pliki:  ${summary.looseFilesMoved}`);
    if (summary.movedDetails.length > 0) {
      console.log('\nSzczegóły przeniesionych plików:');
      for (const item of summary.movedDetails) {
        console.log(`  [${item.entityType}: ${item.entityLabel}] ${item.from} -> ${item.to}`);
      }
    }
    process.exit(0);
  } catch (err) {
    console.error('Błąd skryptu organizeUploads:', err);
    process.exit(1);
  }
}

run();

