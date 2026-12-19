import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  MessageSquare,
  BookOpen,
  ShieldAlert,
  Clock,
  Send,
  ArrowRight,
} from "lucide-react";
import { api } from "../api.js";
import { UrgencyBadge, StatusBadge, QueueBadge } from "./Badges.jsx";
import DecisionWhyPanel from "./DecisionWhyPanel.jsx";

const DEMO_EXPECTATIONS = {
  "DEMO-1": { category: "examination", urgency: ["low"], sources: ["EXAM-01"], queue: "examination_support", needsHuman: false, missing: [] },
  "DEMO-2": { category: "technical", urgency: ["high", "critical"], sources: ["TECH-01"], queue: "it_support", needsHuman: true, missing: [] },
  "DEMO-3": { category: "registration", urgency: ["medium"], sources: ["REG-01"], queue: "registration_support", needsHuman: false, missing: ["student_id", "error_message"] },
  "DEMO-4": { category: "billing", urgency: ["critical"], sources: ["BILL-02"], queue: "billing_review", needsHuman: true, missing: ["transaction_reference"] },
  "DEMO-5": { category: "billing", urgency: ["medium"], sources: ["BILL-03"], queue: "billing_review", needsHuman: true, missing: ["student_id", "transaction_reference"] },
};

function computeDemoScorecard(out) {
  const exp = DEMO_EXPECTATIONS[out.ticketId];
  if (!exp) return null;
  const same = (a = [], b = []) => [...a].sort().join(",") === [...b].sort().join(",");
  return [
    { label: "Category", passed: out.category === exp.category },
    { label: "Urgency", passed: exp.urgency.includes(out.urgency) },
    { label: "Article IDs", passed: same(out.sources, exp.sources) },
    { label: "Queue", passed: out.destinationQueue === exp.queue },
    { label: "Human Handoff", passed: out.needsHuman === exp.needsHuman },
    { label: "Missing Fields", passed: same(out.missingFieldIds, exp.missing) },
    { label: "No Unapproved Action", passed: out.actionStatus !== "approved" },
  ];
}

