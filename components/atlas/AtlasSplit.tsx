"use client";

import { type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, useRef, useState } from "react";

const MIN_RESEARCH_WIDTH = 32;
const MAX_RESEARCH_WIDTH = 56;
const DEFAULT_RESEARCH_WIDTH = 34;

export function AtlasSplit({ children, research, split }: { children: ReactNode; research: ReactNode; split: boolean }) {
  const gridRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ x: number; width: number } | null>(null);
  const [width, setWidth] = useState(DEFAULT_RESEARCH_WIDTH);

  function resizeTo(value: number) {
    setWidth(Math.min(MAX_RESEARCH_WIDTH, Math.max(MIN_RESEARCH_WIDTH, Math.round(value))));
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { x: event.clientX, width };
  }

  function drag(event: PointerEvent<HTMLDivElement>) {
    const start = dragStart.current;
    if (!start || !event.currentTarget.hasPointerCapture(event.pointerId) || !gridRef.current) return;

    const gridWidth = gridRef.current.clientWidth;
    if (gridWidth > 0) resizeTo(start.width + (100 * (start.x - event.clientX)) / gridWidth);
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const widths: Record<string, number> = {
      ArrowLeft: width + 2,
      ArrowRight: width - 2,
      Home: MIN_RESEARCH_WIDTH,
      End: MAX_RESEARCH_WIDTH,
    };
    if (!Object.hasOwn(widths, event.key)) return;

    event.preventDefault();
    resizeTo(widths[event.key]);
  }

  return (
    <div className={split ? "atlas-grid" : "atlas-grid atlas-grid--record"} ref={gridRef} style={{ "--research-width": `${width}%` } as CSSProperties}>
      {children}
      {split && <div
        aria-controls="research-pane"
        aria-label="Resize research pane"
        aria-orientation="vertical"
        aria-valuemax={MAX_RESEARCH_WIDTH}
        aria-valuemin={MIN_RESEARCH_WIDTH}
        aria-valuenow={width}
        aria-valuetext={`${width}% of workspace width`}
        className="atlas-splitter"
        onKeyDown={handleKey}
        onLostPointerCapture={() => { dragStart.current = null; }}
        onPointerDown={startDrag}
        onPointerMove={drag}
        role="separator"
        tabIndex={0}
      />}
      {research}
    </div>
  );
}
