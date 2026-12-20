const JSON_HEADERS = { "Content-Type": "application/json" };
const TOKEN_KEY = "resolveai_auth_token";
// Locally empty (uses Vite dev proxy). On Vercel, set VITE_API_URL to your deployed backend URL.
const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setStoredToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

async function request(url, options = {}) {
  const token = getStoredToken();
  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};
  const res = await fetch(`${API_BASE}${url}`, {
    ...options,
    headers: { ...JSON_HEADERS, ...authHeaders, ...(options.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  // Auth
  demoAccounts: () => request("/api/auth/demo-accounts"),
  register: (name, email, password) =>
    request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ name, email, password }),
    }),
  login: (email, password) =>
    request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  me: () => request("/api/auth/me"),
  logout: () => request("/api/auth/logout", { method: "POST" }),
  logoutAll: () => request("/api/auth/logout-all", { method: "POST" }),
  changePassword: (currentPassword, newPassword) =>
    request("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  // Admin Users
  listAdminUsers: () => request("/api/admin/users"),
  createAdminUser: (payload) =>
    request("/api/admin/users", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deactivateUser: (id) =>
    request(`/api/admin/users/${encodeURIComponent(id)}/deactivate`, {
      method: "POST",
    }),
  activateUser: (id) =>
    request(`/api/admin/users/${encodeURIComponent(id)}/activate`, {
      method: "POST",
    }),
  resetUserPassword: (id, tempPassword) =>
    request(`/api/admin/users/${encodeURIComponent(id)}/reset-password`, {
      method: "POST",
      body: JSON.stringify({ tempPassword }),
    }),

  // Core
  health: () => request("/api/health"),
  kb: () => request("/api/kb"),
  analytics: () => request("/api/analytics"),
  systemStatus: () => request("/api/system-status"),
  setSystemStatus: (portalOutage) =>
    request("/api/system-status", {
      method: "POST",
      body: JSON.stringify({ portalOutage }),
    }),
  listTickets: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.queue) qs.set("queue", params.queue);
    if (params.needsHuman !== undefined) qs.set("needsHuman", String(params.needsHuman));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request(`/api/tickets${suffix}`);
  },
  getTicket: (id) => request(`/api/tickets/${encodeURIComponent(id)}`),
  createTicket: (payload) =>
    request("/api/tickets", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  reviewTicket: (id, decision, reviewerNote = "", checklist = null) =>
    request(`/api/tickets/${encodeURIComponent(id)}/review`, {
      method: "POST",
      body: JSON.stringify({
        decision,
        reviewerNote,
        ...(checklist ? { checklist } : {}),
      }),
    }),
  replyToTicket: (id, text) =>
    request(`/api/tickets/${encodeURIComponent(id)}/reply`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  audit: (ticketId) =>
    request(ticketId ? `/api/audit?ticketId=${encodeURIComponent(ticketId)}` : "/api/audit"),
  listDemos: () => request("/api/demo"),
  runDemo: (caseId) =>
    request(`/api/demo/${encodeURIComponent(caseId)}`, {
      method: "POST",
    }),
  runTests: (fallback = false) =>
    request(`/api/tests/run${fallback ? "?fallback=true" : ""}`),
  resetStore: () =>
    request("/api/store/reset", {
      method: "POST",
    }),
  setFallbackMode: (forceFallback) =>
    request("/api/settings/fallback", {
      method: "POST",
      body: JSON.stringify({ forceFallback }),
    }),
  compare: (variantA, variantB) =>
    request("/api/compare", {
      method: "POST",
      body: JSON.stringify({ variantA, variantB }),
    }),
  listIncidents: () => request("/api/incidents"),
  postIncidentUpdate: (id, message) =>
    request(`/api/incidents/${encodeURIComponent(id)}/update`, {
      method: "POST",
      body: JSON.stringify({ message }),
    }),
  resolveIncident: (id, note = "") =>
    request(`/api/incidents/${encodeURIComponent(id)}/resolve`, {
      method: "POST",
      body: JSON.stringify({ note }),
    }),
  runSafety: (mode = "fallback") =>
    request("/api/safety/run", {
      method: "POST",
      body: JSON.stringify({ mode }),
    }),

  // Notifications & Reviewer Assist
  listNotifications: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.event) qs.set("event", params.event);
    if (params.channel) qs.set("channel", params.channel);
    if (params.ticketId) qs.set("ticketId", params.ticketId);
    if (params.read !== undefined && params.read !== "") qs.set("read", String(params.read));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request(`/api/notifications${suffix}`);
  },
  markNotificationRead: (id) =>
    request(`/api/notifications/${encodeURIComponent(id)}/read`, { method: "POST" }),
  markAllNotificationsRead: () =>
    request("/api/notifications/read-all", { method: "POST" }),
  reviewerReply: (id, text, sendAs = "reply") =>
    request(`/api/tickets/${encodeURIComponent(id)}/reviewer-reply`, {
      method: "POST",
      body: JSON.stringify({ text, sendAs }),
    }),
  addInternalNote: (id, text) =>
    request(`/api/tickets/${encodeURIComponent(id)}/internal-note`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  reassignQueue: (id, destinationQueue) =>
    request(`/api/tickets/${encodeURIComponent(id)}/reassign`, {
      method: "POST",
      body: JSON.stringify({ destinationQueue }),
    }),

  // Student Experience
  searchKb: (q = "", category = "") => {
    const qs = new URLSearchParams();
    if (q) qs.set("q", q);
    if (category && category !== "all") qs.set("category", category);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request(`/api/kb/search${suffix}`);
  },
  escalateTicket: (id) =>
    request(`/api/tickets/${encodeURIComponent(id)}/escalate`, { method: "POST" }),
  resolveTicket: (id) =>
    request(`/api/tickets/${encodeURIComponent(id)}/resolve`, { method: "POST" }),
  submitFeedback: (id, rating, comment = "") =>
    request(`/api/tickets/${encodeURIComponent(id)}/feedback`, {
      method: "POST",
      body: JSON.stringify({ rating, comment }),
    }),
  updatePreferences: (payload) =>
    request("/api/auth/preferences", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  // Reviewer/Admin Ops
  claimTicket: (id) =>
    request(`/api/tickets/${encodeURIComponent(id)}/claim`, { method: "POST" }),
  releaseTicket: (id) =>
    request(`/api/tickets/${encodeURIComponent(id)}/release`, { method: "POST" }),
  markDuplicate: (id, duplicateOf) =>
    request(`/api/tickets/${encodeURIComponent(id)}/mark-duplicate`, {
      method: "POST",
      body: JSON.stringify({ duplicateOf }),
    }),
  bulkAction: (payload) =>
    request("/api/tickets/bulk", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  analyticsFiltered: (hideDemo = false) =>
    request(`/api/analytics${hideDemo ? "?hideDemo=true" : ""}`),
};
