export interface ViewerCapabilities {
  hasReviewedExterior: boolean;
  canShowSkeleton: boolean;
  canChangeColor: boolean;
  hasHotspots: boolean;
}

export type ViewAxis = "x" | "-x" | "y" | "-y" | "z" | "-z";

export interface ModelViewOptions {
  expectedSha256?: string;
  initialDirection?: [number, number, number];
  rotation?: [number, number, number, number];
  exposure?: number;
}

export interface ViewerRuntime {
  loadExterior(url: string, view?: ModelViewOptions): Promise<void>;
  orbitBy(horizontal: number, vertical: number): void;
  rollBy(angle: number): void;
  snapView(axis: ViewAxis, toggleOpposite?: boolean): void;
  setAutoRotate(enabled: boolean): void;
  setVariant(variantId: string): Promise<void>;
  setSkeletonVisible(visible: boolean): Promise<void>;
  setPointCloud(enabled: boolean): void;
  resetCamera(): void;
  dispose(): void;
}

export interface ViewerRuntimeOptions {
  reducedMotion: boolean;
  orientationGizmo: HTMLElement | null;
  initialDirection?: [number, number, number];
  fitToShape?: boolean;
  exposure?: number;
  onAutoRotateChange: (enabled: boolean) => void;
  skeletonUrl: string | null;
  variants: Record<string, string>;
}
