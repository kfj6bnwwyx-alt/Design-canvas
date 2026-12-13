import { useEffect, useMemo, useRef, useState } from 'react';
import { type DocPlacement, PLACE_DOCS_EVENT, parsePlaceDocs } from '../shared/docPlacement.ts';
import { type CanvasItem, DOC_WIDTH } from './board.ts';
import { claimPlacements } from './docClaims.ts';
import { cardsToPlace } from './docPlacing.ts';
import type { Layers } from './layers.ts';
import { fitBeside, OUTLINE_INSET } from './outlineFly.ts';
import { useServerEvent } from './serverEvents.ts';
import { DOC_HEIGHT } from './shapes.ts';
import { docsWithoutCards, type UnplacedDoc } from './unplacedDocs.ts';
import type { BoardApi } from './useBoard.ts';
import type { CameraApi } from './useCamera.ts';
import type { DocsApi } from './useDocs.ts';
import { useLatest } from './useLatest.ts';

export interface DocPlacingApi {
  /** The project's documents with no card on the board, by title. */
  unplaced: UnplacedDoc[];
  /** How many documents the project holds past what the canvas lists, which the outline says. */
  omitted: number;
  /** A card for the document where a new note would go, selected and brought into view: one step to undo. */
  place: (slug: string) => void;
}

interface Options {
  boards: Pick<BoardApi, 'addDoc' | 'board' | 'sizes'>;
  docs: Pick<DocsApi, 'bySlug' | 'omitted'>;
  camera: Pick<CameraApi, 'animateTo' | 'fitting' | 'worldCenter'>;
  selectItem: (item: CanvasItem) => void;
  show: (layer: keyof Layers) => void;
  /** So that placing is a step of its own to undo. */
  checkpoint: () => void;
  /** For cards Claude's documents ask for: one step with whatever else Claude just put on the board. */
  claudeCheckpoint: () => void;
}

/** Cards beside the screens the documents are about, as one step to undo, without touching the selection or view. */
function placeCards(options: Options, placements: DocPlacement[]): void {
  const { boards, camera, claudeCheckpoint: checkpoint } = options;
  if (!boards.board || !placements.length) return;
  const spots = cardsToPlace(boards.board, boards.sizes, placements, camera.worldCenter());
  if (!spots.length) return;
  checkpoint();
  for (const s of spots) boards.addDoc(s.x, s.y, s.slug);
}

/**
 * Cards for documents that have none. Claude's new documents arrive as `place-docs` events and are placed beside the
 * screens they're about, without touching the person's selection or view; ones that arrive before the board has
 * loaded wait for it. A person places one from the outline, which selects it and flies to it.
 */
export function useDocPlacing(options: Options): DocPlacingApi {
  const latest = useLatest(options);
  const waiting = useRef<DocPlacement[]>([]);
  const [arrived, setArrived] = useState(0);
  const { board } = options.boards;

  useServerEvent(PLACE_DOCS_EVENT, (data) => {
    waiting.current.push(...parsePlaceDocs(data));
    setArrived((n) => n + 1);
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when a request arrives or the board first loads
  useEffect(() => {
    if (!latest.current.boards.board || !waiting.current.length) return;
    const asked = waiting.current;
    waiting.current = [];
    // Claimed first: a tab that lost the claim leaves the card to the one that won it.
    void claimPlacements(asked).then((mine) => placeCards(latest.current, mine));
  }, [arrived, board !== null]);

  const unplaced = useMemo(() => docsWithoutCards(options.docs.bySlug, board), [options.docs.bySlug, board]);

  const place = (slug: string) => {
    const { boards, camera, checkpoint, selectItem, show } = latest.current;
    if (!boards.board) return;
    const [spot] = cardsToPlace(boards.board, boards.sizes, [{ slug, about: [] }], camera.worldCenter());
    if (!spot) return;
    checkpoint();
    show('docs');
    const doc = boards.addDoc(spot.x, spot.y, slug);
    if (!doc) return;
    selectItem({ kind: 'doc', id: doc.id });
    const box = { x: doc.x, y: doc.y, width: DOC_WIDTH.default, height: DOC_HEIGHT };
    const view = fitBeside((b) => camera.fitting(b, 1, 64), box, OUTLINE_INSET);
    if (view) camera.animateTo(view);
  };

  return { unplaced, omitted: options.docs.omitted, place };
}
