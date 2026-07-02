import { Router } from "express";
import { asyncHandler } from "../middleware/asyncHandler";
import { validateBody } from "../middleware/validate";
import { joinQueueHandler, joinQueueSchema } from "../controllers/queue.controller";

export const queueRoutes = Router();

queueRoutes.post(
  "/:id/queue/join",
  validateBody(joinQueueSchema),
  asyncHandler(joinQueueHandler)
);
