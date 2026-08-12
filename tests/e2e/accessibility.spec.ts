import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";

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

test("has no serious or critical automated accessibility violations", async ({ page }) => {
  await page.goto("/taxa/tyrannosaurus-rex");
  await page.addScriptTag({
    path: axeScriptPath,
  });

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
});
