import express from 'express';
import AppNotification from '../models/AppNotification.js';

const router = express.Router();

// Pobierz powiadomienia dla zalogowanego użytkownika
router.get('/', async (req, res) => {
  try {
    const notifications = await AppNotification.findAll({
      where: { user_id: req.user.id },
      order: [['createdAt', 'DESC']],
      limit: 50
    });
    res.json(notifications);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania powiadomień', error: error.message });
  }
});

// Oznacz jedno jako przeczytane
router.put('/:id/read', async (req, res) => {
  try {
    const notification = await AppNotification.findOne({ where: { id: req.params.id, user_id: req.user.id } });
    if (!notification) return res.status(404).json({ message: 'Nie znaleziono' });
    
    notification.is_read = true;
    await notification.save();
    res.json({ message: 'Oznaczono jako przeczytane' });
  } catch (error) {
    res.status(500).json({ message: 'Błąd', error: error.message });
  }
});

// Oznacz wszystkie jako przeczytane
router.put('/read-all', async (req, res) => {
  try {
    await AppNotification.update(
      { is_read: true },
      { where: { user_id: req.user.id, is_read: false } }
    );
    res.json({ message: 'Oznaczono wszystkie jako przeczytane' });
  } catch (error) {
    res.status(500).json({ message: 'Błąd', error: error.message });
  }
});

// Usuń powiadomienie
router.delete('/:id', async (req, res) => {
  try {
    const deleted = await AppNotification.destroy({ 
      where: { id: req.params.id, user_id: req.user.id } 
    });
    if (!deleted) return res.status(404).json({ message: 'Nie znaleziono' });
    res.json({ message: 'Usunięto' });
  } catch (error) {
    res.status(500).json({ message: 'Błąd', error: error.message });
  }
});

export default router;
