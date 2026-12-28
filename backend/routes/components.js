import express from 'express';
import Component from '../models/Component.js';
import ComponentSerial from '../models/ComponentSerial.js';
import ComponentBatch from '../models/ComponentBatch.js';
import ComponentLocation from '../models/ComponentLocation.js';
import Cabinet from '../models/Cabinet.js';
import ProductBOM from '../models/ProductBOM.js';
import OrderBOM from '../models/OrderBOM.js';
import Issue from '../models/Issue.js';

import { trashEntity, rollbackTrash } from '../services/trashService.js';
const router = express.Router();

// Pobierz wszystkie komponenty
router.get('/', async (req, res) => {
  try {
    const components = await Component.findAll({
      order: [['createdAt', 'DESC']]
    });
    res.json(components);
  } catch (error) {
    res.status(500).json({ message: 'Błąd serwera', error: error.message });
  }
});

// Pobierz wszystkie dostępne numery seryjne
router.get('/available-serials', async (req, res) => {
  try {
    const serials = await ComponentSerial.findAll({
      where: { status: 'w magazynie' },
      attributes: ['id', 'component_id', 'serial_number', 'warranty_end_date']
    });
    res.json(serials);
  } catch (error) {
    res.status(500).json({ message: 'Błąd serwera', error: error.message });
  }
});

// Pobierz komponenty z niskim stanem magazynowym
router.get('/low-stock', async (req, res) => {
  try {
    const { Op, col, literal } = await import('sequelize');
    const components = await Component.findAll({
      where: {
        current_stock: {
          [Op.lte]: col('min_stock') // current_stock <= min_stock
        },
        min_stock: {
          [Op.gt]: 0 // tylko jeśli min_stock zostało określone (nie jest domyślnym 0 chyba że chcemy wszystko)
        }
      },
      order: [['current_stock', 'ASC']]
    });
    res.json(components);
  } catch (error) {
    res.status(500).json({ message: 'Błąd serwera', error: error.message });
  }
});

// Pobierz jeden komponent
router.get('/:id', async (req, res) => {
  try {
    const component = await Component.findByPk(req.params.id, {
      include: [
        { 
          model: ComponentSerial, 
          as: 'serials',
          include: [{
            model: ComponentLocation,
            as: 'location',
            include: [{
              model: Cabinet,
              as: 'cabinet'
            }]
          }]
        },
        {
          model: ComponentBatch,
          as: 'batches'
        }
      ]
    });
    if (!component) {
      return res.status(404).json({ message: 'Nie znaleziono komponentu' });
    }
    res.json(component);
  } catch (error) {
    res.status(500).json({ message: 'Błąd serwera', error: error.message });
  }
});

// Dodaj nowy komponent
router.post('/', async (req, res) => {
  try {
    const {
      name,
      index_code,
      category,
      unit_of_measure,
      manufacturer_code,
      is_serialized,
      min_stock,
      current_stock,
      default_warranty_months
    } = req.body;

    const exists = await Component.findOne({ where: { index_code } });
    if (exists) {
      return res.status(400).json({ message: 'Komponent o takim indeksie już istnieje.' });
    }

    const component = await Component.create({
      name,
      index_code,
      category,
      unit_of_measure,
      manufacturer_code,
      is_serialized: is_serialized || false,
      min_stock: min_stock || 0,
      current_stock: current_stock || 0,
      default_warranty_months: default_warranty_months || 24
    });

    res.status(201).json(component);
  } catch (error) {
    res.status(500).json({ message: 'Błąd serwera', error: error.message });
  }
});

// Zaktualizuj komponent
router.put('/:id', async (req, res) => {
  try {
    const component = await Component.findByPk(req.params.id);
    if (!component) {
      return res.status(404).json({ message: 'Nie znaleziono komponentu' });
    }

    const {
      name,
      index_code,
      category,
      unit_of_measure,
      manufacturer_code,
      is_serialized,
      min_stock,
      current_stock,
      default_warranty_months
    } = req.body;

    const updateData = {
      name,
      index_code,
      category,
      unit_of_measure,
      manufacturer_code,
      is_serialized,
      min_stock,
      default_warranty_months
    };

    // Only allow manual current_stock update if the component is NOT serialized
    // (since serialized components calculate their stock based on ComponentSerial records)
    if (!is_serialized && !component.is_serialized) {
      updateData.current_stock = current_stock;
    }

    await component.update(updateData);

    res.json(component);
  } catch (error) {
    res.status(500).json({ message: 'Błąd serwera', error: error.message });
  }
});

// Usuń komponent
router.delete('/:id', async (req, res) => {
  let trashItem = null;
  try {
    const component = await Component.findByPk(req.params.id);
    if (!component) {
      return res.status(404).json({ message: 'Nie znaleziono komponentu' });
    }

    trashItem = await trashEntity('component', component, { user: req.user });
    await component.destroy();
    res.json({ message: 'Komponent przeniesiony do kosza' });
  } catch (error) {
    if (trashItem) await rollbackTrash(trashItem);
    res.status(500).json({ message: 'Błąd serwera', error: error.message });
  }
});

