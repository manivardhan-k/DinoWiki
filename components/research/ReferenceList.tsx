import type { ReferenceRecord } from "../../lib/content/schemas";

function shortAuthor(reference: ReferenceRecord): string {
  const firstAuthor = reference.authors[0];
  const words = firstAuthor.trim().split(/\s+/);
  const surname = words.at(-1) ?? firstAuthor;
  return reference.authors.length > 1 ? `${surname} et al.` : firstAuthor;
}

export function ReferenceList({ references }: { references: ReferenceRecord[] }) {
  return (
    <ol className="reference-list">
      {references.map((reference) => (
        <li key={reference.id}>
          <span className="reference-list__type">{reference.type}</span>
          <a
            href={reference.doi ? `https://doi.org/${reference.doi}` : reference.url}
            rel="noreferrer"
            target="_blank"
          >
            <strong>{shortAuthor(reference)}{reference.year === null ? "" : ` (${reference.year})`}</strong>
            <span>{reference.title}</span>
          </a>
          {reference.doi ? <small>DOI {reference.doi}</small> : null}
        </li>
      ))}
    </ol>
  );
}
