import { matchesPublication, type PublicationBinding } from "../../lib/content/publication";
import type { ReferenceRecord, SearchTaxon, TaxonRecord } from "../../lib/content/schemas";
import { getSpeciesProfile } from "../../lib/content/species-profiles";
import { getModelViews } from "../../lib/specimen/model-views";
import { ResearchPanel } from "../research/ResearchPanel";
import { ResearchSectionHighlight } from "../research/ResearchSectionHighlight";
import { SpeciesProfilePanel } from "../research/SpeciesProfilePanel";
import { SpecimenViewer } from "../specimen/SpecimenViewer";
import { AtlasSplit } from "./AtlasSplit";
import { TopBar } from "./TopBar";

interface AtlasShellProps {
  approval?: PublicationBinding;
  taxon: SearchTaxon | TaxonRecord;
  taxa: SearchTaxon[];
  references: ReferenceRecord[];
}

export function AtlasShell({ approval, taxon, taxa, references }: AtlasShellProps) {
  const hasResearch = "summary" in taxon;
  const profile = getSpeciesProfile(taxon);
  const hasModel = hasResearch && (
    getModelViews(taxon.assets).length > 0 ||
    matchesPublication(taxon, approval)
  );

  return (
    <>
      <TopBar taxa={taxa} />
      <ResearchSectionHighlight />
      <main className="atlas-screen" id="main-content" tabIndex={-1}>
        <AtlasSplit split={hasModel} research={hasResearch ? (
          <ResearchPanel approval={approval} references={references} taxon={taxon} />
        ) : profile ? (
          <SpeciesProfilePanel slug={taxon.slug} profile={profile} scientificName={taxon.scientificName} />
        ) : (
          <aside aria-label={`${taxon.scientificName} research summary`} className="research-rail" id="research-pane">
            <div className="research-rail__body">
              <h2>Research record pending</h2>
              <p>This dinosaur has an index entry. A cited fossil record is still being prepared.</p>
              <a className="atlas-text-link" href="/methodology">Read the methodology</a>
            </div>
          </aside>
        )}>
          <section aria-labelledby="specimen-heading" className="specimen-stage">
            <div className="specimen-stage__meta">
              <h1 className="stage-taxon-name" id="specimen-heading"><em>{taxon.scientificName}</em></h1>
              {hasModel && <a className="atlas-text-link specimen-stage__jump" href="#research-pane">Read the research record</a>}
            </div>
            {hasModel ? <SpecimenViewer approval={approval} key={taxon.slug} taxon={taxon} /> : (
              <p className="specimen-stage__note">No 3D model is available for this dinosaur yet.</p>
            )}
          </section>
        </AtlasSplit>
      </main>
    </>
  );
}
