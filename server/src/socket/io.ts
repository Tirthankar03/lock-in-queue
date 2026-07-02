import type { Server as HttpServer } from "http";
import { Server as SocketIOServer } from "socket.io";
import { env } from "../config/env";
import { SOCKET_EVENTS } from "./events";

let io: SocketIOServer | null = null;

export function initSocket(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.clientOrigin,
    },
  });

  io.on("connection", (socket) => {
    socket.on(SOCKET_EVENTS.JOIN_EVENT_ROOM, (eventId: string) => {
      if (typeof eventId === "string" && eventId) {
        socket.join(eventRoom(eventId));
      }
    });
  });

  return io;
}

export function getIO(): SocketIOServer {
  if (!io) {
    throw new Error("Socket.IO has not been initialized yet");
  }
  return io;
}

export function eventRoom(eventId: string): string {
  return `event:${eventId}`;
}
