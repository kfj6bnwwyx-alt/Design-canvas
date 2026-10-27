import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { stepZoom, wheelFactor, zoomAt, type Device, type View } from './viewport.ts';

interface Props {
  frame: RefObject<HTMLIFrameElement | null>;
  viewport: RefObject<HTMLElement | null>;
  src: string;
  device: Device;
  view: View;
  setView: (update: (v: View) => View) => void;
  onFit: () => void;
  /** Space is held (in the shell or, forwarded, in the page). */
  spaceHeld: boolean;
}

/**
 * An infinite, pannable, zoomable canvas holding the app in a device frame.
 * Scroll/two-finger drag pans; pinch or ⌘/Ctrl + scroll zooms; drag the
 * background, middle-drag, or hold Space and drag to pan anywhere.
 * Scrolling over the frame itself still scrolls the page inside it.
 */
export function Stage({ frame, viewport, src, device, view, setView, onFit, spaceHeld }: Props) {
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  // Native listener: React's onWheel is passive and can't stop browser zoom.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        setView((v) => zoomAt(v, e.clientX - r.left, e.clientY - r.top, v.z * wheelFactor(e.deltaY)));
      } else {
        setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [viewport, setView]);

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    const onBackground = e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('shield');
    if (!(e.button === 1 || (e.button === 0 && (onBackground || spaceHeld)))) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY };
    setDragging(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    drag.current = { x: e.clientX, y: e.clientY };
    setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };

  const zoomCentered = (z: number) => {
    const r = viewport.current?.getBoundingClientRect();
    if (r) setView((v) => zoomAt(v, r.width / 2, r.height / 2, z));
  };

  const grid = 24 * view.z;
  return (
    <main
      ref={viewport}
      className={`stage${spaceHeld ? ' can-pan' : ''}${dragging ? ' is-panning' : ''}`}
      style={{ backgroundSize: `${grid}px ${grid}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <div className="world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        <div className="device" style={{ width: device.width, height: device.height }}>
          <div className="device-label">
            {device.name} · {device.width}×{device.height}
          </div>
          <iframe ref={frame} src={src} title="Target app" />
          {/* Lets drags over the page pan instead of reaching it. */}
          {(spaceHeld || dragging) && <div className="shield" />}
        </div>
      </div>

      <div className="zoom" onPointerDown={(e) => e.stopPropagation()}>
        <button onClick={() => zoomCentered(stepZoom(view.z, -1))} title="Zoom out (⌘−)" aria-label="Zoom out">
          −
        </button>
        <button className="pct" onClick={() => zoomCentered(1)} title="Zoom to 100% (⇧0)">
          {Math.round(view.z * 100)}%
        </button>
        <button onClick={() => zoomCentered(stepZoom(view.z, 1))} title="Zoom in (⌘+)" aria-label="Zoom in">
          +
        </button>
        <button onClick={onFit} title="Zoom to fit (⇧1)">
          Fit
        </button>
      </div>
    </main>
  );
}
