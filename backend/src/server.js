import "dotenv/config";
import express from "express";
import cors from "cors";
import { loadConfig, getSystemStatus, updateSystemStatus } from "./config.js";
import { runPipeline } from "./pipeline/runPipeline.js";
import { createAuditEntry } from "./pipeline/auditLog.js";
import {
  initStore,
  listTickets,
  getTicket,
  saveTicket,
  appendAudit,
  listAudit,
  applyReview,
  resetStore,
  getStoreMode,
  getStoreInfo,
} from "./store.js";
import { resolveDemoCase, listDemoCases } from "./demoCases.js";
import { runSelfTests } from "./selfTestRunner.js";
import { loginUser, getSessionFromHeader, logoutToken, listDemoAccountsInfo } from "./auth.js";

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.use(
  cors({
    origin: process.env.FRONTEND_ORIGIN || true,
  })
);
app.use(express.json({ limit: "64kb" }));

// Security headers & real response-time telemetry
app.use((_req, res, next) => {
  const start = process.hrtime.bigint();
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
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

initStore();

function computeAnalytics(config) {
  const all = listTickets();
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

  for (const t of all) {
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

  const totalTickets = all.length;
  const humanReviewRate = totalTickets ? Math.round((needsHumanCount / totalTickets) * 100) : 0;
  const averageConfidence = totalTickets ? Number((confidenceSum / totalTickets).toFixed(1)) : 0;

  return {
    totalTickets,
    routineResolved,
    urgentEscalations,
    humanReviewRate,
    averageConfidence,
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
    storeMode: getStoreMode(),
  };
}

// --- Auth Endpoints (fictional demo sessions, scrypt-hashed passwords) ---
app.get("/api/auth/demo-accounts", (_req, res) => {
  res.json({ accounts: listDemoAccountsInfo() });
});

app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }
  const session = loginUser(email, password);
  if (!session) {
    return res.status(401).json({ error: "Invalid email or password." });
  }
  return res.json(session);
});

app.get("/api/auth/me", (req, res) => {
  const session = getSessionFromHeader(req.headers.authorization);
  if (!session) {
    return res.status(401).json({ error: "Not authenticated." });
  }
  return res.json({ user: session.user, expiresAt: new Date(session.expiresAt).toISOString() });
});

app.post("/api/auth/logout", (req, res) => {
  logoutToken(req.headers.authorization);
  return res.json({ ok: true });
});

app.get("/api/health", (_req, res) => {
  const config = loadConfig();
  res.json({
    ok: true,
    store: getStoreInfo(),
    storeMode: getStoreMode(),
    groqConfigured: Boolean(process.env.GROQ_API_KEY?.trim()),
    groqModel: process.env.GROQ_MODEL?.trim() || "llama-3.3-70b-versatile",
    articleCount: config.kb.articles.length,
    queueCount: config.enums.queues.length,
    portalOutage: getSystemStatus().portalOutage,
  });
});

