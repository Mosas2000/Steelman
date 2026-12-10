import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CaseReview } from "../app/ui/case-review";
import { Positioning } from "../app/ui/positioning";
import { composeCase } from "../lib/steelman/card";
import { fixtureAssets, fixtureSource } from "../lib/steelman/fixtures";

test("the evidence link requires a matching source author and renders with no referrer", async () => {
  const card = await composeCase({ ...fixtureSource, async getMessages(ids) {
    const { results } = await fixtureSource.getMessages(ids);
    return { results: results.map((row) => ({ ...row, traderId: row.traderId === 930002 ? 999 : row.traderId,
      source: { ...row.source, preview: { ...row.source.preview, url: `https://x.com/synthetic/status/${row.traderId}` } } })) };
  } }, fixtureAssets[0], "long");
  const html = renderToStaticMarkup(createElement(CaseReview, { card, mode: "live", allowReceiptReferences: false, feedbackToken: null }));
  assert.match(html, /href="https:\/\/x\.com\/synthetic\/status\/930001"/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /referrerPolicy="no-referrer"/i);
  assert.doesNotMatch(html, /href="https:\/\/x\.com\/synthetic\/status\/930002"/);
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
  const html = renderToStaticMarkup(createElement(CaseReview, { card, mode: "fixture", allowReceiptReferences: true, feedbackToken: null }));
  assert.match(html, /Reasons returned: 1 of 5\. Other reasons were not inspected\./);
});
