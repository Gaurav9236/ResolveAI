import mongoose from "mongoose";

const { Schema } = mongoose;

const threadMessageSchema = new Schema(
  {
    role: { type: String, enum: ["student", "agent", "reviewer"], required: true },
    text: { type: String, required: true },
    at: { type: String, required: true },
    authorId: { type: String, default: null },
    authorName: { type: String, default: null },
  },
  { _id: false, strict: true }
);

const internalNoteSchema = new Schema(
  {
    id: { type: String, required: true },
    authorId: { type: String, default: null },
    authorName: { type: String, default: null },
    text: { type: String, required: true },
    at: { type: String, required: true },
  },
  { _id: false, strict: true }
);

const ticketSchema = new Schema(
  {
    ticketId: { type: String, required: true, unique: true, index: true },
    ownerId: { type: String, default: null },
    ownerName: { type: String, default: null },
    text: { type: String, required: true },
    output: { type: Schema.Types.Mixed, required: true },
    status: { type: String, required: true, default: "new" },
    urgency: { type: String, enum: ["low", "medium", "high", "critical"], required: true },
    category: { type: String, required: true },
    destinationQueue: { type: String, required: true },
    needsHuman: { type: Boolean, required: true, default: false },
    actionStatus: {
      type: String,
      enum: ["none", "pending_approval", "approved", "rejected"],
      required: true,
      default: "none",
    },
    minutesToDeadline: { type: Number, default: null },
    incidentId: { type: String, default: null },
    engine: { type: String, enum: ["groq", "fallback"], required: true, default: "fallback" },
    thread: { type: [threadMessageSchema], default: [] },
    audit: { type: Schema.Types.Mixed, default: {} },
    // Optional SLA, sentiment, private notes & reply tracking fields
    slaTargetMinutes: { type: Number, default: null },
    slaDueAt: { type: String, default: null },
    slaState: { type: String, default: null },
    firstReviewerReplyAt: { type: String, default: null },
    sentiment: { type: String, default: "neutral" },
    sentimentSignals: { type: [String], default: [] },
    internalNotes: { type: [internalNoteSchema], default: [] },
    studentRepliedAt: { type: String, default: null },
    studentHasUnreadReply: { type: Boolean, default: false },
    lastReviewerId: { type: String, default: null },
    lastReviewerName: { type: String, default: null },
    studentEscalated: { type: Boolean, default: false },
    studentResolved: { type: Boolean, default: false },
    studentFeedback: { type: Schema.Types.Mixed, default: null },
    isDemo: { type: Boolean, default: false },
    assignedTo: { type: String, default: null },
    assignedToName: { type: String, default: null },
    claimedAt: { type: String, default: null },
    duplicateOf: { type: String, default: null },
  },
  {
    collection: "tickets",
    strict: true,
    timestamps: true,
  }
);

ticketSchema.index({ ownerId: 1, createdAt: -1 });
ticketSchema.index({ needsHuman: 1, actionStatus: 1, createdAt: -1 });
ticketSchema.index({ status: 1 });
ticketSchema.index({ category: 1 });
ticketSchema.index({ incidentId: 1 });

// APPEND-ONLY audit log schema — only insert and read are exposed by the store.
const auditSchema = new Schema(
  {
    ticketId: { type: String, required: true },
    action: { type: String, required: true },
    stage: { type: String, required: true },
    status: { type: String, default: "ok" },
    actor: {
      id: { type: String, default: null },
      role: { type: String, default: null },
    },
    details: { type: Schema.Types.Mixed, default: {} },
    at: { type: Date, required: true, default: () => new Date() },
    timestamp: { type: String, required: true },
  },
  {
    collection: "audit",
    strict: true,
    versionKey: false,
  }
);
auditSchema.index({ ticketId: 1, at: -1 });
auditSchema.index({ timestamp: -1 });

