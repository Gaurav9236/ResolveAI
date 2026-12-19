import crypto from "node:crypto";

export function createAuditEntry({ ticketId, stage, status = "ok", details = {} }) {
  return {
    id: `AUD-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
    ticketId,
    stage,
    status,
    details,
    timestamp: new Date().toISOString(),
  };
}
