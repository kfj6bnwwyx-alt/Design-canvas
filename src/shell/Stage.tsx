import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { normalizeWheel } from '../shared/input.ts';
import type { Size } from './camera.ts';
import { applyWheel, type Device, type View } from './viewport.ts';

export type Tool = 'inspect' | 'hand' | 'interact';

interface Props {
  frame: RefObject<HTMLIFrameElement | null>;
  viewport: RefObject<HTMLElement | null>;
  src: string;
  device: Device;
  /** Drawn frame size: animates towards the device's size on a switch. */
  size: Size;
  view: View;
  setView: (update: (v: View) => View) => void;
  tool: Tool;
  /** Space is held (in the shell or, forwarded, in the page). */
  spaceHeld: boolean;
  /** A click on empty canvas, as in Figma, clears the selection. */
  onBackgroundClick: () => void;
}

const CLICK_SLOP = 3;

/**
 * An infinite, pannable, zoomable canvas holding the app in a device frame.
 * Figma conventions: scroll pans (Shift: sideways), pinch or ⌘/Ctrl + scroll
 * zooms at the cursor, Space + drag / middle-drag / the hand tool pans.
 */
export function Stage({ frame, viewport, src, device, size, view, setView, tool, spaceHeld, onBackgroundClick }: Props) {
  const drag = useRef<{ x: number; y: number; moved: number; pan: boolean } | null>(null);
  const [panning, setPanning] = useState(false);
  const canPan = spaceHeld || tool === 'hand';

  // Native listener: React's onWheel is passive and can't stop the browser zooming.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const w = normalizeWheel(e);
      setView((v) => applyWheel(v, w, e.clientX - r.left, e.clientY - r.top));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [viewport, setView]);

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    const pan = e.button === 1 || (e.button === 0 && canPan);
    const background = e.button === 0 && (e.target === e.currentTarget || e.target === e.currentTarget.firstChild);
    if (!pan && !background) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, moved: 0, pan };
    if (pan) setPanning(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
    d.moved += Math.abs(dx) + Math.abs(dy);
    if (d.pan) setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    setPanning(false);
    if (d && !d.pan && d.moved < CLICK_SLOP) onBackgroundClick();
  };

  const grid = 24 * view.z;
  return (
    <main
      ref={viewport}
      className={`stage${canPan ? ' can-pan' : ''}${panning ? ' is-panning' : ''}`}
      style={{ backgroundSize: `${grid}px ${grid}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      // Middle-click autoscroll would fight middle-drag panning.
      onAuxClick={(e) => e.preventDefault()}
    >
      <div className="world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        <div className="device" style={{ width: size.width, height: size.height }}>
          <div className="device-label">
            {device.name} · {Math.round(size.width)}×{Math.round(size.height)}
          </div>
          <iframe ref={frame} src={src} title="Target app" />
          {/* Lets drags (and wheels) over the page reach the canvas instead. */}
          {(canPan || panning) && <div className="shield" />}
        </div>
      </div>
    </main>
  );
}
