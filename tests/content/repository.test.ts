import { getModelViews } from "../../lib/specimen/model-views";
import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  getReferences,
  getTaxon,
  listTaxa,
  validateContent,
  validateContentSnapshot,
} from "../../lib/content/repository";
import type { PublicationBinding } from "../../lib/content/publication";
import type { ReferenceRecord } from "../../lib/content/schemas";
import { deriveViewerCapabilities } from "../../lib/specimen/capabilities";
import { makeAssetFile, makeValidTaxonRecord, reconstructionApprovalFixture } from "../fixtures/taxa";

describe("taxon repository", () => {
  it("rejects private Figshare links in atlas data, code and docs", () => {
    const files = globSync(["data/**/*.json", "{app,components,lib}/**/*.{ts,tsx}", "*.md", "docs/**/*.md"]);
    const privateLink = /\bfigshare\.com\/(?:s\/|[^\s"']*[?&]private_link=)/i;
    const exposed = files.filter((file) => privateLink.test(readFileSync(file, "utf8")));
    expect(exposed).toEqual([]);
  });

  it("keeps dossiers independent of curated models and verifies credits", () => {
    const active = listTaxa();
    expect(active).toHaveLength(50);
    expect(active.some(entry => !entry.hasModel)).toBe(true);
    expect(active.some(entry => entry.hasModel)).toBe(true);
    for (const entry of active) {
      const views = getModelViews(getTaxon(entry.slug)!.assets);
      expect(entry.hasModel, entry.slug).toBe(views.length > 0);
      if (!views.length) continue;
      expect(views[0]?.kind, entry.slug).toBe("Life illustration");
      expect(views.slice(1).every(v => v.kind === "Skeletal reconstruction" || v.kind === "Skeleton illustration")).toBe(true);
      expect(getTaxon(entry.slug)!.assets.models?.every(v => v.coverage === "whole-body")).toBe(true);
      for (const view of views) {
        if (view.license === "CC0 1.0") continue;
        expect(view.license).toBe("CC BY 4.0");
        expect(view.attribution).toBeTruthy();
        expect(view.modificationSummary).toBeTruthy();
        expect(view.licenseUrl).toBe("https://creativecommons.org/licenses/by/4.0/");
      }
    }
    expect(listTaxa({ includeArchived: true })).toContainEqual(expect.objectContaining({ slug: "megalosaurus-bucklandii" }));
    expect(active).not.toContainEqual(expect.objectContaining({ slug: "megalosaurus-bucklandii" }));
    expect(getTaxon("megalosaurus-bucklandii")?.referenceIds.length).toBeGreaterThan(0);
  });

  it("publishes a sourced dossier for every indexed species", () => {
    for (const taxon of listTaxa()) {
      const record = getTaxon(taxon.slug);
      expect(record, taxon.slug).toMatchObject({
        scientificName: taxon.scientificName,
        status: taxon.status,
      });
      expect(record!.claims.length, taxon.slug).toBeGreaterThanOrEqual(3);
      expect(getReferences(record!.referenceIds).some((reference) => reference.type === "paper" || reference.type === "museum"), taxon.slug).toBe(true);
    }
  });

  it("resolves every taxon reference without reordering ids", () => {
    const record = getTaxon("tyrannosaurus-rex");
    expect(record).not.toBeNull();

    const references = getReferences(record!.referenceIds);
    expect(references.map((reference) => reference.id)).toEqual(record!.referenceIds);
  });

  it("returns null rather than inventing an unknown record", () => {
    expect(getTaxon("not-a-real-taxon")).toBeNull();
  });

  it("finds no integrity issues in committed content", () => {
    expect(validateContent()).toEqual([]);
  });
});

describe("publication binding", () => {
  const reference: ReferenceRecord = {
    id: "smithsonian-nations-trex",
    type: "museum",
    title: "Fixture reference",
    authors: ["Fixture author"],
    year: 2026,
    url: "https://example.org/reference",
  };

  function snapshot(record = makeValidTaxonRecord()) {
    return { taxa: [record], records: [record], references: [reference] };
  }

  it("accepts an exterior with one exact approval", () => {
    const content = snapshot();

    expect(validateContentSnapshot(content, [reconstructionApprovalFixture])).toEqual([]);
    expect(deriveViewerCapabilities(content.records[0], reconstructionApprovalFixture).hasReviewedExterior).toBe(true);
  });

  it("rejects research status without a dossier even when there is no publication", () => {
    const record = makeValidTaxonRecord();
    record.status = "research_available";
    expect(validateContentSnapshot({ taxa: [record], records: [], references: [] }))
      .toContainEqual(expect.objectContaining({ code: "missing_dossier" }));
  });

  it("reports a publication approval without its dossier", () => {
    const content = snapshot();

    expect(validateContentSnapshot(
      { ...content, records: [], references: [] },
      [reconstructionApprovalFixture],
    )).toContainEqual(expect.objectContaining({ code: "missing_dossier" }));
  });

  it("rejects an illustration assigned as an unapproved exterior", () => {
    const record = makeValidTaxonRecord();
    const illustration = makeAssetFile({
      id: "life-illustration",
      url: "/specimens/tyrannosaurus-rex/illustration.glb",
    });
    record.assets.exterior = { ...illustration, briefVersion: "1.0.0" };

    expect(validateContentSnapshot(snapshot(record))).toContainEqual(
      expect.objectContaining({ code: "publication_mismatch" }),
    );
    expect(deriveViewerCapabilities(record).hasReviewedExterior).toBe(false);
  });

  it.each([
    { field: "url", url: reconstructionApprovalFixture.webPath, sha256: "b".repeat(64) },
    { field: "sha256", url: "/specimens/tyrannosaurus-rex/illustration.glb", sha256: reconstructionApprovalFixture.sha256 },
  ])("rejects an approved exterior when an illustration reuses its $field", ({ url, sha256 }) => {
    const record = makeValidTaxonRecord();
    record.assets.illustrativeLife = makeAssetFile({ id: "life-illustration", url, sha256 });

    expect(validateContentSnapshot(snapshot(record), [reconstructionApprovalFixture])).toContainEqual(
      expect.objectContaining({ code: "publication_mismatch" }),
    );
    expect(deriveViewerCapabilities(record, reconstructionApprovalFixture).hasReviewedExterior).toBe(false);
  });

  it.each<[keyof PublicationBinding, string]>([
    ["webPath", "/specimens/tyrannosaurus-rex/other.glb"],
    ["sha256", "b".repeat(64)],
    ["dossierVersion", "2.0.0"],
    ["briefVersion", "2.0.0"],
    ["candidateId", "other-candidate"],
    ["speciesSlug", "other-species"],
  ])("rejects a mismatched %s in both content and viewer validation", (field, value) => {
    const approval = { ...reconstructionApprovalFixture, [field]: value };
    const content = snapshot();

    expect(validateContentSnapshot(content, [approval])).toContainEqual(
      expect.objectContaining({ code: "publication_mismatch" }),
    );
    expect(deriveViewerCapabilities(content.records[0], approval).hasReviewedExterior).toBe(false);
  });
});

it("reports duplicate slugs and unresolved references in a supplied snapshot", () => {
  const record = makeValidTaxonRecord();
  record.status = "research_available";
  record.assets.exterior = null;
  record.assets.reviewedAgainstBrief = false;
  record.referenceIds = ["missing-reference"];
  record.claims[0].referenceIds = ["missing-reference"];

  const issues = validateContentSnapshot({
    taxa: [record, { ...record }],
    records: [record],
    references: [],
  });

  expect(issues.map((issue) => issue.code)).toEqual(
    expect.arrayContaining(["duplicate_slug", "missing_reference"]),
  );
});
