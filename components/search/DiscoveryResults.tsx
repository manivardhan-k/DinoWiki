"use client";

import { useEffect, useState } from "react";
import { getTaxon } from "../../lib/content/repository";
import type { DiscoveryResult, Evidence } from "../../lib/discovery/client";
import { comparisonSummary, fossilAgeSummary, measurementSubject, measurementValue } from "../../lib/discovery/measurement";
import styles from "./DinoSearch.module.css";

export type DiscoveryAction = "search" | "papers" | "ask";

interface DiscoveryResultsProps {
  action: DiscoveryAction;
  query: string;
  onNavigate: () => void;
}

const sourceLabels = {
  taxon: "Taxonomic index",
  claim: "Reviewed dossier claim",
  field: "Dossier field",
  description: "Supplementary description · unreviewed",
  passage: "Supplementary literature · unreviewed",
};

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

function EvidenceRecord({ item, showText, onNavigate }: { item: Evidence; showText: boolean; onNavigate: () => void }) {
  const passage = item.passage_location;
  const paper = passage ? item.references[0] : undefined;
  return (
    <li className="discovery-record">
      <p className="discovery-kicker">{sourceLabels[item.record_type]} · <em>
        {paper ? <a href={item.href} onClick={onNavigate}>{item.taxon_name}</a> : item.taxon_name}
      </em></p>
      <h4>{paper ? <a href={paper.url} rel="noreferrer" target="_blank">{paper.title}</a> :
        <a href={citationHref(item)} onClick={onNavigate}>{item.title}</a>}</h4>
      {passage && <p className="discovery-meta">{item.title}
        {!passage.section.startsWith("dataset-") && !/^table /i.test(item.title) &&
          <> · paragraph {passage.paragraph} · characters {passage.char_start + 1}–{passage.char_end}</>}
      </p>}
      {showText && <p>{item.text}</p>}
      {item.record_type === "claim" && (
        <p className="discovery-meta">
          {item.evidence_class?.replaceAll("_", " ")} · {item.confidence} confidence · Reviewed {item.reviewed_at}
        </p>
      )}
      {item.record_type === "field" && (
        <p className="discovery-meta">{item.confidence && `${item.confidence} confidence · `}Reviewed {item.reviewed_at}</p>
      )}
      {item.record_type === "taxon" && <p className="discovery-meta">{item.publication_status.replaceAll("_", " ")}</p>}
      {item.provenance && (
        <p className="discovery-meta">
          {paper && <>{item.provenance.attribution} · </>}
          <a href={item.provenance.source_url} target="_blank" rel="noreferrer">{paper ? "Source XML" : item.provenance.attribution}</a>
          {" · "}<a href={item.provenance.license_url} target="_blank" rel="noreferrer">{item.provenance.license}</a>
        </p>
      )}
      {item.competing_interpretation && (
        <p className="discovery-limit"><strong>Limits and competing views</strong> {item.competing_interpretation}</p>
      )}
      {!paper && item.references.length > 0 && (
        <ul className="discovery-sources" aria-label={`Sources for ${item.title}`}>
          {item.references.map((ref) => (
            <li key={ref.id}><a href={ref.url} rel="noreferrer" target="_blank">{ref.title}</a></li>
          ))}
        </ul>
      )}
    </li>
  );
}

type LoadState = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: DiscoveryResult };

export function MeasuredAnswer({ data, onNavigate, embedded = false }: {
  data: Extract<DiscoveryResult, { kind: "extractive" }>;
  onNavigate: () => void;
  embedded?: boolean;
}) {
  const measurement = data.measurement!;
  const citations = measurement.values.map(value => data.evidence.find(item => item.id === value.evidence_id)!);
  const oneTaxon = citations.every(item => item.taxon_slug === citations[0].taxon_slug);
  const bodyEstimate = measurement.operation === "value" && /\bbody (?:length|mass)$/.test(measurement.label);
  const labels = measurement.values.map((value, index) => measurementSubject(value.context, citations[index].taxon_name, oneTaxon));
  const flankScales = measurement.label.startsWith("flank ") && measurement.label.endsWith("scale size");
  const summary = comparisonSummary(measurement, labels);
  const ages = (measurement.time_ids ?? []).map(id => data.evidence.find(item => item.id === id)!);
  const timeSummary = fossilAgeSummary(ages.map(item => ({ name: item.taxon_name, estimate: item.text })));
  const Wrapper = embedded ? "div" : "section";
  return (
    <Wrapper aria-label={embedded ? undefined : "Dinosaur answers"} className={embedded ? undefined : styles.answer}>
      <h3>{measurement.label[0].toUpperCase() + measurement.label.slice(1)}</h3>
      {summary && <p>{summary}</p>}
      {measurement.values.map((value, index) => {
        const item = citations[index];
        const excerpt = data.segments.find(segment => segment.evidence_id === item.id);
        const paper = item.record_type === "passage";
        const source = paper ? item.references[0]?.title : item.title;
        const field = item.record_type === "field" && item.locator.startsWith("/measurements/")
          ? getTaxon(item.taxon_slug)?.measurements[Number(item.locator.split("/")[2])] : undefined;
        return (
          <article className={styles.readerMatch} key={item.id}>
            <h4>{flankScales ? labels[index] : item.taxon_name}
              {bodyEstimate && <span className={styles.estimate}>{paper ? "Study estimate" : "Atlas estimate"}</span>}
            </h4>
            {value.context && !flankScales && <p className="discovery-meta">{value.context}</p>}
            <p>{measurement.endpoint && (measurement.endpoint === "low" ? "Minimum model estimate · " : "Maximum model estimate · ")}
              <strong>{measurementValue(value, measurement.unit, measurement.endpoint)}</strong></p>
            {field?.scopeNote && <p>{field.scopeNote}</p>}
            <p className={styles.readerSources}>
              <a href={citationHref(item)} onClick={paper ? undefined : onNavigate}
                target={paper ? "_blank" : undefined} rel={paper ? "noreferrer" : undefined}>{source}</a>
              {field?.referenceId && item.references.map(ref => <a key={ref.id} target="_blank" rel="noreferrer" href={ref.url}>{ref.title}</a>)}
              {paper && <span>{item.title}</span>}
            </p>
            {excerpt && <details>
              <summary>{paper ? "Read the evidence" : "Read the atlas estimate"}</summary>
              <p>{excerpt.text}</p>
              {item.competing_interpretation && <p>{item.competing_interpretation}</p>}
              {item.provenance && <p className="discovery-meta">{item.provenance.attribution} · <a href={item.provenance.license_url}>{item.provenance.license}</a></p>}
            </details>}
          </article>
        );
      })}
      {ages.length > 0 && <article className={styles.readerMatch}>
        <h4>Fossil ages</h4>
        {timeSummary && <p>{timeSummary}</p>}
        <ul className={styles.readerSources}>
          {ages.map(item => <li key={item.id}>
            <a href={citationHref(item)} onClick={onNavigate}>{item.taxon_name}</a> · {item.text}
          </li>)}
        </ul>
      </article>}
    </Wrapper>
  );
}

