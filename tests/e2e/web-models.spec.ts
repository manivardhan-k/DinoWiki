import { expect, test } from "@playwright/test";
import models from "../../data/taxa/assets/models.json" with { type: "json" };

test("the model directory lists exactly the species and kinds in the curated catalog", async ({ page }) => {
  await page.goto("/models");
  const rows = page.locator("main li");
  const count = Object.keys(models).length;
  expect(count).toBeGreaterThan(0);
  await expect(rows).toHaveCount(count);
  await expect(page.getByText(`Explore ${count} life illustrations`, { exact: false })).toBeVisible();
  for (const [slug, views] of Object.entries(models)) {
    const entry = rows.locator(`a[href="/taxa/${slug}"]`);
    await expect(entry.locator("span")).toHaveText([...new Set(views.map(view => view.kind))].join(" · "));
    await expect(entry.locator("img")).toHaveAttribute("src", `/gallery/${slug}.webp`);
  }
  await page.goto("/taxa/monolophosaurus-jiangi");
  await expect(page.getByRole("heading", { name: "Monolophosaurus jiangi", level: 1 })).toBeVisible();
});

test("model and thumbnail credits point to each original artist and license", async ({ page }) => {
  await page.goto("/models");
  await page.getByRole("link", { name: "Model and image credits" }).click();
  const credits = Object.values(models).flat().filter(model => model.license === "CC BY 4.0");
  await expect(page.locator(".model-source")).toHaveCount(credits.length);
  for (const model of credits) {
    const row = page.locator(".model-source").filter({ hasText: model.attribution });
    await expect(row.getByRole("link", { name: model.attribution })).toHaveAttribute("href", model.sourceUrl);
    await expect(row.getByRole("link", { name: "CC BY 4.0" })).toHaveAttribute("href", model.licenseUrl);
  }
});

test("keeps an illustration visible when the interactive model cannot load", async ({ page }) => {
  const [model] = models["tyrannosaurus-rex"];
  let release!: () => void;
  const respond = new Promise<void>(resolve => { release = resolve; });
  await page.route(`**${model.url}`, async route => {
    await respond;
    await route.abort();
  });
  await page.goto("/taxa/tyrannosaurus-rex");
  const figure = page.locator("figure.atlas-model");
  const preview = figure.locator('img[src="/gallery/tyrannosaurus-rex.webp"]');
  try {
    await expect(figure.getByRole("status")).toContainText("Loading the model");
    await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await expect(figure.locator("summary")).toHaveAttribute("aria-disabled", "true");
  } finally {
    release();
  }
  await expect(figure.getByRole("alert")).toContainText("The 3D model couldn’t load");
  await expect(preview).toBeVisible();
  await expect(figure.getByRole("link", { name: "Download this model" })).toHaveAttribute("href", model.url);
});

for (const [slug, [view]] of Object.entries(models)) {
  test(`${slug} opens its local life illustration with the correct credit`, async ({ page }) => {
    await page.goto("/models");
    const loaded = page.waitForResponse(response => response.url().endsWith(view.url) && response.ok());
    await page.locator(`main a[href="/taxa/${slug}"]`).click();
    await loaded;
    const figure = page.locator("figure.atlas-model");
    const turn = figure.getByRole("button", { name: "Turn left" });
    await expect(turn).toBeEnabled({ timeout: 25_000 });
    await turn.click();
    await expect(figure.locator("figcaption")).toContainText("Life illustration");
    if (view.license === "CC BY 4.0") {
      await expect(figure.getByRole("link", { name: view.attribution })).toHaveAttribute("href", view.sourceUrl);
      await expect(figure.getByRole("link", { name: view.license })).toHaveAttribute("href", view.licenseUrl);
    } else await expect(figure.locator(".model-credit")).toHaveCount(0);
    await expect(figure.getByRole("alert")).toHaveCount(0);
  });
}

test("retired models and fossil fragments are unavailable even by direct URL", async ({ page }) => {
  for (const url of [
    "/specimens/coelophysis-bauri/life-coelophysis.glb",
    "/gallery/coelophysis-bauri.webp",
    "/specimens/tyrannosaurus-rex/tyrant-king.glb",
    "/specimens/allosaurus-fragilis/mint-allosaurus-skeleton.glb",
    "/specimens/allosaurus-fragilis/smithsonian-usnm-v8335.glb",
    "/specimens/allosaurus-fragilis/usnm-v8257.glb",
    "/specimens/stegosaurus-stenops/usnm-v6531.glb",
  ]) expect((await page.request.get(url)).status(), url).toBe(404);
  expect((await page.request.get("/gallery/dilophosaurus-wetherilli.webp")).status()).toBe(200);
});

test("removed casts are unavailable", async ({ page }) => {
  for (const url of ["/specimens/triceratops-horridus/hatcher.glb", "/specimens/archaeopteryx-lithographica/berlin-cast.glb"]) {
    expect((await page.request.get(url)).status()).toBe(404);
  }
});

test("Allosaurus loads the living animal without fragment options", async ({ page }) => {
  const loaded = page.waitForResponse(response => response.url().endsWith(models["allosaurus-fragilis"][0].url) && response.ok());
  await page.goto("/taxa/allosaurus-fragilis");
  await loaded;
  const figure = page.locator("figure.atlas-model");
  await expect(figure.getByRole("button", { name: "Turn left" })).toBeEnabled({ timeout: 20_000 });
  await expect(figure.locator("figcaption")).toContainText("three fingers");
  const plot = figure.getByRole("button", { name: "Point cloud" });
  const canvas = figure.locator("canvas");
  const original = await canvas.screenshot();
  await plot.click();
  await expect(plot).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await canvas.screenshot()).equals(original)).toBe(false);
  const plotted = await canvas.screenshot();
  await figure.getByRole("button", { name: "Turn left" }).click();
  await expect.poll(async () => (await canvas.screenshot()).equals(plotted)).toBe(false);
  await plot.click();
  await expect(plot).toHaveAttribute("aria-pressed", "false");
  await expect(figure.getByRole("group", { name: "Specimen appearance" })).toHaveCount(0);
  await expect(page.locator("iframe")).toHaveCount(0);
});
