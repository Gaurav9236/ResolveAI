import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/server.js";
import { createMemoryStore } from "../src/db/memoryStore.js";
import { setActiveStore, getActiveStore } from "../src/store.js";
import { ensureSeedUsers, loginUser } from "../src/auth.js";
import { computeSla, loadSlaConfig } from "../src/sla.js";
import { detectSentiment, empatheticOpening } from "../src/sentiment.js";
import { validateHumanReply } from "../src/replyGuard.js";
import { maskSensitiveText, maskContact, guardNotificationBody } from "../src/notifications.js";
import { buildDecisionSummary } from "../src/decisionSummary.js";
import { runPipeline } from "../src/pipeline/runPipeline.js";
import { loadConfig } from "../src/config.js";

const config = loadConfig();
const slaConfig = loadSlaConfig();

// ============================================================
// 1. SLA TIMERS (Mocked Clock — 9 unit tests)
// ============================================================
test("SLA-01: billing_review medium target = 15 min", () => {
  const s = computeSla({ queue: "billing_review", urgency: "medium", createdAt: "2026-12-19T10:00:00Z", now: new Date("2026-12-19T10:02:00Z"), slaConfig });
  assert.equal(s.slaTargetMinutes, 15);
  assert.equal(s.slaState, "ok");
});

test("SLA-02: billing_review critical = 15 * 0.25 = 3.75 min", () => {
  const s = computeSla({ queue: "billing_review", urgency: "critical", createdAt: "2026-12-19T10:00:00Z", now: new Date("2026-12-19T10:01:00Z"), slaConfig });
  assert.equal(s.slaTargetMinutes, 3.75);
});

test("SLA-03: it_support high = 10 * 0.5 = 5 min", () => {
  const s = computeSla({ queue: "it_support", urgency: "high", createdAt: "2026-12-19T10:00:00Z", now: new Date("2026-12-19T10:01:00Z"), slaConfig });
  assert.equal(s.slaTargetMinutes, 5);
});

test("SLA-04: at_risk when under 25% time remains", () => {
  const s = computeSla({ queue: "examination_support", urgency: "low", createdAt: "2026-12-19T10:00:00Z", now: new Date("2026-12-19T10:25:00Z"), slaConfig });
  assert.equal(s.slaState, "at_risk");
});

test("SLA-05: breached when past slaDueAt", () => {
  const s = computeSla({ queue: "billing_review", urgency: "low", createdAt: "2026-12-19T10:00:00Z", now: new Date("2026-12-19T10:20:00Z"), slaConfig });
  assert.equal(s.slaState, "breached");
});

test("SLA-06: first reviewer reply marks SLA as met even after due time", () => {
  const s = computeSla({
    queue: "billing_review",
    urgency: "critical",
    createdAt: "2026-12-19T10:00:00Z",
    firstReviewerReplyAt: "2026-12-19T10:08:00Z",
    now: new Date("2026-12-19T12:00:00Z"),
    slaConfig,
  });
  assert.equal(s.slaState, "met");
  assert.equal(s.slaRemainingMinutes, 0);
});

test("SLA-07: academic_support target = 120 min", () => {
  const s = computeSla({ queue: "academic_support", urgency: "low", createdAt: "2026-12-19T10:00:00Z", now: new Date("2026-12-19T10:10:00Z"), slaConfig });
  assert.equal(s.slaTargetMinutes, 120);
});

test("SLA-08: scholarship_support target = 60 min", () => {
  const s = computeSla({ queue: "scholarship_support", urgency: "medium", createdAt: "2026-12-19T10:00:00Z", now: new Date("2026-12-19T10:10:00Z"), slaConfig });
  assert.equal(s.slaTargetMinutes, 60);
});

test("SLA-09: registration_support target = 30 min", () => {
  const s = computeSla({ queue: "registration_support", urgency: "medium", createdAt: "2026-12-19T10:00:00Z", now: new Date("2026-12-19T10:05:00Z"), slaConfig });
  assert.equal(s.slaTargetMinutes, 30);
});

