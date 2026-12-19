import React, { useState } from "react";
import { Split, ArrowRight, Loader2 } from "lucide-react";
import { api } from "../api.js";
import { UrgencyBadge, StatusBadge, QueueBadge } from "./Badges.jsx";

const PRESETS = [
  {
    id: "dup-ref",
    title: "Duplicate Payment: Ref Absent vs Present",
    factFlipped: "Presence of transaction_reference (TXN-2026-00123)",
    variantA: { label: "Without Reference", text: "I was charged twice for tuition yesterday." },
    variantB: { label: "With Reference", text: "I was charged twice for tuition yesterday. TXN-2026-00123" },
  },
  {
    id: "outage",
    title: "Portal Error: Outage OFF vs ON",
    factFlipped: "system-status.json portalOutage (false → true)",
    variantA: {
      label: "portalOutage = false",
      text: "I cannot log into the portal, the page keeps crashing with an error",
      systemStatusOverride: { portalOutage: false },
    },
    variantB: {
      label: "portalOutage = true",
      text: "I cannot log into the portal, the page keeps crashing with an error",
      systemStatusOverride: { portalOutage: true, incidentId: "INC-FLIP-1" },
    },
  },
  {
    id: "admit-card",
    title: "Admit Card: Normal vs Not Showing",
    factFlipped: "Routine how-to question vs unavailable admit card",
    variantA: { label: "Routine Download", text: "How can I download my admit card?" },
    variantB: { label: "Not Showing", text: "My admit card is not showing on the portal." },
  },
  {
    id: "negation",
    title: "Negation: Charged Twice vs NOT Charged Twice",
    factFlipped: "Negation token 'NOT' within 4-word window",
    variantA: { label: "Affirmative", text: "I was charged twice, checking my receipt." },
    variantB: { label: "Negated", text: "I was NOT charged twice, just checking my receipt." },
  },
];

export default function FlipFactView() {
  const [selectedId, setSelectedId] = useState(PRESETS[0].id);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const preset = PRESETS.find((p) => p.id === selectedId) || PRESETS[0];

  async function runCompare(p = preset) {
    setSelectedId(p.id);
    setLoading(true);
    setError("");
    try {
      const data = await api.compare(p.variantA, p.variantB);
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Split className="w-4 h-4 text-indigo-600" />
          <h2 className="text-base font-semibold">Flip a Fact — Determinism Proof</h2>
        </div>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Pick any preset to run two nearly identical tickets through the real pipeline side by side and highlight exactly which decision fields changed because of one flipped fact.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={loading}
              onClick={() => runCompare(p)}
              className={`text-left p-3 rounded-lg border transition-all ${
                selectedId === p.id && result
                  ? "border-indigo-500 bg-indigo-50/40 dark:bg-indigo-500/10"
                  : "border-zinc-200 dark:border-zinc-800 hover:border-indigo-300"
              }`}
            >
              <div className="text-xs font-semibold">{p.title}</div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">{p.factFlipped}</div>
            </button>
          ))}
        </div>
      </div>

      {loading && (
        <div className="card p-8 flex items-center justify-center gap-2 text-xs text-zinc-500">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
          Running both variants through pipeline...
        </div>
      )}

      {error && (
        <div className="text-xs text-rose-600 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 rounded-lg p-3">
          {error}
        </div>
      )}

      {result && !loading && (
        <div className="space-y-4">
          {/* Highlighted Diff Table */}
          <div className="card p-5">
            <div className="text-xs font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400 mb-3">
              Changed Fields Caused By: {preset.factFlipped}
            </div>
            {result.diffs.length === 0 ? (
              <p className="text-xs text-zinc-400">No output fields differed.</p>
            ) : (
              <div className="space-y-2">
                {result.diffs.map((d) => (
                  <div
                    key={d.field}
                    className="flex flex-wrap items-center gap-2 text-xs p-2.5 rounded-lg bg-indigo-50/50 dark:bg-indigo-500/10 border border-indigo-200/70 dark:border-indigo-500/20"
                  >
                    <span className="font-mono font-semibold min-w-[140px]">{d.field}</span>
                    <span className="font-mono px-2 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700">
                      {JSON.stringify(d.before)}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-indigo-500" />
                    <span className="font-mono font-semibold px-2 py-0.5 rounded bg-indigo-600 text-white">
                      {JSON.stringify(d.after)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Side-by-side Variant Outputs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[
              { label: preset.variantA.label, text: preset.variantA.text, rec: result.variantA },
              { label: preset.variantB.label, text: preset.variantB.text, rec: result.variantB },
            ].map((side) => (
              <div key={side.label} className="card p-5 space-y-3">
                <div className="text-xs font-semibold text-zinc-500 uppercase">{side.label}</div>
                <p className="text-xs bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg p-2.5">
                  {side.text}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <UrgencyBadge urgency={side.rec.output.urgency} />
                  <StatusBadge status={side.rec.output.actionStatus} />
                  <QueueBadge queue={side.rec.output.destinationQueue} />
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800">
                    human: {String(side.rec.output.needsHuman)}
                  </span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800">
                    conf: {side.rec.output.confidence}%
                  </span>
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
                  <strong>Missing:</strong>{" "}
                  <span className="font-mono">
                    [{side.rec.output.missingFieldIds.join(", ") || "none"}]
                  </span>
                </div>
                <div className="text-xs text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-950 rounded-lg p-2.5 border border-zinc-200/70 dark:border-zinc-800">
                  {side.rec.output.suggestedReply}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
