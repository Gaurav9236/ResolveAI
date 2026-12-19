import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { maskMongoUri, extractMongoHost } from "../src/db/storeFactory.js";

const __scriptDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__scriptDir, "../.env") });

const uri = String(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017").trim();
const dbName = String(process.env.MONGODB_DB || "resolveai").trim();

async function main() {
  const host = extractMongoHost(uri);
  let conn;
  try {
    conn = await mongoose
      .createConnection(uri, {
        dbName,
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
      })
      .asPromise();

    const admin = conn.db.admin();
    const info = await admin.serverInfo();
    const collections = await conn.db.listCollections().toArray();

    console.log(`[db:check] Connected successfully`);
    console.log(`  URI:      ${maskMongoUri(uri)}`);
    console.log(`  Version:  MongoDB ${info.version}`);
    console.log(`  Database: ${conn.db.databaseName}`);

    if (collections.length === 0) {
      console.log("  Collections: (none yet — start the server or run `npm run db:seed`)");
    } else {
      console.log("  Collections:");
      for (const c of collections.sort((a, b) => a.name.localeCompare(b.name))) {
        const count = await conn.db.collection(c.name).countDocuments();
        console.log(`    - ${c.name}: ${count}`);
      }
    }
    await conn.close();
    process.exit(0);
  } catch (err) {
    if (conn) await conn.close().catch(() => {});
    console.error(
      `[db:check] MongoDB not reachable at ${host}. Is mongod running?`
    );
    console.error(`  URI:   ${maskMongoUri(uri)}`);
    console.error(`  Error: ${maskMongoUri(err.message)}`);
    console.error(
      "  Tip:   Run `docker compose up -d` or start your local mongod service, and prefer 127.0.0.1 over localhost."
    );
    process.exit(1);
  }
}

main();
