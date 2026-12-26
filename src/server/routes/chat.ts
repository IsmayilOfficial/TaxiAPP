import express from 'express';
import { eq, asc } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { bookings, chatMessages, users } from '../../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { getIO } from '../services/realtime.ts';

const router = express.Router();

router.get('/bookings/:id/chat', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bookingId = Number(req.params['id']);
    const user = req.currentUser!;
    if (!bookingId) {
      res.status(400).json({ error: 'Valid booking ID is required' });
      return;
    }

    const bRows = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
    const booking = bRows[0];
    if (!booking) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }

    const authorized =
      booking.customerId === user.id ||
      booking.driverId === user.id ||
      user.role === 'admin' ||
      user.role === 'operator';
    if (!authorized) {
      res.status(403).json({ error: 'Unauthorized to view chat' });
      return;
    }

    const messages = await db
      .select({
        id: chatMessages.id,
        bookingId: chatMessages.bookingId,
        senderId: chatMessages.senderId,
        message: chatMessages.message,
        isRead: chatMessages.isRead,
        createdAt: chatMessages.createdAt,
        senderName: users.fullName,
        senderRole: users.role,
      })
      .from(chatMessages)
      .innerJoin(users, eq(chatMessages.senderId, users.id))
      .where(eq(chatMessages.bookingId, bookingId))
      .orderBy(asc(chatMessages.createdAt));

    res.json({ data: messages });
  } catch (err) {
    console.error('Fetch chat error:', err);
    res.status(500).json({ error: 'Unable to fetch chat messages' });
  }
});

router.post('/bookings/:id/chat', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bookingId = Number(req.params['id']);
    const user = req.currentUser!;
    const messageText = String(req.body && req.body.message || '').trim();

    if (!bookingId || !messageText) {
      res.status(400).json({ error: 'Booking ID and message text are required' });
      return;
    }

    const bRows = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
    const booking = bRows[0];
    if (!booking) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }

    const authorized =
      booking.customerId === user.id ||
      booking.driverId === user.id ||
      user.role === 'admin' ||
      user.role === 'operator';
    if (!authorized) {
      res.status(403).json({ error: 'Unauthorized to send chat' });
      return;
    }

    const [saved] = await db
      .insert(chatMessages)
      .values({
        bookingId,
        senderId: user.id,
        message: messageText,
      })
      .returning();

    const payload = {
      id: saved.id,
      bookingId,
      senderId: user.id,
      senderName: user.fullName,
      senderRole: user.role,
      message: messageText,
      createdAt: saved.createdAt,
    };

    const io = getIO();
    if (io) {
      io.to(`booking:${bookingId}`).emit('chat:message', payload);
    }

    res.status(201).json({ data: payload });
  } catch (err) {
    console.error('Send chat error:', err);
    res.status(500).json({ error: 'Unable to send message' });
  }
});

export default router;
