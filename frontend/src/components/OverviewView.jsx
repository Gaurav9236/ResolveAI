import React, { useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  Tooltip,
  Cell,
} from "recharts";
import {
  AlertTriangle,
  ArrowUpRight,
  Play,
  Zap,
  RefreshCw,
  HelpCircle,
  Bug,
  CreditCard,
  GraduationCap,
  FileText,
  MoreHorizontal,
} from "lucide-react";

function SemiGauge({ percent = 0, centerValue, centerLabel, subLabel }) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 74;
  const cx = 100;
  const cy = 92;
  const circumference = Math.PI * r;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div className="relative w-full max-w-[220px] mx-auto">
      <svg viewBox="0 0 200 108" className="w-full overflow-visible" aria-hidden="true">
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="12"
          strokeLinecap="round"
          className="text-zinc-200/80 dark:text-zinc-800"
        />
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="#1D4ED8"
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: "stroke-dashoffset 0.7s ease-out" }}
        />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center leading-tight">
        {subLabel && (
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            {subLabel}
          </div>
        )}
        <div className="text-4xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 tabular-nums mt-0.5">
          {centerValue}
        </div>
        {centerLabel && (
          <div className="text-[11px] text-zinc-400 mt-0.5">{centerLabel}</div>
        )}
      </div>
    </div>
  );
}

