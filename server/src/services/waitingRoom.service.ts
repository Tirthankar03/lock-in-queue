import { prisma } from "../lib/prisma";
import { getIO, eventRoom } from "../socket/io";
import { SOCKET_EVENTS } from "../socket/events";
import { AppError } from "../utils/AppError";
import { getEventOrThrow } from "./event.service";

interface StartWaitingRoomInput {
  waitingRoomSeconds: number;
  lockDurationSeconds: number;
  admissionWindowSeconds?: number;
}

export async function startWaitingRoom(
  eventId: string,
  input: StartWaitingRoomInput
) {
  const event = await getEventOrThrow(eventId);

  if (event.status !== "UPCOMING") {
    throw new AppError(
      `Cannot start waiting room: event status is ${event.status}, expected UPCOMING`,
      409
    );
  }

  const waitingRoomEndsAt = new Date(
    Date.now() + input.waitingRoomSeconds * 1000
  );

  const updated = await prisma.event.update({
    where: { id: eventId },
    data: {
      status: "WAITING_ROOM",
      waitingRoomSeconds: input.waitingRoomSeconds,
      waitingRoomEndsAt,
      lockDurationSeconds: input.lockDurationSeconds,
      admissionWindowSeconds: input.admissionWindowSeconds ?? 8,
    },
  });

  getIO().to(eventRoom(eventId)).emit(SOCKET_EVENTS.WAITING_ROOM_STARTED, {
    eventId,
    waitingRoomEndsAt: updated.waitingRoomEndsAt,
    waitingRoomSeconds: updated.waitingRoomSeconds,
    lockDurationSeconds: updated.lockDurationSeconds,
  });

  return updated;
}

export async function openBooking(eventId: string) {
  const admissionWindowSeconds =
    (await prisma.event.findUnique({ where: { id: eventId } }))
      ?.admissionWindowSeconds ?? 8;

  const admissionWindowEndsAt = new Date(
    Date.now() + admissionWindowSeconds * 1000
  );

  await prisma.event.update({
    where: { id: eventId },
    data: {
      status: "BOOKING_OPEN",
      admissionWindowEndsAt,
    },
  });

  getIO().to(eventRoom(eventId)).emit(SOCKET_EVENTS.BOOKING_OPENED, {
    eventId,
    admissionWindowEndsAt,
  });
}
