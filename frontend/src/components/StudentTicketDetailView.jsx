import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  Send,
  ShieldAlert,
  Loader2,
  CheckCircle2,
  ThumbsUp,
  ThumbsDown,
  AlertCircle,
} from "lucide-react";
import { api } from "../api.js";
import { ReplyBody } from "./ReplyMessage.jsx";

export default function StudentTicketDetailView({ ticketId, onBack, onUpdated }) {
  const [ticket, setTicket] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [fieldValues, setFieldValues] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    try {
      const res = await api.getTicket(ticketId);
      setTicket(res.studentView || res);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, [ticketId]);

  async function handleSend(e) {
    e.preventDefault();
    if (!replyText.trim()) {
      setError("Please enter a message.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await api.replyToTicket(ticketId, replyText.trim());
      setTicket(res.studentView || res);
      setReplyText("");
      onUpdated?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitFields(e) {
    e.preventDefault();
    const lines = [];
    for (const f of ticket.missingFields || []) {
      const v = (fieldValues[f.id] || "").trim();
      if (v) lines.push(`${f.label}: ${v}`);
    }
    if (lines.length === 0) {
      setError("Please fill in at least one requested detail.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await api.replyToTicket(ticketId, lines.join("\n"));
      setTicket(res.studentView || res);
      setFieldValues({});
      setNotice("Details sent and your ticket has been updated.");
      onUpdated?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleEscalate() {
    setBusy(true);
    setError("");
    try {
      const res = await api.escalateTicket(ticketId);
      setTicket(res.studentView || res);
      setNotice("Sent to a human reviewer for follow-up.");
      onUpdated?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleResolve() {
    setBusy(true);
    setError("");
    try {
      const res = await api.resolveTicket(ticketId);
      setTicket(res.studentView || res);
      setNotice("Ticket marked as resolved.");
      onUpdated?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleFeedback(rating) {
    try {
      const res = await api.submitFeedback(ticketId, rating);
      setTicket(res.studentView || res);
      setNotice("Thanks for your feedback!");
    } catch (err) {
      setError(err.message);
    }
  }

  if (!ticket) {
    return (
      <div className="card p-8 text-center text-sm text-zinc-500">
        {error || "Loading ticket..."}
      </div>
    );
  }

  const stepper = ticket.stepper || [];

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to My Tickets
        </button>
        <div className="flex items-center gap-2">
          {ticket.hasUnreadReply && (
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
              New reply
            </span>
          )}
          <span className="font-mono text-sm font-semibold">{ticket.ticketId}</span>
        </div>
      </div>

      {/* Real Audit-Derived Progress Stepper */}
      {stepper.length > 0 && (
        <div className="card p-4 overflow-x-auto">
          <div className="flex items-center justify-between gap-2 min-w-[460px]">
            {stepper.map((step, i) => (
              <React.Fragment key={step.key}>
                <div className="flex items-center gap-2">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                      step.done
                        ? "bg-emerald-600 text-white"
                        : step.active
                        ? "bg-[#1C1D20] text-white dark:bg-white dark:text-zinc-900"
                        : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800"
                    }`}
                  >
                    {step.done ? "✓" : i + 1}
                  </span>
                  <span
                    className={`text-xs whitespace-nowrap ${
                      step.active || step.done
                        ? "font-semibold text-zinc-900 dark:text-zinc-100"
                        : "text-zinc-400"
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
                {i < stepper.length - 1 && (
                  <div className={`flex-1 h-0.5 ${step.done ? "bg-emerald-500" : "bg-zinc-200 dark:bg-zinc-800"}`} />
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}

      {notice && (
        <div role="status" className="rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 px-4 py-2.5 text-xs">
          {notice}
        </div>
      )}

      <div className="card p-5 space-y-5">
        <div className="text-xs font-medium bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 rounded-xl px-3.5 py-2.5">
          {ticket.statusLabel}
        </div>

        {ticket.timeSensitive && (
          <div className="flex items-center gap-2 text-xs font-medium bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 rounded-xl px-3.5 py-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>This looks time-sensitive, we flagged it as urgent.</span>
          </div>
        )}

        {/* Structured "Information we need" per-field form */}
        {ticket.missingFields?.length > 0 && (
          <form
            onSubmit={handleSubmitFields}
            className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 space-y-3"
          >
            <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
              Information we need
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ticket.missingFields.map((f) => (
                <div key={f.id}>
                  <label className="block text-xs font-medium text-amber-950 dark:text-amber-100 mb-1">
                    {f.label}
                  </label>
                  <input
                    type="text"
                    value={fieldValues[f.id] || ""}
                    onChange={(e) => setFieldValues((p) => ({ ...p, [f.id]: e.target.value }))}
                    placeholder={f.example ? `e.g., ${f.example}` : f.question}
                    className="w-full rounded-full border border-amber-300 dark:border-amber-500/40 bg-white dark:bg-zinc-950 px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              ))}
            </div>
            <button
              type="submit"
              disabled={busy}
              className="text-xs font-semibold px-4 py-2 rounded-full bg-amber-700 hover:bg-amber-800 text-white disabled:opacity-60"
            >
              Send requested details
            </button>
          </form>
        )}

        {/* Conversation Thread */}
        <div>
          <h3 className="text-sm font-semibold mb-3">Conversation</h3>
          <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
            {(ticket.thread || []).map((msg, i) => (
              <div
                key={`${msg.role}-${msg.at}-${i}`}
                className={`p-4 rounded-2xl text-xs border ${
                  msg.role === "student"
                    ? "bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 ml-8"
                    : msg.role === "reviewer"
                    ? "bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 mr-8"
                    : "bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 mr-8"
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-semibold uppercase text-[10px] tracking-wide text-zinc-500">
                    {msg.role === "student"
                      ? "You"
                      : msg.role === "reviewer"
                      ? msg.authorName || "Support reviewer"
                      : "Support Assistant"}
                  </span>
                  <span className="text-[10px] text-zinc-400">
                    {msg.at ? new Date(msg.at).toLocaleString() : ""}
                  </span>
                </div>
                {msg.role === "agent" ? (
                  <ReplyBody text={msg.text} />
                ) : (
                  <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                    {msg.text}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Reply box */}
        <form onSubmit={handleSend} className="space-y-2.5 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
            <span>Never share passwords or OTPs.</span>
          </div>
          {error && (
            <div role="alert" className="text-xs text-rose-600 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 rounded-xl px-3 py-2">
              {error}
            </div>
          )}
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Write a follow-up message..."
              className="flex-1 rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-400"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-[#1C1D20] hover:bg-black dark:bg-white dark:text-zinc-900 text-white px-5 py-2.5 rounded-full disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Send Reply
            </button>
          </div>
        </form>

        {/* Actions: Escalate, Mark resolved, Feedback */}
        <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {ticket.canEscalate && (
              <button
                type="button"
                disabled={busy}
                onClick={handleEscalate}
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-full border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-500/10"
              >
                <AlertCircle className="w-3.5 h-3.5" />
                This didn't solve my problem
              </button>
            )}
            {!["resolved_by_student", "approved", "rejected"].includes(ticket.status) && (
              <button
                type="button"
                disabled={busy}
                onClick={handleResolve}
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-full border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mark as resolved
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-zinc-500">Helpful?</span>
            <button
              type="button"
              aria-label="Thumbs up feedback"
              onClick={() => handleFeedback("up")}
              className={`p-1.5 rounded-full border transition-colors ${
                ticket.studentFeedback?.rating === "up"
                  ? "bg-emerald-600 text-white border-emerald-600"
                  : "border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100"
              }`}
            >
              <ThumbsUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Thumbs down feedback"
              onClick={() => handleFeedback("down")}
              className={`p-1.5 rounded-full border transition-colors ${
                ticket.studentFeedback?.rating === "down"
                  ? "bg-rose-600 text-white border-rose-600"
                  : "border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100"
              }`}
            >
              <ThumbsDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
