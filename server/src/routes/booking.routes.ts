import { Router } from "express";
import { asyncHandler } from "../middleware/asyncHandler";
import { validateBody } from "../middleware/validate";
import { proceedHandler, proceedSchema } from "../controllers/booking.controller";

export const bookingRoutes = Router();

bookingRoutes.post(
  "/:id/booking/proceed",
  validateBody(proceedSchema),
  asyncHandler(proceedHandler)
);
