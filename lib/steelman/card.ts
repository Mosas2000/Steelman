import { CentaurError } from "../centaur/client";
import type { CentaurClient, CentaurFailure } from "../centaur/client";
import type { Asset, AssetTheses, Direction, SourceMessage, Thesis, ThesisDetail, TraderStats } from "../centaur/contracts";
import { liveThesesOnSide, opposite, performanceWindow, safeSourceUrl, visibleVoices } from "../centaur/evidence";

export type CaseSource = Pick<CentaurClient, "searchAssets" | "getAssets" | "getAssetTheses" | "getThesis"
  | "getMessages" | "getTraderStats" | "countOpenPositions" | "getSmartMoney" | "getCrowdFade">;

export type Read<T> = { kind: "known"; value: T } | { kind: "unavailable"; reason: CentaurFailure };
type StatsLine = { median: number | null; scored: number; sampled: number };
type Voice = { statement: string; writtenAt: string; truncated: boolean; original: string | null; platform: SourceMessage["source"]["platform"] | null };

export type ThesisCard = Omit<Thesis, "kind" | "side" | "debate"> & {
  side: Direction;
  visibleBackerTotal: number;
  sample: Read<TraderStats["filtersApplied"]["appliedTimeRange"] | null>;
  sourcesUnavailable: boolean;
  backers: { id: number; name: string; holding: ThesisDetail["backers"]["items"][number]["holding"]; voice: Voice | null;
    reasonsReturned: number; reasonsTotal: number; stats: StatsLine | null }[];
};

type ThesisEvidence = { kind: "unavailable"; reason: CentaurFailure } | { kind: "no-generation" }
  | { kind: "no-opposition"; bounded: boolean }
  | { kind: "opposition"; opposition: ThesisCard; debate: { question: string; sameSide: ThesisCard } | null; unmatchedDebate: boolean };

export type CaseCard = {
  asset: Pick<Asset, "id" | "name" | "symbol" | "resolvedAssetClass">;
  side: Direction;
  observedAt: string;
  thesisReadAt: string | null;
  generation: AssetTheses["generation"];
  evidence: ThesisEvidence;
  positioning: {
    long: Read<Awaited<ReturnType<CaseSource["countOpenPositions"]>>>;
    short: Read<Awaited<ReturnType<CaseSource["countOpenPositions"]>>>;
    smartMoney: Read<{ row: Awaited<ReturnType<CaseSource["getSmartMoney"]>>["results"][number] | null; calculationAt: string }>;
    crowdFade: Read<{ row: Awaited<ReturnType<CaseSource["getCrowdFade"]>>["results"][number] | null; calculationAt: string }>;
  };
};

async function read<T>(operation: () => Promise<T>): Promise<Read<T>> {
  try {
    return { kind: "known", value: await operation() };
  } catch (error) {
    if (error instanceof CentaurError) return { kind: "unavailable", reason: error.kind };
    throw error;
  }
}

function validDetail(detail: ThesisDetail, requestedId: number, assetId: number, generationId: number, side: Direction) {
  return detail.requestedId === requestedId && detail.thesis.id === detail.thesisId
    && detail.generation.id === generationId && detail.generation.state === "active"
    && detail.thesis.assetId === assetId && liveThesesOnSide([detail.thesis], side).length === 1;
}

export async function composeCase(source: CaseSource, asset: Asset, side: Direction, now: () => Date = () => new Date()): Promise<CaseCard> {
  const captured = now();
  const assetSummary = { id: asset.id, name: asset.name, symbol: asset.symbol, resolvedAssetClass: asset.resolvedAssetClass };
  const positioning = Promise.all([
    read(() => source.countOpenPositions(asset.id, "long")),
    read(() => source.countOpenPositions(asset.id, "short")),
    read(async () => {
      const data = await source.getSmartMoney();
      return { row: data.results.find((row) => row.assetId === asset.id) ?? null, calculationAt: data.calculationAt };
    }),
    read(async () => {
      const data = await source.getCrowdFade();
      return { row: data.results.find((row) => row.assetId === asset.id) ?? null, calculationAt: data.calculationAt };
    }),
  ]);
  const [theses, counts] = await Promise.all([read(() => readThesisEvidence(source, asset.id, side, now)), positioning]);
  const [long, short, smartMoney, crowdFade] = counts;
  return {
    asset: assetSummary, side, observedAt: captured.toISOString(),
    ...(theses.kind === "known" ? theses.value : { thesisReadAt: null, generation: null, evidence: theses }),
    positioning: { long, short, smartMoney, crowdFade },
  };
}

