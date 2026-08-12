import { expect, test } from "@playwright/test";

test("searches the wider index and preserves honest availability", async ({ page }) => {
  await page.goto("/taxa/tyrannosaurus-rex");
  await page.getByRole("button", { name: /search the index/i }).click();
  await page.getByRole("combobox", { name: /search dinosaurs/i }).fill("Apatosaurus");

  const option = page.getByRole("option", {
    name: /Apatosaurus ajax.*indexed.*reconstruction pending/i,
  });
  await expect(option).toBeVisible();
  await option.click();

  await expect(page).toHaveURL(/\/taxa\/apatosaurus-ajax$/);
  await expect(page.getByRole("heading", { name: /research record pending/i })).toBeVisible();
  await expect(page.getByText(/no reviewed 3D reconstruction is published/i)).toBeVisible();
});

test("supports keyboard-only search selection and focus restoration", async ({ page }) => {
  await page.goto("/taxa/tyrannosaurus-rex");
  const trigger = page.getByRole("button", { name: /search the index/i });
  await trigger.focus();
  await page.keyboard.press("Enter");

  const search = page.getByRole("combobox", { name: /search dinosaurs/i });
  await expect(search).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: /close/i })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(search).toBeFocused();
  await search.press("Escape");
  await expect(trigger).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(search).toBeFocused();
  await search.fill("velocirapter");
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/\/taxa\/velociraptor-mongoliensis$/);
});

test("shows claim-level evidence, citation destinations, and methodology", async ({ page }) => {
  await page.goto("/taxa/tyrannosaurus-rex");

  await expect(page.getByRole("heading", { name: "Reconstruction evidence" })).toBeVisible();
  await expect(page.getByText("Direct fossil evidence").first()).toBeVisible();
  await expect(page.getByText("Medium confidence").first()).toBeVisible();
  await expect(page.getByText(/plausible palette; fossil pigment evidence is not available/i)).toBeVisible();

  const cullen = page.getByRole("link", {
    name: /Cullen.*Theropod dinosaur facial reconstruction/i,
  });
  await expect(cullen).toHaveAttribute("href", "https://doi.org/10.1126/science.abo7877");

  await page.getByRole("link", { name: /how reconstructions are reviewed/i }).click();
  await expect(page).toHaveURL(/\/methodology$/);
  await expect(page.getByRole("heading", { name: /reconstruction is an argument/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /five evidence classes/i })).toBeVisible();
});

test("loads the official SUE scan as evidence without presenting it as a life reconstruction", async ({ page }) => {
  await page.goto("/taxa/tyrannosaurus-rex");

  await expect(page.getByText(/reviewed life reconstruction is in production/i)).toBeVisible();
  await expect(page.getByText(/mounted fossil\/cast scan/i)).toBeVisible();
  await page.getByRole("button", { name: /explore sue fossil evidence/i }).click();

  await expect(page.getByLabel(/interactive fossil evidence model of tyrannosaurus rex/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /reset view/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /pause rotation/i })).toBeVisible();
  await expect(page.getByText(/loading mounted fossil evidence/i)).toHaveCount(0, {
    timeout: 15_000,
  });
  await expect(page.getByLabel(/interactive reviewed reconstruction/i)).toHaveCount(0);
  await expect(page.getByText(/fossil evidence model could not be displayed/i)).toHaveCount(0);
  await expect(page.getByText("© Field Museum of Natural History · PR 2081")).toBeVisible();
  await expect(page.getByText("CC BY-NC 4.0")).toBeVisible();
});

test("uses a desktop gate without removing the underlying document", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto("/taxa/tyrannosaurus-rex");

  await expect(page.getByRole("heading", { name: /a wider view is required/i })).toBeVisible();
  const gatedControlStyle = await page
    .getByRole("button", { name: /search the index/i })
    .evaluate((element) => ({
      opacity: getComputedStyle(element.closest(".desktop-interface")!).opacity,
      pointerEvents: getComputedStyle(element.closest(".desktop-interface")!).pointerEvents,
    }));
  expect(gatedControlStyle).toEqual({ opacity: "0", pointerEvents: "none" });
  await expect(page.getByRole("heading", { name: "Tyrannosaurus rex" })).toBeAttached();
});

test("honors the operating system reduced-motion preference", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/taxa/tyrannosaurus-rex");

  await expect.poll(() =>
    page.evaluate(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches),
  ).toBe(true);
  await page.getByRole("button", { name: /explore sue fossil evidence/i }).click();
  await expect(page.getByRole("button", { name: /resume rotation/i })).toBeVisible();
  const animationDurationMs = await page.locator("body").evaluate((body) => {
    const duration = getComputedStyle(body).animationDuration;
    const numeric = Number.parseFloat(duration);
    return duration.endsWith("ms") ? numeric : numeric * 1_000;
  });
  expect(animationDurationMs).toBeLessThanOrEqual(0.01);

  await context.close();
});