const CAT_ICON = {
  billing: CreditCard,
  technical: Bug,
  examination: FileText,
  scholarship: GraduationCap,
  registration: FileText,
  account_access: HelpCircle,
};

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
  onStartGuidedDemo,
}) {
  const safeTickets = (tickets || []).filter((t) => t && t.output && t.output.ticketId);
  const [runningDemoId, setRunningDemoId] = useState(null);
  const [runningAll, setRunningAll] = useState(false);
  const [incidentMsg, setIncidentMsg] = useState("");
  const [incidentBusy, setIncidentBusy] = useState(false);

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

  // Real metrics derived strictly from backend /api/analytics & /api/tickets
  const total = analytics?.totalTickets ?? safeTickets.length;
  const lowCount = analytics?.byUrgency?.low ?? 0;
  const medCount = analytics?.byUrgency?.medium ?? 0;
  const highCritCount = (analytics?.byUrgency?.high ?? 0) + (analytics?.byUrgency?.critical ?? 0);
  const automated = analytics?.automatedCount ?? 0;
  const resolvedPct = total > 0 ? Math.round(((analytics?.routineResolved ?? automated) / total) * 100) : 0;
  const escalatedPct = analytics?.humanReviewRate ?? 0;
  const resolvedCount = (analytics?.routineResolved ?? 0) + (analytics?.byActionStatus?.approved ?? 0);
  const pendingCount = analytics?.pendingApprovals ?? 0;
  const avgConfidence = analytics?.averageConfidence ?? 0;

  // Traffic Activity bars by canonical queue (highest bar highlighted in cobalt blue)
  const queueEntries = Object.entries(analytics?.byQueue || {});
  const trafficData =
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
  const maxTraffic = Math.max(0, ...trafficData.map((d) => d.count));

  // Top 3 real categories for "Reasons for Support Requests"
  const catEntries = Object.entries(analytics?.byCategory || {})
    .sort((a, b) => b[1] - a[1]);
  const topCats = [
    catEntries[0] || ["billing", 0],
    catEntries[1] || ["registration", 0],
    catEntries[2] || ["examination", 0],
  ];

  const feedItems = safeTickets.slice(0, 4);

  return (
    <div className="space-y-5">
      {/* Active Auto-Detected Incident Banner */}
      {activeIncident && (
        <div
          role="alert"
          className="card p-4 sm:p-5 border-rose-300 dark:border-rose-500/40 bg-rose-50/80 dark:bg-rose-500/10 space-y-3"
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
              className="text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 rounded-xl disabled:opacity-60"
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
              className="flex-1 text-xs rounded-xl border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-zinc-950 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
            <button
              type="button"
              disabled={incidentBusy || !incidentMsg.trim()}
              onClick={handlePostUpdate}
              className="text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-2 rounded-xl disabled:opacity-50"
            >
              Post update (Simulated)
            </button>
          </div>
        </div>
      )}

      {/* Main AgentOps-Style Bento Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* LEFT COLUMN (4 cols) */}
        <div className="xl:col-span-4 flex flex-col gap-4">
          {/* Overview Panel Hero Card */}
          <div className="card p-6 flex flex-col justify-between gap-6">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 leading-tight">
                  ResolveAI
                  <span className="block font-normal text-zinc-400 dark:text-zinc-500">
                    Overview Panel
                  </span>
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-2 max-w-[240px]">
                  Real-time snapshot of deterministic triage, escalations, and policy guardrails.
                </p>
              </div>
              <button
                type="button"
                aria-label="Open Analytics"
                onClick={() => onNavigate("analytics")}
                className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300 transition-colors"
              >
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>

            {/* 3-tier breakdown matching reference */}
            <div className="grid grid-cols-3 gap-2 pt-1">
              <div>
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                  <span className="w-2 h-2 rounded-full bg-blue-600" />
                  Low
                </div>
                <div className="text-xl font-semibold tabular-nums mt-0.5">{lowCount}</div>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                  <span className="w-2 h-2 rounded-full bg-blue-300" />
                  Medium
                </div>
                <div className="text-xl font-semibold tabular-nums mt-0.5">{medCount}</div>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                  <span className="w-2 h-2 rounded-full bg-zinc-300 dark:bg-zinc-600" />
                  Urgent
                </div>
                <div className="text-xl font-semibold tabular-nums mt-0.5">{highCritCount}</div>
              </div>
            </div>

            <div className="pt-2">
              <SemiGauge
                percent={total > 0 ? resolvedPct : 0}
                subLabel={`${resolvedPct}% Automated`}
                centerValue={total}
                centerLabel="Total Tickets"
              />
            </div>
          </div>

          {/* Live Issue Feed Card */}
          <div className="card p-5 flex-1">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-medium text-zinc-900 dark:text-zinc-100">
                Live Issue <span className="text-zinc-400 font-normal">Feed</span>
              </h3>
              <button
                type="button"
                aria-label="View all tickets"
                onClick={() => onNavigate("tickets")}
                className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300"
              >
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>

            {feedItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-400">
                No tickets yet — click <strong>Run All 5 Demos</strong> below.
              </div>
            ) : (
              <div className="space-y-2.5">
                {feedItems.map((t) => {
                  const Icon = CAT_ICON[t.output.category] || HelpCircle;
                  return (
                    <button
                      key={t.output.ticketId}
                      type="button"
                      onClick={() => onOpenTicket(t.output.ticketId)}
                      className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-zinc-50/90 dark:bg-zinc-950/60 border border-zinc-200/60 dark:border-zinc-800 hover:border-blue-300 dark:hover:border-blue-500/40 text-left transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 capitalize truncate">
                            {t.output.category.replaceAll("_", " ")}
                          </div>
                          <div className="text-[11px] font-mono text-zinc-500 truncate">
                            ID: #{t.output.ticketId}
                          </div>
                        </div>
                      </div>
                      <MoreHorizontal className="w-4 h-4 text-zinc-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (8 cols) */}
        <div className="xl:col-span-8 flex flex-col gap-4">
          {/* Top 3 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="card p-5 flex flex-col justify-between min-h-[112px]">
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Total Incoming Tickets
              </div>
              <div className="flex items-baseline gap-2 mt-3">
                <span className="text-3xl font-semibold tracking-tight tabular-nums">{total}</span>
                <span className="text-[11px] font-medium text-emerald-600">Live</span>
              </div>
            </div>

            <div className="card p-5 flex flex-col justify-between min-h-[112px]">
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Avg. Classification Confidence
              </div>
              <div className="flex items-baseline gap-1 mt-3">
                <span className="text-3xl font-semibold tracking-tight tabular-nums">
                  {avgConfidence}
                </span>
                <span className="text-lg text-zinc-400 font-normal">%</span>
              </div>
            </div>

            <div className="card p-5 flex flex-col justify-between min-h-[112px]">
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Guardrails &amp; Injections
              </div>
              <div className="flex items-baseline gap-1 mt-3">
                <span className="text-3xl font-semibold tracking-tight tabular-nums">
                  {analytics?.injectionDetectedCount ?? 0}
                </span>
                <span className="text-sm text-zinc-400 font-normal">
                  flagged · {analytics?.guardrailTriggeredCount ?? 0} blocked
                </span>
              </div>
            </div>
          </div>

          {/* Middle Hero Bar Chart: Support Traffic Activity */}
          <div className="card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Support Traffic Activity
                </h3>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-3xl font-semibold tracking-tight tabular-nums">
                    {total}
                  </span>
                  <span className="text-xs text-zinc-400">tickets routed across queues</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {onStartGuidedDemo && (
                  <button
                    type="button"
                    onClick={onStartGuidedDemo}
                    className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 text-blue-600" />
                    2-min Tour
                  </button>
                )}
                <button
                  type="button"
                  disabled={runningAll || !demos?.length}
                  onClick={triggerAllDemos}
                  className="inline-flex items-center gap-1.5 text-xs font-medium bg-[#1D4ED8] hover:bg-[#1E40AF] text-white px-3.5 py-1.5 rounded-xl shadow-sm shadow-blue-600/20 disabled:opacity-60 transition-colors"
                >
                  <Zap className="w-3.5 h-3.5" />
                  {runningAll ? "Running..." : "Run All 5 Demos"}
                </button>
              </div>
            </div>

            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trafficData} barCategoryGap="24%">
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "#71717A" }}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(29,78,216,0.06)" }}
                    contentStyle={{
                      borderRadius: "10px",
                      border: "1px solid #e4e4e7",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="count" radius={[8, 8, 4, 4]}>
                    {trafficData.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={
                          maxTraffic > 0 && entry.count === maxTraffic
                            ? "#1D4ED8"
                            : "#E5E7EB"
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Bottom 2-Card Row: Reasons for Support Requests + Resolution Status */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 flex-1">
            {/* Reasons for Support Requests */}
            <div className="card p-5 md:col-span-7 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Reasons for Support Requests
                </h3>
                <button
                  type="button"
                  aria-label="Open Analytics"
                  onClick={() => onNavigate("analytics")}
                  className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300"
                >
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-4">
                {topCats.map(([cat, count], idx) => (
                  <div key={cat}>
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 capitalize truncate">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          idx === 0
                            ? "bg-blue-600"
                            : idx === 1
                            ? "bg-blue-300"
                            : "bg-zinc-300 dark:bg-zinc-600"
                        }`}
                      />
                      {cat.replaceAll("_", " ")}
                    </div>
                    <div className="text-2xl font-semibold tabular-nums mt-1">{count}</div>
                  </div>
                ))}
              </div>

              {/* Clean mini proportional bars matching reference */}
              <div className="grid grid-cols-6 gap-2.5 items-end h-14 pt-2">
                {trafficData.slice(0, 6).map((d) => {
                  const pct = maxTraffic > 0 ? Math.max(16, Math.round((d.count / maxTraffic) * 100)) : 20;
                  return (
                    <div key={d.name} className="flex flex-col items-center gap-1 h-full justify-end">
                      <div className="w-full bg-zinc-100 dark:bg-zinc-800 rounded-md h-full flex items-end overflow-hidden">
                        <div
                          className="w-full bg-[#1D4ED8] rounded-md transition-all duration-500"
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Resolution Status Semi-Gauge */}
            <div className="card p-5 md:col-span-5 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Resolution Status
                </h3>
                <button
                  type="button"
                  aria-label="Open Review Queue"
                  onClick={() => onNavigate("review")}
                  className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300"
                >
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>

              <SemiGauge
                percent={escalatedPct}
                centerValue={`${escalatedPct}%`}
                centerLabel="Escalated"
              />

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                    <span className="w-2 h-2 rounded-full bg-blue-600" />
                    Resolved
                  </div>
                  <div className="text-lg font-semibold tabular-nums mt-0.5">{resolvedCount}</div>
                </div>
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                    <span className="w-2 h-2 rounded-full bg-zinc-300 dark:bg-zinc-600" />
                    Pending
                  </div>
                  <div className="text-lg font-semibold tabular-nums mt-0.5">{pendingCount}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Compact 5 Demo Scenarios Strip (keeps all hackathon demos 1 click away) */}
      <div className="card p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Quick Live Pipeline Demos (<span className="font-mono">POST /api/demo/:caseId</span>)
          </div>
          <RefreshCw className={`w-3.5 h-3.5 text-zinc-400 ${runningAll ? "animate-spin" : ""}`} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {(demos || []).map((demo) => (
            <button
              key={demo.caseId}
              type="button"
              disabled={runningDemoId === demo.caseId}
              onClick={() => triggerDemo(demo.caseId)}
              className="group text-left p-3 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/50 hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-500/10 transition-all disabled:opacity-60"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                  Demo {demo.caseId}
                </span>
                <Play className="w-3 h-3 text-zinc-400 group-hover:text-blue-600" />
              </div>
              <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 mt-1 line-clamp-1">
                {demo.title}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
