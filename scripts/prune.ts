import postgres from "postgres";
import { pruneCache } from "../lib/steelman/read-cache";
import type { DatabaseQuery } from "../lib/steelman/db";

const url = process.env.DATABASE_URL;
const args = process.argv.slice(2);
if (!url || args.some((arg) => arg !== "--all-cache")) {
  console.error("Set DATABASE_URL; the only supported argument is --all-cache. No records were pruned.");
  process.exitCode = 1;
} else {
  const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 4 });
  const query: DatabaseQuery = async <Row extends Record<string, unknown>>(statement: string, params: (string | number)[] = []) =>
    await sql.unsafe<Row[]>(statement, params);
  try {
    if (args.includes("--all-cache")) await query("DELETE FROM steelman_read_cache");
    else await pruneCache(query);
    await query("DELETE FROM steelman_rate_limits WHERE resets_at <= now()");
    console.log("Steelman cache and rate limit cleanup completed. Feedback reservations were retained.");
  } catch {
    console.error("Cleanup failed. Verify the connection and database permissions.");
    process.exitCode = 1;
  } finally {
    await sql.end({ timeout: 2 });
  }
}
