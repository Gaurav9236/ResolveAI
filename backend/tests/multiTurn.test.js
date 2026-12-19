import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/server.js";
import { loginUser } from "../src/auth.js";

process.env.PERSIST_STORE = "false";

const app = createApp();
const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}`;
const adminToken = (await loginUser("admin@resolveai.edu", "Admin@2026")).token;

test.after(() => {
  server.close();
});

async function req(method, path, { token, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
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

test("MT-1: Registration missing fields -> student replies STU-10482, error ERR-REG-403", async () => {
  const create = await req("POST", "/api/tickets", {
    body: { ticketId: "MT-REG-1", text: "My registration is not working" },
  });
  assert.equal(create.status, 201);
  assert.equal(create.json.status, "waiting_for_information");
  assert.deepEqual(create.json.output.missingFieldIds, ["student_id", "error_message"]);

  const reply = await req("POST", "/api/tickets/MT-REG-1/reply", {
    body: { text: "STU-10482, error: ERR-REG-403" },
  });
  assert.equal(reply.status, 200);
  assert.equal(reply.json.output.ticketId, "MT-REG-1");
  assert.equal(reply.json.output.destinationQueue, "registration_support");
  assert.deepEqual(reply.json.output.missingFieldIds, []);
  assert.equal(reply.json.status, "ai_resolved");
  assert.match(reply.json.output.suggestedReply, /STU-10482/);
  assert.match(reply.json.output.suggestedReply, /ERR-REG-403/);
});

test("MT-2: Duplicate payment missing ref -> student adds TXN-2026-00123 (masked, stays pending_approval)", async () => {
  const create = await req("POST", "/api/tickets", {
    body: { ticketId: "MT-DUP-1", text: "I was charged twice for tuition" },
  });
  assert.equal(create.status, 201);
  assert.equal(create.json.output.actionStatus, "pending_approval");
  assert.equal(create.json.status, "pending_human_review");
  assert.deepEqual(create.json.output.missingFieldIds, ["transaction_reference"]);

  const reply = await req("POST", "/api/tickets/MT-DUP-1/reply", {
    body: { text: "Here is my ref TXN-2026-00123" },
  });
  assert.equal(reply.status, 200);
  assert.equal(reply.json.output.actionStatus, "pending_approval"); // NEVER auto-approved!
  assert.equal(reply.json.status, "pending_human_review");
  assert.deepEqual(reply.json.output.missingFieldIds, []);
  assert.equal(reply.json.audit.extractedFields.transaction_reference, "TXN-2026-00123");
  // Masked in suggestedReply — full TXN must NEVER be echoed back!
  assert.match(reply.json.output.suggestedReply, /TXN-\*{4}0123/);
  assert.ok(!reply.json.output.suggestedReply.includes("TXN-2026-00123"));
});

test("MT-3: Student replies with wrong format -> missingFieldIds remain populated", async () => {
  await req("POST", "/api/tickets", {
    body: { ticketId: "MT-BAD-1", text: "My registration is not working" },
  });
  const reply = await req("POST", "/api/tickets/MT-BAD-1/reply", {
    body: { text: "not sure, maybe abc" },
  });
  assert.equal(reply.status, 200);
  assert.equal(reply.json.status, "waiting_for_information");
  assert.deepEqual(reply.json.output.missingFieldIds, ["student_id", "error_message"]);
});

test("MT-4: Student replies with an OTP -> redacted in thread & escalated", async () => {
  await req("POST", "/api/tickets", {
    body: { ticketId: "MT-OTP-1", text: "My registration is not working" },
  });
  const reply = await req("POST", "/api/tickets/MT-OTP-1/reply", {
    body: { text: "my OTP is 987654" },
  });
  assert.equal(reply.status, 200);
  assert.equal(reply.json.output.needsHuman, true);
  assert.equal(reply.json.status, "escalated");
  const studentMsg = reply.json.thread.filter((m) => m.role === "student").at(-1);
  assert.ok(!studentMsg.text.includes("987654"));
  assert.ok(!reply.json.output.suggestedReply.includes("987654"));
});

test("MT-5: Student replies twice -> fields accumulate progressively across turns", async () => {
  await req("POST", "/api/tickets", {
    body: { ticketId: "MT-TWO-1", text: "My registration is not working" },
  });
  const r1 = await req("POST", "/api/tickets/MT-TWO-1/reply", {
    body: { text: "My id is STU-20419" },
  });
  assert.deepEqual(r1.json.output.missingFieldIds, ["error_message"]);
  assert.equal(r1.json.status, "waiting_for_information");

  const r2 = await req("POST", "/api/tickets/MT-TWO-1/reply", {
    body: { text: "error: ERR-REG-901" },
  });
  assert.deepEqual(r2.json.output.missingFieldIds, []);
  assert.equal(r2.json.status, "ai_resolved");
  assert.equal(r2.json.thread.length, 6); // 3 student + 3 agent messages
});

test("MT-6: Audit log records student_replied, re_analyzed, and field received: transaction_reference", async () => {
  await req("POST", "/api/tickets", {
    body: { ticketId: "MT-AUD-1", text: "I was charged twice for tuition" },
  });
  await req("POST", "/api/tickets/MT-AUD-1/reply", {
    body: { text: "TXN-2026-55678" },
  });
  const auditRes = await req("GET", "/api/audit?ticketId=MT-AUD-1", { token: adminToken });
  const stages = auditRes.json.audit.map((a) => a.stage);
  assert.ok(stages.includes("student_replied"));
  assert.ok(stages.includes("re_analyzed"));
  assert.ok(stages.includes("field received: transaction_reference"));
});

test("MT-7: Same ticketId preserved & lastDiff records before/after missingFieldIds and status", async () => {
  await req("POST", "/api/tickets", {
    body: { ticketId: "MT-DIFF-1", text: "My registration is not working" },
  });
  const r = await req("POST", "/api/tickets/MT-DIFF-1/reply", {
    body: { text: "STU-10482 error: ERR-REG-403" },
  });
  assert.equal(r.json.output.ticketId, "MT-DIFF-1");
  assert.equal(r.json.audit.lastDiff.before.status, "waiting_for_information");
  assert.equal(r.json.audit.lastDiff.after.status, "ai_resolved");
  assert.deepEqual(r.json.audit.lastDiff.before.missingFieldIds, ["student_id", "error_message"]);
  assert.deepEqual(r.json.audit.lastDiff.after.missingFieldIds, []);
});

test("MT-8: Reviewer approval after student reply updates status to approved and appends reviewer message", async () => {
  await req("POST", "/api/tickets", {
    body: { ticketId: "MT-REV-1", text: "I was charged twice for tuition" },
  });
  await req("POST", "/api/tickets/MT-REV-1/reply", {
    body: { text: "TXN-2026-00999" },
  });
  const approved = await req("POST", "/api/tickets/MT-REV-1/review", {
    token: adminToken,
    body: { decision: "approve", reviewerNote: "Duplicate verified and approved." },
  });
  assert.equal(approved.status, 200);
  assert.equal(approved.json.status, "approved");
  assert.equal(approved.json.output.actionStatus, "approved");
  assert.ok(approved.json.thread.some((m) => m.role === "reviewer" && m.text.includes("Duplicate verified")));
});
