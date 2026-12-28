import io from 'socket.io-client';

let socketInstance = null;
const joinedBookingRooms = new Set();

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

  socket.on('connect', () => {
    joinedBookingRooms.forEach((bookingId) => {
      socket.emit('booking:join', Number(bookingId));
    });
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
  if (handlers.onSosAlert) {
    socket.on('sos:alert', handlers.onSosAlert);
  }

  socketInstance = socket;
  if (typeof window !== 'undefined') {
    window.taxiappSocket = socket;
  }
  return socket;
}

export function disconnectRealtime() {
  joinedBookingRooms.clear();
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
  if (typeof window !== 'undefined') {
    window.taxiappSocket = null;
  }
}

export function joinBookingRoom(bookingId) {
  const id = Number(bookingId);
  if (!id) return;
  joinedBookingRooms.add(id);
  if (socketInstance && socketInstance.connected) {
    socketInstance.emit('booking:join', id);
  } else if (socketInstance) {
    socketInstance.emit('booking:join', id);
  }
}

export function leaveBookingRoom(bookingId) {
  const id = Number(bookingId);
  if (!id) return;
  joinedBookingRooms.delete(id);
  if (socketInstance) {
    socketInstance.emit('booking:leave', id);
  }
}
