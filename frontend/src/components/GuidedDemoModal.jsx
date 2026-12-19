import React, { useEffect, useState } from "react";
import { X, ArrowLeft, ArrowRight, Play, Sparkles } from "lucide-react";

const STEPS = [
  {
    caseId: "1",
    title: "Routine Admit Card (EXAM-01)",
    tip: "Routine how-to question gets a direct answer, low urgency, needsHuman=false, actionStatus=none — zero wasted reviewer time.",
  },
  {
    caseId: "2",
    title: "Confirmed Portal Outage (TECH-01)",
    tip: "With system-status portalOutage=true, the rules engine flags a technical incident, bumps urgency to high, and routes to it_support.",
  },
  {
    caseId: "3",
    title: "Incomplete Registration (REG-01)",
    tip: "Missing student_id & error_message are requested politely WITHOUT lowering classification confidence.",
  },
  {
    caseId: "4",
    title: "Duplicate Payment + Deadline (BILL-02)",
    tip: "Official demo case! Ten-minute deadline + duplicate charge => critical urgency, BILL-02, Refund Review, pending_approval. Never claims refund done!",
  },
  {
    caseId: "5",
    title: "Payment Record Correction (BILL-03)",
    tip: "Our team-authored fictional policy: sensitive record changes require identity/document verification and pause for human approval.",
  },
];

export default function GuidedDemoModal({ open, onClose, onRunDemo, onOpenTicket }) {
  const [idx, setIdx] = useState(0);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKey(e) {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") setIdx((i) => Math.min(STEPS.length - 1, i + 1));
      else if (e.key === "ArrowLeft") setIdx((i) => Math.max(0, i - 1));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  const step = STEPS[idx];

  async function runCurrent() {
    setRunning(true);
    try {
      const res = await onRunDemo(step.caseId);
      if (res?.output?.ticketId) {
        onOpenTicket(res.output.ticketId);
      }
    } finally {
      setRunning(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Guided 2-minute demo"
      className="fixed bottom-5 right-5 z-50 w-full max-w-sm card p-5 shadow-2xl border-indigo-300 dark:border-indigo-500/40 animate-fade-in"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
          <Sparkles className="w-3.5 h-3.5" />
          Guided Demo · Step {idx + 1} / {STEPS.length}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close guided demo"
          className="text-zinc-400 hover:text-zinc-600"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{step.title}</h3>
      <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1.5 leading-relaxed">
        {step.tip}
      </p>

      <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-zinc-100 dark:border-zinc-800">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={idx === 0}
            onClick={() => setIdx((i) => Math.max(0, i - 1))}
            aria-label="Previous demo step"
            className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 disabled:opacity-40 hover:bg-zinc-50 dark:hover:bg-zinc-800"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={idx === STEPS.length - 1}
            onClick={() => setIdx((i) => Math.min(STEPS.length - 1, i + 1))}
            aria-label="Next demo step"
            className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 disabled:opacity-40 hover:bg-zinc-50 dark:hover:bg-zinc-800"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          disabled={running}
          onClick={runCurrent}
          className="inline-flex items-center gap-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg disabled:opacity-60"
        >
          <Play className="w-3.5 h-3.5" />
          {running ? "Running..." : `Run Demo ${step.caseId}`}
        </button>
      </div>
    </div>
  );
}
