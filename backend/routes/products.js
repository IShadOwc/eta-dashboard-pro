import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import Product from '../models/Product.js';
import Order from '../models/Order.js';
import Client from '../models/Client.js';
import SerialCounter from '../models/SerialCounter.js';
import User from '../models/User.js';
import { sendNotification } from '../services/notificationService.js';
import ProductBOM from '../models/ProductBOM.js';
import Component from '../models/Component.js';
import ComponentSerial from '../models/ComponentSerial.js';
import TestExecution from '../models/TestExecution.js';
import sequelize from '../config/db.js';
import logger from '../utils/logger.js';

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ZipArchive } from 'archiver';
import { trashEntity, rollbackTrash } from '../services/trashService.js';
import {
  organizeProductFiles,
  findPhysicalFileForDbPath,
  sanitizeFileName,
  sanitizeFolderName,
  UPLOADS_ROOT,
  PRODUCTS_UPLOADS_DIR,
  getProductFolderName
} from '../utils/fileStorageHelper.js';

const PRODUCT_FILE_CATEGORIES = {
  pdf_path: {
    folder: '01_Protokol_FAT_Dokumentacja',
    slug: 'Protokol_FAT_Dokumentacja',
    label: 'Protokół FAT / Dokumentacja techniczna'
  },
  soft_path: {
    folder: '02_Pliki_Konfiguracyjne',
    slug: 'Pliki_Konfiguracyjne',
    label: 'Pliki konfiguracyjne'
  },
  conformity_declaration_path: {
    folder: '03_Deklaracja_Zgodnosci',
    slug: 'Deklaracja_Zgodnosci',
    label: 'Deklaracja zgodności'
  },
  handover_protocol: {
    folder: '04_Protokol_Zdawczo_Odbiorczy',
    slug: 'Protokol_Zdawczo_Odbiorczy',
    label: 'Protokół zdawczo-odbiorczy'
  },
  photos: {
    folder: '05_Zdjecia',
    slug: 'Zdjecia',
    label: 'Zdjęcia'
  },
  screenshots: {
    folder: '06_Screenshoty',
    slug: 'Screenshoty',
    label: 'Screenshoty'
  }
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_DIR = path.resolve(__dirname, '../uploads');

const router = express.Router();

router.use(protect);

// Pobierz wszystkie aktywne produkty
router.get('/', async (req, res) => {
  try {
    const products = await Product.findAll({
      where: { active: true },
      include: [
        {
          model: Order,
          as: 'order',
          include: [
            { model: Client, as: 'client' },
            { model: Client, as: 'recipient' }
          ]
        },
        { model: Client, as: 'client' }
      ],
      order: [['last_update', 'DESC']]
    });
    res.json(products);
  } catch (error) {
    logger.error('Błąd pobierania produktów: ' + error.message);
    res.status(500).json({ message: 'Błąd serwera' });
  }
});

// Pobierz proponowany następny numer seryjny
router.get('/next-serial', async (req, res) => {
  try {
    const marker = req.query.marker;
    if (!marker) return res.json({ next_serial: null });

    const currentYear = new Date().getFullYear();
    const counter = await SerialCounter.findOne({
      where: { marker, year: currentYear }
    });

    const nextNumber = counter ? counter.last_number + 1 : 1;
    const formattedNumber = String(nextNumber).padStart(3, '0');
    
    res.json({ next_serial: `${formattedNumber}/${currentYear}` });
  } catch (error) {
    logger.error('Błąd pobierania następnego numeru seryjnego: ' + error.message);
    res.status(500).json({ message: 'Błąd serwera', next_serial: null });
  }
});

// Pobierz pliki produktu jako uporządkowane archiwum ZIP (cały pakiet lub wybrana kategoria)
router.get('/:id/download-files', async (req, res) => {
  try {
    const product = await Product.findByPk(req.params.id);
    if (!product || !product.active) {
      return res.status(404).json({ message: 'Produkt nie znaleziony' });
    }

    const category = String(req.query.category || 'all').trim();
    if (category !== 'all' && !PRODUCT_FILE_CATEGORIES[category]) {
      return res.status(400).json({ message: 'Nieprawidłowa kategoria plików' });
    }

    const fieldsToExport = category === 'all'
      ? Object.keys(PRODUCT_FILE_CATEGORIES)
      : [category];

    const productDir = path.join(PRODUCTS_UPLOADS_DIR, getProductFolderName(product));
    const extraSearchDirs = fs.existsSync(productDir) ? [productDir] : [];

    const productBaseName = sanitizeFolderName(
      [product.name, product.serial_number].filter(Boolean).join('_'),
      `produkt_${product.id}`
    );

    const rootFolder = category === 'all'
      ? productBaseName
      : `${productBaseName}_${PRODUCT_FILE_CATEGORIES[category].slug}`;
    const zipFileName = category === 'all'
      ? `${productBaseName}_pliki.zip`
      : `${rootFolder}.zip`;

    const entriesToZip = [];
    const usedZipPaths = new Set();

    for (const fieldKey of fieldsToExport) {
      const rawVal = product[fieldKey];
      if (!rawVal || typeof rawVal !== 'string' || !rawVal.trim()) continue;

      const separator = rawVal.includes('|') ? '|' : ',';
      const rawPaths = rawVal
        .split(separator)
        .map(p => p.trim())
        .filter(Boolean);

      const subFolder = category === 'all'
        ? `${rootFolder}/${PRODUCT_FILE_CATEGORIES[fieldKey].folder}`
        : rootFolder;

      for (const rawPath of rawPaths) {
        const physicalPath = findPhysicalFileForDbPath(rawPath, extraSearchDirs);
        if (!physicalPath) continue;

        const resolvedPath = path.resolve(physicalPath);
        if (!resolvedPath.startsWith(UPLOADS_ROOT + path.sep)) continue;
        if (!fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isFile()) continue;

        const cleanName = sanitizeFileName(path.basename(resolvedPath), { stripTimestamp: true });
        const ext = path.extname(cleanName);
        const base = path.basename(cleanName, ext);

        let candidateName = cleanName;
        let suffix = 2;
        while (usedZipPaths.has(`${subFolder}/${candidateName}`.toLowerCase())) {
          candidateName = `${base}_${suffix}${ext}`;
          suffix += 1;
        }

        const zipEntryPath = `${subFolder}/${candidateName}`;
        usedZipPaths.add(zipEntryPath.toLowerCase());
        entriesToZip.push({ physicalPath: resolvedPath, zipEntryPath });
      }
    }

    if (entriesToZip.length === 0) {
      return res.status(404).json({ message: 'Brak dostępnych plików na serwerze do pobrania.' });
    }

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${zipFileName}"`);
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');

    const archive = new ZipArchive({ zlib: { level: 6 } });

    archive.on('warning', (err) => {
      if (err.code === 'ENOENT') {
        logger.warn(`Ostrzeżenie archivera dla produktu ${product.id}: ${err.message}`);
      } else {
        logger.error(`Błąd ostrzeżenia archivera dla produktu ${product.id}: ${err.message}`);
      }
    });

    archive.on('error', (err) => {
      logger.error(`Błąd tworzenia ZIP dla produktu ${product.id}: ${err.message}`);
      if (!res.headersSent) {
        res.status(500).json({ message: 'Błąd podczas pakowania plików do archiwum ZIP' });
      } else {
        res.end();
      }
    });

    archive.pipe(res);

    for (const entry of entriesToZip) {
      archive.file(entry.physicalPath, { name: entry.zipEntryPath });
    }

    await archive.finalize();
  } catch (error) {
    logger.error('Błąd pobierania paczki plików produktu: ' + error.message);
    if (!res.headersSent) {
      res.status(500).json({ message: 'Błąd serwera podczas generowania archiwum ZIP' });
    }
  }
});

// Pobierz pojedynczy produkt
router.get('/:id', async (req, res) => {
  try {
    const product = await Product.findByPk(req.params.id, {
      include: [
        {
          model: Order,
          as: 'order',
          include: [
            { model: Client, as: 'client' },
            { model: Client, as: 'recipient' }
          ]
        },
        { model: Client, as: 'client' },
        {
          model: ProductBOM,
          as: 'bom_items',
          include: [
            { model: Component, as: 'component' },
            { model: ComponentSerial, as: 'serial' }
          ]
        }
      ]
    });
    if (!product || !product.active) {
      return res.status(404).json({ message: 'Produkt nie znaleziony' });
    }
    res.json(product);
  } catch (error) {
    logger.error('Błąd pobierania produktu: ' + error.message);
    res.status(500).json({ message: 'Błąd serwera' });
  }
});

// Zapewnij istnienie kolumn i właściwy typ w tabeli eta_products
sequelize.query('ALTER TABLE eta_products ADD COLUMN circuit_names TEXT').catch(() => {});
sequelize.query('ALTER TABLE eta_products ADD COLUMN documentation_status TEXT').catch(() => {});
sequelize.query('ALTER TABLE eta_products MODIFY COLUMN status VARCHAR(50) NULL').catch(() => {});

// Pomocnicza funkcja do sanityzacji pól produktu przed zapisem do bazy
function sanitizeProductPayload(data) {
  if (!data || typeof data !== 'object') return data;
  const payload = { ...data };

  // Pola dat: puste stringi '' lub '0000-00-00' zamień na null
  const dateFields = ['production_date', 'delivery_sent_date', 'receipt_date', 'warranty_date'];
  for (const f of dateFields) {
    if (payload[f] === '' || payload[f] === '0000-00-00' || payload[f] === undefined) {
      payload[f] = null;
    }
  }

  // Liczby całkowite / klucze obce: puste stringi na null lub parsuj
  const intFields = ['order_id', 'client_id', 'project_id', 'parent_id', 'stock', 'total_items'];
  for (const f of intFields) {
    if (payload[f] === '' || payload[f] === undefined) {
      payload[f] = null;
    } else if (payload[f] !== null) {
      const parsed = parseInt(payload[f], 10);
      payload[f] = isNaN(parsed) ? null : parsed;
    }
  }

  // Pola zmiennoprzecinkowe
  const decimalFields = ['kilometer', 'coordinate_x', 'coordinate_y'];
  for (const f of decimalFields) {
    if (payload[f] === '' || payload[f] === undefined || payload[f] === null) {
      payload[f] = null;
    } else {
      const parsed = parseFloat(payload[f]);
      payload[f] = isNaN(parsed) ? null : parsed;
    }
  }

  // Status jako string (np. 'Potwierdzony', 'W trakcie realizacji', 'Wyprodukowany', 'Wysłano', 'Dostarczone', 'Zainstalowane', 'Anulowany', 'Zakończony')
  if (payload.status !== undefined && payload.status !== null && payload.status !== '') {
    const NUMERIC_STATUS_MAP = {
      '1': 'W trakcie realizacji',
      '2': 'Potwierdzony',
      '3': 'W trakcie realizacji',
      '4': 'Wyprodukowany',
      '5': 'Wysłano',
      '6': 'Dostarczone',
      '7': 'Anulowany',
      '8': 'Zakończony'
    };
    const s = String(payload.status).trim();
    payload.status = NUMERIC_STATUS_MAP[s] || s;
  } else if (payload.status === '') {
    payload.status = null;
  }

  // documentation_status
  if (payload.documentation_status && typeof payload.documentation_status === 'object') {
    const doc = payload.documentation_status;
    const cleanDoc = {
      fat_protocol: !!doc.fat_protocol,
      config_files: !!doc.config_files,
      conformity_declaration: !!doc.conformity_declaration,
      handover_protocol: !!doc.handover_protocol
    };
    payload.documentation_status = JSON.stringify(cleanDoc);
  }

  return payload;
}

// Dodaj nowy produkt
router.post('/', async (req, res) => {
  try {
    let payload = sanitizeProductPayload(req.body);

    // Auto-generowanie numeru seryjnego, jeśli puste
    if (!payload.serial_number && payload.name) {
      const currentYear = new Date().getFullYear();
      
      let counter = await SerialCounter.findOne({
        where: { marker: payload.name, year: currentYear }
      });
      
      if (!counter) {
        counter = await SerialCounter.create({
          marker: payload.name,
          year: currentYear,
          last_number: 0
        });
      }
      
      counter.last_number += 1;
      await counter.save();
      
      const formattedNumber = String(counter.last_number).padStart(3, '0');
      payload.serial_number = `${formattedNumber}/${currentYear}`;
    }

    const newProduct = await Product.create(payload);
    await organizeProductFiles(newProduct);
    logger.success(`Dodano nowy produkt: ${newProduct.name}`);

    // Powiadomienia do adminów o nowym produkcie
    const admins = await User.findAll({ where: { is_admin: true } });
    for (const admin of admins) {
      await sendNotification(
        admin.id, 
        'products', 
        null, 
        'Nowy produkt', 
        `Dodano nowy produkt: ${newProduct.name} (${newProduct.serial_number || 'Brak S/N'})`, 
        `/products/${newProduct.id}`
      );
    }

    res.status(201).json(newProduct);
  } catch (error) {
    logger.error('Błąd tworzenia produktu: ' + error.message);
    res.status(400).json({ message: 'Nie udało się dodać produktu: ' + error.message });
  }
});

// Edytuj produkt
router.put('/:id', async (req, res) => {
  try {
    const product = await Product.findByPk(req.params.id);
    if (!product || !product.active) {
      return res.status(404).json({ message: 'Produkt nie znaleziony' });
    }
    
    const oldStatus = product.status;
    const oldProductName = product.name;
    const sanitized = sanitizeProductPayload(req.body);
    await product.update(sanitized);
    await organizeProductFiles(product, oldProductName);

    if (sanitized.status !== undefined && sanitized.status !== null && String(sanitized.status) !== String(oldStatus)) {
      const STATUS_NAMES = { 1: 'W Produkcji', 2: 'Gotowe (Magazyn)', 3: 'Wysłane', 4: 'Zainstalowane', 5: 'Serwis' };
      const oldName = STATUS_NAMES[oldStatus] || oldStatus || 'Brak';
      const newName = STATUS_NAMES[sanitized.status] || sanitized.status;
      const admins = await User.findAll({ where: { is_admin: true } });
      for (const admin of admins) {
        if (req.user && String(admin.id) === String(req.user.id)) continue;
        await sendNotification(
          admin.id,
          'products',
          null,
          `Zmiana statusu produktu ${product.name}`,
          `Status produktu ${product.name} zmieniono z "${oldName}" na "${newName}".`,
          `/products/${product.id}`
        );
      }
    }

    logger.success(`Zaktualizowano produkt: ${product.name}`);
    res.json(product);
  } catch (error) {
    logger.error('Błąd aktualizacji produktu: ' + error.message);
    res.status(400).json({ message: 'Nie udało się zaktualizować produktu: ' + error.message });
  }
});

// Szybka aktualizacja statusu dokumentacji produktu (tylko administrator - opcja pominięcia/zignorowania)
router.patch('/:id/documentation', async (req, res) => {
  try {
    if (!req.user?.is_admin) {
      return res.status(403).json({ message: 'Tylko administrator może ręcznie pomijać wymagania dokumentacji' });
    }
    const product = await Product.findByPk(req.params.id);
    if (!product || !product.active) {
      return res.status(404).json({ message: 'Produkt nie znaleziony' });
    }
    
    let rawOverrides = {};
    const raw = product.getDataValue('documentation_status');
    if (raw) {
      try {
        rawOverrides = typeof raw === 'string' ? JSON.parse(raw) : (raw || {});
      } catch {}
    }
    
    const updated = { ...rawOverrides, ...req.body };
    product.setDataValue('documentation_status', JSON.stringify(updated));
    await product.save();
    
    logger.success(`Admin ${req.user.username} zaktualizował status pominięcia dokumentacji dla: ${product.name}`);
    res.json({ success: true, documentation_status: product.documentation_status });
  } catch (error) {
    logger.error('Błąd aktualizacji dokumentacji produktu: ' + error.message);
    res.status(500).json({ message: 'Błąd serwera' });
  }
});

// Usunięcie produktu (przeniesienie do kosza systemowego)
router.delete('/:id', async (req, res) => {
  let trashItem = null;
  try {
    const product = await Product.findByPk(req.params.id);
    if (!product) {
      return res.status(404).json({ message: 'Produkt nie znaleziony' });
    }
    
    // Zbieramy fizyczne pliki dokumentów produktu (trashEntity dodatkowo przeszuka dysk i powiązane katalogi)
    const candidateFiles = [
      product.pdf_path,
      product.soft_path,
      product.conformity_declaration_path,
      product.handover_protocol,
      product.photos,
      product.screenshots,
    ];

    // Migawka produktu i powiązanych rekordów (BOM, testy) oraz załączonych dokumentów
    trashItem = await trashEntity('product', product, { user: req.user, files: candidateFiles });

    // Clean up relations to avoid foreign key constraints
    await ProductBOM.destroy({ where: { product_id: product.id } });
    await TestExecution.destroy({ where: { product_id: product.id } });
    
    await product.destroy();
    
    const quarantinedCount = Array.isArray(trashItem?.files) ? trashItem.files.length : 0;
    logger.info(`Produkt przeniesiony do kosza: ${product.name} (wraz z ${quarantinedCount} plikami dokumentacji)`);
    res.json({ message: 'Produkt został przeniesiony do kosza' });
  } catch (error) {
    if (trashItem) await rollbackTrash(trashItem);
    logger.error('Błąd usuwania produktu: ' + error.message);
    res.status(500).json({ message: 'Błąd serwera' });
  }
});

// Pobierz BOM dla produktu
router.get('/:id/bom', async (req, res) => {
  try {
    const bomItems = await ProductBOM.findAll({
      where: { product_id: req.params.id },
      include: [
        { model: Component, as: 'component' },
        { model: ComponentSerial, as: 'serial' }
      ]
    });
    res.json(bomItems);
  } catch (error) {
    logger.error('Błąd pobierania BOM: ' + error.message);
    res.status(500).json({ message: 'Błąd serwera' });
  }
});

// Zapisz/Zaktualizuj BOM dla produktu
router.post('/:id/bom', async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const productId = req.params.id;
    const { items } = req.body; // array of { component_id, quantity, component_serial_number }

    // Przywróć stany magazynowe z obecnego BOM
    const oldBom = await ProductBOM.findAll({ where: { product_id: productId }, transaction });
    for (const ob of oldBom) {
      await Component.increment('current_stock', { by: ob.quantity, where: { id: ob.component_id }, transaction });
      if (ob.component_serial_id) {
        await ComponentSerial.update({ status: 'w magazynie' }, { where: { id: ob.component_serial_id }, transaction });
      }
    }

    // Wyczyść stary BOM
    await ProductBOM.destroy({ where: { product_id: productId }, transaction });

    const product = await Product.findByPk(productId, { transaction });
    const productStatusString = `w produkcie ID:${product.id}|${product.name}|${product.serial_number || 'Brak'}`;

    // Dodaj nowy BOM i zaktualizuj stany
    if (items && items.length > 0) {
      const newBom = [];
      for (const item of items) {
        let serialId = item.component_serial_id || null;
        if (serialId) {
          const updateData = { status: productStatusString, location_id: null };
          if (item.warranty_end_date) updateData.warranty_end_date = item.warranty_end_date;
          await ComponentSerial.update(updateData, { where: { id: serialId }, transaction });
        } else if (item.component_serial_number) {
          const serial = await ComponentSerial.findOne({
            where: { serial_number: item.component_serial_number, component_id: item.component_id },
            transaction
          });
          if (serial) {
            serialId = serial.id;
            serial.status = productStatusString;
            serial.location_id = null;
            if (item.warranty_end_date) serial.warranty_end_date = item.warranty_end_date;
            await serial.save({ transaction });
          } else {
            // Create serial on the fly if it doesn't exist
            const newSerial = await ComponentSerial.create({
              component_id: item.component_id,
              serial_number: item.component_serial_number,
              status: productStatusString,
              location_id: null,
              warranty_end_date: item.warranty_end_date || null
            }, { transaction });
            serialId = newSerial.id;
          }
        }
        
        newBom.push({
          product_id: productId,
          component_id: item.component_id,
          quantity: item.quantity,
          component_serial_id: serialId,
          additional_info: item.additional_info || null
        });

        // Odejmij z magazynu
        await Component.decrement('current_stock', { by: item.quantity, where: { id: item.component_id }, transaction });
      }
      await ProductBOM.bulkCreate(newBom, { transaction });
    }

    await transaction.commit();
    res.json({ message: 'BOM zaktualizowany' });
  } catch (error) {
    await transaction.rollback();
    logger.error('Błąd aktualizacji BOM: ' + error.message);
    res.status(500).json({ message: 'Błąd serwera' });
  }
});

