import { createHash, webcrypto } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Evidence } from "../../lib/discovery/client";
import { parseDiscovery, parsePaperSearch } from "../../lib/discovery/client";
import freeze from "../../services/ml/sources/paper-passages.json";

vi.mock("../../services/ml/sources/paper-passages.json", async (importOriginal) => {
  const original = await importOriginal<{ default: typeof freeze }>();
  const first = original.default.passages[0];
  return { default: { ...original.default, passages: [{ ...first, char_end: 17,
    content_hash: createHash("sha256").update("Synthetic excerpt").digest("hex") }] } };
});

const entry = freeze.passages[0];
const paper = freeze.articles[entry.pmcid as keyof typeof freeze.articles];
const item: Evidence = {
  id: entry.id, record_type: "passage", text: "Synthetic excerpt", title: entry.title,
  taxon_slug: entry.taxon_slug, taxon_name: "Tyrannosaurus rex", href: `/taxa/${entry.taxon_slug}`,
  record_version: paper.sha256, locator: `${entry.section}/p[${entry.paragraph}]@${entry.char_start}:${entry.char_end}`,
  review_layer: "supplementary", publication_status: "research_available", reviewed_at: null,
  evidence_class: null, confidence: null, competing_interpretation: null,
  references: [{ id: paper.reference_id, title: paper.title, url: `https://doi.org/${paper.doi}` }],
  passage_location: { section: entry.section, paragraph: entry.paragraph, char_start: entry.char_start, char_end: entry.char_end },
  provenance: { source_id: paper.reference_id, source_url: paper.source_url, attribution: paper.authors.join(", "),
    license: "CC BY 4.0", license_url: paper.license_url, accessed_at: "2026-12-05T12:00:00+00:00", content_hash: entry.content_hash },
};
const body = { corpus_version: freeze.version, mode: "hybrid", results: [item],
  taxa: [{ taxon_slug: item.taxon_slug, href: item.href, support_ids: [item.id] }] };

describe("paper passage verification", () => {
  beforeAll(() => vi.stubGlobal("crypto", webcrypto));
  afterAll(() => vi.unstubAllGlobals());

  it("accepts a source-located excerpt only on the paper search path", async () => {
    await expect(parsePaperSearch(body)).resolves.toMatchObject({ kind: "search", evidence: [item] });
    expect(() => parseDiscovery("search", body)).toThrow();
    expect(() => parseDiscovery("ask", { corpus_version: freeze.version, generation_used: false, insufficient_evidence: true,
      answer_mode: "insufficient_evidence", segments: [], evidence: [], closest_evidence: [item] })).toThrow();
  });

  it("fails closed on changed excerpt text, sources, metadata, scope, and versions", async () => {
    for (const changes of [
      { text: "Different excerpt" }, { record_type: "claim" }, { id: "unknown" }, { title: "Other section" },
      { passage_location: { ...item.passage_location, paragraph: 3 } }, { references: [] },
      { provenance: { ...item.provenance, license_url: "https://example.org/" } }, { confidence: "high" },
      { record_version: "different" }, { href: "/taxa/triceratops-horridus" },
    ]) await expect(parsePaperSearch({ ...body, results: [{ ...item, ...changes }] })).rejects.toThrow();
    await expect(parsePaperSearch({ ...body, corpus_version: "stale", results: [] })).rejects.toThrow();
  });
});
