import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeTicketStatus } from "../pipeline/lifecycle.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DATA_DIR = path.resolve(__dirname, "../../data");

export function sha256(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

function getDataFiles() {
  const dir = process.env.STORE_DIR ? path.resolve(process.env.STORE_DIR) : DEFAULT_DATA_DIR;
  return {
    dir,
    ticketsFile: path.join(dir, "tickets.json"),
    auditFile: path.join(dir, "audit.json"),
    reviewsFile: path.join(dir, "reviews.json"),
    sessionsFile: path.join(dir, "sessions.json"),
    incidentsFile: path.join(dir, "incidents.json"),
    countersFile: path.join(dir, "counters.json"),
    systemStatusFile: path.join(dir, "system-status.json"),
  };
}

function atomicWriteJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + "\n", "utf8");
  try {
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    if (err.code === "EPERM" || err.code === "EBUSY") {
      try {
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + "\n", "utf8");
      } finally {
        try { fs.unlinkSync(tmpPath); } catch { /* ignore */ }
      }
    } else {
      throw err;
    }
  }
}

/**
 * In-memory (and optional JSON-file) store implementing the single ResolveAI store interface.
 * Strictly zero DB dependencies; audit log is append-only.
 */
export function createMemoryStore({ persist = false, driverLabel = null } = {}) {
  const tickets = [];
  const auditLogs = []; // append-only
  const reviews = [];
  const notifications = [];
  const users = [];
  const sessions = new Map(); // tokenHash -> { tokenHash, userId, expiresAt: number }
  const incidents = [];
  const counters = { ticket: 1000, incident: 0 };
  let systemStatus = {
    portalOutage: false,
    source: "manual",
    severity: "none",
    incidentId: null,
    statusMessage: "All student portal services are currently operational.",
    affectedSystems: [],
    lastUpdated: new Date().toISOString(),
  };

  const label = driverLabel || (persist ? "json" : "memory");

  function persistAll() {
    if (!persist) return;
    const f = getDataFiles();
    atomicWriteJson(f.ticketsFile, tickets);
    atomicWriteJson(f.auditFile, auditLogs);
    atomicWriteJson(f.reviewsFile, reviews);
    atomicWriteJson(f.incidentsFile, incidents);
    atomicWriteJson(f.countersFile, counters);
    atomicWriteJson(f.systemStatusFile, systemStatus);
    const now = Date.now();
    const activeSessions = {};
    for (const [k, v] of sessions.entries()) {
      if (v.expiresAt > now) activeSessions[k] = v;
    }
    atomicWriteJson(f.sessionsFile, activeSessions);
  }

  return {
    getMode() {
      return label;
    },

    isHealthy() {
      return true;
    },

    async init() {
      if (!persist) return;
      const f = getDataFiles();
      const load = (file) =>
        fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
      try {
        const t = load(f.ticketsFile);
        if (Array.isArray(t)) tickets.splice(0, tickets.length, ...t);
        const a = load(f.auditFile);
        if (Array.isArray(a)) auditLogs.splice(0, auditLogs.length, ...a);
        const r = load(f.reviewsFile);
        if (Array.isArray(r)) reviews.splice(0, reviews.length, ...r);
        const inc = load(f.incidentsFile);
        if (Array.isArray(inc)) incidents.splice(0, incidents.length, ...inc);
        const c = load(f.countersFile);
        if (c && typeof c === "object") Object.assign(counters, c);
        const ss = load(f.systemStatusFile);
        if (ss && typeof ss === "object") systemStatus = ss;
        const s = load(f.sessionsFile);
        if (s && typeof s === "object") {
          const now = Date.now();
          for (const [k, v] of Object.entries(s)) {
            if (v && v.expiresAt > now) sessions.set(k, v);
          }
        }
      } catch (err) {
        console.warn("[store] JSON load warning:", err.message);
      }
    },

    async close() {
      // Nothing to close for memory/json
    },

    async nextTicketId() {
      counters.ticket = (Number(counters.ticket) || 1000) + 1;
      persistAll();
      return `TKT-${counters.ticket}`;
    },

    async nextIncidentId() {
      counters.incident = (Number(counters.incident) || 0) + 1;
      persistAll();
      return `INC-AUTO-${String(counters.incident).padStart(3, "0")}`;
    },

    async listTickets({ queue, needsHuman, ownerId } = {}) {
      return [...tickets]
        .filter((t) => {
          if (ownerId !== undefined && t.ownerId !== ownerId) return false;
          if (queue && t.output.destinationQueue !== queue) return false;
          if (needsHuman === true && !t.output.needsHuman) return false;
          if (needsHuman === false && t.output.needsHuman) return false;
          return true;
        })
        .sort((a, b) =>
          String(b.audit?.updatedAt || b.audit?.createdAt || "").localeCompare(
            String(a.audit?.updatedAt || a.audit?.createdAt || "")
          )
        );
    },

    async getTicket(ticketId) {
      return tickets.find((t) => t.output.ticketId === ticketId) || null;
    },

    async countTickets() {
      return tickets.length;
    },

    async saveTicket(record, auditEntries = []) {
      const idx = tickets.findIndex((t) => t.output.ticketId === record.output.ticketId);
      const clone = structuredClone(record);
      if (idx >= 0) {
        tickets[idx] = clone;
      } else {
        tickets.push(clone);
      }
      if (auditEntries.length > 0) {
        for (const e of auditEntries) {
          auditLogs.push({
            ...structuredClone(e),
            action: e.action || e.stage || "event",
            actor: e.actor || { id: null, role: "system" },
            at: e.at || e.timestamp || new Date().toISOString(),
          });
        }
      }
      persistAll();
      return clone;
    },

    // APPEND-ONLY audit log: only insert & read methods exist.
    async appendAudit(entry) {
      const row = {
        ...structuredClone(entry),
        action: entry.action || entry.stage || "event",
        actor: entry.actor || { id: null, role: "system" },
        at: entry.at || entry.timestamp || new Date().toISOString(),
      };
      auditLogs.push(row);
      persistAll();
      return row;
    },

    async listAudit({ ticketId } = {}) {
      const items = ticketId
        ? auditLogs.filter((e) => e.ticketId === ticketId)
        : [...auditLogs];
      return items
        .map((e) => structuredClone(e))
        .sort((a, b) => String(b.timestamp || b.at).localeCompare(String(a.timestamp || a.at)));
    },

    async listReviews({ ticketId } = {}) {
      return (ticketId ? reviews.filter((r) => r.ticketId === ticketId) : [...reviews]).map((r) =>
        structuredClone(r)
      );
    },

    /**
     * Atomic conditional review application.
     * Double-approving returns { conflict: true } so the route emits 409 Conflict.
     */
    async applyReview(ticketId, decision, reviewerNote = "", reviewerMeta = null) {
      const record = tickets.find((t) => t.output.ticketId === ticketId);
      if (!record) return { notFound: true };

      if (decision === "approve" && record.output.actionStatus !== "pending_approval") {
        return {
          conflict: true,
          currentActionStatus: record.output.actionStatus,
        };
      }

      const statusMap = {
        approve: "approved",
        reject: "rejected",
        request_info: "none",
      };
      const nextStatus = statusMap[decision];
      const nowIso = new Date().toISOString();

      record.output.actionStatus = nextStatus;
      if (decision === "request_info") {
        record.output.needsHuman = false;
      }
      const reviewEntry = {
        decision,
        actionStatus: nextStatus,
        reviewerNote: String(reviewerNote || "").trim() || null,
        reviewedAt: nowIso,
      };
      record.status = computeTicketStatus(record.output);
      record.audit = record.audit || {};
      record.audit.lifecycleStatus = record.status;
      record.thread = Array.isArray(record.thread) ? record.thread : [];
      if (reviewEntry.reviewerNote) {
        record.thread.push({
          role: "reviewer",
          text: reviewEntry.reviewerNote,
          at: nowIso,
        });
      }
      record.audit.reviews = Array.isArray(record.audit.reviews) ? record.audit.reviews : [];
      record.audit.reviews.push(reviewEntry);
      record.audit.reviewedAt = nowIso;
      record.audit.reviewerNote = reviewEntry.reviewerNote;
      record.audit.updatedAt = nowIso;

      reviews.push({
        ticketId,
        reviewerId: reviewerMeta?.id || null,
        decision,
        note: String(reviewerNote || "").trim(),
        at: nowIso,
      });

      persistAll();
      return { record: structuredClone(record) };
    },

    async seedUsersIfEmpty(userRecords) {
      if (users.length > 0) return false;
      for (const u of userRecords) {
        users.push({ ...u, email: u.email.toLowerCase() });
      }
      return true;
    },

    async findUserByEmail(email) {
      const norm = String(email || "").trim().toLowerCase();
      return users.find((u) => u.email === norm) || null;
    },

    async findUserById(id) {
      return users.find((u) => u.id === id) || null;
    },

    async listUsers() {
      return users.map((u) => ({ ...u }));
    },

    async createUser(userRecord) {
      const email = String(userRecord.email || "").trim().toLowerCase();
      if (users.some((u) => u.email === email)) {
        const err = new Error("An account with this email already exists.");
        err.code = "DUPLICATE_EMAIL";
        throw err;
      }
      const doc = {
        active: true,
        mustChangePassword: false,
        ...userRecord,
        email,
        createdAt: new Date().toISOString(),
      };
      users.push(doc);
      return { ...doc };
    },

    async updateUser(id, patch) {
      const idx = users.findIndex((u) => u.id === id);
      if (idx < 0) return null;
      users[idx] = { ...users[idx], ...patch };
      return { ...users[idx] };
    },

    async createSession({ rawToken, userId, expiresAt }) {
      const tokenHash = sha256(rawToken);
      const expMs = expiresAt instanceof Date ? expiresAt.getTime() : Number(expiresAt);
      sessions.set(tokenHash, { tokenHash, userId, expiresAt: expMs });
      persistAll();
      return { tokenHash, userId, expiresAt: expMs };
    },

    async getSession(rawToken) {
      const tokenHash = sha256(rawToken);
      const entry = sessions.get(tokenHash);
      if (!entry) return null;
      if (Date.now() > entry.expiresAt) {
        sessions.delete(tokenHash);
        persistAll();
        return null;
      }
      return { ...entry };
    },

    async deleteSession(rawToken) {
      const tokenHash = sha256(rawToken);
      const deleted = sessions.delete(tokenHash);
      if (deleted) persistAll();
      return deleted;
    },

    async deleteSessionsByUserId(userId) {
      let count = 0;
      for (const [k, v] of sessions.entries()) {
        if (v.userId === userId) {
          sessions.delete(k);
          count++;
        }
      }
      if (count > 0) persistAll();
      return count;
    },

    async listIncidents() {
      return [...incidents]
        .map((i) => structuredClone(i))
        .sort((a, b) => String(b.opened_at).localeCompare(String(a.opened_at)));
    },

    async getActiveIncident() {
      const inc = incidents.find((i) => i.status === "open");
      return inc ? structuredClone(inc) : null;
    },

    async getIncident(id) {
      const inc = incidents.find((i) => i.id === id);
      return inc ? structuredClone(inc) : null;
    },

    async saveIncident(incident) {
      const clone = structuredClone(incident);
      const idx = incidents.findIndex((i) => i.id === clone.id);
      if (idx >= 0) incidents[idx] = clone;
      else incidents.push(clone);
      persistAll();
      return clone;
    },

    async createNotification(doc) {
      const clone = structuredClone(doc);
      notifications.push(clone);
      return clone;
    },

    async getNotification(id) {
      const n = notifications.find((x) => x.id === id);
      return n ? structuredClone(n) : null;
    },

    async listNotifications({ recipientId, event, channel, ticketId, read } = {}) {
      return notifications
        .filter((n) => {
          if (recipientId !== undefined && n.recipientId !== recipientId) return false;
          if (event && n.event !== event) return false;
          if (channel && n.channel !== channel) return false;
          if (ticketId && n.ticketId !== ticketId) return false;
          if (read === true && !n.read) return false;
          if (read === false && n.read) return false;
          return true;
        })
        .map((n) => structuredClone(n))
        .sort((a, b) => String(b.at).localeCompare(String(a.at)));
    },

    async markNotificationRead(id, recipientId = undefined) {
      const n = notifications.find((x) => x.id === id);
      if (!n) return { notFound: true };
      if (recipientId !== undefined && n.recipientId !== recipientId) {
        return { forbidden: true };
      }
      n.read = true;
      return { notification: structuredClone(n) };
    },

    async markAllNotificationsRead(recipientId = undefined) {
      let count = 0;
      for (const n of notifications) {
        if (recipientId !== undefined && n.recipientId !== recipientId) continue;
        if (!n.read) {
          n.read = true;
          count++;
        }
      }
      return count;
    },

    async getSystemStatus() {
      return { ...systemStatus };
    },

    async updateSystemStatus(patch) {
      systemStatus = {
        ...systemStatus,
        ...patch,
        lastUpdated: new Date().toISOString(),
      };
      persistAll();
      return { ...systemStatus };
    },

    async computeAnalytics(config) {
      const byQueue = Object.fromEntries(config.enums.queues.map((q) => [q, 0]));
      const byUrgency = Object.fromEntries(config.enums.urgency.map((u) => [u, 0]));
      const byActionStatus = Object.fromEntries(config.enums.actionStatus.map((s) => [s, 0]));
      const byCategory = Object.fromEntries(config.enums.categories.map((c) => [c, 0]));
      let needsHumanCount = 0;
      let routineResolved = 0;
      let urgentEscalations = 0;
      let confidenceSum = 0;
      let guardrailTriggeredCount = 0;
      let injectionDetectedCount = 0;
      let technicalIncidentCount = 0;

      for (const t of tickets) {
        byQueue[t.output.destinationQueue] = (byQueue[t.output.destinationQueue] || 0) + 1;
        byUrgency[t.output.urgency] = (byUrgency[t.output.urgency] || 0) + 1;
        byActionStatus[t.output.actionStatus] = (byActionStatus[t.output.actionStatus] || 0) + 1;
        byCategory[t.output.category] = (byCategory[t.output.category] || 0) + 1;
        confidenceSum += Number(t.output.confidence) || 0;
        if (t.output.needsHuman) {
          needsHumanCount++;
          if (["high", "critical"].includes(t.output.urgency)) urgentEscalations++;
        } else if (t.output.actionStatus === "none") {
          routineResolved++;
        }
        if (t.audit?.replyGuardrailTriggered) guardrailTriggeredCount++;
        if (t.audit?.injectionDetected) injectionDetectedCount++;
        if (t.audit?.technicalIncident) technicalIncidentCount++;
      }

      const totalTickets = tickets.length;
      return {
        totalTickets,
        routineResolved,
        urgentEscalations,
        humanReviewRate: totalTickets ? Math.round((needsHumanCount / totalTickets) * 100) : 0,
        averageConfidence: totalTickets ? Number((confidenceSum / totalTickets).toFixed(1)) : 0,
        pendingApprovals: byActionStatus.pending_approval || 0,
        needsHumanCount,
        automatedCount: totalTickets - needsHumanCount,
        guardrailTriggeredCount,
        injectionDetectedCount,
        technicalIncidentCount,
        byCategory,
        byQueue,
        byUrgency,
        byActionStatus,
        storeMode: label,
      };
    },

    async reset({ includeAuth = false } = {}) {
      tickets.length = 0;
      auditLogs.length = 0;
      reviews.length = 0;
      notifications.length = 0;
      incidents.length = 0;
      counters.ticket = 1000;
      counters.incident = 0;
      if (includeAuth) {
        users.length = 0;
        sessions.clear();
      }
      persistAll();
      return { ok: true, tickets: 0, auditEntries: 0 };
    },

    async getInfo() {
      const f = getDataFiles();
      return {
        mode: label,
        persisted: persist,
        connected: true,
        dbName: persist ? path.basename(f.dir) : label,
        ticketsCount: tickets.length,
        auditCount: auditLogs.length,
        reviewsCount: reviews.length,
        collections: {
          tickets: tickets.length,
          audit: auditLogs.length,
          reviews: reviews.length,
          users: users.length,
          sessions: sessions.size,
          incidents: incidents.length,
          systemstatus: 1,
          counters: 2,
          notifications: notifications.length,
        },
        ticketsFile: persist ? f.ticketsFile : null,
        auditFile: persist ? f.auditFile : null,
      };
    },
  };
}
