import express from 'express';
import SharedNote from '../models/SharedNote.js';
import SharedNoteRecipient from '../models/SharedNoteRecipient.js';
import User from '../models/User.js';
import AppNotification from '../models/AppNotification.js';

const router = express.Router();

// Get shared notes (created by user or shared with user)
router.get('/', async (req, res) => {
  try {
    const userId = req.user.id;
    
    // Notes created by the user
    const createdNotes = await SharedNote.findAll({
      where: { author_id: userId },
      include: [
        { model: User, as: 'author', attributes: ['id', 'username', 'full_name'] },
        { 
          model: SharedNoteRecipient, 
          as: 'recipients',
          include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name'] }]
        }
      ],
      order: [['createdAt', 'DESC']]
    });

    // Notes shared with the user
    const sharedWithMe = await SharedNoteRecipient.findAll({
      where: { user_id: userId, status: 'accepted' },
      include: [
        {
          model: SharedNote,
          as: 'note',
          include: [
            { model: User, as: 'author', attributes: ['id', 'username', 'full_name'] },
            { 
              model: SharedNoteRecipient, 
              as: 'recipients',
              include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name'] }]
            }
          ]
        }
      ],
      order: [['createdAt', 'DESC']]
    });

    // Pending notes for the user
    const pendingNotes = await SharedNoteRecipient.findAll({
      where: { user_id: userId, status: 'pending' },
      include: [
        {
          model: SharedNote,
          as: 'note',
          include: [
            { model: User, as: 'author', attributes: ['id', 'username', 'full_name'] }
          ]
        }
      ],
      order: [['createdAt', 'DESC']]
    });

    res.json({
      created: createdNotes,
      shared: sharedWithMe.map(r => r.note),
      pending: pendingNotes.map(r => ({ ...r.note.toJSON(), recipient_id: r.id }))
    });
  } catch (error) {
    console.error('Error fetching shared notes:', error);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Create a new shared note
router.post('/', async (req, res) => {
  try {
    const { title, content, recipients } = req.body;
    
    const note = await SharedNote.create({
      title,
      content,
      author_id: req.user.id
    });

    if (recipients && Array.isArray(recipients)) {
      for (const userId of recipients) {
        await SharedNoteRecipient.create({
          shared_note_id: note.id,
          user_id: userId,
          status: 'pending'
        });

        // Notify user
        await AppNotification.create({
          user_id: userId,
          title: 'Udostępniono Ci notatkę',
          message: `Użytkownik ${req.user.username} udostępnił Ci notatkę: ${title}`,
          type: 'info',
          link: '/notes'
        });
      }
    }

    res.status(201).json({ message: 'Note shared successfully', note });
  } catch (error) {
    console.error('Error creating shared note:', error);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Update an existing shared note (only author)
router.put('/:id', async (req, res) => {
  try {
    const { title, content, recipients, is_pinned, tags, reminder_at, recipients_can_edit } = req.body;
    let note = await SharedNote.findOne({ 
      where: { id: req.params.id },
      include: [{ model: SharedNoteRecipient, as: 'recipients' }]
    });
    
    if (!note) {
      return res.status(404).json({ message: 'Note not found' });
    }

    const isAuthor = note.author_id === req.user.id;
    const recipient = note.recipients.find(r => r.user_id === req.user.id);
    const canEdit = isAuthor || (recipient && recipient.can_edit && recipient.status === 'accepted');

    if (!canEdit) {
      return res.status(403).json({ message: 'Unauthorized to edit this note' });
    }

    note.title = title !== undefined ? title : note.title;
    note.content = content !== undefined ? content : note.content;
    
    // Only author can change meta fields
    if (isAuthor) {
      note.is_pinned = is_pinned !== undefined ? is_pinned : note.is_pinned;
      note.tags = tags !== undefined ? tags : note.tags;
      
      if (reminder_at !== undefined) {
        note.reminder_at = reminder_at;
        note.reminder_sent = false;
      }
    }
    
    if (!note) {
      return res.status(404).json({ message: 'Note not found or unauthorized' });
    }
    
    await note.save();

    if (isAuthor && recipients && Array.isArray(recipients)) {
      const existingUserIds = note.recipients.map(r => r.user_id);
      const newRecipients = recipients.filter(id => !existingUserIds.includes(id));
      const removedRecipients = note.recipients.filter(r => !recipients.includes(r.user_id));

      for (const r of removedRecipients) {
        await r.destroy();
      }

      for (const userId of newRecipients) {
        await SharedNoteRecipient.create({
          shared_note_id: note.id,
          user_id: userId,
          status: 'pending',
          can_edit: recipients_can_edit === true
        });

        // Notify user
        await AppNotification.create({
          user_id: userId,
          title: 'Udostępniono Ci notatkę',
          message: `Użytkownik ${req.user.username} udostępnił Ci notatkę: ${title || 'Bez tytułu'}`,
          type: 'info',
          link: '/notes'
        });
      }

      // Update existing recipients if recipients_can_edit is provided
      if (recipients_can_edit !== undefined) {
        await SharedNoteRecipient.update(
          { can_edit: recipients_can_edit === true },
          { where: { shared_note_id: note.id, user_id: existingUserIds } }
        );
      }
    }

    // Return the updated note with recipients
    const updatedNote = await SharedNote.findOne({
      where: { id: note.id },
      include: [
        { model: User, as: 'author', attributes: ['id', 'username', 'full_name'] },
        { 
          model: SharedNoteRecipient, 
          as: 'recipients',
          include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name'] }]
        }
      ]
    });

    res.json({ message: 'Note updated successfully', note: updatedNote });
  } catch (error) {
    console.error('Error updating shared note:', error);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Respond to a shared note (accept/reject)
router.put('/respond/:id', async (req, res) => {
  try {
    const { status } = req.body; // 'accepted' or 'rejected'
    
    const recipient = await SharedNoteRecipient.findOne({
      where: { id: req.params.id, user_id: req.user.id }
    });

    if (!recipient) {
      return res.status(404).json({ message: 'Invitation not found' });
    }

    if (status === 'rejected') {
      await recipient.destroy();
      return res.json({ message: 'Note rejected and removed' });
    }

    recipient.status = status;
    await recipient.save();

    res.json({ message: `Note ${status}`, recipient });
  } catch (error) {
    console.error('Error responding to shared note:', error);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Delete a shared note (only author)
router.delete('/:id', async (req, res) => {
  try {
    const note = await SharedNote.findOne({ where: { id: req.params.id, author_id: req.user.id } });
    if (!note) {
      return res.status(404).json({ message: 'Note not found or unauthorized' });
    }

    await SharedNoteRecipient.destroy({ where: { shared_note_id: note.id } });
    await note.destroy();

    res.json({ message: 'Note deleted' });
  } catch (error) {
    console.error('Error deleting shared note:', error);
    res.status(500).json({ message: 'Server Error' });
  }
});

export default router;
