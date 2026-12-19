import React, { useState } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  Inbox,
  UserCheck,
  Clock,
  Zap,
  ShieldAlert,
  AlertTriangle,
  Play,
  ArrowUpRight,
} from "lucide-react";
import { UrgencyBadge, StatusBadge, QueueBadge } from "./Badges.jsx";

export default function OverviewView({
  analytics,
  tickets,
  demos,
  onRunDemo,
  onOpenTicket,
  onNavigate,
}) {
  const [runningDemoId, setRunningDemoId] = useState(null);
  const [runningAll, setRunningAll] = useState(false);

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

  const statCards = [
    { label: "Total Tickets", value: analytics?.totalTickets ?? 0, icon: Inbox },
    { label: "Needs Human", value: analytics?.needsHumanCount ?? 0, icon: UserCheck },
    {
      label: "Pending Approvals",
      value: analytics?.byActionStatus?.pending_approval ?? 0,
      icon: Clock,
    },
    { label: "Automated", value: analytics?.automatedCount ?? 0, icon: Zap },
    { label: "Guardrail Triggers", value: analytics?.guardrailTriggeredCount ?? 0, icon: ShieldAlert },
    { label: "Injections Flagged", value: analytics?.injectionDetectedCount ?? 0, icon: AlertTriangle },
  ];

  // Build volume series grouped by hour/order
  const volumeMap = new Map();
  for (const t of [...tickets].reverse()) {
    const label = t.audit?.createdAt
      ? new Date(t.audit.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : t.output.ticketId;
    volumeMap.set(label, (volumeMap.get(label) || 0) + 1);
  }
  const volumeData =
    volumeMap.size > 0
      ? [...volumeMap.entries()].map(([time, count]) => ({ time, count }))
      : [{ time: "Now", count: 0 }];

  // Category distribution from tickets
  const catCounts = {};
  for (const t of tickets) {
    catCounts[t.output.category] = (catCounts[t.output.category] || 0) + 1;
  }
  const categoryData = Object.entries(catCounts).map(([category, count]) => ({
    category,
    count,
  }));

  const urgencyData = ["low", "medium", "high", "critical"].map((u) => ({
    urgency: u,
    count: analytics?.byUrgency?.[u] ?? 0,
  }));

  const recentTickets = tickets.slice(0, 5);
  const pendingApprovals = tickets
    .filter((t) => t.output.actionStatus === "pending_approval")
    .slice(0, 5);

  return (
    <div className="space-y-6">
      {/* 5 Demo Buttons */}
      <div className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Live Pipeline Demo Scenarios
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Each button executes <span className="font-mono">POST /api/demo/:caseId</span> through the real 8-stage pipeline.
            </p>
          </div>
          <button
            type="button"
            disabled={runningAll || !demos?.length}
            onClick={triggerAllDemos}
            className="inline-flex items-center gap-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white px-3 py-1.5 rounded-lg transition-colors shadow-sm shadow-indigo-500/20"
          >
            <Zap className="w-3.5 h-3.5" />
            {runningAll ? "Running all 5..." : "Run All 5 Demos"}
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {(demos || []).map((demo) => (
            <button
              key={demo.caseId}
              type="button"
              disabled={runningDemoId === demo.caseId}
              onClick={() => triggerDemo(demo.caseId)}
              className="group text-left p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/50 hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-500/10 transition-all disabled:opacity-60"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                  Demo {demo.caseId}
                </span>
                <Play className="w-3 h-3 text-zinc-400 group-hover:text-indigo-600" />
              </div>
              <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 mt-1 line-clamp-1">
                {demo.title}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 line-clamp-2">
                {demo.text}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* 6 Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {statCards.map((s) => {
          const Icon = s.icon;
          return (
            <div key={s.label} className="card p-4">
              <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400">
                <span className="text-[11px] font-medium">{s.label}</span>
                <Icon className="w-3.5 h-3.5" />
              </div>
              <div className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 mt-2">
                {s.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card p-5 lg:col-span-1">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400 mb-3">
            Ticket Volume
          </h3>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={volumeData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" opacity={0.4} />
                <XAxis dataKey="time" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={24} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="count"
                  stroke="#4F46E5"
                  fill="#4F46E5"
                  fillOpacity={0.12}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400 mb-3">
            By Category
          </h3>
          <div className="h-52">
            {categoryData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-zinc-400">
                Run a demo case or create a ticket.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" opacity={0.4} />
                  <XAxis dataKey="category" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={24} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#4F46E5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card p-5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400 mb-3">
            By Urgency
          </h3>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={urgencyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" opacity={0.4} />
                <XAxis dataKey="urgency" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={24} />
                <Tooltip />
                <Bar dataKey="count" fill="#6366F1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Tickets & Pending Approvals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Recent Tickets
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("tickets")}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-0.5"
            >
              View all <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
          {recentTickets.length === 0 ? (
            <p className="text-xs text-zinc-400 py-6 text-center">No tickets yet. Click a demo button above.</p>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {recentTickets.map((t) => (
                <button
                  key={t.output.ticketId}
                  type="button"
                  onClick={() => onOpenTicket(t.output.ticketId)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50 rounded-md px-2 -mx-2 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {t.output.ticketId}
                      </span>
                      <UrgencyBadge urgency={t.output.urgency} />
                      <QueueBadge queue={t.output.destinationQueue} />
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {t.audit?.sanitizedText}
                    </p>
                  </div>
                  <StatusBadge status={t.output.actionStatus} />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Pending Approvals
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("review")}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-0.5"
            >
              Open queue <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
          {pendingApprovals.length === 0 ? (
            <p className="text-xs text-zinc-400 py-6 text-center">No pending human approvals right now.</p>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {pendingApprovals.map((t) => (
                <button
                  key={t.output.ticketId}
                  type="button"
                  onClick={() => onOpenTicket(t.output.ticketId)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50 rounded-md px-2 -mx-2 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {t.output.ticketId}
                      </span>
                      <span className="text-xs text-zinc-600 dark:text-zinc-300 font-medium">
                        {t.output.proposedAction}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {t.audit?.sanitizedText}
                    </p>
                  </div>
                  <StatusBadge status={t.output.actionStatus} />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