// Ręczne dodanie numeru seryjnego
router.post('/:id/serials', async (req, res) => {
  try {
    const componentId = req.params.id;
    const { serial_number, warranty_end_date } = req.body;

    if (!serial_number) {
      return res.status(400).json({ message: 'Numer seryjny jest wymagany' });
    }

    const component = await Component.findByPk(componentId);
    if (!component) {
      return res.status(404).json({ message: 'Nie znaleziono komponentu' });
    }
    
    if (!component.is_serialized) {
      return res.status(400).json({ message: 'Komponent nie jest oznaczony jako serializowany' });
    }

    const existing = await ComponentSerial.findOne({ where: { serial_number } });
    if (existing) {
      return res.status(400).json({ message: 'Ten numer seryjny już istnieje w systemie' });
    }

    const newSerial = await ComponentSerial.create({
      component_id: componentId,
      serial_number,
      warranty_end_date: warranty_end_date || null,
      status: 'w magazynie'
    });

    await component.increment('current_stock', { by: 1 });

    res.status(201).json(newSerial);
  } catch (error) {
    res.status(500).json({ message: 'Błąd podczas dodawania numeru seryjnego', error: error.message });
  }
});

// Usuń numer seryjny
router.delete('/:id/serials/:serialId', async (req, res) => {
  try {
    const componentId = req.params.id;
    const serialId = req.params.serialId;

    const serial = await ComponentSerial.findOne({ where: { id: serialId, component_id: componentId } });
    if (!serial) {
      return res.status(404).json({ message: 'Nie znaleziono numeru seryjnego' });
    }

    // Bezpiecznie odepnij powiązania z ProductBOM, OrderBOM i Issue
    await ProductBOM.update({ component_serial_id: null }, { where: { component_serial_id: serialId } });
    await OrderBOM.update({ component_serial_id: null }, { where: { component_serial_id: serialId } });
    await Issue.update({ component_serial_id: null }, { where: { component_serial_id: serialId } });
    await Issue.update({ replacement_serial_id: null }, { where: { replacement_serial_id: serialId } });

    const wasInStock = serial.status === 'w magazynie';

    await serial.destroy();

    // Jeśli numer seryjny był na stanie magazynowym (nie był zużyty), zmniejszamy stan magazynowy
    if (wasInStock) {
      const component = await Component.findByPk(componentId);
      if (component && component.current_stock > 0) {
        await component.decrement('current_stock', { by: 1 });
      }
    }

    res.json({ message: 'Numer seryjny usunięty' });
  } catch (error) {
    res.status(500).json({ message: 'Błąd serwera', error: error.message });
  }
});

// Szybka korekta surowego stanu magazynowego (bez partii i bez numerów seryjnych)
router.post('/:id/adjust-stock', async (req, res) => {
  try {
    const componentId = req.params.id;
    const { operation, amount, reason } = req.body;

    const component = await Component.findByPk(componentId);
    if (!component) {
      return res.status(404).json({ message: 'Nie znaleziono komponentu' });
    }

    if (component.is_serialized) {
      return res.status(400).json({ message: 'Ten komponent jest serializowany – jego stan wynika z numerów seryjnych' });
    }

    const numAmount = parseInt(amount, 10);
    if (isNaN(numAmount) || numAmount < 0) {
      return res.status(400).json({ message: 'Wprowadź poprawną ilość (liczbę całkowitą >= 0)' });
    }

    const oldStock = component.current_stock || 0;
    let newStock = oldStock;

    if (operation === 'add') {
      newStock = oldStock + numAmount;
    } else if (operation === 'subtract') {
      newStock = Math.max(0, oldStock - numAmount);
    } else if (operation === 'set') {
      newStock = numAmount;
    } else {
      return res.status(400).json({ message: 'Nieprawidłowy rodzaj operacji' });
    }

    await component.update({ current_stock: newStock });

    res.json({
      message: 'Stan magazynowy został zaktualizowany',
      current_stock: newStock,
      previous_stock: oldStock,
      component
    });
  } catch (error) {
    res.status(500).json({ message: 'Błąd podczas korekty stanu', error: error.message });
  }
});

// Pobierz wszystkie partie danego komponentu
router.get('/:id/batches', async (req, res) => {
  try {
    const batches = await ComponentBatch.findAll({
      where: { component_id: req.params.id },
      order: [['received_date', 'DESC'], ['createdAt', 'DESC']]
    });
    res.json(batches);
  } catch (error) {
    res.status(500).json({ message: 'Błąd podczas pobierania partii', error: error.message });
  }
});

