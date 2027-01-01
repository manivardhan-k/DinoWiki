import { expect, test } from "@playwright/test";
import saved from "../fixtures/reader-v2-responses.json" with { type: "json" };
import { skinEvidence } from "../fixtures/discovery";

const manualTools = /research tools|search evidence|ask about evidence|search papers/i;

test("keeps name suggestions local without showing a second search menu", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", request => {
    if (request.method() === "POST" && /\/(?:ask|search\/text)/.test(request.url())) requests.push(request.url());
  });
  await page.goto("/taxa/triceratops-horridus");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox");
  await input.fill("Hatcher");
  const option = dialog.getByRole("option", { name: /Triceratops horridus/ });
  await expect(option).toBeVisible();
  await expect(input).toHaveAttribute("aria-activedescendant", (await option.getAttribute("id"))!);
  await expect(dialog.getByRole("button", { name: manualTools })).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("Ask finds a reviewed claim with its limitations and opens the cited section", async ({ page }) => {
  await page.route("**/ask/reader/v2", route => route.fulfill({
    json: { ...saved.D17.response, request_id: route.request().postDataJSON().request_id },
  }));
  // Start on an evidence-only profile so rendering a second model cannot delay Ask.
  await page.goto("/taxa/baryonyx-walkeri");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox").fill(saved.D17.query);
  await dialog.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(dialog).toContainText(skinEvidence.competing_interpretation!);
  await expect(dialog.getByRole("button", { name: manualTools })).toHaveCount(0);
  await dialog.locator(`a[href="${skinEvidence.href}"]`).click();
  await expect(page).toHaveURL(new RegExp(skinEvidence.href + "$"));
  await expect(page.locator("#claim-trex-scaled-skin")).toBeInViewport();
});

test("preserves keyboard lookup when the local service is unreachable", async ({ page }) => {
  await page.route("**/ask/reader/v2", route => route.abort("connectionrefused"));
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  const input = page.getByRole("combobox", { name: "Search dinosaurs", exact: true });
  await input.fill("How big was T. rex?");
  await input.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: /local evidence service is unavailable/i })).toBeVisible();
  await input.fill("Hatcher");
  await input.press("Enter");
  await expect(page).toHaveURL(/\/taxa\/triceratops-horridus$/);
});

test("withholds invented prose even when the response cites a reviewed source", async ({ page }) => {
  const text = "This sentence comes only from the candidate.";
  await page.route("**/ask/reader/v2", route => {
    const response = structuredClone(saved.D17.response);
    response.parts[0].blocks[0].citation.quote = text;
    return route.fulfill({ json: { ...response, request_id: route.request().postDataJSON().request_id } });
  });
  await page.goto("/taxa/tyrannosaurus-rex");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox").fill(saved.D17.query);
  await dialog.getByRole("combobox").press("Enter");
  await expect(dialog.getByRole("status")).toContainText("could not be verified");
  await expect(dialog).not.toContainText(text);
  await expect(dialog.getByRole("link")).toHaveCount(0);
});

