import { expect, test } from "@playwright/test";

interface Case {
  query: string;
  // Occurrence IDs identify both the species and the matching sites, including country restrictions.
  // An empty array means a scoped zero. A null means the question requires evidence outside the atlas.
  sites: number[] | null;
  answer?: RegExp;
}

// The cited occurrence IDs were checked against the accepted species in PBDB.
const namesBySite: Record<number, string> = {
  475241: "Kentrosaurus", 259976: "Spinosaurus", 1243979: "Spinosaurus", 571960: "Suchomimus",
  513500: "Argentinosaurus", 150240: "Amargasaurus", 1227130: "Dreadnoughtus", 1244252: "Velociraptor",
  546026: "Shantungosaurus", 513573: "Mussaurus", 465691: "Triceratops", 457968: "Triceratops",
  459067: "Baryonyx", 1244254: "Oviraptor", 219965: "Iguanodon", 487593: "T. rex",
  139292: "T. rex", 220082: "Plateosaurus",
};

const firstPass: Case[] = [
  { query: "Can you tell me which dinos lived in Africa?", sites: [475241, 259976, 1243979, 571960] },
  { query: "Which African dinosaurs fed on plants?", sites: [475241] },
  { query: "Have fossils of Spinosaurus been found in Morocco?", sites: [1243979] },
  { query: "Are there any long-necked dinosaurs from Argentina?", sites: [513500, 150240, 1227130, 513573] },
  { query: "What country was Suchomimus found in?", sites: [571960] },
  { query: "Which fossils came from Niger, the country?", sites: [571960] },
  { query: "Do you have dinosaur finds from Nigeria?", sites: [] },
  { query: "Was Velociraptor ever found in Mongolia?", sites: [1244252] },
  { query: "Which duck-billed dinosaurs lived in China?", sites: [546026] },
  { query: "Were there any dinosaurs from the Middle Jurassic in England?", sites: [] },
  { query: "Which era did Kentrosaurus live in?", sites: [475241], answer: /Late Jurassic/i },
  { query: "What did Suchomimus like to eat?", sites: [571960], answer: /fish/i },
  { query: "Was Triceratops a plant eater?", sites: [465691, 457968], answer: /plants/i },
  { query: "Were any dinosaurs found in Egypt or Morocco?", sites: [259976, 1243979] },
  { query: "What kinds of food did Baryonyx eat?", sites: [459067], answer: /fish/i },
  { query: "When did Spinosaurus live?", sites: [259976, 1243979], answer: /(?:sites|Egypt|Bahariya|Kem Kem).*100–94/i },
  { query: "How tall was the biggest dinosaur in Egypt?", sites: null },
  { query: "Which dinosaurs never lived in Africa?", sites: null },
  { query: "Could Suchomimus change color?", sites: null },
  { query: "Which dinosaurs lived in Africa or ate plants?", sites: null },
  { query: "Did Kentrosaurus live in Peru?", sites: [] },
];

