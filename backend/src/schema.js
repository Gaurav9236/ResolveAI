import { z } from "zod";

export function createExtractionSchema(config) {
  const { categories, urgency, confidenceConfig } = config.enums;
  const fieldIds = Object.keys(config.requiredFields.fields);

  const confidenceSchema = confidenceConfig.integer
    ? z.number().int().min(confidenceConfig.min).max(confidenceConfig.max)
    : z.number().min(confidenceConfig.min).max(confidenceConfig.max);

  const extractedFieldsShape = {};
  for (const id of fieldIds) {
    extractedFieldsShape[id] = z.string().trim().min(1).nullable().optional();
  }

  return z.object({
    category: z.enum(categories),
    intent: z.string().trim().min(1).max(160),
    matchedArticleId: z.string().trim().nullable().optional(),
    urgencySignals: z.array(z.string().trim().min(1)).default([]),
    suggestedUrgency: z.enum(urgency).default("medium"),
    confidence: confidenceSchema,
    presentFieldIds: z.array(z.string()).default([]),
    extractedFields: z.object(extractedFieldsShape).default({}),
    draftReply: z.string().trim().min(1).max(1500),
    isPersistentLockout: z.boolean().optional().default(false),
    admitCardUnavailable: z.boolean().optional().default(false),
  });
}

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
  });
}
