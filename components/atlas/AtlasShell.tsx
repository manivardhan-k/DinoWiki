import { ArrowDown, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { getDinoFacts } from "../../lib/content/dino-facts";
import { matchesPublication, type PublicationBinding } from "../../lib/content/publication";
import type { ReferenceRecord, SearchTaxon, TaxonRecord } from "../../lib/content/schemas";
import { getSpeciesProfile } from "../../lib/content/species-profiles";
import { getModelViews } from "../../lib/specimen/model-views";
import { ResearchPanel } from "../research/ResearchPanel";
import { SpeciesProfilePanel } from "../research/SpeciesProfilePanel";
import { SpecimenViewer } from "../specimen/SpecimenViewer";
import { TopBar } from "./TopBar";

interface AtlasShellProps {
  approval?: PublicationBinding;
  taxon: SearchTaxon | TaxonRecord;
  taxa: SearchTaxon[];
  references: ReferenceRecord[];
}

export function AtlasShell({ approval, taxon, taxa, references }: AtlasShellProps) {
  const hasResearch = "summary" in taxon;
  const facts = getDinoFacts(taxon.slug);
  const profile = getSpeciesProfile(taxon);
  const hasModel = hasResearch && (
    getModelViews(taxon.assets).length > 0 ||
    matchesPublication(taxon, approval)
  );
  return (
    <>
      <TopBar taxa={taxa} />
      <main className="atlas-container record" id="main-content" tabIndex={-1}>
        <Link href="/" className="atlas-text-link">
          <ArrowLeft size={17} aria-hidden /> Collection
        </Link>
        <section className={hasModel ? "exhibit" : "exhibit exhibit--text"} aria-labelledby="specimen-heading" id="species-summary">
          <div className="exhibit-intro">
            <h1 id="specimen-heading" className={taxon.scientificName.split(" ")[0].length > 14 ? "long-name" : undefined}>
              {taxon.scientificName}
            </h1>
            {facts && <p className="exhibit-period">{facts.period} · {facts.diet}</p>}
            {hasResearch && <p className="research-summary">{taxon.summary}</p>}
            {hasResearch ? (
              <a className="atlas-text-link" href="#research-pane">
                Read the research record <ArrowDown size={17} aria-hidden />
              </a>
            ) : (
              <p className="model-note">No 3D model is available for this dinosaur yet.</p>
            )}
          </div>
          {hasModel && (
            <div className="exhibit-media">
              <SpecimenViewer approval={approval} key={taxon.slug} taxon={taxon} />
            </div>
          )}
        </section>
        {hasResearch ? (
          <ResearchPanel approval={approval} references={references} taxon={taxon} />
        ) : profile ? (
          <SpeciesProfilePanel profile={profile} scientificName={taxon.scientificName} />
        ) : (
          <aside aria-label={`${taxon.scientificName} research summary`} className="research-rail" id="research-pane">
            <div className="research-rail__body">
              <h2>Research record pending</h2>
              <p>This dinosaur has an index entry. A cited fossil record is still being prepared.</p>
              <a className="atlas-text-link" href="/methodology">Read the methodology</a>
            </div>
          </aside>
        )}
      </main>
    </>
  );
}
