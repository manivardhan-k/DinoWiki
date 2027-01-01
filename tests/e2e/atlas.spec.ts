import { expect, test } from "@playwright/test";
import models from "../../data/taxa/assets/models.json" with { type: "json" };

test("opens a featured model from the collection", async ({ page }) => {
  await page.goto("/");
  const featured = page.getByRole("main").getByRole("link", { name: /Triceratops horridus/ });
  const render = featured.locator("img");
  await expect(render).toBeVisible();
  await expect.poll(() => render.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(featured).toContainText("3D");
  expect((await page.request.get("/local-triceratops/dailyart-triceratops.glb")).status()).toBe(404);
  await featured.click();
  await expect(page).toHaveURL(/\/taxa\/triceratops-horridus$/);
  await expect(page.getByRole("heading", { name: "Triceratops horridus" })).toBeVisible();
  await expect(page.locator("figure figcaption")).toContainText("Two long brow horns");
});

test("uses the mobile collection and returns home from a record", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const heading = page.getByRole("heading", { name: "The Dinosaur Collection" });
  await expect(heading).toBeInViewport();
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: "3D Models" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Collection" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "List view" }).click();
  await page.getByRole("link", { name: /Triceratops horridus/ }).click();
  await expect(page.getByRole("heading", { name: "Triceratops horridus" })).toBeVisible();
  await page.getByRole("link", { name: "DinoWiki home" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(heading).toBeInViewport();
});

test("combines filters, switches views and clears the directory", async ({ page }) => {
  await page.goto("/");
  const directory = page.getByRole("region", { name: "The Dinosaur Collection" });
  const period = directory.getByRole("combobox", { name: "Geological period" });
  await period.selectOption("Triassic");
  await expect(directory.getByRole("listitem")).toHaveCount(3);
  await expect(directory.getByRole("link", { name: /Coelophysis/ })).toBeVisible();
  await directory.getByRole("combobox", { name: "Diet" }).selectOption("plant");
  await expect(directory.getByRole("listitem")).toHaveCount(1);
  await directory.getByRole("button", { name: "List view" }).click();
  await expect(directory.getByRole("link", { name: /Plateosaurus trossingensis/ })).toBeVisible();
  await directory.getByRole("searchbox").fill("Spinosaurus");
  await expect(directory.getByText("No matching species")).toBeVisible();
  await directory.getByRole("button", { name: "Clear filters" }).click();
  await expect(directory.getByRole("listitem")).toHaveCount(50);
  await expect(directory.getByRole("searchbox")).toBeFocused();
  await directory.getByRole("checkbox", { name: "With 3D model" }).check();
  await expect(directory.getByRole("listitem")).toHaveCount(Object.keys(models).length);
  await directory.getByRole("combobox", { name: "Sort" }).selectOption("A–Z");
  await expect(directory.getByRole("listitem").first()).toContainText("Acrocanthosaurus");
});

test("Back restores the collection's filters and list view", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const directory = page.getByRole("region", { name: "The Dinosaur Collection" });
  const period = directory.getByRole("combobox", { name: "Geological period" });
  const search = directory.getByRole("searchbox");
  await period.selectOption("Triassic");
  await directory.getByRole("button", { name: "List view" }).click();
  await search.fill("Coe");
  await directory.getByRole("link", { name: /Coelophysis bauri/ }).click();
  await expect(page).toHaveURL(/\/taxa\/coelophysis-bauri$/);
  await page.goBack();
  await expect(period).toHaveValue("Triassic");
  await expect(search).toHaveValue("Coe");
  await expect(directory.getByRole("button", { name: "List view" })).toHaveAttribute("aria-pressed", "true");
  await expect(directory.getByRole("listitem")).toHaveCount(1);
});

test("keeps the collection and methodology headings visible across navigation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/methodology");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("link", { name: "Collection" }).click();
  await expect(page.getByRole("heading", { name: "The Dinosaur Collection" })).toBeInViewport();
  await expect(page.getByRole("searchbox")).toBeInViewport();
  await nav.getByRole("link", { name: "Methodology" }).press("Enter");
  await expect(page).toHaveURL(/\/methodology$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
});

