import { describe, expect, it } from "vitest";
import catalog from "../../data/taxa/index.json";
import { getDinoFacts, whenItLived } from "../../lib/content/dino-facts";
import { getTaxon, listTaxa } from "../../lib/content/repository";
import { searchTaxonSchema } from "../../lib/content/schemas";
import { answerDinoQuestion } from "../../lib/search/dino-answers";

// Older catalog cases exercise the original index, including archived names.
const taxa = catalog.map(row => searchTaxonSchema.parse(row));
const activeTaxa = listTaxa();

it("supports appearance questions for species without images, without guessing about body parts", () => {
  for (const entry of activeTaxa) {
    const result = answerDinoQuestion("What did " + entry.scientificName + " look like?", activeTaxa);
    expect(result).toMatchObject({ kind: "species", summary: getTaxon(entry.slug)?.summary,
      sources: [{ href: "/taxa/" + entry.slug + "#species-summary" }] });
  }
  expect(answerDinoQuestion("What did Allosaurus eggs look like?", activeTaxa).kind).toBe("unsupported");
});

it("distinguishes fossil age overlap from evidence of an encounter", () => {
  expect(answerDinoQuestion("Did T. rex live with Stegosaurus?", activeTaxa))
    .toMatchObject({ summary: expect.stringContaining("age ranges do not overlap") });
  expect(answerDinoQuestion("Did Tyrannosaurus and Triceratops live together?", activeTaxa))
    .toMatchObject({ summary: expect.stringContaining("possible overlap") });
});

it("answers a follow-up about a selection only for the selected species", () => {
  const question = "Which dinosaurs were found in Morocco";
  const selected = items(question + " and what did they feed on?");
  expect(answerDinoQuestion(question + " and what did they feed on?", taxa)).toMatchObject({ includeDiet: true });
  expect(selected.map(x => x.slug)).toEqual(items(question).map(x => x.slug));
  expect(selected.length).toBeGreaterThan(0);
  for (const row of selected) {
    expect(row.places.every(site => site.country === "Morocco")).toBe(true);
    expect(row.feedingEvidence?.href).toBe(row.dietSources[0].href);
  }
  expect(answerDinoQuestion(question + " and what did their babies feed on?", taxa).kind).toBe("unsupported");
  expect(answerDinoQuestion("Which dinosaurs glowed and what did they eat?", taxa).kind).toBe("unsupported");
});

it("uses unique spelling corrections only in a complete name slot", () => {
  expect(answerDinoQuestion("When did Triceratop live?", activeTaxa)).toMatchObject({
    kind: "species", heading: expect.stringMatching(/Triceratops/), sources: expect.any(Array),
  });
  expect(answerDinoQuestion("When did newborn Triceratop live?", activeTaxa).kind).toBe("unsupported");
});

it("uses the oldest reported date in the active atlas and keeps rankings scoped", () => {
  const result = answerDinoQuestion("Which species was the oldest in the atlas?", activeTaxa);
  expect(result).toMatchObject({ kind: "list", summary: expect.stringMatching(/million years ago/), sources: expect.any(Array) });
  expect(answerDinoQuestion("Which was the biggest herbivore?", activeTaxa).kind).toBe("unsupported");
  expect(answerDinoQuestion("Which was the oldest dinosaur in Belgium?", activeTaxa).kind).toBe("unsupported");
});

it("shares only exact glossary matches with their reference links", () => {
  expect(answerDinoQuestion("What is the difference between feathers and quills?", activeTaxa))
    .toMatchObject({ heading: expect.stringMatching(/Feather/), summary: expect.stringMatching(/hollow base/), sources: expect.any(Array) });
  expect(answerDinoQuestion("What is the difference between a feather and a wing?", activeTaxa).kind).toBe("unsupported");
});

