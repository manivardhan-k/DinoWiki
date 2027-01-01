"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { citationHref, type Evidence } from "../../lib/discovery/client";
import { getDinoFacts } from "../../lib/content/dino-facts";
import { readerFactRecord } from "../../lib/discovery/reader-facts";
import { glossaryEntries } from "../../lib/discovery/reader-query";
import { resolvedPlaceLabels } from "../../lib/search/dino-answers";
import { readerSubjects, type LocalReaderPart } from "../../lib/search/reader-parts";
import { ReaderTransportError, requestReader, type ReaderAge, type ReaderCatalog, type ReaderCitation,
  type ReaderPart, type VerifiedReader } from "../../lib/discovery/reader-v2";
import { PublicAnswer } from "../research/PublicResearch";
import { FactSourceLinks } from "../research/FactSourceLinks";
import { DinoAnswerResults, DinosaurTraits, FossilSites } from "./DinoAnswerResults";
import { MeasuredAnswer } from "./MeasuredAnswer";
import styles from "./DinoSearch.module.css";

interface Props {
  query: string;
  request: string;
  local: LocalReaderPart[];
  onNavigate: () => void;
}

type LoadState = { kind: "loading" | "offline" | "invalid" } |
  { kind: "reader"; answer: VerifiedReader };

export function VerifiedReaderAnswer({ query, request, local, onNavigate }: Props) {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      controller.abort();
      setState({ kind: "offline" });
    }, 20_000);
    async function load() {
      try {
        const answer = await requestReader(query, request, controller.signal);
        if (!controller.signal.aborted) setState({ kind: "reader", answer });
      } catch (error) {
        if (controller.signal.aborted) return;
        const corrupt = !(error instanceof ReaderTransportError || error instanceof TypeError);
        setState({ kind: corrupt ? "invalid" : "offline" });
      } finally {
        window.clearTimeout(timer);
      }
    }
    // Strict Mode can clean up the first effect before this microtask runs.
    queueMicrotask(() => {
      if (!controller.signal.aborted) void load();
    });
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, request]);

  if (state.kind === "loading") return <p role="status" className={styles.prompt}>Looking for an answer in the fossil records…</p>;
  if (state.kind === "reader") return <AnswerContent answer={state.answer} local={local} onNavigate={onNavigate} />;

  // Only the catalog answers computed in this browser survive failed verification.
  const explanation = state.kind === "invalid" ? "The local response could not be verified against this atlas."
    : "The local evidence service is unavailable right now.";
  if (!local.some(row => row.answer)) return <p className={styles.prompt} role="status">{explanation}</p>;
  return <section aria-label="Dinosaur answers" className={styles.answer}>
    {local.flatMap(({ answer }, index) => answer
      ? [<DinoAnswerResults key={index} answer={answer} onNavigate={onNavigate} embedded />] : [])}
    <div role="status" className={styles.prompt}>
      <p>{explanation}</p>
      {local.map(({ span, answer }, index) => !answer && <p key={index}>Still open · “{span}”</p>)}
    </div>
  </section>;
}

function EvidenceLink({ source }: { source: Evidence }) {
  const paper = source.passage_location;
  return <a className={styles.citation} href={citationHref(source)} target={paper ? "_blank" : undefined}
    rel={paper ? "noreferrer" : undefined}
    aria-label={"Read evidence for " + source.title}>
    {paper ? source.references[0]?.title : source.title}
  </a>;
}

function CitationDetails({ value, source, inline }: { value: ReaderCitation; source: Evidence; inline: boolean }) {
  const paper = source.passage_location;
  if (inline && !paper) return null;
  return <details className={styles.citationDetails}>
    <summary>{inline ? "Source details" : "Source excerpt"}</summary>
    {!inline && <p>{value.quote}</p>}
    {paper && <p className="discovery-meta">{source.title} · paragraph {paper.paragraph}
      {source.provenance && <> · {source.provenance.attribution} · <a href={source.provenance.license_url}>{source.provenance.license}</a></>}
    </p>}
  </details>;
}

