import { createHash } from "node:crypto";
import { z } from "zod";
import { createCentaurClient } from "../centaur/client";
import { assetTheses, crowdFade, smartMoney, thesisDetail, timestamp } from "../centaur/contracts";
import type { CaseSource } from "./card";
import { createReadCoordinator } from "./read-cache";
import type { CacheStore, Observation, ReadPolicy } from "./read-cache";

export type Observations = Partial<Record<"thesis" | "positioning", Observation>>;

const position = z.object({ count: z.number().int().nonnegative(), observedAt: timestamp });

export function createCoordinatedSource(apiKey: string, store?: CacheStore, thesisCacheEnabled = false, client: CaseSource = createCentaurClient({ apiKey })) {
  const namespace = createHash("sha256").update(apiKey).digest("hex").slice(0, 24);
  const coalesce = createReadCoordinator({
    store,
    onFailure: (error) => console.warn("Centaur read failed", { kind: error.kind, status: error.status, requestId: error.requestId }),
  });

  return function openSource() {
    const observations: Observations = {};

    function wrap<A extends unknown[], T>(name: keyof CaseSource, read: (...args: A) => Promise<T>, group?: keyof Observations, policy?: ReadPolicy<T>) {
      return async (...args: A): Promise<T> => {
        const key = `v1:${namespace}:${name}:${JSON.stringify(args)}`;
        const { value, observation } = await coalesce(key, () => read(...args), policy);
        if (group) {
          const previous = observations[group];
          observations[group] = { at: previous && previous.at < observation.at ? previous.at : observation.at, stale: !!previous?.stale || observation.stale };
        }
        return value;
      };
    }

    const thesisPolicy = { freshMs: 600_000, staleMs: 300_000 };
    const marketPolicy = { freshMs: 90_000, staleMs: 180_000 };
    const source: CaseSource = {
      searchAssets: wrap("searchAssets", client.searchAssets), getAssets: wrap("getAssets", client.getAssets),
      getAssetTheses: wrap("getAssetTheses", client.getAssetTheses, "thesis", thesisCacheEnabled ? { ...thesisPolicy, schema: assetTheses } : undefined),
      getThesis: wrap("getThesis", client.getThesis, "thesis", thesisCacheEnabled ? { ...thesisPolicy, schema: thesisDetail } : undefined),
      getMessages: wrap("getMessages", client.getMessages), getTraderStats: wrap("getTraderStats", client.getTraderStats),
      countOpenPositions: wrap("countOpenPositions", client.countOpenPositions, "positioning", { ...marketPolicy, schema: position }),
      getSmartMoney: wrap("getSmartMoney", client.getSmartMoney, "positioning", { ...marketPolicy, schema: smartMoney }),
      getCrowdFade: wrap("getCrowdFade", client.getCrowdFade, "positioning", { ...marketPolicy, schema: crowdFade }),
    };
    return { source, observations };
  };
}
