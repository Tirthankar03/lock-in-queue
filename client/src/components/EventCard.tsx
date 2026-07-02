import { Link } from "react-router-dom";
import type { EventDto } from "../types";
import { formatDate } from "../lib/format";
import StatusBadge from "./StatusBadge";

export default function EventCard({ event }: { event: EventDto }) {
  return (
    <Link
      to={`/event/${event.id}`}
      className="block rounded-lg border border-slate-800 bg-slate-900 p-5 transition hover:border-slate-600"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-lg font-semibold text-white">{event.name}</h3>
        <StatusBadge status={event.status} />
      </div>
      <p className="mt-2 text-sm text-slate-400">{event.venue}</p>
      <p className="mt-1 text-sm text-slate-500">{formatDate(event.eventDate)}</p>
    </Link>
  );
}
