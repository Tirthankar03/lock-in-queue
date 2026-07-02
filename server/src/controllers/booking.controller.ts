import type { Request, Response } from "express";
import { z } from "zod";
import { proceedBooking } from "../services/booking.service";

export const proceedSchema = z.object({
  sessionId: z.string().min(1),
});

export async function proceedHandler(req: Request, res: Response) {
  await proceedBooking(req.params.id, req.body.sessionId);
  res.json({ success: true });
}
