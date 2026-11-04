import { type PointerEvent, type ReactNode, type RefObject, useCallback, useState } from 'react';
import { isTyping } from '../shared/input.ts';
import {
  type Board,
  type CanvasItem,
  type Connector,
  type ConnectorEnd,
  type FrameModel,
  type Note,
  sizeOf,
} from './board.ts';
import { Connectors } from './Connectors.tsx';
import type { Size } from './camera.ts';
import { FrameView } from './FrameView.tsx';
import { NoteCard } from './NoteCard.tsx';
import { choiceRoles } from './options.ts';
import { trackPointer } from './pointerDrag.ts';
import type { Heights } from './shapes.ts';
import { useLinkDrag } from './useLinkDrag.ts';
import { useStagePan } from './useStagePan.ts';
import type { View } from './viewport.ts';
import './Stage.css';
import type { FrameOrigins } from './frameOrigins.ts';

export type Tool = 'inspect' | 'hand' | 'interact' | 'comment' | 'connect';

interface Props {
  viewport: RefObject<HTMLElement | null>;
  board: Board;
  /** Frame sizes mid-animation. */
  sizes: Record<string, Size>;
  /** Screens Claude is working on: the element in each, or null for the whole screen. */
  working: Record<string, string | null>;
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
  origins: FrameOrigins;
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
  /** Pick this screen out of the options it's among. */
  onPick: (id: string) => void;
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

/**
 * An infinite, pannable, zoomable canvas of frames (the app at a device size),
 * notes and the lines between them. Figma conventions: scroll pans (Shift: sideways), pinch or
 * ⌘/Ctrl + scroll zooms at the cursor, Space + drag / middle-drag / the hand
 * tool pans, and a frame moves by dragging its name.
 */
export function Stage(props: Props) {
  const { viewport, board, sizes, view, setView, tool, spaceHeld, onBackgroundClick } = props;
  const [moving, setMoving] = useState(false);
  const [heights, setHeights] = useState<Heights>({});
  const onHeight = useCallback(
    (id: string, height: number) => setHeights((h) => (h[id] === height ? h : { ...h, [id]: height })),
    [],
  );
  const canPan = spaceHeld || tool === 'hand';
  const { panning, handlers } = useStagePan(viewport, view, setView, canPan, onBackgroundClick);
  const { link, over, onConnectPress, onLinePointerDown, onHandlePointerDown } = useLinkDrag({
    viewport,
    board,
    sizes,
    heights,
    view,
    connecting: tool === 'connect',
    canPan,
    onSelectLine: (id) => props.onSelect({ kind: 'connector', id }),
    onConnect: props.onConnect,
    onReconnect: props.onReconnect,
  });
  const linkTarget = over?.item ?? null;

  /** Press selects it, and dragging follows the pointer in world px. Space/hand drags still pan over items. */
  const startDrag = (e: PointerEvent<HTMLElement>, item: CanvasItem, follow: (dx: number, dy: number) => void) => {
    e.stopPropagation();
    e.preventDefault();
    props.onSelect(item);
    const start = { x: e.clientX, y: e.clientY };
    trackPointer(
      e,
      (ev) => {
        setMoving(true);
        follow((ev.clientX - start.x) / view.z, (ev.clientY - start.y) / view.z);
      },
      // `moving` keeps the shield up, and the pages take no clicks until it goes.
      () => setMoving(false),
    );
  };

  const itemDrag = (item: CanvasItem, origin: { x: number; y: number }) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || canPan || isTyping(e.target)) return;
    startDrag(e, item, (dx, dy) => props.onMove(item, origin.x + dx, origin.y + dy));
  };

  /** Drag a screen's bottom edge: its height follows. */
  const heightDrag = (frame: FrameModel, height: number) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || canPan) return;
    startDrag(e, { kind: 'frame', id: frame.id }, (_dx, dy) => props.onFrameHeight(frame.id, height + dy));
  };

  const roles = choiceRoles(board.frames);
  const grid = 24 * view.z;
  // Shields stop the pages swallowing pointer events while panning, moving things or drawing lines.
  const shield = canPan || panning || moving || !!link || tool === 'connect';
  return (
    <main
      ref={viewport}
      className={`stage${canPan ? ' can-pan' : ''}${panning ? ' is-panning' : ''}${tool === 'comment' ? ' is-commenting' : ''}${tool === 'connect' ? ' is-connecting' : ''}`}
      style={{ backgroundSize: `${grid}px ${grid}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
      onPointerDownCapture={onConnectPress}
      {...handlers}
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
            working={props.working[f.id] === null}
            origins={props.origins}
            register={props.register}
            onLoad={props.onFrameLoad}
            onLabelPointerDown={itemDrag({ kind: 'frame', id: f.id }, f)}
            onRename={(name) => props.onRenameFrame(f.id, name)}
            onHeightPointerDown={
              tool === 'connect' || tool === 'comment' ? undefined : heightDrag(f, sizeOf(f, sizes).height)
            }
            onFit={() => props.onFitFrame(f.id)}
            choice={roles[f.id]}
            onPick={() => props.onPick(f.id)}
          />
        ))}
        <Connectors
          board={board}
          sizes={sizes}
          heights={heights}
          z={view.z}
          selectedId={props.selected?.kind === 'connector' ? props.selected.id : null}
          draft={link}
          target={over}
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
