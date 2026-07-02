import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { joinEventRoom, socket } from "../lib/socket";
import type { EventDto, EventStatus } from "../types";
import { formatDate } from "../lib/format";
import StatusBadge from "../components/StatusBadge";
import Countdown from "../components/Countdown";

export default function EventDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [event, setEvent] = useState<EventDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    api
      .getEvent(id)
      .then(setEvent)
      .catch((err) => setError(err.message));
  }, [id]);

  useEffect(() => {
    if (!id) return;

    joinEventRoom(id);
    socket.on("connect", () => joinEventRoom(id));

    const onWaitingRoomStarted = (payload: {
      eventId: string;
      waitingRoomEndsAt: string;
    }) => {
      if (payload.eventId !== id) return;
      setEvent((prev) =>
        prev
          ? { ...prev, status: "WAITING_ROOM", waitingRoomEndsAt: payload.waitingRoomEndsAt }
          : prev
      );
    };

    const onBookingOpened = (payload: { eventId: string }) => {
      if (payload.eventId !== id) return;
      setEvent((prev) => (prev ? { ...prev, status: "BOOKING_OPEN" as EventStatus } : prev));
    };

    const onSoldOut = (payload: { eventId: string }) => {
      if (payload.eventId !== id) return;
      setEvent((prev) => (prev ? { ...prev, status: "SOLD_OUT" as EventStatus } : prev));
    };

    socket.on("waiting-room-started", onWaitingRoomStarted);
    socket.on("booking-opened", onBookingOpened);
    socket.on("sold-out", onSoldOut);

    return () => {
      socket.off("waiting-room-started", onWaitingRoomStarted);
      socket.off("booking-opened", onBookingOpened);
      socket.off("sold-out", onSoldOut);
    };
  }, [id]);

  if (error) return <p className="p-8 text-red-400">{error}</p>;
  if (!event) return <p className="p-8 text-slate-400">Loading...</p>;

  return (
    <div className="mx-auto max-w-2xl p-8">
      <div className="mb-6 h-40 rounded-lg bg-gradient-to-br from-slate-800 to-slate-700" />

      <div className="flex items-start justify-between gap-3">
        <h1 className="text-2xl font-bold text-white">{event.name}</h1>
        <StatusBadge status={event.status} />
      </div>
      <p className="mt-2 text-slate-400">{event.venue}</p>
      <p className="mt-1 text-sm text-slate-500">{formatDate(event.eventDate)}</p>
      {event.description && (
        <p className="mt-4 text-slate-300">{event.description}</p>
      )}

      <div className="mt-10 flex justify-center">
        {event.status === "UPCOMING" && (
          <p className="text-slate-400">Ticket sale has not started yet. Check back soon.</p>
        )}

        {event.status === "WAITING_ROOM" && (
          <Countdown targetIso={event.waitingRoomEndsAt} label="Booking Opens In" />
        )}

        {event.status === "BOOKING_OPEN" && (
          <button
            onClick={() => navigate(`/event/${event.id}/queue`)}
            className="rounded-md bg-emerald-500 px-8 py-3 text-lg font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            Book Now
          </button>
        )}

        {event.status === "SOLD_OUT" && (
          <p className="text-xl font-semibold text-red-400">Sold Out</p>
        )}

        {event.status === "COMPLETED" && (
          <p className="text-slate-400">This event has ended.</p>
        )}
      </div>
    </div>
  );
}
