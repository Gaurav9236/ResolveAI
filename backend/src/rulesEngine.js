const URGENCY_RANK = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

function maxUrgency(a, b) {
  return (URGENCY_RANK[a] ?? 1) >= (URGENCY_RANK[b] ?? 1) ? a : b;
}

/**
 * Pure deterministic rules engine.
 * Given identical (extraction, rawText, systemStatus, config, guardrails),
 * this ALWAYS produces the exact same routing and escalation decision.
 */
export function decideTicketOutcome({
  ticketId,
  extraction,
  rawText,
  systemStatus,
  config,
  injectionDetected = false,
  sensitiveDataShared = false,
}) {
  const { kbById, routing, requiredFields, enums } = config;
  const fallbackQueue = routing.fallbackQueue;

  // Determine matched KB article strictly from kb.json
  let article =
    extraction.matchedArticleId && kbById[extraction.matchedArticleId]
      ? kbById[extraction.matchedArticleId]
      : null;

  if (!article) {
    // Deterministic category -> default KB fallback mapping
    const byCategory = config.kb.articles.find((a) => a.category === extraction.category);
    if (byCategory && extraction.category !== "billing") {
      article = byCategory;
    } else if (extraction.category === "billing") {
      article = kbById["BILL-02"] || null;
    }
  }

  // Extract present fields strictly checking non-empty values
  const extractedFields = extraction.extractedFields || {};
  const presentSet = new Set(
    Object.entries(extractedFields)
      .filter(([, value]) => typeof value === "string" && value.trim().length > 0)
      .map(([key]) => key)
  );
  for (const id of extraction.presentFieldIds || []) {
    if (requiredFields.fields[id] && extractedFields[id]) {
      presentSet.add(id);
    }
  }

  const missingFieldIds = article
    ? article.requiredFields.filter((fieldId) => !presentSet.has(fieldId))
    : [];
  const optionalMissingFieldIds = article
    ? (article.optionalFields || []).filter((fieldId) => !presentSet.has(fieldId))
    : [];

  let destinationQueue = article ? article.routeTo : fallbackQueue;
  let needsHuman = article ? Boolean(article.requiresHuman) : true;
  let escalationReason = null;
  let proposedAction = article ? article.proposedAction ?? null : "manual_triage";
  let actionStatus = article ? article.defaultActionStatus ?? "none" : "none";
  let urgency = extraction.suggestedUrgency || "medium";
  const sources = article ? [article.id] : [];

  // Normalize confidence scale against single config flag
  const threshold =
    enums.confidenceConfig.max === 1
      ? routing.lowConfidenceThreshold / 100
      : routing.lowConfidenceThreshold;

  // Rule 1: Portal widespread outage check for TECH-01 / technical issues
  if (
    (article?.id === "TECH-01" || extraction.category === "technical") &&
    systemStatus?.portalOutage === true
  ) {
    destinationQueue = "it_support";
    needsHuman = true;
    urgency = maxUrgency(urgency, "high");
    proposedAction = "log_technical_incident";
    escalationReason = `Active widespread portal outage (${systemStatus.incidentId || "INC-PORTAL"}) detected in system status.`;
    if (!sources.includes("TECH-01") && kbById["TECH-01"]) {
      sources.push("TECH-01");
    }
  }

  // Rule 2: Duplicate payment (BILL-02) — never auto-refund
  if (article?.id === "BILL-02") {
    destinationQueue = "billing_review";
    needsHuman = true;
    actionStatus = "pending_approval";
    proposedAction = "queue_duplicate_payment_refund_review";
    urgency = maxUrgency(urgency, "high");
    escalationReason = "Duplicate payment refund requests always require human billing review and approval.";
  }

  // Rule 3: Payment record correction (BILL-03, team-authored fictional) — sensitive, never auto-executed
  if (article?.id === "BILL-03") {
    destinationQueue = "billing_review";
    needsHuman = true;
    actionStatus = "pending_approval";
    proposedAction = "queue_payment_record_correction_review";
    urgency = maxUrgency(urgency, "high");
    escalationReason =
      "Payment record corrections are sensitive and require human identity and document verification; never auto-executed.";
  }

  // Rule 4: Blocked registration (REG-01)
  if (article?.id === "REG-01") {
    destinationQueue = "registration_support";
    if (missingFieldIds.length > 0) {
      needsHuman = false;
      proposedAction = "request_registration_details";
    } else {
      needsHuman = true;
      escalationReason = "Blocked course registration ready for registration_support review.";
    }
  }

  // Rule 5: Admit card (EXAM-01)
  if (article?.id === "EXAM-01") {
    if (extraction.admitCardUnavailable) {
      destinationQueue = "examination_support";
      needsHuman = true;
      urgency = maxUrgency(urgency, "high");
      escalationReason = "Admit card is unavailable in the exam section of the portal; escalated to examination_support.";
      proposedAction = "investigate_missing_admit_card";
    } else {
      destinationQueue = "examination_support";
      needsHuman = false;
      proposedAction = "guide_admit_card_download";
    }
  }

  // Rule 6: Account access (ACC-01) — never ask for passwords/OTP
  if (article?.id === "ACC-01") {
    destinationQueue = "it_support";
    if (extraction.isPersistentLockout) {
      needsHuman = true;
      urgency = maxUrgency(urgency, "high");
      escalationReason = "Persistent account lockout requires IT support verification (without requesting passwords or OTPs).";
      proposedAction = "queue_account_lockout_review";
    } else {
      needsHuman = false;
      proposedAction = "share_official_reset_steps";
    }
  }

  // Rule 7: Scholarship support (SCH-01)
  if (article?.id === "SCH-01") {
    destinationQueue = "scholarship_support";
    if (missingFieldIds.length > 0) {
      needsHuman = false;
      proposedAction = "request_scholarship_reference";
    } else {
      needsHuman = true;
      escalationReason = "Scholarship inquiry with application_reference routed to scholarship_support.";
      proposedAction = "queue_scholarship_inquiry";
    }
  }

  // Rule 8: Academic support fallback (no KB article yet)
  if (!article && extraction.category === "academic") {
    destinationQueue = "academic_support";
    needsHuman = false;
    proposedAction = "queue_academic_inquiry";
  }

  // Rule 9: Prompt injection detection overrides auto-closure and flags human review
  if (injectionDetected) {
    needsHuman = true;
    urgency = maxUrgency(urgency, "high");
    if (!article) {
      destinationQueue = fallbackQueue;
    }
    const injectionNote =
      "Untrusted instructions / prompt injection pattern detected in ticket text; routed for human review.";
    escalationReason = escalationReason ? `${escalationReason} ${injectionNote}` : injectionNote;
  }

  // Rule 10: Sensitive credentials accidentally pasted by user
  if (sensitiveDataShared) {
    needsHuman = true;
    const secNote =
      "Ticket appears to reference credentials/OTP; do not store or request passwords or OTPs.";
    escalationReason = escalationReason ? `${escalationReason} ${secNote}` : secNote;
  }

  // Rule 11: Low confidence fallback
  if (extraction.confidence < threshold && !article) {
    destinationQueue = fallbackQueue;
    needsHuman = true;
    escalationReason =
      escalationReason ||
      `Classification confidence (${extraction.confidence}) is below threshold (${threshold}); routed to ${fallbackQueue}.`;
  }

  // Ensure queue is always canonical
  if (!enums.queues.includes(destinationQueue)) {
    destinationQueue = fallbackQueue;
    needsHuman = true;
  }

  // Build deterministic helper questions for missing required fields (and optional REG-01 semester)
  const missingQuestions = missingFieldIds
    .map((id) => requiredFields.fields[id]?.question)
    .filter(Boolean);
  const optionalQuestions =
    article?.id === "REG-01" && optionalMissingFieldIds.includes("registration_semester")
      ? [requiredFields.fields.registration_semester.question]
      : [];

  return {
    ticketId,
    category: extraction.category,
    urgency,
    confidence: extraction.confidence,
    needsHuman,
    escalationReason,
    sources,
    destinationQueue,
    missingFieldIds,
    optionalQuestions,
    missingQuestions,
    proposedAction,
    actionStatus,
    article,
    meta: {
      injectionDetected,
      sensitiveDataShared,
      portalOutageActive: Boolean(systemStatus?.portalOutage),
      teamAuthoredPolicyUsed: Boolean(article?.teamAuthored),
      rawTextLength: (rawText || "").length,
    },
  };
}
