import React, { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Ticket,
  Sparkles,
  BookOpen,
  UserCheck,
  BarChart3,
  GitBranch,
  FlaskConical,
  Settings,
  Search,
  Bell,
  Sun,
  Moon,
  Menu,
  X,
  LogOut,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { api, getStoredToken, setStoredToken } from "./api.js";
import LoginView from "./components/LoginView.jsx";
import CommandPalette from "./components/CommandPalette.jsx";
import OverviewView from "./components/OverviewView.jsx";
import TicketsView from "./components/TicketsView.jsx";
import TicketDetailView from "./components/TicketDetailView.jsx";
import AiAgentView from "./components/AiAgentView.jsx";
import KbView from "./components/KbView.jsx";
import ReviewQueueView from "./components/ReviewQueueView.jsx";
import AnalyticsPageView from "./components/AnalyticsPageView.jsx";
import WorkflowView from "./components/WorkflowView.jsx";
import TestsView from "./components/TestsView.jsx";
import SettingsView from "./components/SettingsView.jsx";

const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "tickets", label: "Tickets", icon: Ticket },
  { id: "agent", label: "AI Agent", icon: Sparkles },
  { id: "kb", label: "Knowledge Base", icon: BookOpen },
  { id: "review", label: "Review Queue", icon: UserCheck },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "workflow", label: "Workflow", icon: GitBranch },
  { id: "tests", label: "Tests", icon: FlaskConical },
  { id: "settings", label: "Settings", icon: Settings },
];

function getInitials(name = "") {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join("") || "RA"
  );
}

