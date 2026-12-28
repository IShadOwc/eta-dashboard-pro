import AppNotification from '../models/AppNotification.js';
import User from '../models/User.js';
import logger from '../utils/logger.js';
import { sendNotificationEmail } from './emailService.js';
import { getIO, getUserSocketId } from '../utils/socket.js';

/**
 * Zunifikowany serwis powiadomień obsługujący logikę wysyłki na podstawie preferencji.
 * Oczekiwany format user.preferences.notifications:
 * {
 *   moduleName: { email: boolean, inApp: boolean },
 *   documents: {
 *     author: { email: boolean, inApp: boolean },
 *     verifier: { email: boolean, inApp: boolean },
 *     approver: { email: boolean, inApp: boolean }
 *   }
 * }
 */
export const sendNotification = async (userId, module, actionType, subject, text, link = null) => {
  try {
    const user = await User.findByPk(userId);
    if (!user) {
      logger.warn(`[Notification] Użytkownik o ID: ${userId} nie istnieje.`);
      return false;
    }

    // Parsowanie preferencji użytkownika
    const prefs = user.preferences || {};
    const notifs = prefs.notifications || {};
    
    // Domyślnie powiadomienia są włączone, chyba że użytkownik jawnie wyłączył dany kanał
    let emailEnabled = prefs.email_notifications !== false;
    let inAppEnabled = prefs.app_notifications !== false;

    // Sprawdzenie szczegółowych ustawień modułu / akcji
    if (module === 'documents' && actionType) {
      if (notifs.documents && notifs.documents[actionType]) {
        if (notifs.documents[actionType].email !== undefined) {
          emailEnabled = Boolean(notifs.documents[actionType].email);
        }
        if (notifs.documents[actionType].inApp !== undefined) {
          inAppEnabled = Boolean(notifs.documents[actionType].inApp);
        }
      } else if (notifs.documents && notifs.documents.email !== undefined) {
        emailEnabled = Boolean(notifs.documents.email);
        if (notifs.documents.inApp !== undefined) inAppEnabled = Boolean(notifs.documents.inApp);
      }
    } else if (notifs[module]) {
      if (notifs[module].email !== undefined) {
        emailEnabled = Boolean(notifs[module].email);
      }
      if (notifs[module].inApp !== undefined) {
        inAppEnabled = Boolean(notifs[module].inApp);
      }
    } else {
      // Fallback dla specyficznych starych kluczy
      if (module === 'issues' && prefs.notify_issues === false) {
        emailEnabled = false;
        inAppEnabled = false;
      }
      if (module === 'software' && prefs.notify_software === false) {
        emailEnabled = false;
        inAppEnabled = false;
      }
      if (module === 'documents' && prefs.notify_documents === false) {
        emailEnabled = false;
        inAppEnabled = false;
      }
    }

    logger.info(`[Notification] User @${user.username} (#${userId}) -> Moduł: ${module}, Akcja: ${actionType || 'brak'}, Email: ${emailEnabled}, InApp: ${inAppEnabled}`);

    // Wysłanie Emaila
    if (emailEnabled) {
      await sendNotificationEmail(userId, subject, text, null, link, module, actionType);
    } else {
      logger.info(`[Notification] Pominięto e-mail dla @${user.username} (#${userId}) z powodu preferencji.`);
    }

    // Wysłanie In-App (Dzwoneczek)
    if (inAppEnabled) {
      const notification = await AppNotification.create({
        user_id: userId,
        title: subject,
        message: text,
        module_type: module,
        link: link
      });
      logger.info(`[Notification] Dodano powiadomienie In-App dla @${user.username} (#${userId}): "${subject}"`);

      // Socket.io real-time update
      try {
        const io = getIO();
        const socketId = getUserSocketId(userId);
        if (io && socketId) {
          io.to(socketId).emit('new_notification', notification);
        }
      } catch (err) {
        logger.error('[Notification] Socket emit new_notification error: ' + err.message);
      }
    }

    return true;
  } catch (error) {
    logger.error('Błąd podczas sendNotification: ' + error.message);
    return false;
  }
};
