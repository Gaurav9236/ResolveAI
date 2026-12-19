import test from "node:test";
import assert from "node:assert/strict";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createApp } from "../src/server.js";
import { createMongoStore } from "../src/db/mongoStore.js";
import { setActiveStore, getActiveStore } from "../src/store.js";
import { ensureSeedUsers, resetInviteCodeState, resetLockouts } from "../src/auth.js";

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

async function withMongoApp(dbName, fn) {
  const prev = getActiveStore();
  const store = createMongoStore({ uri: mongoUri, dbName });
  await store.init();
  await store.reset({ includeAuth: true });
  setActiveStore(store);
  resetLockouts();
  resetInviteCodeState();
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
    await store.close();
    setActiveStore(prev);
  }
}

test("AUTH-1: register success, ignores role='admin', rejects duplicate email & weak password", async () => {
  await withMongoApp("resolveai_auth_1", async ({ req }) => {
    // Weak passwords
    const shortPw = await req("POST", "/api/auth/register", {
      body: { name: "Test User", email: "weak1@example.com", password: "short1" },
    });
    assert.equal(shortPw.status, 400);

    const noDigit = await req("POST", "/api/auth/register", {
      body: { name: "Test User", email: "weak2@example.com", password: "onlyletterslong" },
    });
    assert.equal(noDigit.status, 400);

    const commonPw = await req("POST", "/api/auth/register", {
      body: { name: "Test User", email: "weak3@example.com", password: "password123" },
    });
    assert.equal(commonPw.status, 400);

    // Register with malicious role: "admin" in body -> MUST be ignored!
    const ok = await req("POST", "/api/auth/register", {
      body: {
        name: "Priya Nair",
        email: "Priya@Example.com",
        password: "StrongPassword42",
        role: "admin",
      },
    });
    assert.equal(ok.status, 201);
    assert.ok(ok.json.token);
    assert.equal(ok.json.user.role, "student");
    assert.equal(ok.json.user.email, "priya@example.com");

    // Duplicate email (case-insensitive)
    const dup = await req("POST", "/api/auth/register", {
      body: { name: "Priya Clone", email: "priya@example.com", password: "AnotherPassword9" },
    });
    assert.equal(dup.status, 409);

    // Student cannot create staff
    const forbidden = await req("POST", "/api/admin/users", {
      token: ok.json.token,
      body: {
        name: "Sneaky Reviewer",
        email: "sneaky@example.com",
        role: "reviewer",
        tempPassword: "TempPassword123",
      },
    });
    assert.equal(forbidden.status, 403);
  });
});

test("AUTH-2: one-time INVITE_CODE disabled when empty, works exactly once when set", async () => {
  await withMongoApp("resolveai_auth_invite", async ({ req }) => {
    const prevInvite = process.env.INVITE_CODE;
    try {
      process.env.INVITE_CODE = "";
      const disabled = await req("POST", "/api/auth/register-staff", {
        body: {
          name: "First Admin",
          email: "boss@example.com",
          password: "SuperAdminPassword9",
          inviteCode: "anything",
        },
      });
      assert.equal(disabled.status, 403);

      process.env.INVITE_CODE = "BOOTSTRAP-2026";
      const wrongCode = await req("POST", "/api/auth/register-staff", {
        body: {
          name: "First Admin",
          email: "boss@example.com",
          password: "SuperAdminPassword9",
          inviteCode: "WRONG",
        },
      });
      assert.equal(wrongCode.status, 403);

      const firstUse = await req("POST", "/api/auth/register-staff", {
        body: {
          name: "First Admin",
          email: "boss@example.com",
          password: "SuperAdminPassword9",
          inviteCode: "BOOTSTRAP-2026",
        },
      });
      assert.equal(firstUse.status, 201);
      assert.equal(firstUse.json.user.role, "admin");

      const secondUse = await req("POST", "/api/auth/register-staff", {
        body: {
          name: "Second Admin",
          email: "boss2@example.com",
          password: "SuperAdminPassword9",
          inviteCode: "BOOTSTRAP-2026",
        },
      });
      assert.equal(secondUse.status, 403);
    } finally {
      if (prevInvite === undefined) delete process.env.INVITE_CODE;
      else process.env.INVITE_CODE = prevInvite;
    }
  });
});

