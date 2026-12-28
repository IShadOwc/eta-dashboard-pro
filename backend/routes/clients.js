import express from 'express';
import { Op } from 'sequelize';
import { protect } from '../middleware/authMiddleware.js';
import Client from '../models/Client.js';
import Order from '../models/Order.js';
import logger from '../utils/logger.js';

const router = express.Router();

// Ochrona wszystkich endpointów przez autoryzację
router.use(protect);

// Pobierz wszystkich aktywnych klientów
router.get('/', async (req, res) => {
  try {
    const clients = await Client.findAll({
      where: { active: true },
      order: [['created_at', 'DESC']],
      raw: true
    });
    
    // Pobieramy podstawowe dane zamówień do zliczenia
    const orders = await Order.findAll({
      attributes: ['client_id', 'recipient_id'],
      raw: true
    });

    const clientsWithCounts = clients.map(client => {
      let count = 0;
      for (const order of orders) {
        if (order.client_id === client.id || order.recipient_id === client.id) {
          count++;
        }
      }
      return { ...client, orderCount: count };
    });

    res.json(clientsWithCounts);
  } catch (error) {
    logger.error('Błąd pobierania klientów: ' + error.message);
    res.status(500).json({ message: 'Błąd serwera' });
  }
});

// Pobierz pojedynczego klienta z zamówieniami
router.get('/:id', async (req, res) => {
  try {
    const client = await Client.findByPk(req.params.id);
    if (!client) {
      return res.status(404).json({ message: 'Klient nie znaleziony' });
    }
    const orders = await Order.findAll({
      where: {
        [Op.or]: [
          { client_id: req.params.id },
          { recipient_id: req.params.id }
        ]
      },
      order: [['order_date', 'DESC'], ['created_at', 'DESC']]
    });
    res.json({
      ...client.toJSON(),
      orders
    });
  } catch (error) {
    logger.error('Błąd pobierania klienta: ' + error.message);
    res.status(500).json({ message: 'Błąd serwera' });
  }
});

// Pobierz historię zamówień klienta
router.get('/:id/orders', async (req, res) => {
  try {
    const orders = await Order.findAll({
      where: {
        [Op.or]: [
          { client_id: req.params.id },
          { recipient_id: req.params.id }
        ]
      },
      order: [['order_date', 'DESC'], ['created_at', 'DESC']]
    });
    res.json(orders);
  } catch (error) {
    logger.error('Błąd pobierania zamówień klienta: ' + error.message);
    res.status(500).json({ message: 'Błąd serwera' });
  }
});

// Dodaj nowego klienta
router.post('/', async (req, res) => {
  try {
    const data = { ...req.body };
    if (!data.recipient_id || data.recipient_id === '') data.recipient_id = null;
    const newClient = await Client.create(data);
    logger.success(`Dodano nowego klienta: ${newClient.name}`);
    res.status(201).json(newClient);
  } catch (error) {
    logger.error('Błąd tworzenia klienta: ' + error.message);
    res.status(400).json({ message: 'Nie udało się dodać klienta: ' + error.message });
  }
});

// Edytuj klienta
router.put('/:id', async (req, res) => {
  try {
    const client = await Client.findByPk(req.params.id);
    if (!client) {
      return res.status(404).json({ message: 'Klient nie znaleziony' });
    }
    const data = { ...req.body };
    if (!data.recipient_id || data.recipient_id === '') data.recipient_id = null;
    await client.update(data);
    logger.success(`Zaktualizowano klienta: ${client.name}`);
    res.json(client);
  } catch (error) {
    logger.error('Błąd aktualizacji klienta: ' + error.message);
    res.status(400).json({ message: 'Nie udało się zaktualizować klienta: ' + error.message });
  }
});

// Usuń klienta (soft delete)
router.delete('/:id', async (req, res) => {
  try {
    const client = await Client.findByPk(req.params.id);
    if (!client) {
      return res.status(404).json({ message: 'Klient nie znaleziony' });
    }
    
    await client.update({ active: false });
    logger.success(`Usunięto (soft-delete) klienta: ${client.name}`);
    res.json({ message: 'Klient usunięty pomyślnie' });
  } catch (error) {
    logger.error('Błąd usuwania klienta: ' + error.message);
    res.status(500).json({ message: 'Błąd serwera podczas usuwania' });
  }
});

export default router;
