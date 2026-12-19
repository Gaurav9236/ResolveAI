import React from "react";
import { PlusCircle, Ticket, AlertTriangle, ArrowRight, Clock } from "lucide-react";

const STATUS_BADGE = {
  waiting_for_information: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-500/30",
  pending_human_review: "bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-200 dark:border-indigo-500/30",
  escalated: "bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-500/15 dark:text-orange-200 dark:border-orange-500/30",
  approved: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:border-emerald-500/30",
  rejected: "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-200 dark:border-rose-500/30",
  ai_resolved: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:border-emerald-500/30",
};

export default function StudentHomeView({
  user,
  tickets,
  portalOutage,
  activeIncident,
  onRaiseTicket,
  onViewAll,
  onOpenTicket,
}) {
  const openCount = tickets.filter(
    (t) => !["approved", "rejected", "ai_resolved"].includes(t.status)
  ).length;
  const recent = tickets.slice(0, 3);

  return (
    <div className="space-y-6 max-w-4xl">
      {(portalOutage || activeIncident) && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 p-4 text-sm text-amber-900 dark:text-amber-200"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">
              We are aware of a portal issue{activeIncident?.id ? ` (${activeIncident.id})` : ""}
            </div>
            <p className="text-xs mt-0.5 opacity-90">
              Known issue — no need to send more details. Our IT team is actively investigating and will post updates here.
            </p>
          </div>
        </div>
      )}

      {/* Hero card */}
      <div className="card p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">
            Hi {user?.name?.split(" ")[0] || "there"}, how can we help?
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 max-w-lg">
            Raise a support ticket for billing, registration, admit cards, scholarships, or portal access and track replies here.
          </p>
          <div className="mt-4 inline-flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 px-3 py-1.5 rounded-full">
            <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>
              <strong>{openCount}</strong> open {openCount === 1 ? "ticket" : "tickets"}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onRaiseTicket}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-5 py-3 shadow-sm shadow-indigo-500/20 transition-colors shrink-0"
        >
          <PlusCircle className="w-4 h-4" />
          Raise a Ticket
        </button>
      </div>

      {/* Recent 3 Tickets */}
      <div className="card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Recent Tickets</h3>
          <button
            type="button"
            onClick={onViewAll}
            className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
          >
            View all <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        {recent.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <Ticket className="w-8 h-8 text-zinc-300 dark:text-zinc-700 mx-auto" />
            <p className="text-sm text-zinc-500">You have not raised any tickets yet.</p>
            <button
              type="button"
              onClick={onRaiseTicket}
              className="inline-flex items-center gap-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              Raise your first ticket
            </button>
          </div>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {recent.map((t) => (
              <button
                key={t.ticketId}
                type="button"
                onClick={() => onOpenTicket(t.ticketId)}
                className="w-full py-3 px-2 -mx-2 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50 rounded-lg transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold">{t.ticketId}</span>
                    <span className="text-xs text-zinc-500 capitalize">
                      {String(t.category || "").replaceAll("_", " ")}
                    </span>
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                        STATUS_BADGE[t.status] || "bg-zinc-100 text-zinc-700 border-zinc-200"
                      }`}
                    >
                      {String(t.status || "").replaceAll("_", " ")}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-1">
                    {t.suggestedReply}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-zinc-400 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
