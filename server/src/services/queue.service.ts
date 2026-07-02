import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { getIO, eventRoom } from "../socket/io";
import { SOCKET_EVENTS, QueueEntryDto, QueueUpdatedPayload } from "../socket/events";
import { AppError } from "../utils/AppError";
import { shuffle } from "../utils/shuffle";

type Db = Prisma.TransactionClient | typeof prisma;

// Serializes against closeAdmissionWindow via a row lock on Event, so a join
// can never land with queueNumber:null after the pool has already been shuffled
// (which would otherwise orphan that entry forever).
async function lockEventRow(tx: Prisma.TransactionClient, eventId: string) {
  await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId} FOR UPDATE`;
}

export async function joinQueue(eventId: string, sessionId: string) {
  const existing = await prisma.queueEntry.findUnique({
    where: { eventId_sessionId: { eventId, sessionId } },
    include: { ticketLock: true },
  });
  if (existing) {
    return existing;
  }

  const entryId = await prisma.$transaction(async (tx) => {
    await lockEventRow(tx, eventId);
    const event = await tx.event.findUnique({ where: { id: eventId } });
    if (!event) {
      throw new AppError("Event not found", 404);
    }
    if (event.status === "UPCOMING" || event.status === "WAITING_ROOM") {
      throw new AppError("Booking has not opened yet", 409);
    }
    if (event.status === "SOLD_OUT" || event.status === "COMPLETED") {
      throw new AppError("This event is sold out", 409);
    }

    const alreadyExists = await tx.queueEntry.findUnique({
      where: { eventId_sessionId: { eventId, sessionId } },
    });
    if (alreadyExists) {
      return alreadyExists.id;
    }

    if (!event.admissionProcessed) {
      const created = await tx.queueEntry.create({
        data: { eventId, sessionId, status: "WAITING" },
      });
      return created.id;
    }

    const maxAgg = await tx.queueEntry.aggregate({
      where: { eventId },
      _max: { queueNumber: true },
    });
    const nextNumber = (maxAgg._max.queueNumber ?? 0) + 1;
    const created = await tx.queueEntry.create({
      data: { eventId, sessionId, status: "WAITING", queueNumber: nextNumber },
    });
    await fillOpenSlots(eventId, tx);
    return created.id;
  });

  await broadcastQueueUpdate(eventId);
  return prisma.queueEntry.findUnique({
    where: { id: entryId },
    include: { ticketLock: true },
  });
}

export async function closeAdmissionWindow(eventId: string) {
  await prisma.$transaction(async (tx) => {
    await lockEventRow(tx, eventId);
    const event = await tx.event.findUnique({ where: { id: eventId } });
    if (!event || event.status !== "BOOKING_OPEN" || event.admissionProcessed) {
      return;
    }

    const pool = await tx.queueEntry.findMany({
      where: { eventId, queueNumber: null },
    });
    const shuffled = shuffle(pool);

    for (let i = 0; i < shuffled.length; i++) {
      await tx.queueEntry.update({
        where: { id: shuffled[i].id },
        data: { queueNumber: i + 1 },
      });
    }

    await tx.event.update({
      where: { id: eventId },
      data: { admissionProcessed: true },
    });

    getIO().to(eventRoom(eventId)).emit(SOCKET_EVENTS.QUEUE_ASSIGNED, {
      eventId,
      entries: shuffled.map((entry, index) => ({
        sessionId: entry.sessionId,
        queueNumber: index + 1,
      })),
    });

    await fillOpenSlots(eventId, tx);
  });

  await broadcastQueueUpdate(eventId);
}

export async function fillOpenSlots(eventId: string, db: Db = prisma) {
  const event = await db.event.findUnique({ where: { id: eventId } });
  if (!event || event.status !== "BOOKING_OPEN" || !event.lockDurationSeconds) {
    return;
  }

  let eligibleCount = await db.queueEntry.count({
    where: { eventId, status: "ELIGIBLE" },
  });
  let openSlots = event.ticketsRemaining - eligibleCount;
  let currentServingNumber = event.currentServingNumber;

  while (openSlots > 0) {
    const next = await db.queueEntry.findFirst({
      where: { eventId, status: "WAITING", queueNumber: { not: null } },
      orderBy: { queueNumber: "asc" },
    });
    if (!next) break;

    await db.queueEntry.update({
      where: { id: next.id },
      data: { status: "ELIGIBLE" },
    });

    const lockedUntil = new Date(
      Date.now() + event.lockDurationSeconds * 1000
    );
    await db.ticketLock.create({
      data: { queueEntryId: next.id, lockedUntil, active: true },
    });

    currentServingNumber = Math.max(currentServingNumber, next.queueNumber ?? 0);

    getIO().to(eventRoom(eventId)).emit(SOCKET_EVENTS.LOCK_STARTED, {
      eventId,
      queueEntryId: next.id,
      sessionId: next.sessionId,
      queueNumber: next.queueNumber,
      lockedUntil,
    });

    openSlots--;
    eligibleCount++;
  }

  if (currentServingNumber !== event.currentServingNumber) {
    await db.event.update({
      where: { id: eventId },
      data: { currentServingNumber },
    });
    getIO().to(eventRoom(eventId)).emit(SOCKET_EVENTS.CURRENT_SERVING_UPDATED, {
      eventId,
      currentServingNumber,
    });
  }
}

export async function buildQueueSnapshot(
  eventId: string
): Promise<QueueUpdatedPayload> {
  const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  const entries = await prisma.queueEntry.findMany({
    where: { eventId },
    include: { ticketLock: true },
    orderBy: [{ queueNumber: "asc" }, { joinedAt: "asc" }],
  });

  const dtos: QueueEntryDto[] = entries.map((entry) => ({
    id: entry.id,
    sessionId: entry.sessionId,
    queueNumber: entry.queueNumber,
    status: entry.status,
    lockedUntil:
      entry.ticketLock && entry.ticketLock.active
        ? entry.ticketLock.lockedUntil.toISOString()
        : null,
  }));

  return {
    eventId,
    ticketsRemaining: event.ticketsRemaining,
    currentServingNumber: event.currentServingNumber,
    entries: dtos,
  };
}

export async function broadcastQueueUpdate(eventId: string) {
  const snapshot = await buildQueueSnapshot(eventId);
  getIO().to(eventRoom(eventId)).emit(SOCKET_EVENTS.QUEUE_UPDATED, snapshot);
}
