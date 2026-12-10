import postgres from "postgres";
import { assetId } from "../lib/centaur/contracts";
import { liveThesesOnSide } from "../lib/centaur/evidence";
import { createCoordinatedSource } from "../lib/steelman/coordinated-source";
import type { DatabaseQuery } from "../lib/steelman/db";
import { createPostgresCache } from "../lib/steelman/read-cache";

async function main() {
  const [group, ...args] = process.argv.slice(2);
  if ((group !== "theses" && group !== "positioning") || !args.length || args.length > 50
    || args.some((arg) => !/^[1-9]\d*$/.test(arg) || !assetId.safeParse(Number(arg)).success)) {
    throw new Error("Usage: npm run cache:warm -- <theses|positioning> <1 to 50 audited numeric asset IDs>");
  }
  const ids = [...new Set(args.map(Number))];
  const apiKey = process.env.CENTAUR_API_KEY?.trim();
  const url = process.env.DATABASE_URL;
  const cacheTheses = process.env.CENTAUR_THESIS_CACHE_APPROVED === "true";
  if (!apiKey || !url || process.env.CENTAUR_DATA_MODE !== "live" || process.env.CENTAUR_PUBLIC_DATA_APPROVED !== "true"
    || process.env.CENTAUR_CACHE_APPROVED !== "true" || (group === "theses" && !cacheTheses)) {
    console.log("Warm-up skipped: live credentials, database or the required display/cache approval is missing. No requests made.");
    return;
  }

  const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 4 });
  const query: DatabaseQuery = async <Row extends Record<string, unknown>>(statement: string, params: (string | number)[] = []) => sql.unsafe<Row[]>(statement, params);
  try {
    await query("SELECT cache_key FROM steelman_read_cache LIMIT 0");
    const { source, observations } = createCoordinatedSource(apiKey, createPostgresCache(query), cacheTheses)();
    const allowed = new Set((await source.getAssets(ids)).results.map((asset) => asset.id));
    if (!ids.every((id) => allowed.has(id))) throw new Error("Asset selection could not be verified");
    if (group === "positioning") await Promise.all([source.getSmartMoney(), source.getCrowdFade()]);
    for (const id of ids) {
      if (group === "positioning") {
        await Promise.all([source.countOpenPositions(id, "long"), source.countOpenPositions(id, "short")]);
      } else {
        const list = await source.getAssetTheses(id);
        if (list.assetId !== id) throw new Error("Asset selection changed");
        for (const side of ["short", "long"] as const) {
          const top = liveThesesOnSide(list.theses, side)[0];
          if (top) await source.getThesis(top.id);
        }
      }
      if (observations[group === "theses" ? "thesis" : "positioning"]?.stale) throw new Error("Refresh failed");
    }
    console.log(`Completed ${group} warm-up reads for ${ids.length} asset(s). No feedback was sent.`);
  } finally {
    await sql.end({ timeout: 2 });
  }
}

main().catch(() => {
  console.error("Warm-up did not complete. Check the group (theses or positioning), 1-50 numeric IDs, access, quota and schema.");
  process.exitCode = 1;
});
