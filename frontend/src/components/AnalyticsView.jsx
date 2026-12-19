import React from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";

const URGENCY_COLORS = {
  low: "#10b981",
  medium: "#f59e0b",
  high: "#f97316",
  critical: "#e11d48",
};

export default function AnalyticsView({ tickets, config }) {
  const queues = config?.enums?.queues || [];
  const urgencies = config?.enums?.urgency || [];

  const queueData = queues.map((q) => ({
    queue: q.replace("_support", "").replace("_review", ""),
    count: tickets.filter((t) => t.output.destinationQueue === q).length,
  }));

  const urgencyData = urgencies
    .map((u) => ({
      name: u,
      value: tickets.filter((t) => t.output.urgency === u).length,
    }))
    .filter((d) => d.value > 0);

  const pendingCount = tickets.filter((t) => t.output.actionStatus === "pending_approval").length;
  const humanCount = tickets.filter((t) => t.output.needsHuman).length;
  const injectionCount = tickets.filter((t) => t.audit?.injectionDetected).length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500 uppercase">Total Tickets</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{tickets.length}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500 uppercase">Needs Human Review</div>
          <div className="text-2xl font-bold text-amber-600 mt-1">{humanCount}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500 uppercase">Pending Approval</div>
          <div className="text-2xl font-bold text-indigo-600 mt-1">{pendingCount}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500 uppercase">Injections Flagged</div>
          <div className="text-2xl font-bold text-rose-600 mt-1">{injectionCount}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">Tickets by Canonical Queue</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={queueData}>
                <XAxis dataKey="queue" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#4f46e5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">Urgency Distribution</h3>
          <div className="h-64">
            {urgencyData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                No tickets yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={urgencyData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={4}
                  >
                    {urgencyData.map((entry) => (
                      <Cell key={entry.name} fill={URGENCY_COLORS[entry.name] || "#64748b"} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
