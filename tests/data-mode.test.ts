import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import Home from "../app/page";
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
  const priorMode = process.env.CENTAUR_DATA_MODE;
  process.env.CENTAUR_DATA_MODE = "fixture";
  try {
    assert.match(renderToStaticMarkup(createElement(Home)), /Fixture mode\. Not market data\./);
  } finally {
    if (priorMode === undefined) delete process.env.CENTAUR_DATA_MODE;
    else process.env.CENTAUR_DATA_MODE = priorMode;
  }
});
