import { expect, test } from "@playwright/test";

test("opens the atlas home on a phone and goes back home from a dinosaur record", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Explore the dinosaur atlas" })).toBeVisible();
  await expect(page.locator("html")).toHaveCSS("scroll-behavior", "smooth");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: "3D models", exact: true })).toHaveCount(0);
  await nav.getByRole("link", { name: "Dinosaurs", exact: true }).click();
  await expect(page).toHaveURL(/\/#dinosaur-index$/);
  await expect(page.getByRole("heading", { name: "Dinosaurs A–Z" })).toBeInViewport();
  await page.locator("#dinosaur-index").getByRole("link", { name: /Triceratops horridus/ }).click();
  await expect(page.getByRole("heading", { name: "Triceratops horridus" })).toBeVisible();
  await page.getByRole("link", { name: "DinoWiki home" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Explore the dinosaur atlas" })).toBeVisible();
});

test("browses the period controls and clears the directory filter", async ({ page }) => {
  await page.goto("/");
  const triassic = page.getByRole("button", { name: /^Triassic/ });
  const periodHeading = page.getByRole("heading", { name: "Browse by period" });
  await triassic.press("Enter");

  const directory = page.getByRole("region", { name: "Dinosaurs A–Z" });
  await expect(triassic).toBeFocused();
  await expect.poll(() => periodHeading.evaluate(heading => {
    const top = heading.getBoundingClientRect().top;
    return top >= 0 && top <= 24;
  })).toBe(true);
  await expect(directory.getByRole("heading")).toBeInViewport();
  await expect(triassic).toHaveAttribute("aria-pressed", "true");
  await expect(directory.getByRole("listitem")).toHaveCount(3);
  await expect(directory.getByRole("link", { name: /Coelophysis/ })).toBeVisible();

  await directory.getByRole("searchbox").fill("Spinosaurus");
  await expect(directory.getByText("No dinosaurs match these filters.")).toBeVisible();
  await page.getByRole("button", { name: /^Jurassic/ }).click();
  await expect.poll(() => periodHeading.evaluate(heading => {
    const top = heading.getBoundingClientRect().top;
    return top >= 0 && top <= 24;
  })).toBe(true);
  await expect(directory.getByText("No dinosaurs match these filters.")).toBeVisible();
  await directory.getByRole("button", { name: "Clear filters" }).click();
  await expect(directory.getByRole("listitem")).toHaveCount(50);
  await expect(directory.getByRole("searchbox")).toBeFocused();
});

test("fades between Methodology and Dinosaurs and smoothly scrolls to the index", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/methodology");
  const motion = await page.evaluateHandle(() => {
    const state = { positions: [window.scrollY], arrivals: 0 };
    window.addEventListener("scroll", () => state.positions.push(window.scrollY), { passive: true });
    document.documentElement.addEventListener("animationstart", event => {
      if (event.animationName === "atlas-page-fade" && event.pseudoElement.startsWith("::view-transition-new")) {
        state.arrivals++;
      }
    });
    return state;
  });

  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("link", { name: "Dinosaurs", exact: true }).click();
  await expect(page).toHaveURL(/\/#dinosaur-index$/);
  const heading = page.getByRole("heading", { name: "Dinosaurs A–Z" });
  await expect.poll(() => heading.evaluate(element => {
    const top = element.getBoundingClientRect().top;
    return top >= 0 && top <= 56;
  })).toBe(true);
  expect(await motion.evaluate(({ positions }) => new Set(positions).size)).toBeGreaterThan(2);
  await expect.poll(() => motion.evaluate(({ arrivals }) => arrivals)).toBe(1);

  await nav.getByRole("link", { name: "Methodology", exact: true }).press("Enter");
  await expect(page).toHaveURL(/\/methodology$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
  await expect.poll(() => motion.evaluate(({ arrivals }) => arrivals)).toBe(2);
  await motion.dispose();
});

test("opens the sourced Apatosaurus dossier without the discovery service", async ({ page }) => {
  await page.route("**/search/text", (route) => route.abort());
  await page.goto("/taxa/tyrannosaurus-rex");
  await page.getByRole("button", { name: /search dinosaurs/i }).click();
  await page.getByRole("combobox", { name: /search dinosaurs/i }).fill("Apatosaurus");

  const option = page.getByRole("option", {
    name: /Apatosaurus ajax.*3D model available/i,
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
  await expect(page.getByLabel("Apatosaurus ajax 3D model")).toBeVisible();
});

test("supports keyboard-only search selection and focus restoration", async ({ page }) => {
  await page.goto("/taxa/tyrannosaurus-rex");
  const trigger = page.getByRole("button", { name: /search dinosaurs/i });
  await expect(trigger).toBeEnabled();
  await trigger.focus();
  await page.keyboard.press("Enter");

  const search = page.getByRole("combobox", { name: /search dinosaurs/i });
  await expect(search).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: /which dinos are from africa/i })).toBeFocused();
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
  // Watch the rendered frames during navigation. On a software renderer the
  // 1.5s outline can fade before the click or viewport check returns.
  async function expectHighlight(id: string, navigate: () => Promise<void>) {
    await Promise.all([
      page.waitForFunction((id) => {
        const target = document.getElementById(id);
        return target?.matches(":target") && getComputedStyle(target).outlineColor !== "rgba(0, 0, 0, 0)";
      }, id, { polling: "raf", timeout: 5_000 }),
      navigate(),
    ]);
  }

  await expectHighlight("claim-trex-scaled-skin", () => skinEvidence.press("Enter"));
  await expect(page).toHaveURL(/#claim-trex-scaled-skin$/);
  await expect(skinClaim).toBeInViewport();
  await expect(skinClaim).toHaveCSS("outline-color", "rgba(0, 0, 0, 0)");
  await expectHighlight("claim-trex-scaled-skin", () => skinEvidence.click());

  await expect(research.locator('a[href="#references"]')).toHaveCount(1);
  await expectHighlight("references", () => research.getByRole("link", { name: "Sources", exact: true }).click());
  await expect(research.locator("#references")).toBeInViewport();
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

test("opens a credited T. rex life illustration without offering an absent skeleton", async ({ page }) => {
  const paintLoaded = page.waitForResponse((response) =>
    response.url().endsWith("/specimens/tyrannosaurus-rex/tyrant-king.glb") && response.ok(),
  );
  await page.goto("/taxa/tyrannosaurus-rex");
  await paintLoaded;
  const figure = page.locator("figure.atlas-model");
  const bones = figure.getByRole("button", { name: "Mounted skeleton" });
  const reset = figure.getByRole("button", { name: "Reset view" });
  await expect(figure.getByLabel("Tyrannosaurus rex 3D model")).toBeVisible();
  await expect(reset).toBeEnabled({ timeout: 30_000 });
  await expect(figure.locator("figcaption")).toContainText(/Marcel Schanz.*Paleo Sphere/);
  await expect(figure.getByRole("link", { name: "CC BY 4.0", exact: true })).toHaveAttribute("href", "https://creativecommons.org/licenses/by/4.0/");
  await expect(figure.getByRole("link", { name: "Skin evidence" })).toHaveAttribute("href", "#claim-trex-scaled-skin");
  await expect(figure.getByRole("link", { name: "Model source" })).toHaveAttribute("href", /sketchfab\.com/);

  await expect(bones).toHaveCount(0);
});

test("keeps references clear when the T. rex research pane is resized", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 850 });
  await page.goto("/taxa/tyrannosaurus-rex");
  await expect(page.getByRole("button", { name: "Reset view" })).toBeEnabled({ timeout: 30_000 });

  const splitter = page.getByRole("separator", { name: "Resize research pane" });
  const pane = page.getByRole("complementary", { name: "Tyrannosaurus rex research record" });
  const initialWidth = (await pane.boundingBox())!.width;
  const handle = (await splitter.boundingBox())!;
  expect(handle.width).toBe(1);
  const x = handle.x + handle.width / 2;
  const y = handle.y + handle.height / 2;
  await page.mouse.move(x + 4, y);
  await page.mouse.down();
  await page.mouse.move(x - 126, y, { steps: 6 });
  await page.mouse.up();
  expect((await pane.boundingBox())!.width).toBeGreaterThan(initialWidth + 100);

  await splitter.press("Home");
  await expect(splitter).toHaveAttribute("aria-valuenow", "32");
  await pane.getByRole("link", { name: "Sources", exact: true }).click();
  const references = pane.locator(".reference-list li");
  await expect(references).toHaveCount(13);
  expect(await references.evaluateAll((rows) => rows.every((row) => {
    const label = row.querySelector(".reference-list__type")!.getBoundingClientRect();
    const title = row.querySelector("a")!.getBoundingClientRect();
    return label.right < title.left && title.right <= row.getBoundingClientRect().right;
  }))).toBe(true);
});

test("keeps the Triceratops dossier usable without a model on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/taxa/triceratops-horridus");
  await expect(page.getByText("No 3D model is available for this dinosaur yet.")).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "Triceratops horridus research record" })).toBeVisible();
});