test("AUTH-3: admin creates reviewer (temp password), deactivates, resets password; logout-all revokes all sessions", async () => {
  await withMongoApp("resolveai_auth_admin", async ({ req }) => {
    const adminLogin = await req("POST", "/api/auth/login", {
      body: { email: "admin@resolveai.edu", password: "Admin@2026" },
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.json.token;

    const created = await req("POST", "/api/admin/users", {
      token: adminToken,
      body: {
        name: "Dev Reviewer",
        email: "dev.reviewer@example.com",
        role: "reviewer",
        tempPassword: "TempPassword99",
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.user.mustChangePassword, true);

    // Log in twice from two "devices"
    const s1 = await req("POST", "/api/auth/login", {
      body: { email: "dev.reviewer@example.com", password: "TempPassword99" },
    });
    const s2 = await req("POST", "/api/auth/login", {
      body: { email: "dev.reviewer@example.com", password: "TempPassword99" },
    });
    assert.equal(s1.status, 200);
    assert.equal(s2.status, 200);

    // Change password clears mustChangePassword
    const changed = await req("POST", "/api/auth/change-password", {
      token: s1.json.token,
      body: { currentPassword: "TempPassword99", newPassword: "NewStrongPassword77" },
    });
    assert.equal(changed.status, 200);
    assert.equal(changed.json.user.mustChangePassword, false);

    // Sign out everywhere revokes BOTH s1 and s2
    const outAll = await req("POST", "/api/auth/logout-all", { token: s1.json.token });
    assert.equal(outAll.status, 200);
    assert.equal((await req("GET", "/api/auth/me", { token: s1.json.token })).status, 401);
    assert.equal((await req("GET", "/api/auth/me", { token: s2.json.token })).status, 401);

    // Log back in, then admin deactivates user -> session revoked & login blocked
    const s3 = await req("POST", "/api/auth/login", {
      body: { email: "dev.reviewer@example.com", password: "NewStrongPassword77" },
    });
    assert.equal(s3.status, 200);

    const deact = await req("POST", `/api/admin/users/${created.json.user.id}/deactivate`, {
      token: adminToken,
    });
    assert.equal(deact.status, 200);
    assert.equal((await req("GET", "/api/auth/me", { token: s3.json.token })).status, 401);
    assert.equal(
      (await req("POST", "/api/auth/login", {
        body: { email: "dev.reviewer@example.com", password: "NewStrongPassword77" },
      })).status,
      401
    );
  });
});

test("AUTH-4: newly registered user + ticket survive simulated restart on Mongo; student A cannot read student B's ticket", async () => {
  const dbName = "resolveai_auth_restart";
  let userToken = "";
  let ticketId = "";

  await withMongoApp(dbName, async ({ req }) => {
    const stuA = await req("POST", "/api/auth/register", {
      body: { name: "Student Alpha", email: "alpha@example.com", password: "AlphaPassword1" },
    });
    const stuB = await req("POST", "/api/auth/register", {
      body: { name: "Student Beta", email: "beta@example.com", password: "BetaPassword2" },
    });
    assert.equal(stuA.status, 201);
    assert.equal(stuB.status, 201);
    userToken = stuA.json.token;

    const created = await req("POST", "/api/tickets", {
      token: userToken,
      body: { text: "How can I download my admit card?" },
    });
    assert.equal(created.status, 201);
    ticketId = created.json.studentView.ticketId;

    // Student B cannot read Student A's ticket
    assert.equal((await req("GET", `/api/tickets/${ticketId}`, { token: stuB.json.token })).status, 403);
  });

  // Simulated restart: brand new store connection against same Mongo DB
  const prev = getActiveStore();
  const restartedStore = createMongoStore({ uri: mongoUri, dbName });
  await restartedStore.init();
  setActiveStore(restartedStore);
  try {
    assert.ok(await restartedStore.getSession(userToken));
    const found = await restartedStore.getTicket(ticketId);
    assert.ok(found);
    assert.equal(found.output.ticketId, ticketId);
  } finally {
    await restartedStore.close();
    setActiveStore(prev);
  }
});
