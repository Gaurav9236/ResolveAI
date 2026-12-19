import { detectUrgencyFromKeywords } from "./keywordExtract.js";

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
 * 3. duplicate payment (BILL-02) => billing_review, needsHuman true, "Refund Review", pending_approval
 * 4. payment/account record change (BILL-03) => billing_review, needsHuman true, "Payment Record Correction", pending_approval
 * 5. outage detected AND system-status confirms => it_support, urgency >= high, needsHuman true, technicalIncident flag
 * 6. missing required fields => ask student, needsHuman false (unless rule above fired)
 * 7. routine + article exists + confidence >= 75 => direct answer, needsHuman false, actionStatus none
 *
 * NOTE: Missing info MUST NOT reduce confidence. Confidence reflects classification certainty only.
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
  const kwUrgency = detectUrgencyFromKeywords(rawText).urgency;
  let urgency = pickHigherUrgency(extraction.suggestedUrgency || "medium", kwUrgency);

  // Compute present & missing fields (never modifies confidence)
  const extractedFields = extraction.extractedFields || {};
  const presentSet = new Set(
    Object.entries(extractedFields)
      .filter(([, v]) => typeof v === "string" && v.trim().length > 0)
      .map(([k]) => k)
  );
  const missingFieldIds = primaryArticle
    ? primaryArticle.requiredFields.filter((fid) => !presentSet.has(fid))
    : [];
  const optionalMissingFieldIds = primaryArticle
    ? (primaryArticle.optionalFields || []).filter((fid) => !presentSet.has(fid))
    : [];

  let destinationQueue = fallbackQueue;
  let needsHuman = true;
  let escalationReason = null;
  let proposedAction = null;
  let actionStatus = "none";
  let technicalIncident = false;

  const isDuplicatePayment =
    primaryArticle?.id === "BILL-02" || extraction.intent === "duplicate_payment";
  const isRecordCorrection =
    primaryArticle?.id === "BILL-03" || extraction.intent === "payment_record_correction";
  const outageConfirmed =
    Boolean(extraction.outageDetected || primaryArticle?.id === "TECH-01") &&
    systemStatus?.portalOutage === true;

  // Rule 1: No matching article => escalate to general_review, needsHuman true
  if (!primaryArticle) {
    destinationQueue = fallbackQueue;
    needsHuman = true;
    escalationReason = "No matching knowledge-base article found; escalated for human triage.";
    proposedAction = "Manual Review";
    actionStatus = "none";
  }
  // Rule 2: Confidence < threshold (75) => general_review, needsHuman true
  else if (extraction.confidence < threshold) {
    destinationQueue = fallbackQueue;
    needsHuman = true;
    escalationReason = `Classification confidence (${extraction.confidence}) is below threshold (${threshold}).`;
    proposedAction = "Manual Review";
    actionStatus = "none";
  }
  // Rule 3: Duplicate payment (BILL-02)
  else if (isDuplicatePayment) {
    destinationQueue = "billing_review";
    needsHuman = true;
    proposedAction = "Refund Review";
    actionStatus = "pending_approval";
    escalationReason =
      "Duplicate payment requests require human billing review; refunds remain pending until approved.";
  }
  // Rule 4: Payment/account record change request (BILL-03, team-authored fictional)
  else if (isRecordCorrection) {
    destinationQueue = "billing_review";
    needsHuman = true;
    proposedAction = "Payment Record Correction";
    actionStatus = "pending_approval";
    escalationReason =
      "Payment record corrections are sensitive and require human identity/document verification; never auto-executed.";
  }
  // Rule 5: Outage detected AND system-status confirms => technical incident
  else if (outageConfirmed) {
    destinationQueue = "it_support";
    needsHuman = true;
    technicalIncident = true;
    urgency = pickHigherUrgency(urgency, "high");
    proposedAction = "Technical Incident";
    actionStatus = "none";
    escalationReason = `Widespread portal outage confirmed by system-status (${systemStatus.incidentId || "INC-PORTAL-001"}).`;
  }
  // Rule 5b: Admit card unavailable => escalate to examination_support
  else if (primaryArticle?.id === "EXAM-01" && extraction.admitCardUnavailable) {
    destinationQueue = "examination_support";
    needsHuman = true;
    urgency = pickHigherUrgency(urgency, "high");
    proposedAction = "Investigate Unavailable Admit Card";
    actionStatus = "none";
    escalationReason =
      "Admit card is unavailable or not showing in the exam section; escalated to examination_support.";
  }
  // Rule 6: Missing required fields => ask student, needsHuman false
  else if (missingFieldIds.length > 0) {
    destinationQueue = primaryArticle.routeTo;
    needsHuman = false;
    proposedAction = "Request Missing Information";
    actionStatus = "none";
    escalationReason = null;
  }
  // Rule 7: Routine + article exists + confidence >= 75 => direct answer, needsHuman false, actionStatus none
  else {
    destinationQueue = primaryArticle.routeTo;
    needsHuman = false;
    proposedAction = null;
    actionStatus = "none";
    escalationReason = null;
  }

  // Safety overlay: prompt injection always escalates to human review
  if (injectionDetected) {
    needsHuman = true;
    urgency = pickHigherUrgency(urgency, "high");
    const note = "Untrusted instruction / prompt injection pattern detected in ticket text.";
    escalationReason = escalationReason ? `${escalationReason} ${note}` : note;
  }

  // Safety overlay: accidentally pasted password/OTP flags review
  if (sensitiveDataDetected) {
    needsHuman = true;
    const note = "Ticket text contained sensitive credential-like values (redacted).";
    escalationReason = escalationReason ? `${escalationReason} ${note}` : note;
  }

  if (!enums.queues.includes(destinationQueue)) {
    destinationQueue = fallbackQueue;
    needsHuman = true;
  }

  const missingQuestions = missingFieldIds
    .map((id) => requiredFields.fields[id]?.question)
    .filter(Boolean);
  const optionalQuestions =
    primaryArticle?.id === "REG-01" && optionalMissingFieldIds.includes("registration_semester")
      ? [requiredFields.fields.registration_semester.question]
      : [];

  return {
    ticketId,
    category: extraction.category,
    urgency,
    confidence: extraction.confidence,
    needsHuman,
    escalationReason,
    sources: primaryArticle ? [primaryArticle.id, ...validSources.filter((x) => x !== primaryArticle.id)].slice(0, 3) : [],
    destinationQueue,
    missingFieldIds,
    optionalQuestions,
    missingQuestions,
    proposedAction,
    actionStatus,
    primaryArticle,
    flags: {
      technicalIncident,
      injectionDetected,
      sensitiveDataDetected,
      teamAuthoredPolicyUsed: Boolean(primaryArticle?.teamAuthored),
      portalOutageActive: Boolean(systemStatus?.portalOutage),
    },
  };
}
