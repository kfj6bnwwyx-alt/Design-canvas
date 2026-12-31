import { useCallback, useMemo, useRef } from 'react';
import type { PublishedBoard } from '../model/publishedBoard.ts';
import { screenSize } from '../model/publishedBoard.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import type { ScreenSource } from '../shared/published.ts';
import { useLatest } from '../shell/useLatest.ts';
import { draftOnPicture } from './commentDraft.ts';
import { CUT_NOTE } from './elementPanel.ts';
import { type PickMoment, pickStands, walkTo } from './pictureMap.ts';
import { elementUnder, type Point } from './pictureSpot.ts';
import { type ShieldKind, whyNotInspectable } from './tools.ts';
import type { useNotice } from './useNotice.ts';
import { usePictureMaps } from './usePictureMaps.ts';
import type { ViewerStateApi } from './useViewerState.ts';

type Picture = Extract<ScreenSource, { kind: 'image' }>;

interface Options {
  published: PublishedBoard;
  state: ViewerStateApi;
  notice: ReturnType<typeof useNotice>;
  /** Lets go of what's picked, wherever it was picked. */
  clearElement: () => void;
  /** Tells a screen's inspector to let go of what it had picked. */
  deselectScreen: (screen: string) => void;
}

/** What the board draws on a picture and asks of it, by screen. */
export interface PictureView {
  /** The recorded elements, once read; null before that and when there's nothing to inspect. */
  elementsOf: (screen: string) => ElementSnapshot[] | null;
  /** The element picked on this screen's picture, if one is. */
  selectedOn: (screen: string) => ElementSnapshot | null;
  /** Starts reading the screen's file, if it has one and nobody has yet. */
  wake: (screen: string) => void;
}

const pictureOf = (source: ScreenSource | undefined): Picture | null =>
  source?.kind === 'image' && source.elements ? source : null;

/**
 * Inspecting and commenting on saved pictures: the files of elements, the element under a click, and the walk up and
 * down the page's tree. A picture's elements are drawn and read by the board, not by an inspector in the page.
 */
export function usePictureTool(o: Options) {
  const maps = usePictureMaps();
  const latest = useLatest(o);

  const wake = useCallback(
    (screen: string) => {
      const url = pictureOf(latest.current.published.sources[screen])?.elements;
      if (url) void maps.load(screen, url);
    },
    [maps, latest],
  );

  const picked = o.state.element;
  const view = useMemo<PictureView>(
    () => ({
      elementsOf: (screen) => maps.elements(screen),
      selectedOn: (screen) => (picked?.from === 'picture' && picked.screen === screen ? picked.element : null),
      wake,
    }),
    [maps, picked, wake],
  );

  // Which click is the latest: a file can take a while to come, and an earlier click's mustn't land after a later one.
  const turn = useRef(0);
  const moment = useCallback((): PickMoment => {
    const { tool, element, draft } = latest.current.state;
    return { turn: turn.current, tool, element, draft };
  }, [latest]);

  const pick = useCallback(
    async (screen: string, kind: ShieldKind, at: Point) => {
      const picture = pictureOf(latest.current.published.sources[screen]);
      if (!picture?.elements) return;
      turn.current++;
      const then = moment();
      const elements = await maps.load(screen, picture.elements);
      const { published, state } = latest.current;
      const frame = published.board.frames.find((f) => f.id === screen);
      if (!frame || !pickStands(then, moment(), kind === 'pick' ? 'inspect' : 'comment')) return;
      const found = elementUnder(elements, at, screenSize(frame), picture);
      if (kind === 'pick-comment') state.setDraft(draftOnPicture(frame, picture, at, found));
      else inspectPicked(latest.current, screen, picture, { elements, found, cut: maps.cut(screen) });
    },
    [maps, latest, moment],
  );

  const walk = useCallback(
    (to: 'select-parent' | 'select-child') => {
      const { state } = latest.current;
      const picked = state.element;
      const elements = picked?.from === 'picture' ? maps.elements(picked.screen) : null;
      const next = picked && elements && walkTo(elements, picked.element, to);
      if (picked && next) state.setElement({ ...picked, element: next });
    },
    [maps, latest],
  );

  return {
    view,
    pick,
    walk,
    recorded: (screen: string) => maps.state(screen) !== 'missing',
    cut: (screen: string) => maps.cut(screen),
  };
}

/** A click with Inspect on a picture: what's under it is picked, a click on nothing lets go, a bad file says so. */
function inspectPicked(
  { state, notice, clearElement, deselectScreen }: Options,
  screen: string,
  picture: Picture,
  { elements, found, cut }: { elements: ElementSnapshot[] | null; found: ElementSnapshot | null; cut: boolean },
): void {
  if (!elements) {
    notice.show(screen, whyNotInspectable(picture, false));
    return;
  }
  if (!found) {
    clearElement();
    if (cut) notice.show(screen, `${CUT_NOTE}.`);
    return;
  }
  const before = state.element;
  if (before?.from === 'inspector') deselectScreen(before.screen);
  state.setElement({ screen, element: found, from: 'picture' });
  notice.clear();
}
