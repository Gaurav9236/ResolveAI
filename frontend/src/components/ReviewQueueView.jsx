import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  XCircle,
  MessageSquare,
  ShieldAlert,
  Info,
  Clock,
  RefreshCw,
  Send,
  Lock,
  Flame,
  ArrowRightLeft,
} from "lucide-react";
import { api } from "../api.js";
import { UrgencyBadge, StatusBadge, QueueBadge } from "./Badges.jsx";
import CountdownChip from "./CountdownChip.jsx";

const CANONICAL_QUEUES = [
  "billing_review",
  "registration_support",
  "it_support",
  "examination_support",
  "scholarship_support",
  "academic_support",
  "general_review",
];

const STAGE_LABELS = {
  validate_input: "Ticket received",
  extract: "AI analysis done",
  kb_search: "Article matched",
  rules_engine: "Routed",
  reply_generator: "Reply drafted",
  guardrail: "Guardrail checked",
  schema_validate: "Schema validated",
  info_requested: "Info requested",
  reviewer_replied: "Reviewer replied",
  reviewer_decision: "Reviewer decision",
  status_change: "Status change",
  internal_note_added: "Internal note added",
  queue_reassigned: "Queue reassigned",
};

const SENTIMENT_RANK = { angry: 0, frustrated: 1, neutral: 2 };

function SlaBadge({ state, remainingMinutes, targetMinutes }) {
  if (!state) return null;
  const styles = {
    met: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
    ok: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
    at_risk: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
    breached: "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300",
  };
  const label =
    state === "met"
      ? "SLA met"
      : state === "breached"
      ? `SLA breached`
      : state === "at_risk"
      ? `SLA at risk (${Math.max(1, Math.round(remainingMinutes ?? 0))}m left)`
      : `SLA ${Math.max(1, Math.round(remainingMinutes ?? targetMinutes ?? 0))}m`;
  return (
    <span className={`inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full ${styles[state] || styles.ok}`}>
      <Clock className="w-3 h-3" />
      {label}
    </span>
  );
}

