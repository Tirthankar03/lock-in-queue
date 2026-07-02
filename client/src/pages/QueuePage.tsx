import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../lib/api";
import { joinEventRoom, socket } from "../lib/socket";
import { getOrCreateSessionId } from "../lib/session";
import type { QueueEntryDto, QueueUpdatedPayload } from "../types";
import QueueStats from "../components/QueueStats";
import Countdown from "../components/Countdown";

const STATUS_LABELS: Record<QueueEntryDto["status"], string> = {
  WAITING: "Waiting in queue",
  ELIGIBLE: "Your turn — claim your ticket",
  BOOKED: "Booking successful",
  EXPIRED: "Booking window expired",
  SKIPPED: "Skipped",
};

export default function QueuePage() {
  const { id } = useParams<{ id: string }>();
  const sessionId = useMemo(getOrCreateSessionId, []);

  const [myEntry, setMyEntry] = useState<QueueEntryDto | null>(null);
  const [ticketsRemaining, setTicketsRemaining] = useState<number>(0);
  const [currentServingNumber, setCurrentServingNumber] = useState<number>(0);
  const [soldOut, setSoldOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proceeding, setProceeding] = useState(false);
  const [proceedError, setProceedError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    api
      .joinQueue(id, sessionId)
      .then((res) => {
        setMyEntry(res.entry);
        setTicketsRemaining(res.ticketsRemaining);
        setCurrentServingNumber(res.currentServingNumber);
        setSoldOut(res.eventStatus === "SOLD_OUT");
      })
      .catch((err) => setError(err.message));
  }, [id, sessionId]);

  useEffect(() => {
    if (!id) return;

    joinEventRoom(id);
    socket.on("connect", () => joinEventRoom(id));

    const onQueueUpdated = (payload: QueueUpdatedPayload) => {
      if (payload.eventId !== id) return;
      setTicketsRemaining(payload.ticketsRemaining);
      setCurrentServingNumber(payload.currentServingNumber);
      const mine = payload.entries.find((e) => e.sessionId === sessionId);
      if (mine) setMyEntry(mine);
    };

    const onSoldOut = (payload: { eventId: string }) => {
      if (payload.eventId !== id) return;
      setSoldOut(true);
    };

    socket.on("queue-updated", onQueueUpdated);
    socket.on("sold-out", onSoldOut);

    return () => {
      socket.off("queue-updated", onQueueUpdated);
      socket.off("sold-out", onSoldOut);
    };
  }, [id, sessionId]);

  async function handleProceed() {
    if (!id) return;
    setProceeding(true);
    setProceedError(null);
    try {
      await api.proceedBooking(id, sessionId);
    } catch (err) {
      setProceedError((err as Error).message);
    } finally {
      setProceeding(false);
    }
  }

  if (error) return <p className="p-8 text-red-400">{error}</p>;
  if (!myEntry) return <p className="p-8 text-slate-400">Joining queue...</p>;

  const peopleAhead =
    myEntry.queueNumber != null
      ? Math.max(0, myEntry.queueNumber - currentServingNumber)
      : null;

  const statusLabel =
    soldOut && myEntry.status === "WAITING" ? "Sold Out" : STATUS_LABELS[myEntry.status];

  return (
    <div className="mx-auto max-w-2xl p-8">
      <h1 className="mb-6 text-2xl font-bold text-white">Booking Queue</h1>

      <QueueStats
        queueNumber={myEntry.queueNumber}
        currentServingNumber={currentServingNumber}
        peopleAhead={peopleAhead}
        ticketsRemaining={ticketsRemaining}
        statusLabel={statusLabel}
      />

      <div className="mt-8 flex flex-col items-center gap-4">
        {myEntry.status === "ELIGIBLE" && myEntry.lockedUntil && (
          <>
            <Countdown targetIso={myEntry.lockedUntil} label="Time Remaining" />
            <button
              onClick={handleProceed}
              disabled={proceeding}
              className="rounded-md bg-emerald-500 px-8 py-3 text-lg font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {proceeding ? "Processing..." : "Proceed"}
            </button>
            {proceedError && <p className="text-sm text-red-400">{proceedError}</p>}
          </>
        )}

        {myEntry.status === "BOOKED" && (
          <p className="text-xl font-semibold text-emerald-400">
            Booking Successful! Your ticket is confirmed.
          </p>
        )}

        {myEntry.status === "EXPIRED" && (
          <p className="text-xl font-semibold text-red-400">
            Your booking window expired.
          </p>
        )}

        {myEntry.status === "WAITING" && soldOut && (
          <p className="text-xl font-semibold text-red-400">Sold Out</p>
        )}

        {myEntry.status === "WAITING" && !soldOut && myEntry.queueNumber == null && (
          <p className="text-slate-400">Assigning your queue position...</p>
        )}
      </div>
    </div>
  );
}
