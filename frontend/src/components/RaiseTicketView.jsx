import React, { useEffect, useState } from "react";
import { Send, ShieldAlert, Loader2, CheckCircle2, ArrowRight, Clock, BookOpen } from "lucide-react";
import { api } from "../api.js";
import ReplyMessage from "./ReplyMessage.jsx";

const MAX_CHARS = 4000;

const TOPIC_FIELDS = {
  payment: [
    { key: "Transaction Reference", placeholder: "e.g., TXN-2026-00123", hint: "Shown on your receipt" },
    { key: "Payment Date", placeholder: "e.g., 2026-12-19", hint: "Optional" },
    { key: "Amount", placeholder: "e.g., 5000", hint: "Exact amount paid" },
  ],
  registration: [
    { key: "Student ID", placeholder: "e.g., STU-10482", hint: "Your student ID number" },
    { key: "Error Message", placeholder: "e.g., ERR-REG-403", hint: "Exact code or text shown" },
  ],
  scholarship: [
    { key: "Application Reference", placeholder: "e.g., SCH-2026-0891", hint: "From scholarship portal" },
  ],
};

const QUICK_TOPICS = [
  { id: "admit_card", label: "Admit card", text: "How can I download my admit card?" },
  { id: "registration", label: "Registration problem", text: "My registration is not working." },
  { id: "payment", label: "Payment issue", text: "I was charged twice for tuition." },
  { id: "scholarship", label: "Scholarship status", text: "Can you check the status of my scholarship?" },
  { id: "account", label: "Can't sign in", text: "I forgot my password and need help signing in." },
];