export default function ReviewQueueView({ tickets, onReview, onOpenTicket, onRefresh }) {
  const [queueTab, setQueueTab] = useState("pending"); // pending | escalated | open
  const [within1hOnly, setWithin1hOnly] = useState(false);
  const [slaFilterOnly, setSlaFilterOnly] = useState(false);
  const [sortBy, setSortBy] = useState("sla"); // sla | deadline
  const [notes, setNotes] = useState({});
  const [replies, setReplies] = useState({});
  const [privateNotes, setPrivateNotes] = useState({});
  const [errors, setErrors] = useState({});
  const [replyNotices, setReplyNotices] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [showSimulationBanner, setShowSimulationBanner] = useState(false);
  const [lastApprovedId, setLastApprovedId] = useState(null);
  const [auditEntries, setAuditEntries] = useState([]);
  const [auditFilter, setAuditFilter] = useState("");
  const [loadingAudit, setLoadingAudit] = useState(false);

  const safeTickets = (tickets || []).filter((t) => t && t.output && t.output.ticketId);
  const pendingApprovalItems = safeTickets.filter(
    (t) =>
      (t.output.needsHuman === true && t.output.actionStatus === "pending_approval") ||
      (t.studentRepliedAt && !["approved", "rejected"].includes(t.output.actionStatus))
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

  const pendingItems = baseItems
    .filter((t) => {
      if (within1hOnly) {
        const m = t.output.minutesToDeadline;
        if (!(typeof m === "number" && m <= 60)) return false;
      }
      if (slaFilterOnly) {
        if (!["breached", "at_risk"].includes(t.slaState)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === "sla") {
        const sa = typeof a.slaRemainingMinutes === "number" ? a.slaRemainingMinutes : Infinity;
        const sb = typeof b.slaRemainingMinutes === "number" ? b.slaRemainingMinutes : Infinity;
        if (sa !== sb) return sa - sb;
      } else {
        const ma = typeof a.output.minutesToDeadline === "number" ? a.output.minutesToDeadline : Infinity;
        const mb = typeof b.output.minutesToDeadline === "number" ? b.output.minutesToDeadline : Infinity;
        if (ma !== mb) return ma - mb;
      }
      // Tie-break: frustrated / angry first
      return (SENTIMENT_RANK[a.sentiment] ?? 2) - (SENTIMENT_RANK[b.sentiment] ?? 2);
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
      onRefresh?.();
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        [ticketId]: err.message || "Failed to submit reviewer decision.",
      }));
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendReply(ticket, sendAs = "reply") {
    const tid = ticket.output.ticketId;
    const text = (replies[tid] ?? ticket.output.suggestedReply ?? "").trim();
    setErrors((prev) => ({ ...prev, [tid]: "" }));
    setReplyNotices((prev) => ({ ...prev, [tid]: "" }));
    setBusyId(tid);
    try {
      const res = await api.reviewerReply(tid, text, sendAs);
      setReplyNotices((prev) => ({
        ...prev,
        [tid]: res.warning
          ? `Reply saved. Warning: ${res.warning}`
          : `Reply sent to student (${res.notificationsCreated} simulated notifications created).`,
      }));
      await loadAudit();
      onRefresh?.();
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        [tid]: err.message || "Reply blocked or failed.",
      }));
    } finally {
      setBusyId(null);
    }
  }

  async function handleInternalNote(tid) {
    const text = (privateNotes[tid] || "").trim();
    if (!text) return;
    setBusyId(tid);
    try {
      await api.addInternalNote(tid, text);
      setPrivateNotes((prev) => ({ ...prev, [tid]: "" }));
      await loadAudit();
      onRefresh?.();
    } catch (err) {
      setErrors((prev) => ({ ...prev, [tid]: err.message }));
    } finally {
      setBusyId(null);
    }
  }

  async function handleReassign(tid, nextQueue) {
    setBusyId(tid);
    try {
      await api.reassignQueue(tid, nextQueue);
      setReplyNotices((prev) => ({
        ...prev,
        [tid]: `Reassigned to ${nextQueue.replaceAll("_", " ")}.`,
      }));
      await loadAudit();
      onRefresh?.();
    } catch (err) {
      setErrors((prev) => ({ ...prev, [tid]: err.message }));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {showSimulationBanner && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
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

      {/* Filters & Tabs */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Review Queue</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Approve/reject sensitive actions, send guardrail-checked replies, or add private internal notes.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer select-none px-3 py-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
              <input
                type="checkbox"
                checked={within1hOnly}
                onChange={(e) => setWithin1hOnly(e.target.checked)}
                className="rounded border-zinc-300"
              />
              Deadline &lt; 1h
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer select-none px-3 py-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
              <input
                type="checkbox"
                checked={slaFilterOnly}
                onChange={(e) => setSlaFilterOnly(e.target.checked)}
                className="rounded border-zinc-300"
              />
              Breached / At risk
            </label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="text-xs rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-1.5"
            >
              <option value="sla">Sort: SLA due soonest</option>
              <option value="deadline">Sort: Deadline soonest</option>
            </select>
            <div className="inline-flex rounded-full border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-950 p-1 text-xs">
              {[
                { id: "pending", label: `Pending (${pendingApprovalItems.length})` },
                { id: "escalated", label: `Escalated (${escalatedItems.length})` },
                { id: "open", label: `All Open (${openItems.length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setQueueTab(tab.id)}
                  className={`px-3 py-1 rounded-full font-medium transition-colors ${
                    queueTab === tab.id
                      ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm"
                      : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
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
            No tickets match the current queue filters.
          </div>
        ) : (
          pendingItems.map((t) => {
            const out = t.output;
            const tid = out.ticketId;
            return (
              <div key={tid} className="card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenTicket(tid)}
                      className="font-mono text-sm font-semibold text-zinc-900 dark:text-white hover:underline"
                    >
                      {tid}
                    </button>
                    <UrgencyBadge urgency={out.urgency} />
                    <StatusBadge status={out.actionStatus} />
                    <QueueBadge queue={out.destinationQueue} />
                    <SlaBadge
                      state={t.slaState}
                      remainingMinutes={t.slaRemainingMinutes}
                      targetMinutes={t.slaTargetMinutes}
                    />
                    {t.sentiment && t.sentiment !== "neutral" && (
                      <span
                        className={`inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full capitalize ${
                          t.sentiment === "angry"
                            ? "bg-rose-600 text-white"
                            : "bg-amber-200 text-amber-900 dark:bg-amber-500/30 dark:text-amber-200"
                        }`}
                      >
                        <Flame className="w-3 h-3" />
                        {t.sentiment}
                      </span>
                    )}
                    {t.studentRepliedAt && (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300">
                        Student replied
                      </span>
                    )}
                    <CountdownChip deadlineAt={out.deadlineAt} evidence={out.deadlineEvidence} />
                  </div>

                  {/* Reassign queue dropdown */}
                  <div className="inline-flex items-center gap-1.5 text-xs">
                    <ArrowRightLeft className="w-3.5 h-3.5 text-zinc-400" />
                    <select
                      value={out.destinationQueue}
                      disabled={busyId === tid}
                      onChange={(e) => handleReassign(tid, e.target.value)}
                      className="text-[11px] rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-2.5 py-1"
                    >
                      {CANONICAL_QUEUES.map((q) => (
                        <option key={q} value={q}>
                          {q.replaceAll("_", " ")}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Plain-language Decision Summary Card */}
                {Array.isArray(t.decisionSummary) && t.decisionSummary.length > 0 && (
                  <div className="rounded-2xl bg-zinc-50/90 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
                        Decision Summary
                      </span>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="px-2 py-0.5 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-medium capitalize">
                          {String(out.category || "unknown").replaceAll("_", " ")}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-mono font-semibold">
                          {out.confidence}% confidence
                        </span>
                      </div>
                    </div>
                    <ul className="space-y-1.5">
                      {t.decisionSummary.map((line, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-2 text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 dark:bg-zinc-500 mt-1.5 shrink-0" />
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">
                    Student Complaint
                  </div>
                  <p className="text-sm text-zinc-900 dark:text-zinc-100 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 rounded-xl p-3">
                    {t.audit?.sanitizedText}
                  </p>
                </div>

                {/* Editable Reply Box (Guardrail-checked before sending) */}
                <div className="space-y-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                      Reply to Student (Message only — never changes approval status)
                    </span>
                    {!t.ownerId && (
                      <span className="text-[10.5px] font-medium text-amber-600">
                        Ownerless ticket (no student account linked)
                      </span>
                    )}
                  </div>
                  <textarea
                    rows={2}
                    value={replies[tid] ?? out.suggestedReply ?? ""}
                    onChange={(e) => setReplies((p) => ({ ...p, [tid]: e.target.value }))}
                    className="w-full text-xs rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-zinc-400"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyId === tid}
                      onClick={() => handleSendReply(t, "reply")}
                      className="inline-flex items-center gap-1.5 text-xs font-medium bg-[#1C1D20] hover:bg-black dark:bg-white dark:text-zinc-900 text-white px-3.5 py-1.5 rounded-full disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send Reply
                    </button>
                    <button
                      type="button"
                      disabled={busyId === tid}
                      onClick={() => handleSendReply(t, "request_info")}
                      className="inline-flex items-center gap-1.5 text-xs font-medium border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-3.5 py-1.5 rounded-full disabled:opacity-60"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Send as Request Info
                    </button>
                  </div>
                  {replyNotices[tid] && (
                    <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl px-3 py-2">
                      {replyNotices[tid]}
                    </p>
                  )}
                </div>

                {/* Private Internal Note */}
                <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <div className="flex-1 flex items-center gap-2 rounded-full border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-950 px-3 py-1.5">
                    <Lock className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <input
                      type="text"
                      value={privateNotes[tid] || ""}
                      onChange={(e) => setPrivateNotes((p) => ({ ...p, [tid]: e.target.value }))}
                      placeholder="Private internal note (never shown to student)..."
                      className="flex-1 text-xs bg-transparent focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busyId === tid || !(privateNotes[tid] || "").trim()}
                    onClick={() => handleInternalNote(tid)}
                    className="text-xs font-medium px-3.5 py-1.5 rounded-full border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50"
                  >
                    Save Note
                  </button>
                </div>

                {/* Explicit Approval / Reject Controls */}
                <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={notes[tid] || ""}
                      onChange={(e) => {
                        setNotes((p) => ({ ...p, [tid]: e.target.value }));
                        if (errors[tid]) setErrors((p) => ({ ...p, [tid]: "" }));
                      }}
                      placeholder="Decision note (required for Approve / Reject / Request More Info)..."
                      className="flex-1 text-xs rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2 focus:outline-none focus:ring-2 focus:ring-zinc-400"
                    />
                    <button
                      type="button"
                      disabled={busyId === tid}
                      onClick={() => handleDecide(tid, "approve")}
                      className="inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-full disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve (Sim)
                    </button>
                    <button
                      type="button"
                      disabled={busyId === tid}
                      onClick={() => handleDecide(tid, "reject")}
                      className="inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-2 rounded-full disabled:opacity-60"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={busyId === tid}
                      onClick={() => handleDecide(tid, "request_info")}
                      className="inline-flex items-center justify-center gap-1.5 text-xs font-medium border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-3.5 py-2 rounded-full disabled:opacity-60"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Request Info
                    </button>
                  </div>
                  {errors[tid] && (
                    <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                      {errors[tid]}
                    </p>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Live Audit Log */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-zinc-600" />
            <h3 className="text-sm font-semibold">Live Audit Log</h3>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value)}
              placeholder="Filter by Ticket ID..."
              className="text-xs rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5"
            />
            <button
              type="button"
              onClick={loadAudit}
              disabled={loadingAudit}
              className="inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-full border border-zinc-200 dark:border-zinc-700"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingAudit ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>
        {auditEntries.length === 0 ? (
          <p className="text-xs text-zinc-400 py-4 text-center">No audit events recorded yet.</p>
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
                {auditEntries.map((entry, idx) => (
                  <tr key={entry.id || idx}>
                    <td className="py-2 pr-3 font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                      {new Date(entry.timestamp || entry.at).toLocaleString()}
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
