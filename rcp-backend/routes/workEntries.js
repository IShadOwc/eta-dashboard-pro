import express from 'express';
import { Op } from 'sequelize';
import WorkEntry from '../models/WorkEntry.js';
import Project from '../models/Project.js';
import RCPUser from '../models/User.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

// GET /api/rcp/work-entries?userId=&startDate=&endDate=&week=
router.get('/', protect, async (req, res) => {
  try {
    const { userId, startDate, endDate, week, year } = req.query;
    
    // Jeśli zwykły user — może widzieć tylko swoje
    const targetUserId = (req.user.role !== 'admin' || !userId)
      ? req.user.id
      : parseInt(userId);

    let whereClause = { user_id: targetUserId };

    if (startDate && endDate) {
      whereClause.date = { [Op.between]: [startDate, endDate] };
    } else if (week && year) {
      // Oblicz zakres tygodnia
      const weekNum = parseInt(week);
      const yearNum = parseInt(year);
      const jan4 = new Date(yearNum, 0, 4);
      const startOfYear = new Date(jan4);
      startOfYear.setDate(jan4.getDate() - jan4.getDay() + 1);
      const start = new Date(startOfYear);
      start.setDate(start.getDate() + (weekNum - 1) * 7);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      whereClause.date = {
        [Op.between]: [
          start.toISOString().split('T')[0],
          end.toISOString().split('T')[0]
        ]
      };
    }

    const entries = await WorkEntry.findAll({
      where: whereClause,
      include: [{ model: Project, as: 'project', attributes: ['id', 'name', 'code', 'color', 'status'] }],
      order: [['date', 'ASC'], ['id', 'ASC']],
    });

    res.json(entries);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Błąd pobierania wpisów: ' + error.message });
  }
});

// POST /api/rcp/work-entries
router.post('/', protect, async (req, res) => {
  try {
    const { project_id, work_mode, date, hours, note, start_time, end_time, location } = req.body;
    
    if (!date || hours === undefined) {
      return res.status(400).json({ message: 'Wymagane: date, hours' });
    }

    // Walidacja sum godzin w danym dniu dla usera (max 24h)
    const dayTotal = await WorkEntry.sum('hours', {
      where: { user_id: req.user.id, date }
    }) || 0;

    if (dayTotal + parseFloat(hours) > 24) {
      return res.status(400).json({
        message: `Suma godzin w dniu ${date} przekracza fizyczne 24h.`
      });
    }
    const entry = await WorkEntry.create({
      user_id: req.user.id,
      project_id: project_id || null,
      work_mode: work_mode || 'praca',
      date,
      hours: parseFloat(hours),
      start_time: start_time || '07:00',
      end_time: end_time && String(end_time).trim() ? String(end_time).trim().slice(0, 5) : null,
      location: location && location.trim() ? location.trim() : 'Gliwice',
      note: note || null,
    });

    const fullEntry = await WorkEntry.findByPk(entry.id, {
      include: [{ model: Project, as: 'project', attributes: ['id', 'name', 'code', 'color'] }]
    });

    res.status(201).json(fullEntry);
  } catch (error) {
    res.status(500).json({ message: 'Błąd zapisu: ' + error.message });
  }
});

// PUT /api/rcp/work-entries/:id
router.put('/:id', protect, async (req, res) => {
  try {
    const entry = await WorkEntry.findByPk(req.params.id);
    if (!entry) return res.status(404).json({ message: 'Wpis nie znaleziony' });
    
    // Tylko admin lub właściciel może edytować
    if (req.user.role !== 'admin' && entry.user_id !== req.user.id) {
      return res.status(403).json({ message: 'Brak uprawnień' });
    }

    const { hours, project_id, date, note, start_time, end_time, location } = req.body;
    await entry.update({
      hours: hours !== undefined ? parseFloat(hours) : entry.hours,
      project_id: project_id || entry.project_id,
      date: date || entry.date,
      location: location !== undefined ? (location && location.trim() ? location.trim() : 'Gliwice') : entry.location,
      note: note !== undefined ? note : entry.note,
      start_time: start_time !== undefined ? (start_time || '07:00') : entry.start_time,
      end_time: end_time !== undefined ? (end_time && String(end_time).trim() ? String(end_time).trim().slice(0, 5) : null) : entry.end_time,
      updated_at: new Date(),
    });

    const updated = await WorkEntry.findByPk(entry.id, {
      include: [{ model: Project, as: 'project', attributes: ['id', 'name', 'code', 'color'] }]
    });

    res.json(updated);
  } catch (error) {
    res.status(500).json({ message: 'Błąd aktualizacji: ' + error.message });
  }
});

// DELETE /api/rcp/work-entries/:id
router.delete('/:id', protect, async (req, res) => {
  try {
    const entry = await WorkEntry.findByPk(req.params.id);
    if (!entry) return res.status(404).json({ message: 'Wpis nie znaleziony' });

    if (req.user.role !== 'admin' && entry.user_id !== req.user.id) {
      return res.status(403).json({ message: 'Brak uprawnień' });
    }

    await entry.destroy();
    res.json({ message: 'Wpis usunięty' });
  } catch (error) {
    res.status(500).json({ message: 'Błąd usunięcia: ' + error.message });
  }
});

// GET /api/rcp/work-entries/batch - bulk update/create for weekly table
router.post('/batch', protect, async (req, res) => {
  try {
    const { entries } = req.body; // array of { project_id, date, hours, note, id? }
    const results = [];

    for (const e of entries) {
      if (e.id) {
        // Update
        const existing = await WorkEntry.findByPk(e.id);
        if (existing && (req.user.role === 'admin' || existing.user_id === req.user.id)) {
          await existing.update({ hours: parseFloat(e.hours), note: e.note || null, updated_at: new Date() });
          results.push({ ...existing.toJSON(), action: 'updated' });
        }
      } else if (parseFloat(e.hours) > 0) {
        // Create
        const created = await WorkEntry.create({
          user_id: req.user.id,
          project_id: e.project_id,
          date: e.date,
          hours: parseFloat(e.hours),
          note: e.note || null,
        });
        results.push({ ...created.toJSON(), action: 'created' });
      }
    }

    res.json({ saved: results.length, results });
  } catch (error) {
    res.status(500).json({ message: 'Błąd wsadowego zapisu: ' + error.message });
  }
});

export default router;
