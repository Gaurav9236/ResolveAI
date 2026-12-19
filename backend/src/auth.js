import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 5 * 60 * 1000; // 5 minutes

const sessions = new Map();
const loginAttempts = new Map(); // email -> { count, lockedUntil }

function shouldPersist() {
  return String(process.env.PERSIST_STORE ?? "true").toLowerCase() !== "false";
}

function getSessionsFile() {
  const dir = process.env.STORE_DIR
    ? path.resolve(process.env.STORE_DIR)
    : path.resolve(__dirname, "../data");
  return path.join(dir, "sessions.json");
}

function loadSessions() {
  if (!shouldPersist()) return;
  try {
    const file = getSessionsFile();
    if (!fs.existsSync(file)) return;
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    const now = Date.now();
    for (const [token, info] of Object.entries(raw || {})) {
      if (info && info.expiresAt > now) {
        sessions.set(token, info);
      }
    }
  } catch {
    // ignore corrupt session file
  }
}

function saveSessions() {
  if (!shouldPersist()) return;
  try {
    const file = getSessionsFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const now = Date.now();
    const obj = {};
    for (const [token, info] of sessions.entries()) {
      if (info.expiresAt > now) obj[token] = info;
    }
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + "\n", "utf8");
    fs.renameSync(tmp, file);
  } catch {
    // ignore write warning
  }
}

loadSessions();

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 64).toString("hex");
}

function createUserRecord({ id, name, email, role, password }) {
  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = hashPassword(password, salt);
  return { id, name, email: email.toLowerCase(), role, salt, passwordHash };
}

// Fictional hackathon demo accounts (no real credentials or personal data)
const USERS = [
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

export function loginUser(email, password) {
  const normalized = String(email || "").trim().toLowerCase();
  const lock = getLockoutStatus(normalized);
  if (lock.locked) {
    return { locked: true, retryAfterSec: lock.retryAfterSec };
  }

  const user = USERS.find((u) => u.email === normalized);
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
  sessions.set(token, { userId: user.id, expiresAt });
  saveSessions();
  return {
    token,
    expiresAt: new Date(expiresAt).toISOString(),
    user: sanitizeUser(user),
  };
}

export function getSessionFromHeader(authHeader) {
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
    saveSessions();
    return null;
  }
  const user = USERS.find((u) => u.id === session.userId);
  if (!user) return null;
  return { token, user: sanitizeUser(user), expiresAt: session.expiresAt };
}

export function logoutToken(authHeader) {
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const token = authHeader.slice(7).trim();
  const deleted = sessions.delete(token);
  saveSessions();
  return deleted;
}

export function listDemoAccountsInfo() {
  return USERS.map((u) => sanitizeUser(u));
}

/**
 * Role-based authorization middleware.
 * Returns 401 when unauthenticated, 403 when authenticated with insufficient role.
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    const session = getSessionFromHeader(req.headers.authorization);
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
  };
}
