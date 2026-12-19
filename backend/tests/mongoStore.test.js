import test from "node:test";
import assert from "node:assert/strict";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createApp } from "../src/server.js";
import { initStoreDriver } from "../src/db/storeFactory.js";
import { createMemoryStore, sha256 } from "../src/db/memoryStore.js";
import { createMongoStore } from "../src/db/mongoStore.js";
import { setActiveStore, getActiveStore, resetStore } from "../src/store.js";
import { ensureSeedUsers, loginUser } from "../src/auth.js";
import { resetIncidents, evaluateOutageSignal, getActiveIncident, resolveIncident } from "../src/incidents.js";
import { seedDemoDataIfEmpty } from "../src/seed.js";
import { runPipeline } from "../src/pipeline/runPipeline.js";
import { loadConfig } from "../src/config.js";

let mongod = null;
let mongoUri = "";

test.before(async () => {
  mongod = await MongoMemoryServer.create();
  mongoUri = mongod.getUri();
});

test.after(async () => {
  if (mongod) {
    await mongod.stop();
    mongod = null;
  }
});

// Helper to run an Express test server against a given store instance
async function withApp(store, fn) {
  const prev = getActiveStore();
  setActiveStore(store);
  await store.reset({ includeAuth: true });
  resetIncidents();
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
    await fn({ req, store });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    setActiveStore(prev);
  }
}

for (const driver of ["memory", "mongo"]) {
  test(`[${driver}] 20 concurrent ticket creations yield 20 unique sequential IDs`, async () => {
    const store =
      driver === "mongo"
        ? createMongoStore({ uri: mongoUri, dbName: "resolveai_test_conc" })
        : createMemoryStore({ persist: false, driverLabel: "memory" });
    await store.init();
    try {
      await withApp(store, async ({ req }) => {
        const calls = Array.from({ length: 20 }, (_, i) =>
          req("POST", "/api/tickets", {
            body: { text: `How can I download my admit card? #${i}` },
          })
        );
        const results = await Promise.all(calls);
        for (const r of results) assert.equal(r.status, 201);
        const ids = results.map((r) => r.json.output.ticketId);
        const unique = new Set(ids);
        assert.equal(unique.size, 20, "All 20 ticket IDs must be unique");
        assert.ok(ids.every((id) => /^TKT-\d+$/.test(id)));
      });
    } finally {
      await store.close();
    }
  });

  test(`[${driver}] double-approve yields exactly one 200 and one 409`, async () => {
    const store =
      driver === "mongo"
        ? createMongoStore({ uri: mongoUri, dbName: "resolveai_test_approve" })
        : createMemoryStore({ persist: false, driverLabel: "memory" });
    await store.init();
    try {
      await withApp(store, async ({ req }) => {
        const revToken = (await loginUser("reviewer@resolveai.edu", "Resolve@2026")).token;
        const admToken = (await loginUser("admin@resolveai.edu", "Admin@2026")).token;

        const created = await req("POST", "/api/tickets", {
          body: { text: "I was charged twice for tuition TXN-2026-99887" },
        });
        assert.equal(created.status, 201);
        const tid = created.json.output.ticketId;

        const [r1, r2] = await Promise.all([
          req("POST", `/api/tickets/${tid}/review`, {
            token: revToken,
            body: { decision: "approve", reviewerNote: "Reviewer 1 approves" },
          }),
          req("POST", `/api/tickets/${tid}/review`, {
            token: admToken,
            body: { decision: "approve", reviewerNote: "Reviewer 2 approves" },
          }),
        ]);

        const statuses = [r1.status, r2.status].sort();
        assert.deepEqual(statuses, [200, 409]);

        const auditRes = await req("GET", `/api/audit?ticketId=${tid}`, { token: admToken });
        const approvals = auditRes.json.audit.filter((a) => a.stage === "reviewer_decision");
        assert.equal(approvals.length, 1, "Exactly one reviewer_decision audit entry allowed");
      });
    } finally {
      await store.close();
    }
  });

  test(`[${driver}] auth, RBAC ownership, analytics shape, and incidents work identically`, async () => {
    const store =
      driver === "mongo"
        ? createMongoStore({ uri: mongoUri, dbName: "resolveai_test_parity" })
        : createMemoryStore({ persist: false, driverLabel: "memory" });
    await store.init();
    try {
      await withApp(store, async ({ req }) => {
        const stuAToken = (await loginUser("student@resolveai.edu", "Student@2026")).token;
        const stuBToken = (await loginUser("student2@resolveai.edu", "Student@2026")).token;
        const admToken = (await loginUser("admin@resolveai.edu", "Admin@2026")).token;

        // Health reports active store mode
        const h = await req("GET", "/api/health");
        assert.equal(h.status, 200);
        assert.equal(h.json.storeMode, driver);

        // Student A creates a ticket -> Student B CANNOT read it
        const tA = await req("POST", "/api/tickets", {
          token: stuAToken,
          body: { text: "My registration is not working" },
        });
        assert.equal(tA.status, 201);
        const tidA = tA.json.studentView.ticketId;

        assert.equal((await req("GET", `/api/tickets/${tidA}`, { token: stuBToken })).status, 403);
        assert.equal((await req("GET", `/api/tickets/${tidA}`, { token: stuAToken })).status, 200);

        // Analytics shape parity
        const an = await req("GET", "/api/analytics", { token: admToken });
        assert.equal(an.status, 200);
        assert.equal(an.json.totalTickets, 1);
        assert.equal(an.json.storeMode, driver);
        assert.ok(an.json.byCategory && an.json.byQueue && an.json.byUrgency && an.json.byActionStatus);

        // Append-only audit: verify store exposes no update/delete audit methods
        assert.equal(typeof store.updateAudit, "undefined");
        assert.equal(typeof store.deleteAudit, "undefined");

        // Incident create + resolve parity
        const now = new Date("2026-12-19T12:00:00Z");
        for (let i = 1; i <= 3; i++) {
          const { record } = await runPipeline(
            { ticketId: `INC-P-${i}`, text: "Portal is down 503 error" },
            { forceFallback: true, now }
          );
          record.ownerId = `U-${i}`;
          await store.saveTicket(record);
          await evaluateOutageSignal(record, now);
        }
        const active = await getActiveIncident();
        assert.ok(active);
        const resolved = await resolveIncident(active.id, "Fixed", { id: "USR-ADM-01", name: "Admin", role: "admin" });
        assert.equal(resolved.status, "resolved");
        assert.equal(await getActiveIncident(), null);
      });
    } finally {
      await store.close();
    }
  });
}

