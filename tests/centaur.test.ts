import assert from "node:assert/strict";
import { test } from "node:test";
import { CentaurError, createCentaurClient } from "../lib/centaur/client";
import type { SourceMessage } from "../lib/centaur/contracts";
import { performanceWindow, safeSourceUrl } from "../lib/centaur/evidence";

const auth = { apiKey: "synthetic-key" };
const success = (data: unknown) => Response.json({ success: true, requestId: "fixture_1", data });

test("asset search uses a bounded v2 request and retains the canonical asset ID", async () => {
  const client = createCentaurClient({ ...auth, fetcher: async (input, init) => {
    assert.equal(String(input), "https://api.centaur.io/v2/assets?search=VOO&limit=12");
    assert.equal(new Headers(init?.headers).get("x-api-key"), auth.apiKey);
    assert.equal(init?.redirect, "error");
    assert.equal(init?.cache, "no-store");
    assert.ok(init?.signal);
    return success({ results: [{ id: 14, symbol: "SPX", name: "Sample index", slug: null, matchedInstrumentId: 72,
      resolvedAssetClass: "indices", instruments: [{ id: 72, ticker: "VOO" }] }], meta: { hasMore: false } });
  } });
  const { results } = await client.searchAssets("VOO");
  assert.equal(results[0].id, 14);
  assert.equal(results[0].matchedInstrumentId, 72);
});

test("bad success payloads are response errors, not empty evidence", async () => {
  const client = createCentaurClient({ ...auth, fetcher: async () => success({ results: [] }) });
  await assert.rejects(client.searchAssets("ETH"), (error) => error instanceof CentaurError && error.kind === "response");
});

test("opaque request IDs need not be safe to log for a valid read to succeed", async () => {
  const opaque = "example:an/opaque\nrequest-id";
  const client = createCentaurClient({ ...auth, fetcher: async () => Response.json({ success: true, requestId: opaque,
    data: { results: [], meta: { hasMore: false } } }) });
  assert.deepEqual(await client.searchAssets("sample"), { results: [], meta: { hasMore: false } });
  const denied = createCentaurClient({ ...auth, fetcher: async () => Response.json({ success: false, requestId: opaque,
    error: { code: "UNAUTHORIZED" } }, { status: 401 }) });
  await assert.rejects(denied.searchAssets("sample"), (error) => error instanceof CentaurError && error.requestId === undefined && error.code === "UNAUTHORIZED");
});

test("upstream failures have typed statuses, safe metadata, and no automatic retry", async () => {
  for (const [status, expected] of [[401, "access"], [403, "access"], [422, "validation"], [429, "rate-limited"], [503, "unavailable"]] as const) {
    let requests = 0;
    const client = createCentaurClient({ ...auth, fetcher: async () => {
      requests++;
      return Response.json({ success: false, requestId: "safe_1", error: { code: "TEST_ERROR", message: "private upstream details" } },
        { status, headers: { "retry-after": "15" } });
    } });
    await assert.rejects(client.getAssetTheses(1), (error) => {
      assert.ok(error instanceof CentaurError);
      assert.equal(error.kind, expected);
      assert.equal(error.status, status);
      assert.equal(error.requestId, "safe_1");
      assert.equal(error.retryAfterSeconds, 15);
      assert.doesNotMatch(error.message, /private upstream details/);
      return true;
    });
    assert.equal(requests, 1);
  }
});

test("network failures and missing keys never fabricate data", async () => {
  const broken = createCentaurClient({ ...auth, fetcher: async () => { throw new Error("network"); } });
  await assert.rejects(broken.searchAssets("BTC"), { code: "NETWORK_ERROR" });
  const unconfigured = createCentaurClient({ apiKey: "", fetcher: async () => assert.fail("unexpected request") });
  await assert.rejects(unconfigured.searchAssets("BTC"), { code: "KEY_REQUIRED" });
});

