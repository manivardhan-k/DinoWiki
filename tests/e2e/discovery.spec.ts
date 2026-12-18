import { expect, test } from "@playwright/test";
import { askResponse, insufficientResponse, searchResponse, skinEvidence } from "../fixtures/discovery";

test("pins original name matches, labels keyword fallback and follows a reviewed claim", async ({ page }) => {
  let searchCalls = 0;
  await page.route("**/search/text", (route) => {
    searchCalls++;
    expect(route.request().postDataJSON()).toEqual({ query: "Hatcher", mode: "hybrid", top_k: 6, include_supplementary: true });
    return route.fulfill({ json: searchResponse });
  });
  await page.goto("/taxa/triceratops-horridus");
  await page.getByRole("button", { name: /search dinosaurs/i }).click();
  const input = page.getByRole("combobox", { name: /search dinosaurs/i });
  await input.fill("Hatcher");
  const option = page.getByRole("option", { name: /Triceratops horridus/ });
  await expect(option).toBeVisible();
  expect(searchCalls).toBe(0);
  await page.getByRole("button", { name: "Research tools" }).click();
  await page.getByRole("button", { name: "Search evidence" }).click();
  await expect(page.getByText("Keyword search · semantic model unavailable")).toBeVisible();
  await expect(input).toHaveAttribute("aria-activedescendant", (await option.getAttribute("id"))!);
  const claim = page.getByRole("link", { name: "Integument", exact: true });
  expect(await option.evaluate((node, id) => {
    const match = document.querySelector(`a[href="${id}"]`); return !!match && !!(node.compareDocumentPosition(match) & Node.DOCUMENT_POSITION_FOLLOWING);
  }, skinEvidence.href)).toBe(true);
  await expect(page.getByText(skinEvidence.competing_interpretation!, { exact: false }).last()).toBeVisible();
  await claim.click();
  await expect(page).toHaveURL(new RegExp(skinEvidence.href + "$"));
  await expect(page.locator("#claim-trex-scaled-skin")).toBeInViewport();
});

test("shows verified citations and labels the closest evidence when Ask abstains", async ({ page }) => {
  await page.route("**/ask", (route) => route.fulfill({
    json: route.request().postDataJSON().query.includes("Velociraptor") ? insufficientResponse : askResponse,
  }));
  await page.goto("/taxa/velociraptor-mongoliensis");
  await page.getByRole("button", { name: /search dinosaurs/i }).click();
  const input = page.getByRole("combobox", { name: "Search dinosaurs", exact: true });
  await input.fill("Were tyrannosaur scales preserved everywhere?");
  await page.getByRole("button", { name: "Research tools" }).click();
  await page.getByRole("button", { name: "Ask DinoWiki" }).click();
  await expect(page.getByRole("link", { name: /read cited evidence/i })).toHaveAttribute("href", skinEvidence.href);
  await input.fill("What is known about Velociraptor skin?");
  await expect(page.getByRole("link", { name: /read cited evidence/i })).toHaveCount(0);
  await page.getByRole("button", { name: "Ask DinoWiki" }).click();
  await expect(page.getByRole("heading", { name: "Insufficient evidence", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: /closest evidence/i })).toBeVisible();
});

test("preserves keyboard lookup when the local service is unreachable", async ({ page }) => {
  await page.route("**/search/text", (route) => route.abort("connectionrefused"));
  await page.goto("/taxa/tyrannosaurus-rex");
  await page.getByRole("button", { name: /search dinosaurs/i }).click();
  const input = page.getByRole("combobox", { name: "Search dinosaurs", exact: true });
  await input.fill("Hatcher");
  await page.getByRole("button", { name: "Research tools" }).click();
  await page.getByRole("button", { name: "Search evidence" }).click();
  await expect(page.getByText(/local discovery service is unavailable/i)).toBeVisible();
  await input.press("Enter");
  await expect(page).toHaveURL(/\/taxa\/triceratops-horridus$/);
});

