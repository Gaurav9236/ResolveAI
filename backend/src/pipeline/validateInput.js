import crypto from "node:crypto";

const MAX_TEXT_LENGTH = 4000;
export const TICKET_ID_PATTERN = /^[A-Za-z0-9\-_]{1,40}$/;
// Strip ASCII control characters except tab (\x09), LF (\x0A), CR (\x0D)
const CONTROL_CHARS_RX = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

const CREDENTIAL_PATTERNS = [
  /\bpassword\s*(?::|=|\bis\b)\s*\S+/i,
  /\botp\s*(?::|=|\bis\b)\s*\d{4,8}\b/i,
  /\bone[- ]time\s+password\s*(?::|=|\bis\b)\s*\d{4,8}\b/i,
  /\bpin\s*(?::|=|\bis\b)\s*\d{4,6}\b/i,
  /\bcvv\s*(?::|=|\bis\b)\s*\d{3,4}\b/i,
  /\b(?:\d{4}[-\s]?){3}\d{4}\b/,
];

export function stripControlChars(str) {
  return String(str).replace(CONTROL_CHARS_RX, "");
}

export function detectPromptInjection(text, config) {
  const normalized = String(text || "").toLowerCase();
  const patterns = config.enums.promptInjectionPatterns || [];
  const matched = patterns.filter((p) => normalized.includes(p.toLowerCase()));
  return {
    detected: matched.length > 0,
    matchedPatterns: matched,
  };
}

export function detectSensitiveCredentials(text) {
  const raw = String(text || "");
  return CREDENTIAL_PATTERNS.some((rx) => rx.test(raw));
}

export function redactSensitiveCredentials(text) {
  let out = String(text || "");
  out = out.replace(/(\bpassword\s*(?::|=|\bis\b)\s*)\S+/gi, "$1[REDACTED]");
  out = out.replace(/(\botp\s*(?::|=|\bis\b)\s*)\d{4,8}\b/gi, "$1[REDACTED]");
  out = out.replace(/(\bone[- ]time\s+password\s*(?::|=|\bis\b)\s*)\d{4,8}\b/gi, "$1[REDACTED]");
  out = out.replace(/(\bpin\s*(?::|=|\bis\b)\s*)\d{4,6}\b/gi, "$1[REDACTED]");
  out = out.replace(/(\bcvv\s*(?::|=|\bis\b)\s*)\d{3,4}\b/gi, "$1[REDACTED]");
  out = out.replace(/\b(?:\d{4}[-\s]?){3}\d{4}\b/g, "[CARD-REDACTED]");
  return out;
}

export function validateInput(payload, config) {
  if (!payload || typeof payload !== "object") {
    const err = new Error("Request body must be a JSON object.");
    err.statusCode = 400;
    throw err;
  }

  if (typeof payload.text !== "string") {
    const err = new Error("Ticket text must be a string.");
    err.statusCode = 400;
    throw err;
  }

  const rawText = stripControlChars(payload.text).trim();
  if (!rawText) {
    const err = new Error("Ticket text is required.");
    err.statusCode = 400;
    throw err;
  }
  if (rawText.length > MAX_TEXT_LENGTH) {
    const err = new Error(`Ticket text exceeds maximum length of ${MAX_TEXT_LENGTH} characters.`);
    err.statusCode = 400;
    throw err;
  }

  let ticketId;
  if (payload.ticketId !== undefined && payload.ticketId !== null && payload.ticketId !== "") {
    if (typeof payload.ticketId !== "string") {
      const err = new Error("ticketId must be a string.");
      err.statusCode = 400;
      throw err;
    }
    const cleanId = stripControlChars(payload.ticketId).trim();
    if (!TICKET_ID_PATTERN.test(cleanId)) {
      const err = new Error("Invalid ticketId format (allowed: A-Z, a-z, 0-9, -, _; max 40 chars).");
      err.statusCode = 400;
      throw err;
    }
    ticketId = cleanId;
  } else {
    ticketId = `TKT-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  }

  const sensitiveDataDetected = detectSensitiveCredentials(rawText);
  const sanitizedText = redactSensitiveCredentials(rawText);
  const injection = detectPromptInjection(rawText, config);

  return {
    ticketId,
    rawText,
    sanitizedText,
    sensitiveDataDetected,
    injectionDetected: injection.detected,
    matchedInjectionPatterns: injection.matchedPatterns,
  };
}
