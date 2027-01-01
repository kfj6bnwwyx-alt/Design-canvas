import { type ReactNode, type RefObject, useState } from 'react';
import {
  type Board,
  type CanvasItem,
  type Connector,
  type ConnectorEnd,
  type Doc,
  type Heading,
  type Note,
  sizeOf,
} from '../model/board.ts';
import type { Stands } from '../model/headingStand.ts';
import type { Yields } from '../model/headingYield.ts';
import type { Heights } from '../model/shapes.ts';
import type { Box, Size, View } from '../model/viewport.ts';
import type { DocInfo } from '../shared/docs.ts';
import { CardBoundary } from './CardBoundary.tsx';
import { Connectors } from './Connectors.tsx';
import { cardHeights } from './cardHeights.ts';
import { menuTarget } from './contextMenu.ts';
import { DocCard, type DocEvents } from './DocCard.tsx';
import { DrawnGhost } from './DrawnGhost.tsx';
import { FrameEdge } from './FrameEdge.tsx';
import { type FrameEvents, FrameView } from './FrameView.tsx';
import { letGoOfButton, letGoOfField } from './fieldFocus.ts';
import { HeadingCard, type HeadingEvents } from './HeadingCard.tsx';
import { NoteCard, type NoteEvents } from './NoteCard.tsx';
import { choiceRoles, pickRole } from './options.ts';
import type { PinRectStore } from './pins.ts';
import type { Pointing } from './pointing.ts';
import { EdgeBoundary, ScreenBoundary } from './ScreenBoundary.tsx';
import { StageGrid } from './StageGrid.tsx';
import { stageClass } from './stageClass.ts';
import { useHeadingYields } from './useHeadingYields.ts';
import { useItemDrag } from './useItemDrag.ts';
import { useLinkDrag } from './useLinkDrag.ts';
import { useScreenDraw } from './useScreenDraw.ts';
import { useStableEvents } from './useStableEvents.ts';
import { useStagePan } from './useStagePan.ts';
import { useZoomStyle } from './useZoomStyle.ts';
import { boardSheets } from './zoomStyle.ts';
import './Stage.css';
import type { FrameOrigins } from './frameOrigins.ts';

export type Tool = 'inspect' | 'hand' | 'interact' | 'comment' | 'connect' | 'draw';

interface Props {
  viewport: RefObject<HTMLElement | null>;
  board: Board;
  /** Frame sizes mid-animation. */
  sizes: Record<string, Size>;
  /** Screens showing a dialog's height: drawn over the screens around them. */
  layered: Record<string, boolean>;
  /** Screens Claude is working on: the element in each, or null for the whole screen. */
  working: Record<string, string | null>;
  /** A run is going, so options it's drawing can't be picked yet. */
  runWorking: boolean;
  view: View;
  setView: (update: (v: View) => View) => void;
  tool: Tool;
  /** Space is held (in the shell or, forwarded, in the page). */
  spaceHeld: boolean;
  /** Behind a screen being stepped through (StepThrough.tsx): no click or focus gets in. */
  inert: boolean;
  activeFrameId: string;
  selected: CanvasItem | null;
  /** The screen whose page Tab goes into, if any (screenTabStop.ts). */
  tabStop: string | null;
  /** The note or heading being written: their ids never meet. */
  editingNote: string | null;
  connected: Record<string, boolean>;
  /** Where each screen sees the elements lines end on. */
  rects: PinRectStore;
  /** Asking a screen what element a line's end is over. */
  pointing: Pointing;
  /** The proxied app's origin: screens load from it (a separate origin from the shell's). */
  origins: FrameOrigins;
  register: (frameId: string, el: HTMLIFrameElement | null) => void;
  /** A screen's page finished loading. */
  onFrameLoad: (frameId: string) => void;
  /** A click on empty canvas, at this world point: clears the selection, or (Comment tool) drops a pin. */
  onBackgroundClick: (at: { x: number; y: number }) => void;
  onSelect: (item: CanvasItem) => void;
  /** A thing was clicked: pressed and let go without being dragged. */
  onClickItem: (item: CanvasItem) => void;
  /** `alone`: Alt was held, so a screen leaves its size set behind. */
  onMove: (item: CanvasItem, x: number, y: number, alone?: boolean) => void;
  /** A right-click on a thing, or on the board itself (null), at this point in the window. */
  onContextMenu: (item: CanvasItem | null, at: { x: number; y: number }) => void;
  onRenameFrame: (id: string, name: string) => void;
  /** Set a screen's height, dragging its bottom edge. */
  onFrameHeight: (id: string, height: number) => void;
  /** Double-clicking the bottom edge: make the screen as tall as its page. */
  onFitFrame: (id: string) => void;
  onReloadFrame: (id: string) => void;
  onSnapshotBack: (id: string) => void;
  /** A screen couldn't be drawn: its live page has gone. */
  onFramePageGone: (id: string) => void;
  /** Pick this screen out of the options it's among. */
  onPick: (id: string) => void;
  /** Drawn on the board, over everything on it. */
  marker?: ReactNode;
  onEditNote: (id: string | null) => void;
  onNoteChange: (id: string, patch: Partial<Note>) => void;
  onHeadingChange: (id: string, patch: Partial<Heading>) => void;
  /** The project's documents by file name, which the cards show, and whether that list has come yet. */
  docs: { bySlug: Record<string, DocInfo>; loaded: boolean };
  onOpenDoc: (id: string) => void;
  onDocChange: (id: string, patch: Partial<Doc>) => void;
  /** A press on a document's card with the Comment tool. */
  onCommentDoc: (doc: Doc) => void;
  /** The Connector tool drew a line between these ends. */
  onConnect: (from: ConnectorEnd, to: ConnectorEnd) => void;
  /** Why the Draw tool can't add a screen as this box, or null. */
  whyNotDrawn: (box: Box) => string | null;
  /** A selected line's end was dragged somewhere new. */
  onReconnect: (id: string, patch: Partial<Connector>) => void;
  /** A line was double-clicked: write its label. */
  onEditLabel: (id: string) => void;
  /** Drawn over the board in screen px (comment pins). */
  children?: ReactNode;
}

