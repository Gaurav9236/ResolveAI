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
  CartesianGrid,
} from "recharts";

const COLORS = ["#4F46E5", "#6366F1", "#818CF8", "#A5B4FC", "#C7D2FE", "#71717A", "#3F3F46", "#18181B"];

export default function AnalyticsPageView({ analytics }) {
  const byCategory = Object.entries(analytics?.byCategory || {})
    .map(([category, count]) => ({ category: category.replaceAll("_", " "), count }))
    .filter((d) => d.count > 0);

  const byStatus = Object.entries(analytics?.byActionStatus || {}).map(([status, count]) => ({
    status: status.replaceAll("_", " "),
    count,
  }));

  const byQueue = Object.entries(analytics?.byQueue || {}).map(([queue, count]) => ({
    queue: queue.replace("_support", "").replace("_review", ""),
    count,
  }));

  const byUrgency = Object.entries(analytics?.byUrgency || {})
    .map(([name, value]) => ({ name, value }))
    .filter((d) => d.value > 0);

  const stats = [
    { label: "Total Tickets", value: analytics?.totalTickets ?? 0 },
    { label: "Routine Resolved", value: analytics?.routineResolved ?? 0 },
    { label: "Urgent Escalations", value: analytics?.urgentEscalations ?? 0 },
    { label: "Human Review Rate", value: `${analytics?.humanReviewRate ?? 0}%` },
    { label: "Average Confidence", value: `${analytics?.averageConfidence ?? 0}%` },
    { label: "Pending Approvals", value: analytics?.pendingApprovals ?? 0 },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="card p-4">
            <div className="text-[11px] text-zinc-500 font-medium">{s.label}</div>
            <div className="text-2xl font-semibold tracking-tight mt-1.5">{s.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-5">
          <h3 className="text-sm font-semibold mb-4">Category Distribution</h3>
          <div className="h-64">
            {byCategory.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-zinc-400">
                No tickets analyzed yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byCategory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" opacity={0.4} />
                  <XAxis dataKey="category" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#4F46E5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-semibold mb-4">Status Breakdown</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byStatus}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" opacity={0.4} />
                <XAxis dataKey="status" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#6366F1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-semibold mb-4">Tickets by Canonical Queue</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byQueue}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" opacity={0.4} />
                <XAxis dataKey="queue" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#4F46E5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-semibold mb-4">Urgency Breakdown</h3>
          <div className="h-64">
            {byUrgency.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-zinc-400">
                No tickets analyzed yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={byUrgency}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={3}
                  >
                    {byUrgency.map((e, i) => (
                      <Cell key={e.name} fill={COLORS[i % COLORS.length]} />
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
