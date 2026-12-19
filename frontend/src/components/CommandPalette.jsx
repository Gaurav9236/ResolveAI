import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  LayoutDashboard,
  Ticket,
  Sparkles,
  BookOpen,
  UserCheck,
  BarChart3,
  GitBranch,
  FlaskConical,
  Settings,
  Play,
  Sun,
  Moon,
  Wifi,
  WifiOff,
  LogOut,
  ArrowRight,
} from "lucide-react";

const PAGE_ACTIONS = [
  { id: "nav-overview", group: "Navigate", label: "Overview", icon: LayoutDashboard, target: "overview" },
  { id: "nav-tickets", group: "Navigate", label: "Tickets", icon: Ticket, target: "tickets" },
  { id: "nav-agent", group: "Navigate", label: "AI Agent", icon: Sparkles, target: "agent" },
  { id: "nav-kb", group: "Navigate", label: "Knowledge Base", icon: BookOpen, target: "kb" },
  { id: "nav-review", group: "Navigate", label: "Review Queue", icon: UserCheck, target: "review" },
  { id: "nav-analytics", group: "Navigate", label: "Analytics", icon: BarChart3, target: "analytics" },
  { id: "nav-workflow", group: "Navigate", label: "Workflow", icon: GitBranch, target: "workflow" },
  { id: "nav-tests", group: "Navigate", label: "Tests", icon: FlaskConical, target: "tests" },
  { id: "nav-settings", group: "Navigate", label: "Settings", icon: Settings, target: "settings" },
];

export default function CommandPalette({
  open,
  onClose,
  tickets,
  demos,
  dark,
  portalOutage,
  onNavigate,
  onOpenTicket,
  onRunDemo,
  onToggleTheme,
  onToggleOutage,
  onLogout,
}) {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = [];

    for (const p of PAGE_ACTIONS) {
      list.push({
        ...p,
        keywords: `${p.label} page view go`,
        run: () => onNavigate(p.target),
      });
    }

    for (const d of demos || []) {
      list.push({
        id: `demo-${d.caseId}`,
        group: "Run Demo",
        label: `Demo ${d.caseId}: ${d.title}`,
        sub: d.text,
        icon: Play,
        keywords: `demo ${d.caseId} ${d.title} ${d.text}`,
        run: async () => {
          const res = await onRunDemo(d.caseId);
          if (res?.output?.ticketId) onOpenTicket(res.output.ticketId);
        },
      });
    }

    for (const t of (tickets || []).slice(0, 12)) {
      const tid = t.output?.ticketId || t.ticketId;
      if (!tid) continue;
      const queue = t.output?.destinationQueue || t.destinationLabel || t.status || "";
      const category = t.output?.category || t.category || "";
      const sub = t.audit?.sanitizedText || t.suggestedReply || "";
      list.push({
        id: `tkt-${tid}`,
        group: "Tickets",
        label: `${tid}${queue ? ` · ${queue}` : ""}`,
        sub,
        icon: Ticket,
        keywords: `${tid} ${category} ${queue} ${sub}`,
        run: () => onOpenTicket(tid),
      });
    }

    list.push({
      id: "act-theme",
      group: "Quick Actions",
      label: dark ? "Switch to Light Mode" : "Switch to Dark Mode",
      icon: dark ? Sun : Moon,
      keywords: "theme dark light mode appearance",
      run: () => onToggleTheme(),
    });
    list.push({
      id: "act-outage",
      group: "Quick Actions",
      label: portalOutage ? "Restore Portal Status to Normal" : "Simulate Portal Outage (TECH-01)",
      icon: portalOutage ? Wifi : WifiOff,
      keywords: "portal outage status toggle tech-01",
      run: () => onToggleOutage(!portalOutage),
    });
    list.push({
      id: "act-logout",
      group: "Quick Actions",
      label: "Sign out",
      icon: LogOut,
      keywords: "logout sign out exit account",
      run: () => onLogout(),
    });

    if (!q) return list.slice(0, 18);
    return list.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        (i.sub || "").toLowerCase().includes(q) ||
        i.keywords.toLowerCase().includes(q)
    );
  }, [query, tickets, demos, dark, portalOutage, onNavigate, onOpenTicket, onRunDemo, onToggleTheme, onToggleOutage, onLogout]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    function onKey(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((i) => (items.length ? (i + 1) % items.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
      } else if (e.key === "Enter" && items[activeIdx]) {
        e.preventDefault();
        const chosen = items[activeIdx];
        onClose();
        chosen.run();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, items, activeIdx, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-start justify-center pt-[14vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-zinc-100 dark:border-zinc-800">
          <Search className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to page, run demo, search ticket, toggle theme..."
            className="flex-1 bg-transparent text-sm focus:outline-none text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400"
          />
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 border border-zinc-200 dark:border-zinc-700">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-0.5">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-400">
              No matching commands or tickets.
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === activeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    onClose();
                    item.run();
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left transition-colors ${
                    active
                      ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                      : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0 opacity-80" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{item.label}</div>
                      {item.sub && (
                        <div className="text-[11px] opacity-60 truncate">{item.sub}</div>
                      )}
                    </div>
                  </div>
                  <span className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] opacity-50">{item.group}</span>
                    {active && <ArrowRight className="w-3 h-3" />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-zinc-100 dark:border-zinc-800 text-[10px] text-zinc-400 flex items-center justify-between">
          <span>↑↓ Navigate · Enter Run · Esc Close</span>
          <span>ResolveAI Quick Actions</span>
        </div>
      </div>
    </div>
  );
}
