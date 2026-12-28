import express from 'express';
import ChangelogEntry from '../models/ChangelogEntry.js';
import { protect } from '../middleware/authMiddleware.js';
import logger from '../utils/logger.js';

const router = express.Router();

// Synchronizacja tabeli
ChangelogEntry.sync({ alter: true }).catch(err => {
  logger.error('ChangelogEntry sync error: ' + err.message);
});

// GET /api/changelog - Pobierz wpisy użytkowników
router.get('/', protect, async (req, res) => {
  try {
    const entries = await ChangelogEntry.findAll({
      order: [['createdAt', 'DESC']]
    });
    res.json(entries);
  } catch (error) {
    logger.error('Błąd pobierania changeloga: ' + error.message);
    res.status(500).json({ message: 'Błąd pobierania wpisów', error: error.message });
  }
});

// POST /api/changelog - Utwórz nowy wpis (tylko administrator)
router.post('/', protect, async (req, res) => {
  try {
    const isAdmin = Boolean(req.user && (req.user.is_admin === true || req.user.is_admin === 1 || req.user.role === 'admin'));
    if (!isAdmin) {
      return res.status(403).json({ message: 'Tylko administrator może dodawać pozycje do Co nowego' });
    }

    const {
      title,
      category,
      category_name,
      type,
      tag,
      version,
      old_system,
      new_system,
      benefit
    } = req.body;

    if (!title || !new_system) {
      return res.status(400).json({ message: 'Tytuł i opis nowego stanu są wymagane' });
    }

    const entry = await ChangelogEntry.create({
      title: title.trim(),
      category: category || 'other',
      category_name: category_name || 'Inne',
      type: type || 'NOWOŚĆ',
      tag: tag || 'System',
      version: version || 'v2.1.0',
      old_system: old_system || '',
      new_system: new_system.trim(),
      benefit: benefit || '',
      author_name: req.user?.full_name || req.user?.username || 'Administrator'
    });

    res.status(201).json(entry);
  } catch (error) {
    logger.error('Błąd dodawania wpisu do changeloga: ' + error.message);
    res.status(500).json({ message: 'Błąd zapisu wpisu', error: error.message });
  }
});

// DELETE /api/changelog/:id - Usuń wpis (tylko administrator)
router.delete('/:id', protect, async (req, res) => {
  try {
    const isAdmin = Boolean(req.user && (req.user.is_admin === true || req.user.is_admin === 1 || req.user.role === 'admin'));
    if (!isAdmin) {
      return res.status(403).json({ message: 'Tylko administrator może usuwać pozycje z Co nowego' });
    }

    const entry = await ChangelogEntry.findByPk(req.params.id);
    if (!entry) {
      return res.status(404).json({ message: 'Nie znaleziono wpisu' });
    }

    await entry.destroy();
    res.json({ message: 'Wpis został usunięty' });
  } catch (error) {
    logger.error('Błąd usuwania wpisu: ' + error.message);
    res.status(500).json({ message: 'Błąd usuwania wpisu', error: error.message });
  }
});

export default router;