const reviewSchema = new Schema(
  {
    ticketId: { type: String, required: true, index: true },
    reviewerId: { type: String, default: null },
    decision: { type: String, enum: ["approve", "reject", "request_info"], required: true },
    note: { type: String, required: true },
    at: { type: Date, required: true, default: () => new Date() },
  },
  {
    collection: "reviews",
    strict: true,
    versionKey: false,
  }
);
reviewSchema.index({ ticketId: 1, at: -1 });

const userSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    role: { type: String, enum: ["student", "reviewer", "admin"], required: true },
    salt: { type: String, required: true },
    passwordHash: { type: String, required: true },
    active: { type: Boolean, default: true },
    mustChangePassword: { type: Boolean, default: false },
    preferredLanguage: { type: String, enum: ["en", "hinglish", "hi"], default: "en" },
    notificationPrefs: { type: Schema.Types.Mixed, default: { inApp: true, email: true, sms: false } },
  },
  {
    collection: "users",
    strict: true,
    timestamps: true,
  }
);

const sessionSchema = new Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
  },
  {
    collection: "sessions",
    strict: true,
    versionKey: false,
  }
);
// Automatic TTL expiration for sessions
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const incidentUpdateSchema = new Schema(
  {
    message: { type: String, required: true },
    simulated: { type: Boolean, default: true },
    at: { type: String, required: true },
    by: { type: Schema.Types.Mixed, default: null },
  },
  { _id: false, strict: true }
);

const incidentSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    status: { type: String, enum: ["open", "resolved"], required: true, default: "open" },
    source: { type: String, default: "auto" },
    opened_at: { type: String, required: true },
    resolved_at: { type: String, default: null },
    ticketIds: { type: [String], default: [] },
    summary: { type: String, default: "" },
    updates: { type: [incidentUpdateSchema], default: [] },
  },
  {
    collection: "incidents",
    strict: true,
    versionKey: false,
  }
);
incidentSchema.index({ status: 1, opened_at: -1 });

const systemStatusSchema = new Schema(
  {
    _id: { type: String, required: true, default: "portal" },
    portalOutage: { type: Boolean, required: true, default: false },
    source: { type: String, default: "manual" },
    severity: { type: String, default: "none" },
    incidentId: { type: String, default: null },
    statusMessage: { type: String, default: "All student portal services are currently operational." },
    affectedSystems: { type: [String], default: [] },
    lastUpdated: { type: String, required: true },
  },
  {
    collection: "systemstatus",
    strict: true,
    versionKey: false,
  }
);

const counterSchema = new Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, required: true, default: 1000 },
  },
  {
    collection: "counters",
    strict: true,
    versionKey: false,
  }
);

const notificationSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    ticketId: { type: String, default: null },
    recipientId: { type: String, default: null },
    channel: { type: String, enum: ["in_app", "email", "sms"], required: true, default: "in_app" },
    to: { type: String, default: "" },
    subject: { type: String, required: true },
    body: { type: String, required: true },
    event: { type: String, required: true },
    simulated: { type: Boolean, default: true },
    read: { type: Boolean, default: false },
    at: { type: String, required: true },
  },
  {
    collection: "notifications",
    strict: true,
    versionKey: false,
  }
);
notificationSchema.index({ recipientId: 1, read: 1, at: -1 });
notificationSchema.index({ ticketId: 1, at: -1 });

/**
 * Registers strict Mongoose models on a specific mongoose Connection (so tests
 * and fallback logic can create isolated connections without colliding).
 */
export function registerModels(conn) {
  return {
    Ticket: conn.models.Ticket || conn.model("Ticket", ticketSchema),
    Audit: conn.models.Audit || conn.model("Audit", auditSchema),
    Review: conn.models.Review || conn.model("Review", reviewSchema),
    User: conn.models.User || conn.model("User", userSchema),
    Session: conn.models.Session || conn.model("Session", sessionSchema),
    Incident: conn.models.Incident || conn.model("Incident", incidentSchema),
    SystemStatus: conn.models.SystemStatus || conn.model("SystemStatus", systemStatusSchema),
    Counter: conn.models.Counter || conn.model("Counter", counterSchema),
    Notification: conn.models.Notification || conn.model("Notification", notificationSchema),
  };
}
