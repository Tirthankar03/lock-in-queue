import { prisma } from "../lib/prisma";
import { AppError } from "../utils/AppError";

interface CreateEventInput {
  name: string;
  venue: string;
  description?: string;
  eventDate: string;
  ticketCount: number;
}

export async function createEvent(input: CreateEventInput) {
  return prisma.event.create({
    data: {
      name: input.name,
      venue: input.venue,
      description: input.description,
      eventDate: new Date(input.eventDate),
      ticketCount: input.ticketCount,
      ticketsRemaining: input.ticketCount,
    },
  });
}

export async function listEvents() {
  return prisma.event.findMany({ orderBy: { eventDate: "asc" } });
}

export async function getEventOrThrow(eventId: string) {
  const event = await prisma.event.findUnique({ where: { id: eventId } });
  if (!event) {
    throw new AppError("Event not found", 404);
  }
  return event;
}
