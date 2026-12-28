import express from 'express';
import ChatMessage from '../models/ChatMessage.js';
import ChatReceipt from '../models/ChatReceipt.js';
import User from '../models/User.js';
import { protect } from '../middleware/authMiddleware.js';
import { Sequelize, Op } from 'sequelize';
import { sendNotification } from '../services/notificationService.js';
import { getIO, getUserSocketId } from '../utils/socket.js';
import logger from '../utils/logger.js';
import multer from 'multer';
import { multerFileFilter } from '../utils/security.js';
import fs from 'fs';
import path from 'path';

const router = express.Router();

// Pobierz wiadomości z czatu grupowego
router.get('/', protect, async (req, res) => {
  try {
    const messages = await ChatMessage.findAll({
      where: { receiver_id: null },
      limit: 50,
      order: [['createdAt', 'DESC']],
      include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name', 'preferences'] }]
    });
    res.json(messages.reverse());
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania wiadomości', error: error.message });
  }
});

// Pobierz prywatne wiadomości z danym użytkownikiem
router.get('/private/:userId', protect, async (req, res) => {
  try {
    const otherUserId = req.params.userId;
    const myId = req.user.id;

    const messages = await ChatMessage.findAll({
      where: {
        [Op.or]: [
          { user_id: myId, receiver_id: otherUserId },
          { user_id: otherUserId, receiver_id: myId }
        ]
      },
      limit: 50,
      order: [['createdAt', 'DESC']],
      include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name', 'preferences'] }]
    });

    // Oznacz jako przeczytane te, które otrzymałem
    await ChatMessage.update({ is_read: true }, {
      where: { user_id: otherUserId, receiver_id: myId, is_read: false }
    });
    res.json(messages.reverse());
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania prywatnych wiadomości', error: error.message });
  }
});

// Pobierz potwierdzenia odczytu dla czatu
router.get('/receipts/:chatType', protect, async (req, res) => {
  try {
    const chatType = req.params.chatType;
    const chatWith = req.query.chatWith || null;
    const myId = req.user.id;
    
    let whereClause = {};
    if (chatType === 'team') {
      whereClause = { chat_type: 'team' };
    } else {
      whereClause = {
        chat_type: 'private',
        [Op.or]: [
          { user_id: myId, chat_with: chatWith },
          { user_id: chatWith, chat_with: myId }
        ]
      };
    }

    const receipts = await ChatReceipt.findAll({
      where: whereClause
    });
    res.json(receipts);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania receiptów', error: error.message });
  }
});

// Pobierz listę kontaktów z informacją o nieprzeczytanych wiadomościach
router.get('/contacts', protect, async (req, res) => {
  try {
    const myId = req.user.id;
    const users = await User.findAll({
      where: { 
        id: { [Op.ne]: myId },
        is_chat_enabled: true
      },
      attributes: ['id', 'username', 'full_name', 'last_active', 'preferences']
    });

    // Pobierz nieprzeczytane
    const unreadCounts = await ChatMessage.findAll({
      attributes: ['user_id', [Sequelize.fn('COUNT', Sequelize.col('id')), 'count']],
      where: { receiver_id: myId, is_read: false },
      group: ['user_id']
    });

    const contacts = users.map(user => {
      const unreadRow = unreadCounts.find(u => u.user_id === user.id);
      return {
        ...user.toJSON(),
        unreadCount: unreadRow ? parseInt(unreadRow.dataValues.count, 10) : 0
      };
    });

    res.json(contacts);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania kontaktów', error: error.message });
  }
});

// Zapewnij istnienie katalogu
const uploadDir = path.join(process.cwd(), 'uploads', 'chat');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  }
});
const upload = multer({ storage, fileFilter: multerFileFilter, limits: { fileSize: 100 * 1024 * 1024 } });

