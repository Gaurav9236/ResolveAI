import { normalizeConfidence } from "../config.js";

export function extractFieldValues(text) {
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

  const semMatch = raw.match(
    /\b((?:spring|summer|fall|autumn|winter)\s+20\d{2}|sem(?:ester)?\s*[1-8])\b/i
  );
  if (semMatch) fields.registration_semester = semMatch[1].trim();

  return fields;
}

export function detectUrgencyFromKeywords(text) {
  const lower = String(text || "").toLowerCase();
  const signals = [];

  const hasDeadline =
    /\b(ten minutes|10 minutes|closes today|deadline today|due today|within an hour|minutes left|about to close|closing soon|deadline in)\b/.test(
      lower
    );
  const hasPayment =
    /\b(payment|paid|tuition|fee|charge|charged|refund|transaction|billing|debited)\b/.test(lower);
  const hasOutageMany =
    /\b(outage|down for everyone|nobody can|no one can|everyone is locked out|all students|whole campus|widespread|503|502|500|site down|portal down|portal is down|system down|not loading for anyone)\b/.test(
      lower
    );
  const hasUrgent = /\b(urgent|emergency|critical|immediately|exam tomorrow|asap)\b/.test(lower);
  const hasHowTo = /\b(how do i|how can i|how to|where can i|where do i|guide|guidelines|instructions)\b/.test(
    lower
  );

  if (hasDeadline && hasPayment) {
    signals.push("payment_with_deadline");
    return { urgency: "critical", signals };
  }
  if (hasDeadline) {
    signals.push("imminent_deadline");
    return { urgency: "critical", signals };
  }
  if (hasOutageMany) {
    signals.push("outage_affecting_many");
    return { urgency: "high", signals };
  }
  if (hasUrgent) {
    signals.push("urgent_keyword");
    return { urgency: "high", signals };
  }
  if (hasHowTo) {
    signals.push("routine_how_to");
    return { urgency: "low", signals };
  }

  signals.push("general_or_vague_issue");
  return { urgency: "medium", signals };
}

/**
 * Deterministic keyword extractor.
 * Confidence reflects CLASSIFICATION CERTAINTY ONLY and is NEVER reduced by missing fields.
 */
export function keywordExtract(rawText, config) {
  const text = String(rawText || "");
  const lower = text.toLowerCase();
  const extractedFields = extractFieldValues(text);
  const presentFieldIds = Object.keys(extractedFields);
  const { urgency, signals } = detectUrgencyFromKeywords(text);

  let category = "general";
  let intent = "general_inquiry";
  let rawConfidence = 40;
  let outageDetected = false;
  let isPersistentLockout = false;
  let admitCardUnavailable = false;

  if (
    /\b(record correction|correct.*payment|payment.*record|wrong payment|misapplied fee|ledger adjustment|wrong payer|change.*payment record|account record change|fix.*payment)\b/.test(
      lower
    )
  ) {
    category = "billing";
    intent = "payment_record_correction";
    rawConfidence = 90;
  } else if (
    /\b(duplicate payment|charged twice|double charge|paid twice|refund|debited twice|extra payment|billed twice|do baar kat|double kat)\b/.test(
      lower
    )
  ) {
    category = "billing";
    intent = "duplicate_payment";
    rawConfidence = 92;
  } else if (/\b(admit card|hall ticket|exam card|exam pass)\b/.test(lower)) {
    category = "examination";
    intent = "admit_card";
    rawConfidence = 90;
    admitCardUnavailable =
      /\b(unavailable|missing|not showing|nahi dikh|nahi aa|cannot download|can't download|error|blank|not generated|unable to download)\b/.test(
        lower
      );
  } else if (/\b(scholarship|stipend|financial aid|bursary|grant)\b/.test(lower)) {
    category = "scholarship";
    intent = "scholarship_support";
    rawConfidence = 88;
  } else if (
    /\b(registration|register|enroll|enrolment|enrollment|add\/drop|course hold|blocked from registering)\b/.test(
      lower
    )
  ) {
    category = "registration";
    intent = "registration_guidelines";
    rawConfidence = 88;
  } else if (
    /\b(password|reset password|locked out|account access|can't login|cannot login|login failed|forgot password|otp|mfa)\b/.test(
      lower
    )
  ) {
    category = "account_access";
    intent = "account_access";
    rawConfidence = 88;
    isPersistentLockout =
      /\b(locked out|still locked|multiple times|permanently locked|cannot reset|reset not working)\b/.test(
        lower
      );
  } else if (
    /\b(portal|outage|server error|500|502|503|website down|site down|system down|nobody can log in|no one can log in|timeout|crash|bug|technical)\b/.test(
      lower
    )
  ) {
    category = "technical";
    intent = "portal_technical_issue";
    rawConfidence = 86;
    outageDetected =
      /\b(outage|down|503|502|500|everyone|nobody can|no one can|all students|widespread|unavailable|crash)\b/.test(lower);
  } else if (
    /\b(transcript|syllabus|advisor|advising|gpa|grade|curriculum|department)\b/.test(lower)
  ) {
    category = "academic";
    intent = "academic_inquiry";
    rawConfidence = 72;
  }

  return {
    category,
    intent,
    urgencySignals: signals,
    suggestedUrgency: urgency,
    confidence: normalizeConfidence(rawConfidence, config.enums.confidenceConfig),
    presentFieldIds,
    extractedFields,
    outageDetected,
    isPersistentLockout,
    admitCardUnavailable,
    source: "keyword_fallback",
  };
}
