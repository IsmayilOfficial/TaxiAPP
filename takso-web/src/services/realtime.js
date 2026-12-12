import io from 'socket.io-client';

let socketInstance = null;

export function connectRealtime(token, handlers = {}) {
  if (!token) return null;

  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }

  const socket = io('/', {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 8,
  });

  if (handlers.onBookingUpdated) {
    socket.on('booking:updated', handlers.onBookingUpdated);
  }
  if (handlers.onDriverRequest) {
    socket.on('booking:request', handlers.onDriverRequest);
  }
  if (handlers.onDriverLocation) {
    socket.on('driver:location', handlers.onDriverLocation);
  }
  if (handlers.onDriverStatus) {
    socket.on('driver:status', handlers.onDriverStatus);
  }
  if (handlers.onNotification) {
    socket.on('notification:new', handlers.onNotification);
  }

  socketInstance = socket;
  return socket;
}

export function disconnectRealtime() {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}

export function joinBookingRoom(bookingId) {
  if (socketInstance && bookingId) {
    socketInstance.emit('booking:join', Number(bookingId));
  }
}

export function leaveBookingRoom(bookingId) {
  if (socketInstance && bookingId) {
    socketInstance.emit('booking:leave', Number(bookingId));
  }
}
