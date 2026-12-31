import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import version from "../../data/taxa/reader-facts-version.json";
import worked from "../../services/ml/tests/fixtures/reader-v2-shared.json";
import saved from "../fixtures/reader-v2-responses.json";
import { parseReaderResponse } from "../../lib/discovery/reader-v2";
import { contextualFact } from "../../lib/search/dino-answers";
import { localReaderAnswers, readerClauses, readerSpans } from "../../lib/search/reader-parts";
import { listTaxa } from "../../lib/content/repository";

// D21 cites a short extract of the pinned paragraph. Only this test manifest
// adds a locator for the extract. Keep its digest independent of the response.
vi.mock(import("../../services/ml/sources/paper-passages.json"), async (importOriginal) => {
  const { default: manifest } = await importOriginal();
  const source = manifest.passages.find(p => p.id === "passage:tyrannosaurus-rex:PMC3192160:s2a:2:0-698");
  if (!source) throw new Error("Missing D21 source paragraph");
  const extract = {
    ...source, id: "passage:tyrannosaurus-rex:PMC3192160:s2a:2:90-195",
    char_start: 90, char_end: 195,
    content_hash: "4b40ad8d13c9fc7dcfae2b1d5ad7482bb1f9f107fef176565db719f421f1f3c7",
  };
  return { default: { ...manifest, passages: [...manifest.passages, extract] } };
});