test("withholds generated prose even when the response cites a reviewed source", async ({ page }) => {
  const text = "This sentence comes only from the candidate.";
  await page.route("**/ask", (route) => route.fulfill({ json: { ...askResponse, generation_used: true,
    answer_mode: "synthesis", segments: [{ ...askResponse.segments[0], text }] } }));
  await page.goto("/taxa/tyrannosaurus-rex");
  await page.getByRole("button", { name: /search dinosaurs/i }).click();
  await page.getByRole("combobox", { name: "Search dinosaurs", exact: true }).fill("T. rex skin");
  await page.getByRole("button", { name: "Research tools" }).click();
  await page.getByRole("button", { name: "Ask DinoWiki" }).click();
  await expect(page.getByRole("status").filter({ hasText: "could not be verified" })).toBeVisible();
  await expect(page.getByText(text, { exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /read cited evidence/i })).toHaveCount(0);
});

test("searches and asks through the running local Python service", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires a running, indexed discovery service.");
  await page.goto("/taxa/velociraptor-mongoliensis");
  await page.getByRole("button", { name: /search dinosaurs/i }).click();
  const input = page.getByRole("combobox", { name: "Search dinosaurs", exact: true });
  await input.fill("T. rex skin scales");
  await page.getByRole("button", { name: "Research tools" }).click();
  await page.getByRole("button", { name: "Search evidence" }).click();
  await expect(page.getByRole("region", { name: "Evidence results" })).toBeVisible();
  await expect(page.locator(`a[href="${skinEvidence.href}"]`).first()).toBeVisible();
  await input.fill("Were tyrannosaur scales preserved everywhere?");
  await page.getByRole("button", { name: "Ask DinoWiki" }).click();
  const citations = page.getByRole("region", { name: "Answer from the dossier" });
  await expect(citations.locator(`a[href="${skinEvidence.href}"]`).first()).toBeVisible();
  await expect(citations.getByText("Dossier evidence from Tyrannosaurus rex")).toBeVisible();
  await input.fill("AMNH 2722");
  await page.getByRole("button", { name: "Search evidence" }).click();
  const description = page.locator(".discovery-record").filter({ hasText: "Coelophysis bauri" })
    .filter({ hasText: "Supplementary description · unreviewed" });
  await expect(description).toContainText("AMNH 2722");
  await expect(description.getByRole("link", { name: "The Paleobiology Database" })).toHaveAttribute("href", /id=54212&/);
  await expect(description.getByRole("link", { name: "CC0 1.0" })).toBeVisible();
  await input.fill("Which species has the type specimen CM 84?");
  await page.getByRole("button", { name: "Search evidence" }).click();
  const firstSpecimen = page.getByRole("region", { name: "Evidence results" }).locator(".discovery-record").first();
  await expect(firstSpecimen).toContainText("Diplodocus carnegii");
  await expect(firstSpecimen).toContainText("CM 84");
  await expect(firstSpecimen).toContainText("Supplementary description · unreviewed");
  await input.fill("How long did it live?");
  await page.getByRole("button", { name: "Ask DinoWiki" }).click();
  await expect(page.getByRole("heading", { name: "Insufficient evidence", exact: true })).toBeVisible();
  await input.fill("What shows that Velociraptor had forearm feathers?");
  await page.getByRole("button", { name: "Ask DinoWiki" }).click();
  await expect(citations).toContainText("quill knobs");
  await expect(citations).toContainText("Pterolestes fenex");
  const featherCitation = citations.getByRole("link", { name: /read cited evidence: forearm feathers/i }).first();
  await expect(featherCitation).toHaveAttribute(
    "href", "/taxa/velociraptor-mongoliensis#claim-velociraptor-forearm-feathers",
  );
  await featherCitation.click();
  await expect(page).toHaveURL(/#claim-velociraptor-forearm-feathers$/);
  await expect(page.getByRole("heading", { name: "Forearm feathers" })).toBeVisible();
});