test("switches between the credited Carnotaurus illustration and skeleton", async ({ page }) => {
  await page.goto("/taxa/carnotaurus-sastrei");
  const figure = page.locator("figure.atlas-model");
  const reset = figure.getByRole("button", { name: "Reset view" });
  await expect(reset).toBeEnabled({ timeout: 30_000 });
  await expect(figure.locator("figcaption")).toContainText("carnotaurusarms");
  const bones = figure.getByRole("button", { name: "Skeletal reconstruction" });
  await bones.click();
  await expect(bones).toHaveAttribute("aria-pressed", "true");
  await expect(reset).toBeEnabled({ timeout: 30_000 });
  await expect(figure.locator("figcaption")).toContainText("Magorius");
});

test("snaps and drags the model with the 3D orientation gizmo", async ({ page }) => {
  if (process.env.GITHUB_ACTIONS) test.setTimeout(120_000); // Software WebGL on the hosted runner.
  await page.goto("/taxa/carnotaurus-sastrei");
  await page.getByRole("button", { name: "Skeletal reconstruction" }).click();
  await page.locator("figure.atlas-model summary").filter({ hasText: "View angles" }).click();
  const canvas = page.getByLabel("Carnotaurus sastrei 3D model");
  const gizmo = page.getByRole("group", { name: "3D orientation" });
  const top = gizmo.getByRole("button", { name: "Top view (+Z)", exact: true });
  await expect(gizmo.getByRole("button")).toHaveCount(6);
  await expect(page.getByRole("button", { name: "Rotate left", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Resume rotation" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset view" })).toBeEnabled({ timeout: 30_000 });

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
  if (process.env.GITHUB_ACTIONS) test.setTimeout(120_000); // Software WebGL on the hosted runner.
  await page.goto("/taxa/carnotaurus-sastrei");
  await page.getByRole("button", { name: "Skeletal reconstruction" }).click();
  await page.locator("figure.atlas-model summary").filter({ hasText: "View angles" }).click();
  const gizmo = page.getByRole("group", { name: "3D orientation" });
  const roll = gizmo.getByRole("slider", { name: "Roll view" });
  const top = gizmo.getByRole("button", { name: "Top view (+Z)", exact: true });
  await expect(gizmo).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume rotation" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset view" })).toBeEnabled({ timeout: 30_000 });
  await top.click();
  await expect(top).toHaveAttribute("aria-pressed", "true");

  const xAxis = gizmo.locator('[data-view-axis="x"]');
  const axisPosition = () => xAxis.evaluate((element) => ({
    x: parseFloat((element as HTMLElement).style.getPropertyValue("--axis-x")),
    y: parseFloat((element as HTMLElement).style.getPropertyValue("--axis-y")),
  }));
  const before = await axisPosition();
  const canvas = page.getByLabel("Carnotaurus sastrei 3D model");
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
  await page.getByRole("button", { name: "Life illustration" }).click();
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
  await page.getByRole("button", { name: /search dinosaurs/i }).click();
  await expect(page.getByRole("combobox", { name: /search dinosaurs/i })).toBeFocused();
  expect(hydrationErrors).toEqual([]);
});

test("opens a previously published research link on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/taxa/megalosaurus-bucklandii");

  await expect(page.getByRole("heading", { name: "Megalosaurus bucklandii" })).toBeVisible();
  await expect(page.getByText("No 3D model is available for this dinosaur yet.")).toBeVisible();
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
  await expect(page.locator("figure svg[viewBox='0 0 600 380']")).toHaveCSS("animation-name", "none");

  await page.getByRole("link", { name: "Browse dinosaurs" }).click();
  await expect(page.getByRole("heading", { name: "Dinosaurs A–Z" })).toBeInViewport();
  await page.goto("/taxa/tyrannosaurus-rex");

  await expect.poll(() =>
    page.evaluate(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches),
  ).toBe(true);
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
