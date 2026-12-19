import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const SHARED_CONFIG_DIR = path.resolve(__dirname, "../../shared/config");

// mtime-based in-memory cache so unchanged config files aren't re-parsed on every request
const fileCache = new Map();
let compiledConfigCache = null;

function readJsonCached(filename) {
  const fullPath = path.join(SHARED_CONFIG_DIR, filename);
  const stat = fs.statSync(fullPath);
  const cached = fileCache.get(filename);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return { data: cached.data, changed: false };
  }
  const data = JSON.parse(fs.readFileSync(fullPath, "utf8"));
  fileCache.set(filename, { mtimeMs: stat.mtimeMs, size: stat.size, data });
  return { data, changed: true };
}

export function resolveAcademicCalendar(calendarConfig, now = new Date()) {
  const baseMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const events = calendarConfig?.events || [];
  return events.map((ev) => {
    const offsetMinutes = Number(ev.offsetMinutes) || 0;
    return {
      ...ev,
      deadlineAt: new Date(baseMs + offsetMinutes * 60_000).toISOString(),
      minutesToDeadline: offsetMinutes,
    };
  });
}

export function loadConfig() {
  const kbRes = readJsonCached("kb.json");
  const routingRes = readJsonCached("routing.json");
  const rfRes = readJsonCached("required-fields.json");
  const enumsRes = readJsonCached("enums.json");
  const statusRes = readJsonCached("system-status.json");
  const calendarRes = readJsonCached("academic-calendar.json");

  const anyChanged =
    kbRes.changed ||
    routingRes.changed ||
    rfRes.changed ||
    enumsRes.changed ||
    statusRes.changed ||
    calendarRes.changed;

  if (!compiledConfigCache || anyChanged) {
    const kb = kbRes.data;
    compiledConfigCache = {
      kb,
      kbById: Object.fromEntries(kb.articles.map((a) => [a.id, a])),
      kbIds: kb.articles.map((a) => a.id),
      routing: routingRes.data,
      requiredFields: rfRes.data,
      enums: enumsRes.data,
      systemStatus: statusRes.data,
      academicCalendar: calendarRes.data,
    };
  }

  return compiledConfigCache;
}

export function getSystemStatus() {
  return readJsonCached("system-status.json").data;
}

export function updateSystemStatus({
  portalOutage,
  statusMessage,
  severity,
  incidentId,
  affectedSystems,
  source = "manual",
}) {
  const current = getSystemStatus();
  const nextOutage = typeof portalOutage === "boolean" ? portalOutage : current.portalOutage;
  const updated = {
    ...current,
    portalOutage: nextOutage,
    source,
    severity: severity ?? (nextOutage ? "high" : "none"),
    incidentId: nextOutage ? (incidentId ?? current.incidentId ?? "INC-PORTAL-001") : null,
    statusMessage:
      statusMessage ??
      (nextOutage
        ? "Widespread student portal outage is currently affecting logins and services. IT support is investigating."
        : "All student portal services are currently operational."),
    affectedSystems: affectedSystems ?? (nextOutage ? ["student_portal", "sso_login", "course_registration"] : []),
    lastUpdated: new Date().toISOString(),
  };

  const fullPath = path.join(SHARED_CONFIG_DIR, "system-status.json");
  const tmpPath = `${fullPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(updated, null, 2) + "\n", "utf8");
  try {
    fs.renameSync(tmpPath, fullPath);
  } catch (err) {
    // Windows NTFS can throw transient EPERM/EBUSY when another worker reads the file
    if (err.code === "EPERM" || err.code === "EBUSY") {
      try {
        fs.writeFileSync(fullPath, JSON.stringify(updated, null, 2) + "\n", "utf8");
      } finally {
        try { fs.unlinkSync(tmpPath); } catch { /* ignore */ }
      }
    } else {
      throw err;
    }
  }
  // Invalidate cache entry immediately
  fileCache.delete("system-status.json");
  compiledConfigCache = null;
  return updated;
}

export function normalizeConfidence(rawScore, confidenceConfig) {
  const { min, max, integer } = confidenceConfig;
  const num = Number(rawScore);
  if (!Number.isFinite(num)) return min;

  // Accept 0-1 floats cleanly when config scale is 0-100, and vice versa.
  let scaled = num;
  if (max === 100 && num >= 0 && num <= 1) {
    scaled = num * 100;
  } else if (max === 1 && num > 1 && num <= 100) {
    scaled = num / 100;
  }

  const clamped = Math.min(max, Math.max(min, scaled));
  return integer ? Math.round(clamped) : Number(clamped.toFixed(4));
}