function CatalogAnswer({ block, status, evidence, onNavigate }: {
  block: ReaderCatalog; status: ReaderPart["status"]; evidence: Map<string, Evidence>; onNavigate: () => void;
}) {
  const query = block.filters;
  const americas = query.locations.length === 1 && query.locations[0] === "americas";
  const placesLabel = query.locations.map(location => resolvedPlaceLabels[location]).filter(Boolean)
    .join(query.location_mode === "any" ? " or " : " and ");
  if (status === "no_matches") {
    return <><h3>No matching fossil sites</h3>
      <p>{query.features.length
        ? "The fossil records on file don’t show a match for all those details."
        : "DinoWiki has no fossil sites listed for " + (placesLabel || "the requested match") + "."}</p>
    </>;
  }
  const groups = americas ? ["North America", "South America"] : [null];
  const listHeading = americas ? "Fossil finds in the Americas" : query.features.length ? "Dinosaurs with matching evidence"
    : block.rows.length + (block.rows.length === 1 ? " dinosaur" : " dinosaurs") + " in this atlas";
  return <>
    <h3>{query.projection === "evidence" ? "Evidence from one dinosaur"
      : block.operation === "value" ? readerFactRecord(block.rows[0].slug)!.name : listHeading}</h3>
    {americas && !query.features.length && <p>{block.rows.length} dinosaurs with fossil sites in this atlas</p>}
    {!americas && placesLabel && !query.exclusion_test && <p>Fossil sites in {placesLabel}</p>}
    {query.exclusion_test && <p>The atlas records a fossil find at the location the question rules out.</p>}
    {query.features.length > 0 && <p>These fossil records document the requested features.</p>}
    {groups.map(continent => {
      const rows = block.rows.map(row => {
        const record = readerFactRecord(row.slug)!;
        const places = record.sites.filter(site => row.site_ids.includes(site.id) && (!continent || site.continent === continent));
        return { row, record, places };
      }).filter(row => !continent || row.places.length);
      return rows.length > 0 && <div key={continent ?? "all"}>
        {continent && <h4>{continent}</h4>}
        <ul className={styles.cards}>
          {rows.map(({ row, record, places }) => {
            const linked = new Set<string>();
            return <li key={row.slug}>
              {row.feature_citations.length ? <h4>
                <Link className={styles.name} href={"/taxa/" + row.slug} onClick={onNavigate}>
                  {evidence.get(row.feature_citations[0].evidence_id)!.taxon_name}
                </Link>
              </h4> : block.operation !== "value" && <Link className={styles.name} href={"/taxa/" + row.slug} onClick={onNavigate}>{record.name}</Link>}
              {row.feature_citations.length > 0 && places.length > 0 && !row.fact_ids.length &&
                <DinosaurTraits item={getDinoFacts(row.slug)!} />}
              {record.facts.filter(fact => row.fact_ids.includes(fact.id)).map(fact => {
                const outsideSites = new Set(record.sites.filter(site => !row.site_ids.includes(site.id)).map(site => site.sourceUrl));
                const matchingSources = query.locations.length ? fact.sources.filter(source => !outsideSites.has(source.href)) : fact.sources;
                const sources = matchingSources.length ? matchingSources : fact.sources;
                return <p className={styles.traits} key={fact.id}>{fact.value} <FactSourceLinks sources={sources} /></p>;
              })}
              {query.projection === "diet" && !record.facts.some(fact => fact.topic === query.projection) &&
                <p className={styles.traits}>DinoWiki has no sourced diet for this animal.</p>}
              {!!places.length && (query.projection !== "evidence" || !!query.locations.length) && <FossilSites places={places} />}
              {row.feature_citations.map((item, index) => {
                const link = !linked.has(item.evidence_id);
                linked.add(item.evidence_id);
                return <div className={styles.readerMatch} key={index}>
                  <p>{item.quote} {link && <EvidenceLink source={evidence.get(item.evidence_id)!} />}</p>
                </div>;
              })}
            </li>;
          })}
        </ul>
      </div>;
    })}
  </>;
}

