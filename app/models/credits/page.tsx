import Link from "next/link";
import { TopBar } from "../../../components/atlas/TopBar";
import { getTaxon, listTaxa } from "../../../lib/content/repository";
import { getModelViews } from "../../../lib/specimen/model-views";

export const metadata = { title: "Model and image credits" };

export default function CreditsPage() {
  const taxa = listTaxa();
  const credits = taxa.flatMap(({ slug, scientificName }) => {
    const record = getTaxon(slug);
    return record ? getModelViews(record.assets)
      .filter(view => view.license === "CC BY 4.0")
      .map(view => ({ slug, scientificName, view })) : [];
  }).sort((a, b) => a.scientificName.localeCompare(b.scientificName));
  return <>
    <TopBar current="models" taxa={taxa} />
    <main className="atlas-container model-index" id="main-content" tabIndex={-1}>
      <h1>Model and image credits</h1>
      <p>Each gallery image shows the opening view of its model. The artists below share their work under Creative Commons Attribution 4.0. All other models and gallery images use CC0.</p>
      {credits.map(({ slug, scientificName, view }) => (
        <section className="model-source" key={view.id}>
          <h2><Link href={`/taxa/${slug}`}>{scientificName}</Link></h2>
          <p><a href={view.sourceUrl}>{view.attribution}</a> · <a href={view.licenseUrl}>{view.license}</a></p>
          <p>{view.modificationSummary}</p>
        </section>
      ))}
    </main>
  </>;
}
