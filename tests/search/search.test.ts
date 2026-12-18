import { describe, expect, it } from "vitest";
import type { SearchTaxon } from "../../lib/content/schemas";
import { searchTaxa } from "../../lib/search/search";
import { fixtureTaxa } from "../fixtures/taxa";

describe("taxon search", () => {
  it("ranks an exact scientific name above aliases and prefixes", () => {
    const aliasCollision: SearchTaxon = {
      slug: "nanotyrannus-lancensis",
      scientificName: "Nanotyrannus lancensis",
      commonName: "Nanotyrannus",
      aliases: ["Tyrannosaurus rex"],
      status: "reconstruction_available",
      taxonomicStatus: "uncertain",
      acceptedSlug: null,
    };

    const results = searchTaxa("Tyrannosaurus rex", [aliasCollision, ...fixtureTaxa]);

    expect(results[0]).toMatchObject({
      slug: "tyrannosaurus-rex",
      matchedOn: "scientificName",
    });
    expect(results[0].score).toBeGreaterThan(results[1].score);
  });

  it("finds common misspellings without presenting them as accepted names", () => {
    const results = searchTaxa("velocirapter", fixtureTaxa);

    expect(results[0].scientificName).toBe("Velociraptor mongoliensis");
    expect(results[0].matchedOn).toBe("alias");
  });

  it("normalizes Unicode, punctuation, whitespace, case, and diacritics", () => {
    const results = searchTaxa("  T—RÉX  ", fixtureTaxa);

    expect(results[0]).toMatchObject({
      slug: "tyrannosaurus-rex",
      matchedOn: "commonName",
    });
  });

  it("matches abbreviated word prefixes", () => {
    const results = searchTaxa("velo mong", fixtureTaxa);

    expect(results[0].slug).toBe("velociraptor-mongoliensis");
  });

  it("suggests a unique genus for an omitted or transposed letter", () => {
    for (const query of ["Velocraptor", "Veloicraptor"]) {
      expect(searchTaxa(query, fixtureTaxa)).toMatchObject([{ slug: "velociraptor-mongoliensis", spellingSuggestion: true }]);
    }
    expect(searchTaxa("Veloicraptor", [...fixtureTaxa, { ...fixtureTaxa[0], scientificName: "Velociraptor example" }])).toEqual([]);
    expect(searchTaxa("unknown", fixtureTaxa)).toEqual([]);
  });

  it("retains index-only results and their status", () => {
    const results = searchTaxa("Apatosaurus", fixtureTaxa);

    expect(results[0].status).toBe("index_only");
  });

  it("breaks equal scores by availability and then scientific name", () => {
    const candidates: SearchTaxon[] = [
      {
        ...fixtureTaxa[2],
        slug: "beta-dinosaur",
        scientificName: "Beta dinosaur",
        aliases: ["runner"],
        status: "index_only",
      },
      {
        ...fixtureTaxa[2],
        slug: "zeta-dinosaur",
        scientificName: "Zeta dinosaur",
        aliases: ["runner"],
        status: "research_available",
      },
      {
        ...fixtureTaxa[2],
        slug: "alpha-dinosaur",
        scientificName: "Alpha dinosaur",
        aliases: ["runner"],
        status: "research_available",
      },
    ];

    expect(searchTaxa("runner", candidates).map((result) => result.slug)).toEqual([
      "alpha-dinosaur",
      "zeta-dinosaur",
      "beta-dinosaur",
    ]);
  });

  it("returns no results for a blank query and respects a finite limit", () => {
    expect(searchTaxa(" \n\t ", fixtureTaxa)).toEqual([]);
    expect(searchTaxa("a", fixtureTaxa, 2)).toHaveLength(2);
    expect(searchTaxa("a", fixtureTaxa, 0)).toEqual([]);
  });
});
