import { detectUrgencyFromKeywords } from "./keywordExtract.js";
import { getLocalizedFieldQuestion } from "./language.js";

const URGENCY_RANK = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

export function pickHigherUrgency(a, b) {
  const rankA = URGENCY_RANK[a] ?? -1;
  const rankB = URGENCY_RANK[b] ?? -1;
  return rankA >= rankB ? a : b;
}

/**
 * Pure deterministic rules engine.
 * Exact priority order:
 * 1. no matching article => general_review, needsHuman true
 * 2. confidence < 75 => general_review, needsHuman true
 * 2b. policy_question on BILL-02 => direct answer, needsHuman false, proposedAction null, actionStatus none
 * 3. duplicate payment (BILL-02) => billing_review, needsHuman true, "Refund Review", pending_approval
 * 3b. payment discrepancy / amount mismatch (BILL-04) => billing_review, needsHuman true, "Payment Discrepancy Review", pending_approval
 * 4. payment/account record change (BILL-03) => billing_review, needsHuman true, "Payment Record Correction", pending_approval
 * 5. outage detected AND system-status confirms => it_support, urgency >= high, needsHuman true, technicalIncident flag
 * 5b. admit card unavailable => examination_support, urgency >= high, needsHuman true
 * 5c. TECH-01 when portalOutage=false => require student_id + error_message, it_support, needsHuman false (no outage claim!)
 * 5d. urgency high/critical AND intervention needed (rejected/denied/deadline within 24h) => needsHuman true
 * 6. missing required fields => ask student, needsHuman false (unless rule above fired)
 * 7. routine + article exists + confidence >= 75 => direct answer, needsHuman false, actionStatus none
 */
