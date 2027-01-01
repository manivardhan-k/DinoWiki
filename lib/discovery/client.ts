import { z } from "zod";
import { getReferences, getTaxon, listTaxa } from "../content/repository";
import { confidenceSchema, evidenceClassSchema, publicationStatusSchema } from "../content/schemas";
import { getCatalogDescription } from "../content/species-descriptions";
import { measurementSchema, verifiesMeasurement, type MeasurementAnswer } from "./measurement";

const value = z.string().min(1);
export const evidenceSchema = z.object({
  id: value, record_type: z.enum(["taxon", "claim", "field", "description", "passage"]),
  taxon_slug: value, taxon_name: value, title: value, text: value, href: value,
  review_layer: z.enum(["reviewed_dossier", "taxon_index", "supplementary"]),
  record_version: z.string().nullable(), locator: value,
  evidence_class: evidenceClassSchema.nullable(), confidence: confidenceSchema.nullable(),
  reviewed_at: z.string().nullable(), publication_status: publicationStatusSchema,
  competing_interpretation: z.string().nullable(),
  references: z.array(z.object({ id: value, title: value, url: z.url() })),
  provenance: z.object({
    source_id: value, source_url: z.url(), attribution: value, license: value, license_url: z.url(),
    accessed_at: value, content_hash: z.string().regex(/^[a-f0-9]{64}$/),
  }).nullish(),
  passage_location: z.object({
    section: value, paragraph: z.number().int().positive(),
    char_start: z.number().int().nonnegative(), char_end: z.number().int().positive(),
  }).nullish(),
});
export type Evidence = z.infer<typeof evidenceSchema>;

export function citationHref(item: Evidence) {
  if (item.passage_location) {
    const pmcid = item.id.split(":")[2];
    if (item.passage_location.section.startsWith("dataset-")) return item.provenance?.source_url ?? item.href;
    if (item.passage_location.section.startsWith("heading-")) return item.references[0]?.url ?? item.href;
    return `https://pmc.ncbi.nlm.nih.gov/articles/${pmcid}/#${encodeURIComponent(item.passage_location.section)}`;
  }
  if (item.record_type === "field") {
    const section = item.locator.split("/")[1];
    const anchors: Record<string, string> = {
      summary: "species-summary", discovery: "discovery", fossilBasis: "fossil-basis",
      temporalRange: "time-place", diet: "time-place", localities: "time-place", measurements: "measurements",
    };
    if (anchors[section]) return `${item.href}#${anchors[section]}`;
  }
  return item.href;
}

const segmentSchema = z.object({ text: value, evidence_id: value, quote: value });
export type Segment = z.infer<typeof segmentSchema>;
const searchSchema = z.object({
  corpus_version: value, mode: z.enum(["keyword", "semantic", "hybrid"]),
  results: z.array(evidenceSchema).max(20),
  taxa: z.array(z.object({ taxon_slug: value, href: value, support_ids: z.array(value).min(1).max(3) })),
});
const askSchema = z.object({
  corpus_version: value, insufficient_evidence: z.boolean(), generation_used: z.literal(false),
  answer_mode: z.enum(["extractive", "insufficient_evidence"]),
  segments: z.array(segmentSchema), evidence: z.array(evidenceSchema), closest_evidence: z.array(evidenceSchema),
  measurement: measurementSchema.nullish(),
});

export type DiscoveryResult =
  | { kind: "search"; mode: "keyword" | "semantic" | "hybrid"; taxa: { name: string; href: string }[]; evidence: Evidence[] }
  | { kind: "insufficient"; evidence: Evidence[] }
  | { kind: "extractive"; segments: Segment[]; evidence: Evidence[]; measurement?: MeasurementAnswer };

export function invalid(): never {
  throw new Error("The local response could not be verified against this atlas.");
}