test("live search separates fossil contents from feeding frequency and motion from appearance", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires the current local atlas index.");
  await page.goto("/");
  await page.getByRole("button", { name: /search dinosaurs/i }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox");
  await input.fill("What was found inside a Baryonyx fossil, and how often did it catch fish?");
  await input.press("Enter");
  const answer = dialog.getByRole("region", { name: "Dinosaur answers" });
  await expect(answer).toContainText("Fish remains", { timeout: 20_000 });
  await expect(answer.getByRole("link", { name: /stomach contents/i })).toHaveAttribute("href", /#claim-baryonyx-meal$/);
  await expect(answer).toContainText(/couldn’t find a source.*how often/i);
  await expect(answer).not.toContainText(/couldn’t find a source.*What was found/i);
  await input.fill("Could the back plates of Stegosaurus move independently?");
  await input.press("Enter");
  await expect(dialog.getByText(/couldn’t find a source/i)).toBeVisible({ timeout: 20_000 });
  await expect(answer.getByRole("link")).toHaveCount(0);
});

test("keeps a cited answer without guessing a missing measurement", async ({ page }) => {
  test.skip(process.env.DINOWIKI_LIVE_TEST !== "1", "Requires the current local reader.");
  await page.goto("/");
  await page.getByRole("button", { name: "Search dinosaurs", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox");
  const answer = dialog.getByRole("region", { name: "Dinosaur answers" });
  await input.fill("What did Microraptor eat and how much did its liver weigh?");
  await input.press("Enter");
  await expect(answer).toContainText("bones of a bird", { timeout: 20_000 });
  await expect(answer.getByRole("link", { name: "Diet source" })).toHaveAttribute("href", "https://pubmed.ncbi.nlm.nih.gov/22106278/");
  await expect(answer).toContainText(/don’t give a verified measurement.*liver/i);
  await input.fill("How big were Tyrannosaurus eggs and how much did they weigh?");
  await input.press("Enter");
  await expect(answer).toContainText(/don’t give a verified measurement.*they weigh/i);
  await expect(answer).not.toContainText(/body mass|\bkg\b/i);
});

const confirmation: Case[] = [
  { query: "Could you show me plant eaters from Tanzania?", sites: [475241] },
  { query: "Where have Oviraptor fossils been found?", sites: [1244254] },
  { query: "Have any fossils of Iguanodon turned up in Belgium?", sites: [219965] },
  { query: "What did T. rex feed on?", sites: [487593, 139292], answer: /animals|meat/i },
  { query: "Was Spinosaurus found in both Morocco and Egypt?", sites: [259976, 1243979] },
  { query: "What time period did Velociraptor live in?", sites: [1244252], answer: /Late Cretaceous/i },
  { query: "Which German dinos are from the Triassic?", sites: [220082] },
  { query: "Show me an ostrich-like dinosaur from Nigeria", sites: [] },
  { query: "Which one was the friendliest dinosaur in Morocco?", sites: null },
  { query: "How many eggs could Suchomimus lay?", sites: null },
];

for (const [split, cases] of [["first pass", firstPass], ["confirmation", confirmation]] as const) {
  test(`source-checked menu questions · ${split}`, async ({ page }) => {
    // This suite covers the shipped catalog with no evidence service.
    await page.route("**/ask/reader**", (route) => route.abort());
    await page.goto("/taxa/triceratops-horridus");
    await page.getByRole("button", { name: /search dinosaurs/i }).click();
    const dialog = page.getByRole("dialog");
    const input = dialog.getByRole("combobox");
    const results = dialog.getByRole("region", { name: "Dinosaur answers" });
    for (const example of cases) {
      await test.step(example.query, async () => {
        await input.fill(example.query);
        await input.press("Enter");
        if (example.sites === null) {
          await expect(dialog.getByRole("status")).toContainText("evidence service is unavailable");
          expect.soft(await results.count(), example.query).toBe(0);
          return;
        }
        await results.or(dialog.getByRole("status")).first().waitFor();
        if (!await results.isVisible()) {
          expect.soft(false, example.query).toBe(true);
          return;
        }
        const cards = await results.locator(":scope > ul > li").evaluateAll(rows => rows.flatMap(row => {
          const name = row.querySelector("a[href^='/taxa/']")?.textContent;
          return Array.from(row.querySelectorAll<HTMLAnchorElement>('a[href*="/occs/single.json"]'), link => ({
            name, id: Number(new URL(link.href).searchParams.get("id")),
          }));
        }));
        const expected = example.sites.map(id => ({ id, name: namesBySite[id] }));
        expect.soft(cards.sort((a, b) => a.id - b.id), example.query).toEqual(expected.sort((a, b) => a.id - b.id));
        if (!example.sites.length) expect.soft(await results.getByRole("heading").innerText(), example.query).toMatch(/no matching/i);
        if (example.answer) expect.soft(await results.locator(":scope > p").innerText(), example.query).toMatch(example.answer);
      });
    }
  });
}

test("shows the same age uncertainty and field-specific sources on the page and in search", async ({ page }) => {
  await page.goto("/taxa/argentinosaurus-huinculensis");
  const questions = page.getByRole("region", { name: "Questions" });
  await questions.getByText("When did it live?", { exact: true }).click();
  const age = questions.locator("details[open]");
  await expect(age).toContainText("Early Cretaceous");
  await expect(age).toContainText("Late Cretaceous");
  await expect(age.getByRole("link", { name: "Fossil site record" })).toHaveAttribute("href", /id=513500/);
  await expect(age.getByRole("link", { name: "Museum age estimate" })).toHaveAttribute("href", /nhm.ac.uk.*argentinosaurus/);

  await page.getByRole("button", { name: /search dinosaurs/i }).click();
  const input = page.getByRole("combobox", { name: "Search dinosaurs", exact: true });
  const answer = page.getByRole("region", { name: "Dinosaur answers" });
  await input.fill("Did Argentinosaurus live in the Early Cretaceous?");
  await input.press("Enter");
  await expect(answer).toContainText("The Natural History Museum gives a Late Cretaceous age.");
  await expect(answer.getByRole("link", { name: "Museum age estimate" })).toHaveAttribute("href", /nhm.ac.uk.*argentinosaurus/);
  await input.fill("What kind of dinosaur was Yutyrannus?");
  await input.press("Enter");
  await expect(answer.getByRole("link", { name: "Species classification" })).toHaveAttribute("href", /id=230947&rel=all_parents/);
  await input.fill("What did Microraptor eat?");
  await input.press("Enter");
  await expect(answer).toContainText("bones of a bird");
  await expect(answer.getByRole("link", { name: "Diet source" })).toHaveAttribute("href", "https://pubmed.ncbi.nlm.nih.gov/22106278/");
  await answer.getByRole("link", { name: "Microraptor", exact: true }).click();
  await expect(page).toHaveURL(/\/taxa\/microraptor-gui$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Microraptor gui");
  await questions.getByText("What did it eat?", { exact: true }).click();
  await expect(questions.getByRole("link", { name: "Diet source" })).toHaveAttribute("href", "https://pubmed.ncbi.nlm.nih.gov/22106278/");
});