// Synchronizacja statusów i dat produktów z powiązanymi zamówieniami
router.post('/sync-statuses', async (req, res) => {
  try {
    // 1. Uzupełnij brakujące dane i daty z zamówień
    await sequelize.query(`
      UPDATE eta_products p
      JOIN eta_orders o ON p.order_id = o.id
      SET 
        p.receipt_date = COALESCE(NULLIF(p.receipt_date, '0000-00-00'), NULLIF(o.reception_date, '0000-00-00')),
        p.warranty_date = COALESCE(NULLIF(p.warranty_date, '0000-00-00'), NULLIF(o.warranty_date, '0000-00-00')),
        p.client_id = COALESCE(p.client_id, o.client_id),
        p.order_number = COALESCE(NULLIF(p.order_number, ''), o.order_number),
        p.order_item_number = COALESCE(NULLIF(p.order_item_number, ''), o.commission_number),
        p.line_number = COALESCE(NULLIF(p.line_number, ''), o.railway_line_number),
        p.kilometer = COALESCE(p.kilometer, o.kilometer)
      WHERE p.order_id IS NOT NULL;
    `);

    // 2. Zmapuj statusy produktów na podstawie statusu powiązanego zamówienia i dat odbioru
    await sequelize.query(`
      UPDATE eta_products p
      JOIN eta_orders o ON p.order_id = o.id
      SET p.status = CASE
        WHEN (p.receipt_date IS NOT NULL AND p.receipt_date != '0000-00-00') OR (o.reception_date IS NOT NULL AND o.reception_date != '0000-00-00') THEN 'Zainstalowane'
        WHEN o.status IN ('8', 'Zakończony') THEN 'Zakończony'
        WHEN o.status IN ('6', 'Dostarczone') THEN 'Zainstalowane'
        WHEN (p.delivery_sent_date IS NOT NULL AND p.delivery_sent_date != '0000-00-00') OR o.status IN ('5', 'Wysłano') THEN 'Wysłano'
        WHEN o.status IN ('4', 'Wyprodukowany') OR p.stock > 0 THEN 'Wyprodukowany'
        WHEN o.status IN ('3', 'W trakcie realizacji') THEN 'W trakcie realizacji'
        WHEN o.status IN ('2', 'Potwierdzony') THEN 'Potwierdzony'
        WHEN o.status IN ('1', 'Otwarty') THEN 'Otwarty'
        WHEN o.status IN ('7', 'Anulowany') THEN 'Anulowany'
        ELSE COALESCE(NULLIF(o.status, ''), 'W trakcie realizacji')
      END;
    `);

    // 3. Konwersja ewentualnych starych wartości numerycznych (1-8) na nazwy tekstowe
    await sequelize.query(`
      UPDATE eta_products
      SET status = CASE status
        WHEN '1' THEN 'W trakcie realizacji'
        WHEN '2' THEN 'Potwierdzony'
        WHEN '3' THEN 'W trakcie realizacji'
        WHEN '4' THEN 'Wyprodukowany'
        WHEN '5' THEN 'Wysłano'
        WHEN '6' THEN 'Dostarczone'
        WHEN '7' THEN 'Anulowany'
        WHEN '8' THEN 'Zakończony'
        ELSE status
      END
      WHERE status IN ('1', '2', '3', '4', '5', '6', '7', '8');
    `);

    // 4. Dla produktów bez zamówienia i bez statusu:
    await sequelize.query(`
      UPDATE eta_products
      SET status = CASE
        WHEN receipt_date IS NOT NULL AND receipt_date != '0000-00-00' THEN 'Zainstalowane'
        WHEN delivery_sent_date IS NOT NULL AND delivery_sent_date != '0000-00-00' THEN 'Wysłano'
        WHEN stock > 0 THEN 'Wyprodukowany'
        ELSE 'W trakcie realizacji'
      END
      WHERE status IS NULL OR status = '' OR status = '0';
    `);

    const products = await Product.findAll({ where: { active: true }, order: [['last_update', 'DESC']] });
    res.json({ message: 'Zsynchronizowano statusy i daty produktów z zamówieniami', count: products.length });
  } catch (error) {
    logger.error('Błąd synchronizacji statusów produktów: ' + error.message);
    res.status(500).json({ message: 'Błąd synchronizacji statusów: ' + error.message });
  }
});

export default router;
