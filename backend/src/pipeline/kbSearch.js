const ARTICLE_KEYWORDS = {
  "BILL-02": ["duplicate", "charged twice", "double charge", "paid twice", "refund", "debited twice", "extra payment", "billed twice"],
  "BILL-03": ["record correction", "payment record", "misapplied", "ledger adjustment", "wrong payer", "wrong semester", "change payment", "account record change"],
  "REG-01": ["registration", "register", "enroll", "enrolment", "enrollment", "add/drop", "course hold", "blocked"],
  "TECH-01": ["portal", "outage", "server error", "500", "502", "503", "down", "timeout", "crash", "bug", "technical"],
  "EXAM-01": ["admit card", "hall ticket", "exam card", "exam pass"],
  "ACC-01": ["password", "reset", "locked out", "account access", "login", "otp", "mfa"],
  "SCH-01": ["scholarship", "stipend", "financial aid", "bursary", "grant"],
};

/**
 * Matches KB articles from /shared/config/kb.json by category + keywords.
 * Never invents IDs outside kb.json.
 */
export function kbSearch({ category, intent, rawText }, config) {
  const lower = String(rawText || "").toLowerCase();
  const scored = [];

  for (const article of config.kb.articles) {
    let score = 0;

    if (article.category === category) {
      score += 3;
    }

    const keywords = ARTICLE_KEYWORDS[article.id] || [];
    for (const kw of keywords) {
      if (lower.includes(kw)) score += 2;
    }

    if (intent === "payment_record_correction" && article.id === "BILL-03") score += 6;
    if (intent === "duplicate_payment" && article.id === "BILL-02") score += 6;
    if (intent === "registration_guidelines" && article.id === "REG-01") score += 4;
    if (intent === "portal_technical_issue" && article.id === "TECH-01") score += 4;
    if (intent === "admit_card" && article.id === "EXAM-01") score += 4;
    if (intent === "account_access" && article.id === "ACC-01") score += 4;
    if (intent === "scholarship_support" && article.id === "SCH-01") score += 4;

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
