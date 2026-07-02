import { io, Socket } from "socket.io-client";

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || "http://localhost:4000";

export const socket: Socket = io(SOCKET_URL, {
  autoConnect: true,
});

export function joinEventRoom(eventId: string) {
  socket.emit("join-event", eventId);
}