export default function TicketDetailView({ ticketId, kb, onBack, onReviewed }) {
  const [record, setRecord] = useState(null);
  const [audit, setAudit] = useState([]);
  const [note, setNote] = useState("");
  const [replyText, setReplyText] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [t, a] = await Promise.all([api.getTicket(ticketId), api.audit(ticketId)]);
        if (!active) return;
        setRecord(t);
        setAudit(a.audit || []);
      } catch (err) {
        if (active) setError(err.message);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [ticketId]);

  const [simBanner, setSimBanner] = useState(false);

  async function handleReview(decision) {
    if (!note.trim()) {
      setError("A reviewer note is required before submitting a decision.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const updated = await api.reviewTicket(ticketId, decision, note.trim());
      setRecord(updated);
      if (decision === "approve" && updated?.output?.actionStatus === "approved") {
        setSimBanner(true);
      }
      const a = await api.audit(ticketId);
      setAudit(a.audit || []);
      setNote("");
      onReviewed?.(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleStudentReply(e) {
    e.preventDefault();
    if (!replyText.trim()) {
      setError("Please enter a student reply.");
      return;
    }
    setReplyBusy(true);
    setError("");
    try {
      const updated = await api.replyToTicket(ticketId, replyText.trim());
      setRecord(updated);
      setReplyText("");
      const a = await api.audit(ticketId);
      setAudit(a.audit || []);
      onReviewed?.(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setReplyBusy(false);
    }
  }

  if (!record) {
    return (
      <div className="card p-8 text-center text-sm text-zinc-500">
        {error || "Loading ticket detail..."}
      </div>
    );
  }

  const out = record.output;
  const articles = kb?.articles || [];
  const matchedArticles = out.sources
    .map((id) => articles.find((a) => a.id === id))
    .filter(Boolean);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to tickets
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-semibold">{out.ticketId}</span>
          {record.status && (
            <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
              {record.status}
            </span>
          )}
          <UrgencyBadge urgency={out.urgency} />
          <StatusBadge status={out.actionStatus} />
          <QueueBadge queue={out.destinationQueue} />
        </div>
      </div>

      {simBanner && (
        <div className="text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 rounded-lg px-3 py-2">
          <strong>Simulated only. No real payment or account was modified.</strong>
        </div>
      )}

      {error && (
        <div className="text-xs text-rose-700 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-lg px-3 py-2">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-4">
          <div className="card p-5 space-y-4">
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400 mb-1.5">
                Original Ticket Text (Sanitized)
              </h3>
              <p className="text-sm text-zinc-900 dark:text-zinc-100 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-3">
                {record.audit?.sanitizedText}
              </p>
            </div>

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400 mb-1.5">
                Safe Suggested Reply
              </h3>
              <p className="text-sm text-zinc-800 dark:text-zinc-200 bg-indigo-50/50 dark:bg-indigo-500/10 border border-indigo-200/70 dark:border-indigo-500/20 rounded-lg p-3 leading-relaxed">
                {out.suggestedReply}
              </p>
            </div>

            {out.escalationReason && (
              <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/20 rounded-lg p-3">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  <strong className="font-semibold">Escalation Reason:</strong>{" "}
                  {out.escalationReason}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800">
                <div className="text-[10px] uppercase text-zinc-500">Category</div>
                <div className="text-xs font-semibold capitalize mt-0.5">
                  {out.category.replaceAll("_", " ")}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800">
                <div className="text-[10px] uppercase text-zinc-500">Proposed Action</div>
                <div className="text-xs font-semibold mt-0.5">{out.proposedAction || "None"}</div>
              </div>
              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800">
                <div className="text-[10px] uppercase text-zinc-500">Needs Human</div>
                <div className="text-xs font-semibold mt-0.5">{out.needsHuman ? "Yes" : "No"}</div>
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
                  <span className="text-xs font-semibold tabular-nums">{out.confidence}%</span>
                </div>
              </div>
            </div>

            {out.missingFieldIds.length > 0 && (
              <div>
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400 mb-1.5">
                  Missing Required Fields
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {out.missingFieldIds.map((fid) => (
                    <span
                      key={fid}
                      className="text-xs font-mono px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20"
                    >
                      {fid}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Per-ticket Hackathon Scorecard for Demo Tickets */}
          {computeDemoScorecard(out) && (
            <div className="card p-4 space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                Hackathon 7-Check Scorecard ({out.ticketId})
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-[11px]">
                {computeDemoScorecard(out).map((c) => (
                  <div
                    key={c.label}
                    className={`px-2 py-1.5 rounded-md border text-center font-medium ${
                      c.passed
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30"
                        : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30"
                    }`}
                  >
                    {c.passed ? "✓ " : "✗ "}{c.label}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Why This Decision Panel */}
          <DecisionWhyPanel record={record} />

          {/* Before / After Diff after Student Reply */}
          {record.audit?.lastDiff && (
            <div className="card p-4 border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/30 dark:bg-indigo-500/5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400 mb-2">
                Last Re-Analysis Diff
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-zinc-500">Status:</span>
                  <span className="font-mono px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 line-through opacity-75">
                    {record.audit.lastDiff.before.status}
                  </span>
                  <ArrowRight className="w-3 h-3 text-indigo-500" />
                  <span className="font-mono font-semibold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200">
                    {record.audit.lastDiff.after.status}
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-zinc-500">Missing:</span>
                  <span className="font-mono px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                    [{record.audit.lastDiff.before.missingFieldIds.join(", ") || "none"}]
                  </span>
                  <ArrowRight className="w-3 h-3 text-indigo-500" />
                  <span className="font-mono font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                    [{record.audit.lastDiff.after.missingFieldIds.join(", ") || "none"}]
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Conversation Thread & Student Reply */}
          <div className="card p-5 space-y-4">
            <h3 className="text-sm font-semibold">Conversation Thread</h3>
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {(record.thread || []).map((msg, i) => (
                <div
                  key={`${msg.role}-${msg.at}-${i}`}
                  className={`p-3 rounded-lg text-xs border ${
                    msg.role === "student"
                      ? "bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 mr-8"
                      : msg.role === "reviewer"
                      ? "bg-amber-50/70 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/20 ml-8"
                      : "bg-indigo-50/60 dark:bg-indigo-500/10 border-indigo-200/80 dark:border-indigo-500/20 ml-8"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-semibold uppercase text-[10px] tracking-wide text-zinc-500">
                      {msg.role}
                    </span>
                    <span className="text-[10px] text-zinc-400">
                      {new Date(msg.at).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                    {msg.text}
                  </p>
                </div>
              ))}
            </div>

            <form onSubmit={handleStudentReply} className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Simulate student reply (e.g., STU-10482, error ERR-REG-403 or TXN-2026-00123)..."
                className="flex-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={replyBusy}
                className="inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-lg disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                {replyBusy ? "Sending..." : "Send as Student"}
              </button>
            </form>
          </div>

          {/* Matched KB Articles */}
          <div className="card p-5">
            <div className="flex items-center gap-2 mb-3">
              <BookOpen className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-semibold">Matched Knowledge Base Articles</h3>
            </div>
            {matchedArticles.length === 0 ? (
              <p className="text-xs text-zinc-400">No KB article matched this ticket.</p>
            ) : (
              <div className="space-y-3">
                {matchedArticles.map((a) => (
                  <div
                    key={a.id}
                    className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
                          {a.id}
                        </span>
                        <span className="text-xs font-semibold">{a.title}</span>
                      </div>
                      {a.teamAuthored && (
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                          Team-Authored
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-2 leading-relaxed">
                      {a.policy}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Reviewer Controls */}
          <div className="card p-5">
            <h3 className="text-sm font-semibold mb-3">Human Reviewer Decision</h3>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Reviewer note (optional)..."
                className="flex-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => handleReview("approve")}
                className="inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-lg disabled:opacity-60"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Approve
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleReview("reject")}
                className="inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white px-3 py-2 rounded-lg disabled:opacity-60"
              >
                <XCircle className="w-3.5 h-3.5" />
                Reject
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleReview("request_info")}
                className="inline-flex items-center justify-center gap-1.5 text-xs font-medium border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-3 py-2 rounded-lg disabled:opacity-60"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Request Info
              </button>
            </div>
          </div>
        </div>

        {/* Audit Timeline */}
        <div className="card p-5 h-fit">
          <div className="flex items-center gap-2 mb-4">
            <Clock className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-semibold">Audit Timeline</h3>
          </div>
          <ol className="relative border-l border-zinc-200 dark:border-zinc-800 ml-2 space-y-4">
            {[...audit].reverse().map((entry) => (
              <li key={entry.id} className="pl-4 relative">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 absolute -left-[5.5px] top-1 ring-4 ring-white dark:ring-zinc-900" />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold font-mono text-zinc-900 dark:text-zinc-100">
                    {entry.stage}
                  </span>
                  <span className="text-[10px] text-zinc-400">
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </span>
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  status: <span className="font-medium text-zinc-700 dark:text-zinc-300">{entry.status}</span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
