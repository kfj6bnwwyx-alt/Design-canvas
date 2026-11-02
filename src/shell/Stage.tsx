import { type PointerEvent, type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { isTyping, normalizeWheel } from '../shared/input.ts';
import {
  type Board,
  type CanvasItem,
  type Connector,
  type ConnectorEnd,
  type FrameModel,
  frameLabel,
  MAX_FRAME_NAME,
  type Note,
  sizeOf,
} from './board.ts';
import { Connectors, type EndName } from './Connectors.tsx';
import type { Size } from './camera.ts';
import { canConnect, type Heights, isAttached, itemAt, shapeOf, sideAt } from './connectors.ts';
import { NoteCard } from './NoteCard.tsx';
import { applyWheel, type View } from './viewport.ts';
import './Stage.css';

export type Tool = 'inspect' | 'hand' | 'interact' | 'comment' | 'connect';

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
  editingNote: string | null;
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
  onRenameFrame: (id: string, name: string) => void;
  /** Set a screen's height, dragging its bottom edge. */
  onFrameHeight: (id: string, height: number) => void;
  /** Double-clicking the bottom edge: make the screen as tall as its page. */
  onFitFrame: (id: string) => void;
  /** Drawn on the board, over everything on it. */
  marker?: ReactNode;
  onEditNote: (id: string | null) => void;
  onNoteChange: (id: string, patch: Partial<Note>) => void;
  /** The Connector tool drew a line between these ends. */
  onConnect: (from: ConnectorEnd, to: ConnectorEnd) => void;
  /** A selected line's end was dragged somewhere new. */
  onReconnect: (id: string, patch: Partial<Connector>) => void;
  /** A line was double-clicked: write its label. */
  onEditLabel: (id: string) => void;
  /** Drawn over the board in screen px (comment pins). */
  children?: ReactNode;
}

const CLICK_SLOP = 3;

/** A line following the pointer: being drawn, or (with an id) having an end re-attached. */
interface LinkDrag {
  id?: string;
  which: EndName;
  from: ConnectorEnd;
  to: ConnectorEnd;
}

/**
 * An infinite, pannable, zoomable canvas of frames (the app at a device size),
 * notes and the lines between them. Figma conventions: scroll pans (Shift: sideways), pinch or
 * ⌘/Ctrl + scroll zooms at the cursor, Space + drag / middle-drag / the hand
 * tool pans, and a frame moves by dragging its name.
 */
