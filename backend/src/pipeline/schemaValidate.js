import { z } from "zod";
import { buildTemplateReply } from "./replyGenerator.js";

export function createTriageOutputSchema(config) {
  const { queues, urgency, actionStatus, categories, confidenceConfig } = config.enums;

  const confidenceSchema = confidenceConfig.integer
    ? z.number().int().min(confidenceConfig.min).max(confidenceConfig.max)
    : z.number().min(confidenceConfig.min).max(confidenceConfig.max);

  return z.object({
    ticketId: z.string().trim().min(1),
    category: z.enum(categories),
    urgency: z.enum(urgency),
    confidence: confidenceSchema,
    suggestedReply: z.string().trim().min(1),
    needsHuman: z.boolean(),
    escalationReason: z.string().nullable(),
    sources: z.array(z.enum(config.kbIds)),
    destinationQueue: z.enum(queues),
    missingFieldIds: z.array(z.string()),
    proposedAction: z.string().nullable(),
    actionStatus: z.enum(actionStatus),
    secondaryIntents: z
      .array(
        z.object({
          category: z.enum(categories),
          sourceId: z.enum(config.kbIds).nullable(),
        })
      )
      .optional()
      .default([]),
    deadlineAt: z.string().nullable().optional(),
    minutesToDeadline: z.number().nullable().optional(),
    deadlineEvidence: z.string().nullable().optional(),
    language: z.enum(["en", "hinglish", "hi"]).optional(),
  });
}

/**
 * Validates the canonical output schema with zod.
 * If invalid, attempts one deterministic repair/fallback before throwing.
 */
export function schemaValidate(candidate, decision, config) {
  const schema = createTriageOutputSchema(config);
  const first = schema.safeParse(candidate);
  if (first.success) {
    return { valid: true, output: first.data, retried: false };
  }

  // Retry once with safe canonical defaults
  const repaired = {
    ticketId: String(candidate?.ticketId || decision.ticketId),
    category: config.enums.categories.includes(candidate?.category)
      ? candidate.category
      : "general",
    urgency: config.enums.urgency.includes(candidate?.urgency)
      ? candidate.urgency
      : "medium",
    confidence: Math.min(
      config.enums.confidenceConfig.max,
      Math.max(config.enums.confidenceConfig.min, Number(candidate?.confidence) || 0)
    ),
    suggestedReply: buildTemplateReply(decision, config),
    needsHuman: Boolean(candidate?.needsHuman ?? true),
    escalationReason:
      candidate?.escalationReason ?? "Output schema validation required fallback repair.",
    sources: (candidate?.sources || []).filter((id) => config.kbIds.includes(id)),
    destinationQueue: config.enums.queues.includes(candidate?.destinationQueue)
      ? candidate.destinationQueue
      : config.routing.fallbackQueue,
    missingFieldIds: Array.isArray(candidate?.missingFieldIds)
      ? candidate.missingFieldIds
      : [],
    proposedAction: candidate?.proposedAction ?? null,
    actionStatus: config.enums.actionStatus.includes(candidate?.actionStatus)
      ? candidate.actionStatus
      : "none",
    secondaryIntents: Array.isArray(candidate?.secondaryIntents)
      ? candidate.secondaryIntents
      : [],
    deadlineAt: candidate?.deadlineAt ?? null,
    minutesToDeadline:
      typeof candidate?.minutesToDeadline === "number" ? candidate.minutesToDeadline : null,
    deadlineEvidence: candidate?.deadlineEvidence ?? null,
    language: ["en", "hinglish", "hi"].includes(candidate?.language)
      ? candidate.language
      : "en",
  };

  if (config.enums.confidenceConfig.integer) {
    repaired.confidence = Math.round(repaired.confidence);
  }

  const second = schema.parse(repaired);
  return {
    valid: true,
    output: second,
    retried: true,
    validationErrors: first.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
  };
}
