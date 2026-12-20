import mongoose from "mongoose";
import { registerModels } from "./models.js";
import { sha256 } from "./memoryStore.js";
import { computeTicketStatus } from "../pipeline/lifecycle.js";

function dbUnavailableError(msg = "Database temporarily unavailable.") {
  const err = new Error(msg);
  err.statusCode = 503;
  return err;
}

function docToTicketRecord(doc) {
  if (!doc) return null;
  return {
    output: doc.output,
    status: doc.status,
    ownerId: doc.ownerId ?? null,
    ownerName: doc.ownerName ?? null,
    incidentId: doc.incidentId ?? null,
    thread: Array.isArray(doc.thread) ? doc.thread : [],
    audit: doc.audit || {},
    slaTargetMinutes: doc.slaTargetMinutes ?? null,
    slaDueAt: doc.slaDueAt ?? null,
    slaState: doc.slaState ?? null,
    firstReviewerReplyAt: doc.firstReviewerReplyAt ?? null,
    sentiment: doc.sentiment || "neutral",
    sentimentSignals: Array.isArray(doc.sentimentSignals) ? doc.sentimentSignals : [],
    internalNotes: Array.isArray(doc.internalNotes) ? doc.internalNotes : [],
    studentRepliedAt: doc.studentRepliedAt ?? null,
    studentHasUnreadReply: Boolean(doc.studentHasUnreadReply),
    lastReviewerId: doc.lastReviewerId ?? null,
    lastReviewerName: doc.lastReviewerName ?? null,
    studentEscalated: Boolean(doc.studentEscalated),
    studentResolved: Boolean(doc.studentResolved),
    studentFeedback: doc.studentFeedback ?? null,
    isDemo: Boolean(doc.isDemo),
    assignedTo: doc.assignedTo ?? null,
    assignedToName: doc.assignedToName ?? null,
    claimedAt: doc.claimedAt ?? null,
    duplicateOf: doc.duplicateOf ?? null,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt || null,
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : doc.updatedAt || null,
  };
}

function buildTicketDocFields(record) {
  const out = record.output || {};
  return {
    ticketId: out.ticketId,
    ownerId: record.ownerId ?? null,
    ownerName: record.ownerName ?? null,
    // Always store already-redacted text (never raw OTP/password/card numbers)
    text: String(record.audit?.sanitizedText || record.text || ""),
    output: out,
    status: record.status || computeTicketStatus(out),
    urgency: out.urgency || "medium",
    category: out.category || "unknown",
    destinationQueue: out.destinationQueue || "general_review",
    needsHuman: Boolean(out.needsHuman),
    actionStatus: out.actionStatus || "none",
    minutesToDeadline: typeof out.minutesToDeadline === "number" ? out.minutesToDeadline : null,
    incidentId: record.incidentId ?? record.audit?.incidentId ?? null,
    engine: record.audit?.extractorSource === "groq" ? "groq" : "fallback",
    thread: Array.isArray(record.thread) ? record.thread : [],
    audit: record.audit || {},
    slaTargetMinutes: record.slaTargetMinutes ?? null,
    slaDueAt: record.slaDueAt ?? null,
    slaState: record.slaState ?? null,
    firstReviewerReplyAt: record.firstReviewerReplyAt ?? null,
    sentiment: record.sentiment || "neutral",
    sentimentSignals: Array.isArray(record.sentimentSignals) ? record.sentimentSignals : [],
    internalNotes: Array.isArray(record.internalNotes) ? record.internalNotes : [],
    studentRepliedAt: record.studentRepliedAt ?? null,
    studentHasUnreadReply: Boolean(record.studentHasUnreadReply),
    lastReviewerId: record.lastReviewerId ?? null,
    lastReviewerName: record.lastReviewerName ?? null,
    studentEscalated: Boolean(record.studentEscalated),
    studentResolved: Boolean(record.studentResolved),
    studentFeedback: record.studentFeedback ?? null,
    isDemo: Boolean(record.isDemo),
    assignedTo: record.assignedTo ?? null,
    assignedToName: record.assignedToName ?? null,
    claimedAt: record.claimedAt ?? null,
    duplicateOf: record.duplicateOf ?? null,
  };
}

