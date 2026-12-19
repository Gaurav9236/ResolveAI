import { normalizeConfidence } from "./config.js";

function extractFieldValues(text) {
  const raw = String(text || "");
  const fields = {};

  const txnMatch = raw.match(/\b(TXN[-_]?[A-Z0-9]*\d[A-Z0-9\-_]{2,})\b/i);
  if (txnMatch) fields.transaction_reference = txnMatch[1].toUpperCase();

  const stuMatch = raw.match(/\b(STU[-_]?\d{3,12}|S\d{6,10})\b/i);
  if (stuMatch) fields.student_id = stuMatch[1].toUpperCase();

  const schMatch = raw.match(/\b(SCH[-_]?[A-Z0-9]*\d[A-Z0-9\-_]{2,})\b/i);
  if (schMatch) fields.application_reference = schMatch[1].toUpperCase();

  const errMatch = raw.match(
    /(?:error(?:\s+message|\s+code)?\s*[:\-]\s*["']?([^"'\n.]{4,120})|["']((?:ERR|HOLD|ERROR)[^"']{2,100})["']|\b(ERR[-_][A-Z0-9\-_]{3,})\b)/i
  );
  if (errMatch) {
    fields.error_message = (errMatch[1] || errMatch[2] || errMatch[3]).trim();
  }

  const semMatch = raw.match(/\b((?:spring|summer|fall|autumn|winter)\s+20\d{2}|sem(?:ester)?\s*[1-8])\b/i);
  if (semMatch) fields.registration_semester = semMatch[1].trim();

  return fields;
}

function detectUrgency(text) {
  const lower = text.toLowerCase();
  const signals = [];
  if (/\b(urgent|emergency|critical|immediately|exam tomorrow|deadline today|outage|down for everyone)\b/.test(lower)) {
    signals.push("urgent_keyword");
    return { urgency: "high", signals };
  }
  if (/\b(asap|blocked|cannot|charged twice|duplicate|locked out|missing|unavailable)\b/.test(lower)) {
    signals.push("blocking_issue");
    return { urgency: "medium", signals };
  }
  return { urgency: "low", signals };
}

/**
 * Deterministic keyword fallback classifier used when Groq fails, times out,
 * has no API key configured, or returns invalid schema after retry.
 */
export function classifyWithFallback(rawText, config) {
  const text = String(rawText || "");
  const lower = text.toLowerCase();
  const extractedFields = extractFieldValues(text);
  const presentFieldIds = Object.keys(extractedFields);
  const { urgency, signals } = detectUrgency(text);

  let category = "general";
  let matchedArticleId = null;
  let intent = "general_inquiry";
  let rawConfidence = 42;
  let isPersistentLockout = false;
  let admitCardUnavailable = false;
  let draftReply =
    "Your request has been sent for review to General Review. A support team member will follow up.";

  if (
    /\b(record correction|correct.*payment|wrong payment record|misapplied fee|ledger adjustment|wrong payer|payment receipt correction|fix.*payment record)\b/.test(
      lower
    )
  ) {
    category = "billing";
    matchedArticleId = "BILL-03";
    intent = "payment_record_correction";
    rawConfidence = 88;
    draftReply =
      "Your payment record correction request has been sent for review to Billing Review. Record corrections are sensitive, require identity and document verification, and are never auto-executed.";
  } else if (
    /\b(duplicate payment|charged twice|double charge|paid twice|refund|debited twice|extra payment)\b/.test(
      lower
    )
  ) {
    category = "billing";
    matchedArticleId = "BILL-02";
    intent = "duplicate_payment_refund_review";
    rawConfidence = 90;
    draftReply =
      "Your duplicate payment request has been sent for review to Billing Review. Any refund stays pending until a human reviewer approves it.";
  } else if (
    /\b(admit card|hall ticket|exam card|exam pass)\b/.test(lower)
  ) {
    category = "examination";
    matchedArticleId = "EXAM-01";
    intent = "admit_card_inquiry";
    rawConfidence = 89;
    admitCardUnavailable = /\b(unavailable|missing|not showing|cannot download|can't download|error|blank|not generated|unable to download)\b/.test(
      lower
    );
    draftReply = admitCardUnavailable
      ? "Since your admit card is unavailable, your request has been sent for review to Examination Support."
      : "You can download your admit card from the Exam section of the student portal. If it is unavailable, it will be sent for review to Examination Support.";
  } else if (
    /\b(scholarship|stipend|financial aid|bursary|grant)\b/.test(lower)
  ) {
    category = "scholarship";
    matchedArticleId = "SCH-01";
    intent = "scholarship_inquiry";
    rawConfidence = 87;
    draftReply =
      "Your scholarship inquiry has been sent for review to Scholarship Support.";
  } else if (
    /\b(registration|register|enroll|enrolment|enrollment|add\/drop|course hold|blocked from registering)\b/.test(
      lower
    )
  ) {
    category = "registration";
    matchedArticleId = "REG-01";
    intent = "registration_blocked";
    rawConfidence = 86;
    draftReply =
      "Your registration issue has been sent for review to Registration Support.";
  } else if (
    /\b(password|reset password|locked out|account access|can't login|cannot login|login failed|forgot password|otp|mfa)\b/.test(
      lower
    )
  ) {
    category = "account_access";
    matchedArticleId = "ACC-01";
    intent = "account_access_help";
    rawConfidence = 86;
    isPersistentLockout = /\b(locked out|still locked|multiple times|permanently locked|cannot reset|reset not working)\b/.test(
      lower
    );
    draftReply = isPersistentLockout
      ? "Please use the official self-service password reset process on the portal login page. Never share your password or OTP. Your lockout has been sent for review to IT Support."
      : "Please use the official self-service password reset process on the student portal login page. For your security, never share your password or OTP.";
  } else if (
    /\b(portal|outage|server error|500|502|503|website down|site down|system down|timeout|crash|bug|technical)\b/.test(
      lower
    )
  ) {
    category = "technical";
    matchedArticleId = "TECH-01";
    intent = "portal_technical_issue";
    rawConfidence = 84;
    draftReply =
      "Your portal technical issue has been sent for review to IT Support.";
  } else if (
    /\b(transcript|syllabus|advisor|advising|gpa|grade|curriculum|department)\b/.test(lower)
  ) {
    category = "academic";
    matchedArticleId = null;
    intent = "academic_inquiry";
    rawConfidence = 70;
    draftReply =
      "Your academic inquiry has been sent for review to Academic Support.";
  }

  return {
    category,
    intent,
    matchedArticleId,
    urgencySignals: signals,
    suggestedUrgency: urgency,
    confidence: normalizeConfidence(rawConfidence, config.enums.confidenceConfig),
    presentFieldIds,
    extractedFields,
    draftReply,
    isPersistentLockout,
    admitCardUnavailable,
  };
}
