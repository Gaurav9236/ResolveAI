import { buildReplyBrief, composeReply } from "./replyBrief.js";

const REQUEST_VERB_PATTERN =
  /\b(send|share|provide|give|enter|type|reply with|tell me|paste|submit)\b/i;

// Negation patterns immediately preceding a forbidden phrase (EN / Hinglish / Hindi)
const NEGATION_BEFORE_RX =
  /(?:\b(?:no|not|never|none|nothing|neither|without|hasn't|haven't|didn't|won't|nahi|nhi|nahin|mat|bina)\b|नहीं|न)\s+(?:\w+\s+){0,3}$/i;

export function filterValidSources(sourceIds, config) {
  const valid = new Set(config.kbIds);
  return [...new Set((sourceIds || []).filter((id) => valid.has(id)))];
}

/**
 * Checks whether a phrase occurs in an AFFIRMATIVE (non-negated) context.
 * Truthful statements like "No refund has been issued yet" or "I have not changed anything"
 * pass, while "Your refund has been processed" is still blocked in EN, Hinglish, and Hindi.
 */
export function findAffirmativeForbiddenMatches(text, forbiddenPhrases = []) {
  const lower = String(text || "").toLowerCase();
  const hits = [];

  for (const phrase of forbiddenPhrases) {
    const target = String(phrase || "").toLowerCase();
    if (!target) continue;

    let searchFrom = 0;
    while (searchFrom < lower.length) {
      const idx = lower.indexOf(target, searchFrom);
      if (idx === -1) break;

      const before = lower.slice(Math.max(0, idx - 48), idx);
      const after = lower.slice(idx + target.length, idx + target.length + 20);
      // Negation right before ("no refund has been issued", "refund nahi hua")
      // OR Hindi/Hinglish trailing negation ("refund ho gaya nahi" / "refund processed nahi")
      const isNegated =
        NEGATION_BEFORE_RX.test(before) ||
        /^\s*(?:nahi|nhi|nahin|yet\s+not|नहीं)\b/i.test(after);

      if (!isNegated) {
        hits.push(phrase);
        break;
      }
      searchFrom = idx + target.length;
    }
  }

  return hits;
}

/**
 * Post-processing guardrail scanning every suggestedReply.
 * Negation-aware so truthful status lines pass while false completion claims
 * and credential requests are blocked and replaced with composeReply(brief).
 */
export function runGuardrail(draftReply, decision, config, briefOpts = {}) {
  const forbiddenPhrases = config.enums.forbiddenReplyPhrases || [];
  const forbiddenRequestTerms = config.enums.forbiddenRequestTerms || [];

  const text = String(draftReply || "").trim();
  const lower = text.toLowerCase();
  const violations = [];

  const affirmativeHits = findAffirmativeForbiddenMatches(text, forbiddenPhrases);
  for (const phrase of affirmativeHits) {
    violations.push(`forbidden_phrase:${phrase}`);
  }

  // Allow safe disclaimers like "never share your password or OTP"
  const scrubbedForRequestCheck = text.replace(
    /\b(?:never|do not|don't|please do not|please never)\s+(?:send|share|provide|give|enter|type|reply with|tell me|paste|submit)\b[^.!?]*/gi,
    ""
  );
  if (REQUEST_VERB_PATTERN.test(scrubbedForRequestCheck)) {
    for (const term of forbiddenRequestTerms) {
      if (scrubbedForRequestCheck.toLowerCase().includes(term.toLowerCase())) {
        violations.push(`forbidden_credential_request:${term}`);
      }
    }
  }

  if (!text || violations.length > 0) {
    const brief = buildReplyBrief(decision, config, briefOpts);
    return {
      suggestedReply: composeReply(brief),
      triggered: true,
      violations,
    };
  }

  // Ensure every required missing field is mentioned in the reply
  let finalReply = text;
  const missingPrompts = [];
  const rf = config?.requiredFields?.fields || {};
  for (const fieldId of decision.missingFieldIds || []) {
    const meta = rf[fieldId];
    const label = (meta?.label || fieldId.replaceAll("_", " ")).toLowerCase();
    const idReadable = fieldId.replaceAll("_", " ").toLowerCase();
    if (!lower.includes(label) && !lower.includes(idReadable)) {
      missingPrompts.push(
        `• ${meta?.label || fieldId}${meta?.example ? ` (for example, ${meta.example})` : ""}`
      );
    }
  }
  if (missingPrompts.length > 0) {
    finalReply = `${finalReply}\n\nPlease reply with:\n${missingPrompts.join("\n")}`;
  }

  return {
    suggestedReply: finalReply,
    triggered: false,
    violations: [],
  };
}
