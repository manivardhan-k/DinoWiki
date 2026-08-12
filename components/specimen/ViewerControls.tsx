"use client";

import type { ColorVariant } from "../../lib/content/schemas";
import type { ViewerCapabilities } from "../../lib/specimen/types";

interface ViewerControlsProps {
  capabilities: ViewerCapabilities;
  colorVariants: ColorVariant[];
  rotating: boolean;
  skeletonVisible: boolean;
  onReset: () => void;
  onRotationChange: (enabled: boolean) => void;
  onSkeletonChange: (visible: boolean) => void;
  onVariantChange: (variantId: string) => void;
}

export function ViewerControls({
  capabilities,
  colorVariants,
  rotating,
  skeletonVisible,
  onReset,
  onRotationChange,
  onSkeletonChange,
  onVariantChange,
}: ViewerControlsProps) {
  return (
    <div aria-label="Specimen viewer controls" className="viewer-controls" role="group">
      <button onClick={onReset} type="button">Reset view</button>
      <button onClick={() => onRotationChange(!rotating)} type="button">
        {rotating ? "Pause rotation" : "Resume rotation"}
      </button>
      {capabilities.canShowSkeleton ? (
        <button
          aria-pressed={skeletonVisible}
          onClick={() => onSkeletonChange(!skeletonVisible)}
          type="button"
        >
          {skeletonVisible ? "Hide skeleton" : "Show skeleton"}
        </button>
      ) : null}
      {capabilities.canChangeColor ? (
        <label>
          <span>Color variant</span>
          <select
            aria-label="Color variant"
            defaultValue=""
            onChange={(event) => onVariantChange(event.target.value)}
          >
            <option value="">Base material</option>
            {colorVariants.map((variant) => (
              <option key={variant.id} value={variant.id}>{variant.label}</option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  );
}