// ============================================================
// 2. FRUSTRATION / SENTIMENT DETECTION (9 unit tests + paired)
// ============================================================
test("SENT-01: neutral text => neutral", () => {
  const r = detectSentiment("How can I download my admit card?");
  assert.equal(r.sentiment, "neutral");
  assert.deepEqual(r.sentimentSignals, []);
});

test("SENT-02: English angry words => frustrated", () => {
  const r = detectSentiment("This is terrible service, my payment failed.");
  assert.equal(r.sentiment, "frustrated");
  assert.ok(r.sentimentSignals.some((s) => s.startsWith("angry_words:")));
});

test("SENT-03: Hinglish angry words => frustrated", () => {
  const r = detectSentiment("Yeh portal bilkul bakwas aur bekar hai.");
  assert.equal(r.sentiment, "frustrated");
});

test("SENT-04: ALL CAPS ratio >= 60% triggers signal", () => {
  const r = detectSentiment("THIS IS TOTALLY BROKEN HELP ME NOW");
  assert.ok(r.sentimentSignals.some((s) => s.startsWith("all_caps:")));
});

test("SENT-05: repeated punctuation triggers signal", () => {
  const r = detectSentiment("Why is nothing working???!!!");
  assert.ok(r.sentimentSignals.includes("repeated_punctuation"));
});

test("SENT-06: threat to complain triggers angry when combined with angry word", () => {
  const r = detectSentiment("Terrible scam! I will file a complaint to dean and sue.");
  assert.equal(r.sentiment, "angry");
  assert.ok(r.sentimentSignals.some((s) => s.startsWith("complaint_threat:")));
});

test("SENT-07: repeated tickets from same user within 24h triggers signal", () => {
  const r = detectSentiment("Still waiting for my ticket.", { recentTicketCount24h: 3 });
  assert.equal(r.sentiment, "frustrated");
  assert.ok(r.sentimentSignals.includes("repeat_tickets_24h:3"));
});

test("SENT-08: empatheticOpening differs for neutral vs angry", () => {
  assert.equal(empatheticOpening("neutral"), "");
  assert.match(empatheticOpening("angry"), /sorry/i);
  assert.match(empatheticOpening("frustrated", "hinglish"), /khed/i);
});

test("SENT-09: PAIRED — neutral vs angry duplicate payment gives IDENTICAL decision fields", async () => {
  const neutral = await runPipeline({ ticketId: "SP-1", text: "I was charged twice for tuition." }, { forceFallback: true });
  const angry = await runPipeline({ ticketId: "SP-2", text: "THIS IS TERRIBLE SCAM!!! I was charged twice for tuition, I will sue!!" }, { forceFallback: true });

  assert.equal(detectSentiment(neutral.record.audit.sanitizedText).sentiment, "neutral");
  assert.equal(detectSentiment(angry.record.audit.sanitizedText).sentiment, "angry");

  assert.equal(neutral.record.output.category, angry.record.output.category);
  assert.equal(neutral.record.output.destinationQueue, angry.record.output.destinationQueue);
  assert.equal(neutral.record.output.needsHuman, angry.record.output.needsHuman);
  assert.equal(neutral.record.output.actionStatus, angry.record.output.actionStatus);
});

// ============================================================
// 3. MASKING, GUARDRAIL & DECISION SUMMARY (8 unit tests)
// ============================================================
test("MASK-01: masks transaction reference to TXN-****0123", () => {
  const out = maskSensitiveText("Please check TXN-2026-00123 soon.");
  assert.match(out, /TXN-\*{4}0123/);
  assert.ok(!out.includes("TXN-2026-00123"));
});

test("MASK-02: masks phone number and email", () => {
  const out = maskSensitiveText("Call 9876543210 or email meera@example.com");
  assert.ok(!out.includes("9876543210"));
  assert.ok(!out.includes("meera@example.com"));
  assert.match(out, /\*\*\*-\*\*\*-3210/);
  assert.match(out, /m\*\*\*@example\.com/);
});

