import React, { useState } from "react";
import { Search, PlusCircle, Ticket } from "lucide-react";

const STATUS_BADGE = {
  waiting_for_information: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-500/30",
  pending_human_review: "bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-200 dark:border-indigo-500/30",
  escalated: "bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-500/15 dark:text-orange-200 dark:border-orange-500/30",
  approved: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:border-emerald-500/30",
  rejected: "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-200 dark:border-rose-500/30",
  ai_resolved: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:border-emerald-500/30",
};

export default function MyTicketsView({ tickets, onOpenTicket, onRaiseTicket }) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const q = search.trim().toLowerCase();
  const filtered = tickets.filter((t) => {
    if (statusFilter !== "all" && t.status !== statusFilter) return false;
    if (q) {
      const hay = `${t.ticketId} ${t.category} ${t.statusLabel} ${t.suggestedReply}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search my tickets..."
              aria-label="Search my tickets"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5"
          >
            <option value="all">All Statuses</option>
            <option value="waiting_for_information">Waiting for info</option>
            <option value="pending_human_review">Pending review</option>
            <option value="escalated">In progress</option>
            <option value="ai_resolved">Answered</option>
            <option value="approved">Approved</option>
            <option value="rejected">Closed</option>
          </select>
        </div>

        <button
          type="button"
          onClick={onRaiseTicket}
          className="inline-flex items-center gap-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-1.5 rounded-lg"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          Raise a Ticket
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="card p-12 text-center space-y-3">
          <Ticket className="w-8 h-8 text-zinc-300 dark:text-zinc-700 mx-auto" />
          <p className="text-sm text-zinc-500">
            {tickets.length === 0 ? "You haven't raised any tickets yet." : "No tickets match your filter."}
          </p>
          <button
            type="button"
            onClick={onRaiseTicket}
            className="inline-flex items-center gap-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Raise a Ticket
          </button>
        </div>
      ) : (
        <>
          <div className="card overflow-hidden hidden md:block">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/40 text-zinc-500 uppercase text-[11px]">
                  <th className="py-2.5 px-4 font-medium">Ticket ID</th>
                  <th className="py-2.5 px-4 font-medium">Category</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Last Update</th>
                  <th className="py-2.5 px-4 font-medium">Latest Reply</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {filtered.map((t) => (
                  <tr
                    key={t.ticketId}
                    tabIndex={0}
                    role="button"
                    onClick={() => onOpenTicket(t.ticketId)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onOpenTicket(t.ticketId);
                      }
                    }}
                    className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-semibold">{t.ticketId}</td>
                    <td className="py-3 px-4 capitalize">{String(t.category || "").replaceAll("_", " ")}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                          STATUS_BADGE[t.status] || "bg-zinc-100 text-zinc-700 border-zinc-200"
                        }`}
                      >
                        {String(t.status || "").replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-zinc-500 whitespace-nowrap">
                      {t.updatedAt ? new Date(t.updatedAt).toLocaleString() : "—"}
                    </td>
                    <td className="py-3 px-4 text-zinc-500 max-w-sm truncate">
                      {t.thread?.at(-1)?.text || t.suggestedReply}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 md:hidden">
            {filtered.map((t) => (
              <button
                key={t.ticketId}
                type="button"
                onClick={() => onOpenTicket(t.ticketId)}
                className="card w-full p-4 text-left space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold">{t.ticketId}</span>
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                      STATUS_BADGE[t.status] || "bg-zinc-100 text-zinc-700 border-zinc-200"
                    }`}
                  >
                    {String(t.status || "").replaceAll("_", " ")}
                  </span>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2">
                  {t.thread?.at(-1)?.text || t.suggestedReply}
                </p>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