it("understands fossil site and age questions without losing modifiers", () => {
  expect(items("What’s the name of the Egyptian fossil site listed for Spinosaurus?")[0].places.map(site => site.country))
    .toEqual(["Egypt"]);
  expect(items("Where can I find fossil records for Iguanodon?")[0].slug).toBe("iguanodon-bernissartensis");
  expect(answerDinoQuestion("Where can I find hatchling fossil records for Iguanodon?", taxa).kind).toBe("unsupported");
  expect(answerDinoQuestion("Which fossils are older, the ones from Coelophysis or the ones from Triceratops?", taxa))
    .toMatchObject({ summary: expect.stringMatching(/Coelophysis has the earlier/) });
  expect(answerDinoQuestion("Which fossils are older, the ones from Coelophysis or the ones from Triceratops in Spain?", taxa).kind)
    .toBe("unsupported");
});

it("links a named mine from an explicit map context", () => {
  const question = "I'm adding a map pin for the Belgian Iguanodon fossils. What is the mine called?";
  const [iguana] = items(question);
  expect(iguana.places).toEqual([expect.objectContaining({ place: expect.stringMatching(/Sainte-Barbe/),
    sourceUrl: expect.stringContaining("id=219965") })]);
  expect(answerDinoQuestion(question.replace("Belgian", "Spanish"), taxa).kind).toBe("unsupported");
});

it("keeps counts, place aliases and choices tied to the original filters", () => {
  expect(items("How many dinosaurs in this atlas were discovered in France?")).toEqual(items("Which dinosaurs were found in France?"));
  expect(items("Are there dinosaur fossils around Morocco?")).toEqual(items("Which dinosaurs were found in Morocco?"));
  expect(items("Which raptors are from Mongolia or China?").map(d => d.slug).sort())
    .toEqual(["microraptor-gui", "velociraptor-mongoliensis"]);
  expect(answerDinoQuestion("Which raptors or herbivores are from Mongolia and China?", taxa).kind).toBe("unsupported");
  expect(items("Which dinosaurs had fossil discoveries in Spain or Belgium?")).toEqual(items("Which dinosaurs are from Spain or Belgium?"));
  expect(items("What did a Baryonyx typically eat?")[0].slug).toBe("baryonyx-walkeri");
});

it("keeps a named species and the requested place together", () => {
  const result = items("Which location in Morocco does the atlas give for the Spinosaurus fossils?");
  expect(result.map(row => row.places.map(site => site.country))).toEqual([["Morocco"]]);
  expect(answerDinoQuestion("Which deep water site in Morocco does the atlas give for Spinosaurus?", taxa).kind)
    .toBe("unsupported");
});

it("lists only the included sites without excluding animals with records elsewhere", () => {
  const found = items("Which dinosaurs were discovered outside France but in Germany?");
  expect(found.some(row => row.slug === "compsognathus-longipes")).toBe(true);
  expect(found.every(row => row.places.every(site => site.country === "Germany"))).toBe(true);
});

it("orders two ranges and preserves an ambiguous comparison", () => {
  const reply = answerDinoQuestion("Which came first, Baryonyx or Triceratops?", taxa);
  expect(reply).toMatchObject({ summary: expect.stringMatching(/Baryonyx has the earlier/) });
  expect(answerDinoQuestion("Did Baryonyx appear before Triceratops in Canada?", taxa).kind).toBe("unsupported");
});

it("checks the descriptive group before answering a diet question", () => {
  expect(answerDinoQuestion("What did sauropod Diplodocus usually eat?", taxa).kind).toBe("species");
  expect(answerDinoQuestion("What did tyrannosaur Diplodocus usually eat?", taxa).kind).toBe("unsupported");
});

function items(query: string) {
  const result = answerDinoQuestion(query, taxa);
  if (!("items" in result)) throw new Error(`No structured answer for ${query}`);
  return result.items;
}