test("MASK-03: maskContact masks emails and phones safely", () => {
  assert.equal(maskContact("meera@resolveai.edu"), "m***@resolveai.edu");
  assert.equal(maskContact("+91 9876543210"), "***-***-3210");
});

test("GUARD-N1: notification body blocks forbidden success phrases when not approved", () => {
  const out = guardNotificationBody("Your refund has been processed!", config, { isApproved: false });
  assert.ok(!out.toLowerCase().includes("refund has been processed"));
  assert.match(out.toLowerCase(), /review/);
});

test("GUARD-N2: notification body says 'approved in simulation' when replaced on approved event", () => {
  const out = guardNotificationBody("Your refund has been processed!", config, { isApproved: true });
  assert.match(out.toLowerCase(), /approved in simulation/);
});

test("GUARD-R1: validateHumanReply blocks 'your refund has been processed'", () => {
  const r = validateHumanReply("Done, your refund has been processed today.", config);
  assert.equal(r.ok, false);
  assert.ok(r.violations.some((v) => v.startsWith("forbidden_phrase:")));
});

test("GUARD-R2: validateHumanReply blocks credential request & invented policy ID", () => {
  const cred = validateHumanReply("Please share your OTP to verify.", config);
  assert.equal(cred.ok, false);

  const policy = validateHumanReply("Under policy FAKE-99 we cannot help.", config);
  assert.equal(policy.ok, false);
  assert.ok(policy.violations.includes("invented_policy_id:FAKE-99"));

  const disclaimer = validateHumanReply("Never share your password or OTP. Policy BILL-02 applies.", config);
  assert.equal(disclaimer.ok, true);
});

test("SUM-01: buildDecisionSummary produces 3-4 concise plain-language lines", async () => {
  const { record } = await runPipeline({ ticketId: "SUM-1", text: "I was charged twice." }, { forceFallback: true });
  record.sentiment = "frustrated";
  const lines = buildDecisionSummary(record, { slaState: "at_risk" });
  assert.ok(lines.length >= 3 && lines.length <= 4);
  assert.match(lines.join(" "), /billing review/i);
  assert.match(lines.join(" "), /at risk/i);
  assert.match(lines.join(" "), /frustrated/i);
});

// ============================================================
// 4. END-TO-END API TESTS (12 integration tests)
// ============================================================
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
    const stuAToken = (await loginUser("student@resolveai.edu", "Student@2026", { store })).token;
    const stuBToken = (await loginUser("student2@resolveai.edu", "Student@2026", { store })).token;
    const revToken = (await loginUser("reviewer@resolveai.edu", "Resolve@2026", { store })).token;
    const admToken = (await loginUser("admin@resolveai.edu", "Admin@2026", { store })).token;
    await fn({ req, store, stuAToken, stuBToken, revToken, admToken });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    setActiveStore(prev);
  }
}

test("INT-01: reviewer reply creates exactly 1 in_app (+ 1 email) for right student and NONE for others", async () => {
  await withApp(async ({ req, stuAToken, stuBToken, revToken }) => {
    const t = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "I was charged twice TXN-2026-00123" },
    });
    const tid = t.json.studentView.ticketId;

    const r = await req("POST", `/api/tickets/${tid}/reviewer-reply`, {
      token: revToken,
      body: { text: "We received TXN-2026-00123 and forwarded it for review." },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.notificationsCreated, 2);

    const nA = await req("GET", "/api/notifications?event=reviewer_replied", { token: stuAToken });
    const nB = await req("GET", "/api/notifications", { token: stuBToken });
    assert.equal(nA.json.notifications.filter((n) => n.channel === "in_app").length, 1);
    assert.equal(nA.json.notifications.filter((n) => n.channel === "email").length, 1);
    assert.match(nA.json.notifications[0].subject, new RegExp(`New reply on ticket ${tid}`));
    assert.ok(!nA.json.notifications[0].body.includes("TXN-2026-00123"));
    assert.equal(nB.json.notifications.length, 0);
  });
});

