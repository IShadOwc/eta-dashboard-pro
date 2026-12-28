import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import Order from '../models/Order.js';
import Client from '../models/Client.js';
import Product from '../models/Product.js';
import User from '../models/User.js';
import { sendNotification } from '../services/notificationService.js';
import { sendOrderCompletedWithFilesEmail } from '../services/emailService.js';
import logger from '../utils/logger.js';
import { organizeOrderFiles, organizeAllMisplacedUploads, splitFilePaths } from '../utils/fileStorageHelper.js';
import IssueAttachment from '../models/IssueAttachment.js';
import SoftwareFile from '../models/SoftwareFile.js';
import SoftwareProject from '../models/SoftwareProject.js';

// Mapowanie statusów zamówienia na statusy produktu (nazwy tekstowe zgodne ze słownikiem zamówień)
export function mapOrderStatusToProductStatus(orderStatus, hasReceiptDate = false, hasDeliveryDate = false, isStock = false) {
  if (hasReceiptDate) return 'Zainstalowane';
  const s = String(orderStatus ?? '').trim();
  const lower = s.toLowerCase();
  
  if (lower === '8' || lower === 'zakończony' || lower.includes('zakończon')) return 'Zakończony';
  if (lower === '6' || lower === 'dostarczone' || lower.includes('dostarczon') || lower.includes('zainstalowan') || lower.includes('odebran')) return 'Zainstalowane';
  if (lower === '5' || lower === 'wysłano' || lower.includes('wysłan') || hasDeliveryDate) return 'Wysłano';
  if (lower === '4' || lower === 'wyprodukowany' || lower.includes('wyprodukowan') || isStock) return 'Wyprodukowany';
  if (lower === '3' || lower === 'w trakcie realizacji' || lower.includes('realizacj')) return 'W trakcie realizacji';
  if (lower === '2' || lower === 'potwierdzony' || lower.includes('potwierdzon')) return 'Potwierdzony';
  if (lower === '1' || lower === 'otwarty' || lower.includes('otwart')) return 'Otwarty';
  if (lower === '7' || lower === 'anulowany' || lower.includes('anulowan')) return 'Anulowany';

  return s || 'W trakcie realizacji';
}

import { trashEntity, rollbackTrash } from '../services/trashService.js';
const router = express.Router();



// Associations - typically defined elsewhere, but we ensure they exist
if (!Order.associations.client) {
  Order.belongsTo(Client, { as: 'client', foreignKey: 'client_id' });
  Order.belongsTo(Client, { as: 'recipient', foreignKey: 'recipient_id' });
  Order.hasMany(Product, { as: 'products', foreignKey: 'order_id' });
  Product.belongsTo(Order, { as: 'order', foreignKey: 'order_id' });
}

// Pobierz wszystkie zamówienia
router.get('/', protect, async (req, res) => {
  try {
    const orders = await Order.findAll({
      // include: [
      //   { model: Client, as: 'client' },
      //   { model: Client, as: 'recipient' },
      //   { model: Product, as: 'products' }
      // ],
      order: [['created_at', 'DESC']]
    });
    
    // Ręczne pobieranie powiązań (aby upewnić się że działa)
    const ordersWithRelations = await Promise.all(orders.map(async (order) => {
      const orderData = order.toJSON();
      if (orderData.client_id) {
        orderData.client = await Client.findByPk(orderData.client_id);
      }
      if (orderData.recipient_id) {
        orderData.recipient = await Client.findByPk(orderData.recipient_id);
      }
      orderData.products = await Product.findAll({ where: { order_id: orderData.id } });
      return orderData;
    }));

    res.json(ordersWithRelations);
  } catch (error) {
    res.status(500).json({ message: 'Błąd podczas pobierania zamówień', error: error.message });
  }
});

// Pobierz pojedyncze zamówienie
router.get('/:id', protect, async (req, res) => {
  try {
    const order = await Order.findByPk(req.params.id);
    
    if (!order) {
      return res.status(404).json({ message: 'Nie znaleziono zamówienia' });
    }

    const orderData = order.toJSON();
    if (orderData.client_id) {
      orderData.client = await Client.findByPk(orderData.client_id);
    }
    if (orderData.recipient_id) {
      orderData.recipient = await Client.findByPk(orderData.recipient_id);
    }
    orderData.products = await Product.findAll({ where: { order_id: orderData.id } });

    res.json(orderData);
  } catch (error) {
    res.status(500).json({ message: 'Błąd podczas pobierania zamówienia', error: error.message });
  }
});

