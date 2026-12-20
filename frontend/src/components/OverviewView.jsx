import React, { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Play,
  RefreshCw,
  Zap,
  Clock,
  EyeOff,
  Eye,
} from "lucide-react";
import CountdownChip from "./CountdownChip.jsx";

const TIMEFRAMES = ["Day", "Week", "Month", "Year"];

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
  const [timeframe, setTimeframe] = useState("Month");
  const [hideDemo, setHideDemo] = useState(false);
  const [demoToolsOpen, setDemoToolsOpen] = useState(false);
  const [selectedQueue, setSelectedQueue] = useState(null);
  const [dayFilterIso, setDayFilterIso] = useState(null);
  const [runningDemoId, setRunningDemoId] = useState(null);
  const [runningAll, setRunningAll] = useState(false);
  const [incidentMsg, setIncidentMsg] = useState("");
  const [incidentBusy, setIncidentBusy] = useState(false);
  const [dayOffset, setDayOffset] = useState(0);

  const safeTickets = (tickets || []).filter((t) => t && t.output && t.output.ticketId);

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

  // REAL client-aligned filtering by timeframe, hideDemo, calendar day, and clicked queue
  const filteredTickets = useMemo(() => {
    const now = Date.now();
    const cutoff =
      timeframe === "Day"
        ? now - 24 * 60 * 60 * 1000
        : timeframe === "Week"
        ? now - 7 * 24 * 60 * 60 * 1000
        : timeframe === "Month"
        ? now - 30 * 24 * 60 * 60 * 1000
        : 0;
    return safeTickets.filter((t) => {
      if (hideDemo && t.isDemo) return false;
      const iso = String(t.audit?.createdAt || t.createdAt || "");
      const ts = iso ? new Date(iso).getTime() : now;
      if (dayFilterIso) {
        if (iso.slice(0, 10) !== dayFilterIso) return false;
      } else if (cutoff > 0 && ts < cutoff) {
        return false;
      }
      if (selectedQueue && t.output.destinationQueue !== selectedQueue) return false;
      return true;
    });
  }, [safeTickets, timeframe, hideDemo, dayFilterIso, selectedQueue]);

  // Exact single-source KPI math (each rate uses its OWN numerator & denominator!)
  const kpis = useMemo(() => {
    const total = filteredTickets.length;
    let autoResolved = 0;
    let resolvedTotal = 0;
    let pendingApprovals = 0;
    let slaAtRisk = 0;
    let slaBreached = 0;
    let assignedCount = 0;
    let firstRespSum = 0;
    let firstRespN = 0;
    const queueMap = {};
    const nowMs = Date.now();

    for (const t of filteredTickets) {
      const o = t.output;
      const q = o.destinationQueue;
      if (!queueMap[q]) {
        queueMap[q] = { queue: q, name: q.replaceAll("_support", "").replaceAll("_review", ""), count: 0, openCount: 0, oldestAgeMin: 0, slaBreached: 0, slaAtRisk: 0 };
      }
      queueMap[q].count++;

      if (!o.needsHuman && o.actionStatus === "none") autoResolved++;
      if (o.actionStatus === "approved" || (!o.needsHuman && o.actionStatus === "none") || t.status === "resolved_by_student") {
        resolvedTotal++;
      }
      if (o.actionStatus === "pending_approval") pendingApprovals++;
      if (t.slaState === "at_risk") slaAtRisk++;
      if (t.slaState === "breached") slaBreached++;
      if (t.assignedTo) assignedCount++;

      const createdMs = new Date(t.audit?.createdAt || t.createdAt || nowMs).getTime();
      if (t.firstReviewerReplyAt) {
        firstRespSum += Math.max(0, (new Date(t.firstReviewerReplyAt).getTime() - createdMs) / 60_000);
        firstRespN++;
      }

      const isClosed = ["approved", "rejected", "resolved_by_student"].includes(t.status);
      if (!isClosed) {
        queueMap[q].openCount++;
        const ageMin = Math.max(0, Math.round((nowMs - createdMs) / 60_000));
        if (ageMin > queueMap[q].oldestAgeMin) queueMap[q].oldestAgeMin = ageMin;
        if (t.slaState === "breached") queueMap[q].slaBreached++;
        if (t.slaState === "at_risk") queueMap[q].slaAtRisk++;
      }
    }

    const deflectionRate = total ? Math.round((autoResolved / total) * 100) : 0;
    const resolvedRate = total ? Math.round((resolvedTotal / total) * 100) : 0;
    const avgFirstResp = firstRespN ? (firstRespSum / firstRespN).toFixed(1) : null;
    return {
      total,
      autoResolved,
      resolvedTotal,
      deflectionRate,
      resolvedRate,
      pendingApprovals,
      slaAtRisk,
      slaBreached,
      assignedCount,
      avgFirstResp,
      queues: Object.values(queueMap).sort((a, b) => b.count - a.count),
    };
  }, [filteredTickets]);

  // "Needs attention now" sorted by SLA remaining / urgency
  const attentionItems = useMemo(() => {
    return filteredTickets
      .filter(
        (t) =>
          !["approved", "rejected", "resolved_by_student"].includes(t.status) &&
          (t.slaState === "breached" ||
            t.slaState === "at_risk" ||
            ["critical", "high"].includes(t.output.urgency) ||
            t.studentRepliedAt ||
            t.output.actionStatus === "pending_approval")
      )
      .sort((a, b) => {
        const sa = typeof a.slaRemainingMinutes === "number" ? a.slaRemainingMinutes : Infinity;
        const sb = typeof b.slaRemainingMinutes === "number" ? b.slaRemainingMinutes : Infinity;
        return sa - sb;
      })
      .slice(0, 6);
  }, [filteredTickets]);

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
      for (const demo of demos) await onRunDemo(demo.caseId);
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

  return (
    <div className="space-y-5">
      {/* Top Ops Toolbar: Filters + Hide Demo + Collapsible Demo Tools */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 bg-white dark:bg-[#17171a] border border-zinc-200/80 dark:border-zinc-800 p-1 rounded-full">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => {
                  setTimeframe(tf);
                  setDayFilterIso(null);
                }}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                  timeframe === tf && !dayFilterIso
                    ? "bg-[#1C1D20] text-white dark:bg-white dark:text-zinc-900"
                    : "text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setHideDemo((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              hideDemo
                ? "bg-amber-100 border-amber-300 text-amber-900 dark:bg-amber-500/20 dark:border-amber-500/40 dark:text-amber-200"
                : "bg-white dark:bg-[#17171a] border-zinc-200/80 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300"
            }`}
          >
            {hideDemo ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {hideDemo ? "Demo tickets hidden" : "Hide demo tickets"}
          </button>

          {selectedQueue && (
            <button
              type="button"
              onClick={() => setSelectedQueue(null)}
              className="text-xs px-3 py-1.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200"
            >
              Queue: {selectedQueue.replaceAll("_", " ")} ✕
            </button>
          )}
          {dayFilterIso && (
            <button
              type="button"
              onClick={() => setDayFilterIso(null)}
              className="text-xs px-3 py-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200"
            >
              Date: {dayFilterIso} ✕
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setDemoToolsOpen((o) => !o)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-white dark:bg-[#17171a] border border-zinc-200 dark:border-zinc-800 hover:border-zinc-400"
        >
          <Zap className="w-3.5 h-3.5" />
          Demo tools
          {demoToolsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Collapsible Demo Tools Panel */}
      {demoToolsOpen && (
        <div className="card p-4 flex flex-wrap items-center justify-between gap-3 animate-fade-in">
          <div className="flex flex-wrap gap-1.5">
            {(demos || []).map((demo) => (
              <button
                key={demo.caseId}
                type="button"
                disabled={runningDemoId === demo.caseId}
                onClick={() => triggerDemo(demo.caseId)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 hover:bg-[#1C1D20] hover:text-white transition-colors"
              >
                <Play className="w-3 h-3" />
                Demo {demo.caseId}: {demo.title}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            {onStartGuidedDemo && (
              <button
                type="button"
                onClick={onStartGuidedDemo}
                className="text-xs font-medium px-3.5 py-1.5 rounded-full border border-zinc-300 dark:border-zinc-700"
              >
                Guided tour
              </button>
            )}
            <button
              type="button"
              disabled={runningAll || !demos?.length}
              onClick={triggerAllDemos}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#1C1D20] text-white dark:bg-white dark:text-zinc-900 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${runningAll ? "animate-spin" : ""}`} />
              {runningAll ? "Running..." : "Run 5 Demos"}
            </button>
          </div>
        </div>
      )}

      {/* Active Incident Banner */}
      {activeIncident && (
        <div role="alert" className="card p-4 border-rose-300 dark:border-rose-500/40 bg-rose-50/90 dark:bg-rose-500/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-rose-800 dark:text-rose-200 text-sm font-semibold">
              <AlertTriangle className="w-4 h-4" />
              Portal incident · {activeIncident.ticketIds?.length || 0} tickets · opened {openedMinAgo}m ago
            </div>
            <button
              type="button"
              disabled={incidentBusy}
              onClick={handleResolve}
              className="text-xs font-semibold bg-emerald-600 text-white px-3.5 py-1.5 rounded-full"
            >
              Resolve incident
            </button>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={incidentMsg}
              onChange={(e) => setIncidentMsg(e.target.value)}
              placeholder="Simulated bulk update to linked tickets..."
              className="flex-1 text-xs rounded-full border border-rose-200 bg-white dark:bg-zinc-950 px-4 py-2"
            />
            <button
              type="button"
              disabled={incidentBusy || !incidentMsg.trim()}
              onClick={handlePostUpdate}
              className="text-xs font-medium bg-rose-600 text-white px-4 py-2 rounded-full"
            >
              Post update (Sim)
            </button>
          </div>
        </div>
      )}

      {/* Needs Attention Now */}
      <div className="card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            Needs attention now ({attentionItems.length})
          </h2>
          <button
            type="button"
            onClick={() => onNavigate("review")}
            className="text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:underline"
          >
            Open Review Queue →
          </button>
        </div>
        {attentionItems.length === 0 ? (
          <p className="text-xs text-zinc-400 py-3">All clear — no breached SLAs, urgent items, or pending approvals in this filter.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {attentionItems.map((t) => (
              <div
                key={t.output.ticketId}
                className="p-3 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 flex flex-col justify-between gap-2"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold">{t.output.ticketId}</span>
                    {t.slaState && (
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                          t.slaState === "breached"
                            ? "bg-rose-600 text-white"
                            : t.slaState === "at_risk"
                            ? "bg-amber-200 text-amber-900"
                            : "bg-zinc-200 text-zinc-700"
                        }`}
                      >
                        SLA {t.slaState.replaceAll("_", " ")}
                      </span>
                    )}
                    {t.studentRepliedAt && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                        Replied
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-500 line-clamp-1">{t.audit?.sanitizedText}</p>
                  <CountdownChip deadlineAt={t.output.deadlineAt} evidence={t.output.deadlineEvidence} />
                </div>
                <button
                  type="button"
                  onClick={() => onOpenTicket(t.output.ticketId)}
                  className="self-start text-[11px] font-semibold text-zinc-900 dark:text-white underline"
                >
                  Open →
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Ops Console KPI Row (HONEST exact numerators/denominators + tooltips!) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div
          title="Tickets awaiting explicit reviewer approval"
          className="hero-charcoal rounded-[22px] p-5 text-white shadow-lg shadow-zinc-900/15"
        >
          <div className="relative z-10 text-xs text-zinc-400">Pending Approvals</div>
          <div className="relative z-10 text-3xl font-bold mt-2 tabular-nums">{kpis.pendingApprovals}</div>
          <div className="relative z-10 text-[11px] text-zinc-400 mt-1">of {kpis.total} total</div>
        </div>

        <div
          title="Tickets whose SLA is currently breached or under 25% remaining"
          className="card p-5"
        >
          <div className="text-xs text-zinc-500">SLA At Risk / Breached</div>
          <div className="text-3xl font-bold mt-2 tabular-nums">{kpis.slaAtRisk + kpis.slaBreached}</div>
          <div className="text-[11px] text-rose-600 mt-1">{kpis.slaBreached} breached · {kpis.slaAtRisk} at risk</div>
        </div>

        <div
          title="Average minutes from ticket creation to first human reviewer reply"
          className="card p-5"
        >
          <div className="text-xs text-zinc-500">Avg First Response</div>
          <div className="text-3xl font-bold mt-2 tabular-nums">
            {kpis.avgFirstResp !== null ? `${kpis.avgFirstResp}m` : "—"}
          </div>
          <div className="text-[11px] text-zinc-500 mt-1">target per queue SLA</div>
        </div>

        <div
          title="Deflection rate = Auto-resolved (no human involved) ÷ Total tickets. Separate from total Resolved which includes human-approved."
          className="card p-5"
        >
          <div className="text-xs text-zinc-500">Deflection Rate</div>
          <div className="text-3xl font-bold mt-2 tabular-nums">{kpis.deflectionRate}%</div>
          <div className="text-[11px] text-emerald-600 mt-1">
            {kpis.autoResolved} of {kpis.total} auto-resolved
          </div>
        </div>

        <div
          title="Tickets currently claimed by a reviewer"
          className="card p-5"
        >
          <div className="text-xs text-zinc-500">Reviewer Workload</div>
          <div className="text-3xl font-bold mt-2 tabular-nums">{kpis.assignedCount}</div>
          <div className="text-[11px] text-zinc-500 mt-1">
            {kpis.resolvedRate}% total resolved ({kpis.resolvedTotal}/{kpis.total})
          </div>
        </div>
      </div>

      {/* Middle Row: Consistent Color Queue Chart (click bar to filter!) + Calendar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="card p-6 lg:col-span-8 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold">Tickets by Queue</h2>
              <p className="text-[11px] text-zinc-400">Click any bar to filter dashboard by queue</p>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-zinc-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#1C1D20] dark:bg-zinc-200" />
                Total tickets
              </span>
              <button
                type="button"
                aria-label="Open Analytics"
                onClick={() => onNavigate("analytics")}
                className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center"
              >
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={kpis.queues}
                barSize={38}
                onClick={(state) => {
                  const row = state?.activePayload?.[0]?.payload;
                  if (row?.queue) setSelectedQueue((prev) => (prev === row.queue ? null : row.queue));
                }}
              >
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "#71717A" }} />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#A1A1AA" }} width={26} />
                <Tooltip
                  cursor={{ fill: "rgba(24,24,27,0.05)" }}
                  contentStyle={{ borderRadius: "12px", border: "1px solid #e4e4e7", fontSize: "12px" }}
                />
                <Bar dataKey="count" fill="#1C1D20" radius={[10, 10, 4, 4]} className="cursor-pointer" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Interactive Calendar Strip (click date to filter!) */}
        <div className="card p-5 lg:col-span-4 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <button
              type="button"
              aria-label="Previous days"
              onClick={() => setDayOffset((o) => o - 1)}
              className="w-7 h-7 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-zinc-400" />
              {monthHeading}
            </span>
            <button
              type="button"
              aria-label="Next days"
              onClick={() => setDayOffset((o) => o + 1)}
              className="w-7 h-7 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-5 gap-1.5 text-center my-auto">
            {calendarDays.map((day) => {
              const active = dayFilterIso === day.iso;
              return (
                <button
                  key={day.iso}
                  type="button"
                  onClick={() => setDayFilterIso((prev) => (prev === day.iso ? null : day.iso))}
                  className={`flex flex-col items-center justify-center py-3 rounded-2xl transition-all ${
                    active
                      ? "bg-[#1C1D20] text-white shadow-md dark:bg-white dark:text-zinc-900"
                      : "hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400"
                  }`}
                >
                  <span className="text-[11px] font-medium">{day.label}</span>
                  <span className="text-sm font-bold mt-1.5 tabular-nums">{day.date}</span>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-center text-zinc-400 mt-3">
            {dayFilterIso ? `Filtering to ${dayFilterIso}` : "Click any date to filter dashboard"}
          </p>
        </div>
      </div>

      {/* Queue Health Table */}
      <div className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Queue Health</h2>
          <span className="text-[11px] text-zinc-400">Open count, oldest age &amp; SLA risk</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-zinc-50 dark:bg-zinc-900/50 text-[11px] uppercase tracking-wide text-zinc-400">
                <th className="py-2.5 px-6">Queue</th>
                <th className="py-2.5 px-4">Open</th>
                <th className="py-2.5 px-4">Total</th>
                <th className="py-2.5 px-4">Oldest Age</th>
                <th className="py-2.5 px-6 text-right">SLA Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {kpis.queues.map((q) => (
                <tr key={q.queue} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30">
                  <td className="py-3 px-6 font-medium capitalize">{q.queue.replaceAll("_", " ")}</td>
                  <td className="py-3 px-4 font-semibold tabular-nums">{q.openCount}</td>
                  <td className="py-3 px-4 tabular-nums text-zinc-500">{q.count}</td>
                  <td className="py-3 px-4 tabular-nums text-zinc-500 inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {q.openCount > 0 ? `${q.oldestAgeMin}m` : "—"}
                  </td>
                  <td className="py-3 px-6 text-right">
                    <span
                      className={`text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full ${
                        q.slaBreached > 0
                          ? "bg-rose-100 text-rose-800"
                          : q.slaAtRisk > 0
                          ? "bg-amber-100 text-amber-800"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {q.slaBreached > 0
                        ? `${q.slaBreached} breached`
                        : q.slaAtRisk > 0
                        ? `${q.slaAtRisk} at risk`
                        : "Healthy"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
