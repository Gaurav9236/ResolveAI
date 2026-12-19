const REQUEST_VERB_PATTERN =
  /\b(send|share|provide|give|enter|type|reply with|tell me|paste|submit)\b/i;

const POLICY_ID_RX = /\b([A-Z]{2,5}-\d{2})\b/g;

/**
 * Guardrail validator for human reviewer replies.
 * Blocks:
 *   1. Forbidden action-completion phrases (e.g. "your refund has been processed")
 *   2. Credential/OTP/password requests
 *   3. Invented policy IDs not present in shared/config/kb.json
 * Never auto-rewrites a human message — returns { ok: false, reason, violations }
 * so the route responds with 422 without saving or notifying.
 */
export function validateHumanReply(text, config) {
  const clean = String(text || "").trim();
  if (!clean) {
    return { ok: false, violations: ["empty_reply"], reason: "Reply text cannot be empty." };
  }

  const lower = clean.toLowerCase();
  const violations = [];
  const forbiddenPhrases = config?.enums?.forbiddenReplyPhrases || [];
  const forbiddenRequestTerms = config?.enums?.forbiddenRequestTerms || [];
  const validKbIds = new Set(config?.kbIds || []);

  for (const phrase of forbiddenPhrases) {
    if (lower.includes(phrase.toLowerCase())) {
      violations.push(`forbidden_phrase:${phrase}`);
    }
  }

  // Allow safe disclaimers such as "never share your password or OTP"
  const scrubbed = clean.replace(
    /\b(?:never|do not|don't|please do not|please never)\s+(?:send|share|provide|give|enter|type|reply with|tell me|paste|submit)\b[^.!?]*/gi,
    ""
  );
  if (REQUEST_VERB_PATTERN.test(scrubbed)) {
    for (const term of forbiddenRequestTerms) {
      if (scrubbed.toLowerCase().includes(term.toLowerCase())) {
        violations.push(`forbidden_credential_request:${term}`);
      }
    }
  }

  // Check for invented KB policy IDs (skip known ticket/ref prefixes like TXN, STU, ERR, INC, TKT, SCH, BILL... validate only unknown XX-00 style)
  const ignorePrefixes = new Set(["TXN", "STU", "ERR", "INC", "TKT", "USR", "CMP", "ORD", "INV"]);
  for (const m of clean.matchAll(POLICY_ID_RX)) {
    const id = m[1];
    const prefix = id.split("-")[0];
    if (ignorePrefixes.has(prefix)) continue;
    if (!validKbIds.has(id)) {
      violations.push(`invented_policy_id:${id}`);
    }
  }

  if (violations.length > 0) {
    return {
      ok: false,
      violations,
      reason: `Reply blocked by safety guardrail (${violations.join(", ")}). Rephrase without claiming unapproved actions, requesting credentials, or inventing policy IDs.`,
    };
  }

  return { ok: true, violations: [], reason: null };
}
