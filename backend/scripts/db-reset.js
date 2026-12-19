import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { initStore, resetStore, closeStore, getStoreMode } from "../src/store.js";

const __scriptDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__scriptDir, "../.env") });

const force = process.argv.includes("--force");
const isProd = process.env.NODE_ENV === "production";

if (isProd && !force) {
  console.error(
    "[db:reset] Refusing to reset database when NODE_ENV=production. Pass --force to override."
  );
  process.exit(1);
}

async function main() {
  await initStore();
  console.log(`[db:reset] Active store: ${getStoreMode()}`);
  const result = await resetStore({ includeAuth: false });
  console.log("[db:reset] Result:", JSON.stringify(result));
  await closeStore();
}

main().catch((err) => {
  console.error("[db:reset] Failed:", err.message);
  process.exit(1);
});
