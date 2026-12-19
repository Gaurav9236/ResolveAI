import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SLA_PATH = path.resolve(__dirname, "../../shared/config/sla.json");

let cachedSla = null;
export function loadSlaConfig() {
  if (!cachedSla) {
    cachedSla = JSON.parse(fs.readFileSync(SLA_PATH, "utf8"));
  }
  return cachedSla;
}

/**
 * Pure, clock-injectable SLA calculation.
 * Never changes routing, needsHuman, or actionStatus.
 */
export function computeSla({
  queue = "general_review",
  urgency = "medium",
  createdAt = new Date().toISOString(),
  firstReviewerReplyAt = null,
  now = new Date(),
  slaConfig = loadSlaConfig(),
} = {}) {
  const baseMinutes =
    slaConfig?.queueTargetMinutes?.[queue] ?? slaConfig?.queueTargetMinutes?.general_review ?? 60;
  const multiplier = slaConfig?.urgencyMultiplier?.[urgency] ?? 1;
  const slaTargetMinutes = Math.max(1, Number((baseMinutes * multiplier).toFixed(2)));

  const createdMs = new Date(createdAt).getTime();
  const safeCreatedMs = Number.isFinite(createdMs) ? createdMs : new Date(now).getTime();
  const dueMs = safeCreatedMs + slaTargetMinutes * 60_000;
  const slaDueAt = new Date(dueMs).toISOString();

  if (firstReviewerReplyAt) {
    return {
      slaTargetMinutes,
      slaDueAt,
      slaState: "met",
      slaRemainingMinutes: 0,
    };
  }

  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const remainingMs = dueMs - nowMs;
  const slaRemainingMinutes = Math.round((remainingMs / 60_000) * 10) / 10;
  const atRiskThresholdMs = slaTargetMinutes * 60_000 * (slaConfig?.atRiskFraction ?? 0.25);

  let slaState = "ok";
  if (remainingMs <= 0) {
    slaState = "breached";
  } else if (remainingMs < atRiskThresholdMs) {
    slaState = "at_risk";
  }

  return {
    slaTargetMinutes,
    slaDueAt,
    slaState,
    slaRemainingMinutes,
  };
}
