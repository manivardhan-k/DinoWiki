import { matchesPublication, type PublicationBinding } from "../../lib/content/publication";
import type { ReferenceRecord, TaxonRecord } from "../../lib/content/schemas";
import { getModelViews, modelKindsLabel } from "../../lib/specimen/model-views";
import { EvidenceClaim } from "./EvidenceClaim";
import { ReferenceList } from "./ReferenceList";

interface ResearchPanelProps {
  approval?: PublicationBinding;
  taxon: TaxonRecord;
  references: ReferenceRecord[];
}

export function ResearchPanel({ approval, taxon, references }: ResearchPanelProps) {
  const referenceMap = new Map(references.map((reference) => [reference.id, reference]));
  const modelLabels = matchesPublication(taxon, approval)
    ? "Reviewed reconstruction"
    : modelKindsLabel(getModelViews(taxon.assets));

  return (
    <aside aria-label={`${taxon.scientificName} research record`} className="research-panel research-rail" id="research-pane">
      <header className="research-panel__masthead">
        <p>Research record</p>
      </header>

      <nav aria-label="Research record sections" className="research-panel__nav">
        <a href="#overview">Overview</a>
        <a href="#evidence">Evidence</a>
        <a href="#references">Sources</a>
      </nav>

      <div className="research-panel__scroll">
        <section className="research-section research-section--lead" id="overview">
          <h2>Overview</h2>
          <p className="classification-line"><strong>Classification</strong> {taxon.classification.join(" › ")}</p>
        </section>

        <section className="research-section" id="measurements">
          <h2>Key measurements</h2>
          <dl className="measurement-list">
            {taxon.measurements.map((measurement) => (
              <div key={measurement.label}>
                <dt>{measurement.label}</dt>
                <dd>
                  <span className="measurement-value">{measurement.value}</span>
                  {measurement.scopeNote && <small>{measurement.scopeNote}</small>}
                  <small>{measurement.confidence} confidence{measurement.referenceId && <> · <a
                    href={referenceMap.get(measurement.referenceId)?.url} target="_blank" rel="noreferrer"
                    aria-label={"Source for " + measurement.label}>Source</a></>}</small>
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="research-section" id="time-place">
          <h2>Time and place</h2>
          <dl className="time-place-grid">
            <div>
              <dt>Geological range</dt>
              <dd>
                {taxon.temporalRange.label}
                <small>{taxon.temporalRange.maxMa}–{taxon.temporalRange.minMa} million years ago</small>
              </dd>
            </div>
            <div>
              <dt>Diet</dt>
              <dd>{taxon.diet}</dd>
            </div>
            <div className="time-place-grid__wide">
              <dt>Reported localities</dt>
              <dd>{taxon.localities.join(" · ")}</dd>
            </div>
          </dl>
        </section>

        <section className="research-section" id="fossil-basis">
          <h2>Fossil basis</h2>
          <p>{taxon.fossilBasis}</p>
        </section>

        <section className="research-section research-section--evidence" id="evidence">
          <h2>Reconstruction evidence</h2>
          <p className="section-intro">
            Claims are separated by evidence type. Confidence describes the reconstruction decision,
            not the importance of the cited work.
          </p>
          <div className="evidence-list">
            {taxon.claims.map((claim) => (
              <EvidenceClaim claim={claim} key={claim.id} referenceMap={referenceMap} />
            ))}
          </div>
        </section>

        <section className="research-section" id="discovery">
          <h2>Discovery</h2>
          <p>{taxon.discovery}</p>
        </section>

        <section className="research-section" id="references">
          <h2>References</h2>
          <ReferenceList references={references} />
        </section>

        <section className="research-section research-section--meta" id="record-details">
          <h2>Record details</h2>
          <dl>
            <div><dt>Record version</dt><dd>{taxon.recordVersion}</dd></div>
            <div><dt>Record updated</dt><dd>{taxon.reviewedAt}</dd></div>
            <div><dt>Available views</dt><dd>{modelLabels || "Research record"}</dd></div>
          </dl>
          <a href="/methodology">How reconstructions are reviewed</a>
        </section>
      </div>
    </aside>
  );
}