export async function readThesisEvidence(source: CaseSource, assetId: number, side: Direction, now: () => Date = () => new Date()): Promise<{
  evidence: ThesisEvidence; generation: AssetTheses["generation"]; thesisReadAt: string;
}> {
  const list = await source.getAssetTheses(assetId);
  if (list.assetId !== assetId) throw new CentaurError("response", undefined, "ASSET_ID_MISMATCH");
  const common = { generation: list.generation, thesisReadAt: now().toISOString() };
  if (!list.generation) {
    if (list.theses.length) throw new CentaurError("response", undefined, "INCONSISTENT_GENERATION");
    return { ...common, evidence: { kind: "no-generation" } };
  }

  const against = opposite(side);
  const winner = liveThesesOnSide(list.theses, against)[0];
  if (!winner) return { ...common, evidence: { kind: "no-opposition", bounded: list.theses.length >= 50 } };

  const primary = await source.getThesis(winner.id);
  if (!validDetail(primary, winner.id, assetId, list.generation.id, against)) throw new CentaurError("response", undefined, "THESIS_CHANGED");
  const debate = primary.thesis.debate;
  let paired: ThesisDetail | undefined;
  if (debate?.crux.trim()) {
    const ids = new Set(debate.counterpartIds);
    const ranked = liveThesesOnSide(list.theses, side).filter(({ id }) => ids.has(id)).map(({ id }) => id);
    const unseen = [...ids].filter((id) => !list.theses.some((thesis) => thesis.id === id));
    const candidates = [...ranked, ...unseen].filter((id) => id !== primary.thesisId).slice(0, 3);
    for (const id of candidates) {
      const candidate = await read(() => source.getThesis(id));
      if (candidate.kind === "unavailable") {
        if (candidate.reason === "not-found") continue;
        break;
      }
      const detail = candidate.value;
      if (validDetail(detail, id, assetId, list.generation.id, side) && detail.thesis.debate?.id === debate.id) {
        paired = detail;
        break;
      }
    }
  }

  const backersFor = (detail: ThesisDetail) => detail.backers.items.filter((backer) => backer.counts && !backer.muted).slice(0, 6);
  const pairs = [{ detail: primary, side: against }, ...(paired ? [{ detail: paired, side }] : [])];
  const messageIds = [...new Set(pairs.flatMap(({ detail, side }) => backersFor(detail)
    .flatMap((backer) => visibleVoices(backer, side).flatMap((reason) => reason.source ? [reason.source.messageId] : []))))];
  const period = performanceWindow(now());
  const [messages, ...stats] = await Promise.all([
    messageIds.length ? read(() => source.getMessages(messageIds)) : Promise.resolve({ kind: "known", value: { results: [] } } as const),
    ...pairs.map(async ({ detail, side }) => {
      const ids = [...new Set(backersFor(detail).map(({ traderId }) => traderId))];
      return ids.length ? read(() => source.getTraderStats(ids, assetId, side, period.start, period.end)) : null;
    }),
  ]);
  const messagesById = new Map(messages.kind === "known" ? messages.value.results.map((message) => [message.id, message]) : []);
  const [oppositionCard, sameSideCard] = pairs.map(({ detail, side }, index): ThesisCard => {
    const history = stats[index];
    const statsByTrader = new Map(history?.kind === "known" ? history.value.results.map((trader) => [trader.traderId, trader.summary.timeBasedPerformances["7D"]]) : []);
    const { id, title, statement, status, category, horizon, mustBeTrue, wrongIf, importance, backerCount, lastSupportAt } = detail.thesis;
    return {
      id, side, title, statement, status, category, horizon, mustBeTrue, wrongIf, importance, backerCount, lastSupportAt,
      visibleBackerTotal: detail.backers.total,
      sample: history?.kind === "unavailable" ? history : { kind: "known", value: history?.value.filtersApplied.appliedTimeRange ?? null },
      sourcesUnavailable: messages.kind === "unavailable",
      backers: backersFor(detail).map((backer) => {
        const candidates = visibleVoices(backer, side).flatMap((reason): Voice[] => {
          if (!reason.source) return [];
          const linked = messagesById.get(reason.source.messageId);
          const message = linked?.traderId === backer.traderId ? linked : null;
          return [{ statement: reason.source.statement, writtenAt: message?.source.preview.writtenAt ?? reason.messageWrittenAt,
            truncated: reason.source.truncated, original: message ? safeSourceUrl(message) : null, platform: message?.source.platform ?? null }];
        });
        const values = statsByTrader.get(backer.traderId);
        const coverage = values?.coverage;
        const stats = coverage && coverage.scoredPositionsCount <= coverage.sampledPositionsCount ? {
          median: coverage.scoredPositionsCount > 0 ? values.medianReturnPercentage : null,
          scored: coverage.scoredPositionsCount, sampled: coverage.sampledPositionsCount,
        } : null;
        return { id: backer.traderId, name: backer.traderName, holding: backer.holding, reasonsReturned: backer.reasons.length, reasonsTotal: backer.reasonsTotal,
          voice: candidates.find((candidate) => candidate.original) ?? candidates[0] ?? null, stats };
      }),
    };
  });

  return { ...common, generation: { ...list.generation, dirty: list.generation.dirty || primary.generation.dirty || !!paired?.generation.dirty }, evidence: { kind: "opposition", opposition: oppositionCard,
    debate: debate && sameSideCard ? { question: debate.crux, sameSide: sameSideCard } : null,
    unmatchedDebate: debate !== null && !sameSideCard } };
}
