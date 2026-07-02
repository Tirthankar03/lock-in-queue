import { Router } from "express";
import { asyncHandler } from "../middleware/asyncHandler";
import { validateBody } from "../middleware/validate";
import {
  createEventHandler,
  createEventSchema,
  startWaitingRoomHandler,
  startWaitingRoomSchema,
} from "../controllers/admin.controller";

export const adminRoutes = Router();

adminRoutes.post(
  "/events",
  validateBody(createEventSchema),
  asyncHandler(createEventHandler)
);

adminRoutes.post(
  "/events/:id/start-waiting-room",
  validateBody(startWaitingRoomSchema),
  asyncHandler(startWaitingRoomHandler)
);
