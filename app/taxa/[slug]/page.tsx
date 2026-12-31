import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublicationApproval } from "../../../lib/reconstruction/repository";
import { AtlasShell } from "../../../components/atlas/AtlasShell";
import { getReferences, getTaxon, listTaxa } from "../../../lib/content/repository";
import { getSpeciesDescription } from "../../../lib/content/species-descriptions";

interface TaxonPageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return listTaxa({ includeArchived: true }).map((taxon) => ({ slug: taxon.slug }));
}

export async function generateMetadata({ params }: TaxonPageProps): Promise<Metadata> {
  const { slug } = await params;
  const taxon = listTaxa({ includeArchived: true }).find((candidate) => candidate.slug === slug);
  if (!taxon) return {};

  if (getSpeciesDescription(taxon)) {
    return {
      title: taxon.scientificName,
      description: `${taxon.scientificName} fossil catalog profile with taxonomic and specimen data from the Paleobiology Database.`,
    };
  }

  return {
    title: taxon.scientificName,
    description:
      taxon.status === "index_only"
        ? `${taxon.scientificName} taxonomic index record. Scientific dossier and reconstruction pending.`
        : `Evidence-backed scientific record for ${taxon.scientificName}.`,
  };
}

export default async function TaxonPage({ params }: TaxonPageProps) {
  const { slug } = await params;
  const indexedTaxon = listTaxa({ includeArchived: true }).find((taxon) => taxon.slug === slug);
  if (!indexedTaxon) notFound();

  const record = getTaxon(slug);
  const taxon = record ?? indexedTaxon;
  const references = record ? getReferences(record.referenceIds) : [];

  const approval = taxon.status === "reconstruction_available" ? await getPublicationApproval(slug) : undefined;
  return <AtlasShell approval={approval} references={references} taxa={listTaxa()} taxon={taxon} />;
}
