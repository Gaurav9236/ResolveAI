import crypto from "node:crypto";
import { loadConfig, getSystemStatus } from "./config.js";
import { createTriageOutputSchema } from "./schema.js";
import {
  detectPromptInjection,
  detectSensitiveCredentials,
  redactSensitiveCredentials,
  filterValidSources,
  sanitizeSuggestedReply,
  buildSafeFallbackReply,
} from "./guardrails.js";
import { decideTicketOutcome } from "./rulesEngine.js";
import { extractTicketSignals } from "./groqExtractor.js";
import { classifyWithFallback } from "./fallbackClassifier.js";

function makeTicketId(providedId) {
  if (typeof providedId === "string" && providedId.trim().length > 0) {
    return providedId.trim();
  }
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `TKT-${suffix}`;
}

export async function triageTicket({ ticketId, text, forceFallback = false }) {
  const config = loadConfig();
  const systemStatus = getSystemStatus();
  const resolvedTicketId = makeTicketId(ticketId);
  const rawInput = String(text || "").trim();

  if (!rawInput) {
    throw new Error("Ticket text is required.");
  }

  // Redact any accidentally pasted credentials before sending anywhere
  const sensitiveDataShared = detectSensitiveCredentials(rawInput);
  const sanitizedInput = redactSensitiveCredentials(rawInput);
  const injection = detectPromptInjection(rawInput, config);

  // Step 1: Extract only (Groq with retry -> deterministic fallback)
  let extractionResult;
  if (forceFallback) {
    extractionResult = {
      extraction: classifyWithFallback(sanitizedInput, config),
      engineUsed: "fallback_forced",
      attempts: 0,
    };
  } else {
    extractionResult = await extractTicketSignals(sanitizedInput, config);
  }

  // Step 2: Deterministic rules engine decides everything
  const decision = decideTicketOutcome({
    ticketId: resolvedTicketId,
    extraction: extractionResult.extraction,
    rawText: sanitizedInput,
    systemStatus,
    config,
    injectionDetected: injection.detected,
    sensitiveDataShared,
  });

  // Step 3: Post-processing guardrail on suggestedReply
  const replyCheck = sanitizeSuggestedReply(
    extractionResult.extraction.draftReply,
    decision,
    config
  );

  // Step 4: Assemble exact canonical output schema
  const rawOutput = {
    ticketId: decision.ticketId,
    category: decision.category,
    urgency: decision.urgency,
    confidence: decision.confidence,
    suggestedReply: replyCheck.reply,
    needsHuman: decision.needsHuman,
    escalationReason: decision.escalationReason,
    sources: filterValidSources(decision.sources, config),
    destinationQueue: decision.destinationQueue,
    missingFieldIds: decision.missingFieldIds,
    proposedAction: decision.proposedAction,
    actionStatus: decision.actionStatus,
  };

  const outputSchema = createTriageOutputSchema(config);
  const parsedOutput = outputSchema.safeParse(rawOutput);

  let finalOutput;
  if (parsedOutput.success) {
    finalOutput = parsedOutput.data;
  } else {
    // Safety fallback if schema validation somehow fails
    finalOutput = outputSchema.parse({
      ...rawOutput,
      suggestedReply: buildSafeFallbackReply(decision, config),
      sources: filterValidSources(decision.sources, config),
      destinationQueue: config.routing.fallbackQueue,
      needsHuman: true,
    });
  }

  return {
    output: finalOutput,
    audit: {
      engineUsed: extractionResult.engineUsed,
      model: extractionResult.model || null,
      attempts: extractionResult.attempts,
      replyGuardrailTriggered: replyCheck.rewritten,
      blockedReasons: replyCheck.blockedReasons,
      injectionDetected: injection.detected,
      matchedInjectionPatterns: injection.matchedPatterns,
      sensitiveDataRedacted: sensitiveDataShared,
      portalOutageActive: Boolean(systemStatus.portalOutage),
      teamAuthoredPolicyUsed: Boolean(decision.meta?.teamAuthoredPolicyUsed),
      sanitizedText: sanitizedInput,
      createdAt: new Date().toISOString(),
      extractedFields: extractionResult.extraction.extractedFields || {},
    },
  };
}
