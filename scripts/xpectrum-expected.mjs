import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runPipeline } from "../backend/src/pipeline/runPipeline.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TEST_DIR = path.resolve(__dirname, "../docs/xpectrum-tests");

const files = fs
  .readdirSync(TEST_DIR)
  .filter((f) => f.endsWith(".json"))
  .sort();

console.log(`Running ${files.length} Xpectrum comparison payloads through ResolveAI real pipeline...\n`);

for (const file of files) {
  const fullPath = path.join(TEST_DIR, file);
  const tc = JSON.parse(fs.readFileSync(fullPath, "utf8"));
  const { record } = await runPipeline(tc.payload, {
    forceFallback: true,
    systemStatusOverride: tc.systemStatusOverride || null,
  });

  console.log(`=== ${tc.id}: ${tc.description} (${file}) ===`);
  console.log("INPUT:", JSON.stringify(tc.payload));
  if (tc.systemStatusOverride) {
    console.log("SYSTEM STATUS OVERRIDE:", JSON.stringify(tc.systemStatusOverride));
  }
  console.log("ACTUAL OUTPUT:");
  console.log(JSON.stringify(record.output, null, 2));
  console.log();
}
