import { z } from "zod";
import { assets, assetTheses, crowdFade, feedbackResult, messages, positionCount, smartMoney, thesisDetail, topTheses, traderStats } from "./contracts";
import type { AssetClass, Direction } from "./contracts";

const apiBase = "https://api.centaur.io/v2/";
const errorEnvelope = z.object({
  requestId: z.string().regex(/^[A-Za-z0-9_-]{1,96}$/).optional().catch(undefined),
  error: z.object({ code: z.string().regex(/^[A-Z][A-Z0-9_]{0,79}$/) }).optional().catch(undefined),
});

export type CentaurFailure = "access" | "validation" | "not-found" | "rate-limited" | "unavailable" | "response";

export class CentaurError extends Error {
  constructor(
    public readonly kind: CentaurFailure,
    public readonly status?: number,
    public readonly code?: string,
    public readonly requestId?: string,
    public readonly retryAfterSeconds?: number,
  ) {
    super(`Centaur ${kind}${status ? ` (${status})` : ""}${code ? ` ${code}` : ""}`);
    this.name = "CentaurError";
  }
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Number.isSafeInteger(seconds) ? Math.max(0, seconds) : undefined;
}

export function createCentaurClient({
  apiKey, fetcher = fetch, timeoutMs = 6000, retries = 0, retryDelayMs = 250,
}: { apiKey: string; fetcher?: typeof fetch; timeoutMs?: number; retries?: number; retryDelayMs?: number }) {
  async function requestOnce<T>(
    path: string,
    schema: z.ZodType<T>,
    query?: Record<string, string>,
    body?: Record<string, unknown>,
    expectedStatus = 200,
  ): Promise<T> {
    const url = new URL(path, apiBase);
    url.search = new URLSearchParams(query).toString();
    const signal = AbortSignal.timeout(timeoutMs);
    let response: Response;
    try {
      response = await fetcher(url, {
        method: body ? "POST" : "GET",
        headers: {
          "x-api-key": apiKey,
          accept: "application/json",
          ...(body ? { "content-type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        redirect: "error",
        cache: "no-store",
        signal,
      });
    } catch {
      throw new CentaurError("unavailable", undefined, signal.aborted ? "TIMEOUT" : "NETWORK_ERROR");
    }

    const payload: unknown = await response.json().catch(() => null);
    const metadata = errorEnvelope.safeParse(payload);
    const identity = metadata.success ? metadata.data : undefined;
    if (!response.ok) {
      const status = response.status;
      const kind = status === 401 || status === 403 ? "access"
        : status === 400 || status === 422 ? "validation"
          : status === 404 ? "not-found" : status === 429 ? "rate-limited" : "unavailable";
      throw new CentaurError(kind, status, identity?.error?.code, identity?.requestId,
        parseRetryAfter(response.headers.get("retry-after")));
    }

    const result = z.object({ success: z.literal(true), data: schema, requestId: z.string() }).safeParse(payload);
    if (response.status !== expectedStatus || !result.success) {
      throw new CentaurError("response", response.status, "UNEXPECTED_RESPONSE", identity?.requestId);
    }
    return result.data.data;
  }

  async function request<T>(
    path: string,
    schema: z.ZodType<T>,
    query?: Record<string, string>,
    body?: Record<string, unknown>,
    expectedStatus = 200,
    retryable = true,
  ): Promise<T> {
    if (!apiKey.trim()) throw new CentaurError("access", undefined, "KEY_REQUIRED");
    const attempts = retryable ? Math.max(0, Math.floor(retries)) : 0;
    for (let attempt = 0; ; attempt++) {
      try {
        return await requestOnce(path, schema, query, body, expectedStatus);
      } catch (error) {
        const retry = error instanceof CentaurError
          && (error.kind === "response" || (error.kind === "unavailable" && error.code !== "AUTHENTICATION_UNAVAILABLE"));
        if (attempt >= attempts || !retry) throw error;
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)));
      }
    }
  }

  return {
    searchAssets: (search: string) => request("assets", assets, { search, limit: "12" }),
    getAssets: (ids: number[]) => request("assets", assets, { assetIds: ids.join(","), limit: String(ids.length) }),
    listTopTheses: (assetClass: Exclude<AssetClass, "other">, side: Direction) => request("theses", topTheses, {
      assetClass, side, status: "active,emerging", limit: "50",
    }),
    getAssetTheses: (assetId: number) => request(`assets/${assetId}/theses`, assetTheses, { limit: "50" }),
    getThesis: (thesisId: number) => request(`theses/${thesisId}`, thesisDetail, { backerLimit: "6", limit: "1" }),
    getMessages: (ids: string[]) => request("messages", messages, { ids: ids.join(","), limit: String(ids.length) }),
    getTraderStats: (ids: number[], assetId: number, direction: Direction, startTime: string, endTime: string) =>
      request("traders/stats", traderStats, { traderIds: ids.join(","), assetIds: String(assetId), direction, startTime, endTime }),
    async countOpenPositions(assetId: number, direction: Direction) {
      const { context } = await request("positions/query", positionCount, undefined, {
        positions: { assetIds: [assetId], state: "open", direction }, result: { kind: "count" },
      });
      if (context.selection.assetIds.length !== 1 || context.selection.assetIds[0] !== assetId
        || context.selection.direction !== direction || !context.completeness.complete || context.completeness.unknownMatchPositions !== 0) {
        throw new CentaurError("response", undefined, "POSITION_SELECTION_INCOMPLETE");
      }
      return { count: context.completeness.matchingPositions, observedAt: context.freshness.positionReadAt };
    },
    getSmartMoney: () => request("signals/smart-money", smartMoney, { limit: "50" }),
    getCrowdFade: () => request("signals/crowd-fade", crowdFade, { limit: "50" }),
    sendFeedback: (feedback: { thesisId: number; rating: "up" | "down"; category?: "wrong_side" | "wrong_merge" | "off_topic" | "stale" | "other" }) =>
      request("thesis-feedback", feedbackResult, undefined, feedback, 201, false),
  };
}

export type CentaurClient = ReturnType<typeof createCentaurClient>;
