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
    const stuAToken = (await loginUser("student@resolveai.edu", "Student@2026", { store })).token;
    const stuBToken = (await loginUser("student2@resolveai.edu", "Student@2026", { store })).token;
    const revToken = (await loginUser("reviewer@resolveai.edu", "Resolve@2026", { store })).token;
    await fn({ req, store, stuAToken, stuBToken, revToken });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    setActiveStore(prev);
  }
}

test("STU-01: GET /api/kb/search never leaks routeTo, requiresHuman, sensitive, or raw policy", async () => {
  await withApp(async ({ req }) => {
    const res = await req("GET", "/api/kb/search?q=admit");
    assert.equal(res.status, 200);
    assert.ok(res.json.articles.length >= 1);
    for (const a of res.json.articles) {
      assert.ok(a.id && a.title && a.category && a.studentGuidance);
      assert.equal(a.routeTo, undefined);
      assert.equal(a.requiresHuman, undefined);
      assert.equal(a.sensitive, undefined);
      assert.equal(a.policy, undefined);
    }
  });
});

test("STU-02: student ticket responses never leak internal fields", async () => {
  await withApp(async ({ req, stuAToken }) => {
    const created = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "THIS IS TERRIBLE!! I was charged twice TXN-2026-00999" },
    });
    assert.equal(created.status, 201);
    const sv = created.json.studentView;
    assert.ok(sv);
    for (const forbidden of [
      "confidence",
      "decisionTrace",
      "sentiment",
      "sentimentSignals",
      "injectionDetected",
      "internalNotes",
      "guardrailViolations",
    ]) {
      assert.equal(sv[forbidden], undefined, `Leaked ${forbidden} to student`);
    }
  });
});

test("STU-03: 2-minute duplicate guard returns existing ticket instead of creating another", async () => {
  await withApp(async ({ req, stuAToken }) => {
    const t1 = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "How can I download my admit card?" },
    });
    const t2 = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "  how can i download my admit card?  " },
    });
    assert.equal(t1.status, 201);
    assert.equal(t2.status, 200);
    assert.equal(t2.json.duplicate, true);
    assert.equal(t2.json.studentView.ticketId, t1.json.studentView.ticketId);
  });
});

test("STU-04: escalate creates 1 review item & is idempotent; original pipeline output untouched", async () => {
  await withApp(async ({ req, stuAToken, revToken }) => {
    const t = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "How can I download my admit card?" },
    });
    const tid = t.json.studentView.ticketId;
    const origBefore = await req("GET", `/api/tickets/${tid}`, { token: revToken });

    const e1 = await req("POST", `/api/tickets/${tid}/escalate`, { token: stuAToken });
    assert.equal(e1.status, 200);
    assert.equal(e1.json.escalated, true);
    assert.equal(e1.json.studentView.status, "escalated");

    // Second click is idempotent — no duplicate audit/notification
    const e2 = await req("POST", `/api/tickets/${tid}/escalate`, { token: stuAToken });
    assert.equal(e2.status, 200);
    assert.equal(e2.json.alreadyEscalated, true);

    const revAfter = await req("GET", `/api/tickets/${tid}`, { token: revToken });
    assert.deepEqual(revAfter.json.output, origBefore.json.output);

    const audit = await req("GET", `/api/audit?ticketId=${tid}`, { token: revToken });
    const escEvents = audit.json.audit.filter((a) => a.stage === "student_escalated");
    assert.equal(escEvents.length, 1);

    const revNotifs = await req("GET", "/api/notifications?event=student_escalated", { token: revToken });
    assert.equal(revNotifs.json.notifications.length, 1);
  });
});

test("STU-05: stepper reflects real status transitions (ai_resolved -> resolved_by_student)", async () => {
  await withApp(async ({ req, stuAToken }) => {
    const t = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "How can I download my admit card?" },
    });
    const tid = t.json.studentView.ticketId;
    assert.equal(t.json.studentView.stepper.find((s) => s.key === "resolved").done, false);

    const resolved = await req("POST", `/api/tickets/${tid}/resolve`, { token: stuAToken });
    assert.equal(resolved.status, 200);
    assert.equal(resolved.json.studentView.status, "resolved_by_student");
    assert.equal(resolved.json.studentView.stepper.find((s) => s.key === "resolved").done, true);
  });
});

test("STU-06: feedback persists on ticket", async () => {
  await withApp(async ({ req, stuAToken }) => {
    const t = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "How can I download my admit card?" },
    });
    const tid = t.json.studentView.ticketId;

    const bad = await req("POST", `/api/tickets/${tid}/feedback`, {
      token: stuAToken,
      body: { rating: "maybe" },
    });
    assert.equal(bad.status, 400);

    const fb = await req("POST", `/api/tickets/${tid}/feedback`, {
      token: stuAToken,
      body: { rating: "up", comment: "Very helpful!" },
    });
    assert.equal(fb.status, 200);
    assert.equal(fb.json.feedback.rating, "up");

    const refetched = await req("GET", `/api/tickets/${tid}`, { token: stuAToken });
    assert.equal(refetched.json.studentView.studentFeedback.rating, "up");
  });
});

test("STU-07: student B cannot escalate, resolve, or rate student A's ticket (403)", async () => {
  await withApp(async ({ req, stuAToken, stuBToken }) => {
    const t = await req("POST", "/api/tickets", {
      token: stuAToken,
      body: { text: "How can I download my admit card?" },
    });
    const tid = t.json.studentView.ticketId;

    assert.equal((await req("POST", `/api/tickets/${tid}/escalate`, { token: stuBToken })).status, 403);
    assert.equal((await req("POST", `/api/tickets/${tid}/resolve`, { token: stuBToken })).status, 403);
    assert.equal(
      (await req("POST", `/api/tickets/${tid}/feedback`, { token: stuBToken, body: { rating: "down" } })).status,
      403
    );
  });
});

test("STU-08: PATCH /api/auth/preferences saves display name, language & notification prefs", async () => {
  await withApp(async ({ req, stuAToken }) => {
    const res = await req("PATCH", "/api/auth/preferences", {
      token: stuAToken,
      body: {
        name: "Meera P.",
        preferredLanguage: "hinglish",
        notificationPrefs: { inApp: true, email: false, sms: true },
      },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.user.name, "Meera P.");
    assert.equal(res.json.user.preferredLanguage, "hinglish");
    assert.deepEqual(res.json.user.notificationPrefs, { inApp: true, email: false, sms: true });
  });
});
