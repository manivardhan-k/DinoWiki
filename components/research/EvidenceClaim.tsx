import type { EvidenceClaim as EvidenceClaimRecord, ReferenceRecord } from "../../lib/content/schemas";

const evidenceLabels = {
  direct: "Direct fossil evidence",
  phylogenetic_inference: "Phylogenetic inference",
  biomechanical_inference: "Biomechanical inference",
  plausible: "Plausible reconstruction",
  disputed: "Disputed interpretation",
} as const;

const confidenceLabels = {
  high: "High confidence",
  medium: "Medium confidence",
  low: "Low confidence",
} as const;

interface EvidenceClaimProps {
  claim: EvidenceClaimRecord;
  referenceMap: Map<string, ReferenceRecord>;
}

export function EvidenceClaim({ claim, referenceMap }: EvidenceClaimProps) {
  const references = claim.referenceIds.map((id) => referenceMap.get(id)).filter(Boolean) as ReferenceRecord[];

  return (
    <article className="evidence-claim" id={`claim-${claim.id}`}>
      <header className="evidence-claim__header">
        <h3>{claim.topic}</h3>
        <span className="claim-review-date">Reviewed {claim.reviewedAt}</span>
      </header>
      <p className="evidence-claim__statement">{claim.claim}</p>
      {claim.topic.toLocaleLowerCase() === "color" ? (
        <p className="color-caveat">
          Plausible palette; fossil pigment evidence is not available for this animal.
        </p>
      ) : null}
      <div className="evidence-badges" aria-label="Evidence assessment">
        <span className={`evidence-badge evidence-badge--${claim.confidence}`}>
          {confidenceLabels[claim.confidence]}
        </span>
        <span className="evidence-badge">{evidenceLabels[claim.evidenceClass]}</span>
      </div>
      {claim.competingInterpretation ? (
        <div className="competing-view">
          <strong>Limits and competing view</strong>
          <p>{claim.competingInterpretation}</p>
        </div>
      ) : null}
      <footer className="claim-sources" aria-label={`${claim.topic} sources`}>
        <span>Sources</span>
        {references.map((reference) => (
          <a
            aria-label={`Open source: ${reference.title}`}
            href={reference.doi ? `https://doi.org/${reference.doi}` : reference.url}
            key={reference.id}
            rel="noreferrer"
            target="_blank"
          >
            [{claim.referenceIds.indexOf(reference.id) + 1}]
          </a>
        ))}
      </footer>
    </article>
  );
}
