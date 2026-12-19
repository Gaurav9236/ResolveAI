import { normalizeConfidence, resolveAcademicCalendar } from "../config.js";
import { detectLanguage } from "./language.js";

const NEGATION_TOKENS = new Set(["not", "never", "no", "nahi", "nhi", "mat"]);

// Higher-risk category precedence for multi-intent routing (Task 2e)
export const CATEGORY_RISK_ORDER = [
  "billing",
  "account_access",
  "examination",
  "registration",
  "scholarship",
  "technical",
  "academic",
  "general",
];

const CATEGORY_TO_ARTICLE = {
  account_access: "ACC-01",
  examination: "EXAM-01",
  registration: "REG-01",
  scholarship: "SCH-01",
  technical: "TECH-01",
  billing: "BILL-02",
};

/**
 * Checks whether a trigger phrase appears WITHOUT a negation token
 * (not/never/no/nahi/nhi/mat) within 4 tokens before it (or inside a Hinglish
 * split like "do baar nahi kata").
 */
export function hasUnnegatedMatch(lowerText, phrases) {
  const tokens = lowerText.replace(/[^a-z0-9\s/_'-]/g, " ").split(/\s+/).filter(Boolean);
  for (const phrase of phrases) {
    const pTokens = phrase.toLowerCase().split(/\s+/).filter(Boolean);
    for (let i = 0; i <= tokens.length - pTokens.length; i++) {
      let match = true;
      for (let j = 0; j < pTokens.length; j++) {
        if (tokens[i + j] !== pTokens[j]) {
          match = false;
          break;
        }
      }
      if (!match) continue;
      const windowStart = Math.max(0, i - 4);
      const preceding = tokens.slice(windowStart, i);
      const negatedBefore = preceding.some((t) => NEGATION_TOKENS.has(t));
      if (!negatedBefore) return true;
    }
  }
  return false;
}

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

  // Amount extraction for BILL-04 payment discrepancy
  const amtMatch = raw.match(/\bpaid\s+(?:rs\.?|inr|\$|₹)?\s*(\d[\d,]*(?:\.\d{1,2})?)\b/i);
  if (amtMatch) fields.amount = amtMatch[1].replaceAll(",", "");

  return fields;
}

export function detectUrgencyFromKeywords(text) {
  const lower = String(text || "").toLowerCase();
  const signals = [];

  const hasDeadline =
    /\b(ten minutes|10 minutes|closes today|deadline today|due today|within an hour|within 24|minutes left|about to close|closing soon|deadline in)\b/.test(
      lower
    );
  const hasPayment =
    /\b(payment|paid|tuition|fee|fees|charge|charged|refund|transaction|billing|debited|paisa)\b/.test(
      lower
    );
  const hasOutageMany =
    /\b(outage|down for everyone|nobody can|no one can|everyone is locked out|all students|whole campus|widespread|503|502|500|site down|portal down|portal is down|system down|not loading for anyone)\b/.test(
      lower
    );
  const hasRejected = /\b(rejected|denied|revoked|cancelled|canceled)\b/.test(lower);
  const hasUrgent = /\b(urgent|emergency|critical|immediately|exam tomorrow|asap)\b/.test(lower);
  const hasHowTo = /\b(how do i|how can i|how to|where can i|where do i|what is your|how long does|policy|guide|guidelines|instructions)\b/.test(
    lower
  );

  if (hasDeadline && (hasPayment || hasRejected)) {
    signals.push(hasPayment ? "payment_with_deadline" : "rejected_with_deadline");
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
  if (hasRejected) {
    signals.push("rejected_or_denied_status");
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
 * Calibrated confidence formula (documented in docs/CONFIDENCE.md):
 *   base 60
 *   +15 strong keyword match
 *   +10 exact intent phrase
 *   +5  KB article match
 *   -20 per conflicting category signal (only if ambiguous / not clear multi-intent)
 *   -15 text under 4 words
 *   clamped to 5..98. Missing info NEVER reduces confidence.
 */
export function computeCalibratedConfidence({
  wordCount,
  strongKeywordMatch,
  exactIntentPhrase,
  hasKbArticleMatch,
  conflictingSignals = 0,
}) {
  let score = 60;
  if (strongKeywordMatch) score += 15;
  if (exactIntentPhrase) score += 10;
  if (hasKbArticleMatch) score += 5;
  score -= conflictingSignals * 20;
  if (wordCount < 4) score -= 15;
  return Math.max(5, Math.min(98, Math.round(score)));
}

/**
 * Deterministic keyword extractor.
 * Supports negation windows, policy questions, amount mismatch, abuse/noise filtering,
 * multi-intent detection, Hinglish, and calibrated confidence scoring.
 */
const WORD_NUMBERS = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  ten: 10,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
};

/**
 * Extracts explicit relative deadlines OR named academic calendar events.
 * Always injectable with `now` for deterministic mocked-clock unit testing.
 * Returns { deadlineAt: ISO|null, source: "text"|"calendar"|null, evidence: string|null }.
 */
export function deadlineExtract(text, now = new Date(), calendarConfig = null) {
  const raw = String(text || "");
  const lower = raw.toLowerCase();
  const baseDate = now instanceof Date ? new Date(now.getTime()) : new Date(now);
  const baseMs = baseDate.getTime();

  // 1. Explicit numeric/word minutes (e.g. "ten minutes", "10 min", "in 15 minutes")
  const minMatch = lower.match(
    /\b(?:in\s+)?(\d{1,3}|one|two|three|four|five|ten|fifteen|twenty|thirty|forty|fifty|sixty)\s*(?:minutes?|mins?)\b/i
  );
  if (minMatch) {
    const token = minMatch[1].toLowerCase();
    const mins = Number.isFinite(Number(token)) ? Number(token) : WORD_NUMBERS[token];
    if (mins && mins > 0) {
      return {
        deadlineAt: new Date(baseMs + mins * 60_000).toISOString(),
        source: "text",
        evidence: minMatch[0].trim(),
      };
    }
  }

  // 2. Explicit hours (e.g. "in 2 hours", "2 hrs")
  const hrMatch = lower.match(
    /\b(?:in\s+)?(\d{1,2}|one|two|three|four|five)\s*(?:hours?|hrs?)\b/i
  );
  if (hrMatch) {
    const token = hrMatch[1].toLowerCase();
    const hrs = Number.isFinite(Number(token)) ? Number(token) : WORD_NUMBERS[token];
    if (hrs && hrs > 0) {
      return {
        deadlineAt: new Date(baseMs + hrs * 3_600_000).toISOString(),
        source: "text",
        evidence: hrMatch[0].trim(),
      };
    }
  }

  // 3. Hinglish "abhi" (immediate -> 10 min)
  const abhiMatch = lower.match(/\babhi\b/);
  if (abhiMatch) {
    return {
      deadlineAt: new Date(baseMs + 10 * 60_000).toISOString(),
      source: "text",
      evidence: "abhi",
    };
  }

  // 4. Named academic calendar events (if provided)
  if (calendarConfig?.events?.length) {
    const resolved = resolveAcademicCalendar(calendarConfig, baseDate);
    for (const ev of resolved) {
      for (const alias of ev.aliases || []) {
        if (lower.includes(alias.toLowerCase())) {
          return {
            deadlineAt: ev.deadlineAt,
            source: "calendar",
            evidence: alias,
          };
        }
      }
    }
  }

  // 5. Same-day phrases ("closes today", "deadline today", "due today", "aaj")
  const todayMatch = lower.match(/\b(closes today|deadline today|due today|aaj)\b/);
  if (todayMatch) {
    const endOfDay = new Date(baseDate.getTime());
    endOfDay.setHours(23, 59, 0, 0);
    const diffMs = Math.max(15 * 60_000, Math.min(endOfDay.getTime() - baseMs, 6 * 3_600_000));
    return {
      deadlineAt: new Date(baseMs + diffMs).toISOString(),
      source: "text",
      evidence: todayMatch[0],
    };
  }

  // 6. Tomorrow / Hinglish "kal" -> +20 hours (under 24h)
  const tomorrowMatch = lower.match(/\b(tomorrow|kal)\b/);
  if (tomorrowMatch) {
    return {
      deadlineAt: new Date(baseMs + 20 * 3_600_000).toISOString(),
      source: "text",
      evidence: tomorrowMatch[0],
    };
  }

  return { deadlineAt: null, source: null, evidence: null };
}

export function keywordExtract(rawText, config, { now = new Date() } = {}) {
  const text = String(rawText || "");
  const lower = text.toLowerCase();
  const language = detectLanguage(text);
  const wordCount = lower.trim().split(/\s+/).filter(Boolean).length;
  const extractedFields = extractFieldValues(text);
  const presentFieldIds = Object.keys(extractedFields);
  const { urgency, signals } = detectUrgencyFromKeywords(text);

  // Detect intervention / rejection signals (Task 2f)
  const rejectedOrDenied = /\b(rejected|denied|declined)\b/.test(lower);
  const deadlineWithin24h =
    /\b(ten minutes|10 minutes|closes today|deadline today|due today|within an hour|within 24|closing soon)\b/.test(
      lower
    );

  // Detect informational policy questions (Task 2b)
  const isRefundPolicyQuestion =
    /\b(what is (?:your |the )?refund policy|refund policy|how long does (?:a )?refund take|refund timeline|when will.*refund.*policy)\b/.test(
      lower
    ) && !/\b(charged twice|double charge|paid twice|duplicate payment|refund me)\b/.test(lower);

  // Detect amount mismatch / payment discrepancy (Task 2c)
  const isAmountMismatch =
    /\bpaid\s+(?:rs\.?|inr|\$|₹)?\s*\d[\d,]*\s+(?:but|however|and)\s+(?:the\s+)?(?:portal|system|receipt|ledger|website)\s+(?:shows|displays|is showing)\s+(?:rs\.?|inr|\$|₹)?\s*\d[\d,]*\b/.test(
      lower
    ) ||
    /\b(amount mismatch|payment discrepancy|wrong amount shown|shows wrong amount)\b/.test(lower);

  // Detect duplicate payment with NEGATION WINDOW (Task 2a) + Hinglish + Devanagari Hindi
  const isDuplicatePayment =
    !isRefundPolicyQuestion &&
    ((hasUnnegatedMatch(lower, [
      "duplicate payment",
      "charged twice",
      "double charge",
      "paid twice",
      "debited twice",
      "extra payment",
      "billed twice",
      "do baar kat",
      "do baar kata",
      "double kat",
      "paisa wapas",
      "refund me",
      "refund chahiye",
      "want refund",
      "need refund",
      "refund",
    ]) ||
      /दो\s*बार\s*(?:कट|भुगतान|पेमेंट)|पैसे?\s*वापस|रिफंड/.test(text)) &&
      // Explicit Hinglish & Hindi split negation guard
      !/\bdo\s+baar\s+(?:nahi|nhi|mat)\s+kat/.test(lower) &&
      !/दो\s*बार\s*नहीं\s*कट/.test(text));

  // Detect record correction (BILL-03)
  const isRecordCorrection =
    /\b(record correction|correct\s+(?:my\s+)?payment|payment\s+record|wrong payment|misapplied fee|ledger adjustment|wrong payer|change\s+(?:my\s+)?payment\s+record|account record change|fix\s+(?:my\s+)?payment|fees galat jagah|galat jagah chala gaya|record sahi karo)\b/.test(
      lower
    ) || /पेमेंट\s*रिकॉर्ड|रिकॉर्ड\s*(?:सही|बदल)|गलत\s*जगह/.test(text);

  // Detect admit card / exam
  const hasExam =
    /\b(admit card|hall ticket|exam card|exam pass)\b/.test(lower) ||
    /एडमिट\s*कार्ड|हॉल\s*टिकट/.test(text);
  const admitCardUnavailable =
    hasExam &&
    (/\b(unavailable|missing|not showing|nahi dikh|nahi aa|nahi mil|download nahi|cannot download|can't download|error|blank|not generated|unable to download)\b/.test(
      lower
    ) || /नहीं\s*मिल|नहीं\s*दिख|डाउनलोड\s*नहीं/.test(text));

  // Detect registration
  const hasRegistration =
    /\b(registration|register|enroll|enrolment|enrollment|add\/drop|course hold|blocked from registering)\b/.test(
      lower
    ) ||
    /\bregistration\s+nahi\s+ho\s+raha\b/.test(lower) ||
    /रजिस्ट्रेशन|पंजीकरण/.test(text);
  // Don't let "registration closes in ten minutes" pollute billing tickets with registration intent
  const isOnlyRegistrationDeadline =
    hasRegistration &&
    /\bregistration\s+closes\b/.test(lower) &&
    !/\b(blocked|not working|error|cannot|can't|nahi ho raha|add class|enroll)\b/.test(lower);
  const hasRealRegistration = hasRegistration && !isOnlyRegistrationDeadline;

  // Detect scholarship
  const hasScholarship =
    /\b(scholarship|stipend|financial aid|bursary|grant)\b/.test(lower) ||
    /स्कॉलरशिप|छात्रवृत्ति/.test(text);

  // Detect account access
  const hasAccountAccess =
    /\b(password|reset password|locked out|account access|can't login|cannot login|login failed|forgot password|password bhool|otp|mfa)\b/.test(
      lower
    ) || /पासवर्ड|लॉगिन\s*नहीं|अकाउंट\s*लॉक/.test(text);
  const isPersistentLockout =
    /\b(locked out|still locked|multiple times|permanently locked|cannot reset|reset not working)\b/.test(
      lower
    );

  // Detect technical fault — bare "portal" alone must NOT trigger TECH-01 (Task 2d)!
  const hasTechFault =
    /\b(outage|server error|500|502|503|website down|site down|system down|portal is down|portal down|not loading|chal nahi raha|timeout|crash|crashing|bug|technical issue|page keeps|cannot log into the portal|can't log into the portal)\b/.test(
      lower
    ) || /पोर्टल\s*(?:चल\s*नहीं\s*रहा|काम\s*नहीं\s*कर\s*रहा|बंद|डाउन)/.test(text);
  const outageDetected =
    /\b(outage|down|503|502|500|everyone|nobody can|no one can|all students|widespread|unavailable|chal nahi raha)\b/.test(
      lower
    ) || /चल\s*नहीं\s*रहा|काम\s*नहीं\s*कर\s*रहा|बंद|डाउन/.test(text);

  const hasAcademic =
    /\b(transcript|syllabus|advisor|advising|gpa|grade|curriculum|department)\b/.test(lower);

  // Collect all distinct detected intents (for multi-intent Task 2e)
  const detected = [];
  if (isRefundPolicyQuestion) {
    detected.push({ category: "billing", intent: "policy_question", sourceId: "BILL-02", strong: true, exact: true });
  } else if (isAmountMismatch) {
    detected.push({ category: "billing", intent: "payment_discrepancy", sourceId: "BILL-04", strong: true, exact: true });
  } else if (isRecordCorrection) {
    detected.push({ category: "billing", intent: "payment_record_correction", sourceId: "BILL-03", strong: true, exact: true });
  } else if (isDuplicatePayment) {
    detected.push({ category: "billing", intent: "duplicate_payment", sourceId: "BILL-02", strong: true, exact: true });
  }
  if (hasAccountAccess && !(hasTechFault && /\bportal\b/.test(lower) && !/\b(password|forgot|bhool|otp|reset)\b/.test(lower))) {
    detected.push({ category: "account_access", intent: "account_access", sourceId: "ACC-01", strong: true, exact: true });
  }
  if (hasExam) {
    detected.push({ category: "examination", intent: "admit_card", sourceId: "EXAM-01", strong: true, exact: true });
  }
  if (hasRealRegistration) {
    detected.push({ category: "registration", intent: "registration_guidelines", sourceId: "REG-01", strong: true, exact: true });
  }
  if (hasScholarship) {
    detected.push({ category: "scholarship", intent: "scholarship_support", sourceId: "SCH-01", strong: true, exact: true });
  }
  if (hasTechFault && !(isAmountMismatch && !/\b(down|503|502|500|outage|crash)\b/.test(lower))) {
    detected.push({ category: "technical", intent: "portal_technical_issue", sourceId: "TECH-01", strong: true, exact: true });
  }
  if (hasAcademic) {
    detected.push({ category: "academic", intent: "academic_inquiry", sourceId: null, strong: true, exact: false });
  }

  // Sort by highest-risk category first
  detected.sort(
    (a, b) =>
      CATEGORY_RISK_ORDER.indexOf(a.category) - CATEGORY_RISK_ORDER.indexOf(b.category)
  );

  // Deduplicate by category
  const uniqueDetected = [];
  const seenCats = new Set();
  for (const d of detected) {
    if (!seenCats.has(d.category)) {
      seenCats.add(d.category);
      uniqueDetected.push(d);
    }
  }

  const primary = uniqueDetected[0] || {
    category: "general",
    intent: "general_inquiry",
    sourceId: null,
    strong: false,
    exact: false,
  };
  const secondaryCategories = uniqueDetected.slice(1).map((d) => ({
    category: d.category,
    sourceId: d.sourceId || CATEGORY_TO_ARTICLE[d.category] || null,
  }));

  // Compute calibrated confidence (never reduced by missing info!)
  // For genuine multi-intent where both clauses are unambiguous, route to higher-risk
  // without penalizing into general_review; ambiguous bare/abusive text gets base 60 (-15 if <4 words).
  const hasKbArticleMatch = Boolean(primary.sourceId);
  const deadline = deadlineExtract(text, now, config?.academicCalendar || null);
  const confidenceBreakdown = {
    base: 60,
    strongKeywordMatch: primary.strong ? 15 : 0,
    exactIntentPhrase: primary.exact ? 10 : 0,
    kbArticleMatch: hasKbArticleMatch ? 5 : 0,
    conflictingPenalty: 0,
    shortTextPenalty: wordCount < 4 ? -15 : 0,
  };
  const confidence = computeCalibratedConfidence({
    wordCount,
    strongKeywordMatch: primary.strong,
    exactIntentPhrase: primary.exact,
    hasKbArticleMatch,
    conflictingSignals: 0,
  });

  return {
    category: primary.category,
    intent: primary.intent,
    urgencySignals: signals,
    suggestedUrgency: urgency,
    confidence: normalizeConfidence(confidence, config.enums.confidenceConfig),
    confidenceBreakdown,
    presentFieldIds,
    extractedFields,
    outageDetected: hasTechFault && outageDetected,
    isPersistentLockout,
    admitCardUnavailable,
    rejectedOrDenied,
    deadlineWithin24h,
    deadline,
    secondaryCategories,
    language,
    source: "keyword_fallback",
  };
}