test("the evidence and paper APIs remain available independently of the dialog", async ({ request }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires a running, indexed discovery service.");
  const service = process.env.NEXT_PUBLIC_DINOWIKI_ML_URL || "http://127.0.0.1:8765";
  async function search(query: string, papers = false) {
    const options = papers ? { filters: { record_types: ["passage"] } } : { include_supplementary: true };
    const response = await request.post(service + "/search/text", { data: { query, mode: "hybrid", top_k: 6, ...options } });
    expect(response.ok()).toBe(true);
    return (await response.json()).results;
  }
  expect(await search("T. rex skin scales")).toContainEqual(expect.objectContaining({ href: skinEvidence.href }));
  const answer = await request.post(service + "/ask", { data: { query: "Were tyrannosaur scales preserved everywhere?" } });
  expect((await answer.json()).evidence).toContainEqual(expect.objectContaining({ href: skinEvidence.href }));
  expect(await search("AMNH 2722")).toContainEqual(expect.objectContaining({
    record_type: "description", taxon_name: "Coelophysis bauri", text: expect.stringContaining("AMNH 2722"),
    provenance: expect.objectContaining({ source_url: expect.stringMatching(/id=54212&/), license: "CC0 1.0" }),
  }));
  expect((await search("Which species has the type specimen CM 84?"))[0]).toMatchObject({
    taxon_name: "Diplodocus carnegii", review_layer: "supplementary", text: expect.stringContaining("CM 84"),
  });
  expect((await search("Triceratops tooth wear", true))[0]).toMatchObject({
    record_type: "passage", href: "/taxa/triceratops-horridus", review_layer: "supplementary",
    references: [{ url: "https://doi.org/10.1126/sciadv.1500055" }], provenance: { license: "CC BY-NC 4.0" },
    passage_location: { paragraph: expect.any(Number), char_start: expect.any(Number), char_end: expect.any(Number) },
  });
});

test("the mobile size example shows one estimate and opens its source in one tap", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires the local reader.");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "How big was T. rex?" }).click();
  const answer = dialog.getByRole("region", { name: "Dinosaur answers" });
  await expect(answer.getByRole("heading")).toHaveText(/Tyrannosaurus rex.*Adult length/);
  expect((await answer.textContent())?.match(/12–13 m/g)).toHaveLength(1);
  await expect(dialog).not.toContainText(/atlas estimate|study estimate/i);
  await expect(dialog.getByRole("button", { name: manualTools })).toHaveCount(0);
  await expect(dialog.locator("details")).toHaveCount(0);
  const link = dialog.getByRole("link");
  await expect(link).toHaveText("DinoWiki profile");
  await expect(link).toBeInViewport();
  await link.click();
  await expect(page).toHaveURL(/\/taxa\/tyrannosaurus-rex#measurements$/);
  await expect(page.locator("#measurements")).toBeInViewport();
});

test("answers the Africa question on Enter and opens a species record without a service", async ({ page }) => {
  await page.route("**/search/text", route => route.abort());
  await page.route("**/ask", route => route.abort());
  await page.goto("/taxa/tyrannosaurus-rex");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  const input = page.getByRole("combobox", { name: "Search dinosaurs", exact: true });
  await input.fill("which dinos are from africa?");
  await input.press("Enter");
  const answers = page.getByRole("region", { name: "Dinosaur answers" });
  await expect(answers.getByRole("heading")).toHaveText("3 dinosaurs in this atlas");
  await expect(answers.getByRole("link", { name: "Kentrosaurus", exact: true })).toBeVisible();
  await expect(answers.getByRole("link", { name: "Spinosaurus", exact: true })).toBeVisible();
  await expect(answers).toContainText("Gebel el Dist, Bahariya Oasis, Egypt");
  await expect(answers).toContainText("Bou Laalou, Kem Kem region, Morocco");
  await expect(answers).toContainText("Gadoufaoua, Ténéré Desert, Niger");
  await expect(answers).toContainText("Tendaguru, Lindi Region, Tanzania");
  await expect(answers).not.toContainText(/Allosaurus|Ceratosaurus|supplementary/i);
  await expect(page.getByRole("button", { name: /search evidence|search views/i })).toHaveCount(0);
  await answers.getByRole("link", { name: "Suchomimus", exact: true }).click();
  await expect(page).toHaveURL(/\/taxa\/suchomimus-tenerensis$/);
  await expect(page.getByRole("heading", { name: "Suchomimus tenerensis", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "References", exact: true })).toBeVisible();
  await expect(page.locator("#questions")).toHaveCount(0);
});

