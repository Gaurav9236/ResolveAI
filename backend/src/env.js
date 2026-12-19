import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __envDir = path.dirname(fileURLToPath(import.meta.url));
export const ENV_FILE_PATH = path.resolve(__envDir, "../.env");
export const ENV_FILE_EXISTS = fs.existsSync(ENV_FILE_PATH);

if (ENV_FILE_EXISTS) {
  dotenv.config({ path: ENV_FILE_PATH });
} else {
  console.warn(
    `[env] .env not found at ${ENV_FILE_PATH}. Copy .env.example to .env (continuing with defaults).`
  );
}

// Warn loudly if .env.example-style placeholders are used as real values (never print secret values)
const PLACEHOLDER_RX = /^(your[_-]?|replace[_-]?|change[_-]?me|example|xxx+|<.+>)$/i;
for (const key of ["GROQ_API_KEY", "WEBHOOK_KEY", "INVITE_CODE"]) {
  const val = String(process.env[key] || "").trim();
  if (val && PLACEHOLDER_RX.test(val)) {
    console.warn(
      `[env] WARNING: ${key} appears to be a placeholder value. Replace it in backend/.env or leave it blank.`
    );
  }
}

export function getEnvMeta() {
  return {
    envPath: ENV_FILE_PATH,
    envExists: ENV_FILE_EXISTS,
  };
}
