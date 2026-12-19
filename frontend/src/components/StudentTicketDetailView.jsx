import React, { useEffect, useState } from "react";
import { ArrowLeft, Send, ShieldAlert, Loader2 } from "lucide-react";
import { api } from "../api.js";

export default function StudentTicketDetailView({ ticketId, onBack, onUpdated }) {
  const [ticket, setTicket] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await api.getTicket(ticketId);
        if (active) setTicket(res.studentView || res);
      } catch (err) {
        if (active) setError(err.message);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [ticketId]);

  async function handleSend(e) {
    e.preventDefault();
    if (!replyText.trim()) {
      setError("Please enter a message.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await api.replyToTicket(ticketId, replyText.trim());
      const updated = res.studentView || res;
      setTicket(updated);
      setReplyText("");
      onUpdated?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!ticket) {
    return (
      <div className="card p-8 text-center text-sm text-zinc-500">
        {error || "Loading ticket..."}
      </div>
    );
  }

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
        <span className="font-mono text-sm font-semibold">{ticket.ticketId}</span>
      </div>

      {ticket.hasUnreadReply && (
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
          New reply
        </div>
      )}

      <div className="card p-5 space-y-4">
        <div className="text-xs font-medium bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/20 text-indigo-900 dark:text-indigo-200 rounded-lg px-3.5 py-2.5">
          {ticket.statusLabel}
        </div>

        {ticket.timeSensitive && (
          <div className="flex items-center gap-2 text-xs font-medium bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 rounded-lg px-3.5 py-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>This looks time-sensitive, we flagged it as urgent.</span>
          </div>
        )}

        {ticket.missingFields?.length > 0 && (
          <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
              Please reply with:
            </div>
            <ul className="list-disc list-inside text-xs text-amber-900 dark:text-amber-200 space-y-0.5">
              {ticket.missingFields.map((f) => (
                <li key={f.id}>{f.question}</li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <h3 className="text-sm font-semibold mb-3">Conversation</h3>
          <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
            {(ticket.thread || []).map((msg, i) => (
              <div
                key={`${msg.role}-${msg.at}-${i}`}
                className={`p-3.5 rounded-xl text-xs border ${
                  msg.role === "student"
                    ? "bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 ml-8"
                    : msg.role === "reviewer"
                    ? "bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 mr-8"
                    : "bg-indigo-50/60 dark:bg-indigo-500/10 border-indigo-200/80 dark:border-indigo-500/20 mr-8"
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-semibold uppercase text-[10px] tracking-wide text-zinc-500">
                    {msg.role === "student"
                      ? "You"
                      : msg.role === "reviewer"
                      ? msg.authorName || "Support reviewer"
                      : "Automated assistant"}
                  </span>
                  <span className="text-[10px] text-zinc-400">
                    {msg.at ? new Date(msg.at).toLocaleString() : ""}
                  </span>
                </div>
                <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                  {msg.text}
                </p>
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={handleSend} className="space-y-2.5 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
            <span>Never share passwords or OTPs.</span>
          </div>
          {error && (
            <div role="alert" className="text-xs text-rose-600 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 rounded-lg px-3 py-2">
              {error}
            </div>
          )}
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Reply with requested details or follow-up message..."
              className="flex-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              {busy ? "Sending..." : "Send Reply"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
