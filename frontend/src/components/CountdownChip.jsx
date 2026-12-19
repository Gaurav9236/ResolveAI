import React, { useEffect, useState } from "react";
import { Clock, AlertTriangle } from "lucide-react";

function formatRemaining(ms) {
  const totalSec = Math.floor(ms / 1000);
  if (totalSec <= 0) return "EXPIRED";
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, "0")}m`;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export default function CountdownChip({ deadlineAt, evidence }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!deadlineAt) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [deadlineAt]);

  // Honest countdown: only render when a real deadline was extracted
  if (!deadlineAt) return null;

  const diffMs = new Date(deadlineAt).getTime() - nowMs;
  const expired = diffMs <= 0;
  const under15 = !expired && diffMs < 15 * 60_000;
  const label = formatRemaining(diffMs);

  const cls = expired
    ? "bg-rose-600 text-white border-rose-700"
    : under15
    ? "bg-rose-50 text-rose-800 border-rose-300 dark:bg-rose-500/20 dark:text-rose-200 dark:border-rose-500/40 animate-pulse"
    : "bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-500/30";

  const tooltip = expired
    ? `deadline passed, reviewer may still act${evidence ? ` · matched: "${evidence}"` : ""}`
    : `Evidence: "${evidence || "extracted deadline"}" · Due ${new Date(deadlineAt).toLocaleString()}`;

  return (
    <span
      title={tooltip}
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border ${cls}`}
    >
      {expired || under15 ? (
        <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
      ) : (
        <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
      )}
      {label}
    </span>
  );
}
