import { expect, test } from "@playwright/test";

test("search opens an opposing case and renders sample evidence as text", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Fixture mode. Not market data.")).toBeVisible();
  await page.getByLabel("Asset", { exact: true }).fill("long ETH");
  await page.getByLabel("Asset", { exact: true }).press("Enter");
  await expect(page).toHaveURL(/\/case\/900001\/long$/);
  await expect(page.getByRole("heading", { name: "Rollup growth is not paying Ethereum." })).toBeVisible();
  await expect(page.getByText("Tracked open short")).toBeVisible();
  await expect(page.getByText("21/28 scored")).toBeVisible();
  const evidenceLink = page.getByRole("article").getByRole("link", { name: "See backers and reasons" });
  await expect(evidenceLink).toHaveAttribute("href", "#backers");
  await evidenceLink.focus();
  await evidenceLink.press("Enter");
  const panel = page.getByRole("region", { name: "Who backs this case" });
  await expect(panel).toBeFocused();
  const harbor = panel.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Harbor Desk" }) });
  const fieldNote = panel.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Field Note Research" }) });
  const voice = harbor.getByText("I would compare", { exact: false });
  await expect(voice).toBeVisible();
  await expect(fieldNote.getByText(/Processing more transactions per batch/)).toBeVisible();
  await expect(voice).toContainText("<b>weekly settlement fees</b>");
  await expect(voice.locator("b")).toHaveCount(0);
  await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
  await expect(harbor.getByText("Synthetic reason. No original post.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("flip keeps the same crux; a fresh trade direction reranks", async ({ page }) => {
  await page.goto("/case/900001/long");
  const question = page.getByRole("heading", { name: /Does more rollup activity/ });
  await expect(question).toBeVisible();
  const flip = page.getByRole("button", { name: "Flip perspective" });
  await flip.click();
  await expect(flip).toHaveAttribute("aria-pressed", "true");
  await expect(question).toBeVisible();
  await expect(page.getByRole("heading", { name: "Settlement demand will catch up to usage." })).toBeVisible();
  await expect(page).toHaveURL(/\/case\/900001\/long$/);
  await page.getByRole("article").getByRole("link", { name: "See backers and reasons" }).click();
  const panel = page.getByRole("region", { name: "Who backs this case" });
  await expect(panel.getByRole("heading", { name: "Birch Research" })).toBeVisible();
  await expect(panel.getByText(/A cheaper settlement layer/)).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Harbor Desk" })).toHaveCount(0);
  await page.getByRole("link", { name: "Review short instead" }).click();
  await expect(page.getByRole("heading", { name: "Stablecoin settlement is the stronger demand story." })).toBeVisible();
});

test("a decision survives reload but the shared link never carries it", async ({ page, browser, baseURL }) => {
  await page.goto("/case/900001/long");
  await page.getByRole("button", { name: "Pin the condition that weakens the opposition" }).click();
  await page.getByLabel("Your reason", { exact: false }).fill("Wait for the settlement fee data.");
  await page.getByRole("button", { name: "Revise", exact: true }).click();
  await expect(page.getByText("Saved on this device.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Past observation / Revise")).toBeVisible();
  await expect(page.getByText("Wait for the settlement fee data.", { exact: true })).toBeVisible();
  await expect(page.getByText(/Saved pin: opposition thesis/)).toBeVisible();

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copy case link" }).click();
  await expect(page.getByText("Link copied")).toBeVisible();
  const href = await page.evaluate(() => navigator.clipboard.readText());
  expect(href).toBe(`${baseURL}/case/900001/long`);
  const guest = await browser.newPage();
  await guest.goto(href);
  await expect(guest.getByRole("heading", { name: "Rollup growth is not paying Ethereum." })).toBeVisible();
  await expect(guest.getByText("Wait for the settlement fee data.")).toHaveCount(0);
  await guest.close();

  await page.getByRole("button", { name: "Remove receipt" }).click();
  await expect(page.getByText("Past observation / Revise")).toHaveCount(0);
});

test("a thin-data case shows counts without inventing an opponent or crowd signal", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "See a thin-data case" }).click();
  await expect(page.getByRole("heading", { name: "Positioning only." })).toBeVisible();
  await expect(page.getByText("This fixture has no thesis generation for this asset.")).toBeVisible();
  await expect(page.getByText("Eligible open positions")).toBeVisible();
  await expect(page.getByText("Not in the returned rankings.")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Flip perspective" })).toHaveCount(0);
  await expect(page.getByRole("article").getByRole("link")).toHaveCount(0);
});

test("ambiguous assets require a choice and invalid links get a useful 404", async ({ page }) => {
  await page.goto("/?asset=t&side=short");
  await expect(page.getByText("Choose the asset you meant")).toBeVisible();
  await page.getByRole("link", { name: "BTC Bitcoin" }).click();
  await expect(page).toHaveURL(/\/case\/900002\/short$/);
  const invalid = await page.goto("/case/no/long");
  expect(invalid?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "This case isn't available." })).toBeVisible();
});

test("fixture feedback is explicit and never claims an upstream write", async ({ page, request }) => {
  await page.goto("/case/900001/long");
  await page.getByRole("button", { name: "Report issue" }).click();
  await page.getByLabel("Issue", { exact: true }).selectOption("wrong_side");
  const submitted = page.waitForResponse((response) => response.url().endsWith("/api/feedback") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Send report" }).click();
  const response = await submitted;
  expect(await response.request().headerValue("origin")).toBe(new URL(page.url()).origin);
  expect(response.status()).toBe(200);
  await expect(page.getByText("Fixture feedback only. Nothing was sent to Centaur.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Useful" })).toBeDisabled();
  const crossOrigin = await request.post("/api/feedback", { headers: { origin: "https://example.com" }, data: {} });
  expect(crossOrigin.status()).toBe(403);
});

test("live mode with no publication approval does not serve fixtures or accept votes", async ({ page, request }) => {
  const origin = "http://127.0.0.1:3128";
  await page.goto(`${origin}/case/900001/long`);
  await expect(page.getByRole("heading", { name: "Case unavailable." })).toBeVisible();
  await expect(page.getByText("Public display of live Centaur data is not enabled.")).toBeVisible();
  await expect(page.getByText("Fixture mode. Not market data.")).toHaveCount(0);
  await expect(page.getByText("Rollup growth is not paying Ethereum.")).toHaveCount(0);
  const feedback = await request.post(`${origin}/api/feedback`, { headers: { origin }, data: {} });
  expect(feedback.status()).toBe(503);
  expect(await feedback.json()).toEqual({ state: "unavailable" });
});
