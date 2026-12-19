/**
 * Generates a concise 3-4 line plain-language decision summary deterministically
 * from decisionTrace, missing fields, deadline, SLA, and sentiment.
 */
export function buildDecisionSummary(record, slaInfo = null) {
  const out = record?.output || {};
  const trace = record?.audit?.decisionTrace || [];
  const fired = trace.find((r) => r.matched);
  const lines = [];

  if (fired) {
    const evidence = fired.evidence ? ` (${fired.evidence})` : "";
    lines.push(
      `Routed to ${out.destinationQueue.replaceAll("_", " ")} because ${fired.description}${evidence}.`
    );
  } else {
    lines.push(
      `Routed to ${out.destinationQueue.replaceAll("_", " ")} under category ${String(out.category || "unknown").replaceAll("_", " ")}.`
    );
  }

  if (Array.isArray(out.missingFieldIds) && out.missingFieldIds.length > 0) {
    lines.push(`Missing details requested: ${out.missingFieldIds.join(", ")}.`);
  } else {
    lines.push(`No required student fields are missing.`);
  }

  const parts = [];
  if (typeof out.minutesToDeadline === "number") {
    parts.push(
      out.minutesToDeadline <= 0
        ? "Deadline passed"
        : `Deadline in ~${Math.max(1, Math.round(out.minutesToDeadline))} min`
    );
  }
  const slaState = slaInfo?.slaState || record?.slaState;
  if (slaState) {
    parts.push(`SLA: ${slaState.replaceAll("_", " ")}`);
  }
  if (record?.sentiment && record.sentiment !== "neutral") {
    parts.push(`Tone: ${record.sentiment}`);
  }
  lines.push(parts.length > 0 ? parts.join(" · ") + "." : `Action status: ${out.actionStatus}.`);

  return lines.slice(0, 4);
}
