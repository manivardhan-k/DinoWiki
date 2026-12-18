import { describe, expect, it } from "vitest";
import descriptions from "../../services/ml/sources/pbdb-descriptions.json";
import { listTaxa } from "../../lib/content/repository";
import { parseDiscovery, serviceOrigin } from "../../lib/discovery/client";
import { searchTaxa } from "../../lib/search/search";
import { askResponse, insufficientResponse, searchResponse, skinEvidence } from "../fixtures/discovery";

describe("discovery and the atlas name index", () => {
  it("preserves every scientific name, common name and the full baseline results for all ten aliases", () => {
    const taxa = listTaxa();
    const aliases = taxa.flatMap((taxon) => taxon.aliases.map((query) => ({ query, slug: taxon.slug })));
    expect(aliases).toHaveLength(10);
    for (const { query, slug } of aliases) {
      expect(searchTaxa(query, taxa, 8).map((item) => item.slug)).toEqual([slug]);
    }
    for (const taxon of taxa) {
      expect(searchTaxa(taxon.scientificName, taxa, 8)[0]?.slug).toBe(taxon.slug);
      if (taxon.commonName) expect(searchTaxa(taxon.commonName, taxa, 8)[0]?.slug).toBe(taxon.slug);
    }
  });

  it("accepts a verified claim, its limitations, and an insufficient-evidence response", () => {
    expect(parseDiscovery("search", searchResponse)).toMatchObject({ kind: "search", mode: "keyword", evidence: [skinEvidence] });
    expect(parseDiscovery("ask", askResponse)).toMatchObject({ kind: "extractive", evidence: [skinEvidence] });
    expect(parseDiscovery("ask", insufficientResponse)).toMatchObject({ kind: "insufficient", evidence: [skinEvidence] });
  });

  it.each(["evidence_id", "quote", "text"])("rejects invented answer segment %s", (key) => {
    const segment = { ...askResponse.segments[0], [key]: "invented" };
    expect(() => parseDiscovery("ask", { ...askResponse, segments: [segment] })).toThrow();
  });

  it("requires an extractive answer even when generated prose cites a genuine quote", () => {
    const segment = { ...askResponse.segments[0], text: "This sentence comes only from the candidate." };
    for (const generation_used of [true, false]) {
      expect(() => parseDiscovery("ask", { ...askResponse, answer_mode: "synthesis", generation_used,
        segments: [segment] })).toThrow();
    }
    expect(() => parseDiscovery("ask", { ...askResponse, generation_used: true })).toThrow();
  });

  it("rejects contradictory evidence and abstention fields", () => {
    expect(() => parseDiscovery("ask", { ...askResponse, closest_evidence: [skinEvidence] })).toThrow();
    expect(() => parseDiscovery("ask", { ...insufficientResponse, evidence: [skinEvidence] })).toThrow();
  });

  it("checks supplementary text, source links and license against the freeze and excludes it from Ask", () => {
    const row = descriptions.records[0];
    const taxon = listTaxa().find((entry) => entry.slug === row.taxon_slug)!;
    const source = row.provenance;
    const record = { id: `description:${taxon.slug}:${source.source_id}`, record_type: "description", taxon_slug: taxon.slug,
      taxon_name: taxon.scientificName, title: "Species description", text: row.text, href: `/taxa/${taxon.slug}`,
      review_layer: "supplementary", record_version: source.content_hash, locator: source.source_id, publication_status: taxon.status,
      evidence_class: null, confidence: null, reviewed_at: null, competing_interpretation: null, references: [], provenance: source };
    const reply = { ...searchResponse, results: [record], taxa: [{ taxon_slug: taxon.slug, href: record.href, support_ids: [record.id] }] };
    expect(parseDiscovery("search", reply)).toMatchObject({ kind: "search", evidence: [record] });
    for (const change of [{ text: "Invented" }, { provenance: { ...source, source_url: "https://example.org/" } },
      { provenance: { ...source, license: "Unknown" } }, { provenance: null }, { confidence: "high" }]) {
      expect(() => parseDiscovery("search", { ...reply, results: [{ ...record, ...change }] })).toThrow();
    }
    expect(() => parseDiscovery("ask", { ...insufficientResponse, closest_evidence: [record] })).toThrow();
  });

  it.each([
    { href: "https://untrusted.example/claim" }, { href: "/taxa/tyrannosaurus-rex#claim-unknown" },
    { id: "invented" }, { text: "modified" }, { evidence_class: "disputed" }, { competing_interpretation: null },
    { references: [{ ...skinEvidence.references[0], url: "javascript:void(0)" }] },
  ])("rejects unresolved or modified dossier evidence %j", (modification) => {
    expect(() => parseDiscovery("search", { ...searchResponse, results: [{ ...skinEvidence, ...modification }] })).toThrow();
  });

  it.each(["https://example.com", "http://user@localhost:8000", "http://127.0.0.1:8765/redirect", "ftp://localhost"])(
    "rejects nonlocal or ambiguous service configuration %s", (url) => expect(() => serviceOrigin(url)).toThrow(),
  );
});
