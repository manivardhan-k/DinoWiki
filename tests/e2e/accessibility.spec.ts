import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axeScriptPath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

interface AxeResult {
  violations: Array<{ id: string; impact: string | null; help: string }>;
}

test("offers a keyboard bypass to the main atlas content", async ({ page }) => {
  await page.goto("/taxa/tyrannosaurus-rex");

  await page.keyboard.press("Tab");
  const skipLink = page.getByRole("link", { name: /skip to main content/i });
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
});

async function expectNoSeriousViolations(page: Page) {
  await page.addScriptTag({ path: axeScriptPath });
  // Measure the rendered text after the page fade reaches its final contrast.
  await expect(page.locator("#main-content")).toHaveCSS("opacity", "1");
  const results = await page.evaluate(async () => {
    const axe = (window as typeof window & {
      axe: { run: (context: Document) => Promise<AxeResult> };
    }).axe;
    return axe.run(document);
  });
  const releaseBlockingViolations = results.violations.filter(
    (violation) => violation.impact === "critical" || violation.impact === "serious",
  );
  expect(releaseBlockingViolations, JSON.stringify(releaseBlockingViolations, null, 2)).toEqual([]);
}

for (const route of ["/", "/taxa/tyrannosaurus-rex", "/taxa/acrocanthosaurus-atokensis"]) {
  test(`has no serious or critical automated accessibility violations on ${route}`, async ({ page }) => {
    await page.goto(route);
    await expectNoSeriousViolations(page);
  });
}

test("has no serious or critical automated accessibility violations with search answers open", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  const search = page.getByRole("combobox", { name: "Search dinosaurs" });
  await search.fill("Which dinos are from Africa?");
  await search.press("Enter");
  await expect(page.getByRole("region", { name: "Dinosaur answers" })).toBeVisible();
  await expectNoSeriousViolations(page);
});
