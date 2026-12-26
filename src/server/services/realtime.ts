import type { Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { bookings, chatMessages } from '../../db/schema.ts';
import { verifyBearerToken, type DbUser } from '../middleware/auth.ts';
import { isAllowedOrigin } from '../utils/security.ts';

let io: SocketIOServer | null = null;

export function initRealtime(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isAllowedOrigin(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed by CORS'));
        }
      },
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token =
        (socket.handshake.auth && socket.handshake.auth.token) ||
        (socket.handshake.headers.authorization || '').replace(/^Bearer\s+/i, '');
      if (!token) {
        return next(new Error('Authentication required'));
      }
      const user = await verifyBearerToken(String(token));
      if (!user) {
        return next(new Error('Invalid token'));
      }
      socket.data.user = user;
      next();
    } catch {
      next(new Error('Unauthorized socket connection'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user as DbUser;
    socket.join(`user:${user.id}`);
    if (user.role === 'driver') {
      socket.join(`driver:${user.id}`);
    }
    if (user.role === 'admin' || user.role === 'operator') {
      socket.join('admin:ops');
    }

    socket.on('booking:join', async (bookingId: number) => {
      const id = Number(bookingId);
      if (!id) return;
      try {
        const rows = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1);
        const b = rows[0];
        if (!b) return;
        const authorized =
          b.customerId === user.id ||
          b.driverId === user.id ||
          user.role === 'admin' ||
          user.role === 'operator';
        if (authorized) {
          socket.join(`booking:${id}`);
        }
      } catch (err) {
        console.error('Socket booking:join failed:', err);
      }
    });

    socket.on('booking:leave', (bookingId: number) => {
      const id = Number(bookingId);
      if (id) socket.leave(`booking:${id}`);
    });

    socket.on('chat:send', async (data: { bookingId: number; message: string }) => {
      const bookingId = Number(data && data.bookingId);
      const text = String((data && data.message) || '').trim();
      if (!bookingId || !text) return;
      try {
        const rows = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
        const b = rows[0];
        if (!b) return;
        const authorized =
          b.customerId === user.id ||
          b.driverId === user.id ||
          user.role === 'admin' ||
          user.role === 'operator';
        if (!authorized) return;

        const [savedMsg] = await db
          .insert(chatMessages)
          .values({
            bookingId,
            senderId: user.id,
            message: text,
          })
          .returning();

        io?.to(`booking:${bookingId}`).emit('chat:message', {
          id: savedMsg.id,
          bookingId,
          senderId: user.id,
          senderName: user.fullName,
          senderRole: user.role,
          message: text,
          createdAt: savedMsg.createdAt,
        });
      } catch (err) {
        console.error('Chat send socket error:', err);
      }
    });

    socket.on('chat:typing', (data: { bookingId: number; isTyping: boolean }) => {
      const bookingId = Number(data && data.bookingId);
      if (!bookingId) return;
      io?.to(`booking:${bookingId}`).emit('chat:typing', {
        userId: user.id,
        userName: user.fullName,
        isTyping: Boolean(data.isTyping),
      });
    });
  });


  return io;
}

export function getIO(): SocketIOServer | null {
  return io;
}

export function emitBookingUpdate(booking: {
  id: number;
  customerId: number;
  driverId: number | null;
  status: string;
  [key: string]: unknown;
}): void {
  if (!io) return;
  io.to(`booking:${booking.id}`).emit('booking:updated', booking);
  io.to(`user:${booking.customerId}`).emit('booking:updated', booking);
  if (booking.driverId) {
    io.to(`user:${booking.driverId}`).emit('booking:updated', booking);
  }
  io.to('admin:ops').emit('booking:updated', booking);
}

export function emitDriverRequest(driverUserId: number, payload: unknown): void {
  if (!io) return;
  io.to(`driver:${driverUserId}`).emit('booking:request', payload);
}

export function emitDriverLocation(
  driverUserId: number,
  coords: { latitude: number; longitude: number; status?: string; heading?: number; speed?: number },
  activeBookingIds: number[] = []
): void {
  if (!io) return;
  const payload = { driverId: driverUserId, ...coords, updatedAt: new Date().toISOString() };
  io.to('admin:ops').emit('driver:location', payload);
  for (const bookingId of activeBookingIds) {
    io.to(`booking:${bookingId}`).emit('driver:location', payload);
  }
}

export function emitNotification(userId: number, notification: unknown): void {
  if (!io) return;
  io.to(`user:${userId}`).emit('notification:new', notification);
}

export function emitSosAlert(payload: {
  bookingId: number;
  alertId: number;
  userId: number;
  role: string;
  bookingCode: string;
  latitude: number;
  longitude: number;
  address?: string;
  status: string;
  triggeredAt: string;
  [key: string]: unknown;
}): void {
  if (!io) return;
  io.to(`booking:${payload.bookingId}`).emit('sos:alert', payload);
  io.to(`user:${payload.userId}`).emit('sos:alert', payload);
  io.to('admin:ops').emit('sos:alert', payload);
}
