import { expect, test } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

test("an offline reviewer can export partial progress and resume it", async ({ page }) => {
  const template = await readFile("services/ml/evaluation/review_labels.html", "utf8");
  const target = { source_id: "fixture", taxon_slug: "example", record_type: "claim", locator: "sample", record_version: "v1" };
  const key = Object.values(target).join("|");
  const packet = {
    format: 1, corpus_version: "test-only", split_hashes: { dev: "a", "held-out": "b" },
    catalog: { [key]: { title: "Test source", text: "Synthetic evidence.", target } },
    questions: ["first", "second"].map((id) => ({
      id, query: "Synthetic question " + id, expected_state: "answerable",
      answer_requirements: ["Consult the fixture."], targets: [target],
    })),
  };
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setContent(template.replace("__PACKET_JSON__", JSON.stringify(packet)));
  await expect(page.locator("#position")).toHaveText("1 of 2 · 0 decisions");
  await page.getByText("Browse the frozen atlas sources").click();
  await expect(page.locator("#excerpt")).toHaveText("Synthetic evidence.");
  await page.locator("#reviewer").fill("Fixture reviewer");
  await page.locator("#action").selectOption("correct");
  await page.locator("#outcome").selectOption("insufficient_evidence");
  await page.locator("#targets").selectOption([]);
  await page.locator("#requirements").fill("Abstain.");
  await page.locator("#note").fill("Missing from the synthetic source.");
  await expect(page.locator("#position")).toContainText("1 decision");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export progress" }).click();
  const bytes = await readFile((await (await download).path())!);
  const exported = JSON.parse(bytes.toString());
  expect(exported.decisions).toEqual({ first: { action: "correct", note: "Missing from the synthetic source.",
    outcome: "insufficient_evidence", target_keys: [], requirements: ["Abstain."] } });
  const restore = async (buffer: Buffer) => page.locator("#restore").setInputFiles({ name: "progress.json", mimeType: "application/json", buffer });
  await restore(bytes);
  await expect(page.locator("#position")).toHaveText("2 of 2 · 1 decision");
  await page.getByRole("button", { name: "Previous", exact: true }).click();
  await expect(page.locator("#requirements")).toHaveValue("Abstain.");
  await restore(Buffer.from(JSON.stringify({ ...exported, decisions: { foreign: { action: "accept", note: "" } } })));
  await expect(page.locator("#notice")).toContainText("could not be opened");
  await expect(page.locator("#note")).toHaveValue("Missing from the synthetic source.");
  expect(errors).toEqual([]);
});

test("offline visual review preserves partial judgments and excludes the query model family", async ({ page }, testInfo) => {
  const template = await readFile("services/ml/evaluation/visual_worksheet.html", "utf8");
  const packet = JSON.parse(execFileSync(".venv/bin/python", ["-c",
    "import json,runpy; print(json.dumps(runpy.run_path('tests/test_visual_review.py')['packet']()[0]))",
  ], { cwd: "services/ml", encoding: "utf8" }));
  const placeholder = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="768" height="768"><circle cx="384" cy="384" r="180"/></svg>').toString("base64");
  packet.images = Object.fromEntries(Object.keys(packet.views).map(key => [key, placeholder]));
  let remoteRequests = 0;
  page.on("request", req => { if (/^https?:/.test(req.url())) remoteRequests++; });
  const output = testInfo.outputPath("visual-review.html");
  await writeFile(output, template.replace("data:image/png", "data:image/svg+xml")
    .replace("__PACKET_JSON__", JSON.stringify(packet)));
  await page.goto(pathToFileURL(output).href);
  await expect(page.locator("#progress")).toHaveText("0 of 306 judgments complete");
  expect(await page.locator("#candidate").evaluate(async el => {
    const image = el as HTMLImageElement;
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  })).toEqual([768, 768]);
  await page.getByLabel("Question", { exact: true }).selectOption("V16");
  await expect(page.locator("#source-image")).toBeVisible();
  await expect(page.locator("#position")).toHaveText("Candidate 1 of 12");
  await page.getByRole("button", { name: "Enlarge candidate" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("radio", { name: "Uncertain" }).check();
  await page.getByLabel("Reason for this judgment").fill("Browser fixture only.");
  await page.getByLabel("Reviewer", { exact: true }).fill("Browser fixture");
  await expect(page.locator("#progress")).toHaveText("1 of 306 judgments complete");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export progress" }).click();
  const bytes = await readFile((await (await download).path())!);
  const saved = JSON.parse(bytes.toString());
  expect(Object.values(saved.decisions.V16)).toEqual([{ judgment: "uncertain", reason: "Browser fixture only." }]);
  await page.getByRole("button", { name: "Next unfinished" }).click();
  await expect(page.locator("#position")).toHaveText("Candidate 2 of 12");
  await page.reload();
  await expect(page.locator("#position")).toHaveText("Candidate 2 of 12");
  const restore = (buffer: Buffer) => page.locator("#restore").setInputFiles({ name: "progress.json", mimeType: "application/json", buffer });
  await restore(bytes);
  await expect(page.getByLabel("Reason for this judgment")).toHaveValue("Browser fixture only.");
  await restore(Buffer.from(JSON.stringify({ ...saved, rubric_sha256: "other" })));
  await expect(page.locator("#notice")).toContainText("could not be opened");
  await expect(page.getByRole("radio", { name: "Uncertain" })).toBeChecked();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(remoteRequests).toBe(0);
});
