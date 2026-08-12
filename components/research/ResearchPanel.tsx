import type { ReferenceRecord, TaxonRecord } from "../../lib/content/schemas";
import { EvidenceClaim } from "./EvidenceClaim";
import { ReferenceList } from "./ReferenceList";

interface ResearchPanelProps {
  taxon: TaxonRecord;
  references: ReferenceRecord[];
}

export function ResearchPanel({ taxon, references }: ResearchPanelProps) {
  const referenceMap = new Map(references.map((reference) => [reference.id, reference]));

  return (
    <aside aria-label={`${taxon.scientificName} research record`} className="research-panel research-rail">
      <header className="research-panel__masthead">
        <div>
          <p className="eyebrow">Evidence record</p>
          <p className="research-panel__identity"><em>{taxon.scientificName}</em></p>
        </div>
        <a href="#references">Sources {references.length}</a>
      </header>

      <nav aria-label="Research record sections" className="research-panel__nav">
        <a href="#overview">Overview</a>
        <a href="#evidence">Evidence</a>
        <a href="#references">Sources</a>
      </nav>

      <div className="research-panel__scroll">
        <section className="research-section research-section--lead" id="overview">
          <p className="section-number">01</p>
          <h2>Overview</h2>
          <p className="research-summary">{taxon.summary}</p>
          <p className="classification-line">{taxon.classification.join(" / ")}</p>
        </section>

        <section className="research-section" id="measurements">
          <p className="section-number">02</p>
          <h2>Key measurements</h2>
          <dl className="measurement-list">
            {taxon.measurements.map((measurement) => (
              <div key={measurement.label}>
                <dt>{measurement.label}</dt>
                <dd>
                  <span className="measurement-value">{measurement.value}</span>
                  <small>{measurement.confidence} confidence</small>
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="research-section" id="time-place">
          <p className="section-number">03</p>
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
          <p className="section-number">04</p>
          <h2>Fossil basis</h2>
          <p>{taxon.fossilBasis}</p>
        </section>

        <section className="research-section research-section--evidence" id="evidence">
          <p className="section-number">05</p>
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
          <p className="section-number">06</p>
          <h2>Discovery</h2>
          <p>{taxon.discovery}</p>
        </section>

        <section className="research-section" id="references">
          <p className="section-number">07</p>
          <h2>References</h2>
          <ReferenceList references={references} />
        </section>

        <section className="research-section research-section--meta" id="record-details">
          <p className="section-number">08</p>
          <h2>Record details</h2>
          <dl>
            <div><dt>Record version</dt><dd>{taxon.recordVersion}</dd></div>
            <div><dt>Scientific review</dt><dd>{taxon.reviewedAt}</dd></div>
            <div><dt>Publication state</dt><dd>Research available; reconstruction pending</dd></div>
          </dl>
          <a href="/methodology">How reconstructions are reviewed</a>
        </section>
      </div>
    </aside>
  );
}
