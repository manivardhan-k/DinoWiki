import { z } from "zod";
import { hasPhrase, readerClauses, readerSubjects } from "../search/reader-parts";
import version from "../../data/taxa/reader-facts-version.json";
import { listTaxa } from "../content/repository";
import { answerDinoQuestion, catalogConstraints, contextualFact, correctPlace, groupVocabulary, placeVocabulary, siteRange } from "../search/dino-answers";
import { normalizeSearchText } from "../search/search";
import { evidenceSchema, invalid, parseAnswer, serviceOrigin, verifyReaderSources, type DiscoveryResult } from "./client";
import { readerFactRecord } from "./reader-facts";
import { requestedMeasurementUnit } from "./measurement";
import { normalizeReaderQuery, readerAgeOperation, readerCatalogProjection, readerGlossary, readerPlaceTail,
  readerReference, readerSizeExample, readerWhereFeaturePrefix } from "./reader-query";

const id = z.string().min(1).max(500);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const citation = z.strictObject({
  evidence_id: id, field: z.enum(["text", "competing_interpretation"]), quote: z.string().min(1).max(10_000),
});
export type ReaderCitation = z.infer<typeof citation>;
const filters = z.strictObject({
  locations: z.array(id).max(8), exclude_locations: z.array(id).max(8), location_mode: z.enum(["any", "all"]),
  period: id.nullable(), diet: z.enum(["plant eater", "meat eater", "mixed diet", "predator"]).nullable(),
  groups: z.array(id), features: z.array(id).max(6),
  fact: z.enum(["place", "age", "diet", "group", "predator"]).nullable(), exclusion_test: z.boolean(),
  projection: z.enum(["diet", "evidence"]).nullable().optional(),
});
const catalogBlock = z.strictObject({
  type: z.literal("catalog"), operation: z.enum(["value", "list", "count"]), filters,
  rows: z.array(z.strictObject({ slug: id, fact_ids: z.array(id), site_ids: z.array(id), feature_citations: z.array(citation) })).max(54),
});
export type ReaderCatalog = z.infer<typeof catalogBlock>;
const ageBlock = z.strictObject({
  type: z.literal("age"), operation: z.enum(["period", "overlap", "earlier", "later", "oldest"]),
  rows: z.array(z.strictObject({ slug: id, min_ma: z.number().nonnegative(), max_ma: z.number().nonnegative() })).min(1).max(54),
});
export type ReaderAge = z.infer<typeof ageBlock>;
const block = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("quote"), citation }),
  z.strictObject({ type: z.literal("claim"), text: z.string().trim().min(1).max(480), citations: z.array(citation).min(1).max(2) }),
  catalogBlock,
  ageBlock,
  z.strictObject({ type: z.literal("glossary"), terms: z.array(id).min(1).max(2) }),
  z.strictObject({ type: z.literal("measurement"), answer: z.unknown(), sample_group: id.nullable().optional() }),
]);
const resolved = new Set(["answered", "source_uncertain", "disputed", "no_matches"]);
const part = z.strictObject({
  id, question_span: z.string().min(1).max(500).nullish(),
  topic: z.enum(["place", "age", "group", "diet", "size", "mass", "skin", "color", "anatomy", "behavior", "other"]),
  subjects: z.array(id).max(8),
  status: z.enum(["answered", "source_uncertain", "disputed", "no_matches", "missing", "unavailable"]),
  gap_code: z.enum(["unresolved_place", "missing_subject", "no_supported_value", "no_relevant_source", "index_unavailable", "source_unavailable", "deadline"]).nullable(),
  blocks: z.array(block).max(128),
});
const readerSchema = z.strictObject({
  version: z.literal("reader.v2"), request_id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  versions: z.strictObject({ atlas: hash, facts: hash.nullable(), literature: hash.nullable() }),
  outcome: z.enum(["complete", "partial", "no_matches", "insufficient", "unavailable"]),
  generation_used: z.boolean(), parts: z.array(part).min(1).max(6), evidence: z.array(evidenceSchema.strict()).max(256),
});
export type ReaderPart = z.infer<typeof part>;
export type ReaderResponse = z.infer<typeof readerSchema>;
export type VerifiedMeasurement = Extract<DiscoveryResult, { kind: "extractive" }>;
export type VerifiedReader = ReaderResponse & { measurements: ReadonlyMap<string, VerifiedMeasurement> };

const activeTaxa = listTaxa();
const live = new Set(activeTaxa.map(taxon => taxon.slug));
const taxa = listTaxa({ includeArchived: true });
const registry = new Map(taxa.map(taxon => [taxon.slug, readerFactRecord(taxon.slug)!]));

