import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/server.js";
import { resetLockouts, loginUser } from "../src/auth.js";

process.env.PERSIST_STORE = "false";
process.env.WEBHOOK_KEY = "test-webhook-secret";

const app = createApp();
const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}`;

const studentToken = (await loginUser("student@resolveai.edu", "Student@2026")).token;
const student2Token = (await loginUser("student2@resolveai.edu", "Student@2026")).token;
const reviewerToken = (await loginUser("reviewer@resolveai.edu", "Resolve@2026")).token;
const adminToken = (await loginUser("admin@resolveai.edu", "Admin@2026")).token;

test.after(() => {
  server.close();
});

async function req(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

test("Public endpoints work without token", async () => {
  assert.equal((await req("GET", "/api/health")).status, 200);
  assert.equal((await req("GET", "/api/kb")).status, 200);
  const created = await req("POST", "/api/tickets", {
    body: { ticketId: "SEC-PUB-1", text: "How can I download my admit card?" },
  });
  assert.equal(created.status, 201);
});

test("Webhook enforces x-webhook-key when WEBHOOK_KEY is set", async () => {
  const noKey = await req("POST", "/api/webhook/tickets", {
    body: { text: "How can I download my admit card?" },
  });
  assert.equal(noKey.status, 401);

  const wrongKey = await req("POST", "/api/webhook/tickets", {
    headers: { "x-webhook-key": "wrong" },
    body: { text: "How can I download my admit card?" },
  });
  assert.equal(wrongKey.status, 401);

  const ok = await req("POST", "/api/webhook/tickets", {
    headers: { "x-webhook-key": "test-webhook-secret" },
    body: { text: "How can I download my admit card?" },
  });
  assert.equal(ok.status, 201);
});

test("RBAC: GET /api/audit, /api/analytics require reviewer or admin; GET /api/tickets scopes students to own tickets", async () => {
  for (const path of ["/api/audit", "/api/analytics"]) {
    assert.equal((await req("GET", path)).status, 401, `${path} no token`);
    assert.equal((await req("GET", path, { token: studentToken })).status, 403, `${path} student`);
    assert.equal((await req("GET", path, { token: reviewerToken })).status, 200, `${path} reviewer`);
    assert.equal((await req("GET", path, { token: adminToken })).status, 200, `${path} admin`);
  }
  assert.equal((await req("GET", "/api/tickets")).status, 401);
  assert.equal((await req("GET", "/api/tickets", { token: studentToken })).status, 200);
  assert.equal((await req("GET", "/api/tickets", { token: reviewerToken })).status, 200);
  assert.equal((await req("GET", "/api/tickets", { token: adminToken })).status, 200);
});

test("Ownership: Student A cannot read or reply to Student B's ticket; reviewer reply visible in studentView", async () => {
  const created = await req("POST", "/api/tickets", {
    token: studentToken,
    body: { ticketId: "OWN-STU-A", text: "I was charged twice TXN-2026-12345" },
  });
  assert.equal(created.status, 201);
  assert.ok(created.json.studentView);
  // Internal fields must NEVER leak to students
  assert.equal(created.json.audit, undefined);
  assert.equal(created.json.studentView.confidence, undefined);
  assert.equal(created.json.studentView.decisionTrace, undefined);

  // Student B cannot view or reply to Student A's ticket
  assert.equal((await req("GET", "/api/tickets/OWN-STU-A", { token: student2Token })).status, 403);
  assert.equal(
    (await req("POST", "/api/tickets/OWN-STU-A/reply", {
      token: student2Token,
      body: { text: "sneaky reply" },
    })).status,
    403
  );

  // Student B's list must NOT contain Student A's ticket
  const listB = await req("GET", "/api/tickets", { token: student2Token });
  assert.ok(!listB.json.tickets.some((t) => t.ticketId === "OWN-STU-A"));

  // Reviewer approves with note -> Student A sees reviewer reply inside thread!
  const rev = await req("POST", "/api/tickets/OWN-STU-A/review", {
    token: reviewerToken,
    body: { decision: "approve", reviewerNote: "Refund verified by billing team." },
  });
  assert.equal(rev.status, 200);

  const viewA = await req("GET", "/api/tickets/OWN-STU-A", { token: studentToken });
  assert.equal(viewA.status, 200);
  assert.equal(viewA.json.studentView.status, "approved");
  assert.ok(
    viewA.json.studentView.thread.some(
      (m) => m.role === "reviewer" && m.text.includes("Refund verified by billing team.")
    )
  );
});

test("RBAC: POST /api/system-status, POST /api/store/reset, GET /api/tests/run are admin-only", async () => {
  // POST /api/system-status
  assert.equal((await req("POST", "/api/system-status", { body: { portalOutage: false } })).status, 401);
  assert.equal((await req("POST", "/api/system-status", { token: studentToken, body: { portalOutage: false } })).status, 403);
  assert.equal((await req("POST", "/api/system-status", { token: reviewerToken, body: { portalOutage: false } })).status, 403);
  assert.equal((await req("POST", "/api/system-status", { token: adminToken, body: { portalOutage: false } })).status, 200);

  // GET /api/tests/run
  assert.equal((await req("GET", "/api/tests/run")).status, 401);
  assert.equal((await req("GET", "/api/tests/run", { token: studentToken })).status, 403);
  assert.equal((await req("GET", "/api/tests/run", { token: reviewerToken })).status, 403);
  assert.equal((await req("GET", "/api/tests/run", { token: adminToken })).status, 200);

  // POST /api/store/reset
  assert.equal((await req("POST", "/api/store/reset")).status, 401);
  assert.equal((await req("POST", "/api/store/reset", { token: studentToken })).status, 403);
  assert.equal((await req("POST", "/api/store/reset", { token: reviewerToken })).status, 403);
  assert.equal((await req("POST", "/api/store/reset", { token: adminToken })).status, 200);
});

test("RBAC & Self-approval guard on POST /api/tickets/:id/review", async () => {
  // Reviewer submits a ticket
  const submitted = await req("POST", "/api/tickets", {
    token: reviewerToken,
    body: {
      ticketId: "SEC-SELF-1",
      text: "I was charged twice for tuition TXN-2026-44556",
    },
  });
  assert.equal(submitted.status, 201);

  // 401 no token
  assert.equal(
    (await req("POST", "/api/tickets/SEC-SELF-1/review", {
      body: { decision: "approve", reviewerNote: "ok" },
    })).status,
    401
  );

  // 403 student
  assert.equal(
    (await req("POST", "/api/tickets/SEC-SELF-1/review", {
      token: studentToken,
      body: { decision: "approve", reviewerNote: "ok" },
    })).status,
    403
  );

  // 403 reviewer self-approval blocked!
  assert.equal(
    (await req("POST", "/api/tickets/SEC-SELF-1/review", {
      token: reviewerToken,
      body: { decision: "approve", reviewerNote: "approving my own" },
    })).status,
    403
  );

  // 400 blank note rejected
  assert.equal(
    (await req("POST", "/api/tickets/SEC-SELF-1/review", {
      token: adminToken,
      body: { decision: "approve", reviewerNote: "   " },
    })).status,
    400
  );

  // 200 admin can approve reviewer's ticket & audit records reviewer.id
  const approved = await req("POST", "/api/tickets/SEC-SELF-1/review", {
    token: adminToken,
    body: { decision: "approve", reviewerNote: "verified by admin" },
  });
  assert.equal(approved.status, 200);
  assert.equal(approved.json.output.actionStatus, "approved");

  const auditRes = await req("GET", "/api/audit?ticketId=SEC-SELF-1", { token: adminToken });
  const decisionEvent = auditRes.json.audit.find((e) => e.stage === "reviewer_decision");
  assert.equal(decisionEvent.details.reviewer.id, "USR-ADM-01");
});

test("Input hardening: invalid ticketId param, non-string text, control chars stripped", async () => {
  const badParam = await req("GET", "/api/tickets/bad$id!", { token: adminToken });
  assert.equal(badParam.status, 400);

  const nonString = await req("POST", "/api/tickets", {
    body: { text: { hack: true } },
  });
  assert.equal(nonString.status, 400);

  const ctrl = await req("POST", "/api/tickets", {
    body: { ticketId: "SEC-CTRL-1", text: "How can I download\x00\x07 my admit card?" },
  });
  assert.equal(ctrl.status, 201);
  assert.ok(!ctrl.json.audit.sanitizedText.includes("\x00"));
  assert.ok(!ctrl.json.audit.sanitizedText.includes("\x07"));
});

test("Login lockout after 5 failed attempts for 5 minutes", async () => {
  resetLockouts();
  for (let i = 0; i < 4; i++) {
    assert.equal(await loginUser("student@resolveai.edu", "wrongpass"), null);
  }
  const fifth = await loginUser("student@resolveai.edu", "wrongpass");
  assert.equal(fifth?.locked, true);
  assert.ok(fifth.retryAfterSec > 0);
  // Even valid password is blocked while locked
  const duringLock = await loginUser("student@resolveai.edu", "Student@2026");
  assert.equal(duringLock?.locked, true);
  resetLockouts();
});
