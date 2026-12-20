import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/server.js";
import { createMemoryStore } from "../src/db/memoryStore.js";
import { setActiveStore, getActiveStore } from "../src/store.js";
import { ensureSeedUsers, loginUser } from "../src/auth.js";

async function withApp(fn) {
  const prev = getActiveStore();
  const store = createMemoryStore({ persist: false, driverLabel: "memory" });
  await store.init();
  setActiveStore(store);
  await ensureSeedUsers(store);

  const app = createApp();
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  async function req(method, path, { token, body } = {}) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  }

  try {
    const revToken = (await loginUser("reviewer@resolveai.edu", "Resolve@2026", { store })).token;
    const admToken = (await loginUser("admin@resolveai.edu", "Admin@2026", { store })).token;
    await fn({ req, store, revToken, admToken });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    setActiveStore(prev);
  }
}

test("OPS-01: KPI math separates deflectionRate (auto/total) from resolvedRate (including human)", async () => {
  await withApp(async ({ req, revToken }) => {
    // 1 routine auto-resolved
    await req("POST", "/api/tickets", { body: { text: "How can I download my admit card?" } });
    // 1 duplicate payment (pending_approval)
    const dup = await req("POST", "/api/tickets", { body: { text: "I was charged twice TXN-2026-00111" } });
    // Approve dup -> now 1 auto-resolved, 1 human-approved => deflection=50%, resolved=100%
    await req("POST", `/api/tickets/${dup.json.output.ticketId}/review`, {
      token: revToken,
      body: { decision: "approve", reviewerNote: "Verified." },
    });

    const an = await req("GET", "/api/analytics", { token: revToken });
    assert.equal(an.json.totalTickets, 2);
    assert.equal(an.json.automatedCount, 1);
    assert.equal(an.json.deflectionRate, 50);
    assert.equal(an.json.resolvedTotalCount, 2);
    assert.equal(an.json.resolvedRate, 100);
  });
});

test("OPS-02: hideDemo=true excludes demo-tagged tickets from analytics", async () => {
  await withApp(async ({ req, revToken }) => {
    await req("POST", "/api/demo/1");
    await req("POST", "/api/tickets", { body: { text: "How can I download my admit card?" } });

    const allAn = await req("GET", "/api/analytics", { token: revToken });
    const noDemoAn = await req("GET", "/api/analytics?hideDemo=true", { token: revToken });
    assert.equal(allAn.json.totalTickets, 2);
    assert.equal(noDemoAn.json.totalTickets, 1);
  });
});

test("OPS-03: R2B_POLICY_QUESTION trace description is neutral on EXAM-01 ticket (no BILL-02 hardcode)", async () => {
  await withApp(async ({ req }) => {
    const t = await req("POST", "/api/tickets", { body: { text: "How can I download my admit card?" } });
    const r2b = t.json.audit.decisionTrace.find((r) => r.ruleId === "R2B_POLICY_QUESTION");
    assert.ok(r2b);
    assert.ok(!r2b.description.includes("BILL-02"), `Found hardcoded BILL-02 in: ${r2b.description}`);
  });
});

test("OPS-04: claim and release update soft lock, workload, and audit", async () => {
  await withApp(async ({ req, revToken }) => {
    const t = await req("POST", "/api/tickets", { body: { text: "I was charged twice" } });
    const tid = t.json.output.ticketId;

    const claimed = await req("POST", `/api/tickets/${tid}/claim`, { token: revToken });
    assert.equal(claimed.status, 200);
    assert.equal(claimed.json.assignedToName, "Aanya Sharma");

    const an1 = await req("GET", "/api/analytics", { token: revToken });
    assert.equal(an1.json.assignedCount, 1);

    const released = await req("POST", `/api/tickets/${tid}/release`, { token: revToken });
    assert.equal(released.status, 200);
    assert.equal(released.json.assignedTo, null);
  });
});

test("OPS-05: bulk action forbids approve/reject (403), allows reassign & request_info", async () => {
  await withApp(async ({ req, revToken }) => {
    const t1 = await req("POST", "/api/tickets", { body: { text: "I was charged twice" } });
    const tid1 = t1.json.output.ticketId;

    const forbidApprove = await req("POST", "/api/tickets/bulk", {
      token: revToken,
      body: { ticketIds: [tid1], action: "approve" },
    });
    assert.equal(forbidApprove.status, 403);

    const forbidReject = await req("POST", "/api/tickets/bulk", {
      token: revToken,
      body: { ticketIds: [tid1], action: "reject" },
    });
    assert.equal(forbidReject.status, 403);

    const okReassign = await req("POST", "/api/tickets/bulk", {
      token: revToken,
      body: { ticketIds: [tid1], action: "reassign", destinationQueue: "academic_support" },
    });
    assert.equal(okReassign.status, 200);
    assert.equal(okReassign.json.updatedCount, 1);

    const check = await req("GET", `/api/tickets/${tid1}`, { token: revToken });
    assert.equal(check.json.output.destinationQueue, "academic_support");
    assert.equal(check.json.output.actionStatus, "pending_approval"); // NEVER approved!
  });
});

test("OPS-06: mark-duplicate links without deleting or approving", async () => {
  await withApp(async ({ req, revToken }) => {
    const t1 = await req("POST", "/api/tickets", { body: { text: "I was charged twice" } });
    const t2 = await req("POST", "/api/tickets", { body: { text: "Charged twice again" } });
    const res = await req("POST", `/api/tickets/${t2.json.output.ticketId}/mark-duplicate`, {
      token: revToken,
      body: { duplicateOf: t1.json.output.ticketId },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.duplicateOf, t1.json.output.ticketId);
    assert.equal(res.json.output.actionStatus, "pending_approval");
  });
});

test("OPS-07: approval checklist is stored in audit entry", async () => {
  await withApp(async ({ req, revToken }) => {
    const t = await req("POST", "/api/tickets", { body: { text: "I was charged twice TXN-2026-88888" } });
    const tid = t.json.output.ticketId;

    const approved = await req("POST", `/api/tickets/${tid}/review`, {
      token: revToken,
      body: {
        decision: "approve",
        reviewerNote: "Checklist complete.",
        checklist: { referencePresent: true, identityVerified: true },
      },
    });
    assert.equal(approved.status, 200);

    const audit = await req("GET", `/api/audit?ticketId=${tid}`, { token: revToken });
    const ev = audit.json.audit.find((a) => a.stage === "reviewer_decision");
    assert.deepEqual(ev.details.checklist, { referencePresent: true, identityVerified: true });
  });
});