function FossilAgeAnswer({ block, disputed }: {
  block: ReaderAge; disputed: boolean;
}) {
  const [first, second] = block.rows;
  const name = (slug: string) => readerFactRecord(slug)!.name;
  let summary = block.rows.length === 1 ? "This is the oldest reported fossil age in this atlas."
    : "These dinosaurs share the oldest reported fossil age in this atlas.";
  if (block.operation !== "oldest") {
    const older = first.min_ma > second.max_ma ? first : second.min_ma > first.max_ma ? second : null;
    if (disputed) {
      summary = "Sources disagree about the age of at least one of these finds.";
    } else if (block.operation === "overlap") {
      summary = older ? "Their recorded fossil ages do not overlap."
        : "Their estimated fossil ages overlap, so they could have lived at the same time.";
    } else if (block.operation === "period") {
      const period = (slug: string) => readerFactRecord(slug)!.period.split(" ").at(-1);
      summary = period(first.slug) === period(second.slug) ? "Their fossils date to the same geological period."
        : "Their fossils date to different geological periods.";
    } else if (older) {
      const selected = block.operation === "earlier" ? older : older === first ? second : first;
      summary = name(selected.slug) + " has the " + block.operation + " recorded fossil range.";
    } else {
      summary = "The estimated ranges overlap, so they don’t establish which appeared first.";
    }
  }
  return <>
    <p>{summary}</p>
    <ul className={styles.cards}>
      {block.rows.map(row => {
        const record = readerFactRecord(row.slug)!;
        const range = row.min_ma === row.max_ma ? String(row.max_ma) : `${row.max_ma}–${row.min_ma}`;
        return <li key={row.slug}>
          <strong>{record.name}</strong> · {record.period}, about {range} million years ago.{" "}
          <a href={`/taxa/${row.slug}#time-place`} className={styles.citation}>Fossil age</a>
          {record.ageNote && <p className={styles.traits}>{record.ageNote}</p>}
        </li>;
      })}
    </ul>
  </>;
}

const gapMessages: Record<NonNullable<ReaderPart["gap_code"]>, string> = {
  unresolved_place: "DinoWiki couldn’t match the place named in this part.",
  missing_subject: "I couldn’t tell which dinosaur, specimen or body part you meant.",
  no_supported_value: "DinoWiki’s sources don’t give a verified measurement for this part.",
  no_relevant_source: "I couldn’t find a source in DinoWiki that answers this part.",
  index_unavailable: "The local evidence service is temporarily unavailable. Please try again.",
  source_unavailable: "This source is temporarily unavailable. Please try again.",
  deadline: "The local evidence service ran out of time on this part.",
};

