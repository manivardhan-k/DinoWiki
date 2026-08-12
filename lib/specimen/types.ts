export interface ViewerCapabilities {
  hasReviewedExterior: boolean;
  canShowSkeleton: boolean;
  canExploreEvidenceSkeleton: boolean;
  canChangeColor: boolean;
  hasHotspots: boolean;
}

export interface ViewerRuntime {
  loadExterior(url: string): Promise<void>;
  loadEvidenceSkeleton(url: string): Promise<void>;
  setAutoRotate(enabled: boolean): void;
  setVariant(variantId: string): Promise<void>;
  setSkeletonVisible(visible: boolean): Promise<void>;
  resetCamera(): void;
  dispose(): void;
}

export interface ViewerRuntimeOptions {
  reducedMotion: boolean;
  skeletonUrl: string | null;
  variants: Record<string, string>;
}
