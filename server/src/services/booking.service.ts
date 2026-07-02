import { prisma } from "../lib/prisma";
import { getIO, eventRoom } from "../socket/io";
import { SOCKET_EVENTS } from "../socket/events";
import { AppError } from "../utils/AppError";
import { fillOpenSlots, broadcastQueueUpdate } from "./queue.service";

export async function proceedBooking(eventId: string, sessionId: string) {
  await prisma.$transaction(async (tx) => {
    const entry = await tx.queueEntry.findUnique({
      where: { eventId_sessionId: { eventId, sessionId } },
      include: { ticketLock: true },
    });

    if (!entry) {
      throw new AppError("You have not joined the queue for this event", 404);
    }
    if (entry.status !== "ELIGIBLE" || !entry.ticketLock?.active) {
      throw new AppError("You do not have an active booking lock", 409);
    }
    if (entry.ticketLock.lockedUntil.getTime() <= Date.now()) {
      throw new AppError("Your booking window expired", 410);
    }

    await tx.queueEntry.update({
      where: { id: entry.id },
      data: { status: "BOOKED" },
    });
    await tx.ticketLock.update({
      where: { id: entry.ticketLock.id },
      data: { active: false },
    });

    const event = await tx.event.update({
      where: { id: eventId },
      data: { ticketsRemaining: { decrement: 1 } },
    });

    getIO().to(eventRoom(eventId)).emit(SOCKET_EVENTS.BOOKING_SUCCESSFUL, {
      eventId,
      queueEntryId: entry.id,
      sessionId,
    });

    if (event.ticketsRemaining <= 0) {
      await tx.event.update({
        where: { id: eventId },
        data: { status: "SOLD_OUT" },
      });
      getIO().to(eventRoom(eventId)).emit(SOCKET_EVENTS.SOLD_OUT, { eventId });
    } else {
      await fillOpenSlots(eventId, tx);
    }
  });

  await broadcastQueueUpdate(eventId);
}

export async function expireLock(lockId: string) {
  const eventId = await prisma.$transaction(async (tx) => {
    const lock = await tx.ticketLock.findUnique({
      where: { id: lockId },
      include: { queueEntry: true },
    });
    if (!lock || !lock.active) {
      return null;
    }

    await tx.queueEntry.update({
      where: { id: lock.queueEntryId },
      data: { status: "EXPIRED" },
    });
    await tx.ticketLock.update({
      where: { id: lockId },
      data: { active: false },
    });

    getIO().to(eventRoom(lock.queueEntry.eventId)).emit(SOCKET_EVENTS.LOCK_EXPIRED, {
      eventId: lock.queueEntry.eventId,
      queueEntryId: lock.queueEntryId,
      sessionId: lock.queueEntry.sessionId,
    });

    await fillOpenSlots(lock.queueEntry.eventId, tx);
    return lock.queueEntry.eventId;
  });

  if (eventId) {
    await broadcastQueueUpdate(eventId);
  }
}
