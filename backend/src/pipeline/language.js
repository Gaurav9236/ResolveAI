const DEVANAGARI_RX = /[\u0900-\u097F]/;

const HINGLISH_MARKERS = new Set([
  "mera", "meri", "mere", "nahi", "nhi", "hai", "ho", "raha", "rahi", "gaya", "gayi",
  "kata", "kato", "baar", "paisa", "paise", "wapas", "chahiye", "bhool", "batao",
  "galat", "jagah", "sahi", "karo", "kya", "kab", "kaise", "abhi", "aaj", "kal",
  "kripya", "madad", "dikh", "mil", "apna", "apni", "hamara", "hum", "main",
  "mujhe", "aap", "chal", "hun", "hoon", "bhej", "diya", "wala", "wali",
]);

const HINGLISH_PHRASES = [
  "do baar",
  "paisa wapas",
  "nahi mil",
  "nahi ho",
  "chal nahi",
  "bhool gaya",
  "galat jagah",
  "sahi karo",
  "ka status",
  "download nahi",
  "kat gaya",
];

/**
 * Lightweight deterministic language detector.
 * Returns: "hi" (Devanagari Hindi) | "hinglish" (Roman Hindi) | "en" (English).
 */
export function detectLanguage(text) {
  const raw = String(text || "");
  if (DEVANAGARI_RX.test(raw)) {
    return "hi";
  }
  const lower = raw.toLowerCase();
  if (HINGLISH_PHRASES.some((p) => lower.includes(p))) {
    return "hinglish";
  }
  const tokens = lower.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  let hits = 0;
  for (const t of tokens) {
    if (HINGLISH_MARKERS.has(t)) hits++;
    if (hits >= 2) return "hinglish";
  }
  return "en";
}

export function getLocalizedFieldQuestion(fieldObj, language) {
  if (!fieldObj) return "";
  if (language === "hi" && fieldObj.questionHi) return fieldObj.questionHi;
  if (language === "hinglish" && fieldObj.questionHinglish) return fieldObj.questionHinglish;
  return fieldObj.question;
}
