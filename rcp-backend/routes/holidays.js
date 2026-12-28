import express from 'express';
import Holiday from '../models/Holiday.js';
import { protect, requireAdmin } from '../middleware/authMiddleware.js';

const router = express.Router();

// GET /api/rcp/holidays
router.get('/', protect, async (req, res) => {
  try {
    const { year, month } = req.query;
    const where = {};
    
    // Optional filtering, e.g. year/month logic if needed
    
    const holidays = await Holiday.findAll({
      where,
      order: [['date', 'ASC']],
    });
    res.json(holidays);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania świąt: ' + error.message });
  }
});

// POST /api/rcp/holidays (admin)
router.post('/', protect, requireAdmin, async (req, res) => {
  try {
    const { name, date } = req.body;
    if (!name || !date) {
      return res.status(400).json({ message: 'Wymagane: nazwa i data' });
    }
    
    // Check if already exists
    const existing = await Holiday.findOne({ where: { date } });
    if (existing) {
      return res.status(400).json({ message: 'Święto w tym dniu już istnieje' });
    }
    
    const holiday = await Holiday.create({ name, date });
    res.status(201).json(holiday);
  } catch (error) {
    res.status(500).json({ message: 'Błąd tworzenia święta: ' + error.message });
  }
});

// PUT /api/rcp/holidays/:id (admin)
router.put('/:id', protect, requireAdmin, async (req, res) => {
  try {
    const holiday = await Holiday.findByPk(req.params.id);
    if (!holiday) return res.status(404).json({ message: 'Święto nie znalezione' });
    
    await holiday.update(req.body);
    res.json(holiday);
  } catch (error) {
    res.status(500).json({ message: 'Błąd aktualizacji: ' + error.message });
  }
});

// DELETE /api/rcp/holidays/:id (admin)
router.delete('/:id', protect, requireAdmin, async (req, res) => {
  try {
    const holiday = await Holiday.findByPk(req.params.id);
    if (!holiday) return res.status(404).json({ message: 'Święto nie znalezione' });
    
    await holiday.destroy();
    res.json({ message: 'Święto usunięte' });
  } catch (error) {
    res.status(500).json({ message: 'Błąd usuwania: ' + error.message });
  }
});

export default router;
