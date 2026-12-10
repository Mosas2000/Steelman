import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { z } from "zod";
import { CentaurError } from "../lib/centaur/client";
import { composeCase } from "../lib/steelman/card";
import { createCoordinatedSource } from "../lib/steelman/coordinated-source";
import type { DatabaseQuery } from "../lib/steelman/db";
import { fixtureAssets, fixtureSource } from "../lib/steelman/fixtures";
import { createPostgresCache, createReadCoordinator, pruneCache } from "../lib/steelman/read-cache";

const db = new PGlite();
const query: DatabaseQuery = async <Row extends Record<string, unknown>>(statement: string, params?: (string | number)[]) =>
  (await db.query<Row>(statement, params)).rows;
const store = createPostgresCache(query);
const policy = { freshMs: 1000, staleMs: 2000, schema: z.number() };

before(async () => { await db.exec(await readFile(new URL("../db/002_read_cache.sql", import.meta.url), "utf8")); });
beforeEach(async () => { await db.exec("TRUNCATE steelman_read_cache"); });
after(() => db.close());

test("without retention, coincident requests share work but sequential requests read again", async () => {
  const read = createReadCoordinator();
  let calls = 0;
  const fetchValue = async () => ++calls;
  const results = await Promise.all([read("key", fetchValue, policy), read("key", fetchValue, policy)]);
  assert.deepEqual(results.map((result) => result.value), [1, 1]);
  assert.equal((await read("key", fetchValue, policy)).value, 2);
});

test("fresh hits and stale-on-outage preserve observation time; expired data never substitutes", async () => {
  let now = 1000;
  const read = createReadCoordinator({ store, now: () => now });
  const fail = async (): Promise<number> => { throw new CentaurError("unavailable", 503); };
  const original = await read("k", async () => 7, policy);
  now = 1500;
  assert.deepEqual(await read("k", fail, policy), original);
  now = 2100;
  assert.deepEqual(await read("k", fail, policy), { value: 7, observation: { at: original.observation.at, stale: true } });
  now = 4000;
  await assert.rejects(read("k", fail, policy), { status: 503 });
  await pruneCache(query, now);
  assert.equal((await query("SELECT cache_key FROM steelman_read_cache")).length, 0);
});

test("a permission, missing-record, authentication service, or malformed response cannot serve stale data", async () => {
  for (const error of [new CentaurError("access", 403), new CentaurError("access", 401), new CentaurError("not-found", 404),
    new CentaurError("unavailable", 503, "AUTHENTICATION_UNAVAILABLE"), new CentaurError("response", 200)]) {
    let now = 1000;
    const key = `${error.kind}:${error.status}`;
    const read = createReadCoordinator({ store, now: () => now });
    await read(key, async () => 1, policy);
    now += policy.freshMs;
    await assert.rejects(read(key, async () => { throw error; }, policy), (caught) => caught === error);
    if (error.kind === "access" || error.kind === "not-found") assert.equal(await store.read(key, now), null);
  }
});

test("Retry-After applies across uncached keys and does not trigger automatic retries", async () => {
  let now = 0;
  let calls = 0;
  const read = createReadCoordinator({ now: () => now });
  const recover = async () => ++calls;
  await assert.rejects(read("a", async () => { throw new CentaurError("rate-limited", 429, "RATE_LIMITED", undefined, 15); }), { status: 429 });
  now = 14999;
  await assert.rejects(read("b", recover), { code: "LOCAL_BACKOFF" });
  assert.equal(calls, 0);
  now = 15000;
  assert.equal((await read("b", recover)).value, 1);
});

test("cache writes are bounded, schema-minimized, and cannot replace a newer record", async () => {
  const read = createReadCoordinator({ store, now: () => 100 });
  await read("small", async () => ({ count: 3, ignored: "fixture-only field" }), { ...policy, schema: z.object({ count: z.number() }) });
  assert.deepEqual(JSON.parse((await store.read("small", 101))!.payload), { count: 3 });
  await store.write("small", { payload: "{}", checkedAt: 1, freshUntil: 2, retainUntil: 3 });
  assert.deepEqual(JSON.parse((await store.read("small", 101))!.payload), { count: 3 });
  await read("large", async () => "x".repeat(128 * 1024), { ...policy, schema: z.string() });
  assert.equal(await store.read("large", 101), null);
  await query(`INSERT INTO steelman_read_cache SELECT 'row-' || n, '1'::jsonb, n, n+1000, n+2000 FROM generate_series(1,605) AS n`);
  await pruneCache(query, 101);
  const [counts] = await query<{ total: number }>("SELECT count(*)::int AS total FROM steelman_read_cache");
  assert.equal(counts.total, 600);
});

test("global rankings are shared across assets and instances but not across credentials or permission scopes", async () => {
  let rankings = 0;
  const client = { ...fixtureSource, async getSmartMoney() { rankings++; return fixtureSource.getSmartMoney(); } };
  const first = createCoordinatedSource("sample-a", store, false, client)();
  await composeCase(first.source, fixtureAssets[0], "long");
  const second = createCoordinatedSource("sample-a", store, false, client)();
  await composeCase(second.source, fixtureAssets[2], "short");
  assert.equal(rankings, 1);
  assert.equal(first.observations.thesis?.stale, false);
  assert.equal(second.observations.positioning?.stale, false);
  const keys = await query<{ cache_key: string }>("SELECT cache_key FROM steelman_read_cache");
  assert.ok(keys.length > 0);
  assert.ok(keys.every(({ cache_key }) => /:(getSmartMoney|getCrowdFade|countOpenPositions):/.test(cache_key)));
  assert.ok(keys.every(({ cache_key }) => !cache_key.includes("sample-a")));
  await createCoordinatedSource("sample-b", store, false, client)().source.getSmartMoney();
  assert.equal(rankings, 2);

  let theses = 0;
  const thesisClient = { ...client, async getAssetTheses(id: number) { theses++; return fixtureSource.getAssetTheses(id); } };
  await createCoordinatedSource("sample-a", store, true, thesisClient)().source.getAssetTheses(900001);
  await createCoordinatedSource("sample-a", store, true, thesisClient)().source.getAssetTheses(900001);
  assert.equal(theses, 1);
  await createCoordinatedSource("sample-a", store, false, thesisClient)().source.getAssetTheses(900001);
  assert.equal(theses, 2);
});
