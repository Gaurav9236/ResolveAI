const ANGRY_WORDS_RX =
  /\b(angry|furious|worst|terrible|pathetic|useless|ridiculous|unacceptable|horrible|scam|fraud|cheated|loot|disgusting|stupid|nonsense|bakwas|bekar|gussa|pareshan|ghatiya|fraudster|harass|rubbish|garbage)\b/gi;

const THREAT_RX =
  /\b(sue|lawyer|legal action|consumer court|police|media|twitter|complaint to dean|report to|viral|case file|court jaunga|complaint karunga|refund or else|escalate to dean)\b/gi;

const REPEATED_PUNCT_RX = /(!{2,}|\?{2,}|[!?]{3,})/g;

/**
 * Deterministic frustration detector (zero LLM calls).
 * Effects are strictly limited to: reviewer badge, queue sort tie-break,
 * and empathetic opening line in draft replies. NEVER alters category,
 * destinationQueue, needsHuman, or actionStatus.
 */
export function detectSentiment(text = "", { recentTicketCount24h = 0 } = {}) {
  const raw = String(text || "");
  const signals = [];
  let score = 0;

  const angryMatches = [...raw.matchAll(ANGRY_WORDS_RX)].map((m) => m[0].toLowerCase());
  if (angryMatches.length > 0) {
    const uniq = [...new Set(angryMatches)];
    signals.push(`angry_words:${uniq.slice(0, 3).join(",")}`);
    score += uniq.length >= 2 ? 3 : 2;
  }

  const threatMatches = [...raw.matchAll(THREAT_RX)].map((m) => m[0].toLowerCase());
  if (threatMatches.length > 0) {
    signals.push(`complaint_threat:${threatMatches[0]}`);
    score += 3;
  }

  // ALL CAPS ratio on alphabetic characters (only when >= 12 letters present)
  const letters = raw.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 12) {
    const upper = letters.replace(/[^A-Z]/g, "").length;
    const ratio = upper / letters.length;
    if (ratio >= 0.6) {
      signals.push(`all_caps:${Math.round(ratio * 100)}%`);
      score += 2;
    }
  }

  if (REPEATED_PUNCT_RX.test(raw)) {
    signals.push("repeated_punctuation");
    score += 1;
  }

  if (Number(recentTicketCount24h) >= 2) {
    signals.push(`repeat_tickets_24h:${recentTicketCount24h}`);
    score += 2;
  }

  let sentiment = "neutral";
  if (score >= 4) sentiment = "angry";
  else if (score >= 2) sentiment = "frustrated";

  return {
    sentiment,
    sentimentSignals: signals,
  };
}

export function empatheticOpening(sentiment, language = "en") {
  if (sentiment === "neutral") return "";
  if (language === "hi") {
    return "हमें खेद है कि आपको यह परेशानी हुई — हम आपकी मदद के लिए यहां हैं। ";
  }
  if (language === "hinglish") {
    return "Aapko hui pareshani ke liye hume khed hai — hum aapki madad ke liye yahan hain. ";
  }
  return sentiment === "angry"
    ? "We're really sorry for the frustration this has caused — we understand how urgent this is and are treating it carefully. "
    : "We're sorry for the inconvenience — we understand how frustrating this can be. ";
}
