import express from 'express';
import Note from '../models/Note.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

// GET /api/notes
router.get('/', protect, async (req, res) => {
  try {
    const notes = await Note.findAll({
      where: { user_id: req.user.id },
      order: [['updatedAt', 'DESC']]
    });
    res.json(notes);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania notatek', error: error.message });
  }
});

// POST /api/notes
router.post('/', protect, async (req, res) => {
  try {
    const note = await Note.create({
      user_id: req.user.id,
      title: req.body.title || 'Nowa notatka',
      content: req.body.content || '',
      is_encrypted: true
    });
    // fetch to decrypt
    const savedNote = await Note.findByPk(note.id);
    res.status(201).json(savedNote);
  } catch (error) {
    res.status(500).json({ message: 'Błąd tworzenia notatki', error: error.message });
  }
});

// PUT /api/notes/:id
router.put('/:id', protect, async (req, res) => {
  try {
    const note = await Note.findOne({ where: { id: req.params.id, user_id: req.user.id } });
    if (!note) return res.status(404).json({ message: 'Nie znaleziono notatki' });

    note.title = req.body.title !== undefined ? req.body.title : note.title;
    note.content = req.body.content !== undefined ? req.body.content : note.content;
    note.is_pinned = req.body.is_pinned !== undefined ? req.body.is_pinned : note.is_pinned;
    note.tags = req.body.tags !== undefined ? req.body.tags : note.tags;
    
    if (req.body.reminder_at !== undefined) {
      note.reminder_at = req.body.reminder_at;
      note.reminder_sent = false;
    }
    
    await note.save();
    
    const savedNote = await Note.findByPk(note.id);
    res.json(savedNote);
  } catch (error) {
    res.status(500).json({ message: 'Błąd aktualizacji notatki', error: error.message });
  }
});

// DELETE /api/notes/:id
router.delete('/:id', protect, async (req, res) => {
  try {
    const deleted = await Note.destroy({ where: { id: req.params.id, user_id: req.user.id } });
    if (deleted) {
      res.json({ message: 'Notatka usunięta' });
    } else {
      res.status(404).json({ message: 'Nie znaleziono notatki' });
    }
  } catch (error) {
    res.status(500).json({ message: 'Błąd usuwania notatki', error: error.message });
  }
});

export default router;
