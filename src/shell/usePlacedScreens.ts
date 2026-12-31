import { useCallback, useEffect, useRef, useState } from 'react';
import type { Board, FrameModel } from '../model/board.ts';
import {
  followsPage,
  type Move,
  type PlacedGroup,
  type PlacedLayout,
  placedGroup,
  type Riding,
  reflowPlaced,
  withMoves,
  withoutHeld,
  withPlaced,
} from '../model/placed.ts';
import type { Size } from '../model/viewport.ts';
import type { ArrangeRequest } from '../shared/screenCommands.ts';
import { cardHeights } from './cardHeights.ts';
import { itemDrag } from './itemDrag.ts';

/** Screens moved because their pages turned out another height than was reserved for them. */
export interface PlacedMoves {
  moves: Move[];
}

interface PlacedScreensApi {
  /** A grid of screens just placed, to be laid out again if their pages measure differently. */
  trackGrid: (
    frames: FrameModel[],
    sizes: Record<string, Size>,
    request: ArrangeRequest,
    origin?: { x: number; y: number },
    /** Headings carried along with the grid, which are laid out again with it. */
    riding?: Riding,
  ) => void;
  /** A row of other sizes of `source` just placed. */
  trackRow: (frames: FrameModel[], source: FrameModel, sizes: Record<string, Size>) => void;
  /** The last time screens were moved; the history takes it too (useBoardHistory). */
  moved: PlacedMoves | null;
}

/**
 * Screens the canvas placed before their pages were measured, laid out again once they are (placed.ts). Nothing is
 * remembered across a reload, so a board that was opened is never moved by this.
 * `changeBoard` makes the change; `glide` lets the screens move into place rather than jump.
 */
export function usePlacedScreens(
  board: Board | null,
  sizes: Record<string, Size>,
  changeBoard: (edit: (b: Board) => Board) => void,
  glide: () => void,
): PlacedScreensApi {
  const groups = useRef<PlacedGroup[]>([]);
  const [moved, setMoved] = useState<PlacedMoves | null>(null);

  const track = useCallback(
    (
      layout: PlacedLayout,
      frames: FrameModel[],
      sizes: Record<string, Size>,
      source?: FrameModel,
      origin?: { x: number; y: number },
      riding?: Riding,
    ) => {
      if (!frames.some(followsPage)) return;
      groups.current = withPlaced(
        groups.current,
        placedGroup(layout, frames, sizes, Date.now(), source, origin, riding),
      );
    },
    [],
  );
  const trackGrid = useCallback<PlacedScreensApi['trackGrid']>(
    (frames, sizes, request, origin, riding) =>
      track({ kind: 'grid', request }, frames, sizes, undefined, origin, riding),
    [track],
  );
  const trackRow = useCallback<PlacedScreensApi['trackRow']>(
    (frames, source, sizes) => track({ kind: 'row', source: source.id }, frames, sizes, source),
    [track],
  );

  // Picking a screen up is touching it, as it's picked up and not when it's let go: the layout is forgotten, so it
  // isn't moved under the pointer.
  useEffect(
    () =>
      itemDrag.subscribe(() => {
        groups.current = withoutHeld(
          groups.current,
          (id) => itemDrag.placed(id) !== null || itemDrag.sized(id) !== null,
        );
      }),
    [],
  );

  useEffect(() => {
    if (!board || !groups.current.length) return;
    const out = reflowPlaced(groups.current, board, sizes, Date.now(), cardHeights.all());
    groups.current = out.groups;
    if (!out.moves.length) return;
    glide();
    changeBoard((b) => withMoves(b, out.moves));
    setMoved({ moves: out.moves });
  }, [board, sizes, changeBoard, glide]);

  return { trackGrid, trackRow, moved };
}