function AnswerContent({ answer, local, onNavigate }: {
  answer: VerifiedReader;
  local: LocalReaderPart[];
  onNavigate: () => void;
}) {
  const evidence = new Map(answer.evidence.map(source => [source.id, source]));
  const shownAnswers = new Set<string>();
  return <section aria-label="Dinosaur answers" className={styles.answer} data-outcome={answer.outcome}>
    {answer.parts.map((part, partIndex) => {
      const fallback = part.gap_code && local[partIndex]?.answer;
      const showGap = !fallback || part.status === "unavailable";
      const onlyQuotes = part.blocks.length > 0 && part.blocks.every(block => block.type === "quote");
      const singleBlock = part.blocks.length === 1 ? part.blocks[0] : null;
      const onlyMeasurement = singleBlock?.type === "measurement";
      if (!part.gap_code && (onlyQuotes || onlyMeasurement)) {
        // Keep different units and study samples distinct even when the topic is the same.
        const key = JSON.stringify(onlyMeasurement
          ? [answer.measurements.get(part.id)!.measurement, singleBlock.sample_group]
          : part.blocks);
        if (shownAnswers.has(key)) return null;
        shownAnswers.add(key);
      }
      const linkedQuotes = new Set<string>();
      const titledTaxa = new Set<string>();
      const showTaxonHeadings = onlyQuotes && answer.parts.length === 1;
      const canLookUp = part.question_span && part.subjects.length <= 1 && part.blocks.length === 0 &&
        (part.gap_code === "no_relevant_source" || part.gap_code === "no_supported_value" ||
          part.gap_code === "unresolved_place" || part.gap_code === "missing_subject");
      const gap = part.gap_code && showGap && <p className={styles.prompt} role={!canLookUp && answer.parts.length === 1 ? "status" : undefined}>
        {part.gap_code === "missing_subject" && part.subjects.length === 1 && answer.parts.length > 1
          ? "The available fossil evidence doesn’t establish an answer to this follow-up."
          : gapMessages[part.gap_code]}{part.question_span && <> <span className={styles.questionSpan}>“{part.question_span}”</span></>}
      </p>;
      return <div key={part.id} className={styles.readerMatch}>
        {part.question_span && readerSubjects(part.question_span).correction && part.subjects.length === 1 &&
          part.blocks.length > 0 && <p className={styles.traits}>Showing results for {readerFactRecord(part.subjects[0])!.name}.</p>}
        {fallback && <DinoAnswerResults answer={fallback} onNavigate={onNavigate} embedded />}
        {gap && canLookUp ? <PublicAnswer query={part.question_span!} subject={part.subjects[0]} onNavigate={onNavigate}>
          {gap}
        </PublicAnswer> : gap}
        {part.blocks.map((block, index) => {
          if (block.type === "measurement") {
            const group = block.sample_group && readerFactRecord(part.subjects[0])!.facts.find(fact => fact.topic === "group");
            if (group) return <div key={index}>
              <MeasuredAnswer data={answer.measurements.get(part.id)!} />
              <p className={styles.traits}>{group.value} <FactSourceLinks sources={group.sources} /></p>
            </div>;
            return <MeasuredAnswer key={index} data={answer.measurements.get(part.id)!} />;
          }
          if (block.type === "catalog") {
            return <CatalogAnswer key={index} block={block} status={part.status} evidence={evidence} onNavigate={onNavigate} />;
          }
          if (block.type === "age") {
            return <FossilAgeAnswer key={index} block={block} disputed={part.status === "disputed"} />;
          }
          if (block.type === "glossary") {
            return <div key={index}>{block.terms.map(term => {
              const definition = glossaryEntries[term];
              return <div key={term}>
                <h3>{definition.title}</h3>
                <p>{definition.summary} <FactSourceLinks sources={definition.sources} /></p>
              </div>;
            })}</div>;
          }
          const citations = block.type === "quote" ? [block.citation] : block.citations;
          const links = citations.filter(value => {
            if (block.type !== "quote") return true;
            if (linkedQuotes.has(value.evidence_id)) return false;
            linkedQuotes.add(value.evidence_id);
            return true;
          });
          const quoteSource = block.type === "quote" ? evidence.get(block.citation.evidence_id) : undefined;
          const heading = showTaxonHeadings && quoteSource && !titledTaxa.has(quoteSource.taxon_slug);
          if (heading) titledTaxa.add(quoteSource.taxon_slug);
          const label = !showTaxonHeadings && part.subjects.length !== 1 &&
            block.type === "quote" && block.citation.field === "text" ? quoteSource?.taxon_name : null;
          return <div key={index}>
            {heading && <h3>{quoteSource.taxon_name}</h3>}
            <p>{label && <><strong>{label}</strong> · </>}{block.type === "quote" ? block.citation.quote : block.text}{" "}
              {links.map(value => <EvidenceLink key={value.evidence_id} source={evidence.get(value.evidence_id)!} />)}
            </p>
            {citations.map(value =>
              <CitationDetails key={value.evidence_id} value={value} source={evidence.get(value.evidence_id)!} inline={block.type === "quote"} />,
            )}
          </div>;
        })}
      </div>;
    })}
  </section>;
}
