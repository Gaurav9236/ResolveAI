import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  MessageSquare,
  BookOpen,
  ShieldAlert,
  Clock,
} from "lucide-react";
import { api } from "../api.js";
import { UrgencyBadge, StatusBadge, QueueBadge } from "./Badges.jsx";

export default function TicketDetailView({ ticketId, kb, onBack, onReviewed }) {
  const [record, setRecord] = useState(null);
  const [audit, setAudit] = useState([]);
  const [note, setNote] = useState("");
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
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-semibold">{out.ticketId}</span>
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
