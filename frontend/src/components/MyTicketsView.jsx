import React, { useState } from "react";
import { Search, PlusCircle, Ticket } from "lucide-react";

const STATUS_BADGE = {
  waiting_for_information: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
  pending_human_review: "bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300",
  escalated: "bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300",
  approved: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
  rejected: "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300",
  ai_resolved: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
  resolved_by_student: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
};

const RESOLVED_STATUSES = ["approved", "rejected", "ai_resolved", "resolved_by_student", "resolved_by_incident"];

export default function MyTicketsView({ tickets, onOpenTicket, onRaiseTicket }) {
  const [tab, setTab] = useState("open"); // open | needs_reply | resolved
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("newest"); // newest | oldest

  const safe = Array.isArray(tickets) ? tickets : [];
  const counts = {
    open: safe.filter((t) => !RESOLVED_STATUSES.includes(t.status)).length,
    needs_reply: safe.filter((t) => t.status === "waiting_for_information").length,
    resolved: safe.filter((t) => RESOLVED_STATUSES.includes(t.status)).length,
  };

  const q = search.trim().toLowerCase();
  const filtered = safe
    .filter((t) => {
      if (tab === "open" && RESOLVED_STATUSES.includes(t.status)) return false;
      if (tab === "needs_reply" && t.status !== "waiting_for_information") return false;
      if (tab === "resolved" && !RESOLVED_STATUSES.includes(t.status)) return false;
      if (q) {
        const hay = `${t.ticketId} ${t.category} ${t.statusLabel} ${t.suggestedReply}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const ta = String(a.updatedAt || a.createdAt || "");
      const tb = String(b.updatedAt || b.createdAt || "");
      return sortBy === "oldest" ? ta.localeCompare(tb) : tb.localeCompare(ta);
    });

  return (
    <div className="space-y-4">
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full bg-zinc-100 dark:bg-zinc-900 p-1 text-xs">
          {[
            { id: "open", label: `Open (${counts.open})` },
            { id: "needs_reply", label: `Needs your reply (${counts.needs_reply})` },
            { id: "resolved", label: `Resolved (${counts.resolved})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 rounded-full font-medium transition-colors ${
                tab === item.id
                  ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm"
                  : "text-zinc-500 hover:text-zinc-900"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search my tickets..."
              aria-label="Search my tickets"
              className="pl-8 pr-3 py-1.5 text-xs rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-400"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Sort tickets"
            className="text-xs rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
          <button
            type="button"
            onClick={onRaiseTicket}
            className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#1C1D20] text-white dark:bg-white dark:text-zinc-900 px-4 py-1.5 rounded-full"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Raise a Ticket
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card p-12 text-center space-y-3">
          <Ticket className="w-8 h-8 text-zinc-300 dark:text-zinc-700 mx-auto" />
          <p className="text-sm text-zinc-500">
            {safe.length === 0 ? "You haven't raised any tickets yet." : "No tickets in this tab."}
          </p>
          <button
            type="button"
            onClick={onRaiseTicket}
            className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#1C1D20] text-white dark:bg-white dark:text-zinc-900 px-4 py-2 rounded-full"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Raise a Ticket
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((t) => (
            <button
              key={t.ticketId}
              type="button"
              onClick={() => onOpenTicket(t.ticketId)}
              className="card w-full p-4 text-left hover:border-zinc-400 transition-all flex items-start justify-between gap-3"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {t.hasUnreadReply && (
                    <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" aria-label="Unread reply" />
                  )}
                  <span className="font-mono text-xs font-semibold">{t.ticketId}</span>
                  <span className="text-[11px] capitalize text-zinc-500">
                    {String(t.category || "").replaceAll("_", " ")}
                  </span>
                  <span
                    className={`text-[10.5px] font-medium px-2 py-0.5 rounded-full ${
                      STATUS_BADGE[t.status] || "bg-zinc-100 text-zinc-700"
                    }`}
                  >
                    {String(t.status || "").replaceAll("_", " ")}
                  </span>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2">
                  {t.thread?.at(-1)?.text || t.suggestedReply}
                </p>
              </div>
              <span className="text-[10.5px] text-zinc-400 whitespace-nowrap shrink-0">
                {t.updatedAt ? new Date(t.updatedAt).toLocaleDateString() : ""}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
