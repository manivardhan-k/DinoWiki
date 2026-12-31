import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent, type Ref } from "react";
import type { ViewAxis } from "../../lib/specimen/types";

const views = [
  { axis: "x", marker: "X", label: "View from +X" },
  { axis: "-x", marker: "−X", label: "View from −X" },
  { axis: "y", marker: "Y", label: "View from +Y" },
  { axis: "-y", marker: "−Y", label: "View from −Y" },
  { axis: "z", marker: "Z", label: "Top view (+Z)" },
  { axis: "-z", marker: "−Z", label: "Bottom view (−Z)" },
] as const;

interface OrientationGizmoProps {
  gizmoRef: Ref<HTMLDivElement>;
  ready: boolean;
  onOrbit: (horizontal: number, vertical: number) => void;
  onRoll: (angle: number) => void;
  onSnap: (axis: ViewAxis) => void;
}

export function OrientationGizmo({ gizmoRef, ready, onOrbit, onRoll, onSnap }: OrientationGizmoProps) {
  const pointer = useRef<{
    id: number;
    x: number;
    y: number;
    rollCenter?: { x: number; y: number };
  } | null>(null);
  const rollRing = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);

  function start(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const center = { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
    const target = event.target as Element;
    const radius = Math.hypot(event.clientX - center.x, event.clientY - center.y);
    const rollCenter = !target.closest("button") && radius >= bounds.width / 2 - 12 ? center : undefined;
    dragged.current = false;
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, rollCenter };
    event.currentTarget.toggleAttribute("data-rolling", Boolean(rollCenter));
    if (rollCenter) rollRing.current?.focus({ preventScroll: true });
    target.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const previous = pointer.current;
    if (!previous || previous.id !== event.pointerId) return;
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    if (!dragged.current && Math.hypot(dx, dy) < 4) return;

    const center = previous.rollCenter;
    if (center && Math.hypot(event.clientX - center.x, event.clientY - center.y) < 12) return;

    dragged.current = true;
    if (center) {
      const angle = Math.atan2(event.clientY - center.y, event.clientX - center.x);
      const before = Math.atan2(previous.y - center.y, previous.x - center.x);
      const difference = angle - before;
      onRoll(Math.atan2(Math.sin(difference), Math.cos(difference)));
    } else {
      const radiansPerPixel = Math.PI / 180;
      onOrbit(dx * radiansPerPixel, dy * radiansPerPixel);
    }
    previous.x = event.clientX;
    previous.y = event.clientY;
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current?.id !== event.pointerId) return;
    pointer.current = null;
    event.currentTarget.removeAttribute("data-rolling");
  }

  function suppressDragClick(event: MouseEvent<HTMLDivElement>) {
    if (event.detail > 0 && dragged.current) event.stopPropagation();
  }

  function rollWithKeys(event: KeyboardEvent<HTMLDivElement>) {
    const rollSteps: Partial<Record<string, number>> = {
      ArrowRight: 1,
      ArrowUp: 1,
      ArrowLeft: -1,
      ArrowDown: -1,
    };
    const step = rollSteps[event.key];
    if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    onRoll(step * Math.PI / 12);
  }

  return (
    <div
      aria-label="3D orientation"
      className="orientation-gizmo"
      hidden={!ready}
      onClickCapture={suppressDragClick}
      onLostPointerCapture={end}
      onPointerCancel={end}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      ref={gizmoRef}
      role="group"
      title="Drag the outer ring to roll. Drag inside to orbit, or click an axis to snap."
    >
      <div
        aria-label="Roll view"
        aria-valuemax={359}
        aria-valuemin={0}
        aria-valuenow={0}
        className="orientation-gizmo__roll"
        onKeyDown={rollWithKeys}
        ref={rollRing}
        role="slider"
        tabIndex={0}
      >
        <span aria-hidden="true">↻</span>
      </div>
      {views.map(({ axis, marker, label }) => (
        <div className="orientation-gizmo__axis" data-view-axis={axis} key={axis}>
          <span aria-hidden="true" className="orientation-gizmo__line" />
          <button aria-label={label} onClick={() => onSnap(axis)} title={label} type="button">
            {marker}
          </button>
        </div>
      ))}
    </div>
  );
}
