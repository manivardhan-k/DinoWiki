import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AtlasShell } from "../../../components/atlas/AtlasShell";
import { getReferences, getTaxon, listTaxa } from "../../../lib/content/repository";

interface TaxonPageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return listTaxa().map((taxon) => ({ slug: taxon.slug }));
}

export async function generateMetadata({ params }: TaxonPageProps): Promise<Metadata> {
  const { slug } = await params;
  const taxon = listTaxa().find((candidate) => candidate.slug === slug);
  if (!taxon) return {};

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
  const indexedTaxon = listTaxa().find((taxon) => taxon.slug === slug);
  if (!indexedTaxon) notFound();

  const record = getTaxon(slug);
  const taxon = record ?? indexedTaxon;
  const references = record ? getReferences(record.referenceIds) : [];

  return <AtlasShell references={references} taxa={listTaxa()} taxon={taxon} />;
}
