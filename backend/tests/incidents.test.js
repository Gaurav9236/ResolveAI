import test from "node:test";
import assert from "node:assert/strict";
import { resetIncidents, evaluateOutageSignal, getActiveIncident, resolveIncident } from "../src/incidents.js";
import { saveTicket, getTicket, resetStore } from "../src/store.js";
import { getSystemStatus, updateSystemStatus } from "../src/config.js";
import { runPipeline } from "../src/pipeline/runPipeline.js";

test.beforeEach(async () => {
  process.env.STORE_DRIVER = "memory";
  process.env.PERSIST_STORE = "false";
  process.env.INCIDENT_THRESHOLD = "3";
  process.env.INCIDENT_WINDOW_MIN = "10";
  resetIncidents();
  await resetStore();
  updateSystemStatus({ portalOutage: false, incidentId: null, severity: "none", source: "manual" });
});

async function makeAndRecord(ticketId, ownerId, text, now) {
  const { record } = await runPipeline({ ticketId, text }, { forceFallback: true, now });
  record.ownerId = ownerId;
  await saveTicket(record);
  return { record, evalRes: await evaluateOutageSignal(record, now) };
}

test("INC-1: 2 distinct outage tickets do NOT create an incident", async () => {
  const now = new Date("2026-12-19T12:00:00Z");
  await makeAndRecord("I-1", "U-1", "Portal is down with 503 error", now);
  const second = await makeAndRecord("I-2", "U-2", "Cannot log in, portal not loading", now);
  assert.equal(await getActiveIncident(), null);
  assert.equal(second.evalRes.distinctCount, 2);
  assert.equal(getSystemStatus().portalOutage, false);
});

test("INC-2: burst of 3 distinct outage tickets creates incident and links earlier tickets", async () => {
  const now = new Date("2026-12-19T12:00:00Z");
  await makeAndRecord("I-A", "U-1", "Portal is down", now);
  await makeAndRecord("I-B", "U-2", "Portal gives 503 error", now);
  const third = await makeAndRecord("I-C", "U-3", "Portal nahi chal raha", now);

  const active = await getActiveIncident();
  assert.ok(active);
  assert.equal(active.status, "open");
  assert.equal(active.source, "auto");
  assert.equal(third.evalRes.created, true);
  assert.deepEqual(active.ticketIds.sort(), ["I-A", "I-B", "I-C"]);
  assert.equal((await getTicket("I-A")).incidentId, active.id);
  assert.equal(getSystemStatus().portalOutage, true);
  assert.equal(getSystemStatus().source, "auto");
});

test("INC-3: one student sending 5 outage tickets does NOT create an incident (spam protection)", async () => {
  const now = new Date("2026-12-19T12:00:00Z");
  for (let i = 1; i <= 5; i++) {
    await makeAndRecord(`SPAM-${i}`, "SAME-USER", "Portal is down 503", now);
  }
  assert.equal(await getActiveIncident(), null);
  assert.equal(getSystemStatus().portalOutage, false);
});

test("INC-4: resolveIncident sets portalOutage false and marks linked tickets resolved_by_incident", async () => {
  const now = new Date("2026-12-19T12:00:00Z");
  await makeAndRecord("RES-1", "U-1", "Portal is down", now);
  await makeAndRecord("RES-2", "U-2", "Cannot log in to portal", now);
  await makeAndRecord("RES-3", "U-3", "Portal not loading", now);

  const active = await getActiveIncident();
  assert.ok(active);
  const resolved = await resolveIncident(active.id, "Restored after restart", { id: "ADM-1", name: "Admin", role: "admin" });
  assert.equal(resolved.status, "resolved");
  assert.equal(await getActiveIncident(), null);
  assert.equal(getSystemStatus().portalOutage, false);
  assert.equal((await getTicket("RES-1")).status, "resolved_by_incident");
  assert.equal((await getTicket("RES-2")).status, "resolved_by_incident");
  assert.equal((await getTicket("RES-3")).status, "resolved_by_incident");
});

test("INC-5: PAIRED — same ticket text BEFORE and AFTER incident gives different, correct results", async () => {
  const now = new Date("2026-12-19T12:00:00Z");
  const text = "I cannot log into the portal, page keeps crashing with an error";

  const before = await makeAndRecord("PAIR-PRE", "U-10", text, now);
  assert.equal(before.record.output.needsHuman, false);
  assert.deepEqual(before.record.output.missingFieldIds, ["student_id", "error_message"]);

  // Open auto incident via 2 more distinct reporters
  await makeAndRecord("PAIR-2", "U-11", "Portal is down", now);
  await makeAndRecord("PAIR-3", "U-12", "503 portal outage", now);
  assert.ok(await getActiveIncident());

  const after = await makeAndRecord("PAIR-POST", "U-13", text, now);
  assert.equal(after.record.output.needsHuman, true);
  assert.equal(after.record.output.destinationQueue, "it_support");
  assert.match(after.record.output.suggestedReply.toLowerCase(), /known issue/);
});

test("INC-6: non-outage tickets are unaffected when an incident is open", async () => {
  const now = new Date("2026-12-19T12:00:00Z");
  await makeAndRecord("O-1", "U-1", "Portal is down", now);
  await makeAndRecord("O-2", "U-2", "503 error", now);
  await makeAndRecord("O-3", "U-3", "Portal not loading", now);
  assert.ok(await getActiveIncident());

  const exam = await makeAndRecord("EX-1", "U-4", "How can I download my admit card?", now);
  assert.equal(exam.record.output.category, "examination");
  assert.equal(exam.record.output.destinationQueue, "examination_support");
  assert.equal(exam.record.output.needsHuman, false);
  assert.equal(exam.evalRes.matched, false);
});