test("opens the sourced Apatosaurus dossier without the discovery service", async ({ page }) => {
  await page.route("**/search/text", (route) => route.abort());
  await page.goto("/taxa/tyrannosaurus-rex");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  await page.getByRole("combobox", { name: /search dinosaurs/i }).fill("Apatosaurus");

  const option = page.getByRole("option", {
    name: /Apatosaurus ajax/i,
  });
  await expect(option).toBeVisible();
  await option.click();

  await expect(page).toHaveURL(/\/taxa\/apatosaurus-ajax$/);
  const dossier = page.getByRole("complementary", { name: "Apatosaurus ajax research record" });
  await expect(dossier.getByRole("heading", { name: "Type specimen YPM 1860" })).toBeVisible();
  await expect(dossier.getByRole("link", { name: "Open source: Apatosaurus ajax species catalog" })).toHaveAttribute(
    "href",
    /^https:\/\/paleobiodb\.org\/data1\.2\/taxa\/single\.json\?id=\d+/,
  );
  const figure = page.locator("figure.atlas-model");
  await expect(figure.getByLabel("Apatosaurus ajax 3D model")).toBeVisible();
  await expect(figure.locator("figcaption")).toContainText("Life illustration");
  await expect(figure.getByRole("link", { name: models["apatosaurus-ajax"][0].attribution }))
    .toHaveAttribute("href", models["apatosaurus-ajax"][0].sourceUrl);
});