test("shows an unreviewed paper with working attribution and rejects a changed excerpt", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires the local paper index.");
  await page.goto("/taxa/triceratops-horridus");
  await page.getByRole("button", { name: /search dinosaurs/i }).click();
  const input = page.getByRole("combobox", { name: "Search dinosaurs", exact: true });
  await input.fill("Triceratops tooth wear");
  await page.getByRole("button", { name: "Research tools" }).click();
  const search = page.getByRole("button", { name: "Search papers" });
  await search.click();
  const first = page.getByRole("region", { name: "Paper passages" }).locator(".discovery-record").first();
  await expect(first).toContainText("Supplementary literature · unreviewed");
  await expect(first).toContainText(/paragraph \d+ · characters \d+–\d+/);
  await expect(first.getByRole("heading").getByRole("link")).toHaveAttribute("href", "https://doi.org/10.1126/sciadv.1500055");
  await expect(first.getByRole("link", { name: "CC BY-NC 4.0" })).toBeVisible();
  await expect(first.getByRole("link", { name: "Triceratops horridus" })).toHaveAttribute("href", "/taxa/triceratops-horridus");
  await page.route("**/search/text", async (route) => {
    const reply = await route.fetch();
    const body = await reply.json();
    body.results[0].text += " Altered.";
    await route.fulfill({ response: reply, json: body });
  });
  await search.click();
  await expect(page.getByRole("status").filter({ hasText: /could not be verified/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Paper passages" })).toHaveCount(0);
});

test("answers the Africa question on Enter and opens species questions without a service", async ({ page }) => {
  await page.route("**/search/text", route => route.abort());
  await page.route("**/ask", route => route.abort());
  await page.goto("/taxa/tyrannosaurus-rex");
  await page.getByRole("button", { name: /search dinosaurs/i }).click();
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
  const faq = page.getByRole("region", { name: "Questions" });
  await faq.getByText("What did it eat?", { exact: true }).click();
  await expect(faq.getByText(/It ate fish/)).toBeVisible();
  await faq.getByText("Where have its fossils been found?", { exact: true }).click();
  await expect(faq.locator("details[open] li").filter({ hasText: "Gadoufaoua" })).toBeVisible();
  await expect(faq.getByRole("link", { name: "Fossil record" })).toHaveAttribute("href", /id=571960/);
});

test("uses example and Search buttons, handles no matches and shows questions on a reviewed species", async ({ page }) => {
  await page.route("**/ask/reader**", route => route.abort());
  await page.goto("/taxa/triceratops-horridus");
  const faq = page.getByRole("region", { name: "Questions" });
  await faq.getByText("What did it eat?", { exact: true }).click();
  await expect(faq.getByText("It ate plants.", { exact: false })).toBeVisible();
  await page.keyboard.press("/");
  await page.getByRole("button", { name: "Which dinos are from Africa?" }).click();
  const answers = page.getByRole("region", { name: "Dinosaur answers" });
  await expect(answers.getByRole("heading")).toHaveText("3 dinosaurs in this atlas");
  const input = page.getByRole("combobox", { name: "Search dinosaurs", exact: true });
  await input.fill("Which dinos are from Antarctica?");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(answers.getByRole("heading")).toHaveText("No matching dinosaurs in this atlas");
  await input.fill("When did T. rex live?");
  await input.press("Enter");
  await expect(answers).toContainText("Its fossils date to the Late Cretaceous, about 68–66 million years ago.");
  await input.fill("Which dinosaur on Mars was the fastest?");
  await input.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "evidence service is unavailable" })).toBeVisible();
  await expect(answers).toHaveCount(0);
});

test("answers an open-ended question from the normal search and leaves gaps visible", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires the local reader evidence service.");
  await page.goto("/");
  await page.getByRole("button", { name: "Search dinosaurs" }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox", { name: "Search dinosaurs" });
  await input.fill("Was Velociraptor really covered in feathers?");
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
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
  await page.getByRole("button", { name: "Search dinosaurs" }).click();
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
  await page.getByRole("button", { name: "Search dinosaurs" }).click();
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
  await page.getByRole("button", { name: "Search dinosaurs" }).click();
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
  await page.getByRole("button", { name: "Search dinosaurs" }).click();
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
  await page.getByRole("button", { name: "Search dinosaurs" }).click();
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
