import type { Asset, AssetTheses, Backer, Direction, SourceMessage, Thesis, ThesisDetail } from "../centaur/contracts";
import { CentaurError } from "../centaur/client";
import type { CaseSource } from "./card";

// All arguments, people, timestamps and metrics here are invented for the fixture mode.
const at = "2026-12-09T12:00:00.000Z";
export const fixtureAssets: Asset[] = [
  { id: 900001, symbol: "ETH", name: "Ethereum", slug: "ethereum", resolvedAssetClass: "crypto", matchedInstrumentId: null, instruments: [{ id: 910001, ticker: "ETH" }] },
  { id: 900002, symbol: "BTC", name: "Bitcoin", slug: "bitcoin", resolvedAssetClass: "crypto", matchedInstrumentId: null, instruments: [{ id: 910002, ticker: "BTC" }] },
  { id: 900003, symbol: "SOL", name: "Solana", slug: "solana", resolvedAssetClass: "crypto", matchedInstrumentId: null, instruments: [{ id: 910003, ticker: "SOL" }] },
];

const debate = { id: 950001, crux: "Does more rollup activity actually increase what users pay to settle on Ethereum?" };
const thesis: Thesis = {
  id: 920001, kind: "standard", side: "short", status: "active", category: "Fundamental", horizon: "swing",
  title: "Rollup growth is not paying Ethereum.",
  statement: "Activity can rise across rollups without increasing the fees paid to Ethereum. Cheaper settlement does not, by itself, translate into more value for ETH.",
  mustBeTrue: "Rollup batching keeps total settlement fees flat even as transactions grow.",
  wrongIf: "Settlement fees rise alongside rollup activity for several weeks.",
  importance: 24.7, backerCount: 5, lastSupportAt: at,
  debate: { ...debate, counterpartIds: [920002] },
};
const ethLong: Thesis = {
  ...thesis, id: 920002, side: "long", title: "Settlement demand will catch up to usage.",
  statement: "Lower data costs can attract enough new rollup demand to raise aggregate settlement fees even as each transaction gets cheaper.",
  mustBeTrue: "New settlement demand grows faster than the savings from batching.",
  wrongIf: "Rollup activity keeps growing while settlement fees stay flat.",
  importance: 17.8, backerCount: 2, debate: { ...debate, counterpartIds: [920001] },
};
const otherEthLong: Thesis = {
  ...ethLong, id: 920004, title: "Stablecoin settlement is the stronger demand story.",
  statement: "More stablecoin activity can create demand for Ethereum blockspace independently of the rollup fee debate.",
  mustBeTrue: "Growth in stablecoin settlement shows up in mainnet transactions.",
  wrongIf: "Stablecoin demand grows without a rise in mainnet settlement.",
  importance: 21.3, backerCount: 1, debate: null,
};
const btcLong: Thesis = {
  ...ethLong, id: 920003, title: "Spot demand is absorbing supply.",
  statement: "Persistent spot bids can absorb supply without depending on crowded derivatives positioning.",
  mustBeTrue: "Spot demand stays broad rather than relying on a single source.",
  wrongIf: "Spot demand drops while leveraged activity increases.",
  status: "emerging", importance: 12.9, backerCount: 1, debate: null,
};

function voice(traderId: number, traderName: string, side: Direction, statement: string, holding: boolean): Backer {
  return { traderId, traderName, counts: true, muted: false, reasonsTotal: 1,
    holding: holding ? { positionId: traderId + 1000, direction: side, openedAt: at } : null,
    reasons: [{ id: traderId + 2000, side, hasQualifyingRow: true, messageWrittenAt: at, end: null,
      source: { messageId: `fixture-${traderId}`, statement, truncated: false } }],
  };
}

const records = [
  { assetId: 900001, thesis, backers: [
    voice(930001, "Harbor Desk", "short", "I would compare <b>weekly settlement fees</b> with activity before calling rollup growth a tailwind.", true),
    voice(930002, "Field Note Research", "short", "Processing more transactions per batch can leave users paying the base layer the same total amount.", false),
  ] },
  { assetId: 900001, thesis: ethLong, backers: [
    voice(930003, "Birch Research", "long", "A cheaper settlement layer could bring in enough new use to offset the lower fee per transaction.", true),
  ] },
  { assetId: 900001, thesis: otherEthLong, backers: [
    voice(930004, "Ledger Street", "long", "Stablecoin settlement and the fees from rollups are separate demand stories.", false),
  ] },
  { assetId: 900002, thesis: btcLong, backers: [
    voice(930005, "Northline Research", "long", "In this example I am watching spot demand, not the direction of futures positions.", false),
  ] },
];

export const fixtureSource: CaseSource = {
  async searchAssets(search) {
    const key = search.toLowerCase();
    return { results: fixtureAssets.filter((asset) => `${asset.symbol} ${asset.name}`.toLowerCase().includes(key)), meta: { hasMore: false } };
  },
  async getAssets(ids) {
    return { results: fixtureAssets.filter((asset) => ids.includes(asset.id)), meta: { hasMore: false } };
  },
  async getAssetTheses(assetId): Promise<AssetTheses> {
    const theses = records.filter((item) => item.assetId === assetId).map((item) => item.thesis);
    return { assetId, generation: theses.length ? { id: 940001, asOfDay: "2026-12-09", dirty: false } : null, theses };
  },
  async getThesis(id): Promise<ThesisDetail> {
    const record = records.find((item) => item.thesis.id === id);
    if (!record) throw new CentaurError("not-found", 404, "THESIS_NOT_FOUND");
    return { thesisId: id, requestedId: id, mergedFromId: null, generation: { id: 940001, state: "active", dirty: false }, thesis: { ...record.thesis, assetId: record.assetId },
      backers: { items: record.backers, total: record.backers.length, returned: record.backers.length } };
  },
  async getMessages(ids) {
    return { results: ids.map((id): SourceMessage => ({ id, traderId: Number(id.replace("fixture-", "")),
      source: { platform: "X", preview: { url: id === "fixture-930001" ? "javascript:void(0)" : null, writtenAt: at } } })) };
  },
  async getTraderStats(ids, _assetId, _side, startTime, endTime) {
    const results = ids.filter((id) => id !== 930005).map((traderId) => {
      const sampledPositionsCount = traderId === 930002 ? 4 : 28;
      const scoredPositionsCount = traderId === 930002 ? 2 : 21;
      return { traderId, summary: { timeBasedPerformances: { "7D": {
        medianReturnPercentage: traderId === 930002 ? -0.7 : 2.4,
        coverage: { sampledPositionsCount, scoredPositionsCount },
      } } } };
    });
    return { filtersApplied: { appliedTimeRange: { startTime, endTime } }, results };
  },
  async countOpenPositions(assetId, direction) {
    const counts = assetId === 900001 ? [34, 17] : assetId === 900002 ? [23, 18] : [4, 2];
    return { count: counts[direction === "long" ? 0 : 1], observedAt: at };
  },
  async getSmartMoney() {
    return { calculationAt: at, results: [{ assetId: 900001, gap: 19.4,
      smart: { direction: "short", netPercent: -7.2, eligibleCount: 22 }, crowd: { direction: "long", netPercent: 12.2, eligibleCount: 78 } }] };
  },
  async getCrowdFade() {
    return { calculationAt: at, results: [{ assetId: 900001, direction: "long", fadeDirection: "short", net: 13 }] };
  },
};
