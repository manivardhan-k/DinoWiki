import Link from "next/link";
import { TopBar } from "../../components/atlas/TopBar";
import { getTaxon, listTaxa } from "../../lib/content/repository";
import type { TaxonRecord } from "../../lib/content/schemas";
import { getModelViews, modelKindsLabel } from "../../lib/specimen/model-views";

export const metadata = { title: "3D dinosaur models" };

export default function ModelsPage() {
  const taxa = listTaxa();
  const records = taxa
    .filter(({ hasModel }) => hasModel)
    .map(({ slug }) => getTaxon(slug))
    .filter((record): record is TaxonRecord => record !== null)
    .sort((a, b) => a.scientificName.localeCompare(b.scientificName));

  return (
    <>
      <TopBar taxa={taxa} />
      <main className="atlas-container model-index" id="main-content" tabIndex={-1}>
        <h1>3D dinosaur models</h1>
        <p>{records.length} dinosaurs with interactive models. Open a record to rotate its life illustration or skeleton.</p>
        <ul>{records.map((record) => <li key={record.slug}>
          <Link href={`/taxa/${record.slug}`} prefetch={false}>
            <em>{record.scientificName}</em>
            <span>{modelKindsLabel(getModelViews(record.assets)) || "Reconstruction"}</span>
          </Link>
        </li>)}</ul>
      </main>
    </>
  );
}
