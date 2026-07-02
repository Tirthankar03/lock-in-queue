import { useEffect, useState } from "react";
import { formatMMSS } from "../lib/format";

interface CountdownProps {
  targetIso: string | null;
  label: string;
  onElapsed?: () => void;
}

export default function Countdown({ targetIso, label, onElapsed }: CountdownProps) {
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    targetIso ? new Date(targetIso).getTime() - Date.now() : 0
  );

  useEffect(() => {
    if (!targetIso) return;
    const target = new Date(targetIso).getTime();

    const tick = () => {
      const remaining = target - Date.now();
      setRemainingMs(remaining);
      if (remaining <= 0) {
        onElapsed?.();
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [targetIso]);

  if (!targetIso) return null;

  return (
    <div className="text-center">
      <p className="text-sm uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-2 text-5xl font-bold tabular-nums text-white">
        {formatMMSS(remainingMs / 1000)}
      </p>
    </div>
  );
}
