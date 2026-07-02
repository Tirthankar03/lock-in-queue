import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { joinEventRoom, socket } from "../lib/socket";
import type { EventDto, EventStatus } from "../types";
import EventCard from "../components/EventCard";

export default function EventsPage() {
  const [events, setEvents] = useState<EventDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listEvents()
      .then(setEvents)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (events.length === 0) return;

    const rejoinAll = () => events.forEach((e) => joinEventRoom(e.id));
    rejoinAll();
    socket.on("connect", rejoinAll);

    const setStatus = (eventId: string, status: EventStatus) => {
      setEvents((prev) =>
        prev.map((e) => (e.id === eventId ? { ...e, status } : e))
      );
    };

    const onWaitingRoomStarted = (payload: { eventId: string }) =>
      setStatus(payload.eventId, "WAITING_ROOM");
    const onBookingOpened = (payload: { eventId: string }) =>
      setStatus(payload.eventId, "BOOKING_OPEN");
    const onSoldOut = (payload: { eventId: string }) =>
      setStatus(payload.eventId, "SOLD_OUT");

    socket.on("waiting-room-started", onWaitingRoomStarted);
    socket.on("booking-opened", onBookingOpened);
    socket.on("sold-out", onSoldOut);

    return () => {
      socket.off("connect", rejoinAll);
      socket.off("waiting-room-started", onWaitingRoomStarted);
      socket.off("booking-opened", onBookingOpened);
      socket.off("sold-out", onSoldOut);
    };
  }, [events.length]);

  if (loading) {
    return <p className="p-8 text-slate-400">Loading events...</p>;
  }
  if (error) {
    return <p className="p-8 text-red-400">{error}</p>;
  }

  return (
    <div className="mx-auto max-w-4xl p-8">
      <h1 className="mb-6 text-2xl font-bold text-white">Events</h1>
      {events.length === 0 ? (
        <p className="text-slate-400">No events yet.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {events.map((event) => (
            <EventCard key={event.id} event={event} />
          ))}
        </div>
      )}
    </div>
  );
}
