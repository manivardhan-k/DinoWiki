import { expect, test } from "@playwright/test";

test("lists each model with its dinosaur and its source model type", async ({ page }) => {
  const kinds = {
    "Allosaurus fragilis": "Skeleton illustration",
    "Ankylosaurus magniventris": "Life illustration",
    "Brachiosaurus altithorax": "Life illustration · Skeleton illustration",
    "Borealopelta markmitchelli": "Life illustration",
    "Brontosaurus excelsus": "Life illustration",
    "Carnotaurus sastrei": "Life illustration · Skeletal reconstruction",
    "Coelophysis bauri": "Life illustration",
    "Compsognathus longipes": "Life illustration",
    "Dilophosaurus wetherilli": "Life illustration",
    "Diplodocus carnegii": "Life illustration · Skeleton illustration",
    "Gallimimus bullatus": "Life illustration",
    "Protoceratops andrewsi": "Life illustration",
    "Stegosaurus stenops": "Life illustration · Skeleton illustration",
    "Styracosaurus albertensis": "Life illustration",
    "Tyrannosaurus rex": "Life illustration",
  };
  await page.goto("/models");
  await expect(page.locator("main li")).toHaveCount(47);
  await expect(page.getByRole("link", { name: /Concavenator|Megalosaurus|Monolophosaurus|Nothronychus|Triceratops|Mussaurus|Psittacosaurus/ })).toHaveCount(0);
  for (const [name, kind] of Object.entries(kinds)) {
    const entry = page.getByRole("listitem").filter({ hasText: name });
    await expect(entry.locator("span")).toHaveText(kind);
    await expect(entry.getByRole("link")).toHaveAttribute("href", `/taxa/${name.toLowerCase().replace(" ", "-")}`);
  }
  await page.goto("/taxa/monolophosaurus-jiangi");
  await expect(page.getByRole("heading", { name: "Monolophosaurus jiangi", level: 1 })).toBeVisible();
});

test("loads the five retained additions with interactive controls and credits", async ({ page }) => {
  test.setTimeout(90_000);
  const added = [
    "Borealopelta markmitchelli", "Brontosaurus excelsus", "Compsognathus longipes",
    "Gallimimus bullatus", "Styracosaurus albertensis",
  ];
  for (const name of added) {
    await test.step(name, async () => {
      await page.goto(`/taxa/${name.toLowerCase().replace(" ", "-")}`);
      const figure = page.locator("figure.atlas-model");
      await expect(figure.getByLabel(`${name} 3D model`)).toBeVisible();
      const turn = figure.getByRole("button", { name: "Turn left" });
      await expect(turn).toBeEnabled({ timeout: 25_000 });
      await turn.click();
      await expect(figure.getByRole("link", { name: "Model source" })).toHaveAttribute("href", /^https:\/\//);
      await expect(figure.getByRole("link", { name: "CC BY 4.0" })).toHaveAttribute("href", "https://creativecommons.org/licenses/by/4.0/");
      await expect(figure.getByRole("alert")).toHaveCount(0);
    });
  }
});

test("opens credited models from the collection on small screens", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const name of ["Carnotaurus sastrei", "Ankylosaurus magniventris"]) {
    await page.goto("/models");
    await page.getByRole("link", { name: new RegExp(name) }).click();
    const figure = page.locator("figure.atlas-model");
    await expect(figure.getByLabel(`${name} 3D model`)).toBeVisible();
    const turn = figure.getByRole("button", { name: "Turn left" });
    await expect(turn).toBeEnabled({ timeout: 30_000 });
    await turn.click();
    await expect(figure.getByRole("link", { name: "Model source" })).toHaveAttribute("href", /^https:\/\//);
    await expect(figure.getByRole("alert")).toHaveCount(0);
  }
});

test("switches a Mint-only dinosaur between its living and skeletal illustrations", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/models");
  await page.getByRole("link", { name: /Spinosaurus aegyptiacus/ }).click();
  const figure = page.locator("figure.atlas-model");
  const views = figure.getByRole("group", { name: "Specimen appearance" });
  await expect(views.getByRole("button")).toHaveText(["Life illustration", "Skeleton illustration"]);
  await expect(views.getByRole("button", { name: "Life illustration" })).toHaveAttribute("aria-pressed", "true");
  await views.getByRole("button", { name: "Skeleton illustration" }).click();
  await expect(figure.getByRole("button", { name: "Reset view" })).toBeEnabled({ timeout: 30_000 });
  await expect(figure.locator("figcaption")).toContainText("Skeleton illustration");
  await expect(figure.getByRole("link", { name: "Model source" })).toHaveAttribute("href", "https://mint.gg/free-3d-models/spinosaurus-skeleton");
  await expect(figure.getByRole("link", { name: "CC0 1.0" })).toHaveAttribute("href", "https://creativecommons.org/publicdomain/zero/1.0/");
});