/** The screens, and below them the edges that resize them; only the screens are drawn while a tool takes presses there. */
function StageFrames({
  props,
  linkTarget,
  shield,
  resizable,
  events,
}: {
  props: Props;
  linkTarget: string | null;
  shield: boolean;
  resizable: boolean;
  events: FrameEvents;
}) {
  const { board, sizes } = props;
  const roles = choiceRoles(board.frames);
  return (
    <>
      {board.frames.map((f) => {
        const size = sizeOf(f, sizes);
        const selected = props.selected?.kind === 'frame' && props.selected.id === f.id;
        return (
          <ScreenBoundary key={f.id} frame={f} {...size} selected={selected} events={events}>
            <FrameView
              frame={f}
              {...size}
              layered={!!props.layered[f.id]}
              active={f.id === props.activeFrameId}
              connected={!!props.connected[f.id]}
              selected={selected}
              tabStop={props.tabStop === f.id}
              linkTarget={linkTarget === f.id}
              shield={shield}
              working={props.working[f.id] === null}
              origins={props.origins}
              choice={roles[f.id]}
              pick={pickRole(roles[f.id], props.runWorking)}
              events={events}
            />
          </ScreenBoundary>
        );
      })}
      {board.frames.map((f) => {
        const size = sizeOf(f, sizes);
        return (
          <EdgeBoundary key={f.id} frame={f} height={size.height}>
            <FrameEdge frame={f} {...size} layered={!!props.layered[f.id]} resizable={resizable} events={events} />
          </EdgeBoundary>
        );
      })}
    </>
  );
}

/** The documents and the notes. */
function StageCards({
  props,
  linkTarget,
  docEvents,
  noteEvents,
  headingEvents,
  yields,
  stands,
}: {
  props: Props;
  linkTarget: string | null;
  docEvents: DocEvents;
  noteEvents: NoteEvents;
  headingEvents: HeadingEvents;
  yields: Yields;
  stands: Stands;
}) {
  const { board } = props;
  return (
    <>
      {board.docs?.map((d) => (
        <CardBoundary key={d.id} kind="doc" item={d}>
          <DocCard
            doc={d}
            info={props.docs.bySlug[d.slug]}
            missing={props.docs.loaded && !props.docs.bySlug[d.slug]}
            selected={props.selected?.kind === 'doc' && props.selected.id === d.id}
            linkTarget={linkTarget === d.id}
            events={docEvents}
          />
        </CardBoundary>
      ))}
      {board.headings?.map((h) => (
        <CardBoundary key={h.id} kind="heading" item={h}>
          <HeadingCard
            heading={h}
            selected={props.selected?.kind === 'heading' && props.selected.id === h.id}
            editing={props.editingNote === h.id}
            events={headingEvents}
            yieldRank={yields.rank.get(h.id)}
            {...stands[h.id]}
          />
        </CardBoundary>
      ))}
      {board.notes.map((n) => (
        <CardBoundary key={n.id} kind="note" item={n}>
          <NoteCard
            note={n}
            selected={props.selected?.kind === 'note' && props.selected.id === n.id}
            linkTarget={linkTarget === n.id}
            editing={props.editingNote === n.id}
            events={noteEvents}
          />
        </CardBoundary>
      ))}
    </>
  );
}

/**
 * An infinite, pannable, zoomable canvas of frames (the app at a device size),
 * notes and the lines between them. Figma conventions: scroll pans (Shift: sideways), pinch or
 * ⌘/Ctrl + scroll zooms at the cursor, Space + drag / middle-drag / the hand
 * tool pans, and a frame moves by dragging its name.
 */
