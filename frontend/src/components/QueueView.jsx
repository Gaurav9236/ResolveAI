import React, { useState } from "react";
import { CheckCircle2, XCircle, Filter, UserCheck } from "lucide-react";
import { UrgencyBadge, ActionStatusBadge } from "./Badges.jsx";

export default function QueueView({ tickets, config, onDecision }) {
  const [queueFilter, setQueueFilter] = useState("all");
  const [onlyHuman, setOnlyHuman] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [noteById, setNoteById] = useState({});

  const queues = config?.enums?.queues || [];

  const filtered = tickets.filter((t) => {
    if (queueFilter !== "all" && t.output.destinationQueue !== queueFilter) return false;
    if (onlyHuman && !t.output.needsHuman) return false;
    return true;
  });

  async function handleAction(ticketId, status) {
    setBusyId(ticketId);
    try {
      await onDecision(ticketId, status, noteById[ticketId] || "");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700">
          <Filter className="w-4 h-4 text-slate-400" />
          Filter:
        </div>
        <select
          value={queueFilter}
          onChange={(e) => setQueueFilter(e.target.value)}
          className="rounded-lg border border-slate-300 text-sm px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="all">All Canonical Queues ({tickets.length})</option>
          {queues.map((q) => (
            <option key={q} value={q}>
              {q} ({tickets.filter((t) => t.output.destinationQueue === q).length})
            </option>
          ))}
        </select>

        <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer ml-2">
          <input
            type="checkbox"
            checked={onlyHuman}
            onChange={(e) => setOnlyHuman(e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          Needs Human Review Only
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-400">
          No tickets match the selected filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((record) => {
            const { output, audit } = record;
            const canDecide = output.actionStatus === "pending_approval";

            return (
              <div
                key={output.ticketId}
                className="bg-white rounded-xl border border-slate-200 shadow-sm p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-900">
                        {output.ticketId}
                      </span>
                      <UrgencyBadge urgency={output.urgency} />
                      <ActionStatusBadge status={output.actionStatus} />
                      <span className="text-xs font-medium px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                        {output.destinationQueue}
                      </span>
                      {output.sources.map((src) => (
                        <span
                          key={src}
                          className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700"
                        >
                          {src}
                        </span>
                      ))}
                    </div>
                    <p className="text-sm text-slate-600 mt-2">{audit?.sanitizedText}</p>
                  </div>

                  {output.needsHuman && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-1">
                      <UserCheck className="w-3.5 h-3.5" />
                      Human Review
                    </span>
                  )}
                </div>

                {output.escalationReason && (
                  <div className="mt-3 text-xs text-amber-900 bg-amber-50/70 border border-amber-200 rounded-lg px-3 py-2">
                    <span className="font-semibold">Reason:</span> {output.escalationReason}
                  </div>
                )}

                <div className="mt-3 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <span className="font-semibold text-slate-500 uppercase mr-1">Suggested Reply:</span>
                  {output.suggestedReply}
                </div>

                {canDecide && (
                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      placeholder="Optional reviewer note..."
                      value={noteById[output.ticketId] || ""}
                      onChange={(e) =>
                        setNoteById((prev) => ({ ...prev, [output.ticketId]: e.target.value }))
                      }
                      className="flex-1 min-w-[180px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="button"
                      disabled={busyId === output.ticketId}
                      onClick={() => handleAction(output.ticketId, "approved")}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-medium px-3 py-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === output.ticketId}
                      onClick={() => handleAction(output.ticketId, "rejected")}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-medium px-3 py-1.5"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                )}

                {audit?.reviewerNote && (
                  <div className="mt-2 text-xs text-slate-500">
                    Reviewer note: <span className="text-slate-700">{audit.reviewerNote}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
