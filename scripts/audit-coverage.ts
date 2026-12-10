import { CentaurError, createCentaurClient } from "../lib/centaur/client";
import type { Asset, Direction } from "../lib/centaur/contracts";
import { readThesisEvidence } from "../lib/steelman/card";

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
    const unique = !meta.hasMore ? (results.length === 1 ? results[0] : exact.length === 1 ? exact[0] : undefined) : undefined;
    if (unique) assets.set(unique.id, unique);
    else unresolved++;
  }
  const discoveredIds = [...discovered].filter((id) => !assets.has(id));
  if (discoveredIds.length && assets.size < 20) {
    const { results } = await client.getAssets(discoveredIds);
    for (const asset of results.slice(0, 20 - assets.size)) assets.set(asset.id, asset);
  }

  type Row = { assetId: number; side: Direction; built: boolean; opposition: boolean; paired: boolean | null;
    source: boolean | null; pairedSources: boolean | null; scored: boolean | null; fallbackWithPositions: boolean };
  const rows: Row[] = [];
  for (const asset of assets.values()) {
    const read = await client.getAssetTheses(asset.id);
    if (read.assetId !== asset.id) throw new CentaurError("response", undefined, "ASSET_ID_MISMATCH");
    const details = new Map<number, ReturnType<typeof client.getThesis>>();
    const source = { ...client, getAssetTheses: async () => read, getThesis(id: number) {
      const pending = details.get(id) ?? client.getThesis(id);
      details.set(id, pending);
      return pending;
    } };
    let hasPositions: boolean | undefined;

    for (const side of sides) {
      const { evidence } = await readThesisEvidence(source, asset.id, side);
      const row: Row = { assetId: asset.id, side, built: read.generation !== null, opposition: false, paired: null, source: null, pairedSources: null, scored: null, fallbackWithPositions: false };
      rows.push(row);
      if (evidence.kind === "unavailable") throw new CentaurError(evidence.reason);
      if (evidence.kind !== "opposition") {
        if (hasPositions === undefined) {
          const counts = await Promise.all(sides.map((direction) => client.countOpenPositions(asset.id, direction)));
          hasPositions = counts.some(({ count }) => count > 0);
        }
        row.fallbackWithPositions = hasPositions && (evidence.kind === "no-generation" || !evidence.bounded);
        continue;
      }
      row.opposition = true;
      row.paired = evidence.unmatchedDebate ? null : evidence.debate !== null;
      const primary = evidence.opposition;
      row.source = primary.sourcesUnavailable ? null : primary.backers.some((backer) => !!backer.voice?.original);
      row.pairedSources = row.source === null || evidence.unmatchedDebate || evidence.debate?.sameSide.sourcesUnavailable ? null
        : row.source && !!evidence.debate?.sameSide.backers.some((backer) => !!backer.voice?.original);
      row.scored = primary.sample.kind === "unavailable" ? null : primary.backers.some((backer) => (backer.stats?.scored ?? 0) > 0);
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
    fallbackCandidates: rows.filter((row) => row.fallbackWithPositions).map(({ assetId, side }) => ({ assetId, side })),
  }, null, 2));
  console.log("This is an account-scoped sample, not an inventory. Null means unverified or not applicable. Open candidate source links manually before recording a demo.");
}

main().catch((error: unknown) => {
  if (error instanceof CentaurError) {
    console.error("Audit did not complete:", error.message, {
      requestId: error.requestId, retryAfterSeconds: error.retryAfterSeconds,
    });
  } else console.error("Audit did not complete due to an internal error.");
  process.exitCode = 1;
});
