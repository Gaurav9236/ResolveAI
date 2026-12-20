import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  XCircle,
  MessageSquare,
  Info,
  Clock,
  RefreshCw,
  Send,
  Lock,
  Flame,
  ArrowRightLeft,
  Download,
  UserCheck,
  Keyboard,
  X,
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

const CANNED_REPLIES = [
  { label: "Acknowledge duplicate review", text: "We've logged your duplicate payment report for our Billing team. No refund has been issued yet; a reviewer will verify both payments first." },
  { label: "Request transaction ref", text: "To help our Billing team check both charges, could you please share your transaction reference ID (for example, TXN-2026-00123)?" },
  { label: "Request ID & error", text: "Could you please share your Student ID and the exact error message you see so we can investigate quickly?" },
  { label: "Known portal outage", text: "This is a known issue caused by an active portal outage. Our IT team is investigating, so no extra details are needed right now." },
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
  ticket_claimed: "Claimed",
  ticket_released: "Released",
  bulk_reassign: "Bulk reassigned",
  bulk_request_info: "Bulk info requested",
  marked_duplicate: "Marked duplicate",
};

const SENTIMENT_RANK = { angry: 0, frustrated: 1, neutral: 2 };

function downloadCsv(filename, headers, rows) {
  const esc = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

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
      ? "SLA breached"
      : state === "at_risk"
      ? `SLA at risk (${Math.max(1, Math.round(remainingMinutes ?? 0))}m)`
      : `SLA ${Math.max(1, Math.round(remainingMinutes ?? targetMinutes ?? 0))}m`;
  return (
    <span className={`inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full ${styles[state] || styles.ok}`}>
      <Clock className="w-3 h-3" />
      {label}
    </span>
  );
}