/**
 * MongoDB / Mongoose store implementing the exact same interface as createMemoryStore.
 */
export function createMongoStore({ uri, dbName = "resolveai", timeoutMs = 5000 } = {}) {
  let conn = null;
  let models = null;

  function isHealthy() {
    return Boolean(conn && conn.readyState === 1);
  }

  function assertConnected() {
    if (!isHealthy()) {
      throw dbUnavailableError("MongoDB connection is not active.");
    }
  }

  return {
    getMode() {
      return "mongo";
    },

    isHealthy,

    async init() {
      if (!uri || typeof uri !== "string" || !uri.trim()) {
        throw new Error("MONGODB_URI is empty.");
      }
      if (!/^mongodb(\+srv)?:\/\//i.test(uri.trim())) {
        throw new Error("MONGODB_URI must start with mongodb:// or mongodb+srv://");
      }

      conn = mongoose.createConnection(uri.trim(), {
        dbName: dbName || "resolveai",
        serverSelectionTimeoutMS: timeoutMs,
        connectTimeoutMS: timeoutMs,
      });

      await conn.asPromise();
      models = registerModels(conn);

      // Verify with a real ping + read server version before reporting connected
      await conn.db.admin().ping();
      const serverInfo = await conn.db.admin().serverInfo().catch(() => null);
      const serverVersion = serverInfo?.version || "unknown";

      // Eagerly create collections and indexes so the database appears immediately in Compass
      const modelList = [
        models.Ticket,
        models.Audit,
        models.Review,
        models.User,
        models.Session,
        models.Incident,
        models.SystemStatus,
        models.Counter,
        models.Notification,
      ];
      for (const M of modelList) {
        await M.createCollection().catch(() => {});
        await M.init();
      }

      // Seed ticket counter at 1000 only if absent so first ticket is TKT-1001
      await models.Counter.updateOne(
        { _id: "ticket" },
        { $setOnInsert: { seq: 1000 } },
        { upsert: true }
      );
      await models.Counter.updateOne(
        { _id: "incident" },
        { $setOnInsert: { seq: 0 } },
        { upsert: true }
      );
      await models.SystemStatus.updateOne(
        { _id: "portal" },
        {
          $setOnInsert: {
            portalOutage: false,
            source: "manual",
            severity: "none",
            incidentId: null,
            statusMessage: "All student portal services are currently operational.",
            affectedSystems: [],
            lastUpdated: new Date().toISOString(),
          },
        },
        { upsert: true }
      );
      return { dbName: conn.db.databaseName, serverVersion };
    },

    async close() {
      if (conn) {
        await conn.close().catch(() => {});
        conn = null;
        models = null;
      }
    },

    async nextTicketId() {
      assertConnected();
      // Atomic increment; upsert initialized at 1001 if somehow missing
      await models.Counter.updateOne(
        { _id: "ticket" },
        { $setOnInsert: { seq: 1000 } },
        { upsert: true }
      );
      const doc = await models.Counter.findOneAndUpdate(
        { _id: "ticket" },
        { $inc: { seq: 1 } },
        { returnDocument: "after" }
      ).lean();
      return `TKT-${doc.seq}`;
    },

    async nextIncidentId() {
      assertConnected();
      const doc = await models.Counter.findOneAndUpdate(
        { _id: "incident" },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: "after" }
      ).lean();
      return `INC-AUTO-${String(doc.seq).padStart(3, "0")}`;
    },

    async listTickets({ queue, needsHuman, ownerId } = {}) {
      assertConnected();
      const filter = {};
      if (ownerId !== undefined) filter.ownerId = ownerId;
      if (queue) filter.destinationQueue = queue;
      if (needsHuman === true) filter.needsHuman = true;
      if (needsHuman === false) filter.needsHuman = false;
      const docs = await models.Ticket.find(filter).sort({ updatedAt: -1, createdAt: -1 }).lean();
      return docs.map(docToTicketRecord);
    },

    async getTicket(ticketId) {
      assertConnected();
      const doc = await models.Ticket.findOne({ ticketId }).lean();
      return docToTicketRecord(doc);
    },

    async countTickets() {
      assertConnected();
      return models.Ticket.countDocuments();
    },

    /**
     * Writes ticket + its audit entries together.
     * If the audit write fails, a newly created ticket is rolled back and the error is rethrown.
     */
    async saveTicket(record, auditEntries = []) {
      assertConnected();
      const fields = buildTicketDocFields(record);
      const existing = await models.Ticket.findOne({ ticketId: fields.ticketId }).lean();

      const saved = await models.Ticket.findOneAndUpdate(
        { ticketId: fields.ticketId },
        { $set: fields },
        { upsert: true, returnDocument: "after" }
      ).lean();

      if (auditEntries.length > 0) {
        const docs = auditEntries.map((e) => ({
          ticketId: e.ticketId || fields.ticketId,
          action: e.action || e.stage || "event",
          stage: e.stage || e.action || "event",
          status: e.status || "ok",
          actor: e.actor || { id: null, role: "system" },
          details: e.details || {},
          at: e.at ? new Date(e.at) : e.timestamp ? new Date(e.timestamp) : new Date(),
          timestamp: e.timestamp || new Date().toISOString(),
        }));
        try {
          await models.Audit.insertMany(docs, { ordered: true });
        } catch (err) {
          // Compensate if this was a brand new ticket so we never leave an unaudited ticket behind
          if (!existing) {
            await models.Ticket.deleteOne({ ticketId: fields.ticketId }).catch(() => {});
          }
          throw err;
        }
      }

      return docToTicketRecord(saved);
    },

    // APPEND-ONLY audit log: only insert and read methods are exposed.
    async appendAudit(entry) {
      assertConnected();
      const now = new Date();
      const doc = {
        ticketId: entry.ticketId,
        action: entry.action || entry.stage || "event",
        stage: entry.stage || entry.action || "event",
        status: entry.status || "ok",
        actor: entry.actor || { id: null, role: "system" },
        details: entry.details || {},
        at: entry.at ? new Date(entry.at) : entry.timestamp ? new Date(entry.timestamp) : now,
        timestamp: entry.timestamp || now.toISOString(),
      };
      const created = await models.Audit.create(doc);
      return created.toObject();
    },

    async listAudit({ ticketId } = {}) {
      assertConnected();
      const filter = ticketId ? { ticketId } : {};
      const docs = await models.Audit.find(filter).sort({ at: -1, timestamp: -1 }).lean();
      return docs;
    },

    async listReviews({ ticketId } = {}) {
      assertConnected();
      const filter = ticketId ? { ticketId } : {};
      return models.Review.find(filter).sort({ at: -1 }).lean();
    },

    /**
     * Atomic conditional review application.
     * For decision === "approve", MongoDB updates ONLY if actionStatus === "pending_approval".
     * Concurrent double-approve results in exactly one success and one { conflict: true } (409).
     */
    async applyReview(ticketId, decision, reviewerNote = "", reviewerMeta = null) {
      assertConnected();
      const nowIso = new Date().toISOString();
      const statusMap = {
        approve: "approved",
        reject: "rejected",
        request_info: "none",
      };
      const nextActionStatus = statusMap[decision];
      const cleanNote = String(reviewerNote || "").trim() || null;

      const filter = { ticketId };
      if (decision === "approve") {
        filter.actionStatus = "pending_approval";
      }

      const current = await models.Ticket.findOne({ ticketId }).lean();
      if (!current) return { notFound: true };
      if (decision === "approve" && current.actionStatus !== "pending_approval") {
        return { conflict: true, currentActionStatus: current.actionStatus };
      }

      const nextOutput = {
        ...current.output,
        actionStatus: nextActionStatus,
        ...(decision === "request_info" ? { needsHuman: false } : {}),
      };
      const nextStatus = computeTicketStatus(nextOutput);
      const reviewEntry = {
        decision,
        actionStatus: nextActionStatus,
        reviewerNote: cleanNote,
        reviewedAt: nowIso,
      };
      const nextAudit = {
        ...(current.audit || {}),
        lifecycleStatus: nextStatus,
        reviewedAt: nowIso,
        reviewerNote: cleanNote,
        updatedAt: nowIso,
        reviews: [...(current.audit?.reviews || []), reviewEntry],
      };

      const updateOps = {
        $set: {
          output: nextOutput,
          status: nextStatus,
          actionStatus: nextActionStatus,
          ...(decision === "request_info" ? { needsHuman: false } : {}),
          audit: nextAudit,
        },
      };
      if (cleanNote) {
        updateOps.$push = {
          thread: { role: "reviewer", text: cleanNote, at: nowIso },
        };
      }

      const updated = await models.Ticket.findOneAndUpdate(filter, updateOps, {
        returnDocument: "after",
      }).lean();

      if (!updated) {
        // Another concurrent request changed actionStatus before ours ran
        return { conflict: true, currentActionStatus: "changed" };
      }

      await models.Review.create({
        ticketId,
        reviewerId: reviewerMeta?.id || null,
        decision,
        note: cleanNote || "",
        at: new Date(nowIso),
      });

      return { record: docToTicketRecord(updated) };
    },

    async seedUsersIfEmpty(userRecords) {
      assertConnected();
      const count = await models.User.countDocuments();
      if (count > 0) return false;
      for (const u of userRecords) {
        await models.User.updateOne(
          { email: u.email.toLowerCase() },
          { $setOnInsert: { ...u, email: u.email.toLowerCase() } },
          { upsert: true }
        );
      }
      return true;
    },

    async findUserByEmail(email) {
      assertConnected();
      const norm = String(email || "").trim().toLowerCase();
      return models.User.findOne({ email: norm }).lean();
    },

    async findUserById(id) {
      assertConnected();
      return models.User.findOne({ id }).lean();
    },

    async listUsers() {
      assertConnected();
      return models.User.find({}).sort({ createdAt: -1 }).lean();
    },

    async createUser(userRecord) {
      assertConnected();
      const email = String(userRecord.email || "").trim().toLowerCase();
      try {
        const created = await models.User.create({
          active: true,
          mustChangePassword: false,
          ...userRecord,
          email,
        });
        return created.toObject();
      } catch (err) {
        if (err.code === 11000) {
          const dup = new Error("An account with this email already exists.");
          dup.code = "DUPLICATE_EMAIL";
          throw dup;
        }
        throw err;
      }
    },

    async updateUser(id, patch) {
      assertConnected();
      return models.User.findOneAndUpdate(
        { id },
        { $set: patch },
        { returnDocument: "after" }
      ).lean();
    },

    async createSession({ rawToken, userId, expiresAt }) {
      assertConnected();
      const tokenHash = sha256(rawToken);
      const expDate = expiresAt instanceof Date ? expiresAt : new Date(expiresAt);
      await models.Session.create({ tokenHash, userId, expiresAt: expDate });
      return { tokenHash, userId, expiresAt: expDate.getTime() };
    },

    async getSession(rawToken) {
      assertConnected();
      const tokenHash = sha256(rawToken);
      const doc = await models.Session.findOne({ tokenHash }).lean();
      if (!doc) return null;
      const expMs = new Date(doc.expiresAt).getTime();
      if (Date.now() > expMs) {
        await models.Session.deleteOne({ tokenHash }).catch(() => {});
        return null;
      }
      return { tokenHash: doc.tokenHash, userId: doc.userId, expiresAt: expMs };
    },

    async deleteSession(rawToken) {
      assertConnected();
      const tokenHash = sha256(rawToken);
      const res = await models.Session.deleteOne({ tokenHash });
      return res.deletedCount > 0;
    },

    async deleteSessionsByUserId(userId) {
      assertConnected();
      const res = await models.Session.deleteMany({ userId });
      return res.deletedCount || 0;
    },

    async listIncidents() {
      assertConnected();
      return models.Incident.find({}).sort({ opened_at: -1 }).lean();
    },

    async getActiveIncident() {
      assertConnected();
      return models.Incident.findOne({ status: "open" }).lean();
    },

    async getIncident(id) {
      assertConnected();
      return models.Incident.findOne({ id }).lean();
    },

    async saveIncident(incident) {
      assertConnected();
      const saved = await models.Incident.findOneAndUpdate(
        { id: incident.id },
        { $set: incident },
        { upsert: true, returnDocument: "after" }
      ).lean();
      return saved;
    },

    async createNotification(doc) {
      assertConnected();
      const created = await models.Notification.create(doc);
      return created.toObject();
    },

    async getNotification(id) {
      assertConnected();
      return models.Notification.findOne({ id }).lean();
    },

    async listNotifications({ recipientId, event, channel, ticketId, read } = {}) {
      assertConnected();
      const filter = {};
      if (recipientId !== undefined) filter.recipientId = recipientId;
      if (event) filter.event = event;
      if (channel) filter.channel = channel;
      if (ticketId) filter.ticketId = ticketId;
      if (read === true) filter.read = true;
      if (read === false) filter.read = false;
      return models.Notification.find(filter).sort({ at: -1 }).lean();
    },

    async markNotificationRead(id, recipientId = undefined) {
      assertConnected();
      const existing = await models.Notification.findOne({ id }).lean();
      if (!existing) return { notFound: true };
      if (recipientId !== undefined && existing.recipientId !== recipientId) {
        return { forbidden: true };
      }
      const updated = await models.Notification.findOneAndUpdate(
        { id },
        { $set: { read: true } },
        { returnDocument: "after" }
      ).lean();
      return { notification: updated };
    },

    async markAllNotificationsRead(recipientId = undefined) {
      assertConnected();
      const filter = { read: false };
      if (recipientId !== undefined) filter.recipientId = recipientId;
      const res = await models.Notification.updateMany(filter, { $set: { read: true } });
      return res.modifiedCount || 0;
    },

    async getSystemStatus() {
      assertConnected();
      const doc = await models.SystemStatus.findById("portal").lean();
      if (!doc) {
        return {
          portalOutage: false,
          source: "manual",
          severity: "none",
          incidentId: null,
          statusMessage: "All student portal services are currently operational.",
          affectedSystems: [],
          lastUpdated: new Date().toISOString(),
        };
      }
      const { _id, ...rest } = doc;
      return rest;
    },

    async updateSystemStatus(patch) {
      assertConnected();
      const updated = await models.SystemStatus.findOneAndUpdate(
        { _id: "portal" },
        {
          $set: {
            ...patch,
            lastUpdated: new Date().toISOString(),
          },
        },
        { upsert: true, returnDocument: "after" }
      ).lean();
      const { _id, ...rest } = updated;
      return rest;
    },

    /**
     * Analytics computed with a single MongoDB $facet aggregation pipeline
     * (never loads every ticket document into memory).
     */
    async computeAnalytics(config) {
      assertConnected();
      const [agg] = await models.Ticket.aggregate([
        {
          $facet: {
            totals: [
              {
                $group: {
                  _id: null,
                  totalTickets: { $sum: 1 },
                  needsHumanCount: { $sum: { $cond: ["$needsHuman", 1, 0] } },
                  routineResolved: {
                    $sum: {
                      $cond: [
                        { $and: [{ $eq: ["$needsHuman", false] }, { $eq: ["$actionStatus", "none"] }] },
                        1,
                        0,
                      ],
                    },
                  },
                  urgentEscalations: {
                    $sum: {
                      $cond: [
                        { $and: ["$needsHuman", { $in: ["$urgency", ["high", "critical"]] }] },
                        1,
                        0,
                      ],
                    },
                  },
                  confidenceSum: { $sum: { $ifNull: ["$output.confidence", 0] } },
                  guardrailTriggeredCount: {
                    $sum: { $cond: [{ $eq: ["$audit.replyGuardrailTriggered", true] }, 1, 0] },
                  },
                  injectionDetectedCount: {
                    $sum: { $cond: [{ $eq: ["$audit.injectionDetected", true] }, 1, 0] },
                  },
                  technicalIncidentCount: {
                    $sum: { $cond: [{ $eq: ["$audit.technicalIncident", true] }, 1, 0] },
                  },
                },
              },
            ],
            byQueue: [{ $group: { _id: "$destinationQueue", count: { $sum: 1 } } }],
            byUrgency: [{ $group: { _id: "$urgency", count: { $sum: 1 } } }],
            byActionStatus: [{ $group: { _id: "$actionStatus", count: { $sum: 1 } } }],
            byCategory: [{ $group: { _id: "$category", count: { $sum: 1 } } }],
          },
        },
      ]);

      const t = agg?.totals?.[0] || {};
      const totalTickets = t.totalTickets || 0;
      const needsHumanCount = t.needsHumanCount || 0;
      const byQueue = Object.fromEntries(config.enums.queues.map((q) => [q, 0]));
      const byUrgency = Object.fromEntries(config.enums.urgency.map((u) => [u, 0]));
      const byActionStatus = Object.fromEntries(config.enums.actionStatus.map((s) => [s, 0]));
      const byCategory = Object.fromEntries(config.enums.categories.map((c) => [c, 0]));

      for (const row of agg?.byQueue || []) if (row._id) byQueue[row._id] = row.count;
      for (const row of agg?.byUrgency || []) if (row._id) byUrgency[row._id] = row.count;
      for (const row of agg?.byActionStatus || []) if (row._id) byActionStatus[row._id] = row.count;
      for (const row of agg?.byCategory || []) if (row._id) byCategory[row._id] = row.count;

      return {
        totalTickets,
        routineResolved: t.routineResolved || 0,
        urgentEscalations: t.urgentEscalations || 0,
        humanReviewRate: totalTickets ? Math.round((needsHumanCount / totalTickets) * 100) : 0,
        averageConfidence: totalTickets ? Number(((t.confidenceSum || 0) / totalTickets).toFixed(1)) : 0,
        pendingApprovals: byActionStatus.pending_approval || 0,
        needsHumanCount,
        automatedCount: totalTickets - needsHumanCount,
        guardrailTriggeredCount: t.guardrailTriggeredCount || 0,
        injectionDetectedCount: t.injectionDetectedCount || 0,
        technicalIncidentCount: t.technicalIncidentCount || 0,
        byCategory,
        byQueue,
        byUrgency,
        byActionStatus,
        storeMode: "mongo",
      };
    },

    async reset({ includeAuth = false } = {}) {
      assertConnected();
      await Promise.all([
        models.Ticket.deleteMany({}),
        models.Audit.deleteMany({}),
        models.Review.deleteMany({}),
        models.Notification.deleteMany({}),
        models.Incident.deleteMany({}),
        models.Counter.updateOne({ _id: "ticket" }, { $set: { seq: 1000 } }, { upsert: true }),
        models.Counter.updateOne({ _id: "incident" }, { $set: { seq: 0 } }, { upsert: true }),
      ]);
      if (includeAuth) {
        await Promise.all([models.User.deleteMany({}), models.Session.deleteMany({})]);
      }
      return { ok: true, tickets: 0, auditEntries: 0 };
    },

    async getInfo() {
      if (!isHealthy()) {
        return {
          mode: "mongo",
          persisted: true,
          connected: false,
          dbName: dbName || "resolveai",
          ticketsCount: 0,
          auditCount: 0,
          reviewsCount: 0,
          collections: {},
        };
      }
      const [
        ticketsCount,
        auditCount,
        reviewsCount,
        usersCount,
        sessionsCount,
        incidentsCount,
        systemStatusCount,
        countersCount,
        notificationsCount,
      ] = await Promise.all([
        models.Ticket.countDocuments(),
        models.Audit.countDocuments(),
        models.Review.countDocuments(),
        models.User.countDocuments(),
        models.Session.countDocuments(),
        models.Incident.countDocuments(),
        models.SystemStatus.countDocuments(),
        models.Counter.countDocuments(),
        models.Notification.countDocuments(),
      ]);
      return {
        mode: "mongo",
        persisted: true,
        connected: true,
        dbName: conn.db.databaseName || dbName || "resolveai",
        ticketsCount,
        auditCount,
        reviewsCount,
        collections: {
          tickets: ticketsCount,
          audit: auditCount,
          reviews: reviewsCount,
          users: usersCount,
          sessions: sessionsCount,
          incidents: incidentsCount,
          systemstatus: systemStatusCount,
          counters: countersCount,
          notifications: notificationsCount,
        },
      };
    },
  };
}
