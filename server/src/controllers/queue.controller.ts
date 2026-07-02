import type { Request, Response } from "express";
import { z } from "zod";
import { joinQueue } from "../services/queue.service";
import { getEventOrThrow } from "../services/event.service";

export const joinQueueSchema = z.object({
  sessionId: z.string().min(1),
});

export async function joinQueueHandler(req: Request, res: Response) {
  const eventId = req.params.id;
  const entry = await joinQueue(eventId, req.body.sessionId);
  const event = await getEventOrThrow(eventId);

  res.json({
    entry: {
      id: entry?.id,
      sessionId: entry?.sessionId,
      queueNumber: entry?.queueNumber,
      status: entry?.status,
      lockedUntil:
        entry?.ticketLock && entry.ticketLock.active
          ? entry.ticketLock.lockedUntil
          : null,
    },
    ticketsRemaining: event.ticketsRemaining,
    currentServingNumber: event.currentServingNumber,
    eventStatus: event.status,
  });
}
