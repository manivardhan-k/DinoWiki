import { describe, expect, it } from "vitest";
import {
  getReferences,
  getTaxon,
  listTaxa,
  validateContent,
  validateContentSnapshot,
} from "../../lib/content/repository";
import { makeValidTaxonRecord } from "../fixtures/taxa";

describe("taxon repository", () => {
  it("returns the complete committed search index", () => {
    expect(listTaxa()).toHaveLength(50);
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
