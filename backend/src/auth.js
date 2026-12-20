import crypto from "node:crypto";
import { getActiveStore } from "./store.js";

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 5 * 60 * 1000; // 5 minutes

// Ephemeral brute-force lockout & one-time invite consumption
const loginAttempts = new Map(); // email -> { count, lockedUntil }
let inviteCodeConsumed = false;

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const COMMON_PASSWORDS = new Set([
  "password123",
  "password1234",
  "1234567890",
  "12345678901",
  "qwerty1234",
  "qwerty12345",
  "admin12345",
  "welcome123",
  "letmein123",
  "resolve123",
  "student123",
  "iloveyou12",
  "abc1234567",
  "changeme12",
]);

export function areDemoAccountsAllowed() {
  const raw = process.env.ALLOW_DEMO_ACCOUNTS;
  if (raw === undefined || String(raw).trim() === "") {
    return process.env.NODE_ENV !== "production";
  }
  return String(raw).trim().toLowerCase() === "true";
}

export function resetInviteCodeState() {
  inviteCodeConsumed = false;
}

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 64).toString("hex");
}

function createUserRecord({ id, name, email, role, password, mustChangePassword = false }) {
  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = hashPassword(password, salt);
  return {
    id,
    name,
    email: email.toLowerCase(),
    role,
    salt,
    passwordHash,
    active: true,
    mustChangePassword,
  };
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
  if (!areDemoAccountsAllowed()) return false;
  const existing = await store.listUsers();
  if (existing.length > 0) return false;
  return store.seedUsersIfEmpty(buildSeedUsers());
}

export function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active !== false,
    mustChangePassword: Boolean(user.mustChangePassword),
    preferredLanguage: user.preferredLanguage || "en",
    notificationPrefs: user.notificationPrefs || { inApp: true, email: true, sms: false },
  };
}

function verifyPassword(password, user) {
  const computed = Buffer.from(hashPassword(password, user.salt), "hex");
  const stored = Buffer.from(user.passwordHash, "hex");
  if (computed.length !== stored.length) return false;
  return crypto.timingSafeEqual(computed, stored);
}

export function validatePassword(password) {
  if (typeof password !== "string") {
    return "Password must be a string.";
  }
  if (password.length < 10) {
    return "Password must be at least 10 characters long.";
  }
  if (!/[A-Za-z]/.test(password)) {
    return "Password must contain at least one letter.";
  }
  if (!/\d/.test(password)) {
    return "Password must contain at least one number.";
  }
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    return "That password is too common. Please choose a stronger password.";
  }
  return null;
}

