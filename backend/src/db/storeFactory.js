import { createMemoryStore } from "./memoryStore.js";
import { createMongoStore } from "./mongoStore.js";
import { getEnvMeta } from "../env.js";

const DEFAULT_LOCAL_URI = "mongodb://127.0.0.1:27017";
const VALID_DRIVERS = new Set(["memory", "json", "mongo"]);

export function maskMongoUri(rawUri) {
  try {
    const parsed = new URL(String(rawUri));
    if (parsed.password) {
      parsed.password = "***";
    }
    return parsed.toString();
  } catch {
    return String(rawUri).replace(/:\/\/([^:@/]+):([^@/]+)@/, "://$1:***@");
  }
}

export function extractMongoHost(rawUri) {
  try {
    return new URL(String(rawUri)).host || "unknown";
  } catch {
    return maskMongoUri(rawUri);
  }
}

export function normalizeStoreDriver(raw) {
  const cleaned = String(raw ?? "")
    .trim()
    .replace(/^['"]+|['"]+$/g, "")
    .trim()
    .toLowerCase();
  if (!cleaned) return { driver: "memory", valid: true, wasEmpty: true };
  if (!VALID_DRIVERS.has(cleaned)) {
    return { driver: cleaned, valid: false, wasEmpty: false };
  }
  return { driver: cleaned, valid: true, wasEmpty: false };
}

/**
 * Selects and initializes the active ResolveAI store driver:
 *   STORE_DRIVER = memory | json | mongo (default: memory)
 * Safe fallback: if STORE_DRIVER=mongo and connection fails or times out within 5s,
 * log a clear masked warning with the actual error, fall back to memory-fallback,
 * and keep the server running.
 */
export async function initStoreDriver({
  driver = process.env.STORE_DRIVER,
  mongoUri = process.env.MONGODB_URI,
  mongoDb = process.env.MONGODB_DB || "resolveai",
  timeoutMs = 5000,
} = {}) {
  const { envPath, envExists } = getEnvMeta();
  const parsed = normalizeStoreDriver(driver);

  console.log(`[store] .env path: ${envPath} (exists: ${envExists})`);
  if (!parsed.valid) {
    console.warn(
      `[store] WARNING: Unknown STORE_DRIVER="${parsed.driver}" (expected: memory | json | mongo). Falling back to memory.`
    );
    const fallback = createMemoryStore({ persist: false, driverLabel: "memory" });
    await fallback.init();
    return fallback;
  }

  const requested = parsed.driver;
  console.log(`[store] driver requested: ${requested}`);

  if (requested === "json") {
    const store = createMemoryStore({ persist: true, driverLabel: "json" });
    await store.init();
    return store;
  }

  if (requested === "mongo") {
    const effectiveUri = String(mongoUri ?? DEFAULT_LOCAL_URI)
      .trim()
      .replace(/^['"]+|['"]+$/g, "")
      .trim();

    if (!effectiveUri) {
      console.warn(
        `[store] MongoDB NOT reachable: MONGODB_URI is empty. Falling back to in-memory store.`
      );
      const fallback = createMemoryStore({ persist: false, driverLabel: "memory-fallback" });
      await fallback.init();
      return fallback;
    }

    const cleanDb = String(mongoDb || "resolveai")
      .trim()
      .replace(/^['"]+|['"]+$/g, "")
      .trim() || "resolveai";

    const displayTarget = `${maskMongoUri(effectiveUri).replace(/\/$/, "")}/${cleanDb}`;
    console.log(`[store] connecting to ${displayTarget} ...`);

    const mongo = createMongoStore({ uri: effectiveUri, dbName: cleanDb, timeoutMs });
    try {
      const info = await mongo.init();
      const ver = info?.serverVersion ? `, server v${info.serverVersion}` : "";
      console.log(`[store] MongoDB connected (db: ${info?.dbName || cleanDb}${ver})`);
      return mongo;
    } catch (err) {
      await mongo.close().catch(() => {});
      console.warn(
        `[store] MongoDB NOT reachable: ${maskMongoUri(err.message)}. Falling back to in-memory store.`
      );
      const fallback = createMemoryStore({ persist: false, driverLabel: "memory-fallback" });
      await fallback.init();
      return fallback;
    }
  }

  const mem = createMemoryStore({ persist: false, driverLabel: "memory" });
  await mem.init();
  return mem;
}