describe("reader v2 wire verification", () => {
  beforeEach(() => vi.stubGlobal("crypto", webcrypto));
  afterEach(() => vi.unstubAllGlobals());

  it("distinguishes a body part count from a filtered list", () => {
    expect(readerSpans("How many working fingers did Yutyrannus have, and what color were its claws?"))
      .toEqual(["How many working fingers did Yutyrannus have", "what color were its claws"]);
    expect(readerSpans("How many dinosaurs lived in Europe and what did they eat?")).toHaveLength(1);
  });

  it.each([
    "Where was a young Stegosaurus found, and what did it eat?",
    "How big were Tyrannosaurus eggs, and how much did they weigh?",
    "How wide was the Triceratops frill and how much did it weigh?",
  ])("keeps a scoped follow-up from using a species answer for %s", query => {
    expect(localReaderAnswers(query, listTaxa())[1].answer).toBeNull();
    expect(readerClauses(query)[1].ambiguous).toBe(true);
  });

  it("checks regional context against the named dinosaur's own localities", () => {
    const rest = "i have xinjiang in my notes for what s the actual fossil site";
    expect(contextualFact(rest, "monolophosaurus-jiangi")).toEqual({ fact: "place", locations: ["xinjiang"] });
    expect(contextualFact(rest, "baryonyx-walkeri")).toBeNull();
  });

  it("answers a fossil site's name offline only when the requested site is identifiable", () => {
    const query = "Where did Brontosaurus fossils turn up in Colorado? What was the dig quarry named?";
    expect(localReaderAnswers(query, listTaxa())).toMatchObject([{
      answer: { items: [{ places: [{ place: "Riggs Quarry, Fruita, Colorado" }] }] },
    }]);
    expect(localReaderAnswers(query.replace("Colorado", "Wyoming"), listTaxa())).toMatchObject([
      { answer: { items: [{ places: [{ place: "Como Bluff, Wyoming" }] }] } },
      { answer: null },
    ]);
  });

  it("reads the shared example and verifies all extract, catalog and measurement fixtures", async () => {
    const response = await parseReaderResponse(worked.response, worked.request);
    expect(response.generation_used).toBe(true);
    for (const row of Object.values(saved)) {
      const body = structuredClone(row.response);
      if (body.versions.facts) body.versions.facts = version.facts;
      await expect(parseReaderResponse(body, { query: row.query, request_id: row.id }))
        .resolves.toMatchObject({ outcome: row.response.outcome });
    }
  });

  it("accepts unavailable literature and rejects inconsistent source gaps or outcomes", async () => {
    const span = "What body mass did Otero's 2019 paper estimate for the Mussaurus hatchling in grams";
    const request = { query: span + "?", request_id: "missing-literature" };
    const part = {
      id: "p1", question_span: span, topic: "mass", subjects: ["mussaurus-patagonicus"],
      status: "unavailable", gap_code: "source_unavailable", blocks: [],
    };
    const body = {
      version: "reader.v2", request_id: request.request_id,
      versions: { atlas: version.atlas, facts: null, literature: null },
      outcome: "unavailable", generation_used: false, parts: [part], evidence: [],
    };
    await expect(parseReaderResponse(body, request)).resolves.toMatchObject({ outcome: "unavailable" });
    for (const invalid of [
      { ...body, outcome: "insufficient", parts: [{ ...part, status: "missing" }] },
      { ...body, parts: [{ ...part, gap_code: "no_supported_value" }] },
      { ...body, outcome: "insufficient" },
    ]) {
      await expect(parseReaderResponse(invalid, request)).rejects.toThrow();
    }
  });

  it("rejects stale responses, unsupported kinds and invalid source or quote identity", async () => {
    for (const mutate of [
      (body: typeof worked.response) => { body.request_id = "old-request"; },
      (body: typeof worked.response) => { body.versions.atlas = "0".repeat(64); },
      (body: typeof worked.response) => { body.evidence[0].record_version = "old"; },
      (body: typeof worked.response) => { body.evidence[0].text += " altered"; },
      (body: typeof worked.response) => { body.evidence[0].href = "https://example.org/unverified"; },
      (body: typeof worked.response) => { body.parts[0].blocks[0].citations[0].quote += " altered"; },
      (body: typeof worked.response) => { body.parts[0].blocks[0].citations[0].evidence_id = "unknown"; },
      (body: typeof worked.response) => { body.parts[0].subjects[0] = "triceratops-horridus"; },
      (body: typeof worked.response) => { body.parts.pop(); },
      (body: typeof worked.response) => { body.parts[1].id = "p1"; },
      (body: typeof worked.response) => { body.generation_used = false; },
    ]) {
      const body = structuredClone(worked.response);
      mutate(body);
      await expect(parseReaderResponse(body, worked.request)).rejects.toThrow();
    }
  });

  it("rejects unknown slugs, out of scope sites and omitted features", async () => {
    for (const mutate of [
      (body: typeof saved.D14.response) => { body.parts[0].blocks[0].rows[0].slug = "unknown"; },
      (body: typeof saved.D14.response) => { body.parts[0].blocks[0].rows[0].site_ids = ["bogus"]; },
      (body: typeof saved.D14.response) => { body.parts[0].blocks[0].filters.locations = ["tanzania"]; },
      (body: typeof saved.D14.response) => { body.parts[0].blocks[0].filters.features = []; },
      (body: typeof saved.D14.response) => { body.parts[0].blocks[0].filters.period = "triassic"; },
    ]) {
      const body = structuredClone(saved.D14.response);
      body.versions.facts = version.facts;
      mutate(body);
      await expect(parseReaderResponse(body, { query: saved.D14.query, request_id: "D14" })).rejects.toThrow();
    }
  });

  it("rejects a changed D21 extract even when the quoted range is intact", async () => {
    const body = structuredClone(saved.D21.response);
    body.parts[0].blocks[0].answer.evidence[0].text += " Altered evidence.";
    await expect(parseReaderResponse(body, { query: saved.D21.query, request_id: "D21" })).rejects.toThrow();
  });

  it("rechecks exact numeric bounds, original units and paper hashes", async () => {
    for (const mutate of [
      (body: typeof saved.D23.response) => { body.parts[0].blocks[0].answer.measurement.values[0].high += 1; },
      (body: typeof saved.D23.response) => { body.parts[0].blocks[0].answer.measurement.unit = "cm"; },
      (body: typeof saved.D23.response) => { body.parts[0].blocks[0].answer.evidence[0].text += " altered"; },
      (body: typeof saved.D23.response) => { body.versions.literature = "0".repeat(64); },
    ]) {
      const body = structuredClone(saved.D23.response);
      mutate(body);
      await expect(parseReaderResponse(body, { query: saved.D23.query, request_id: "D23" })).rejects.toThrow();
    }
  });

  it("validates both original age ranges and the requested comparison", async () => {
    const slugs = ["allosaurus-fragilis", "carnotaurus-sastrei"];
    const body = {
      version: "reader.v2", request_id: "age-test", versions: { ...version, literature: null },
      outcome: "complete", generation_used: false, evidence: [],
      parts: [{
        id: "p1", question_span: "Were Carnotaurus and Allosaurus around at the same time",
        topic: "age", subjects: slugs, status: "answered", gap_code: null,
        blocks: [{ type: "age", operation: "overlap", rows: [
          { slug: slugs[0], min_ma: 143, max_ma: 155 }, { slug: slugs[1], min_ma: 66, max_ma: 72 },
        ] }],
      }],
    };
    const request = { query: body.parts[0].question_span + "?", request_id: body.request_id };
    await expect(parseReaderResponse(body, request)).resolves.toMatchObject({ outcome: "complete" });
    for (const change of [
      (block: typeof body.parts[0]["blocks"][0]) => { block.rows[0].max_ma += 1; },
      (block: typeof body.parts[0]["blocks"][0]) => { block.rows[1].slug = slugs[0]; },
      (block: typeof body.parts[0]["blocks"][0]) => { block.operation = "earlier"; },
    ]) {
      const modified = structuredClone(body);
      change(modified.parts[0].blocks[0]);
      await expect(parseReaderResponse(modified, request)).rejects.toThrow();
    }
  });
});