export function Stage(props: Props) {
  const { viewport, board, sizes, view, setView, tool, spaceHeld, onBackgroundClick } = props;
  const [heights, setHeights] = useState<Heights>({});
  const canPan = spaceHeld || tool === 'hand';
  const { panning, handlers } = useStagePan(viewport, view, setView, canPan, onBackgroundClick);
  const { stands, yields, sheetsFor } = useHeadingYields(board, boardSheets);
  useZoomStyle(view.z, sheetsFor);
  const { link, over, onConnectPress, onLinePointerDown, onHandlePointerDown } = useLinkDrag({
    viewport,
    board,
    sizes,
    heights,
    view,
    connecting: tool === 'connect',
    pointing: props.pointing,
    canPan,
    onSelectLine: (id) => props.onSelect({ kind: 'connector', id }),
    onClickLine: (id) => props.onClickItem({ kind: 'connector', id }),
    onConnect: props.onConnect,
    onReconnect: props.onReconnect,
  });
  const linkTarget = over?.item ?? null;
  const onDrawPress = useScreenDraw({
    viewport,
    view,
    drawing: tool === 'draw',
    canPan,
    whyNot: props.whyNotDrawn,
  });
  const { moving, dragItem, dragHeight, dragWidth } = useItemDrag({
    board,
    view,
    viewport,
    canPan,
    onSelect: props.onSelect,
    onClick: props.onClickItem,
    onMove: props.onMove,
    onFrameHeight: props.onFrameHeight,
    onDocWidth: (id, width) => props.onDocChange(id, { width }),
  });
  const frameEvents = useStableEvents<FrameEvents>({
    register: props.register,
    onLoad: props.onFrameLoad,
    onLabelPointerDown: (e, f) => dragItem(e, { kind: 'frame', id: f.id }, f),
    onRename: props.onRenameFrame,
    onHeightPointerDown: dragHeight,
    onFit: props.onFitFrame,
    onReload: props.onReloadFrame,
    onSnapshotBack: props.onSnapshotBack,
    onPageGone: props.onFramePageGone,
    onPick: props.onPick,
  });
  // A card tells how tall it is drawn: kept for the lines that end on it.
  const onCardHeight = (id: string, height: number) => {
    cardHeights.set(id, height);
    setHeights((h) => (h[id] === height ? h : { ...h, [id]: height }));
  };
  const noteEvents = useStableEvents<NoteEvents>({
    onPointerDown: (e, n) => dragItem(e, { kind: 'note', id: n.id }, n),
    onEdit: props.onEditNote,
    onChange: (id, runs) => props.onNoteChange(id, { runs }),
    onHideFromAI: (id, hiddenFromAI) => props.onNoteChange(id, { hiddenFromAI }),
    onHeight: onCardHeight,
  });

  const headingEvents = useStableEvents<HeadingEvents>({
    onPointerDown: (e, h) => dragItem(e, { kind: 'heading', id: h.id }, h),
    onEdit: props.onEditNote,
    onChange: (id, text) => props.onHeadingChange(id, { text }),
  });

  const docEvents = useStableEvents<DocEvents>({
    // With the Comment tool a press on a card starts a comment on the document, and drags nothing.
    onPointerDown: (e, d) => {
      if (tool !== 'comment' || canPan || e.button !== 0) return dragItem(e, { kind: 'doc', id: d.id }, d);
      e.stopPropagation();
      e.preventDefault();
      props.onCommentDoc(d);
    },
    onWidthPointerDown: dragWidth,
    onOpen: props.onOpenDoc,
    onHideFromAI: (id, hiddenFromAI) => props.onDocChange(id, { hiddenFromAI }),
    onHeight: onCardHeight,
  });

  const taken = tool === 'connect' || tool === 'draw';
  const resizable = !taken && tool !== 'comment';
  // Shields stop the pages swallowing pointer events while panning, moving things or drawing lines and screens.
  const shield = canPan || panning || moving || !!link || taken;
  return (
    <main
      ref={viewport}
      inert={props.inert}
      className={stageClass(canPan, panning, tool)}
      onPointerDownCapture={(e) => {
        // A field outside the board that has the focus lets go of it (fieldFocus.ts).
        letGoOfField(e.target, document.activeElement);
        letGoOfButton(e.target, document.activeElement);
        onConnectPress(e);
        onDrawPress(e);
      }}
      {...handlers}
      // Middle-click autoscroll would fight middle-drag panning.
      onAuxClick={(e) => e.preventDefault()}
      onContextMenu={(e) => {
        const item = menuTarget(e.target, e.currentTarget);
        if (item === undefined) return;
        e.preventDefault();
        props.onContextMenu(item, { x: e.clientX, y: e.clientY });
      }}
    >
      <StageGrid view={view} />
      <div className="world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        <StageFrames props={props} linkTarget={linkTarget} shield={shield} resizable={resizable} events={frameEvents} />
        <Connectors
          board={board}
          sizes={sizes}
          heights={heights}
          rects={props.rects}
          z={view.z}
          selectedId={props.selected?.kind === 'connector' ? props.selected.id : null}
          draft={link}
          target={over}
          onLineDoubleClick={props.onEditLabel}
          onLinePointerDown={onLinePointerDown}
          onHandlePointerDown={onHandlePointerDown}
        />
        <StageCards
          props={props}
          linkTarget={linkTarget}
          docEvents={docEvents}
          noteEvents={noteEvents}
          headingEvents={headingEvents}
          yields={yields}
          stands={stands}
        />
        {props.marker}
        <DrawnGhost />
      </div>
      {props.children}
    </main>
  );
}