// Dodaj nową partię dla komponentu
router.post('/:id/batches', async (req, res) => {
  try {
    const componentId = req.params.id;
    const {
      batch_number,
      quantity,
      received_date,
      expiry_date,
      supplier,
      location_info,
      notes
    } = req.body;

    if (!batch_number || !batch_number.trim()) {
      return res.status(400).json({ message: 'Numer partii (LOT) jest wymagany' });
    }

    const qty = parseInt(quantity, 10);
    if (isNaN(qty) || qty < 0) {
      return res.status(400).json({ message: 'Ilość musi być liczbą większą lub równą 0' });
    }

    const component = await Component.findByPk(componentId);
    if (!component) {
      return res.status(404).json({ message: 'Nie znaleziono komponentu' });
    }

    const newBatch = await ComponentBatch.create({
      component_id: componentId,
      batch_number: batch_number.trim(),
      quantity: qty,
      initial_quantity: qty,
      received_date: received_date || new Date().toISOString().split('T')[0],
      expiry_date: expiry_date || null,
      supplier: supplier ? supplier.trim() : null,
      location_info: location_info ? location_info.trim() : null,
      notes: notes ? notes.trim() : null,
      status: qty === 0 ? 'wyczerpana' : 'aktywna'
    });

    // Zwiększ stan magazynowy komponentu
    if (qty > 0) {
      await component.increment('current_stock', { by: qty });
    }

    res.status(201).json(newBatch);
  } catch (error) {
    res.status(500).json({ message: 'Błąd podczas dodawania partii', error: error.message });
  }
});

// Aktualizuj partię
router.put('/:id/batches/:batchId', async (req, res) => {
  try {
    const { id: componentId, batchId } = req.params;
    const batch = await ComponentBatch.findOne({ where: { id: batchId, component_id: componentId } });
    if (!batch) {
      return res.status(404).json({ message: 'Nie znaleziono partii' });
    }

    const {
      batch_number,
      quantity,
      received_date,
      expiry_date,
      supplier,
      location_info,
      notes,
      status
    } = req.body;

    const oldQty = batch.quantity;
    let newQty = oldQty;

    if (quantity !== undefined) {
      newQty = parseInt(quantity, 10);
      if (isNaN(newQty) || newQty < 0) {
        return res.status(400).json({ message: 'Ilość musi być liczbą większą lub równą 0' });
      }
    }

    const delta = newQty - oldQty;

    await batch.update({
      batch_number: batch_number !== undefined ? batch_number.trim() : batch.batch_number,
      quantity: newQty,
      received_date: received_date !== undefined ? received_date : batch.received_date,
      expiry_date: expiry_date !== undefined ? expiry_date : batch.expiry_date,
      supplier: supplier !== undefined ? supplier : batch.supplier,
      location_info: location_info !== undefined ? location_info : batch.location_info,
      notes: notes !== undefined ? notes : batch.notes,
      status: status !== undefined ? status : (newQty === 0 ? 'wyczerpana' : batch.status)
    });

    if (delta !== 0) {
      const component = await Component.findByPk(componentId);
      if (component) {
        if (delta > 0) {
          await component.increment('current_stock', { by: delta });
        } else {
          await component.decrement('current_stock', { by: Math.abs(delta) });
        }
      }
    }

    res.json(batch);
  } catch (error) {
    res.status(500).json({ message: 'Błąd podczas aktualizacji partii', error: error.message });
  }
});

// Szybka korekta / odpisanie zużycia z partii
router.post('/:id/batches/:batchId/adjust', async (req, res) => {
  try {
    const { id: componentId, batchId } = req.params;
    const { amount, type } = req.body; // type: 'consume' (zużycie) lub 'add' (dopisanie)

    const batch = await ComponentBatch.findOne({ where: { id: batchId, component_id: componentId } });
    if (!batch) {
      return res.status(404).json({ message: 'Nie znaleziono partii' });
    }

    const numAmount = parseInt(amount, 10);
    if (isNaN(numAmount) || numAmount <= 0) {
      return res.status(400).json({ message: 'Wartość korekty musi być dodatnia' });
    }

    const oldQty = batch.quantity;
    let newQty = oldQty;

    if (type === 'consume') {
      newQty = Math.max(0, oldQty - numAmount);
    } else {
      newQty = oldQty + numAmount;
    }

    const delta = newQty - oldQty;

    await batch.update({
      quantity: newQty,
      status: newQty === 0 ? 'wyczerpana' : 'aktywna'
    });

    if (delta !== 0) {
      const component = await Component.findByPk(componentId);
      if (component) {
        if (delta > 0) {
          await component.increment('current_stock', { by: delta });
        } else {
          await component.decrement('current_stock', { by: Math.abs(delta) });
        }
      }
    }

    res.json(batch);
  } catch (error) {
    res.status(500).json({ message: 'Błąd podczas korekty partii', error: error.message });
  }
});

// Usuń partię
router.delete('/:id/batches/:batchId', async (req, res) => {
  try {
    const { id: componentId, batchId } = req.params;
    const batch = await ComponentBatch.findOne({ where: { id: batchId, component_id: componentId } });
    if (!batch) {
      return res.status(404).json({ message: 'Nie znaleziono partii' });
    }

    const qtyToSubtract = batch.quantity;

    await batch.destroy();

    if (qtyToSubtract > 0) {
      const component = await Component.findByPk(componentId);
      if (component && component.current_stock > 0) {
        const decBy = Math.min(component.current_stock, qtyToSubtract);
        await component.decrement('current_stock', { by: decBy });
      }
    }

    res.json({ message: 'Partia została usunięta' });
  } catch (error) {
    res.status(500).json({ message: 'Błąd podczas usuwania partii', error: error.message });
  }
});

export default router;
