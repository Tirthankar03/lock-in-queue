import { prisma } from "../lib/prisma";
import { getIO, eventRoom } from "../socket/io";
import { SOCKET_EVENTS } from "../socket/events";
import { openBooking } from "./waitingRoom.service";
import { closeAdmissionWindow } from "./queue.service";
import { expireLock } from "./booking.service";

const TICK_MS = 1000;

async function tickWaitingRooms() {
  const events = await prisma.event.findMany({
    where: { status: "WAITING_ROOM" },
  });

  for (const event of events) {
    if (!event.waitingRoomEndsAt) continue;
    const remainingMs = event.waitingRoomEndsAt.getTime() - Date.now();

    if (remainingMs <= 0) {
      await openBooking(event.id);
    } else {
      getIO().to(eventRoom(event.id)).emit(SOCKET_EVENTS.COUNTDOWN_UPDATED, {
        eventId: event.id,
        remainingSeconds: Math.ceil(remainingMs / 1000),
      });
    }
  }
}

async function tickAdmissionWindows() {
  const events = await prisma.event.findMany({
    where: {
      status: "BOOKING_OPEN",
      admissionProcessed: false,
      admissionWindowEndsAt: { lte: new Date() },
    },
  });

  for (const event of events) {
    await closeAdmissionWindow(event.id);
  }
}

async function tickLockExpiry() {
  const expiredLocks = await prisma.ticketLock.findMany({
    where: { active: true, lockedUntil: { lte: new Date() } },
  });

  for (const lock of expiredLocks) {
    await expireLock(lock.id);
  }
}

export function startScheduler() {
  setInterval(async () => {
    try {
      await tickWaitingRooms();
      await tickAdmissionWindows();
      await tickLockExpiry();
    } catch (err) {
      console.error("Scheduler tick failed:", err);
    }
  }, TICK_MS);
}
