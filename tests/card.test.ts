import assert from "node:assert/strict";
import { test } from "node:test";
import { CentaurError } from "../lib/centaur/client";
import { liveThesesOnSide } from "../lib/centaur/evidence";
import { composeCase } from "../lib/steelman/card";
import { fixtureAssets, fixtureSource } from "../lib/steelman/fixtures";

const [eth, btc, sol] = fixtureAssets;
const time = () => new Date("2026-12-10T15:00:00Z");

test("rank eligible opposition with stable ties; ignore ended, stale and two-sided theses", async () => {
  const { thesis } = await fixtureSource.getThesis(920001);
  const ranked = liveThesesOnSide([
    { ...thesis, id: 8 }, { ...thesis, id: 7 }, { ...thesis, id: 1, importance: 1000, status: "stale" },
    { ...thesis, id: 2, importance: 800, status: "invalidated" },
    { ...thesis, id: 3, importance: 900, side: "both", kind: "technical" },
    { ...thesis, id: 4, importance: 700, side: "long" },
  ], "short");
  assert.deepEqual(ranked.map(({ id }) => id), [7, 8]);
});

test("compose the selected opposition and only its verified same-side counterpart", async () => {
  const card = await composeCase(fixtureSource, eth, "long", time);
  assert.equal(card.evidence.kind, "opposition");
  assert.equal(card.evidence.opposition.id, 920001);
  assert.equal(card.evidence.debate?.sameSide.id, 920002);
  assert.equal(card.evidence.opposition.backers[0].holding?.direction, "short");
  assert.equal(card.evidence.opposition.backers[1].holding, null);
  assert.deepEqual(card.evidence.opposition.backers[0].stats, { median: 2.4, scored: 21, sampled: 28 });
  assert.equal(card.evidence.opposition.backers[0].voice?.original, null);
  assert.equal(card.generation?.asOfDay, "2026-12-09");
  const reversed = await composeCase(fixtureSource, eth, "short", time);
  assert.equal(reversed.evidence.kind, "opposition");
  assert.equal(reversed.evidence.opposition.id, 920004);
  assert.equal(reversed.evidence.debate, null);
});

test("positioning stays available with no generation or no eligible countercase", async () => {
  const [missing, oneSided] = await Promise.all([composeCase(fixtureSource, sol, "long", time), composeCase(fixtureSource, btc, "long", time)]);
  assert.equal(missing.evidence.kind, "no-generation");
  assert.equal(oneSided.evidence.kind, "no-opposition");
  assert.deepEqual(missing.positioning.long, { kind: "known", value: { count: 4, observedAt: "2026-12-09T12:00:00.000Z" } });
  assert.deepEqual(missing.positioning.smartMoney, { kind: "known", value: { row: null, calculationAt: "2026-12-09T12:00:00.000Z" } });
});

test("a canonical merged ID replaces the requested ID, but never changes asset or side", async () => {
  const merged = await composeCase({ ...fixtureSource, async getThesis(id) {
    const detail = await fixtureSource.getThesis(id);
    if (id !== 920001) return detail;
    return { ...detail, thesisId: 920010, mergedFromId: id, thesis: { ...detail.thesis, id: 920010 } };
  } }, eth, "long", time);
  assert.equal(merged.evidence.kind, "opposition");
  assert.equal(merged.evidence.opposition.id, 920010);

  const invalid = await composeCase({ ...fixtureSource, async getThesis(id) {
    const detail = await fixtureSource.getThesis(id);
    return { ...detail, thesis: { ...detail.thesis, assetId: btc.id } };
  } }, eth, "long", time);
  assert.deepEqual(invalid.evidence, { kind: "unavailable", reason: "response" });
});

test("a missing counterpart or backer stats does not cancel a verified opposing thesis", async () => {
  const card = await composeCase({ ...fixtureSource, async getThesis(id) {
    if (id === 920002) throw new CentaurError("not-found", 404);
    return fixtureSource.getThesis(id);
  }, async getTraderStats() { throw new CentaurError("unavailable", 503); } }, eth, "long", time);
  assert.equal(card.evidence.kind, "opposition");
  assert.equal(card.evidence.debate, null);
  assert.equal(card.evidence.unmatchedDebate, true);
  assert.equal(card.evidence.opposition.sample.kind, "unavailable");
  assert.equal(card.evidence.opposition.backers[0].stats, null);
});

test("upstream failures are not represented as no evidence or zero positioning", async () => {
  const card = await composeCase({ ...fixtureSource, async getAssetTheses() { throw new CentaurError("rate-limited", 429); },
    async countOpenPositions() { throw new CentaurError("unavailable", 503); } }, eth, "long", time);
  assert.deepEqual(card.evidence, { kind: "unavailable", reason: "rate-limited" });
  assert.deepEqual(card.positioning.long, { kind: "unavailable", reason: "unavailable" });
  assert.equal(card.thesisReadAt, null);
});

test("a generation rollover cannot relabel a retired thesis or create a cross-generation debate", async () => {
  for (const change of ["building", "retired", "other-generation"] as const) {
    const changedId = change === "other-generation" ? 920002 : 920001;
    const card = await composeCase({ ...fixtureSource, async getThesis(id) {
      const detail = await fixtureSource.getThesis(id);
      if (id !== changedId) return detail;
      const generation = change === "other-generation" ? { ...detail.generation, id: detail.generation.id + 1 } : { ...detail.generation, state: change };
      return { ...detail, generation };
    } }, eth, "long", time);
    if (changedId === 920001) assert.deepEqual(card.evidence, { kind: "unavailable", reason: "response" });
    else {
      assert.equal(card.evidence.kind, "opposition");
      assert.equal(card.evidence.debate, null);
      assert.equal(card.evidence.unmatchedDebate, true);
    }
  }
});
