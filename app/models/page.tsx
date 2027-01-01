import Image from "next/image";
import Link from "next/link";
import { Box } from "lucide-react";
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

  const animals = records.filter(record => getModelViews(record.assets).some(view => view.kind === "Life illustration")).length;
  const skeletons = records.filter(record => getModelViews(record.assets).some(view => view.kind !== "Life illustration")).length;

  return (
    <>
      <TopBar current="models" taxa={taxa} />
      <main className="atlas-container model-index" id="main-content" tabIndex={-1}>
        <h1>3D dinosaur models</h1>
        <p>Explore {animals} life illustrations.{skeletons > 0 && ` Also available with skeletons for ${skeletons} species.`} <Link href="/models/credits">Model and image credits</Link></p>
        <ul>{records.map(record => {
          const views = getModelViews(record.assets);
          const indexLabel = modelKindsLabel(views) || "Reconstruction";
          return (
            <li key={record.slug}>
              <Link href={`/taxa/${record.slug}`} prefetch={false}>
                {views.length > 0 ? (
                  <Image src={`/gallery/${record.slug}.webp`} alt="" width={98} height={68} unoptimized />
                ) : (
                  <div className="model-index__placeholder"><Box aria-hidden size={27} strokeWidth={1.3} /></div>
                )}
                <em>{record.scientificName}</em>
                <span>{indexLabel}</span>
              </Link>
            </li>
          );
        })}</ul>
      </main>
    </>
  );
}
