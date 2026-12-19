import { loadConfig, getSystemStatus } from "../config.js";
import { validateInput } from "./validateInput.js";
import { llmExtract } from "./llmExtract.js";
import { kbSearch } from "./kbSearch.js";
import { evaluateRules } from "./rulesEngine.js";
import { generateReply } from "./replyGenerator.js";
import { runGuardrail } from "./guardrail.js";
import { schemaValidate } from "./schemaValidate.js";
import { createAuditEntry } from "./auditLog.js";
import { computeTicketStatus } from "./lifecycle.js";
import { deadlineExtract } from "./keywordExtract.js";

/**
 * Executes the full 8-stage deterministic triage pipeline:
 * 1. validateInput
 * 2. llmExtract (with keywordExtract fallback)
 * 3. kbSearch
 * 4. rulesEngine (pure function)
 * 5. replyGenerator (constrained to matched article, fallback to template)
 * 6. guardrail (forbidden phrase & credential request scan)
 * 7. schemaValidate (zod, retry once -> safe repair)
 * 8. auditLog at every stage
 */
export async function runPipeline(
  payload,
  {
    forceFallback = false,
    systemStatusOverride = null,
    knownFields = null,
    forceSensitiveFlag = false,
    isFollowUp = false,
    latestStudentMessage = null,
    now = new Date(),
  } = {}
) {
  const config = loadConfig();
  const systemStatus = systemStatusOverride
    ? { ...getSystemStatus(), ...systemStatusOverride }
    : getSystemStatus();
  const auditEntries = [];

  // Stage 1: Validate input
  const validated = validateInput(payload, config);
  auditEntries.push(
    createAuditEntry({
      ticketId: validated.ticketId,
      stage: "validate_input",
      status: validated.injectionDetected || validated.sensitiveDataDetected ? "flagged" : "ok",
      details: {
        injectionDetected: validated.injectionDetected,
        matchedInjectionPatterns: validated.matchedInjectionPatterns,
        sensitiveDataDetected: validated.sensitiveDataDetected,
        textLength: validated.sanitizedText.length,
      },
    })
  );

  // Stage 2: Extract signals (Groq JSON mode temp 0 -> keyword fallback)
  const extractRes = await llmExtract(validated.sanitizedText, config, { forceFallback });
  // Merge previously known fields from earlier turns without losing any valid value
  if (knownFields && typeof knownFields === "object") {
    const mergedFields = { ...knownFields };
    for (const [k, v] of Object.entries(extractRes.extraction.extractedFields || {})) {
      if (typeof v === "string" && v.trim().length > 0) {
        mergedFields[k] = v;
      }
    }
    extractRes.extraction.extractedFields = mergedFields;
    extractRes.extraction.presentFieldIds = Object.keys(mergedFields).filter(
      (k) => typeof mergedFields[k] === "string" && mergedFields[k].trim().length > 0
    );
  }
  // Always compute deadline with injected `now` for honest, deterministic countdowns
  extractRes.extraction.deadline = deadlineExtract(
    validated.sanitizedText,
    now,
    config.academicCalendar
  );

  auditEntries.push(
    createAuditEntry({
      ticketId: validated.ticketId,
      stage: "extract",
      status: "ok",
      details: {
        engineUsed: extractRes.engineUsed,
        model: extractRes.model || null,
        attempts: extractRes.attempts,
        category: extractRes.extraction.category,
        confidence: extractRes.extraction.confidence,
        presentFieldIds: extractRes.extraction.presentFieldIds,
      },
    })
  );

  // Stage 3: KB Search
  const kbResult = kbSearch(
    {
      category: extractRes.extraction.category,
      intent: extractRes.extraction.intent,
      rawText: validated.sanitizedText,
    },
    config
  );
  auditEntries.push(
    createAuditEntry({
      ticketId: validated.ticketId,
      stage: "kb_search",
      status: kbResult.primaryArticle ? "ok" : "no_match",
      details: {
        matchedArticleIds: kbResult.matchedArticleIds,
        primaryArticleId: kbResult.primaryArticle?.id || null,
      },
    })
  );

  // Stage 4: Pure deterministic rules engine
  const decision = evaluateRules({
    ticketId: validated.ticketId,
    extraction: extractRes.extraction,
    kbResult,
    rawText: validated.sanitizedText,
    systemStatus,
    config,
    injectionDetected: validated.injectionDetected,
    sensitiveDataDetected: validated.sensitiveDataDetected || forceSensitiveFlag,
    now,
  });
  auditEntries.push(
    createAuditEntry({
      ticketId: validated.ticketId,
      stage: "rules_engine",
      status: decision.needsHuman ? "escalated" : "ok",
      details: {
        destinationQueue: decision.destinationQueue,
        needsHuman: decision.needsHuman,
        urgency: decision.urgency,
        proposedAction: decision.proposedAction,
        actionStatus: decision.actionStatus,
        missingFieldIds: decision.missingFieldIds,
        technicalIncident: decision.flags.technicalIncident,
      },
    })
  );

  // Stage 5: Reply generator
  const decisionForReply = {
    ...decision,
    isFollowUp,
    latestStudentMessage,
  };
  const replyRes = await generateReply(decisionForReply, validated.sanitizedText, config, {
    forceFallback,
  });
  auditEntries.push(
    createAuditEntry({
      ticketId: validated.ticketId,
      stage: "reply_generator",
      status: "ok",
      details: {
        replySource: replyRes.replySource,
      },
    })
  );

  // Stage 6: Guardrail scan
  const guardRes = runGuardrail(replyRes.draftReply, decision, config);
  auditEntries.push(
    createAuditEntry({
      ticketId: validated.ticketId,
      stage: "guardrail",
      status: guardRes.triggered ? "blocked" : "ok",
      details: {
        triggered: guardRes.triggered,
        violations: guardRes.violations,
      },
    })
  );

  // Stage 7: Zod schema validation
  const candidateOutput = {
    ticketId: decision.ticketId,
    category: decision.category,
    urgency: decision.urgency,
    confidence: decision.confidence,
    suggestedReply: guardRes.suggestedReply,
    needsHuman: decision.needsHuman,
    escalationReason: decision.escalationReason,
    sources: decision.sources,
    destinationQueue: decision.destinationQueue,
    missingFieldIds: decision.missingFieldIds,
    proposedAction: decision.proposedAction,
    actionStatus: decision.actionStatus,
    secondaryIntents: decision.secondaryIntents || [],
    deadlineAt: decision.deadlineAt ?? null,
    minutesToDeadline: decision.minutesToDeadline ?? null,
    deadlineEvidence: decision.deadlineEvidence ?? null,
    language: decision.language || "en",
  };
  const validationRes = schemaValidate(candidateOutput, decision, config);
  auditEntries.push(
    createAuditEntry({
      ticketId: validated.ticketId,
      stage: "schema_validate",
      status: validationRes.retried ? "repaired" : "ok",
      details: {
        retried: validationRes.retried,
        validationErrors: validationRes.validationErrors || [],
      },
    })
  );

  const createdAtIso = new Date().toISOString();
  const lifecycleStatus = computeTicketStatus(validationRes.output);
  const record = {
    output: validationRes.output,
    status: lifecycleStatus,
    thread: [
      { role: "student", text: validated.sanitizedText, at: createdAtIso },
      { role: "agent", text: validationRes.output.suggestedReply, at: createdAtIso },
    ],
    audit: {
      engineUsed: extractRes.engineUsed,
      engineLabel: extractRes.engineUsed === "groq" ? "Groq" : "Fallback",
      replySource: replyRes.replySource,
      replySourceLabel: replyRes.replySource === "groq" ? "LLM" : "Template",
      replyGuardrailTriggered: guardRes.triggered,
      guardrailViolations: guardRes.violations,
      decisionTrace: decision.decisionTrace || [],
      urgencyCalculation: decision.urgencyCalculation || null,
      confidenceBreakdown: extractRes.extraction.confidenceBreakdown || null,
      injectionDetected: validated.injectionDetected,
      sensitiveDataRedacted: validated.sensitiveDataDetected,
      technicalIncident: decision.flags.technicalIncident,
      teamAuthoredPolicyUsed: decision.flags.teamAuthoredPolicyUsed,
      portalOutageActive: decision.flags.portalOutageActive,
      sanitizedText: validated.sanitizedText,
      extractedFields: extractRes.extraction.extractedFields || {},
      lifecycleStatus,
      createdAt: createdAtIso,
      reviews: [],
    },
  };

  return { record, auditEntries };
}
