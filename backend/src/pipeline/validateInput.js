import crypto from "node:crypto";
import { detectPromptInjection, detectSensitiveCredentials, redactSensitiveCredentials } from "../guardrails.js";

const MAX_TEXT_LENGTH = 4000;

export function validateInput(payload, config) {
  if (!payload || typeof payload !== "object") {
    const err = new Error("Request body must be a JSON object.");
    err.statusCode = 400;
    throw err;
  }

  const rawText = typeof payload.text === "string" ? payload.text.trim() : "";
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

  const providedId = typeof payload.ticketId === "string" ? payload.ticketId.trim() : "";
  const ticketId = providedId || `TKT-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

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
