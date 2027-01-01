import { describe, expect, it } from "vitest";
import taxonIndex from "../../data/taxa/index.json";
import trexRecord from "../../data/taxa/records/tyrannosaurus-rex.json";
import references from "../../data/references/references.json";
import {
  assetManifestSchema,
  evidenceClaimSchema,
  referenceRecordSchema,
  searchTaxonSchema,
  taxonRecordSchema,
} from "../../lib/content/schemas";
import { makeAssetFile, makeValidTaxonRecord } from "../fixtures/taxa";

describe("curated models", () => {
  const assets = makeValidTaxonRecord().assets;
  const life = {
    ...makeAssetFile(), kind: "Life illustration", coverage: "whole-body",
    description: "Full body", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    downloadUrl: "https://example.org/body.glb",
  };
  const skeleton = { ...life, id: "skeleton", kind: "Skeletal reconstruction" };
  const accepts = (models: unknown[]) => assetManifestSchema.safeParse({ ...assets, models }).success;

  it("allows a complete skeleton only after the living animal", () => {
    expect(accepts([])).toBe(true);
    expect(accepts([life])).toBe(true);
    expect(accepts([life, skeleton])).toBe(true);
    expect(accepts([skeleton])).toBe(false);
    expect(accepts([skeleton, life])).toBe(false);
    expect(accepts([life, life])).toBe(false);
  });

  it("excludes fossil fragments and casts even when a skin model is available", () => {
    expect(accepts([{ ...life, coverage: "partial" }])).toBe(false);
    expect(accepts([life, { ...skeleton, coverage: "partial" }])).toBe(false);
    for (const kind of ["Fossil scan", "Fossil cast", "Mounted skeleton"]) {
      expect(accepts([life, { ...skeleton, kind }]), kind).toBe(false);
    }
  });
});

describe("evidenceClaimSchema", () => {
  it("rejects an unclassified reconstruction claim", () => {
    expect(() =>
      evidenceClaimSchema.parse({
        id: "trex-lips",
        topic: "Oral tissues",
        claim: "The teeth were likely covered when the mouth was closed.",
        confidence: "medium",
        referenceIds: ["cullen-2023-theropod-lips"],
        reviewedAt: "2026-08-11",
      }),
    ).toThrow();
  });
});

describe("taxonRecordSchema", () => {
  it("rejects a published reconstruction not reviewed against its brief", () => {
    const record = makeValidTaxonRecord();
    record.assets.reviewedAgainstBrief = false;

    expect(() => taxonRecordSchema.parse(record)).toThrow(/reviewed/i);
  });

  it("rejects a research-only record that assigns its illustration to a reviewed exterior", () => {
    const record = makeValidTaxonRecord();
    record.status = "research_available";
    record.assets.illustrativeLife = makeAssetFile({ id: "life-illustration" });
    record.assets.exterior = { ...record.assets.illustrativeLife, briefVersion: "1.0.0" };

    expect(() => taxonRecordSchema.parse(record)).toThrow(/reviewed exterior/i);
  });

  it("rejects a skeleton that is not aligned to the exterior", () => {
    const record = makeValidTaxonRecord();
    record.assets.skeleton = makeAssetFile({
      id: "trex-skeleton-v1",
      url: "/specimens/tyrannosaurus-rex/skeleton.glb",
      sha256: "b".repeat(64),
      alignedToExterior: false,
    });

    expect(() => taxonRecordSchema.parse(record)).toThrow(/aligned/i);
  });

  it("accepts the committed research-only flagship record", () => {
    const parsed = taxonRecordSchema.parse(trexRecord);

    expect(parsed.status).toBe("research_available");
    expect(parsed.assets.exterior).toBeNull();
    expect(parsed.claims.length).toBeGreaterThanOrEqual(4);
  });
});

it("accepts every committed search entry and reference", () => {
  expect(taxonIndex.map((taxon) => searchTaxonSchema.parse(taxon))).toHaveLength(50);
  expect(references.map((reference) => referenceRecordSchema.parse(reference))).toEqual(references);
  expect(references.length).toBeGreaterThanOrEqual(6);
});