test("uses Ask DinoWiki from a reviewed species and handles no matches", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("**/ask/reader**", route => route.abort());
  await page.goto("/taxa/triceratops-horridus");
  await expect(page.locator("#questions")).toHaveCount(0);
  await page.keyboard.press("/");
  await expect(page.getByRole("dialog")).not.toHaveCSS("animation-name", "none");
  await page.getByRole("button", { name: "Which dinosaurs lived in Africa?" }).click();
  const answers = page.getByRole("region", { name: "Dinosaur answers" });
  await expect(answers.getByRole("heading")).toHaveText("3 dinosaurs in this atlas");
  const input = page.getByRole("combobox", { name: "Search dinosaurs", exact: true });
  await input.fill("Which dinos are from Antarctica?");
  await page.getByRole("dialog").getByRole("button", { name: "Ask", exact: true }).click();
  await expect(answers.getByRole("heading")).toHaveText("No matching dinosaurs in this atlas");
  await input.fill("When did T. rex live?");
  await input.press("Enter");
  await expect(answers).toContainText("Its fossils date to the Late Cretaceous, about 68–66 million years ago.");
  await input.fill("Which dinosaur on Mars was the fastest?");
  await input.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "evidence service is unavailable" })).toBeVisible();
  await expect(answers).toHaveCount(0);
  await input.fill("What did T. rex eat?");
  await input.press("Enter");
  await answers.getByRole("link", { name: "Diet source" }).press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/tyrannosaurus-rex#time-place$/);
  await expect(page.locator("#time-place")).toBeInViewport();
});

test("answers an open-ended question from the normal search and leaves gaps visible", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires the local reader evidence service.");
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox", { name: "Search dinosaurs" });
  await input.fill("Was Velociraptor really covered in feathers?");
  await dialog.getByRole("button", { name: "Ask", exact: true }).click();
  const results = dialog.getByRole("region", { name: "Dinosaur answers" });
  await expect(results).toContainText("quill knobs");
  await expect(results).toContainText("judging by its relatives");
  await expect(results).toContainText("Pterolestes fenex");
  await expect(results.getByRole("link", { name: /forearm feathers/i })).toHaveAttribute("href", /velociraptor-mongoliensis#claim-/);

  await input.fill("How much did Triceratops weigh?");
  await input.press("Enter");
  await expect(results).toContainText("13,500 kg");
  await expect(results.getByRole("link", { name: /Rates of Dinosaur Body Mass Evolution/ }))
    .toHaveAttribute("href", "https://doi.org/10.1371/journal.pbio.1001853.s011");

  for (const question of [
    "How much do the actual Triceratops fossil bones weigh on a scale?",
    "How heavy was one egg of Triceratops in grams?",
    "How many kilograms did a newborn Triceratops weigh?",
    "Compare the egg weights of Triceratops and Allosaurus.",
  ]) {
    await input.fill(question);
    await input.press("Enter");
    await expect(dialog.getByRole("status")).toContainText("don’t give a verified measurement");
    await expect(results.getByRole("link")).toHaveCount(0);
  }

  await input.fill("What was the length of a fully grown Mussaurus femur in millimeters?");
  await input.press("Enter");
  await expect(results.getByRole("heading", { name: "Adult femur length" })).toBeVisible();
  await expect(results).toContainText("726 mm");
});

test("compares two cited specimen measurements and rejects a number outside the cited row", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires the local paper index.");
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox", { name: "Search dinosaurs" });
  await input.fill("How much shorter was Stan’s femur than Sue’s, in millimeters, in the Tyrannosaurus study?");
  await input.press("Enter");

  const answer = dialog.getByRole("region", { name: "Dinosaur answers" });
  await expect(answer.getByRole("heading", { name: "Femur length" })).toBeVisible();
  await expect(answer).toContainText(/Stan.*34 mm shorter/);
  const table = "https://pmc.ncbi.nlm.nih.gov/articles/PMC3192160/#pone-0026037-t003";
  for (const specimen of [
    { context: "specimen Stan (BHI 3033)", millimeters: "1,278 mm", sourceValue: "1.278 m" },
    { context: "specimen Sue (FMNH PR 2081)", millimeters: "1,312 mm", sourceValue: "1.312 m" },
  ]) {
    const card = answer.getByRole("article").filter({ hasText: specimen.context });
    await expect(card).toContainText(specimen.millimeters);
    await expect(card.getByRole("link", { name: /computational analysis of limb and body dimensions/i }))
      .toHaveAttribute("href", table);
    await card.getByText("Read the evidence", { exact: true }).click();
    await expect(card.locator("details[open]")).toContainText(specimen.sourceValue);
  }

  await page.route("**/ask/reader/v2", async (route) => {
    const reply = await route.fetch();
    const body = await reply.json();
    body.parts[0].blocks[0].answer.measurement.values[0].high += 1;
    await route.fulfill({ response: reply, json: body });
  });
  await input.press("Enter");
  await expect(dialog.getByRole("status").filter({ hasText: /could not be verified/ })).toBeVisible();
  await expect(answer).toHaveCount(0);
});