test("live reads retry one transient response or upstream failure", async () => {
  let attempts = 0;
  const client = createCentaurClient({ ...auth, retries: 1, retryDelayMs: 1, fetcher: async () => {
    attempts++;
    if (attempts === 1) return Response.json({ success: false, error: { code: "UPSTREAM_UNAVAILABLE" } }, { status: 503 });
    return success({ results: [], meta: { hasMore: false } });
  } });
  assert.deepEqual(await client.searchAssets("sample"), { results: [], meta: { hasMore: false } });
  assert.equal(attempts, 2);

  attempts = 0;
  const malformed = createCentaurClient({ ...auth, retries: 1, retryDelayMs: 1, fetcher: async () => {
    attempts++;
    return attempts === 1 ? success({ wrong: true }) : success({ results: [], meta: { hasMore: false } });
  } });
  assert.deepEqual(await malformed.searchAssets("sample"), { results: [], meta: { hasMore: false } });
  assert.equal(attempts, 2);
});

test("rate limits, access errors, validation errors, and feedback writes are never retried", async () => {
  for (const status of [401, 403, 422, 429]) {
    let attempts = 0;
    const client = createCentaurClient({ ...auth, retries: 1, retryDelayMs: 1, fetcher: async () => {
      attempts++;
      return Response.json({ success: false, error: { code: "TEST" } }, { status });
    } });
    await assert.rejects(client.searchAssets("sample"));
    assert.equal(attempts, 1);
  }
  let writes = 0;
  const feedback = createCentaurClient({ ...auth, retries: 1, retryDelayMs: 1, fetcher: async () => {
    writes++;
    return Response.json({ success: false, error: { code: "UPSTREAM_UNAVAILABLE" } }, { status: 503 });
  } });
  await assert.rejects(feedback.sendFeedback({ thesisId: 1, rating: "up" }));
  assert.equal(writes, 1);
});

test("source URLs must point to a public post on their stated platform", () => {
  const source = (url: string, platform: SourceMessage["source"]["platform"] = "X") => safeSourceUrl({
    id: "sample", traderId: 1, source: { platform, preview: { url, writtenAt: "2026-12-09T00:00:00Z" } },
  });
  assert.equal(source("https://x.com/sample/status/42?s=20"), "https://x.com/sample/status/42");
  assert.equal(source("https://t.me/s/sample/42", "TELEGRAM"), "https://t.me/s/sample/42");
  for (const url of ["javascript:void(0)", "https://x.com.example.org/sample/status/42", "https://a@x.com/sample/status/42", "https://x.com:8443/sample/status/42", "https://x.com/sample", "https://t.me/sample/42"]) {
    assert.equal(source(url), null);
  }
  assert.equal(source("https://t.me/c/123/42", "TELEGRAM"), null);
});

test("performance sample uses complete UTC days", () => {
  assert.deepEqual(performanceWindow(new Date("2026-12-10T16:30:00Z")), {
    start: "2025-12-10T00:00:00.000Z", end: "2026-12-09T23:59:59.999Z",
  });
});

test("position counts query the complete eligible open book per side without prices", async () => {
  const client = createCentaurClient({ ...auth, fetcher: async (input, init) => {
    assert.equal(String(input), "https://api.centaur.io/v2/positions/query");
    assert.equal(init?.method, "POST");
    assert.deepEqual(JSON.parse(String(init?.body)), {
      positions: { assetIds: [3], state: "open", direction: "short" }, result: { kind: "count" },
    });
    return success({ context: {
      selection: { assetIds: [3], state: "open", direction: "short" },
      completeness: { kind: "count", complete: true, matchingPositions: 14, unknownMatchPositions: 0 },
      freshness: { positionReadAt: "2026-12-09T00:00:00Z" },
    } });
  } });
  assert.deepEqual(await client.countOpenPositions(3, "short"), { count: 14, observedAt: "2026-12-09T00:00:00Z" });
});
