import type { ReferenceRecord, SearchTaxon, TaxonRecord } from "../../lib/content/schemas";
import { ResearchPanel } from "../research/ResearchPanel";
import { SpecimenViewer } from "../specimen/SpecimenViewer";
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

export function AtlasShell({ taxon, taxa, references }: AtlasShellProps) {
  const hasResearch = "summary" in taxon;
  const hasEvidenceSkeleton = hasResearch && Boolean(taxon.assets.evidenceSkeleton);
  const taxonPosition = taxa.findIndex((item) => item.slug === taxon.slug) + 1;
  const registerPosition = `${String(taxonPosition).padStart(2, "0")} / ${String(taxa.length).padStart(2, "0")}`;

  return (
    <DesktopGate>
      <main className="atlas-screen" id="main-content" tabIndex={-1}>
        <TopBar taxa={taxa} />
        <div className="atlas-grid">
          <section aria-labelledby="specimen-heading" className="specimen-stage">
            <div className="specimen-stage__meta">
              <div>
                <p className="eyebrow">
                  Specimen workspace · {hasEvidenceSkeleton && taxon.status !== "reconstruction_available"
                    ? "skeletal evidence"
                    : "exterior"}
                </p>
                <h1 className="stage-taxon-name" id="specimen-heading"><em>{taxon.scientificName}</em></h1>
              </div>
              <p className={`status-line status-line--${taxon.status}`}>{statusLabel[taxon.status]}</p>
            </div>
            <div className="stage-register" aria-hidden="true">
              <span>{hasResearch ? `${taxon.temporalRange.maxMa} Ma` : "INDEX"}</span>
              <span>{hasResearch ? `${taxon.temporalRange.minMa} Ma` : "PENDING"}</span>
              <span>{registerPosition}</span>
            </div>
            {hasResearch ? (
              <SpecimenViewer taxon={taxon} />
            ) : (
              <>
                <div className="archival-orbit" aria-hidden="true">
                  <span className="archival-orbit__axis archival-orbit__axis--horizontal" />
                  <span className="archival-orbit__axis archival-orbit__axis--vertical" />
                  <span className="archival-orbit__core" />
                </div>
                <div className="specimen-title">
                  <span className="specimen-title__index">INDEX / {taxonPosition}</span>
                  <h2>{taxon.commonName ?? taxon.scientificName}</h2>
                  {taxon.commonName ? <p><em>{taxon.scientificName}</em></p> : null}
                </div>
                <p className="stage-note">
                  No reviewed 3D reconstruction is published for this taxon yet.
                </p>
              </>
            )}
          </section>

          {hasResearch ? (
            <ResearchPanel references={references} taxon={taxon} />
          ) : (
            <aside aria-label={`${taxon.scientificName} research summary`} className="research-rail">
              <div className="research-rail__header">
                <p className="eyebrow">Evidence record</p>
                <span>Index only</span>
              </div>
              <div className="research-rail__body">
                <h2>Research record pending</h2>
                <p>
                  This taxon is searchable, but it will not receive a reconstruction until a cited
                  evidence brief and asset review are complete.
                </p>
              </div>
              <footer className="research-rail__footer">
                <span>Sources stay attached to claims</span>
                <a href="/methodology">Read methodology</a>
              </footer>
            </aside>
          )}
        </div>
      </main>
    </DesktopGate>
  );
}