export function Stage(props: Props) {
  const { viewport, board, sizes, view, setView, tool, spaceHeld, onBackgroundClick } = props;
  const drag = useRef<{ x: number; y: number; moved: number; pan: boolean } | null>(null);
  const [panning, setPanning] = useState(false);
  const [moving, setMoving] = useState(false);
  const [link, setLink] = useState<LinkDrag | null>(null);
  const [heights, setHeights] = useState<Heights>({});
  const onHeight = useCallback(
    (id: string, height: number) => setHeights((h) => (h[id] === height ? h : { ...h, [id]: height })),
    [],
  );
  const canPan = spaceHeld || tool === 'hand';

  // Native listener: React's onWheel is passive and can't stop the browser zooming.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      // Scroll what scrolls by itself, such as a long comment.
      if (e.target instanceof Element && e.target.closest('textarea, .scrolls-itself') && !(e.ctrlKey || e.metaKey))
        return;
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
    if (isTyping(e.target)) return;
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

  /** Drag a screen's bottom edge: its height follows, in world px. */
  const heightDrag = (frame: FrameModel, height: number) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || canPan) return;
    e.stopPropagation();
    e.preventDefault();
    props.onSelect({ kind: 'frame', id: frame.id });
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startY = e.clientY;
    const move = (ev: globalThis.PointerEvent) => {
      setMoving(true);
      props.onFrameHeight(frame.id, height + (ev.clientY - startY) / view.z);
    };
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

  /** The end of a line at a screen position: attached to what's there, or free. */
  const endAt = (e: { clientX: number; clientY: number }): ConnectorEnd => {
    const r = viewport.current?.getBoundingClientRect();
    const p = {
      x: Math.round((e.clientX - (r?.left ?? 0) - view.x) / view.z),
      y: Math.round((e.clientY - (r?.top ?? 0) - view.y) / view.z),
    };
    const item = itemAt(board, p, sizes, heights);
    const shape = item && shapeOf(board, item, sizes, heights);
    if (!item || !shape) return p;
    const side = sideAt(shape, p);
    return side ? { item, side } : { item };
  };

  /** Follow the pointer with one end of a line; `done` gets the line where it was let go. */
  const trackLink = (e: PointerEvent<Element>, start: LinkDrag, done: (line: LinkDrag) => void) => {
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    let now = start;
    setLink(start);
    const move = (ev: globalThis.PointerEvent) => {
      now = { ...now, [start.which]: endAt(ev) };
      setLink(now);
    };
    const end = (ev: globalThis.PointerEvent | Event) => {
      el.removeEventListener('pointermove', move as EventListener);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      el.removeEventListener('lostpointercapture', end);
      setLink(null);
      if (ev.type === 'pointerup' && canConnect(now.from, now.to)) done(now);
    };
    el.addEventListener('pointermove', move as EventListener);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
  };

  // The Connector tool takes every press, wherever it lands, so a line can start on anything.
  const onConnectPress = (e: PointerEvent<HTMLElement>) => {
    if (tool !== 'connect' || canPan || e.button !== 0) return;
    const at = endAt(e);
    trackLink(e, { which: 'to', from: at, to: at }, (line) => props.onConnect(line.from, line.to));
  };

  const onLinePointerDown = (id: string) => (e: PointerEvent<SVGElement>) => {
    if (e.button !== 0 || canPan) return;
    e.stopPropagation();
    props.onSelect({ kind: 'connector', id });
  };

  const onHandlePointerDown = (id: string, which: EndName) => (e: PointerEvent<SVGElement>) => {
    const c = board.connectors.find((x) => x.id === id);
    if (!c || e.button !== 0 || canPan) return;
    trackLink(e, { id, which, from: c.from, to: c.to }, (line) => props.onReconnect(id, { [which]: line[which] }));
  };

  const linkEnd = link?.[link.which];
  const linkOver = linkEnd && isAttached(linkEnd) ? linkEnd : null;
  const linkTarget = linkOver?.item ?? null;

  const grid = 24 * view.z;
  // Shields stop the pages swallowing pointer events while panning, moving things or drawing lines.
  const shield = canPan || panning || moving || !!link || tool === 'connect';
  return (
    <main
      ref={viewport}
      className={`stage${canPan ? ' can-pan' : ''}${panning ? ' is-panning' : ''}${tool === 'comment' ? ' is-commenting' : ''}${tool === 'connect' ? ' is-connecting' : ''}`}
      style={{ backgroundSize: `${grid}px ${grid}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
      onPointerDownCapture={onConnectPress}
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
            linkTarget={linkTarget === f.id}
            shield={shield}
            appOrigin={props.appOrigin}
            register={props.register}
            onLoad={props.onFrameLoad}
            onLabelPointerDown={itemDrag({ kind: 'frame', id: f.id }, f)}
            onRename={(name) => props.onRenameFrame(f.id, name)}
            onHeightPointerDown={
              tool === 'connect' || tool === 'comment' ? undefined : heightDrag(f, sizeOf(f, sizes).height)
            }
            onFit={() => props.onFitFrame(f.id)}
          />
        ))}
        <Connectors
          board={board}
          sizes={sizes}
          heights={heights}
          z={view.z}
          selectedId={props.selected?.kind === 'connector' ? props.selected.id : null}
          draft={link}
          target={linkOver}
          onLineDoubleClick={props.onEditLabel}
          onLinePointerDown={onLinePointerDown}
          onHandlePointerDown={onHandlePointerDown}
        />
        {board.notes.map((n) => (
          <NoteCard
            key={n.id}
            note={n}
            selected={props.selected?.kind === 'note' && props.selected.id === n.id}
            linkTarget={linkTarget === n.id}
            editing={props.editingNote === n.id}
            onPointerDown={itemDrag({ kind: 'note', id: n.id }, n)}
            onEdit={props.onEditNote}
            onChange={(runs) => props.onNoteChange(n.id, { runs })}
            onHideFromAI={(hiddenFromAI) => props.onNoteChange(n.id, { hiddenFromAI })}
            onHeight={onHeight}
          />
        ))}
        {props.marker}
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
  linkTarget: boolean;
  shield: boolean;
  appOrigin: string;
  register: (frameId: string, el: HTMLIFrameElement | null) => void;
  onLoad: (frameId: string) => void;
  onLabelPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onRename: (name: string) => void;
  /** Absent when the tool in hand has its own use for the edge. */
  onHeightPointerDown?: (e: PointerEvent<HTMLElement>) => void;
  onFit: () => void;
}

function FrameView(props: FrameViewProps) {
  const { frame, size, active, connected, selected, linkTarget, shield, register, onLabelPointerDown, onRename } =
    props;
  // The name before renaming, to go back to on Esc; null when not renaming.
  const [renaming, setRenaming] = useState<string | null>(null);
  const label = frameLabel(frame);
  // The page navigates itself (links, history); later path changes come from
  // the shell replacing the location, so src stays what it was at mount.
  const [src] = useState(props.appOrigin + frame.path);
  const ref = useCallback((el: HTMLIFrameElement | null) => register(frame.id, el), [frame.id, register]);
  return (
    <div
      className={`device${active ? ' is-active' : ''}${selected ? ' is-selected' : ''}${linkTarget ? ' is-link-target' : ''}`}
      style={{ left: frame.x, top: frame.y, width: size.width, height: size.height }}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a canvas object moved by pointer; its name is also in the panel */}
      <div
        className="device-label"
        onPointerDown={onLabelPointerDown}
        onDoubleClick={() => setRenaming(frame.variant?.name ?? frame.name ?? '')}
        title={`Double-click to rename, drag to move · ${frame.path}`}
      >
        <span className={`dot${connected ? ' on' : ''}`} />
        {frame.ready && <span className="device-ready">Ready</span>}
        {renaming !== null ? (
          <input
            className="device-name-input"
            // biome-ignore lint/a11y/noAutofocus: double-clicking a name starts typing in it
            autoFocus
            aria-label="Screen name"
            placeholder="Name of frame"
            spellCheck={false}
            maxLength={MAX_FRAME_NAME}
            value={frame.variant?.name ?? frame.name ?? ''}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => onRename(e.target.value)}
            onBlur={() => setRenaming(null)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                onRename(renaming);
                e.currentTarget.blur();
              }
            }}
          />
        ) : frame.variant ? (
          <span className="variant-name">{label}</span>
        ) : (
          <span className="device-name">{label}</span>
        )}
        <span className="device-meta">
          {Math.round(size.width)}×{Math.round(size.height)}
        </span>
      </div>
      <iframe ref={ref} src={src} title={`${label} ${frame.path}`} onLoad={() => props.onLoad(frame.id)} />
      {shield && <div className="shield" />}
      {props.onHeightPointerDown && (
        // biome-ignore lint/a11y/noStaticElementInteractions: a drag handle; the panel has the same control as a field
        <div
          className="device-height"
          title="Drag to change the height, double-click to fit the page"
          onPointerDown={props.onHeightPointerDown}
          onDoubleClick={props.onFit}
        />
      )}
    </div>
  );
}
