import type { Metadata } from "next";
import Link from "next/link";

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
    <main className="methodology-page">
      <header className="methodology-hero">
        <Link href="/taxa/tyrannosaurus-rex">← Return to atlas</Link>
        <p className="eyebrow">Scientific protocol · version 1.0</p>
        <h1>A reconstruction is an argument, not a photograph.</h1>
        <p>
          DinoWiki publishes what the evidence supports, identifies what must be inferred, and leaves
          a specimen model unpublished until its scientific brief, asset provenance, and implementation agree.
        </p>
      </header>

      <section aria-labelledby="evidence-classes" className="methodology-section">
        <p className="section-number">01</p>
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
          <p className="section-number">02</p>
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
        <p className="section-number">03</p>
        <h2 id="publication-gates">Three publication states</h2>
        <ol className="publication-gates">
          <li><strong>Indexed</strong><span>A discoverable taxonomic record; research and model are pending.</span></li>
          <li><strong>Research available</strong><span>A cited dossier exists; no 3D claim is made until a reviewed asset exists.</span></li>
          <li><strong>Reconstruction available</strong><span>The exterior asset, manifest, license, provenance, and evidence brief have passed automated and editorial checks.</span></li>
        </ol>
      </section>

      <section aria-labelledby="sources-updates" className="methodology-section methodology-section--split">
        <div>
          <p className="section-number">04</p>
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

      <footer className="methodology-footer">
        <p>Current protocol reviewed 2026-08-11.</p>
        <Link href="/taxa/tyrannosaurus-rex">Examine the first evidence record</Link>
      </footer>
    </main>
  );
}
