/**
 * Deterministic ticket status lifecycle computed STRICTLY from pipeline output:
 * new -> analyzing -> (ai_resolved | waiting_for_information | pending_human_review | escalated) -> (approved | rejected)
 */
export function computeTicketStatus(output) {
  if (!output) return "new";
  if (output.actionStatus === "approved") return "approved";
  if (output.actionStatus === "rejected") return "rejected";
  if (output.actionStatus === "pending_approval") return "pending_human_review";
  if (Array.isArray(output.missingFieldIds) && output.missingFieldIds.length > 0 && !output.needsHuman) {
    return "waiting_for_information";
  }
  if (output.needsHuman) return "escalated";
  return "ai_resolved";
}

/**
 * Masks sensitive reference IDs in replies so full values are never echoed back.
 * Example: "TXN-2026-00123" -> "TXN-****0123"
 */
export function maskTransactionRef(value) {
  const s = String(value || "").trim();
  if (!s) return "";
  const last4 = s.slice(-4);
  const prefixMatch = s.match(/^([A-Za-z]+[-_]?)/);
  const prefix = prefixMatch ? prefixMatch[1] : "TXN-";
  return `${prefix}****${last4}`;
}