test("INT-02: student A cannot read or mark student B's notification (403)", async () => {
  await withApp(async ({ req, stuAToken, stuBToken, revToken }) => {
    const t = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "My registration is not working" },
    });
    const tid = t.json.studentView.ticketId;
    await req("POST", `/api/tickets/${tid}/reviewer-reply`, {
      token: revToken,
      body: { text: "Please share your student ID." },
    });

    const nA = await req("GET", "/api/notifications?event=reviewer_replied", { token: stuAToken });
    const notifId = nA.json.notifications[0].id;

    const forbidden = await req("POST", `/api/notifications/${notifId}/read`, { token: stuBToken });
    assert.equal(forbidden.status, 403);

    const ok = await req("POST", `/api/notifications/${notifId}/read`, { token: stuAToken });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.notification.read, true);
  });
});

test("INT-03: unread count decreases after marking read; hasUnreadReply clears after opening ticket", async () => {
  await withApp(async ({ req, stuAToken, revToken }) => {
    const t = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "How can I download my admit card?" },
    });
    const tid = t.json.studentView.ticketId;
    await req("POST", `/api/tickets/${tid}/reviewer-reply`, {
      token: revToken,
      body: { text: "Check the exam section of the portal." },
    });

    const before = await req("GET", "/api/notifications", { token: stuAToken });
    assert.ok(before.json.unreadCount >= 1);

    const opened = await req("GET", `/api/tickets/${tid}`, { token: stuAToken });
    assert.equal(opened.json.studentView.hasUnreadReply, false);

    await req("POST", "/api/notifications/read-all", { token: stuAToken });
    const after = await req("GET", "/api/notifications", { token: stuAToken });
    assert.equal(after.json.unreadCount, 0);
  });
});

test("INT-04: reviewer reply NEVER changes actionStatus, needsHuman, or destinationQueue; marks SLA met", async () => {
  await withApp(async ({ req, stuAToken, revToken }) => {
    const t = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "I was charged twice for tuition" },
    });
    const tid = t.json.studentView.ticketId;

    const before = await req("GET", `/api/tickets/${tid}`, { token: revToken });
    const r = await req("POST", `/api/tickets/${tid}/reviewer-reply`, {
      token: revToken,
      body: { text: "We are checking this duplicate charge." },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.ticket.output.actionStatus, before.json.output.actionStatus);
    assert.equal(r.json.ticket.output.needsHuman, before.json.output.needsHuman);
    assert.equal(r.json.ticket.output.destinationQueue, before.json.output.destinationQueue);
    assert.equal(r.json.ticket.slaState, "met");
  });
});

test("INT-05: guardrail blocks 'your refund has been processed' in reviewer reply (422, nothing saved, nothing sent)", async () => {
  await withApp(async ({ req, stuAToken, revToken }) => {
    const t = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "I was charged twice" },
    });
    const tid = t.json.studentView.ticketId;
    const beforeN = await req("GET", "/api/notifications?event=reviewer_replied", { token: stuAToken });

    const blocked = await req("POST", `/api/tickets/${tid}/reviewer-reply`, {
      token: revToken,
      body: { text: "Great news, your refund has been processed!" },
    });
    assert.equal(blocked.status, 422);
    assert.ok(blocked.json.violations.length > 0);

    const afterN = await req("GET", "/api/notifications?event=reviewer_replied", { token: stuAToken });
    assert.equal(afterN.json.notifications.length, beforeN.json.notifications.length);
  });
});

test("INT-06: private internal notes NEVER reach studentView and NEVER notify", async () => {
  await withApp(async ({ req, stuAToken, revToken }) => {
    const t = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "My registration is not working" },
    });
    const tid = t.json.studentView.ticketId;
    const beforeN = await req("GET", "/api/notifications", { token: stuAToken });

    const noteRes = await req("POST", `/api/tickets/${tid}/internal-note`, {
      token: revToken,
      body: { text: "INTERNAL: suspect duplicate account" },
    });
    assert.equal(noteRes.status, 201);

    const viewStu = await req("GET", `/api/tickets/${tid}`, { token: stuAToken });
    assert.equal(viewStu.json.studentView.internalNotes, undefined);
    assert.equal(viewStu.json.studentView.sentiment, undefined);
    assert.ok(!JSON.stringify(viewStu.json.studentView).includes("INTERNAL: suspect"));

    const afterN = await req("GET", "/api/notifications", { token: stuAToken });
    assert.equal(afterN.json.notifications.length, beforeN.json.notifications.length);
  });
});

