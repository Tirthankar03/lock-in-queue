import type { EventStatus } from "../types";

const STATUS_META: Record<EventStatus, { label: string; className: string }> = {
  UPCOMING: { label: "Upcoming", className: "bg-slate-700 text-slate-200" },
  WAITING_ROOM: { label: "Waiting Room Open", className: "bg-amber-500/20 text-amber-300" },
  BOOKING_OPEN: { label: "Booking Live", className: "bg-emerald-500/20 text-emerald-300" },
  SOLD_OUT: { label: "Sold Out", className: "bg-red-500/20 text-red-300" },
  COMPLETED: { label: "Completed", className: "bg-slate-700 text-slate-400" },
};

export default function StatusBadge({ status }: { status: EventStatus }) {
  const meta = STATUS_META[status];
  return (
    <span className={`inline-block rounded-full px-3 py-1 text-xs font-medium ${meta.className}`}>
      {meta.label}
    </span>
  );
}
