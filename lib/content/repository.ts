import rawReferences from "../../data/references/references.json";
import rawTaxa from "../../data/taxa/index.json";
import rawTyrannosaurusRex from "../../data/taxa/records/tyrannosaurus-rex.json";
import {
  referenceRecordSchema,
  searchTaxonSchema,
  taxonRecordSchema,
  type ReferenceRecord,
  type SearchTaxon,
  type TaxonRecord,
} from "./schemas";
import { z } from "zod";

export interface ValidationIssue {
  path: string;
  code: string;
  message: string;
}

export interface ContentSnapshot {
  taxa: SearchTaxon[];
  records: TaxonRecord[];
  references: ReferenceRecord[];
}

const committedTaxa = z.array(searchTaxonSchema).parse(rawTaxa);
const committedReferences = z.array(referenceRecordSchema).parse(rawReferences);
const committedRecords = [taxonRecordSchema.parse(rawTyrannosaurusRex)];

const recordsBySlug = new Map(committedRecords.map((record) => [record.slug, record]));
const referencesById = new Map(
  committedReferences.map((reference) => [reference.id, reference]),
);

export function listTaxa(): SearchTaxon[] {
  return [...committedTaxa];
}

export function getTaxon(slug: string): TaxonRecord | null {
  return recordsBySlug.get(slug) ?? null;
}

export function getReferences(ids: string[]): ReferenceRecord[] {
  return ids.map((id) => {
    const reference = referencesById.get(id);
    if (!reference) {
      throw new Error(`Unknown reference id: ${id}`);
    }
    return reference;
  });
}

function findDuplicates(values: string[]): Set<string> {
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  for (const value of values) {
    if (seen.has(value)) duplicates.add(value);
    seen.add(value);
  }

  return duplicates;
}

export function validateContentSnapshot(snapshot: ContentSnapshot): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const taxonSlugs = new Set(snapshot.taxa.map((taxon) => taxon.slug));
  const references = new Set(snapshot.references.map((reference) => reference.id));
  const usedReferenceIds = new Set<string>();

  for (const slug of findDuplicates(snapshot.taxa.map((taxon) => taxon.slug))) {
    issues.push({
      path: `taxa.${slug}`,
      code: "duplicate_slug",
      message: `Taxon slug ${slug} occurs more than once`,
    });
  }

  for (const scientificName of findDuplicates(
    snapshot.taxa.map((taxon) => taxon.scientificName.toLocaleLowerCase()),
  )) {
    issues.push({
      path: `taxa.${scientificName}`,
      code: "duplicate_scientific_name",
      message: `Scientific name ${scientificName} occurs more than once`,
    });
  }

  for (const id of findDuplicates(snapshot.references.map((reference) => reference.id))) {
    issues.push({
      path: `references.${id}`,
      code: "duplicate_reference_id",
      message: `Reference id ${id} occurs more than once`,
    });
  }

  for (const taxon of snapshot.taxa) {
    if (
      taxon.taxonomicStatus === "synonym" &&
      (!taxon.acceptedSlug || !taxonSlugs.has(taxon.acceptedSlug))
    ) {
      issues.push({
        path: `taxa.${taxon.slug}.acceptedSlug`,
        code: "missing_accepted_taxon",
        message: `${taxon.slug} must resolve to a taxon in the index`,
      });
    }
  }

  for (const slug of findDuplicates(snapshot.records.map((record) => record.slug))) {
    issues.push({
      path: `records.${slug}`,
      code: "duplicate_record_slug",
      message: `Taxon record ${slug} occurs more than once`,
    });
  }

  for (const record of snapshot.records) {
    const indexedTaxon = snapshot.taxa.find((taxon) => taxon.slug === record.slug);
    if (!indexedTaxon) {
      issues.push({
        path: `records.${record.slug}`,
        code: "record_missing_from_index",
        message: `${record.slug} has a record but is absent from the search index`,
      });
    } else if (indexedTaxon.status !== record.status) {
      issues.push({
        path: `records.${record.slug}.status`,
        code: "status_mismatch",
        message: `Record status ${record.status} does not match index status ${indexedTaxon.status}`,
      });
    }

    const claimIds = new Set(record.claims.map((claim) => claim.id));
    for (const id of findDuplicates(record.claims.map((claim) => claim.id))) {
      issues.push({
        path: `records.${record.slug}.claims.${id}`,
        code: "duplicate_claim_id",
        message: `Claim id ${id} occurs more than once`,
      });
    }

    const recordReferences = [
      ...record.referenceIds.map((id) => ({ id, path: "referenceIds" })),
      ...record.claims.flatMap((claim) =>
        claim.referenceIds.map((id) => ({ id, path: `claims.${claim.id}.referenceIds` })),
      ),
    ];

    for (const { id, path } of recordReferences) {
      usedReferenceIds.add(id);
      if (!references.has(id)) {
        issues.push({
          path: `records.${record.slug}.${path}`,
          code: "missing_reference",
          message: `Reference ${id} does not exist`,
        });
      }
    }

    for (const variant of record.assets.colorVariants) {
      for (const claimId of variant.evidenceClaimIds) {
        if (!claimIds.has(claimId)) {
          issues.push({
            path: `records.${record.slug}.assets.colorVariants.${variant.id}`,
            code: "missing_claim",
            message: `Color variant ${variant.id} refers to unknown claim ${claimId}`,
          });
        }
      }
    }

    for (const hotspot of record.assets.hotspots) {
      if (!claimIds.has(hotspot.claimId)) {
        issues.push({
          path: `records.${record.slug}.assets.hotspots.${hotspot.id}`,
          code: "missing_claim",
          message: `Hotspot ${hotspot.id} refers to unknown claim ${hotspot.claimId}`,
        });
      }
    }
  }

  for (const reference of snapshot.references) {
    if (!usedReferenceIds.has(reference.id)) {
      issues.push({
        path: `references.${reference.id}`,
        code: "orphan_reference",
        message: `Reference ${reference.id} is not used by any record`,
      });
    }
  }

  return issues;
}

export function validateContent(): ValidationIssue[] {
  return validateContentSnapshot({
    taxa: committedTaxa,
    records: committedRecords,
    references: committedReferences,
  });
}

const committedIssues = validateContent();
if (committedIssues.length > 0) {
  throw new Error(
    `Committed content failed integrity validation:\n${committedIssues
      .map((issue) => `${issue.path}: ${issue.message}`)
      .join("\n")}`,
  );
}
