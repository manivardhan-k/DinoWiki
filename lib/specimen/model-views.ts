import type { TaxonRecord } from "../content/schemas";

type Assets = TaxonRecord["assets"];

export type ModelView = NonNullable<Assets["models"]>[number];

export function getModelViews({ models }: Assets): ModelView[] {
  // Frozen dossiers can still mention retired scans. Only the validated catalog supplies public views.
  return models ?? [];
}

export function modelKindsLabel(views: ModelView[]): string {
  return [...new Set(views.map((view) => view.kind))].join(" · ");
}