test("supports keyboard-only search selection and focus restoration", async ({ page }) => {
  await page.goto("/taxa/tyrannosaurus-rex");
  const trigger = page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" });
  await expect(trigger).toBeEnabled();
  await trigger.focus();
  await page.keyboard.press("Enter");

  const search = page.getByRole("combobox", { name: /search dinosaurs/i });
  await expect(search).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: /how big was t. rex/i })).toBeFocused();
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

  const research = page.getByRole("complementary", { name: "Tyrannosaurus rex research record" });
  const skinEvidence = page.getByRole("link", { name: "Skin evidence", exact: true });
  const skinClaim = research.locator("#claim-trex-scaled-skin");
  await expect(research.getByRole("link", { name: "Questions", exact: true })).toHaveCount(0);
  await expect(research.getByRole("heading", { name: "Questions", exact: true })).toHaveCount(0);
  await skinEvidence.press("Enter");
  await expect(page).toHaveURL(/#claim-trex-scaled-skin$/);
  await expect(skinClaim).toBeInViewport();
  await expect(skinClaim).toHaveCSS("animation-name", "none");
  await skinEvidence.click();
  await expect(skinClaim).toBeInViewport();

  await expect(research.locator('a[href="#references"]')).toHaveCount(1);
  await research.getByRole("link", { name: "Sources", exact: true }).click();
  await expect(page).toHaveURL(/#references$/);
  await expect(research.locator("#references")).toBeInViewport();
  await expect(research.locator("#references")).toHaveCSS("outline-style", "none");
  await expect(research.getByRole("heading", { name: "References" })).toBeInViewport();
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

test("opens a CC0 T. rex life illustration without offering an absent skeleton", async ({ page }) => {
  const paintLoaded = page.waitForResponse((response) =>
    response.url().endsWith("/specimens/tyrannosaurus-rex/realistic-t-rex.glb") && response.ok(),
  );
  await page.goto("/taxa/tyrannosaurus-rex");
  await paintLoaded;
  const figure = page.locator("figure.atlas-model");
  const bones = figure.getByRole("button", { name: "Mounted skeleton" });
  const reset = figure.getByRole("button", { name: "Reset view" });
  await expect(figure.getByLabel("Tyrannosaurus rex 3D model")).toBeVisible();
  await expect(reset).toBeEnabled({ timeout: 30_000 });
  await expect(figure.locator("figcaption")).not.toContainText(/Paleo Sphere|Schanz|Grab3D|Model source/);
  await expect(figure.getByRole("link", { name: "Skin evidence" })).toHaveAttribute("href", "#claim-trex-scaled-skin");
  await expect(bones).toHaveCount(0);
});

test("keeps the research references aligned across desktop, tablet and phone widths", async ({ page }) => {
  await page.goto("/taxa/tyrannosaurus-rex");
  const pane = page.getByRole("complementary", { name: "Tyrannosaurus rex research record" });
  const references = pane.locator(".reference-list li");
  await expect(references).toHaveCount(13);
  for (const width of [1280, 820, 768, 320]) {
    await page.setViewportSize({ width, height: 850 });
    await pane.getByRole("link", { name: "Sources", exact: true }).click();
    await expect(pane.getByRole("heading", { name: "References" })).toBeInViewport();
    expect(await references.evaluateAll(rows => rows.every(row => {
      const label = row.querySelector(".reference-list__type")!.getBoundingClientRect();
      const title = row.querySelector("a")!.getBoundingClientRect();
      return label.right < title.left && title.right <= row.getBoundingClientRect().right + 1;
    }))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("opens the Triceratops dossier with the configured model access on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/taxa/triceratops-horridus");
  await expect(page.getByLabel("Triceratops horridus 3D model")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset view" })).toBeEnabled({ timeout: 25_000 });
  await expect(page.locator("figure figcaption")).not.toContainText(/DailyArt|Paleo Sphere|Mint/);
  await expect(page.getByRole("link", { name: "Skin evidence" })).toHaveAttribute("href", "#claim-triceratops-scaled-skin");
  await page.getByRole("button", { name: "Turn right" }).click();
  await page.getByRole("button", { name: "Reset view" }).click();
  await expect(page.getByRole("complementary", { name: "Triceratops horridus research record" })).toBeVisible();
});

test("Archaeopteryx only shows the living animal", async ({ page }) => {
  await page.goto("/taxa/archaeopteryx-lithographica");
  await expect(page.locator("figure figcaption")).toContainText("clawed fingers");
  await expect(page.getByRole("button", { name: "Fossil cast" })).toHaveCount(0);
});

test("snaps and drags the model with the 3D orientation gizmo", async ({ page }) => {
  if (process.env.GITHUB_ACTIONS) test.setTimeout(120_000); // Software WebGL on the hosted runner.
  await page.goto("/taxa/stegosaurus-stenops");
  await expect(page.getByRole("button", { name: "Reset view" })).toBeEnabled({ timeout: 30_000 });
  await page.locator("figure.atlas-model summary").filter({ hasText: "View angles" }).click();
  const canvas = page.getByLabel("Stegosaurus stenops 3D model");
  const gizmo = page.getByRole("group", { name: "3D orientation" });
  const top = gizmo.getByRole("button", { name: "Top view (+Z)", exact: true });
  await expect(gizmo.getByRole("button")).toHaveCount(6);
  await expect(page.getByRole("button", { name: "Rotate left", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Resume rotation" })).toBeVisible();

  const bounds = (await canvas.boundingBox())!;
  const clip = {
    x: Math.round(bounds.x + bounds.width * 0.2),
    y: Math.round(bounds.y + bounds.height * 0.25),
    width: Math.round(bounds.width * 0.6),
    height: Math.round(bounds.height * 0.5),
  };
  // A single software WebGL capture can outlast the default five-second assertion.
  const screenshotPoll = process.env.GITHUB_ACTIONS ? { timeout: 15_000 } : {};
  const original = await page.screenshot({ clip });
  await top.click();
  await expect(top).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await page.screenshot({ clip })).equals(original), screenshotPoll).toBe(false);

  const topView = await page.screenshot({ clip });
  const marker = (await top.boundingBox())!;
  const x = marker.x + marker.width / 2;
  const y = marker.y + marker.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, y - 27, { steps: 4 });
  await page.mouse.up();
  await expect(gizmo.getByRole("button", { pressed: true })).toHaveCount(0);
  await expect.poll(async () => (await page.screenshot({ clip })).equals(topView), screenshotPoll).toBe(false);

  const draggedView = await page.screenshot({ clip });
  await canvas.press("ArrowDown");
  await expect.poll(async () => (await page.screenshot({ clip })).equals(draggedView), screenshotPoll).toBe(false);

  const resume = page.getByRole("button", { name: "Resume rotation" });
  await resume.click();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 50, y + 20, { steps: 4 });
  await page.mouse.up();
  await expect(resume).toBeVisible();
});

test("rolls around the line of sight without orbiting away from a snapped view", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/taxa/archaeopteryx-lithographica");
  await expect(page.getByRole("button", { name: "Reset view" })).toBeEnabled({ timeout: 30_000 });
  await page.locator("figure.atlas-model summary").filter({ hasText: "View angles" }).click();
  const gizmo = page.getByRole("group", { name: "3D orientation" });
  const roll = gizmo.getByRole("slider", { name: "Roll view" });
  const top = gizmo.getByRole("button", { name: "Top view (+Z)", exact: true });
  await expect(gizmo).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume rotation" })).toBeVisible();
  await top.click();
  await expect(top).toHaveAttribute("aria-pressed", "true");

  const xAxis = gizmo.locator('[data-view-axis="x"]');
  const axisPosition = () => xAxis.evaluate((element) => ({
    x: parseFloat((element as HTMLElement).style.getPropertyValue("--axis-x")),
    y: parseFloat((element as HTMLElement).style.getPropertyValue("--axis-y")),
  }));
  const before = await axisPosition();
  const canvas = page.getByLabel("Archaeopteryx lithographica 3D model");
  const area = (await canvas.boundingBox())!;
  const clip = {
    x: Math.round(area.x + area.width / 4),
    y: Math.round(area.y + area.height / 4),
    width: Math.round(area.width / 2),
    height: Math.round(area.height / 2),
  };
  const original = await page.screenshot({ clip });

  const bounds = (await gizmo.boundingBox())!;
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  const radius = bounds.width / 2 - 4;
  await page.mouse.move(centerX, centerY - radius);
  await page.mouse.down();
  await page.mouse.move(centerX + radius, centerY, { steps: 8 });
  await page.mouse.up();

  await expect(roll).toHaveAttribute("aria-valuenow", "90");
  await expect(top).toHaveAttribute("aria-pressed", "true");
  const after = await axisPosition();
  expect(after.x).toBeCloseTo(-before.y, 1);
  expect(after.y).toBeCloseTo(before.x, 1);
  await expect.poll(async () => (await page.screenshot({ clip })).equals(original)).toBe(false);

  await canvas.press("q");
  await expect(roll).toHaveAttribute("aria-valuenow", "75");
  await expect(page.getByRole("button", { name: "Reset view" })).toBeEnabled({ timeout: 30_000 });
  await expect(roll).toHaveAttribute("aria-valuenow", "75");
  await page.getByRole("button", { name: "Reset view" }).click();
  await expect(roll).toHaveAttribute("aria-valuenow", "0");
});

test("hydrates with Grammarly attributes on the document body", async ({ page }) => {
  const hydrationErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /hydration|hydrated/i.test(message.text())) {
      hydrationErrors.push(message.text());
    }
  });

  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (!document.body) return;
      document.body.setAttribute("data-new-gr-c-s-check-loaded", "14.1350.0");
      document.body.setAttribute("data-gr-ext-installed", "");
      observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
  });

  await page.goto("/taxa/triceratops-horridus");
  await expect(page.locator("body")).toHaveAttribute("data-gr-ext-installed", "");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  await expect(page.getByRole("combobox", { name: /search dinosaurs/i })).toBeFocused();
  expect(hydrationErrors).toEqual([]);
});