function normalize(text: string) {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

function verifyEvidence(item: Evidence) {
  const taxon = listTaxa({ includeArchived: true }).find((entry) => entry.slug === item.taxon_slug);
  if (!taxon || item.taxon_name !== taxon.scientificName || item.publication_status !== taxon.status) invalid();
  const base = `/taxa/${taxon.slug}`;
  const dossier = getTaxon(taxon.slug);
  if (item.passage_location != null || (item.record_type !== "description" && item.provenance != null)) invalid();
  for (const ref of item.references) {
    const source = getReferences([ref.id])[0];
    if (ref.title !== source.title || ref.url !== (source.doi ? `https://doi.org/${source.doi}` : source.url)) invalid();
    if (!/^https?:\/\//.test(ref.url)) invalid();
  }
  if (item.record_type === "claim") {
    const claim = dossier?.claims.find((entry) => entry.id === item.locator);
    if (!claim || !dossier || item.review_layer !== "reviewed_dossier" ||
        item.href !== `${base}#claim-${claim.id}` || item.id !== `claim:${taxon.slug}:${claim.id}:${dossier.recordVersion}` ||
        item.record_version !== dossier.recordVersion || item.title !== claim.topic || item.text !== claim.claim || item.evidence_class !== claim.evidenceClass ||
        item.confidence !== claim.confidence || item.reviewed_at !== claim.reviewedAt ||
        item.competing_interpretation !== (claim.competingInterpretation ?? null) ||
        item.references.map((ref) => ref.id).join("|") !== claim.referenceIds.join("|")) invalid();
    return;
  }
  if (item.href !== base || item.evidence_class !== null || item.competing_interpretation !== null) invalid();
  if (item.record_type === "taxon") {
    if (item.review_layer !== "taxon_index" || item.id !== `taxon:${taxon.slug}` || item.locator !== taxon.slug ||
        item.text !== taxon.scientificName || item.title !== taxon.scientificName || item.references.length || item.confidence || item.reviewed_at) invalid();
    return;
  }
  if (item.record_type === "description") {
    const record = getCatalogDescription(taxon.slug);
    const origin = item.provenance;
    if (!record || !origin || item.review_layer !== "supplementary" ||
        item.text !== record.text || item.title !== "Species description" || item.references.length ||
        item.locator !== record.provenance.source_id || item.id !== `description:${taxon.slug}:${item.locator}` ||
        item.record_version !== record.provenance.content_hash || item.confidence !== null || item.reviewed_at !== null) invalid();
    for (const key of Object.keys(record.provenance) as (keyof typeof origin)[]) {
      if (origin[key] !== record.provenance[key]) invalid();
    }
    return;
  }
  if (item.record_type !== "field" || !dossier || item.record_version !== dossier.recordVersion || item.review_layer !== "reviewed_dossier") invalid();
  const key = item.locator.slice(1);
  if (item.locator !== `/${key}` || item.id !== `field:${taxon.slug}:${key}:${dossier.recordVersion}`) invalid();
  const fields = new Map<string, [string, string, Evidence["confidence"] ]>([
    ["summary", ["Overview", dossier.summary, null]],
    ["fossilBasis", ["Fossil basis", dossier.fossilBasis, null]],
    ["discovery", ["Discovery", dossier.discovery, null]],
    ["diet", ["Diet", dossier.diet, null]],
    ["temporalRange", ["Time range", `${dossier.temporalRange.label} (${dossier.temporalRange.maxMa}–${dossier.temporalRange.minMa} Ma)`, null]],
  ]);
  dossier.localities.forEach((place, index) => fields.set(`localities/${index}`, ["Locality", place, null]));
  dossier.measurements.forEach((item, index) => fields.set(`measurements/${index}`, [item.label, `${item.label}: ${item.value}`, item.confidence]));
  const sourceId = key.startsWith("measurements/") ? dossier.measurements[Number(key.slice(13))]?.referenceId : undefined;
  if (sourceId ? item.references.length !== 1 || item.references[0].id !== sourceId : item.references.length !== 0) invalid();
  const field = fields.get(key);
  if (!field || item.title !== field[0] || item.text !== field[1] || item.confidence !== field[2] ||
      item.reviewed_at !== dossier.reviewedAt) invalid();
}

function uniqueItems(items: Evidence[]) {
  if (new Set(items.map((item) => item.id)).size !== items.length) invalid();
}

function verifyList(items: Evidence[]) {
  uniqueItems(items);
  items.forEach(verifyEvidence);
  return items;
}

function searchResults(search: z.infer<typeof searchSchema>): DiscoveryResult {
  const evidence = search.results;
  const taxa = search.taxa.map((group) => {
    const first = evidence.find((item) => item.id === group.support_ids[0]);
    if (!first || first.taxon_slug !== group.taxon_slug || group.href !== `/taxa/${first.taxon_slug}`) invalid();
    if (!group.support_ids.every((id) => evidence.some((item) => item.id === id && item.taxon_slug === group.taxon_slug))) invalid();
    return { name: first.taxon_name, href: group.href };
  });
  return { kind: "search", mode: search.mode, taxa, evidence };
}

async function verifyPaperItems(items: Evidence[], version: string) {
  const { default: freeze } = await import("../../services/ml/sources/paper-passages.json");
  if (version !== freeze.version) invalid();
  uniqueItems(items);
  await Promise.all(items.map(async (item) => {
    const entry = freeze.passages.find((candidate) => candidate.id === item.id);
    if (!entry) invalid();
    const article = freeze.articles[entry.pmcid as keyof typeof freeze.articles];
    const taxon = listTaxa({ includeArchived: true }).find((entry) => entry.slug === item.taxon_slug);
    const ref = getReferences([entry.reference_id])[0];
    const location = item.passage_location;
    const origin = item.provenance;
    const doi = `https://doi.org/${article.doi}`;
    if (!taxon || !ref || item.record_type !== "passage" || item.review_layer !== "supplementary" ||
        item.taxon_slug !== entry.taxon_slug || item.taxon_name !== taxon.scientificName ||
        item.publication_status !== taxon.status || item.href !== `/taxa/${entry.taxon_slug}` ||
        item.record_version !== article.sha256 || item.title !== entry.title ||
        item.locator !== `${entry.section}/p[${entry.paragraph}]@${entry.char_start}:${entry.char_end}` ||
        !location || location.section !== entry.section || location.paragraph !== entry.paragraph ||
        location.char_start !== entry.char_start || location.char_end !== entry.char_end ||
        item.evidence_class !== null || item.confidence !== null || item.reviewed_at !== null || item.competing_interpretation !== null ||
        !getTaxon(taxon.slug)?.referenceIds.includes(ref.id) || ref.doi !== article.doi || ref.title !== article.title ||
        ref.authors.join(", ") !== article.authors.join(", ") || item.references.length !== 1 ||
        item.references[0].id !== ref.id || item.references[0].title !== ref.title || item.references[0].url !== doi ||
        !origin || origin.source_id !== ref.id || origin.source_url !== article.source_url ||
        origin.attribution !== article.authors.join(", ") || origin.license_url !== article.license_url ||
        origin.license !== (article.license_url.endsWith("/zero/1.0/") ? "CC0 1.0"
          : `CC ${article.license_url.split("/").at(-3)?.toUpperCase()} 4.0`) ||
        !Number.isFinite(Date.parse(origin.accessed_at)) || origin.content_hash !== entry.content_hash) invalid();
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(item.text));
    const hex = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
    if (hex !== entry.content_hash) invalid();
  }));
}

export async function verifyReaderSources(items: Evidence[], literature: string | null) {
  uniqueItems(items);
  if (items.some(item => !["claim", "field", "passage"].includes(item.record_type))) invalid();
  const papers = items.filter(item => item.record_type === "passage");
  if (papers.length) {
    if (!literature) invalid();
    await verifyPaperItems(papers, literature);
  }
  verifyList(items.filter(item => item.record_type !== "passage"));
}

export async function parsePaperSearch(body: unknown): Promise<DiscoveryResult> {
  const search = searchSchema.parse(body);
  await verifyPaperItems(search.results, search.corpus_version);
  return searchResults(search);
}

function verifyAnswerSegments(segments: Segment[], items: Evidence[]) {
  for (const segment of segments) {
    const source = items.find((item) => item.id === segment.evidence_id);
    if (!source || !normalize(segment.quote)) invalid();
    const passages = [source.text, source.competing_interpretation ?? ""];
    if (!passages.some((text) => normalize(text).includes(normalize(segment.quote)))) invalid();
    if (normalize(segment.text) !== normalize(segment.quote)) invalid();
  }
  return { kind: "extractive" as const, segments, evidence: items };
}

export async function parseAnswer(body: unknown): Promise<DiscoveryResult> {
  const answer = askSchema.parse(body);
  const papers = answer.evidence.filter(item => item.record_type === "passage");
  if (!papers.length) return parseDiscovery("ask", body);
  if (answer.insufficient_evidence || answer.answer_mode !== "extractive" ||
      !answer.evidence.length || !answer.segments.length || answer.closest_evidence.length) invalid();
  if (!answer.measurement && papers.length !== answer.evidence.length) invalid();
  await verifyPaperItems(papers, answer.corpus_version);
  verifyList(answer.evidence.filter(item => item.record_type !== "passage"));
  return verifiedAnswer(answer, answer.evidence);
}

function verifiedAnswer(answer: z.infer<typeof askSchema>, items: Evidence[]): DiscoveryResult {
  uniqueItems(items);
  const result = verifyAnswerSegments(answer.segments, items);
  if (!answer.measurement) return result;
  const ages = answer.measurement.time_ids ?? [];
  if (answer.measurement.values.length + ages.length !== items.length ||
      new Set([...ages, ...answer.measurement.values.map(value => value.evidence_id)]).size !== items.length ||
      !ages.every(id => items.some(item => item.id === id && item.locator === "/temporalRange" && item.record_type === "field")) ||
      !verifiesMeasurement(answer.measurement,
        new Map(answer.segments.map(segment => [segment.evidence_id, segment.quote])),
        new Map(items.map(item => [item.id, item])))) invalid();
  return { ...result, measurement: answer.measurement };
}

export function parseDiscovery(kind: "search" | "ask", body: unknown): DiscoveryResult {
  if (kind === "search") {
    const search = searchSchema.parse(body);
    verifyList(search.results);
    return searchResults(search);
  }
  const answer = askSchema.parse(body);
  if ([...answer.evidence, ...answer.closest_evidence].some((item) => item.review_layer === "supplementary")) invalid();
  if (answer.insufficient_evidence) {
    if (answer.answer_mode !== "insufficient_evidence" || answer.segments.length || answer.evidence.length || answer.measurement) invalid();
    return { kind: "insufficient", evidence: verifyList(answer.closest_evidence) };
  }
  if (answer.answer_mode !== "extractive" || !answer.segments.length || answer.closest_evidence.length) invalid();
  const items = verifyList(answer.evidence);
  if (items.some(item => item.review_layer !== "reviewed_dossier")) invalid();
  return verifiedAnswer(answer, items);
}

export function serviceOrigin(value = process.env.NEXT_PUBLIC_DINOWIKI_ML_URL || "http://127.0.0.1:8765") {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      url.username || url.password || url.pathname !== "/" || url.hash || url.search) {
    throw new Error("Discovery requires a loopback service address.");
  }
  return url.origin;
}

export async function requestDiscovery(kind: "search" | "papers" | "ask", query: string, signal: AbortSignal) {
  const asking = kind === "ask";
  const endpoint = asking ? "/ask" : "/search/text";
  const options = kind === "papers" ? { filters: { record_types: ["passage"] } } : { include_supplementary: true };
  const response = await fetch(serviceOrigin() + endpoint, {
    method: "POST", headers: { "Content-Type": "application/json" }, signal, credentials: "omit", redirect: "error",
    body: JSON.stringify(asking ? { query } : { query, mode: "hybrid", top_k: 6, ...options }),
  });
  if (response.status === 503 && kind === "papers") throw new Error("The local paper index is unavailable or needs rebuilding.");
  if (!response.ok) throw new Error(response.status === 503 ? "The local index is unavailable or needs rebuilding." : "The local service could not complete this request.");
  try {
    const body = await response.json();
    if (kind === "papers") return await parsePaperSearch(body);
    return asking ? await parseAnswer(body) : parseDiscovery("search", body);
  } catch {
    return invalid();
  }
}
