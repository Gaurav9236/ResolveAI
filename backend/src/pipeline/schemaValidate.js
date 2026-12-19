import { createTriageOutputSchema } from "../schema.js";
import { buildTemplateReply } from "./replyGenerator.js";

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