// Wyślij wiadomość (grupową lub prywatną)
router.post('/', protect, upload.single('attachment'), async (req, res) => {
  try {
    const { message, receiver_id } = req.body;
    const file = req.file;
    
    const trimmedMessage = typeof message === 'string' ? message.trim() : '';

    // Zezwalaj na wysłanie samego pliku bez wiadomości tekstowej
    if (!trimmedMessage && !file) {
      return res.status(400).json({ message: 'Wiadomość nie może być pusta' });
    }

    // Bezpieczne parsowanie receiver_id (ignoruj 'null', 'undefined', 'team' i nieprawidłowe ID)
    let targetReceiverId = null;
    if (receiver_id !== undefined && receiver_id !== null && receiver_id !== '' && receiver_id !== 'null' && receiver_id !== 'undefined' && receiver_id !== 'team') {
      const parsedId = parseInt(receiver_id, 10);
      if (!isNaN(parsedId) && parsedId > 0) {
        targetReceiverId = parsedId;
      }
    }

    let attachmentUrl = null;
    let attachmentType = null;
    
    if (file) {
      attachmentUrl = `/uploads/chat/${file.filename}`;
      attachmentType = file.mimetype && file.mimetype.startsWith('image/') ? 'image' : 'file';
    }

    const created = await ChatMessage.create({
      user_id: req.user.id,
      user_name: req.user.username,
      message: trimmedMessage,
      attachment_url: attachmentUrl,
      attachment_type: attachmentType,
      receiver_id: targetReceiverId,
      is_read: false
    });

    const fullMessage = await ChatMessage.findByPk(created.id, {
      include: [{ model: User, as: 'user', attributes: ['id', 'username', 'full_name', 'preferences'] }]
    });

    // Real-time Socket.io broadcast
    try {
      const io = getIO();
      if (io) {
        if (targetReceiverId) {
          const receiverSocketId = getUserSocketId(targetReceiverId);
          if (receiverSocketId) io.to(receiverSocketId).emit('new_message', fullMessage);

          const senderSocketId = getUserSocketId(req.user.id);
          if (senderSocketId && senderSocketId !== receiverSocketId) {
            io.to(senderSocketId).emit('new_message', fullMessage);
          }
        } else {
          io.emit('new_message', fullMessage);
        }
      }
    } catch (socketErr) {
      logger.error('[Chat Socket Emit Error] ' + socketErr.message);
    }

    // Natychmiastowa odpowiedź dla użytkownika (201 Created) - chat działa ultra szybko
    res.status(201).json(fullMessage);

    // Asynchroniczne powiadomienia w tle (wzmianki @ i prywatne wiadomości) - nie blokują HTTP ani czatu
    (async () => {
      try {
        if (trimmedMessage) {
          const mentionRegex = /@([a-zA-Z0-9_.\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+)/g;
          const mentions = [];
          let match;
          while ((match = mentionRegex.exec(trimmedMessage)) !== null) {
            mentions.push(match[1]);
          }
          
          if (mentions.length > 0) {
            const uniqueMentions = [...new Set(mentions)];
            for (const mentionUsername of uniqueMentions) {
              try {
                const mentionedUser = await User.findOne({ 
                  where: { 
                    [Op.or]: [
                      { username: mentionUsername },
                      { full_name: mentionUsername },
                      { full_name: { [Op.like]: `${mentionUsername}%` } }
                    ] 
                  } 
                });

                if (!mentionedUser) {
                  logger.warn(`[Chat] Nie znaleziono użytkownika dla wzmianki: @${mentionUsername}`);
                  continue;
                }

                if (mentionedUser.id === req.user.id) {
                  continue; // Nie powiadamiaj samego siebie
                }

                logger.info(`[Chat] Wykryto oznaczenie @${mentionUsername} -> znaleziono @${mentionedUser.username} (ID: ${mentionedUser.id})`);

                await sendNotification(
                  mentionedUser.id,
                  'chat', // module
                  'mention', // actionType
                  'Oznaczono Cię na czacie', // subject
                  `${req.user.full_name || req.user.username} wspomniał/a o Tobie na czacie: "${trimmedMessage.length > 80 ? trimmedMessage.slice(0, 80) + '...' : trimmedMessage}"`, // text
                  `/`
                );
              } catch (mentionErr) {
                logger.error(`[Chat Mention Notification Error for @${mentionUsername}]: ` + mentionErr.message);
              }
            }
          }
        }
        
        if (targetReceiverId && targetReceiverId !== req.user.id) {
          try {
            await sendNotification(
              targetReceiverId,
              'chat', // module
              'private_message', // actionType
              'Nowa prywatna wiadomość', // subject
              `${req.user.full_name || req.user.username} napisał/a do Ciebie na czacie.`, // text
              `/`
            );
          } catch (privErr) {
            logger.error('[Chat Private Notification Error]: ' + privErr.message);
          }
        }
      } catch (bgErr) {
        logger.error('[Chat Background Notification Handler Error]: ' + bgErr.message);
      }
    })();

  } catch (error) {
    logger.error('[Chat POST Error]: ' + (error.stack || error.message));
    res.status(500).json({ message: 'Błąd wysyłania wiadomości', error: error.message });
  }
});

// Zwróć globalną liczbę nieprzeczytanych wiadomości dla kropki na topbarze
router.get('/unread-total', protect, async (req, res) => {
  try {
    const myId = req.user.id;
    const count = await ChatMessage.count({
      where: { receiver_id: myId, is_read: false }
    });
    res.json({ count });
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania liczby nieprzeczytanych wiadomości' });
  }
});

// Usuwanie własnej wiadomości
router.delete('/:id', protect, async (req, res) => {
  try {
    const message = await ChatMessage.findByPk(req.params.id);
    if (!message) {
      return res.status(404).json({ message: 'Nie znaleziono wiadomości' });
    }
    
    // Tylko autor może usunąć wiadomość
    if (message.user_id !== req.user.id) {
      return res.status(403).json({ message: 'Brak uprawnień do usunięcia tej wiadomości' });
    }
    
    // Jeśli był załącznik - można by go usunąć z dysku, ale dla uproszczenia pomijamy
    
    const deletedId = message.id;
    const receiverId = message.receiver_id;
    await message.destroy();

    try {
      const io = getIO();
      if (io) {
        if (receiverId) {
          const receiverSocketId = getUserSocketId(receiverId);
          if (receiverSocketId) io.to(receiverSocketId).emit('delete_message', { id: deletedId });
        } else {
          io.emit('delete_message', { id: deletedId });
        }
      }
    } catch (err) {
      console.error('Socket emit error:', err);
    }

    res.json({ message: 'Wiadomość usunięta pomyślnie' });
  } catch (error) {
    res.status(500).json({ message: 'Błąd usuwania wiadomości', error: error.message });
  }
});

export default router;
