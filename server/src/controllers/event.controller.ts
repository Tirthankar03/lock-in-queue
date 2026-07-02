import type { Request, Response } from "express";
import { getEventOrThrow, listEvents } from "../services/event.service";

export async function listEventsHandler(_req: Request, res: Response) {
  const events = await listEvents();
  res.json(events);
}

export async function getEventHandler(req: Request, res: Response) {
  const event = await getEventOrThrow(req.params.id);
  res.json(event);
}
