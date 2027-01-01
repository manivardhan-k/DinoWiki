import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AtlasPageContent } from "../../../components/atlas/AtlasPageContent";
import { TopBar } from "../../../components/atlas/TopBar";
import { SavedPage } from "../../../components/research/SavedPage";
import { listTaxa } from "../../../lib/content/repository";

export const metadata: Metadata = { title: "Saved research", robots: { index: false } };

export default async function ResearchPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z]{2,38}(?:-[a-z]{2,38})?$/.test(slug)) notFound();
  return <>
    <TopBar current="dinosaurs" taxa={listTaxa()} />
    <AtlasPageContent className="atlas-container record">
      <SavedPage key={slug} slug={slug} />
    </AtlasPageContent>
  </>;
}