function sameSet(left: string[], right: string[]) {
  return left.length === right.length && new Set(left).size === left.length && left.every(item => right.includes(item));
}

function verifyAge(data: ReaderAge, part: ReaderPart, span: string) {
  const { rest } = readerSubjects(span);
  if (readerAgeOperation(rest, part.subjects.length) !== data.operation || part.topic !== "age") invalid();
  const selected = [...registry.values()].filter(record => part.subjects.length ? part.subjects.includes(record.slug) : live.has(record.slug));
  if (!selected.length || selected.some(record => !record.interval)) invalid();
  const oldest = data.operation === "oldest" ? Math.max(...selected.map(record => record.interval![1])) : null;
  const expected = selected.filter(record => oldest === null || record.interval![1] === oldest);
  if (!sameSet(data.rows.map(row => row.slug), expected.map(record => record.slug))) invalid();
  if ((part.status === "disputed") !== expected.some(record => record.disputedEpoch)) invalid();
  for (const { slug, min_ma, max_ma } of data.rows) {
    const [youngest, oldest] = registry.get(slug)!.interval!;
    if (min_ma !== youngest || max_ma !== oldest || min_ma > max_ma) invalid();
  }
}

function verifyCatalog(data: ReaderCatalog, part: ReaderPart, span: string) {
  const { filters: query, rows, operation } = data;
  const clean = readerSubjects(span).rest;
  const reference = query.projection === "evidence" && !part.subjects.length
    ? readerReference(clean, groupVocabulary, placeVocabulary) : undefined;
  const requested = reference ? { predicate: reference.predicate, projection: "evidence", single: !reference.example }
    : part.subjects.length ? { predicate: clean, projection: null, single: false } : readerCatalogProjection(clean);
  const rest = requested.predicate;
  if ((query.projection ?? null) !== requested.projection ||
      (query.projection && (operation !== "list" || query.fact !== null)) ||
      (requested.single && (rows.length !== 1 || query.features.length)) ||
      (reference && (rows.length !== 1 || query.features.length))) invalid();
  const context = part.subjects.length === 1 ? contextualFact(rest, part.subjects[0]) : undefined;
  if (context === null) invalid();
  if (context && (query.fact !== context.fact || operation !== "value" ||
      (part.status === "disputed") !== (context.fact === "age" && registry.get(part.subjects[0])!.disputedEpoch))) invalid();
  const range = !part.subjects.length && siteRange(rest);
  if (range === null) invalid();
  if (range && (query.exclusion_test || operation !== "list" || query.locations[0] !== range.included ||
      query.exclude_locations[0] !== range.excluded || query.locations.length !== 1 || query.exclude_locations.length !== 1)) invalid();
  const local = catalogConstraints(context ? "" : rest, true, !!range);
  const locations = context?.locations ?? [...local.locations];
  let residue = local.rest;
  if (!locations.length) {
    const place = rest.match(readerPlaceTail);
    const corrected = place && correctPlace(place[1]);
    if (corrected && place) {
      locations.push(corrected);
      // The whole predicate was a place lookup. Remove only its confirmed
      // place name before checking whether any modifiers remain.
      residue = residue.slice(0, -place[1].length).trim();
    }
  }
  if (!sameSet([...query.locations, ...query.exclude_locations], [...locations, ...local.excludedLocations]) ||
      query.period !== (local.period?.[0] ?? null) || query.diet !== (local.diet || null) ||
      !sameSet(query.groups, local.allowedGroups ?? []) || (query.location_mode === "any") !== /\bor\b/.test(local.rest) ||
      (query.exclude_locations.length > 0 && !range && (!query.exclusion_test || !/\b(?:never|not)\b/i.test(span))) ||
      (operation === "count") !== /^how many (?:dinosaurs|dinos|species)\b/.test(rest) ||
      /^how many\b/.test(rest) && operation !== "count") invalid();

  if (query.fact === "age" && !context && !/\b(?:when|age|period|era|how long ago)\b/i.test(span) ||
      query.fact === "diet" && !/\b(?:diet|eat|eating|food|feed|feeding|consume)\b/i.test(span) ||
      query.fact === "group" && !/\b(?:kind|type|group|classified)\b/i.test(span) ||
      operation === "value" && !part.subjects.length || query.fact === "predator") invalid();

  const featuresText = locations.length ? residue.replace(readerWhereFeaturePrefix, "") : residue;
  const expectedFeatures = featuresText.split(/\b(?:and|or)\b/).map(phrase => phrase.replace(
    /\b(?:which|what|who|dinosaurs?|dinos?|species|ones|fossils?|remains?|sites?|locations?|there|have|has|had|been|that|we|can|you|i|name|some|any|please|list|show|me|the|a|an|are|were|was|is|did|do|does|found|discovered|known|find|live|lived|come|comes|came|both|with|in|from|for|during|of|period|on|continent|possess(?:ed)?|carry|carries|carried|bear|bore|their|its|to|under|listed|atlas|around|near|look up|ever)\b/g,
    " ",
  ).trim().replace(/\s+/g, " ")).filter(Boolean);
  if (query.features.length && (!sameSet(query.features, expectedFeatures) || operation !== "list")) invalid();
  if (!query.features.length && operation === "list" && expectedFeatures.length &&
      answerDinoQuestion(normalizeReaderQuery(span), activeTaxa).kind === "unsupported") invalid();

  const potential = new Map<string, { siteIds: string[]; factIds: string[] }>();
  for (const [slug, fact] of registry) {
    if (part.subjects.length ? !part.subjects.includes(slug) : !live.has(slug)) continue;
    if (query.period && !hasPhrase(normalizeSearchText(fact.period), query.period)) continue;
    if (query.groups.length && !query.groups.includes(fact.group)) continue;
    if (query.diet && (query.diet === "predator"
      ? !fact.facts.some(entry => entry.topic === "predator")
      : !fact.diet.includes(query.diet))) continue;
    const availableSites = range ? fact.sites.filter(site => !site.labels.includes(range.excluded)) : fact.sites;
    const eligibleSite = (label: string) => availableSites.some(site => site.labels.includes(label));
    const placesMatch = query.location_mode === "any" ? query.locations.some(eligibleSite) : query.locations.every(eligibleSite);
    if (!placesMatch) continue;
    const topics = new Set<string>();
    if (query.fact && query.fact !== "place") topics.add(query.fact);
    if (query.period) topics.add("age");
    if (query.diet) topics.add(query.diet === "predator" ? "predator" : "diet");
    if (query.groups.length) topics.add("group");
    if (query.projection && fact.facts.some(row => row.topic === query.projection)) topics.add(query.projection);
    const facts = fact.facts.filter(row => topics.has(row.topic));
    if (facts.length !== topics.size) continue;
    const placeFilter = [...query.locations, ...query.exclude_locations];
    const sites = query.fact && query.fact !== "place" ? [] : availableSites.filter(
      site => !placeFilter.length || site.labels.some(label => placeFilter.includes(label)),
    );
    potential.set(slug, { siteIds: sites.map(site => site.id), factIds: facts.map(row => row.id) });
  }
  if (new Set(rows.map(row => row.slug)).size !== rows.length ||
      (!query.features.length && !reference?.example && rows.length !== potential.size) ||
      (!rows.length && part.status !== "no_matches") || (rows.length > 0 && part.status === "no_matches")) invalid();
  for (const row of rows) {
    const expected = potential.get(row.slug);
    if (!expected || !sameSet(row.site_ids, expected.siteIds) || !sameSet(row.fact_ids, expected.factIds) ||
        Boolean(row.feature_citations.length) !== Boolean(query.features.length)) invalid();
  }
  if (query.exclusion_test && !rows.some(row => registry.get(row.slug)?.sites.some(
    site => row.site_ids.includes(site.id) && site.labels.some(label => query.exclude_locations.includes(label)),
  ))) invalid();
}

