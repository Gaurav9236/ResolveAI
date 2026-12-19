import crypto from "node:crypto";
import { maskTransactionRef } from "./pipeline/lifecycle.js";
import { redactSensitiveCredentials } from "./pipeline/validateInput.js";

const EMAIL_RX = /\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g;
const PHONE_RX = /\b(?:\+?\d{1,3}[-\s]?)?\d{3}[-\s]?\d{3}[-\s]?\d{4}\b/g;
const TXN_RX = /\bTXN-[A-Z0-9-]{4,}\b/gi;

/**
 * Masks sensitive values (OTPs, passwords, cards, TXN refs, emails, phone numbers)
 * before storing or displaying inside notifications.
 */
export function maskSensitiveText(text) {
  let out = redactSensitiveCredentials(String(text || ""));
  out = out.replace(TXN_RX, (m) => maskTransactionRef(m));
  out = out.replace(EMAIL_RX, (_, first, domain) => `${first}***@${domain}`);
  out = out.replace(PHONE_RX, (m) => {
    const digits = m.replace(/\D/g, "");
    return `***-***-${digits.slice(-4)}`;
  });
  return out;
}

export function maskContact(value) {
  const s = String(value || "").trim();
  if (!s) return "—";
  if (s.includes("@")) {
    return s.replace(EMAIL_RX, (_, first, domain) => `${first}***@${domain}`);
  }
  const digits = s.replace(/\D/g, "");
  if (digits.length >= 7) {
    return `***-***-${digits.slice(-4)}`;
  }
  return s.slice(0, 2) + "***";
}

/**
 * Runs notification body through the existing forbidden-phrase guardrail.
 * Bodies must never claim an action was completed unless a reviewer actually approved it,
 * and even then say "approved in simulation".
 */
export function guardNotificationBody(body, config, { isApproved = false } = {}) {
  let safe = maskSensitiveText(String(body || "").trim());
  const lower = safe.toLowerCase();
  const forbidden = config?.enums?.forbiddenReplyPhrases || [];

  for (const phrase of forbidden) {
    if (lower.includes(phrase.toLowerCase())) {
      safe = isApproved
        ? "This request has been approved in simulation. No real payment or account was modified."
        : "Your ticket has been updated and sent for review. No action has been executed yet.";
      break;
    }
  }
  return safe;
}

export function buildNotificationDoc({
  ticketId,
  recipientId,
  channel = "in_app",
  to = "",
  subject,
  body,
  event,
  isApproved = false,
  config,
}) {
  return {
    id: `NTF-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
    ticketId: ticketId || null,
    recipientId: recipientId || null,
    channel,
    to: channel === "in_app" ? recipientId || "in_app" : maskContact(to),
    subject: maskSensitiveText(String(subject || "ResolveAI Update")),
    body: guardNotificationBody(body, config, { isApproved }),
    event: String(event || "ticket_update"),
    simulated: true,
    read: false,
    at: new Date().toISOString(),
  };
}

/**
 * Emits an in_app notification plus optional simulated email notification
 * for a ticket event. Safely skips when recipientId is null (ownerless tickets).
 */
export async function emitTicketNotifications({
  store,
  config,
  ticketId,
  recipientId,
  recipientEmail = "",
  event,
  subject,
  body,
  channels = ["in_app", "email"],
  isApproved = false,
}) {
  if (!recipientId) {
    return { created: [], skippedReason: "no_recipient_linked" };
  }
  const created = [];
  for (const channel of channels) {
    const doc = buildNotificationDoc({
      ticketId,
      recipientId,
      channel,
      to: channel === "email" ? recipientEmail || `${recipientId}@resolveai.local` : recipientId,
      subject,
      body,
      event,
      isApproved,
      config,
    });
    const saved = await store.createNotification(doc);
    created.push(saved);
  }
  return { created, skippedReason: null };
}