test("opens a previously published research link on a phone", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/taxa/megalosaurus-bucklandii");
  await expect(page.locator("html")).toHaveCSS("scroll-behavior", "smooth");

  await expect(page.getByRole("heading", { name: "Megalosaurus bucklandii" })).toBeVisible();
  await expect(page.locator("figure.atlas-model, canvas")).toHaveCount(0);
  const record = page.getByRole("complementary", { name: "Megalosaurus bucklandii research record" });
  await expect(record.getByRole("heading", { name: "Overview" })).toBeVisible();
  await record.getByRole("link", { name: "Sources", exact: true }).click();
  await expect(record.getByRole("heading", { name: "References" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("honors the operating system reduced-motion preference", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator("html")).toHaveCSS("scroll-behavior", "auto");
  const firstModel = page.locator("main li img").first();
  await firstModel.hover();
  await expect(firstModel).toHaveCSS("transform", "none");
  const duration = await firstModel.evaluate(image => getComputedStyle(image).transitionDuration);
  expect(Number.parseFloat(duration)).toBeLessThanOrEqual(duration.endsWith("ms") ? .01 : .00001);
  await page.getByRole("button", { name: "List view" }).click();
  await expect(page.getByRole("button", { name: "List view" })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/taxa/tyrannosaurus-rex");

  await expect(page.locator("html")).toHaveCSS("scroll-behavior", "auto");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  await expect(page.getByRole("dialog")).toHaveCSS("animation-name", "none");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() =>
    page.evaluate(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches),
  ).toBe(true);
  await expect(page.getByRole("button", { name: "Reset view" })).toBeEnabled({ timeout: 30_000 });
  await page.locator("figure.atlas-model summary").filter({ hasText: "View angles" }).click();
  await expect(page.getByRole("button", { name: /resume rotation/i })).toBeVisible();
  const animationDurationMs = await page.locator("body").evaluate((body) => {
    const duration = getComputedStyle(body).animationDuration;
    const numeric = Number.parseFloat(duration);
    return duration.endsWith("ms") ? numeric : numeric * 1_000;
  });
  expect(animationDurationMs).toBeLessThanOrEqual(0.01);

  await context.close();
});
