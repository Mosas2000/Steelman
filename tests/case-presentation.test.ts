import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CaseReview } from "../app/ui/case-review";
import { Positioning } from "../app/ui/positioning";
import type { DataMode } from "../lib/data-mode";
import { composeCase, type CaseCard } from "../lib/steelman/card";
import { fixtureAssets, fixtureSource } from "../lib/steelman/fixtures";

function renderCase(card: CaseCard, mode: DataMode = "live") {
  return renderToStaticMarkup(createElement(CaseReview, { card, mode, allowReceiptReferences: mode === "fixture", feedbackToken: null }));
}

test("the evidence link requires a matching source author and renders with no referrer", async () => {
  const card = await composeCase({ ...fixtureSource, async getMessages(ids) {
    const { results } = await fixtureSource.getMessages(ids);
    return { results: results.map((row) => ({ ...row, traderId: row.traderId === 930002 ? 999 : row.traderId,
      source: { ...row.source, preview: { ...row.source.preview, url: `https://x.com/synthetic/status/${row.traderId}` } } })) };
  } }, fixtureAssets[0], "long");
  const html = renderCase(card);
  assert.match(html, /href="https:\/\/x\.com\/synthetic\/status\/930001"/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /referrerPolicy="no-referrer"/i);
  assert.doesNotMatch(html, /href="https:\/\/x\.com\/synthetic\/status\/930002"/);
});

test("the headline links to the backers; each original stays with its own trader and reason", async () => {
  const card = await composeCase({ ...fixtureSource, async getMessages(ids) {
    const { results } = await fixtureSource.getMessages(ids);
    return { results: results.map((row) => ({ ...row, source: row.traderId === 930002
      ? { platform: "TELEGRAM" as const, preview: { ...row.source.preview, url: "https://t.me/synthetic/42" } }
      : { ...row.source, preview: { ...row.source.preview, url: `https://x.com/synthetic/status/${row.traderId}` } } })) };
  } }, fixtureAssets[0], "long");
  const html = renderCase(card);
  const headline = html.split("</article>")[0];
  assert.match(headline, /href="#backers">See backers and reasons/);
  assert.doesNotMatch(headline, /href="https?:|target="_blank"/);

  const rows = html.match(/<li>.*?<\/li>/gs) ?? [];
  for (const [name, reason, url, platform] of [
    ["Harbor Desk", "I would compare", "https://x.com/synthetic/status/930001", "X"],
    ["Field Note Research", "Processing more transactions", "https://t.me/synthetic/42", "Telegram"],
  ]) {
    const row = rows.find((item) => item.includes(`<h3>${name}</h3>`));
    assert.ok(row, `Missing backer row for ${name}`);
    assert.ok(row.includes(reason));
    assert.deepEqual(row.match(/href="[^"]*"/g), [`href="${url}"`]);
    assert.match(row, new RegExp(`Read ${name}[^<]*post on ${platform}`));
  }
});

test("missing reasons and missing named backers do not advertise evidence that is not there", async () => {
  const card = await composeCase(fixtureSource, fixtureAssets[0], "long");
  const evidence = card.evidence;
  assert.equal(evidence.kind, "opposition");
  const withoutReasons = evidence.opposition.backers.map((backer) => ({ ...backer, voice: null }));
  const render = (backers: typeof withoutReasons) => renderCase({ ...card, evidence: { ...evidence, opposition: { ...evidence.opposition, backers } } });
  const named = render(withoutReasons);
  assert.match(named, /href="#backers">See named backers/);
  assert.match(named, /No inspectable reason in the returned sample/);
  const empty = render([]);
  assert.doesNotMatch(empty, /href="#backers"/);
  assert.match(empty, /No named backers in the returned sample/);
});

test("a stale positioning read displays the original observation time and an explicit warning", async () => {
  const card = await composeCase(fixtureSource, fixtureAssets[0], "long");
  const at = "2026-12-09T09:32:00.000Z";
  const markup = (stale: boolean) => renderToStaticMarkup(createElement(Positioning, { card, observation: { at, stale } }));
  assert.match(markup(true), /Stale positioning\./);
  assert.match(markup(true), /2026-12-09 09:32 UTC/);
  assert.doesNotMatch(markup(false), /Stale positioning\./);
});

test("the backer panel discloses when a source sample did not cover every reason", async () => {
  const card = await composeCase({ ...fixtureSource, async getThesis(id) {
    const detail = await fixtureSource.getThesis(id);
    return { ...detail, backers: { ...detail.backers, items: detail.backers.items.map((backer) => ({ ...backer, reasonsTotal: 5 })) } };
  } }, fixtureAssets[0], "long");
  const html = renderCase(card, "fixture");
  assert.match(html, /Reasons returned: 1 of 5\. Other reasons were not inspected\./);
});