test("Fallback: STORE_DRIVER=mongo with empty URI falls back safely to memory-fallback", async () => {
  const store = await initStoreDriver({ driver: "mongo", mongoUri: "" });
  assert.equal(store.getMode(), "memory-fallback");
  assert.equal(store.isHealthy(), true);
  await store.close();
});

test("Fallback: STORE_DRIVER=mongo with invalid URI falls back safely to memory-fallback", async () => {
  const store = await initStoreDriver({ driver: "mongo", mongoUri: "not-a-valid-uri", timeoutMs: 1000 });
  assert.equal(store.getMode(), "memory-fallback");
  assert.equal(store.isHealthy(), true);
  await store.close();
});

test("Mongo: tickets & sessions survive simulated restart; raw session token never stored; expired session rejected", async () => {
  const dbName = "resolveai_test_restart";
  const store1 = createMongoStore({ uri: mongoUri, dbName });
  await store1.init();
  await store1.reset({ includeAuth: true });
  await ensureSeedUsers(store1);

  const loginRes = await loginUser("reviewer@resolveai.edu", "Resolve@2026", { store: store1 });
  assert.ok(loginRes?.token);

  // Verify raw token is NOT stored — only SHA-256 hash
  const fetchedSession = await store1.getSession(loginRes.token);
  assert.equal(fetchedSession.tokenHash, sha256(loginRes.token));
  assert.notEqual(fetchedSession.tokenHash, loginRes.token);

  // Create an expired session directly and verify rejection
  await store1.createSession({
    rawToken: "expired-test-token",
    userId: "USR-REV-01",
    expiresAt: Date.now() - 10_000,
  });
  assert.equal(await store1.getSession("expired-test-token"), null);

  // Create a ticket on store1
  const tid = await store1.nextTicketId();
  const { record, auditEntries } = await runPipeline(
    { ticketId: tid, text: "How can I download my admit card?" },
    { forceFallback: true }
  );
  await store1.saveTicket(record, auditEntries);
  await store1.close();

  // Simulated restart: open a brand new store2 connected to the same Mongo DB
  const store2 = createMongoStore({ uri: mongoUri, dbName });
  await store2.init();
  const restoredTicket = await store2.getTicket(tid);
  assert.ok(restoredTicket);
  assert.equal(restoredTicket.output.ticketId, tid);
  assert.ok(await store2.getSession(loginRes.token));

  // Idempotent seed check: non-empty DB should NOT re-seed
  const prev = getActiveStore();
  setActiveStore(store2);
  const seedAttempt = await seedDemoDataIfEmpty({ store: store2 });
  assert.equal(seedAttempt.seeded, false);
  setActiveStore(prev);

  await store2.close();
});

test("Mongo: SEED_DEMO_DATA seeds 8 realistic tickets via real pipeline idempotently", async () => {
  const store = createMongoStore({ uri: mongoUri, dbName: "resolveai_test_seed" });
  await store.init();
  await store.reset({ includeAuth: true });
  const prev = getActiveStore();
  setActiveStore(store);
  try {
    const first = await seedDemoDataIfEmpty({ forceFallback: true, store });
    assert.equal(first.seeded, true);
    assert.equal(first.created, 8);

    const an = await store.computeAnalytics(loadConfig());
    assert.equal(an.totalTickets, 8);
    assert.ok(an.pendingApprovals >= 2, `Expected >=2 pending approvals, got ${an.pendingApprovals}`);

    const second = await seedDemoDataIfEmpty({ forceFallback: true, store });
    assert.equal(second.seeded, false);
  } finally {
    setActiveStore(prev);
    await store.close();
  }
});
