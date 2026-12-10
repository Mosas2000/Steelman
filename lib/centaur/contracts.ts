import { z } from "zod";

export const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const assetId = id.max(2147483647);
export const timestamp = z.iso.datetime({ offset: true });
export const direction = z.enum(["long", "short"]);
export const assetClass = z.enum(["crypto", "stocks", "indices", "commodities", "fx", "other"]);
const count = z.number().int().nonnegative();

export const asset = z.object({
  id: assetId,
  symbol: z.string(),
  name: z.string(),
  slug: z.string().nullable(),
  resolvedAssetClass: assetClass,
  matchedInstrumentId: id.nullable(),
  instruments: z.array(z.object({ id, ticker: z.string() })),
});

export const assets = z.object({ results: z.array(asset), meta: z.object({ hasMore: z.boolean() }) });

export const thesis = z.object({
  id,
  kind: z.enum(["standard", "technical"]),
  side: z.enum(["long", "short", "both"]),
  status: z.enum(["active", "emerging", "stale", "invalidated", "target_hit", "expired", "played_out"]),
  title: z.string(),
  statement: z.string(),
  category: z.string(),
  horizon: z.enum(["tactical", "swing", "structural"]).nullable(),
  mustBeTrue: z.string().nullable(),
  wrongIf: z.string().nullable(),
  importance: z.number().nonnegative(),
  backerCount: count,
  lastSupportAt: timestamp.nullable(),
  debate: z.object({ id, crux: z.string(), counterpartIds: z.array(id) }).nullable(),
});

export const topTheses = z.object({ theses: z.array(thesis.extend({ assetId })) });

export const assetTheses = z.object({
  assetId,
  generation: z.object({ id, asOfDay: z.iso.date().nullable(), dirty: z.boolean() }).nullable(),
  theses: z.array(thesis),
});

export const backerReason = z.object({
  id,
  side: direction,
  hasQualifyingRow: z.boolean(),
  messageWrittenAt: timestamp,
  end: z.object({ at: timestamp }).nullable(),
  source: z.object({ messageId: z.string().min(1), statement: z.string(), truncated: z.boolean() }).nullable(),
});

export const backer = z.object({
  traderId: id,
  traderName: z.string(),
  counts: z.boolean(),
  muted: z.boolean(),
  holding: z.object({ positionId: id, direction, openedAt: timestamp }).nullable(),
  reasonsTotal: count,
  reasons: z.array(backerReason).max(3),
});

// Only the first detail page is requested, so thesis and backers must be present.
export const thesisDetail = z.object({
  requestedId: id,
  thesisId: id,
  mergedFromId: id.nullable(),
  generation: z.object({ id, state: z.enum(["building", "active", "retired"]), dirty: z.boolean() }),
  thesis: thesis.extend({ assetId }),
  backers: z.object({ items: z.array(backer), total: count, returned: count }),
});

export const sourceMessage = z.object({
  id: z.string(),
  traderId: id,
  source: z.object({
    platform: z.enum(["X", "TELEGRAM"]),
    preview: z.object({ url: z.string().nullable(), writtenAt: timestamp }),
  }),
});

export const messages = z.object({ results: z.array(sourceMessage) });

export const traderStats = z.object({
  filtersApplied: z.object({
    appliedTimeRange: z.object({ startTime: timestamp.nullable(), endTime: timestamp.nullable() }),
  }),
  results: z.array(z.object({
    traderId: id,
    summary: z.object({
      timeBasedPerformances: z.object({
        "7D": z.object({
          medianReturnPercentage: z.number().nullable(),
          coverage: z.object({ sampledPositionsCount: count, scoredPositionsCount: count }),
        }),
      }),
    }),
  })),
});

export const positionCount = z.object({
  context: z.object({
    selection: z.object({ assetIds: z.array(assetId), state: z.literal("open"), direction }),
    completeness: z.object({ kind: z.literal("count"), complete: z.boolean(), matchingPositions: count, unknownMatchPositions: count }),
    freshness: z.object({ positionReadAt: timestamp }),
  }),
});

const cohort = z.object({ direction, netPercent: z.number().nullable(), eligibleCount: count });

export const smartMoney = z.object({
  calculationAt: timestamp,
  results: z.array(z.object({ assetId, gap: z.number().nullable(), smart: cohort, crowd: cohort })),
});

export const crowdFade = z.object({
  calculationAt: timestamp,
  results: z.array(z.object({ assetId, direction, fadeDirection: direction, net: z.number().int() })),
});

export const feedbackRating = z.enum(["up", "down"]);
export const feedbackCategory = z.enum(["wrong_side", "wrong_merge", "off_topic", "stale", "other"]);
export const feedbackResult = z.object({ recorded: z.literal(true), thesisId: id, assetId });

export type Asset = z.infer<typeof asset>;
export type AssetClass = z.infer<typeof assetClass>;
export type Direction = z.infer<typeof direction>;
export type Thesis = z.infer<typeof thesis>;
export type ThesisDetail = z.infer<typeof thesisDetail>;
export type AssetTheses = z.infer<typeof assetTheses>;
export type Backer = z.infer<typeof backer>;
export type SourceMessage = z.infer<typeof sourceMessage>;
export type TraderStats = z.infer<typeof traderStats>;
