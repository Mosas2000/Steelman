import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { CentaurError, createCentaurClient } from "../lib/centaur/client";
import type { DatabaseQuery } from "../lib/steelman/db";
import { createFeedbackStore, deliverFeedback, getLiveFeedbackConfig, isSameOrigin, issueFeedbackToken, readFeedback, verifyFeedbackToken } from "../lib/steelman/feedback";

const secret = "synthetic-secret-not-for-production-00";
const target = { assetId: 5, thesisId: 101 };
const db = new PGlite();
const query: DatabaseQuery = async <Row extends Record<string, unknown>>(statement: string, params?: (string | number)[]) =>
  (await db.query<Row>(statement, params)).rows;
const store = createFeedbackStore(query);

before(async () => { await db.exec(await readFile(new URL("../db/001_feedback.sql", import.meta.url), "utf8")); });
after(async () => db.close());

test("feedback tokens bind asset and canonical thesis, and expire", () => {
  const now = Date.parse("2026-12-10T14:30:00Z");
  const token = issueFeedbackToken(target, secret, now);
  assert.deepEqual(verifyFeedbackToken(token, secret, now), target);
  assert.equal(verifyFeedbackToken(token, `${secret}-other`, now), null);
  assert.equal(verifyFeedbackToken(`e${token.slice(1)}`, secret, now), null);
  assert.equal(verifyFeedbackToken(token, secret, now + 30 * 60_000), null);
});

test("feedback requires live approval and validates origin and strict bounded input", async () => {
  assert.equal(getLiveFeedbackConfig({ CENTAUR_DATA_MODE: "fixture", CENTAUR_FEEDBACK_ENABLED: "true" }), null);
  const body = { token: "fixture", visitor: randomUUID(), rating: "down", category: "wrong_side" };
  const request = (data: object) => new Request("https://steelman.example/api/feedback", { method: "POST",
    headers: { origin: "https://steelman.example", "sec-fetch-site": "same-origin", "content-type": "application/json" }, body: JSON.stringify(data),
  });
  assert.equal(isSameOrigin(request(body), "https://steelman.example"), true);
  assert.equal(isSameOrigin(request(body), "https://lookalike.example"), false);
  assert.deepEqual(await readFeedback(request(body)), body);
  assert.equal(await readFeedback(request({ ...body, thesisId: 99 })), null);
  assert.equal(await readFeedback(request({ ...body, category: "not-real" })), null);
  assert.equal(await readFeedback(request({ ...body, token: "a".repeat(1024) })), null);
});

test("the adapter requires 201 and writes the documented canonical payload once", async () => {
  let status = 201;
  let requests = 0;
  const client = createCentaurClient({ apiKey: "fixture", fetcher: async (url, init) => {
    requests++;
    assert.equal(String(url), "https://api.centaur.io/v2/thesis-feedback");
    assert.equal(init?.method, "POST");
    assert.deepEqual(JSON.parse(String(init?.body)), { thesisId: 101, rating: "down", category: "stale" });
    return Response.json({ success: true, requestId: "fixture_1", data: { ...target, recorded: true } }, { status });
  } });
  const feedback = { thesisId: 101, rating: "down", category: "stale" } as const;
  assert.equal((await client.sendFeedback(feedback)).recorded, true);
  status = 200;
  await assert.rejects(client.sendFeedback(feedback), { code: "UNEXPECTED_RESPONSE" });
  assert.equal(requests, 2);
});

test("database uniqueness allows only one upstream write across concurrent duplicate requests", async () => {
  const input = { token: "fixture", visitor: randomUUID(), rating: "up" } as const;
  let writes = 0;
  const send = async () => { writes++; return { ...target, recorded: true as const }; };
  const outcomes = await Promise.all([deliverFeedback(store, send, secret, target, input), deliverFeedback(store, send, secret, target, input)]);
  assert.equal(writes, 1);
  assert.ok(outcomes.includes("recorded"));
  assert.equal(await deliverFeedback(createFeedbackStore(query), send, secret, target, input), "recorded");
  assert.equal(writes, 1);
});

test("an ambiguous timeout is never retried even by another instance", async () => {
  const input = { token: "fixture", visitor: randomUUID(), rating: "down" } as const;
  let writes = 0;
  const send = async () => { writes++; throw new CentaurError("unavailable", undefined, "TIMEOUT"); };
  assert.equal(await deliverFeedback(store, send, secret, target, input), "unknown");
  assert.equal(await deliverFeedback(createFeedbackStore(query), send, secret, target, input), "unknown");
  assert.equal(writes, 1);
});

test("shared per-visitor quota is enforced without forwarding excess submissions", async () => {
  const input = { token: "fixture", visitor: randomUUID(), rating: "up" } as const;
  let writes = 0;
  for (let index = 0; index < 6; index++) {
    const current = { ...target, thesisId: target.thesisId + index };
    const result = await deliverFeedback(store, async () => { writes++; return { ...current, recorded: true }; }, secret, current, input);
    assert.equal(result, index < 5 ? "recorded" : "limited");
  }
  assert.equal(writes, 5);
});
