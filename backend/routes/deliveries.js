import express from 'express';
import Delivery from '../models/Delivery.js';
import DeliveryItem from '../models/DeliveryItem.js';
import Component from '../models/Component.js';
import ComponentSerial from '../models/ComponentSerial.js';
import ProductBOM from '../models/ProductBOM.js';
import OrderBOM from '../models/OrderBOM.js';
import Issue from '../models/Issue.js';
import sequelize from '../config/db.js';

const router = express.Router();

// Pobierz wszystkie dostawy
router.get('/', async (req, res) => {
  try {
    const deliveries = await Delivery.findAll({
      include: [
        {
          model: DeliveryItem,
          as: 'items',
          include: [{ model: Component, as: 'component' }]
        }
      ],
      order: [['expected_date', 'ASC']]
    });
    res.json(deliveries);
  } catch (error) {
    res.status(500).json({ message: 'Błąd serwera', error: error.message });
  }
});

// Dodaj nową dostawę
router.post('/', async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { supplier_name, expected_date, notes, items } = req.body;

    const delivery = await Delivery.create({
      supplier_name,
      expected_date,
      notes,
      status: 'Oczekująca'
    }, { transaction });

    if (items && items.length > 0) {
      const deliveryItems = items.map(item => ({
        delivery_id: delivery.id,
        component_id: item.component_id,
        quantity: item.quantity,
        serial_numbers: item.serial_numbers || []
      }));
      await DeliveryItem.bulkCreate(deliveryItems, { transaction });
    }

    await transaction.commit();
    res.status(201).json(delivery);
  } catch (error) {
    await transaction.rollback();
    res.status(500).json({ message: 'Błąd podczas tworzenia dostawy', error: error.message });
  }
});

// Usuń dostawę
router.delete('/:id', async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const delivery = await Delivery.findByPk(req.params.id, {
      include: [
        {
          model: DeliveryItem,
          as: 'items',
          include: [{ model: Component, as: 'component' }]
        }
      ]
    });

    if (!delivery) {
      await transaction.rollback();
      return res.status(404).json({ message: 'Nie znaleziono dostawy' });
    }

    // Jeśli dostawa była już 'Przyjęta', wycofaj zwiększony stan magazynowy i usuń utworzone numery seryjne
    if (delivery.status === 'Przyjęta' && delivery.items) {
      for (const item of delivery.items) {
        // Zmniejsz stan magazynowy o przyjętą ilość
        if (item.component_id) {
          const comp = await Component.findByPk(item.component_id, { transaction });
          if (comp) {
            const newStock = Math.max(0, (comp.current_stock || 0) - item.quantity);
            await comp.update({ current_stock: newStock }, { transaction });
          }
        }

        // Jeśli były powiązane numery seryjne dla tej pozycji dostawy
        const serialsList = item.serial_numbers || [];
        if (Array.isArray(serialsList) && serialsList.length > 0) {
          const serials = await ComponentSerial.findAll({
            where: {
              component_id: item.component_id,
              serial_number: serialsList
            },
            transaction
          });

          for (const s of serials) {
            // Odepnij relacje, jeśli gdziekolwiek zostały użyte
            await ProductBOM.update({ component_serial_id: null }, { where: { component_serial_id: s.id }, transaction });
            await OrderBOM.update({ component_serial_id: null }, { where: { component_serial_id: s.id }, transaction });
            await Issue.update({ component_serial_id: null }, { where: { component_serial_id: s.id }, transaction });
            await Issue.update({ replacement_serial_id: null }, { where: { replacement_serial_id: s.id }, transaction });
            await s.destroy({ transaction });
          }
        }
      }
    }

    // Usuń pozycje dostawy i samą dostawę
    await DeliveryItem.destroy({ where: { delivery_id: delivery.id }, transaction });
    await delivery.destroy({ transaction });

    await transaction.commit();
    res.json({ message: 'Dostawa została pomyślnie usunięta' });
  } catch (error) {
    await transaction.rollback();
    res.status(500).json({ message: 'Błąd serwera podczas usuwania dostawy', error: error.message });
  }
});

// Przyjęcie dostawy na magazyn
router.post('/:id/receive', async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const delivery = await Delivery.findByPk(req.params.id, {
      include: [{ model: DeliveryItem, as: 'items', include: [{ model: Component, as: 'component' }] }]
    });

    if (!delivery) {
      await transaction.rollback();
      return res.status(404).json({ message: 'Nie znaleziono dostawy' });
    }

    if (delivery.status === 'Przyjęta') {
      await transaction.rollback();
      return res.status(400).json({ message: 'Dostawa została już przyjęta.' });
    }

    // itemsWithSerials pochodzą z request body - użytkownik wpisuje numery seryjne w momencie przyjęcia
    const { itemsWithSerials } = req.body; 
    // itemsWithSerials to tablica obiektów: { deliveryItemId: 1, serial_numbers: ['SN1', 'SN2'] }

    for (const item of delivery.items) {
      const component = item.component;

      if (component.is_serialized) {
        // Znajdź podane numery seryjne z żądania dla tego elementu dostawy
        const receivedData = (itemsWithSerials || []).find(i => i.deliveryItemId === item.id);
        const serials = receivedData ? receivedData.serial_numbers : [];
        
        if (serials.length !== item.quantity) {
          throw new Error(`Dla komponentu ${component.name} wymagane jest podanie dokładnie ${item.quantity} numerów seryjnych. Podano ${serials.length}.`);
        }

        // Zapisz wpisane numery w DeliveryItem
        item.serial_numbers = serials;
        await item.save({ transaction });

        // Utwórz wpisy ComponentSerial
        const warrantyEndDate = new Date();
        warrantyEndDate.setMonth(warrantyEndDate.getMonth() + component.default_warranty_months);

        const newSerials = serials.map(sn => ({
          component_id: component.id,
          serial_number: sn,
          status: 'w magazynie',
          delivery_date: new Date(),
          warranty_end_date: warrantyEndDate
        }));

        await ComponentSerial.bulkCreate(newSerials, { transaction });
      }

      // Aktualizacja current_stock przy użyciu increment, aby uniknąć problemu czerstwych danych 
      // gdy ten sam komponent występuje wielokrotnie w jednej dostawie
      await Component.increment('current_stock', { by: item.quantity, where: { id: component.id }, transaction });
    }

    delivery.status = 'Przyjęta';
    await delivery.save({ transaction });

    await transaction.commit();
    res.json({ message: 'Dostawa została pomyślnie przyjęta na magazyn.' });

  } catch (error) {
    await transaction.rollback();
    res.status(400).json({ message: error.message || 'Błąd podczas przyjmowania dostawy' });
  }
});

export default router;
