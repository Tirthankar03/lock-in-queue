interface QueueStatsProps {
  queueNumber: number | null;
  currentServingNumber: number;
  peopleAhead: number | null;
  ticketsRemaining: number;
  statusLabel: string;
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md bg-slate-900 p-4 text-center">
      <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-white">{value}</p>
    </div>
  );
}

export default function QueueStats({
  queueNumber,
  currentServingNumber,
  peopleAhead,
  ticketsRemaining,
  statusLabel,
}: QueueStatsProps) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Stat label="Queue Number" value={queueNumber ?? "-"} />
      <Stat label="Current Serving" value={currentServingNumber} />
      <Stat label="People Ahead" value={peopleAhead ?? "-"} />
      <Stat label="Tickets Remaining" value={ticketsRemaining} />
      <div className="col-span-2 rounded-md bg-slate-900 p-4 text-center sm:col-span-4">
        <p className="text-xs uppercase tracking-wide text-slate-500">Queue Status</p>
        <p className="mt-1 text-lg font-medium text-white">{statusLabel}</p>
      </div>
    </div>
  );
}
