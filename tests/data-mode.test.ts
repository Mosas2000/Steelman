import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { ModeBadge } from "../app/ui/site";
import { parseDataMode } from "../lib/data-mode";

test("data mode defaults to fixture and validates an explicit mode", () => {
  assert.equal(parseDataMode(undefined), "fixture");
  assert.equal(parseDataMode("fixture"), "fixture");
  assert.equal(parseDataMode("live"), "live");
  assert.throws(() => parseDataMode("production"), /CENTAUR_DATA_MODE/);
});

test("the app shell labels fixture mode", (context) => {
  context.mock.method(globalThis, "fetch", () => {
    throw new Error("The shell must not fetch upstream data");
  });
  assert.match(renderToStaticMarkup(createElement(ModeBadge, { mode: "fixture" })), /Fixture mode\. Not market data\./);
});