export function validateUserFields({ name, email, password }) {
  const cleanName = typeof name === "string" ? name.trim() : "";
  if (cleanName.length < 2 || cleanName.length > 60) {
    return { error: "Name must be between 2 and 60 characters." };
  }
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!EMAIL_RX.test(cleanEmail)) {
    return { error: "Please enter a valid email address." };
  }
  const pwError = validatePassword(password);
  if (pwError) {
    return { error: pwError };
  }
  return { name: cleanName, email: cleanEmail, password };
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
  if (!user || user.active === false || !verifyPassword(password || "", user)) {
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

/**
 * Public self-registration: ALWAYS creates a student account (ignores any role in body).
 */
export async function registerStudent({ name, email, password }, { store = getActiveStore() } = {}) {
  const checked = validateUserFields({ name, email, password });
  if (checked.error) {
    const err = new Error(checked.error);
    err.statusCode = 400;
    throw err;
  }

  const id = `USR-STU-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const userRecord = createUserRecord({
    id,
    name: checked.name,
    email: checked.email,
    role: "student", // NEVER trust role from request body
    password: checked.password,
    mustChangePassword: false,
  });

  try {
    await store.createUser(userRecord);
  } catch (err) {
    if (err.code === "DUPLICATE_EMAIL") {
      const dup = new Error("Unable to create account with these details.");
      dup.statusCode = 409;
      throw dup;
    }
    throw err;
  }

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = Date.now() + SESSION_TTL_MS;
  await store.createSession({ rawToken: token, userId: id, expiresAt });
  return {
    token,
    expiresAt: new Date(expiresAt).toISOString(),
    user: sanitizeUser(userRecord),
  };
}

/**
 * One-time bootstrap admin registration via INVITE_CODE env variable.
 * Disabled when INVITE_CODE is empty or already consumed.
 */
export async function registerStaffWithInvite(
  { name, email, password, inviteCode },
  { store = getActiveStore() } = {}
) {
  const expected = String(process.env.INVITE_CODE || "").trim();
  if (!expected) {
    const err = new Error("Staff invite registration is disabled.");
    err.statusCode = 403;
    throw err;
  }
  if (inviteCodeConsumed) {
    const err = new Error("Invite code has already been used.");
    err.statusCode = 403;
    throw err;
  }
  const provided = String(inviteCode || "").trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    const err = new Error("Invalid invite code.");
    err.statusCode = 403;
    throw err;
  }

  const checked = validateUserFields({ name, email, password });
  if (checked.error) {
    const err = new Error(checked.error);
    err.statusCode = 400;
    throw err;
  }

  const id = `USR-ADM-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const userRecord = createUserRecord({
    id,
    name: checked.name,
    email: checked.email,
    role: "admin",
    password: checked.password,
    mustChangePassword: false,
  });

  try {
    await store.createUser(userRecord);
  } catch (err) {
    if (err.code === "DUPLICATE_EMAIL") {
      const dup = new Error("Unable to create account with these details.");
      dup.statusCode = 409;
      throw dup;
    }
    throw err;
  }

  inviteCodeConsumed = true;
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = Date.now() + SESSION_TTL_MS;
  await store.createSession({ rawToken: token, userId: id, expiresAt });
  return {
    token,
    expiresAt: new Date(expiresAt).toISOString(),
    user: sanitizeUser(userRecord),
  };
}

/**
 * Admin-only creation of reviewer or admin users with a temporary password.
 */
export async function createStaffUser(
  { name, email, role, tempPassword },
  { store = getActiveStore() } = {}
) {
  if (!["reviewer", "admin"].includes(role)) {
    const err = new Error("Role must be 'reviewer' or 'admin'.");
    err.statusCode = 400;
    throw err;
  }
  const checked = validateUserFields({ name, email, password: tempPassword });
  if (checked.error) {
    const err = new Error(checked.error);
    err.statusCode = 400;
    throw err;
  }

  const prefix = role === "admin" ? "USR-ADM" : "USR-REV";
  const id = `${prefix}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const userRecord = createUserRecord({
    id,
    name: checked.name,
    email: checked.email,
    role,
    password: checked.password,
    mustChangePassword: role === "reviewer",
  });

  try {
    await store.createUser(userRecord);
  } catch (err) {
    if (err.code === "DUPLICATE_EMAIL") {
      const dup = new Error("An account with this email already exists.");
      dup.statusCode = 409;
      throw dup;
    }
    throw err;
  }
  return sanitizeUser(userRecord);
}

export async function changeUserPassword(
  userId,
  currentPassword,
  newPassword,
  { store = getActiveStore() } = {}
) {
  const user = await store.findUserById(userId);
  if (!user || user.active === false) {
    const err = new Error("User not found.");
    err.statusCode = 404;
    throw err;
  }
  if (!verifyPassword(currentPassword || "", user)) {
    const err = new Error("Current password is incorrect.");
    err.statusCode = 401;
    throw err;
  }
  const pwErr = validatePassword(newPassword);
  if (pwErr) {
    const err = new Error(pwErr);
    err.statusCode = 400;
    throw err;
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = hashPassword(newPassword, salt);
  const updated = await store.updateUser(userId, {
    salt,
    passwordHash,
    mustChangePassword: false,
  });
  return sanitizeUser(updated);
}

export async function adminSetUserActive(userId, active, { store = getActiveStore() } = {}) {
  const updated = await store.updateUser(userId, { active: Boolean(active) });
  if (!updated) return null;
  if (!active) {
    await store.deleteSessionsByUserId(userId);
  }
  return sanitizeUser(updated);
}

export async function adminResetUserPassword(
  userId,
  tempPassword,
  { store = getActiveStore() } = {}
) {
  const pwErr = validatePassword(tempPassword);
  if (pwErr) {
    const err = new Error(pwErr);
    err.statusCode = 400;
    throw err;
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = hashPassword(tempPassword, salt);
  const updated = await store.updateUser(userId, {
    salt,
    passwordHash,
    mustChangePassword: true,
  });
  if (!updated) return null;
  await store.deleteSessionsByUserId(userId);
  return sanitizeUser(updated);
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
  if (!user || user.active === false) return null;
  return { token, user: sanitizeUser(user), expiresAt: session.expiresAt };
}

export async function logoutToken(authHeader, { store = getActiveStore() } = {}) {
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const token = authHeader.slice(7).trim();
  return store.deleteSession(token);
}

export async function logoutAllUserSessions(userId, { store = getActiveStore() } = {}) {
  return store.deleteSessionsByUserId(userId);
}

export async function listDemoAccountsInfo({ store = getActiveStore() } = {}) {
  if (!areDemoAccountsAllowed()) return [];
  await ensureSeedUsers(store);
  const users = await store.listUsers();
  const order = ["reviewer@resolveai.edu", "admin@resolveai.edu", "student@resolveai.edu"];
  return order
    .map((email) => users.find((u) => u.email === email))
    .filter(Boolean)
    .map((u) => sanitizeUser(u));
}

export async function listAllUsers({ store = getActiveStore() } = {}) {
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
