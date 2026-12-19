import React, { useState } from "react";
import { Plus, Search, X, Download } from "lucide-react";
import { UrgencyBadge, StatusBadge, QueueBadge } from "./Badges.jsx";
import { EngineBadges } from "./DecisionWhyPanel.jsx";
import { exportTicketsCsv, exportTicketsJson } from "../utils/export.js";

export default function TicketsView({
  tickets,
  kb,
  globalSearch,
  onCreateTicket,
  onOpenTicket,
}) {
  const [search, setSearch] = useState(globalSearch || "");
  const [statusFilter, setStatusFilter] = useState("all");
  const [urgencyFilter, setUrgencyFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [showNew, setShowNew] = useState(false);
  const [newText, setNewText] = useState("");
  const [newId, setNewId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const statuses = kb?.enums?.actionStatus || ["none", "pending_approval", "approved", "rejected"];
  const urgencies = kb?.enums?.urgency || ["low", "medium", "high", "critical"];
  const categories = kb?.enums?.categories || [];

  const q = (search || globalSearch || "").toLowerCase().trim();
  const filtered = tickets.filter((t) => {
    if (statusFilter !== "all" && t.output.actionStatus !== statusFilter) return false;
    if (urgencyFilter !== "all" && t.output.urgency !== urgencyFilter) return false;
    if (categoryFilter !== "all" && t.output.category !== categoryFilter) return false;
    if (q) {
      const hay = `${t.output.ticketId} ${t.output.category} ${t.output.destinationQueue} ${t.audit?.sanitizedText || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  async function handleCreate(e) {
    e.preventDefault();
    if (!newText.trim()) {
      setError("Ticket message is required.");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const created = await onCreateTicket({
        ticketId: newId.trim() || undefined,
        text: newText.trim(),
      });
      setNewText("");
      setNewId("");
      setShowNew(false);
      if (created?.output?.ticketId) onOpenTicket(created.output.ticketId);
    } catch (err) {
      setError(err.message || "Failed to create ticket.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tickets..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5"
          >
            <option value="all">All Statuses</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {s.replaceAll("_", " ")}
              </option>
            ))}
          </select>

          <select
            value={urgencyFilter}
            onChange={(e) => setUrgencyFilter(e.target.value)}
            className="text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5"
          >
            <option value="all">All Urgencies</option>
            {urgencies.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => exportTicketsCsv(filtered)}
            className="inline-flex items-center gap-1.5 text-xs font-medium border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-2.5 py-1.5 rounded-lg disabled:opacity-40 transition-colors"
            title="Export filtered tickets as CSV"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => exportTicketsJson(filtered)}
            className="inline-flex items-center gap-1.5 text-xs font-medium border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-2.5 py-1.5 rounded-lg disabled:opacity-40 transition-colors"
            title="Export filtered tickets as JSON"
          >
            <Download className="w-3.5 h-3.5" />
            JSON
          </button>
          <button
            type="button"
            onClick={() => setShowNew(true)}
            className="inline-flex items-center gap-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            New Ticket
          </button>
        </div>
      </div>

      {showNew && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="card w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Create New Ticket
              </h3>
              <button
                type="button"
                onClick={() => setShowNew(false)}
                className="text-zinc-400 hover:text-zinc-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Ticket ID (optional)
                </label>
                <input
                  type="text"
                  value={newId}
                  onChange={(e) => setNewId(e.target.value)}
                  placeholder="Auto-generated if empty"
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Student Message
                </label>
                <textarea
                  rows={5}
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                  placeholder="Describe the issue (never include real passwords or OTPs)..."
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              {error && (
                <div className="text-xs text-rose-600 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-lg px-3 py-2">
                  {error}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNew(false)}
                  className="text-xs font-medium px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-1.5 rounded-lg disabled:opacity-60"
                >
                  {submitting ? "Analyzing..." : "Submit & Analyze"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Desktop Table (md+) */}
      <div className="card overflow-hidden hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400 bg-zinc-50/60 dark:bg-zinc-950/40">
                <th className="py-2.5 px-4">Ticket</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Urgency</th>
                <th className="py-2.5 px-4">Queue</th>
                <th className="py-2.5 px-4">Action Status</th>
                <th className="py-2.5 px-4">Confidence</th>
                <th className="py-2.5 px-4">Engine</th>
                <th className="py-2.5 px-4">Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-zinc-500">
                    No tickets match your filter. Click <strong>New Ticket</strong> to create one.
                  </td>
                </tr>
              ) : (
                filtered.map((t) => (
                  <tr
                    key={t.output.ticketId}
                    tabIndex={0}
                    role="button"
                    aria-label={`Open ticket ${t.output.ticketId}`}
                    onClick={() => onOpenTicket(t.output.ticketId)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onOpenTicket(t.output.ticketId);
                      }
                    }}
                    className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/40 focus:outline-none focus-visible:bg-indigo-50/60 dark:focus-visible:bg-indigo-500/10 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                      {t.output.ticketId}
                    </td>
                    <td className="py-3 px-4 capitalize text-zinc-700 dark:text-zinc-300">
                      {t.output.category.replaceAll("_", " ")}
                    </td>
                    <td className="py-3 px-4">
                      <UrgencyBadge urgency={t.output.urgency} />
                    </td>
                    <td className="py-3 px-4">
                      <QueueBadge queue={t.output.destinationQueue} />
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={t.output.actionStatus} />
                    </td>
                    <td className="py-3 px-4 tabular-nums text-zinc-700 dark:text-zinc-300">
                      {t.output.confidence}%
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <EngineBadges audit={t.audit} />
                    </td>
                    <td className="py-3 px-4 text-zinc-500 dark:text-zinc-400 max-w-xs truncate">
                      {t.audit?.sanitizedText}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards (<md) */}
      <div className="space-y-3 md:hidden">
        {filtered.length === 0 ? (
          <div className="card p-8 text-center text-xs text-zinc-500">
            No tickets match your filter.
          </div>
        ) : (
          filtered.map((t) => (
            <button
              key={t.output.ticketId}
              type="button"
              onClick={() => onOpenTicket(t.output.ticketId)}
              className="card w-full p-4 text-left space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold">{t.output.ticketId}</span>
                <span className="text-[11px] tabular-nums text-zinc-500">{t.output.confidence}%</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <UrgencyBadge urgency={t.output.urgency} />
                <StatusBadge status={t.output.actionStatus} />
                <QueueBadge queue={t.output.destinationQueue} />
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2">
                {t.audit?.sanitizedText}
              </p>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
