import { readFile } from "node:fs/promises";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is required. No migration was run.");
  process.exitCode = 1;
} else {
  const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 4 });
  try {
    const migration = await readFile(new URL("../db/001_feedback.sql", import.meta.url), "utf8");
    await sql.begin(async (transaction) => { await transaction.unsafe(migration).simple(); });
    console.log("Steelman database schema is up to date.");
  } catch {
    console.error("Migration failed. Verify the connection and database permissions.");
    process.exitCode = 1;
  } finally {
    await sql.end({ timeout: 2 });
  }
}
