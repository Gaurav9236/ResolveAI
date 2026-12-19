import React from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Info,
  CheckCircle2,
  Clock,
  XCircle,
  Minus,
} from "lucide-react";

const URGENCY_META = {
  low: {
    cls: "bg-zinc-100 text-zinc-800 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-200 dark:border-zinc-700",
    Icon: CheckCircle2,
  },
  medium: {
    cls: "bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-500/30",
    Icon: Info,
  },
  high: {
    cls: "bg-orange-50 text-orange-900 border-orange-300 dark:bg-orange-500/15 dark:text-orange-200 dark:border-orange-500/30",
    Icon: AlertTriangle,
  },
  critical: {
    cls: "bg-rose-50 text-rose-900 border-rose-300 dark:bg-rose-500/15 dark:text-rose-200 dark:border-rose-500/30",
    Icon: AlertOctagon,
  },
};

const STATUS_META = {
  none: {
    cls: "bg-zinc-100 text-zinc-700 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
    Icon: Minus,
  },
  pending_approval: {
    cls: "bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-500/30",
    Icon: Clock,
  },
  approved: {
    cls: "bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-500/15 dark:text-emerald-200 dark:border-emerald-500/30",
    Icon: CheckCircle2,
  },
  rejected: {
    cls: "bg-rose-50 text-rose-900 border-rose-300 dark:bg-rose-500/15 dark:text-rose-200 dark:border-rose-500/30",
    Icon: XCircle,
  },
};

export function UrgencyBadge({ urgency }) {
  const meta = URGENCY_META[urgency] || URGENCY_META.medium;
  const Icon = meta.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border capitalize ${meta.cls}`}
    >
      <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
      {urgency}
    </span>
  );
}

export function StatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.none;
  const Icon = meta.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${meta.cls}`}
    >
      <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
      {String(status || "none").replaceAll("_", " ")}
    </span>
  );
}

export function QueueBadge({ queue }) {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-indigo-50 text-indigo-800 border border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-200 dark:border-indigo-500/30 font-mono">
      {queue}
    </span>
  );
}
