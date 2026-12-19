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
} from "./store.js";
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
  const allowedOrigin = process.env.FRONTEND_ORIGIN?.trim() || (isProd ? "" : "http://localhost:5173");

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (allowedOrigin && origin === allowedOrigin) return callback(null, true);
        return callback(new Error("Not allowed by CORS"));
      },
    })
  );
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
      await saveTicket(record, auditEntries);
      return res.status(201).json({ demoCase, ...record });
    })
  );

  app.post(
    "/api/tickets",
    asyncHandler(async (req, res) => {
      const session = await getSessionFromHeader(req.headers.authorization);
      const body = req.body && typeof req.body === "object" ? { ...req.body } : req.body;
      if (body && (body.ticketId === undefined || body.ticketId === null || body.ticketId === "")) {
        body.ticketId = await nextTicketId();
      }
      const { record, auditEntries } = await runPipeline(body, {
        forceFallback: forceFallbackMode,
      });
      record.ownerId = session ? session.user.id : null;
      record.ownerName = session ? session.user.name : null;
      record.audit.submittedBy = session ? session.user.id : null;
      await saveTicket(record, auditEntries);
      await evaluateOutageSignal(record);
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
        thread: updatedThread,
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
      return res.json({ tickets: await listTickets({ queue, needsHuman }) });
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
        const config = loadConfig();
        return res.json({ studentView: toStudentView(record, config) });
      }
      return res.json(record);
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

  app.get(
    "/api/analytics",
    requireRole("reviewer", "admin"),
    asyncHandler(async (_req, res) => {
      const config = loadConfig();
      res.json(await computeStoreAnalytics(config));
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
