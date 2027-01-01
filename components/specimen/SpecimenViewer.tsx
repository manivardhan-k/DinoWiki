"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { PublicationBinding } from "../../lib/content/publication";
import type { TaxonRecord } from "../../lib/content/schemas";
import { deriveViewerCapabilities } from "../../lib/specimen/capabilities";
import { getModelViews, type ModelView } from "../../lib/specimen/model-views";
import type { ViewAxis, ViewerCapabilities, ViewerRuntime } from "../../lib/specimen/types";
import { OrientationGizmo } from "./OrientationGizmo";
import { ViewerControls } from "./ViewerControls";
import { handleViewKey, ModelStage } from "./ModelStage";

export function SpecimenViewer({ taxon, approval }: { taxon: TaxonRecord; approval?: PublicationBinding }) {
  const capabilities = deriveViewerCapabilities(taxon, approval);
  const views = getModelViews(taxon.assets);
  if (views.length && !capabilities.hasReviewedExterior) {
    return <AtlasModelViewer taxon={taxon} views={views} />;
  }
  return <ReconstructionViewer taxon={taxon} capabilities={capabilities} />;
}

function AtlasModelViewer({ taxon, views }: { taxon: TaxonRecord; views: ModelView[] }) {
  const [selectedId, setSelectedId] = useState(views[0].id);
  const selectedIndex = Math.max(0, views.findIndex((item) => item.id === selectedId));
  const view = views[selectedIndex];
  return (
    <figure className="atlas-model">
      <ModelStage
        url={view.url}
        previewUrl={selectedIndex === 0 ? `/gallery/${taxon.slug}.webp` : undefined}
        label={`${taxon.scientificName} 3D model`}
        lifeView={view.kind === "Life illustration"}
        initialDirection={view.initialDirection}
        rotation={view.rotation}
        exposure={view.exposure}
      >
        {views.length > 1 && (
          <div className="model-stage__switch">
            <div
              aria-label="Specimen appearance"
              className="model-stage__segments"
              role="group"
              style={{ "--segment-count": views.length, "--segment-offset": `${selectedIndex * 100}%` } as CSSProperties}
            >
              {views.map((option) => (
                <button
                  aria-pressed={option.id === view.id}
                  key={option.id}
                  onClick={() => setSelectedId(option.id)}
                  type="button"
                >
                  {views.some((other) => other.id !== option.id && other.kind === option.kind) && option.label
                    ? option.label
                    : option.kind}
                </button>
              ))}
            </div>
          </div>
        )}
      </ModelStage>
      <figcaption aria-live="polite">
        <p>{view.kind.endsWith("illustration") && <strong>{view.kind}. </strong>}{view.description} {view.coveringClaimId && <a href={`#claim-${view.coveringClaimId}`}>Skin evidence</a>}</p>
        {view.license === "CC BY 4.0" && (
          <p className="model-credit">
            <a href={view.sourceUrl} target="_blank" rel="noreferrer">{view.attribution}</a>
            {" · "}<a href={view.licenseUrl} target="_blank" rel="noreferrer">{view.license}</a>
            {" · "}{view.modificationSummary}
          </p>
        )}
      </figcaption>
    </figure>
  );
}

function ReconstructionViewer({ taxon, capabilities }: { taxon: TaxonRecord; capabilities: ViewerCapabilities }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gizmoRef = useRef<HTMLDivElement>(null);
  const runtimeRef = useRef<ViewerRuntime | null>(null);
  const [rotating, setRotating] = useState(true);
  const [skeletonVisible, setSkeletonVisible] = useState(false);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "ready" | "error">(
    capabilities.hasReviewedExterior ? "loading" : "idle",
  );

  useEffect(() => {
    const exterior = capabilities.hasReviewedExterior ? taxon.assets.exterior : null;
    if (!exterior || !canvasRef.current) {
      return;
    }

    let cancelled = false;
    let runtime: ViewerRuntime | null = null;

    async function startViewer() {
      try {
        setLoadState("loading");
        const { createViewerRuntime } = await import("./viewer-runtime");
        if (cancelled || !canvasRef.current || !exterior) return;

        const reducedMotion =
          typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        runtime = createViewerRuntime(canvasRef.current, {
          reducedMotion,
          orientationGizmo: gizmoRef.current,
          onAutoRotateChange: setRotating,
          skeletonUrl: taxon.assets.skeleton?.url ?? null,
          variants: Object.fromEntries(taxon.assets.colorVariants.map((variant) => [variant.id, variant.textureUrl])),
        });
        runtimeRef.current = runtime;
        setRotating(!reducedMotion);
        await runtime.loadExterior(exterior.url, { expectedSha256: exterior.sha256 });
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

  function orbitBy(horizontal: number, vertical: number) {
    runtimeRef.current?.orbitBy(horizontal, vertical);
  }

  const orientationGizmo = (
    <OrientationGizmo
      gizmoRef={gizmoRef}
      onOrbit={orbitBy}
      onRoll={(angle) => runtimeRef.current?.rollBy(angle)}
      onSnap={(axis: ViewAxis) => runtimeRef.current?.snapView(axis)}
      ready={loadState === "ready"}
    />
  );

  if (!capabilities.hasReviewedExterior) {
    return (
      <div className="viewer-pending" role="status">
        <div className="viewer-pending__copy">
          <h2>3D reconstruction pending</h2>
          <p>
            Read the fossil evidence and references in the research record.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="specimen-viewer">
      <canvas
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Q E"
        aria-label={`Interactive reviewed reconstruction of ${taxon.scientificName}`}
        className="specimen-viewer__canvas"
        onKeyDown={(event) => handleViewKey(event, loadState === "ready" ? runtimeRef.current : null)}
        ref={canvasRef}
        tabIndex={loadState === "ready" ? 0 : -1}
      />
      {orientationGizmo}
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
        onRotationChange={(enabled) => runtimeRef.current?.setAutoRotate(enabled)}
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