app.post("/api/store/reset", (_req, res) => {
  const result = resetStore();
  return res.json(result);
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

app.get("/api/system-status", (_req, res) => {
  res.json(getSystemStatus());
});

app.post("/api/system-status", (req, res) => {
  const { portalOutage, statusMessage, severity, incidentId } = req.body || {};
  if (typeof portalOutage !== "boolean") {
    return res.status(400).json({ error: "portalOutage must be a boolean." });
  }
  const updated = updateSystemStatus({ portalOutage, statusMessage, severity, incidentId });
  return res.json(updated);
});

app.post("/api/tickets", async (req, res) => {
  try {
    const { record, auditEntries } = await runPipeline(req.body);
    saveTicket(record, auditEntries);
    return res.status(201).json(record);
  } catch (err) {
    const code = err.statusCode || 500;
    return res.status(code).json({ error: err.message || "Failed to analyze ticket." });
  }
});

// Webhook intake endpoint (accepts form/email/Xpectrum-style payloads & returns canonical output)
app.post("/api/webhook/tickets", async (req, res) => {
  try {
    const body = req.body || {};
    const combinedText = [body.subject, body.text ?? body.message ?? body.body]
      .filter((v) => typeof v === "string" && v.trim())
      .join(" — ")
      .trim();
    const ticketId = body.ticketId ?? body.id ?? undefined;
    const { record, auditEntries } = await runPipeline({ ticketId, text: combinedText });
    record.audit.intakeChannel = body.source || "webhook";
    saveTicket(record, auditEntries);
    return res.status(201).json({
      ...record.output,
      intakeChannel: record.audit.intakeChannel,
      auditEvents: auditEntries.length,
    });
  } catch (err) {
    const code = err.statusCode || 500;
    return res.status(code).json({ error: err.message || "Webhook processing failed." });
  }
});

app.get("/api/tickets", (req, res) => {
  const queue = typeof req.query.queue === "string" ? req.query.queue : undefined;
  const needsHuman =
    req.query.needsHuman === "true"
      ? true
      : req.query.needsHuman === "false"
      ? false
      : undefined;
  res.json({ tickets: listTickets({ queue, needsHuman }) });
});

app.get("/api/tickets/:id", (req, res) => {
  const record = getTicket(req.params.id);
  if (!record) return res.status(404).json({ error: "Ticket not found." });
  return res.json(record);
});

app.post("/api/tickets/:id/review", (req, res) => {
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
  const existing = getTicket(req.params.id);
  if (!existing) return res.status(404).json({ error: "Ticket not found." });
  const previousStatus = existing.output.actionStatus;

  const updated = applyReview(req.params.id, decision, cleanNote);

  const session = getSessionFromHeader(req.headers.authorization);
  const reviewerMeta = session
    ? { name: session.user.name, email: session.user.email, role: session.user.role }
    : { name: "Reviewer", email: null, role: "reviewer" };

  appendAudit(
    createAuditEntry({
      ticketId: req.params.id,
      stage: decision === "request_info" ? "info_requested" : "reviewer_decision",
      status: decision,
      details: {
        decision,
        reviewerNote: updated.audit.reviewerNote,
        reviewer: reviewerMeta,
      },
    })
  );

  if (previousStatus !== updated.output.actionStatus) {
    appendAudit(
      createAuditEntry({
        ticketId: req.params.id,
        stage: "status_change",
        status: updated.output.actionStatus,
        details: {
          from: previousStatus,
          to: updated.output.actionStatus,
          reviewerNote: updated.audit.reviewerNote,
          reviewer: reviewerMeta,
        },
      })
    );
  }

  return res.json({
    ...updated,
    simulationNotice:
      decision === "approve"
        ? "Simulated only. No real payment or account was modified."
        : null,
  });
});

app.get("/api/audit", (req, res) => {
  const ticketId = typeof req.query.ticketId === "string" ? req.query.ticketId : undefined;
  res.json({ audit: listAudit({ ticketId }) });
});

app.get("/api/analytics", (_req, res) => {
  const config = loadConfig();
  res.json(computeAnalytics(config));
});

app.get("/api/demo", (_req, res) => {
  res.json({ cases: listDemoCases() });
});

app.post("/api/demo/:caseId", async (req, res) => {
  const demoCase = resolveDemoCase(req.params.caseId);
  if (!demoCase) {
    return res.status(404).json({
      error: `Unknown demo case '${req.params.caseId}'.`,
      availableCaseIds: listDemoCases().map((c) => c.caseId),
    });
  }
  try {
    const { record, auditEntries } = await runPipeline(
      { ticketId: demoCase.ticketId, text: demoCase.text },
      {
        forceFallback: req.query.forceFallback === "true",
        systemStatusOverride: demoCase.systemStatusOverride || null,
      }
    );
    saveTicket(record, auditEntries);
    return res.status(201).json({ demoCase, ...record });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Demo execution failed." });
  }
});

app.get("/api/tests/run", async (req, res) => {
  try {
    const forceFallback = req.query.fallback === "true";
    const report = await runSelfTests({ forceFallback });
    return res.json(report);
  } catch (err) {
    return res.status(500).json({ error: err.message || "Test runner failed." });
  }
});

app.listen(PORT, () => {
  console.log(`ResolveAI backend listening on http://localhost:${PORT} (store: ${getStoreMode()})`);
});
