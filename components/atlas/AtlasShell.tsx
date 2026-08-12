import type { ReferenceRecord, SearchTaxon, TaxonRecord } from "../../lib/content/schemas";
import { DesktopGate } from "./DesktopGate";
import { TopBar } from "./TopBar";

interface AtlasShellProps {
  taxon: SearchTaxon | TaxonRecord;
  taxa: SearchTaxon[];
  references: ReferenceRecord[];
}

const statusLabel = {
  reconstruction_available: "Reviewed reconstruction",
  research_available: "Research complete · reconstruction pending",
  index_only: "Index record · research pending",
} as const;

export function AtlasShell({ taxon, taxa }: AtlasShellProps) {
  const hasResearch = "summary" in taxon;

  return (
    <DesktopGate>
      <main className="atlas-screen">
        <TopBar taxa={taxa} />
        <div className="atlas-grid">
          <section aria-labelledby="specimen-heading" className="specimen-stage">
            <div className="specimen-stage__meta">
              <p className="eyebrow">Specimen workspace · exterior</p>
              <p className={`status-line status-line--${taxon.status}`}>{statusLabel[taxon.status]}</p>
            </div>
            <div className="stage-register" aria-hidden="true">
              <span>68°</span>
              <span>66°</span>
              <span>01 / 50</span>
            </div>
            <div className="archival-orbit" aria-hidden="true">
              <span className="archival-orbit__axis archival-orbit__axis--horizontal" />
              <span className="archival-orbit__axis archival-orbit__axis--vertical" />
              <span className="archival-orbit__core" />
            </div>
            <div className="specimen-title">
              <span className="specimen-title__index">TYR–001</span>
              <h1 id="specimen-heading">{taxon.commonName ?? taxon.scientificName}</h1>
              {taxon.commonName ? <p><em>{taxon.scientificName}</em></p> : null}
            </div>
            <p className="stage-note">
              {taxon.status === "reconstruction_available"
                ? "Drag to examine the reviewed exterior reconstruction."
                : "No reviewed 3D reconstruction is published for this taxon yet."}
            </p>
          </section>

          <aside aria-label={`${taxon.scientificName} research summary`} className="research-rail">
            <div className="research-rail__header">
              <p className="eyebrow">Evidence record</p>
              <span>{hasResearch ? "Version 1.0" : "Index only"}</span>
            </div>
            <div className="research-rail__body">
              {hasResearch ? (
                <>
                  <h2>What the evidence supports</h2>
                  <p>{taxon.summary}</p>
                  <dl className="fact-list">
                    <div><dt>Age</dt><dd>{taxon.temporalRange.label}</dd></div>
                    <div><dt>Diet</dt><dd>{taxon.diet}</dd></div>
                    <div><dt>Region</dt><dd>{taxon.localities[0]}</dd></div>
                    <div><dt>Claims reviewed</dt><dd>{taxon.claims.length}</dd></div>
                  </dl>
                </>
              ) : (
                <>
                  <h2>Research record pending</h2>
                  <p>
                    This taxon is searchable, but it will not receive a reconstruction until a cited
                    evidence brief and asset review are complete.
                  </p>
                </>
              )}
            </div>
            <footer className="research-rail__footer">
              <span>Sources stay attached to claims</span>
              <a href="/methodology">Read methodology</a>
            </footer>
          </aside>
        </div>
      </main>
    </DesktopGate>
  );
}
