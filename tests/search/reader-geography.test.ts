import { expect, it } from "vitest";
import { getDinoFacts } from "../../lib/content/dino-facts";
import { listTaxa } from "../../lib/content/repository";
import { answerDinoQuestion } from "../../lib/search/dino-answers";

const taxa = listTaxa();

it.each(["America", "the Americas"])("uses both continents for %s", place => {
  const result = answerDinoQuestion("Which dinosaurs are from " + place + "?", taxa);
  if (!("items" in result)) throw new Error("Expected fossil sites");
  const sites = taxa.flatMap(taxon => {
    const matches = getDinoFacts(taxon.slug)!.places.filter(site => site.continent.endsWith("America"));
    return matches.length ? [[taxon.slug, matches.map(site => site.sourceUrl).sort()]] : [];
  });
  expect(result.heading).toBe("Fossil finds in the Americas");
  expect(result.groupBy).toBe("continent");
  expect(Object.fromEntries(result.items.map(item => [item.slug, item.places.map(p => p.sourceUrl).sort()])))
    .toEqual(Object.fromEntries(sites));
});

it("recognizes the full country alias before America", () => {
  const us = answerDinoQuestion("Which dinosaurs are from the US?", taxa);
  expect(answerDinoQuestion("Which dinosaurs are from the United States of America?", taxa)).toEqual(us);
  expect(us).toMatchObject({ kind: "list" });
  if ("items" in us) expect(us.items.every(i => i.places.every(p => p.country === "United States"))).toBe(true);
});

it("distinguishes unknown words, recognized zeros and unambiguous spelling corrections", () => {
  expect(answerDinoQuestion("Which dinosaurs are from Nigeria?", taxa)).toMatchObject({
    kind: "empty", summary: "DinoWiki has no fossil sites listed for Nigeria.",
  });
  expect(answerDinoQuestion("Which dinos came from Zorpland?", taxa)).toMatchObject({
    kind: "unresolved", summary: expect.stringContaining("zorpland"),
  });
  const corrected = answerDinoQuestion("Which dinosaurs are from Afrcia?", taxa);
  expect(corrected).toMatchObject({ kind: "list", summary: expect.stringContaining("Africa") });
  if ("items" in corrected) expect(corrected.items).toEqual(
    expect.arrayContaining([expect.objectContaining({ slug: "spinosaurus-aegyptiacus" })]),
  );
  expect(answerDinoQuestion("Which dinosaurs are from Nigera?", taxa)).toMatchObject({
    kind: "unresolved",
  });
});
