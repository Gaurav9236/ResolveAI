import React, { Suspense, lazy, useEffect, useState } from "react";
import {
  Search,
  Bell,
  Sun,
  Moon,
  Menu,
  X,
  LogOut,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  PlusCircle,
} from "lucide-react";
import { api, getStoredToken, setStoredToken } from "./api.js";
import { getNavForRole, getDefaultPageForRole, canAccessPage } from "./roleNav.js";
import LoginView from "./components/LoginView.jsx";

const CommandPalette = lazy(() => import("./components/CommandPalette.jsx"));
const GuidedDemoModal = lazy(() => import("./components/GuidedDemoModal.jsx"));
const StudentHomeView = lazy(() => import("./components/StudentHomeView.jsx"));
const RaiseTicketView = lazy(() => import("./components/RaiseTicketView.jsx"));
const MyTicketsView = lazy(() => import("./components/MyTicketsView.jsx"));
const StudentTicketDetailView = lazy(() => import("./components/StudentTicketDetailView.jsx"));
const FlipFactView = lazy(() => import("./components/FlipFactView.jsx"));
const OverviewView = lazy(() => import("./components/OverviewView.jsx"));
const TicketsView = lazy(() => import("./components/TicketsView.jsx"));
const TicketDetailView = lazy(() => import("./components/TicketDetailView.jsx"));
const AiAgentView = lazy(() => import("./components/AiAgentView.jsx"));
const KbView = lazy(() => import("./components/KbView.jsx"));
const ReviewQueueView = lazy(() => import("./components/ReviewQueueView.jsx"));
const AnalyticsPageView = lazy(() => import("./components/AnalyticsPageView.jsx"));
const WorkflowView = lazy(() => import("./components/WorkflowView.jsx"));
const SafetyArenaView = lazy(() => import("./components/SafetyArenaView.jsx"));
const TestsView = lazy(() => import("./components/TestsView.jsx"));
const SettingsView = lazy(() => import("./components/SettingsView.jsx"));

function PageSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" role="status" aria-label="Loading page">
      <div className="h-24 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/70" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-32 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/70" />
        <div className="h-32 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/70" />
        <div className="h-32 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/70" />
      </div>
      <span className="sr-only">Loading content...</span>
    </div>
  );
}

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
  const [guidedOpen, setGuidedOpen] = useState(false);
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
  const [activeIncident, setActiveIncident] = useState(null);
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
        if (active) {
          setUser(res.user);
          setPage(getDefaultPageForRole(res.user.role));
        }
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

  async function refreshAll(activeUser = user) {
    if (!activeUser) return;
    const isStaff = ["reviewer", "admin"].includes(activeUser.role);
    try {
      const basePromises = [
        api.health(),
        api.kb(),
        api.systemStatus(),
        api.listTickets(),
        api.listIncidents(),
      ];
      const staffPromises = isStaff ? [api.analytics(), api.listDemos()] : [];
      const [h, k, s, t, inc, a, d] = await Promise.all([...basePromises, ...staffPromises]);
      setHealth(h);
      setKb(k);
      setSystemStatus(s);
      setTickets(t.tickets || []);
      setActiveIncident(inc?.activeIncident || null);
      if (isStaff) {
        setAnalytics(a);
        setDemos(d.cases || []);
      } else {
        setAnalytics(null);
        setDemos([]);
      }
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
    // Clear previous user's state BEFORE rendering new role's view (prevents studentView -> staff crash)
    setTickets([]);
    setAnalytics(null);
    setDemos([]);
    setSelectedTicketId(null);
    setStoredToken(res.token);
    setUser(res.user);
    setPage(getDefaultPageForRole(res.user.role));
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
    setTickets([]);
    setAnalytics(null);
    setDemos([]);
    setProfileOpen(false);
    setNotifOpen(false);
    setSelectedTicketId(null);
    setPage("overview");
    showToast("Signed out successfully.");
  }

  async function handleCreateTicket(payload) {
    const created = await api.createTicket(payload);
    await refreshAll();
    const tid = created?.studentView?.ticketId || created?.output?.ticketId;
    if (tid) showToast(`Ticket ${tid} submitted.`);
    return created;
  }

  async function handleStudentSubmit(text) {
    const res = await api.createTicket({ text });
    await refreshAll();
    const sv = res.studentView || res;
    if (sv?.ticketId) showToast(`Ticket ${sv.ticketId} submitted.`);
    return sv;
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

  async function handleToggleFallback(nextFallback) {
    await api.setFallbackMode(nextFallback);
    await refreshAll();
    showToast(nextFallback ? "Force fallback mode ON." : "Auto mode restored (Groq/Fallback).");
  }

  async function handlePostIncidentUpdate(id, message) {
    await api.postIncidentUpdate(id, message);
    await refreshAll();
    showToast(`Simulated update posted to linked tickets (${id}).`);
  }

  async function handleResolveIncident(id, note) {
    await api.resolveIncident(id, note);
    await refreshAll();
    showToast(`Incident ${id} resolved; portal restored.`);
  }

  async function handleResetStore() {
    await api.resetStore();
    setSelectedTicketId(null);
    await refreshAll();
    showToast("Saved tickets and audit logs cleared.");
  }

  function openTicket(ticketId) {
    setSelectedTicketId(ticketId);
    setPage(user?.role === "student" ? "student_ticket_detail" : "ticket_detail");
    setNotifOpen(false);
    setProfileOpen(false);
    setMobileNavOpen(false);
  }

  function navigate(nextPage) {
    setPage(nextPage);
    if (nextPage !== "ticket_detail" && nextPage !== "student_ticket_detail") {
      setSelectedTicketId(null);
    }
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

  const isStudent = user.role === "student";
  const navItems = getNavForRole(user.role);
  const pendingApprovals = isStudent
    ? []
    : tickets.filter(
        (t) => t.output?.needsHuman && t.output?.actionStatus === "pending_approval"
      );
  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  const activeNavLabel =
    page === "ticket_detail" || page === "student_ticket_detail"
      ? `Ticket ${selectedTicketId}`
      : navItems.find((n) => n.id === page)?.label || (isStudent ? "Home" : "Overview");

  return (
    <div className="min-h-screen flex bg-[#F3F4F6] dark:bg-[#09090B] text-zinc-900 dark:text-zinc-100">
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 animate-fade-in flex items-center gap-2 text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg border bg-zinc-900 text-white border-zinc-800 dark:bg-white dark:text-zinc-900 dark:border-zinc-200"
        >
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

      {/* Slim Icon-Rail Sidebar (desktop) / Full Drawer (mobile) */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-60 lg:w-[76px] shrink-0 bg-white dark:bg-zinc-950 border-r border-zinc-200/70 dark:border-zinc-800 flex flex-col items-stretch lg:items-center py-4 transition-transform ${
          mobileNavOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="px-4 lg:px-0 flex items-center justify-between lg:justify-center w-full mb-5">
          <button
            type="button"
            onClick={() => navigate(getDefaultPageForRole(user.role))}
            title="ResolveAI Home"
            aria-label="ResolveAI Home"
            className="w-10 h-10 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-bold text-sm flex items-center justify-center shadow-sm hover:scale-105 transition-transform"
          >
            R
          </button>
          <button
            type="button"
            aria-label="Close navigation menu"
            className="lg:hidden text-zinc-400 hover:text-zinc-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md"
            onClick={() => setMobileNavOpen(false)}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-2.5 lg:px-0 space-y-1.5 overflow-y-auto w-full lg:flex lg:flex-col lg:items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              page === item.id ||
              (page === "ticket_detail" && item.id === "tickets") ||
              (page === "student_ticket_detail" && item.id === "my_tickets");
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                aria-label={item.label}
                onClick={() => navigate(item.id)}
                className={`relative w-full lg:w-11 lg:h-11 flex items-center lg:justify-center gap-2.5 px-3 lg:px-0 py-2.5 lg:py-0 rounded-xl text-[13px] font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? "bg-[#1D4ED8] text-white shadow-md shadow-blue-600/25"
                    : "text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 hover:text-zinc-900 dark:hover:text-zinc-100"
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                <span className="lg:hidden">{item.label}</span>
                {item.id === "review" && pendingApprovals.length > 0 && (
                  <span className="lg:absolute lg:-top-1 lg:-right-1 ml-auto lg:ml-0 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-400 text-zinc-900">
                    {pendingApprovals.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-3 lg:px-0 pt-3 mt-2 border-t border-zinc-100 dark:border-zinc-800/80 flex flex-col items-stretch lg:items-center gap-2 w-full">
          <div
            title={systemStatus?.portalOutage ? "Portal Outage" : "Portal Normal"}
            className="flex items-center justify-center lg:justify-center gap-1.5 text-[11px] text-zinc-500"
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                systemStatus?.portalOutage ? "bg-rose-500 animate-pulse" : "bg-emerald-500"
              }`}
            />
            <span className="lg:hidden">
              {systemStatus?.portalOutage ? "Portal Outage" : "Portal Normal"}
            </span>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className="w-full lg:w-10 lg:h-10 flex items-center justify-center gap-2 text-xs font-medium text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-xl py-2 lg:py-0 border border-zinc-200/80 dark:border-zinc-800 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span className="lg:hidden">Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Top Header with Centered Pill Tabs */}
        <header className="sticky top-0 z-20 h-16 bg-white/90 dark:bg-zinc-950/90 backdrop-blur border-b border-zinc-200/70 dark:border-zinc-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              className="lg:hidden text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm font-semibold truncate lg:hidden">{activeNavLabel}</h1>
          </div>

          {/* Centered Quick Pill Tabs (desktop) */}
          <div className="hidden lg:inline-flex items-center gap-1 bg-zinc-100/90 dark:bg-zinc-900 p-1 rounded-2xl border border-zinc-200/60 dark:border-zinc-800">
            {(isStudent
              ? navItems
              : navItems.filter((n) => ["overview", "agent", "review", "safety"].includes(n.id))
            ).map((tab) => {
              const active =
                page === tab.id ||
                (page === "ticket_detail" && tab.id === "overview") ||
                (page === "student_ticket_detail" && tab.id === "my_tickets");
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigate(tab.id)}
                  className={`px-4 py-1.5 rounded-xl text-xs font-medium transition-all ${
                    active
                      ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm"
                      : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {isStudent ? (
              <button
                type="button"
                onClick={() => navigate("raise")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Raise a Ticket
              </button>
            ) : (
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
            )}

            <span className="hidden md:inline text-xs text-zinc-400">{todayLabel}</span>

            <button
              type="button"
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              onClick={() => setDark((d) => !d)}
              className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              title="Toggle light/dark theme"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {!isStudent && (
            <div className="relative">
              <button
                type="button"
                aria-label={`Notifications (${pendingApprovals.length} pending approvals)`}
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                className="relative p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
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
            )}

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
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-200 px-4 py-3 text-xs"
            >
              <span>{apiError}</span>
              <button
                type="button"
                onClick={() => refreshAll()}
                className="inline-flex items-center gap-1 font-semibold px-2.5 py-1 rounded-md bg-white dark:bg-zinc-900 border border-rose-200 dark:border-rose-500/40 hover:bg-rose-100/50"
              >
                <RefreshCw className="w-3 h-3" />
                Retry
              </button>
            </div>
          )}

          <Suspense fallback={<PageSkeleton />}>

          {!canAccessPage(page, user.role) ? (
            <div className="card p-10 text-center space-y-2 max-w-md mx-auto mt-10">
              <div className="text-3xl font-bold text-rose-600">403</div>
              <h2 className="text-base font-semibold">Access Restricted</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Your current role (<span className="font-mono font-semibold">{user.role}</span>) does not have permission to view this page.
              </p>
              <button
                type="button"
                onClick={() => navigate(getDefaultPageForRole(user.role))}
                className="mt-3 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg"
              >
                Return to {isStudent ? "Home" : "Overview"}
              </button>
            </div>
          ) : (
            <>
              {page === "home" && isStudent && (
                <StudentHomeView
                  user={user}
                  tickets={tickets}
                  portalOutage={Boolean(systemStatus?.portalOutage)}
                  activeIncident={activeIncident}
                  onRaiseTicket={() => navigate("raise")}
                  onViewAll={() => navigate("my_tickets")}
                  onOpenTicket={openTicket}
                />
              )}
              {page === "raise" && isStudent && (
                <RaiseTicketView
                  onSubmitTicket={handleStudentSubmit}
                  onOpenTicket={openTicket}
                />
              )}
              {page === "my_tickets" && isStudent && (
                <MyTicketsView
                  tickets={tickets}
                  onOpenTicket={openTicket}
                  onRaiseTicket={() => navigate("raise")}
                />
              )}
              {page === "student_ticket_detail" && isStudent && selectedTicketId && (
                <StudentTicketDetailView
                  ticketId={selectedTicketId}
                  onBack={() => navigate("my_tickets")}
                  onUpdated={refreshAll}
                />
              )}
              {page === "overview" && !isStudent && (
                <OverviewView
                  analytics={analytics}
                  tickets={tickets}
                  demos={demos}
                  activeIncident={activeIncident}
                  onPostIncidentUpdate={handlePostIncidentUpdate}
                  onResolveIncident={handleResolveIncident}
                  onRunDemo={handleRunDemo}
                  onOpenTicket={openTicket}
                  onNavigate={navigate}
                  onStartGuidedDemo={() => setGuidedOpen(true)}
                />
              )}
              {page === "flip" && <FlipFactView />}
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
              {page === "safety" && <SafetyArenaView />}
              {page === "tests" && <TestsView />}
              {page === "settings" && (
                <SettingsView
                  health={health}
                  systemStatus={systemStatus}
                  dark={dark}
                  onToggleTheme={() => setDark((d) => !d)}
                  onToggleOutage={handleToggleOutage}
                  onToggleFallback={user.role === "admin" ? handleToggleFallback : null}
                  onResetStore={user.role === "admin" ? handleResetStore : null}
                />
              )}
            </>
          )}
          </Suspense>
        </main>
      </div>

      <Suspense fallback={null}>
        {!isStudent && (
          <>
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
            <GuidedDemoModal
              open={guidedOpen}
              onClose={() => setGuidedOpen(false)}
              onRunDemo={handleRunDemo}
              onOpenTicket={openTicket}
            />
          </>
        )}
      </Suspense>
    </div>
  );
}
