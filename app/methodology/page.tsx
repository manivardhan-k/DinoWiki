import type { Metadata } from "next";
import Link from "next/link";
import { AtlasPageContent } from "../../components/atlas/AtlasPageContent";
import { TopBar } from "../../components/atlas/TopBar";
import { listTaxa } from "../../lib/content/repository";

export const metadata: Metadata = {
  title: "Scientific methodology",
  description: "How DinoWiki separates fossil evidence, inference, uncertainty, and plausible reconstruction choices.",
};

const evidenceClasses = [
  {
    name: "Direct fossil evidence",
    description: "Anatomy or surface features preserved in fossils assigned to the taxon, with the sampled body region stated.",
  },
  {
    name: "Phylogenetic inference",
    description: "A feature inferred from close relatives or the animal’s position in the evolutionary tree, not directly preserved in this taxon.",
  },
  {
    name: "Biomechanical inference",
    description: "Posture, mass, or motion constrained through geometry, physical modeling, comparative anatomy, or engineering analysis.",
  },
  {
    name: "Plausible reconstruction",
    description: "A choice compatible with current evidence but not uniquely determined by it—often color, fine pattern, or unsampled soft tissue.",
  },
  {
    name: "Disputed interpretation",
    description: "A published reconstruction choice for which consequential competing interpretations remain active.",
  },
] as const;

export default function MethodologyPage() {
  return (
    <>
      <TopBar current="methodology" taxa={listTaxa()} />
      <AtlasPageContent className="methodology-page">
        <header className="methodology-hero">
          <h1>A reconstruction is an argument, not a photograph.</h1>
          <p>
            DinoWiki is a working name for this atlas. The project publishes what the evidence supports,
            identifies what must be inferred, and leaves a specimen model unpublished until its scientific
            brief, asset provenance, and implementation agree.
          </p>
        </header>

        <section aria-labelledby="evidence-classes" className="methodology-section">
          <h2 id="evidence-classes">Five evidence classes</h2>
          <div className="methodology-definitions">
            {evidenceClasses.map((evidenceClass) => (
              <article key={evidenceClass.name}>
                <h3>{evidenceClass.name}</h3>
                <p>{evidenceClass.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="confidence" className="methodology-section methodology-section--split">
          <div>
            <h2 id="confidence">Confidence is visible</h2>
          </div>
          <div>
            <p><strong>High</strong> means several strong constraints converge or direct evidence is clear.</p>
            <p><strong>Medium</strong> means the decision is supported but materially dependent on assumptions or incomplete sampling.</p>
            <p><strong>Low</strong> means the choice is plausible, weakly constrained, or one of several defensible alternatives.</p>
            <p>Confidence applies to a specific claim—not to a whole animal, publication, or researcher.</p>
          </div>
        </section>

        <section aria-labelledby="publication-gates" className="methodology-section">
          <h2 id="publication-gates">Three publication states</h2>
          <ol className="publication-gates">
            <li><strong>Indexed</strong><span>A discoverable taxonomic record; research and model are pending.</span></li>
            <li><strong>Research available</strong><span>A cited dossier exists; no 3D claim is made until a reviewed asset exists.</span></li>
            <li><strong>Reconstruction available</strong><span>The exterior asset, manifest, license, provenance, and evidence brief have passed automated and editorial checks.</span></li>
          </ol>
        </section>

        <section aria-labelledby="sources-updates" className="methodology-section methodology-section--split">
          <div>
            <h2 id="sources-updates">Sources and updates</h2>
          </div>
          <div>
            <p>
              Claims link to papers, museum records, institutional pages, or paleontological databases.
              DOI destinations are preferred for papers. Wikipedia can help discovery, but it is not the final
              evidentiary source for reconstruction decisions.
            </p>
            <p>
              Each claim carries a review date; each taxon record carries a semantic version. New research can
              change a claim, its confidence, a visible feature, or the publication status without rewriting the past silently.
            </p>
          </div>
        </section>

        <section aria-labelledby="public-research" className="methodology-section methodology-section--split">
          <div>
            <h2 id="public-research">How Ask DinoWiki researches a question</h2>
          </div>
          <div>
            <p>
              Ask checks the atlas, indexed studies and saved research first. For unanswered questions it can send a
              dinosaur name and topic keywords to the Natural History Museum, Paleobiology Database, Europe PMC
              and Wikipedia. It saves relevant passages locally, then selects a fact or excerpt with a source and date.
            </p>
            <p>
              You decide whether to save a page for a new dinosaur. DinoWiki checks the name against a museum or
              fossil database first. Public results and saved pages haven’t been reviewed for the atlas.
              If a search comes up short, other research may still exist.
            </p>
          </div>
        </section>

        <section aria-labelledby="mesh-limits" className="methodology-section methodology-section--split">
          <div>
            <h2 id="mesh-limits">What the models show</h2>
          </div>
          <div>
            <p>
              Each 3D view opens with a full-body illustration of the living animal. We only include a skeleton
              as a second view when we have a complete reconstruction. Other profiles go straight to the research record.
            </p>
            <p>
              Colours, posture and soft tissues are often inferred. Some illustrations use AI-generated
              shapes or textures. We check the models from several angles. Their anatomy has not been
              independently reviewed by a specialist.
            </p>
          </div>
        </section>

        <section aria-labelledby="corrections" className="methodology-section methodology-section--split">
          <div>
            <h2 id="corrections">Corrections remain visible</h2>
          </div>
          <div>
            <p>
              A correction updates the source-backed claim or asset manifest, advances the record version,
              and records a new review date. A model can return to research-only status when new evidence makes
              its current anatomy misleading.
            </p>
            <p>
              The correction path is the same whether an issue comes from a paper, museum record, curator,
              paleontologist, or careful reader: identify the affected claim, attach the stronger source,
              revise the brief, and re-run the publication gates.
            </p>
          </div>
        </section>

        <footer className="methodology-footer">
          <p>Current protocol reviewed 2026-08-12.</p>
          <Link href="/taxa/tyrannosaurus-rex">Examine the first evidence record</Link>
        </footer>
      </AtlasPageContent>
    </>
  );
}
