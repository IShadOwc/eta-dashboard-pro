import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import AppNotification from '../models/AppNotification.js';
import logger from './logger.js';
import fs from 'fs';
import ChatReceipt from '../models/ChatReceipt.js';
import { getJwtSecret, buildCorsOptions, parseCookies } from './security.js';

const JWT_SECRET = getJwtSecret();
let io;
const userSockets = new Map(); // Map user_id to socket_id

export const initSocket = (server) => {
  const corsOpts = buildCorsOptions();
  io = new Server(server, {
    cors: {
      origin: corsOpts.origin,
      credentials: true,
      methods: ['GET', 'POST']
    }
  });

  // Authentication middleware
  io.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.request);
      const token = socket.handshake.auth?.token || cookies.eta_token || cookies.eta_rcp_token;
      if (!token) {
        fs.appendFileSync('socket_debug.log', `[${new Date().toISOString()}] AUTH FAILED: No token provided\n`);
        return next(new Error('Authentication error'));
      }
      
      const decoded = jwt.verify(token, JWT_SECRET);
      if (decoded.purpose === '2fa_challenge') {
        return next(new Error('2FA verification required'));
      }
      const user = await User.findByPk(decoded.id, { attributes: ['id', 'username', 'token_version'] });
      if (!user) {
        return next(new Error('Authentication error: user not found'));
      }
      if (decoded.tv !== undefined && user.token_version !== undefined && Number(decoded.tv) !== Number(user.token_version)) {
        return next(new Error('Authentication error: token revoked'));
      }
      socket.user = decoded;
      next();
    } catch (error) {
      fs.appendFileSync('socket_debug.log', `[${new Date().toISOString()}] AUTH FAILED: Invalid token ${error.message}\n`);
      next(new Error('Authentication error'));
    }
  });

  io.on('connection', async (socket) => {
    logger.info(`User connected to socket: ${socket.user.id} (${socket.id})`);
    fs.appendFileSync('socket_debug.log', `[${new Date().toISOString()}] CONNECT userId=${socket.user.id} socketId=${socket.id}\n`);
    userSockets.set(socket.user.id.toString(), socket.id);
    
    // Broadcast user online status
    io.emit('user_status', { userId: socket.user.id, status: 'online' });

    socket.on('typing', ({ receiverId, isTyping }) => {
      fs.appendFileSync('socket_debug.log', `[${new Date().toISOString()}] TYPING senderId=${socket.user.id} receiverId=${receiverId} isTyping=${isTyping}\n`);
      if (receiverId) {
        // Private chat typing
        const receiverSocketId = userSockets.get(receiverId.toString());
        if (receiverSocketId) {
          io.to(receiverSocketId).emit('typing', { senderId: socket.user.id, isTyping, chatType: 'private' });
          fs.appendFileSync('socket_debug.log', `  -> emitted to ${receiverSocketId}\n`);
        } else {
          fs.appendFileSync('socket_debug.log', `  -> receiver socket not found!\n`);
        }
      } else {
        // Team chat typing
        socket.broadcast.emit('typing', { senderId: socket.user.id, isTyping, chatType: 'team' });
      }
    });

    socket.on('mark_read', async ({ chatType, chatWith, messageId }) => {
      try {
        let receipt = await ChatReceipt.findOne({
          where: { user_id: socket.user.id, chat_type: chatType, chat_with: chatWith }
        });
        
        if (receipt) {
          if (messageId > receipt.last_read_message_id) {
            receipt.last_read_message_id = messageId;
            await receipt.save();
          }
        } else {
          receipt = await ChatReceipt.create({
            user_id: socket.user.id,
            chat_type: chatType,
            chat_with: chatWith,
            last_read_message_id: messageId
          });
        }
        
        io.emit('receipt_update', { 
          userId: socket.user.id, 
          chatType, 
          chatWith, 
          lastReadMessageId: receipt.last_read_message_id 
        });

        // Oznacz powiadomienia na dzwoneczku jako odczytane
        await AppNotification.update(
          { is_read: true },
          { where: { user_id: socket.user.id, module_type: 'chat', is_read: false } }
        );

        socket.emit('read_chat_notifications');
      } catch (err) {
        console.error('Failed to mark read', err);
      }
    });

    socket.on('disconnect', () => {
      logger.info(`User disconnected from socket: ${socket.user.id} (${socket.id})`);
      fs.appendFileSync('socket_debug.log', `[${new Date().toISOString()}] DISCONNECT userId=${socket.user.id} socketId=${socket.id}\n`);
      userSockets.delete(socket.user.id.toString());
      io.emit('user_status', { userId: socket.user.id, status: 'offline' });
    });
  });

  return io;
};

export const getIO = () => {
  if (!io) {
    logger.error('Socket.io not initialized');
  }
  return io;
};

export const getUserSocketId = (userId) => {
  return userSockets.get(userId.toString());
};