export function DiscoveryResults({ action, query, onNavigate }: DiscoveryResultsProps) {
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      controller.abort();
      setState({ status: "error", message: "The local discovery service timed out. Try again." });
    }, 20000);
    async function load() {
      try {
        const { requestDiscovery } = await import("../../lib/discovery/client");
        if (controller.signal.aborted) return;
        const data = await requestDiscovery(action, query, controller.signal);
        if (!controller.signal.aborted) setState({ status: "ready", data });
      } catch (error) {
        if (controller.signal.aborted) return;
        const message = error instanceof TypeError
          ? "The local discovery service is unavailable. You can still search dinosaur names."
          : error instanceof Error ? error.message : "The local discovery service could not return results.";
        setState({ status: "error", message });
      } finally {
        window.clearTimeout(timer);
      }
    }
    void load();
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [action, query]);

  if (state.status === "loading") return <p className="discovery-status" role="status">Searching the local evidence index…</p>;
  if (state.status === "error") return <p className="discovery-status" role="status">{state.message}</p>;

  const { data } = state;
  if (data.kind === "extractive" && data.measurement) return <MeasuredAnswer data={data} onNavigate={onNavigate} />;
  const title = action === "papers" ? "Paper passages" : data.kind === "insufficient" ? "Insufficient evidence" : data.kind === "search" ? "Evidence results"
    : data.evidence.some(item => item.record_type === "passage") ? "Answer from a paper" : "Answer from the dossier";
  const segments = "segments" in data ? data.segments : [];
  const answerTexts = new Set(segments.map((segment) => segment.text));
  const citedIds = new Set(segments.map((segment) => segment.evidence_id));
  const citedTaxa = [...new Set(data.evidence.filter((row) => citedIds.has(row.id)).map((row) => row.taxon_name))];
  return (
    <section className="discovery-response" aria-label={title}>
      <h3>{title}</h3>
      {citedTaxa.length > 0 && <p className="discovery-meta">{title === "Answer from a paper" ? "Paper evidence for" : "Dossier evidence from"} <em>{citedTaxa.join(", ")}</em></p>}
      {data.kind === "search" && data.mode === "keyword" && <p className="discovery-meta">Keyword search · semantic model unavailable</p>}
      {data.kind === "search" && data.taxa.length > 0 && (
        <nav aria-label="Matching taxa" className="discovery-taxa">
          {data.taxa.map((taxon) => <a key={taxon.href} href={taxon.href} onClick={onNavigate}>{taxon.name}</a>)}
        </nav>
      )}
      {data.kind === "insufficient" && <p>The indexed evidence cannot answer this question.</p>}
      {segments.map((segment, index) => {
        const item = data.evidence.find((row) => row.id === segment.evidence_id)!;
        return (
          <div className="discovery-answer" key={`${segment.evidence_id}-${index}`}>
            <p>{segment.text} <a href={citationHref(item)}
              onClick={item.passage_location ? undefined : onNavigate}
              target={item.passage_location ? "_blank" : undefined}
              rel={item.passage_location ? "noreferrer" : undefined}
              aria-label={`Read cited evidence: ${item.title}`}>[{data.evidence.indexOf(item) + 1}]</a></p>
          </div>
        );
      })}
      {data.kind === "insufficient" && data.evidence.length > 0 && <h4>Closest evidence · insufficient to answer</h4>}
      {data.kind === "search" && !data.evidence.length && <p>No matching evidence was found in the local index.</p>}
      {data.evidence.length > 0 && (
        <ol className="discovery-list">
          {data.evidence.map((item) => <EvidenceRecord item={item} key={item.id} showText={!answerTexts.has(item.text)} onNavigate={onNavigate} />)}
        </ol>
      )}
    </section>
  );
}
