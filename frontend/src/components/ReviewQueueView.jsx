import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  XCircle,
  MessageSquare,
  ShieldAlert,
  Info,
  Clock,
  RefreshCw,
} from "lucide-react";
import { api } from "../api.js";
import { UrgencyBadge, StatusBadge, QueueBadge } from "./Badges.jsx";
import CountdownChip from "./CountdownChip.jsx";

const STAGE_LABELS = {
  validate_input: "Ticket received",
  extract: "AI analysis done",
  kb_search: "Article matched",
  rules_engine: "Routed",
  reply_generator: "Reply drafted",
  guardrail: "Guardrail checked",
  schema_validate: "Schema validated",
  info_requested: "Info requested",
  reviewer_decision: "Reviewer decision",
  status_change: "Status change",
};

export default function ReviewQueueView({ tickets, onReview, onOpenTicket }) {
  const [queueTab, setQueueTab] = useState("pending"); // pending | escalated | open
  const [within1hOnly, setWithin1hOnly] = useState(false);
  const [notes, setNotes] = useState({});
  const [errors, setErrors] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [showSimulationBanner, setShowSimulationBanner] = useState(false);
  const [lastApprovedId, setLastApprovedId] = useState(null);
  const [auditEntries, setAuditEntries] = useState([]);
  const [auditFilter, setAuditFilter] = useState("");
  const [loadingAudit, setLoadingAudit] = useState(false);

  const safeTickets = (tickets || []).filter((t) => t && t.output && t.output.ticketId);
  const pendingApprovalItems = safeTickets.filter(
    (t) => t.output.needsHuman === true && t.output.actionStatus === "pending_approval"
  );
  const escalatedItems = safeTickets.filter(
    (t) =>
      t.output.needsHuman === true &&
      !["approved", "rejected"].includes(t.output.actionStatus)
  );
  const openItems = safeTickets.filter(
    (t) => !["approved", "rejected"].includes(t.output.actionStatus)
  );

  const baseItems =
    queueTab === "pending"
      ? pendingApprovalItems
      : queueTab === "escalated"
      ? escalatedItems
      : openItems;

  // Filter "Deadline within 1h" and sort by minutesToDeadline ascending (nulls last)
  const pendingItems = baseItems
    .filter((t) => {
      if (!within1hOnly) return true;
      const m = t.output.minutesToDeadline;
      return typeof m === "number" && m <= 60;
    })
    .sort((a, b) => {
      const ma = typeof a.output.minutesToDeadline === "number" ? a.output.minutesToDeadline : Infinity;
      const mb = typeof b.output.minutesToDeadline === "number" ? b.output.minutesToDeadline : Infinity;
      return ma - mb;
    });

  async function loadAudit() {
    setLoadingAudit(true);
    try {
      const data = await api.audit(auditFilter.trim() || undefined);
      setAuditEntries(data.audit || []);
    } finally {
      setLoadingAudit(false);
    }
  }

  useEffect(() => {
    loadAudit();
  }, [tickets.length]);

  async function handleDecide(ticketId, decision) {
    const note = (notes[ticketId] || "").trim();
    if (!note) {
      setErrors((prev) => ({
        ...prev,
        [ticketId]: "A reviewer note is required before submitting a decision.",
      }));
      return;
    }

    setErrors((prev) => ({ ...prev, [ticketId]: "" }));
    setBusyId(ticketId);
    try {
      const res = await onReview(ticketId, decision, note);
      setNotes((p) => ({ ...p, [ticketId]: "" }));
      if (decision === "approve" && res?.output?.actionStatus === "approved") {
        setShowSimulationBanner(true);
        setLastApprovedId(ticketId);
      }
      await loadAudit();
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        [ticketId]: err.message || "Failed to submit reviewer decision.",
      }));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {showSimulationBanner && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 shrink-0" />
            <span>
              <strong>Simulated only. No real payment or account was modified.</strong>
              {lastApprovedId && (
                <span className="ml-1 font-mono">({lastApprovedId} → approved)</span>
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowSimulationBanner(false)}
            className="text-[11px] underline hover:opacity-80"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Pending Human Review Tickets */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Review Queue</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Switch tabs to review approval-required tickets, escalated tickets, or any open student ticket.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer select-none px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
              <input
                type="checkbox"
                checked={within1hOnly}
                onChange={(e) => setWithin1hOnly(e.target.checked)}
                className="rounded border-zinc-300 text-rose-600 focus:ring-rose-500"
              />
              Deadline within 1h
            </label>
            <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-1 text-xs">
            {[
              { id: "pending", label: `Pending Approval (${pendingApprovalItems.length})` },
              { id: "escalated", label: `Escalated (${escalatedItems.length})` },
              { id: "open", label: `All Open (${openItems.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setQueueTab(tab.id)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  queueTab === tab.id
                    ? "bg-white dark:bg-zinc-800 text-indigo-700 dark:text-indigo-300 shadow-sm"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
            </div>
          </div>
        </div>

        {pendingItems.length === 0 ? (
          <div className="card p-10 text-center text-sm text-zinc-400">
            No pending approvals right now. Run Demo 4 or Demo 5 on Overview to create a pending review item.
          </div>
        ) : (
          pendingItems.map((t) => {
            const out = t.output;
            return (
              <div key={out.ticketId} className="card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenTicket(out.ticketId)}
                      className="font-mono text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      {out.ticketId}
                    </button>
                    <UrgencyBadge urgency={out.urgency} />
                    <StatusBadge status={out.actionStatus} />
                    <QueueBadge queue={out.destinationQueue} />
                    <CountdownChip deadlineAt={out.deadlineAt} evidence={out.deadlineEvidence} />
                  </div>
                  <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                    Proposed: <span className="text-indigo-600 dark:text-indigo-400">{out.proposedAction || "Manual Review"}</span>
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">
                    Student Complaint
                  </div>
                  <p className="text-sm text-zinc-900 dark:text-zinc-100 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-3">
                    {t.audit?.sanitizedText}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800">
                    <div className="text-[10px] uppercase text-zinc-500">AI Classification</div>
                    <div className="font-semibold capitalize mt-0.5">
                      {out.category.replaceAll("_", " ")}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800">
                    <div className="text-[10px] uppercase text-zinc-500">Confidence</div>
                    <div className="flex items-center gap-2 mt-1">
                      <div className="flex-1 h-1.5 bg-zinc-200 dark:bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 rounded-full"
                          style={{ width: `${Math.min(100, Math.max(0, out.confidence))}%` }}
                        />
                      </div>
                      <span className="font-semibold tabular-nums">{out.confidence}%</span>
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800">
                    <div className="text-[10px] uppercase text-zinc-500">Sources (KB IDs)</div>
                    <div className="flex flex-wrap gap-1 mt-0.5">
                      {out.sources.length > 0 ? (
                        out.sources.map((src) => (
                          <span
                            key={src}
                            className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800"
                          >
                            {src}
                          </span>
                        ))
                      ) : (
                        <span className="text-zinc-400">None</span>
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">
                    Suggested Reply
                  </div>
                  <p className="text-xs text-zinc-700 dark:text-zinc-300 bg-indigo-50/50 dark:bg-indigo-500/10 border border-indigo-200/70 dark:border-indigo-500/20 rounded-lg p-3 leading-relaxed">
                    {out.suggestedReply}
                  </p>
                </div>

                {out.missingFieldIds.length > 0 && (
                  <div className="text-xs">
                    <span className="font-semibold text-zinc-500 uppercase text-[10px] mr-2">
                      Missing Info:
                    </span>
                    {out.missingFieldIds.map((f) => (
                      <span
                        key={f}
                        className="inline-block font-mono text-[11px] px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20 mr-1"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                )}

                {out.escalationReason && (
                  <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/20 rounded-lg px-3 py-2">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      <strong>Escalation Reason:</strong> {out.escalationReason}
                    </span>
                  </div>
                )}

                {/* Reviewer Controls — note required */}
                <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={notes[out.ticketId] || ""}
                      onChange={(e) => {
                        setNotes((p) => ({ ...p, [out.ticketId]: e.target.value }));
                        if (errors[out.ticketId]) {
                          setErrors((p) => ({ ...p, [out.ticketId]: "" }));
                        }
                      }}
                      placeholder="Reviewer note (required for Approve, Reject, or Request More Info)..."
                      className="flex-1 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="button"
                      disabled={busyId === out.ticketId}
                      onClick={() => handleDecide(out.ticketId, "approve")}
                      className="inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-lg disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === out.ticketId}
                      onClick={() => handleDecide(out.ticketId, "reject")}
                      className="inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white px-3 py-2 rounded-lg disabled:opacity-60"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={busyId === out.ticketId}
                      onClick={() => handleDecide(out.ticketId, "request_info")}
                      className="inline-flex items-center justify-center gap-1.5 text-xs font-medium border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-3 py-2 rounded-lg disabled:opacity-60"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Request More Info
                    </button>
                  </div>
                  {errors[out.ticketId] && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">
                      {errors[out.ticketId]}
                    </p>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Live Audit Log Section */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-semibold">Live Audit Log</h3>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value)}
              placeholder="Filter by Ticket ID..."
              className="text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5"
            />
            <button
              type="button"
              onClick={loadAudit}
              disabled={loadingAudit}
              className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingAudit ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {auditEntries.length === 0 ? (
          <p className="text-xs text-zinc-400 py-4 text-center">
            No audit events recorded yet. Every real pipeline stage and reviewer decision appears here.
          </p>
        ) : (
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="sticky top-0 bg-zinc-50 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                <tr>
                  <th className="py-2 pr-3 font-medium">Timestamp</th>
                  <th className="py-2 pr-3 font-medium">Ticket</th>
                  <th className="py-2 pr-3 font-medium">Event</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {auditEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-2 pr-3 font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                      {new Date(entry.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2 pr-3 font-mono font-medium whitespace-nowrap">
                      {entry.ticketId}
                    </td>
                    <td className="py-2 pr-3 font-medium whitespace-nowrap">
                      {STAGE_LABELS[entry.stage] || entry.stage}
                    </td>
                    <td className="py-2 pr-3 font-mono text-[11px]">{entry.status}</td>
                    <td className="py-2 text-[11px] text-zinc-500 dark:text-zinc-400 max-w-md truncate">
                      {JSON.stringify(entry.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
