import { expect, test, type Page } from "@playwright/test";
import versions from "../../data/taxa/reader-facts-version.json" with { type: "json" };
import saved from "../fixtures/reader-v2-responses.json" with { type: "json" };

async function openReader(page: Page) {
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox");
  await expect(input).toBeFocused();
  return { dialog, input };
}

test("a general size question agrees with the species profile and links to its measurements", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires the current local reader.");
  const { dialog, input } = await openReader(page);
  await input.fill("How long was T. rex?");
  await input.press("Enter");
  const answer = dialog.getByRole("region", { name: "Dinosaur answers" });
  await expect(answer.locator("article strong")).toHaveText(["About 12–13 m"], { timeout: 20_000 });
  await expect(answer.locator('a[href$="tyrannosaurus-rex#measurements"]')).toHaveCount(1);
  await expect(answer).not.toContainText("11–12 m");
  await input.fill("How long was T. rex? How big was it?");
  await input.press("Enter");
  await expect(answer.locator("article strong")).toHaveText(["About 12–13 m"]);
  await expect(answer.getByRole("link")).toHaveCount(1);
  await input.fill("How long was Argentinosaurus?");
  await input.press("Enter");
  await expect(answer.locator("article strong")).toHaveText(["About 35 m"]);
  await expect(answer).toContainText("very incomplete remains");
  await expect(answer.getByRole("link")).toHaveText("Natural History Museum, London");
  await expect(answer.getByRole("link")).toHaveAttribute("href", "https://www.nhm.ac.uk/discover/dino-directory/argentinosaurus.html");
  await input.fill("How long was Allosaurus?");
  await input.press("Enter");
  await expect(answer.locator("article strong")).toHaveText(["About 10 m or more"]);
});

test("keeps the study sample separate and preserves feather uncertainty", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires the current local reader.");
  const { dialog, input } = await openReader(page);
  const result = dialog.getByRole("region", { name: "Dinosaur answers" });
  await input.fill("How long was T. rex in the 2011 study?");
  await input.press("Enter");
  await expect(result.locator("article strong")).toHaveText(["11–12 m"], { timeout: 20_000 });
  await expect(result.getByRole("link")).toHaveText("Hutchinson et al. (2011)");
  await expect(result.getByRole("link")).toHaveAttribute("href", "https://pmc.ncbi.nlm.nih.gov/articles/PMC3192160/#s2a");
  await expect(result.locator("details")).toHaveCount(0);
  await input.fill("Did T. rex have feathers?");
  await input.press("Enter");
  await expect(result).toContainText("small scales", { timeout: 20_000 });
  await expect(result).toContainText("cannot by themselves rule out");
});

