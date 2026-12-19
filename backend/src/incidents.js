import { updateSystemStatus } from "./config.js";
import { getTicket, appendAudit, saveTicket } from "./store.js";
import { createAuditEntry } from "./pipeline/auditLog.js";

const OUTAGE_SIGNAL_RX =
  /\b(down|503|502|500|outage|cannot log in|can't log in|cannot log into|not loading|portal nahi chal raha|chal nahi raha)\b/i;

const signals = []; // { ticketId, ownerKey, text, timestamp }
const incidents = []; // { id, status, opened_at, resolved_at, ticketIds, summary, source, updates }
let incidentSeq = 1;

export function hasOutageSignal(text) {
  return OUTAGE_SIGNAL_RX.test(String(text || ""));
}

function getWindowMs() {
  const min = Number(process.env.INCIDENT_WINDOW_MIN) || 10;
  return min * 60_000;
}

function getThreshold() {
  return Number(process.env.INCIDENT_THRESHOLD) || 3;
}

export function resetIncidents() {
  signals.length = 0;
  incidents.length = 0;
  incidentSeq = 1;
}

export function getActiveIncident() {
  return incidents.find((i) => i.status === "open") || null;
}

export function listIncidents() {
  return [...incidents].sort((a, b) =>
    String(b.opened_at).localeCompare(String(a.opened_at))
  );
}

export function getIncident(id) {
  return incidents.find((i) => i.id === id) || null;
}

/**
 * Records an outage-matching ticket inside the sliding window.
 * Counts DISTINCT ownerIds (falling back to ticketId when unauthenticated),
 * so one student spamming cannot trigger an incident.
 */
export function evaluateOutageSignal(record, now = new Date()) {
  const text = record?.audit?.sanitizedText || "";
  if (!hasOutageSignal(text)) return { matched: false, incident: getActiveIncident() };

  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const ticketId = record.output.ticketId;
  // Distinct owner key so one student spamming 5 tickets counts as 1
  const ownerKey = record.ownerId ? `owner:${record.ownerId}` : `ticket:${ticketId}`;

  signals.push({ ticketId, ownerKey, text, timestamp: nowMs });

  // Prune signals outside sliding window
  const cutoff = nowMs - getWindowMs();
  while (signals.length > 0 && signals[0].timestamp < cutoff) {
    signals.shift();
  }

  const active = getActiveIncident();
  if (active) {
    if (!active.ticketIds.includes(ticketId)) {
      active.ticketIds.push(ticketId);
    }
    record.incidentId = active.id;
    record.audit.incidentId = active.id;
    saveTicket(record);
    return { matched: true, created: false, incident: active };
  }

  // Count distinct ownerKeys in current window
  const distinctOwners = new Set(signals.map((s) => s.ownerKey));
  if (distinctOwners.size < getThreshold()) {
    return { matched: true, created: false, incident: null, distinctCount: distinctOwners.size };
  }

  // Threshold crossed -> open a new auto incident and link all window tickets
  const id = `INC-AUTO-${String(incidentSeq++).padStart(3, "0")}`;
  const linkedTicketIds = [...new Set(signals.map((s) => s.ticketId))];
  const incident = {
    id,
    status: "open",
    source: "auto",
    opened_at: new Date(nowMs).toISOString(),
    resolved_at: null,
    ticketIds: linkedTicketIds,
    summary: `Portal incident detected (${distinctOwners.size} distinct reporters, ${linkedTicketIds.length} tickets in window).`,
    updates: [],
  };
  incidents.push(incident);

  // Link all earlier matching tickets (plus current) to this incident
  for (const tid of linkedTicketIds) {
    const t = tid === ticketId ? record : getTicket(tid);
    if (t) {
      t.incidentId = id;
      t.audit = t.audit || {};
      t.audit.incidentId = id;
      saveTicket(t);
    }
  }

  updateSystemStatus({
    portalOutage: true,
    severity: "high",
    incidentId: id,
    source: "auto",
    statusMessage: `Active portal incident (${id}): IT support is investigating. Known issue, no need to send more details.`,
  });

  appendAudit(
    createAuditEntry({
      ticketId,
      stage: "incident_opened",
      status: "open",
      details: {
        incidentId: id,
        source: "auto",
        distinctReporters: distinctOwners.size,
        linkedTickets: linkedTicketIds,
      },
    })
  );

  return { matched: true, created: true, incident };
}

export function postIncidentUpdate(incidentId, message, actor = null) {
  const incident = getIncident(incidentId);
  if (!incident) return null;
  const now = new Date().toISOString();
  const cleanMsg = String(message || "").trim();
  const entry = {
    message: cleanMsg,
    simulated: true,
    at: now,
    by: actor ? { id: actor.id, name: actor.name, role: actor.role } : null,
  };
  incident.updates.push(entry);

  for (const tid of incident.ticketIds) {
    const t = getTicket(tid);
    if (!t) continue;
    t.thread = Array.isArray(t.thread) ? t.thread : [];
    t.thread.push({
      role: "reviewer",
      text: `[Simulated Incident Update · ${incident.id}] ${cleanMsg}`,
      at: now,
    });
    saveTicket(t);
  }

  appendAudit(
    createAuditEntry({
      ticketId: incident.id,
      stage: "incident_update_posted",
      status: "simulated",
      details: {
        incidentId: incident.id,
        affectedTickets: incident.ticketIds.length,
        message: cleanMsg,
        simulated: true,
        actor: entry.by,
      },
    })
  );

  return incident;
}

export function resolveIncident(incidentId, note = "", actor = null) {
  const incident = getIncident(incidentId);
  if (!incident) return null;
  const now = new Date().toISOString();
  incident.status = "resolved";
  incident.resolved_at = now;
  const cleanNote = String(note || "Portal services have been restored.").trim();

  for (const tid of incident.ticketIds) {
    const t = getTicket(tid);
    if (!t) continue;
    t.status = "resolved_by_incident";
    t.audit = t.audit || {};
    t.audit.lifecycleStatus = "resolved_by_incident";
    t.audit.updatedAt = now;
    t.thread = Array.isArray(t.thread) ? t.thread : [];
    t.thread.push({
      role: "reviewer",
      text: `[Simulated Incident Resolved · ${incident.id}] ${cleanNote}`,
      at: now,
    });
    saveTicket(t);
  }

  updateSystemStatus({
    portalOutage: false,
    severity: "none",
    incidentId: null,
    source: "auto",
    statusMessage: "All student portal services are currently operational.",
  });

  appendAudit(
    createAuditEntry({
      ticketId: incident.id,
      stage: "incident_resolved",
      status: "resolved",
      details: {
        incidentId: incident.id,
        affectedTickets: incident.ticketIds.length,
        note: cleanNote,
        actor: actor ? { id: actor.id, name: actor.name, role: actor.role } : null,
      },
    })
  );

  return incident;
}
