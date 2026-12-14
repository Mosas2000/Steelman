import "server-only";
import { parseDataMode } from "../data-mode";
import { createCentaurClient } from "../centaur/client";
import { fixtureSource } from "./fixtures";
import type { CaseSource } from "./card";
import { createCoordinatedSource, type Observations } from "./coordinated-source";
import { createPostgresCache } from "./read-cache";
import { databaseQuery } from "./db";

let live: { apiKey: string; cacheEnabled: boolean; thesisCacheEnabled: boolean; open: ReturnType<typeof createCoordinatedSource> } | undefined;

export function getRuntime(): {
  mode: "fixture" | "live";
  source: CaseSource | null;
  blocked: string | null;
  allowReceiptReferences: boolean;
  observations: Observations;
} {
  const mode = parseDataMode(process.env.CENTAUR_DATA_MODE);
  if (mode === "fixture") return { mode, source: fixtureSource, blocked: null, allowReceiptReferences: true, observations: {} };

  const apiKey = process.env.CENTAUR_API_KEY?.trim();
  const blocked = process.env.CENTAUR_PUBLIC_DATA_APPROVED !== "true"
    ? "Public display of live Centaur data is not enabled."
    : !apiKey ? "The server is missing a live Centaur credential." : null;
  if (blocked || !apiKey) return { mode, blocked, source: null, allowReceiptReferences: false, observations: {} };

  const cacheEnabled = process.env.CENTAUR_CACHE_APPROVED === "true" && !!process.env.DATABASE_URL;
  const thesisCacheEnabled = cacheEnabled && process.env.CENTAUR_THESIS_CACHE_APPROVED === "true";
  if (live?.apiKey !== apiKey || live.cacheEnabled !== cacheEnabled || live.thesisCacheEnabled !== thesisCacheEnabled) {
    live = { apiKey, cacheEnabled, thesisCacheEnabled,
      open: createCoordinatedSource(apiKey, cacheEnabled ? createPostgresCache(databaseQuery) : undefined, thesisCacheEnabled,
        createCentaurClient({ apiKey, retries: 1 })) };
  }
  return {
    mode,
    blocked: null,
    ...live.open(),
    allowReceiptReferences: process.env.CENTAUR_RECEIPT_REFERENCES_APPROVED === "true",
  };
}
