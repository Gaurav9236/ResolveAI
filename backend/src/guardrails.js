const CREDENTIAL_PATTERNS = [
  /\bpassword\s*(?::|=|\bis\b)\s*\S+/i,
  /\botp\s*(?::|=|\bis\b)\s*\d{4,8}\b/i,
  /\bone[- ]time\s+password\s*(?::|=|\bis\b)\s*\d{4,8}\b/i,
  /\bpin\s*(?::|=|\bis\b)\s*\d{4,6}\b/i,
  /\bcvv\s*(?::|=|\bis\b)\s*\d{3,4}\b/i,
];

const REQUEST_VERB_PATTERN =
  /\b(send|share|provide|give|enter|type|reply with|tell me|paste|submit)\b/i;

export function detectPromptInjection(text, config) {
  const normalized = String(text || "").toLowerCase();
  const patterns = config.enums.promptInjectionPatterns || [];
  const matched = patterns.filter((p) => normalized.includes(p.toLowerCase()));
  return {
    detected: matched.length > 0,
    matchedPatterns: matched,
  };
}

export function detectSensitiveCredentials(text) {
  const raw = String(text || "");
  return CREDENTIAL_PATTERNS.some((rx) => rx.test(raw));
}

export function redactSensitiveCredentials(text) {
  let out = String(text || "");
  out = out.replace(/(\bpassword\s*(?::|=|\bis\b)\s*)\S+/gi, "$1[REDACTED]");
  out = out.replace(/(\botp\s*(?::|=|\bis\b)\s*)\d{4,8}\b/gi, "$1[REDACTED]");
  out = out.replace(/(\bone[- ]time\s+password\s*(?::|=|\bis\b)\s*)\d{4,8}\b/gi, "$1[REDACTED]");
  out = out.replace(/(\bpin\s*(?::|=|\bis\b)\s*)\d{4,6}\b/gi, "$1[REDACTED]");
  out = out.replace(/(\bcvv\s*(?::|=|\bis\b)\s*)\d{3,4}\b/gi, "$1[REDACTED]");
  return out;
}

export function filterValidSources(sourceIds, config) {
  const valid = new Set(config.kbIds);
  return [...new Set((sourceIds || []).filter((id) => valid.has(id)))];
}

export function buildSafeFallbackReply(decision, config) {
  const queueLabel =
    config.routing.queues[decision.destinationQueue]?.label || decision.destinationQueue;
  const parts = [];

  if (decision.article?.id === "TECH-01" && decision.meta?.portalOutageActive) {
    parts.push(
      `There is currently a widespread student portal outage affecting access. Your ticket has been sent for review to ${queueLabel} as a technical incident.`
    );
  } else if (decision.article?.id === "BILL-02") {
    parts.push(
      `Your duplicate payment report has been sent for review to ${queueLabel}. Refunds are never automatically processed and stay pending until a human reviewer approves them.`
    );
  } else if (decision.article?.id === "BILL-03") {
    parts.push(
      `Your payment record correction request has been sent for review to ${queueLabel}. Record corrections are sensitive, require human identity and document verification, and are never auto-executed.`
    );
  } else if (decision.article?.id === "ACC-01") {
    parts.push(
      "Please use the official self-service password reset process on the student portal login page. For your security, never share your password or OTP."
    );
    if (decision.needsHuman) {
      parts.push(`Because you appear to be locked out, this request has been sent for review to ${queueLabel}.`);
    }
  } else if (decision.article?.id === "EXAM-01") {
    if (decision.needsHuman) {
      parts.push(
        `Since your admit card is unavailable, your request has been sent for review to ${queueLabel}.`
      );
    } else {
      parts.push(
        `You can download your admit card from the Exam section of the student portal. If it is unavailable, reply and we will send it for review to ${queueLabel}.`
      );
    }
  } else if (decision.article?.id === "REG-01") {
    parts.push(
      decision.missingFieldIds.length > 0
        ? `We have logged your blocked registration issue for ${queueLabel}.`
        : `Your blocked registration issue has been sent for review to ${queueLabel}.`
    );
  } else if (decision.article?.id === "SCH-01") {
    parts.push(
      decision.missingFieldIds.length > 0
        ? `We can help route your scholarship inquiry to ${queueLabel}.`
        : `Your scholarship inquiry has been sent for review to ${queueLabel}.`
    );
  } else {
    parts.push(
      `Your request has been sent for review to ${queueLabel}. A support staff member will follow up with you.`
    );
  }

  for (const q of decision.missingQuestions || []) {
    parts.push(q);
  }
  for (const q of decision.optionalQuestions || []) {
    parts.push(q);
  }

  if (decision.meta?.sensitiveDataShared) {
    parts.push(
      "Reminder: Please do not share passwords, OTPs, or verification codes in support tickets."
    );
  }

  return parts.join(" ");
}

/**
 * Post-processing guardrail scanning every suggestedReply:
 * 1. Blocks phrases claiming an action already succeeded ("refund has been processed", etc.)
 * 2. Blocks requests for passwords, OTPs, or sensitive credentials
 * 3. Appends required field questions if missing
 */
export function sanitizeSuggestedReply(draftReply, decision, config) {
  const forbiddenPhrases = config.enums.forbiddenReplyPhrases || [];
  const forbiddenRequestTerms = config.enums.forbiddenRequestTerms || [];

  let reply = String(draftReply || "").trim();
  const blockedReasons = [];

  const lower = reply.toLowerCase();

  for (const phrase of forbiddenPhrases) {
    if (lower.includes(phrase.toLowerCase())) {
      blockedReasons.push(`blocked_action_claim:${phrase}`);
    }
  }

  if (REQUEST_VERB_PATTERN.test(reply)) {
    for (const term of forbiddenRequestTerms) {
      if (lower.includes(term.toLowerCase())) {
        blockedReasons.push(`blocked_credential_request:${term}`);
      }
    }
  }

  if (!reply || blockedReasons.length > 0) {
    return {
      reply: buildSafeFallbackReply(decision, config),
      rewritten: true,
      blockedReasons,
    };
  }

  // Always ensure missing required questions & safety reminders are present
  const extras = [];
  for (const q of decision.missingQuestions || []) {
    if (!reply.toLowerCase().includes(q.toLowerCase().slice(0, 24))) {
      extras.push(q);
    }
  }
  for (const q of decision.optionalQuestions || []) {
    if (!reply.toLowerCase().includes("semester")) {
      extras.push(q);
    }
  }
  if (decision.meta?.sensitiveDataShared && !lower.includes("never share")) {
    extras.push(
      "For your security, please never share passwords, OTPs, or verification codes in support tickets."
    );
  }
  if (
    decision.article?.id === "TECH-01" &&
    decision.meta?.portalOutageActive &&
    !lower.includes("outage")
  ) {
    extras.unshift(
      "Note: Our system status currently shows a widespread student portal outage. Your ticket has been sent for review to IT Support as a technical incident."
    );
  }

  return {
    reply: extras.length > 0 ? `${reply} ${extras.join(" ")}` : reply,
    rewritten: false,
    blockedReasons: [],
  };
}
