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
  Settings,
  HelpCircle,
  Play,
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
const AdminUsersView = lazy(() => import("./components/AdminUsersView.jsx"));
const NotificationsView = lazy(() => import("./components/NotificationsView.jsx"));
const HelpCenterView = lazy(() => import("./components/HelpCenterView.jsx"));
const StudentSettingsView = lazy(() => import("./components/StudentSettingsView.jsx"));
const SettingsView = lazy(() => import("./components/SettingsView.jsx"));

function PageSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" role="status" aria-label="Loading page">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="h-28 rounded-[22px] bg-zinc-300/60 dark:bg-zinc-800/70" />
        <div className="h-28 rounded-[22px] bg-zinc-200/70 dark:bg-zinc-800/70" />
        <div className="h-28 rounded-[22px] bg-zinc-200/70 dark:bg-zinc-800/70" />
        <div className="h-28 rounded-[22px] bg-zinc-200/70 dark:bg-zinc-800/70" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 h-64 rounded-[22px] bg-zinc-200/70 dark:bg-zinc-800/70" />
        <div className="lg:col-span-4 h-64 rounded-[22px] bg-zinc-200/70 dark:bg-zinc-800/70" />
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
        if (user && user.role !== "student") setCmdOpen((o) => !o);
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
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [raisePrefill, setRaisePrefill] = useState({ topic: "", text: "" });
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

  async function refreshNotifications(activeUser = user) {
    if (!activeUser) return;
    try {
      const nRes = await api.listNotifications();
      setNotifications(nRes.notifications || []);
      setUnreadCount(nRes.unreadCount ?? 0);
    } catch {
      // ignore transient poll errors
    }
  }

  useEffect(() => {
    if (!user) return;
    refreshAll();
    refreshNotifications();
    const timer = setInterval(() => {
      refreshNotifications();
    }, 15_000);
    return () => clearInterval(timer);
  }, [user]);

  async function handleLogin(email, password) {
    const res = await api.login(email, password);
    setTickets([]);
    setAnalytics(null);
    setDemos([]);
    setSelectedTicketId(null);
    setStoredToken(res.token);
    setUser(res.user);
    setPage(getDefaultPageForRole(res.user.role));
    showToast(`Welcome back, ${res.user.name}.`);
  }

  async function handleRegister(name, email, password) {
    const res = await api.register(name, email, password);
    setTickets([]);
    setAnalytics(null);
    setDemos([]);
    setSelectedTicketId(null);
    setStoredToken(res.token);
    setUser(res.user);
    setPage(getDefaultPageForRole(res.user.role));
    showToast(`Account created — welcome, ${res.user.name}.`);
  }

  async function handleLogoutAll() {
    try {
      await api.logoutAll();
    } catch {
      // ignore
    }
    setStoredToken("");
    setUser(null);
    setTickets([]);
    setAnalytics(null);
    setDemos([]);
    setNotifications([]);
    setUnreadCount(0);
    setProfileOpen(false);
    setNotifOpen(false);
    setSelectedTicketId(null);
    setPage("overview");
    showToast("Signed out from all devices.");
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
    setNotifications([]);
    setUnreadCount(0);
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
    if (sv?.ticketId && !res.duplicate) showToast(`Ticket ${sv.ticketId} submitted.`);
    return res.duplicate ? res : sv;
  }

  async function handleRunDemo(caseId) {
    const res = await api.runDemo(caseId);
    await refreshAll();
    showToast(`Demo ${caseId} executed (${res.output.destinationQueue}).`);
    return res;
  }

  async function handleReview(ticketId, decision, note, checklist = null) {
    const updated = await api.reviewTicket(ticketId, decision, note, checklist);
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
      <div className="min-h-screen flex items-center justify-center bg-[#EFEFF1] dark:bg-[#0D0D0F] text-zinc-500 text-xs">
        Checking session...
      </div>
    );
  }

  if (!user) {
    return (
      <>
        {toast && (
          <div className="fixed top-4 right-4 z-50 animate-fade-in flex items-center gap-2 text-xs font-medium px-3.5 py-2.5 rounded-full shadow-lg border bg-[#1C1D20] text-white border-zinc-700">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            {toast.message}
          </div>
        )}
        <LoginView
          onLogin={handleLogin}
          onRegister={handleRegister}
          dark={dark}
          onToggleTheme={() => setDark((d) => !d)}
        />
      </>
    );
  }

  const isStudent = user.role === "student";
  const navItems = getNavForRole(user.role);
  const mainNavItems = navItems.filter((n) => !["settings", "kb"].includes(n.id));
  const pendingApprovals = isStudent
    ? []
    : tickets.filter(
        (t) => t.output?.needsHuman && t.output?.actionStatus === "pending_approval"
      );

  const activeNavLabel =
    page === "ticket_detail" || page === "student_ticket_detail"
      ? `Ticket ${selectedTicketId}`
      : page === "overview"
      ? "Dashboard"
      : navItems.find((n) => n.id === page)?.label || (isStudent ? "Home" : "Dashboard");

  return (
    <div className="min-h-screen flex bg-[#EFEFF1] dark:bg-[#0D0D0F] text-zinc-900 dark:text-zinc-100">
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 animate-fade-in flex items-center gap-2 text-xs font-medium px-4 py-2.5 rounded-full shadow-xl border bg-[#1C1D20] text-white border-zinc-700 dark:bg-white dark:text-zinc-900 dark:border-zinc-200"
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
          className="fixed inset-0 z-30 bg-black/40 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Left Clean White Sidebar (Skillset Reference Style) */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-[240px] shrink-0 bg-white dark:bg-[#131316] border-r border-zinc-200/70 dark:border-zinc-800/80 flex flex-col justify-between py-6 px-5 transition-transform duration-200 ${
          mobileNavOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          {/* Brand Wordmark */}
          <div className="flex items-center justify-between mb-8 px-1">
            <button
              type="button"
              onClick={() => navigate(getDefaultPageForRole(user.role))}
              className="flex items-center gap-2 group"
            >
              <span className="text-[22px] font-extrabold tracking-tight text-[#141417] dark:text-white">
                Resolve<span className="text-zinc-400 dark:text-zinc-500">AI</span>
              </span>
            </button>
            <button
              type="button"
              aria-label="Close navigation menu"
              className="lg:hidden text-zinc-400 hover:text-zinc-600 rounded-lg p-1"
              onClick={() => setMobileNavOpen(false)}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Primary Navigation — grouped & properly scrollable (no overlapping bottom card!) */}
          <nav className="overflow-y-auto pr-1 flex-1 min-h-0 space-y-4">
            {isStudent ? (
              <div className="space-y-1">
                {mainNavItems.map((item) => {
                  const Icon = item.icon;
                  const active =
                    page === item.id ||
                    (page === "student_ticket_detail" && item.id === "my_tickets");
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13.5px] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 ${
                        active
                          ? "font-semibold text-[#141417] dark:text-white bg-zinc-100/90 dark:bg-zinc-800/80"
                          : "font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                      }`}
                    >
                      <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? "text-[#141417] dark:text-white" : "text-zinc-400 dark:text-zinc-500"}`} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              [
                { title: "Work", ids: ["overview", "review", "tickets", "notifications"] },
                { title: "Insights", ids: ["analytics"] },
                { title: "AI Lab", ids: ["agent", "flip", "safety", "workflow"] },
                { title: "Admin", ids: ["users", "tests"] },
              ].map((group) => {
                const groupItems = group.ids
                  .map((id) => navItems.find((n) => n.id === id))
                  .filter(Boolean);
                if (groupItems.length === 0) return null;
                return (
                  <div key={group.title} className="space-y-1">
                    <div className="px-3 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      {group.title}
                    </div>
                    {groupItems.map((item) => {
                      const Icon = item.icon;
                      const active =
                        page === item.id ||
                        (page === "ticket_detail" && item.id === "tickets");
                      const label = item.id === "overview" ? "Dashboard" : item.label;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => navigate(item.id)}
                          className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 ${
                            active
                              ? "font-semibold text-[#141417] dark:text-white bg-zinc-100/90 dark:bg-zinc-800/80"
                              : "font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                          }`}
                        >
                          <Icon className={`w-[17px] h-[17px] shrink-0 ${active ? "text-[#141417] dark:text-white" : "text-zinc-400 dark:text-zinc-500"}`} />
                          <span className="truncate">{label}</span>
                          {item.id === "review" && pendingApprovals.length > 0 && (
                            <span className="ml-auto text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#1C1D20] text-white dark:bg-white dark:text-zinc-900">
                              {pendingApprovals.length}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })
            )}
          </nav>
        </div>

        {/* Bottom Utility Links (clean, never clips nav items!) */}
        <div className="pt-3 mt-2 border-t border-zinc-100 dark:border-zinc-800/80 space-y-0.5 shrink-0">
            {canAccessPage("settings", user.role) && (
              <button
                type="button"
                onClick={() => navigate("settings")}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] font-medium transition-colors ${
                  page === "settings"
                    ? "text-[#141417] dark:text-white bg-zinc-100 dark:bg-zinc-800"
                    : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                }`}
              >
                <Settings className="w-[17px] h-[17px]" />
                Settings
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate("kb")}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] font-medium transition-colors ${
                page === "kb"
                  ? "text-[#141417] dark:text-white bg-zinc-100 dark:bg-zinc-800"
                  : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
              }`}
            >
              <HelpCircle className="w-[17px] h-[17px]" />
              Help Center
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-500/10 transition-colors"
            >
              <LogOut className="w-[17px] h-[17px]" />
              Log out
            </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Minimal Top Header (matches reference) */}
        <header className="sticky top-0 z-20 bg-[#EFEFF1]/90 dark:bg-[#0D0D0F]/90 backdrop-blur-md px-4 sm:px-8 pt-5 pb-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-full bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 shadow-sm border border-zinc-200/70 dark:border-zinc-800"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-[#1A1A1E] dark:text-white truncate">
              {activeNavLabel}
            </h1>
            {systemStatus?.portalOutage && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                Outage
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {/* Pill Search Bar */}
            {isStudent ? (
              <button
                type="button"
                onClick={() => navigate("raise")}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full bg-[#1C1D20] hover:bg-black text-white dark:bg-white dark:text-zinc-900 transition-colors shadow-sm"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Raise a Ticket
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                className="hidden sm:inline-flex items-center gap-2 w-56 md:w-64 px-4 py-2 text-xs text-zinc-500 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_3px_rgba(0,0,0,0.03)] hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
                title="Open Command Palette (Ctrl+K)"
              >
                <Search className="w-3.5 h-3.5 text-zinc-400" />
                <span>Search...</span>
                <kbd className="ml-auto text-[10px] font-mono text-zinc-400">⌘K</kbd>
              </button>
            )}

            {/* Theme toggle circle */}
            <button
              type="button"
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              onClick={() => setDark((d) => !d)}
              className="w-9 h-9 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors shadow-sm"
              title="Toggle light/dark theme"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Notification Bell Circle (BOTH student & staff, live 15s polling) */}
            <div className="relative">
              <button
                type="button"
                aria-label={`Notifications (${unreadCount} unread)`}
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                className="relative w-9 h-9 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors shadow-sm"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span
                    data-testid="notif-badge"
                    className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center"
                  >
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 card p-3.5 z-30 shadow-xl animate-fade-in space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-semibold">
                      Notifications ({unreadCount} unread)
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.markAllNotificationsRead();
                          await refreshNotifications();
                        }}
                        className="text-[10.5px] font-medium text-indigo-600 hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-zinc-400 py-2">All caught up.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-64 overflow-y-auto">
                      {notifications.slice(0, 5).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={async () => {
                            if (!n.read) {
                              await api.markNotificationRead(n.id).catch(() => {});
                              await refreshNotifications();
                            }
                            if (n.ticketId) openTicket(n.ticketId);
                          }}
                          className={`w-full text-left p-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs transition-colors ${
                            !n.read ? "bg-zinc-50 dark:bg-zinc-800/60" : ""
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold truncate">{n.subject}</span>
                            {!n.read && <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />}
                          </div>
                          <div className="text-[11px] text-zinc-500 truncate mt-0.5">{n.body}</div>
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate("notifications")}
                    className="w-full text-center text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 pt-2 border-t border-zinc-100 dark:border-zinc-800"
                  >
                    View all notifications →
                  </button>
                </div>
              )}
            </div>

            {/* User Avatar Chip */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                aria-label="Account menu"
                className="w-9 h-9 rounded-full bg-[#1C1D20] dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold flex items-center justify-center shadow-sm hover:scale-105 transition-transform"
              >
                {getInitials(user.name)}
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 card p-3.5 z-30 shadow-xl animate-fade-in space-y-2.5">
                  <div>
                    <div className="text-xs font-semibold">{user.name}</div>
                    <div className="text-[11px] text-zinc-500 truncate">{user.email}</div>
                    <span className="inline-block mt-1.5 text-[10px] font-medium uppercase tracking-wide px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                      {user.role}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-1">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-xl px-2.5 py-1.5 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Log out
                    </button>
                    <button
                      type="button"
                      onClick={handleLogoutAll}
                      className="w-full flex items-center gap-2 text-[11px] font-medium text-zinc-500 hover:text-rose-600 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl px-2.5 py-1.5 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign out everywhere
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main
          key={page + (selectedTicketId || "")}
          className="flex-1 max-w-[1380px] w-full mx-auto px-4 sm:px-8 pb-8 pt-2 animate-fade-in"
        >
          {apiError && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-200 px-4 py-3 text-xs"
            >
              <span>{apiError}</span>
              <button
                type="button"
                onClick={() => refreshAll()}
                className="inline-flex items-center gap-1 font-semibold px-3 py-1 rounded-full bg-white dark:bg-zinc-900 border border-rose-200 dark:border-rose-500/40 hover:bg-rose-100/50"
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
                  className="mt-3 text-xs font-medium bg-[#1C1D20] hover:bg-black text-white px-5 py-2.5 rounded-full"
                >
                  Return to {isStudent ? "Home" : "Dashboard"}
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
                    onRaiseTicket={() => {
                      setRaisePrefill({ topic: "", text: "" });
                      navigate("raise");
                    }}
                    onRaiseWithTemplate={(topic, text) => {
                      setRaisePrefill({ topic, text });
                      navigate("raise");
                    }}
                    onViewAll={() => navigate("my_tickets")}
                    onOpenTicket={openTicket}
                  />
                )}
                {page === "raise" && isStudent && (
                  <RaiseTicketView
                    key={`${raisePrefill.topic}:${raisePrefill.text}`}
                    initialTopic={raisePrefill.topic}
                    initialText={raisePrefill.text}
                    onSubmitTicket={handleStudentSubmit}
                    onOpenTicket={openTicket}
                    onBackHome={() => navigate("home")}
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
                {page === "kb" && (
                  isStudent ? (
                    <HelpCenterView
                      onRaiseWithPrefill={(prefillText) => {
                        setRaisePrefill({ topic: "", text: prefillText || "" });
                        navigate("raise");
                      }}
                    />
                  ) : (
                    <KbView kb={kb} />
                  )
                )}
                {page === "review" && (
                  <ReviewQueueView
                    tickets={tickets}
                    currentUser={user}
                    onReview={handleReview}
                    onOpenTicket={openTicket}
                    onRefresh={() => {
                      refreshAll();
                      refreshNotifications();
                    }}
                  />
                )}
                {page === "notifications" && (
                  <NotificationsView
                    user={user}
                    onOpenTicket={openTicket}
                    onUnreadChanged={(cnt) => setUnreadCount(cnt)}
                  />
                )}
                {page === "analytics" && <AnalyticsPageView analytics={analytics} />}
                {page === "workflow" && <WorkflowView kb={kb} />}
                {page === "safety" && <SafetyArenaView />}
                {page === "users" && <AdminUsersView />}
                {page === "tests" && <TestsView />}
                {page === "settings" && (
                  isStudent ? (
                    <StudentSettingsView
                      user={user}
                      dark={dark}
                      onToggleTheme={() => setDark((d) => !d)}
                      onUserUpdated={(updatedUser) => {
                        setUser(updatedUser);
                        showToast("Preferences saved.");
                      }}
                      onLogoutAll={handleLogoutAll}
                    />
                  ) : (
                    <SettingsView
                      health={health}
                      systemStatus={systemStatus}
                      dark={dark}
                      onToggleTheme={() => setDark((d) => !d)}
                      onToggleOutage={handleToggleOutage}
                      onToggleFallback={user.role === "admin" ? handleToggleFallback : null}
                      onResetStore={user.role === "admin" ? handleResetStore : null}
                    />
                  )
                )}
              </>
            )}
          </Suspense>
        </main>

        {/* Mobile Bottom Navigation for Students */}
        {isStudent && (
          <nav
            aria-label="Student mobile navigation"
            className="lg:hidden sticky bottom-0 z-20 bg-white/95 dark:bg-[#131316]/95 backdrop-blur border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-5 py-1.5 px-1"
          >
            {navItems
              .filter((n) => ["home", "raise", "my_tickets", "notifications", "kb"].includes(n.id))
              .map((item) => {
                const Icon = item.icon;
                const active =
                  page === item.id ||
                  (page === "student_ticket_detail" && item.id === "my_tickets");
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={item.label}
                    onClick={() => navigate(item.id)}
                    className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10px] font-medium ${
                      active ? "text-zinc-900 dark:text-white" : "text-zinc-400"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="truncate max-w-full">{item.label.replace("Raise a ", "").replace("Help Center", "Help")}</span>
                    {item.id === "notifications" && unreadCount > 0 && (
                      <span className="absolute top-1 right-3 w-2 h-2 rounded-full bg-rose-500" />
                    )}
                  </button>
                );
              })}
          </nav>
        )}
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
