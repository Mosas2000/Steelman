import { expect, test } from "@playwright/test";

test("the plate turns once in view and can turn back without opening a case", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const plate = page.getByRole("figure", { name: "The crux plate" });
  const toggle = plate.getByRole("checkbox", { name: /Turn the plate/ });
  await plate.scrollIntoViewIfNeeded();
  await expect(toggle).toBeChecked();
  await expect(plate.getByText("What would prove it wrong?")).toBeVisible();
  await plate.evaluate(async (element) => {
    await Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished));
  });
  await plate.getByText("Turn the plate", { exact: false }).click();
  await expect.poll(() => plate.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBeGreaterThan(0);
  await expect(toggle).not.toBeChecked();
  await expect(plate.getByText("Why might it work?")).toBeVisible();
  await expect(page.getByRole("radio", { name: "Long" })).toBeChecked();
  await expect(page).toHaveURL(/\/$/);
});

test("reduced motion keeps the illustration still and preserves a short trade during a keyboard turn", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.goto("/");
  const plate = page.getByRole("figure", { name: "The crux plate" });
  const toggle = plate.getByRole("checkbox", { name: /Turn the plate/ });
  await plate.scrollIntoViewIfNeeded();
  await page.clock.runFor(2000);
  await expect(toggle).not.toBeChecked();
  await page.getByRole("radio", { name: "Short" }).focus();
  await page.keyboard.press("Space");
  await page.getByLabel("Asset", { exact: true }).fill("ETH");
  const bounds = await plate.boundingBox();
  await toggle.focus();
  await toggle.press("Space");
  await expect(plate.getByText("What would prove it wrong?")).toBeVisible();
  expect(await plate.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0);
  expect((await plate.boundingBox())?.height).toBe(bounds?.height);
  await expect(page.getByRole("radio", { name: "Short" })).toBeChecked();
  await page.getByRole("button", { name: "Open countercase" }).click();
  await expect(page).toHaveURL(/\/case\/900001\/short$/);
});

test("starting a trade before the plate is in view cancels the automatic turn", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 480 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install();
  await page.goto("/");
  await page.getByLabel("Asset", { exact: true }).fill("BTC");
  const plate = page.getByRole("figure", { name: "The crux plate" });
  await plate.scrollIntoViewIfNeeded();
  await page.clock.runFor(2000);
  await expect(plate.getByRole("checkbox")).not.toBeChecked();
  await expect(page.getByLabel("Asset", { exact: true })).toHaveValue("BTC");
});

test.describe("without client scripts", () => {
  test.use({ javaScriptEnabled: false });

  test("both readings and trade entry work without hydration", async ({ page }) => {
    await page.goto("/");
    const plate = page.getByRole("figure", { name: "The crux plate" });
    await expect(plate.getByText("Why might it work?")).toBeVisible();
    await plate.locator('label[aria-hidden="true"]').click();
    await expect(plate.getByText("What would prove it wrong?")).toBeVisible();
    await page.getByLabel("Asset", { exact: true }).fill("long ETH");
    await page.getByRole("button", { name: "Open countercase" }).click();
    await expect(page).toHaveURL(/\/case\/900001\/long$/);
  });
});
