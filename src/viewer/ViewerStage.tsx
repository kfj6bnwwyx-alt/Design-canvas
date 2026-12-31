import { type MouseEvent, type ReactNode, type RefObject, useCallback, useMemo, useState } from 'react';
import type { Doc } from '../model/board.ts';
import type { PublishedBoard } from '../model/publishedBoard.ts';
import { screenSize } from '../model/publishedBoard.ts';
import type { Heights } from '../model/shapes.ts';
import type { View } from '../model/viewport.ts';
import { twinNumbers } from '../shell/outline.ts';
import type { PinRectStore } from '../shell/pins.ts';
import { StageGrid } from '../shell/StageGrid.tsx';
import { useHeadingYields } from '../shell/useHeadingYields.ts';
import { useZoomStyle } from '../shell/useZoomStyle.ts';
import { viewerSheets } from '../shell/zoomStyle.ts';
import { FollowedPinLayer } from './FollowedPinLayer.tsx';
import type { ScreenRegistry } from './registry.ts';
import { ScreenView } from './ScreenView.tsx';
import type { ShieldKind } from './tools.ts';
import { type UnheardClick, unheardClick } from './unheardClick.ts';
import type { PictureView } from './usePictureTool.ts';
import { useViewerPan } from './useViewerPan.ts';
import { ViewerConnectors } from './ViewerConnectors.tsx';
import { ViewerDoc } from './ViewerDoc.tsx';
import { ViewerHeading } from './ViewerHeading.tsx';
import { ViewerNote } from './ViewerNote.tsx';
import type { ViewerTool } from './viewerState.ts';
import '../shell/Stage.css';

interface Props {
  published: PublishedBoard;
  viewport: RefObject<HTMLElement | null>;
  view: View;
  setView: (update: (v: View) => View) => void;
  registry: ScreenRegistry;
  tool: ViewerTool;
  openScreen: string | null;
  shieldOf: (screenId: string) => ShieldKind | null;
  /** What a screen's notice says now, if it has one. */
  noticeOf: (screenId: string) => string | null;
  onShield: (screenId: string, kind: ShieldKind, at: { x: number; y: number }) => void;
  onFrameLoad: (screenId: string) => void;
  /** A click on the board itself, not on a screen or a pin, at a world point. */
  onBackgroundClick: (at: { x: number; y: number }) => void;
  /** A click on a screen whose page never heard it. */
  onUnheard: (click: UnheardClick) => void;
  /** Space is held in a screen: drags pan over pages too. */
  spaceHeld: boolean;
  /** What's drawn on saved pictures and what asks them to read their elements. */
  pictures: PictureView;
  numbers: Map<string, number>;
  pages: Record<string, string>;
  pinRects: PinRectStore;
  selectedThread: string | null;
  onSelectThread: (threadId: string) => void;
  /** A document's card was clicked, or Enter pressed on it, to read the whole document. */
  onOpenDoc: (card: Doc) => void;
  /** The same with the Comment tool: a comment on the document. */
  onCommentDoc: (card: Doc) => void;
  /** Drawn over the board in screen px, after the pins: the comment being started. */
  overlay?: ReactNode;
  /** A screen is being stepped through over the board: nothing on it can be reached. */
  inert?: boolean;
}

/** Anything on the board that isn't the board itself, for a click. */
const ON_SOMETHING = '[data-screen-id], .comment-pin, .viewer-popover';

/** The infinite canvas, read-only: screens, lines, notes and pins to pan and zoom over. */
export function ViewerStage(props: Props) {
  const { published, viewport, view, setView, registry } = props;
  const { board, sources } = published;
  const [heights, setHeights] = useState<Heights>({});
  const onHeight = useCallback(
    (id: string, height: number) => setHeights((h) => (h[id] === height ? h : { ...h, [id]: height })),
    [],
  );
  const twins = useMemo(() => twinNumbers(board), [board]);
  const { panning, handlers } = useViewerPan(viewport, setView);
  const { stands, yields, sheetsFor } = useHeadingYields(board, viewerSheets);
  useZoomStyle(view.z, sheetsFor);
  const onClick = (e: MouseEvent<HTMLElement>) => {
    const unheard = unheardClick(e);
    if (unheard) return props.onUnheard(unheard);
    if (e.target instanceof Element && e.target.closest(ON_SOMETHING)) return;
    const r = e.currentTarget.getBoundingClientRect();
    props.onBackgroundClick({ x: (e.clientX - r.left - view.x) / view.z, y: (e.clientY - r.top - view.y) / view.z });
  };
  const classes = ['stage', 'is-viewer', `is-${props.tool}`, panning && 'is-panning', props.spaceHeld && 'is-space'];
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a click on the board's background is a spot to comment on; every screen and pin has its own control
    <main
      ref={viewport}
      className={classes.filter(Boolean).join(' ')}
      aria-label="Board"
      inert={props.inert}
      {...handlers}
      onClick={onClick}
    >
      <StageGrid view={view} />
      <div className="world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        {board.frames.map((f) => {
          const { width, height } = screenSize(f);
          return (
            <ScreenView
              key={f.id}
              frame={f}
              source={sources[f.id]}
              width={width}
              height={height}
              nth={twins.get(f.id)}
              open={props.openScreen === f.id}
              shield={props.shieldOf(f.id)}
              notice={props.noticeOf(f.id)}
              register={registry.register}
              onShield={props.onShield}
              onFrameLoad={props.onFrameLoad}
              elements={props.pictures.elementsOf(f.id)}
              picked={props.pictures.selectedOn(f.id)}
              zoom={props.tool === 'look' ? 1 : view.z}
              onWake={props.pictures.wake}
            />
          );
        })}
        <ViewerConnectors board={board} heights={heights} ends={published.ends} pinRects={props.pinRects} z={view.z} />
        {(board.headings ?? []).map((h) => (
          <ViewerHeading key={h.id} heading={h} yieldRank={yields.rank.get(h.id)} {...stands[h.id]} />
        ))}
        {board.notes.map((n) => (
          <ViewerNote key={n.id} note={n} onHeight={onHeight} />
        ))}
        {(board.docs ?? []).map((d) => (
          <ViewerDoc
            key={d.id}
            card={d}
            doc={published.docs[d.slug]}
            commenting={props.tool === 'comment'}
            onOpen={props.onOpenDoc}
            onComment={props.onCommentDoc}
            onHeight={onHeight}
          />
        ))}
      </div>
      <FollowedPinLayer
        published={published}
        numbers={props.numbers}
        pages={props.pages}
        pinRects={props.pinRects}
        view={view}
        selectedId={props.selectedThread}
        onSelect={props.onSelectThread}
      />
      {props.overlay}
    </main>
  );
}
