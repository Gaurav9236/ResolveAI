import React, { useState } from "react";
import { Send, ShieldAlert, Loader2, CheckCircle2, ArrowRight } from "lucide-react";

const MAX_CHARS = 4000;

const EXAMPLE_CHIPS = [
  { label: "Admit card", text: "How can I download my admit card?" },
  { label: "Registration not working", text: "My registration is not working." },
  { label: "Charged twice", text: "I was charged twice for tuition yesterday. Please help." },
  { label: "Scholarship status", text: "Can you check the status of my scholarship?" },
];

export default function RaiseTicketView({ onSubmitTicket, onOpenTicket }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!text.trim()) {
      setError("Please describe your issue before submitting.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const sv = await onSubmitTicket(text.trim());
      setResult(sv);
      setText("");
    } catch (err) {
      setError(err.message || "Could not submit ticket. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="card p-6 space-y-4">
        <div>
          <h2 className="text-lg font-semibold">Raise a Support Ticket</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Tell us what happened and our support desk will respond or route it to the right team.
          </p>
        </div>

        <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            <strong>Never share passwords or OTPs</strong> in support tickets.
          </span>
        </div>

        <div>
          <div className="text-[11px] font-medium text-zinc-500 uppercase tracking-wide mb-2">
            Quick examples
          </div>
          <div className="flex flex-wrap gap-2">
            {EXAMPLE_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => {
                  setText(chip.text);
                  setError("");
                }}
                className="text-xs px-3 py-1.5 rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 hover:border-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors"
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="student-ticket-text" className="block text-xs font-medium mb-1.5">
              Describe your issue
            </label>
            <textarea
              id="student-ticket-text"
              rows={5}
              maxLength={MAX_CHARS}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write your question or issue here..."
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <div className="flex justify-end text-[11px] text-zinc-400 mt-1 tabular-nums">
              {text.length} / {MAX_CHARS}
            </div>
          </div>

          {error && (
            <div role="alert" className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium px-4 py-2.5 transition-colors"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {busy ? "Submitting..." : "Submit Ticket"}
          </button>
        </form>
      </div>

      {/* Clean Student Confirmation — NO confidence, NO rule trace, NO injection flags */}
      {result && (
        <div className="card p-6 space-y-4 border-emerald-200 dark:border-emerald-500/30 animate-fade-in">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-5 h-5" />
              <span className="text-sm font-semibold">
                Ticket submitted: <span className="font-mono">{result.ticketId}</span>
              </span>
            </div>
          </div>

          <div className="text-xs font-medium bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/20 text-indigo-900 dark:text-indigo-200 rounded-lg px-3.5 py-2.5">
            {result.statusLabel}
          </div>

          {result.timeSensitive && (
            <div className="flex items-center gap-2 text-xs font-medium bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 rounded-lg px-3.5 py-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>This looks time-sensitive, we flagged it as urgent.</span>
            </div>
          )}

          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">
              Reply from Support Desk
            </div>
            <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
              {result.suggestedReply}
            </p>
          </div>

          {result.missingFields?.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                Information needed from you
              </div>
              <ul className="list-disc list-inside text-xs text-zinc-700 dark:text-zinc-300 space-y-1">
                {result.missingFields.map((f) => (
                  <li key={f.id}>{f.question}</li>
                ))}
              </ul>
            </div>
          )}

          <button
            type="button"
            onClick={() => onOpenTicket(result.ticketId)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            Open ticket conversation &amp; reply <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
