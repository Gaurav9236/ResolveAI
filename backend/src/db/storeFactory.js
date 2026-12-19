import { createMemoryStore } from "./memoryStore.js";
import { createMongoStore } from "./mongoStore.js";

const DEFAULT_LOCAL_URI = "mongodb://127.0.0.1:27017";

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

/**
 * Selects and initializes the active ResolveAI store driver:
 *   STORE_DRIVER = memory | json | mongo (default: memory)
 * Safe fallback: if STORE_DRIVER=mongo and connection fails or times out within 5s,
 * log a clear masked warning, fall back to memory-fallback, and keep the server running.
 */
export async function initStoreDriver({
  driver = process.env.STORE_DRIVER,
  mongoUri = process.env.MONGODB_URI,
  mongoDb = process.env.MONGODB_DB || "resolveai",
  timeoutMs = 5000,
} = {}) {
  const requested = String(driver || "memory").trim().toLowerCase();
  console.log(`[store] driver requested: ${requested}`);

  if (requested === "json") {
    const store = createMemoryStore({ persist: true, driverLabel: "json" });
    await store.init();
    return store;
  }

  if (requested === "mongo") {
    const effectiveUri = String(mongoUri ?? DEFAULT_LOCAL_URI).trim();
    if (!effectiveUri) {
      console.warn(
        `[store] MongoDB NOT reachable (MONGODB_URI is empty). Falling back to in-memory store. Is mongod running?`
      );
      const fallback = createMemoryStore({ persist: false, driverLabel: "memory-fallback" });
      await fallback.init();
      return fallback;
    }

    const host = extractMongoHost(effectiveUri);
    const displayTarget = `${maskMongoUri(effectiveUri).replace(/\/$/, "")}/${mongoDb}`;
    console.log(`[store] connecting to ${displayTarget} ...`);

    const mongo = createMongoStore({ uri: effectiveUri, dbName: mongoDb, timeoutMs });
    try {
      const info = await mongo.init();
      const ver = info?.serverVersion ? `, server v${info.serverVersion}` : "";
      console.log(`[store] MongoDB connected (db: ${info?.dbName || mongoDb}${ver})`);
      return mongo;
    } catch (err) {
      await mongo.close().catch(() => {});
      console.warn(
        `[store] MongoDB NOT reachable at ${host} (${maskMongoUri(err.message)}). Falling back to in-memory store. Is mongod running?`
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
