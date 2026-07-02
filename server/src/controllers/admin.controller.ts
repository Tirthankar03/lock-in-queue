import type { Request, Response } from "express";
import { z } from "zod";
import { createEvent } from "../services/event.service";
import { startWaitingRoom } from "../services/waitingRoom.service";

export const createEventSchema = z.object({
  name: z.string().min(1),
  venue: z.string().min(1),
  description: z.string().optional(),
  eventDate: z.string().min(1),
  ticketCount: z.number().int().positive(),
});

export const startWaitingRoomSchema = z.object({
  waitingRoomSeconds: z.number().int().positive(),
  lockDurationSeconds: z.number().int().positive(),
  admissionWindowSeconds: z.number().int().positive().optional(),
});

export async function createEventHandler(req: Request, res: Response) {
  const event = await createEvent(req.body);
  res.status(201).json(event);
}

export async function startWaitingRoomHandler(req: Request, res: Response) {
  const event = await startWaitingRoom(req.params.id, req.body);
  res.json(event);
}
