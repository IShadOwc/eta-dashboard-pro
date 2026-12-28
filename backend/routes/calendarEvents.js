import express from 'express';
import CalendarEvent from '../models/CalendarEvent.js';
import CalendarEventRecipient from '../models/CalendarEventRecipient.js';
import User from '../models/User.js';
import AppNotification from '../models/AppNotification.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

// GET /api/calendar/events
router.get('/', protect, async (req, res) => {
  try {
    const userId = req.user.id;

    // Events created by user OR shared with user
    const events = await CalendarEvent.findAll({
      include: [
        { model: User, as: 'author', attributes: ['id', 'username', 'full_name'] },
        { 
          model: CalendarEventRecipient, 
          as: 'recipients',
          include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name'] }]
        }
      ]
    });

    // Filter logic:
    // If it's private: only author can see it.
    // If it's public: author can see it OR it's shared with the user.
    const filteredEvents = events.filter(e => {
      if (e.created_by === userId) return true;
      if (!e.is_private && e.recipients.some(r => r.user_id === userId)) return true;
      return false;
    });

    res.json(filteredEvents);
  } catch (error) {
    console.error('Error fetching calendar events:', error);
    res.status(500).json({ message: 'Błąd pobierania wydarzeń', error: error.message });
  }
});

// POST /api/calendar/events
router.post('/', protect, async (req, res) => {
  try {
    const { title, description, start_time, end_time, is_private, recipients, reminder_minutes } = req.body;
    
    const validStartTime = (start_time && start_time !== 'Invalid date' && !isNaN(new Date(start_time).getTime()))
      ? new Date(start_time)
      : new Date();
    const validEndTime = (end_time && end_time !== 'Invalid date' && !isNaN(new Date(end_time).getTime()))
      ? new Date(end_time)
      : null;

    const event = await CalendarEvent.create({
      title,
      description,
      start_time: validStartTime,
      end_time: validEndTime,
      is_private,
      is_encrypted: is_private, // If private, encrypt it
      created_by: req.user.id,
      reminder_minutes: reminder_minutes || 0,
      reminder_sent: false
    });

    if (!is_private && recipients && Array.isArray(recipients)) {
      for (const userId of recipients) {
        await CalendarEventRecipient.create({
          event_id: event.id,
          user_id: userId
        });

        // Notify user
        await AppNotification.create({
          user_id: userId,
          title: 'Nowe wydarzenie w kalendarzu',
          message: `Użytkownik ${req.user.username} zaprosił Cię do wydarzenia: ${title}`,
          type: 'info',
          link: '/calendar' // Or whatever link makes sense
        });
      }
    }

    // Refetch to get decrypted content and relations
    const savedEvent = await CalendarEvent.findOne({
      where: { id: event.id },
      include: [
        { model: User, as: 'author', attributes: ['id', 'username', 'full_name'] },
        { 
          model: CalendarEventRecipient, 
          as: 'recipients',
          include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name'] }]
        }
      ]
    });

    res.status(201).json(savedEvent);
  } catch (error) {
    console.error('Error creating calendar event:', error);
    res.status(500).json({ message: 'Błąd tworzenia wydarzenia', error: error.message });
  }
});

// PUT /api/calendar/:id (edycja wydarzenia)
router.put('/:id', protect, async (req, res) => {
  try {
    const { id } = req.params;
    const event = await CalendarEvent.findByPk(id);
    if (!event) {
      return res.status(404).json({ message: 'Nie znaleziono wydarzenia' });
    }

    // Tylko autor lub admin może edytować
    if (event.created_by !== req.user.id && !req.user.is_admin) {
      return res.status(403).json({ message: 'Brak uprawnień do edycji tego wydarzenia' });
    }

    const { title, description, start_time, end_time, is_private, recipients, reminder_minutes } = req.body;

    if (title !== undefined) event.title = title;
    if (description !== undefined) event.description = description;
    if (start_time && start_time !== 'Invalid date') {
      const parsedStart = new Date(start_time);
      if (!isNaN(parsedStart.getTime())) event.start_time = parsedStart;
    }
    if (end_time !== undefined) {
      if (end_time && end_time !== 'Invalid date') {
        const parsedEnd = new Date(end_time);
        event.end_time = !isNaN(parsedEnd.getTime()) ? parsedEnd : null;
      } else {
        event.end_time = null;
      }
    }
    if (is_private !== undefined) {
      event.is_private = is_private;
      event.is_encrypted = is_private;
    }
    if (reminder_minutes !== undefined) event.reminder_minutes = reminder_minutes;

    await event.save();

    // Zaktualizuj uczestników, jeśli wydarzenie publiczne
    if (recipients !== undefined) {
      await CalendarEventRecipient.destroy({ where: { event_id: event.id } });
      if (!event.is_private && Array.isArray(recipients)) {
        for (const uid of recipients) {
          await CalendarEventRecipient.create({ event_id: event.id, user_id: uid });
        }
      }
    }

    const updatedEvent = await CalendarEvent.findOne({
      where: { id: event.id },
      include: [
        { model: User, as: 'author', attributes: ['id', 'username', 'full_name'] },
        { 
          model: CalendarEventRecipient, 
          as: 'recipients',
          include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name'] }]
        }
      ]
    });

    res.json(updatedEvent);
  } catch (error) {
    console.error('Error updating calendar event:', error);
    res.status(500).json({ message: 'Błąd edycji wydarzenia', error: error.message });
  }
});

// DELETE /api/calendar/:id
router.delete('/:id', protect, async (req, res) => {
  try {
    const where = req.user.is_admin ? { id: req.params.id } : { id: req.params.id, created_by: req.user.id };
    const deleted = await CalendarEvent.destroy({ where });
    if (deleted) {
      await CalendarEventRecipient.destroy({ where: { event_id: req.params.id } });
      res.json({ message: 'Wydarzenie usunięte' });
    } else {
      res.status(404).json({ message: 'Nie znaleziono wydarzenia lub brak uprawnień' });
    }
  } catch (error) {
    res.status(500).json({ message: 'Błąd usuwania wydarzenia', error: error.message });
  }
});

export default router;