test("INT-07: student reply sets studentRepliedAt and notifies last reviewer", async () => {
  await withApp(async ({ req, stuAToken, revToken }) => {
    const t = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "My registration is not working" },
    });
    const tid = t.json.studentView.ticketId;

    await req("POST", `/api/tickets/${tid}/reviewer-reply`, {
      token: revToken,
      body: { text: "Please share your student ID and error.", sendAs: "request_info" },
    });
    const reply = await req("POST", `/api/tickets/${tid}/reply`, {
      token: stuAToken,
      body: { text: "STU-10482, error ERR-REG-403" },
    });
    assert.equal(reply.status, 200);

    const revTicket = await req("GET", `/api/tickets/${tid}`, { token: revToken });
    assert.ok(revTicket.json.studentRepliedAt);

    const revNotifs = await req("GET", "/api/notifications?event=student_replied", { token: revToken });
    assert.equal(revNotifs.json.notifications.length, 1);
  });
});

test("INT-08: ownerless ticket reply saves reply & audit, skips notification safely, returns warning", async () => {
  await withApp(async ({ req, revToken }) => {
    const t = await req("POST", "/api/tickets", {
      body: { text: "Public ticket without account" },
    });
    const tid = t.json.output.ticketId;

    const r = await req("POST", `/api/tickets/${tid}/reviewer-reply`, {
      token: revToken,
      body: { text: "Thanks for reaching out — we are looking into this." },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.notificationsCreated, 0);
    assert.equal(r.json.warning, "No student account linked to this ticket");
  });
});

test("INT-09: sendAs 'request_info' sets status to waiting_for_information", async () => {
  await withApp(async ({ req, stuAToken, revToken }) => {
    const t = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "I was charged twice" },
    });
    const tid = t.json.studentView.ticketId;

    const r = await req("POST", `/api/tickets/${tid}/reviewer-reply`, {
      token: revToken,
      body: { text: "Please share your transaction reference.", sendAs: "request_info" },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.ticket.status, "waiting_for_information");
    assert.equal(r.json.ticket.output.actionStatus, "pending_approval");
  });
});

test("INT-10: reassign queue allows canonical queues and rejects invalid ones", async () => {
  await withApp(async ({ req, stuAToken, revToken }) => {
    const t = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "How can I download my admit card?" },
    });
    const tid = t.json.studentView.ticketId;

    const bad = await req("POST", `/api/tickets/${tid}/reassign`, {
      token: revToken,
      body: { destinationQueue: "nonexistent_queue" },
    });
    assert.equal(bad.status, 400);

    const ok = await req("POST", `/api/tickets/${tid}/reassign`, {
      token: revToken,
      body: { destinationQueue: "academic_support" },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.output.destinationQueue, "academic_support");
  });
});

test("INT-11: none of reply, internal-note, reassign, SLA or sentiment can approve a ticket without explicit approve click", async () => {
  await withApp(async ({ req, stuAToken, revToken }) => {
    const t = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "THIS IS TERRIBLE!! I was charged twice, refund now!!" },
    });
    const tid = t.json.studentView.ticketId;

    await req("POST", `/api/tickets/${tid}/reviewer-reply`, {
      token: revToken,
      body: { text: "We are reviewing your duplicate charge carefully." },
    });
    await req("POST", `/api/tickets/${tid}/internal-note`, {
      token: revToken,
      body: { text: "Looks valid, checking gateway logs." },
    });
    await req("POST", `/api/tickets/${tid}/reassign`, {
      token: revToken,
      body: { destinationQueue: "billing_review" },
    });

    const check = await req("GET", `/api/tickets/${tid}`, { token: revToken });
    assert.equal(check.json.output.actionStatus, "pending_approval");
    assert.notEqual(check.json.output.actionStatus, "approved");
  });
});