test("compares the widths of both of Sophie’s shinbones at the measured location", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires the local paper index.");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox", { name: "Search dinosaurs" });
  await input.fill("By how many millimeters was the left shinbone’s midshaft wider than the right in Sophie the Stegosaurus?");
  await input.press("Enter");

  const answer = dialog.getByRole("region", { name: "Dinosaur answers" });
  await expect(answer.getByRole("heading", { name: "Tibia width" })).toBeVisible();
  await expect(answer.getByText(/left tibia.*3 mm wider/i)).toBeVisible();
  for (const [side, width] of [["left", "87 mm"], ["right", "84 mm"]]) {
    const card = answer.getByRole("article").filter({ hasText: new RegExp(`Tibia, ${side}, Midshaft width`, "i") });
    await expect(card).toContainText(width);
    await expect(card.getByRole("link", { name: /postcranial skeleton/i }))
      .toHaveAttribute("href", "https://pmc.ncbi.nlm.nih.gov/articles/PMC4605687/#pone.0138352.t003");
    await card.getByText("Read the evidence", { exact: true }).click();
    await expect(card.locator("details[open]")).toContainText(new RegExp(`Tibia, ${side}.*Midshaft width.*${width}`, "i"));
  }
});

test("finds matching dinosaur anatomy and links directly to the fossil claims", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires the local reader evidence service.");
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox", { name: "Search dinosaurs" });
  const answer = dialog.getByRole("region", { name: "Dinosaur answers" });

  await input.fill("dinosaurs with three horns and a large frill");
  await input.press("Enter");
  await expect(answer.getByRole("heading", { name: "Triceratops horridus" })).toBeVisible();
  await expect(answer).toContainText("a smaller nasal horn core, and a broad frill");
  await expect(answer.getByRole("link", { name: /horns and frill/i })).toHaveAttribute("href", /#claim-triceratops-horn-and-frill-shape$/);

  await input.fill("Which dinosaurs had horns and a frill?");
  await input.press("Enter");
  await expect(answer.getByRole("heading", { name: "Triceratops horridus" })).toBeVisible();
  await expect(answer.getByRole("heading", { name: "Torosaurus latus" })).toBeVisible();

  await input.fill("Which dinosaurs had a large frill without horns?");
  await input.press("Enter");
  await expect(dialog.getByRole("status")).toContainText("couldn’t find a source");

  await input.fill("What evidence supports the skin reconstruction of T. rex?");
  await input.press("Enter");
  await expect(answer).toContainText("small scales in those sampled areas");
  await expect(answer).toContainText("The fossils do not sample the whole animal");
  await answer.getByRole("link", { name: /integument/i }).click();
  await expect(page).toHaveURL(/#claim-trex-scaled-skin$/);
  await expect(page.locator("#claim-trex-scaled-skin")).toBeInViewport();
});

test("combines anatomy claims with fossil sites from the requested place", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires the local reader evidence service.");
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox", { name: "Search dinosaurs" });
  const answer = dialog.getByRole("region", { name: "Dinosaur answers" });

  await input.fill("Which dinosaurs with three horns lived in North America?");
  await input.press("Enter");
  await expect(answer.getByRole("heading", { name: "Triceratops horridus" })).toBeVisible();
  await expect(answer.getByRole("link", { name: /horns and frill/i })).toHaveAttribute("href", /#claim-triceratops-horn-and-frill-shape$/);
  await expect(answer.getByRole("link", { name: /Wyoming/ })).toHaveAttribute("href", /id=465691/);
  await expect(answer.getByRole("link", { name: /North Dakota/ })).toHaveAttribute("href", /id=457968/);

  await input.fill("Which dinosaurs from Canada had a tail club?");
  await input.press("Enter");
  await expect(answer.getByRole("heading", { name: "Ankylosaurus magniventris" })).toBeVisible();
  await expect(answer.getByRole("link", { name: /tail club/i })).toHaveAttribute("href", /#claim-ankylosaurus-tail-club$/);
  await expect(answer.getByRole("link", { name: /Alberta/ })).toHaveAttribute("href", /id=464519/);
  await expect(answer.getByRole("link", { name: /Montana/ })).toHaveCount(0);

  await input.fill("Which North American dinosaurs had a large frill?");
  await input.press("Enter");
  await expect(answer.getByRole("heading", { name: "Torosaurus latus" })).toBeVisible();
  await expect(answer.getByRole("heading", { name: "Triceratops horridus" })).toBeVisible();
  await expect(answer.getByRole("heading", { name: "Protoceratops andrewsi" })).toHaveCount(0);

  await input.fill("Which dinosaurs with three horns lived in Africa?");
  await input.press("Enter");
  await expect(answer.getByRole("heading", { name: "No matching fossil sites" })).toBeVisible();
  await expect(answer.getByRole("link")).toHaveCount(0);

  await input.fill("Which dinosaurs with horns lived in North America but not Canada?");
  await input.press("Enter");
  await expect(dialog.getByRole("status")).toContainText("couldn’t find a source");
});

test("combines independently sourced traits, periods, diets and places across different wording", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires the local reader evidence service.");
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Ask DinoWiki" }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox", { name: "Search dinosaurs" });
  const answer = dialog.getByRole("region", { name: "Dinosaur answers" });
  const cases = [
    ["What Jurassic dinosaurs from Colorado had spikes on their tails?", "Stegosaurus stenops", "stegosaurus-tail", "Colorado"],
    ["Which North American dinosaurs had plates on their backs during the Jurassic?", "Stegosaurus stenops", "stegosaurus-plates", "Colorado"],
    ["Of the meat eaters from Mongolia, which ones had a curved claw on the second toe?", "Velociraptor mongoliensis", "velociraptor-second-toe", "Mongolia"],
    ["Show me plant eaters with a tail club from the Late Cretaceous.", "Ankylosaurus magniventris", "ankylosaurus-tail-club", "Alberta"],
    ["From China, which Early Cretaceous dinosaurs had three fingers?", "Yutyrannus huali", "yutyrannus-hands", "China"],
    ["Which herbivores in Mongolia had a broad bony frill?", "Protoceratops andrewsi", "protoceratops-frill", "Mongolia"],
  ] as const;
  await input.fill("What Jurassic dinosaurs had spikes on their tails?");
  await input.press("Enter");
  await expect(answer.getByRole("heading", { name: "Stegosaurus stenops" })).toBeVisible();
  await expect(answer.getByRole("heading", { name: "Kentrosaurus aethiopicus" })).toBeVisible();
  await expect(answer.locator('a[href$="#claim-kentrosaurus-tail-motion"]')).toBeVisible();
  for (const [question, species, claim, locality] of cases) {
    await test.step(question, async () => {
      await input.fill(question);
      await input.press("Enter");
      await expect(answer.getByRole("heading", { name: species })).toBeVisible();
      await expect(answer.locator(`a[href$="#claim-${claim}"]`)).toBeVisible();
      await expect(answer.getByRole("list", { name: "Fossil sites" })).toContainText(locality);
    });
  }
});