// Zapewnij istnienie kolumn w tabeli eta_orders
import sequelize from '../config/db.js';
sequelize.query('ALTER TABLE eta_orders ADD COLUMN documentation_status TEXT').catch(() => {});
sequelize.query('ALTER TABLE eta_orders ADD COLUMN warranty_period INT DEFAULT NULL').catch(() => {});

function sanitizeOrderPayload(data) {
  if (!data || typeof data !== 'object') return data;
  const payload = { ...data };

  // Pola dat: puste stringi '' lub '0000-00-00' na null
  const dateFields = ['reception_date', 'warranty_date', 'order_date'];
  for (const f of dateFields) {
    if (payload[f] === '' || payload[f] === '0000-00-00' || payload[f] === undefined) {
      payload[f] = null;
    }
  }

  // Liczby całkowite
  const intFields = ['warranty_period', 'client_id', 'recipient_id', 'created_by'];
  for (const f of intFields) {
    if (payload[f] === '' || payload[f] === undefined) {
      payload[f] = null;
    } else if (payload[f] !== null) {
      const parsed = parseInt(payload[f], 10);
      payload[f] = isNaN(parsed) ? null : parsed;
    }
  }

  // Pola zmiennoprzecinkowe
  const decimalFields = ['coordinate_x', 'coordinate_y'];
  for (const f of decimalFields) {
    if (payload[f] === '' || payload[f] === undefined || payload[f] === null) {
      payload[f] = null;
    } else {
      const parsed = parseFloat(payload[f]);
      payload[f] = isNaN(parsed) ? null : parsed;
    }
  }

  // documentation_status
  if (payload.documentation_status && typeof payload.documentation_status === 'object') {
    const doc = payload.documentation_status;
    const cleanDoc = {
      order_document: !!doc.order_document,
      handover_protocol: !!doc.handover_protocol,
      type_declaration: !!doc.type_declaration
    };
    payload.documentation_status = JSON.stringify(cleanDoc);
  }

  return payload;
}

// Ręczne wymuszenie uporządkowania wszystkich plików zamówień i produktów w /uploads/
router.post('/organize-files', protect, async (req, res) => {
  try {
    const summary = await organizeAllMisplacedUploads({
      Order,
      Product,
      IssueAttachment,
      SoftwareFile,
      SoftwareProject
    });
    res.json({
      success: true,
      message: `Uporządkowano pliki (zamówienia: ${summary.ordersUpdated}, produkty: ${summary.productsUpdated}, luźne pliki: ${summary.looseFilesMoved})`,
      summary
    });
  } catch (error) {
    res.status(500).json({ message: 'Błąd porządkowania plików: ' + error.message });
  }
});

// Utwórz nowe zamówienie
router.post('/', protect, async (req, res) => {
  try {
    const { products, ...rawOrderData } = req.body;
    const orderData = sanitizeOrderPayload(rawOrderData);
    orderData.created_by = req.user.id;
    
    const newOrder = await Order.create(orderData);
    await organizeOrderFiles(newOrder);
    
    // Przypisywanie produktów do zamówienia i automatyczne ustawienie statusu
    if (products && Array.isArray(products) && products.length > 0) {
      const prodStatus = mapOrderStatusToProductStatus(newOrder.status, !!newOrder.reception_date);
      await Product.update(
        { order_id: newOrder.id, status: prodStatus },
        { where: { id: products } }
      );
    }
    // Powiadomienia do adminów o nowym zamówieniu
    const admins = await User.findAll({ where: { is_admin: true } });
    for (const admin of admins) {
      await sendNotification(
        admin.id, 
        'orders', 
        null, 
        'Nowe zamówienie', 
        `Utworzono nowe zamówienie nr: ${newOrder.order_number || newOrder.id}`, 
        `/orders/${newOrder.id}`
      );
    }
    
    // Jeśli podczas tworzenia zamówienia od razu załączono protokół przekazania (jeden lub więcej plików)
    if (splitFilePaths(newOrder.handover_protocol_url).length > 0) {
      if (newOrder.status !== 'Zakończony') {
        await newOrder.update({ status: 'Zakończony' });
      }
      try {
        const fullOrder = newOrder.toJSON();
        if (fullOrder.client_id) fullOrder.client = await Client.findByPk(fullOrder.client_id);
        if (fullOrder.recipient_id) fullOrder.recipient = await Client.findByPk(fullOrder.recipient_id);
        fullOrder.products = await Product.findAll({ where: { order_id: fullOrder.id } });

        sendOrderCompletedWithFilesEmail(fullOrder).catch(err => {
          logger.error('Błąd wysyłki e-maila o nowym zakończonym zamówieniu: ' + err.message);
        });
      } catch (emailErr) {
        logger.error('Błąd przygotowania danych e-mail dla nowego zamówienia: ' + emailErr.message);
      }
    }

    res.status(201).json(newOrder);
  } catch (error) {
    res.status(400).json({ message: 'Błąd podczas tworzenia zamówienia: ' + error.message, error: error.message });
  }
});

