import { CentaurError, createCentaurClient } from "../lib/centaur/client";
import type { Asset, Direction } from "../lib/centaur/contracts";
import { liveThesesOnSide, opposite, performanceWindow, safeSourceUrl, visibleVoices } from "../lib/centaur/evidence";

const sides = ["long", "short"] as const;
const classes = ["crypto", "stocks", "indices", "commodities", "fx"] as const;
const inputs = ["BTC", "ETH", "SOL", "XRP", "BNB", "DOGE", "HYPE", "SPY", "QQQ", "NVDA", "TSLA", "AAPL", "MSFT", "GLD", "USO", "EURUSD"];

async function main() {
  const apiKey = process.env.CENTAUR_API_KEY?.trim();
  if (!apiKey) {
    console.log("Live coverage unverified: CENTAUR_API_KEY is not configured. No requests made.");
    return;
  }

  const client = createCentaurClient({ apiKey });
  const assets = new Map<number, Asset>();
  const discovered = new Set<number>();
  for (const assetClass of classes) {
    for (const side of sides) {
      const { theses } = await client.listTopTheses(assetClass, side);
      for (const thesis of theses.slice(0, 4)) discovered.add(thesis.assetId);
    }
  }
  let unresolved = 0;
  for (const search of inputs) {
    const { results, meta } = await client.searchAssets(search);
    const exact = results.filter((asset) => asset.symbol.toUpperCase() === search
      || asset.instruments.some((instrument) => instrument.ticker.toUpperCase() === search));
    const unique = !meta.hasMore && results.length === 1 ? results[0] : exact.length === 1 ? exact[0] : undefined;
    if (unique) assets.set(unique.id, unique);
    else unresolved++;
  }
  const discoveredIds = [...discovered].filter((id) => !assets.has(id));
  if (discoveredIds.length && assets.size < 20) {
    const { results } = await client.getAssets(discoveredIds);
    for (const asset of results.slice(0, 20 - assets.size)) assets.set(asset.id, asset);
  }

  const rows: { assetId: number; side: Direction; built: boolean; opposition: boolean; paired: boolean; source: boolean; pairedSources: boolean; scored: boolean }[] = [];
  const time = performanceWindow(new Date());
  for (const asset of assets.values()) {
    const read = await client.getAssetTheses(asset.id);
    if (read.assetId !== asset.id) throw new CentaurError("response", undefined, "ASSET_ID_MISMATCH");
    const details = new Map<number, ReturnType<typeof client.getThesis>>();
    function detail(id: number) {
      const pending = details.get(id) ?? client.getThesis(id);
      details.set(id, pending);
      return pending;
    }

    for (const side of sides) {
      const opposition = liveThesesOnSide(read.theses, opposite(side))[0];
      const row = { assetId: asset.id, side, built: read.generation !== null, opposition: false, paired: false, source: false, pairedSources: false, scored: false };
      rows.push(row);
      if (!read.generation || !opposition) continue;
      const against = await detail(opposition.id);
      if (against.thesis.assetId !== asset.id || !liveThesesOnSide([against.thesis], opposite(side)).length) continue;
      row.opposition = true;
      const debate = against.thesis.debate;
      const candidateId = debate?.counterpartIds[0];
      const candidate = candidateId ? await detail(candidateId) : null;
      const paired = candidate && candidate.thesis.assetId === asset.id && candidate.thesis.debate?.id === debate?.id
        && liveThesesOnSide([candidate.thesis], side).length ? candidate : null;
      row.paired = paired !== null;

      const refs = against.backers.items.flatMap((backer) => visibleVoices(backer, opposite(side)).map((reason) => reason.source?.messageId));
      const pairedRefs = paired?.backers.items.flatMap((backer) => visibleVoices(backer, side).map((reason) => reason.source?.messageId)) ?? [];
      const ids = [...new Set([...refs, ...pairedRefs].filter((id): id is string => !!id))];
      if (ids.length) {
        const { results } = await client.getMessages(ids);
        const linked = new Set(results.filter(safeSourceUrl).map(({ id }) => id));
        row.source = refs.some((id) => id !== undefined && linked.has(id));
        row.pairedSources = row.source && pairedRefs.some((id) => id !== undefined && linked.has(id));
      }
      const traderIds = [...new Set(against.backers.items.filter((backer) => backer.counts && !backer.muted).map(({ traderId }) => traderId))];
      if (traderIds.length) {
        const { results } = await client.getTraderStats(traderIds, asset.id, opposite(side), time.start, time.end);
        row.scored = results.some((trader) => trader.summary.timeBasedPerformances["7D"].coverage.scoredPositionsCount > 0);
      }
    }
  }

  console.table(rows);
  console.log(JSON.stringify({
    assetsTested: assets.size,
    directionsTested: rows.length,
    unresolvedPopularInputs: unresolved,
    directionsWithThesisGeneration: rows.filter((row) => row.built).length,
    directionsWithOpposition: rows.filter((row) => row.opposition).length,
    directionsWithPairedCrux: rows.filter((row) => row.paired).length,
    directionsWithInspectableSourceLink: rows.filter((row) => row.source).length,
    directionsWithScoredBacker: rows.filter((row) => row.scored).length,
    demoCandidateAssetIds: [...new Set(rows.filter((row) => row.paired && row.pairedSources && row.scored).map((row) => row.assetId))],
    fallbackDirections: rows.filter((row) => !row.opposition).length,
  }, null, 2));
  console.log("This is an account-scoped sample, not an inventory. Spot-check source links manually before recording a demo.");
}

main().catch((error: unknown) => {
  if (error instanceof CentaurError) {
    console.error("Audit did not complete:", error.message, {
      requestId: error.requestId, retryAfterSeconds: error.retryAfterSeconds,
    });
  } else console.error("Audit did not complete due to an internal error.");
  process.exitCode = 1;
});
