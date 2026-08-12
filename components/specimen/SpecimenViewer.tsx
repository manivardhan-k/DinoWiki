"use client";

import { useEffect, useRef, useState } from "react";
import type { TaxonRecord } from "../../lib/content/schemas";
import { deriveViewerCapabilities } from "../../lib/specimen/capabilities";
import type { ViewerRuntime } from "../../lib/specimen/types";
import { ViewerControls } from "./ViewerControls";

export function SpecimenViewer({ taxon }: { taxon: TaxonRecord }) {
  const capabilities = deriveViewerCapabilities(taxon.assets);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runtimeRef = useRef<ViewerRuntime | null>(null);
  const [rotating, setRotating] = useState(true);
  const [skeletonVisible, setSkeletonVisible] = useState(false);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    if (!capabilities.hasReviewedExterior || !taxon.assets.exterior || !canvasRef.current) {
      return;
    }

    let cancelled = false;
    let runtime: ViewerRuntime | null = null;

    async function startViewer() {
      try {
        const { createViewerRuntime } = await import("./viewer-runtime");
        if (cancelled || !canvasRef.current || !taxon.assets.exterior) return;

        runtime = createViewerRuntime(canvasRef.current, {
          reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          skeletonUrl: taxon.assets.skeleton?.url ?? null,
          variants: Object.fromEntries(
            taxon.assets.colorVariants.map((variant) => [variant.id, variant.textureUrl]),
          ),
        });
        runtimeRef.current = runtime;
        await runtime.loadExterior(taxon.assets.exterior.url);
        if (!cancelled) setLoadState("ready");
      } catch {
        if (!cancelled) setLoadState("error");
      }
    }

    void startViewer();
    return () => {
      cancelled = true;
      runtime?.dispose();
      if (runtimeRef.current === runtime) runtimeRef.current = null;
    };
  }, [capabilities.hasReviewedExterior, taxon.assets]);

  if (!capabilities.hasReviewedExterior) {
    return (
      <div className="viewer-pending" role="status">
        <div aria-hidden="true" className="viewer-pending__graphic">
          <svg viewBox="0 0 640 400">
            <ellipse cx="330" cy="201" fill="none" rx="238" ry="128" />
            <ellipse cx="330" cy="201" fill="none" rx="177" ry="83" />
            <path d="M70 254 C163 192 212 151 327 163 S493 260 586 181" />
            <path d="M111 145 C210 230 291 269 419 231 S533 135 578 110" />
            <line x1="330" x2="330" y1="36" y2="364" />
            <line x1="48" x2="612" y1="201" y2="201" />
            <circle cx="330" cy="201" r="5" />
            <circle cx="210" cy="177" r="3" />
            <circle cx="452" cy="221" r="3" />
          </svg>
        </div>
        <div className="viewer-pending__copy">
          <p className="eyebrow">Research record available</p>
          <h2>Reviewed 3D reconstruction is in production.</h2>
          <p>
            This abstract placeholder visualization is not a dinosaur reconstruction. The model will
            appear only after its anatomy, provenance, license, and evidence brief pass review.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="specimen-viewer">
      <canvas
        aria-label={`Interactive reviewed reconstruction of ${taxon.scientificName}`}
        className="specimen-viewer__canvas"
        ref={canvasRef}
      />
      {loadState === "loading" ? (
        <p className="viewer-message" role="status">Loading reviewed reconstruction…</p>
      ) : null}
      {loadState === "error" ? (
        <p className="viewer-message viewer-message--error" role="alert">
          The reviewed model could not be displayed. The scientific record remains available.
        </p>
      ) : null}
      <ViewerControls
        capabilities={capabilities}
        colorVariants={taxon.assets.colorVariants}
        onReset={() => runtimeRef.current?.resetCamera()}
        onRotationChange={(enabled) => {
          runtimeRef.current?.setAutoRotate(enabled);
          setRotating(enabled);
        }}
        onSkeletonChange={(visible) => {
          void runtimeRef.current?.setSkeletonVisible(visible);
          setSkeletonVisible(visible);
        }}
        onVariantChange={(variantId) => {
          void runtimeRef.current?.setVariant(variantId);
        }}
        rotating={rotating}
        skeletonVisible={skeletonVisible}
      />
    </div>
  );
}