export default function ReviewQueueView({ tickets, currentUser, onReview, onOpenTicket, onRefresh }) {
  const [queueTab, setQueueTab] = useState("pending"); // pending | escalated | open | mine
  const [within1hOnly, setWithin1hOnly] = useState(false);
  const [slaFilterOnly, setSlaFilterOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("sla");
  const [focusedIdx, setFocusedIdx] = useState(0);
  const [showHelp, setShowHelp] = useState(false);

  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkQueue, setBulkQueue] = useState("general_review");
  const [bulkBusy, setBulkBusy] = useState(false);

  const [notes, setNotes] = useState({});
  const [replies, setReplies] = useState({});
  const [privateNotes, setPrivateNotes] = useState({});
  const [errors, setErrors] = useState({});
  const [replyNotices, setReplyNotices] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [approvalModal, setApprovalModal] = useState(null); // ticket object
  const [checklist, setChecklist] = useState({ referencePresent: false, identityVerified: false });
  const [showSimulationBanner, setShowSimulationBanner] = useState(false);
  const [lastApprovedId, setLastApprovedId] = useState(null);
  const [auditEntries, setAuditEntries] = useState([]);
  const [auditFilter, setAuditFilter] = useState("");
  const [loadingAudit, setLoadingAudit] = useState(false);
  const searchRef = useRef(null);

  const safeTickets = (tickets || []).filter((t) => t && t.output && t.output.ticketId);
  const pendingApprovalItems = safeTickets.filter(
    (t) =>
      (t.output.needsHuman === true && t.output.actionStatus === "pending_approval") ||
      (t.studentRepliedAt && !["approved", "rejected"].includes(t.output.actionStatus))
  );
  const escalatedItems = safeTickets.filter(
    (t) => t.output.needsHuman === true && !["approved", "rejected"].includes(t.output.actionStatus)
  );
  const openItems = safeTickets.filter((t) => !["approved", "rejected"].includes(t.output.actionStatus));
  const mineItems = currentUser?.id
    ? safeTickets.filter((t) => t.assignedTo === currentUser.id)
    : [];

  const baseItems =
    queueTab === "pending"
      ? pendingApprovalItems
      : queueTab === "escalated"
      ? escalatedItems
      : queueTab === "mine"
      ? mineItems
      : openItems;

  const qLower = search.trim().toLowerCase();
  const pendingItems = baseItems
    .filter((t) => {
      if (qLower) {
        const hay = `${t.output.ticketId} ${t.output.category} ${t.audit?.sanitizedText}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      if (within1hOnly && !(typeof t.output.minutesToDeadline === "number" && t.output.minutesToDeadline <= 60)) {
        return false;
      }
      if (slaFilterOnly && !["breached", "at_risk"].includes(t.slaState)) {
        return false;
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
      return (SENTIMENT_RANK[a.sentiment] ?? 2) - (SENTIMENT_RANK[b.sentiment] ?? 2);
    });

  // Keyboard shortcuts: j/k move, o open, a approve modal, / search, ? help
  useEffect(() => {
    function onKeyDown(e) {
      const tag = (e.target?.tagName || "").toLowerCase();
      if (["input", "textarea", "select"].includes(tag)) return;
      if (e.key === "j") {
        setFocusedIdx((i) => Math.min(pendingItems.length - 1, i + 1));
      } else if (e.key === "k") {
        setFocusedIdx((i) => Math.max(0, i - 1));
      } else if (e.key === "o" && pendingItems[focusedIdx]) {
        onOpenTicket(pendingItems[focusedIdx].output.ticketId);
      } else if (e.key === "a" && pendingItems[focusedIdx]?.output?.actionStatus === "pending_approval") {
        openApproveModal(pendingItems[focusedIdx]);
      } else if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "?") {
        setShowHelp((h) => !h);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingItems, focusedIdx]);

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

  function openApproveModal(ticket) {
    setChecklist({ referencePresent: false, identityVerified: false });
    setApprovalModal(ticket);
  }

  async function confirmApprove() {
    if (!approvalModal) return;
    const tid = approvalModal.output.ticketId;
    const note = (notes[tid] || "").trim() || "Approved after completing verification checklist.";
    setBusyId(tid);
    try {
      const res = await onReview(tid, "approve", note, checklist);
      setApprovalModal(null);
      setNotes((p) => ({ ...p, [tid]: "" }));
      if (res?.output?.actionStatus === "approved") {
        setShowSimulationBanner(true);
        setLastApprovedId(tid);
      }
      await loadAudit();
      onRefresh?.();
    } catch (err) {
      setErrors((prev) => ({ ...prev, [tid]: err.message || "Approval failed." }));
      setApprovalModal(null);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDecide(ticketId, decision) {
    const note = (notes[ticketId] || "").trim();
    if (!note) {
      setErrors((prev) => ({ ...prev, [ticketId]: "A reviewer note is required." }));
      return;
    }
    setErrors((prev) => ({ ...prev, [ticketId]: "" }));
    setBusyId(ticketId);
    try {
      await onReview(ticketId, decision, note);
      setNotes((p) => ({ ...p, [ticketId]: "" }));
      await loadAudit();
      onRefresh?.();
    } catch (err) {
      setErrors((prev) => ({ ...prev, [ticketId]: err.message || "Decision failed." }));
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
          : `Reply sent to student (${res.notificationsCreated} simulated notifications).`,
      }));
      await loadAudit();
      onRefresh?.();
    } catch (err) {
      setErrors((prev) => ({ ...prev, [tid]: err.message || "Reply blocked or failed." }));
    } finally {
      setBusyId(null);
    }
  }

  async function handleClaimToggle(ticket) {
    const tid = ticket.output.ticketId;
    setBusyId(tid);
    try {
      if (ticket.assignedTo) await api.releaseTicket(tid);
      else await api.claimTicket(tid);
      await loadAudit();
      onRefresh?.();
    } finally {
      setBusyId(null);
    }
  }

  async function handleBulk(action) {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      await api.bulkAction({
        ticketIds: selectedIds,
        action,
        ...(action === "reassign" ? { destinationQueue: bulkQueue } : {}),
      });
      setSelectedIds([]);
      await loadAudit();
      onRefresh?.();
    } finally {
      setBulkBusy(false);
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
    } finally {
      setBusyId(null);
    }
  }

  async function handleReassign(tid, nextQueue) {
    setBusyId(tid);
    try {
      await api.reassignQueue(tid, nextQueue);
      setReplyNotices((prev) => ({ ...prev, [tid]: `Reassigned to ${nextQueue.replaceAll("_", " ")}.` }));
      await loadAudit();
      onRefresh?.();
    } finally {
      setBusyId(null);
    }
  }

  const toggleSelect = (tid) =>
    setSelectedIds((prev) => (prev.includes(tid) ? prev.filter((id) => id !== tid) : [...prev, tid]));

  const needsIdentityCheck = approvalModal?.output?.sources?.includes("BILL-03");
  const canConfirmApprove = checklist.referencePresent && (!needsIdentityCheck || checklist.identityVerified);

  return (
    <div className="space-y-5">
      {showSimulationBanner && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 shrink-0" />
            <span>
              <strong>Simulated only. No real payment or account was modified.</strong>
              {lastApprovedId && <span className="ml-1 font-mono">({lastApprovedId} → approved)</span>}
            </span>
          </div>
          <button type="button" onClick={() => setShowSimulationBanner(false)} className="text-[11px] underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={searchRef}
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search queue (/)"
            className="text-xs rounded-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3.5 py-1.5 w-44"
          />
          <label className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 cursor-pointer">
            <input type="checkbox" checked={within1hOnly} onChange={(e) => setWithin1hOnly(e.target.checked)} />
            &lt; 1h
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 cursor-pointer">
            <input type="checkbox" checked={slaFilterOnly} onChange={(e) => setSlaFilterOnly(e.target.checked)} />
            Breached/Risk
          </label>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="text-xs rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-1.5"
          >
            <option value="sla">Sort: SLA soonest</option>
            <option value="deadline">Sort: Deadline</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              downloadCsv(
                "review-queue.csv",
                ["TicketID", "Category", "Urgency", "Queue", "ActionStatus", "SLAState", "AssignedTo"],
                pendingItems.map((t) => [
                  t.output.ticketId,
                  t.output.category,
                  t.output.urgency,
                  t.output.destinationQueue,
                  t.output.actionStatus,
                  t.slaState || "",
                  t.assignedToName || "",
                ])
              )
            }
            className="inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => setShowHelp((h) => !h)}
            aria-label="Keyboard shortcuts"
            className="w-8 h-8 rounded-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 flex items-center justify-center"
          >
            <Keyboard className="w-3.5 h-3.5" />
          </button>
          <div className="inline-flex rounded-full border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-950 p-1 text-xs">
            {[
              { id: "pending", label: `Pending (${pendingApprovalItems.length})` },
              { id: "escalated", label: `Escalated (${escalatedItems.length})` },
              { id: "mine", label: `Mine (${mineItems.length})` },
              { id: "open", label: `All (${openItems.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setQueueTab(tab.id)}
                className={`px-2.5 py-1 rounded-full font-medium ${
                  queueTab === tab.id ? "bg-white dark:bg-zinc-800 shadow-sm" : "text-zinc-500"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Bulk Action Bar (NEVER allows bulk approve!) */}
      {selectedIds.length > 0 && (
        <div className="card p-3.5 flex flex-wrap items-center justify-between gap-2 bg-zinc-900 text-white border-zinc-800">
          <span className="text-xs font-medium">
            {selectedIds.length} selected (bulk approve disabled for safety)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bulkQueue}
              onChange={(e) => setBulkQueue(e.target.value)}
              className="text-xs rounded-full bg-zinc-800 border border-zinc-700 px-3 py-1.5 text-white"
            >
              {CANONICAL_QUEUES.map((q) => (
                <option key={q} value={q}>
                  {q.replaceAll("_", " ")}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => handleBulk("reassign")}
              className="text-xs font-semibold px-3 py-1.5 rounded-full bg-white text-zinc-900"
            >
              Reassign
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => handleBulk("request_info")}
              className="text-xs font-semibold px-3 py-1.5 rounded-full bg-amber-400 text-zinc-900"
            >
              Request Info
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs text-zinc-400 hover:text-white px-2"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Ticket Cards */}
      {pendingItems.length === 0 ? (
        <div className="card p-10 text-center text-sm text-zinc-400">
          No tickets match the current queue filters.
        </div>
      ) : (
        pendingItems.map((t, idx) => {
          const out = t.output;
          const tid = out.ticketId;
          const isFocused = idx === focusedIdx;
          return (
            <div
              key={tid}
              onClick={() => setFocusedIdx(idx)}
              className={`card p-5 space-y-4 transition-all ${
                isFocused ? "ring-2 ring-zinc-900/15 dark:ring-white/20" : ""
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(tid)}
                    onChange={() => toggleSelect(tid)}
                    aria-label={`Select ${tid}`}
                  />
                  <button
                    type="button"
                    onClick={() => onOpenTicket(tid)}
                    className="font-mono text-sm font-semibold hover:underline"
                  >
                    {tid}
                  </button>
                  <UrgencyBadge urgency={out.urgency} />
                  <StatusBadge status={out.actionStatus} />
                  <QueueBadge queue={out.destinationQueue} />
                  <SlaBadge state={t.slaState} remainingMinutes={t.slaRemainingMinutes} targetMinutes={t.slaTargetMinutes} />
                  {t.sentiment && t.sentiment !== "neutral" && (
                    <span className={`inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full capitalize ${t.sentiment === "angry" ? "bg-rose-600 text-white" : "bg-amber-200 text-amber-900"}`}>
                      <Flame className="w-3 h-3" />
                      {t.sentiment}
                    </span>
                  )}
                  {t.studentRepliedAt && (
                    <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                      Student replied
                    </span>
                  )}
                  <CountdownChip deadlineAt={out.deadlineAt} evidence={out.deadlineEvidence} />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === tid}
                    onClick={() => handleClaimToggle(t)}
                    className={`inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full border ${
                      t.assignedTo
                        ? "bg-indigo-50 border-indigo-200 text-indigo-800"
                        : "border-zinc-200 dark:border-zinc-700"
                    }`}
                  >
                    <UserCheck className="w-3 h-3" />
                    {t.assignedTo ? `Claimed: ${t.assignedToName || "Reviewer"}` : "Claim"}
                  </button>
                  <div className="inline-flex items-center gap-1">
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
              </div>

              {/* Decision Summary */}
              {Array.isArray(t.decisionSummary) && t.decisionSummary.length > 0 && (
                <div className="rounded-2xl bg-zinc-50/90 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-2">
                  <div className="flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
                    <span>Decision Summary</span>
                    <span className="font-mono">{out.confidence}% confidence</span>
                  </div>
                  <ul className="space-y-1">
                    {t.decisionSummary.map((line, i) => (
                      <li key={i} className="text-xs text-zinc-700 dark:text-zinc-300 flex items-start gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 mt-1.5 shrink-0" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Editable Reply + Canned Replies */}
              <div className="space-y-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                    Reply to Student (Guardrail-checked · never approves)
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {CANNED_REPLIES.map((c) => (
                      <button
                        key={c.label}
                        type="button"
                        onClick={() => setReplies((p) => ({ ...p, [tid]: c.text }))}
                        className="text-[10px] px-2 py-0.5 rounded-full border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={replies[tid] ?? out.suggestedReply ?? ""}
                  onChange={(e) => setReplies((p) => ({ ...p, [tid]: e.target.value }))}
                  className="w-full text-xs rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyId === tid}
                    onClick={() => handleSendReply(t, "reply")}
                    className="inline-flex items-center gap-1.5 text-xs font-medium bg-[#1C1D20] dark:bg-white dark:text-zinc-900 text-white px-3.5 py-1.5 rounded-full"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send Reply
                  </button>
                  <button
                    type="button"
                    disabled={busyId === tid}
                    onClick={() => handleSendReply(t, "request_info")}
                    className="inline-flex items-center gap-1.5 text-xs font-medium border border-zinc-200 dark:border-zinc-700 px-3.5 py-1.5 rounded-full"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Request Info
                  </button>
                </div>
                {replyNotices[tid] && (
                  <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                    {replyNotices[tid]}
                  </p>
                )}
              </div>

              {/* Private Internal Note */}
              <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <div className="flex-1 flex items-center gap-2 rounded-full border border-dashed border-zinc-300 dark:border-zinc-700 px-3 py-1.5">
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
                  className="text-xs font-medium px-3.5 py-1.5 rounded-full border border-zinc-300 dark:border-zinc-700 disabled:opacity-50"
                >
                  Save Note
                </button>
              </div>

              {/* Explicit Approval / Reject */}
              <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={notes[tid] || ""}
                    onChange={(e) => {
                      setNotes((p) => ({ ...p, [tid]: e.target.value }));
                      if (errors[tid]) setErrors((p) => ({ ...p, [tid]: "" }));
                    }}
                    placeholder="Decision note (required for Reject / Request Info)..."
                    className="flex-1 text-xs rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2"
                  />
                  <button
                    type="button"
                    disabled={busyId === tid || out.actionStatus !== "pending_approval"}
                    onClick={() => openApproveModal(t)}
                    className="inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-full disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve (Sim)
                  </button>
                  <button
                    type="button"
                    disabled={busyId === tid}
                    onClick={() => handleDecide(tid, "reject")}
                    className="inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-2 rounded-full"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject
                  </button>
                </div>
                {errors[tid] && <p role="alert" className="text-xs text-rose-600">{errors[tid]}</p>}
              </div>
            </div>
          );
        })
      )}

      {/* Live Audit Log + CSV Export */}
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
              onClick={() =>
                downloadCsv(
                  "audit-log.csv",
                  ["Timestamp", "TicketID", "Event", "Status", "Details"],
                  auditEntries.map((a) => [a.timestamp || a.at, a.ticketId, a.stage, a.status, JSON.stringify(a.details)])
                )
              }
              className="inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-full border border-zinc-200 dark:border-zinc-700"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={loadAudit}
              disabled={loadingAudit}
              className="inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-full border border-zinc-200 dark:border-zinc-700"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingAudit ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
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
                  <td className="py-2 pr-3 font-mono font-medium whitespace-nowrap">{entry.ticketId}</td>
                  <td className="py-2 pr-3 font-medium whitespace-nowrap">{STAGE_LABELS[entry.stage] || entry.stage}</td>
                  <td className="py-2 pr-3 font-mono text-[11px]">{entry.status}</td>
                  <td className="py-2 text-[11px] text-zinc-500 max-w-md truncate">{JSON.stringify(entry.details)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Approval Modal with Required Verification Checklist */}
      {approvalModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="card p-6 w-full max-w-md space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Confirm Simulated Approval</h3>
              <button type="button" onClick={() => setApprovalModal(null)} aria-label="Close modal">
                <X className="w-4 h-4 text-zinc-500" />
              </button>
            </div>
            <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 p-3 text-xs text-amber-900 dark:text-amber-200">
              <strong>Simulated only.</strong> No real payment or account is modified.
            </div>
            <div className="text-xs space-y-1">
              <div>Ticket: <span className="font-mono font-semibold">{approvalModal.output.ticketId}</span></div>
              <div>Proposed action: <strong>{approvalModal.output.proposedAction || "Manual Review"}</strong></div>
            </div>
            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checklist.referencePresent}
                  onChange={(e) => setChecklist((c) => ({ ...c, referencePresent: e.target.checked }))}
                />
                Reference / supporting evidence verified
              </label>
              {needsIdentityCheck && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checklist.identityVerified}
                    onChange={(e) => setChecklist((c) => ({ ...c, identityVerified: e.target.checked }))}
                  />
                  Student identity &amp; documents verified (required for BILL-03)
                </label>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setApprovalModal(null)}
                className="text-xs px-4 py-2 rounded-full border border-zinc-200 dark:border-zinc-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canConfirmApprove || busyId === approvalModal.output.ticketId}
                onClick={confirmApprove}
                className="text-xs font-semibold px-4 py-2 rounded-full bg-emerald-600 text-white disabled:opacity-50"
              >
                Confirm Approve (Sim)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Help Modal */}
      {showHelp && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" onClick={() => setShowHelp(false)}>
          <div className="card p-5 w-full max-w-xs space-y-2 text-xs shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-semibold mb-2">Keyboard Shortcuts</h3>
            <div><kbd className="font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800">j / k</kbd> Move down / up</div>
            <div><kbd className="font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800">o</kbd> Open focused ticket</div>
            <div><kbd className="font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800">a</kbd> Open approval modal</div>
            <div><kbd className="font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800">/</kbd> Focus search</div>
            <div><kbd className="font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800">?</kbd> Toggle this help</div>
          </div>
        </div>
      )}
    </div>
  );
}