test("submits the original question and preserves its sourced diet and egg-weight gap", async ({ page }) => {
  const requests: string[] = [];
  await page.route("**/ask/reader/v2", async route => {
    const request = route.request().postDataJSON();
    requests.push(request.query);
    await route.fulfill({ json: { ...saved.D26.response, request_id: request.request_id,
      versions: { ...saved.D26.response.versions, facts: versions.facts } } });
  });
  const { dialog, input } = await openReader(page);
  await input.fill(saved.D26.query);
  expect(requests).toEqual([]);
  await dialog.getByRole("button", { name: "Ask", exact: true }).click();
  const answer = dialog.getByRole("region", { name: "Dinosaur answers" });
  await expect(answer).toContainText("It ate plants.");
  await expect(answer).toContainText("its eggs weigh");
  await expect(answer).toContainText("don’t give a verified measurement");
  await expect(answer.getByRole("link", { name: "Diet source" })).toHaveAttribute("href", /triceratops-horridus#time-place/);
  await expect(answer).not.toContainText("13,500");
  expect(requests).toEqual([saved.D26.query]);
});

test("a single finding answering both questions is shown once", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires a running reader with its current atlas index.");
  const { dialog, input } = await openReader(page);
  await input.fill("What did the Oviraptor jaws look like? Did they have teeth?");
  await input.press("Enter");
  const answer = dialog.getByRole("region", { name: "Dinosaur answers" });
  await expect(answer.getByText(/short, deep skull and toothless jaws/i)).toHaveCount(1, { timeout: 20_000 });
  await expect(answer.getByRole("link", { name: "Read evidence for Short toothless jaws" }).first()).toHaveAttribute("href", /#claim-oviraptor-skull$/);
  await expect(answer).not.toContainText("couldn’t");
});

test("names and catalog examples work before any evidence request", async ({ page }) => {
  const posted: string[] = [];
  await page.route("**/ask/reader/v2", route => {
    const request = route.request().postDataJSON();
    posted.push(request.query);
    return route.abort();
  });
  let controls = await openReader(page);
  await controls.input.fill("velo mong");
  await controls.input.press("Enter");
  await expect(page).toHaveURL(/\/taxa\/velociraptor-mongoliensis$/);
  expect(posted).toEqual([]);
  controls = await openReader(page);
  await controls.dialog.getByRole("button", { name: "Which dinosaurs lived in Africa?" }).click();
  await expect(controls.dialog.getByRole("region", { name: "Dinosaur answers" })).toContainText("Kentrosaurus");
  expect(posted).toEqual([]);
  await controls.input.fill("How big was T. rex?");
  await controls.input.press("Enter");
  await expect(controls.dialog.getByRole("status")).toContainText("evidence service is unavailable");
  expect(posted).toEqual(["How big was T. rex?"]);
  await controls.input.press("Escape");
  await expect(controls.dialog).toHaveCount(0);
});

test("shows local fossil sites for a mixed question when the evidence service is offline", async ({ page }) => {
  const posted: string[] = [];
  await page.route("**/ask/reader**", route => {
    posted.push(new URL(route.request().url()).pathname);
    return route.abort();
  });
  const { dialog, input } = await openReader(page);
  await input.fill("Where was Dilophosaurus found, and what color were its crests?");
  await input.press("Enter");
  const answer = dialog.getByRole("region", { name: "Dinosaur answers" });
  await expect(answer.getByRole("link", { name: /fossil record.*quarry/i })).toBeVisible();
  await expect(answer).toContainText("Arizona");
  await expect(answer.getByRole("status")).toContainText("what color were its crests");
  expect(posted).toEqual(["/ask/reader/v2"]);
});

test("live reader keeps a fossil finding and explains its missing living detail", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires a running reader with its current atlas index.");
  const { dialog, input } = await openReader(page);
  await input.fill("Were there openings in the bone of the Torosaurus frill, and do we know if you could see right through them on a living animal?");
  await input.press("Enter");
  const result = dialog.getByRole("region", { name: "Dinosaur answers" });
  await expect(result).toContainText("two oval openings");
  await expect(result).toContainText("does not preserve the full appearance of the tissues over them");
  await expect(result).toContainText(/doesn’t establish an answer.*see right through/i);
  await expect(result.getByRole("link", { name: /frill with two openings/i })).toHaveAttribute("href", /#claim-torosaurus-frill$/);
});

for (const [id, alter] of [
  // The static browser uses the unmodified paper manifest. D23 has complete,
  // short table entries and verifies before either the text or bound changes.
  ["D17", "dossier"], ["D23", "paper"], ["D23", "bound"], ["D21", "live paper"],
] as const) {
  test("withholds a modified " + alter + " response", async ({ page }) => {
    test.skip(alter === "live paper" && process.env.DINOWIKI_LIVE_TEST !== "1", "Requires the indexed D21 source.");
    await page.addInitScript(() => {
      const seen = () => {
        if (document.querySelector("dialog")?.textContent?.includes("Altered evidence.")) {
          document.documentElement.dataset.sawInvalidEvidence = "yes";
        }
      };
      new MutationObserver(seen).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await page.route("**/ask/reader/v2", async route => {
      const request = route.request().postDataJSON();
      // Exercise the original D21 paper hash without bundling its full paragraph.
      if (alter === "live paper") {
        const response = await route.fetch();
        expect(response.ok()).toBe(true);
        const body = await response.json();
        const source = body.parts[0].blocks[0].answer.evidence[0];
        expect(source.id).toBe("passage:tyrannosaurus-rex:PMC3192160:s2a:2:0-698");
        source.text += " Altered evidence.";
        return route.fulfill({ response, json: body });
      }
      const body = structuredClone(saved[id].response);
      if (alter === "dossier" && id === "D17") body.evidence[0].text += " Altered evidence.";
      const first = body.parts[0].blocks[0];
      if ("answer" in first) {
        if (alter === "paper") first.answer.evidence[0].text += " Altered evidence.";
        if (alter === "bound") first.answer.measurement.values[0].high += 1;
      }
      await route.fulfill({ json: { ...body, request_id: request.request_id } });
    });
    const { input, dialog } = await openReader(page);
    await input.fill(alter === "live paper" ? "How long was T. rex in the 2011 study?" : saved[id].query);
    await input.press("Enter");
    await expect(dialog.getByRole("status")).toContainText("could not be verified");
    await expect(dialog.getByRole("region", { name: "Dinosaur answers" })).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveAttribute("data-saw-invalid-evidence", "yes");
  });
}

test("reports an unavailable measurement service and ignores a slow prior reply", async ({ page }) => {
  let release: () => void = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/ask/reader/v2", async route => {
    const request = route.request().postDataJSON();
    if (request.query === saved.D17.query) {
      await held;
      return route.fulfill({ json: { ...saved.D17.response, request_id: request.request_id } }).catch(() => {});
    }
    return route.abort();
  });
  const { dialog, input } = await openReader(page);
  await input.fill(saved.D17.query);
  await input.press("Enter");
  await expect(dialog.getByRole("status")).toContainText("Looking for");
  await input.fill(saved.D21.query);
  await input.press("Enter");
  await expect(dialog.getByRole("status")).toContainText("service is unavailable");
  release();
  await expect(dialog.getByText("sampled areas", { exact: false })).toHaveCount(0);
});

test("live service renders sampled skin and the separate pigment limitation", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires a running reader with its current atlas index.");
  const { dialog, input } = await openReader(page);
  await input.fill(saved.D17.query);
  await input.press("Enter");
  const result = dialog.getByRole("region", { name: "Dinosaur answers" });
  await expect(result).toContainText("pelvic region", { timeout: 20_000 });
  await expect(result).toContainText(/original (?:pigment|colou?r)/);
  await expect(result.getByRole("link", { name: "Read evidence for Color" })).toHaveAttribute("href", /#claim-trex-color-unknown$/);
  await result.getByRole("link", { name: "Read evidence for Color" }).click();
  await expect(page).toHaveURL(/\/taxa\/tyrannosaurus-rex#claim-trex-color-unknown$/);
});

test("live reader joins fossil sites to diet and keeps a hatchling distinct from an egg", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires the current local atlas index.");
  const { dialog, input } = await openReader(page);
  const result = dialog.getByRole("region", { name: "Dinosaur answers" });
  await input.fill("What did the Chinese raptor in this atlas feed on?");
  await input.press("Enter");
  await expect(result).toContainText("Microraptor");
  await expect(result).toContainText("Dapingfang");
  await expect(result).toContainText("bones of a bird");
  await expect(result.getByRole("link", { name: "Fossil record" })).toHaveCount(1);
  await input.fill("How much did a newborn Mussaurus weigh in grams and how heavy was one of its eggs?");
  await input.press("Enter");
  await expect(result).toContainText("Hatchling body mass");
  await expect(result).toContainText(/(?:67\.9|70|74) g/);
  await expect(result).toContainText("don’t give a verified measurement");
  await expect(result).toContainText("one of its eggs");
  await expect(result).toHaveAttribute("data-outcome", "partial");
});
