import { readdir, readFile } from "node:fs/promises";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is required. No migration was run.");
  process.exitCode = 1;
} else {
  const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 4 });
  try {
    const dir = new URL("../db/", import.meta.url);
    const names = (await readdir(dir)).filter((name) => /^\d+_\w+\.sql$/.test(name)).sort();
    await sql.begin(async (transaction) => {
      for (const name of names) await transaction.unsafe(await readFile(new URL(name, dir), "utf8")).simple();
    });
    console.log("Steelman database schema is up to date.");
  } catch {
    console.error("Migration failed. Verify the connection and database permissions.");
    process.exitCode = 1;
  } finally {
    await sql.end({ timeout: 2 });
  }
}
