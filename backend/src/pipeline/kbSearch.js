const ARTICLE_KEYWORDS = {
  "BILL-02": [
    "duplicate",
    "charged twice",
    "double charge",
    "paid twice",
    "refund policy",
    "refund",
    "debited twice",
    "extra payment",
    "billed twice",
    "do baar kat",
    "do baar kata",
    "paisa wapas",
    "दो बार कट",
    "पैसे वापस",
    "पैसा वापस",
    "रिफंड",
  ],
  "BILL-03": [
    "record correction",
    "payment record",
    "misapplied",
    "ledger adjustment",
    "wrong payer",
    "wrong semester",
    "change my payment record",
    "change payment",
    "account record change",
    "fees galat jagah",
    "record sahi karo",
    "पेमेंट रिकॉर्ड",
    "रिकॉर्ड सही",
  ],
  "BILL-04": [
    "amount mismatch",
    "payment discrepancy",
    "wrong amount shown",
    "shows wrong amount",
  ],
  "REG-01": [
    "registration",
    "register",
    "enroll",
    "enrolment",
    "enrollment",
    "add/drop",
    "course hold",
    "blocked",
    "registration nahi ho raha",
    "रजिस्ट्रेशन",
    "पंजीकरण",
  ],
  "TECH-01": [
    "outage",
    "server error",
    "500",
    "502",
    "503",
    "portal is down",
    "portal down",
    "website down",
    "site down",
    "not loading",
    "chal nahi raha",
    "timeout",
    "crash",
    "crashing",
    "bug",
    "technical issue",
    "cannot log into the portal",
    "पोर्टल चल नहीं रहा",
    "पोर्टल बंद",
    "पोर्टल काम नहीं कर रहा",
  ],
  "EXAM-01": ["admit card", "hall ticket", "exam card", "exam pass", "एडमिट कार्ड", "हॉल टिकट"],
  "ACC-01": ["password", "reset", "locked out", "account access", "login", "otp", "mfa", "password bhool", "पासवर्ड"],
  "SCH-01": ["scholarship", "stipend", "financial aid", "bursary", "grant", "स्कॉलरशिप", "छात्रवृत्ति"],
};

/**
 * Matches KB articles from /shared/config/kb.json by category + keywords + intent.
 * Never invents IDs outside kb.json.
 * Note: Bare "portal" alone does NOT match TECH-01.
 */
export function kbSearch({ category, intent, rawText }, config) {
  const lower = String(rawText || "").toLowerCase();
  const scored = [];

  // Guard: if extraction said general_inquiry and there is no real policy match, don't force KB articles
  if (category === "general" && intent === "general_inquiry") {
    return { matchedArticleIds: [], primaryArticle: null, scores: [] };
  }

  for (const article of config.kb.articles) {
    let score = 0;

    if (article.category === category) {
      score += 3;
    }

    const keywords = ARTICLE_KEYWORDS[article.id] || [];
    for (const kw of keywords) {
      if (lower.includes(kw)) score += 2;
    }

    if (intent === "policy_question" && article.id === "BILL-02") score += 10;
    if (intent === "payment_discrepancy" && article.id === "BILL-04") score += 10;
    if (intent === "payment_record_correction" && article.id === "BILL-03") score += 10;
    if (intent === "duplicate_payment" && article.id === "BILL-02") score += 8;
    if (intent === "registration_guidelines" && article.id === "REG-01") score += 6;
    if (intent === "portal_technical_issue" && article.id === "TECH-01") score += 6;
    if (intent === "admit_card" && article.id === "EXAM-01") score += 6;
    if (intent === "account_access" && article.id === "ACC-01") score += 6;
    if (intent === "scholarship_support" && article.id === "SCH-01") score += 6;

    if (score >= 4) {
      scored.push({ article, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const matchedArticleIds = scored.map((s) => s.article.id);
  const primaryArticle = scored[0]?.article || null;

  return {
    matchedArticleIds,
    primaryArticle,
    scores: scored.map((s) => ({ id: s.article.id, score: s.score })),
  };
}
