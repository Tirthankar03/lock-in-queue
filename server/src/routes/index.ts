import { Router } from "express";
import { adminRoutes } from "./admin.routes";
import { eventRoutes } from "./event.routes";
import { queueRoutes } from "./queue.routes";
import { bookingRoutes } from "./booking.routes";

export const routes = Router();

routes.use("/admin", adminRoutes);
routes.use("/events", eventRoutes);
routes.use("/events", queueRoutes);
routes.use("/events", bookingRoutes);
