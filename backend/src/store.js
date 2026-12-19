import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeTicketStatus } from "./pipeline/lifecycle.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_DATA_DIR = path.resolve(__dirname, "../data");
const tickets = [];
const auditLogs = [];

// Persistence is ON by default so tickets, resolved counts, pending approvals,
// and audit logs survive backend restarts. Set PERSIST_STORE=false to disable.
function shouldPersist() {
  return String(process.env.PERSIST_STORE ?? "true").toLowerCase() !== "false";
}

function getDataFiles() {
  const dir = process.env.STORE_DIR ? path.resolve(process.env.STORE_DIR) : DEFAULT_DATA_DIR;
  return {
    dir,
    ticketsFile: path.join(dir, "tickets.json"),
    auditFile: path.join(dir, "audit.json"),
  };
}

function atomicWriteJson(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + "\n", "utf8");
  fs.renameSync(tmpPath, filePath);
}

export function initStore() {
  if (!shouldPersist()) return;
  const { ticketsFile, auditFile } = getDataFiles();
  try {
    if (fs.existsSync(ticketsFile)) {
      const loaded = JSON.parse(fs.readFileSync(ticketsFile, "utf8"));
      if (Array.isArray(loaded)) tickets.splice(0, tickets.length, ...loaded);
    }
    if (fs.existsSync(auditFile)) {
      const loaded = JSON.parse(fs.readFileSync(auditFile, "utf8"));
      if (Array.isArray(loaded)) auditLogs.splice(0, auditLogs.length, ...loaded);
    }
  } catch (err) {
    console.warn("Store load warning:", err.message);
  }
}

function persistIfEnabled() {
  if (!shouldPersist()) return;
  const { ticketsFile, auditFile } = getDataFiles();
  atomicWriteJson(ticketsFile, tickets);
  atomicWriteJson(auditFile, auditLogs);
}

export function listTickets({ queue, needsHuman, ownerId } = {}) {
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
}

/**
 * Trimmed student-safe serializer: NEVER leaks internal audit details,
 * injection flags, guardrail violations, decisionTrace, confidence, or private staff meta.
 * Preserves conversation thread (including reviewer responses) and plain-language status.
 */
export function toStudentView(record, config) {
  const out = record.output || {};
  const rf = config?.requiredFields?.fields || {};
  const queueLabel =
    config?.routing?.queues?.[out.destinationQueue]?.label || out.destinationQueue;

  let statusLabel = "Received";
  if (record.status === "approved") {
    statusLabel = "Approved (simulated only — no real payment or account was changed).";
  } else if (record.status === "rejected") {
    statusLabel = "Closed — reviewer declined this request. See reviewer message below.";
  } else if (record.status === "waiting_for_information") {
    statusLabel = "Waiting for your information — please reply with the details below.";
  } else if (record.status === "pending_human_review") {
    statusLabel = `Sent to ${queueLabel}, a reviewer will check this. No refund or change has been executed yet.`;
  } else if (record.status === "escalated") {
    statusLabel = `Escalated to ${queueLabel} — a support specialist will follow up.`;
  } else if (record.status === "ai_resolved") {
    statusLabel = "Answered — see reply below.";
  }

  const missingFields = (out.missingFieldIds || []).map((id) => ({
    id,
    label: rf[id]?.label || id,
    question: rf[id]?.question || `Please provide ${id}.`,
  }));

  return {
    ticketId: out.ticketId,
    status: record.status || "new",
    statusLabel,
    category: out.category,
    destinationLabel: queueLabel,
    suggestedReply: out.suggestedReply,
    missingFieldIds: out.missingFieldIds || [],
    missingFields,
    actionStatus: out.actionStatus,
    createdAt: record.audit?.createdAt || null,
    updatedAt: record.audit?.updatedAt || record.audit?.reviewedAt || record.audit?.createdAt || null,
    timeSensitive: Boolean(out.deadlineAt),
    deadlineMessage: out.deadlineAt
      ? "This looks time-sensitive, we flagged it as urgent."
      : null,
    thread: (record.thread || []).map((m) => ({
      role: m.role,
      text: m.text,
      at: m.at,
    })),
  };
}

export function getTicket(ticketId) {
  return tickets.find((t) => t.output.ticketId === ticketId) || null;
}

export function saveTicket(record, auditEntries = []) {
  const idx = tickets.findIndex((t) => t.output.ticketId === record.output.ticketId);
  if (idx >= 0) {
    tickets[idx] = record;
  } else {
    tickets.push(record);
  }
  if (auditEntries.length > 0) {
    auditLogs.push(...auditEntries);
  }
  persistIfEnabled();
  return record;
}

export function appendAudit(entry) {
  auditLogs.push(entry);
  persistIfEnabled();
  return entry;
}

export function listAudit({ ticketId } = {}) {
  const items = ticketId
    ? auditLogs.filter((e) => e.ticketId === ticketId)
    : [...auditLogs];
  return items.sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
}

export function applyReview(ticketId, decision, reviewerNote = "") {
  const record = getTicket(ticketId);
  if (!record) return null;

  const statusMap = {
    approve: "approved",
    reject: "rejected",
    request_info: "none",
  };
  const nextStatus = statusMap[decision];
  record.output.actionStatus = nextStatus;
  if (decision === "request_info") {
    record.output.needsHuman = false;
  }
  const reviewEntry = {
    decision,
    actionStatus: nextStatus,
    reviewerNote: String(reviewerNote || "").trim() || null,
    reviewedAt: new Date().toISOString(),
  };
  record.status = computeTicketStatus(record.output);
  record.audit.lifecycleStatus = record.status;
  record.thread = Array.isArray(record.thread) ? record.thread : [];
  if (reviewEntry.reviewerNote) {
    record.thread.push({
      role: "reviewer",
      text: reviewEntry.reviewerNote,
      at: reviewEntry.reviewedAt,
    });
  }
  record.audit.reviews = Array.isArray(record.audit.reviews) ? record.audit.reviews : [];
  record.audit.reviews.push(reviewEntry);
  record.audit.reviewedAt = reviewEntry.reviewedAt;
  record.audit.reviewerNote = reviewEntry.reviewerNote;
  persistIfEnabled();
  return record;
}

export function resetStore() {
  tickets.length = 0;
  auditLogs.length = 0;
  persistIfEnabled();
  return { ok: true, tickets: 0, auditEntries: 0 };
}

export function getStoreMode() {
  return shouldPersist() ? "json_file" : "in_memory";
}

export function getStoreInfo() {
  const { ticketsFile, auditFile } = getDataFiles();
  return {
    mode: getStoreMode(),
    persisted: shouldPersist(),
    ticketsCount: tickets.length,
    auditCount: auditLogs.length,
    ticketsFile: shouldPersist() ? ticketsFile : null,
    auditFile: shouldPersist() ? auditFile : null,
  };
}