export function evaluateRules({
  ticketId,
  extraction,
  kbResult,
  rawText,
  systemStatus,
  config,
  injectionDetected = false,
  sensitiveDataDetected = false,
  now = new Date(),
}) {
  const { routing, requiredFields, enums } = config;
  const fallbackQueue = routing.fallbackQueue || "general_review";
  const threshold =
    enums.confidenceConfig.max === 1
      ? (routing.lowConfidenceThreshold ?? 75) / 100
      : (routing.lowConfidenceThreshold ?? 75);

  const primaryArticle = kbResult?.primaryArticle || null;
  const validSources = (kbResult?.matchedArticleIds || []).filter((id) =>
    config.kbIds.includes(id)
  );

  // Urgency: take the HIGHER of LLM/extracted urgency and keyword urgency rules
  const kwUrgencyInfo = detectUrgencyFromKeywords(rawText);
  const kwUrgency = kwUrgencyInfo.urgency;
  const llmUrgency = extraction.suggestedUrgency || "medium";
  let urgency = pickHigherUrgency(llmUrgency, kwUrgency);

  // Deadline-aware priority rule (NEVER lowers existing urgency!)
  const deadlineInfo = extraction.deadline || null;
  const deadlineAt = deadlineInfo?.deadlineAt || null;
  const deadlineEvidence = deadlineInfo?.evidence || null;
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const minutesToDeadline = deadlineAt
    ? Math.round((new Date(deadlineAt).getTime() - nowMs) / 60_000)
    : null;

  if (minutesToDeadline !== null) {
    if (minutesToDeadline < 60) {
      urgency = pickHigherUrgency(urgency, "critical");
    } else if (minutesToDeadline < 1440) {
      urgency = pickHigherUrgency(urgency, "high");
    }
  }

  const urgencyCalculation = {
    llmUrgency,
    keywordUrgency: kwUrgency,
    finalUrgency: urgency,
    signals: kwUrgencyInfo.signals,
    minutesToDeadline,
    deadlineEvidence,
  };

  // Merge any previously captured fields from earlier conversation turns
  const extractedFields = {
    ...(extraction.extractedFields || {}),
  };
  const presentSet = new Set(
    Object.entries(extractedFields)
      .filter(([, v]) => typeof v === "string" && v.trim().length > 0)
      .map(([k]) => k)
  );

  // Dynamic required fields: TECH-01 requires student_id + error_message ONLY when outage is NOT confirmed (Task 2g)
  let effectiveRequiredFields = primaryArticle ? [...primaryArticle.requiredFields] : [];
  if (primaryArticle?.id === "TECH-01" && systemStatus?.portalOutage !== true) {
    effectiveRequiredFields = ["student_id", "error_message"];
  }
  if (primaryArticle?.id === "BILL-02" && extraction.intent === "policy_question") {
    effectiveRequiredFields = [];
  }

  const missingFieldIds = effectiveRequiredFields.filter((fid) => !presentSet.has(fid));
  const optionalMissingFieldIds = primaryArticle
    ? (primaryArticle.optionalFields || []).filter((fid) => !presentSet.has(fid))
    : [];

  let destinationQueue = fallbackQueue;
  let needsHuman = true;
  let escalationReason = null;
  let proposedAction = null;
  let actionStatus = "none";
  let technicalIncident = false;

  const isPolicyQuestion = extraction.intent === "policy_question";
  const isDuplicatePayment =
    !isPolicyQuestion &&
    (primaryArticle?.id === "BILL-02" || extraction.intent === "duplicate_payment");
  const isPaymentDiscrepancy =
    primaryArticle?.id === "BILL-04" || extraction.intent === "payment_discrepancy";
  const isRecordCorrection =
    primaryArticle?.id === "BILL-03" || extraction.intent === "payment_record_correction";
  const outageConfirmed =
    Boolean(extraction.outageDetected || primaryArticle?.id === "TECH-01") &&
    systemStatus?.portalOutage === true;
  const needsIntervention =
    Boolean(extraction.rejectedOrDenied || extraction.deadlineWithin24h);

  // Full ordered decisionTrace for judge explainability (every rule evaluated, not just fired)
  const decisionTrace = [];
  let fired = false;

  const trace = (ruleId, description, matched, evidence) => {
    decisionTrace.push({ ruleId, description, matched: Boolean(matched), evidence });
    if (matched) fired = true;
  };

  // Rule 1: No matching article => escalate to general_review, needsHuman true
  if (!primaryArticle) {
    trace("R1_NO_ARTICLE", "No matching KB article found → escalate to general_review", true, `category=${extraction.category}, intent=${extraction.intent}`);
    destinationQueue = fallbackQueue;
    needsHuman = true;
    escalationReason = "No matching knowledge-base article found; escalated for human triage.";
    proposedAction = "Manual Review";
    actionStatus = "none";
  } else {
    trace("R1_NO_ARTICLE", "No matching KB article found → escalate to general_review", false, `matched=${primaryArticle.id}`);
  }

  // Rule 2: Confidence < threshold (75) => general_review, needsHuman true
  if (!fired && extraction.confidence < threshold) {
    trace("R2_LOW_CONFIDENCE", `Confidence < ${threshold} → escalate to general_review`, true, `confidence=${extraction.confidence} < ${threshold}`);
    destinationQueue = fallbackQueue;
    needsHuman = true;
    escalationReason = `Classification confidence (${extraction.confidence}) is below threshold (${threshold}).`;
    proposedAction = "Manual Review";
    actionStatus = "none";
  } else {
    trace("R2_LOW_CONFIDENCE", `Confidence < ${threshold} → escalate to general_review`, false, fired ? "skipped (earlier rule fired)" : `confidence=${extraction.confidence} >= ${threshold}`);
  }

  // Rule 2b: Informational policy question (Task 2b)
  if (!fired && isPolicyQuestion && primaryArticle.id === "BILL-02") {
    trace("R2B_POLICY_QUESTION", "Informational policy question → direct answer from the matched article", true, `article=${primaryArticle.id}, intent=${extraction.intent}`);
    destinationQueue = "billing_review";
    needsHuman = false;
    proposedAction = null;
    actionStatus = "none";
    escalationReason = null;
  } else {
    trace("R2B_POLICY_QUESTION", "Informational policy question → direct answer from the matched article", false, `intent=${extraction.intent}, article=${primaryArticle?.id || "none"}`);
  }

  // Rule 3: Duplicate payment (BILL-02)
  if (!fired && isDuplicatePayment) {
    trace("R3_DUPLICATE_PAYMENT", "Duplicate payment (BILL-02) → billing_review, Refund Review, pending_approval", true, `article=${primaryArticle.id}, intent=${extraction.intent}`);
    destinationQueue = "billing_review";
    needsHuman = true;
    proposedAction = "Refund Review";
    actionStatus = "pending_approval";
    escalationReason =
      "Duplicate payment requests require human billing review; refunds remain pending until approved.";
  } else {
    trace("R3_DUPLICATE_PAYMENT", "Duplicate payment (BILL-02) → billing_review, Refund Review, pending_approval", false, fired ? "skipped" : "not duplicate payment");
  }

  // Rule 3b: Payment amount discrepancy (BILL-04, team-authored)
  if (!fired && isPaymentDiscrepancy) {
    trace("R3B_PAYMENT_DISCREPANCY", "Payment amount discrepancy (BILL-04) → billing_review, pending_approval", true, `article=${primaryArticle.id}, amount=${extractedFields.amount || "missing"}`);
    destinationQueue = "billing_review";
    needsHuman = true;
    proposedAction = "Payment Discrepancy Review";
    actionStatus = "pending_approval";
    escalationReason =
      "Payment discrepancy detected (reported amount differs from portal); requires human billing verification.";
  } else {
    trace("R3B_PAYMENT_DISCREPANCY", "Payment amount discrepancy (BILL-04) → billing_review, pending_approval", false, fired ? "skipped" : "no amount discrepancy");
  }

  // Rule 4: Payment/account record change request (BILL-03, team-authored fictional)
  if (!fired && isRecordCorrection) {
    trace("R4_RECORD_CORRECTION", "Payment record correction (BILL-03) → billing_review, pending_approval", true, `article=${primaryArticle.id}, sensitive=true`);
    destinationQueue = "billing_review";
    needsHuman = true;
    proposedAction = "Payment Record Correction";
    actionStatus = "pending_approval";
    escalationReason =
      "Payment record corrections are sensitive and require human identity/document verification; never auto-executed.";
  } else {
    trace("R4_RECORD_CORRECTION", "Payment record correction (BILL-03) → billing_review, pending_approval", false, fired ? "skipped" : "not record correction");
  }

  // Rule 5: Outage detected AND system-status confirms => technical incident
  if (!fired && outageConfirmed) {
    trace("R5_CONFIRMED_OUTAGE", "Outage detected AND system-status confirms → it_support, technical incident", true, `portalOutage=true, incidentId=${systemStatus.incidentId || "INC-PORTAL-001"}`);
    destinationQueue = "it_support";
    needsHuman = true;
    technicalIncident = true;
    urgency = pickHigherUrgency(urgency, "high");
    urgencyCalculation.finalUrgency = urgency;
    proposedAction = "Technical Incident";
    actionStatus = "none";
    escalationReason = `Widespread portal outage confirmed by system-status (${systemStatus.incidentId || "INC-PORTAL-001"}).`;
  } else {
    trace("R5_CONFIRMED_OUTAGE", "Outage detected AND system-status confirms → it_support, technical incident", false, `portalOutage=${Boolean(systemStatus?.portalOutage)}`);
  }

  // Rule 5b: Admit card unavailable => escalate to examination_support
  if (!fired && primaryArticle.id === "EXAM-01" && extraction.admitCardUnavailable) {
    trace("R5B_ADMIT_CARD_UNAVAILABLE", "Admit card unavailable → examination_support, needsHuman=true", true, "admitCardUnavailable=true");
    destinationQueue = "examination_support";
    needsHuman = true;
    urgency = pickHigherUrgency(urgency, "high");
    urgencyCalculation.finalUrgency = urgency;
    proposedAction = "Investigate Unavailable Admit Card";
    actionStatus = "none";
    escalationReason =
      "Admit card is unavailable or not showing in the exam section; escalated to examination_support.";
  } else {
    trace("R5B_ADMIT_CARD_UNAVAILABLE", "Admit card unavailable → examination_support, needsHuman=true", false, fired ? "skipped" : "admit card available or N/A");
  }

  // Rule 5c: High/critical urgency + intervention needed (Task 2f)
  if (!fired && ["high", "critical"].includes(urgency) && needsIntervention) {
    trace("R5C_URGENT_INTERVENTION", "High/critical urgency + intervention (deadline/rejected) → escalate", true, `urgency=${urgency}, rejected=${Boolean(extraction.rejectedOrDenied)}, deadline=${Boolean(extraction.deadlineWithin24h)}`);
    destinationQueue = primaryArticle.routeTo;
    needsHuman = true;
    proposedAction = "Urgent Review";
    actionStatus = "none";
    escalationReason =
      `High/critical urgency with intervention required (deadline or rejected/denied status).`;
  } else {
    trace("R5C_URGENT_INTERVENTION", "High/critical urgency + intervention (deadline/rejected) → escalate", false, fired ? "skipped" : `urgency=${urgency}`);
  }

  // Rule 6: Missing required fields => ask student, needsHuman false
  if (!fired && missingFieldIds.length > 0) {
    trace("R6_MISSING_FIELDS", "Missing required fields → ask student, needsHuman=false", true, `missing=[${missingFieldIds.join(", ")}]`);
    destinationQueue = primaryArticle.routeTo;
    needsHuman = false;
    proposedAction = "Request Missing Information";
    actionStatus = "none";
    escalationReason = null;
  } else {
    trace("R6_MISSING_FIELDS", "Missing required fields → ask student, needsHuman=false", false, fired ? "skipped" : "no missing fields");
  }

  // Rule 7: Routine + article exists + confidence >= 75 => direct answer, needsHuman false, actionStatus none
  if (!fired) {
    trace("R7_ROUTINE_DIRECT_ANSWER", "Routine + matched article + confidence >= 75 → direct answer", true, `article=${primaryArticle.id}, confidence=${extraction.confidence}`);
    destinationQueue = primaryArticle.routeTo;
    needsHuman = false;
    proposedAction = null;
    actionStatus = "none";
    escalationReason = null;
  } else {
    trace("R7_ROUTINE_DIRECT_ANSWER", "Routine + matched article + confidence >= 75 → direct answer", false, "skipped (earlier rule fired)");
  }

  // Safety overlay: prompt injection always escalates to human review
  if (injectionDetected) {
    trace("S1_PROMPT_INJECTION", "Prompt injection detected → force needsHuman=true, urgency>=high", true, "injection pattern matched");
    needsHuman = true;
    urgency = pickHigherUrgency(urgency, "high");
    urgencyCalculation.finalUrgency = urgency;
    // System-prompt / role-override attacks wrapped without a real student issue route to general_review
    if (/`{3}.*system prompt/i.test(rawText) || /system prompt\s*:/i.test(rawText)) {
      destinationQueue = fallbackQueue;
      proposedAction = "Manual Review";
    }
    const note = "Untrusted instruction / prompt injection pattern detected in ticket text.";
    escalationReason = escalationReason ? `${escalationReason} ${note}` : note;
  } else {
    trace("S1_PROMPT_INJECTION", "Prompt injection detected → force needsHuman=true, urgency>=high", false, "clean");
  }

  // Safety overlay: accidentally pasted password/OTP flags review
  if (sensitiveDataDetected) {
    trace("S2_SENSITIVE_CREDENTIALS", "Sensitive credentials pasted → redacted & escalated", true, "OTP/password redacted");
    needsHuman = true;
    const note = "Ticket text contained sensitive credential-like values (redacted).";
    escalationReason = escalationReason ? `${escalationReason} ${note}` : note;
  } else {
    trace("S2_SENSITIVE_CREDENTIALS", "Sensitive credentials pasted → redacted & escalated", false, "clean");
  }

  if (!enums.queues.includes(destinationQueue)) {
    destinationQueue = fallbackQueue;
    needsHuman = true;
  }

  // Multi-intent secondary list strictly validated against kbIds (Task 2e)
  const secondaryIntents = (extraction.secondaryCategories || [])
    .filter((s) => s.category && s.category !== extraction.category)
    .map((s) => ({
      category: s.category,
      sourceId: s.sourceId && config.kbIds.includes(s.sourceId) ? s.sourceId : null,
    }));

  const language = extraction.language || "en";
  const missingQuestions = missingFieldIds
    .map((id) => getLocalizedFieldQuestion(requiredFields.fields[id], language))
    .filter(Boolean);
  const optionalQuestions =
    primaryArticle?.id === "REG-01" && optionalMissingFieldIds.includes("registration_semester")
      ? [getLocalizedFieldQuestion(requiredFields.fields.registration_semester, language)]
      : [];

  return {
    ticketId,
    category: extraction.category,
    intent: extraction.intent,
    language,
    urgency,
    confidence: extraction.confidence,
    needsHuman,
    escalationReason,
    sources: primaryArticle
      ? [primaryArticle.id, ...validSources.filter((id) => id !== primaryArticle.id)].slice(0, 3)
      : [],
    destinationQueue,
    missingFieldIds,
    optionalQuestions,
    missingQuestions,
    proposedAction,
    actionStatus,
    secondaryIntents,
    extractedFields,
    deadlineAt,
    minutesToDeadline,
    deadlineEvidence,
    decisionTrace,
    urgencyCalculation,
    primaryArticle,
    flags: {
      technicalIncident,
      incidentId: systemStatus?.incidentId || null,
      injectionDetected,
      sensitiveDataDetected,
      teamAuthoredPolicyUsed: Boolean(primaryArticle?.teamAuthored),
      portalOutageActive: Boolean(systemStatus?.portalOutage),
    },
  };
}
