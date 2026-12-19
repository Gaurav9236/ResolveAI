import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { initStore, closeStore, getStoreMode } from "../src/store.js";
import { seedDemoDataIfEmpty } from "../src/seed.js";

const __scriptDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__scriptDir, "../.env") });

async function main() {
  await initStore();
  console.log(`[db:seed] Active store: ${getStoreMode()}`);
  const result = await seedDemoDataIfEmpty();
  console.log("[db:seed] Result:", JSON.stringify(result));
  await closeStore();
}

main().catch((err) => {
  console.error("[db:seed] Failed:", err.message);
  process.exit(1);
});