// Aktualizuj zamówienie
router.put('/:id', protect, async (req, res) => {
  try {
    const { products, ...rawOrderData } = req.body;
    const orderData = sanitizeOrderPayload(rawOrderData);
    const order = await Order.findByPk(req.params.id);

    if (!order) {
      return res.status(404).json({ message: 'Nie znaleziono zamówienia' });
    }

    const oldStatus = order.status;
    const oldHandoverProtocol = order.handover_protocol_url;
    const oldOrderNumber = order.order_number || order.name;

    // Sprawdzenie czy wgrano nowy plik protokołu przekazania (obsługa wielu plików)
    const oldHandoverFiles = new Set(splitFilePaths(oldHandoverProtocol));
    const newHandoverFiles = splitFilePaths(orderData.handover_protocol_url);
    const isNewHandoverProtocol = newHandoverFiles.some(f => !oldHandoverFiles.has(f));

    // Wgranie pliku protokołu przekazania oznacza automatyczną zmianę statusu na Zakończony
    if (isNewHandoverProtocol) {
      orderData.status = 'Zakończony';
    }

    await order.update(orderData);
    await organizeOrderFiles(order, oldOrderNumber);

    // Jeśli zmienił się status zamówienia, zaktualizuj też status przypisanych produktów
    if (orderData.status && orderData.status !== oldStatus) {
      const prodStatus = mapOrderStatusToProductStatus(orderData.status, !!order.reception_date);
      await Product.update(
        { status: prodStatus },
        { where: { order_id: order.id } }
      );

      const admins = await User.findAll({ where: { is_admin: true } });
      const recipients = new Set();
      admins.forEach(a => recipients.add(a.id));
      if (order.created_by) recipients.add(order.created_by);

      for (const userId of recipients) {
        if (req.user && String(userId) === String(req.user.id)) continue;
        await sendNotification(
          userId,
          'orders',
          null,
          `Zmiana statusu zamówienia: ${order.order_number || order.name || order.id}`,
          `Status zamówienia został zmieniony z "${oldStatus}" na "${orderData.status}".`,
          `/orders/${order.id}`
        );
      }
    }

    // Wysłanie wiadomości e-mail wraz z plikami o zakończeniu zamówienia
    const shouldSendCompletionEmail = 
      isNewHandoverProtocol || 
      (order.status === 'Zakończony' && oldStatus !== 'Zakończony' && splitFilePaths(order.handover_protocol_url).length > 0);

    if (shouldSendCompletionEmail) {
      try {
        const fullOrder = order.toJSON();
        if (fullOrder.client_id) fullOrder.client = await Client.findByPk(fullOrder.client_id);
        if (fullOrder.recipient_id) fullOrder.recipient = await Client.findByPk(fullOrder.recipient_id);
        fullOrder.products = await Product.findAll({ where: { order_id: fullOrder.id } });

        sendOrderCompletedWithFilesEmail(fullOrder).catch(err => {
          logger.error('Błąd asynchronicznej wysyłki e-maila o zakończeniu zamówienia: ' + err.message);
        });
      } catch (emailErr) {
        logger.error('Błąd przygotowania danych do e-maila o zakończeniu zamówienia: ' + emailErr.message);
      }
    }

    // Aktualizacja produktów: usunięcie starych i dodanie nowych
    if (products && Array.isArray(products)) {
      // Usunięcie powiązania z wcześniej przypisanymi produktami
      await Product.update(
        { order_id: null },
        { where: { order_id: order.id } }
      );
      // Przypisanie nowych produktów wraz z synchronizacją statusu
      if (products.length > 0) {
        const prodStatus = mapOrderStatusToProductStatus(order.status, !!order.reception_date);
        await Product.update(
          { order_id: order.id, status: prodStatus },
          { where: { id: products } }
        );
      }
    }

    res.json(order);
  } catch (error) {
    res.status(400).json({ message: 'Błąd podczas aktualizacji zamówienia', error: error.message });
  }
});

