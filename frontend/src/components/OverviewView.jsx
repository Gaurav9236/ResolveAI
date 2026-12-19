import React, { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
} from "recharts";
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Play,
  RefreshCw,
  TrendingUp,
  Zap,
  CreditCard,
  Bug,
  FileText,
  GraduationCap,
  HelpCircle,
} from "lucide-react";

const TIMEFRAMES = ["Day", "Week", "Month", "Year"];

const CAT_ICON = {
  billing: CreditCard,
  technical: Bug,
  examination: FileText,
  scholarship: GraduationCap,
  registration: FileText,
  account_access: HelpCircle,
};

function RingProgress({ percent = 0 }) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 24;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped / 100);
  return (
    <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 60 60" className="w-16 h-16 -rotate-90" aria-hidden="true">
        <circle
          cx="30"
          cy="30"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          className="text-zinc-200 dark:text-zinc-800"
        />
        <circle
          cx="30"
          cy="30"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          className="text-[#787A82] dark:text-zinc-300 transition-all duration-700"
        />
      </svg>
      <span className="absolute text-xs font-bold text-zinc-900 dark:text-zinc-50 tabular-nums">
        {clamped}%
      </span>
    </div>
  );
}

export default function OverviewView({
  analytics,
  tickets,
  demos,
  activeIncident,
  onPostIncidentUpdate,
  onResolveIncident,
  onRunDemo,
  onOpenTicket,
  onNavigate,
}) {
  const safeTickets = (tickets || []).filter((t) => t && t.output && t.output.ticketId);
  const [timeframe, setTimeframe] = useState("Month");
  const [runningDemoId, setRunningDemoId] = useState(null);
  const [runningAll, setRunningAll] = useState(false);
  const [incidentMsg, setIncidentMsg] = useState("");
  const [incidentBusy, setIncidentBusy] = useState(false);

  // Interactive 5-day calendar strip centered on today
  const [dayOffset, setDayOffset] = useState(0);
  const [selectedDayIdx, setSelectedDayIdx] = useState(2);

  const calendarDays = useMemo(() => {
    const base = new Date();
    base.setDate(base.getDate() + dayOffset);
    const items = [];
    for (let i = -2; i <= 2; i += 1) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      items.push({
        label: d.toLocaleDateString(undefined, { weekday: "short" }),
        date: d.getDate(),
        full: d.toLocaleDateString(undefined, { month: "long", year: "numeric" }),
        iso: d.toISOString().slice(0, 10),
      });
    }
    return items;
  }, [dayOffset]);

  const monthHeading = calendarDays[2]?.full || "December 2026";
  const selectedIso = calendarDays[selectedDayIdx]?.iso;

  const filteredTickets = useMemo(() => {
    if (timeframe === "Year" || timeframe === "Month") return safeTickets;
    const now = Date.now();
    const cutoff =
      timeframe === "Day" ? now - 24 * 60 * 60 * 1000 : now - 7 * 24 * 60 * 60 * 1000;
    return safeTickets.filter((t) => {
      const ts = t.createdAt ? new Date(t.createdAt).getTime() : now;
      return ts >= cutoff;
    });
  }, [safeTickets, timeframe]);

  const openedMinAgo = activeIncident?.opened_at
    ? Math.max(0, Math.floor((Date.now() - new Date(activeIncident.opened_at).getTime()) / 60_000))
    : 0;

  async function triggerDemo(caseId) {
    setRunningDemoId(caseId);
    try {
      const res = await onRunDemo(caseId);
      if (res?.output?.ticketId) onOpenTicket(res.output.ticketId);
    } finally {
      setRunningDemoId(null);
    }
  }

  async function triggerAllDemos() {
    if (!demos?.length) return;
    setRunningAll(true);
    try {
      for (const demo of demos) {
        await onRunDemo(demo.caseId);
      }
    } finally {
      setRunningAll(false);
    }
  }

  async function handlePostUpdate() {
    if (!incidentMsg.trim() || !activeIncident || !onPostIncidentUpdate) return;
    setIncidentBusy(true);
    try {
      await onPostIncidentUpdate(activeIncident.id, incidentMsg.trim());
      setIncidentMsg("");
    } finally {
      setIncidentBusy(false);
    }
  }

  async function handleResolve() {
    if (!activeIncident || !onResolveIncident) return;
    setIncidentBusy(true);
    try {
      await onResolveIncident(activeIncident.id, "Portal services have been restored.");
    } finally {
      setIncidentBusy(false);
    }
  }

  // Real metrics derived strictly from /api/analytics & /api/tickets
  const total = analytics?.totalTickets ?? safeTickets.length;
  const automated = analytics?.automatedCount ?? 0;
  const needsHuman = analytics?.needsHumanCount ?? 0;
  const avgConfidence = analytics?.averageConfidence ?? 0;
  const pendingApprovals = analytics?.pendingApprovals ?? 0;
  const resolvedCount = (analytics?.routineResolved ?? 0) + (analytics?.byActionStatus?.approved ?? 0);
  const resolvedPct = total > 0 ? Math.round((resolvedCount / total) * 100) : 0;

  // Bar chart data by queue — peak bar rendered in cool slate gray (#86888E), others matte charcoal (#222326)
  const queueEntries = Object.entries(analytics?.byQueue || {});
  const chartData =
    queueEntries.length > 0
      ? queueEntries.map(([q, count]) => ({
          name: q.replace("_support", "").replace("_review", ""),
          count,
        }))
      : [
          { name: "billing", count: 0 },
          { name: "reg", count: 0 },
          { name: "it", count: 0 },
          { name: "exam", count: 0 },
          { name: "schol", count: 0 },
          { name: "general", count: 0 },
        ];
  const maxBar = Math.max(0, ...chartData.map((d) => d.count));

  const recentRows = filteredTickets.slice(0, 6);
  const ticketsOnSelectedDay = selectedIso
    ? safeTickets.filter((t) => (t.createdAt || "").slice(0, 10) === selectedIso).length
    : 0;

  return (
    <div className="space-y-5">
      {/* Top Filter Pills Row (matches reference) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(demos || []).slice(0, 5).map((demo) => (
            <button
              key={demo.caseId}
              type="button"
              disabled={runningDemoId === demo.caseId}
              onClick={() => triggerDemo(demo.caseId)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium bg-white dark:bg-[#17171a] border border-zinc-200/80 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-[#1C1D20] hover:text-white hover:border-[#1C1D20] dark:hover:bg-white dark:hover:text-zinc-900 transition-all disabled:opacity-50"
              title={`Run Demo ${demo.caseId}: ${demo.title}`}
            >
              <Play className="w-2.5 h-2.5" />
              Demo {demo.caseId}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <div className="inline-flex items-center gap-1">
            {TIMEFRAMES.map((tf) => {
              const active = timeframe === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                    active
                      ? "bg-[#787A82] text-white shadow-sm"
                      : "bg-white dark:bg-[#17171a] text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white border border-zinc-200/70 dark:border-zinc-800"
                  }`}
                >
                  {tf}
                </button>
              );
            })}
          </div>
          <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-white dark:bg-[#17171a] border border-zinc-200/70 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300">
            <Calendar className="w-3.5 h-3.5 text-zinc-400" />
            <span>
              {new Date().toLocaleDateString(undefined, {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </span>
          </div>
        </div>
      </div>

      {/* Active Auto-Detected Incident Banner */}
      {activeIncident && (
        <div
          role="alert"
          className="card p-4 sm:p-5 border-rose-300 dark:border-rose-500/40 bg-rose-50/90 dark:bg-rose-500/10 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-rose-800 dark:text-rose-200">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <div>
                <div className="text-sm font-semibold">
                  Portal incident · {activeIncident.ticketIds?.length || 0} tickets · opened {openedMinAgo} min ago
                </div>
                <div className="text-[11px] opacity-80 font-mono">
                  {activeIncident.id} · source: {activeIncident.source}
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={incidentBusy}
              onClick={handleResolve}
              className="text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-1.5 rounded-full disabled:opacity-60"
            >
              Resolve incident
            </button>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={incidentMsg}
              onChange={(e) => setIncidentMsg(e.target.value)}
              placeholder="Post a simulated bulk update to all linked tickets..."
              className="flex-1 text-xs rounded-full border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-zinc-950 px-4 py-2 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
            <button
              type="button"
              disabled={incidentBusy || !incidentMsg.trim()}
              onClick={handlePostUpdate}
              className="text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 rounded-full disabled:opacity-50"
            >
              Post update (Simulated)
            </button>
          </div>
        </div>
      )}

      {/* 4 KPI Stat Cards (1st Card = Hero Matte Charcoal!) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="hero-charcoal rounded-[22px] p-5 text-white shadow-lg shadow-zinc-900/15 flex flex-col justify-between min-h-[118px]">
          <div className="relative z-10 text-xs font-medium text-zinc-400">
            Total Tickets
          </div>
          <div className="relative z-10 mt-2">
            <div className="text-3xl font-bold tracking-tight tabular-nums">{total}</div>
            <div className="inline-flex items-center gap-1 text-[11px] text-emerald-400 mt-1.5">
              <TrendingUp className="w-3 h-3" />
              <span>{resolvedCount} resolved</span>
            </div>
          </div>
        </div>

        <div className="card p-5 flex flex-col justify-between min-h-[118px]">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Auto-Resolved
          </div>
          <div className="mt-2">
            <div className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-white tabular-nums">
              {automated}
            </div>
            <div className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 mt-1.5">
              <TrendingUp className="w-3 h-3" />
              <span>{resolvedPct}% of total</span>
            </div>
          </div>
        </div>

        <div className="card p-5 flex flex-col justify-between min-h-[118px]">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Needs Human
          </div>
          <div className="mt-2">
            <div className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-white tabular-nums">
              {needsHuman}
            </div>
            <div className="text-[11px] text-zinc-500 mt-1.5">
              {pendingApprovals} pending approval
            </div>
          </div>
        </div>

        <div className="card p-5 flex flex-col justify-between min-h-[118px]">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Avg. Confidence
          </div>
          <div className="mt-2">
            <div className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-white tabular-nums">
              {avgConfidence}%
            </div>
            <div className="text-[11px] text-zinc-500 mt-1.5">
              {analytics?.guardrailTriggeredCount ?? 0} guardrail blocks
            </div>
          </div>
        </div>
      </div>

      {/* Middle Row: Pill Bar Chart (8 cols) + Interactive Calendar & Ring Card (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Thick Rounded Pill Bar Chart */}
        <div className="card p-6 lg:col-span-8 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                Tickets by Queue
              </h2>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Live distribution across canonical routing queues
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={runningAll || !demos?.length}
                onClick={triggerAllDemos}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-[#1C1D20] hover:bg-black text-white dark:bg-white dark:text-zinc-900 transition-colors disabled:opacity-60"
              >
                <Zap className="w-3 h-3" />
                {runningAll ? "Running..." : "Run 5 Demos"}
              </button>
              <button
                type="button"
                aria-label="Open Analytics"
                onClick={() => onNavigate("analytics")}
                className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center text-zinc-700 dark:text-zinc-200 transition-colors"
              >
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="h-[230px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} barSize={38}>
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 12, fill: "#71717A" }}
                  dy={8}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: "#A1A1AA" }}
                  width={26}
                />
                <Tooltip
                  cursor={{ fill: "rgba(24,24,27,0.04)", radius: 10 }}
                  contentStyle={{
                    borderRadius: "14px",
                    border: "1px solid #e4e4e7",
                    fontSize: "12px",
                    boxShadow: "0 8px 24px rgba(0,0,0,0.08)",
                  }}
                />
                <Bar dataKey="count" radius={[12, 12, 12, 12]}>
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.name}
                      fill={
                        maxBar > 0 && entry.count === maxBar
                          ? "#86888E"
                          : "#202124"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right Stack: Mini Interactive Calendar + Resolution Ring */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          {/* Interactive 5-Day Week Strip */}
          <div className="card p-5 flex-1 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-4">
              <button
                type="button"
                aria-label="Previous days"
                onClick={() => setDayOffset((o) => o - 1)}
                className="w-7 h-7 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center text-zinc-500 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {monthHeading}
              </span>
              <button
                type="button"
                aria-label="Next days"
                onClick={() => setDayOffset((o) => o + 1)}
                className="w-7 h-7 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center text-zinc-500 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1.5 text-center my-auto">
              {calendarDays.map((day, idx) => {
                const active = idx === selectedDayIdx;
                return (
                  <button
                    key={day.iso}
                    type="button"
                    onClick={() => setSelectedDayIdx(idx)}
                    className={`flex flex-col items-center justify-center py-3 rounded-2xl transition-all ${
                      active
                        ? "bg-[#7D7F86] text-white shadow-lg shadow-zinc-500/25 scale-[1.04]"
                        : "hover:bg-zinc-100 dark:hover:bg-zinc-800/70 text-zinc-600 dark:text-zinc-400"
                    }`}
                  >
                    <span
                      className={`text-[11px] font-medium ${
                        active ? "text-zinc-100" : "text-zinc-400"
                      }`}
                    >
                      {day.label}
                    </span>
                    <span
                      className={`text-sm font-bold mt-2 tabular-nums ${
                        active ? "text-white" : "text-zinc-900 dark:text-zinc-100"
                      }`}
                    >
                      {day.date}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="text-[11px] text-center text-zinc-400 mt-3">
              {ticketsOnSelectedDay} ticket{ticketsOnSelectedDay === 1 ? "" : "s"} logged on{" "}
              <span className="font-medium text-zinc-600 dark:text-zinc-300">
                {calendarDays[selectedDayIdx]?.label} {calendarDays[selectedDayIdx]?.date}
              </span>
            </div>
          </div>

          {/* Horizontal Resolution Growth Ring Card */}
          <div className="card p-5 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Resolution rate
              </h3>
              <div className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 mt-1">
                <TrendingUp className="w-3 h-3" />
                <span>
                  {resolvedCount} of {total} tickets resolved
                </span>
              </div>
            </div>
            <RingProgress percent={resolvedPct} />
          </div>
        </div>
      </div>

      {/* Bottom Full-Width Table Card: Recent Tickets */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100 dark:border-zinc-800/80">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Recent Tickets
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Run all 5 demos"
              disabled={runningAll || !demos?.length}
              onClick={triggerAllDemos}
              className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${runningAll ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              aria-label="View all tickets"
              onClick={() => onNavigate("tickets")}
              className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300 transition-colors"
            >
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {recentRows.length === 0 ? (
          <div className="py-12 px-6 text-center text-xs text-zinc-400">
            No tickets yet in this window. Click <strong>Run 5 Demos</strong> or one of the Demo pills above to populate live data.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-zinc-50/80 dark:bg-zinc-900/50 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                  <th className="py-3 px-6">Issue Category</th>
                  <th className="py-3 px-4">Queue</th>
                  <th className="py-3 px-4">Ticket ID</th>
                  <th className="py-3 px-4">Confidence</th>
                  <th className="py-3 px-6 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 text-xs">
                {recentRows.map((t) => {
                  const o = t.output;
                  const Icon = CAT_ICON[o.category] || HelpCircle;
                  const isPending = o.actionStatus === "pending_approval";
                  const isApproved = o.actionStatus === "approved";
                  return (
                    <tr
                      key={o.ticketId}
                      onClick={() => onOpenTicket(o.ticketId)}
                      className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-6">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 flex items-center justify-center shrink-0">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="font-semibold text-zinc-900 dark:text-zinc-100 capitalize">
                              {o.category.replaceAll("_", " ")}
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate max-w-[220px]">
                              {t.rawText}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-zinc-600 dark:text-zinc-300 font-medium">
                        {o.destinationQueue.replaceAll("_", " ")}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-semibold text-zinc-700 dark:text-zinc-300">
                        #{o.ticketId}
                      </td>
                      <td className="py-3.5 px-4 font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">
                        {o.confidence}%
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <span
                          className={`inline-flex items-center px-3 py-1 rounded-full text-[11px] font-medium ${
                            isApproved
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300"
                              : isPending
                              ? "bg-[#1C1D20] text-white dark:bg-white dark:text-zinc-900"
                              : o.needsHuman
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                              : "bg-[#7D7F86] text-white"
                          }`}
                        >
                          {isApproved
                            ? "Approved"
                            : isPending
                            ? "Review"
                            : o.needsHuman
                            ? "Escalated"
                            : "Resolved"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
