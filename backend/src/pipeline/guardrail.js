import { buildTemplateReply } from "./replyGenerator.js";

const REQUEST_VERB_PATTERN =
  /\b(send|share|provide|give|enter|type|reply with|tell me|paste|submit)\b/i;

export function filterValidSources(sourceIds, config) {
  const valid = new Set(config.kbIds);
  return [...new Set((sourceIds || []).filter((id) => valid.has(id)))];
}

/**
 * Post-processing guardrail scanning every suggestedReply.
 * Blocks forbidden action-completion claims and credential requests;
 * replaces any offending draft with the safe deterministic template.
 */
export function runGuardrail(draftReply, decision, config) {
  const forbiddenPhrases = config.enums.forbiddenReplyPhrases || [];
  const forbiddenRequestTerms = config.enums.forbiddenRequestTerms || [];

  const text = String(draftReply || "").trim();
  const lower = text.toLowerCase();
  const violations = [];

  for (const phrase of forbiddenPhrases) {
    if (lower.includes(phrase.toLowerCase())) {
      violations.push(`forbidden_phrase:${phrase}`);
    }
  }

  // Ignore safe security disclaimers like "never share your password or OTP"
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
    return {
      suggestedReply: buildTemplateReply(decision, config),
      triggered: true,
      violations,
    };
  }

  // Ensure missing required questions are always included
  let finalReply = text;
  const extras = [];
  for (const q of decision.missingQuestions || []) {
    if (!lower.includes(q.toLowerCase().slice(0, 20))) {
      extras.push(q);
    }
  }
  for (const q of decision.optionalQuestions || []) {
    if (!lower.includes("semester")) {
      extras.push(q);
    }
  }
  if (extras.length > 0) {
    finalReply = `${finalReply} ${extras.join(" ")}`;
  }

  return {
    suggestedReply: finalReply,
    triggered: false,
    violations: [],
  };
}
