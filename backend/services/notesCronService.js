import cron from 'node-cron';
import { Op } from 'sequelize';
import Note from '../models/Note.js';
import SharedNote from '../models/SharedNote.js';
import AppNotification from '../models/AppNotification.js';
import logger from '../utils/logger.js';

export const startNotesReminderCron = () => {
  // Check every minute
  cron.schedule('* * * * *', async () => {
    try {
      const now = new Date();

      // Check private notes
      const notes = await Note.findAll({
        where: {
          reminder_at: { [Op.lte]: now },
          reminder_sent: false
        }
      });

      for (const note of notes) {
        await AppNotification.create({
          user_id: note.user_id,
          title: 'Przypomnienie z notatki',
          message: `Masz zaplanowane przypomnienie dla notatki: ${note.title || 'Bez tytułu'}`,
          type: 'info',
          link: '/notes'
        });
        
        note.reminder_sent = true;
        await note.save();
      }

      // Check shared notes
      const sharedNotes = await SharedNote.findAll({
        where: {
          reminder_at: { [Op.lte]: now },
          reminder_sent: false
        }
      });

      for (const note of sharedNotes) {
        await AppNotification.create({
          user_id: note.author_id, // Author gets the reminder
          title: 'Przypomnienie ze współdzielonej notatki',
          message: `Masz zaplanowane przypomnienie dla notatki: ${note.title || 'Bez tytułu'}`,
          type: 'info',
          link: '/notes'
        });
        
        note.reminder_sent = true;
        await note.save();
      }
    } catch (error) {
      logger.error('Error in notes reminder cron: ' + error.message);
    }
  });
};