export async function parseReaderResponse(body: unknown, request: { query: string; request_id: string }): Promise<VerifiedReader> {
  const response = readerSchema.parse(body);
  if (response.request_id !== request.request_id || response.versions.atlas !== version.atlas) invalid();
  const clauses = readerClauses(request.query);
  if (response.parts.length !== clauses.length) invalid();
  await verifyReaderSources(response.evidence, response.versions.literature);
  const evidence = new Map(response.evidence.map(item => [item.id, item]));
  const cited = new Set<string>();
  const measurements = new Map<string, VerifiedMeasurement>();
  let catalog = false;
  let generation = false;
  let literature = response.evidence.some(item => item.record_type === "passage");
  for (const [index, part] of response.parts.entries()) {
    const { span, named, ambiguous } = clauses[index];
    if (ambiguous && part.blocks.length) invalid();
    const inferredMeasurement = !named.length && part.blocks.length === 1 && part.blocks[0].type === "measurement";
    if ((part.question_span != null && part.question_span !== span) || part.id !== "p" + (index + 1) ||
        part.subjects.some(slug => !registry.has(slug)) ||
        (!inferredMeasurement && !sameSet(named, part.subjects))) invalid();
    const answered = resolved.has(part.status);
    if (answered !== Boolean(part.blocks.length) || answered === Boolean(part.gap_code)) invalid();
    if (answered && part.status !== "no_matches" && part.blocks.some(b => b.type === "catalog" && !b.rows.length)) invalid();
    if (part.status === "no_matches" && part.blocks.some(b => b.type !== "catalog" || b.rows.length)) invalid();
    if (part.gap_code && (["index_unavailable", "source_unavailable", "deadline"].includes(part.gap_code) !== (part.status === "unavailable"))) invalid();
    function verifyCitation(value: ReaderCitation, slugs: string[] = part.subjects) {
      const source = evidence.get(value.evidence_id);
      if (!source || !value.quote.trim() || !source[value.field]?.includes(value.quote) ||
          (slugs.length && !slugs.includes(source.taxon_slug)) ||
          (!slugs.length && !live.has(source.taxon_slug))) invalid();
      cited.add(value.evidence_id);
    }
    const references = part.blocks.filter(b => b.type === "catalog" && b.filters.projection === "evidence");
    const ref = references[0];
    if (ref && (references.length !== 1 || part.blocks[0] !== ref ||
        part.blocks.slice(1).some(b => b.type !== "quote") ||
        !part.blocks.some(b => b.type === "quote" && b.citation.field === "text"))) invalid();
    for (const item of part.blocks) {
      if (item.type === "claim") {
        if (/[<>]|\bhttps?:\/\//i.test(item.text) || Array.from(item.text).some(char => char.charCodeAt(0) < 32)) invalid();
        item.citations.forEach(citation => verifyCitation(citation));
        generation = true;
      } else if (item.type === "quote") {
        verifyCitation(item.citation, ref?.type === "catalog" ? ref.rows.map(row => row.slug) : part.subjects);
      } else if (item.type === "catalog") {
        catalog = true;
        verifyCatalog(item, part, span);
        for (const row of item.rows) row.feature_citations.forEach(citation => verifyCitation(citation, [row.slug]));
      } else if (item.type === "age") {
        if (part.blocks.length !== 1) invalid();
        catalog = true;
        verifyAge(item, part, span);
      } else if (item.type === "glossary") {
        const expected = readerGlossary(normalizeReaderQuery(span));
        if (!expected || part.blocks.length !== 1 || part.subjects.length || part.status !== "answered" ||
            !sameSet(item.terms, expected)) invalid();
        catalog = true;
      } else {
        if (measurements.has(part.id)) invalid();
        const answer = await parseAnswer(item.answer);
        if (answer.kind !== "extractive" || !answer.measurement ||
            !sameSet([...new Set(answer.evidence.map(value => value.taxon_slug))], part.subjects)) invalid();
        const unit = requestedMeasurementUnit(span);
        if (unit && answer.measurement.unit !== unit) invalid();
        const example = !named.length && readerSizeExample(normalizeReaderQuery(span));
        if (item.sample_group) {
          if (!example || item.sample_group !== example.group || part.subjects.length !== 1) invalid();
          const record = registry.get(part.subjects[0])!;
          const mass = example.dimension === "heavy" ||
            (example.dimension === "big" && ["kg", "g", "t", "lb"].includes(answer.measurement.unit));
          if (!live.has(record.slug) || !groupVocabulary[example.group]?.includes(record.group) ||
              !record.facts.some(fact => fact.topic === "group") ||
              answer.measurement.label !== (mass ? "body mass" : "body length")) invalid();
          catalog = true;
        } else if (example && Object.hasOwn(groupVocabulary, example.group)) invalid();
        const paper = answer.evidence.some(value => value.record_type === "passage");
        if ((item.answer as { corpus_version: string }).corpus_version !== (paper ? response.versions.literature : version.atlas)) invalid();
        literature ||= paper;
        measurements.set(part.id, answer);
      }
    }
  }
  const partsResolved = response.parts.filter(item => resolved.has(item.status)).length;
  const expectedOutcome = response.parts.every(item => item.status === "no_matches") ? "no_matches" :
    partsResolved === response.parts.length ? "complete" : partsResolved > 0 ? "partial" :
      response.parts.some(item => item.status === "unavailable") ? "unavailable" : "insufficient";
  if (response.outcome !== expectedOutcome || generation !== response.generation_used || cited.size !== evidence.size ||
      response.versions.facts !== (catalog ? version.facts : null) || literature !== Boolean(response.versions.literature)) invalid();
  return { ...response, measurements };
}

export class ReaderTransportError extends Error {
  constructor() {
    super("The local reader couldn’t complete the request.");
  }
}

export async function requestReader(query: string, request_id: string, signal: AbortSignal) {
  const request = { query: query.trim(), request_id };
  const response = await fetch(serviceOrigin() + "/ask/reader/v2", {
    method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit", redirect: "error", signal,
    body: JSON.stringify(request),
  });
  if (!response.ok) throw new ReaderTransportError();
  try {
    return await parseReaderResponse(await response.json(), request);
  } catch {
    return invalid();
  }
}
