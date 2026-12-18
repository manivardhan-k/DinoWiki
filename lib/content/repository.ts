import { matchesPublication, type PublicationBinding } from "./publication";
import rawReferences from "../../data/references/references.json";
import rawTaxa from "../../data/taxa/index.json";
import webModels from "../../data/taxa/assets/web-models.json";
import lifeIllustrations from "../../data/taxa/assets/life-illustrations.json";
import mintModels from "../../data/taxa/assets/mint-models.json";
import { getModelViews } from "../specimen/model-views";
import catalog from "../../data/taxa/research-dossiers.json";
import rawTriceratopsHorridus from "../../data/taxa/records/triceratops-horridus.json";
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

const modelsBySlug = new Map(Object.entries(webModels));
const illustrationsBySlug = new Map(Object.entries(lifeIllustrations));
const mintModelsBySlug = new Map(Object.entries(mintModels));
const replacements = Object.entries(catalog.replaces);
const archivedSlugs = new Set<string>(replacements.map(([, slug]) => slug));
const originalSlugs = new Set<string>(rawTaxa.map(({ slug }) => slug));
const catalogRecords = z.array(taxonRecordSchema).parse(catalog.records.map((record) => ({
  ...record,
  assets: { ...record.assets, webModel: modelsBySlug.get(record.slug), illustrativeLife: illustrationsBySlug.get(record.slug) },
})));
const catalogBySlug = new Map(catalogRecords.map((record) => [record.slug, record]));
const newTaxa = replacements.map(([incoming, outgoing]) => {
  const record = catalogBySlug.get(incoming);
  if (!record || originalSlugs.has(incoming) || !originalSlugs.has(outgoing)) {
    throw new Error(`Invalid atlas replacement: ${outgoing} → ${incoming}`);
  }
  return { ...record, status: "index_only" };
});
if (replacements.length !== archivedSlugs.size) throw new Error("Each atlas replacement must fill a distinct slot");
for (const slug of [...modelsBySlug.keys(), ...illustrationsBySlug.keys()]) {
  if (!catalogBySlug.has(slug)) throw new Error(`Web model has no matching species record: ${slug}`);
}
const committedTaxa = z.array(searchTaxonSchema).parse([...rawTaxa, ...newTaxa]).map((taxon) => {
  const dossier = catalogBySlug.get(taxon.slug);
  if (!dossier) return taxon;
  if (taxon.status !== "index_only" || taxon.scientificName !== dossier.scientificName || dossier.status === "index_only") {
    throw new Error(`Catalog dossier does not match the indexed species: ${taxon.slug}`);
  }
  return { ...taxon, status: dossier.status };
});
const committedReferences = z.array(referenceRecordSchema).parse([...rawReferences, ...catalog.references]);
const committedRecords = z.array(taxonRecordSchema).parse([
  rawTyrannosaurusRex,
  rawTriceratopsHorridus,
  ...catalogRecords,
].map((record) => ({
  ...record,
  assets: { ...record.assets, mintModels: mintModelsBySlug.get(record.slug) },
})));

const recordsBySlug = new Map(committedRecords.map((record) => [record.slug, record]));
for (const slug of mintModelsBySlug.keys()) {
  if (!recordsBySlug.has(slug)) throw new Error(`Mint model has no matching species record: ${slug}`);
}
const searchIndex = committedTaxa.map((entry) => {
  const record = recordsBySlug.get(entry.slug);
  const hasModel = Boolean(record && (getModelViews(record.assets).length || record.assets.exterior));
  return { ...entry, hasModel };
});
const referencesById = new Map(
  committedReferences.map((reference) => [reference.id, reference]),
);

export function listTaxa({ includeArchived = false } = {}): SearchTaxon[] {
  return includeArchived ? [...searchIndex] : searchIndex.filter(({ slug }) => !archivedSlugs.has(slug));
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

function validateStructure(snapshot: ContentSnapshot): ValidationIssue[] {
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
    if (taxon.status !== "index_only" && !snapshot.records.some((record) => record.slug === taxon.slug)) {
      issues.push({ code: "missing_dossier", path: `taxa.${taxon.slug}`, message: "Research and reconstruction status require a dossier" });
    }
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

export function validateContentSnapshot(snapshot: ContentSnapshot, approvals: PublicationBinding[] = []) {
  const issues = validateStructure(snapshot);
  for (const record of snapshot.records) {
    const matches = approvals.filter((approval) => approval.speciesSlug === record.slug);
    if (record.status === "reconstruction_available") {
      if (matches.length !== 1 || !matchesPublication(record, matches[0])) {
        issues.push({ code: "publication_mismatch", path: `records.${record.slug}`, message: "Exterior requires one exact reviewed publication" });
      }
    } else if (record.assets.exterior || record.assets.reviewedAgainstBrief || matches.length) {
      issues.push({ code: "unexpected_exterior", path: `records.${record.slug}`, message: "Unpublished record has an exterior or approval" });
    }
  }
  for (const approval of approvals) {
    if (!snapshot.records.some((record) => record.slug === approval.speciesSlug)) {
      issues.push({ code: "missing_dossier", path: approval.speciesSlug, message: "Publication has no dossier" });
    }
  }
  return issues;
}

const committedSnapshot = { taxa: committedTaxa, records: committedRecords, references: committedReferences };

export function validateContent(approvals: PublicationBinding[] = []) {
  return validateContentSnapshot(committedSnapshot, approvals);
}

// This module is shared with the client. The server validates the publication packets.
const committedIssues = validateStructure(committedSnapshot);
if (committedIssues.length > 0) {
  throw new Error(
    `Committed content failed integrity validation:\n${committedIssues
      .map((issue) => `${issue.path}: ${issue.message}`)
      .join("\n")}`,
  );
}
