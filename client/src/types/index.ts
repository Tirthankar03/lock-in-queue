export type EventStatus =
  | "UPCOMING"
  | "WAITING_ROOM"
  | "BOOKING_OPEN"
  | "SOLD_OUT"
  | "COMPLETED";

export type QueueStatus =
  | "WAITING"
  | "ELIGIBLE"
  | "BOOKED"
  | "EXPIRED"
  | "SKIPPED";

export interface EventDto {
  id: string;
  name: string;
  venue: string;
  description: string | null;
  eventDate: string;
  ticketCount: number;
  ticketsRemaining: number;
  status: EventStatus;
  waitingRoomSeconds: number | null;
  waitingRoomEndsAt: string | null;
  admissionWindowSeconds: number;
  admissionWindowEndsAt: string | null;
  lockDurationSeconds: number | null;
  currentServingNumber: number;
  createdAt: string;
}

export interface QueueEntryDto {
  id: string;
  sessionId: string;
  queueNumber: number | null;
  status: QueueStatus;
  lockedUntil: string | null;
}

export interface QueueUpdatedPayload {
  eventId: string;
  ticketsRemaining: number;
  currentServingNumber: number;
  entries: QueueEntryDto[];
}

export interface JoinQueueResponse {
  entry: QueueEntryDto;
  ticketsRemaining: number;
  currentServingNumber: number;
  eventStatus: EventStatus;
}
