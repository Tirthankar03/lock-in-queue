export const SOCKET_EVENTS = {
  JOIN_EVENT_ROOM: "join-event",
  WAITING_ROOM_STARTED: "waiting-room-started",
  COUNTDOWN_UPDATED: "countdown-updated",
  BOOKING_OPENED: "booking-opened",
  QUEUE_ASSIGNED: "queue-assigned",
  QUEUE_UPDATED: "queue-updated",
  CURRENT_SERVING_UPDATED: "current-serving-updated",
  LOCK_STARTED: "lock-started",
  LOCK_EXPIRED: "lock-expired",
  BOOKING_SUCCESSFUL: "booking-successful",
  SOLD_OUT: "sold-out",
} as const;

export interface QueueEntryDto {
  id: string;
  sessionId: string;
  queueNumber: number | null;
  status: "WAITING" | "ELIGIBLE" | "BOOKED" | "EXPIRED" | "SKIPPED";
  lockedUntil: string | null;
}

export interface QueueUpdatedPayload {
  eventId: string;
  ticketsRemaining: number;
  currentServingNumber: number;
  entries: QueueEntryDto[];
}