// Szybka aktualizacja statusu dokumentacji zamówienia (tylko administrator - opcja pominięcia/zignorowania)
router.patch('/:id/documentation', protect, async (req, res) => {
  try {
    if (!req.user?.is_admin) {
      return res.status(403).json({ message: 'Tylko administrator może ręcznie pomijać wymagania dokumentacji' });
    }
    const order = await Order.findByPk(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Nie znaleziono zamówienia' });
    }
    
    let rawOverrides = {};
    const raw = order.getDataValue('documentation_status');
    if (raw) {
      try {
        rawOverrides = typeof raw === 'string' ? JSON.parse(raw) : (raw || {});
      } catch {}
    }
    
    const updated = { ...rawOverrides, ...req.body };
    order.setDataValue('documentation_status', JSON.stringify(updated));
    await order.save();
    
    res.json({ success: true, documentation_status: order.documentation_status });
  } catch (error) {
    res.status(500).json({ message: 'Błąd podczas aktualizacji dokumentacji', error: error.message });
  }
});

// Ręczne (ponowne) wysłanie e-maila o zakończeniu zamówienia z 3 plikami (tylko administrator)
// Zwraca raport, które pliki zostały załączone – przydatne do testów.
router.post('/:id/send-completion-email', protect, async (req, res) => {
  try {
    if (!req.user?.is_admin) {
      return res.status(403).json({ message: 'Tylko administrator może ręcznie wysłać e-mail o zakończeniu zamówienia' });
    }
    const order = await Order.findByPk(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Nie znaleziono zamówienia' });
    }

    const fullOrder = order.toJSON();
    if (fullOrder.client_id) fullOrder.client = await Client.findByPk(fullOrder.client_id);
    if (fullOrder.recipient_id) fullOrder.recipient = await Client.findByPk(fullOrder.recipient_id);
    fullOrder.products = await Product.findAll({ where: { order_id: fullOrder.id } });

    const result = await sendOrderCompletedWithFilesEmail(fullOrder);
    if (!result.success) {
      return res.status(500).json({ message: 'Nie udało się wysłać wiadomości. Sprawdź logi serwera / logi e-mail.', ...result });
    }
    res.json({ message: `Wysłano e-mail z ${result.attachedCount} załącznikami`, ...result });
  } catch (error) {
    res.status(500).json({ message: 'Błąd podczas wysyłania e-maila: ' + error.message });
  }
});

// Usuń zamówienie
router.delete('/:id', protect, async (req, res) => {
  let trashItem = null;
  try {
    const order = await Order.findByPk(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Nie znaleziono zamówienia' });
    }

    const candidateFiles = [
      ...splitFilePaths(order.document_url),
      ...splitFilePaths(order.handover_protocol_url),
      ...splitFilePaths(order.type_declaration_url),
      ...splitFilePaths(order.location_url)
    ];

    // Migawka zamówienia (wraz z BOM, plikami dokumentacji i listą produktów do ponownego przypięcia)
    trashItem = await trashEntity('order', order, { user: req.user, files: candidateFiles });
    
    // Odepnij produkty
    await Product.update(
      { order_id: null },
      { where: { order_id: order.id } }
    );

    await order.destroy();
    res.json({ message: 'Zamówienie przeniesione do kosza' });
  } catch (error) {
    if (trashItem) await rollbackTrash(trashItem);
    res.status(500).json({ message: 'Błąd podczas usuwania zamówienia', error: error.message });
  }
});

export default router;
