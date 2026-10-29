import { type PointerEvent, type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { normalizeWheel } from '../shared/input.ts';
import { type Board, type CanvasItem, deviceOf, type FrameModel, STICKY_SIZE, type Sticky, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import { applyWheel, type View } from './viewport.ts';
import './Stage.css';

export type Tool = 'inspect' | 'hand' | 'interact' | 'comment';

interface Props {
  viewport: RefObject<HTMLElement | null>;
  board: Board;
  /** Frame sizes mid-animation. */
  sizes: Record<string, Size>;
  view: View;
  setView: (update: (v: View) => View) => void;
  tool: Tool;
  /** Space is held (in the shell or, forwarded, in the page). */
  spaceHeld: boolean;
  activeFrameId: string;
  selected: CanvasItem | null;
  editingSticky: string | null;
  connected: Record<string, boolean>;
  /** The proxied app's origin: screens load from it (a separate origin from the shell's). */
  appOrigin: string;
  register: (frameId: string, el: HTMLIFrameElement | null) => void;
  /** A screen's page finished loading. */
  onFrameLoad: (frameId: string) => void;
  /** A click on empty canvas, at this world point: clears the selection, or (Comment tool) drops a pin. */
  onBackgroundClick: (at: { x: number; y: number }) => void;
  onSelect: (item: CanvasItem) => void;
  onMove: (item: CanvasItem, x: number, y: number) => void;
  onEditSticky: (id: string | null) => void;
  onStickyChange: (id: string, patch: Partial<Sticky>) => void;
  /** Drawn over the board in screen px (comment pins). */
  children?: ReactNode;
}

const CLICK_SLOP = 3;

/**
 * An infinite, pannable, zoomable canvas of frames (the app at a device size)
 * and sticky notes. Figma conventions: scroll pans (Shift: sideways), pinch or
 * ⌘/Ctrl + scroll zooms at the cursor, Space + drag / middle-drag / the hand
 * tool pans, and a frame moves by dragging its name.
 */
export function Stage(props: Props) {
  const { viewport, board, sizes, view, setView, tool, spaceHeld, onBackgroundClick } = props;
  const drag = useRef<{ x: number; y: number; moved: number; pan: boolean } | null>(null);
  const [panning, setPanning] = useState(false);
  const [moving, setMoving] = useState(false);
  const canPan = spaceHeld || tool === 'hand';

  // Native listener: React's onWheel is passive and can't stop the browser zooming.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.target instanceof HTMLTextAreaElement && !(e.ctrlKey || e.metaKey)) return; // scroll a long note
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
  const onPointerUp = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    endDrag();
    if (!d || d.pan || d.moved >= CLICK_SLOP) return;
    const r = e.currentTarget.getBoundingClientRect();
    onBackgroundClick({ x: (e.clientX - r.left - view.x) / view.z, y: (e.clientY - r.top - view.y) / view.z });
  };
  // A cancelled or lost pointer (the OS took it, the window lost focus) ends the drag but isn't a click.
  const endDrag = () => {
    drag.current = null;
    setPanning(false);
  };

  /**
   * Select on press and move while dragging (in world px). Ignored while
   * panning is armed so Space/hand drags still pan over items.
   */
  const itemDrag = (item: CanvasItem, origin: { x: number; y: number }) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || canPan) return;
    if (e.target instanceof HTMLTextAreaElement) return;
    e.stopPropagation();
    e.preventDefault();
    props.onSelect(item);
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const start = { x: e.clientX, y: e.clientY };
    const move = (ev: globalThis.PointerEvent) => {
      if (!moving) setMoving(true);
      props.onMove(item, origin.x + (ev.clientX - start.x) / view.z, origin.y + (ev.clientY - start.y) / view.z);
    };
    // Losing capture without a pointerup (OS gesture, window blur) must still end the move,
    // or `moving` keeps the shield up and the pages stop taking clicks.
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('lostpointercapture', up);
      setMoving(false);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  };

  const grid = 24 * view.z;
  // Shields stop the pages swallowing pointer events while panning or moving things.
  const shield = canPan || panning || moving;
  return (
    <main
      ref={viewport}
      className={`stage${canPan ? ' can-pan' : ''}${panning ? ' is-panning' : ''}${tool === 'comment' ? ' is-commenting' : ''}`}
      style={{ backgroundSize: `${grid}px ${grid}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      // Middle-click autoscroll would fight middle-drag panning.
      onAuxClick={(e) => e.preventDefault()}
    >
      <div
        className="world"
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, ['--z' as string]: view.z }}
      >
        {board.frames.map((f) => (
          <FrameView
            key={f.id}
            frame={f}
            size={sizeOf(f, sizes)}
            active={f.id === props.activeFrameId}
            connected={!!props.connected[f.id]}
            selected={props.selected?.kind === 'frame' && props.selected.id === f.id}
            shield={shield}
            appOrigin={props.appOrigin}
            register={props.register}
            onLoad={props.onFrameLoad}
            onLabelPointerDown={itemDrag({ kind: 'frame', id: f.id }, f)}
          />
        ))}
        {board.stickies.map((s) => (
          <StickyNote
            key={s.id}
            sticky={s}
            selected={props.selected?.kind === 'sticky' && props.selected.id === s.id}
            editing={props.editingSticky === s.id}
            onPointerDown={itemDrag({ kind: 'sticky', id: s.id }, s)}
            onEdit={props.onEditSticky}
            onChange={(patch) => props.onStickyChange(s.id, patch)}
          />
        ))}
      </div>
      {props.children}
    </main>
  );
}

interface FrameViewProps {
  frame: FrameModel;
  size: Size;
  active: boolean;
  connected: boolean;
  selected: boolean;
  shield: boolean;
  appOrigin: string;
  register: (frameId: string, el: HTMLIFrameElement | null) => void;
  onLoad: (frameId: string) => void;
  onLabelPointerDown: (e: PointerEvent<HTMLElement>) => void;
}

function FrameView(props: FrameViewProps) {
  const { frame, size, active, connected, selected, shield, register, onLabelPointerDown } = props;
  // The page navigates itself (links, history); later path changes come from
  // the shell replacing the location, so src stays what it was at mount.
  const [src] = useState(props.appOrigin + frame.path);
  const ref = useCallback((el: HTMLIFrameElement | null) => register(frame.id, el), [frame.id, register]);
  return (
    <div
      className={`device${active ? ' is-active' : ''}${selected ? ' is-selected' : ''}`}
      style={{ left: frame.x, top: frame.y, width: size.width, height: size.height }}
    >
      <div className="device-label" onPointerDown={onLabelPointerDown} title="Click to select, drag to move">
        <span className={`dot${connected ? ' on' : ''}`} />
        {frame.variant && <span className="variant-name">{frame.variant.name}</span>}
        <span className="device-name">{deviceOf(frame).name}</span>
        <span className="device-meta">
          {Math.round(size.width)}×{Math.round(size.height)} · {frame.path}
        </span>
      </div>
      <iframe ref={ref} src={src} title={`${frame.device} ${frame.path}`} onLoad={() => props.onLoad(frame.id)} />
      {shield && <div className="shield" />}
    </div>
  );
}

interface StickyProps {
  sticky: Sticky;
  selected: boolean;
  editing: boolean;
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onEdit: (id: string | null) => void;
  onChange: (patch: Partial<Sticky>) => void;
}

function StickyNote({ sticky, selected, editing, onPointerDown, onEdit, onChange }: StickyProps) {
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a canvas object moved by pointer; its actions are in the panel and on the keyboard
    <div
      className={`sticky ${sticky.color}${selected ? ' is-selected' : ''}`}
      style={{ left: sticky.x, top: sticky.y, width: STICKY_SIZE.width, minHeight: STICKY_SIZE.height }}
      onPointerDown={onPointerDown}
      onDoubleClick={() => onEdit(sticky.id)}
    >
      {editing ? (
        <textarea
          // biome-ignore lint/a11y/noAutofocus: editing a note starts typing in it, as in FigJam
          autoFocus
          value={sticky.text}
          placeholder="Add a note"
          onChange={(e) => onChange({ text: e.target.value })}
          onBlur={() => onEdit(null)}
          onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
        />
      ) : (
        <p className={sticky.text ? undefined : 'empty'}>{sticky.text || 'Double-click to write'}</p>
      )}
    </div>
  );
}