export default function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState(null);

  const [page, setPage] = useState("overview");
  const [selectedTicketId, setSelectedTicketId] = useState(null);
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem("resolveai_theme") === "dark";
    } catch {
      return false;
    }
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const [toast, setToast] = useState(null);

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (user) setCmdOpen((o) => !o);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [user]);

  const [health, setHealth] = useState(null);
  const [kb, setKb] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [systemStatus, setSystemStatus] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [demos, setDemos] = useState([]);
  const [apiError, setApiError] = useState("");

  function showToast(message, type = "success") {
    setToast({ message, type, id: Date.now() });
    setTimeout(() => {
      setToast((prev) => (prev && prev.message === message ? null : prev));
    }, 3200);
  }

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    try {
      localStorage.setItem("resolveai_theme", dark ? "dark" : "light");
    } catch {
      // ignore
    }
  }, [dark]);

  // Restore session on initial mount
  useEffect(() => {
    let active = true;
    async function restoreSession() {
      const token = getStoredToken();
      if (!token) {
        if (active) setAuthChecking(false);
        return;
      }
      try {
        const res = await api.me();
        if (active) setUser(res.user);
      } catch {
        setStoredToken("");
        if (active) setUser(null);
      } finally {
        if (active) setAuthChecking(false);
      }
    }
    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  async function refreshAll() {
    try {
      const [h, k, a, s, t, d] = await Promise.all([
        api.health(),
        api.kb(),
        api.analytics(),
        api.systemStatus(),
        api.listTickets(),
        api.listDemos(),
      ]);
      setHealth(h);
      setKb(k);
      setAnalytics(a);
      setSystemStatus(s);
      setTickets(t.tickets || []);
      setDemos(d.cases || []);
      setApiError("");
    } catch (err) {
      setApiError(
        err.message || "Unable to reach backend API on http://localhost:3001."
      );
    }
  }

  useEffect(() => {
    if (user) {
      refreshAll();
    }
  }, [user]);

  async function handleLogin(email, password) {
    const res = await api.login(email, password);
    setStoredToken(res.token);
    setUser(res.user);
    setPage("overview");
    showToast(`Welcome back, ${res.user.name}.`);
  }

  async function handleLogout() {
    try {
      await api.logout();
    } catch {
      // ignore logout network errors
    }
    setStoredToken("");
    setUser(null);
    setProfileOpen(false);
    setNotifOpen(false);
    setSelectedTicketId(null);
    setPage("overview");
    showToast("Signed out successfully.");
  }

  async function handleCreateTicket(payload) {
    const created = await api.createTicket(payload);
    await refreshAll();
    showToast(`Ticket ${created.output.ticketId} analyzed.`);
    return created;
  }

  async function handleRunDemo(caseId) {
    const res = await api.runDemo(caseId);
    await refreshAll();
    showToast(`Demo ${caseId} executed (${res.output.destinationQueue}).`);
    return res;
  }

  async function handleReview(ticketId, decision, note) {
    const updated = await api.reviewTicket(ticketId, decision, note);
    await refreshAll();
    showToast(
      decision === "approve"
        ? `Approved ${ticketId} (simulated only).`
        : `Updated ${ticketId}: ${decision.replaceAll("_", " ")}.`
    );
    return updated;
  }

  async function handleToggleOutage(nextOutage) {
    const updated = await api.setSystemStatus(nextOutage);
    setSystemStatus(updated);
    await refreshAll();
    showToast(
      updated.portalOutage
        ? "Mock portal outage enabled."
        : "Mock portal restored to normal."
    );
  }

  async function handleResetStore() {
    await api.resetStore();
    setSelectedTicketId(null);
    await refreshAll();
    showToast("Saved tickets and audit logs cleared.");
  }

  function openTicket(ticketId) {
    setSelectedTicketId(ticketId);
    setPage("ticket_detail");
    setNotifOpen(false);
    setProfileOpen(false);
    setMobileNavOpen(false);
  }

  function navigate(nextPage) {
    setPage(nextPage);
    if (nextPage !== "ticket_detail") setSelectedTicketId(null);
    setNotifOpen(false);
    setProfileOpen(false);
    setMobileNavOpen(false);
  }

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAFAFA] dark:bg-[#09090B] text-zinc-500 text-xs">
        Checking session...
      </div>
    );
  }

  if (!user) {
    return (
      <>
        {toast && (
          <div className="fixed top-4 right-4 z-50 animate-fade-in flex items-center gap-2 text-xs font-medium px-3.5 py-2.5 rounded-xl shadow-lg border bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-100">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            {toast.message}
          </div>
        )}
        <LoginView
          onLogin={handleLogin}
          dark={dark}
          onToggleTheme={() => setDark((d) => !d)}
        />
      </>
    );
  }

  const pendingApprovals = tickets.filter(
    (t) => t.output.needsHuman && t.output.actionStatus === "pending_approval"
  );
  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  const activeNavLabel =
    page === "ticket_detail"
      ? `Ticket ${selectedTicketId}`
      : NAV_ITEMS.find((n) => n.id === page)?.label || "Overview";

  return (
    <div className="min-h-screen flex bg-[#FAFAFA] dark:bg-[#09090B] text-zinc-900 dark:text-zinc-100">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 animate-fade-in flex items-center gap-2 text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg border bg-zinc-900 text-white border-zinc-800 dark:bg-white dark:text-zinc-900 dark:border-zinc-200">
          {toast.type === "error" ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-emerald-600 shrink-0" />
          )}
          {toast.message}
        </div>
      )}

      {/* Mobile backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-60 shrink-0 bg-white dark:bg-zinc-950 border-r border-zinc-200/80 dark:border-zinc-800 flex flex-col transition-transform ${
          mobileNavOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800/80">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shadow-sm shadow-indigo-500/20">
              R
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight leading-none">ResolveAI</div>
              <div className="text-[10px] text-zinc-400 mt-0.5">Student Support Desk</div>
            </div>
          </div>
          <button
            type="button"
            className="lg:hidden text-zinc-400 hover:text-zinc-600"
            onClick={() => setMobileNavOpen(false)}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-2.5 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              page === item.id || (page === "ticket_detail" && item.id === "tickets");
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] font-medium transition-all ${
                  active
                    ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 shadow-[inset_0_0_0_1px_rgba(79,70,229,0.12)]"
                    : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 hover:text-zinc-900 dark:hover:text-zinc-100"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.id === "review" && pendingApprovals.length > 0 && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                    {pendingApprovals.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-zinc-100 dark:border-zinc-800/80 space-y-2.5">
          <div className="text-[11px] text-zinc-500 flex items-center justify-between px-1">
            <span className="flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  systemStatus?.portalOutage ? "bg-rose-500 animate-pulse" : "bg-emerald-500"
                }`}
              />
              {systemStatus?.portalOutage ? "Portal Outage" : "Portal Normal"}
            </span>
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900">
              {health?.groqConfigured ? "Groq" : "Fallback"}
            </span>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg py-1.5 border border-zinc-200/80 dark:border-zinc-800 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-20 h-14 bg-white/85 dark:bg-zinc-950/85 backdrop-blur border-b border-zinc-200/80 dark:border-zinc-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              className="lg:hidden text-zinc-500"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm font-semibold truncate">{activeNavLabel}</h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 text-xs text-zinc-400 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
              title="Open Command Palette (Ctrl+K)"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Quick jump...</span>
              <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white dark:bg-zinc-800 text-zinc-500 border border-zinc-200 dark:border-zinc-700">
                ⌘K
              </kbd>
            </button>

            <span className="hidden md:inline text-xs text-zinc-400">{todayLabel}</span>

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              title="Toggle light/dark theme"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                className="relative p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                title="Pending approvals"
              >
                <Bell className="w-4 h-4" />
                {pendingApprovals.length > 0 && (
                  <span className="w-2 h-2 rounded-full bg-rose-500 absolute top-1 right-1" />
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 card p-3 z-30 shadow-lg animate-fade-in">
                  <div className="text-xs font-semibold mb-2">
                    Pending Approvals ({pendingApprovals.length})
                  </div>
                  {pendingApprovals.length === 0 ? (
                    <p className="text-xs text-zinc-400 py-2">All caught up.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-60 overflow-y-auto">
                      {pendingApprovals.map((p) => (
                        <button
                          key={p.output.ticketId}
                          type="button"
                          onClick={() => openTicket(p.output.ticketId)}
                          className="w-full text-left p-2 rounded-lg hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs"
                        >
                          <div className="font-mono font-semibold">{p.output.ticketId}</div>
                          <div className="text-zinc-500 truncate">{p.output.proposedAction}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="relative pl-2 border-l border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-lg p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <div className="w-7 h-7 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-semibold flex items-center justify-center">
                  {getInitials(user.name)}
                </div>
                <span className="hidden md:inline text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  {user.name}
                </span>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 card p-3 z-30 shadow-lg animate-fade-in space-y-2">
                  <div>
                    <div className="text-xs font-semibold">{user.name}</div>
                    <div className="text-[11px] text-zinc-500 truncate">{user.email}</div>
                    <span className="inline-block mt-1.5 text-[10px] font-medium uppercase tracking-wide px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                      {user.role}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg px-2.5 py-1.5 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main
          key={page + (selectedTicketId || "")}
          className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 animate-fade-in"
        >
          {apiError && (
            <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 px-4 py-3 text-xs">
              {apiError}
            </div>
          )}

          {page === "overview" && (
            <OverviewView
              analytics={analytics}
              tickets={tickets}
              demos={demos}
              onRunDemo={handleRunDemo}
              onOpenTicket={openTicket}
              onNavigate={navigate}
            />
          )}
          {page === "tickets" && (
            <TicketsView
              tickets={tickets}
              kb={kb}
              globalSearch={globalSearch}
              onCreateTicket={handleCreateTicket}
              onOpenTicket={openTicket}
            />
          )}
          {page === "ticket_detail" && selectedTicketId && (
            <TicketDetailView
              ticketId={selectedTicketId}
              kb={kb}
              onBack={() => navigate("tickets")}
              onReviewed={refreshAll}
            />
          )}
          {page === "agent" && <AiAgentView onCreateTicket={handleCreateTicket} />}
          {page === "kb" && <KbView kb={kb} />}
          {page === "review" && (
            <ReviewQueueView
              tickets={tickets}
              onReview={handleReview}
              onOpenTicket={openTicket}
            />
          )}
          {page === "analytics" && <AnalyticsPageView analytics={analytics} />}
          {page === "workflow" && <WorkflowView kb={kb} />}
          {page === "tests" && <TestsView />}
          {page === "settings" && (
            <SettingsView
              health={health}
              systemStatus={systemStatus}
              dark={dark}
              onToggleTheme={() => setDark((d) => !d)}
              onToggleOutage={handleToggleOutage}
              onResetStore={handleResetStore}
            />
          )}
        </main>
      </div>

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        tickets={tickets}
        demos={demos}
        dark={dark}
        portalOutage={Boolean(systemStatus?.portalOutage)}
        onNavigate={navigate}
        onOpenTicket={openTicket}
        onRunDemo={handleRunDemo}
        onToggleTheme={() => setDark((d) => !d)}
        onToggleOutage={handleToggleOutage}
        onLogout={handleLogout}
      />
    </div>
  );
}
