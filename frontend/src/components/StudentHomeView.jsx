import React from "react";
import {
  PlusCircle,
  Ticket,
  AlertTriangle,
  ArrowRight,
  Clock,
  CheckCircle2,
  FileText,
  CreditCard,
  GraduationCap,
  KeyRound,
  BookOpen,
} from "lucide-react";

const STATUS_BADGE = {
  waiting_for_information: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
  pending_human_review: "bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300",
  escalated: "bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300",
  approved: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
  rejected: "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300",
  ai_resolved: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
  resolved_by_student: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
};

const QUICK_HELP = [
  { id: "admit_card", label: "Admit card", desc: "Download or missing hall ticket", icon: FileText, text: "How can I download my admit card?" },
  { id: "registration", label: "Registration problem", desc: "Blocked course add or error", icon: BookOpen, text: "My registration is not working." },
  { id: "payment", label: "Payment issue", desc: "Duplicate charge or mismatch", icon: CreditCard, text: "I was charged twice for tuition." },
  { id: "scholarship", label: "Scholarship status", desc: "Check award or disbursement", icon: GraduationCap, text: "Can you check the status of my scholarship?" },
  { id: "account", label: "Can't sign in", desc: "Password reset or access help", icon: KeyRound, text: "I forgot my password and need help signing in." },
];

function firstSentence(text = "") {
  const flat = String(text).replace(/\s+/g, " ").trim();
  const match = flat.match(/^(.+?[.!?])(\s|$)/);
  return match ? match[1] : flat;
}

export default function StudentHomeView({
  user,
  tickets,
  portalOutage,
  activeIncident,
  onRaiseTicket,
  onRaiseWithTemplate,
  onViewAll,
  onOpenTicket,
}) {
  const safeTickets = Array.isArray(tickets) ? tickets : [];
  const needsReply = safeTickets.filter((t) => t.status === "waiting_for_information");
  const openCount = safeTickets.filter(
    (t) => !["approved", "rejected", "ai_resolved", "resolved_by_student", "resolved_by_incident"].includes(t.status)
  ).length;
  const recent = safeTickets.slice(0, 4);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* LEFT COLUMN (8 cols) */}
      <div className="lg:col-span-8 space-y-5">
        {/* Hero Greeting Card */}
        <div className="hero-charcoal rounded-[24px] p-6 sm:p-8 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-6 shadow-lg shadow-zinc-900/15">
          <div className="relative z-10">
            <h2 className="text-2xl font-semibold tracking-tight">
              Hi {user?.name?.split(" ")[0] || "there"}, how can we help?
            </h2>
            <p className="text-sm text-zinc-400 mt-1.5 max-w-lg">
              Raise a ticket for billing, registration, admit cards, scholarships, or portal access and track updates live.
            </p>
            <div className="mt-4 inline-flex items-center gap-2 text-xs text-zinc-200 bg-white/10 px-3 py-1.5 rounded-full border border-white/10">
              <Clock className="w-3.5 h-3.5" />
              <span>
                <strong>{openCount}</strong> open {openCount === 1 ? "ticket" : "tickets"}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onRaiseTicket}
            className="relative z-10 inline-flex items-center justify-center gap-2 rounded-full bg-white hover:bg-zinc-200 text-zinc-900 text-sm font-semibold px-6 py-3 shadow-md transition-colors shrink-0"
          >
            <PlusCircle className="w-4 h-4" />
            Raise a Ticket
          </button>
        </div>

        {/* Needs Your Reply Card (shown FIRST when tickets are waiting for information) */}
        {needsReply.length > 0 && (
          <div className="card p-5 border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-500/10 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                Needs your reply ({needsReply.length})
              </h3>
            </div>
            <div className="space-y-2">
              {needsReply.map((t) => (
                <button
                  key={t.ticketId}
                  type="button"
                  onClick={() => onOpenTicket(t.ticketId)}
                  className="w-full p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-amber-200/80 dark:border-amber-500/30 flex items-center justify-between gap-3 text-left hover:border-amber-400 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold">{t.ticketId}</span>
                      <span className="text-[11px] text-amber-800 dark:text-amber-300 font-medium">
                        Action needed
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-1 line-clamp-1">
                      {firstSentence(t.suggestedReply)}
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-amber-600 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Recent Tickets Card */}
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Recent Tickets</h3>
            <button
              type="button"
              onClick={onViewAll}
              className="text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:underline inline-flex items-center gap-1"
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
                className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#1C1D20] text-white dark:bg-white dark:text-zinc-900 px-4 py-2 rounded-full"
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
                  className="w-full py-3.5 px-2 -mx-2 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/40 rounded-xl transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {t.hasUnreadReply && (
                        <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" aria-label="Unread reply" />
                      )}
                      <span className="font-mono text-xs font-semibold">{t.ticketId}</span>
                      <span
                        className={`text-[10.5px] font-medium px-2 py-0.5 rounded-full ${
                          STATUS_BADGE[t.status] || "bg-zinc-100 text-zinc-700"
                        }`}
                      >
                        {String(t.status || "").replaceAll("_", " ")}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
                      {firstSentence(t.suggestedReply)}
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-zinc-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT COLUMN (4 cols) */}
      <div className="lg:col-span-4 space-y-5">
        {/* Portal Status Card */}
        <div
          className={`card p-5 space-y-2 ${
            portalOutage || activeIncident
              ? "border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-500/10"
              : "border-emerald-200/80 dark:border-emerald-500/20"
          }`}
        >
          <div className="flex items-center gap-2">
            {portalOutage || activeIncident ? (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <h3 className="text-sm font-semibold">
              {portalOutage || activeIncident ? "Portal Issue Active" : "Portal Operational"}
            </h3>
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
            {portalOutage || activeIncident
              ? "We are aware of a portal issue and our IT team is working on it. Known issue — no need to send more details."
              : "All student portal services are running normally right now."}
          </p>
        </div>

        {/* Quick-Help Template Cards */}
        <div className="card p-5 space-y-3">
          <h3 className="text-sm font-semibold">Quick Help</h3>
          <div className="space-y-2">
            {QUICK_HELP.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onRaiseWithTemplate?.(item.id, item.text)}
                  className="w-full p-3 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 hover:border-zinc-400 flex items-center gap-3 text-left transition-all"
                >
                  <div className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4 text-zinc-700 dark:text-zinc-200" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-zinc-500 truncate">{item.desc}</div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
