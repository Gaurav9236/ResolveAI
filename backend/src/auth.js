import crypto from "node:crypto";
import { getActiveStore } from "./store.js";

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 5 * 60 * 1000; // 5 minutes

// Ephemeral brute-force lockout map stays in memory
const loginAttempts = new Map(); // email -> { count, lockedUntil }

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 64).toString("hex");
}

function createUserRecord({ id, name, email, role, password }) {
  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = hashPassword(password, salt);
  return { id, name, email: email.toLowerCase(), role, salt, passwordHash };
}

export function buildSeedUsers() {
  return [
    createUserRecord({
      id: "USR-REV-01",
      name: "Aanya Sharma",
      email: "reviewer@resolveai.edu",
      role: "reviewer",
      password: process.env.DEMO_REVIEWER_PASSWORD || "Resolve@2026",
    }),
    createUserRecord({
      id: "USR-ADM-01",
      name: "Rohan Verma",
      email: "admin@resolveai.edu",
      role: "admin",
      password: process.env.DEMO_ADMIN_PASSWORD || "Admin@2026",
    }),
    createUserRecord({
      id: "USR-STU-01",
      name: "Meera Patel",
      email: "student@resolveai.edu",
      role: "student",
      password: process.env.DEMO_STUDENT_PASSWORD || "Student@2026",
    }),
    createUserRecord({
      id: "USR-STU-02",
      name: "Arjun Rao",
      email: "student2@resolveai.edu",
      role: "student",
      password: process.env.DEMO_STUDENT_PASSWORD || "Student@2026",
    }),
  ];
}

export async function ensureSeedUsers(store = getActiveStore()) {
  const existing = await store.listUsers();
  if (existing.length > 0) return false;
  return store.seedUsersIfEmpty(buildSeedUsers());
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

function verifyPassword(password, user) {
  const computed = Buffer.from(hashPassword(password, user.salt), "hex");
  const stored = Buffer.from(user.passwordHash, "hex");
  if (computed.length !== stored.length) return false;
  return crypto.timingSafeEqual(computed, stored);
}

export function getLockoutStatus(email) {
  const key = String(email || "").trim().toLowerCase();
  const entry = loginAttempts.get(key);
  if (!entry) return { locked: false, retryAfterSec: 0 };
  if (entry.lockedUntil && Date.now() < entry.lockedUntil) {
    return {
      locked: true,
      retryAfterSec: Math.ceil((entry.lockedUntil - Date.now()) / 1000),
    };
  }
  if (entry.lockedUntil && Date.now() >= entry.lockedUntil) {
    loginAttempts.delete(key);
  }
  return { locked: false, retryAfterSec: 0 };
}

export function resetLockouts() {
  loginAttempts.clear();
}

export async function loginUser(email, password, { store = getActiveStore() } = {}) {
  await ensureSeedUsers(store);
  const normalized = String(email || "").trim().toLowerCase();
  const lock = getLockoutStatus(normalized);
  if (lock.locked) {
    return { locked: true, retryAfterSec: lock.retryAfterSec };
  }

  const user = await store.findUserByEmail(normalized);
  if (!user || !verifyPassword(password || "", user)) {
    const current = loginAttempts.get(normalized) || { count: 0, lockedUntil: 0 };
    const nextCount = current.count + 1;
    if (nextCount >= MAX_FAILED_ATTEMPTS) {
      const lockedUntil = Date.now() + LOCKOUT_MS;
      loginAttempts.set(normalized, { count: nextCount, lockedUntil });
      return { locked: true, retryAfterSec: Math.ceil(LOCKOUT_MS / 1000) };
    }
    loginAttempts.set(normalized, { count: nextCount, lockedUntil: 0 });
    return null;
  }

  loginAttempts.delete(normalized);
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = Date.now() + SESSION_TTL_MS;
  await store.createSession({ rawToken: token, userId: user.id, expiresAt });
  return {
    token,
    expiresAt: new Date(expiresAt).toISOString(),
    user: sanitizeUser(user),
  };
}

export async function getSessionFromHeader(authHeader, { store = getActiveStore() } = {}) {
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const session = await store.getSession(token);
  if (!session) return null;
  const user = await store.findUserById(session.userId);
  if (!user) return null;
  return { token, user: sanitizeUser(user), expiresAt: session.expiresAt };
}

export async function logoutToken(authHeader, { store = getActiveStore() } = {}) {
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const token = authHeader.slice(7).trim();
  return store.deleteSession(token);
}

export async function listDemoAccountsInfo({ store = getActiveStore() } = {}) {
  await ensureSeedUsers(store);
  const users = await store.listUsers();
  return users.map((u) => sanitizeUser(u));
}

/**
 * Role-based authorization middleware.
 * Returns 401 when unauthenticated, 403 when authenticated with insufficient role.
 */
export function requireRole(...allowedRoles) {
  return async (req, res, next) => {
    try {
      const session = await getSessionFromHeader(req.headers.authorization);
      if (!session) {
        return res.status(401).json({ error: "Authentication required." });
      }
      if (!allowedRoles.includes(session.user.role)) {
        return res.status(403).json({
          error: `Forbidden: requires role ${allowedRoles.join(" or ")}.`,
          requiredRoles: allowedRoles,
          currentRole: session.user.role,
        });
      }
      req.auth = session;
      return next();
    } catch (err) {
      return res.status(err.statusCode || 500).json({ error: err.message || "Auth check failed." });
    }
  };
}
