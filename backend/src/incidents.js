import { updateSystemStatus } from "./config.js";
import {
  getActiveStore,
  getTicket,
  appendAudit,
  saveTicket,
  nextIncidentId,
} from "./store.js";
import { createAuditEntry } from "./pipeline/auditLog.js";

const OUTAGE_SIGNAL_RX =
  /\b(down|503|502|500|outage|cannot log in|can't log in|cannot log into|not loading|portal nahi chal raha|chal nahi raha)\b/i;

// Sliding-window outage signal tracker stays in memory for fast burst detection
const signals = []; // { ticketId, ownerKey, text, timestamp }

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
}

export async function getActiveIncident() {
  return getActiveStore().getActiveIncident();
}

export async function listIncidents() {
  return getActiveStore().listIncidents();
}

export async function getIncident(id) {
  return getActiveStore().getIncident(id);
}

/**
 * Records an outage-matching ticket inside the sliding window.
 * Counts DISTINCT ownerIds (falling back to ticketId when unauthenticated),
 * so one student spamming cannot trigger an incident.
 */
export async function evaluateOutageSignal(record, now = new Date()) {
  const text = record?.audit?.sanitizedText || "";
  if (!hasOutageSignal(text)) {
    return { matched: false, incident: await getActiveIncident() };
  }

  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const ticketId = record.output.ticketId;
  const ownerKey = record.ownerId ? `owner:${record.ownerId}` : `ticket:${ticketId}`;

  signals.push({ ticketId, ownerKey, text, timestamp: nowMs });

  const cutoff = nowMs - getWindowMs();
  while (signals.length > 0 && signals[0].timestamp < cutoff) {
    signals.shift();
  }

  const store = getActiveStore();
  const active = await store.getActiveIncident();
  if (active) {
    if (!active.ticketIds.includes(ticketId)) {
      active.ticketIds.push(ticketId);
      await store.saveIncident(active);
    }
    record.incidentId = active.id;
    record.audit.incidentId = active.id;
    await saveTicket(record);
    return { matched: true, created: false, incident: active };
  }

  const distinctOwners = new Set(signals.map((s) => s.ownerKey));
  if (distinctOwners.size < getThreshold()) {
    return { matched: true, created: false, incident: null, distinctCount: distinctOwners.size };
  }

  const id = await nextIncidentId();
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
  await store.saveIncident(incident);

  for (const tid of linkedTicketIds) {
    const t = tid === ticketId ? record : await getTicket(tid);
    if (t) {
      t.incidentId = id;
      t.audit = t.audit || {};
      t.audit.incidentId = id;
      await saveTicket(t);
    }
  }

  const statusPatch = {
    portalOutage: true,
    severity: "high",
    incidentId: id,
    source: "auto",
    statusMessage: `Active portal incident (${id}): IT support is investigating. Known issue, no need to send more details.`,
  };
  await store.updateSystemStatus(statusPatch);
  updateSystemStatus(statusPatch);

  await appendAudit(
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

export async function postIncidentUpdate(incidentId, message, actor = null) {
  const store = getActiveStore();
  const incident = await store.getIncident(incidentId);
  if (!incident) return null;
  const now = new Date().toISOString();
  const cleanMsg = String(message || "").trim();
  const entry = {
    message: cleanMsg,
    simulated: true,
    at: now,
    by: actor ? { id: actor.id, name: actor.name, role: actor.role } : null,
  };
  incident.updates = Array.isArray(incident.updates) ? incident.updates : [];
  incident.updates.push(entry);
  await store.saveIncident(incident);

  for (const tid of incident.ticketIds) {
    const t = await getTicket(tid);
    if (!t) continue;
    t.thread = Array.isArray(t.thread) ? t.thread : [];
    t.thread.push({
      role: "reviewer",
      text: `[Simulated Incident Update · ${incident.id}] ${cleanMsg}`,
      at: now,
    });
    await saveTicket(t);
  }

  await appendAudit(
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

export async function resolveIncident(incidentId, note = "", actor = null) {
  const store = getActiveStore();
  const incident = await store.getIncident(incidentId);
  if (!incident) return null;
  const now = new Date().toISOString();
  incident.status = "resolved";
  incident.resolved_at = now;
  const cleanNote = String(note || "Portal services have been restored.").trim();
  await store.saveIncident(incident);

  for (const tid of incident.ticketIds) {
    const t = await getTicket(tid);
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
    await saveTicket(t);
  }

  const statusPatch = {
    portalOutage: false,
    severity: "none",
    incidentId: null,
    source: "auto",
    statusMessage: "All student portal services are currently operational.",
  };
  await store.updateSystemStatus(statusPatch);
  updateSystemStatus(statusPatch);

  await appendAudit(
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
