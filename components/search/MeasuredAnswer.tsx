"use client";

import { getReferences, getTaxon } from "../../lib/content/repository";
import { citationHref, type DiscoveryResult, type Evidence } from "../../lib/discovery/client";
import { comparisonSummary, fossilAgeSummary, measurementSubject, measurementValue } from "../../lib/discovery/measurement";
import { referenceLabel } from "../research/ReferenceList";
import styles from "./DinoSearch.module.css";

function MeasurementSource({ item }: { item: Evidence }) {
  // Only a passage or a directly sourced field identifies a specific publication.
  const ref = item.record_type === "passage" || item.record_type === "field" ? item.references[0] : undefined;
  if (ref) {
    const label = referenceLabel(getReferences([ref.id])[0]);
    return <a href={item.passage_location ? citationHref(item) : ref.url} rel="noreferrer" target="_blank"
      title={ref.title} aria-label={`${label} — ${ref.title}`}>{label}</a>;
  }
  return <a href={citationHref(item)}>DinoWiki profile</a>;
}

export function MeasuredAnswer({ data }: {
  data: Extract<DiscoveryResult, { kind: "extractive" }>;
}) {
  const measurement = data.measurement!;
  const citations = measurement.values.map(value => data.evidence.find(item => item.id === value.evidence_id)!);
  const oneTaxon = citations.every(item => item.taxon_slug === citations[0].taxon_slug);
  const labels = measurement.values.map((value, index) => measurementSubject(value.context, citations[index].taxon_name, oneTaxon));
  const flankScales = measurement.label.startsWith("flank ") && measurement.label.endsWith("scale size");
  const summary = comparisonSummary(measurement, labels);
  const ages = (measurement.time_ids ?? []).map(id => data.evidence.find(item => item.id === id)!);
  const timeSummary = fossilAgeSummary(ages.map(item => ({ name: item.taxon_name, estimate: item.text })));
  const single = measurement.operation === "value" && measurement.values.length === 1;
  const label = measurement.label[0].toUpperCase() + measurement.label.slice(1);
  return (
    <>
      {!single && <h3>{label}</h3>}
      {summary && <p>{summary}</p>}
      {measurement.values.map((value, index) => {
        const item = citations[index];
        const field = item.record_type === "field" && item.locator.startsWith("/measurements/")
          ? getTaxon(item.taxon_slug)?.measurements[Number(item.locator.split("/")[2])] : undefined;
        const subject = flankScales ? labels[index] : item.taxon_name;
        const excerpt = !single && item.record_type === "passage" && data.segments.find(segment => segment.evidence_id === item.id);
        return (
          <article className={styles.measurement} key={item.id}>
            {single ? <h3>{subject} <span>{field?.label ?? label}</span></h3> : <h4>{subject}</h4>}
            {value.context && !flankScales && <p>{value.context}</p>}
            <p>{measurement.endpoint && (measurement.endpoint === "low" ? "Minimum model estimate · " : "Maximum model estimate · ")}
              <strong>{measurementValue(value, measurement.unit, measurement.endpoint)}</strong></p>
            {field?.scopeNote && <p>{field.scopeNote}</p>}
            {item.competing_interpretation && <p>{item.competing_interpretation}</p>}
            <p className={styles.source}>Source <MeasurementSource item={item} /></p>
            {excerpt && <details>
              <summary>Read the evidence</summary>
              <p>{excerpt.text}</p>
              {item.provenance && <p>{item.provenance.attribution} · <a href={item.provenance.license_url}>{item.provenance.license}</a></p>}
            </details>}
          </article>
        );
      })}
      {ages.length > 0 && <article className={styles.readerMatch}>
        <h4>Fossil ages</h4>
        {timeSummary && <p>{timeSummary}</p>}
        <ul className={styles.readerSources}>
          {ages.map(item => <li key={item.id}>
            <a href={citationHref(item)}>{item.taxon_name}</a> · {item.text}
          </li>)}
        </ul>
      </article>}
    </>
  );
}
