import type { TaxonRecord } from "../content/schemas";

type Assets = TaxonRecord["assets"];

export interface ModelView {
  id: string;
  label?: string;
  url: string;
  kind: "Life illustration" | "Mounted skeleton" | "Skeletal reconstruction" | "Skeleton illustration";
  description: string;
  attribution: string;
  sourceUrl: string;
  license: string;
  licenseUrl?: string;
  adaptationUrl?: string;
  coveringClaimId?: string;
  exposure?: number;
  initialDirection?: [number, number, number];
  rotation?: [number, number, number, number];
}

export function getModelViews({ illustrativeLife, webModel, evidenceSkeleton, mintModels = [] }: Assets): ModelView[] {
  const views: ModelView[] = [];
  if (illustrativeLife) views.push({
    ...illustrativeLife,
    kind: "Life illustration",
    description: illustrativeLife.description ?? "An artist’s view of the living animal. Its colours and markings are illustrative.",
  });
  if (webModel) views.push(webModel);
  if (evidenceSkeleton) views.push({
    ...evidenceSkeleton,
    kind: "Mounted skeleton",
    description: evidenceSkeleton.description ?? "A scan of the mounted skeleton.",
  });
  views.push(...mintModels);
  const life = views.find((view) => view.kind === "Life illustration");
  const skeletons = views.filter((view) => view.kind !== "Life illustration");
  return life ? [life, ...skeletons] : skeletons;
}

export function modelKindsLabel(views: ModelView[]): string {
  return [...new Set(views.map((view) => view.kind))].join(" · ");
}
