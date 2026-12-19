import { createMemoryStore } from "./db/memoryStore.js";
import { initStoreDriver } from "./db/storeFactory.js";

// Active store singleton — defaults to zero-setup in-memory store immediately
// so direct imports in tests work without requiring a live database.
let activeStore = createMemoryStore({ persist: false, driverLabel: "memory" });

export function setActiveStore(store) {
  activeStore = store;
  return activeStore;
}

export function getActiveStore() {
  return activeStore;
}

export async function initStore(options = {}) {
  activeStore = await initStoreDriver(options);
  return activeStore;
}

export async function closeStore() {
  if (activeStore?.close) {
    await activeStore.close();
  }
}

export async function nextTicketId() {
  return activeStore.nextTicketId();
}

export async function nextIncidentId() {
  return activeStore.nextIncidentId();
}

export async function listTickets(filter = {}) {
  return activeStore.listTickets(filter);
}

export async function getTicket(ticketId) {
  return activeStore.getTicket(ticketId);
}

export async function countTickets() {
  return activeStore.countTickets();
}

export async function saveTicket(record, auditEntries = []) {
  return activeStore.saveTicket(record, auditEntries);
}

// APPEND-ONLY audit log: only insert & read exposed.
export async function appendAudit(entry) {
  return activeStore.appendAudit(entry);
}

export async function listAudit(filter = {}) {
  return activeStore.listAudit(filter);
}

export async function listReviews(filter = {}) {
  return activeStore.listReviews(filter);
}

export async function applyReview(ticketId, decision, reviewerNote = "", reviewerMeta = null) {
  return activeStore.applyReview(ticketId, decision, reviewerNote, reviewerMeta);
}

export async function computeAnalytics(config) {
  return activeStore.computeAnalytics(config);
}

export async function resetStore(options = {}) {
  return activeStore.reset(options);
}

export function getStoreMode() {
  return activeStore.getMode();
}

export async function getStoreInfo() {
  return activeStore.getInfo();
}

export async function createNotification(doc) {
  return activeStore.createNotification(doc);
}

export async function listNotifications(filter = {}) {
  return activeStore.listNotifications(filter);
}

export async function markNotificationRead(id, recipientId = undefined) {
  return activeStore.markNotificationRead(id, recipientId);
}

export async function markAllNotificationsRead(recipientId = undefined) {
  return activeStore.markAllNotificationsRead(recipientId);
}

export function isStoreHealthy() {
  return activeStore.isHealthy ? activeStore.isHealthy() : true;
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
    createdAt: record.audit?.createdAt || record.createdAt || null,
    updatedAt:
      record.audit?.updatedAt ||
      record.audit?.reviewedAt ||
      record.audit?.createdAt ||
      record.updatedAt ||
      null,
    timeSensitive: Boolean(out.deadlineAt),
    deadlineMessage: out.deadlineAt
      ? "This looks time-sensitive, we flagged it as urgent."
      : null,
    hasUnreadReply: Boolean(record.studentHasUnreadReply),
    thread: (record.thread || []).map((m) => ({
      role: m.role,
      text: m.text,
      at: m.at,
      authorName:
        m.role === "reviewer"
          ? m.authorName || "Support reviewer"
          : m.role === "agent"
          ? "Automated assistant"
          : null,
    })),
  };
}