describe("atlas questions through the menu", () => {
  it("keeps the diet and evidence through everyday changes in wording across the atlas", () => {
    expect(activeTaxa).toHaveLength(50);
    for (const taxon of activeTaxa) {
      const facts = getDinoFacts(taxon.slug)!;
      for (const query of [
        "What did " + facts.name + " normally eat?", "What were " + facts.name + " eating?",
        "What food would " + facts.name + " typically eat?", "What did " + facts.name + " usually feed on?",
      ]) {
        expect(answerDinoQuestion(query, activeTaxa), query).toMatchObject({
          kind: "species", summary: facts.dietAnswer, sources: facts.dietSources,
        });
      }
    }
  });

  it.each(["What did a newborn Baryonyx usually eat?", "What did a juvenile T. rex eat?",
    "Did Allosaurus usually eat eggs?", "Did Triceratops only eat plants?",
    "What was the mass of a single Triceratops egg?"])("preserves specific conditions in %s", query => {
    expect(answerDinoQuestion(query, activeTaxa).kind).toBe("unsupported");
  });

  it("answers only for the fossil sites and time intervals on record", () => {
    expect(answerDinoQuestion("Did Tyrannosaurus and Triceratops overlap in time?", activeTaxa))
      .toMatchObject({ summary: expect.stringContaining("possible overlap") });
    expect(answerDinoQuestion("Are there any fossil sites for Spinosaurus in Canada?", activeTaxa).kind).toBe("empty");
    expect(answerDinoQuestion("Were any ankylosaurs found in Canada?", activeTaxa))
      .toMatchObject({ items: [{ name: "Ankylosaurus" }, { name: "Borealopelta" }] });
  });

  it.each([
    ["Where did researchers find fossils of Triceratops?", "Fossils have been found"],
    ["Which sites have yielded Utahraptor remains?", "Fossils have been found"],
    ["What sort of food did Baryonyx eat?", "fish"],
    ["What group did Deinonychus belong to?", "raptor"],
  ])("understands natural phrasing for %s", (query, expected) => {
    expect(answerDinoQuestion(query, taxa)).toMatchObject({
      kind: "species", summary: expect.stringContaining(expected),
    });
  });

  it("uses both age records when it compares fossil intervals", () => {
    const answer = answerDinoQuestion("Did Stegosaurus and T. rex ever live at the same time?", taxa);
    expect(answer).toMatchObject({
      summary: expect.stringContaining("age ranges do not overlap"),
      sources: expect.arrayContaining([
        expect.objectContaining({ href: "/taxa/stegosaurus-stenops#time-place" }),
        expect.objectContaining({ href: "/taxa/tyrannosaurus-rex#time-place" }),
      ]),
    });
  });

  it("cites fossil occurrences that contradict a geographic exclusion", () => {
    const [iguanodon] = items("Was Iguanodon found in Belgium but never in Spain?");
    expect(iguanodon.places.map(place => place.country).sort()).toEqual(["Belgium", "Spain"]);
  });

  it("cites the fossil site for a named species and an explicitly requested country", () => {
    const [edmontosaurus] = items("Whereabouts in Canada have they found Edmontosaurus?");
    expect(edmontosaurus.places).toEqual([expect.objectContaining({
      country: "Canada", sourceUrl: expect.stringContaining("id=1622294"),
    })]);
  });

  it.each([
    ["Which dinos are from Africa?", ["Kentrosaurus", "Spinosaurus", "Suchomimus"]],
    ["Which dinos are from Africa and where exactly?", ["Kentrosaurus", "Spinosaurus", "Suchomimus"]],
    ["Which dinos lived in North Africa?", ["Spinosaurus"]],
    ["Dinosaurs from South Africa", []],
    ["African dinosaurs", ["Kentrosaurus", "Spinosaurus", "Suchomimus"]],
    ["which meat-eating dinos lived in Africa?", ["Spinosaurus", "Suchomimus"]],
    ["Which dinos ate plants in Africa?", ["Kentrosaurus"]],
    ["Which Jurassic dinosaurs lived in Africa?", ["Kentrosaurus"]],
    ["Which dinos are from Niger?", ["Suchomimus"]],
    ["Which dinosaurs lived in Morocco and Egypt?", ["Spinosaurus"]],
    ["Egypt or Tanzania", ["Kentrosaurus", "Spinosaurus"]],
    ["Which dinosaurs are from Nigeria?", []],
    ["Any dinosaurs from Antarctica?", []],
    ["Egypt and Tanzania", []],
    ["Which dinos lived in Germany during the Triassic?", ["Plateosaurus"]],
    ["raptors from Mongolia", ["Velociraptor"]],
    ["dinos from the Middle Jurassic in England", ["Megalosaurus"]],
    ["duck-billed dinosaurs from China", ["Shantungosaurus"]],
    ["Which dinosaurs lived in Africa during the Triassic?", []],
  ])("%s", (query, expected) => {
    expect(items(query as string).map(item => item.name)).toEqual(expected);
  });

  it("ties fossil localities to the individual species and country", () => {
    const africa = items("which dinos are from Africa?");
    expect(africa.flatMap(dino => dino.places.map(site => [dino.name, site.country, site.place]))).toEqual([
      ["Kentrosaurus", "Tanzania", "Tendaguru, Lindi Region"],
      ["Spinosaurus", "Egypt", "Gebel el Dist, Bahariya Oasis"],
      ["Spinosaurus", "Morocco", "Bou Laalou, Kem Kem region"],
      ["Suchomimus", "Niger", "Gadoufaoua, Ténéré Desert"],
    ]);
    expect(items("Morocco in North Africa")[0].places.map(p => p.country)).toEqual(["Morocco"]);
    expect(items("Morocco")[0].places.map(p => p.country)).toEqual(["Morocco"]);
    expect(items("Which dinos are from Africa?").map(d => d.name)).not.toContain("Allosaurus");
    expect(items("Which dinos are from Africa?").map(d => d.name)).not.toContain("Ceratosaurus");
    expect(answerDinoQuestion("Africa", taxa.filter(t => t.slug === "tyrannosaurus-rex")).kind).toBe("empty");
  });

  it("supplies a predation reference independently of catalog diet and a matching site for named localities", () => {
    expect(items("Which predators came from Niger?")).toMatchObject([{
      slug: "suchomimus-tenerensis",
      feedingEvidence: { label: "predator", href: "https://doi.org/10.1126/science.282.5392.1298" },
    }]);
    expect(items("Where in Canada have Parasaurolophus fossils been found?")[0].places).toMatchObject([{
      place: "Sand Creek, Alberta", country: "Canada",
    }]);
  });

  it.each([
    ["When did T. rex live?", "Late Cretaceous"], ["How long ago did Suchomimus live?", "110 million years ago"], ["Where was Spinosaurus found?", "Fossils"],
    ["What did Triceratops eat?", "plants"], ["What type of dinosaur was Suchomimus?", "long-snouted"],
    ["What did Gallimimus eat?", "probably"], ["When was Hatcher alive?", "Late Cretaceous"],
  ])("answers the requested fact for %s", (query, expected) => {
    const answer = answerDinoQuestion(query, taxa);
    expect(answer.kind).toBe("species");
    expect(answer).toHaveProperty("summary", expect.stringContaining(expected));
  });

  it.each(["fastest meat eater in Africa", "largest dinosaur in Egypt", "Which dinosaurs lived outside Africa?",
    "Which dinos are from Africa but not Morocco?", "Which dinosaur ate T. rex?", "Jurassic or herbivore",
    "Which dinos are from Africa or made of glass?", "T. rex skin color", "How long did T. rex live?"])("declines unsupported constraints in %s", query => {
    expect(answerDinoQuestion(query, taxa).kind).toBe("unsupported");
  });

  it("links all catalog classifications to the accepted species and labels genus guides", () => {
    const catalogOnly = taxa.filter(taxon => taxon.status === "index_only");
    expect(catalogOnly).toHaveLength(48);
    const speciesIds = new Set<string | null>();
    for (const taxon of catalogOnly) {
      const fact = getDinoFacts(taxon.slug)!;
      const classification = fact.groupSources.find(source => source.label === "Species classification")!;
      const url = new URL(classification.href);
      expect(url.pathname).toBe("/data1.2/taxa/list.json");
      expect(url.searchParams.get("rel")).toBe("all_parents");
      const id = url.searchParams.get("id");
      expect(id).toMatch(/^\d+$/);
      speciesIds.add(id);
      expect(fact.groupSources[0].label).toBe(`Museum guide to ${taxon.scientificName.split(" ")[0]}`);
      expect(fact.ageSources.length).toBeGreaterThan(0);
      expect(fact.dietSources.length).toBeGreaterThan(0);
    }
    expect(speciesIds.size).toBe(catalogOnly.length);
  });

  it.each(["Giganotosaurus", "Argentinosaurus"])("retains conflicting age evidence for %s", name => {
    for (const query of [`When did ${name} live?`, `Did ${name} live in the Late Cretaceous?`]) {
      const answer = answerDinoQuestion(query, taxa);
      expect(answer).toMatchObject({ kind: "species", summary: expect.stringMatching(/Early Cretaceous.*museum.*Late Cretaceous/i),
        sources: [expect.objectContaining({ label: "Fossil site record" }), expect.objectContaining({ label: "Museum age estimate" })] });
    }
    expect(items("Late Cretaceous dinosaurs from Argentina").map(item => item.name)).not.toContain(name);
    expect(items("Cretaceous dinosaurs from Argentina").map(item => item.name)).toContain(name);
    expect(answerDinoQuestion(`Was ${name} from the Triassic?`, taxa).kind).toBe("empty");
  });

  it("distinguishes dated sites from catalog occurrences in other epochs", () => {
    const fact = getDinoFacts("megalosaurus-bucklandii")!;
    expect(whenItLived(fact)).toMatch(/site dates to the Middle Jurassic.*catalog also includes reports from the Early Cretaceous/);
    expect(answerDinoQuestion("Did Megalosaurus live in the Cretaceous?", taxa)).toMatchObject({
      kind: "species", sources: expect.arrayContaining([expect.objectContaining({ label: "Species catalog" })]),
    });
    expect(items("Cretaceous dinosaurs from England").map(item => item.name)).not.toContain("Megalosaurus");
  });

  it("distinguishes observed meals, genus estimates, and conflicting diets", () => {
    expect(getDinoFacts("microraptor-gui")?.dietAnswer).toMatch(/bones of a bird inside/);
    expect(getDinoFacts("plateosaurus-trossingensis")).toMatchObject({ diet: "likely plant eater", dietAnswer: expect.stringContaining("its genus") });
    expect(getDinoFacts("apatosaurus-ajax")?.dietAnswer).toContain("wider group of relatives");
    expect(answerDinoQuestion("Did Pachycephalosaurus eat meat?", taxa)).toMatchObject({
      kind: "species", summary: expect.stringContaining("may also have eaten meat"),
    });
    expect(items("Which dinosaurs ate plants in Mongolia?").map(x => x.name)).toContain("Oviraptor");
    expect(items("Which dinosaurs were herbivores in Mongolia?").map(x => x.name)).not.toContain("Oviraptor");
    expect(answerDinoQuestion("Which dinosaurs ate only plants?", taxa).kind).toBe("unsupported");
  });

  it("backs the questions on every dinosaur page with a locality and interpretable facts", () => {
    expect(taxa).toHaveLength(50);
    for (const taxon of taxa) {
      const fact = getDinoFacts(taxon.slug)!;
      expect(fact.kind).toBeTruthy();
      expect(fact.period).toMatch(/Triassic|Jurassic|Cretaceous/);
      expect(fact.dietAnswer).toBeTruthy();
      expect(fact.places.length).toBeGreaterThan(0);
      for (const site of fact.places) {
        expect(site.country).toBeTruthy();
        expect(site.continent).toBeTruthy();
        expect(site.sourceUrl).toMatch(/^https:\/\/paleobiodb.org\/data1.2\/occs\/single.json\?id=\d+/);
      }
    }
  });
});
