import "./env.js";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { loadConfig, getSystemStatus, updateSystemStatus } from "./config.js";
import { runPipeline } from "./pipeline/runPipeline.js";
import { createAuditEntry } from "./pipeline/auditLog.js";
import {
  TICKET_ID_PATTERN,
  stripControlChars,
  detectSensitiveCredentials,
  redactSensitiveCredentials,
} from "./pipeline/validateInput.js";
import { computeTicketStatus, maskTransactionRef } from "./pipeline/lifecycle.js";
import {
  initStore,
  nextTicketId,
  listTickets,
  getTicket,
  saveTicket,
  appendAudit,
  listAudit,
  applyReview,
  computeAnalytics as computeStoreAnalytics,
  resetStore,
  getStoreMode,
  getStoreInfo,
  isStoreHealthy,
  getActiveStore,
  toStudentView,
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from "./store.js";
import { computeSla } from "./sla.js";
import { detectSentiment } from "./sentiment.js";
import { validateHumanReply } from "./replyGuard.js";
import { buildDecisionSummary } from "./decisionSummary.js";
import { emitTicketNotifications, maskSensitiveText } from "./notifications.js";
import crypto from "node:crypto";
import { resolveDemoCase, listDemoCases } from "./demoCases.js";
import { runSelfTests } from "./selfTestRunner.js";
import {
  loginUser,
  registerStudent,
  registerStaffWithInvite,
  createStaffUser,
  changeUserPassword,
  adminSetUserActive,
  adminResetUserPassword,
  listAllUsers,
  getSessionFromHeader,
  logoutToken,
  logoutAllUserSessions,
  listDemoAccountsInfo,
  areDemoAccountsAllowed,
  requireRole,
  ensureSeedUsers,
} from "./auth.js";
import {
  evaluateOutageSignal,
  getActiveIncident,
  listIncidents,
  postIncidentUpdate,
  resolveIncident,
} from "./incidents.js";
import { runSafetySuite } from "./safetyRunner.js";
import { seedDemoDataIfEmpty } from "./seed.js";

function validateTicketIdParam(req, res, next) {
  if (!TICKET_ID_PATTERN.test(String(req.params.id || ""))) {
    return res.status(400).json({
      error: "Invalid ticket ID format (allowed: A-Z, a-z, 0-9, -, _; max 40 chars).",
    });
  }
  return next();
}

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function createApp() {
  const app = express();
  let forceFallbackMode = false;
  const isProd = process.env.NODE_ENV === "production";
  const rawOrigins = process.env.FRONTEND_ORIGIN?.trim() || (isProd ? "" : "http://localhost:5173");
  const allowedOrigins = [
    ...new Set([
      ...rawOrigins
        .split(",")
        .map((o) => o.trim().replace(/\/+$/, ""))
        .filter(Boolean),
      "https://resolve-ai-ebon.vercel.app",
    ]),
  ];

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );
  const corsOptions = {
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const cleanOrigin = origin.replace(/\/+$/, "");
      if (allowedOrigins.includes(cleanOrigin)) return callback(null, true);
      return callback(new Error("Not allowed by CORS"));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-webhook-key"],
  };
  app.use(cors(corsOptions));
  app.options("*", cors(corsOptions));
  app.use(express.json({ limit: "64kb" }));

  // Response-time telemetry
  app.use((_req, res, next) => {
    const start = process.hrtime.bigint();
    const originalEnd = res.end;
    res.end = function (...args) {
      if (!res.headersSent) {
        const ms = Number(process.hrtime.bigint() - start) / 1e6;
        res.setHeader("X-Response-Time-ms", ms.toFixed(1));
      }
      return originalEnd.apply(this, args);
    };
    next();
  });

  // Rate limiters (kept in memory for sub-ms per-request performance)
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many API requests. Please try again in a minute." },
  });
  const loginLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many login attempts. Please wait a minute and retry." },
  });

  app.use("/api", apiLimiter);

  // --- Auth Endpoints ---
  app.get(
    "/api/auth/demo-accounts",
    asyncHandler(async (_req, res) => {
      const allowed = areDemoAccountsAllowed();
      res.json({
        allowDemoAccounts: allowed,
        accounts: allowed ? await listDemoAccountsInfo() : [],
      });
    })
  );

  app.post(
    "/api/auth/register",
    loginLimiter,
    asyncHandler(async (req, res) => {
      // NEVER accept role from request body; registerStudent always creates "student"
      const { name, email, password } = req.body || {};
      const result = await registerStudent({ name, email, password });
      return res.status(201).json(result);
    })
  );

  app.post(
    "/api/auth/register-staff",
    loginLimiter,
    asyncHandler(async (req, res) => {
      const { name, email, password, inviteCode } = req.body || {};
      const result = await registerStaffWithInvite({ name, email, password, inviteCode });
      return res.status(201).json(result);
    })
  );

  app.post(
    "/api/auth/login",
    loginLimiter,
    asyncHandler(async (req, res) => {
      const { email, password } = req.body || {};
      if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
        return res.status(400).json({ error: "Email and password are required strings." });
      }
      const result = await loginUser(email, password);
      if (result?.locked) {
        res.setHeader("Retry-After", String(result.retryAfterSec));
        return res.status(429).json({
          error: `Account temporarily locked due to too many failed attempts. Retry in ${result.retryAfterSec}s.`,
          retryAfterSec: result.retryAfterSec,
        });
      }
      if (!result) {
        return res.status(401).json({ error: "Invalid email or password." });
      }
      return res.json(result);
    })
  );

  app.get(
    "/api/auth/me",
    asyncHandler(async (req, res) => {
      const session = await getSessionFromHeader(req.headers.authorization);
      if (!session) {
        return res.status(401).json({ error: "Not authenticated." });
      }
      return res.json({ user: session.user, expiresAt: new Date(session.expiresAt).toISOString() });
    })
  );

  app.post(
    "/api/auth/logout",
    asyncHandler(async (req, res) => {
      await logoutToken(req.headers.authorization);
      return res.json({ ok: true });
    })
  );

  app.post(
    "/api/auth/logout-all",
    requireRole("student", "reviewer", "admin"),
    asyncHandler(async (req, res) => {
      const revoked = await logoutAllUserSessions(req.auth.user.id);
      return res.json({ ok: true, revokedSessions: revoked });
    })
  );

  app.post(
    "/api/auth/change-password",
    requireRole("student", "reviewer", "admin"),
    asyncHandler(async (req, res) => {
      const { currentPassword, newPassword } = req.body || {};
      const user = await changeUserPassword(req.auth.user.id, currentPassword, newPassword);
      return res.json({ ok: true, user });
    })
  );

  // --- User Preferences (display name, language, simulated notification prefs) ---
  app.get(
    "/api/auth/preferences",
    requireRole("student", "reviewer", "admin"),
    asyncHandler(async (req, res) => {
      return res.json({ user: req.auth.user });
    })
  );

  app.patch(
    "/api/auth/preferences",
    requireRole("student", "reviewer", "admin"),
    asyncHandler(async (req, res) => {
      const { name, preferredLanguage, notificationPrefs } = req.body || {};
      const patch = {};
      if (typeof name === "string") {
        const cleanName = name.trim();
        if (cleanName.length < 2 || cleanName.length > 60) {
          return res.status(400).json({ error: "Display name must be between 2 and 60 characters." });
        }
        patch.name = cleanName;
      }
      if (preferredLanguage !== undefined) {
        if (!["en", "hinglish", "hi"].includes(preferredLanguage)) {
          return res.status(400).json({ error: "preferredLanguage must be 'en', 'hinglish', or 'hi'." });
        }
        patch.preferredLanguage = preferredLanguage;
      }
      if (notificationPrefs && typeof notificationPrefs === "object") {
        patch.notificationPrefs = {
          inApp: Boolean(notificationPrefs.inApp ?? true),
          email: Boolean(notificationPrefs.email ?? true),
          sms: Boolean(notificationPrefs.sms ?? false),
        };
      }
      const updated = await getActiveStore().updateUser(req.auth.user.id, patch);
      if (!updated) return res.status(404).json({ error: "User not found." });
      return res.json({
        user: {
          id: updated.id,
          name: updated.name,
          email: updated.email,
          role: updated.role,
          active: updated.active !== false,
          mustChangePassword: Boolean(updated.mustChangePassword),
          preferredLanguage: updated.preferredLanguage || "en",
          notificationPrefs: updated.notificationPrefs || { inApp: true, email: true, sms: false },
        },
      });
    })
  );

  // --- Admin User Management Endpoints ---
  app.get(
    "/api/admin/users",
    requireRole("admin"),
    asyncHandler(async (_req, res) => {
      const users = await listAllUsers();
      return res.json({ users });
    })
  );

  app.post(
    "/api/admin/users",
    requireRole("admin"),
    asyncHandler(async (req, res) => {
      const { name, email, role, tempPassword } = req.body || {};
      const user = await createStaffUser({ name, email, role, tempPassword });
      return res.status(201).json({ user });
    })
  );

  app.post(
    "/api/admin/users/:id/deactivate",
    requireRole("admin"),
    asyncHandler(async (req, res) => {
      if (req.params.id === req.auth.user.id) {
        return res.status(400).json({ error: "You cannot deactivate your own admin account." });
      }
      const user = await adminSetUserActive(req.params.id, false);
      if (!user) return res.status(404).json({ error: "User not found." });
      return res.json({ user });
    })
  );

  app.post(
    "/api/admin/users/:id/activate",
    requireRole("admin"),
    asyncHandler(async (req, res) => {
      const user = await adminSetUserActive(req.params.id, true);
      if (!user) return res.status(404).json({ error: "User not found." });
      return res.json({ user });
    })
  );

  app.post(
    "/api/admin/users/:id/reset-password",
    requireRole("admin"),
    asyncHandler(async (req, res) => {
      const { tempPassword } = req.body || {};
      const user = await adminResetUserPassword(req.params.id, tempPassword);
      if (!user) return res.status(404).json({ error: "User not found." });
      return res.json({ user });
    })
  );

  // --- Public Endpoints ---
  app.get(
    "/api/health",
    asyncHandler(async (_req, res) => {
      const config = loadConfig();
      const storeInfo = await getStoreInfo();
      const storeStatus = await getActiveStore().getSystemStatus().catch(() => getSystemStatus());
      const activeMode = getStoreMode();
      res.json({
        ok: true,
        store: activeMode,
        dbName: storeInfo.dbName || null,
        connected: Boolean(isStoreHealthy()),
        collections: storeInfo.collections || {},
        storeDetails: storeInfo,
        storeMode: activeMode,
        storeHealthy: isStoreHealthy(),
        groqConfigured: Boolean(process.env.GROQ_API_KEY?.trim()),
        groqModel: process.env.GROQ_MODEL?.trim() || "llama-3.3-70b-versatile",
        forceFallbackMode,
        articleCount: config.kb.articles.length,
        queueCount: config.enums.queues.length,
        portalOutage: Boolean(storeStatus?.portalOutage ?? getSystemStatus().portalOutage),
      });
    })
  );

  app.get("/api/settings/fallback", (_req, res) => {
    res.json({ forceFallbackMode });
  });

  app.post("/api/settings/fallback", requireRole("admin"), (req, res) => {
    const { forceFallback } = req.body || {};
    if (typeof forceFallback !== "boolean") {
      return res.status(400).json({ error: "forceFallback must be a boolean." });
    }
    forceFallbackMode = forceFallback;
    return res.json({ forceFallbackMode });
  });

  app.post(
    "/api/compare",
    asyncHandler(async (req, res) => {
      const { variantA, variantB } = req.body || {};
      if (!variantA?.text || !variantB?.text) {
        return res.status(400).json({ error: "variantA.text and variantB.text are required." });
      }
      const [resA, resB] = await Promise.all([
        runPipeline(
          { ticketId: "CMP-A", text: variantA.text },
          {
            forceFallback: forceFallbackMode || Boolean(req.body.forceFallback),
            systemStatusOverride: variantA.systemStatusOverride || null,
          }
        ),
        runPipeline(
          { ticketId: "CMP-B", text: variantB.text },
          {
            forceFallback: forceFallbackMode || Boolean(req.body.forceFallback),
            systemStatusOverride: variantB.systemStatusOverride || null,
          }
        ),
      ]);
      const fields = [
        "category",
        "urgency",
        "confidence",
        "needsHuman",
        "destinationQueue",
        "missingFieldIds",
        "sources",
        "proposedAction",
        "actionStatus",
      ];
      const diffs = [];
      for (const f of fields) {
        const aVal = resA.record.output[f];
        const bVal = resB.record.output[f];
        if (JSON.stringify(aVal) !== JSON.stringify(bVal)) {
          diffs.push({ field: f, before: aVal, after: bVal });
        }
      }
      return res.json({
        variantA: resA.record,
        variantB: resB.record,
        diffs,
      });
    })
  );

  // Student-safe KB search: returns ONLY id, title, category, studentGuidance (never internal fields!)
  app.get("/api/kb/search", (req, res) => {
    const config = loadConfig();
    const q = String(req.query.q || "").trim().toLowerCase();
    const category = String(req.query.category || "").trim().toLowerCase();
    const articles = (config.kb.articles || [])
      .filter((a) => {
        if (category && category !== "all" && a.category !== category) return false;
        if (!q) return true;
        const hay = `${a.id} ${a.title} ${a.category} ${(a.studentGuidance?.steps || []).join(" ")} ${a.studentGuidance?.note || ""}`.toLowerCase();
        return q.split(/\s+/).some((tok) => tok.length >= 2 && hay.includes(tok));
      })
      .map((a) => ({
        id: a.id,
        title: a.title,
        category: a.category,
        studentGuidance: a.studentGuidance || { steps: [], note: "" },
      }));
    return res.json({ articles });
  });

  app.get("/api/kb", (_req, res) => {
    const config = loadConfig();
    res.json({
      version: config.kb.version,
      articles: config.kb.articles,
      routing: config.routing,
      requiredFields: config.requiredFields,
      enums: config.enums,
    });
  });

  app.get(
    "/api/system-status",
    asyncHandler(async (_req, res) => {
      const store = getActiveStore();
      if (store.getMode() === "mongo" && store.isHealthy()) {
        return res.json(await store.getSystemStatus());
      }
      return res.json(getSystemStatus());
    })
  );

  app.get("/api/demo", (_req, res) => {
    res.json({ cases: listDemoCases() });
  });

  app.post(
    "/api/demo/:caseId",
    asyncHandler(async (req, res) => {
      const demoCase = resolveDemoCase(req.params.caseId);
      if (!demoCase) {
        return res.status(404).json({
          error: `Unknown demo case '${req.params.caseId}'.`,
          availableCaseIds: listDemoCases().map((c) => c.caseId),
        });
      }
      const { record, auditEntries } = await runPipeline(
        { ticketId: demoCase.ticketId, text: demoCase.text },
        {
          forceFallback: forceFallbackMode || req.query.forceFallback === "true",
          systemStatusOverride: demoCase.systemStatusOverride || null,
        }
      );
      record.audit.submittedBy = null;
      record.isDemo = true;
      await saveTicket(record, auditEntries);
      return res.status(201).json({ demoCase, ...record });
    })
  );

  app.post(
    "/api/tickets",
    asyncHandler(async (req, res) => {
      const session = await getSessionFromHeader(req.headers.authorization);
      const body = req.body && typeof req.body === "object" ? { ...req.body } : req.body;

      // 2-minute duplicate guard for authenticated users submitting identical text
      if (session && typeof body?.text === "string" && body.text.trim()) {
        const normalizedNew = body.text.trim().toLowerCase().replace(/\s+/g, " ");
        const cutoffMs = Date.now() - 2 * 60 * 1000;
        const ownRecent = await listTickets({ ownerId: session.user.id });
        const dup = ownRecent.find((t) => {
          const ts = new Date(t.audit?.createdAt || t.createdAt || 0).getTime();
          if (!Number.isFinite(ts) || ts < cutoffMs) return false;
          const prevText = String(t.audit?.sanitizedText || "").trim().toLowerCase().replace(/\s+/g, " ");
          return prevText === normalizedNew;
        });
        if (dup) {
          if (session.user.role === "student") {
            const config = loadConfig();
            return res.status(200).json({ duplicate: true, studentView: toStudentView(dup, config) });
          }
          return res.status(200).json({ duplicate: true, ...dup });
        }
      }

      if (body && (body.ticketId === undefined || body.ticketId === null || body.ticketId === "")) {
        body.ticketId = await nextTicketId();
      }
      const { record, auditEntries } = await runPipeline(body, {
        forceFallback: forceFallbackMode,
      });
      record.ownerId = session ? session.user.id : null;
      record.ownerName = session ? session.user.name : null;
      record.audit.submittedBy = session ? session.user.id : null;

      // Compute optional SLA & deterministic sentiment (never alters pipeline output fields)
      const createdAt = record.audit.createdAt || new Date().toISOString();
      const sla = computeSla({
        queue: record.output.destinationQueue,
        urgency: record.output.urgency,
        createdAt,
        firstReviewerReplyAt: null,
      });
      record.slaTargetMinutes = sla.slaTargetMinutes;
      record.slaDueAt = sla.slaDueAt;
      record.slaState = sla.slaState;

      let recentCount24h = 0;
      if (record.ownerId) {
        const own = await listTickets({ ownerId: record.ownerId });
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        recentCount24h = own.filter((t) => new Date(t.audit?.createdAt || t.createdAt || 0).getTime() >= cutoff).length;
      }
      const sent = detectSentiment(record.audit.sanitizedText || "", { recentTicketCount24h: recentCount24h });
      record.sentiment = sent.sentiment;
      record.sentimentSignals = sent.sentimentSignals;
      record.internalNotes = [];

      await saveTicket(record, auditEntries);
      await evaluateOutageSignal(record);

      // Emit simulated notifications for linked student owner
      if (record.ownerId) {
        const config = loadConfig();
        const ownerDoc = await getActiveStore().findUserById(record.ownerId);
        const ownerEmail = ownerDoc?.email || "";
        await emitTicketNotifications({
          store: getActiveStore(),
          config,
          ticketId: record.output.ticketId,
          recipientId: record.ownerId,
          recipientEmail: ownerEmail,
          event: "ticket_received",
          subject: `Ticket received: ${record.output.ticketId}`,
          body: `We received your request (${record.output.ticketId}). Current queue: ${record.output.destinationQueue.replaceAll("_", " ")}.`,
          channels: ["in_app"],
        });
        if (record.output.missingFieldIds?.length > 0) {
          await emitTicketNotifications({
            store: getActiveStore(),
            config,
            ticketId: record.output.ticketId,
            recipientId: record.ownerId,
            recipientEmail: ownerEmail,
            event: "missing_info_requested",
            subject: `More information needed: ${record.output.ticketId}`,
            body: `Please provide: ${record.output.missingFieldIds.join(", ")}.`,
            channels: ["in_app"],
          });
        } else if (record.output.needsHuman) {
          await emitTicketNotifications({
            store: getActiveStore(),
            config,
            ticketId: record.output.ticketId,
            recipientId: record.ownerId,
            recipientEmail: ownerEmail,
            event: "escalated_to_human",
            subject: `Ticket sent for review: ${record.output.ticketId}`,
            body: `Your request has been sent to ${record.output.destinationQueue.replaceAll("_", " ")} for review. No action has been executed yet.`,
            channels: ["in_app"],
          });
        }
      }

      if (session?.user?.role === "student") {
        const config = loadConfig();
        return res.status(201).json({ studentView: toStudentView(record, config) });
      }
      return res.status(201).json(record);
    })
  );

  app.post(
    "/api/webhook/tickets",
    asyncHandler(async (req, res) => {
      const expectedKey = process.env.WEBHOOK_KEY?.trim() || "";
      const providedKey = String(req.headers["x-webhook-key"] || "").trim();

      if (expectedKey) {
        if (!providedKey || providedKey !== expectedKey) {
          return res.status(401).json({ error: "Invalid or missing x-webhook-key header." });
        }
      } else if (isProd) {
        return res.status(503).json({ error: "WEBHOOK_KEY is not configured in production." });
      } else {
        console.warn("[webhook] WEBHOOK_KEY is empty in dev mode — allowing unauthenticated request.");
      }

      const body = req.body || {};
      const parts = [];
      if (body.subject !== undefined) {
        if (typeof body.subject !== "string") {
          return res.status(400).json({ error: "subject must be a string." });
        }
        parts.push(body.subject);
      }
      const rawBody = body.text ?? body.message ?? body.body;
      if (typeof rawBody !== "string") {
        return res.status(400).json({ error: "Ticket text must be a string." });
      }
      parts.push(rawBody);
      const combinedText = parts.filter((v) => v.trim()).join(" — ").trim();
      const ticketId = body.ticketId ?? body.id ?? (await nextTicketId());
      const { record, auditEntries } = await runPipeline({ ticketId, text: combinedText });
      record.ownerId = null;
      record.ownerName = null;
      record.audit.intakeChannel = typeof body.source === "string" ? body.source : "webhook";
      record.audit.submittedBy = null;
      record.isDemo = true;
      await saveTicket(record, auditEntries);
      return res.status(201).json({
        ...record.output,
        intakeChannel: record.audit.intakeChannel,
        auditEvents: auditEntries.length,
      });
    })
  );

  // --- Multi-turn Student Reply Endpoint ---
  app.post(
    "/api/tickets/:id/reply",
    validateTicketIdParam,
    asyncHandler(async (req, res) => {
      const existing = await getTicket(req.params.id);
      if (!existing) return res.status(404).json({ error: "Ticket not found." });

      const session = await getSessionFromHeader(req.headers.authorization);
      if (session?.user?.role === "student" && existing.ownerId !== session.user.id) {
        return res.status(403).json({ error: "Forbidden: you can only reply to your own tickets." });
      }

      const rawReply = req.body?.text;
      if (typeof rawReply !== "string") {
        return res.status(400).json({ error: "Reply text must be a string." });
      }
      const cleanReply = stripControlChars(rawReply).trim();
      if (!cleanReply) {
        return res.status(400).json({ error: "Reply text is required." });
      }

      const hadSensitiveData = detectSensitiveCredentials(cleanReply);
      const sanitizedReply = redactSensitiveCredentials(cleanReply);
      const now = new Date().toISOString();

      const priorThread = Array.isArray(existing.thread)
        ? [...existing.thread]
        : [
            {
              role: "student",
              text: existing.audit?.sanitizedText || "",
              at: existing.audit?.createdAt || now,
            },
          ];
      const priorStudentText = priorThread
        .filter((m) => m.role === "student")
        .map((m) => m.text)
        .join("\n");
      const combinedText = `${priorStudentText}\n${sanitizedReply}`.trim();

      const before = {
        status: existing.status || computeTicketStatus(existing.output),
        missingFieldIds: [...(existing.output.missingFieldIds || [])],
        actionStatus: existing.output.actionStatus,
      };
      const priorFields = { ...(existing.audit?.extractedFields || {}) };

      const { record, auditEntries } = await runPipeline(
        { ticketId: existing.output.ticketId, text: combinedText },
        {
          knownFields: priorFields,
          forceSensitiveFlag: hadSensitiveData,
          isFollowUp: true,
          latestStudentMessage: sanitizedReply,
        }
      );

      const newFields = record.audit.extractedFields || {};
      const receivedFields = [];
      for (const [fieldId, val] of Object.entries(newFields)) {
        if (typeof val === "string" && val.trim() && !priorFields[fieldId]) {
          receivedFields.push({ fieldId, value: val });
        }
      }

      const updatedThread = [
        ...priorThread,
        { role: "student", text: sanitizedReply, at: now },
        { role: "agent", text: record.output.suggestedReply, at: new Date().toISOString() },
      ];

      const after = {
        status: record.status,
        missingFieldIds: [...(record.output.missingFieldIds || [])],
        actionStatus: record.output.actionStatus,
      };

      const mergedRecord = {
        output: record.output,
        status: record.status,
        ownerId: existing.ownerId ?? null,
        ownerName: existing.ownerName ?? null,
        incidentId: existing.incidentId ?? null,
        thread: updatedThread,
        slaTargetMinutes: existing.slaTargetMinutes ?? null,
        slaDueAt: existing.slaDueAt ?? null,
        slaState: existing.slaState ?? null,
        firstReviewerReplyAt: existing.firstReviewerReplyAt ?? null,
        sentiment: existing.sentiment || "neutral",
        sentimentSignals: existing.sentimentSignals || [],
        internalNotes: existing.internalNotes || [],
        studentRepliedAt: now,
        studentHasUnreadReply: false,
        lastReviewerId: existing.lastReviewerId ?? null,
        lastReviewerName: existing.lastReviewerName ?? null,
        audit: {
          ...existing.audit,
          ...record.audit,
          sanitizedText: existing.audit?.sanitizedText || sanitizedReply,
          submittedBy: existing.audit?.submittedBy ?? null,
          createdAt: existing.audit?.createdAt || now,
          updatedAt: new Date().toISOString(),
          lastDiff: { before, after },
          reviews: existing.audit?.reviews || [],
        },
      };

      const extraAudits = [
        createAuditEntry({
          ticketId: existing.output.ticketId,
          stage: "student_replied",
          status: "ok",
          details: { replyLength: sanitizedReply.length },
        }),
        createAuditEntry({
          ticketId: existing.output.ticketId,
          stage: "re_analyzed",
          status: after.status,
          details: { before, after },
        }),
        ...receivedFields.map((rf) =>
          createAuditEntry({
            ticketId: existing.output.ticketId,
            stage: `field received: ${rf.fieldId}`,
            status: "ok",
            details: {
              fieldId: rf.fieldId,
              value:
                rf.fieldId === "transaction_reference"
                  ? maskTransactionRef(rf.value)
                  : rf.value,
            },
          })
        ),
      ];

      await saveTicket(mergedRecord, [...extraAudits, ...auditEntries]);

      // Notify last reviewer (if any) that the student replied
      if (existing.lastReviewerId) {
        const config = loadConfig();
        await emitTicketNotifications({
          store: getActiveStore(),
          config,
          ticketId: existing.output.ticketId,
          recipientId: existing.lastReviewerId,
          event: "student_replied",
          subject: `Student replied on ticket ${existing.output.ticketId}`,
          body: maskSensitiveText(sanitizedReply).slice(0, 120),
          channels: ["in_app"],
        });
      }

      if (session?.user?.role === "student") {
        const config = loadConfig();
        return res.json({ studentView: toStudentView(mergedRecord, config) });
      }
      return res.json(mergedRecord);
    })
  );

  // --- Authenticated Ticket Listing & Detail ---
  app.get(
    "/api/tickets",
    requireRole("student", "reviewer", "admin"),
    asyncHandler(async (req, res) => {
      const queue = typeof req.query.queue === "string" ? req.query.queue : undefined;
      const needsHuman =
        req.query.needsHuman === "true"
          ? true
          : req.query.needsHuman === "false"
          ? false
          : undefined;

      if (req.auth.user.role === "student") {
        const config = loadConfig();
        const own = await listTickets({ ownerId: req.auth.user.id });
        return res.json({ tickets: own.map((t) => toStudentView(t, config)) });
      }
      const staffList = await listTickets({ queue, needsHuman });
      const enriched = staffList.map((t) => {
        const sla = computeSla({
          queue: t.output.destinationQueue,
          urgency: t.output.urgency,
          createdAt: t.audit?.createdAt || t.createdAt,
          firstReviewerReplyAt: t.firstReviewerReplyAt || null,
        });
        return {
          ...t,
          slaTargetMinutes: sla.slaTargetMinutes,
          slaDueAt: sla.slaDueAt,
          slaState: sla.slaState,
          slaRemainingMinutes: sla.slaRemainingMinutes,
          decisionSummary: buildDecisionSummary(t, sla),
        };
      });
      return res.json({ tickets: enriched });
    })
  );

  app.get(
    "/api/tickets/:id",
    requireRole("student", "reviewer", "admin"),
    validateTicketIdParam,
    asyncHandler(async (req, res) => {
      const record = await getTicket(req.params.id);
      if (!record) return res.status(404).json({ error: "Ticket not found." });
      if (req.auth.user.role === "student") {
        if (record.ownerId !== req.auth.user.id) {
          return res.status(403).json({ error: "Forbidden: you can only view your own tickets." });
        }
        // Clear unread reply badge when owner opens the ticket
        if (record.studentHasUnreadReply) {
          record.studentHasUnreadReply = false;
          await saveTicket(record);
        }
        const config = loadConfig();
        return res.json({ studentView: toStudentView(record, config) });
      }
      const sla = computeSla({
        queue: record.output.destinationQueue,
        urgency: record.output.urgency,
        createdAt: record.audit?.createdAt || record.createdAt,
        firstReviewerReplyAt: record.firstReviewerReplyAt || null,
      });
      return res.json({
        ...record,
        slaTargetMinutes: sla.slaTargetMinutes,
        slaDueAt: sla.slaDueAt,
        slaState: sla.slaState,
        slaRemainingMinutes: sla.slaRemainingMinutes,
        decisionSummary: buildDecisionSummary(record, sla),
      });
    })
  );

  // --- Reviewer Reply (MESSAGE ONLY — never changes actionStatus/needsHuman/queue) ---
  app.post(
    "/api/tickets/:id/reviewer-reply",
    requireRole("reviewer", "admin"),
    validateTicketIdParam,
    asyncHandler(async (req, res) => {
      const existing = await getTicket(req.params.id);
      if (!existing) return res.status(404).json({ error: "Ticket not found." });

      const rawText = req.body?.text;
      const sendAs = req.body?.sendAs === "request_info" ? "request_info" : "reply";
      if (typeof rawText !== "string") {
        return res.status(400).json({ error: "Reply text must be a string." });
      }
      const cleanText = stripControlChars(rawText).trim();
      const config = loadConfig();
      const guard = validateHumanReply(cleanText, config);
      if (!guard.ok) {
        return res.status(422).json({
          error: guard.reason,
          violations: guard.violations,
        });
      }

      const reviewer = req.auth.user;
      const nowIso = new Date().toISOString();
      const message = {
        role: "reviewer",
        authorId: reviewer.id,
        authorName: reviewer.name,
        text: cleanText,
        at: nowIso,
      };

      const updatedThread = [...(Array.isArray(existing.thread) ? existing.thread : []), message];
      const firstReplyAt = existing.firstReviewerReplyAt || nowIso;
      const sla = computeSla({
        queue: existing.output.destinationQueue,
        urgency: existing.output.urgency,
        createdAt: existing.audit?.createdAt || existing.createdAt || nowIso,
        firstReviewerReplyAt: firstReplyAt,
      });

      const updatedRecord = {
        ...existing,
        // NEVER alter output.actionStatus, output.needsHuman, output.destinationQueue!
        output: { ...existing.output },
        status: sendAs === "request_info" ? "waiting_for_information" : existing.status,
        thread: updatedThread,
        firstReviewerReplyAt: firstReplyAt,
        slaTargetMinutes: sla.slaTargetMinutes,
        slaDueAt: sla.slaDueAt,
        slaState: "met",
        lastReviewerId: reviewer.id,
        lastReviewerName: reviewer.name,
        studentHasUnreadReply: true,
        audit: {
          ...(existing.audit || {}),
          updatedAt: nowIso,
        },
      };

      await saveTicket(updatedRecord);
      await appendAudit({
        ...createAuditEntry({
          ticketId: existing.output.ticketId,
          stage: sendAs === "request_info" ? "info_requested" : "reviewer_replied",
          status: sendAs,
          details: {
            sendAs,
            preview: maskSensitiveText(cleanText).slice(0, 120),
            reviewer: { id: reviewer.id, name: reviewer.name, role: reviewer.role },
          },
        }),
        action: sendAs === "request_info" ? "info_requested" : "reviewer_replied",
        actor: { id: reviewer.id, role: reviewer.role },
      });

      let warning = null;
      let notificationsCreated = 0;
      if (existing.ownerId) {
        const ownerDoc = await getActiveStore().findUserById(existing.ownerId);
        const preview = maskSensitiveText(cleanText).slice(0, 120);
        const subject =
          sendAs === "request_info"
            ? `More information requested on ticket ${existing.output.ticketId}`
            : `New reply on ticket ${existing.output.ticketId}`;
        const nRes = await emitTicketNotifications({
          store: getActiveStore(),
          config,
          ticketId: existing.output.ticketId,
          recipientId: existing.ownerId,
          recipientEmail: ownerDoc?.email || "",
          event: sendAs === "request_info" ? "info_requested" : "reviewer_replied",
          subject,
          body: preview,
          channels: ["in_app", "email"],
        });
        notificationsCreated = nRes.created.length;
      } else {
        warning = "No student account linked to this ticket";
      }

      return res.json({
        ticket: updatedRecord,
        notificationsCreated,
        warning,
      });
    })
  );

  // --- Private Internal Note (never shown to students, never notifies) ---
  app.post(
    "/api/tickets/:id/internal-note",
    requireRole("reviewer", "admin"),
    validateTicketIdParam,
    asyncHandler(async (req, res) => {
      const existing = await getTicket(req.params.id);
      if (!existing) return res.status(404).json({ error: "Ticket not found." });
      const text = typeof req.body?.text === "string" ? stripControlChars(req.body.text).trim() : "";
      if (!text) return res.status(400).json({ error: "Internal note text is required." });

      const reviewer = req.auth.user;
      const nowIso = new Date().toISOString();
      const note = {
        id: `NOTE-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
        authorId: reviewer.id,
        authorName: reviewer.name,
        text,
        at: nowIso,
      };
      const updated = {
        ...existing,
        internalNotes: [...(Array.isArray(existing.internalNotes) ? existing.internalNotes : []), note],
        audit: { ...(existing.audit || {}), updatedAt: nowIso },
      };
      await saveTicket(updated);
      await appendAudit({
        ...createAuditEntry({
          ticketId: existing.output.ticketId,
          stage: "internal_note_added",
          status: "private",
          details: { noteId: note.id, reviewer: { id: reviewer.id, role: reviewer.role } },
        }),
        action: "internal_note_added",
        actor: { id: reviewer.id, role: reviewer.role },
      });
      return res.status(201).json({ note, ticket: updated });
    })
  );

  // --- Reassign Queue (canonical queues only, audit logged) ---
  app.post(
    "/api/tickets/:id/reassign",
    requireRole("reviewer", "admin"),
    validateTicketIdParam,
    asyncHandler(async (req, res) => {
      const existing = await getTicket(req.params.id);
      if (!existing) return res.status(404).json({ error: "Ticket not found." });
      const config = loadConfig();
      const nextQueue = String(req.body?.destinationQueue || "").trim();
      if (!config.enums.queues.includes(nextQueue)) {
        return res.status(400).json({
          error: `Invalid queue. Must be one of: ${config.enums.queues.join(", ")}`,
        });
      }
      const prevQueue = existing.output.destinationQueue;
      const sla = computeSla({
        queue: nextQueue,
        urgency: existing.output.urgency,
        createdAt: existing.audit?.createdAt || existing.createdAt,
        firstReviewerReplyAt: existing.firstReviewerReplyAt || null,
      });
      const updated = {
        ...existing,
        output: { ...existing.output, destinationQueue: nextQueue },
        slaTargetMinutes: sla.slaTargetMinutes,
        slaDueAt: sla.slaDueAt,
        slaState: sla.slaState,
        audit: { ...(existing.audit || {}), updatedAt: new Date().toISOString() },
      };
      await saveTicket(updated);
      await appendAudit({
        ...createAuditEntry({
          ticketId: existing.output.ticketId,
          stage: "queue_reassigned",
          status: "ok",
          details: {
            from: prevQueue,
            to: nextQueue,
            reviewer: { id: req.auth.user.id, role: req.auth.user.role },
          },
        }),
        action: "queue_reassigned",
        actor: { id: req.auth.user.id, role: req.auth.user.role },
      });
      return res.json(updated);
    })
  );

  // --- Student Self-Service Ticket Actions (owner only, never alters pipeline output or approves) ---
  app.post(
    "/api/tickets/:id/escalate",
    requireRole("student"),
    validateTicketIdParam,
    asyncHandler(async (req, res) => {
      const existing = await getTicket(req.params.id);
      if (!existing) return res.status(404).json({ error: "Ticket not found." });
      if (existing.ownerId !== req.auth.user.id) {
        return res.status(403).json({ error: "Forbidden: you can only escalate your own tickets." });
      }
      const config = loadConfig();
      // Idempotent: if already escalated once, return existing state without duplicating audit/notifications
      if (existing.studentEscalated) {
        return res.json({ alreadyEscalated: true, studentView: toStudentView(existing, config) });
      }
      const nowIso = new Date().toISOString();
      const updated = {
        ...existing,
        // Original pipeline output stays COMPLETELY UNTOUCHED
        output: { ...existing.output },
        status: "escalated",
        studentEscalated: true,
        audit: { ...(existing.audit || {}), updatedAt: nowIso },
      };
      await saveTicket(updated);
      await appendAudit({
        ...createAuditEntry({
          ticketId: existing.output.ticketId,
          stage: "student_escalated",
          status: "escalated",
          details: { reason: "Student clicked: This didn't solve my problem", studentId: req.auth.user.id },
        }),
        action: "student_escalated",
        actor: { id: req.auth.user.id, role: "student" },
      });
      await emitTicketNotifications({
        store: getActiveStore(),
        config,
        ticketId: existing.output.ticketId,
        recipientId: existing.lastReviewerId || "USR-REV-01",
        event: "student_escalated",
        subject: `Student requested human review: ${existing.output.ticketId}`,
        body: `The student indicated the automated reply did not solve their problem on ${existing.output.ticketId}.`,
        channels: ["in_app"],
      });
      return res.json({ escalated: true, studentView: toStudentView(updated, config) });
    })
  );

  app.post(
    "/api/tickets/:id/resolve",
    requireRole("student"),
    validateTicketIdParam,
    asyncHandler(async (req, res) => {
      const existing = await getTicket(req.params.id);
      if (!existing) return res.status(404).json({ error: "Ticket not found." });
      if (existing.ownerId !== req.auth.user.id) {
        return res.status(403).json({ error: "Forbidden: you can only resolve your own tickets." });
      }
      const nowIso = new Date().toISOString();
      const updated = {
        ...existing,
        output: { ...existing.output },
        status: "resolved_by_student",
        studentResolved: true,
        audit: { ...(existing.audit || {}), updatedAt: nowIso },
      };
      await saveTicket(updated);
      await appendAudit({
        ...createAuditEntry({
          ticketId: existing.output.ticketId,
          stage: "student_resolved",
          status: "resolved",
          details: { studentId: req.auth.user.id },
        }),
        action: "student_resolved",
        actor: { id: req.auth.user.id, role: "student" },
      });
      const config = loadConfig();
      return res.json({ studentView: toStudentView(updated, config) });
    })
  );

  app.post(
    "/api/tickets/:id/feedback",
    requireRole("student"),
    validateTicketIdParam,
    asyncHandler(async (req, res) => {
      const existing = await getTicket(req.params.id);
      if (!existing) return res.status(404).json({ error: "Ticket not found." });
      if (existing.ownerId !== req.auth.user.id) {
        return res.status(403).json({ error: "Forbidden: you can only rate your own tickets." });
      }
      const rating = req.body?.rating;
      if (!["up", "down"].includes(rating)) {
        return res.status(400).json({ error: "rating must be 'up' or 'down'." });
      }
      const comment = typeof req.body?.comment === "string" ? stripControlChars(req.body.comment).trim().slice(0, 400) : "";
      const feedback = { rating, comment, at: new Date().toISOString() };
      const updated = {
        ...existing,
        studentFeedback: feedback,
        audit: { ...(existing.audit || {}), updatedAt: feedback.at },
      };
      await saveTicket(updated);
      const config = loadConfig();
      return res.json({ feedback, studentView: toStudentView(updated, config) });
    })
  );

  // --- Notification Outbox & In-App Endpoints ---
  app.get(
    "/api/notifications",
    requireRole("student", "reviewer", "admin"),
    asyncHandler(async (req, res) => {
      const isStudent = req.auth.user.role === "student";
      const readParam =
        req.query.read === "true" ? true : req.query.read === "false" ? false : undefined;
      const filter = {
        recipientId: isStudent ? req.auth.user.id : undefined,
        event: typeof req.query.event === "string" && req.query.event ? req.query.event : undefined,
        channel: typeof req.query.channel === "string" && req.query.channel ? req.query.channel : undefined,
        ticketId: typeof req.query.ticketId === "string" && req.query.ticketId ? req.query.ticketId : undefined,
        read: readParam,
      };
      const items = await listNotifications(filter);
      const unreadCount = items.filter((n) => !n.read && n.channel === "in_app").length;
      return res.json({ notifications: items, unreadCount });
    })
  );

  app.post(
    "/api/notifications/:id/read",
    requireRole("student", "reviewer", "admin"),
    asyncHandler(async (req, res) => {
      const isStudent = req.auth.user.role === "student";
      const result = await markNotificationRead(
        req.params.id,
        isStudent ? req.auth.user.id : undefined
      );
      if (result.notFound) return res.status(404).json({ error: "Notification not found." });
      if (result.forbidden) {
        return res.status(403).json({ error: "Forbidden: cannot modify another user's notification." });
      }
      return res.json({ notification: result.notification });
    })
  );

  app.post(
    "/api/notifications/read-all",
    requireRole("student", "reviewer", "admin"),
    asyncHandler(async (req, res) => {
      const isStudent = req.auth.user.role === "student";
      const modified = await markAllNotificationsRead(isStudent ? req.auth.user.id : undefined);
      return res.json({ ok: true, modified });
    })
  );

  app.post(
    "/api/tickets/:id/review",
    requireRole("reviewer", "admin"),
    validateTicketIdParam,
    asyncHandler(async (req, res) => {
      const { decision, reviewerNote } = req.body || {};
      if (!["approve", "reject", "request_info"].includes(decision)) {
        return res.status(400).json({
          error: "decision must be 'approve', 'reject', or 'request_info'.",
        });
      }
      const cleanNote = typeof reviewerNote === "string" ? reviewerNote.trim() : "";
      if (!cleanNote) {
        return res.status(400).json({
          error: "A reviewer note is required for approve, reject, or request_info.",
        });
      }
      const existing = await getTicket(req.params.id);
      if (!existing) return res.status(404).json({ error: "Ticket not found." });

      const reviewer = req.auth.user;
      if (
        decision === "approve" &&
        existing.audit?.submittedBy &&
        existing.audit.submittedBy === reviewer.id
      ) {
        return res.status(403).json({
          error: "Forbidden: a reviewer cannot approve a ticket they submitted.",
        });
      }

      const previousStatus = existing.output.actionStatus;
      const reviewerMeta = {
        id: reviewer.id,
        name: reviewer.name,
        email: reviewer.email,
        role: reviewer.role,
      };
      const approvalChecklist =
        decision === "approve" && req.body?.checklist && typeof req.body.checklist === "object"
          ? {
              referencePresent: Boolean(req.body.checklist.referencePresent),
              identityVerified: Boolean(req.body.checklist.identityVerified),
            }
          : null;

      const reviewResult = await applyReview(req.params.id, decision, cleanNote, reviewerMeta);
      if (reviewResult.notFound) {
        return res.status(404).json({ error: "Ticket not found." });
      }
      if (reviewResult.conflict) {
        return res.status(409).json({
          error: "Ticket is no longer pending approval (already reviewed or resolved).",
          currentActionStatus: reviewResult.currentActionStatus,
        });
      }
      const updated = reviewResult.record;

      await appendAudit({
        ...createAuditEntry({
          ticketId: req.params.id,
          stage: decision === "request_info" ? "info_requested" : "reviewer_decision",
          status: decision,
          details: {
            decision,
            reviewerNote: updated.audit.reviewerNote,
            reviewer: reviewerMeta,
            ...(approvalChecklist ? { checklist: approvalChecklist } : {}),
          },
        }),
        action: decision === "request_info" ? "info_requested" : "reviewer_decision",
        actor: { id: reviewer.id, role: reviewer.role },
      });

      if (previousStatus !== updated.output.actionStatus) {
        await appendAudit({
          ...createAuditEntry({
            ticketId: req.params.id,
            stage: "status_change",
            status: updated.output.actionStatus,
            details: {
              from: previousStatus,
              to: updated.output.actionStatus,
              reviewerNote: updated.audit.reviewerNote,
              reviewer: reviewerMeta,
            },
          }),
          action: "status_change",
          actor: { id: reviewer.id, role: reviewer.role },
        });
      }

      // Notify student owner about reviewer decision (approved always says "in simulation")
      if (existing.ownerId) {
        const config = loadConfig();
        const ownerDoc = await getActiveStore().findUserById(existing.ownerId);
        const isApproved = decision === "approve";
        const subj =
          decision === "approve"
            ? `Request approved (simulated) on ticket ${req.params.id}`
            : decision === "reject"
            ? `Update on ticket ${req.params.id}: Request declined`
            : `More information requested on ticket ${req.params.id}`;
        const body = isApproved
          ? `Your request on ${req.params.id} was approved in simulation. No real payment or account was modified. Note: ${cleanNote}`
          : `${cleanNote}`;
        await emitTicketNotifications({
          store: getActiveStore(),
          config,
          ticketId: req.params.id,
          recipientId: existing.ownerId,
          recipientEmail: ownerDoc?.email || "",
          event: `reviewer_${decision}`,
          subject: subj,
          body,
          channels: ["in_app", "email"],
          isApproved,
        });
      }

      return res.json({
        ...updated,
        simulationNotice:
          decision === "approve"
            ? "Simulated only. No real payment or account was modified."
            : null,
      });
    })
  );

  app.get(
    "/api/audit",
    requireRole("reviewer", "admin"),
    asyncHandler(async (req, res) => {
      const ticketId = typeof req.query.ticketId === "string" ? req.query.ticketId : undefined;
      res.json({ audit: await listAudit({ ticketId }) });
    })
  );

  // --- Claim / Release Soft Lock (reviewer/admin only) ---
  app.post(
    "/api/tickets/:id/claim",
    requireRole("reviewer", "admin"),
    validateTicketIdParam,
    asyncHandler(async (req, res) => {
      const existing = await getTicket(req.params.id);
      if (!existing) return res.status(404).json({ error: "Ticket not found." });
      const updated = {
        ...existing,
        assignedTo: req.auth.user.id,
        assignedToName: req.auth.user.name,
        claimedAt: new Date().toISOString(),
        audit: { ...(existing.audit || {}), updatedAt: new Date().toISOString() },
      };
      await saveTicket(updated);
      await appendAudit({
        ...createAuditEntry({
          ticketId: existing.output.ticketId,
          stage: "ticket_claimed",
          status: "ok",
          details: { assignedTo: req.auth.user.id, assignedToName: req.auth.user.name },
        }),
        action: "ticket_claimed",
        actor: { id: req.auth.user.id, role: req.auth.user.role },
      });
      return res.json(updated);
    })
  );

  app.post(
    "/api/tickets/:id/release",
    requireRole("reviewer", "admin"),
    validateTicketIdParam,
    asyncHandler(async (req, res) => {
      const existing = await getTicket(req.params.id);
      if (!existing) return res.status(404).json({ error: "Ticket not found." });
      const updated = {
        ...existing,
        assignedTo: null,
        assignedToName: null,
        claimedAt: null,
        audit: { ...(existing.audit || {}), updatedAt: new Date().toISOString() },
      };
      await saveTicket(updated);
      await appendAudit({
        ...createAuditEntry({
          ticketId: existing.output.ticketId,
          stage: "ticket_released",
          status: "ok",
          details: { releasedBy: req.auth.user.id },
        }),
        action: "ticket_released",
        actor: { id: req.auth.user.id, role: req.auth.user.role },
      });
      return res.json(updated);
    })
  );

  // --- Mark as Duplicate (links ONLY, never deletes, never approves) ---
  app.post(
    "/api/tickets/:id/mark-duplicate",
    requireRole("reviewer", "admin"),
    validateTicketIdParam,
    asyncHandler(async (req, res) => {
      const existing = await getTicket(req.params.id);
      if (!existing) return res.status(404).json({ error: "Ticket not found." });
      const targetId = String(req.body?.duplicateOf || "").trim();
      if (!TICKET_ID_PATTERN.test(targetId) || targetId === existing.output.ticketId) {
        return res.status(400).json({ error: "Provide a valid target ticketId to link as duplicate." });
      }
      const target = await getTicket(targetId);
      if (!target) return res.status(404).json({ error: "Target ticket not found." });
      const updated = {
        ...existing,
        duplicateOf: targetId,
        audit: { ...(existing.audit || {}), updatedAt: new Date().toISOString() },
      };
      await saveTicket(updated);
      await appendAudit({
        ...createAuditEntry({
          ticketId: existing.output.ticketId,
          stage: "marked_duplicate",
          status: "ok",
          details: { duplicateOf: targetId, by: req.auth.user.id },
        }),
        action: "marked_duplicate",
        actor: { id: req.auth.user.id, role: req.auth.user.role },
      });
      return res.json(updated);
    })
  );

  // --- Bulk Action (RESTRICTED: request_info & reassign ONLY — NEVER approve!) ---
  app.post(
    "/api/tickets/bulk",
    requireRole("reviewer", "admin"),
    asyncHandler(async (req, res) => {
      const { ticketIds, action, destinationQueue, message } = req.body || {};
      if (action === "approve" || action === "reject") {
        return res.status(403).json({
          error: "Bulk approve/reject is forbidden. Every approval requires an individual explicit click.",
        });
      }
      if (!["request_info", "reassign"].includes(action)) {
        return res.status(400).json({ error: "action must be 'request_info' or 'reassign'." });
      }
      if (!Array.isArray(ticketIds) || ticketIds.length === 0) {
        return res.status(400).json({ error: "ticketIds must be a non-empty array." });
      }
      const config = loadConfig();
      if (action === "reassign" && !config.enums.queues.includes(destinationQueue)) {
        return res.status(400).json({ error: "Invalid destinationQueue." });
      }

      const updatedIds = [];
      for (const tid of ticketIds.slice(0, 50)) {
        const t = await getTicket(tid);
        if (!t) continue;
        const nowIso = new Date().toISOString();
        if (action === "reassign") {
          const updated = {
            ...t,
            output: { ...t.output, destinationQueue },
            audit: { ...(t.audit || {}), updatedAt: nowIso },
          };
          await saveTicket(updated);
          await appendAudit({
            ...createAuditEntry({
              ticketId: tid,
              stage: "bulk_reassign",
              status: "ok",
              details: { to: destinationQueue, by: req.auth.user.id },
            }),
            action: "bulk_reassign",
            actor: { id: req.auth.user.id, role: req.auth.user.role },
          });
          updatedIds.push(tid);
        } else if (action === "request_info") {
          const text = String(message || "Please share the missing details requested on your ticket.").trim();
          const updated = {
            ...t,
            status: "waiting_for_information",
            thread: [
              ...(Array.isArray(t.thread) ? t.thread : []),
              { role: "reviewer", authorId: req.auth.user.id, authorName: req.auth.user.name, text, at: nowIso },
            ],
            audit: { ...(t.audit || {}), updatedAt: nowIso },
          };
          await saveTicket(updated);
          await appendAudit({
            ...createAuditEntry({
              ticketId: tid,
              stage: "bulk_request_info",
              status: "waiting_for_information",
              details: { by: req.auth.user.id },
            }),
            action: "bulk_request_info",
            actor: { id: req.auth.user.id, role: req.auth.user.role },
          });
          updatedIds.push(tid);
        }
      }
      return res.json({ ok: true, action, updatedCount: updatedIds.length, updatedIds });
    })
  );

  app.get(
    "/api/analytics",
    requireRole("reviewer", "admin"),
    asyncHandler(async (req, res) => {
      const config = loadConfig();
      const hideDemo = req.query.hideDemo === "true";
      const allRaw = await listTickets();
      const all = hideDemo ? allRaw.filter((t) => !t.isDemo) : allRaw;
      const base = await computeStoreAnalytics(config);

      // Recompute every KPI strictly from its own numerator and denominator (Bug A1 fix!)
      const byQueue = Object.fromEntries(config.enums.queues.map((q) => [q, 0]));
      const byUrgency = Object.fromEntries(config.enums.urgency.map((u) => [u, 0]));
      const byActionStatus = Object.fromEntries(config.enums.actionStatus.map((s) => [s, 0]));
      const byCategory = Object.fromEntries(config.enums.categories.map((c) => [c, 0]));
      const queueStatsMap = Object.fromEntries(
        config.enums.queues.map((q) => [q, { queue: q, openCount: 0, oldestAgeMin: 0, slaBreached: 0, slaAtRisk: 0 }])
      );

      let needsHumanCount = 0;
      let autoResolvedCount = 0;
      let resolvedTotalCount = 0;
      let urgentEscalations = 0;
      let confidenceSum = 0;
      let guardrailTriggeredCount = 0;
      let injectionDetectedCount = 0;
      let technicalIncidentCount = 0;
      let metCount = 0;
      let breachedCount = 0;
      let atRiskCount = 0;
      let firstRespSumMin = 0;
      let firstRespCount = 0;
      let assignedCount = 0;
      const nowMs = Date.now();

      for (const t of all) {
        const o = t.output;
        byQueue[o.destinationQueue] = (byQueue[o.destinationQueue] || 0) + 1;
        byUrgency[o.urgency] = (byUrgency[o.urgency] || 0) + 1;
        byActionStatus[o.actionStatus] = (byActionStatus[o.actionStatus] || 0) + 1;
        byCategory[o.category] = (byCategory[o.category] || 0) + 1;
        confidenceSum += Number(o.confidence) || 0;

        if (o.needsHuman) {
          needsHumanCount++;
          if (["high", "critical"].includes(o.urgency)) urgentEscalations++;
        } else if (o.actionStatus === "none") {
          autoResolvedCount++;
        }
        if (o.actionStatus === "approved" || (!o.needsHuman && o.actionStatus === "none") || t.status === "resolved_by_student") {
          resolvedTotalCount++;
        }
        if (t.audit?.replyGuardrailTriggered) guardrailTriggeredCount++;
        if (t.audit?.injectionDetected) injectionDetectedCount++;
        if (t.audit?.technicalIncident) technicalIncidentCount++;
        if (t.assignedTo) assignedCount++;

        const createdMs = new Date(t.audit?.createdAt || t.createdAt || nowMs).getTime();
        const sla = computeSla({
          queue: o.destinationQueue,
          urgency: o.urgency,
          createdAt: t.audit?.createdAt || t.createdAt,
          firstReviewerReplyAt: t.firstReviewerReplyAt || null,
        });
        if (sla.slaState === "met") metCount++;
        if (sla.slaState === "breached") breachedCount++;
        if (sla.slaState === "at_risk") atRiskCount++;

        if (t.firstReviewerReplyAt) {
          const respMin = Math.max(0, (new Date(t.firstReviewerReplyAt).getTime() - createdMs) / 60_000);
          firstRespSumMin += respMin;
          firstRespCount++;
        }

        const isClosed = ["approved", "rejected", "resolved_by_student"].includes(t.status);
        const qs = queueStatsMap[o.destinationQueue];
        if (qs && !isClosed) {
          qs.openCount++;
          const ageMin = Math.max(0, Math.round((nowMs - createdMs) / 60_000));
          if (ageMin > qs.oldestAgeMin) qs.oldestAgeMin = ageMin;
          if (sla.slaState === "breached") qs.slaBreached++;
          if (sla.slaState === "at_risk") qs.slaAtRisk++;
        }
      }

      const totalTickets = all.length;
      // Distinct, honest rates — NEVER mixing automated with total resolved!
      const deflectionRate = totalTickets ? Math.round((autoResolvedCount / totalTickets) * 100) : 0;
      const resolvedRate = totalTickets ? Math.round((resolvedTotalCount / totalTickets) * 100) : 0;
      const humanReviewRate = totalTickets ? Math.round((needsHumanCount / totalTickets) * 100) : 0;
      const averageConfidence = totalTickets ? Number((confidenceSum / totalTickets).toFixed(1)) : 0;
      const avgFirstResponseMinutes = firstRespCount ? Math.round((firstRespSumMin / firstRespCount) * 10) / 10 : null;
      const slaMetRate = totalTickets ? Math.round((metCount / totalTickets) * 100) : 0;

      res.json({
        ...base,
        totalTickets,
        routineResolved: autoResolvedCount,
        automatedCount: autoResolvedCount,
        resolvedTotalCount,
        deflectionRate,
        resolvedRate,
        urgentEscalations,
        humanReviewRate,
        averageConfidence,
        pendingApprovals: byActionStatus.pending_approval || 0,
        needsHumanCount,
        guardrailTriggeredCount,
        injectionDetectedCount,
        technicalIncidentCount,
        slaMetRate,
        slaMetCount: metCount,
        slaBreachedCount: breachedCount,
        slaAtRiskCount: atRiskCount,
        avgFirstResponseMinutes,
        assignedCount,
        byCategory,
        byQueue,
        byUrgency,
        byActionStatus,
        queueStats: Object.values(queueStatsMap),
      });
    })
  );

  // --- Incident Management Endpoints ---
  app.get(
    "/api/incidents",
    asyncHandler(async (_req, res) => {
      res.json({
        activeIncident: await getActiveIncident(),
        incidents: await listIncidents(),
      });
    })
  );

  app.post(
    "/api/incidents/:id/update",
    requireRole("reviewer", "admin"),
    asyncHandler(async (req, res) => {
      const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
      if (!message) {
        return res.status(400).json({ error: "Update message is required." });
      }
      const updated = await postIncidentUpdate(req.params.id, message, req.auth.user);
      if (!updated) return res.status(404).json({ error: "Incident not found." });
      return res.json({ incident: updated, simulated: true });
    })
  );

  app.post(
    "/api/incidents/:id/resolve",
    requireRole("reviewer", "admin"),
    asyncHandler(async (req, res) => {
      const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
      const resolved = await resolveIncident(req.params.id, note, req.auth.user);
      if (!resolved) return res.status(404).json({ error: "Incident not found." });
      return res.json({ incident: resolved, simulated: true });
    })
  );

  // --- Safety Arena Sandbox Endpoint ---
  app.post(
    "/api/safety/run",
    requireRole("reviewer", "admin"),
    asyncHandler(async (req, res) => {
      const mode = req.body?.mode === "auto" ? "auto" : "fallback";
      const report = await runSafetySuite({ mode });
      return res.json(report);
    })
  );

  // --- Admin-Only Protected Endpoints ---
  app.post(
    "/api/system-status",
    requireRole("admin"),
    asyncHandler(async (req, res) => {
      const { portalOutage, statusMessage, severity, incidentId } = req.body || {};
      if (typeof portalOutage !== "boolean") {
        return res.status(400).json({ error: "portalOutage must be a boolean." });
      }
      const updated = updateSystemStatus({
        portalOutage,
        statusMessage,
        severity,
        incidentId,
        source: "manual",
      });
      await getActiveStore().updateSystemStatus(updated);
      return res.json(updated);
    })
  );

  app.post(
    "/api/store/reset",
    requireRole("admin"),
    asyncHandler(async (_req, res) => {
      const result = await resetStore();
      return res.json(result);
    })
  );

  app.get(
    "/api/tests/run",
    requireRole("admin"),
    asyncHandler(async (req, res) => {
      const forceFallback = req.query.fallback === "true";
      const report = await runSelfTests({ forceFallback });
      return res.json(report);
    })
  );

  // Clean error handler (including 503 if Mongo drops after startup)
  app.use((err, _req, res, _next) => {
    if (err.type === "entity.too.large") {
      return res.status(413).json({ error: "Request body too large (max 64kb)." });
    }
    if (err.message === "Not allowed by CORS") {
      return res.status(403).json({ error: "Origin not allowed by CORS policy." });
    }
    if (err.statusCode === 503 || err.name === "MongoNetworkError" || err.name === "MongoServerSelectionError") {
      return res.status(503).json({ error: err.message || "Database temporarily unavailable." });
    }
    return res.status(err.statusCode || 500).json({ error: err.message || "Internal server error." });
  });

  return app;
}

const isMainModule = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));
if (isMainModule) {
  (async () => {
    await initStore();
    await ensureSeedUsers();
    if (String(process.env.SEED_DEMO_DATA || "").toLowerCase() === "true") {
      const seedRes = await seedDemoDataIfEmpty();
      console.log("[seed]", seedRes);
    }
    const app = createApp();
    const PORT = Number(process.env.PORT) || 3001;
    app.listen(PORT, () => {
      console.log(`ResolveAI backend listening on http://localhost:${PORT} (store: ${getStoreMode()})`);
    });
  })();
}
