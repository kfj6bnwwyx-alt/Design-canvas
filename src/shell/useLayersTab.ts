// What the Layers tab is given by the board (useElementTree.ts): the selected screen, what is selected in it, and
// whether it shows.

import { useSyncExternalStore } from 'react';
import { draftSlug } from '../shared/drafts.ts';
import { type Board, type FrameModel, sizeOf } from './board.ts';
import type { Inspectors } from './bridge.ts';
import type { Size } from './camera.ts';
import { tabScreenId } from './keptScreen.ts';
import { screenName } from './names.ts';
import { shownPart } from './outlineFly.ts';
import { type ElementSelection, type Selection, selectionBox } from './selection.ts';
import { snapshotStore } from './snapshotStore.ts';
import type { TreeSelected } from './treeReader.ts';
import type { CameraApi } from './useCamera.ts';
import { useElementTree } from './useElementTree.ts';
import type { UiApi } from './useUiState.ts';

interface Options {
  board: Board | null;
  sizes: Record<string, Size>;
  titles: Record<string, string>;
  selection: Selection | null;
  /** The screen whose selected element went by itself (useKeptScreen.ts). */
  kept: string | null;
  selectItem: (item: { kind: 'frame'; id: string }) => void;
  ui: Pick<UiApi, 'outline' | 'outlineTab' | 'setOutlineTab'>;
  /** The interface is out of sight, hidden or stepped through. */
  hidden: boolean;
  inspectors: Inspectors;
  camera: Pick<CameraApi, 'getView' | 'animateTo'>;
  stage: () => Size | null;
}

/** The element selected in the screen's live page, with what the screen shows of its box. */
export function selectedIn(
  selection: Selection | null,
  board: Board,
  sizes: Record<string, Size>,
  frame: FrameModel,
): TreeSelected | null {
  // A last-seen snapshot's ids are its own, not the live page's.
  if (selection?.kind !== 'element' || (selection as ElementSelection).snapshot) return null;
  const box = selectionBox(selection, board, sizes);
  return box && { id: selection.el.id, box: shownPart(box, { x: frame.x, y: frame.y, ...sizeOf(frame, sizes) }) };
}

export function useLayersTab(options: Options) {
  const { board, sizes, titles, selection, ui } = options;
  const up = useSyncExternalStore(snapshotStore.subscribe, () => snapshotStore.isAppUp());
  const frameId = tabScreenId(selection, options.kept);
  const frame = board?.frames.find((f) => f.id === frameId);
  const { tree, ...handlers } = useElementTree({
    screen: frame ? { id: frame.id, name: screenName(frame, titles[frame.id]) } : null,
    // A draft is served by the canvas itself, so it's there whether the app is or not.
    appUp: up || (!!frame && draftSlug(frame.path) !== null),
    showing: ui.outline && ui.outlineTab === 'layers' && !options.hidden,
    selected: board && frame ? selectedIn(selection, board, sizes, frame) : null,
    inspectors: options.inspectors,
    camera: options.camera,
    stage: options.stage,
    letGo: (id) => options.selectItem({ kind: 'frame', id }),
  });
  return { layers: { tab: ui.outlineTab, onTab: ui.setOutlineTab, tree }, ...handlers };
}
