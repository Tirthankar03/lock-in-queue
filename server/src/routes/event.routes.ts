import { Router } from "express";
import { asyncHandler } from "../middleware/asyncHandler";
import { getEventHandler, listEventsHandler } from "../controllers/event.controller";

export const eventRoutes = Router();

eventRoutes.get("/", asyncHandler(listEventsHandler));
eventRoutes.get("/:id", asyncHandler(getEventHandler));
