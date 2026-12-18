"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { ModelViewOptions, ViewerRuntime } from "../../lib/specimen/types";
import { OrientationGizmo } from "./OrientationGizmo";

const sideView: [number, number, number] = [1, 0.12, 0.15];
const step = Math.PI / 12;
const orbitKeys: Partial<Record<string, [number, number]>> = {
  ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step],
};

export function handleViewKey(event: KeyboardEvent<HTMLCanvasElement>, runtime: ViewerRuntime | null) {
  if (!runtime || event.altKey || event.ctrlKey || event.metaKey) return;
  const key = event.key.toLowerCase();
  const turn = orbitKeys[event.key];
  if (!turn && key !== "q" && key !== "e") return;
  event.preventDefault();
  if (turn) runtime.orbitBy(...turn);
  else runtime.rollBy(key === "e" ? step : -step);
}

interface ModelStageProps extends ModelViewOptions {
  url: string;
  label: string;
  lifeView?: boolean;
  children?: ReactNode;
}

export function ModelStage({ url, label, lifeView = false, initialDirection = sideView, rotation, exposure = lifeView ? 1.65 : 1.05, children }: ModelStageProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const gizmo = useRef<HTMLDivElement>(null);
  const [runtime, setRuntime] = useState<ViewerRuntime | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [loaded, setLoaded] = useState<{ url: string; state: "ready" | "error" } | null>(null);
  const [rotating, setRotating] = useState(false);
  const state = unavailable ? "error" : loaded?.url === url ? loaded.state : "loading";
  const ready = state === "ready";

  useEffect(() => {
    let active = true;
    let instance: ViewerRuntime | undefined;
    async function start() {
      try {
        const { createViewerRuntime } = await import("./viewer-runtime");
        if (!active || !canvas.current) return;
        instance = createViewerRuntime(canvas.current, {
          reducedMotion: true, orientationGizmo: gizmo.current, fitToShape: true,
          onAutoRotateChange: setRotating, skeletonUrl: null, variants: {},
        });
        setRuntime(instance);
      } catch {
        if (active) setUnavailable(true);
      }
    }
    void start();
    return () => {
      active = false;
      instance?.dispose();
    };
  }, []);

  useEffect(() => {
    if (!runtime) return;
    let active = true;
    runtime.loadExterior(url, { initialDirection, rotation, exposure }).then(
      () => { if (active) setLoaded({ url, state: "ready" }); },
      () => { if (active) setLoaded({ url, state: "error" }); },
    );
    return () => { active = false; };
  }, [url, runtime, initialDirection, rotation, exposure]);

  return (
    <div className="model-stage" data-view={lifeView ? "life" : "skeleton"}>
      {children}
      <div className="model-stage__viewport">
        <canvas ref={canvas} aria-label={label} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Q E"
          onKeyDown={(event) => handleViewKey(event, ready ? runtime : null)} tabIndex={ready ? 0 : -1} />
        {state === "loading" && <p className="model-stage__status" role="status">Loading the model…</p>}
        {state === "error" && <p className="model-stage__status" role="alert"><span>The 3D model couldn’t load. <a href={url} download>Download this model</a>.</span></p>}
      </div>
      <div className="model-stage__controls" role="group" aria-label="Camera controls">
        <button disabled={!ready} onClick={() => runtime?.orbitBy(Math.PI / 8, 0)} type="button">Turn left</button>
        <button disabled={!ready} onClick={() => runtime?.orbitBy(-Math.PI / 8, 0)} type="button">Turn right</button>
        <button disabled={!ready} onClick={() => runtime?.snapView("z", false)} type="button">Top view</button>
        <button disabled={!ready} onClick={() => runtime?.resetCamera()} type="button">Reset view</button>
        <details className="model-view-angles">
          <summary>View angles</summary>
          <div className="model-view-angles__panel">
            <OrientationGizmo gizmoRef={gizmo} ready={ready}
              onOrbit={(horizontal, vertical) => runtime?.orbitBy(horizontal, vertical)}
              onRoll={(angle) => runtime?.rollBy(angle)} onSnap={(axis) => runtime?.snapView(axis)} />
            <button disabled={!ready} onClick={() => runtime?.setAutoRotate(!rotating)} type="button">
              {rotating ? "Pause rotation" : "Resume rotation"}
            </button>
          </div>
        </details>
      </div>
    </div>
  );
}