export default function RaiseTicketView({
  initialTopic = "",
  initialText = "",
  onSubmitTicket,
  onOpenTicket,
  onBackHome,
}) {
  const [topic, setTopic] = useState(initialTopic);
  const [text, setText] = useState(initialText);
  const [extraFields, setExtraFields] = useState({});
  const [timeSensitive, setTimeSensitive] = useState(false);
  const [deadlineAt, setDeadlineAt] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [answeredBanner, setAnsweredBanner] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [wasDuplicate, setWasDuplicate] = useState(false);

  // Debounced live student-safe KB suggested answers while typing
  useEffect(() => {
    const q = text.trim();
    if (q.length < 4) {
      setSuggestions([]);
      return;
    }
    let active = true;
    const t = setTimeout(async () => {
      try {
        const res = await api.searchKb(q);
        if (active) setSuggestions((res.articles || []).slice(0, 2));
      } catch {
        // ignore suggestion errors
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [text]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!text.trim()) {
      setError("Please describe your issue before submitting.");
      return;
    }
    setError("");
    setBusy(true);
    setAnsweredBanner(false);

    // Append guided topic fields & deadline as plain "Label: value" lines so extractor reads them
    const lines = [text.trim()];
    for (const f of TOPIC_FIELDS[topic] || []) {
      const val = (extraFields[f.key] || "").trim();
      if (val) lines.push(`${f.key}: ${val}`);
    }
    if (timeSensitive && deadlineAt) {
      lines.push(`Deadline: ${deadlineAt}`);
    } else if (timeSensitive) {
      lines.push("Deadline: closes today");
    }

    try {
      const res = await onSubmitTicket(lines.join("\n"));
      setWasDuplicate(Boolean(res?.duplicate));
      setResult(res?.studentView || res);
      setText("");
      setExtraFields({});
      setTimeSensitive(false);
      setDeadlineAt("");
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
            Tell us what happened — we'll share immediate help or route it to the right team.
          </p>
        </div>

        <div className="flex items-start gap-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            <strong>Never share passwords or OTPs</strong> in support tickets.
          </span>
        </div>

        <div>
          <div className="text-[11px] font-medium text-zinc-500 uppercase tracking-wide mb-2">
            Quick topics
          </div>
          <div className="flex flex-wrap gap-2">
            {QUICK_TOPICS.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => {
                  setTopic(chip.id);
                  setText(chip.text);
                  setExtraFields({});
                  setError("");
                }}
                className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                  topic === chip.id
                    ? "bg-[#1C1D20] text-white border-[#1C1D20] dark:bg-white dark:text-zinc-900"
                    : "border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 hover:border-zinc-400"
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        {answeredBanner && (
          <div role="status" className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
            <span>Glad that helped! No ticket was created.</span>
            {onBackHome && (
              <button type="button" onClick={onBackHome} className="font-semibold underline">
                Back to Home
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="student-ticket-text" className="block text-xs font-medium mb-1.5">
              Describe your issue
            </label>
            <textarea
              id="student-ticket-text"
              rows={4}
              maxLength={MAX_CHARS}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write your question or issue here..."
              className="w-full rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-400"
            />
            <div className="flex justify-end text-[11px] text-zinc-400 mt-1 tabular-nums">
              {text.length} / {MAX_CHARS}
            </div>
          </div>

          {/* Live student-safe KB suggested answers */}
          {suggestions.length > 0 && !result && (
            <div className="rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-4 space-y-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                <BookOpen className="w-3.5 h-3.5" />
                Suggested answers while you type
              </div>
              {suggestions.map((s) => (
                <div key={s.id} className="p-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800 space-y-1.5">
                  <div className="text-xs font-semibold">
                    {s.title} <span className="font-mono text-[10px] text-zinc-400">({s.id})</span>
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    {s.studentGuidance?.steps?.[0] || s.studentGuidance?.note}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setAnsweredBanner(true);
                      setText("");
                      setSuggestions([]);
                    }}
                    className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    This answered my question
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Guided topic fields */}
          {(TOPIC_FIELDS[topic] || []).length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {TOPIC_FIELDS[topic].map((f) => (
                <div key={f.key}>
                  <label className="block text-[11px] font-medium mb-1">{f.key}</label>
                  <input
                    type="text"
                    value={extraFields[f.key] || ""}
                    onChange={(e) => setExtraFields((p) => ({ ...p, [f.key]: e.target.value }))}
                    placeholder={f.placeholder}
                    className="w-full rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-zinc-400"
                  />
                  <span className="text-[10px] text-zinc-400 pl-2">{f.hint}</span>
                </div>
              ))}
            </div>
          )}

          {/* Optional time-sensitive toggle */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={timeSensitive}
                onChange={(e) => setTimeSensitive(e.target.checked)}
                className="rounded border-zinc-300"
              />
              This is time-sensitive (has a deadline)
            </label>
            {timeSensitive && (
              <input
                type="datetime-local"
                value={deadlineAt}
                onChange={(e) => setDeadlineAt(e.target.value)}
                aria-label="Deadline date and time"
                className="text-xs rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5"
              />
            )}
          </div>

          {error && (
            <div role="alert" className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 rounded-xl px-3.5 py-2.5">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#1C1D20] hover:bg-black dark:bg-white dark:text-zinc-900 disabled:opacity-60 text-white text-sm font-semibold px-5 py-3 transition-colors"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {busy ? "Submitting..." : "Submit Ticket"}
          </button>
        </form>
      </div>

      {/* Confirmation Card */}
      {result && (
        <div className="card p-6 space-y-4 border-emerald-200 dark:border-emerald-500/30 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-5 h-5" />
              <span className="text-sm font-semibold">
                {wasDuplicate ? "Existing ticket found: " : "Ticket submitted: "}
                <span className="font-mono">{result.ticketId}</span>
              </span>
            </div>
            {result.slaTargetMinutes && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                <Clock className="w-3 h-3" />
                Target response: ~{Math.round(result.slaTargetMinutes)} min
              </span>
            )}
          </div>

          <div className="text-xs font-medium bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 rounded-xl px-3.5 py-2.5">
            {result.statusLabel}
          </div>

          <ReplyMessage text={result.suggestedReply} authorLabel="Support Assistant" />

          <button
            type="button"
            onClick={() => onOpenTicket(result.ticketId)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-white hover:underline"
          >
            Open ticket conversation &amp; progress <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
